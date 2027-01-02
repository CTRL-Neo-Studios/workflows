import type { NodeMode, TypeTable, TypeTerm } from "../core";
import type { WorkflowEditor } from "./editor";

/** Named colors a `TypeDef.color` may use; each is a `--wf-<name>` variable in style.css. Other values pass through as CSS. */
export const PALETTE: readonly string[] = [
  "red",
  "orange",
  "amber",
  "yellow",
  "lime",
  "green",
  "emerald",
  "teal",
  "cyan",
  "sky",
  "blue",
  "indigo",
  "violet",
  "purple",
  "fuchsia",
  "pink",
  "rose",
];

/** A palette name as its `--wf-<name>` variable; any other value is taken as CSS. */
export const paletteColor = (color: string): string =>
  PALETTE.includes(color) ? `var(--wf-${color})` : color;

function hash(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

/**
 * The color of a port or wire. Lists and Dictionaries take their item's color; a type without its own `color`
 * takes its nearest ancestor's, else a stable pick from the palette; unresolved variables are `--wf-type-generic`.
 */
export function typeColor(types: TypeTable, term: TypeTerm | undefined): string {
  if (!term || term.kind === "var") return "var(--wf-type-generic)";
  if (term.id === "List") return typeColor(types, term.args?.[0]);
  if (term.id === "Dictionary") return typeColor(types, term.args?.[1]);
  if (["any", "string", "number", "boolean"].includes(term.id)) return `var(--wf-type-${term.id})`;
  for (let def = types.get(term.id); def;) {
    if (def.color) return paletteColor(def.color);
    def = def.extends?.kind === "con" ? types.get(def.extends.id) : undefined;
  }
  return paletteColor(PALETTE[hash(term.id) % PALETTE.length]!);
}

/** Handle shape: a circle for one value, a square grid for a List, a diamond for a Dictionary. */
export function typeShape(term: TypeTerm | undefined): "one" | "list" | "dict" {
  if (term?.kind !== "con") return "one";
  return term.id === "List" ? "list" : term.id === "Dictionary" ? "dict" : "one";
}

/** A type in the words a person uses: a List of notes, a Number; the language's own by their labels. */
export function typeName(
  editor: Pick<WorkflowEditor, "messages" | "types">,
  term: TypeTerm,
): string {
  const m = editor.messages.value;
  if (term.kind === "var") return m.anything;
  if (term.id === "List")
    return m.listOf(term.args?.[0] ? typeName(editor, term.args[0]) : m.anything);
  const builtIn: Record<string, string> = {
    string: m.aText,
    number: m.aNumber,
    boolean: m.yesOrNo,
    any: m.anything,
    Dictionary: m.aDictionary,
  };
  return builtIn[term.id] ?? editor.types.get(term.id)?.label ?? term.id;
}

/** A node's icon when neither it nor its category has one. */
export const MODE_ICONS: Record<NodeMode, string> = {
  event: "i-lucide-zap",
  exec: "i-lucide-play",
  pure: "i-lucide-sigma",
  once: "i-lucide-database",
};

/** Short text for a traced value: strings quoted, collections by size. */
export function formatValue(value: unknown, max = 28): string {
  let s: string;
  if (value instanceof Map) s = `Dictionary(${value.size})`;
  else if (Array.isArray(value) && value.length > 3) s = `List(${value.length})`;
  else {
    try {
      s = JSON.stringify(value) ?? String(value);
    } catch {
      s = String(value);
    }
  }
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}
