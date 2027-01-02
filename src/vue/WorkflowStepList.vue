<script setup lang="ts">
import UIcon from "@nuxt/ui/components/Icon.vue";
import { computed, inject } from "vue";
import type { PortRef, Step } from "../core";
import { ROWS, samePort, usePage } from "./page";
import WorkflowStep from "./WorkflowStep.vue";

// The steps that follow one exec output, and the place for another at their end.
const {
  steps,
  list,
  inside = false,
} = defineProps<{
  steps: Step[];
  /** None in a block that only works out values: its one step stays alone. */
  list?: PortRef | undefined;
  inside?: boolean;
  /** For who can't see where it is: "Otherwise". */
  label?: string | undefined;
}>();
const { editor } = usePage();
const rows = inject(ROWS)!;
const m = editor.messages;
const more = computed(() =>
  !inside ? m.value.addStep : steps.length ? m.value.addStepHere : m.value.nothingHere,
);
const asked = computed(() => {
  const place = rows.adding.value?.place;
  return !!place && place.before === undefined && samePort(place.list, list);
});
</script>

<template>
  <ol class="wf-steps" data-flow :aria-label="label">
    <li v-for="s in steps" :key="s.node" :data-flow-id="s.node">
      <WorkflowStep :step="s" />
    </li>
    <li v-if="list && editor.canFollow(steps)" data-flow-id="add">
      <button
        type="button"
        class="wf-add"
        :data-list="`${list.node} ${list.port}`"
        :data-open="asked || undefined"
        :aria-haspopup="'listbox'"
        @click="rows.add({ list }, $event.currentTarget as Element)"
      >
        <UIcon name="i-lucide-plus" /><span>{{ more }}</span>
      </button>
    </li>
  </ol>
</template>
