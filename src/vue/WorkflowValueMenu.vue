<script setup lang="ts">
import UButton from "@nuxt/ui/components/Button.vue";
import UCommandPalette from "@nuxt/ui/components/CommandPalette.vue";
import UIcon from "@nuxt/ui/components/Icon.vue";
import type { CommandPaletteGroup, CommandPaletteItem } from "@nuxt/ui";
import { computed, ref } from "vue";
import type { Json, PortRef } from "../core";
import { usePage } from "./page";
import type { InputPath, ValueOffer } from "./steps";
import WorkflowSentence from "./WorkflowSentence.vue";
import WorkflowWidget from "./WorkflowWidget.vue";
import WorkflowWords from "./WorkflowWords.vue";

// What can go into an input: results of the steps before, something worked out, or always the same thing.
const {
  path,
  from,
  part,
  sentence = false,
} = defineProps<{
  path: InputPath;
  /** The value that's there. */
  from?: PortRef | undefined;
  part?: number | undefined;
  /** Shows the value's own fields too: they aren't in the sentence it's in. */
  sentence?: boolean;
}>();
const emit = defineEmits<{ done: []; offer: [ValueOffer] }>();
const { editor, widget } = usePage();
const m = editor.messages;
const at = computed(() => path.at(-1)!);

// Once per opening: the list doesn't change under the pointer.
const offers = editor.offers(path, part);
const groups = computed<CommandPaletteGroup<CommandPaletteItem>[]>(() => [
  ...offers.map((g) => ({
    id: g.id,
    label: g.label,
    items: g.offers.map((o) => ({
      label: o.label,
      parts: o.parts,
      icon: o.icon,
      hint: o.note,
      color: o.color,
      near: g.id === "before",
      onSelect: () => pick(o),
    })),
  })),
  ...(from || props.value?.value !== undefined
    ? [
        {
          id: "out",
          label: m.value.takeOut,
          items: [{ label: m.value.takeOut, icon: "i-lucide-x", onSelect: takeOut }],
        },
      ]
    : []),
]);

function pick(offer: ValueOffer): void {
  const texts = part === undefined ? undefined : editor.text(at.value);
  if (texts && part! >= texts.length) return emit("offer", offer);
  editor.useOffer(path, offer, part === undefined ? undefined : { part });
  emit("done");
}
function takeOut(): void {
  if (part === undefined) editor.setValue(path, undefined);
  else
    editor.setText(
      path,
      editor.text(at.value).filter((_, i) => i !== part),
    );
  emit("done");
}

// A control for one that's always the same, where a list of offers can't have it: a file, a date.
const props = computed(() =>
  part === undefined ? editor.widgetFor(at.value.node, at.value.port) : undefined,
);
const fixable = computed(() => {
  const schema = props.value?.schema;
  return (
    !!schema &&
    schema.type !== "boolean" &&
    !Array.isArray(schema.enum) &&
    editor.inputKind(at.value) === "choose"
  );
});
const fixed = ref(fixable.value && (props.value?.value !== undefined || !offers.length));
function set(value: Json | undefined): void {
  editor.setValue(path, value);
  if (props.value?.schema?.type === "string") emit("done");
}
const inside = computed(() => (from ? editor.sentence(from.node) : undefined));
const own = computed(
  () =>
    sentence &&
    !!from &&
    editor.view(from).work &&
    !editor.ports(from.node)?.manifest.property &&
    !!(
      inside.value?.also.length ||
      inside.value?.more.length ||
      inside.value?.parts.some((p) => "input" in p)
    ),
);
</script>

<template>
  <div class="wf-menu nowheel" @keydown.stop @pointerdown.stop>
    <div v-if="own && from" class="wf-menu-own">
      <WorkflowSentence :node="from.node" :path="editor.pathTo(path, from)" :deep="1" full />
    </div>
    <div v-if="fixable && offers.length" class="wf-switcher" role="group">
      <button type="button" :aria-pressed="!fixed" @click="fixed = false">{{ m.fromSteps }}</button>
      <button type="button" :aria-pressed="fixed" @click="fixed = true">{{ m.always }}</button>
    </div>
    <div v-if="fixed && props" class="wf-menu-fixed">
      <component :is="widget ?? WorkflowWidget" v-bind="props" :update="set" where="menu" />
      <UButton
        v-if="props.value !== undefined"
        color="neutral"
        variant="ghost"
        size="sm"
        icon="i-lucide-x"
        :label="m.takeOut"
        @click="takeOut"
      />
    </div>
    <UCommandPalette
      v-else
      :groups="groups"
      :placeholder="m.whichValue"
      :icon="false"
      autofocus
      :fuse="{ resultLimit: 60, fuseOptions: { keys: ['label', 'hint'] } }"
      class="wf-menu-list"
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
        <small v-if="item.near && item.hint" class="wf-menu-note">{{ item.hint }}</small>
      </template>
      <template #empty>{{ m.noValueFits }}</template>
    </UCommandPalette>
  </div>
</template>
