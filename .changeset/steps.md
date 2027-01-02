---
"@type32/workflows": minor
---

A workflow as a page of steps. `WorkflowWorkbench` shows a document as sentences (`WorkflowSteps`) or as a canvas (`v-model:view`, `WorkflowViews` for the switch), and has no panels: the list of steps opens where one is added, and a step's settings are on the step.

Breaking: `WorkflowPalette`, `WorkflowInspector`, `WorkflowDiagnostics`, `WorkflowQuickAdd` and `PALETTE_MIME` are gone. `WorkflowWorkbench` has no `#toolbar`, `#inspector`, `library` or `inspector`; it has `title`, `top` and `#report`, and `WorkflowCanvas` has `top` in place of `insets`. `WorkflowMessages` has many new strings and lost those of the panels. Labels in `std` are sentences.

Core: `readSteps` and the edits of a page (`addStep`, `moveStep`, `removeStep`, `duplicateStep`, `placeStep`, `addValue`, `useResult`, `typeInput`, `clearInput`, `ownInput`, `readText`, `writeText`), `layoutGraph`, and two optional fields of a node's manifest: `property` and `scopes`. `std` converts numbers, booleans and `any` to text; a language's own conversion takes the place of an included one.

Vue: nodes without a position are laid out, Tidy up lays them all out again, and opening or fitting a canvas no longer writes the viewport. `useWorkflowEditor` takes `show` and `problem`; the editor tells problems and faults in words (`explain`, `explainFault`, `faultText`).
