<script setup lang="ts">
import UIcon from "@nuxt/ui/components/Icon.vue";
import { Handle, Position, type ValidConnectionFunc } from "@vue-flow/core";
import { computed, inject } from "vue";
import type { DataPortDef, TypeTerm } from "../core";
import { CANVAS, handleId, portOf } from "./editor";
import { formatValue, typeColor, typeName, typeShape } from "./theme";
import WorkflowSentence from "./WorkflowSentence.vue";

// A node as a card: the same sentence as on the page of steps, and its ports, with color only in its icon and ports.
const { id, selected = false } = defineProps<{ id: string; selected?: boolean }>();

const ctx = inject(CANVAS);
if (!ctx) throw new Error("WorkflowNode must be rendered inside WorkflowCanvas");
const { editor, hint } = ctx;
const m = editor.messages;

const node = computed(() => editor.graph.value.nodes.find((n) => n.id === id));
const ports = computed(() => editor.ports(id));
const look = computed(() => editor.look(node.value?.type ?? ""));
const told = computed(() => editor.told.value === id);
const diagnostics = computed(() => editor.problems.value.nodes.get(id) ?? []);
const problems = computed(() => [
  ...new Set(
    diagnostics.value
      .filter((d) => told.value || d.code !== "E_REQUIRED_INPUT")
      .map((d) => editor.explain(d)),
  ),
]);
const trace = computed(() => editor.traced.value.nodes.get(id));
const outcome = computed(() => editor.outcome(id));
const edges = computed(() => editor.graph.value.edges);
const wiredIn = computed(
  () => new Set(edges.value.filter((e) => e.to.node === id).map((e) => e.to.port)),
);
const wiredOut = computed(
  () => new Set(edges.value.filter((e) => e.from.node === id).map((e) => e.from.port)),
);
const state = computed(() => {
  if (editor.pausedAt.value === id) return "paused";
  if (editor.active.value.has(id)) return "going";
  return trace.value?.fault ? "fault" : undefined;
});

// A single way in or on is beside the sentence; several have names.
const wayIn = computed(() => ports.value?.execIn ?? []);
const wayOn = computed(() => ports.value?.execOut ?? []);
const inputs = computed(() => (ports.value?.inputs ?? []).filter(([, def]) => def.wire !== false));
const execLabel = (name: string): string =>
  ports.value?.manifest.exec?.labels?.[name] ?? (name === "then" ? "" : name);
const portStyle = (term: TypeTerm | undefined): Record<string, string> => ({
  "--wf-port": typeColor(editor.types, term),
});
const typeOf = (port: string, def: DataPortDef, dir: "in" | "out"): TypeTerm =>
  editor.analysis.value.typeOf(id, port, dir) ?? def.type;

const checkConnection: ValidConnectionFunc = (c) => {
  const problem = editor.connectionProblem(
    { node: c.source, port: portOf(c.sourceHandle) },
    { node: c.target, port: portOf(c.targetHandle) },
  );
  hint.value = problem && m.value.cantConnect(editor.explainWire(problem, c));
  return !problem;
};
</script>

<template>
  <div
    class="wf-node"
    :data-selected="selected || undefined"
    :data-value="(ports && !wayIn.length && !wayOn.length) || undefined"
    :data-state="state"
    :data-problem="problems.length ? '' : undefined"
    :style="look.color ? { '--wf-cat': look.color } : {}"
  >
    <div class="wf-node-line">
      <Handle
        v-for="name in wayIn.slice(0, 1)"
        :id="handleId('exec', name)"
        :key="name"
        type="target"
        :position="Position.Left"
        class="wf-handle wf-handle-exec"
        :class="{ 'wf-wired': wiredIn.has(name) }"
        :is-valid-connection="checkConnection"
      />
      <span class="wf-dot" :title="ports?.manifest.description"><UIcon :name="look.icon" /></span>
      <div class="wf-say">
        <WorkflowSentence :node="id" :full="selected" :told="told" />
      </div>
      <UIcon
        v-if="outcome && !outcome.fault && !state"
        name="i-lucide-check"
        class="wf-node-done"
        v-bind="{ title: outcome.text }"
      />
      <Handle
        v-if="wayOn.length === 1"
        :id="handleId('exec', wayOn[0]!)"
        type="source"
        :position="Position.Right"
        class="wf-handle wf-handle-exec"
        :class="{ 'wf-wired': wiredOut.has(wayOn[0]!) }"
        :is-valid-connection="checkConnection"
      />
    </div>

    <div
      v-if="ports && (inputs.length || ports.outputs.length || wayOn.length > 1)"
      class="wf-ports"
    >
      <div>
        <div
          v-for="[name, def] in inputs"
          :key="name"
          class="wf-port wf-port-in"
          :style="portStyle(typeOf(name, def, 'in'))"
          :title="typeName(editor, typeOf(name, def, 'in'))"
        >
          <Handle
            :id="handleId('data', name)"
            type="target"
            :position="Position.Left"
            class="wf-handle wf-handle-data"
            :class="[
              `wf-shape-${typeShape(typeOf(name, def, 'in'))}`,
              { 'wf-wired': wiredIn.has(name) },
            ]"
            :is-valid-connection="checkConnection"
          />
          <span>{{ editor.inputLabel({ node: id, port: name }) }}</span>
        </div>
      </div>
      <div>
        <div v-for="name in wayOn.length > 1 ? wayOn : []" :key="name" class="wf-port wf-port-out">
          <span>{{ execLabel(name) }}</span>
          <Handle
            :id="handleId('exec', name)"
            type="source"
            :position="Position.Right"
            class="wf-handle wf-handle-exec"
            :class="{ 'wf-wired': wiredOut.has(name) }"
            :is-valid-connection="checkConnection"
          />
        </div>
        <div
          v-for="[name, def] in ports.outputs"
          :key="name"
          class="wf-port wf-port-out"
          :style="portStyle(typeOf(name, def, 'out'))"
          :title="typeName(editor, typeOf(name, def, 'out'))"
        >
          <small v-if="trace?.values.has(name)" :title="formatValue(trace.values.get(name), 400)">{{
            editor.show(trace.values.get(name), typeOf(name, def, "out"))
          }}</small>
          <span>{{ def.label ?? name }}</span>
          <Handle
            :id="handleId('data', name)"
            type="source"
            :position="Position.Right"
            class="wf-handle wf-handle-data"
            :class="[
              `wf-shape-${typeShape(typeOf(name, def, 'out'))}`,
              { 'wf-wired': wiredOut.has(name) },
            ]"
            :is-valid-connection="checkConnection"
          />
        </div>
      </div>
    </div>

    <p v-for="text in problems" :key="text" class="wf-help">{{ text }}</p>
    <p v-if="outcome?.fault" class="wf-help" data-fault>{{ outcome.fault }}</p>
  </div>
</template>
