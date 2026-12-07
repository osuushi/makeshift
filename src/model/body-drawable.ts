import * as THREE from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { previewFaceKey } from "../decorators/preview-compositor.js";
import { coplanar, type PlaneFrame } from "../sketch/planes.js";
import { stableClipping } from "../sketch/stable-clipping.js";
import { foregroundBodyLayer } from "../sketch/world-foreground.js";
import type { BodyGeometry, Edge } from "./body.js";
import { defaultBodyAppearance } from "./body-appearance.js";
import { faceGeometry, faceMaterial } from "./body-mesh.js";
import { decoratorErrorMaterial, setDecoratorError } from "./decorator-error-material.js";
import { featureEdges } from "./feature-edges.js";

import { sectionVisibility } from "./section-visibility.js";

const outlineColor = "#344657";

interface Counts {
  created: number;
  disposed: number;
}
function sameValues<T>(a: readonly T[], b: readonly T[]): boolean {
  return a === b || (a.length === b.length && a.every((value, i) => value === b[i]));
}
/** Transport copies can reuse GPU geometry only when their actual drawable inputs agree. */
export function sameBodyDrawing(a: BodyGeometry, b: BodyGeometry): boolean {
  if (a === b) return true;
  if (a.id !== b.id || a.faces.length !== b.faces.length) return false;
  if (
    !a.faces.every(
      (face, i) =>
        face.id === b.faces[i].id &&
        sameValues(face.vertices, b.faces[i].vertices) &&
        sameValues(face.normals ?? [], b.faces[i].normals ?? []),
    )
  )
    return false;
  const A = featureEdges(a),
    B = featureEdges(b);
  return (
    A.length === B.length &&
    A.every((edge, i) => edge.id === B[i].id && sameValues(edge.points, B[i].points))
  );
}

function edgeHighlight(edge: Edge): Line2 {
  const geometry = new LineGeometry();
  geometry.setPositions(edge.points);
  const line = new Line2(
    geometry,
    stableClipping(
      new LineMaterial({
        linewidth: 4,
        depthTest: false,
        depthWrite: false,
      }),
    ),
  );
  line.renderOrder = 20;
  line.layers.enable(foregroundBodyLayer);
  return line;
}
function disposeDrawable(object: THREE.Object3D): void {
  const drawable = object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  drawable.geometry?.dispose();
  drawable.material?.dispose();
}

/** Own one body's presentation resources, independently of hover, selection and visibility. */
export class BodyDrawable {
  readonly group = new THREE.Group();
  private faces: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  private edges: readonly Edge[];
  private cutReferences?: ReadonlySet<string>;
  private visibleEdges: ReadonlySet<string> | null = null;
  private readonly depthBounds = new THREE.Box3();
  private readonly outline = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    stableClipping(new THREE.LineBasicMaterial({ color: outlineColor })),
  );
  private highlights = new Map<string, { edge: Edge; line: Line2 }>();
  constructor(
    private body: BodyGeometry,
    private counts: Counts,
  ) {
    const source = body;
    this.group.userData.bodyMaskGeometry = source.faces.map((face) => face.vertices);
    for (const face of source.faces) {
      const mesh = new THREE.Mesh(faceGeometry(face.vertices, face.normals), faceMaterial());
      decoratorErrorMaterial(mesh.material);
      mesh.userData.bodyFace = { body: source.id, face: face.id };
      mesh.userData.decoratorFace = previewFaceKey(source.id, face.id);
      this.faces.push(mesh);
      this.group.add(mesh);
      counts.created++;
    }
    this.edges = featureEdges(source);
    this.replaceOutline(null);
    this.updateDepthBounds();
    this.group.userData.bodyDepthBounds = this.depthBounds;
    this.group.add(this.outline);
    this.group.traverse((object) => object.layers.enable(foregroundBodyLayer));
  }
  get source(): BodyGeometry {
    return this.body;
  }
  reuse(body: BodyGeometry): boolean {
    if (!sameBodyDrawing(this.body, body)) {
      const edges = featureEdges(body);
      if (body.faces.length !== this.faces.length || edges.length !== this.edges.length)
        return false;
      this.group.userData.bodyMaskGeometry = body.faces.map((face) => face.vertices);
      // These are presentation slots, not topology identities. Replace all
      // geometric inputs and picking IDs while retaining compatible materials.
      this.faces.forEach((mesh, i) => {
        const face = body.faces[i];
        const geometry = faceGeometry(face.vertices, face.normals);
        mesh.geometry.dispose();
        mesh.geometry = geometry;
        mesh.userData.bodyFace = { body: body.id, face: face.id };
        mesh.userData.decoratorFace = previewFaceKey(body.id, face.id);
        this.counts.created++;
        this.counts.disposed++;
      });
      this.edges = edges;
      this.replaceOutline(null);
      this.updateDepthBounds();
    }
    this.body = body;
    return true;
  }
  style(
    selectedBodies: ReadonlySet<string>,
    selectedFaces: ReadonlySet<string>,
    hover: string | boolean | undefined,
    section: PlaneFrame | null,
    appearance = defaultBodyAppearance,
    invalidFaces: ReadonlySet<string> = new Set(),
  ): void {
    this.group.userData.sectionSelected = selectedBodies.has(this.source.id);
    this.faces.forEach((mesh, i) => {
      const face = this.source.faces[i];
      const selected = selectedBodies.has(this.source.id) || selectedFaces.has(face.id);
      setDecoratorError(mesh.material, invalidFaces.has(face.id), selected);
      mesh.userData.decoratorInvalid = invalidFaces.has(face.id);
      mesh.material.color.set(
        selectedBodies.has(this.source.id) || selectedFaces.has(face.id)
          ? "#82b5e0"
          : hover === true || hover === face.id
            ? "#ead3aa"
            : appearance.color,
      );
      const transparent = appearance.alpha < 1;
      if (mesh.material.transparent !== transparent) {
        mesh.material.transparent = transparent;
        mesh.material.needsUpdate = true;
      }
      mesh.material.opacity = appearance.alpha;
      mesh.material.depthWrite = !transparent;
      mesh.material.stencilWrite = !transparent;
      const onSection = !!(section && face.plane && coplanar(section, face.plane));
      mesh.material.stencilRef = onSection ? 6 : 2;
      // Coplanar faces belong wholly to the main pass. Re-clipping them at the
      // complementary tolerance can produce floating-point triangle fragments.
      if (onSection) mesh.layers.disable(foregroundBodyLayer);
      else mesh.layers.enable(foregroundBodyLayer);
    });
  }
  sectionVisibility(frame: PlaneFrame | null): void {
    const kept = sectionVisibility(this.body, frame);
    this.faces.forEach((mesh, i) => {
      mesh.visible = kept.faces.has(this.body.faces[i].id);
    });
    if (this.visibleEdges !== kept.edges) {
      const previous = this.visibleEdges;
      if (this.edges.some(({ id }) => (previous?.has(id) ?? true) !== kept.edges.has(id)))
        this.replaceOutline(kept.edges);
      else this.visibleEdges = kept.edges;
    }
    for (const [id, item] of this.highlights) item.line.visible = !frame || kept.edges.has(id);
  }

  styleCutReferences(references?: ReadonlySet<string>): void {
    if (!references?.size) references = undefined;
    const current = this.cutReferences;
    if (
      references === current ||
      (current &&
        references?.size === current.size &&
        [...references].every((id) => current.has(id)))
    )
      return;
    this.cutReferences = references;
    this.colorOutline();
  }

  private colorOutline(): void {
    const { geometry, material, userData } = this.outline;
    const references = this.cutReferences;
    const visible = this.visibleEdges;
    const highlighted = references
      ? this.edges.filter(({ id }) => references.has(id) && (!visible || visible.has(id)))
      : [];
    userData.planeCutReferenceEdges = highlighted.map(({ id }) => id);
    const colored = highlighted.length > 0;
    if (material.vertexColors !== colored) {
      material.vertexColors = colored;
      material.color.set(colored ? "#ffffff" : outlineColor);
      material.needsUpdate = true;
    }
    if (!colored) {
      geometry.deleteAttribute("color");
      return;
    }
    const colors = new Float32Array(geometry.getAttribute("position").count * 3);
    const ordinary = new THREE.Color(outlineColor);
    const cutter = new THREE.Color("#287cbd");
    let offset = 0;
    for (const { id, points } of this.edges) {
      if (visible && !visible.has(id)) continue;
      const color = references?.has(id) ? cutter : ordinary;
      for (let i = 3; i < points.length; i += 3) {
        color.toArray(colors, offset);
        color.toArray(colors, offset + 3);
        offset += 6;
      }
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  }

  private replaceOutline(visible: ReadonlySet<string> | null): void {
    const segments: number[] = [];
    for (const { id, points } of this.edges) {
      if (visible && !visible.has(id)) continue;
      for (let i = 3; i < points.length; i += 3) segments.push(...points.slice(i - 3, i + 3));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(segments, 3));
    this.outline.geometry.dispose();
    this.outline.geometry = geometry;
    this.outline.visible = segments.length > 0;
    this.visibleEdges = visible;
    this.colorOutline();
  }

  private updateDepthBounds(): void {
    this.depthBounds.makeEmpty();
    for (const { geometry } of [...this.faces, this.outline]) {
      geometry.computeBoundingBox();
      if (geometry.boundingBox) this.depthBounds.union(geometry.boundingBox);
    }
  }
  highlight(source: BodyGeometry, selected: ReadonlySet<string>, hover?: string): void {
    const edges = featureEdges(source).filter((edge) => selected.has(edge.id) || hover === edge.id);
    for (const [id, highlight] of this.highlights) {
      const next = edges.find((edge) => edge.id === id);
      if (next && sameValues(next.points, highlight.edge.points)) continue;
      this.group.remove(highlight.line);
      disposeDrawable(highlight.line);
      this.highlights.delete(id);
    }
    for (const edge of edges) {
      let highlight = this.highlights.get(edge.id);
      if (!highlight) {
        highlight = { edge, line: edgeHighlight(edge) };
        this.highlights.set(edge.id, highlight);
        this.group.add(highlight.line);
      }
      highlight.edge = edge;
      highlight.line.material.color.set(selected.has(edge.id) ? "#1676d2" : "#e18a16");
    }
  }
  dispose(): void {
    this.counts.disposed += this.faces.length;
    this.group.traverse(disposeDrawable);
    this.group.clear();
    this.faces = [];
    this.edges = [];
    this.highlights.clear();
  }
}
