// Places for the nodes of a graph, as its steps run: each list of steps left to right, the values a step uses above its
// left, and what a step runs itself in rows under it.
import type { DocumentV1, Graph } from "./document";
import { flowOf, readSteps, type Step } from "./steps";
import type { Analysis } from "./validate";

export interface Size {
  width: number;
  height: number;
}
export interface Spot {
  x: number;
  y: number;
}
interface Placed extends Spot, Size {}

const GAP = { x: 64, y: 44 };
const MARGIN = 16;

const overlaps = (a: Placed, b: Placed): boolean =>
  a.x < b.x + b.width + MARGIN &&
  b.x < a.x + a.width + MARGIN &&
  a.y < b.y + b.height + MARGIN &&
  b.y < a.y + a.height + MARGIN;

/** The first free place from `at` on, up or down. */
function free(at: Placed, placed: Iterable<Placed>, up: boolean): Placed {
  const all = [...placed];
  const box = { ...at };
  for (let hit = all.find((p) => overlaps(box, p)); hit; hit = all.find((p) => overlaps(box, p)))
    box.y = up ? hit.y - box.height - GAP.y / 2 : hit.y + hit.height + GAP.y / 2;
  return box;
}

/** Steps for a graph that can't be read as some: each node where its first wire leads to it. */
function roughly(graph: Graph, analysis: Analysis): Step[][] {
  const seen = new Set<string>();
  const next = (node: string, port: string): string | undefined =>
    graph.edges.find((e) => e.from.node === node && e.from.port === port)?.to.node;
  const list = (first: string | undefined): Step[] => {
    const steps: Step[] = [];
    for (let id = first; id !== undefined && !seen.has(id);) {
      const ports = analysis.ports(id);
      if (!ports) break;
      seen.add(id);
      const step: Step = { node: id, blocks: [] };
      steps.push(step);
      const flow = flowOf(ports);
      const on: string | undefined = flow.next === undefined ? undefined : next(id, flow.next);
      for (const port of flow.blocks) {
        // Breadth is in the blocks; a hostile depth is cut off, and its nodes are placed with the loose ones.
        if (seen.size < 2000) step.blocks.push({ port, steps: list(next(id, port)) });
      }
      id = on;
    }
    return steps;
  };
  return graph.nodes.flatMap((n) =>
    analysis.ports(n.id)?.manifest.mode === "event" ? [list(n.id)] : [],
  );
}

/**
 * Where each node of a graph goes, by the nodes' sizes. With `keep`, those stay where they are and only the others are
 * placed, near what leads to them or uses them. No node covers another.
 */
export function layoutGraph(
  doc: DocumentV1,
  analysis: Analysis,
  graphId: string,
  sizeOf: (node: string) => Size,
  keep: Readonly<Record<string, Spot>> = {},
): Record<string, Spot> {
  const graph = doc.program.functions.find((f) => f.id === graphId)?.graph ?? doc.program.graph;
  const steps = readSteps(doc, analysis, graphId);
  const lists: Step[][] =
    "reason" in steps
      ? roughly(graph, analysis)
      : steps.starts.map((s) => [{ node: s.node, blocks: [] }, ...s.steps]);
  const placed = new Map<string, Placed>();
  for (const n of graph.nodes) {
    const at = keep[n.id];
    if (at) placed.set(n.id, { ...at, ...sizeOf(n.id) });
  }
  const around = placed.size > 0;
  const seen = new Set(placed.keys());
  type Boxes = Map<string, Placed>;
  const top = (boxes: Boxes): number => Math.min(...[...boxes.values()].map((b) => b.y));
  const bottom = (boxes: Boxes): number =>
    Math.max(...[...boxes.values()].map((b) => b.y + b.height));

  /** The values a node uses above its left, and theirs left of them. */
  const values = (id: string, boxes: Boxes, depth = 0): void => {
    const own = boxes.get(id)!;
    for (const e of graph.edges) {
      if (e.to.node !== id || seen.has(e.from.node)) continue;
      const mode = analysis.ports(e.from.node)?.manifest.mode;
      if (mode !== "pure" && mode !== "once") continue;
      const size = sizeOf(e.from.node);
      const at = {
        x: own.x - size.width - GAP.x / 2,
        y: depth ? own.y : own.y - size.height - GAP.y,
        ...size,
      };
      seen.add(e.from.node);
      boxes.set(e.from.node, free(at, boxes.values(), true));
      if (depth < 200) values(e.from.node, boxes, depth + 1);
    }
  };

  /** A list of steps, its first at 0, 0, with everything in them. */
  const arrange = (list: readonly Step[]): Boxes => {
    const boxes: Boxes = new Map();
    let x = 0;
    for (const s of list) {
      if (seen.has(s.node)) continue;
      seen.add(s.node);
      const size = sizeOf(s.node);
      boxes.set(s.node, { x, y: 0, ...size });
      x += size.width + GAP.x;
    }
    for (const s of list) if (boxes.has(s.node)) values(s.node, boxes);
    for (const s of list)
      for (const b of s.blocks) {
        const box = boxes.get(s.node);
        if (!box || !b.steps.length) continue;
        const inside = arrange(b.steps);
        if (inside.size)
          merge(boxes, inside, box.x + box.width / 2, bottom(boxes) + GAP.y - top(inside));
      }
    return boxes;
  };
  const merge = (into: Boxes, from: Boxes, x: number, y: number): void => {
    for (const [id, b] of from) into.set(id, { ...b, x: b.x + x, y: b.y + y });
  };

  if (around) {
    // One by one, after what leads to each or under what runs it.
    const put = (list: readonly Step[], from: Spot): void => {
      let { x, y } = from;
      for (const s of list) {
        if (!seen.has(s.node)) {
          seen.add(s.node);
          placed.set(s.node, free({ x, y, ...sizeOf(s.node) }, placed.values(), false));
        }
        const box = placed.get(s.node)!;
        values(s.node, placed);
        x = box.x + box.width + GAP.x;
        y = box.y;
        for (const b of s.blocks)
          put(b.steps, { x: box.x + box.width / 2, y: box.y + box.height + GAP.y });
      }
    };
    for (const list of lists) put(list, { x: 0, y: bottom(placed) + GAP.y * 2 });
  } else
    for (const list of lists) {
      const boxes = arrange(list);
      if (boxes.size)
        merge(placed, boxes, 0, placed.size ? bottom(placed) + GAP.y * 2 - top(boxes) : 0);
    }

  // Whatever nothing leads to, in a row of its own below.
  const loose: Step[] = graph.nodes.flatMap((n) => {
    const mode = analysis.ports(n.id)?.manifest.mode;
    return seen.has(n.id) || mode === "pure" || mode === "once" ? [] : [{ node: n.id, blocks: [] }];
  });
  const rest = arrange(loose);
  const unused = graph.nodes.filter((n) => !seen.has(n.id));
  const left = arrange(unused.map((n) => ({ node: n.id, blocks: [] })));
  for (const boxes of [rest, left])
    if (boxes.size)
      merge(placed, boxes, 0, placed.size ? bottom(placed) + GAP.y * 2 - top(boxes) : 0);
  return Object.fromEntries(
    [...placed].map(([id, p]) => [id, { x: Math.round(p.x), y: Math.round(p.y) }]),
  );
}
