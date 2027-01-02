<script setup lang="ts">
import UButton from "@nuxt/ui/components/Button.vue";
import UPopover from "@nuxt/ui/components/Popover.vue";
import { computed } from "vue";
import { usePage } from "./page";
import type { InputPath } from "./steps";
import WorkflowInput from "./WorkflowInput.vue";
import WorkflowVariable from "./WorkflowVariable.vue";

// A step or a value as a sentence, with its inputs where their names would be.
const {
  node,
  path = [],
  deep = 0,
} = defineProps<{
  node: string;
  /** For a value: the input it's in. */
  path?: InputPath;
  deep?: number;
  /** Shows the settings that have a default too. */
  full?: boolean;
  /** Something tried to run: marks what's still missing. */
  told?: boolean;
}>();
const emit = defineEmits<{ done: [] }>();
const { editor } = usePage();
const m = editor.messages;
const said = computed(() => editor.sentence(node));
const inner = (port: string): InputPath => [...path, { node, port }];
const instance = computed(() => editor.graph.value.nodes.find((n) => n.id === node));
const variable = computed(() =>
  instance.value?.ref !== undefined && /^core\.(get|set)$/.test(instance.value.type)
    ? instance.value.ref
    : undefined,
);
const block = computed(() =>
  instance.value?.type === "core.call" ? instance.value.ref : undefined,
);
/** A block's return says which way out it is, when there are several. */
const exits = computed(() => {
  const fn = editor.document.value.program.functions.find((f) => f.id === editor.graphId.value);
  return instance.value?.type === "core.return" && fn?.exec && (fn.exits?.length ?? 1) > 1
    ? fn.exits!
    : [];
});
const fields = computed(() => {
  const v = editor.ports(node)?.manifest.variadic;
  return v?.kind === "input"
    ? { count: instance.value?.variadic ?? v.min ?? 0, min: v.min ?? 0 }
    : undefined;
});
const label = (port: string): string => editor.inputLabel({ node, port });
/** An input that holds nothing has its name inside; what it holds needs the name before it, but not one of a row. */
function holds(port: string): boolean {
  const v = editor.ports(node)?.manifest.variadic;
  if (v?.kind === "input" && port.startsWith(v.prefix)) return false;
  const def = editor.ports(node)?.inputs.find(([name]) => name === port)?.[1];
  const value = instance.value?.literals?.[port] ?? def?.default;
  return !!editor.source({ node, port }) || (value !== undefined && value !== "");
}
</script>

<template>
  <span class="wf-sentence">
    <template v-for="(p, i) in said.parts" :key="i">
      <span v-if="'text' in p" class="wf-words">{{ p.text }}</span>
      <UPopover v-else-if="'name' in p && variable" :content="{ align: 'start' }">
        <button type="button" class="wf-name nodrag">{{ p.name }}</button>
        <template #content>
          <div class="w-72 p-3"><WorkflowVariable :editor="editor" :id="variable" /></div>
        </template>
      </UPopover>
      <button
        v-else-if="'name' in p && block"
        type="button"
        class="wf-name nodrag"
        :title="m.open"
        @click.stop="editor.graphId.value = block"
      >
        {{ p.name }}
      </button>
      <span v-else-if="'name' in p" class="wf-words">{{ p.name }}</span>
      <WorkflowInput v-else :path="inner(p.input)" :deep="deep" :told="told" @done="emit('done')" />
    </template>
    <select
      v-if="exits.length"
      class="wf-field nodrag"
      :aria-label="m.exits"
      :value="instance?.ref ?? exits[0]"
      @change="editor.setRef(node, ($event.target as HTMLSelectElement).value)"
    >
      <option v-for="x in exits" :key="x">{{ x }}</option>
    </select>
    <span v-for="port in said.also" :key="port" class="wf-also">
      <span v-if="holds(port)" class="wf-label">{{ label(port) }}</span>
      <WorkflowInput :path="inner(port)" :deep="deep" :told="told" @done="emit('done')" />
    </span>
    <span v-if="fields && full" class="wf-also nodrag">
      <UButton
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-lucide-plus"
        :label="m.addField"
        @click.stop="editor.setVariadic(node, fields.count + 1)"
      />
      <UButton
        v-if="fields.count > fields.min"
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-lucide-minus"
        :aria-label="m.removeField"
        :title="m.removeField"
        @click.stop="editor.setVariadic(node, fields.count - 1)"
      />
    </span>
    <span v-if="full && said.more.length" class="wf-more">
      <span v-for="port in said.more" :key="port" class="wf-also">
        <span v-if="holds(port)" class="wf-label">{{ label(port) }}</span>
        <WorkflowInput :path="inner(port)" :deep="deep" @done="emit('done')" />
      </span>
    </span>
  </span>
</template>
