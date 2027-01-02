# @type32/workflows

A visual node-scripting toolkit. Language developers define types, nodes and effects in TypeScript; end users build documents from those nodes as a page of steps or on a canvas; the engine validates and runs them. Documents are untrusted data: the engine never evaluates code from a document.

Design: [Node Engine Spec](https://github.com/CTRL-Neo-Studios/vertex/blob/t32/feature/workflows/Node%20Engine%20Spec.md). Vertex is the first language.

> Status: M5. `@type32/workflows/core` has the type system, language definition with typed node contexts, `validate`, the runtime, functions and variables, `migrate` and `hashProgram`; `@type32/workflows/core/std` has the standard nodes; `@type32/workflows/core/testing` has test helpers; `@type32/workflows/vue` has the editor.

## Usage

```ts
import { compile, defineLanguage, t, validate } from "@type32/workflows/core";
import { std } from "@type32/workflows/core/std";

// Effects keyed by capability id, and the TypeScript value type of each of the language's own types.
const vertex = defineLanguage<
  { fs: { rename(file: string, name: string): Promise<string> } },
  { "vertex.File": string }
>({
  id: "vertex",
  version: 1,
  include: [std], // control, operators (logic, math, compare, dates), text, lists (filter, map, sort, …), dictionaries
})
  .type({ id: "vertex.File", label: "File", schema: { type: "string", pattern: "^/" } }) // a schema allows literals
  .capability({ id: "fs", mutates: true, label: "Modify files" })
  .node({
    type: "vertex.onManual",
    version: 1,
    mode: "event",
    label: "When you run it",
    exec: { out: ["then"] },
  })
  .node({
    type: "vertex.rename",
    version: 1,
    mode: "exec",
    label: "Rename {file} to {newName}",
    exec: { out: ["then"] },
    inputs: {
      file: { type: t("vertex.File"), required: true },
      newName: { type: t("string"), required: true },
    },
    outputs: { file: { type: t("vertex.File") } },
    requires: ["fs"],
    async run(ctx) {
      const { file, newName } = await ctx.inputs(); // file: string, newName: string
      ctx.output("file", await ctx.effects.fs.rename(file, newName)); // ctx.effects has only `fs`
      return "then"; // only declared exec outputs compile
    },
  })
  .build(); // throws on any manifest problem

// Editors need only the JSON manifest.
const analysis = validate(document, vertex.manifest);
analysis.diagnostics; // [{ code: "E_TYPE_MISMATCH", message: "e7: string → vertex.File", at: { edge: "e7" } }, …]
analysis.typeOf("n3", "item", "out"); // resolved port type, e.g. { kind: "con", id: "vertex.File" }
analysis.capabilities; // Set { "fs", … } reachable from event nodes

// Hosts run it. compile throws CompileError on any error diagnostic; dispatch never rejects for program errors.
const result = await compile(document, vertex).dispatch("vertex.onManual", undefined, {
  effects: { fs: { rename: async (file, name) => `/vault/${name}.md` } }, // each node sees only its `requires`
  signal, // abort → { status: "aborted" }
  limits: { steps: 1_000, timeoutMs: 10_000 },
  trace: "nodes",
  onTrace: (event) => console.log(event), // { t: "enter" | "exit" | "fire" | "value" | "fault", node, … }
});
result; // { status: "ok" | "fault" | "aborted", fault?: { code: "E_UNSET_VALUE", message, node }, steps }
```

`ctx` is typed from the definition: port names, value types (`List` → `readonly T[]`, `Dictionary` → `ReadonlyMap`, generic parts `unknown`), exec outputs and capabilities are checked at compile time. An input without `required` or a `default` may be `undefined`.

### Testing a language

```ts
import { buildDocument, formatTrace, record, run } from "@type32/workflows/core/testing";

const doc = buildDocument(vertex, {
  nodes: {
    go: "vertex.onManual",
    r: { type: "vertex.rename", literals: { file: "/v/a.md", newName: "b" } },
  },
  edges: ["go.then > r.exec"],
});
const rec = record({ fs: { rename: async (file: string, name: string) => `/v/${name}.md` } });
const { result, trace } = await run(vertex, doc, {
  event: "vertex.onManual",
  effects: rec.effects,
});
rec.log(); // ["fs.rename(/v/a.md, b)"]
formatTrace(trace); // [">go", "<go.then", ">r", "<r.then"]; `~n3.body` is a fire
```

`assertValid(doc, language)` throws an Error listing every diagnostic. The helpers don't depend on a test framework.

Generic nodes declare `typeParams: [{ name: "T", bound?: t("vertex.Entry") }]` and use `tvar("T")` in port types; `validate` infers each instance's `T` from its edges.

Run-time values: `List` is an array, `Dictionary` is a `ReadonlyMap` (`Dictionary` literals are decoded to `Map`). Limit faults and aborts are fatal; `std.try` catches only node errors and other faults.

Loading a file: `migrate(JSON.parse(text), language)` is the boundary for untrusted input. It returns `{ doc, changed }` (a clean `DocumentV1` with only known fields, migrated to the current format, language and node versions) or `{ diagnostics }` when the file is invalid or newer than the code, in which case the host opens it read-only. `hashProgram(doc)` is the SHA-256 of the program, ignoring view and meta; hosts key trust records by it.

Functions live in `doc.program.functions`. A body has one `core.entry` and one `core.return`; `core.call` calls it, `core.get`/`core.set` read and write document variables or the function's locals. Generic functions declare `typeParams` (with optional bounds), are checked once with those as rigid types, and are instantiated fresh at each call. Reaching `core.return` ends the call at once; an exec function that never reaches it faults `E_NO_RETURN`.

### Editing: steps and canvas

One document, two views. **Steps** is a page of sentences, one per step, written like a text: `Rename [Note] to [Note › name] (old)`. **Canvas** is the same program as cards and wires. Both edit the same document through one editor, so undo, copies and runs work across them.

Peer dependencies: `vue`, `@vue-flow/core` and `@nuxt/ui`. The components are built from Nuxt UI, so set it up in the host (the `@nuxt/ui` module in Nuxt, or its Vite and Vue plugins with `<UApp>`), and let Tailwind scan this package from your CSS entry:

```css
@import "tailwindcss";
@import "@nuxt/ui";
@source "../node_modules/@type32/workflows/dist"; /* relative to this file */
```

```vue
<script setup lang="ts">
import "@type32/workflows/vue/style.css";
import { ref } from "vue";
import {
  useWorkflowEditor,
  WorkflowViews,
  WorkflowWidget,
  WorkflowWorkbench,
  type WorkflowView,
} from "@type32/workflows/vue";

const editor = useWorkflowEditor(vertex.manifest, document); // the manifest is enough to edit
const view = ref<WorkflowView>("steps");
async function start() {
  if (!editor.ready()) return; // goes to the first thing that's missing, and says what it is
  await editor.run((live) =>
    run(vertex, editor.snapshot(), { event: "vertex.onManual", effects, trace: "values", ...live }),
  );
}
</script>

<template>
  <header>
    <WorkflowViews v-model="view" :editor="editor" /><UButton label="Run" @click="start" />
  </header>
  <!-- `top`: px your own header takes over it -->
  <WorkflowWorkbench v-model:view="view" :editor="editor" title="Archive drafts" :top="40">
    <!-- optional: replace one type's control, keep the default for the rest -->
    <template #widget="w">
      <!-- w.where is "menu" where it's shown on its own, to pick one value -->
      <MyFilePicker v-if="w.type?.kind === 'con' && w.type.id === 'vertex.File'" v-bind="w" />
      <WorkflowWidget v-else v-bind="w" />
    </template>
    <!-- optional: at the bottom, over either view -->
    <template #report>Made 3 changes.</template>
  </WorkflowWorkbench>
</template>
```

The workbench draws no header, toolbar or panel of its own; those are the host's. `WorkflowSteps` and `WorkflowCanvas` also work alone.

**What shows as steps.** Steps are read from the order wires each time (`readSteps` in core); nothing about them is stored. An exec output named `done` beside others is what follows; a single output goes on; other outputs are ways that may come back together. A program where a wire leaves a branch and joins the path after it, one that goes round in a circle, or one with an unknown node can't be read that way: it shows on the canvas, with a line that says why. `core` exports the edits too (`addStep`, `moveStep`, `removeStep`, `writeText`, …).

**Writing a language for sentences.** A node's `label` is its sentence; inputs named in it are filled in there, and the rest follow or show while the step is selected:

```ts
defineLanguage({ id: "notes", version: 1, include: [std] })
  .category({
    id: "notes.files",
    label: "Files",
    color: "teal",
    icon: "i-lucide-folder",
    order: -1,
  })
  .node({
    type: "notes.nameOf",
    label: "Name of {file}",
    property: true, // a part of its one required input: reads "File › name"
    // …
  })
  .node({
    type: "notes.ifNote",
    label: "If {file} is a note",
    exec: { out: ["ok", "fail"], labels: { ok: "Then", fail: "Otherwise" } },
    scopes: { ok: ["note"] }, // `note` can be used only inside `ok`
    // …
  });
```

`scopes` names outputs that exist only inside an exec output's chain, or while one input is worked out (`{ keep: ["item", "index"] }`, as `std.filter` has it); only there are they offered. Any value can stand in a text: `std` converts numbers, booleans and `any` to strings, and a language can have its own conversion instead.

Categories give the lists their sections and the steps their color, which shows in icons and wires only. Colors (`TypeDef`, `CategoryDef`, and a node's own `color`) take a palette name (`sky`, `rose`, …) or any CSS color. Sections come by `order` (`std`'s are 0); Variables and My blocks follow those of `order` 0 or less.

To translate a language, rewrite its manifest's strings before handing it to the editor: node `label` (keep the `{input}` placeholders) and `description`, port `label`s, `exec.labels`, and the category, type and capability labels. Port labels are what a gap says, so they read best as plain words ("new name").

```ts
const editor = useWorkflowEditor(vertex.manifest, document, {
  messages: () => ({ undo: t("undo"), selected: (n) => t("selected", { n }) }), // translate the built-in strings
  show: (value, type) => (isPath(type) ? nameOf(value) : undefined), // how a value is said
  problem: (message) => t(message), // how an error a step threw is said
  clipboard: { read: readText, write: writeText }, // default: navigator.clipboard
});
```

`WorkflowWidget` is the default control, picked from the type's schema: text, number, switch, a select for an `enum`, chips for a list of text, and JSON text for anything else.

**Steps by keyboard.** ↑ and ↓ go between steps, ⇧ selects several, ⌥↑ and ⌥↓ move one, Enter adds after it, Delete removes it, ⌘C / ⌘X / ⌘V / ⌘D and ⌘Z / ⇧⌘Z as everywhere. In a text, Enter or Esc returns to the step, ⇧Enter starts a line.

**Canvas.** Nodes without a position of their own are laid out by what they do (`layoutGraph` in core), so steps added on the page have a place; dragging one keeps them all where they are, and Tidy up lays them out again. Opening and fitting write nothing. Dragging empty space draws a selection box; scroll, two fingers, Space+drag or the middle button pan, and ⌘/Ctrl+scroll or a pinch zooms. Tab or a double-click opens the list of steps at the cursor, and so does dropping a wire on empty space, with what can take it. A wire that would add an error is refused, and the reason is shown. Right-clicking the canvas, a node, an edge or a port opens a menu; the `menu` prop can change its items, and the `#selection` slot adds buttons to the bar shown under a multi-node selection.

Copies go to the clipboard as JSON (`parseClip` reads them back), so they paste into another document of the same language. When the clipboard can't be read (a denied permission), paste falls back to the last copy made in the app.

**Variables and blocks** are made from the list of steps, and a block out of selected steps (`extractFunction` in core). A block opens as a page of its own, with what it takes and gives back. An exec block may have several ways out, and each Finish names one, so a call can branch like `std.if`. On the canvas, Group frames nodes and comments stick to it; both live in `view`, so they don't change the program hash. Renaming goes through a rewrite of what uses it, and deleting something used asks first.

**Running.** `editor.run` hands you the `onTrace`, `signal` and `beforeStep` to spread into the run. The step running now glows, and each one tells what it did: a count, the value it gave, or why it stopped (`editor.outcome`, `editor.explainFault`). Set `editor.stepping` to stop before each step; a bar then offers the next one. `editor.cancel()` stops the run. Time spent in `beforeStep` and in the capabilities named in `interactive` (prompts, pickers) doesn't count toward `limits.timeoutMs`.

Everything follows the host's Nuxt UI theme; port and wire colors are `--wf-*` CSS variables. Nodes and wires come, go and glide to their places in `--wf-enter` and `--wf-exit` (`0ms` for no motion, which `prefers-reduced-motion` sets); lists and bars carry Vertex's motion attributes (`data-flow`), which do nothing elsewhere. `bun run play` opens a playground with the §10 language and an in-memory vault.

A node that works out an input once per item, like `std.filter`, reads it in a child scope where the item is its own output: `await ctx.input("keep", { scope: { item, index } })` recomputes the pure nodes behind `keep` for that item.

## Scripts

| Script              | Does                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------ |
| `bun run build`     | Bundle `src/core` and `src/vue` → `dist/` + `.d.mts`                                                   |
| `bun run play`      | Vite playground (`playground/`)                                                                        |
| `bun run test`      | Run Vitest once (`test:watch` to watch)                                                                |
| `bun run typecheck` | `ui:prepare` (generates Nuxt UI's theme types), vue-tsc (TypeScript 6.0.3), TypeScript 7 on `src/core` |
| `bun run lint`      | Oxlint                                                                                                 |
| `bun run format`    | Oxfmt (`format:check` to verify only)                                                                  |
| `bun run check`     | lint + format:check + typecheck + test                                                                 |
| `bun run changeset` | Record a change for the next release                                                                   |

Minimum supported TypeScript for consumers is **6.0.3**, the pinned dev `typescript`, so `typecheck` runs against it. vue-tsc needs the TypeScript API, which 7.0 lacks; TypeScript 7 (`typescript7`) checks `src/core` with no DOM lib. Subpath exports are listed by hand in `package.json`.

## Releasing

Run `bun run changeset` in your PR. On merge to `main`, the Release workflow opens a "Version Packages" PR; merging that publishes to npm.

## License

MIT
