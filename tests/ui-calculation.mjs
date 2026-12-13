import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { openDocument } from "./native-documents.mjs";
import { orient, project } from "./ui-blend-edit.mjs";
import { inspect, reset } from "./ui-helpers.mjs";
import { navigationPoint } from "./ui-navigation-inputs.mjs";
import { chooseTool, toolEnabled } from "./ui-tools.mjs";

const fixture = JSON.parse(await readFile("tests/fixtures/slow-face-delete.json", "utf8"));

// Check actual stacking over a held pane, then leave it under the button for cancellation.
async function overlapCancel(page, progress) {
  const title = await page.locator('[data-pane="Measurements"] .pane-title').boundingBox();
  const button = progress.getByRole("button");
  const box = await button.boundingBox();
  await page.mouse.move(title.x + 40, title.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x, box.y - 12, { steps: 4 });
  assert.ok(
    await button.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const stack = document.elementsFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return stack[0] === el && stack.some((node) => node.matches(".workspace-pane.floating"));
    }),
  );
  await page.mouse.up();
}

async function selectFace(page) {
  const face = fixture.document.bodies[0].faces.find((f) => f.id === fixture.face);
  await orient(page, face.offsetHandle.normal);
  const point = await project(page, face.offsetHandle.center);
  await page.mouse.click(point.x, point.y);
  assert.equal((await inspect(page)).modelingSelection[0]?.face, fixture.face);
}
async function navigation(page) {
  const initial = await page.evaluate(() => window.makeshiftInspect().camera);
  const { x, y } = await navigationPoint(page);
  await page.mouse.move(x, y);
  await page.mouse.wheel(40, 30);
  await page.waitForFunction(
    (target) => window.makeshiftInspect().camera.target.some((v, i) => v !== target[i]),
    initial.target,
  );
  const panned = await page.evaluate(() => window.makeshiftInspect().camera);
  // The turntable orientation helper waits for idle, but this orbit must run mid-calculation.
  await page.keyboard.down("Meta");
  await page.mouse.down();
  await page.mouse.move(x - 48, y - 36, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up("Meta");
  await page.waitForFunction(
    (position) => window.makeshiftInspect().camera.position.some((v, i) => v !== position[i]),
    panned.position,
  );
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -20);
  await page.keyboard.up("Control");
  await page.waitForFunction(
    (height) => window.makeshiftInspect().camera.height < height,
    initial.height,
  );
  const beforeDrag = await page.evaluate(() => window.makeshiftInspect().camera.target);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(x - 78, y - 56, { steps: 4 });
  await page.mouse.up({ button: "middle" });
  await page.waitForFunction(
    (target) => window.makeshiftInspect().camera.target.some((v, i) => v !== target[i]),
    beforeDrag,
  );
  assert.equal(await page.evaluate(() => window.makeshiftInspect().solving), true);
}
export async function calculationRoute(page, name) {
  await reset(page);
  await openDocument(page, {
    name: "slow-delete.makeshift",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({ format: "makeshift", version: 1, document: fixture.document }),
    ),
  });
  await inspect(page);
  await selectFace(page);
  const before = await inspect(page);
  const undo = await toolEnabled(page, "undo", "undo");
  const progress = page.locator(".calculation-progress:has(.calculation-label)");
  for (const action of ["Escape", "button"]) {
    await page.keyboard.press("Delete");
    await progress.waitFor({ state: "visible" });
    assert.match(
      await page.locator(".calculation-label").textContent(),
      /Deleting faces and edges/,
    );
    if (action === "button") await overlapCancel(page, progress);
    // Closing the tool search with Escape would cancel the calculation under test.
    assert.ok(
      await page.evaluate(
        () =>
          window.makeshiftInspect().commands.find((command) => command.id === "new")?.unavailable,
      ),
    );
    await page.evaluate(() => {
      window.calculationFrames = [];
      window.calculationFrameStart = performance.now();
      const frame = (now) => {
        window.calculationFrames.push(now - window.calculationFrameStart);
        window.calculationFrameStart = now;
        if (window.makeshiftInspect().solving) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    if (action === "button")
      await page.screenshot({ path: `.cache/sketch-review/${name}-calculation.png` });
    await navigation(page);
    await page.waitForFunction(() => window.calculationFrames.length >= 15);
    const start = performance.now();
    if (action !== "button") await page.keyboard.press("Escape");
    if (action === "button")
      await page.getByRole("button", { name: "Cancel calculation", exact: true }).click();
    const state = await inspect(page);
    assert.ok(performance.now() - start < 1500, "Cancellation remains prompt");
    assert.deepEqual(state.document, before.document);
    assert.deepEqual(state.modelingSelection, before.modelingSelection);
    assert.equal(state.preview, null);
    assert.equal(await toolEnabled(page, "undo", "undo"), undo);
    const history = await page.evaluate(() => window.makeshiftHistory());
    assert.equal(history.at(-1).outcome, "cancelled");
    assert.match(history.at(-1).error, /cancelled/);
    const gaps = await page.evaluate(() => window.calculationFrames);
    console.log(
      `${name} ${action}: ${gaps.length} animation frames, maximum gap ${Math.max(...gaps).toFixed(1)} ms`,
    );
    assert.ok(Math.max(...gaps) < 500, "No long renderer stall during kernel work");
    await progress.waitFor({ state: "hidden" });
  }
  await page.getByLabel("Measurements pane options").selectOption("right");
  // Watchdog expiry is covered with an explicit short deadline in native-calculator.test.ts.
  // This real operation can now finish before the production five-minute watchdog.
  // An ordinary successful edit still works after cancellations and a killed calculator.
  await page.getByRole("button", { name: "Select Body 1", exact: true }).click();
  await page.keyboard.press("Delete");
  assert.equal((await inspect(page)).document.bodies.length, 0);
  await chooseTool(page, "undo", "undo");
  assert.deepEqual((await inspect(page)).document, before.document);
  console.log(`${name}: captured deletion camera, cancellation, history and next edit pass`);
}
