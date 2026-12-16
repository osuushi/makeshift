import javascriptWasm from "@jitl/quickjs-wasmfile-release-sync/wasm?url";
import wasmUrl from "manifold-3d/manifold.wasm?url";
import { overhangImage } from "../agent/overhang-image.js";
import { findOverhangs, type OverhangOptions } from "../agent/overhangs.js";
import { isBuiltinDecorator } from "../decorators/builtins.js";
import { type EnabledDefinition, JavaScriptDecorators } from "../decorators/javascript-hooks.js";
import { initializeDecoratorRuntime } from "../decorators/javascript-runtime.js";
import { decoratedMeshes, initializeMeshRuntime } from "../decorators/mesh-runtime.js";
import { nativeDecoratedMeshes } from "../decorators/native-export.js";
import type { SketchDocument } from "../sketch/document.js";
import { exportMesh } from "./export-mesh.js";
import { ExportTiming } from "./export-timing.js";
import { type ExportFormat, encodeMeshes } from "./mesh-export.js";

let pending: { resolve: (output: ArrayBuffer) => void; reject: (error: Error) => void } | undefined;
function integrate(input: ArrayBuffer): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    pending = { resolve, reject };
    self.postMessage({ nativeMesh: input }, { transfer: [input] });
  });
}

self.onmessage = async (
  event: MessageEvent<{
    document: SketchDocument;
    format: ExportFormat | "step" | "overhangs";
    options?: OverhangOptions;
    labels?: string[];
    sources?: EnabledDefinition[];
    native?: boolean;
    profile?: boolean;
    nativeResult?: ArrayBuffer;
    nativeError?: string;
  }>,
) => {
  if (event.data.nativeResult || event.data.nativeError) {
    const reply = pending;
    pending = undefined;
    if (event.data.nativeResult) reply?.resolve(event.data.nativeResult);
    else reply?.reject(new Error(event.data.nativeError));
    return;
  }
  try {
    const timing = event.data.profile ? new ExportTiming() : undefined;
    const { document, format } = event.data;
    const javascript = document.decorators?.some((d) => !isBuiltinDecorator(d.definition))
      ? new JavaScriptDecorators(
          await initializeDecoratorRuntime(javascriptWasm),
          event.data.sources,
        )
      : undefined;
    timing?.mark("runtimeSetup");
    const meshes = document.decorators?.length
      ? event.data.native
        ? await nativeDecoratedMeshes(document, integrate, javascript, timing)
        : decoratedMeshes(await initializeMeshRuntime(wasmUrl), document, javascript)
      : (document.bodies ?? []).map(exportMesh);
    if (format === "step") {
      self.postMessage({ stepMeshes: meshes });
      return;
    }
    if (format === "overhangs") {
      const { labels, options } = event.data;
      if (!labels || !options) throw new Error("Missing overhang options.");
      const analysis = findOverhangs(meshes, labels, options);
      const image = await overhangImage(analysis);
      self.postMessage({ report: analysis.report, ...image }, { transfer: [image.bytes] });
      return;
    }
    const bytes = encodeMeshes(meshes, format, timing);
    timing?.mark("finish");
    self.postMessage({ bytes, timings: timing?.milliseconds }, { transfer: [bytes.buffer] });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
