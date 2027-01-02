<script setup lang="ts">
import UCommandPalette from "@nuxt/ui/components/CommandPalette.vue";
import UIcon from "@nuxt/ui/components/Icon.vue";
import type { CommandPaletteGroup, CommandPaletteItem } from "@nuxt/ui";
import { computed, ref } from "vue";
import type { PaletteEntry, WorkflowEditor } from "./editor";
import WorkflowWords from "./WorkflowWords.vue";

// What can come next: every step, by what it's about. `entries` are those that fit where it was asked for.
const { editor, entries, placeholder } = defineProps<{
  editor: WorkflowEditor;
  entries: PaletteEntry[];
  placeholder?: string | undefined;
  /** Offers a new variable and a new block too. */
  create?: boolean;
}>();
const emit = defineEmits<{ pick: [PaletteEntry]; variable: []; block: []; close: [] }>();
const m = editor.messages;

const capability = new Map(editor.manifest.capabilities.map((c) => [c.id, c]));
const groups = computed<CommandPaletteGroup<CommandPaletteItem>[]>(() =>
  editor.categories.value.flatMap((c) => {
    const items: CommandPaletteItem[] = entries
      .filter((e) => e.category === c.id)
      .map((e) => ({
        label: e.label,
        parts: e.words,
        icon: e.icon,
        color: e.color,
        hint: e.description,
        note: e.requires.map((id) => capability.get(id)).find((x) => x?.mutates)?.label,
        onSelect: () => emit("pick", e),
      }));
    return items.length ? [{ id: c.id, label: c.label, items }] : [];
  }),
);
const fresh = computed<CommandPaletteGroup<CommandPaletteItem>>(() => ({
  id: "new",
  label: m.value.newThing,
  items: [
    { label: m.value.newVariable, icon: "i-lucide-variable", onSelect: () => emit("variable") },
    { label: m.value.newBlock, icon: "i-lucide-puzzle", onSelect: () => emit("block") },
  ],
}));
/** What the one under the keyboard or pointer does, in a line below. */
const hint = ref<string>();
function onHighlight(payload: unknown): void {
  hint.value = (payload as { value?: { hint?: string } } | undefined)?.value?.hint;
}
</script>

<template>
  <div
    class="wf-menu wf-menu-wide nodrag nowheel nopan"
    @keydown.stop
    @keydown.esc.prevent="emit('close')"
    @pointerdown.stop
  >
    <UCommandPalette
      :groups="create ? [...groups, fresh] : groups"
      :placeholder="placeholder ?? m.whatNext"
      :icon="false"
      autofocus
      :fuse="{ resultLimit: 60, fuseOptions: { keys: ['label', 'hint'] } }"
      class="wf-menu-list"
      @highlight="onHighlight"
    >
      <template #item-leading="{ item }">
        <UIcon
          :name="item.icon"
          class="wf-menu-icon"
          :style="item.color ? { color: item.color } : {}"
        />
      </template>
      <template #item-label="{ item }">
        <WorkflowWords :label="item.label" :parts="item.parts" />
      </template>
      <template #item-trailing="{ item }">
        <small v-if="item.note" class="wf-menu-note">{{ item.note }}</small>
      </template>
      <template #empty>{{ m.noStepMatches }}</template>
    </UCommandPalette>
    <p v-if="hint" class="wf-menu-hint">{{ hint }}</p>
  </div>
</template>
