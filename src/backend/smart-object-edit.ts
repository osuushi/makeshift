import { type Affine, identityAffine, translationAffine } from "../model/affine.js";
import type { BenchTab } from "../model/benches.js";
import {
  type SmartObject,
  type SmartObjectEdit,
  type SmartObjectSelection,
  transformSmartObjects,
} from "../model/smart-object.js";
import { validName } from "../security/text.js";
import { newId, type SketchDocument } from "../sketch/document.js";
import type { HistoryOperation } from "../sketch/operation-history.js";
import type { Vector } from "../sketch/planes.js";
import { convertSmartSelection, selected } from "./convert-smart-selection.js";
import { deleteEntities } from "./delete-entities.js";
import { type DrawingBenches, nextBenchTab } from "./drawing-benches.js";
import { materializeSmartObjects } from "./materialize-smart-objects.js";
import { rebaseSmartSelection } from "./rebase-smart-selection.js";
import type { SolidCalculator } from "./solid-calculator.js";

export const smartPlacement = (
  source: string,
  transform: Affine = identityAffine,
): SmartObject => ({
  id: newId(),
  source,
  transform,
});

/** Prepare a centered source and its matching placement in the original bench. */
export async function prepareSmartObject(
  document: SketchDocument,
  selection: SmartObjectSelection,
  tabs: readonly BenchTab[],
  lookup: (id: string) => SketchDocument,
  kernel: SolidCalculator,
  name?: string,
) {
  const { source, parent } = convertSmartSelection(document, selection);
  if (name !== undefined && !validName(name)) throw new Error("Enter a valid bench name");
  const tab =
    name === undefined ? nextBenchTab(tabs, "Smart Object") : { id: newId(), name: name.trim() };
  const rebased = await rebaseSmartSelection(source, lookup, kernel);
  const instance = smartPlacement(tab.id, translationAffine(rebased.origin));
  return {
    document: { ...parent, smartObjects: [...(parent.smartObjects ?? []), instance] },
    source: { ...tab, document: rebased.document },
    result: { source: tab, instance },
    origin: rebased.origin,
  };
}

export async function detachSmartObjects(
  document: SketchDocument,
  ids: readonly string[],
  lookup: (id: string) => SketchDocument,
  kernel: SolidCalculator,
  checkCancellation: () => void,
): Promise<SketchDocument> {
  const objects = selected(document.smartObjects ?? [], ids);
  return materializeSmartObjects(
    deleteEntities(document, {
      kind: "delete-entities",
      bodyIds: [],
      sketchIds: [],
      smartObjectIds: [...ids],
    }),
    objects,
    lookup,
    kernel,
    checkCancellation,
  );
}

/** All linked edits run in the owner's ordinary edit slot. */
export async function editSmartObjects(
  benches: DrawingBenches,
  kernel: SolidCalculator,
  edit: SmartObjectEdit,
  operation: HistoryOperation,
  checkCancellation: () => void,
): Promise<Vector | undefined> {
  const document = benches.store.data;
  const objects = document.smartObjects ?? [];
  const accept = (smartObjects: readonly SmartObject[]) =>
    benches.store.accept({ ...document, smartObjects }, operation);
  switch (edit.action) {
    case "insert":
      accept([...objects, smartPlacement(edit.source)]);
      return;
    case "transform":
      benches.store.accept(transformSmartObjects(document, edit, newId), operation);
      return;
    case "convert": {
      const converted = await prepareSmartObject(
        document,
        edit.selection,
        benches.tabs,
        (id) => benches.document(id),
        kernel,
      );
      checkCancellation();
      benches.acceptWithSources(converted.document, [converted.source], operation);
      benches.focus(converted.source.id);
      return converted.origin;
    }
    case "enter":
    case "source": {
      const object = selected(objects, [edit.id])[0];
      if (edit.action === "enter") benches.enter(object);
      else benches.focus(object.source);
      return;
    }
    case "exit":
      benches.exit();
      return;
    case "detach": {
      const next = await detachSmartObjects(
        document,
        edit.ids,
        (source) => benches.document(source),
        kernel,
        checkCancellation,
      );
      checkCancellation();
      benches.store.accept(next, operation);
      return;
    }
    default:
      throw new Error("Unknown smart object command");
  }
}
