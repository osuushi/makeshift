import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { DecoratorCameraPreview } from "../src/decorators/preview-camera.js";
import type { SketchEditor } from "../src/sketch/editor.js";

test("slow camera motion tints the supporting faces until the final detailed redraw", (t) => {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const scene = new THREE.Scene();
  const support = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial());
  const neighbor = support.clone();
  neighbor.material = support.material.clone();
  support.userData.decoratorFace = "body/thread";
  neighbor.userData.decoratorFace = "body/neighbor";
  scene.add(support, neighbor);
  const world = {
    scene,
    target: new THREE.Vector3(),
    camera: new THREE.OrthographicCamera(),
    height: 80,
    present: () => preview.render(draw, 0),
  };
  const editor = {
    world,
    display: {
      decorators: [{ definition: "freac.threads", faces: [{ body: "body", face: "thread" }] }],
    },
    visibility: { visible: () => true },
    bodiesVisible: true,
  } as unknown as SketchEditor;
  const preview = new DecoratorCameraPreview(editor);
  const frames: boolean[] = [];
  const draw = () => {
    frames.push(preview.tinting);
    assert.equal(support.material.color.getHex() !== 0xffffff, preview.tinting);
    assert.equal(neighbor.material.color.getHex(), 0xffffff);
  };

  preview.render(draw, 0);
  world.target.x++;
  preview.render(draw, 0);
  assert.deepEqual(frames, [false, false], "Fast camera motion keeps detail");

  now = 10;
  world.target.x++;
  preview.render(draw, 40);
  assert.equal(support.material.color.getHex(), 0xffffff);
  now = 110;
  t.mock.timers.tick(100);
  world.camera.rotateY(0.2);
  preview.render(draw, 0);
  now = 170;
  t.mock.timers.tick(60);
  assert.deepEqual(frames, [false, false, true, true], "Continued motion retains the tint");
  now = 271;
  t.mock.timers.tick(101);
  assert.deepEqual(
    frames,
    [false, false, true, true, false],
    "The timer restores detail without input",
  );
  preview.render(() => {
    draw();
    now += 40;
  }, 0);
  assert.equal(frames.at(-1), false, "A slow stationary frame still draws detail");
  world.height = 90;
  preview.render(draw, 0);
  assert.equal(frames.at(-1), true, "Slow CPU submission also reduces detail during zoom");
  preview.cancelSettle();
});
