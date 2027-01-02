import { inject, type FunctionalComponent, type InjectionKey, type Ref } from "vue";
import type { PortRef, StepPlace } from "../core";
import type { WidgetSlotProps, WorkflowEditor } from "./editor";

/** What a page of steps, or the canvas, gives the sentences in it. */
export interface PageContext {
  editor: WorkflowEditor;
  /** The host's own control for an input, when it has one (`#widget`). */
  widget?: FunctionalComponent<WidgetSlotProps> | undefined;
  /** On the canvas, values are wires: an input shows what's typed into it, and where its wire comes from. */
  canvas?: boolean;
  /** The step a value being pointed at comes from. */
  lit: Ref<string | undefined>;
}

export const PAGE: InjectionKey<PageContext> = Symbol("workflow-page");

export function usePage(): PageContext {
  const page = inject(PAGE);
  if (!page) throw new Error("This belongs in a WorkflowSteps or a WorkflowCanvas");
  return page;
}

/** What the rows of a page share. */
export interface RowsContext {
  selected(node: string): boolean;
  /** The one Tab goes to: the selected step, or the first. */
  reached(node: string): boolean;
  /** Opens the list of steps at a place, by the element it was asked for from. */
  add(place: StepPlace | undefined, at: Element): void;
  /** Where the list of steps is open now. */
  adding: Ref<{ place: StepPlace | undefined } | undefined>;
  grab(node: string, event: PointerEvent): void;
  /** Gives the keyboard to a step; with `field`, to what's to fill in there, and with `gap` only if it's empty. */
  focus(node: string, field?: boolean | "gap"): void;
  act(node: string, what: "duplicate" | "block" | "canvas" | "remove"): void;
}
export const ROWS: InjectionKey<RowsContext> = Symbol("workflow-rows");

export const samePort = (a: PortRef | undefined, b: PortRef | undefined): boolean =>
  a === b || (!!a && !!b && a.node === b.node && a.port === b.port);
