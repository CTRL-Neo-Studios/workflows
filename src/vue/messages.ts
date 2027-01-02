/** Every string the components show that doesn't come from the language or the document. */
export interface WorkflowMessages {
  zoomIn: string;
  zoomOut: string;
  fitView: string;
  snapToGrid: string;
  minimap: string;
  cantConnect: (reason: string) => string;
  /** The built-in category of variable get/set nodes. */
  categoryVariables: string;
  /** The built-in category of function calls, entries and returns. */
  categoryFunctions: string;
  getVariable: (name: string) => string;
  setVariable: (name: string) => string;
  entry: string;
  return: string;
  auto: string;
  defaultValue: (value: string) => string;
  json: string;
  emptyTitle: string;
  emptyHint: string;
  selected: (count: number) => string;
  undo: string;
  redo: string;
  copy: string;
  cut: string;
  paste: string;
  duplicate: string;
  delete: string;
  selectAll: string;
  addNode: string;
  insertNode: string;
  disconnect: string;
  disconnectAll: string;
  resetValue: string;
  goToDefinition: string;
  findReferences: string;
  noReferences: string;
  /** A reference in the Find references menu: where it is, and the node. */
  referenceIn: (graph: string, node: string) => string;
  main: string;
  makeBlock: string;
  group: string;
  addComment: string;
  commentPlaceholder: string;
  color: string;
  rename: string;
  newVariable: string;
  /** Name of the `n`th new variable. */
  variableName: (n: number) => string;
  newBlock: string;
  /** Name of the `n`th new block. */
  blockName: (n: number) => string;
  open: string;
  name: string;
  type: string;
  defaultLabel: string;
  /** The switch between exec and pure blocks. */
  execBlock: string;
  exits: string;
  addPort: string;
  remove: string;
  /** Shown before deleting a variable or block that nodes still use. */
  usedBy: (count: number) => string;
  deleteAnyway: string;
  /** A return node's title when its block has several exits. */
  returnVia: (exit: string) => string;
  /** A stopped run, waiting before a node. */
  pausedBefore: (node: string) => string;
  pause: string;
  step: string;
  resume: string;
  arrange: string;
  alignLeft: string;
  alignCenter: string;
  alignRight: string;
  alignTop: string;
  alignMiddle: string;
  alignBottom: string;
  distributeHorizontally: string;
  distributeVertically: string;
  inputs: string;
  outputs: string;

  // The page of steps.
  steps: string;
  canvas: string;
  addStep: string;
  addStepHere: string;
  nothingHere: string;
  whatNext: string;
  noStepMatches: string;
  newThing: string;
  moveStep: string;
  deleteStep: string;
  moreActions: string;
  /** What a step leaves for the ones after it. */
  gives: (names: string) => string;
  insertValue: string;
  whichValue: string;
  noValueFits: string;
  takeOut: string;
  fromSteps: string;
  always: string;
  fromBefore: string;
  doMore: string;
  addField: string;
  removeField: string;
  /** `{variable}` and `{value}` are replaced. */
  setTo: string;
  /** A block's way out. */
  finish: string;
  yes: string;
  no: string;
  aText: string;
  aNumber: string;
  yesOrNo: string;
  aDictionary: string;
  anything: string;
  listOf: (type: string) => string;
  times: (count: number) => string;
  /** Steps nothing leads to, named. */
  loose: (names: string) => string;
  /** Why a workflow shows on the canvas only. */
  onlyCanvas: Record<"join" | "cycle" | "unknown" | "deep", string>;
  showOnCanvas: string;
  tidyUp: string;
  // Problems, in words.
  needs: (input: string) => string;
  doesNotFit: (input: string) => string;
  wrongKind: (from: string, to: string) => string;
  mixedKinds: string;
  /** A wire between an arrow and a value. */
  orderOrValue: string;
  kindOf: (input: string) => string;
  circle: string;
  unknownStep: string;
  newer: string;
  gone: string;
  blockShape: string;
  broken: string;
  missing: (result: string, when: "later" | "never") => string;
  tooLong: string;
  tooDeep: string;
  notYet: string;
  noFinish: string;
}

export const defaultMessages: WorkflowMessages = {
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  fitView: "Fit view",
  snapToGrid: "Snap to grid",
  minimap: "Overview",
  cantConnect: (reason) => `Can't connect: ${reason}`,
  categoryVariables: "Variables",
  categoryFunctions: "My blocks",
  getVariable: (name) => `Get ${name}`,
  setVariable: (name) => `Set ${name}`,
  entry: "When this block is used",
  return: "Finish",
  auto: "Work it out",
  defaultValue: (value) => `${value} (default)`,
  json: "JSON",
  emptyTitle: "Nothing here yet",
  emptyHint: "Press Add a step, or right-click for more.",
  selected: (count) => `${count} selected`,
  undo: "Undo",
  redo: "Redo",
  copy: "Copy",
  cut: "Cut",
  paste: "Paste",
  duplicate: "Duplicate",
  delete: "Delete",
  selectAll: "Select all",
  addNode: "Add a step…",
  insertNode: "Insert a step…",
  disconnect: "Disconnect",
  disconnectAll: "Disconnect all",
  resetValue: "Reset value",
  goToDefinition: "Go to definition",
  findReferences: "Find references",
  noReferences: "No references",
  referenceIn: (graph, node) => `${graph} › ${node}`,
  main: "Workflow",
  makeBlock: "Make a block",
  group: "Group",
  addComment: "Add comment",
  commentPlaceholder: "Write a note…",
  color: "Color",
  rename: "Rename",
  newVariable: "New variable",
  variableName: (n) => `variable ${n}`,
  newBlock: "New block",
  blockName: (n) => `block ${n}`,
  open: "Open",
  name: "Name",
  type: "Kind",
  defaultLabel: "Starts as",
  execBlock: "Used as a step",
  exits: "Ways out",
  addPort: "Add",
  remove: "Remove",
  usedBy: (count) =>
    count === 1
      ? "Used by 1 step; deleting removes it too."
      : `Used by ${count} steps; deleting removes them too.`,
  deleteAnyway: "Delete anyway",
  returnVia: (exit) => `Finish · ${exit}`,
  pausedBefore: (node) => `Next: ${node}`,
  pause: "Pause",
  step: "Do it",
  resume: "Continue",
  arrange: "Arrange",
  alignLeft: "Align left edges",
  alignCenter: "Align centers",
  alignRight: "Align right edges",
  alignTop: "Align top edges",
  alignMiddle: "Align middles",
  alignBottom: "Align bottom edges",
  distributeHorizontally: "Space evenly across",
  distributeVertically: "Space evenly down",
  inputs: "Takes",
  outputs: "Gives back",

  steps: "Steps",
  canvas: "Canvas",
  addStep: "Add a step",
  addStepHere: "Add a step here",
  nothingHere: "Nothing yet. Add a step",
  whatNext: "What should happen next?",
  noStepMatches: "No step matches.",
  newThing: "Make your own",
  moveStep: "Drag to move",
  deleteStep: "Delete",
  moreActions: "More",
  gives: (names) => `gives ${names}`,
  insertValue: "Insert a value",
  whichValue: "Which value?",
  noValueFits: "Nothing here fits.",
  takeOut: "Take it out",
  fromSteps: "From the workflow",
  always: "Always the same",
  fromBefore: "From earlier steps",
  doMore: "Do more with it",
  addField: "Add a field",
  removeField: "Remove the last field",
  setTo: "Set {variable} to {value}",
  finish: "Finish",
  yes: "Yes",
  no: "No",
  aText: "Text",
  aNumber: "Number",
  yesOrNo: "Yes or no",
  aDictionary: "Dictionary",
  anything: "Anything",
  listOf: (type) => `List of ${type}`,
  times: (count) => (count === 1 ? "once" : `${count} times`),
  loose: (names) => `Not connected, so it doesn't run: ${names}`,
  onlyCanvas: {
    join: "This workflow shows on the canvas only: a wire leaves a branch and joins the steps after it.",
    cycle: "This workflow shows on the canvas only: its steps go round in a circle.",
    unknown:
      "This workflow shows on the canvas only: one of its steps isn't known here. A plugin that adds it may be off.",
    deep: "This workflow shows on the canvas only: its steps are nested too deep for a page.",
  },
  showOnCanvas: "Show on the canvas",
  tidyUp: "Tidy up",
  needs: (input) => `Fill in “${input}” first.`,
  doesNotFit: (input) => `What's in “${input}” doesn't fit there.`,
  wrongKind: (from, to) => `This gives “${from}”, but “${to}” is needed here.`,
  mixedKinds: "These values are of different kinds and don't go together.",
  orderOrValue: "An arrow sets the order; it can't carry a value.",
  kindOf: (input) => `Kind of “${input}”`,
  circle: "These go round in a circle.",
  unknownStep: "This step isn't known here. A plugin that adds it may be off.",
  newer: "This was made with a newer version.",
  gone: "What this used no longer exists.",
  blockShape: "A block needs one start, and a Finish.",
  broken: "Something here doesn't fit together.",
  missing: (result, when) =>
    when === "later"
      ? `“${result}” comes later than this step.`
      : `“${result}” comes from a step that doesn't run.`,
  tooLong: "It was stopped: it ran more steps than your settings allow.",
  tooDeep: "It was stopped: blocks call each other more times over than your settings allow.",
  notYet: "A value it uses wasn't there yet.",
  noFinish: "A block ended without reaching a Finish.",
};
