/** Row-major 3×4 affine transform from source coordinates to the containing bench, in mm. */
export type SmartObjectMatrix = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export interface SmartObjectInstance {
  readonly id: string;
  readonly source: string;
  readonly transform: SmartObjectMatrix;
}

export interface SmartObjectInventory {
  /** The bench currently being edited, including when editing in place. */
  bench: string;
  instances: readonly SmartObjectInstance[];
  /** Other source benches available in this drawing, including staged sources. */
  sources: { id: string; name: string; wouldCycle: boolean }[];
}

export interface SmartObjectGeometry {
  bodies?: string[];
  sketches?: string[];
  instances?: string[];
  planes?: string[];
  curves?: { sketch: string; ids: string[] }[];
  profiles?: { sketch: string; profile: string }[];
}

export interface SmartObjectCreation {
  source: { id: string; name: string };
  instance: SmartObjectInstance;
}

export interface SmartObjectScriptApi {
  /** Discover current top-level placements, their transforms, and potential source benches. */
  smartObjects(): Promise<SmartObjectInventory>;
  /** Move geometry to a centered source bench, leaving a link in its original position. */
  createSmartObject(input: {
    selection: SmartObjectGeometry;
    name?: string;
  }): Promise<SmartObjectCreation>;
  /** Insert one instance per transform. Omit transforms to place one at the origin. */
  placeSmartObject(input: {
    source: string;
    transforms?: SmartObjectMatrix[];
  }): Promise<SmartObjectInstance[]>;
  /** Left-compose a transform in bench coordinates, or set it directly with absolute. */
  transformSmartObjects(input: {
    instances: string[];
    transform: SmartObjectMatrix;
    absolute?: boolean;
    duplicate?: boolean;
  }): Promise<SmartObjectInstance[]>;
  /** Form one new smart object per explicit disjoint group, preserving its placed geometry. */
  partitionSmartObjects(input: {
    groups: { instances: string[]; name?: string }[];
  }): Promise<SmartObjectCreation[]>;
  /** Collapse each disjoint group to one link to source, keeping its first member's ID
   * and transform. Supply a transform to override the placement for that group. */
  replaceSmartObjects(input: {
    source: string;
    groups: { instances: string[]; transform?: SmartObjectMatrix }[];
  }): Promise<SmartObjectInstance[]>;
  /** Turn links into independent editable geometry at their current placements. */
  detachSmartObjects(input: { instances: string[] }): Promise<{ removed: string[] }>;
  /** Remove these links from the current bench. */
  deleteSmartObjects(input: { instances: string[] }): Promise<{ removed: string[] }>;
}
