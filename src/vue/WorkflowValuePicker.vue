<script setup lang="ts">
import UPopover from "@nuxt/ui/components/Popover.vue";
import { inject, ref } from "vue";
import type { PortRef } from "../core";
import { ROWS } from "./page";
import type { InputPath, ValueOffer } from "./steps";
import WorkflowValueMenu from "./WorkflowValueMenu.vue";

// The menu of values of an input, behind whatever is pressed for it.
const { path } = defineProps<{
  path: InputPath;
  from?: PortRef | undefined;
  part?: number | undefined;
  sentence?: boolean;
}>();
const emit = defineEmits<{ offer: [ValueOffer] }>();
const rows = inject(ROWS, undefined);
const open = ref(false);
let chosen = false;
function onOpen(on: boolean): void {
  if (on) chosen = false;
}
/** What was pressed may be gone by now: on to the next thing to fill in, or to the step. */
function done(): void {
  chosen = true;
  open.value = false;
  rows?.focus(path[0]!.node, "gap");
}
function offer(o: ValueOffer): void {
  chosen = true;
  open.value = false;
  emit("offer", o);
}
</script>

<template>
  <UPopover
    v-model:open="open"
    :content="{ align: 'start', onCloseAutoFocus: (e: Event) => chosen && e.preventDefault() }"
    @update:open="onOpen"
  >
    <slot />
    <template #content>
      <WorkflowValueMenu
        :path="path"
        :from="from"
        :part="part"
        :sentence="sentence"
        @done="done"
        @offer="offer"
      />
    </template>
  </UPopover>
</template>
