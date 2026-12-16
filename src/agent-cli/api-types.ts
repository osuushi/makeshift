import { scriptTypes } from "./script-types.js";
import { viewTypes } from "./view-types.js";

/** Standalone declarations distributed with the CLI; no application-private imports. */
const declarations = `/** CLI results and the typed makeshift scripting API. */
export interface ViewContext {
  mode: "sketch" | "modeling";
  activeSketch: string | null;
  selection: Target[];
  selectedPoints: { target: Target; position: Vector }[];
  hidden: string[];
  bodiesVisible: boolean;
  camera: { projection: "orthographic"; position: number[]; target: number[]; up: number[];
    width: number; height: number; near: number; far: number };
  clipping: { kind: "visual"; plane: Plane; equations: number[][] } | null;
}
/** select: resulting UI selection, with no geometry mutation. */
export interface MakeshiftSelect { units: "mm"; context: ViewContext }
export interface Distance { value: number; points: [Vector, Vector] }
export interface Measurement {
  properties: { label: string; value: number; unit: "mm" | "mm²" | "°" }[];
  relationships: string[];
  distance?: Distance; minimumGap?: Distance; maximumGap?: Distance;
  approximate?: boolean; gapReason?: string;
}
/** selection and inspect ID. Geometry fields depend on target kind; see makeshift docs. */
export interface MakeshiftSelection {
  units: "mm"; context: ViewContext;
  targets: { target: Target; geometry: Record<string, unknown> }[];
  measurement: Measurement | null; measurementError?: string;
}
export interface BodySummary {
  kind: "body"; id: string; volume: number; center: Vector;
  /** [minX, minY, minZ, maxX, maxY, maxZ], mm; conservative kernel bounds. */
  bounds: number[]; boundsKind: string; dimensions: number[];
  faces: string[]; edges: string[]; visible: boolean;
}
/** inspect without ID. */
export interface MakeshiftOverview {
  taggedGroups: readonly TaggedGroup[];
  decorators: readonly Pick<DecoratorInstance,"id"|"definition"|"version"|"faces">[];
  decoratorDefinitions: readonly Pick<DecoratorDefinition,"id"|"name"|"version">[];
  builtinDecorators: DecoratorCatalog["builtins"];
  units: "mm"; context: ViewContext; bodies: BodySummary[];
  constructionPlanes: { kind: "plane"; id: string; frame: Plane; visible: boolean }[];
  sketches: { kind: "sketch"; id: string; plane: Plane; visible: boolean;
    profiles: { sketch: string; profile: string; area: number;
      outer: { curve: string; start: number; end: number }[];
      holes: { curve: string; start: number; end: number }[][] }[];
    curves: { id: string; kind: "segment" | "circle" | "arc" | "bezier" }[];
    constraints: number; groups: { id: string; kind: "rectangle" }[] }[];
}
export interface BenchTab { id: string; name: string }
/** bench and new-bench. */
export interface MakeshiftBenches { activeBench: string; editingBench: string; benches: BenchTab[] }
/** inspect --bench BENCH_ID, without a geometry ID. */
export interface MakeshiftBenchOverview
  extends Omit<MakeshiftOverview, "context" | "bodies" | "constructionPlanes" | "sketches"> {
  bench: BenchTab;
  bodies: Omit<BodySummary, "visible">[];
  constructionPlanes: Omit<MakeshiftOverview["constructionPlanes"][number], "visible">[];
  sketches: Omit<MakeshiftOverview["sketches"][number], "visible">[];
}
/** inspect --bench BENCH_ID ID. */
export interface MakeshiftBenchEntity {
  bench: BenchTab; target: Target; geometry: Record<string, unknown>;
}
/** find-overhangs. Bounds use world coordinates, ordered [x,y,z]. */
export interface MakeshiftOverhangs {
  units: "mm"; path: string; width: number; height: number; note: string;
  up: number[]; angle: number; plateOffsetMm: number; solids: number;
  areaMm2: number; regionCount: number;
  largestRegions: { id: string; areaMm2: number; min: number[]; max: number[] }[];
}
/** render. The path is machine-local and expires with this Agent launch. */
export interface MakeshiftRender extends ViewContext {
  units: "mm"; path: string; width: number; height: number; note: string;
}
${viewTypes}
${scriptTypes}`;

export function typesFor(mode: "modeling" | "view"): string {
  return (
    declarations +
    `\ndeclare global {
      const makeshift: ${mode === "view" ? "MakeshiftView" : "MakeshiftScript"};
      /** Compatibility alias for scripts saved before the Makeshift rename. */
      const freac: typeof makeshift;
    }\n`
  );
}
export const types = typesFor("modeling");
