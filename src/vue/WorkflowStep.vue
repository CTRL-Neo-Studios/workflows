<script setup lang="ts">
import UButton from "@nuxt/ui/components/Button.vue";
import UDropdownMenu from "@nuxt/ui/components/DropdownMenu.vue";
import UIcon from "@nuxt/ui/components/Icon.vue";
import type { DropdownMenuItem } from "@nuxt/ui";
import { computed, inject } from "vue";
import type { Step } from "../core";
import { ROWS, usePage } from "./page";
import WorkflowSentence from "./WorkflowSentence.vue";
import WorkflowStepList from "./WorkflowStepList.vue";

// One step: its sentence, what it gives, what it did in the last run, and under it the steps it runs itself.
const { step } = defineProps<{ step: Step }>();
const { editor, lit } = usePage();
const rows = inject(ROWS)!;
const m = editor.messages;

const id = computed(() => step.node);
const type = computed(() => editor.graph.value.nodes.find((n) => n.id === id.value)?.type ?? "");
const look = computed(() => editor.look(type.value));
const selected = computed(() => rows.selected(id.value));
const told = computed(() => editor.told.value === id.value);
const problems = computed(() =>
  editor.stepProblems(id.value).filter((p) => told.value || !p.unfilled),
);
const outcome = computed(() => editor.outcome(id.value));
const going = computed(() => editor.active.value.has(id.value));
const paused = computed(() => editor.pausedAt.value === id.value);
/** What it leaves for others, by the names they know it by. */
const gives = computed(() => {
  const names = (editor.ports(id.value)?.outputs ?? []).map(
    ([port]) => editor.view({ node: id.value, port }).label,
  );
  return names.length ? m.value.gives(names.join(", ")) : "";
});
const fixed = computed(
  () => type.value === "core.return" && !editor.ports(id.value)?.execIn.length,
);
const actions = computed<DropdownMenuItem[][]>(() => [
  [
    {
      label: m.value.duplicate,
      icon: "i-lucide-copy-plus",
      kbds: ["meta", "d"],
      onSelect: () => rows.act(id.value, "duplicate"),
    },
    {
      label: m.value.makeBlock,
      icon: "i-lucide-puzzle",
      onSelect: () => rows.act(id.value, "block"),
    },
    {
      label: m.value.showOnCanvas,
      icon: "i-lucide-workflow",
      onSelect: () => rows.act(id.value, "canvas"),
    },
  ],
  [
    {
      label: m.value.deleteStep,
      icon: "i-lucide-trash-2",
      color: "error",
      kbds: ["delete"],
      onSelect: () => rows.act(id.value, "remove"),
    },
  ],
]);
const blocks = computed(() =>
  step.blocks.map((b) => ({
    ...b,
    label: editor.blockLabel(id.value, b.port),
    list: { node: id.value, port: b.port },
  })),
);
</script>

<template>
  <div
    class="wf-step"
    :data-step="id"
    :data-selected="selected || undefined"
    :data-lit="lit === id || undefined"
    :data-going="going || undefined"
    :data-paused="paused || undefined"
    role="group"
    :aria-label="editor.said(id)"
    :tabindex="rows.reached(id) ? 0 : -1"
    :aria-current="paused || going ? 'step' : undefined"
    @focus="selected || rows.focus(id)"
    :style="look.color ? { '--wf-cat': look.color } : {}"
  >
    <span
      v-if="!fixed"
      class="wf-grip"
      :title="m.moveStep"
      aria-hidden="true"
      @pointerdown="rows.grab(id, $event)"
    >
      <UIcon name="i-lucide-grip-vertical" />
    </span>
    <span class="wf-dot"><UIcon :name="look.icon" /></span>
    <div class="wf-say">
      <WorkflowSentence :node="id" :full="selected" :told="told" @done="rows.focus(id)" />
      <span v-if="gives" class="wf-gives">{{ gives }}</span>
      <p v-for="p in problems" :key="p.text" class="wf-help" role="alert">{{ p.text }}</p>
      <p v-if="outcome?.fault" class="wf-help" data-fault>{{ outcome.fault }}</p>
    </div>
    <div class="wf-end">
      <span v-if="outcome && !outcome.fault && !going" class="wf-got" :title="outcome.text">
        <UIcon name="i-lucide-check" /><span>{{ outcome.text }}</span>
      </span>
      <UDropdownMenu v-if="!fixed" :items="actions" size="sm" :content="{ align: 'end' }">
        <UButton
          color="neutral"
          variant="ghost"
          size="xs"
          icon="i-lucide-ellipsis"
          class="wf-actions"
          :aria-label="m.moreActions"
        />
      </UDropdownMenu>
    </div>
  </div>
  <div v-if="blocks.length" class="wf-inside">
    <template v-for="b in blocks" :key="b.port">
      <p v-if="b.label" class="wf-branch">{{ b.label }}</p>
      <WorkflowStepList :steps="b.steps" :list="b.list" :label="b.label" inside />
    </template>
  </div>
</template>
