import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import type { Mesh } from "three";
import { DocumentOwner } from "../src/backend/document-owner.js";
import { MeshCalculator } from "../src/backend/mesh-calculator.js";
import type { DecoratorDefinition } from "../src/decorators/definition.js";
import { gearDefinition } from "../src/decorators/gear-settings.js";
import { decoratedMeshes, initializeMeshRuntime } from "../src/decorators/mesh-runtime.js";
import { nativeDecoratedMeshes } from "../src/decorators/native-export.js";
import { translationAffine } from "../src/model/affine.js";
import { validateMesh } from "../src/model/export-mesh.js";
import { decoratedBodyIds, exportSnapshotMeshes } from "../src/model/export-snapshot.js";
import { encodeMeshes } from "../src/model/mesh-export.js";
import { readMeshFile } from "../src/model/mesh-import.js";
import { emptySketch } from "../src/sketch/document.js";
import type { ModelRequest } from "../src/sketch/model-api.js";
import { planes } from "../src/sketch/planes.js";
import { decoratorPreviewInput } from "../src/smart-objects/decorator-preview.js";
import { lift } from "./body-edge-fixtures.js";
import { documentAt, previewScene, vertices } from "./decorator-display-fixtures.js";
import { roundBody } from "./decorator-domain-fixtures.js";

async function apply(owner: DocumentOwner, request: ModelRequest) {
  const reply = await owner.call(request);
  assert.equal(reply.error, undefined);
  return reply;
}

async function linkedGear(owner: DocumentOwner, center = { x: 12, y: 5 }) {
  const parent = owner.drawing.activeBench;
  const body = await lift(owner, {
    ...emptySketch(planes.XY),
    curves: [{ kind: "circle", id: "circle", center, radius: 10, construction: false }],
  });
  const face = body.faces.find((f) => f.cylinder);
  assert.ok(face);
  await apply(owner, {
    kind: "decorator",
    edit: {
      action: "apply",
      definition: gearDefinition,
      faces: [{ body: body.id, face: face.id }],
    },
  });
  await apply(owner, {
    kind: "smart-object",
    edit: { action: "convert", selection: { bodies: [body.id], sketches: [], instances: [] } },
  });
  const source = owner.drawing.activeBench;
  await apply(owner, { kind: "bench", edit: { action: "switch", id: parent } });
  const first = owner.view.data.smartObjects?.[0];
  assert.ok(first);
  return { parent, source, first };
}

test("converted gear is visible to linked displays and exports teeth once per source at nested placements", async () => {
  const owner = new DocumentOwner();
  try {
    const { parent, source, first } = await linkedGear(owner);
    const display = owner.view.linkedBenches?.find((b) => b.id === source)?.display;
    assert.equal(display?.decorators?.[0].definition, gearDefinition);
    assert.equal(owner.view.data.decorators?.length, 0);
    await apply(owner, {
      kind: "smart-object",
      edit: {
        action: "transform",
        ids: [first.id],
        duplicate: true,
        absolute: true,
        transform: [1, 0, 0, -32, 0, -1, 0, -113, 0, 0, -1, 9.5],
      },
    });
    await apply(owner, { kind: "bench", edit: { action: "create" } });
    await apply(owner, { kind: "smart-object", edit: { action: "insert", source: parent } });
    const root = owner.view.data.smartObjects?.[0];
    assert.ok(root);
    const before = owner.view.data;

    const { exportDocument: snapshot } = await apply(owner, {
      kind: "export-geometry",
      bodyIds: [],
      smartObjectIds: [root.id],
    });
    assert.ok(snapshot);
    assert.equal(decoratedBodyIds(snapshot).size, 2);
    const runtime = await initializeMeshRuntime();
    let generated = 0;
    const meshes = await exportSnapshotMeshes(snapshot, async (doc) => {
      generated++;
      return decoratedMeshes(runtime, doc);
    });
    assert.equal(generated, 1);
    assert.equal(meshes.length, 2);
    for (const [i, mesh] of meshes.entries()) {
      const [cx, cy, cz] = i === 0 ? [12, 5, 5] : [-32, -113, 9.5];
      const radii = mesh.vertices.map(([x, y]) => Math.hypot(x - cx, y - cy));
      assert.ok(Math.max(...radii) > 10.2 && Math.min(...radii) < 9.8);
      assert.ok(mesh.vertices.every((p) => Math.abs(p[2] - cz) < 5.001));
    }
    const exact = await apply(owner, {
      kind: "export-geometry",
      bodyIds: [],
      smartObjectIds: [root.id],
      exact: true,
    });
    assert.ok(exact.exportDocument);
    assert.equal(decoratedBodyIds(exact.exportDocument).size, 0);
    assert.equal(exact.exportDocument.bodies?.length, 2);
    assert.equal(owner.view.data, before);
  } finally {
    owner.close();
  }
});

test("a linked gear stays closed when an STL reader identifies coincident tooth vertices", async (t) => {
  const owner = new DocumentOwner();
  const calculator = new MeshCalculator();
  t.after(() => owner.close());
  t.after(() => calculator.close());
  const { first } = await linkedGear(owner, { x: 0, y: 0 });
  const { exportDocument } = await apply(owner, {
    kind: "export-geometry",
    bodyIds: [],
    smartObjectIds: [first.id],
  });
  assert.ok(exportDocument);
  const meshes = await exportSnapshotMeshes(exportDocument, (source) =>
    nativeDecoratedMeshes(source, (input) => calculator.calculate(input)),
  );
  const stl = readMeshFile("gear.stl", encodeMeshes(meshes, "stl").buffer);
  validateMesh(stl);
  const radii = stl.vertices.map(([x, y]) => Math.hypot(x, y));
  assert.ok(Math.max(...radii) > 10.2 && Math.min(...radii) < 9.8);
});

test("making a translated gear independent carries its decorator frame and Undo restores the link", async () => {
  const owner = new DocumentOwner();
  try {
    const { first } = await linkedGear(owner);
    await apply(owner, { kind: "smart-object", edit: { action: "detach", ids: [first.id] } });
    const gear = owner.view.data.decorators?.[0];
    assert.ok(gear);
    assert.equal(gear.problem, undefined);
    assert.ok(Math.abs(gear.frame.origin[0] - 12) < 1e-6);
    assert.equal(gear.faces[0].body, owner.view.data.bodies?.[0].id);
    await apply(owner, { kind: "undo" });
    assert.equal(owner.view.data.smartObjects?.[0].id, first.id);
  } finally {
    owner.close();
  }
});

test("linked preview instances share mesh geometry and follow visibility independently", () => {
  const { editor, hidden, overlay, group } = previewScene();
  const display = {
    units: "mm",
    sketches: [],
    smartObjects: [3, 8].map((x) => ({
      id: String(x),
      source: "part",
      transform: translationAffine([x, 0, 0]),
    })),
  };
  const store = {
    editingBench: "main",
    benchFocus: { inline: [] },
    data: display,
    decoratorSources: [],
    linkedBenches: [{ id: "part", display: documentAt() }],
  };
  Object.assign(editor, { display, store });
  const { document, placements } = decoratorPreviewInput(editor);
  assert.equal(document.decorators?.length, 1);
  const instance = document.decorators?.[0];
  assert.ok(instance);
  const ref = instance.faces[0];
  const signatures = new Map([[instance.id, "v1"]]);
  const visible = () =>
    group.children.filter((node) => node.visible && node.userData.body === ref.body) as Mesh[];
  try {
    overlay.linked.placements = placements;
    overlay.sync(signatures, document);
    assert.equal(visible().length, 2);
    assert.ok(visible().every((node) => node.userData.previewFallback));
    overlay.replace(
      [
        {
          id: instance.id,
          body: ref.body,
          faces: [ref],
          positions: new Float32Array(vertices),
          indices: new Uint32Array([0, 1, 2]),
        },
      ],
      [instance.id],
      signatures,
      signatures,
    );
    const copies = visible();
    assert.deepEqual(
      copies.map((node) => node.matrixWorld.elements[12]),
      [3, 8],
    );
    assert.ok(copies.every((node) => node.userData.previewCurrent));
    assert.equal(copies[0].geometry, copies[1].geometry);
    hidden.add("3");
    overlay.updateVisibility();
    assert.deepEqual(
      visible().map((node) => node.matrixWorld.elements[12]),
      [8],
    );
    overlay.sync(new Map(), { units: "mm", sketches: [] });
    assert.equal(group.children.length, 0);
  } finally {
    overlay.dispose();
  }
});

test("conversion carries enabled bundled code and later disabling the source stays local", async () => {
  const owner = new DocumentOwner();
  try {
    const parent = owner.drawing.activeBench;
    const definition: DecoratorDefinition = JSON.parse(
      await readFile("examples/decorators/linked-pads.json", "utf8"),
    );
    const body = await roundBody(owner);
    const face = body.faces.find((f) => f.plane);
    assert.ok(face);
    await apply(owner, { kind: "decorator-definition", edit: { action: "install", definition } });
    const toggle = {
      kind: "decorator-enable",
      id: definition.id,
      version: definition.version,
    } as const;
    await apply(owner, { ...toggle, enabled: true });
    await apply(owner, {
      kind: "decorator",
      edit: {
        action: "apply",
        definition: definition.id,
        faces: [{ body: body.id, face: face.id }],
      },
    });
    await apply(owner, {
      kind: "smart-object",
      edit: { action: "convert", selection: { bodies: [body.id], sketches: [], instances: [] } },
    });
    assert.equal(owner.view.decoratorSources?.[0]?.source, definition.source);
    await apply(owner, { ...toggle, enabled: false });
    await apply(owner, { kind: "bench", edit: { action: "switch", id: parent } });
    assert.equal(owner.view.decoratorSources?.length, 1);
    assert.equal(owner.view.linkedBenches?.[0].decoratorSources?.length, 0);
  } finally {
    owner.close();
  }
});
