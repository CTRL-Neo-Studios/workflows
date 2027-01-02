<script setup lang="ts">
import UButton from "@nuxt/ui/components/Button.vue";
import UIcon from "@nuxt/ui/components/Icon.vue";
import UPopover from "@nuxt/ui/components/Popover.vue";
import {
  computed,
  nextTick,
  onBeforeUnmount,
  provide,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from "vue";
import { eachStep, type StepPlace } from "../core";
import type { PaletteEntry, WidgetSlotProps, WorkflowEditor } from "./editor";
import { PAGE, ROWS } from "./page";
import { typeName } from "./theme";
import WorkflowSignature from "./WorkflowSignature.vue";
import WorkflowStepList from "./WorkflowStepList.vue";
import WorkflowStepMenu from "./WorkflowStepMenu.vue";
import WorkflowVariable from "./WorkflowVariable.vue";

// The open graph as a page of sentences. Only for one that can be read as steps (`editor.steps`).
const { editor, title = "" } = defineProps<{
  editor: WorkflowEditor;
  title?: string | undefined;
}>();
const emit = defineEmits<{ canvas: [node?: string] }>();
const slots = defineSlots<{ widget?(props: WidgetSlotProps): unknown }>();
const m = editor.messages;

const steps = computed(() => ("reason" in editor.steps.value ? undefined : editor.steps.value));
const all = computed(() => (steps.value ? eachStep(steps.value) : []));
const program = computed(() => editor.document.value.program);
const block = computed(() => program.value.functions.find((f) => f.id === editor.graphId.value));
const capabilities = computed(() => {
  const used = editor.analysis.value.capabilities;
  return editor.manifest.capabilities.filter((c) => used.has(c.id));
});
/** How the language says a workflow starts, for a page that has no start yet. */
const start = computed(() => editor.manifest.nodes.find((n) => n.mode === "event"));
const loose = computed(() => (steps.value?.loose ?? []).map((id) => editor.title(id)).join(", "));
const variables = computed(() => [...(block.value?.locals ?? []), ...program.value.variables]);
const madeVariable = ref<string>();

provide(PAGE, { editor, widget: slots.widget as never, lit: ref<string>() });

// ---- Selection and keyboard ----

const page = useTemplateRef<HTMLElement>("page");
const selection = editor.selection;
const rowOf = (id: string): HTMLElement | null | undefined =>
  page.value?.querySelector<HTMLElement>(`[data-step="${CSS.escape(id)}"]`);

async function focus(id: string, field: boolean | "gap" = false): Promise<void> {
  selection.value = [id];
  await nextTick();
  await nextTick();
  const row = rowOf(id);
  // What has to be filled in; the settings under a step can wait.
  const first = (what: string): HTMLElement | undefined =>
    [...(row?.querySelectorAll<HTMLElement>(what) ?? [])].find((el) => !el.closest(".wf-more"));
  const gap = field
    ? (first(".wf-text[data-empty], .wf-gap") ?? (field === "gap" ? undefined : first(".wf-field")))
    : undefined;
  (gap ?? row)?.focus({ preventScroll: true });
  row?.scrollIntoView({ block: "nearest" });
}
/** A row that moved or went away took the keyboard with it. */
async function hold(): Promise<void> {
  await nextTick();
  await nextTick();
  if (page.value?.contains(document.activeElement)) return;
  (rowOf(selection.value.at(-1) ?? "") ?? page.value)?.focus({ preventScroll: true });
}
/** From one step to another, all those between them in the same list. */
function range(to: string): string[] {
  const from = all.value.find((x) => x.step.node === selection.value[0]);
  const end = from?.siblings.findIndex((s) => s.node === to) ?? -1;
  if (!from || end < 0) return [to];
  const nodes = from.siblings
    .slice(Math.min(from.index, end), Math.max(from.index, end) + 1)
    .map((s) => s.node);
  return end < from.index ? nodes.toReversed() : nodes;
}

const inField = (el: EventTarget | null): boolean =>
  el instanceof Element &&
  !!el.closest("input, textarea, select, [contenteditable=true], .wf-menu");

function onClick(event: MouseEvent): void {
  const el = event.target as Element;
  const row = el.closest<HTMLElement>("[data-step]");
  if (!row || el.closest(".wf-menu, .wf-actions")) return;
  const id = row.dataset.step!;
  if (event.shiftKey && selection.value.length) selection.value = range(id);
  else if (el.closest("button, input, select, .wf-text, [role=switch], .wf-control"))
    selection.value = [id];
  else void focus(id);
}

function remove(ids: readonly string[]): void {
  const first = all.value.find((x) => x.step.node === ids[0]);
  const next =
    first?.siblings.find((s, i) => i > first.index && !ids.includes(s.node)) ??
    first?.siblings[first.index - 1];
  editor.removeSteps(ids);
  const there = next && editor.ports(next.node) ? next.node : undefined;
  if (there) void focus(there);
  else {
    selection.value = [];
    page.value?.focus({ preventScroll: true });
  }
}
const afterStep = (id: string): StepPlace | undefined => {
  const at = all.value.find((x) => x.step.node === id);
  const before = at?.siblings[at.index + 1]?.node;
  return at?.list && { list: at.list, ...(before !== undefined && { before }) };
};
const pastePlace = (): StepPlace | undefined => {
  const last = selection.value.at(-1);
  const s = steps.value?.starts.find((x) => x.port !== undefined);
  return last ? afterStep(last) : s && { list: { node: s.node, port: s.port! } };
};

async function onKeydown(event: KeyboardEvent): Promise<void> {
  if (event.defaultPrevented || inField(event.target)) return;
  const mod = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();
  const ids = [...selection.value];
  const on = ids.at(-1);
  const order = all.value.map((x) => x.step.node);
  const down = { ArrowDown: 1, ArrowUp: -1 }[event.key] as 1 | -1 | undefined;
  const row = (event.target as Element).closest("[data-step]");
  if (mod && (key === "z" || key === "y")) {
    (key === "y" || event.shiftKey ? editor.redo : editor.undo)();
    void hold();
  } else if (mod && (key === "c" || key === "x") && on) {
    await editor.copyToClipboard(ids.flatMap((id) => editor.nodesOf(id)));
    if (key === "x") remove(ids);
  } else if (mod && key === "v") {
    event.preventDefault();
    const clip = await editor.readClip();
    const place = pastePlace();
    const first = clip && place && editor.pasteSteps(clip, place);
    if (first) void focus(first);
  } else if (mod && key === "d" && on) act(on, "duplicate");
  else if (mod || !(row || event.target === page.value)) return;
  else if (down && event.altKey && on) {
    if (editor.nudgeStep(on, down)) void focus(on);
  } else if (down && event.shiftKey && on) {
    const at = all.value.find((x) => x.step.node === on);
    const next = at?.siblings[at.index + down]?.node;
    if (next) selection.value = range(next);
  } else if (down) {
    const next =
      order[on === undefined ? (down > 0 ? 0 : order.length - 1) : order.indexOf(on) + down];
    if (next) void focus(next);
  } else if (event.target !== row && event.target !== page.value) return;
  else if (event.key === "Enter") {
    const at = on ? rowOf(on) : page.value?.querySelector(".wf-add");
    add(on ? afterStep(on) : undefined, at ?? page.value!);
  } else if ((event.key === "Backspace" || event.key === "Delete") && on) remove(ids);
  else if (event.key === "Escape") selection.value = [];
  else return;
  event.preventDefault();
}

// A step something tried to run without: into its first gap.
watch(
  () => [editor.focused.value, editor.told.value] as const,
  ([at, told]) => {
    // The innermost: a loop's own nodes are those of its steps too.
    const step =
      at &&
      all.value.findLast(
        (x) => x.step.node === at.node || editor.nodesOf(x.step.node).includes(at.node),
      );
    if (step) void focus(step.step.node, told === step.step.node);
  },
);

// ---- Adding ----

const adding = shallowRef<{ place: StepPlace | undefined; at: Element }>();
const open = computed({
  get: () => !!adding.value,
  set: (on) => !on && (adding.value = undefined),
});
function add(place: StepPlace | undefined, at: Element): void {
  adding.value = { place, at };
}
function pick(entry: Pick<PaletteEntry, "type" | "init">): string | undefined {
  const place = adding.value?.place;
  adding.value = undefined;
  const id = editor.addStep(place, entry);
  if (id) void focus(id, true);
  return id;
}
function newVariable(): void {
  const id = editor.addVariable(editor.graphId.value !== "main");
  if (pick({ type: "core.set", init: { ref: id } })) madeVariable.value = id;
}
function newBlock(): void {
  const id = editor.addFunction();
  if (pick({ type: "core.call", init: { ref: id } })) editor.graphId.value = id;
}

function act(id: string, what: "duplicate" | "block" | "canvas" | "remove"): void {
  const ids = selection.value.includes(id) ? [...selection.value] : [id];
  if (what === "remove") remove(ids);
  else if (what === "canvas") emit("canvas", id);
  else if (what === "duplicate") {
    const copies = ids.flatMap((x) => editor.duplicateStep(x) ?? []);
    if (copies.at(-1)) void focus(copies.at(-1)!);
  } else {
    const made = editor.makeBlock(ids.flatMap((x) => editor.nodesOf(x)));
    if ("call" in made) void focus(made.call);
    else refused.value = made.error;
  }
}
const refused = ref<string>();
watch(
  () => editor.document.value.program,
  () => (refused.value = undefined),
  { deep: true },
);

// ---- Moving by the grip: rows are found by where they are, and a line shows where the step will go ----

const drop = shallowRef<{ place: StepPlace; top: number; left: number; width: number }>();
const dragged = ref<string>();
let stop: (() => void) | undefined;
function grab(id: string, event: PointerEvent): void {
  if (event.button !== 0 || !page.value) return;
  event.preventDefault();
  void focus(id);
  const el = page.value;
  const scroller = scrollerOf(el);
  const from = { x: event.clientX, y: event.clientY };
  const mine = new Set(editor.nodesOf(id));
  let y = event.clientY;
  let frame = 0;
  const find = (): void => {
    const box = el.getBoundingClientRect();
    const rows = [...el.querySelectorAll<HTMLElement>("[data-step], [data-list]")].filter(
      (r) => !mine.has(r.dataset.step ?? r.dataset.list!.split(" ")[0]!),
    );
    let best: { r: HTMLElement; box: DOMRect; far: number } | undefined;
    for (const r of rows) {
      const b = r.getBoundingClientRect();
      const far = y < b.top ? b.top - y : y > b.bottom ? y - b.bottom : 0;
      if (!best || far < best.far) best = { r, box: b, far };
    }
    if (!best) return void (drop.value = undefined);
    const { r, box: b } = best;
    let place: StepPlace | undefined;
    let top = b.top;
    if (r.dataset.step) {
      const at = all.value.find((x) => x.step.node === r.dataset.step);
      if (!at?.list) return void (drop.value = undefined);
      const below = y > b.top + b.height / 2;
      const into = at.step.blocks[0];
      if (!below) place = { list: at.list, before: at.step.node };
      else if (into) {
        const before = into.steps[0]?.node;
        place = {
          list: { node: at.step.node, port: into.port },
          ...(before !== undefined && { before }),
        };
      } else place = afterStep(at.step.node);
      if (below) top = b.bottom;
    } else {
      const [node, port] = r.dataset.list!.split(" ") as [string, string];
      place = { list: { node, port } };
    }
    drop.value = place && {
      place,
      top: top - box.top - 1,
      left: b.left - box.left,
      width: b.width,
    };
  };
  const scroll = (): void => {
    const b = scroller.getBoundingClientRect();
    const by = y < b.top + 56 ? y - b.top - 56 : y > b.bottom - 56 ? y - b.bottom + 56 : 0;
    if (by) {
      scroller.scrollTop += by / 5;
      find();
    }
    frame = requestAnimationFrame(scroll);
  };
  const move = (e: PointerEvent): void => {
    y = e.clientY;
    if (!dragged.value && Math.hypot(e.clientX - from.x, y - from.y) < 4) return;
    if (!dragged.value) {
      dragged.value = id;
      frame = requestAnimationFrame(scroll);
    }
    find();
  };
  const end = (e?: Event): void => {
    cancelAnimationFrame(frame);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", key, true);
    const to = drop.value?.place;
    drop.value = undefined;
    const moved = dragged.value;
    dragged.value = undefined;
    stop = undefined;
    if (e && moved && to) {
      editor.moveStep(id, to);
      void focus(id);
    }
  };
  const cancel = (): void => end();
  const key = (e: KeyboardEvent): void => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    end();
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", key, true);
  stop = end;
}
function scrollerOf(el: Element): Element {
  for (let at: Element | null = el; at; at = at.parentElement)
    if (/auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
  return document.documentElement;
}
onBeforeUnmount(() => stop?.());

provide(ROWS, {
  selected: (id) => selection.value.includes(id),
  reached: (id) => id === (selection.value.at(-1) ?? all.value[0]?.step.node),
  add,
  adding,
  grab,
  focus: (id, field) => void focus(id, field),
  act,
});

const startLook = computed(() => editor.look(start.value?.type ?? ""));
const startOf = (id: string) =>
  editor.look(editor.graph.value.nodes.find((n) => n.id === id)?.type ?? "");
</script>

<template>
  <div
    ref="page"
    class="wf-page"
    tabindex="-1"
    :data-dragging="dragged"
    @click="onClick"
    @keydown="onKeydown"
  >
    <template v-if="block">
      <button type="button" class="wf-back" @click="editor.graphId.value = 'main'">
        <UIcon name="i-lucide-chevron-left" /><span>{{ title || m.main }}</span>
      </button>
      <input
        class="wf-title"
        :aria-label="m.name"
        :value="block.name"
        @input="
          editor.updateFunction(block.id, { name: ($event.target as HTMLInputElement).value })
        "
      />
      <WorkflowSignature :key="block.id" :editor="editor" :id="block.id" class="wf-signature" />
    </template>
    <template v-else>
      <h1 v-if="title" class="wf-title">{{ title }}</h1>
      <p v-if="capabilities.length" class="wf-can">
        <span v-for="c in capabilities" :key="c.id" :title="c.description">
          <UIcon :name="c.mutates ? 'i-lucide-pencil' : 'i-lucide-eye'" />{{ c.label }}
        </span>
      </p>
    </template>

    <template v-if="steps">
      <section v-for="s in steps.starts" :key="`${s.node} ${s.port}`">
        <div
          v-if="s.port"
          class="wf-step"
          data-start
          :style="startOf(s.node).color ? { '--wf-cat': startOf(s.node).color } : {}"
        >
          <span class="wf-dot"><UIcon :name="startOf(s.node).icon" /></span>
          <div class="wf-say">{{ editor.title(s.node) }}</div>
        </div>
        <WorkflowStepList
          :steps="s.steps"
          :list="s.port === undefined ? undefined : { node: s.node, port: s.port }"
        />
      </section>
      <section v-if="!steps.starts.length && start">
        <div
          class="wf-step"
          data-start
          :style="startLook.color ? { '--wf-cat': startLook.color } : {}"
        >
          <span class="wf-dot"><UIcon :name="startLook.icon" /></span>
          <div class="wf-say">{{ start.label }}</div>
        </div>
        <button
          type="button"
          class="wf-add"
          @click="add(undefined, $event.currentTarget as Element)"
        >
          <UIcon name="i-lucide-plus" /><span>{{ m.addStep }}</span>
        </button>
      </section>
    </template>

    <p v-if="refused" class="wf-help" role="alert">{{ refused }}</p>
    <p v-if="loose" class="wf-loose">
      {{ m.loose(loose) }}
      <UButton
        color="neutral"
        variant="soft"
        size="xs"
        :label="m.showOnCanvas"
        @click="emit('canvas', steps?.loose[0])"
      />
    </p>

    <section v-if="variables.length" class="wf-made">
      <h2>{{ m.categoryVariables }}</h2>
      <UPopover
        v-for="v in variables"
        :key="v.id"
        :open="madeVariable === v.id"
        :content="{ align: 'start' }"
        @update:open="madeVariable = $event ? v.id : undefined"
      >
        <button type="button" class="wf-item">
          <UIcon name="i-lucide-variable" /><span>{{ v.name }}</span
          ><small>{{ typeName(editor, v.type) }}</small>
        </button>
        <template #content>
          <div class="w-72 p-3"><WorkflowVariable :editor="editor" :id="v.id" /></div>
        </template>
      </UPopover>
    </section>
    <section v-if="!block && program.functions.length" class="wf-made">
      <h2>{{ m.categoryFunctions }}</h2>
      <button
        v-for="f in program.functions"
        :key="f.id"
        type="button"
        class="wf-item"
        @click="editor.graphId.value = f.id"
      >
        <UIcon name="i-lucide-puzzle" /><span>{{ f.name }}</span>
      </button>
    </section>

    <div
      v-if="drop"
      class="wf-drop"
      :style="{ top: `${drop.top}px`, left: `${drop.left}px`, width: `${drop.width}px` }"
    />
    <UPopover
      v-model:open="open"
      :reference="adding?.at as HTMLElement"
      :content="{ align: 'start' }"
    >
      <template #content>
        <WorkflowStepMenu
          :editor="editor"
          :entries="editor.stepEntries(adding?.place)"
          create
          @pick="pick"
          @variable="newVariable"
          @block="newBlock"
          @close="adding = undefined"
        />
      </template>
    </UPopover>
  </div>
</template>
