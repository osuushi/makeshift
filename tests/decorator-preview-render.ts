import * as THREE from "three";
import {
  DecoratorPreviewCompositor,
  decoratorPreviewLayer,
  type PreviewSurface,
} from "../src/decorators/preview-compositor.js";
import { faceMaterial } from "../src/model/body-mesh.js";

export function previewRenderChecks() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true });
  renderer.setSize(64, 64);
  document.body.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("white");
  const camera = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 20);
  camera.position.z = 10;
  const light = new THREE.AmbientLight("white", 3);
  light.layers.enable(decoratorPreviewLayer);
  scene.add(light);
  const compositor = new DecoratorPreviewCompositor();
  const target = new THREE.WebGLRenderTarget(64, 64, { stencilBuffer: true });
  const support = new THREE.Mesh(
    new THREE.PlaneGeometry(3, 3),
    new THREE.MeshBasicMaterial({ color: "white" }),
  );
  support.position.z = 1;
  support.userData.decoratorFace = "support";
  scene.add(support);
  const surface = (color: string, z: number): PreviewSurface => {
    const material = compositor.previewMaterial();
    material.color.set(color);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), material);
    mesh.layers.set(decoratorPreviewLayer);
    mesh.position.z = z;
    scene.add(mesh);
    return { mesh, faces: new Set(["support"]) };
  };
  const red = surface("red", 0),
    green = surface("lime", 0.4);
  green.mesh.visible = false;
  const pixel = pixelReader(renderer, target, compositor, scene, camera);
  try {
    const revealed = pixel([red]);
    if (revealed[0] < revealed[1] + 50)
      throw new Error(`Recessed preview remains occluded: ${revealed}`);
    const faded = checkOpacity(red, pixel, revealed);
    const coincident = checkCoplanarFace(scene, red, pixel);
    const blockerBody = new THREE.Group();
    blockerBody.userData.bodyDepthBounds = new THREE.Box3(
      new THREE.Vector3(-1.5, -1.5, 0),
      new THREE.Vector3(1.5, 1.5, 2),
    );
    const blockerMaterial = faceMaterial();
    blockerMaterial.color.set("blue");
    const blocker = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), blockerMaterial);
    blocker.userData.decoratorFace = "blocker";
    blocker.position.z = 2;
    blockerBody.add(blocker);
    scene.add(blockerBody);
    const blocked = pixel([red]);
    if (blocked[2] < 220 || blocked[0] > 10 || blocked[1] > 10)
      throw new Error(`Foreground blocker lost: ${blocked}`);
    blocker.position.z = 0.5;
    const hiddenBlocker = pixel([red]);
    if (hiddenBlocker.slice(0, 3).some((v) => v < 250))
      throw new Error(`Occluder behind own support lost: ${hiddenBlocker}`);
    if (blocker.material !== blockerMaterial || !blockerMaterial.polygonOffset)
      throw new Error("Body material was not restored after depth rendering");
    blocker.visible = false;
    const results = checkLayers(renderer, camera, support, red, green, pixel);
    checkXrayLayer(scene, red, green, pixel);
    checkBatchedDepth(renderer, support, red, green, pixel);
    target.setSize(96, 80);
    renderer.setSize(96, 80);
    const resized = pixel([red], 48, 40);
    if (resized[0] < resized[1] + 50) throw new Error(`Resize lost preview: ${resized}`);
    if (renderer.getContext().getError() !== 0) throw new Error("WebGL error");
    blocker.geometry.dispose();
    blocker.material.dispose();
    return { revealed, faded, coincident, blocked, hiddenBlocker, resized, ...results };
  } finally {
    disposeMeshes(scene);
    target.dispose();
    compositor.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }
}

function pixelReader(
  renderer: THREE.WebGLRenderer,
  target: THREE.WebGLRenderTarget,
  compositor: DecoratorPreviewCompositor,
  scene: THREE.Scene,
  camera: THREE.Camera,
) {
  return (surfaces: PreviewSurface[], x = 32, y = 32) => {
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    const background = scene.background,
      clip = renderer.clippingPlanes;
    compositor.render(renderer, scene, camera, surfaces);
    if (
      renderer.getRenderTarget() !== target ||
      scene.background !== background ||
      renderer.clippingPlanes !== clip ||
      renderer.localClippingEnabled ||
      camera.layers.mask !== 1 ||
      !renderer.autoClear
    )
      throw new Error("Compositor did not restore renderer state");
    const bytes = new Uint8Array(4);
    renderer.readRenderTargetPixels(target, x, y, 1, 1, bytes);
    return [...bytes];
  };
}

function checkCoplanarFace(
  scene: THREE.Scene,
  surface: PreviewSurface,
  pixel: (surfaces: PreviewSurface[]) => number[],
) {
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(3, 3),
    new THREE.MeshBasicMaterial({
      color: "white",
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    }),
  );
  face.userData.decoratorFace = "neighbor";
  face.position.copy(surface.mesh.position);
  face.rotation.y = surface.mesh.rotation.y = 0.35;
  scene.add(face);
  try {
    surface.adjacent = new Set(["neighbor"]);
    const coincident = pixel([surface]);
    if (coincident.slice(0, 3).some((value) => value < 250))
      throw new Error(`Thread profile leaked through its adjacent coplanar face: ${coincident}`);
    face.position.z -= 0.01;
    const protruding = pixel([surface]);
    if (protruding[0] < protruding[1] + 50)
      throw new Error(`A profile in front of the adjacent face was lost: ${protruding}`);
    if (!face.material.polygonOffset) throw new Error("Face display offset was not restored");
    return coincident;
  } finally {
    surface.adjacent = undefined;
    surface.mesh.rotation.y = 0;
    scene.remove(face);
    face.geometry.dispose();
    face.material.dispose();
  }
}

function checkOpacity(
  surface: PreviewSurface,
  pixel: (surfaces: PreviewSurface[]) => number[],
  revealed: number[],
): number[] {
  surface.opacity = 0.5;
  const faded = pixel([surface]);
  if (faded[1] <= revealed[1] + 15 || faded[1] >= 250)
    throw new Error(`Preview opacity did not blend over the support: ${revealed}; ${faded}`);
  surface.opacity = 1;
  return faded;
}

function disposeMeshes(scene: THREE.Scene): void {
  scene.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.geometry.dispose();
      (object.material as THREE.Material).dispose();
    }
  });
}

function checkLayers(
  renderer: THREE.WebGLRenderer,
  camera: THREE.Camera,
  support: THREE.Mesh,
  red: PreviewSurface,
  green: PreviewSurface,
  pixel: (surfaces: PreviewSurface[], x?: number, y?: number) => number[],
) {
  support.visible = false;
  green.mesh.visible = true;
  red.mesh.visible = false;
  const single = pixel([green]);
  red.mesh.visible = true;
  const forward = pixel([red, green]),
    reverse = pixel([green, red]);
  if (String(single) !== String(forward) || String(single) !== String(reverse))
    throw new Error(
      `Preview overlap depends on order or accumulates alpha: ${single}; ${forward}; ${reverse}`,
    );
  green.mesh.visible = false;
  renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(1, 0, 0), 0)];
  const clipped = pixel([red], 20, 32),
    retained = pixel([red], 44, 32);
  if (clipped.slice(0, 3).some((v) => v < 250) || retained[0] < retained[1] + 50)
    throw new Error(`Clipping mismatch: ${clipped}; ${retained}`);
  renderer.clippingPlanes = [];
  camera.layers.set(0);
  return { single, forward, reverse, clipped, retained };
}

function checkXrayLayer(
  scene: THREE.Scene,
  red: PreviewSurface,
  green: PreviewSurface,
  pixel: (surfaces: PreviewSurface[]) => number[],
): void {
  red.mesh.userData.body = "xray";
  green.mesh.userData.body = "normal";
  red.mesh.position.z = 0.8;
  green.mesh.visible = red.mesh.visible = true;
  scene.userData.xrayHiddenBodies = new Set(["xray"]);
  try {
    const revealed = pixel([red, green]);
    if (revealed[1] < revealed[0] + 50)
      throw new Error(`X-ray decorator leaked into the revealed layer: ${revealed}`);
    if (!red.mesh.visible || !green.mesh.visible)
      throw new Error("Decorator visibility was not restored");
  } finally {
    delete scene.userData.xrayHiddenBodies;
    green.mesh.visible = false;
  }
}

function checkBatchedDepth(
  renderer: THREE.WebGLRenderer,
  support: THREE.Mesh,
  red: PreviewSurface,
  green: PreviewSurface,
  pixel: (surfaces: PreviewSurface[], x?: number, y?: number) => number[],
): void {
  const render = renderer.render;
  let depthPasses = 0;
  renderer.render = (scene, camera) => {
    if (renderer.getRenderTarget()?.depthTexture?.format === THREE.DepthStencilFormat)
      depthPasses++;
    render.call(renderer, scene, camera);
  };
  const greenFaces = green.faces;
  support.visible = green.mesh.visible = true;
  support.position.x = red.mesh.position.x = -1;
  green.mesh.position.x = 1;
  for (const object of [support, red.mesh, green.mesh]) object.scale.set(1 / 3, 1 / 3, 1);
  green.faces = new Set();
  red.clipPlanes = [new THREE.Plane(new THREE.Vector3(1, 0, 0), 1)];
  green.clipPlanes = [new THREE.Plane(new THREE.Vector3(-1, 0, 0), 1)];
  try {
    const left = pixel([red, green], 20);
    if (depthPasses !== 1 || left[0] < left[1] + 50)
      throw new Error(`Separated previews should share one depth pass: ${depthPasses}; ${left}`);
    const right = pixel([red, green], 44);
    if (right[1] < right[0] + 50) throw new Error(`Second preview lost its clip plane: ${right}`);
    for (const x of [12, 52])
      if (
        pixel([red, green], x)
          .slice(0, 3)
          .some((value) => value < 250)
      )
        throw new Error(`A batched preview ignored its own clip plane at pixel ${x}`);

    // Still separate previews, but removing the left preview's support would
    // incorrectly expose the right preview if both used the same depth pass.
    support.position.x = 0;
    support.scale.x = 1;
    depthPasses = 0;
    const blocked = pixel([red, green], 44);
    if (depthPasses !== 2 || blocked.slice(0, 3).some((value) => value < 250))
      throw new Error(`Another preview's support must still occlude: ${depthPasses}; ${blocked}`);

    red.mesh.position.x = -5;
    green.mesh.position.x = 5;
    depthPasses = 0;
    pixel([red, green]);
    if (depthPasses) throw new Error("Offscreen previews should skip depth passes");
  } finally {
    renderer.render = render;
    support.visible = green.mesh.visible = false;
    for (const object of [support, red.mesh, green.mesh]) {
      object.position.x = 0;
      object.scale.set(1, 1, 1);
    }
    green.faces = greenFaces;
    red.clipPlanes = green.clipPlanes = undefined;
  }
}
