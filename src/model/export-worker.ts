import javascriptWasm from "@jitl/quickjs-wasmfile-release-sync/wasm?url";
import wasmUrl from "manifold-3d/manifold.wasm?url";
import { isBuiltinDecorator } from "../decorators/builtins.js";
import { type EnabledDefinition, JavaScriptDecorators } from "../decorators/javascript-hooks.js";
import { initializeDecoratorRuntime } from "../decorators/javascript-runtime.js";
import { decoratedMeshes, initializeMeshRuntime } from "../decorators/mesh-runtime.js";
import { nativeDecoratedMeshes } from "../decorators/native-export.js";
import { exportMesh } from "./export-mesh.js";
import { decoratedBodyIds, type ExportSnapshot, exportSnapshotMeshes } from "./export-snapshot.js";
import { ExportTiming } from "./export-timing.js";
import { type ExportFormat, encodeMeshes, exportBodies } from "./mesh-export.js";

let pending: { resolve: (output: ArrayBuffer) => void; reject: (error: Error) => void } | undefined;
function integrate(input: ArrayBuffer): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    pending = { resolve, reject };
    self.postMessage({ nativeMesh: input }, { transfer: [input] });
  });
}

self.onmessage = async (
  event: MessageEvent<{
    document: ExportSnapshot;
    linkedSources?: Map<string, EnabledDefinition[]>;
    format: ExportFormat | "step";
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
    let runtime: ReturnType<typeof initializeMeshRuntime> | undefined;
    let hooks: ReturnType<typeof initializeDecoratorRuntime> | undefined;
    const meshes = async () =>
      exportSnapshotMeshes(document, async (source, bench) => {
        if (!source.decorators?.length) return (source.bodies ?? []).map(exportMesh);
        let javascript: JavaScriptDecorators | undefined;
        if (source.decorators.some((d) => !isBuiltinDecorator(d.definition))) {
          hooks ??= initializeDecoratorRuntime(javascriptWasm);
          javascript = new JavaScriptDecorators(
            await hooks,
            bench === undefined ? event.data.sources : event.data.linkedSources?.get(bench),
          );
        }
        timing?.mark("runtimeSetup");
        if (event.data.native) return nativeDecoratedMeshes(source, integrate, javascript, timing);
        runtime ??= initializeMeshRuntime(wasmUrl);
        return decoratedMeshes(await runtime, source, javascript);
      });
    if (format === "step") {
      self.postMessage({ stepMeshes: await meshes() });
      return;
    }
    const bytes = decoratedBodyIds(document).size
      ? encodeMeshes(await meshes(), format, timing)
      : exportBodies(document.bodies ?? [], format);
    timing?.mark("finish");
    self.postMessage({ bytes, timings: timing?.milliseconds }, { transfer: [bytes.buffer] });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
