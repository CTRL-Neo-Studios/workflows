import { describe, expect, test } from "vitest";
import { nextTick } from "vue";
import { defineLanguage, t, tvar, type DocumentV1, type PortRef } from "../core";
import { archiveDrafts, vertex } from "../core/fixtures/section10";
import { std } from "../core/std";
import { buildDocument, run } from "../core/testing";
import { useWorkflowEditor } from "./editor";
import type { InputPath, ValueOffer } from "./steps";

const str = t("string");
const File = t("k.File");
const then = { out: ["then"] };
const kit = defineLanguage({ id: "k", version: 1, include: [std] })
  .type({ id: "k.File", label: "File", schema: { type: "string" } })
  .node({ type: "k.start", version: 1, mode: "event", label: "Start", exec: then })
  .node({
    type: "k.pick",
    version: 1,
    mode: "exec",
    label: "Pick a file",
    exec: then,
    outputs: { file: { type: File } },
    run: () => "then",
  })
  .node({
    type: "k.files",
    version: 1,
    mode: "once",
    label: "Files in {folder}",
    inputs: { folder: { type: str, required: true } },
    outputs: { files: { type: t("List", File) } },
    run: () => ({ files: [] }),
  })
  .node({
    type: "k.trash",
    version: 1,
    mode: "exec",
    label: "Trash {file}",
    exec: then,
    inputs: { file: { type: File, required: true } },
    run: () => "then",
  })
  .node({
    type: "k.say",
    version: 1,
    mode: "exec",
    label: "Say {what}",
    typeParams: [{ name: "T" }],
    exec: then,
    inputs: {
      what: { type: tvar("T"), required: true },
      loud: { type: t("boolean"), default: false },
    },
    run: () => "then",
  })
  .node({
    type: "k.info",
    version: 1,
    mode: "pure",
    label: "Info of {file}",
    property: true,
    inputs: { file: { type: File, required: true } },
    outputs: { name: { type: str }, size: { type: t("number") } },
    run: () => ({ name: "", size: 0 }),
  })
  .build();

const editorFor = (doc: DocumentV1) => useWorkflowEditor(kit.manifest, doc);
const empty = () => buildDocument(kit, { nodes: {} });
type Editor = ReturnType<typeof editorFor>;
const add = (e: Editor, type: string): string => e.addStep(undefined, { type })!;
const at = (node: string, port: string): InputPath => [{ node, port }];
const offer = (e: Editor, path: InputPath, label: string, part?: number): ValueOffer => {
  const all = e.offers(path, part).flatMap((g) => g.offers);
  const found = all.find((o) => o.label === label);
  if (!found) throw new Error(`no "${label}" in ${all.map((o) => o.label).join(", ")}`);
  return found;
};
const sentence = (e: Editor, node: string): string =>
  e
    .sentence(node)
    .parts.map((p) => {
      if ("text" in p) return p.text;
      if ("name" in p) return p.name;
      const here = { node, port: p.input };
      const words = e
        .text(here)
        .map((x) => (typeof x === "string" ? x : `[${e.view(x, here).label}]`));
      return words.join("") || `<${e.inputLabel(here)}>`;
    })
    .join("");

test("a workflow is written as sentences, and each step takes what fits from before it", () => {
  const e = editorFor(empty());
  const pick = add(e, "k.pick");
  const trash = add(e, "k.trash");
  const say = add(e, "k.say");
  expect(sentence(e, trash)).toBe("Trash [File]");
  const what = at(say, "what");
  e.setText(what, ["The file “"]);
  e.useOffer(what, offer(e, what, "File › name", 1), { insert: [["The file “"], ["” is gone."]] });
  expect(sentence(e, say)).toBe("Say The file “[File › name]” is gone.");
  expect(e.analysis.value.diagnostics).toEqual([]);
  // Only what the sentences need: the start, three steps, a name and the text around it.
  expect(e.graph.value.nodes).toHaveLength(6);
  e.removeSteps([pick]);
  expect([sentence(e, trash), sentence(e, say)]).toEqual([
    "Trash <file>",
    "Say The file “[file › name]” is gone.",
  ]);
});

test("results with one name are numbered, and one that isn't there yet says so", () => {
  const e = editorFor(empty());
  const a = add(e, "k.pick");
  const trash = add(e, "k.trash");
  const b = add(e, "k.pick");
  expect(e.view({ node: b, port: "file" }).label).toBe("File 2");
  e.useOffer(at(trash, "file"), offer(e, at(trash, "file"), "File"));
  expect(e.nudgeStep(a, 1)).toBe(true);
  expect(e.view({ node: a, port: "file" }, { node: trash, port: "file" }).missing).toBe("later");
  expect(e.stepProblems(trash)).toEqual([
    { text: "“File” comes later than this step.", unfilled: false },
  ]);
  expect(e.ready()).toBe(false);
  expect(e.told.value).toBe(trash);
});

test("a loop's item goes by what the list holds, and is there only inside", () => {
  const e = editorFor(empty());
  const loop = add(e, "std.forEach");
  const list = at(loop, "list");
  e.useOffer(list, offer(e, list, "Files in folder"));
  const inside = e.addStep({ list: { node: loop, port: "body" } }, { type: "k.trash" })!;
  const after = add(e, "k.trash");
  expect(sentence(e, inside)).toBe("Trash [File]");
  expect(sentence(e, after)).toBe("Trash <file>");
  const from = e.source({ node: loop, port: "list" })!;
  e.setText([...list, { node: from.node, port: "folder" }], ["Drafts"]);
  expect(e.view(from).label).toBe("Files in Drafts");
});

test("a number goes into a text, and a value into another", () => {
  const e = editorFor(empty());
  add(e, "k.pick");
  const say = add(e, "k.say");
  const what = at(say, "what");
  e.useOffer(what, offer(e, what, "File › size", 0), { insert: [["It has "], [" bytes."]] });
  expect(e.analysis.value.diagnostics).toEqual([]);
  e.useOffer(what, offer(e, what, "File › name", 1), { part: 1 });
  e.useOffer(what, offer(e, what, "File › name in capitals", 1), { part: 1 });
  expect(sentence(e, say)).toBe("Say It has [File › name in capitals] bytes.");
  expect(e.analysis.value.diagnostics).toEqual([]);
});

// The menu is a promise: whatever it lists can be put there.
describe("everything a menu offers fits", () => {
  const inputs: [string, string][] = [
    ["k.say", "what"],
    ["k.trash", "file"],
    ["std.if", "condition"],
    ["std.forEach", "list"],
    ["std.filter", "keep"],
    ["std.dictGet", "key"],
  ];
  test.each(inputs)("%s %s", (type, port) => {
    const wrong: string[] = [];
    const start = editorFor(empty());
    add(start, "k.pick");
    const loop = add(start, "std.forEach");
    start.useOffer(at(loop, "list"), offer(start, at(loop, "list"), "Files in folder"));
    const made = start.addStep({ list: { node: loop, port: "body" } }, { type })!;
    const doc = start.snapshot();
    const count = editorFor(structuredClone(doc))
      .offers(at(made, port))
      .flatMap((g) => g.offers).length;
    expect(count).toBeGreaterThan(2);
    for (let i = 0; i < count; i++) {
      const e = editorFor(structuredClone(doc));
      const o = e.offers(at(made, port)).flatMap((g) => g.offers)[i]!;
      e.useOffer(at(made, port), o);
      const { diagnostics } = e.analysis.value;
      const bad = diagnostics.filter(
        (d) => d.code !== "E_REQUIRED_INPUT" && d.code !== "E_UNRESOLVED_TYPE",
      );
      if (bad.length) wrong.push(`${o.label}: ${bad.map((d) => d.message).join("; ")}`);
      if (!("fixed" in o.make) && !e.source({ node: made, port }))
        wrong.push(`${o.label}: not put there`);
    }
    expect(wrong).toEqual([]);
  });
});

test("opening writes nothing, and undo returns what was there", async () => {
  const e = useWorkflowEditor(vertex.manifest, archiveDrafts());
  const was = JSON.stringify(e.document.value);
  const steps = e.steps.value;
  if ("reason" in steps) throw new Error(steps.reason);
  for (const s of steps.starts[0]!.steps) e.sentence(s.node);
  e.offers(at("n7", "value"));
  expect(JSON.stringify(e.document.value)).toBe(was);

  e.moveStep("n7", { list: { node: "n3", port: "body" }, before: "n5" });
  await nextTick();
  e.removeSteps(["n3"]);
  await nextTick();
  expect(e.graph.value.nodes.map((n) => n.id)).toEqual(["n1"]);
  e.undo();
  e.undo();
  expect(JSON.stringify(e.document.value)).toBe(was);
});

test("copied steps are pasted in order with their values, and read the same results", () => {
  const e = editorFor(empty());
  const pick = add(e, "k.pick");
  const trash = add(e, "k.trash");
  const say = add(e, "k.say");
  e.useOffer(at(say, "what"), offer(e, at(say, "what"), "File › name"));
  const clip = e.copy([...e.nodesOf(trash), ...e.nodesOf(say)])!;
  const first = e.pasteSteps(clip, { list: { node: e.graph.value.nodes[0]!.id, port: "then" } });
  const steps = e.steps.value;
  if ("reason" in steps) throw new Error(steps.reason);
  const ids = steps.starts[0]!.steps.map((s) => s.node);
  expect(ids).toHaveLength(5);
  expect(ids[3]).toBe(first);
  expect(ids.slice(1).map((id) => sentence(e, id))).toEqual([
    "Trash [File]",
    "Say [File › name]",
    "Trash [File]",
    "Say [File › name]",
  ]);
  expect(steps.loose).toEqual([]);
  expect(pick).toBe(ids[0]);
});

test("what a run did is told per step, in words", async () => {
  const e = useWorkflowEditor(vertex.manifest, archiveDrafts());
  const effects = {
    index: { byTag: async () => ["/v/a.md", "/v/b.md"] },
    fs: { rename: async (_: string, name: string) => `/v/${name}.md`, setProperty: async () => {} },
  };
  await e.run((live) =>
    run(vertex, e.snapshot(), { event: "vertex.onManual", effects, trace: "values", ...live }),
  );
  expect(e.outcome("n3")).toEqual({ runs: 1, text: "2 times" });
  expect(e.outcome("n7")).toEqual({ runs: 2, text: "2 times" });
  const bad = {
    ...effects,
    fs: { ...effects.fs, rename: () => Promise.reject(new Error("The name is taken")) },
  };
  await e.run((live) =>
    run(vertex, e.snapshot(), { event: "vertex.onManual", effects: bad, trace: "values", ...live }),
  );
  expect(e.outcome("n5")?.fault).toBe("The name is taken");
});
export type { PortRef };
