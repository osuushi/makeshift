import assert from "node:assert/strict";
import test from "node:test";
import { DocumentOwner } from "../src/backend/document-owner.js";
import { identityAffine, translationAffine } from "../src/model/affine.js";
import type { SmartObject } from "../src/model/smart-object.js";
import type { SketchDocument } from "../src/sketch/document.js";

const placements: SmartObject[] = ["a", "b", "c", "d"].map((id, i) => ({
  id,
  source: "pin",
  transform: translationAffine([i * 10, 0, 0]),
}));

async function openFixture(owner: DocumentOwner) {
  const blank: SketchDocument = { units: "mm", sketches: [] };
  const opened = await owner.call({
    kind: "open",
    drawing: {
      activeBench: "assembly",
      benches: [
        {
          id: "assembly",
          name: "Assembly",
          document: { ...blank, smartObjects: placements },
        },
        { id: "pin", name: "Pin", document: blank },
        { id: "bolt", name: "Bolt", document: blank },
        {
          id: "upstream",
          name: "Upstream",
          document: {
            ...blank,
            smartObjects: [{ id: "assembly-link", source: "assembly", transform: identityAffine }],
          },
        },
      ],
    },
  });
  assert.equal(opened.error, undefined);
}

test("group replacement keeps the requested anchors and edits only the current bench", async () => {
  const owner = new DocumentOwner();
  try {
    await openFixture(owner);
    const switched = await owner.call({
      kind: "bench",
      edit: { action: "switch", id: "upstream" },
    });
    assert.equal(switched.error, undefined);
    const entered = await owner.call({
      kind: "smart-object",
      edit: { action: "enter", id: "assembly-link" },
    });
    assert.equal(entered.error, undefined);
    const before = owner.view.data;
    const otherBenches = owner.drawing.benches.slice(1);
    owner.beginScript("Replace pins");
    const custom = translationAffine([3, 4, 5]);
    const replaced = [
      { ...placements[1], source: "bolt" },
      { ...placements[2], source: "bolt", transform: custom },
    ];
    assert.deepEqual(
      await owner.scripts.step({
        kind: "replaceSmartObjects",
        input: {
          source: "bolt",
          groups: [{ instances: ["b", "a"] }, { instances: ["c"], transform: custom }],
        },
      }),
      replaced,
    );
    assert.equal(owner.view.data, before);
    assert.ok(owner.scripts.finish());
    assert.equal(owner.view.editingBench, "assembly");
    assert.equal(owner.view.activeBench, "upstream");
    assert.deepEqual(owner.view.data.smartObjects, [...replaced, placements[3]]);
    assert.deepEqual(owner.drawing.benches.slice(1), otherBenches);
    await owner.call({ kind: "undo" });
    assert.equal(owner.view.data, before);
    await owner.call({ kind: "redo" });
    assert.deepEqual(owner.view.data.smartObjects, [...replaced, placements[3]]);
  } finally {
    await owner.scripts.cancel();
    owner.close();
  }
});

test("overlapping groups, stale IDs and circular sources leave staged benches unpublished", async () => {
  const owner = new DocumentOwner();
  try {
    await openFixture(owner);
    const before = owner.drawing;
    for (const [source, groups, error] of [
      ["bolt", [{ instances: ["a"] }, { instances: ["a", "b"] }], /only one group/],
      ["bolt", [{ instances: ["stale"] }], /no longer exists/],
      ["upstream", [{ instances: ["a"] }], /own bench/],
    ] as const) {
      owner.beginScript("Invalid replacement");
      await owner.scripts.step({
        kind: "partitionSmartObjects",
        input: { groups: [{ instances: ["c", "d"] }] },
      });
      await assert.rejects(
        owner.scripts.step({
          kind: "replaceSmartObjects",
          input: { source, groups: groups.map(({ instances }) => ({ instances: [...instances] })) },
        }),
        error,
      );
      await owner.scripts.cancel("Replacement rejected");
      assert.deepEqual(owner.drawing, before);
    }
  } finally {
    await owner.scripts.cancel();
    owner.close();
  }
});
