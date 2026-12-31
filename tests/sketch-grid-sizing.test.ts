import assert from "node:assert/strict";
import test from "node:test";
import { sketchGridPreferences } from "../src/preferences/sketch-grid.js";
import type { SketchEditor } from "../src/sketch/editor.js";
import { defaultSketchGrid, visibleSketchGrid } from "../src/sketch/grid-settings.js";
import { planes } from "../src/sketch/planes.js";
import { snapped } from "../src/sketch/snapping.js";

test("fresh grid preferences default to a 20 pixel minimum", () => {
  assert.equal(sketchGridPreferences().minPixels, 20);
});

test("visible grids meet the pixel minimum and major lines align with minor lines", () => {
  for (const grid of [
    defaultSketchGrid,
    { ...defaultSketchGrid, minor: 3 },
    { ...defaultSketchGrid, minor: 11 },
    { ...defaultSketchGrid, minor: 0.3, major: 1 },
  ]) {
    for (const minPixels of [4, 10, 25]) {
      for (const pixelsPerMm of [0.04, 0.2, 0.39, 0.4, 1, 7.999, 8, 20, 1000]) {
        const shown = visibleSketchGrid(grid, pixelsPerMm, minPixels);
        assert.ok(shown.minor * pixelsPerMm >= minPixels - 1e-10);
        assert.ok(shown.major >= grid.major - 1e-10);
        assert.ok(
          Math.abs(shown.major / grid.major - Math.round(shown.major / grid.major)) < 1e-10,
        );
        const ratio = shown.major / shown.minor;
        assert.ok(Math.abs(ratio - Math.round(ratio)) < 1e-10);
        assert.equal(
          shown.snap,
          grid.minor,
          "Space retains the configured minor step at every zoom",
        );
        assert.equal(shown.hideMinor, shown.minor === shown.major);
      }
    }
  }
});

const ordinary = { shiftKey: false, gridOnly: false };
const fine = { ...ordinary, gridOnly: true };
const shift = { ...ordinary, shiftKey: true };
const excluded = new Set<string>();

function gridEditor(pixelsPerMm: number, minor = 0.5): SketchEditor {
  const layout = visibleSketchGrid({ ...defaultSketchGrid, minor }, pixelsPerMm, 20);
  return {
    world: {
      activeFrame: planes.XY,
      spacing: layout.snap,
      visibleSpacing: layout.minor,
      height: 100,
      canvas: { clientHeight: 100 * pixelsPerMm },
    },
    store: { data: { sketches: [] } },
    gridSnap: true,
    snap: null,
  } as unknown as SketchEditor;
}

test("ordinary and Shift placement follow every visible subdivision, Space uses only the configured grid", () => {
  const point = { x: 3.24, y: -1.26 };
  for (const [pixelsPerMm, x, y] of [
    [1.6, 0, 0], // only the 20 mm major grid is drawn
    [5, 5, 0],
    [10, 4, -2],
    [20, 3, -1],
    [40, 3, -1.5],
  ]) {
    const editor = gridEditor(pixelsPerMm);
    for (const modifiers of [ordinary, shift])
      assert.deepEqual(snapped(editor, point, excluded, modifiers), { x, y });
    for (const modifiers of [fine, { ...fine, shiftKey: true }])
      assert.deepEqual(snapped(editor, point, excluded, modifiers), { x: 3, y: -1.5 });
    assert.equal(editor.snap?.label, "Grid");
  }
  const editor = gridEditor(10, 3);
  const hidden = { x: 8.5, y: -11.5 };
  assert.deepEqual(snapped(editor, hidden, excluded, ordinary), { x: 10, y: -10 });
  assert.deepEqual(snapped(editor, hidden, excluded, fine), { x: 9, y: -12 });
  Object.assign(editor, { gridSnap: false });
  for (const modifiers of [ordinary, shift, fine]) {
    assert.deepEqual(snapped(editor, hidden, excluded, modifiers), hidden);
    assert.equal(editor.snap, null);
  }
});

test("geometry wins by default, Shift keeps the display grid and Space ignores geometry", () => {
  const editor = gridEditor(10);
  const a = { x: 3.2, y: 1.25 };
  const sketch = {
    id: "sketch",
    curves: [{ kind: "segment", id: "line", a, b: { x: 21, y: a.y } }],
    groups: [],
  };
  Object.assign(editor, { sketch, tool: "line", store: { data: { sketches: [sketch] } } });
  const point = { x: 3.4, y: 1.4 };
  assert.deepEqual(snapped(editor, point, excluded, ordinary), a);
  assert.equal(editor.snap?.label, "Fuse");
  assert.deepEqual(snapped(editor, point, excluded, shift), { x: 4, y: 2 });
  assert.deepEqual(snapped(editor, point, excluded, fine), { x: 3.5, y: 1.5 });
  const edge = { x: 7.48, y: 1.4 };
  assert.deepEqual(snapped(editor, edge, excluded, ordinary), { x: 8, y: 1.25 });
  assert.deepEqual(snapped(editor, edge, excluded, fine), { x: 7.5, y: 1.5 });
  Object.assign(editor, { gridSnap: false });
  assert.deepEqual(snapped(editor, point, excluded, ordinary), a);
  assert.deepEqual(snapped(editor, point, excluded, fine), point);
});

test("move quantizes displacement from the original anchor in both modes", () => {
  const editor = gridEditor(10);
  const anchor = { x: 0.25, y: 0.75 };
  const point = { x: 3.7, y: 2.1 };
  assert.deepEqual(snapped(editor, point, excluded, ordinary, anchor), { x: 4.25, y: 2.75 });
  assert.deepEqual(snapped(editor, point, excluded, fine, anchor), { x: 3.75, y: 2.25 });
});

test("zoom thins minor lines without moving the configured major lattice", () => {
  assert.deepEqual(visibleSketchGrid(defaultSketchGrid, 20, 10), {
    minor: 0.5,
    major: 10,
    hideMinor: false,
    snap: 0.5,
  });
  assert.deepEqual(visibleSketchGrid(defaultSketchGrid, 8, 10), {
    minor: 2,
    major: 10,
    hideMinor: false,
    snap: 0.5,
  });
  assert.deepEqual(visibleSketchGrid(defaultSketchGrid, 1, 10), {
    minor: 10,
    major: 10,
    hideMinor: true,
    snap: 0.5,
  });
  assert.deepEqual(visibleSketchGrid({ ...defaultSketchGrid, minor: 3 }, 0.4, 4), {
    minor: 10,
    major: 10,
    hideMinor: true,
    snap: 3,
  });
});
