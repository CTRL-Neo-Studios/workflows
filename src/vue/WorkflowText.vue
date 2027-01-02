<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, useTemplateRef, watch } from "vue";
import type { PortRef, TextPart } from "../core";
import { samePort, usePage } from "./page";
import type { InputPath, ValueOffer } from "./steps";
import WorkflowChip from "./WorkflowChip.vue";

// Text with values in it, typed as in a note. The browser edits it; Vue only draws the chips, each into a place of its
// own in the text, and the text is written again only when it isn't what the document says.
const { path, label } = defineProps<{ path: InputPath; label: string; needed?: boolean }>();
const emit = defineEmits<{ done: [] }>();
const { editor } = usePage();

const parts = computed(() => editor.text(path.at(-1)!));
const root = useTemplateRef<HTMLElement>("root");
interface Held {
  key: string;
  el: HTMLElement;
  from: PortRef;
}
const held = shallowRef<Held[]>([]);
let made = 0;
let composing = false;
const empty = ref(!parts.value.length);
/** Where among the parts each chip is. */
const places = computed(() => parts.value.flatMap((p, i) => (typeof p === "string" ? [] : [i])));

// The browser puts no caret beside a chip at the edge of a text, or between two: these characters without width do.
const EDGE = "\u200b";
const clean = (s: string): string => s.replaceAll(EDGE, "").replaceAll("\u00a0", " ");

function read(from: Node): TextPart[] {
  const out: TextPart[] = [];
  const say = (s: string): void => {
    const last = out.at(-1);
    if (typeof last === "string") out[out.length - 1] = last + s;
    else if (s) out.push(s);
  };
  for (const n of from.childNodes) {
    const key = n instanceof HTMLElement ? n.dataset.held : undefined;
    const chip = key === undefined ? undefined : held.value.find((h) => h.key === key);
    if (chip) out.push(chip.from);
    else if (n.nodeName === "BR") say("\n");
    else say(clean(n.textContent ?? ""));
  }
  return out;
}
/** All of it. A line break at the very end has a second one after it, for the caret. */
function readAll(): TextPart[] {
  const now = root.value ? read(root.value) : [];
  const last = now.at(-1);
  if (typeof last === "string" && root.value?.lastChild?.nodeName === "BR")
    now[now.length - 1] = last.slice(0, -1);
  return now.filter((p) => p !== "");
}
const equal = (a: readonly TextPart[], b: readonly TextPart[]): boolean =>
  a.length === b.length &&
  a.every((p, i) => {
    const q = b[i]!;
    return typeof p === "string" || typeof q === "string" ? p === q : samePort(p, q);
  });

function draw(now: readonly TextPart[]): void {
  if (!root.value) return;
  const before = [...held.value];
  const next: Held[] = [];
  const nodes: Node[] = [];
  for (const [i, p] of now.entries()) {
    if (typeof p === "string") {
      for (const [n, line] of p.split("\n").entries()) {
        if (n) nodes.push(document.createElement("br"));
        if (line) nodes.push(document.createTextNode(line));
      }
      if (i === now.length - 1 && p.endsWith("\n")) nodes.push(document.createElement("br"));
      continue;
    }
    if (typeof now[i - 1] !== "string") nodes.push(document.createTextNode(EDGE));
    // The same chip stays, with its menu open.
    const at = before.findIndex((h) => samePort(h.from, p));
    let chip = at < 0 ? undefined : before.splice(at, 1)[0];
    if (!chip) {
      const el = document.createElement("span");
      el.contentEditable = "false";
      chip = { key: String(made++), el, from: p };
      el.dataset.held = chip.key;
    }
    next.push(chip);
    nodes.push(chip.el);
    if (i === now.length - 1) nodes.push(document.createTextNode(EDGE));
  }
  root.value.replaceChildren(...nodes);
  held.value = next;
  empty.value = !now.length;
}
onMounted(() => draw(parts.value));
watch(
  parts,
  (now) => {
    if (!composing && !equal(now, readAll())) draw(now);
  },
  { flush: "post" },
);

function composed(): void {
  composing = false;
  send();
}
function send(): void {
  if (composing) return;
  const now = readAll();
  empty.value = !now.length;
  if (!now.length) root.value?.replaceChildren();
  editor.setText(path, now);
  remember();
}

// Where the caret was when the text lost it, as the parts on both sides of it: a value goes in between.
let split: [TextPart[], TextPart[]] | undefined;
function remember(): void {
  const el = root.value;
  const at = getSelection();
  if (!el || !at?.rangeCount || !el.contains(at.anchorNode)) return;
  const range = at.getRangeAt(0);
  const side = (start: boolean): TextPart[] => {
    const r = document.createRange();
    r.selectNodeContents(el);
    if (start) r.setEnd(range.startContainer, range.startOffset);
    else r.setStart(range.endContainer, range.endOffset);
    return read(r.cloneContents());
  };
  split = [side(true), side(false)];
}

/** The caret after the `n`th part. */
function caretAfter(n: number): void {
  const el = root.value;
  const chip = held.value[parts.value.slice(0, n).filter((p) => typeof p !== "string").length - 1];
  if (!el || !chip) return;
  const r = document.createRange();
  r.setStartAfter(chip.el);
  r.collapse(true);
  el.focus({ preventScroll: true });
  const at = getSelection();
  at?.removeAllRanges();
  at?.addRange(r);
}
async function insert(offer: ValueOffer): Promise<void> {
  const [before, after] = split ?? [parts.value, []];
  editor.useOffer(path, offer, { insert: [before, after] });
  await nextTick();
  await nextTick();
  caretAfter(before.length + 1);
}

/** The chip right before the caret, if any. */
function chipBefore(): string | undefined {
  const at = getSelection();
  const el = root.value;
  if (!el || !at?.isCollapsed || !at.anchorNode || !el.contains(at.anchorNode)) return undefined;
  const { anchorNode: n, anchorOffset: offset } = at;
  let prev: Node | null = n === el ? (el.childNodes[offset - 1] ?? null) : null;
  if (n instanceof Text && !clean(n.data.slice(0, offset))) prev = n.previousSibling;
  while (prev instanceof Text && !clean(prev.data)) prev = prev.previousSibling;
  return prev instanceof HTMLElement ? prev.dataset.held : undefined;
}

function onKeydown(event: KeyboardEvent): void {
  if (event.target !== root.value || event.isComposing) return;
  const mod = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();
  if (mod && (key === "z" || key === "y")) {
    if (key === "y" || event.shiftKey) editor.redo();
    else editor.undo();
  } else if (event.key === "Escape" || (event.key === "Enter" && !event.shiftKey && !mod))
    emit("done");
  else if (event.key === "Backspace") {
    const chip = chipBefore();
    if (chip === undefined) return event.stopPropagation();
    const at = held.value.findIndex((h) => h.key === chip);
    let n = -1;
    editor.setText(
      path,
      parts.value.filter((p) => typeof p === "string" || ++n !== at),
    );
  } else {
    // Arrows, letters and Delete are the text's own; a shortcut with ⌘ is for whoever listens further out.
    if (!mod) event.stopPropagation();
    return;
  }
  event.preventDefault();
  event.stopPropagation();
}
function onPaste(event: ClipboardEvent): void {
  event.preventDefault();
  event.stopPropagation();
  const lines = (event.clipboardData?.getData("text/plain") ?? "").replaceAll("\r", "").split("\n");
  for (const [i, line] of lines.entries()) {
    if (i) document.execCommand("insertLineBreak");
    if (line) document.execCommand("insertText", false, line);
  }
}

defineExpose({ insert, remember, focus: () => root.value?.focus({ preventScroll: true }) });
</script>

<template>
  <span
    ref="root"
    class="wf-text nodrag nopan"
    contenteditable="true"
    :spellcheck="false"
    role="textbox"
    aria-multiline="true"
    :aria-label="label"
    :data-hint="label"
    :data-empty="empty || undefined"
    :data-needed="needed || undefined"
    :data-only="(parts.length === 1 && held.length === 1) || undefined"
    :data-lead="(parts.length > 1 && typeof parts[0] !== 'string') || undefined"
    @input="send"
    @keydown="onKeydown"
    @keyup="remember"
    @pointerup="remember"
    @focus="remember"
    @paste="onPaste"
    @drop.prevent
    @compositionstart="composing = true"
    @compositionend="composed"
  /><Teleport v-for="(h, i) in held" :key="h.key" :to="h.el"
    ><WorkflowChip :path="path" :from="h.from" :part="places[i]"
  /></Teleport>
</template>
