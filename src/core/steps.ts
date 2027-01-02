// A graph read as steps, and every edit a page of steps makes, as edits to the same document. Nothing here is stored:
// the steps are found in the exec wires each time, so a file written on the canvas and one written as steps are one.
import type {
  DocumentV1,
  EdgeInstance,
  FunctionDecl,
  Graph,
  NodeInstance,
  PortRef,
} from "./document";
import { nextId } from "./extract";
import type { LanguageManifest, NodeManifest } from "./manifest";
import type { Json } from "./schema";
import { t, type TypeTerm } from "./types";
import { type Analysis, type NodePorts, validate } from "./validate";

/** What runs from one exec output of a step, before (`For each`) or instead of (`If no`) what follows the step. */
export interface StepBlock {
  port: string;
  steps: Step[];
}

/** An exec node. */
export interface Step {
  node: string;
  blocks: StepBlock[];
}

export interface StepStart {
  /** An event node, a block's entry, or for a block that only works out values its entry too. */
  node: string;
  /** The exec output the steps follow; none in a block without exec nodes, whose one step is its return. */
  port?: string;
  steps: Step[];
}

export interface Steps {
  starts: StepStart[];
  /** Nodes nothing leads to: the first of each chain, and values nothing uses. */
  loose: string[];
}

/**
 * Why a graph can't be read as steps. `join`: a wire leaves a branch for a step others lead to as well, or only some
 * branches go on. `cycle`: steps lead back to themselves. `unknown`: a node without ports. `deep`: too many levels.
 */
export interface NoSteps {
  reason: "join" | "cycle" | "unknown" | "deep";
  node: string;
}

/** Where a step goes: in the list that follows `list` (an exec output), before one of its steps or at its end. */
export interface StepPlace {
  list: PortRef;
  before?: string;
}

/** Text with values in it: what is typed, and the outputs put between. */
export type TextPart = string | PortRef;

/** Nested deeper, a graph is for the canvas. Documents are untrusted, and reading them recurses this far. */
const MAX_DEPTH = 64;
/** The node that text with values in it is kept in. */
export const JOIN = "std.concat";
const JOIN_PORT = "arg";
const STRING = t("string");

interface Flow {
  /** The exec output that goes on after the step. */
  next?: string;
  blocks: string[];
  /** One of `blocks` is taken, and what follows the step follows them all. */
  either: boolean;
}

/**
 * How a node's exec outputs are meant: a single one goes on; `done` goes on after the others have run; numbered ones run
 * in order and nothing follows; others are ways to go on, as a called block's exits always are.
 */
export function flowOf(ports: NodePorts): Flow {
  const { execOut: outs, manifest } = ports;
  if (manifest.variadic?.kind === "execOut") return { blocks: outs, either: false };
  if (outs.length === 1) return { next: outs[0]!, blocks: [], either: false };
  if (outs.includes("done") && manifest.type !== "core.call")
    return { next: "done", blocks: outs.filter((p) => p !== "done"), either: false };
  return { blocks: outs, either: outs.length > 0 };
}

const same = (a: PortRef, b: PortRef): boolean => a.node === b.node && a.port === b.port;
const isValue = (m: NodeManifest | undefined): boolean => m?.mode === "pure" || m?.mode === "once";

function graphWith(doc: DocumentV1, node: string): { graph: Graph; fn?: FunctionDecl } | undefined {
  if (doc.program.graph.nodes.some((n) => n.id === node)) return { graph: doc.program.graph };
  const fn = doc.program.functions.find((f) => f.graph.nodes.some((n) => n.id === node));
  return fn && { graph: fn.graph, fn };
}

/** Where a step can go on from: its own output, or the ends of its branches. Empty: nothing can follow it. */
export function endsOf(step: Step, analysis: Analysis): PortRef[] {
  const ports = analysis.ports(step.node);
  if (!ports) return [];
  const flow = flowOf(ports);
  if (flow.next !== undefined) return [{ node: step.node, port: flow.next }];
  if (!flow.either) return [];
  return step.blocks.flatMap((b) => {
    const last = b.steps.at(-1);
    return last ? endsOf(last, analysis) : [{ node: step.node, port: b.port }];
  });
}

/** Thrown inside `readSteps` only. */
class Unreadable extends Error {
  readonly why: NoSteps;
  constructor(reason: NoSteps["reason"], node: string) {
    super(reason);
    this.why = { reason, node };
  }
}

/** The exec wires that can run from `roots` on (the graph's event nodes by default), by both ends. */
function execWires(graph: Graph, analysis: Analysis, roots?: string[]) {
  const byNode = new Map<string, EdgeInstance[]>();
  for (const e of graph.edges) {
    if (!analysis.ports(e.from.node)?.execOut.includes(e.from.port)) continue;
    if (!analysis.ports(e.to.node)?.execIn.includes(e.to.port)) continue;
    byNode.set(e.from.node, [...(byNode.get(e.from.node) ?? []), e]);
  }
  const queue =
    roots ??
    graph.nodes.flatMap((n) => (analysis.ports(n.id)?.manifest.mode === "event" ? [n.id] : []));
  const reached = new Set(queue);
  const into = new Map<string, EdgeInstance[]>();
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    for (const e of byNode.get(id) ?? []) {
      into.set(e.to.node, [...(into.get(e.to.node) ?? []), e]);
      if (reached.has(e.to.node)) continue;
      reached.add(e.to.node);
      queue.push(e.to.node);
    }
  }
  const from = (p: PortRef): EdgeInstance | undefined =>
    byNode.get(p.node)?.find((e) => e.from.port === p.port);
  /** Nodes some other node leads to, whether or not anything starts that one. */
  const led = new Set([...byNode.values()].flat().map((e) => e.to.node));
  return { from, into, led };
}

/** The steps that follow `ends`, and the wires that lead on from them to a step others lead to as well. */
function follow(
  ends: PortRef[],
  analysis: Analysis,
  wires: ReturnType<typeof execWires>,
  seen: Set<string>,
  depth: number,
): { steps: Step[]; leaving: EdgeInstance[] } {
  const steps: Step[] = [];
  let at = ends;
  for (;;) {
    const edges = at.flatMap((p) => wires.from(p) ?? []);
    const to = edges[0]?.to;
    if (!to) return { steps, leaving: [] };
    const together = edges.length === at.length && edges.every((e) => same(e.to, to));
    if (!together || wires.into.get(to.node)!.length > edges.length)
      return { steps, leaving: edges };
    if (seen.has(to.node)) throw new Unreadable("cycle", to.node);
    if (depth > MAX_DEPTH) throw new Unreadable("deep", to.node);
    seen.add(to.node);
    const flow = flowOf(analysis.ports(to.node)!);
    const step: Step = { node: to.node, blocks: [] };
    for (const port of flow.blocks) {
      const inner = follow([{ node: to.node, port }], analysis, wires, seen, depth + 1);
      // What a loop runs comes back to it; only the ways out of a choice can go on together.
      if (inner.leaving.length && !flow.either)
        throw new Unreadable("join", inner.leaving[0]!.to.node);
      step.blocks.push({ port, steps: inner.steps });
    }
    steps.push(step);
    at = endsOf(step, analysis);
  }
}

/** Reads a graph (`'main'` or a function id) as steps, or says why it can't be. */
export function readSteps(doc: DocumentV1, analysis: Analysis, graphId = "main"): Steps | NoSteps {
  const fn = doc.program.functions.find((f) => f.id === graphId);
  const graph = fn?.graph ?? doc.program.graph;
  const bad = graph.nodes.find((n) => !analysis.ports(n.id));
  if (bad) return { reason: "unknown", node: bad.id };
  for (const d of analysis.diagnostics) {
    const ring = d.code === "E_EXEC_CYCLE" && graph.edges.find((e) => e.id === d.at?.edge);
    if (ring) return { reason: "cycle", node: ring.to.node };
  }
  const wires = execWires(graph, analysis);
  const seen = new Set<string>();
  const starts: StepStart[] = [];
  try {
    for (const n of graph.nodes) {
      const ports = analysis.ports(n.id)!;
      if (ports.manifest.mode !== "event") continue;
      seen.add(n.id);
      for (const port of ports.execOut) {
        const { steps, leaving } = follow([{ node: n.id, port }], analysis, wires, seen, 0);
        if (leaving.length) throw new Unreadable("join", leaving[0]!.to.node);
        starts.push({ node: n.id, port, steps });
      }
    }
  } catch (error) {
    if (error instanceof Unreadable) return error.why;
    throw error;
  }
  if (fn && !fn.exec) {
    const entry = graph.nodes.find((n) => n.type === "core.entry");
    const ret = graph.nodes.find((n) => n.type === "core.return");
    if (entry && ret) {
      starts.push({ node: entry.id, steps: [{ node: ret.id, blocks: [] }] });
      seen.add(ret.id);
    }
  }

  const used = new Set(graph.edges.map((e) => e.from.node));
  const loose = graph.nodes.filter((n) => {
    const { manifest, execIn } = analysis.ports(n.id)!;
    if (seen.has(n.id) || n.type === "core.entry") return false;
    return isValue(manifest) ? !used.has(n.id) : execIn.length > 0 && !wires.led.has(n.id);
  });
  return { starts, loose: loose.map((n) => n.id) };
}

/** Every step, in the order they're read, with the list it's in. */
export function eachStep(
  steps: Steps,
): { step: Step; list: PortRef | undefined; siblings: Step[]; index: number; depth: number }[] {
  const all: ReturnType<typeof eachStep> = [];
  const visit = (siblings: Step[], list: PortRef | undefined, depth: number): void => {
    for (const [index, step] of siblings.entries()) {
      all.push({ step, list, siblings, index, depth });
      for (const b of step.blocks) visit(b.steps, { node: step.node, port: b.port }, depth + 1);
    }
  };
  for (const s of steps.starts)
    visit(s.steps, s.port === undefined ? undefined : { node: s.node, port: s.port }, 0);
  return all;
}

const scoped = (m: NodeManifest, key: string): string[] => m.scopes?.[key] ?? [];

/** A node's outputs that are there once it has run; the others are only inside it (`scopes`). */
function after(node: string, analysis: Analysis): PortRef[] {
  const ports = analysis.ports(node);
  if (!ports) return [];
  const inside = new Set(Object.values(ports.manifest.scopes ?? {}).flat());
  return ports.outputs.flatMap(([port]) => (inside.has(port) ? [] : [{ node, port }]));
}

/**
 * The results a step's inputs can use, nearest last: what the steps before it gave, and what the steps around it give
 * inside them. `own` are its own outputs that only one of its inputs can read, per item (a filter's `item`).
 */
export interface Reach {
  before: PortRef[];
  own(port: string): PortRef[];
  order: number;
}

export function reachOf(steps: Steps, analysis: Analysis): Map<string, Reach> {
  const all = new Map<string, Reach>();
  const visit = (list: Step[], outer: PortRef[]): void => {
    const before = [...outer];
    for (const step of list) {
      const { node } = step;
      const m = analysis.ports(node)!.manifest;
      all.set(node, {
        before: [...before],
        own: (port) => scoped(m, port).map((p) => ({ node, port: p })),
        order: all.size,
      });
      for (const b of step.blocks)
        visit(b.steps, [...before, ...scoped(m, b.port).map((port) => ({ node, port }))]);
      before.push(...after(node, analysis));
    }
  };
  for (const s of steps.starts) visit(s.steps, after(s.node, analysis));
  return all;
}

// ---- Edits. Each changes `doc` in place, and leaves every other wire, literal and position alone. ----

const wire = (doc: DocumentV1, graph: Graph, from: PortRef, to: PortRef): void => {
  graph.edges.push({ id: nextId(doc, "e"), from: { ...from }, to: { ...to } });
};
const nodeIn = (graph: Graph, id: string): NodeInstance | undefined =>
  graph.nodes.find((n) => n.id === id);
const sourceOf = (graph: Graph, at: PortRef): PortRef | undefined =>
  graph.edges.find((e) => same(e.to, at))?.from;

function dropNodes(doc: DocumentV1, graph: Graph, gone: ReadonlySet<string>): void {
  graph.nodes = graph.nodes.filter((n) => !gone.has(n.id));
  graph.edges = graph.edges.filter((e) => !gone.has(e.from.node) && !gone.has(e.to.node));
  for (const id of gone) delete doc.view.positions[id];
}

/** Removes those of `candidates` (and what only they used) that work out a value nothing uses any more. */
function sweep(
  doc: DocumentV1,
  graph: Graph,
  analysis: Analysis,
  candidates: Iterable<string>,
): void {
  const queue = [...candidates];
  while (queue.length) {
    const id = queue.pop()!;
    const node = nodeIn(graph, id);
    if (!node || !isValue(analysis.ports(id)?.manifest)) continue;
    if (node.type === "core.entry" || node.type === "core.return") continue;
    if (graph.edges.some((e) => e.from.node === id)) continue;
    queue.push(...graph.edges.filter((e) => e.to.node === id).map((e) => e.from.node));
    dropNodes(doc, graph, new Set([id]));
  }
}

/** A step alone, with the steps in it, wherever it is. */
function standing(graph: Graph, analysis: Analysis, node: string): Step {
  const wires = execWires(graph, analysis, [node]);
  const seen = new Set([node]);
  return {
    node,
    blocks: flowOf(analysis.ports(node)!).blocks.map((port) => ({
      port,
      steps: follow([{ node, port }], analysis, wires, seen, 0).steps,
    })),
  };
}

const within = (step: Step): string[] => [
  step.node,
  ...step.blocks.flatMap((b) => b.steps.flatMap(within)),
];

interface Found {
  graph: Graph;
  steps: Steps;
  at: ReturnType<typeof eachStep>[number];
}
function findStep(doc: DocumentV1, analysis: Analysis, node: string): Found | undefined {
  const home = graphWith(doc, node);
  const steps = home && readSteps(doc, analysis, home.fn?.id);
  if (!steps || "reason" in steps) return undefined;
  const at = eachStep(steps).find((x) => x.step.node === node);
  return at && { graph: home.graph, steps, at };
}

/** The list that follows an exec output, as read now. */
function listAt(steps: Steps, list: PortRef): Step[] | undefined {
  const start = steps.starts.find((s) => s.node === list.node && s.port === list.port);
  if (start) return start.steps;
  const owner = eachStep(steps).find((x) => x.step.node === list.node);
  return owner?.step.blocks.find((b) => b.port === list.port)?.steps;
}

/** Puts a node that no exec wire touches into a list; false when nothing could follow it there. */
function splice(doc: DocumentV1, analysis: Analysis, node: string, place: StepPlace): boolean {
  const home = graphWith(doc, place.list.node);
  const execIn = analysis.ports(node)?.execIn[0];
  if (!home || execIn === undefined) return false;
  const { graph } = home;
  const wires = execWires(graph, analysis);
  let from: PortRef[];
  if (place.before !== undefined) from = (wires.into.get(place.before) ?? []).map((e) => e.from);
  else {
    const steps = readSteps(doc, analysis, home.fn?.id);
    const list = "reason" in steps ? undefined : listAt(steps, place.list);
    if (!list) return false;
    const last = list.at(-1);
    from = last ? endsOf(last, analysis) : [place.list];
  }
  if (!from.length) return false;
  const target = wires.from(from[0]!)?.to;
  const ends = endsOf(standing(graph, analysis, node), analysis);
  // Something that ends the run can't go before steps of the same list: they'd never run.
  if (place.before !== undefined && !ends.length) return false;
  graph.edges = graph.edges.filter((e) => !from.some((p) => same(p, e.from)));
  for (const p of from) wire(doc, graph, p, { node, port: execIn });
  if (target) for (const p of ends) wire(doc, graph, p, target);
  return true;
}

/** Takes a step out of its list, with the steps in it; what came before it leads on to what came after. */
function detach(doc: DocumentV1, analysis: Analysis, { graph, at }: Found): void {
  const wires = execWires(graph, analysis);
  const into = wires.into.get(at.step.node) ?? [];
  const ends = endsOf(at.step, analysis);
  const target = ends.map((p) => wires.from(p)).find(Boolean)?.to;
  graph.edges = graph.edges.filter((e) => !into.includes(e) && !ends.some((p) => same(p, e.from)));
  if (target) for (const e of into) wire(doc, graph, e.from, target);
}

/** What a new node starts with. */
export type StepInit = Pick<NodeInstance, "type"> &
  Partial<Pick<NodeInstance, "ref" | "literals" | "typeArgs" | "variadic">>;

const versionOf = (manifest: LanguageManifest, type: string): number =>
  manifest.nodes.find((n) => n.type === type)?.version ?? 1;

function add(doc: DocumentV1, manifest: LanguageManifest, graph: Graph, init: StepInit): string {
  const id = nextId(doc, "n");
  graph.nodes.push({ id, version: versionOf(manifest, init.type), ...init });
  return id;
}

/** Adds a step; its id, or `undefined`, with nothing changed, when it can't go there. */
export function addStep(
  doc: DocumentV1,
  manifest: LanguageManifest,
  place: StepPlace,
  init: StepInit,
): string | undefined {
  const graph = graphWith(doc, place.list.node)?.graph;
  if (!graph) return undefined;
  const id = add(doc, manifest, graph, init);
  if (splice(doc, validate(doc, manifest), id, place)) return id;
  graph.nodes = graph.nodes.filter((n) => n.id !== id);
  return undefined;
}

/** Moves a step with the steps in it. False, with nothing changed, when it can't go there. */
export function moveStep(
  doc: DocumentV1,
  manifest: LanguageManifest,
  node: string,
  place: StepPlace,
): boolean {
  const analysis = validate(doc, manifest);
  const found = findStep(doc, analysis, node);
  if (!found || place.before === node) return false;
  const mine = new Set(within(found.at.step));
  if (mine.has(place.list.node) || (place.before !== undefined && mine.has(place.before)))
    return false;
  const edges = found.graph.edges.map((e) => ({ ...e }));
  detach(doc, analysis, found);
  if (splice(doc, analysis, node, place)) return true;
  found.graph.edges = edges;
  return false;
}

/** Removes a step, the steps in it, and the values only they used. What else used its results loses them. */
export function removeStep(doc: DocumentV1, manifest: LanguageManifest, node: string): boolean {
  const analysis = validate(doc, manifest);
  const found = findStep(doc, analysis, node);
  if (!found || found.at.list === undefined) return false;
  const { graph } = found;
  const gone = new Set(within(found.at.step));
  // A block has to end somewhere.
  const returns = graph.nodes.filter((n) => n.type === "core.return");
  if (returns.length && returns.every((n) => gone.has(n.id))) return false;
  detach(doc, analysis, found);
  const values = graph.edges.filter((e) => gone.has(e.to.node)).map((e) => e.from.node);
  const texts = graph.edges.filter((e) => gone.has(e.from.node)).map((e) => e.to.node);
  dropNodes(doc, graph, gone);
  sweep(doc, graph, analysis, values);
  for (const id of new Set(texts)) closeText(doc, manifest, graph, id);
  return true;
}

/** Puts a copy of a step, the steps in it and their values right after it; its id. */
export function duplicateStep(
  doc: DocumentV1,
  manifest: LanguageManifest,
  node: string,
): string | undefined {
  const analysis = validate(doc, manifest);
  const found = findStep(doc, analysis, node);
  if (!found?.at.list) return undefined;
  const { graph, at } = found;
  const wanted = new Set(within(at.step));
  // Values read once a run stay shared, so a question isn't asked twice.
  const queue = [...wanted];
  while (queue.length) {
    const id = queue.pop()!;
    for (const e of graph.edges) {
      if (e.to.node !== id || wanted.has(e.from.node)) continue;
      if (analysis.ports(e.from.node)?.manifest.mode !== "pure") continue;
      if (nodeIn(graph, e.from.node)?.type === "core.entry") continue;
      wanted.add(e.from.node);
      queue.push(e.from.node);
    }
  }
  const ids = copyNodes(doc, graph, wanted);
  const copy = ids.get(node)!;
  // Nothing leads to the copy yet.
  const { execIn } = analysis.ports(node)!;
  graph.edges = graph.edges.filter((e) => e.to.node !== copy || !execIn.includes(e.to.port));
  const next = at.siblings[at.index + 1]?.node;
  const ok =
    endsOf(at.step, analysis).length > 0 &&
    splice(doc, validate(doc, manifest), copy, {
      list: at.list!,
      ...(next !== undefined && { before: next }),
    });
  if (ok) return copy;
  dropNodes(doc, graph, new Set(ids.values()));
  return undefined;
}

/** Copies nodes with the wires between them, and the wires that bring them values from others. */
function copyNodes(
  doc: DocumentV1,
  graph: Graph,
  wanted: ReadonlySet<string>,
): Map<string, string> {
  const ids = new Map<string, string>();
  for (const n of graph.nodes.filter((x) => wanted.has(x.id))) {
    const id = nextId(doc, "n");
    ids.set(n.id, id);
    graph.nodes.push({ ...(JSON.parse(JSON.stringify(n)) as NodeInstance), id });
  }
  const edges = graph.edges.slice();
  for (const e of edges) {
    const to = ids.get(e.to.node);
    if (!to) continue;
    const from = { node: ids.get(e.from.node) ?? e.from.node, port: e.from.port };
    wire(doc, graph, from, { node: to, port: e.to.port });
  }
  return ids;
}

/** Puts a node that's already there, with the steps that follow in it, into a list: one just pasted, or a loose one. */
export function placeStep(
  doc: DocumentV1,
  manifest: LanguageManifest,
  node: string,
  place: StepPlace,
): boolean {
  return splice(doc, validate(doc, manifest), node, place);
}

// ---- Values ----

/** The type parameters a port's own type is, or holds. */
function varsIn(term: TypeTerm | undefined): string[] {
  if (!term) return [];
  return term.kind === "var" ? [term.name] : (term.args ?? []).flatMap(varsIn);
}

/** Forgets what was chosen by hand for a port's type parameters, unless a typed value of another port needs it. */
function unpin(graph: Graph, analysis: Analysis, at: PortRef): void {
  const node = nodeIn(graph, at.node);
  const inputs = analysis.ports(at.node)?.inputs ?? [];
  if (!node?.typeArgs) return;
  for (const name of varsIn(inputs.find(([p]) => p === at.port)?.[1].type)) {
    const needed = inputs.some(
      ([p, def]) =>
        p !== at.port && varsIn(def.type).includes(name) && node.literals?.[p] !== undefined,
    );
    if (!needed) delete node.typeArgs[name];
  }
  if (!Object.keys(node.typeArgs).length) delete node.typeArgs;
}

function unset(node: NodeInstance | undefined, port: string): void {
  if (!node?.literals) return;
  delete node.literals[port];
  if (!Object.keys(node.literals).length) delete node.literals;
}

/** Empties an input: its wire with the values only it used, or what was typed. */
export function clearInput(doc: DocumentV1, manifest: LanguageManifest, at: PortRef): void {
  const graph = graphWith(doc, at.node)?.graph;
  if (!graph) return;
  const analysis = validate(doc, manifest);
  const from = sourceOf(graph, at);
  graph.edges = graph.edges.filter((e) => !same(e.to, at));
  unset(nodeIn(graph, at.node), at.port);
  unpin(graph, analysis, at);
  if (from) sweep(doc, graph, analysis, [from.node]);
}

/** Types a value into an input. A port that takes any type gets `type` with it. */
export function typeInput(
  doc: DocumentV1,
  manifest: LanguageManifest,
  at: PortRef,
  value: Json | undefined,
  type?: TypeTerm,
): void {
  const graph = graphWith(doc, at.node)?.graph;
  const node = graph && nodeIn(graph, at.node);
  if (!graph || !node) return;
  if (sourceOf(graph, at) || value === undefined) clearInput(doc, manifest, at);
  if (value === undefined) return;
  (node.literals ??= {})[at.port] = value;
  const def = validate(doc, manifest)
    .ports(at.node)
    ?.inputs.find(([p]) => p === at.port)?.[1];
  if (type && def?.type.kind === "var") (node.typeArgs ??= {})[def.type.name] = type;
}

/** Gives an input an existing output, in the place of what it had. */
export function useResult(
  doc: DocumentV1,
  manifest: LanguageManifest,
  at: PortRef,
  from: PortRef,
): void {
  const graph = graphWith(doc, at.node)?.graph;
  if (!graph) return;
  const was = sourceOf(graph, at);
  if (was && same(was, from)) return;
  const analysis = validate(doc, manifest);
  graph.edges = graph.edges.filter((e) => !same(e.to, at));
  unset(nodeIn(graph, at.node), at.port);
  unpin(graph, analysis, at);
  wire(doc, graph, from, at);
  if (was) sweep(doc, graph, analysis, [was.node]);
}

/** Adds a node that works out a value, not yet used by anything. One that's read once a run and asks nothing is shared. */
export function addValue(
  doc: DocumentV1,
  manifest: LanguageManifest,
  near: string,
  init: StepInit,
): string | undefined {
  const graph = graphWith(doc, near)?.graph;
  if (!graph) return undefined;
  const m = manifest.nodes.find((n) => n.type === init.type);
  if (m?.mode === "once" && !Object.keys(m.inputs ?? {}).length) {
    const there = graph.nodes.find((n) => n.type === init.type);
    if (there) return there.id;
  }
  return add(doc, manifest, graph, init);
}

/**
 * Before a value inside another is changed: `path` leads from a step's input down to it, input by input. A value on the
 * way that others use too is copied, so that a change in one sentence doesn't show in another. Returns the last input,
 * with its node as it is now.
 */
export function ownInput(doc: DocumentV1, manifest: LanguageManifest, path: PortRef[]): PortRef {
  const last = path.at(-1)!;
  const graph = graphWith(doc, path[0]!.node)?.graph;
  if (!graph) return last;
  const analysis = validate(doc, manifest);
  let node = path[0]!.node;
  for (const [i, { port }] of path.entries()) {
    if (i === path.length - 1) break;
    const edge = graph.edges.find((e) => same(e.to, { node, port }));
    if (!edge) return last;
    const shared = graph.edges.filter((e) => e.from.node === edge.from.node).length > 1;
    if (shared && analysis.ports(edge.from.node)?.manifest.mode === "pure")
      edge.from.node = copyNodes(doc, graph, new Set([edge.from.node]))
        .values()
        .next().value!;
    node = edge.from.node;
  }
  return { node, port: last.port };
}

/** The parts of a text input: what is typed, and the values in it. Empty when nothing is set. */
export function readText(doc: DocumentV1, at: PortRef): TextPart[] {
  const graph = graphWith(doc, at.node)?.graph;
  if (!graph) return [];
  const from = sourceOf(graph, at);
  if (!from) {
    const value = nodeIn(graph, at.node)?.literals?.[at.port];
    if (value === undefined || value === "") return [];
    return [typeof value === "string" ? value : JSON.stringify(value)];
  }
  const join = nodeIn(graph, from.node);
  if (join?.type !== JOIN) return [from];
  return joined(graph, join);
}

function joined(graph: Graph, join: NodeInstance): TextPart[] {
  return Array.from({ length: join.variadic ?? 1 }, (_, i) => {
    const port = `${JOIN_PORT}${i}`;
    const value = join.literals?.[port];
    return sourceOf(graph, { node: join.id, port }) ?? (typeof value === "string" ? value : "");
  }).filter((p) => p !== "");
}

const tidy = (parts: TextPart[]): TextPart[] => {
  const out: TextPart[] = [];
  for (const p of parts) {
    const last = out.at(-1);
    if (p === "") continue;
    if (typeof p === "string" && typeof last === "string") out[out.length - 1] = last + p;
    else out.push(p);
  }
  return out;
};

/** Writes the parts of a text input: a literal, one value on its own, or the node that joins them. */
export function writeText(
  doc: DocumentV1,
  manifest: LanguageManifest,
  at: PortRef,
  parts: TextPart[],
): void {
  const now = tidy(parts);
  const [only] = now;
  if (now.length < 2) {
    if (only === undefined) clearInput(doc, manifest, at);
    else if (typeof only === "string") typeInput(doc, manifest, at, only, STRING);
    else {
      // Out of the node that joined it first, which goes with the rest of its parts.
      const graph = graphWith(doc, at.node)?.graph;
      const was = graph && sourceOf(graph, at);
      if (was && same(was, only)) return;
      useResult(doc, manifest, at, only);
    }
    return;
  }
  const graph = graphWith(doc, at.node)?.graph;
  if (!graph) return;
  const from = sourceOf(graph, at);
  const users = graph.edges.filter((e) => e.from.node === from?.node).length;
  let join = from && users === 1 ? nodeIn(graph, from.node) : undefined;
  if (join?.type !== JOIN) {
    const id = add(doc, manifest, graph, { type: JOIN, variadic: now.length });
    join = nodeIn(graph, id)!;
    fillText(doc, manifest, graph, join, now);
    useResult(doc, manifest, at, { node: id, port: "out" });
  } else fillText(doc, manifest, graph, join, now);
}

function fillText(
  doc: DocumentV1,
  manifest: LanguageManifest,
  graph: Graph,
  join: NodeInstance,
  parts: TextPart[],
): void {
  const analysis = validate(doc, manifest);
  const before = graph.edges.filter((e) => e.to.node === join.id).map((e) => e.from.node);
  graph.edges = graph.edges.filter((e) => e.to.node !== join.id);
  const literals: Record<string, Json> = {};
  for (const [i, p] of parts.entries()) {
    const port = `${JOIN_PORT}${i}`;
    if (typeof p === "string") literals[port] = p;
    else wire(doc, graph, p, { node: join.id, port });
  }
  join.variadic = parts.length;
  if (Object.keys(literals).length) join.literals = literals;
  else delete join.literals;
  sweep(doc, graph, analysis, before);
}

/** After a value in a text went away: the text closes up around it. */
function closeText(doc: DocumentV1, manifest: LanguageManifest, graph: Graph, id: string): void {
  const join = nodeIn(graph, id);
  if (join?.type !== JOIN) return;
  const parts = tidy(joined(graph, join));
  const users = graph.edges.filter((e) => e.from.node === id);
  if (parts.length > 1 || users.length !== 1) {
    fillText(doc, manifest, graph, join, parts.length ? parts : [""]);
    return;
  }
  writeText(doc, manifest, { ...users[0]!.to }, parts);
}
