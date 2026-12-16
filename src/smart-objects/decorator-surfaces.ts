import * as THREE from "three";
import type { PreviewSurface } from "../decorators/preview-compositor.js";
import type { SketchEditor } from "../sketch/editor.js";
import type { PreviewPlacements } from "./decorator-preview.js";
import type { SceneItem } from "./scene-items.js";

function place(surface: PreviewSurface, item: SceneItem, group: THREE.Group) {
  const matrix = new THREE.Matrix4().set(...item.transform, 0, 0, 0, 1);
  function copy(original: THREE.Mesh) {
    const mesh = original.clone(false);
    mesh.raycast = () => {};
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(matrix);
    group.add(mesh);
    mesh.updateMatrixWorld(true);
    return mesh;
  }
  const keys = (faces: ReadonlySet<string>) =>
    new Set([...faces].map((key) => `${item.key}/${key}`));
  return {
    mesh: copy(surface.mesh),
    occluder: surface.occluder && copy(surface.occluder),
    clipPlanes: surface.clipPlanes?.map((plane) => plane.clone().applyMatrix4(matrix)),
    faces: keys(surface.faces),
    adjacent: surface.adjacent && keys(surface.adjacent),
    opacity: item.root === null ? 0.25 : 1,
    displayOpacity: surface.displayOpacity,
  };
}

/** Placed meshes borrow the template's geometry, material and textures. */
export class LinkedSurfaces {
  private copies = new Map<THREE.Mesh, PreviewSurface[]>();
  placements: PreviewPlacements = new Map();
  constructor(
    private group: THREE.Group,
    private editor: SketchEditor,
  ) {}

  visible = (body: string) => {
    const items = this.placements.get(body);
    return items
      ? items.some((item) => item.root === null || this.editor.visibility.visible(item.root))
      : this.editor.visibility.visible(body);
  };

  expand(templates: PreviewSurface[]): PreviewSurface[] {
    if (!this.placements.size) return templates;
    const result: PreviewSurface[] = [];
    for (const surface of templates) {
      const items = this.placements.get(surface.mesh.userData.body);
      if (!items) {
        result.push(surface);
        continue;
      }
      let copies = this.copies.get(surface.mesh);
      if (!copies) {
        copies = items.map((item) => place(surface, item, this.group));
        this.copies.set(surface.mesh, copies);
      }
      for (const [i, copy] of copies.entries()) {
        const root = items[i].root;
        copy.mesh.visible =
          surface.mesh.visible && (root === null || this.editor.visibility.visible(root));
        copy.displayOpacity = surface.displayOpacity;
        result.push(copy);
      }
      surface.mesh.visible = false;
    }
    return result;
  }

  clear() {
    for (const copies of this.copies.values())
      for (const copy of copies) {
        copy.mesh.removeFromParent();
        copy.occluder?.removeFromParent();
      }
    this.copies.clear();
  }
}
