import assert from "node:assert/strict";
import test from "node:test";
import { sketchGridPreferences } from "../src/preferences/sketch-grid.js";
import type { SketchEditor } from "../src/sketch/editor.js";
import { defaultSketchGrid, visibleSketchGrid } from "../src/sketch/grid-settings.js";
import { type Point, planes } from "../src/sketch/planes.js";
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
        assert.equal(shown.snap, grid.minor, "Zoom only thins visible lines, never drag steps");
        assert.equal(shown.hideMinor, shown.minor === shown.major);
      }
    }
  }
});

test("sketch snapping prefers rendered major intersections within a circular CSS-pixel radius", () => {
  const layout = visibleSketchGrid(defaultSketchGrid, 1.6, 20);
  const state = {
    world: {
      activeFrame: planes.XY,
      spacing: layout.snap,
      visibleMajorSpacing: layout.major,
      height: 100,
      canvas: { clientHeight: 160 },
      projectLocal: (_frame: unknown, point: Point) => ({ x: 1.6 * point.x, y: -1.6 * point.y }),
    },
    store: { data: { sketches: [] } },
    gridSnap: true,
    snap: null,
  };
  const editor = state as unknown as SketchEditor;
  const excluded = new Set<string>();
  const near = { x: 21.1, y: -20.4 };
  const ordinary = { shiftKey: false, gridOnly: false };
  assert.deepEqual(snapped(editor, near, excluded, ordinary), { x: 20, y: -20 });
  assert.deepEqual(snapped(editor, near, excluded, { ...ordinary, gridOnly: true }), {
    x: 21,
    y: -20.5,
  });
  assert.equal(editor.snap?.label, "Grid");
  // Production keeps the configured step even when the major override is held.
  const between = { x: 3.24, y: -1.26 };
  for (const gridOnly of [false, true]) {
    assert.deepEqual(snapped(editor, between, excluded, { ...ordinary, gridOnly }), {
      x: 3,
      y: -1.5,
    });
  }
  // Each axis is within 2 CSS px, but the diagonal is outside the capture radius.
  const diagonal = { x: 21, y: -21 };
  assert.deepEqual(snapped(editor, diagonal, excluded, ordinary), diagonal);
  const hidden = { x: 10.5, y: -20 };
  assert.deepEqual(snapped(editor, hidden, excluded, ordinary), hidden);
  state.gridSnap = false;
  const free = { x: 20.6, y: -20.6 };
  assert.deepEqual(snapped(editor, free, excluded, ordinary), free);
  assert.deepEqual(snapped(editor, free, excluded, { shiftKey: true, gridOnly: true }), free);
  assert.equal(editor.snap, null);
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
