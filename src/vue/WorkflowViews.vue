<script setup lang="ts">
import UIcon from "@nuxt/ui/components/Icon.vue";
import { computed } from "vue";
import type { WorkflowEditor } from "./editor";

/** The two ways to look at a workflow. */
export type WorkflowView = "steps" | "canvas";

// The switch between them, for the host's header.
const { editor } = defineProps<{ editor: WorkflowEditor }>();
const view = defineModel<WorkflowView>({ required: true });
const m = editor.messages;
const reason = computed(() =>
  "reason" in editor.steps.value ? editor.steps.value.reason : undefined,
);
const shown = computed(() => (reason.value ? "canvas" : view.value));
</script>

<template>
  <div class="wf-switcher" role="group">
    <button
      type="button"
      :aria-pressed="shown === 'steps'"
      :disabled="!!reason"
      :title="reason && m.onlyCanvas[reason]"
      @click="view = 'steps'"
    >
      <UIcon name="i-lucide-list" /><span>{{ m.steps }}</span>
    </button>
    <button type="button" :aria-pressed="shown === 'canvas'" @click="view = 'canvas'">
      <UIcon name="i-lucide-workflow" /><span>{{ m.canvas }}</span>
    </button>
  </div>
</template>
