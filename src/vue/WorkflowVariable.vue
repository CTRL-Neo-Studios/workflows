<script setup lang="ts">
import UButton from "@nuxt/ui/components/Button.vue";
import { computed, ref } from "vue";
import { isGround } from "../core";
import type { WidgetSlotProps, WorkflowEditor } from "./editor";
import WorkflowTypeSelect from "./WorkflowTypeSelect.vue";
import WorkflowWidget from "./WorkflowWidget.vue";

// One variable's declaration: name, type, default; deleting it asks first while nodes use it.
const { editor, id } = defineProps<{ editor: WorkflowEditor; id: string }>();
const m = editor.messages;
const decl = computed(() => editor.variable(id)?.decl);
const uses = computed(() => editor.analysis.value.references(id).length);

const widget = computed<WidgetSlotProps | undefined>(() => {
  const v = decl.value;
  if (!v) return undefined;
  return {
    node: "",
    port: "",
    type: v.type,
    schema: isGround(v.type) ? editor.types.schemaFor(v.type) : undefined,
    value: v.default,
    fallback: undefined,
    update: (value) => editor.updateVariable(id, { default: value }),
    messages: m.value,
  };
});

const confirming = ref(false);
function remove(): void {
  if (uses.value && !confirming.value) confirming.value = true;
  else editor.removeVariable(id);
}
</script>

<template>
  <div v-if="decl" class="wf-form">
    <span>{{ m.name }}</span>
    <div>
      <input
        class="wf-field"
        :aria-label="m.name"
        :value="decl.name"
        @input="editor.updateVariable(id, { name: ($event.target as HTMLInputElement).value })"
      />
    </div>
    <span>{{ m.type }}</span>
    <div>
      <WorkflowTypeSelect
        :editor="editor"
        :model-value="decl.type"
        @update:model-value="editor.updateVariable(id, { type: $event })"
      />
    </div>
    <template v-if="widget?.schema">
      <span>{{ m.defaultLabel }}</span>
      <div><WorkflowWidget v-bind="widget" /></div>
    </template>
    <UButton
      class="col-span-2 justify-self-end"
      :color="confirming ? 'error' : 'neutral'"
      variant="ghost"
      size="sm"
      icon="i-lucide-trash-2"
      :label="confirming ? m.deleteAnyway : m.delete"
      @click="remove"
    />
    <p v-if="confirming" class="wf-help" data-fault role="alert">{{ m.usedBy(uses) }}</p>
  </div>
</template>
