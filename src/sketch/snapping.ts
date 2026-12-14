import { sketchGuideTargets } from "../guides/snapping.js";
import { planarBodyEdges } from "../model/planar-body-edges.js";
import { drawingAttachment } from "./creation-links.js";
import { curveFeatures } from "./curve-geometry.js";
import { curveIntersections } from "./curve-intersections.js";
import { snapToEdge } from "./edge-snapping.js";
import type { SketchEditor } from "./editor.js";
import type { Point } from "./planes.js";
import { distance } from "./point-math.js";
import { rectangleFrame } from "./rectangle-edit.js";

export type SnapModifiers = { shiftKey: boolean; fineGrid: boolean };

export function snapModifiers(editor: SketchEditor, event: PointerEvent): SnapModifiers {
  return { shiftKey: event.shiftKey, fineGrid: editor.fineGrid };
}

/** Keep the document grid and its display unchanged while refining placement. */
export function sketchSnapStep(editor: SketchEditor, fineGrid = editor.fineGrid): number {
  if (!editor.gridSnap) return 0;
  return fineGrid ? editor.world.spacing / 10 : editor.world.spacing;
}

const majorCornerRadius = 2;

function gridCorner(point: Point, step: number, origin: Point = { x: 0, y: 0 }): Point {
  return {
    x: origin.x + Math.round((point.x - origin.x) / step) * step,
    y: origin.y + Math.round((point.y - origin.y) / step) * step,
  };
}

function majorCorner(editor: SketchEditor, point: Point): Point | null {
  const { world } = editor;
  const frame = world.activeFrame;
  if (!frame) return null;
  const corner = gridCorner(point, world.visibleMajorSpacing);
  const pixels = distance(world.projectLocal(frame, point), world.projectLocal(frame, corner));
  return pixels <= majorCornerRadius ? corner : null;
}

export function snapped(
  editor: SketchEditor,
  point: Point,
  exclude: ReadonlySet<string>,
  modifiers: SnapModifiers,
  gridOrigin?: Point,
): Point {
  editor.snap = null;
  const gridOnly = modifiers.fineGrid;
  const step = sketchSnapStep(editor, gridOnly);
  const logical = step ? gridCorner(point, step, gridOrigin) : point;
  const major = editor.gridSnap && !gridOnly && !gridOrigin ? majorCorner(editor, point) : null;
  if (gridOnly || modifiers.shiftKey) {
    const target = major ?? logical;
    if (editor.gridSnap)
      editor.snap = { ...target, label: gridOnly ? "Fine grid" : major ? "Major grid" : "Grid" };
    return target;
  }
  return snapWithGeometry(editor, point, exclude, logical, major);
}

function snapWithGeometry(
  editor: SketchEditor,
  point: Point,
  exclude: ReadonlySet<string>,
  logical: Point,
  major: Point | null,
): Point {
  const tolerance = (8 * editor.world.height) / editor.world.canvas.clientHeight;
  const sketch = editor.store.data.sketches.find((item) => item.id === editor.sketch?.id);
  const curves = (sketch?.curves ?? []).filter((curve) => !exclude.has(curve.id));
  const bodyCurves =
    editor.world.activeFrame && editor.bodiesVisible
      ? planarBodyEdges(editor.store.data, editor.world.activeFrame)
          .filter(({ edge }) =>
            editor.store.data.bodies?.some(
              (b) => editor.visibility.visible(b.id) && b.edges.includes(edge),
            ),
          )
          .map(({ curve }) => curve)
      : [];
  const targets = [
    ...sketchGuideTargets(editor, exclude),
    ...curves.flatMap(curveFeatures),
    ...bodyCurves
      .flatMap(curveFeatures)
      .map((target) => ({ ...target, label: `Body ${target.label.toLowerCase()}` })),
  ];
  for (const [i, a] of curves.entries())
    for (const b of curves.slice(i + 1))
      targets.push(...curveIntersections(a, b).map((point) => ({ point, label: "Intersection" })));
  for (const group of sketch?.groups ?? [])
    if (!group.members.some((id) => exclude.has(id)) && sketch)
      targets.push({ point: rectangleFrame(sketch, group).center, label: "Center" });
  const closest = targets
    .filter((target) => distance(target.point, point) <= tolerance)
    .sort((a, b) => distance(a.point, point) - distance(b.point, point))[0];
  if (closest) {
    editor.snap = {
      ...closest.point,
      label: attachmentLabel(editor, sketch, closest.point, closest.label),
    };
    return closest.point;
  }
  const edge = snapToEdge(
    [...curves, ...bodyCurves],
    point,
    tolerance,
    editor.gridSnap ? (major ?? logical) : null,
    editor.world.spacing,
  );
  if (edge && (!major || (edge.label !== "Grid" && distance(edge.point, major) < 1e-7))) {
    editor.snap = { ...edge.point, label: attachmentLabel(editor, sketch, edge.point, edge.label) };
    return edge.point;
  }
  if (major) {
    editor.snap = { ...major, label: "Major grid" };
    return major;
  }
  const alignment = alignedGrid(targets, point, logical, tolerance);
  if (editor.store.profileEdit?.endGuides === false && Math.abs(point.x) <= tolerance) {
    editor.snap = { x: 0, y: alignment.y, label: "Revolve axis" };
    return { x: 0, y: alignment.y };
  }
  if (alignment.label === "Alignment" || editor.gridSnap) editor.snap = alignment;
  return { x: alignment.x, y: alignment.y };
}

function alignedGrid(
  targets: { point: Point }[],
  point: Point,
  grid: Point,
  tolerance: number,
): Point & { label: string } {
  const guide = (axis: "x" | "y") =>
    targets
      .filter((target) => Math.abs(target.point[axis] - point[axis]) < tolerance)
      .sort(
        (a, b) => Math.abs(a.point[axis] - point[axis]) - Math.abs(b.point[axis] - point[axis]),
      )[0];
  const x = guide("x"),
    y = guide("y");
  return {
    x: x?.point.x ?? grid.x,
    y: y?.point.y ?? grid.y,
    label: x || y ? "Alignment" : "Grid",
  };
}

function attachmentLabel(
  editor: SketchEditor,
  sketch: import("./document.js").Sketch | undefined,
  point: Point,
  fallback: string,
): string {
  if (!sketch || editor.tool === "select" || editor.tool === "trim") return fallback;
  const attachment = drawingAttachment(sketch, point);
  return attachment?.kind === "coincident"
    ? "Fuse"
    : attachment?.kind === "point-on-edge"
      ? "Coincident"
      : fallback;
}
