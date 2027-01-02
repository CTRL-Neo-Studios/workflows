<script setup lang="ts">
import UIcon from "@nuxt/ui/components/Icon.vue";
import USwitch from "@nuxt/ui/components/Switch.vue";
import { computed, useTemplateRef } from "vue";
import type { Json } from "../core";
import { usePage } from "./page";
import type { InputPath, ValueOffer } from "./steps";
import WorkflowChip from "./WorkflowChip.vue";
import WorkflowText from "./WorkflowText.vue";
import WorkflowValuePicker from "./WorkflowValuePicker.vue";
import WorkflowWidget from "./WorkflowWidget.vue";

// One input of a sentence: text you type, a field, a value from elsewhere, or a gap that names what's wanted.
const {
  path,
  deep = 0,
  told = false,
} = defineProps<{ path: InputPath; deep?: number; told?: boolean }>();
const emit = defineEmits<{ done: [] }>();
const page = usePage();
const { editor } = page;
const m = editor.messages;
const at = computed(() => path.at(-1)!);
const kind = computed(() => editor.inputKind(at.value));
const source = computed(() => editor.source(at.value));
const label = computed(() => editor.inputLabel(at.value));
const props = computed(() => editor.widgetFor(at.value.node, at.value.port));
const def = computed(
  () => editor.ports(at.value.node)?.inputs.find(([p]) => p === at.value.port)?.[1],
);
const value = computed(() => props.value?.value);
const shown = computed<Json | undefined>(() => value.value ?? def.value?.default);
const needed = computed(
  () => told && !!def.value?.required && shown.value === undefined && !source.value,
);
const said = computed(() =>
  shown.value === undefined ||
  (shown.value === "" && value.value === undefined && !props.value?.schema)
    ? undefined
    : editor.show(shown.value, props.value?.type),
);
const set = (v: Json | undefined): void => editor.setValue(path, v);
function setNumber(event: Event): void {
  const field = event.target as HTMLInputElement;
  const n = Number(field.value.replace(",", "."));
  if (!field.value.trim()) set(undefined);
  else if (Number.isFinite(n)) set(n);
  else field.value = said.value ?? "";
}

const text = useTemplateRef<{ insert(o: ValueOffer): Promise<void>; remember(): void }>("text");
/** A value from elsewhere can go in, from here. */
const takes = computed(() => !page.canvas && def.value?.wire !== false);
/** A wire can't be typed on the canvas: there it names where it comes from, and leads there. */
const wired = computed(() => (page.canvas && source.value ? editor.view(source.value) : undefined));
const control = computed(() => page.widget ?? WorkflowWidget);
</script>

<template>
  <button
    v-if="wired"
    type="button"
    class="wf-chip wf-chip-button nodrag"
    :style="wired.color ? { '--wf-cat': wired.color } : {}"
    @click.stop="editor.focus(wired.from.node)"
  >
    <UIcon :name="wired.icon" /><span>{{ wired.label }}</span>
  </button>
  <template v-else-if="kind === 'text'">
    <WorkflowText
      ref="text"
      :path="path"
      :label="label"
      :needed="needed"
      @done="emit('done')"
    /><WorkflowValuePicker
      v-if="takes"
      :path="path"
      :part="editor.text(at).length"
      @offer="(o) => text?.insert(o)"
    >
      <button
        type="button"
        class="wf-insert"
        :aria-label="m.insertValue"
        :title="m.insertValue"
        @pointerdown="text?.remember()"
      >
        <UIcon name="i-lucide-plus" />
      </button>
    </WorkflowValuePicker>
  </template>
  <template v-else-if="kind === 'number'">
    <input
      class="wf-field nodrag"
      inputmode="decimal"
      :size="Math.max(3, (said ?? label).length)"
      :aria-label="label"
      :placeholder="label"
      :value="said ?? ''"
      :data-needed="needed || undefined"
      @change="setNumber"
      @keydown.enter="(($event.target as HTMLInputElement).blur(), emit('done'))"
    /><WorkflowValuePicker v-if="takes" :path="path">
      <button type="button" class="wf-insert" :aria-label="m.insertValue" :title="m.insertValue">
        <UIcon name="i-lucide-plus" />
      </button>
    </WorkflowValuePicker>
  </template>
  <USwitch
    v-else-if="kind === 'switch'"
    size="xs"
    class="wf-switch nodrag"
    v-bind="{ 'aria-label': label }"
    :model-value="shown === true"
    @update:model-value="set($event)"
  />
  <span
    v-else-if="props && (kind === 'select' || (kind === 'list' && !source))"
    class="wf-control nodrag nowheel"
  >
    <component :is="control" v-bind="props" :update="set" /><WorkflowValuePicker
      v-if="takes && kind === 'list'"
      :path="path"
    >
      <button type="button" class="wf-insert" :aria-label="m.insertValue" :title="m.insertValue">
        <UIcon name="i-lucide-plus" />
      </button>
    </WorkflowValuePicker>
  </span>
  <WorkflowChip
    v-else-if="source"
    :path="path"
    :from="source"
    :open="deep === 0 && editor.view(source).work && !editor.ports(source.node)?.manifest.property"
  />
  <!-- On the canvas the host's own control; on a page, what it's set to, or a gap that says what goes there. -->
  <span v-else-if="page.canvas && props?.schema" class="wf-control nodrag nowheel">
    <component :is="control" v-bind="props" :update="set" />
  </span>
  <span v-else-if="page.canvas" class="wf-gap" :data-needed="needed || undefined">{{ label }}</span>
  <WorkflowValuePicker v-else :path="path">
    <button
      type="button"
      :class="said === undefined ? 'wf-gap' : 'wf-set'"
      :data-needed="needed || undefined"
    >
      {{ said ?? label }}
    </button>
  </WorkflowValuePicker>
</template>
