import { describe, expect, test } from "vitest";
import type { DocumentV1, PortRef } from "./document";
import { archiveDrafts, vertex as tenth } from "./fixtures/section10";
import { defineLanguage } from "./language";
import { std } from "./std";
import {
  addStep,
  addValue,
  clearInput,
  duplicateStep,
  eachStep,
  moveStep,
  ownInput,
  reachOf,
  readSteps,
  readText,
  removeStep,
  type Step,
  type StepPlace,
  type Steps,
  type TextPart,
  typeInput,
  useResult,
  writeText,
} from "./steps";
import { buildDocument, type DocumentSpec } from "./testing";
import { t, tvar } from "./types";
import { validate } from "./validate";

const str = t("string");
const File = t("k.File");
const then = { out: ["then"] };

/** One node of every shape a step or a value can have. */
const kit = defineLanguage({ id: "k", version: 1, include: [std] })
  .type({ id: "k.File", label: "File", schema: { type: "string" } })
  .node({ type: "k.start", version: 1, mode: "event", label: "Start", exec: then })
  .node({
    type: "k.pick",
    version: 1,
    mode: "exec",
    label: "Pick",
    exec: then,
    outputs: { file: { type: File } },
    run: () => "then",
  })
  .node({
    type: "k.say",
    version: 1,
    mode: "exec",
    label: "Say {what}",
    typeParams: [{ name: "T" }],
    exec: then,
    inputs: { what: { type: tvar("T"), required: true } },
    run: () => "then",
  })
  .node({
    type: "k.choose",
    version: 1,
    mode: "exec",
    label: "Choose",
    exec: { out: ["yes", "no"] },
    run: () => "yes",
  })
  .node({
    type: "k.nameOf",
    version: 1,
    mode: "pure",
    label: "Name of {file}",
    inputs: { file: { type: File, required: true } },
    outputs: { name: { type: str } },
    run: () => ({ name: "" }),
  })
  .node({
    type: "k.now",
    version: 1,
    mode: "once",
    label: "Now",
    outputs: { now: { type: str } },
    run: () => ({ now: "" }),
  })
  .build();
const { manifest } = kit;
const make = (spec: DocumentSpec): DocumentV1 => buildDocument(kit, spec);

const read = (doc: DocumentV1, graph?: string): Steps => {
  const steps = readSteps(doc, validate(doc, manifest), graph);
  if ("reason" in steps) throw new Error(`${steps.reason} at ${steps.node}`);
  return steps;
};
/** `a b{yes: c | no: } d` */
const show = (doc: DocumentV1, graph?: string): string => {
  const line = (steps: Step[]): string =>
    steps
      .map((s) =>
        s.blocks.length
          ? `${s.node}{${s.blocks.map((b) => `${b.port}:${b.steps.length ? ` ${line(b.steps)}` : ""}`).join(" | ")}}`
          : s.node,
      )
      .join(" ");
  return read(doc, graph)
    .starts.map((s) => line(s.steps))
    .join(" / ");
};
const why = (doc: DocumentV1): string => {
  const steps = readSteps(doc, validate(doc, manifest));
  return "reason" in steps ? `${steps.reason} ${steps.node}` : "readable";
};

describe("reading a graph as steps", () => {
  test("a loop's body is inside it, and what comes after is after it", () => {
    const doc = archiveDrafts();
    const steps = readSteps(doc, validate(doc, tenth.manifest)) as Steps;
    expect(steps.starts).toEqual([
      {
        node: "n1",
        port: "then",
        steps: [
          {
            node: "n3",
            blocks: [
              {
                port: "body",
                steps: [
                  { node: "n5", blocks: [] },
                  { node: "n7", blocks: [] },
                ],
              },
            ],
          },
        ],
      },
    ]);
  });

  test("what both ways out of a choice lead to follows the choice, also through choices in them", () => {
    const doc = make({
      nodes: {
        go: "k.start",
        a: "k.choose",
        b: "k.choose",
        c: "k.pick",
        d: "k.pick",
        e: "k.pick",
      },
      edges: [
        "go.then > a.exec",
        "a.yes > b.exec",
        "b.yes > c.exec",
        "b.no > d.exec",
        "c.then > d.exec",
        "d.then > e.exec",
        "a.no > e.exec",
      ],
    });
    expect(show(doc)).toBe("a{yes: b{yes: c | no:} d | no:} e");
  });

  test("a step after only one way out belongs to that way", () => {
    const doc = make({
      nodes: { go: "k.start", a: "k.choose", b: "k.pick" },
      edges: ["go.then > a.exec", "a.no > b.exec"],
    });
    expect(show(doc)).toBe("a{yes: | no: b}");
  });

  test("wires steps can't say are refused, with the step they meet at", () => {
    const into = make({
      nodes: { go: "k.start", i: "std.if", a: "k.pick", c: "k.pick" },
      edges: ["go.then > i.exec", "i.then > a.exec", "a.then > c.exec", "i.done > c.exec"],
    });
    expect(why(into)).toBe("join c");
    const ring = make({
      nodes: { go: "k.start", a: "k.pick", b: "k.pick" },
      edges: ["go.then > a.exec", "a.then > b.exec", "b.then > a.exec"],
    });
    expect(why(ring)).toBe("cycle a");
    expect(why(make({ nodes: { go: "k.start", a: "k.gone" } }))).toBe("unknown a");
  });

  test("what nothing starts is loose, and doesn't get in the way of a step it leads to", () => {
    const doc = make({
      nodes: { go: "k.start", a: "k.pick", x: "k.pick", y: "k.pick", v: "k.now" },
      edges: ["go.then > a.exec", "x.then > y.exec", "y.then > a.exec"],
    });
    expect(show(doc)).toBe("a");
    expect(read(doc).loose).toEqual(["x", "v"]);
  });

  test("a hostile nesting is refused, not followed", () => {
    const nodes = Object.fromEntries(
      Array.from({ length: 5000 }, (_, i) => [`n${i}`, i ? "std.if" : "k.start"]),
    );
    const edges = Array.from({ length: 4999 }, (_, i) => `n${i}.then > n${i + 1}.exec`);
    expect(why(make({ nodes, edges }))).toMatch(/^deep/);
  });

  test("a step reaches what ran before it and what's around it, and a filter its own item", () => {
    const doc = make({
      nodes: {
        go: "k.start",
        p: "k.pick",
        l: "std.forEach",
        s: "k.say",
        f: "std.filter",
        z: "k.say",
      },
      edges: [
        "go.then > p.exec",
        "p.then > l.exec",
        "l.body > s.exec",
        "l.done > f.exec",
        "f.then > z.exec",
      ],
    });
    const reach = reachOf(read(doc), validate(doc, manifest));
    const names = (refs: PortRef[]) => refs.map((r) => `${r.node}.${r.port}`).join(" ");
    expect(names(reach.get("s")!.before)).toBe("p.file l.item l.index");
    expect(names(reach.get("f")!.before)).toBe("p.file");
    expect(names(reach.get("f")!.own("keep"))).toBe("f.item f.index");
    expect(names(reach.get("z")!.before)).toBe("p.file f.list");
  });
});

describe("editing steps", () => {
  const two = (): DocumentV1 =>
    make({
      nodes: { go: "k.start", a: "k.choose", b: "k.pick", c: "k.pick" },
      edges: ["go.then > a.exec", "a.yes > b.exec", "b.then > c.exec", "a.no > c.exec"],
    });
  const yes: PortRef = { node: "a", port: "yes" };
  const top: PortRef = { node: "go", port: "then" };

  test("a step goes before another, at the end of a branch, or after all of them", () => {
    const doc = two();
    expect(show(doc)).toBe("a{yes: b | no:} c");
    const d = addStep(doc, manifest, { list: top, before: "c" }, { type: "k.pick" });
    expect(show(doc)).toBe(`a{yes: b | no:} ${d} c`);
    const e = addStep(doc, manifest, { list: yes }, { type: "k.pick" });
    expect(show(doc)).toBe(`a{yes: b ${e} | no:} ${d} c`);
    const f = addStep(doc, manifest, { list: { node: "a", port: "no" } }, { type: "k.choose" });
    expect(show(doc)).toBe(`a{yes: b ${e} | no: ${f}{yes: | no:}} ${d} c`);
    const g = addStep(doc, manifest, { list: top }, { type: "k.pick" });
    expect(show(doc)).toBe(`a{yes: b ${e} | no: ${f}{yes: | no:}} ${d} c ${g}`);
  });

  test("a step moves with what's in it, and can't move into itself", () => {
    const doc = two();
    expect(moveStep(doc, manifest, "a", { list: yes })).toBe(false);
    expect(moveStep(doc, manifest, "a", { list: top })).toBe(true);
    expect(show(doc)).toBe("c a{yes: b | no:}");
    expect(moveStep(doc, manifest, "c", { list: yes, before: "b" })).toBe(true);
    expect(show(doc)).toBe("a{yes: c b | no:}");
  });

  test("deleting a step closes the gap and takes the values only it used", () => {
    const doc = make({
      nodes: {
        go: "k.start",
        p: "k.pick",
        q: "k.say",
        r: "k.say",
        n: "k.nameOf",
        j: { type: "std.concat", variadic: 3, literals: { arg0: "The ", arg2: " is gone." } },
      },
      edges: [
        "go.then > p.exec",
        "p.then > q.exec",
        "q.then > r.exec",
        "p.file > n.file",
        "n.name > j.arg1",
        "j.out > q.what",
        "n.name > r.what",
      ],
    });
    removeStep(doc, manifest, "q");
    expect(show(doc)).toBe("p r");
    expect(doc.program.graph.nodes.map((n) => n.id)).toEqual(["go", "p", "r", "n"]);
  });

  test("a text closes up around a value that went away", () => {
    const doc = make({
      nodes: {
        go: "k.start",
        l: "std.forEach",
        s: "k.say",
        j: { type: "std.concat", variadic: 3, literals: { arg0: "a ", arg2: " b" } },
      },
      edges: ["go.then > l.exec", "l.done > s.exec", "l.index > j.arg1", "j.out > s.what"],
    });
    removeStep(doc, manifest, "l");
    expect(readText(doc, { node: "s", port: "what" })).toEqual(["a  b"]);
    expect(doc.program.graph.nodes.map((n) => n.id)).toEqual(["go", "s"]);
  });

  test("a copy has its own values, and reads the same results", () => {
    const doc = make({
      nodes: { go: "k.start", p: "k.pick", s: "k.say", n: "k.nameOf", z: "k.pick" },
      edges: [
        "go.then > p.exec",
        "p.then > s.exec",
        "s.then > z.exec",
        "p.file > n.file",
        "n.name > s.what",
      ],
    });
    const copy = duplicateStep(doc, manifest, "s")!;
    expect(show(doc)).toBe(`p s ${copy} z`);
    const [value] = readText(doc, { node: copy, port: "what" }) as PortRef[];
    expect(value!.node).not.toBe("n");
    expect(validate(doc, manifest).diagnostics).toEqual([]);
  });
});

describe("values", () => {
  const doc = (): DocumentV1 =>
    make({
      nodes: { go: "k.start", p: "k.pick", s: "k.say", r: "k.say" },
      edges: ["go.then > p.exec", "p.then > s.exec", "s.then > r.exec"],
    });
  const what: PortRef = { node: "s", port: "what" };
  const ids = (d: DocumentV1): number => d.program.graph.nodes.length;

  test("a text with a value in it is one sentence, and plain text again without", () => {
    const d = doc();
    const name = addValue(d, manifest, "s", { type: "k.nameOf" })!;
    useResult(d, manifest, { node: name, port: "file" }, { node: "p", port: "file" });
    const value = { node: name, port: "name" };
    writeText(d, manifest, what, ["The file “", value, "” is gone."]);
    expect(readText(d, what)).toEqual(["The file “", value, "” is gone."]);
    expect(validate(d, manifest).diagnostics.filter((x) => x.at?.node === "s")).toEqual([]);
    writeText(d, manifest, what, ["“", value, "”", " is ", "gone."]);
    expect(readText(d, what)).toEqual(["“", value, "” is gone."]);
    writeText(d, manifest, what, [value]);
    expect(d.program.graph.nodes.some((n) => n.type === "std.concat")).toBe(false);
    expect(readText(d, what)).toEqual([value]);
    writeText(d, manifest, what, ["Gone"]);
    expect(ids(d)).toBe(4);
    expect(readText(d, what)).toEqual(["Gone"]);
    clearInput(d, manifest, what);
    expect(d.program.graph.nodes.find((n) => n.id === "s")).toEqual({
      id: "s",
      version: 1,
      type: "k.say",
    });
  });

  test("typing into an input that takes anything says what it is", () => {
    const d = doc();
    typeInput(d, manifest, what, 5, t("number"));
    expect(d.program.graph.nodes.find((n) => n.id === "s")).toMatchObject({
      literals: { what: 5 },
      typeArgs: { T: t("number") },
    });
    useResult(d, manifest, what, { node: "p", port: "file" });
    expect(d.program.graph.nodes.find((n) => n.id === "s")).not.toHaveProperty("typeArgs");
  });

  test("changing a value two sentences use changes only the one", () => {
    const d = doc();
    const name = addValue(d, manifest, "s", { type: "k.nameOf" })!;
    const value = { node: name, port: "name" };
    useResult(d, manifest, what, value);
    useResult(d, manifest, { node: "r", port: "what" }, value);
    const at = ownInput(d, manifest, [what, { node: name, port: "file" }]);
    typeInput(d, manifest, at, "a.md");
    expect(at.node).not.toBe(name);
    expect(d.program.graph.nodes.find((n) => n.id === name)).not.toHaveProperty("literals");
  });

  test("a value read once a run is shared", () => {
    const d = doc();
    expect(addValue(d, manifest, "s", { type: "k.now" })).toBe(
      addValue(d, manifest, "r", { type: "k.now" }),
    );
  });
});

// A page of steps can only make documents it can read again, whatever is done on it.
test("a thousand random edits leave steps the engine accepts", () => {
  let seed = 7;
  const random = (n: number): number => {
    seed = (seed * 48271) % 2147483647;
    return seed % n;
  };
  const pick = <T>(list: readonly T[]): T => list[random(list.length)]!;
  const types = ["k.pick", "k.say", "k.choose", "std.if", "std.forEach", "std.try", "std.filter"];
  const doc = make({
    nodes: { go: "k.start", a: "k.pick" },
    edges: ["go.then > a.exec"],
  });
  const fine = new Set(["E_REQUIRED_INPUT", "E_UNRESOLVED_TYPE", "E_TYPE_MISMATCH"]);
  for (let i = 0; i < 1000; i++) {
    const before = JSON.stringify(doc);
    const steps = read(doc);
    const all = eachStep(steps);
    const lists: StepPlace[] = [
      { list: { node: "go", port: "then" } },
      ...all.flatMap(({ step, list }) => [
        { list: list!, before: step.node },
        ...step.blocks.map((b) => ({ list: { node: step.node, port: b.port } })),
      ]),
    ];
    const op = random(all.length > 14 ? 8 : 6);
    const some = all.length ? pick(all).step.node : undefined;
    if (op <= 1) addStep(doc, manifest, pick(lists), { type: pick(types) });
    else if (op === 2 && some) {
      if (!moveStep(doc, manifest, some, pick(lists)) && JSON.stringify(doc) !== before)
        throw new Error("A move that can't be made changed something");
    } else if (op === 3 && some) {
      const reach = reachOf(steps, validate(doc, manifest));
      const say = all.find((x) =>
        doc.program.graph.nodes.some((n) => n.id === x.step.node && n.type === "k.say"),
      );
      const refs = say && reach.get(say.step.node)!.before;
      if (refs?.length) {
        const parts: TextPart[] = [pick(["", "a", "b "]), pick(refs), pick(["", "c"]), pick(refs)];
        writeText(doc, manifest, { node: say!.step.node, port: "what" }, parts.slice(random(3)));
      }
    } else if (op === 4 && some) duplicateStep(doc, manifest, some);
    else if (some) removeStep(doc, manifest, some);

    const { diagnostics } = validate(doc, manifest);
    expect(diagnostics.filter((d) => !fine.has(d.code))).toEqual([]);
    const now = read(doc);
    expect(now.loose).toEqual([]);
    // Nothing is left behind: every node is a step, a start, or a value something uses.
    const used = new Set(doc.program.graph.edges.map((e) => e.from.node));
    const known = new Set(["go", ...eachStep(now).map((x) => x.step.node)]);
    expect(doc.program.graph.nodes.filter((n) => !known.has(n.id) && !used.has(n.id))).toEqual([]);
  }
});
