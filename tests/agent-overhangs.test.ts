import assert from "node:assert/strict";
import test from "node:test";
import { findOverhangs, overhangOptions } from "../src/agent/overhangs.js";
import { DocumentOwner } from "../src/backend/document-owner.js";
import { exportMesh } from "../src/model/export-mesh.js";
import { prism, square } from "./body-edge-fixtures.js";

test("a sideways T has two ledges, no plate warning and a different result when reversed", async () => {
  const owner = new DocumentOwner();
  try {
    const body = await prism(owner, [
      [0, 0],
      [4, 0],
      [4, 8],
      [10, 8],
      [10, 10],
      [-2, 10],
      [-2, 8],
      [0, 8],
    ]);
    const mesh = exportMesh(body);
    const check = (up: number[]) =>
      findOverhangs([mesh], [body.id], overhangOptions({ up })).report;
    const report = check([0, 7, 0]);
    assert.deepEqual(report.up, [0, 1, 0]);
    assert.equal(report.plateOffsetMm, 0);
    assert.equal(report.regionCount, 2);
    assert.equal(report.areaMm2, 80);
    assert.equal(
      findOverhangs([mesh], [body.id], overhangOptions({ up: [0, 1, 0], angle: 0.00001 })).report
        .areaMm2,
      80,
    );
    assert.deepEqual(report.largestRegions, [
      { id: body.id, areaMm2: 60, min: [4, 8, 0], max: [10, 8, 10] },
      { id: body.id, areaMm2: 20, min: [-2, 8, 0], max: [0, 8, 10] },
    ]);
    const inverted = check([0, -1, 0]);
    assert.equal(inverted.plateOffsetMm, -10);
    assert.equal(inverted.areaMm2, 0);
    assert.equal(check([0, 0, 1]).regionCount, 0);
  } finally {
    owner.close();
  }
});

test("tilting a box off its base honors the cutoff from horizontal and actual surface area", async () => {
  const owner = new DocumentOwner();
  try {
    const body = await prism(owner, square);
    const mesh = exportMesh(body);
    const check = (up: number[], angle?: number) =>
      findOverhangs([mesh], [body.id], overhangOptions({ up, angle })).report;
    assert.equal(check([1, 0, 1]).areaMm2, 0);
    assert.equal(check([1, 0, 1], 46).areaMm2, 600);
    assert.equal(check([1, 0, 2]).areaMm2, 400);
    assert.equal(check([1, 0, 2], 25).areaMm2, 0);
  } finally {
    owner.close();
  }
});

test("all solids share one plate and the report counts patches beyond the largest twelve", async () => {
  const owner = new DocumentOwner();
  try {
    const mesh = exportMesh(await prism(owner, square));
    const stack = Array.from({ length: 14 }, (_, i) => ({
      triangles: mesh.triangles,
      vertices: mesh.vertices.map(([x, y, z]) => [x, y, z + 20 * i]),
    }));
    const { report, surfaces } = findOverhangs(
      stack,
      stack.map((_, i) => String(i)),
      overhangOptions({ up: [0, 0, 1] }),
    );
    assert.equal(report.areaMm2, 13 * 400);
    assert.equal(report.regionCount, 13);
    assert.equal(report.largestRegions.length, 12);
    assert.ok(surfaces[0].flags.every((flag) => !flag));
    assert.ok(surfaces.slice(1).every((surface) => surface.flags.some(Boolean)));
  } finally {
    owner.close();
  }
});

test("invalid build directions, angle and scope do not silently default", () => {
  for (const up of [undefined, [], [0, 0, 0], [0, 0], [0, 0, Infinity], [1, "2", 0]])
    assert.throws(() => overhangOptions({ up }), /up vector/);
  for (const angle of [0, 90, -1, NaN, null, "45"])
    assert.throws(() => overhangOptions({ up: [0, 0, 1], angle }), /angle/);
  for (const ids of [[], [""], [1], "abc"])
    assert.throws(() => overhangOptions({ up: [0, 0, 1], ids }), /IDs/);
});
