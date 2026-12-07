import assert from "node:assert/strict";
import { inspect, settled } from "./ui-helpers.mjs";

export async function checkAgentVisibility(page, query, sketch, body) {
  const before = (await inspect(page)).document;
  await query("visibility", `show ${sketch} ${body}`);
  await query("select", `${sketch} ${body}`);
  assert.deepEqual(await query("visibility", `hide ${body}`), {
    entities: [{ id: body, visible: false }],
  });
  assert.deepEqual((await query("context")).context.selection, [{ kind: "sketch", sketch }]);
  await page.getByRole("button", { name: "Show Body 1", exact: true }).click();
  await assert.rejects(
    () => query("visibility", `hide ${body} missing-id`),
    /Unknown sketch or body/,
  );
  assert.equal((await query("inspect")).bodies[0].visible, true);
  await page.getByRole("button", { name: "Select Sketch 1", exact: true }).click();
  await page.keyboard.press("Enter");
  await settled(page);
  assert.equal((await query("context")).context.activeSketch, sketch);
  assert.deepEqual(await query("visibility", `hide ${sketch} ${body}`), {
    entities: [
      { id: sketch, visible: false },
      { id: body, visible: false },
    ],
  });
  assert.equal((await query("context")).context.mode, "modeling");
  await page.getByRole("button", { name: "Show Sketch 1", exact: true }).waitFor();
  await page.getByRole("button", { name: "Show Body 1", exact: true }).waitFor();
  assert.deepEqual((await inspect(page)).document, before);
  await query("visibility", `show ${sketch} ${body}`);
  const shown = await query("inspect");
  assert.equal(shown.sketches[0].visible, true);
  assert.equal(shown.bodies[0].visible, true);
  console.log("PASS actual CLI sketch/body visibility, atomic validation and active sketch exit");
}
