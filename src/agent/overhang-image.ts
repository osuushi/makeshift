import { Vector3 } from "three";
import type { findOverhangs } from "./overhangs.js";

type Analysis = ReturnType<typeof findOverhangs>;
const width = 560,
  height = 418,
  header = 72;
const w = width * 2,
  h = (height - 40) * 2;
const vectorLabel = (v: Vector3) =>
  `[${v
    .toArray()
    .map((n) => +n.toFixed(3))
    .join(", ")}]`;

export async function overhangImage({ surfaces, report }: Analysis) {
  const canvas = new OffscreenCanvas(width * 2, header + height * 2);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Overhang images require a canvas.");
  ctx.fillStyle = "#e1e8ee";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#142a3f";
  ctx.fillRect(0, 0, canvas.width, header);
  ctx.fillStyle = "white";
  ctx.font = "bold 24px system-ui";
  ctx.fillText("Overhangs", 24, 44);
  const up = new Vector3().fromArray(report.up);
  ctx.font = "16px system-ui";
  ctx.fillText(`Build up   ${vectorLabel(up)}`, 200, 42);
  ctx.fillStyle = "#ff673a";
  ctx.fillRect(565, 29, 14, 14);
  ctx.fillStyle = "white";
  ctx.fillText(`Below ${+report.angle.toPrecision(5)}° from plate`, 590, 42);
  ctx.textAlign = "right";
  ctx.fillText(
    `${report.regionCount} ${report.regionCount === 1 ? "region" : "regions"}   /   ${+report.areaMm2.toPrecision(5)} mm²`,
    canvas.width - 24,
    42,
  );
  ctx.textAlign = "left";

  const right = new Vector3(...(Math.abs(up.x) < 0.9 ? [1, 0, 0] : [0, 1, 0]))
    .projectOnPlane(up)
    .normalize();
  const back = new Vector3().crossVectors(up, right);
  const views = [
    { title: "Above", eye: right.clone().sub(back).addScaledVector(up, 0.85).normalize() },
    {
      title: "Below",
      eye: back.clone().addScaledVector(right, 0.65).addScaledVector(up, -0.78).normalize(),
    },
    { title: "Side", eye: back.clone().negate().addScaledVector(up, -0.15).normalize() },
    { title: "Underside", eye: up.clone().negate() },
  ];
  const layers = { front: new Layer(), rear: new Layer(), risk: new Layer() };
  const image = ctx.createImageData(w, h);
  views.forEach(({ title, eye }, index) => {
    const x = (index % 2) * width,
      y = header + Math.floor(index / 2) * height;
    ctx.fillStyle = "#f9fbfd";
    ctx.fillRect(x, y, width - 1, height - 1);
    ctx.fillStyle = "#253d52";
    ctx.font = "bold 16px system-ui";
    ctx.fillText(title, x + 22, y + 28);
    ctx.fillStyle = "#546878";
    ctx.font = "14px system-ui";
    ctx.fillText(`from ${vectorLabel(eye)}`, x + 132, y + 28);
    const horizontal = index === 3 ? right : new Vector3().crossVectors(up, eye).normalize();
    const vertical = new Vector3().crossVectors(eye, horizontal);
    image.data.fill(0);
    for (const layer of Object.values(layers)) layer.clear();
    renderPanel(image, layers, surfaces, horizontal, vertical, eye);
    // WebKit can defer drawImage until the source canvas has already been repainted.
    // Give each view its own backing surface while reusing the CPU buffers.
    const panel = new OffscreenCanvas(w, h);
    const pixels = panel.getContext("2d");
    if (!pixels) throw new Error("Overhang images require a canvas.");
    pixels.putImageData(image, 0, 0);
    ctx.drawImage(panel, x, y + 40, width, height - 40);
  });
  const blob = await canvas.convertToBlob({ type: "image/png" });
  return { bytes: await blob.arrayBuffer(), width: canvas.width, height: canvas.height };
}

// Independent depth layers keep highlights legible even inside a closed shell.
// The nearest surface shades the translucent context without triangle-order artifacts.
function renderPanel(
  image: ImageData,
  { front, rear, risk }: { front: Layer; rear: Layer; risk: Layer },
  surfaces: Analysis["surfaces"],
  right: Vector3,
  up: Vector3,
  eye: Vector3,
) {
  let left = Infinity,
    rightmost = -Infinity,
    bottom = Infinity,
    top = -Infinity;
  const projected = surfaces.map(({ mesh, flags }) => {
    const points = mesh.vertices.map((vertex) => {
      const p = new Vector3().fromArray(vertex);
      const x = right.dot(p),
        y = up.dot(p);
      left = Math.min(left, x);
      rightmost = Math.max(rightmost, x);
      bottom = Math.min(bottom, y);
      top = Math.max(top, y);
      return p.set(x, -y, eye.dot(p));
    });
    return { points, triangles: mesh.triangles, flags };
  });
  const scale = 0.88 * Math.min(w / (rightmost - left), h / (top - bottom));
  const normal = new Vector3(),
    edge = new Vector3();
  for (const { points, triangles, flags } of projected) {
    for (const p of points)
      p.set(
        (p.x - (left + rightmost) / 2) * scale + w / 2,
        (p.y + (top + bottom) / 2) * scale + h / 2,
        p.z * scale,
      );
    triangles.forEach(([ia, ib, ic], i) => {
      const a = points[ia],
        b = points[ib],
        c = points[ic];
      normal.subVectors(b, a).cross(edge.subVectors(c, a)).normalize();
      const lighting = 0.5 + 0.5 * (0.38 * normal.x + 0.68 * normal.y - 0.61 * normal.z);
      if (normal.z < 0) front.triangle(a, b, c, lighting);
      else rear.triangle(a, b, c, lighting);
      if (flags[i]) risk.triangle(a, b, c, lighting);
    });
  }
  compose(image, front, rear, risk);
}

function compose(image: ImageData, front: Layer, rear: Layer, risk: Layer) {
  for (let i = 0; i < w * h; i++) {
    if (front.depth[i] === -Infinity && risk.depth[i] === -Infinity) continue;
    const marked = risk.depth[i] !== -Infinity;
    const shade = front.outline(i) ? -0.75 : front.shade[i];
    const back = rear.outline(i) ? -0.9 : rear.shade[i];
    const blue = 0.78 * shade + 0.22 * back;
    const orange = risk.outline(i) ? -0.65 : risk.shade[i];
    const hidden = risk.depth[i] < front.depth[i] - 0.01;
    const alpha = marked ? (hidden ? 0.64 : 1) : 0;
    image.data[i * 4] = (128 + 86 * blue) * (1 - alpha) + (231 + 24 * orange) * alpha;
    image.data[i * 4 + 1] = (160 + 70 * blue) * (1 - alpha) + (55 + 60 * orange) * alpha;
    image.data[i * 4 + 2] = (185 + 56 * blue) * (1 - alpha) + (18 + 20 * orange) * alpha;
    image.data[i * 4 + 3] = 255;
  }
}

class Layer {
  depth = new Float64Array(w * h);
  shade = new Float32Array(w * h);

  clear() {
    this.depth.fill(-Infinity);
    this.shade.fill(0);
  }

  outline(i: number) {
    // Detect jumps rather than gradients so a shallow view of a flat face
    // does not darken the entire face.
    const z = this.depth[i];
    return (
      2 * z - this.depth[i - 2] - this.depth[i + 2] > 8 ||
      2 * z - this.depth[i - 2 * w] - this.depth[i + 2 * w] > 8
    );
  }

  triangle(a: Vector3, b: Vector3, c: Vector3, light: number) {
    if (a.y > b.y) [a, b] = [b, a];
    if (a.y > c.y) [a, c] = [c, a];
    if (b.y > c.y) [b, c] = [c, b];
    for (let y = Math.ceil(a.y); y < c.y; y++) {
      const p = y < b.y ? a : b,
        q = y < b.y ? b : c;
      const s = (y - a.y) / (c.y - a.y),
        t = (y - p.y) / (q.y - p.y);
      let left = a.x + s * (c.x - a.x),
        right = p.x + t * (q.x - p.x);
      let near = a.z + s * (c.z - a.z),
        far = p.z + t * (q.z - p.z);
      if (left > right) {
        [left, right] = [right, left];
        [near, far] = [far, near];
      }
      const slope = (far - near) / (right - left);
      for (let x = Math.ceil(left); x < right; x++) {
        const i = y * w + x,
          depth = near + (x - left) * slope;
        if (depth <= this.depth[i]) continue;
        this.depth[i] = depth;
        this.shade[i] = light;
      }
    }
  }
}
