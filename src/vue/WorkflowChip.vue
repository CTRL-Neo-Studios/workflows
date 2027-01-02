<script setup lang="ts">
import UIcon from "@nuxt/ui/components/Icon.vue";
import { computed } from "vue";
import type { PortRef } from "../core";
import { usePage } from "./page";
import type { InputPath } from "./steps";
import WorkflowSentence from "./WorkflowSentence.vue";
import WorkflowValuePicker from "./WorkflowValuePicker.vue";

// A value in a sentence, by its name; pressing it offers others. One worked out right here shows its own sentence, with
// its fields, once: further in, and inside a text, it goes by a few words, and its menu has the fields.
const {
  path,
  from,
  part,
  open = false,
} = defineProps<{
  path: InputPath;
  from: PortRef;
  /** Its place among the parts of a text. */
  part?: number | undefined;
  open?: boolean;
}>();
const { editor, lit } = usePage();
const view = computed(() => editor.view(from, path[0]));
const text = computed(() => {
  const { missing, label } = view.value;
  return missing ? editor.messages.value.missing(label, missing) : label;
});
</script>

<template>
  <span
    class="wf-chip"
    :data-missing="view.missing"
    :data-open="open || undefined"
    :style="view.color ? { '--wf-cat': view.color } : {}"
    @pointerenter="lit = view.work ? undefined : from.node"
    @pointerleave="lit = undefined"
  >
    <WorkflowValuePicker :path="path" :from="from" :part="part" :sentence="!open">
      <button
        type="button"
        class="wf-chip-button nodrag"
        :aria-label="text"
        :title="view.missing && text"
      >
        <UIcon :name="view.missing ? 'i-lucide-circle-alert' : view.icon" />
        <span v-if="!open">{{ view.label }}</span>
      </button>
    </WorkflowValuePicker>
    <WorkflowSentence v-if="open" :node="from.node" :path="path" :deep="1" />
  </span>
</template>
