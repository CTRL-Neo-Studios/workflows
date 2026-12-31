import type { GraphNode } from "@vue-flow/core";
import { nextTick, onScopeDispose, type Ref } from "vue";
import type { XY } from "./editor";

/** What a graph shows, by id: its nodes with their places, and its wires. */
export interface Shown {
  nodes: { id: string; position: XY }[];
  edges: { id: string }[];
}

/** More than this many at a time change at once. */
const MOST = 200;

/** From the first frame there is: drawing a node can take as long as its motion does. */
function fade(el: Element, from: number, to: number, duration: number, easing: string): Animation {
  const animation = el.animate({ opacity: [from, to] }, { duration, easing });
  animation.pause();
  requestAnimationFrame(() => animation.play());
  return animation;
}
const opacityOf = (el: Element | undefined): number =>
  el ? Number(getComputedStyle(el).opacity) : 0;

/** A picture of something that goes, in a layer of its own if its layer goes with it (each wire can have one). */
function picture(el: Element): Element {
  const copy = el.cloneNode(true) as HTMLElement | SVGElement;
  const fields = el.querySelectorAll<HTMLInputElement>("input, textarea");
  copy
    .querySelectorAll<HTMLInputElement>("input, textarea")
    .forEach((field, i) => (field.value = fields[i]?.value ?? ""));
  for (const part of [copy, ...copy.querySelectorAll("[data-id], [data-nodeid]")])
    for (const name of ["data-id", "data-nodeid", "data-handleid"]) part.removeAttribute(name);
  copy.querySelectorAll(".vue-flow__edge-interaction").forEach((e) => e.remove());
  const layer = el.closest("svg");
  if (!layer || el instanceof HTMLElement) {
    (copy as HTMLElement).inert = true;
    return copy;
  }
  const own = layer.cloneNode(false) as SVGElement;
  own.append(copy);
  return own;
}

/**
 * Moves the canvas from one state of its graph to the next, both ways: nodes glide to other places with their wires,
 * what comes fades in, what goes stays as a picture until it has faded. A node dragged there is there already. The times
 * are the stylesheet's (`--wf-enter`, `--wf-exit`, `--wf-ease`); 0 without it, or for less motion.
 */
export function useCanvasMotion(
  root: Ref<HTMLElement | undefined>,
  findNode: (id: string) => GraphNode | undefined,
): {
  change: (was: Shown, now: Shown) => ReadonlyMap<string, XY>;
  settle: () => void;
  comeIn: () => void;
} {
  let frame = 0;
  let going = new Map<string, { from: XY; to: XY }>();
  const leaving = new Map<string, Element[]>();

  function times(): { enter: number; exit: number; easing: string } {
    if (!root.value || document.hidden) return { enter: 0, exit: 0, easing: "" };
    const style = getComputedStyle(root.value);
    const ms = (name: string): number => {
      const value = style.getPropertyValue(name).trim();
      return (Number.parseFloat(value) || 0) * (value.endsWith("ms") ? 1 : 1000);
    };
    const easing = style.getPropertyValue("--wf-ease").trim() || "ease-out";
    return { enter: ms("--wf-enter"), exit: ms("--wf-exit"), easing };
  }
  const partOf = (kind: "node" | "edge", id: string): Element | null | undefined =>
    root.value?.querySelector(`.vue-flow__${kind}[data-id="${CSS.escape(id)}"]`);

  /** Puts every node where the document has it, before anything is done with them. */
  function settle(): void {
    cancelAnimationFrame(frame);
    for (const [id, { to }] of going) {
      const n = findNode(id);
      if (n) n.position = { ...to };
    }
    going = new Map();
  }

  function glide(duration: number, easing: string): void {
    // Nothing but a clock with the theme's curve. The nodes are placed by it as by a drag, so their wires follow.
    const clock = new Animation(new KeyframeEffect(null, null, { duration, easing }));
    const step = (): void => {
      if (clock.playState === "idle") clock.play();
      const t = clock.effect?.getComputedTiming().progress;
      if (typeof t !== "number") {
        if (clock.playState === "finished") return settle();
      } else {
        for (const [id, { from, to }] of going) {
          const n = findNode(id);
          if (n) n.position = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
        }
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  /** Another graph is about to be drawn; the page still shows the last one. Returns where nodes start from. */
  function change(was: Shown, now: Shown): ReadonlyMap<string, XY> {
    cancelAnimationFrame(frame);
    going = new Map();
    const { enter, exit, easing } = times();
    if (!(enter > 0)) return new Map();
    for (const { id, position: to } of now.nodes) {
      const from = findNode(id)?.position;
      if (from && (from.x !== to.x || from.y !== to.y)) going.set(id, { from: { ...from }, to });
    }
    if (going.size > MOST) going = new Map();
    if (going.size) glide(enter, easing);

    const pictures: { key: string; el: Element; parent: Element; from: number }[] = [];
    const come: { kind: "node" | "edge"; id: string }[] = [];
    for (const [kind, before, after] of [
      ["node", was.nodes, now.nodes],
      ["edge", was.edges, now.edges],
    ] as const) {
      const old = new Set(before.map((n) => n.id));
      const next = new Set(after.map((n) => n.id));
      come.push(...after.flatMap(({ id }) => (old.has(id) ? [] : [{ kind, id }])));
      const gone = before.filter(({ id }) => !next.has(id));
      if (gone.length > MOST) continue;
      for (const { id } of gone) {
        const el = partOf(kind, id);
        const parent = (el?.closest("svg") ?? el)?.parentElement;
        if (el && parent)
          pictures.push({ key: `${kind} ${id}`, el: picture(el), parent, from: opacityOf(el) });
      }
    }
    // Nodes are drawn in one update and their wires, once measured, in the next.
    void nextTick(async () => {
      for (const { key, el, parent, from } of pictures) {
        parent.append(el);
        leaving.set(key, [...(leaving.get(key) ?? []), el]);
        const animation = fade(el, from, 0, exit, easing);
        animation.addEventListener("finish", () => {
          el.remove();
          if (leaving.get(key)?.includes(el)) leaving.delete(key);
        });
      }
      await nextTick();
      for (const { kind, id } of come) {
        // Undone while it was going, it turns around.
        const last = leaving.get(`${kind} ${id}`);
        const from = opacityOf(last?.[0]);
        last?.forEach((el) => el.remove());
        leaving.delete(`${kind} ${id}`);
        const el = come.length <= MOST && partOf(kind, id);
        if (el) fade(el, from, 1, enter, easing);
      }
    });
    return new Map([...going].map(([id, { from }]) => [id, from]));
  }

  /** Another graph in the place of the last. */
  function comeIn(): void {
    const { enter, easing } = times();
    const el = root.value?.querySelector(".vue-flow__transformationpane");
    if (el && enter > 0) fade(el, 0, 1, enter, easing);
  }

  onScopeDispose(() => cancelAnimationFrame(frame));
  return { change, settle, comeIn };
}
