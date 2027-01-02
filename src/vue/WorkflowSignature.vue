<script setup lang="ts">
import UButton from "@nuxt/ui/components/Button.vue";
import USwitch from "@nuxt/ui/components/Switch.vue";
import { computed, ref } from "vue";
import type { PortSide, WorkflowEditor } from "./editor";
import WorkflowTypeSelect from "./WorkflowTypeSelect.vue";

// What a block takes and gives back, its ways out, and whether it's a step. Renaming one rewires what uses it.
const { editor, id } = defineProps<{
  editor: WorkflowEditor;
  id: string;
  /** Has the block's name too, where that isn't shown already. */
  named?: boolean;
}>();
const m = editor.messages;
const fn = computed(() => editor.document.value.program.functions.find((f) => f.id === id));
const uses = computed(() => editor.analysis.value.references(id).length);
const sections = computed(() => {
  const f = fn.value;
  if (!f) return [];
  const data = (side: "inputs" | "outputs", label: string) => ({
    side,
    label,
    ports: Object.entries(f[side]).map(([name, def]) => ({ name, type: def.type })),
  });
  return [
    data("inputs", m.value.inputs),
    data("outputs", m.value.outputs),
    ...(f.exec
      ? [
          {
            side: "exits" as const,
            label: m.value.exits,
            // A single way out needs no name.
            ports:
              (f.exits?.length ?? 1) > 1 ? f.exits!.map((name) => ({ name, type: undefined })) : [],
          },
        ]
      : []),
  ];
});

function rename(side: PortSide, from: string, event: Event): void {
  const input = event.target as HTMLInputElement;
  if (!editor.renamePort(id, side, from, input.value)) input.value = from;
}

const confirming = ref(false);
function remove(): void {
  if (uses.value && !confirming.value) confirming.value = true;
  else editor.removeFunction(id);
}
</script>

<template>
  <div v-if="fn" class="wf-form">
    <template v-if="named">
      <span>{{ m.name }}</span>
      <div>
        <input
          class="wf-field"
          :aria-label="m.name"
          :value="fn.name"
          @input="editor.updateFunction(id, { name: ($event.target as HTMLInputElement).value })"
        />
      </div>
    </template>
    <template v-for="s in sections" :key="s.side">
      <span>{{ s.label }}</span>
      <div>
        <span v-for="p in s.ports" :key="p.name" class="wf-form-port">
          <input
            class="wf-field"
            :aria-label="m.name"
            :value="p.name"
            @change="rename(s.side, p.name, $event)"
          />
          <WorkflowTypeSelect
            v-if="p.type && s.side !== 'exits'"
            :editor="editor"
            :model-value="p.type"
            @update:model-value="
              editor.setPortType(id, s.side as 'inputs' | 'outputs', p.name, $event)
            "
          />
          <UButton
            color="neutral"
            variant="ghost"
            size="xs"
            icon="i-lucide-x"
            :aria-label="m.remove"
            :title="m.remove"
            @click="editor.removePort(id, s.side, p.name)"
          />
        </span>
        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          icon="i-lucide-plus"
          :label="s.ports.length ? '' : m.addPort"
          :aria-label="m.addPort"
          @click="editor.addPort(id, s.side)"
        />
      </div>
    </template>
    <span>{{ m.execBlock }}</span>
    <div>
      <USwitch
        size="sm"
        v-bind="{ 'aria-label': m.execBlock }"
        :model-value="fn.exec"
        @update:model-value="editor.updateFunction(id, { exec: $event })"
      />
      <UButton
        class="ms-auto"
        :color="confirming ? 'error' : 'neutral'"
        variant="ghost"
        size="sm"
        icon="i-lucide-trash-2"
        :label="confirming ? m.deleteAnyway : m.delete"
        @click="remove"
      />
    </div>
    <p v-if="confirming" class="wf-help" data-fault role="alert">{{ m.usedBy(uses) }}</p>
  </div>
</template>
