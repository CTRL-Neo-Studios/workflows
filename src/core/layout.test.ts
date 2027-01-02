import { expect, test } from "vitest";
import type { DocumentV1 } from "./document";
import { archiveDrafts, vertex } from "./fixtures/section10";
import { layoutGraph, type Size, type Spot } from "./layout";
import { std } from "./std";
import { buildDocument } from "./testing";
import { validate } from "./validate";

const sizeOf = (id: string): Size => ({
  width: 120 + (id.length % 5) * 50,
  height: 50 + (id.length % 3) * 60,
});
const place = (doc: DocumentV1, manifest = vertex.manifest, keep?: Record<string, Spot>) =>
  layoutGraph(doc, validate(doc, manifest), "main", sizeOf, keep);
function covered(at: Record<string, Spot>): string[] {
  const boxes = Object.entries(at).map(([id, p]) => ({ id, ...p, ...sizeOf(id) }));
  return boxes.flatMap((a, i) =>
    boxes
      .slice(i + 1)
      .flatMap((b) =>
        a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
          ? [`${a.id} ${b.id}`]
          : [],
      ),
  );
}

test("every node has a place and none covers another; steps run left to right, what's in them is below", () => {
  const doc = archiveDrafts();
  const at = place(doc);
  const { nodes, edges } = doc.program.graph;
  expect(Object.keys(at).toSorted()).toEqual(nodes.map((n) => n.id).toSorted());
  expect(covered(at)).toEqual([]);
  const analysis = validate(doc, vertex.manifest);
  const astray = edges.filter((e) => {
    const { execOut } = analysis.ports(e.from.node)!;
    if (!execOut.includes(e.from.port)) return false;
    const [a, b] = [at[e.from.node]!, at[e.to.node]!];
    return execOut.length === 1 || e.from.port === "done" ? b.y !== a.y || b.x <= a.x : b.y <= a.y;
  });
  expect(astray).toEqual([]);
});

test("nodes with a place keep it, and the others go where nothing is", () => {
  const doc = archiveDrafts();
  const [first, second] = doc.program.graph.nodes;
  const keep = { [first!.id]: { x: 500, y: 300 }, [second!.id]: { x: -80, y: 40 } };
  const at = place(doc, vertex.manifest, keep);
  expect(at).toMatchObject(keep);
  expect(Object.keys(at)).toHaveLength(doc.program.graph.nodes.length);
  expect(covered(at)).toEqual([]);
});

test("steps that go round in a circle, and ones nothing leads to, have a place too", () => {
  const doc = buildDocument(std, {
    nodes: { a: "std.if", bb: "std.if", ccc: "std.add", dddd: "std.round", eeeee: "core.nothing" },
    edges: ["a.then > bb.exec", "bb.then > a.exec", "ccc.result > dddd.value"],
  });
  const at = place(doc, std.manifest);
  expect(Object.keys(at)).toHaveLength(5);
  expect(covered(at)).toEqual([]);
});
