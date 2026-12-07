import assert from "node:assert/strict";
import { nameDrawing } from "./browser-library-helpers.mjs";
import { inspect, settled } from "./ui-helpers.mjs";
import { chooseTool } from "./ui-tools.mjs";

// Supply only the harness registration boundary. The static app, WASM calculators,
// isolated script VM, archive codec and editor controls run normally.
export async function webSiteTools(browser, url) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
  try {
    await page.addInitScript(() => {
      const registered = new Map();
      Object.defineProperty(document, "modelContext", {
        value: {
          registerTool(tool, { signal }) {
            registered.set(tool.name, tool);
            signal.addEventListener("abort", () => registered.delete(tool.name));
          },
        },
      });
      window.callSiteTool = (name, args) => registered.get(name).execute(args);
    });
    await page.goto(url);
    await settled(page);
    const call = (name, args) =>
      page.evaluate(([name, args]) => window.callSiteTool(name, args), [name, args]);
    const fs = (op, args = {}) => call("makeshift_workspace", { op, ...args });
    const cad = (action, args = {}) => call("makeshift_run", { action, ...args });
    const tab = page.getByRole("button", { name: "Agent", exact: true });
    await tab.click();
    await page.getByText("Makeshift’s tools are registered in this tab.").waitFor();
    await tab.click();
    await fs("write", { path: "scratch", data: "temporary" });
    await fs("rm", { path: "scratch" });
    await chooseTool(page, "new document", "new");
    assert.equal(await page.getByRole("dialog", { name: "Unsaved changes" }).count(), 0);
    await settled(page);
    const source = `const s=await makeshift.createSketch({plane:"XY",curves:[{kind:"circle",center:{x:0,y:0},radius:3}]}); return (await makeshift.extrude({sources:s.profiles,mode:"new",distance:10})).bodies[0].volume;`;
    const path = "models/pin.js";
    assert.deepEqual(await fs("write", { path, data: source }), { ok: true });
    assert.deepEqual(await fs("ls"), [{ name: "models", type: "directory" }]);
    assert.deepEqual(await fs("write", { path: "binary/logo", data: "AP8=", encoding: "base64" }), {
      ok: true,
    });
    await fs("append", { path: "binary/logo", data: "AQ==", encoding: "base64" });
    await fs("cp", { path: "binary/logo", to: "binary/copy" });
    await fs("mv", { path: "binary/copy", to: "moved" });
    assert.equal(await fs("cat", { path: "moved", encoding: "base64" }), "AP8B");
    await fs("rm", { path: "moved" });
    assert.match((await fs("cat", { path: "moved" })).error, /exist/);
    assert.match((await fs("cat", { path: "../model.json" })).error, /path/);
    assert.match(await cad("types"), /interface MakeshiftScript/);
    const run = await cad("run", { path });
    assert.equal(run.changed, true, JSON.stringify(run));
    assert.ok(Math.abs(run.result - Math.PI * 90) < 0.001);
    assert.equal((await inspect(page)).document.bodies.length, 1);
    const newBench = await checkWebBenches(page, cad, call);
    await checkVisibility(page, cad, (action, ids) =>
      call("makeshift_visibility", { action, ids }),
    );
    await chooseTool(page, "undo", "undo");
    assert.equal((await inspect(page)).document.sketches.length, 0);
    await webSmartObjects(page, cad, call);
    assert.equal(await fs("cat", { path }), source);
    await chooseTool(page, "new document", "new");
    await page
      .getByRole("dialog", { name: "Unsaved changes" })
      .getByRole("button", { name: "Cancel", exact: true })
      .click();
    assert.equal(await fs("cat", { path }), source);
    const failure = await cad("run", {
      source:
        'await makeshift.createSketch({plane:"XY",curves:[{kind:"circle",center:{x:0,y:0},radius:1}]}); throw Error("rollback")',
    });
    assert.match(failure.error, /rollback/);
    assert.equal((await cad("inspect")).sketches.length, 0);
    const running = cad("run", { source: "while(true){}" });
    const cancel = page.getByRole("button", { name: "Cancel script" });
    await cancel.waitFor();
    assert.match((await call("makeshift_bench", { action: "create" })).error, /current operation/);
    await cancel.click();
    assert.match((await running).error, /cancel/i);
    await reopenWorkspace(page, fs, path, source);
    const reopenedBench = await call("makeshift_bench", { action: "inspect", bench: newBench });
    assert.ok(Math.abs(reopenedBench.sketches[0].profiles[0].area - Math.PI * 16) < 0.001);
  } finally {
    await page.close();
  }
}

async function checkWebBenches(page, cad, call) {
  const bench = (action, args = {}) => call("makeshift_bench", { action, ...args });
  const original = (await bench("list")).activeBench;
  const created = await bench("create");
  const secondTab = page.getByRole("tab", { name: "Bench 2", selected: true });
  await secondTab.waitFor();
  await settled(page);
  const listed = await bench("list");
  assert.deepEqual(listed, created);
  const second = listed.activeBench;
  assert.deepEqual(listed.benches, [
    { id: original, name: "Bench 1" },
    { id: second, name: "Bench 2" },
  ]);
  assert.equal(listed.editingBench, second);
  assert.deepEqual((await cad("inspect")).bodies, []);
  const overview = await bench("inspect", { bench: original });
  const body = overview.bodies[0];
  assert.ok(Math.abs(body.volume - Math.PI * 90) < 0.001);
  assert.equal("visible" in body, false);
  assert.deepEqual((await bench("inspect", { bench: original, id: body.id })).geometry, body);
  assert.match(
    (await bench("inspect", { bench: second, id: body.id })).error,
    /Unknown geometry ID/,
  );
  assert.match((await bench("open", { bench: "missing" })).error, /Unknown bench ID/);
  assert.equal(await secondTab.count(), 1);
  const run = await cad("run", {
    source:
      'return await makeshift.createSketch({plane:"XY",curves:[{kind:"circle",center:{x:0,y:0},radius:4}]});',
  });
  assert.equal(run.changed, true, JSON.stringify(run));
  assert.equal((await bench("open", { bench: original })).editingBench, original);
  await page.getByRole("tab", { name: "Bench 1", selected: true }).waitFor();
  assert.equal((await cad("inspect")).bodies[0].id, body.id);
  return second;
}

async function checkVisibility(page, cad, visibility) {
  const { sketches, bodies } = await cad("inspect");
  const ids = [sketches[0].id, bodies[0].id];
  const expected = (visible) => ({ entities: ids.map((id) => ({ id, visible })) });
  assert.deepEqual(await visibility("show", ids), expected(true));
  assert.match((await visibility("hide", [...ids, "missing-id"])).error, /Unknown sketch or body/);
  await page.getByRole("button", { name: "Hide Sketch 1", exact: true }).waitFor();
  await page.getByRole("button", { name: "Hide Body 1", exact: true }).waitFor();
  assert.deepEqual(await visibility("hide", ids), expected(false));
  const hidden = await cad("inspect");
  assert.equal(hidden.sketches[0].visible, false);
  assert.equal(hidden.bodies[0].visible, false);
  await page.getByRole("button", { name: "Show Sketch 1", exact: true }).waitFor();
  await page.getByRole("button", { name: "Show Body 1", exact: true }).waitFor();
  assert.deepEqual(await visibility("show", ids), expected(true));
}

async function webSmartObjects(page, cad, call) {
  const bench = (action, args = {}) => call("makeshift_bench", { action, ...args });
  const { activeBench } = await bench("list");
  const run = await cad("run", {
    source: `
      const sketch = await makeshift.createSketch({
        plane:"XY", curves:[{kind:"circle", center:{x:4,y:0}, radius:2}],
      });
      const {source,instance} = await makeshift.createSmartObject({
        name:"Link source", selection:{sketches:[sketch.sketch]},
      });
      const [copy] = await makeshift.placeSmartObject({source:source.id});
      return (await makeshift.replaceSmartObjects({
        source:source.id, groups:[{instances:[instance.id,copy.id]}],
      }))[0];
    `,
  });
  assert.equal(run.changed, true, JSON.stringify(run));
  assert.equal(run.result.transform[3], 4);
  const view = await cad("inspect");
  assert.deepEqual(
    view.smartObjects.map(({ id }) => id),
    [run.result.id],
  );
  assert.deepEqual(await cad("inspect", { id: run.result.id }), {
    kind: "smart-object",
    ...run.result,
  });
  const scoped = await bench("inspect", { bench: activeBench });
  assert.deepEqual(scoped.smartObjects, [{ kind: "smart-object", ...run.result }]);
  const listed = await bench("list");
  assert.equal(listed.activeBench, activeBench);
  assert.ok(listed.benches.some(({ id }) => id === run.result.source));
  const source = await bench("inspect", { bench: run.result.source });
  assert.equal(source.sketches.length, 1);
  assert.equal((await bench("list")).activeBench, activeBench);
  await chooseTool(page, "undo", "undo");
  assert.deepEqual((await cad("inspect")).smartObjects, []);
  const read = await cad("run", { source: "return await makeshift.smartObjects()" });
  assert.equal(read.changed, false);
  assert.ok(read.result.sources.some(({ id }) => id === run.result.source));
}

async function reopenWorkspace(page, fs, path, source) {
  await chooseTool(page, "save document", "save");
  await Promise.all([
    nameDrawing(page, "Workspace test"),
    page.getByRole("button", { name: "Save unsigned", exact: true }).click(),
  ]);
  await settled(page);
  await chooseTool(page, "new document", "new");
  assert.deepEqual(await fs("ls"), []);
  await chooseTool(page, "open document", "open");
  await page.getByRole("button", { name: /Workspace test/ }).click();
  await settled(page);
  const declined = fs("cat", { path });
  await page.getByRole("dialog").getByRole("button", { name: "Cancel", exact: true }).click();
  assert.match((await declined).error, /declined/);
  const reading = fs("cat", { path });
  await page.getByRole("button", { name: "Trust this version", exact: true }).click();
  assert.equal(await reading, source);
}
