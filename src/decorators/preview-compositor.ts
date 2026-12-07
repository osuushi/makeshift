import * as THREE from "three";
import { faceDepthMaterial } from "../model/body-mesh.js";
import { stableClipping } from "../sketch/stable-clipping.js";
import { type PreviewBatch, previewBatches } from "./preview-batches.js";

export const decoratorPreviewLayer = 2;
export interface PreviewSurface {
  mesh: THREE.Mesh;
  occluder?: THREE.Mesh;
  faces: ReadonlySet<string>;
  adjacent?: ReadonlySet<string>;
  opacity?: number;
  displayOpacity?: number;
  clipPlanes?: readonly THREE.Plane[];
}
export const previewFaceKey = (body: string, face: string) => `${body}/${face}`;

/** Ignore only a preview's own supports; resolve all opaque previews before blending once. */
export class DecoratorPreviewCompositor {
  private readonly size = new THREE.Vector2();
  private readonly depth = new THREE.DepthTexture(1, 1, THREE.UnsignedInt248Type);
  private readonly occlusion = new THREE.WebGLRenderTarget(1, 1, {
    depthTexture: this.depth,
    stencilBuffer: true,
  });
  private readonly adjoining = new THREE.WebGLRenderTarget(1, 1, {
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
  });
  private readonly previews = new THREE.WebGLRenderTarget(1, 1, { samples: 4 });
  private readonly bodyDepth = faceDepthMaterial(2);
  private readonly coplanarBodyDepth = faceDepthMaterial(6);
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material = new THREE.MeshBasicMaterial({
    map: this.previews.texture,
    transparent: true,
    opacity: 1,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);

  constructor() {
    this.scene.add(this.quad);
    this.depth.format = THREE.DepthStencilFormat;
  }

  previewMaterial(): THREE.MeshStandardMaterial {
    const material = stableClipping(
      new THREE.MeshStandardMaterial({
        color: "#258c96",
        roughness: 0.6,
        metalness: 0.08,
        side: THREE.DoubleSide,
        transparent: true,
        blending: THREE.NoBlending,
      }),
    );
    const clip = material.onBeforeCompile;
    const endPlanes = { value: 0 };
    material.userData.decoratorEndPlanes = endPlanes;
    material.onBeforeCompile = (shader, renderer) => {
      clip.call(material, shader, renderer);
      shader.uniforms.decoratorEndPlanes = endPlanes;
      shader.uniforms.decoratorOcclusion = { value: this.occlusion.depthTexture };
      shader.uniforms.decoratorAdjoining = { value: this.adjoining.depthTexture };
      shader.uniforms.decoratorResolution = { value: this.size };
      shader.fragmentShader = `uniform int decoratorEndPlanes;
uniform sampler2D decoratorOcclusion;
uniform sampler2D decoratorAdjoining;
uniform vec2 decoratorResolution;\n${shader.fragmentShader}`.replace(
        "#include <alphatest_fragment>",
        `#include <alphatest_fragment>
float adjacentDepth = texture2D(decoratorAdjoining, gl_FragCoord.xy / decoratorResolution).r;
if (adjacentDepth < 1.0 && abs(gl_FragCoord.z - adjacentDepth) <= 2.0 / 16777215.0) discard;
if (gl_FragCoord.z > texture2D(decoratorOcclusion, gl_FragCoord.xy / decoratorResolution).r + 0.0000001) discard;`,
      );
      // Reserve half a pixel at end planes so MSAA coverage cannot color the rim.
      shader.fragmentShader = shader.fragmentShader.replaceAll(
        "vClipDistance[ i ] > 0.0",
        "vClipDistance[ i ] > (UNROLLED_LOOP_INDEX >= NUM_CLIPPING_PLANES - decoratorEndPlanes ? -0.5 * fwidth(vClipDistance[ i ]) : 0.0)",
      );
    };
    material.customProgramCacheKey = () => "decorator-occlusion-stable-clip";
    return material;
  }

  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    surfaces: readonly PreviewSurface[],
    occludeSections?: () => void,
  ): void {
    const hidden: ReadonlySet<string> | undefined = scene.userData.xrayHiddenBodies;
    const shown = surfaces.filter(({ mesh }) => mesh.visible);
    const visible = shown.filter(({ mesh }) => !hidden?.has(mesh.userData.body));
    if (!visible.length) return;
    renderer.getDrawingBufferSize(this.size);
    const { batches, offsets, depthFaces } = previewBatches(visible, scene, camera, this.size);
    if (!batches.length) return;
    this.occlusion.setSize(this.size.x, this.size.y);
    this.adjoining.setSize(this.size.x, this.size.y);
    this.previews.setSize(this.size.x, this.size.y);
    const background = scene.background,
      layers = camera.layers.mask;
    const target = renderer.getRenderTarget(),
      autoClear = renderer.autoClear;
    const clipping = renderer.clippingPlanes;
    const color = renderer.getClearColor(new THREE.Color()),
      alpha = renderer.getClearAlpha();
    try {
      scene.background = null;
      renderer.setClearColor(0, 0);
      renderer.setRenderTarget(this.previews);
      renderer.clear();
      for (const { mesh } of shown) mesh.visible = false;
      for (const batch of batches) {
        this.renderDepth(renderer, scene, camera, batch, offsets, depthFaces);
        // Caps use the complete closed shell, including the supports excluded above.
        occludeSections?.();
        this.renderBatch(renderer, scene, camera, batch.previews);
      }
      renderer.setRenderTarget(target);
      renderer.clippingPlanes = [];
      renderer.autoClear = false;
      renderer.render(this.scene, this.camera);
    } finally {
      for (const { mesh } of shown) mesh.visible = true;
      scene.background = background;
      camera.layers.mask = layers;
      renderer.clippingPlanes = clipping;
      renderer.autoClear = autoClear;
      renderer.setRenderTarget(target);
      renderer.setClearColor(color, alpha);
    }
  }

  private renderDepth(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    batch: PreviewBatch,
    offsets: ReadonlySet<THREE.Material>,
    depthFaces: ReadonlyMap<THREE.Mesh, THREE.MeshStandardMaterial>,
  ): void {
    const hidden = new Set(batch.previews.flatMap(({ supports }) => supports));
    const neighbors = new Set(batch.previews.flatMap((entry) => entry.neighbors));
    const occluders = batch.previews.flatMap(({ surface }) =>
      surface.occluder ? [surface.occluder] : [],
    );
    try {
      for (const [mesh, material] of depthFaces)
        mesh.material = material.stencilRef === 6 ? this.coplanarBodyDepth : this.bodyDepth;
      for (const material of offsets) material.polygonOffset = false;
      this.renderNeighbors(renderer, scene, camera, neighbors);
      for (const object of hidden) object.visible = false;
      for (const body of batch.distantBodies) body.visible = false;
      for (const object of occluders) object.visible = true;
      // Preserve display offsets for edge lines, but use actual solid depth for occlusion.
      renderer.setRenderTarget(this.occlusion);
      renderer.autoClear = true;
      renderer.render(scene, camera);
    } finally {
      for (const object of occluders) object.visible = false;
      for (const body of batch.distantBodies) body.visible = true;
      for (const object of hidden) object.visible = true;
      for (const material of offsets) material.polygonOffset = true;
      for (const [mesh, material] of depthFaces) mesh.material = material;
    }
  }

  private renderNeighbors(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    neighbors: ReadonlySet<THREE.Object3D>,
  ): void {
    renderer.setRenderTarget(this.adjoining);
    renderer.autoClear = true;
    if (!neighbors.size) {
      renderer.clear();
      return;
    }
    // Only a depth tie gives the original adjoining face priority. Boolean
    // previews can legitimately expose geometry behind their own supports.
    const layers = camera.layers.mask;
    const masks = new Map([...neighbors].map((object) => [object, object.layers.mask]));
    try {
      camera.layers.set(30);
      for (const object of neighbors) object.layers.enable(30);
      renderer.render(scene, camera);
    } finally {
      for (const [object, mask] of masks) object.layers.mask = mask;
      camera.layers.mask = layers;
    }
  }

  private renderBatch(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    previews: PreviewBatch["previews"],
  ): void {
    const layers = camera.layers.mask;
    const localClipping = renderer.localClippingEnabled;
    try {
      for (const { surface } of previews) {
        const material = surface.mesh.material as THREE.Material;
        material.opacity = (surface.opacity ?? 1) * (surface.displayOpacity ?? 0.78);
        material.clippingPlanes = surface.clipPlanes?.slice() ?? null;
        material.userData.decoratorEndPlanes.value = surface.clipPlanes?.length ?? 0;
        surface.mesh.visible = true;
      }
      camera.layers.set(decoratorPreviewLayer);
      renderer.localClippingEnabled = true;
      renderer.setRenderTarget(this.previews);
      renderer.autoClear = false;
      renderer.render(scene, camera);
    } finally {
      for (const { surface } of previews) {
        surface.mesh.visible = false;
        (surface.mesh.material as THREE.Material).clippingPlanes = null;
      }
      camera.layers.mask = layers;
      renderer.localClippingEnabled = localClipping;
    }
  }

  dispose(): void {
    this.adjoining.dispose();
    this.occlusion.dispose();
    this.previews.dispose();
    this.bodyDepth.dispose();
    this.coplanarBodyDepth.dispose();
    this.material.dispose();
    this.quad.geometry.dispose();
  }
}
