import assert from "node:assert/strict";
import test from "node:test";
import { strFromU8, unzipSync } from "three/addons/libs/fflate.module.js";
import { DocumentOwner } from "../src/backend/document-owner.js";
import { exportMesh, validateMesh } from "../src/model/export-mesh.js";
import { encodeMeshes, exportBodies } from "../src/model/mesh-export.js";
import { readMeshFile } from "../src/model/mesh-import.js";
import { emptySketch } from "../src/sketch/document.js";
import { rectangle } from "../src/sketch/geometry.js";
import { planes } from "../src/sketch/planes.js";
import { profilesFor } from "../src/sketch/profiles.js";
import { prism, square } from "./body-edge-fixtures.js";

// Reduced from the print layout's carriage. Two blind cuts share one vertical
// edge. At the floor the material joins again, unlike a pair of touching solids.
async function touchingPockets(owner: DocumentOwner, distance: number) {
  const stock = await prism(owner, square);
  for (const n of [8, 12]) {
    const { sketch } = rectangle(emptySketch(planes.XY), { x: 10, y: 10 }, { x: n, y: n });
    assert.equal((await owner.call({ kind: "edit", sketch })).error, undefined);
    const result = await owner.call({
      kind: "extrude",
      extrusion: {
        sources: [{ sketch: sketch.id, profile: profilesFor(sketch)[0].key }],
        targets: [stock.id],
        distance,
        mode: "subtract",
      },
    });
    assert.equal(result.error, undefined);
    assert.equal((await owner.call({ kind: "accept" })).error, undefined);
  }
  const body = owner.view.data.bodies?.[0];
  assert.ok(body);
  assert.ok(Math.abs(body.volume - (4000 - 8 * distance)) < 1e-8);
  return body;
}

test("corner-touching blind pockets separate only at the mesh mouth and survive STL welding", async () => {
  const owner = new DocumentOwner();
  try {
    const body = await touchingPockets(owner, 0.8);
    const before = structuredClone(owner.view);
    const mesh = exportMesh(body);
    const mouth = mesh.vertices.filter(([x, y, z]) => Math.hypot(x - 10, y - 10, z) < 0.001);
    assert.equal(mouth.length, 2);
    for (const [x, y, z] of mouth) {
      assert.ok((x - 10) * (y - 10) < 0, "moved into the material");
      assert.ok(Math.hypot(x - 10, y - 10, z) <= 0.0005 + 1e-12);
    }
    assert.equal(
      mesh.vertices.filter(([x, y, z]) => Math.hypot(x - 10, y - 10, z - 0.8) < 1e-8).length,
      1,
    );
    const stl = readMeshFile("plate.stl", exportBodies([body], "stl").buffer);
    validateMesh(stl);
    assert.equal(stl.vertices.length, mesh.vertices.length);
    const xml = strFromU8(unzipSync(exportBodies([body], "3mf"))["3D/3dmodel.model"]);
    assert.equal((xml.match(/<vertex /g) ?? []).length, mesh.vertices.length);
    assert.deepEqual(owner.view, before);

    const far = { ...mesh, vertices: mesh.vertices.map(([x, y, z]) => [x + 1e6, y + 1e6, z]) };
    assert.throws(() => encodeMeshes([far], "stl"), /STL precision/);
    assert.ok(encodeMeshes([far], "3mf").length > 0);
    assert.throws(() => exportMesh({ ...body, edges: [] }), /not closed/);
    assert.throws(() => exportMesh({ ...body, faces: body.faces.slice(1) }), /not closed/);
  } finally {
    owner.close();
  }
});

test("a through contact has no floor joining the wedges and must still reject", async () => {
  const owner = new DocumentOwner();
  try {
    const body = await touchingPockets(owner, 10);
    assert.throws(() => exportMesh(body), /not closed/);
  } finally {
    owner.close();
  }
});
