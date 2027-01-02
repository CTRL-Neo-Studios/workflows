<script setup lang="ts">
import type { ContextMenuItem } from "@nuxt/ui";
import UButton from "@nuxt/ui/components/Button.vue";
import UIcon from "@nuxt/ui/components/Icon.vue";
import { computed, nextTick, useTemplateRef, watch } from "vue";
import type { MenuTarget, WidgetSlotProps, WorkflowEditor } from "./editor";
import WorkflowCanvas from "./WorkflowCanvas.vue";
import WorkflowSteps from "./WorkflowSteps.vue";
import type { WorkflowView } from "./WorkflowViews.vue";

// A workflow in both its views, one at a time, and what floats over them: a run that's stopped at a step, and the host's
// report of the last one.
const {
  editor,
  title,
  top = 0,
  menu,
} = defineProps<{
  editor: WorkflowEditor;
  /** Above the steps: what the workflow is called. */
  title?: string | undefined;
  /** Space the host's own header takes over the top, in px. */
  top?: number;
  menu?: (target: MenuTarget, items: ContextMenuItem[][]) => ContextMenuItem[][];
}>();
const view = defineModel<WorkflowView>("view", { default: "steps" });
const snap = defineModel<boolean>("snap", { default: false });
const minimap = defineModel<boolean>("minimap", { default: false });
const slots = defineSlots<{
  widget?(props: WidgetSlotProps): unknown;
  selection?(props: { nodes: string[] }): unknown;
  /** At the bottom, over either view: how the last run went. */
  report?(): unknown;
}>();
const m = editor.messages;

const reason = computed(() =>
  "reason" in editor.steps.value ? editor.steps.value.reason : undefined,
);
const canvas = computed(() => view.value === "canvas" || !!reason.value);
const paused = computed(() => editor.pausedAt.value);
const scroller = useTemplateRef<HTMLElement>("scroller");

async function toCanvas(node?: string): Promise<void> {
  view.value = "canvas";
  await nextTick();
  if (node) editor.focus(node);
}
function resume(): void {
  editor.stepping.value = false;
  editor.step();
}
watch(editor.graphId, () => scroller.value?.scrollTo({ top: 0 }));
</script>

<template>
  <div class="wf-workbench" :style="{ '--wf-top': `${top}px` }">
    <WorkflowCanvas
      v-if="canvas"
      v-model:snap="snap"
      v-model:minimap="minimap"
      :editor="editor"
      :menu="menu"
      :top="top"
    >
      <template v-if="slots.widget" #widget="w"><slot name="widget" v-bind="w" /></template>
      <template v-if="slots.selection" #selection="s"
        ><slot name="selection" v-bind="s"
      /></template>
      <template v-if="reason" #notice>{{ m.onlyCanvas[reason] }}</template>
    </WorkflowCanvas>
    <div v-else ref="scroller" class="wf-scroll">
      <WorkflowSteps :editor="editor" :title="title" @canvas="toCanvas">
        <template v-if="slots.widget" #widget="w"><slot name="widget" v-bind="w" /></template>
      </WorkflowSteps>
    </div>
    <div class="wf-floor" :data-canvas="canvas || undefined">
      <div v-if="paused" class="wf-float wf-paused" role="status">
        <UIcon name="i-lucide-circle-pause" /><span>{{ m.pausedBefore(editor.said(paused)) }}</span>
        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          icon="i-lucide-step-forward"
          :label="m.step"
          @click="editor.step()"
        />
        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          icon="i-lucide-play"
          :label="m.resume"
          @click="resume"
        />
      </div>
      <slot name="report" />
    </div>
  </div>
</template>
