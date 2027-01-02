// What a page of steps shows and can do, for an editor: its sentences, the names of its results, which values fit where,
// and what's wrong in words. The document itself is read and changed by `core/steps.ts`.
import { computed, ref, type ComputedRef, type Ref } from "vue";
import {
  addStep as addStepTo,
  addValue,
  clearInput,
  conversionKey,
  duplicateStep as duplicateStepIn,
  eachStep,
  endsOf,
  formatType,
  isGround,
  JOIN,
  moveStep as moveStepIn,
  nextId,
  ownInput,
  parseLabel,
  placeStep,
  reachOf,
  readSteps,
  readText,
  removeStep as removeStepIn,
  t,
  typeInput,
  useResult,
  validate,
  writeText,
  type DataPortDef,
  type Diagnostic,
  type DocumentV1,
  type Fault,
  type FunctionDecl,
  type Json,
  type NodeInstance,
  type NodeManifest,
  type NoSteps,
  type PortRef,
  type Reach,
  type Step,
  type StepInit,
  type StepPlace,
  type Steps,
  type TextPart,
  type TypeTerm,
} from "../core";
import type { CategoryView, NodeClip, PaletteEntry, Word, WorkflowEditor } from "./editor";
import type { WorkflowMessages } from "./messages";
import { typeName } from "./theme";

/** A piece of a step's sentence. */
export type SentencePart = { text: string } | { input: string } | { name: string };

export interface Sentence {
  parts: SentencePart[];
  /** Inputs the sentence doesn't hold that matter: needed ones, and others that are set. */
  also: string[];
  /** The rest: settings with a default, shown while the step is selected. */
  more: string[];
}

/** How an input is filled in: typed text, a number, a switch, a control of its own, or a value that's chosen. */
export type InputKind = "text" | "number" | "switch" | "select" | "list" | "choose";

/** A result or a value, as a chip shows it. */
export interface ValueView {
  label: string;
  icon: string;
  color?: string | undefined;
  /** The step's or value's node, and whether it's a value worked out here rather than a step's result. */
  from: PortRef;
  work: boolean;
  /** Set when the step it comes from hasn't run by then. */
  missing?: "later" | "never";
}

/** One thing that can go into an input. */
export interface ValueOffer {
  id: string;
  group: string;
  label: string;
  parts?: Word[] | undefined;
  /** More than the label says, e.g. which step gives it. */
  note?: string;
  icon: string;
  color?: string | undefined;
  make:
    | { result: PortRef }
    | { fixed: Json; type?: TypeTerm }
    /** A node that works it out, by its output `out`; \`from\` goes into its \`input\`. */
    | { node: StepInit; out: string; input?: string; from?: PortRef };
}

export interface OfferGroup {
  id: string;
  label: string;
  offers: ValueOffer[];
}

/** An input inside a step: from the step's own input down through the values in it. */
export type InputPath = readonly PortRef[];

export interface StepProblem {
  text: string;
  /** Something that's only not filled in yet: told once it keeps the workflow from running. */
  unfilled: boolean;
}

/** What a step did in the last run. */
export interface StepOutcome {
  runs: number;
  text?: string;
  fault?: string;
}

export interface StepsEditor {
  /** The open graph as steps, or why it can only be shown on the canvas. */
  readonly steps: ComputedRef<Steps | NoSteps>;
  sentence(node: string): Sentence;
  /** The same as plain text, with what's in it: `Move Glass beach to Archive`. */
  said(node: string): string;
  /** An input's label, as the language gives it. */
  inputLabel(at: PortRef): string;
  inputKind(at: PortRef): InputKind;
  /** The parts of a text input. */
  text(at: PortRef): TextPart[];
  /** What's wired into an input. */
  source(at: PortRef): PortRef | undefined;
  /** How an output is shown. With \`at\`, also whether it's there by the time that step runs. */
  view(from: PortRef, at?: PortRef): ValueView;
  /** The path to a value in a text, for the inputs of its own. */
  pathTo(path: InputPath, from: PortRef): InputPath;
  /** What can go into an input, grouped; \`part\` is the value in a text it would replace. */
  offers(path: InputPath, part?: number): OfferGroup[];
  /** Steps that can go into a place, in the order of `entries`. */
  stepEntries(place?: StepPlace): PaletteEntry[];
  /** Whether steps can go at the end of a list: not after one that ends the run. */
  canFollow(list: readonly Step[]): boolean;
  /** A block's or language's label for what runs from an exec output; none when the sentence says enough. */
  blockLabel(node: string, port: string): string | undefined;

  /** Adds a step; results that fit are put into what it needs. */
  addStep(
    place: StepPlace | undefined,
    entry: Pick<PaletteEntry, "type" | "init">,
  ): string | undefined;
  moveStep(node: string, place: StepPlace): boolean;
  /** Before or after the neighbours in its own list. */
  nudgeStep(node: string, by: 1 | -1): boolean;
  removeSteps(nodes: readonly string[]): void;
  duplicateStep(node: string): string | undefined;
  /** Puts copied steps into a place; the first one's id. */
  pasteSteps(clip: NodeClip, place: StepPlace): string | undefined;
  /** A step's own nodes: itself, the steps in it, and the values they use. */
  nodesOf(node: string): string[];
  setText(path: InputPath, parts: TextPart[]): void;
  setValue(path: InputPath, value: Json | undefined, type?: TypeTerm): void;
  /** Puts an offer into an input, or into a text: in the place of a part, or at \`at\` with \`insert\`. */
  useOffer(
    path: InputPath,
    offer: ValueOffer,
    into?: { part: number } | { insert: TextPart[][] },
  ): void;

  /** What's wrong with a step or a value in it, in words. */
  stepProblems(node: string): StepProblem[];
  explain(d: Diagnostic): string;
  /** Why a wire being drawn can't be: the problem it would make, between those ports. */
  explainWire(
    d: Diagnostic,
    wire: {
      source: string;
      sourceHandle?: string | null | undefined;
      target: string;
      targetHandle?: string | null | undefined;
    },
  ): string;
  explainFault(f: Fault): string;
  /** The step whose problems are told, since something tried to run. */
  readonly told: Ref<string | undefined>;
  /** True when nothing keeps the workflow from running; else goes to the first thing that does. */
  ready(): boolean;
  outcome(node: string): StepOutcome | undefined;
}

const STRING = t("string");
const NUMBER = t("number");
const BOOLEAN = t("boolean");
const upper = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const same = (a: PortRef, b: PortRef): boolean => a.node === b.node && a.port === b.port;
const isText = (term: TypeTerm | undefined): boolean =>
  term?.kind === "con" && term.id === "string";
const exitsOf = (fn: FunctionDecl): string[] => fn.exits ?? ["then"];
/** Problems of an input that's only not filled in yet, or filled in wrong: not of how things are wired. */
const UNFILLED = new Set(["E_REQUIRED_INPUT", "E_LITERAL_INVALID", "E_UNRESOLVED_TYPE"]);

const portOf = (handle: string | null | undefined): string => handle?.replace(/^\w+:/, "") ?? "";
const boundsOf = (node: NodeManifest | undefined) => (name: string) =>
  node?.typeParams?.find((p) => p.name === name)?.bound;
const inputNeeded = (n: NodeManifest): [string, DataPortDef] | undefined =>
  Object.entries(n.inputs ?? {}).find(([, d]) => d.required && d.wire !== false);
const isKeyOf = (n: NodeManifest | undefined, name: string): boolean =>
  Object.values(n?.inputs ?? {}).some(({ type }) => {
    const first = type.kind === "con" && type.id === "Dictionary" ? type.args?.[0] : undefined;
    return first?.kind === "var" && first.name === name;
  });

type Base = Omit<WorkflowEditor, keyof StepsEditor>;

/** Why a run stopped, in words. `problem` says an error a step threw, when it knows it. */
export function faultText(
  m: WorkflowMessages,
  f: Fault,
  problem?: (message: string) => string | undefined,
): string {
  switch (f.code) {
    case "E_STEP_LIMIT":
      return m.tooLong;
    case "E_DEPTH_LIMIT":
      return m.tooDeep;
    case "E_UNSET_VALUE":
      return m.notYet;
    case "E_NO_RETURN":
      return m.noFinish;
    case "E_NODE_THREW": {
      // What the step itself says, without the node's id in front.
      const own =
        f.node && f.message.startsWith(`${f.node}: `)
          ? f.message.slice(f.node.length + 2)
          : f.message;
      return problem?.(own) ?? own;
    }
    default:
      return m.broken;
  }
}

export function useSteps(
  editor: Base,
  problem?: (message: string) => string | undefined,
): StepsEditor {
  const { manifest, messages: m } = editor;
  const conversions = new Set(manifest.conversions.map((c) => conversionKey(c.from, c.to)));
  const nodeOf = (id: string): NodeInstance | undefined => byId.value.get(id);
  const byId = computed(() => {
    const { graph, functions } = editor.document.value.program;
    return new Map(
      [graph, ...functions.map((f) => f.graph)].flatMap((g) =>
        g.nodes.map((n) => [n.id, n] as const),
      ),
    );
  });
  const into = computed(() => {
    const { graph, functions } = editor.document.value.program;
    return new Map(
      [graph, ...functions.map((f) => f.graph)].flatMap((g) =>
        g.edges.map((e) => [`${e.to.node} ${e.to.port}`, e.from] as const),
      ),
    );
  });
  const source = (at: PortRef): PortRef | undefined => into.value.get(`${at.node} ${at.port}`);
  const inputOf = (at: PortRef): DataPortDef | undefined =>
    editor.ports(at.node)?.inputs.find(([name]) => name === at.port)?.[1];
  const manifestOf = (node: string): NodeManifest | undefined => editor.ports(node)?.manifest;
  const modeOf = (node: string) => manifestOf(node)?.mode;
  const isWork = (node: string): boolean => {
    const mode = modeOf(node);
    return (mode === "pure" || mode === "once") && nodeOf(node)?.type !== "core.entry";
  };
  const fnOf = (node: string): FunctionDecl | undefined =>
    editor.document.value.program.functions.find((f) => f.graph.nodes.some((n) => n.id === node));

  const steps = computed(() =>
    readSteps(editor.document.value, editor.analysis.value, editor.graphId.value),
  );
  const readable = computed(() => ("reason" in steps.value ? undefined : steps.value));
  const all = computed(() => (readable.value ? eachStep(readable.value) : []));
  const reach = computed<Map<string, Reach>>(() =>
    readable.value ? reachOf(readable.value, editor.analysis.value) : new Map(),
  );

  // ---- Names ----

  /** An output's own name: the type's for one that can be anything, as a loop's item is a Note when its list has notes. */
  function outputLabel({ node, port }: PortRef): string {
    const def = editor.ports(node)?.outputs.find(([name]) => name === port)?.[1];
    if (def?.type.kind === "var") {
      const term = editor.analysis.value.typeOf(node, port, "out");
      const type =
        term?.kind === "con" && !term.args?.length ? editor.types.get(term.id) : undefined;
      if (type?.label) return upper(type.label);
    }
    return upper(def?.label ?? port);
  }
  /** Results with the same name are numbered in the order of their steps: File, File 2. */
  const names = computed(() => {
    const count = new Map<string, number>();
    const out = new Map<string, string>();
    for (const node of [
      ...(readable.value?.starts.map((s) => s.node) ?? []),
      ...all.value.map((x) => x.step.node),
    ])
      for (const [port] of editor.ports(node)?.outputs ?? []) {
        const key = `${node} ${port}`;
        if (out.has(key)) continue;
        const label = outputLabel({ node, port });
        const n = (count.get(label) ?? 0) + 1;
        count.set(label, n);
        out.set(key, n > 1 ? `${label} ${n}` : label);
      }
    return out;
  });

  function sentence(node: string): Sentence {
    const n = nodeOf(node);
    const ports = editor.ports(node);
    if (!n || !ports) return { parts: [{ text: n?.type ?? node }], also: [], more: [] };
    const parts = partsOf(n, ports.manifest);
    const held = new Set(parts.flatMap((p) => ("input" in p ? [p.input] : [])));
    const others = ports.inputs.filter(([name]) => !held.has(name));
    const matters = ([name, def]: [string, DataPortDef]): boolean =>
      !!def.required || n.literals?.[name] !== undefined || !!source({ node, port: name });
    return {
      parts,
      also: others.filter(matters).map(([name]) => name),
      more: others.filter((x) => !matters(x)).map(([name]) => name),
    };
  }
  function partsOf(n: NodeInstance, label: NodeManifest): SentencePart[] {
    if (n.type === "core.set")
      return parseLabel(m.value.setTo).map((p) =>
        "input" in p && p.input === "variable" ? { name: label.label } : p,
      );
    if (n.type === "core.return") return [{ text: m.value.finish }];
    if (n.type === "core.entry") return [{ text: m.value.entry }];
    if (n.type === "core.call" || n.type === "core.get") return [{ name: label.label }];
    return parseLabel(label.label);
  }

  const inputLabel = (at: PortRef): string => {
    const label = inputOf(at)?.label;
    if (label) return label;
    // One of any number of them: 1, 2, 3.
    const v = manifestOf(at.node)?.variadic;
    const n =
      v?.kind === "input" && at.port.startsWith(v.prefix) ? at.port.slice(v.prefix.length) : "";
    return /^\d+$/.test(n) ? String(Number(n) + 1) : at.port;
  };

  /** What an input holds, in a few words; its name while it holds nothing. */
  function sayInput(at: PortRef, deep: number): string {
    if (deep > 6) return "…";
    if (inputKind(at) === "text") {
      const parts = text(at).map((p) => (typeof p === "string" ? p : say(p, deep + 1)));
      if (parts.length) return parts.join("");
    }
    const wired = source(at);
    if (wired) return say(wired, deep + 1);
    const value = nodeOf(at.node)?.literals?.[at.port] ?? inputOf(at)?.default;
    if (value === undefined) return inputLabel(at);
    return editor.show(value, editor.analysis.value.typeOf(at.node, at.port, "in"));
  }
  /** A step or a value as its sentence, with what's in it. */
  function said(node: string, deep = 0): string {
    const inner = (port: string): string => sayInput({ node, port }, deep);
    if (nodeOf(node)?.type === JOIN)
      return (editor.ports(node)?.inputs ?? []).map(([port]) => inner(port)).join("");
    const { parts, also } = sentence(node);
    return [
      parts.map((p) => ("text" in p ? p.text : "name" in p ? p.name : inner(p.input))).join(""),
      ...also.map(inner),
    ].join(" ");
  }
  /** A value in a few words, with what's in it: `File › name`, `File › name in capitals`. */
  function say(from: PortRef, deep = 0): string {
    const ports = editor.ports(from.node);
    if (!isWork(from.node) || !ports)
      return names.value.get(`${from.node} ${from.port}`) ?? outputLabel(from);
    const only = ports.manifest.property && ports.inputs.find(([, d]) => d.required)?.[0];
    return only
      ? `${sayInput({ node: from.node, port: only }, deep)} › ${outputName(from)}`
      : said(from.node, deep);
  }
  const outputName = ({ node, port }: PortRef): string =>
    editor.ports(node)?.outputs.find(([name]) => name === port)?.[1].label ?? port;

  function view(from: PortRef, at?: PortRef): ValueView {
    const look = editor.look(nodeOf(from.node)?.type ?? "");
    const work = isWork(from.node);
    const missing = at && !work ? missingAt(from, at) : undefined;
    // A property goes by what it's a property of.
    const of =
      work && manifestOf(from.node)?.property
        ? editor.ports(from.node)?.inputs.find(([, d]) => d.required)?.[0]
        : undefined;
    const origin = of ? source({ node: from.node, port: of }) : undefined;
    const shown = origin ? view(origin) : look;
    return {
      label: say(from),
      icon: shown.icon,
      color: shown.color,
      from,
      work,
      ...(missing && { missing }),
    };
  }
  /** Whether a step's result isn't there yet when the step at \`at\` runs. */
  function missingAt(from: PortRef, at: PortRef): "later" | "never" | undefined {
    const step = ownerOf(at.node);
    const mine = step === undefined ? undefined : reach.value.get(step);
    if (!mine) return undefined;
    if (readable.value?.starts.some((s) => s.node === from.node)) return undefined;
    const theirs = reach.value.get(from.node);
    if (!theirs) return "never";
    if (theirs.order > mine.order) return "later";
    if (from.node !== step) return undefined;
    // Its own result, which only some of its inputs can read.
    return mine.own(at.port).some((p) => same(p, from)) || at.node !== step ? undefined : "later";
  }

  /** The step each node belongs to: a value's is the first step that uses it. */
  const owners = computed(() => {
    const out = new Map<string, string>();
    const claim = (node: string, step: string): void => {
      if (out.has(node)) return;
      out.set(node, step);
      for (const [port] of editor.ports(node)?.inputs ?? []) {
        const from = source({ node, port });
        if (from && isWork(from.node)) claim(from.node, step);
      }
    };
    for (const { step } of all.value) out.set(step.node, step.node);
    for (const { step } of all.value)
      for (const [port] of editor.ports(step.node)?.inputs ?? []) {
        const from = source({ node: step.node, port });
        if (from && isWork(from.node)) claim(from.node, step.node);
      }
    return out;
  });
  const ownerOf = (node: string): string | undefined => owners.value.get(node);

  // ---- Inputs ----

  function inputKind(at: PortRef): InputKind {
    const def = inputOf(at);
    if (!def) return "choose";
    const term = editor.analysis.value.typeOf(at.node, at.port, "in");
    const pinned = def.type.kind === "var" ? nodeOf(at.node)?.typeArgs?.[def.type.name] : undefined;
    const from = source(at);
    // One that takes anything is text until something says otherwise.
    const open =
      def.type.kind === "var" &&
      !manifestOf(at.node)?.typeParams?.find((p) => p.name === (def.type as { name: string }).name)
        ?.bound;
    if (from && open) {
      const given = editor.analysis.value.typeOf(from.node, from.port, "out");
      return isText(given) ? "text" : "choose";
    }
    const anything = term?.kind === "var" || (term?.kind === "con" && term.id === "any");
    if (isText(term) || (open && !pinned && anything)) return "text";
    if (from) return "choose";
    const schema = term && isGround(term) ? editor.types.schemaFor(term) : undefined;
    if (Array.isArray(schema?.enum)) return def.wire === false ? "select" : "choose";
    if (schema?.type === "number" || schema?.type === "integer") return "number";
    if (schema?.type === "boolean") return def.wire === false ? "switch" : "choose";
    if (formatType(term ?? STRING) === "List<string>") return "list";
    return "choose";
  }

  const text = (at: PortRef): TextPart[] => readText(editor.document.value, at);

  // ---- What fits ----

  /** Whether a value of type \`from\` can go where \`to\` is wanted; type parameters stand for anything in their bounds. */
  function fits(
    from: TypeTerm,
    to: TypeTerm,
    bound: (name: string) => TypeTerm | undefined,
  ): boolean {
    if (from.kind === "var" || to.kind === "var") {
      if (from.kind === "var" && from.rigid && to.kind === "var" && to.rigid)
        return from.name === to.name;
      const open =
        to.kind === "var" && !to.rigid ? to : from.kind === "var" && !from.rigid ? from : undefined;
      if (!open) return editor.types.isSubtype(from, to);
      const limit = open.kind === "var" ? bound(open.name) : undefined;
      const other = open === to ? from : to;
      return (
        !limit ||
        other.kind === "var" ||
        editor.types.isSubtype(other, limit) ||
        editor.types.isSubtype(limit, other)
      );
    }
    if (to.id === "any") return true;
    if (from.id === to.id && from.args?.length)
      return from.args.every((a, i) => fits(a, to.args?.[i] ?? a, bound));
    return editor.types.isSubtype(from, to) || conversions.has(conversionKey(from, to));
  }
  const typeOut = (from: PortRef): TypeTerm | undefined =>
    editor.analysis.value.typeOf(from.node, from.port, "out");

  /** The type an input would take if it were empty. */
  function wanted(at: PortRef): TypeTerm | undefined {
    const doc = editor.snapshot();
    clearInput(doc, manifest, at);
    return validate(doc, manifest).typeOf(at.node, at.port, "in");
  }
  /** Results in reach of an input, nearest first. */
  function near(path: InputPath): PortRef[] {
    const [first] = path;
    const at = first && reach.value.get(first.node);
    return at && first ? [...at.own(first.port), ...at.before.toReversed()] : [];
  }

  function offers(path: InputPath, part?: number): OfferGroup[] {
    const at = path.at(-1)!;
    const parts = part === undefined ? undefined : text(at);
    const to = parts ? STRING : wanted(at);
    if (!to) return [];
    const atBound = boundsOf(manifestOf(at.node));
    // A Dictionary's key can only be of some types.
    const key = to.kind === "var" && !parts && isKeyOf(manifestOf(at.node), to.name);
    const goes = (term: TypeTerm | undefined): boolean =>
      !!term && fits(term, to, atBound) && (!key || !isGround(term) || editor.types.isKey(term));
    const groups = new Map<string, OfferGroup>();
    const put = (id: string, label: string, offer: Omit<ValueOffer, "group" | "id">): void => {
      const g = groups.get(id) ?? { id, label, offers: [] };
      groups.set(id, g);
      g.offers.push({ ...offer, group: id, id: `${id} ${g.offers.length}` });
    };
    const properties = manifest.nodes.filter((n) => n.property);
    for (const from of near(path)) {
      const gives = typeOut(from);
      if (!gives) continue;
      const v = view(from);
      const look = { icon: v.icon, color: v.color };
      if (goes(gives)) {
        const note = editor.title(from.node);
        put("before", m.value.fromBefore, {
          label: v.label,
          ...(note !== v.label && { note }),
          ...look,
          make: { result: from },
        });
      }
      // Anything fits an input that takes anything: then only what a result is, not all that can be read from it.
      if (gives.kind === "var" || gives.id === "any") continue;
      for (const n of properties) {
        const need = inputNeeded(n);
        if (!need || !fits(gives, need[1].type, boundsOf(n))) continue;
        for (const [out, def] of Object.entries(n.outputs ?? {}))
          if (goes(def.type))
            put("before", m.value.fromBefore, {
              label: `${v.label} › ${def.label ?? out}`,
              ...look,
              make: { node: { type: n.type }, out, input: need[0], from },
            });
      }
    }

    // What's there already, as part of something else.
    const was = parts ? parts[part!] : source(at);
    const gives = was && typeof was !== "string" ? typeOut(was) : undefined;
    if (was && typeof was !== "string" && gives)
      for (const e of editor.entries.value) {
        const n = manifest.nodes.find((x) => x.type === e.type);
        if (!n || (n.mode !== "pure" && n.mode !== "once") || n.type === JOIN) continue;
        const need = inputNeeded(n);
        if (!need || !fits(gives, need[1].type, boundsOf(n))) continue;
        for (const [out, def] of Object.entries(n.outputs ?? {})) {
          if (!goes(def.type)) continue;
          const inner = e.parts
            .map((p) =>
              "text" in p
                ? p.text
                : p.input === need[0]
                  ? say(was)
                  : (n.inputs?.[p.input]?.label ?? p.input),
            )
            .join("");
          put("with", m.value.doMore, {
            label: n.property ? `${say(was)} › ${def.label ?? out}` : inner,
            icon: e.icon,
            color: e.color,
            make: { node: { type: n.type }, out, input: need[0], from: was },
          });
        }
      }

    // Typed: for inputs that aren't written in the sentence itself.
    if (!parts) {
      const schema = isGround(to) ? editor.types.schemaFor(to) : undefined;
      if (schema?.type === "boolean")
        for (const [fixed, label] of [
          [true, m.value.yes],
          [false, m.value.no],
        ] as const)
          put("fixed", m.value.always, {
            label,
            icon: fixed ? "i-lucide-check" : "i-lucide-x",
            make: { fixed },
          });
      else if (Array.isArray(schema?.enum))
        for (const fixed of schema.enum as Json[])
          put("fixed", m.value.always, {
            label: editor.show(fixed, to),
            icon: "i-lucide-dot",
            make: { fixed },
          });
    }
    if (inputOf(at)?.type.kind === "var" && to.kind === "var" && (!parts || parts.length < 2))
      for (const [fixed, type, label, icon] of [
        ["", STRING, m.value.aText, "i-lucide-type"],
        [0, NUMBER, m.value.aNumber, "i-lucide-hash"],
        [true, BOOLEAN, m.value.yesOrNo, "i-lucide-toggle-left"],
      ] as const)
        put("fixed", m.value.always, { label, icon, make: { fixed, type } });

    for (const e of editor.entries.value) {
      if (e.mode !== "pure" && e.mode !== "once") continue;
      if (e.type === JOIN || e.type === "core.entry" || e.type === "core.return") continue;
      const category = editor.look(e.type).category;
      for (const { out, type, label } of outputsOf(e))
        if (goes(type))
          put(category.id, category.label, {
            label: outputsOf(e).length > 1 ? `${e.label} › ${label}` : e.label,
            ...(outputsOf(e).length < 2 && { parts: e.words }),
            ...(e.description !== undefined && { note: e.description }),
            icon: e.icon,
            color: e.color,
            make: { node: { type: e.type, ...e.init }, out },
          });
    }
    const order = [
      "before",
      "with",
      "fixed",
      ...editor.categories.value.map((c: CategoryView) => c.id),
    ];
    return [...groups.values()].toSorted((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  }

  /** What an entry gives, before there's a node of it. */
  function outputsOf(e: PaletteEntry): { out: string; type: TypeTerm; label: string }[] {
    if (e.type === "core.get") {
      const type = editor.variable(e.init?.ref ?? "")?.decl.type;
      return type ? [{ out: "value", type, label: e.label }] : [];
    }
    const outputs =
      e.type === "core.call"
        ? editor.document.value.program.functions.find((f) => f.id === e.init?.ref)?.outputs
        : manifest.nodes.find((n) => n.type === e.type)?.outputs;
    return Object.entries(outputs ?? {}).map(([out, d]) => ({
      out,
      type: d.type,
      label: d.label ?? out,
    }));
  }

  // ---- Edits ----

  /** Puts results that fit into what a new node needs, where there's nothing to type. */
  function fillIn(doc: DocumentV1, node: string, reachable: PortRef[]): void {
    const a = validate(doc, manifest);
    for (const [port, def] of a.ports(node)?.inputs ?? []) {
      const at = { node, port };
      const has = [doc.program.graph, ...doc.program.functions.map((f) => f.graph)].some((g) =>
        g.edges.some((e) => same(e.to, at)),
      );
      if (!def.required || def.wire === false || has) continue;
      const bound = boundsOf(a.ports(node)?.manifest);
      if (def.type.kind === "var" && !bound(def.type.name)) continue;
      if (def.type.kind === "con" && ["string", "number", "boolean", "any"].includes(def.type.id))
        continue;
      for (const from of reachable) {
        const gives = a.typeOf(from.node, from.port, "out");
        if (!gives || !fits(gives, def.type, bound)) continue;
        const before = new Set(a.diagnostics.map((d) => `${d.code} ${d.message}`));
        useResult(doc, manifest, at, from);
        const worse = validate(doc, manifest).diagnostics.some(
          (d) => !UNFILLED.has(d.code) && !before.has(`${d.code} ${d.message}`),
        );
        if (!worse) break;
        clearInput(doc, manifest, at);
      }
    }
  }

  /** The output an offer stands for, with the nodes it needs. */
  function outputFor(doc: DocumentV1, offer: ValueOffer, path: InputPath): PortRef | undefined {
    const { make } = offer;
    if ("result" in make) return make.result;
    if ("fixed" in make) return undefined;
    const id = addValue(
      doc,
      manifest,
      path[0]!.node,
      JSON.parse(JSON.stringify(make.node)) as StepInit,
    );
    if (id === undefined) return undefined;
    if (make.input !== undefined && make.from)
      useResult(doc, manifest, { node: id, port: make.input }, make.from);
    fillIn(doc, id, near(path));
    return { node: id, port: make.out };
  }

  function moveStep(node: string, place: StepPlace): boolean {
    let done = false;
    editor.edit((doc) => (done = moveStepIn(doc, manifest, node, place)));
    return done;
  }

  const lastPlace = (): StepPlace | undefined => {
    const start = readable.value?.starts.find((s) => s.port !== undefined);
    return start && { list: { node: start.node, port: start.port! } };
  };

  const entryOf = (type: string) => manifest.nodes.find((n) => n.type === type);

  /** A page needs something that starts it; a language with one way to start puts it there by itself. */
  function ensureStart(doc: DocumentV1): StepPlace | undefined {
    const events = manifest.nodes.filter((n) => n.mode === "event" && n.exec?.out.length);
    const [only] = events;
    if (!only || editor.graphId.value !== "main") return undefined;
    const there = doc.program.graph.nodes.find((n) => entryOf(n.type)?.mode === "event");
    const id = there?.id ?? nextId(doc, "n");
    if (!there) doc.program.graph.nodes.unshift({ id, type: only.type, version: only.version });
    return { list: { node: id, port: (there ? entryOf(there.type)! : only).exec!.out[0]! } };
  }

  const nodesOf = (node: string): string[] => {
    const at = all.value.find((x) => x.step.node === node);
    if (!at) return [];
    const inside = eachStep({ starts: [{ node, steps: [at.step] }], loose: [] }).map(
      (x) => x.step.node,
    );
    const mine = new Set(inside);
    return [
      ...mine,
      ...[...owners.value].flatMap(([n, step]) => (mine.has(step) && !mine.has(n) ? [n] : [])),
    ];
  };

  // ---- Problems in words ----

  const edgeById = (id: string | undefined) =>
    [
      editor.document.value.program.graph,
      ...editor.document.value.program.functions.map((f) => f.graph),
    ]
      .flatMap((g) => g.edges)
      .find((e) => e.id === id);

  function explain(d: Diagnostic): string {
    const msg = m.value;
    const { node, port } = d.at ?? {};
    switch (d.code) {
      case "E_REQUIRED_INPUT":
        return msg.needs(node && port ? inputLabel({ node, port }) : "");
      case "E_LITERAL_INVALID":
      case "E_UNRESOLVED_TYPE":
        return node && port ? msg.doesNotFit(inputLabel({ node, port })) : msg.broken;
      case "E_TYPE_MISMATCH":
      case "E_NO_COMMON_TYPE":
      case "E_INFINITE_TYPE":
      case "E_KEY_TYPE": {
        const e = edgeById(d.at?.edge);
        const from = e && typeOut(e.from);
        const to = e && editor.analysis.value.typeOf(e.to.node, e.to.port, "in");
        return from && to
          ? msg.wrongKind(typeName(editor, from), typeName(editor, to))
          : msg.mixedKinds;
      }
      case "E_EXEC_CYCLE":
      case "E_DATA_CYCLE":
        return msg.circle;
      case "E_UNKNOWN_NODE_TYPE":
        return msg.unknownStep;
      case "E_NEWER_FORMAT":
      case "E_NEWER_LANGUAGE":
      case "E_NEWER_NODE":
        return msg.newer;
      case "E_UNKNOWN_REF":
        return msg.gone;
      case "E_FUNCTION_SHAPE":
        return msg.blockShape;
      default:
        return msg.broken;
    }
  }

  const explainFault = (f: Fault): string => faultText(m.value, f, problem);

  function stepProblems(node: string): StepProblem[] {
    const mine = new Set([node, ...[...owners.value].flatMap(([n, s]) => (s === node ? [n] : []))]);
    const { edges } = editor.graph.value;
    const ours = new Set(edges.flatMap((e) => (mine.has(e.to.node) ? [e.id] : [])));
    const found = editor.analysis.value.diagnostics.filter(
      (d) => (d.at?.node && mine.has(d.at.node)) || (d.at?.edge && ours.has(d.at.edge)),
    );
    const late = [...mine].flatMap((n) =>
      (editor.ports(n)?.inputs ?? []).flatMap(([port]) => {
        const from = source({ node: n, port });
        const v = from && !isWork(from.node) ? view(from, { node: n, port }) : undefined;
        return v?.missing ? [{ text: m.value.missing(v.label, v.missing), unfilled: false }] : [];
      }),
    );
    const wrong = found.map((d) => ({ text: explain(d), unfilled: d.code === "E_REQUIRED_INPUT" }));
    return [...new Map([...late, ...wrong].map((p) => [p.text, p])).values()];
  }

  const told = ref<string>();

  return {
    steps,
    sentence,
    said: (node) => said(node),
    inputLabel,
    inputKind,
    text,
    source,
    view,
    offers,
    pathTo(path, from) {
      const join = source(path.at(-1)!);
      if (!join || same(join, from) || nodeOf(join.node)?.type !== JOIN) return path;
      const port = editor
        .ports(join.node)
        ?.inputs.find(([p]) => same(source({ node: join.node, port: p }) ?? path[0]!, from))?.[0];
      return port === undefined ? path : [...path, { node: join.node, port }];
    },

    canFollow(list) {
      const last = list.at(-1);
      return !last || endsOf(last, editor.analysis.value).length > 0;
    },

    stepEntries(place) {
      // Something that ends a run can't go before other steps.
      return editor.entries.value.filter(
        (e) =>
          (e.mode === "exec" || (e.type === "core.return" && e.mode === "pure")) &&
          // Steps run in order as they are.
          entryOf(e.type)?.variadic?.kind !== "execOut" &&
          !(place?.before !== undefined && e.type === "core.return"),
      );
    },

    blockLabel(node, port) {
      const mf = manifestOf(node);
      const outs = editor.ports(node)?.execOut ?? [];
      // "If …" and "For each …" say what comes first; a choice's ways each need their name.
      const first = outs.includes("done") && mf?.type !== "core.call" && outs[0] === port;
      return first ? undefined : upper(mf?.exec?.labels?.[port] ?? port);
    },

    addStep(place, entry) {
      let id: string | undefined;
      editor.edit((doc) => {
        const at = place ?? lastPlace() ?? ensureStart(doc);
        if (!at) return;
        const init = JSON.parse(JSON.stringify({ type: entry.type, ...entry.init })) as StepInit;
        id = addStepTo(doc, manifest, at, init);
        if (id === undefined) return;
        const a = validate(doc, manifest);
        const now = readSteps(doc, a, editor.graphId.value);
        const before = "reason" in now ? undefined : reachOf(now, a).get(id)?.before;
        fillIn(doc, id, before?.toReversed() ?? []);
      });
      return id;
    },
    moveStep,
    nudgeStep(node, by) {
      const at = all.value.find((x) => x.step.node === node);
      if (!at?.list) return false;
      const before = at.siblings[by < 0 ? at.index - 1 : at.index + 2]?.node;
      if (by < 0 ? before === undefined : at.index === at.siblings.length - 1) return false;
      return moveStep(node, { list: at.list, ...(before !== undefined && { before }) });
    },
    removeSteps(nodes) {
      editor.edit((doc) => {
        for (const id of nodes) removeStepIn(doc, manifest, id);
      });
    },
    duplicateStep(node) {
      let id: string | undefined;
      editor.edit((doc) => (id = duplicateStepIn(doc, manifest, node)));
      return id;
    },
    pasteSteps(clip, place) {
      const had = new Set(Object.keys(editor.document.value.view.positions));
      const ids = editor.paste(clip);
      if (!ids.length) return undefined;
      // The first of a chain goes into the place, one chain after the other; values nothing uses don't stay.
      const a = editor.analysis.value;
      const mine = new Set(ids);
      const led = new Set(
        editor.graph.value.edges.flatMap((e) =>
          mine.has(e.from.node) && a.ports(e.to.node)?.execIn.includes(e.to.port)
            ? [e.to.node]
            : [],
        ),
      );
      const heads = ids.filter((id) => modeOf(id) === "exec" && !led.has(id));
      let first: string | undefined;
      editor.edit((doc) => {
        for (const id of heads) {
          const chain = chainFrom(doc, id);
          for (const step of chain) if (placeStep(doc, manifest, step, place)) first ??= step;
        }
        for (const id of Object.keys(doc.view.positions))
          if (!had.has(id)) delete doc.view.positions[id];
      });
      if (first === undefined) editor.removeNodes(ids);
      return first;
    },
    nodesOf,

    setText(path, parts) {
      const at = path.at(-1)!;
      editor.edit(
        (doc) => writeText(doc, manifest, ownInput(doc, manifest, [...path]), parts),
        `text ${path[0]!.node} ${path.map((p) => p.port).join(" ")} ${at.port}`,
      );
    },
    setValue(path, value, type) {
      editor.edit(
        (doc) => typeInput(doc, manifest, ownInput(doc, manifest, [...path]), value, type),
        `value ${path[0]!.node} ${path.map((p) => p.port).join(" ")}`,
      );
    },
    useOffer(path, offer, where) {
      editor.edit((doc) => {
        const at = ownInput(doc, manifest, [...path]);
        const { make } = offer;
        if ("fixed" in make) {
          clearInput(doc, manifest, at);
          typeInput(doc, manifest, at, make.fixed, make.type);
          return;
        }
        const from = outputFor(doc, offer, path);
        if (!from) return;
        if (!where) return useResult(doc, manifest, at, from);
        if ("insert" in where) {
          const [before = [], rest = []] = where.insert;
          return writeText(doc, manifest, at, [...before, from, ...rest]);
        }
        const parts = readText(doc, at);
        parts[where.part] = from;
        writeText(doc, manifest, at, parts);
      });
    },

    stepProblems,
    explain,
    explainWire(d, { source: a, sourceHandle, target: b, targetHandle }) {
      if (d.code === "E_KIND_MISMATCH") return m.value.orderOrValue;
      if (d.code !== "E_TYPE_MISMATCH" || !d.at?.edge) return explain(d);
      const from = typeOut({ node: a, port: portOf(sourceHandle) });
      const to = wanted({ node: b, port: portOf(targetHandle) });
      return from && to
        ? m.value.wrongKind(typeName(editor, from), typeName(editor, to))
        : explain(d);
    },
    explainFault,
    told,
    ready() {
      const doc = editor.document.value;
      const first = (graph: string): string | undefined => {
        const was = readSteps(doc, editor.analysis.value, graph);
        if ("reason" in was || graph !== editor.graphId.value) return undefined;
        return eachStep(was).find((x) => stepProblems(x.step.node).length)?.step.node;
      };
      let node = first(editor.graphId.value);
      if (node === undefined) {
        const [d] = editor.analysis.value.diagnostics;
        if (!d) return true;
        node = d.at?.node ?? edgeById(d.at?.edge)?.to.node;
        if (node === undefined) {
          if (d.at?.function) editor.graphId.value = d.at.function;
          return false;
        }
        const fn = fnOf(node);
        editor.graphId.value = fn?.id ?? "main";
        node = first(editor.graphId.value) ?? ownerOf(node) ?? node;
      }
      told.value = node;
      editor.focus(node);
      return false;
    },

    outcome(node) {
      const trace = editor.traced.value.nodes.get(node);
      if (!trace?.runs) return trace?.fault && { runs: 0, fault: explainFault(trace.fault) };
      const out: StepOutcome = { runs: trace.runs };
      if (trace.fault) out.fault = explainFault(trace.fault);
      const fn = fnOf(node);
      const ports = editor.ports(node);
      if (!ports) return out;
      if (trace.fires > 0 && Object.keys(ports.manifest.scopes ?? {}).length)
        out.text = m.value.times(trace.fires);
      else if (trace.runs > 1) out.text = m.value.times(trace.runs);
      else if (trace.exit && ports.execOut.length > 1 && trace.exit !== "done")
        out.text = upper(ports.manifest.exec?.labels?.[trace.exit] ?? trace.exit);
      else if (nodeOf(node)?.type === "core.return" && fn && exitsOf(fn).length > 1)
        out.text = nodeOf(node)?.ref ?? exitsOf(fn)[0]!;
      else {
        const given = ports.outputs.find(([port]) => trace.values.has(port));
        if (given)
          out.text = editor.show(trace.values.get(given[0]), typeOut({ node, port: given[0] }));
      }
      return out;
    },
  };

  /** A chain's nodes from its first on, each freed of the wire to the next. */
  function chainFrom(doc: DocumentV1, first: string): string[] {
    const graph =
      doc.program.functions.find((f) => f.graph.nodes.some((n) => n.id === first))?.graph ??
      doc.program.graph;
    const a = validate(doc, manifest);
    const chain: string[] = [];
    for (let id: string | undefined = first; id !== undefined && !chain.includes(id);) {
      chain.push(id);
      const outs: string[] = a.ports(id)?.execOut ?? [];
      const on: string | undefined =
        outs.length === 1 ? outs[0] : outs.includes("done") ? "done" : undefined;
      const edge = graph.edges.find((e) => e.from.node === id && e.from.port === on);
      if (edge) graph.edges = graph.edges.filter((e) => e !== edge);
      id = edge?.to.node;
    }
    return chain;
  }
}
