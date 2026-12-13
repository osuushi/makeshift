import assert from "node:assert/strict";
import test from "node:test";
import { DocumentOwner } from "../src/backend/document-owner.js";
import type { Body, Face } from "../src/model/body.js";
import { finish, prism, square, vertical } from "./body-edge-fixtures.js";

const close = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);

async function plate(owner: DocumentOwner): Promise<Body> {
  const box = await prism(owner, square);
  const first = await finish(owner, box, [vertical(box, 0, 0), vertical(box, 20, 20)], 1);
  await owner.call({ kind: "accept" });
  await finish(owner, first, [vertical(first, 20, 0), vertical(first, 0, 20)], 2);
  await owner.call({ kind: "accept" });
  const body = owner.view.data.bodies?.[0];
  assert.ok(body);
  return body;
}

test("offset moves selected planar walls and rebuilds their corner fillets at the original radii", async () => {
  const owner = new DocumentOwner();
  try {
    const body = await plate(owner);
    const original = owner.view.data;
    const walls = body.faces.filter((f) => f.plane && f.bounds?.[2] === 0 && f.bounds[5] === 10);
    assert.equal(walls.length, 4);
    const corners = body.faces.filter((f) => f.blend?.cornerSupports);
    assert.equal(corners.length, 4);
    const request = (selected: typeof walls, distance: number) =>
      owner.call({
        kind: "offset-faces",
        operation: {
          faces: selected.map((f) => ({ body: body.id, face: f.id })),
          distance,
          limit: false,
        },
      });

    const adjacent = walls.filter((f) => Math.max(...(f.bounds?.slice(0, 2) ?? [])) === 20);
    assert.equal(adjacent.length, 2);
    for (const [selected, distance, side] of [
      [walls, 6, 32],
      [walls, -2, 16],
      [adjacent, 3, 23],
    ] as const) {
      const reply = await request(selected, distance);
      assert.equal(reply.error, undefined, `Offset ${distance} mm on ${selected.length} walls`);
      assert.equal(reply.view.offsetDistance, distance);
      assert.deepEqual(
        new Set(reply.view.offsetSelection?.map((target) => target.face)),
        new Set(selected.map((f) => f.id)),
      );
      assert.equal(reply.view.data, original);
      const candidate = reply.view.candidate?.bodies?.[0];
      assert.ok(candidate);
      assert.equal(candidate.id, body.id);
      close(candidate.volume, (side ** 2 - 10 * (1 - Math.PI / 4)) * 10);
      assert.deepEqual(
        new Set(candidate.faces.map((f) => f.id)),
        new Set(body.faces.map((f) => f.id)),
      );
      for (const corner of corners) {
        const rebuilt: Face | undefined = candidate.faces.find((f) => f.id === corner.id);
        assert.ok(rebuilt?.cylinder && corner.cylinder);
        close(rebuilt.cylinder.radius, corner.cylinder.radius);
      }
    }

    const rejected = await request(walls, -20);
    assert.ok(rejected.error);
    assert.equal(rejected.view.candidate, null);
    assert.equal(rejected.view.data, original);

    assert.equal((await request(walls, 6)).error, undefined);
    assert.equal((await owner.call({ kind: "accept" })).error, undefined);
    close(owner.view.data.bodies?.[0].volume ?? 0, (32 ** 2 - 10 * (1 - Math.PI / 4)) * 10);
    assert.equal((await owner.call({ kind: "undo" })).error, undefined);
    assert.deepEqual(owner.view.data, original);
  } finally {
    owner.close();
  }
});
