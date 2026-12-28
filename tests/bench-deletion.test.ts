import assert from "node:assert/strict";
import test from "node:test";
import { DocumentOwner } from "../src/backend/document-owner.js";
import type { BenchEdit } from "../src/model/benches.js";
import { archivedDrawing, drawingArchive, readFileArchive } from "../src/model/document-archive.js";
import { emptySketch } from "../src/sketch/document.js";
import { rectangle } from "../src/sketch/geometry.js";
import type { ModelRequest } from "../src/sketch/model-api.js";
import { planes } from "../src/sketch/planes.js";
import { prism, square } from "./body-edge-fixtures.js";

async function apply(owner: DocumentOwner, request: ModelRequest) {
  const reply = await owner.call(request);
  assert.equal(reply.error, undefined);
  return reply.view;
}
async function bench(owner: DocumentOwner, edit: BenchEdit) {
  await apply(owner, { kind: "bench", edit });
  return owner.drawing.activeBench;
}
const ids = (owner: DocumentOwner) => owner.drawing.benches.map(({ id }) => id);
const sketchRectangle = () =>
  rectangle(emptySketch(planes.XY), { x: 0, y: 0 }, { x: 10, y: 5 }).sketch;

test("reordering preserves the active bench, saved order and each bench's geometry history", async (t) => {
  const owner = new DocumentOwner();
  t.after(() => owner.close());
  const first = owner.drawing.activeBench;
  const sketch = sketchRectangle();
  await apply(owner, { kind: "edit", sketch });
  const middle = await bench(owner, { action: "create" });
  const last = await bench(owner, { action: "create" });

  assert.equal(await bench(owner, { action: "reorder", id: first, beforeId: null }), last);
  assert.deepEqual(ids(owner), [middle, last, first]);
  assert.equal(owner.view.canUndo, false);
  assert.equal(await bench(owner, { action: "reorder", id: last, beforeId: middle }), last);
  assert.deepEqual(ids(owner), [last, middle, first]);
  const saved = archivedDrawing(readFileArchive(drawingArchive(owner.drawing)));
  assert.deepEqual(
    saved.benches.map(({ id }) => id),
    ids(owner),
  );
  assert.equal(saved.benches[2].document.sketches[0].id, sketch.id);
  assert.equal(saved.activeBench, last);

  const invalid = await owner.call({
    kind: "bench",
    edit: { action: "reorder", id: first, beforeId: "missing" },
  });
  assert.match(invalid.error ?? "", /not found/);
  assert.deepEqual(ids(owner), [last, middle, first]);
  await bench(owner, { action: "switch", id: first });
  assert.equal((await apply(owner, { kind: "undo" })).data.sketches.length, 0);
  assert.deepEqual(ids(owner), [last, middle, first]);
  assert.equal((await apply(owner, { kind: "redo" })).data.sketches[0].id, sketch.id);
});

test("undo after a repeated deletion restores the tab at its latest position", async (t) => {
  const owner = new DocumentOwner();
  t.after(() => owner.close());
  const first = owner.drawing.activeBench;
  const second = await bench(owner, { action: "create" });
  await bench(owner, { action: "delete", id: first });
  await apply(owner, { kind: "undo" });
  await bench(owner, { action: "reorder", id: first, beforeId: null });
  await apply(owner, { kind: "redo" });
  assert.deepEqual(ids(owner), [second]);
  await apply(owner, { kind: "undo" });
  assert.deepEqual(ids(owner), [second, first]);
});

test("deleting the active middle bench restores its tab, exact solid and local history", async (t) => {
  const owner = new DocumentOwner();
  t.after(() => owner.close());
  const first = owner.drawing.activeBench;
  const middle = await bench(owner, { action: "create" });
  await bench(owner, { action: "rename", id: middle, name: "Bracket" });
  const body = await prism(owner, square);
  const original = owner.view.data;
  const last = await bench(owner, { action: "create" });
  await bench(owner, { action: "switch", id: middle });
  const before = owner.drawing;
  assert.equal(await bench(owner, { action: "delete", id: middle }), last);
  assert.deepEqual(ids(owner), [first, last]);
  assert.equal(owner.view.canUndo, true);
  const saved = archivedDrawing(readFileArchive(drawingArchive(owner.drawing)));
  assert.deepEqual(
    saved.benches.map(({ id }) => id),
    [first, last],
  );
  assert.equal(saved.activeBench, last);
  assert.equal(drawingArchive(saved), drawingArchive(owner.drawing));
  const restored = await apply(owner, { kind: "undo" });
  assert.deepEqual(owner.drawing, before);
  assert.equal(restored.data, original);
  assert.equal(restored.canRedo, true);
  assert.equal(restored.historyOperation?.kind, "bench");
  assert.equal((await apply(owner, { kind: "redo" })).activeBench, last);
  await apply(owner, { kind: "undo" });
  assert.equal((await apply(owner, { kind: "undo" })).data.bodies?.length ?? 0, 0);
  assert.equal((await apply(owner, { kind: "redo" })).data.bodies?.[0], body);
  assert.equal((await apply(owner, { kind: "redo" })).activeBench, last);
  assert.deepEqual(ids(owner), [first, last]);
});

test("background deletion, deleting the last tab and interleaved edits navigate in order", async (t) => {
  const owner = new DocumentOwner();
  t.after(() => owner.close());
  const first = owner.drawing.activeBench;
  const middle = await bench(owner, { action: "create" });
  const last = await bench(owner, { action: "create" });
  const original = owner.view.data;
  assert.equal(await bench(owner, { action: "delete", id: first }), last);
  assert.equal(owner.view.data, original);
  assert.equal(await bench(owner, { action: "delete", id: last }), middle);
  const sketch = sketchRectangle();
  await apply(owner, { kind: "edit", sketch });
  assert.equal((await apply(owner, { kind: "undo" })).data.sketches.length, 0);
  assert.deepEqual(ids(owner), [middle]);
  assert.equal((await apply(owner, { kind: "undo" })).activeBench, last);
  assert.deepEqual(ids(owner), [middle, last]);
  assert.equal((await apply(owner, { kind: "undo" })).activeBench, last);
  assert.deepEqual(ids(owner), [first, middle, last]);
  await apply(owner, { kind: "redo" });
  assert.deepEqual(ids(owner), [middle, last]);
  await apply(owner, { kind: "redo" });
  assert.deepEqual(ids(owner), [middle]);
  assert.equal((await apply(owner, { kind: "redo" })).data.sketches[0].id, sketch.id);
});

test("invalid deletes leave the drawing intact and an edit on a restored bench supersedes deletion Redo", async (t) => {
  const owner = new DocumentOwner();
  t.after(() => owner.close());
  const source = owner.drawing.activeBench;
  const remove = (id: string) => owner.call({ kind: "bench", edit: { action: "delete", id } });
  assert.match((await remove(source)).error ?? "", /at least one bench/);
  assert.equal(owner.view.canUndo, false);
  const parent = await bench(owner, { action: "create" });
  await apply(owner, { kind: "smart-object", edit: { action: "insert", source } });
  const before = owner.drawing;
  assert.match((await remove(source)).error ?? "", /Bench 2.*linked instances/);
  assert.match((await remove("unknown")).error ?? "", /not found/);
  assert.deepEqual(owner.drawing, before);
  await bench(owner, { action: "delete", id: parent });
  assert.equal(owner.view.activeBench, source);
  await apply(owner, { kind: "undo" });
  assert.deepEqual(owner.drawing, before);
  await apply(owner, { kind: "edit", sketch: sketchRectangle() });
  assert.equal(owner.view.canRedo, false);
  await bench(owner, { action: "switch", id: source });
  assert.equal(owner.view.canRedo, false);
  await apply(owner, { kind: "redo" });
  assert.deepEqual(ids(owner), [source, parent]);
});

test("a background deletion precedes pending geometry Redo while diagnostics stay chronological", async (t) => {
  const owner = new DocumentOwner();
  t.after(() => owner.close());
  const first = owner.drawing.activeBench;
  const second = await bench(owner, { action: "create" });
  const sketch = sketchRectangle();
  await apply(owner, { kind: "edit", sketch });
  await apply(owner, { kind: "undo" });
  await bench(owner, { action: "delete", id: first });
  await apply(owner, { kind: "undo" });
  assert.deepEqual(ids(owner), [first, second]);
  const redone = await apply(owner, { kind: "redo" });
  assert.deepEqual(ids(owner), [second]);
  assert.equal(redone.data.sketches.length, 0);
  assert.equal((await apply(owner, { kind: "redo" })).data.sketches[0].id, sketch.id);
  const { history } = await owner.call({ kind: "read-history" });
  assert.deepEqual(
    history?.map(({ operation }) => operation.kind),
    ["edit", "bench"],
  );
  await apply(owner, { kind: "undo" });
  assert.deepEqual(ids(owner), [second]);
  assert.equal(owner.view.data.sketches.length, 0);
});

test("edits in a restored tab retire later deletion Redo across the drawing", async (t) => {
  const owner = new DocumentOwner();
  t.after(() => owner.close());
  const first = owner.drawing.activeBench;
  const second = await bench(owner, { action: "create" });
  const third = await bench(owner, { action: "create" });
  await bench(owner, { action: "delete", id: first });
  await bench(owner, { action: "delete", id: second });
  const fourth = await bench(owner, { action: "create" });
  await apply(owner, { kind: "undo" });
  await apply(owner, { kind: "undo" });
  assert.deepEqual(ids(owner), [first, second, third, fourth]);
  await bench(owner, { action: "switch", id: first });
  await apply(owner, { kind: "edit", sketch: sketchRectangle() });
  await bench(owner, { action: "switch", id: third });
  assert.equal(owner.view.canRedo, false);
  await apply(owner, { kind: "redo" });
  assert.deepEqual(ids(owner), [first, second, third, fourth]);
});

test("bench moves persist in tab order and preserve geometry history and deletion neighbors", async (t) => {
  const owner = new DocumentOwner();
  t.after(() => owner.close());
  const first = owner.drawing.activeBench;
  const middle = await bench(owner, { action: "create" });
  const last = await bench(owner, { action: "create" });
  const sketch = sketchRectangle();
  await apply(owner, { kind: "edit", sketch });
  const original = owner.view.data;
  assert.equal(await bench(owner, { action: "reorder", id: last, beforeId: first }), last);
  assert.equal(await bench(owner, { action: "reorder", id: first, beforeId: null }), last);
  assert.deepEqual(ids(owner), [last, middle, first]);
  assert.equal(owner.view.data, original);
  const saved = archivedDrawing(readFileArchive(drawingArchive(owner.drawing)));
  assert.deepEqual(
    saved.benches.map(({ id }) => id),
    [last, middle, first],
  );
  assert.equal(saved.activeBench, last);
  assert.equal(await bench(owner, { action: "delete", id: last }), middle);
  assert.equal((await apply(owner, { kind: "undo" })).activeBench, last);
  assert.deepEqual(ids(owner), [last, middle, first]);
  assert.equal((await apply(owner, { kind: "undo" })).data.sketches.length, 0);
  assert.equal((await apply(owner, { kind: "redo" })).data.sketches[0].id, sketch.id);
});

test("a missing move target cannot remove the source bench", async (t) => {
  const owner = new DocumentOwner();
  t.after(() => owner.close());
  const id = await bench(owner, { action: "create" });
  const original = owner.drawing;
  const reply = await owner.call({
    kind: "bench",
    edit: { action: "reorder", id, beforeId: "unknown" },
  });
  assert.match(reply.error ?? "", /not found/);
  assert.deepEqual(owner.drawing, original);
});
