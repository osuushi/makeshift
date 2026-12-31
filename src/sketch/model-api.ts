import type { BenchEdit, BenchTab, Drawing } from "../model/benches.js";
import type {
  BodyBoolean,
  BodyEdgeFinish,
  BodyErosion,
  BodyFaceOffset,
  BodyShell,
  BodyTransform,
  BooleanMode,
  EdgeMovement,
  Extrusion,
  FaceMovement,
  Revolution,
} from "../model/body.js";
import type { CleanupSelection } from "../model/cleanup.js";
import type { Projection } from "../model/projection.js";
import type {
  InlineLink,
  LinkedBench,
  SmartObjectEdit,
  SmartObjectSource,
} from "../model/smart-object.js";
import type { Sketch, SketchDocument } from "./document.js";
import type { EditIntent } from "./edit-intent.js";

import type { HistoryOperation, OperationHistoryEntry } from "./operation-history.js";
import type { PlaneFrame } from "./planes.js";

export type ModelRequest =
  | {
      kind: "begin-profile-edit";
      selection: import("../model/revolved-profile.js").ProfileSelection;
    }
  | { kind: "apply-profile-edit" | "cancel-profile-edit" | "read-profile-preview" }
  | { kind: "bench"; edit: BenchEdit }
  | { kind: "smart-object"; edit: SmartObjectEdit }
  | { kind: "smart-object-sources" }
  | { kind: "read-drawing" }
  | { kind: "restore-decorators" }
  | { kind: "guide-point"; edit: import("../guides/types.js").GuideEdit }
  | { kind: "sketch-grid"; grid: import("./grid-settings.js").SketchGrid; initialize?: boolean }
  | {
      kind: "paste-geometry";
      text: string;
      target?: import("../clipboard/geometry.js").PasteTarget;
    }
  | { kind: "import-step"; step: string }
  | { kind: "reconstruct-mesh"; input: import("../model/mesh-fit.js").MeshReconstructionInput }
  | { kind: "tagged-group"; edit: import("../tags/model.js").TagEdit }
  | { kind: "export-step"; items: import("../model/step-export.js").StepItem[] }
  | { kind: "cancel-step-export" }
  | { kind: "export-geometry"; bodyIds?: string[]; smartObjectIds?: string[]; exact?: boolean }
  | {
      kind: "decorator-draft";
      edit: Extract<import("../decorators/types.js").DecoratorEdit, { action: "settings" }>;
    }
  | { kind: "decorator"; edit: import("../decorators/types.js").DecoratorEdit }
  | { kind: "decorator-definition"; edit: import("../decorators/definition.js").DefinitionEdit }
  | { kind: "decorator-enable"; id: string; version: number; enabled: boolean }
  | {
      kind: "decorator-inspect";
      query: import("../decorators/inspection.js").DecoratorInspectionRequest;
    }
  | { kind: "offset-sketch"; sketchId: string; curves: string[]; amount: number }
  | { kind: "sections"; frame: PlaneFrame; bodies: string[] }
  | { kind: "selection"; changes: import("./history-selection.js").SelectionChanges }
  | { kind: "body-appearance"; appearance: import("../model/body-appearance.js").BodyAppearance }
  | { kind: "rename-entity"; id: string; name: string }
  | { kind: "reorder-entity"; id: string; beforeId: string | null }
  | { kind: "check-plane-cut"; operation: import("../model/plane-cut.js").PlaneCut }
  | { kind: "scale"; operation: import("../model/scale.js").ScaleOperation }
  | { kind: "plane-cut"; operation: import("../model/plane-cut.js").PlaneCut }
  | {
      kind: "construction-plane";
      plane: import("../model/construction-plane.js").ConstructionPlane;
    }
  | { kind: "delete-plane"; id: string }
  | { kind: "mirror"; operation: import("../model/mirror.js").MirrorOperation }
  | { kind: "measure"; targets: import("../model/measurement.js").MeasurementTarget[] }
  | { kind: "center-of-mass"; body: string }
  | {
      kind: "edge-finish-targets";
      operation: Omit<BodyEdgeFinish, "size">;
      points: import("./planes.js").Vector[];
    }
  | { kind: "cancel-preview" }
  | { kind: "supersede-preview"; interrupt?: boolean }
  | { kind: "check-cleanup" | "read-history" }
  | { kind: "cleanup" | "delete-topology"; selection: CleanupSelection[] }
  | { kind: "accept"; cleanup?: boolean }
  | { kind: "project"; projection: Projection }
  | ({ kind: "open" } & ({ document: SketchDocument } | { drawing: Drawing }))
  | { kind: "transform-bodies"; transform: BodyTransform }
  | { kind: "complete-preview" }
  | { kind: "cancel-edge-finish-targets" }
  | { kind: "move-edges"; operation: EdgeMovement; presentation?: "deferred" }
  | { kind: "move-faces"; operation: FaceMovement; presentation?: "deferred" }
  | { kind: "boolean-bodies"; operation: BodyBoolean }
  | { kind: "edge-finish-selection"; operation: Omit<BodyEdgeFinish, "size"> }
  | { kind: "shell"; operation: BodyShell }
  | { kind: "erode"; operation: BodyErosion }
  | { kind: "offset-faces"; operation: BodyFaceOffset; presentation?: "deferred" }
  | { kind: "finish-edges"; operation: BodyEdgeFinish; presentation?: "deferred" }
  | { kind: "loft"; operation: import("../model/loft.js").Loft }
  | { kind: "revolve"; revolution: Revolution }
  | { kind: "extrude"; extrusion: Extrusion; presentation?: "visual" }
  | {
      kind: "place-sketch";
      sketchId: string;
      frame: PlaneFrame;
      duplicate?: boolean;
      additional?: { sketchId: string; frame: PlaneFrame }[];
    }
  | { kind: "merge-sketches"; targetSketchId: string; sourceSketchIds: string[] }
  | {
      kind: "delete-entities";
      bodyIds: string[];
      sketchIds: string[];
      smartObjectIds?: string[];
      topology?: CleanupSelection[];
      profiles?: { sketch: string; profile: string }[];
      curves?: { sketch: string; ids: string[] }[];
    }
  | { kind: "delete-sketch"; sketchId: string }
  | { kind: "navigation-history"; direction: "undo" | "redo" }
  | { kind: "read" | "discard" | "undo" | "redo" | "reopen" | "new" }
  | { kind: "preview" | "edit"; sketch: Sketch; intent?: EditIntent }
  | { kind: "remove" | "clear"; sketchId: string; ids?: string[] };
export interface ModelView {
  profileEdit?: import("../model/revolved-profile.js").ProfileEditView;
  activeBench?: string;
  editingBench?: string;
  inline?: readonly InlineLink[];
  linkedBenches?: readonly {
    id: string;
    display: LinkedBench;
    decoratorSources?: ModelView["decoratorSources"];
  }[];
  benchTabs?: readonly BenchTab[];
  visualPreview?: import("../model/visual-preview.js").VisualPreview;
  canUndoView?: boolean;
  canRedoView?: boolean;
  erosionQuality?: import("../model/erosion-quality.js").ErosionQuality[];
  meshFit?: import("../model/mesh-fit.js").MeshFitStatistics;
  decoratorSources?: readonly import("../decorators/javascript-hooks.js").EnabledDefinition[];
  historyNavigation?: import("./history-navigation.js").HistoryNavigation;
  historyOperation?: HistoryOperation;
  reopenOperation?: import("./reopen-operation.js").ReopenOperation;
  historySelection?: import("./history-selection.js").HistorySelection;
  planeCutAvailable?: boolean;
  cutEdges?: BodyEdgeFinish["edges"];
  data: SketchDocument;
  offsetDistance?: number;
  offsetSelection?: BodyFaceOffset["faces"];
  cleanupAvailable?: boolean;
  edgeSize?: number;
  edgeSelection?: BodyEdgeFinish["edges"];
  booleanMode?: BooleanMode;
  booleanTargets?: string[];
  booleanTools?: import("../model/body.js").BodyGeometry[];
  canUndo: boolean;
  canRedo: boolean;
  candidate: SketchDocument | null;
  solveCount: number;
  solveMs: number;
}
export type ModelReply = {
  appliedProfile?: import("../model/revolved-profile.js").AppliedProfile;
  drawing?: Drawing;
  smartObjectSources?: readonly SmartObjectSource[];
  erosionAllowance?: number;
  step?: string;
  decoratorDraft?: readonly import("../decorators/types.js").DecoratorInstance[];
  decoratorInspection?: import("../decorators/inspection.js").DecoratorInspection;
  exportDocument?: import("../model/export-snapshot.js").ExportSnapshot;
  sections?: import("../model/sketch-section.js").SketchSection[];
  documentChanged?: boolean;
  conversionOrigin?: import("./planes.js").Vector;
  view: ModelView;
  error?: string;
  history?: OperationHistoryEntry[];
  measurement?: import("../model/measurement.js").Measurement;
  centerOfMass?: import("./planes.js").Vector;
  edgeFinishTargets?: (number | null)[];
};
export type ModelCall = (request: ModelRequest) => Promise<ModelReply>;
