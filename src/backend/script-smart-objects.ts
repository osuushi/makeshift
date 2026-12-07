import type {
  ScriptOperation,
  ScriptResult,
  SmartObjectScriptOperation,
} from "../agent-script/api.js";
import type {
  SmartObjectCreation,
  SmartObjectGeometry,
  SmartObjectScriptApi,
} from "../agent-script/public/smart-object.js";
import { requireAffine } from "../model/affine.js";
import type { Bench, Drawing } from "../model/benches.js";
import {
  type SmartObject,
  type SmartObjectSelection,
  smartObjectSources,
  transformSmartObjects,
} from "../model/smart-object.js";
import { validId } from "../security/text.js";
import { newId, type SketchDocument } from "../sketch/document.js";
import { selected } from "./convert-smart-selection.js";
import { deleteEntities } from "./delete-entities.js";
import { detachSmartObjects, prepareSmartObject, smartPlacement } from "./smart-object-edit.js";
import type { SolidCalculator } from "./solid-calculator.js";

export function isSmartObjectScript(
  operation: ScriptOperation,
): operation is SmartObjectScriptOperation {
  switch (operation?.kind) {
    case "smartObjects":
    case "createSmartObject":
    case "placeSmartObject":
    case "transformSmartObjects":
    case "partitionSmartObjects":
    case "replaceSmartObjects":
    case "detachSmartObjects":
    case "deleteSmartObjects":
      return true;
    default:
      return false;
  }
}

interface SmartScriptContext {
  drawing: Drawing;
  bench: string;
  kernel: SolidCalculator;
  checkCancellation: () => void;
}

export async function scriptSmartObject(
  document: SketchDocument,
  operation: SmartObjectScriptOperation,
  { drawing, bench, kernel, checkCancellation }: SmartScriptContext,
): Promise<{ document: SketchDocument; result: ScriptResult; sources?: Bench[] }> {
  const { input } = operation;
  if (!input || typeof input !== "object") throw new Error("Invalid smart object input");
  const objects = document.smartObjects ?? [];
  const sources = new Map(drawing.benches.map((source) => [source.id, source.document]));
  const lookup = (id: string) => {
    const source = sources.get(id);
    if (!source) throw new Error("The smart object's source bench is missing");
    return source;
  };
  const convert = (
    doc: SketchDocument,
    selection: SmartObjectSelection,
    tabs: readonly Bench[],
    name?: string,
  ) => prepareSmartObject(doc, selection, tabs, lookup, kernel, name);

  switch (operation.kind) {
    case "smartObjects":
      return {
        document,
        result: { bench, instances: objects, sources: smartObjectSources(drawing, bench) },
      };
    case "createSmartObject": {
      const { selection, name } = operation.input;
      const conversion = await convert(
        document,
        geometrySelection(selection),
        drawing.benches,
        name,
      );
      return {
        document: conversion.document,
        sources: [conversion.source],
        result: conversion.result,
      };
    }
    case "partitionSmartObjects": {
      const groups = resolveGroups(objects, operation.input.groups);
      const tabs = [...drawing.benches];
      const created: Bench[] = [];
      const result: SmartObjectCreation[] = [];
      for (const { instances, name } of groups) {
        checkCancellation();
        const conversion = await convert(
          document,
          { bodies: [], sketches: [], instances },
          tabs,
          name,
        );
        document = conversion.document;
        tabs.push(conversion.source);
        created.push(conversion.source);
        result.push(conversion.result);
      }
      return { document, sources: created, result };
    }
    case "placeSmartObject": {
      const { source, transforms } = operation.input;
      lookup(source);
      const placements = placeInstances(source, transforms);
      return {
        document: { ...document, smartObjects: [...objects, ...placements] },
        result: placements,
      };
    }
    case "transformSmartObjects":
      return transformInstances(document, operation.input);
    case "replaceSmartObjects": {
      const { source } = operation.input;
      lookup(source);
      return replaceGroups(
        document,
        objects,
        source,
        resolveGroups(objects, operation.input.groups),
      );
    }
    case "detachSmartObjects":
    case "deleteSmartObjects": {
      const { instances } = operation.input;
      requireIds(instances);
      const ids = [...new Set(instances)];
      const next =
        operation.kind === "detachSmartObjects"
          ? await detachSmartObjects(document, ids, lookup, kernel, checkCancellation)
          : removePlacements(document, ids);
      return { document: next, result: { removed: ids } };
    }
  }
}

function placeInstances(
  source: string,
  transforms: readonly SmartObject["transform"][] | undefined,
) {
  if (transforms === undefined) return [smartPlacement(source)];
  if (!Array.isArray(transforms) || !transforms.length)
    throw new Error("Provide at least one placement transform");
  return Array.from(transforms, (transform) => {
    requireAffine(transform);
    return smartPlacement(source, transform);
  });
}

function transformInstances(
  document: SketchDocument,
  {
    instances,
    transform,
    absolute,
    duplicate,
  }: Parameters<SmartObjectScriptApi["transformSmartObjects"]>[0],
) {
  requireIds(instances);
  if (
    (absolute !== undefined && typeof absolute !== "boolean") ||
    (duplicate !== undefined && typeof duplicate !== "boolean")
  )
    throw new Error("absolute and duplicate must be booleans");
  const copies: string[] = [];
  const next = transformSmartObjects(
    document,
    { ids: instances, transform, absolute, duplicate },
    () => {
      const id = newId();
      copies.push(id);
      return id;
    },
  );
  return {
    document: next,
    result: selected(next.smartObjects ?? [], duplicate ? copies : instances),
  };
}

function geometrySelection(value: SmartObjectGeometry): SmartObjectSelection {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Provide geometry to convert into a smart object");
  const {
    bodies = [],
    sketches = [],
    instances = [],
    planes = [],
    curves = [],
    profiles = [],
  } = value;
  for (const ids of [bodies, sketches, instances, planes]) requireIds(ids, true);
  if (!Array.isArray(curves) || !Array.isArray(profiles))
    throw new Error("Provide arrays of sketch curves and profiles");
  for (const curve of curves) {
    if (!validId(curve?.sketch)) throw new Error("Provide a sketch ID for each curve set");
    requireIds(curve.ids);
  }
  for (const profile of profiles)
    if (!validId(profile?.sketch) || !validId(profile.profile))
      throw new Error("Provide a sketch ID and profile ID for each region");
  return { bodies, sketches, instances, planes, curves, profiles };
}

function requireIds(ids: unknown, allowEmpty = false): asserts ids is string[] {
  if (!Array.isArray(ids) || (!allowEmpty && !ids.length) || !Array.from(ids).every(validId))
    throw new Error("Provide valid geometry IDs");
}

function resolveGroups<T extends { instances: string[] }>(
  objects: readonly SmartObject[],
  groups: T[],
): T[] {
  if (!Array.isArray(groups) || !groups.length)
    throw new Error("Provide at least one instance group");
  const seen = new Set<string>();
  for (const group of groups) {
    requireIds(group?.instances);
    for (const id of group.instances) {
      if (seen.has(id)) throw new Error("Each instance must belong to only one group");
      seen.add(id);
    }
  }
  selected(objects, [...seen]);
  return groups;
}

function replaceGroups(
  document: SketchDocument,
  objects: readonly SmartObject[],
  source: string,
  groups: { instances: string[]; transform?: SmartObject["transform"] }[],
) {
  const byId = new Map(objects.map((object) => [object.id, object]));
  const removed = groups.flatMap(({ instances }) => instances.slice(1));
  const result = groups.map(({ instances: [id], transform = byId.get(id)?.transform }) => {
    requireAffine(transform);
    return { id, source, transform };
  });
  const remaining = removed.length ? removePlacements(document, removed) : document;
  const replacements = new Map(result.map((instance) => [instance.id, instance]));
  return {
    document: {
      ...remaining,
      smartObjects: remaining.smartObjects?.map((object) => replacements.get(object.id) ?? object),
    },
    result,
  };
}

function removePlacements(document: SketchDocument, ids: string[]) {
  selected(document.smartObjects ?? [], ids);
  return deleteEntities(document, {
    kind: "delete-entities",
    bodyIds: [],
    sketchIds: [],
    smartObjectIds: ids,
  });
}
