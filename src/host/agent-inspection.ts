import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { BrowserWindow } from "electron";
import { benchInventory, inspectBench } from "../agent/bench-inspection.js";
import { queryFaces } from "../agent/face-query.js";
import {
  findInspectionTarget,
  inspectionOverview,
  measurable,
  targetGeometry,
} from "../agent/inspection-geometry.js";
import type { AgentBenchEdit, InspectionRequest } from "../agent/inspection-protocol.js";
import type { DocumentOwner } from "../backend/document-owner.js";
import { readInspectionView } from "./inspection-view.js";

export async function inspectDrawing(
  owner: DocumentOwner,
  window: BrowserWindow,
  { command, entity, bench }: InspectionRequest,
  directory: string,
  isCurrent: () => boolean,
): Promise<unknown> {
  if (!isCurrent()) throw new Error("The drawing connection changed during inspection.");
  if (command === "bench" || command === "new-bench") {
    const benchEdit: AgentBenchEdit | undefined =
      command === "new-bench"
        ? { action: "create" }
        : entity === undefined
          ? undefined
          : { action: "switch", id: entity };
    if (benchEdit) {
      await readInspectionView(window, { benchEdit });
      if (!isCurrent())
        throw new Error("The drawing connection changed during the bench operation.");
    }
    return benchInventory(owner.drawing, owner.view.editingBench);
  }
  if (command === "inspect" && bench !== undefined)
    return inspectBench(owner.drawing, bench, entity);
  if (command === "select" && entity === undefined) throw new Error("Missing selection arguments.");
  if (command === "visibility" && entity === undefined)
    throw new Error("Missing visibility arguments.");
  if (command === "find-overhangs" && !entity) throw new Error("Missing overhang arguments.");
  const view = await readInspectionView(window, {
    overhangs: command === "find-overhangs" ? entity : undefined,
    render: command === "render",
    selection: command === "select" ? entity : undefined,
    settings: command === "settings" ? entity : undefined,
    visibility: command === "visibility" ? entity : undefined,
  });
  const document = owner.view.data;
  const check = () => {
    if (!isCurrent() || owner.view.data !== document || owner.view.candidate)
      throw new Error("The drawing changed during inspection. Run the command again.");
  };
  check();
  if (command === "visibility") return view.visibility;
  const { image, ...context } = view;
  if (command === "settings") return view.preferences;
  if (command === "faces") return { units: "mm", faces: queryFaces(document, view) };
  if (command === "context" || command === "select") return { units: "mm", context };
  if (command === "render" || command === "find-overhangs") {
    if (!image?.data.startsWith("data:image/png;base64,") || image.data.length > 24 * 1024 * 1024)
      throw new Error("Invalid viewport image.");
    const prefix = command === "render" ? "viewport" : "overhangs";
    const path = join(directory, `${prefix}-${randomUUID()}.png`);
    await writeFile(
      path,
      Buffer.from(image.data.slice("data:image/png;base64,".length), "base64"),
      { flag: "wx", mode: 0o600 },
    );
    check();
    if (command === "find-overhangs") {
      if (!view.overhangs) throw new Error("Missing overhang report.");
      return { units: "mm", path, width: image.width, height: image.height, ...view.overhangs };
    }
    return {
      units: "mm",
      path,
      width: image.width,
      height: image.height,
      ...context,
      note: "Current geometry viewport, including selection highlights and visual clipping. HTML controls/labels excluded. Not an exact section.",
    };
  }
  if (command === "inspect" && !entity) return { ...inspectionOverview(document, view), context };
  const targets = entity ? [findInspectionTarget(document, entity)] : view.selection;
  const geometry = targets.map((target) => ({
    target,
    geometry: targetGeometry(document, target),
  }));
  const measurementTargets = measurable(targets);
  let measurement = null,
    measurementError: string | undefined;
  if (measurementTargets.length) {
    const reply = await owner.call({ kind: "measure", targets: measurementTargets });
    measurement = reply.measurement ?? null;
    measurementError = reply.error;
    check();
  }
  return { units: "mm", context, targets: geometry, measurement, measurementError };
}
