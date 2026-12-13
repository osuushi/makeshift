import { pruneGuides } from "../guides/model.js";
import type { SketchDocument } from "../sketch/document.js";
import type { HistoryNavigation, NavigationChange } from "../sketch/history-navigation.js";
import {
  emptySelection,
  type HistorySelection,
  type SelectionChanges,
} from "../sketch/history-selection.js";
import type { HistoryOperation, OperationHistoryEntry } from "../sketch/operation-history.js";
import { reopenOperation } from "../sketch/reopen-operation.js";
import { validateDocument } from "./document-validation.js";
import type { ReopenPreview } from "./reopen-preview.js";

interface HistoryRecord {
  entry: OperationHistoryEntry;
  change?: { before: SketchDocument; after: SketchDocument };
  deletion?: { undo(): void; redo(): void };
  preview?: ReopenPreview;
  selection?: { before: HistorySelection; after: HistorySelection };
  // Standalone selections share their accepted snapshot; no document copy or owner.
  selectionDocument?: SketchDocument;
  navigation?: NavigationChange["navigation"];
}

/** One attempted-operation history. Only entries with an active change navigate. */
export class DocumentStore {
  constructor(
    private accepted: SketchDocument = { units: "mm", sketches: [] },
    private validateLinks?: (document: SketchDocument) => void,
  ) {
    validateDocument(accepted);
  }
  /** View preferences persist in the document but do not consume geometry Undo. */
  setGrid(grid: import("../sketch/grid-settings.js").SketchGrid, initialize = false): void {
    if (initialize && this.accepted.sketchGrid) return;
    const next = { ...this.accepted, sketchGrid: structuredClone(grid) };
    validateDocument(next);
    const copies = new Map<SketchDocument, SketchDocument>([[this.accepted, next]]);
    const update = (document: SketchDocument) => {
      let copy = copies.get(document);
      if (!copy) {
        copy = { ...document, sketchGrid: next.sketchGrid };
        copies.set(document, copy);
      }
      return copy;
    };
    for (const record of this.records) {
      if (record.change) {
        record.change.before = update(record.change.before);
        record.change.after = update(record.change.after);
      }
      if (record.selectionDocument) record.selectionDocument = update(record.selectionDocument);
    }
    this.accepted = next;
  }
  private records: HistoryRecord[] = [];
  private nextId = 1;
  /** Share one drawing change so Undo and Redo still meet after a tab switch. */
  static recordBenchDeletion(
    stores: DocumentStore[],
    operation: HistoryOperation,
    deletion: NonNullable<HistoryRecord["deletion"]>,
  ): void {
    const newest = stores.reduce((a, b) => (a.nextId > b.nextId ? a : b));
    const entry = newest.entry(operation, "changed");
    entry.state = "applied";
    const record = { entry, deletion };
    for (const store of stores) {
      store.nextId = entry.id + 1;
      store.supersede("deletion");
      // Insert at the current history position, before any pending local Redo.
      const local = store.records.filter((item) => !item.navigation);
      const pending = local.filter((item) => item.entry.state === "undone");
      store.records = local.filter((item) => item.entry.state !== "undone").concat(record, pending);
    }
  }
  /** New and restored benches must also participate in branching drawing-wide Redo. */
  inheritBenchDeletions(from: DocumentStore): void {
    for (const record of from.records)
      if (record.deletion && record.entry.id >= this.nextId) this.records.push(record);
    this.nextId = Math.max(this.nextId, from.nextId);
  }
  selection = emptySelection();
  restoredNavigation?: HistoryNavigation;
  restoredOperation?: HistoryOperation;
  selections(changes: SelectionChanges): void {
    const latest = [...this.records].reverse().find((r) => r.entry.state === "applied");
    this.selection = structuredClone(changes.baseline);
    if (latest?.selection && !latest.navigation) latest.selection.after = this.selection;
    for (const next of changes.steps) {
      if ("expireNavigation" in next) {
        this.expireNavigation();
        continue;
      }
      if ("navigation" in next) {
        this.navigate(next);
        continue;
      }
      if (JSON.stringify(next) === JSON.stringify(this.selection)) continue;
      this.expireNavigation();
      this.supersede("selection");
      const after = structuredClone(next);
      this.records.push({
        entry: {
          ...this.entry({ kind: "selection", parameters: {} }, "changed"),
          state: "applied",
        },
        selection: { before: this.selection, after },
        selectionDocument: this.accepted,
      });
      this.selection = after;
    }
  }
  private expireNavigation(): void {
    this.records = this.records.filter((record) => !record.navigation);
  }
  canNavigateView(direction: "undo" | "redo"): boolean {
    return direction === "undo"
      ? [...this.records].reverse().find((r) => r.entry.state === "applied")?.navigation !==
          undefined
      : this.records.some((r) => r.navigation && r.entry.state === "undone");
  }
  navigateView(direction: "undo" | "redo"): void {
    this.restoredNavigation = undefined;
    this.restoredOperation = undefined;
    if (this.canNavigateView(direction)) this[direction]();
  }
  private navigate(change: NavigationChange): void {
    const { before, after } = change.navigation;
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    if (this.records.some((record) => record.navigation && record.entry.state === "undone"))
      this.expireNavigation();
    this.records.push({
      entry: { ...this.entry({ kind: "navigation", parameters: {} }, "changed"), state: "applied" },
      navigation: structuredClone(change.navigation),
      selection: {
        before: structuredClone(before.selection),
        after: structuredClone(after.selection),
      },
      selectionDocument: this.accepted,
    });
    this.selection = structuredClone(after.selection);
  }
  private supersede(scope: "selection" | "deletion" | "all" = "all"): void {
    for (const record of this.records) {
      if (record.entry.state !== "undone") continue;
      if (scope === "selection" && (record.change || record.deletion)) continue;
      if (scope === "deletion" && !record.deletion) continue;
      record.entry.state = "superseded";
      delete record.deletion;
      delete record.navigation;
      delete record.change;
      delete record.preview;
      delete record.selection;
      delete record.selectionDocument;
    }
  }
  get data(): SketchDocument {
    return this.accepted;
  }
  get history(): OperationHistoryEntry[] {
    // Diagnostics keep the order of attempts even when Redo crosses a tab deletion.
    return structuredClone(this.records.map((record) => record.entry).sort((a, b) => a.id - b.id));
  }
  private get latestChange(): HistoryRecord | undefined {
    return [...this.records]
      .reverse()
      .find((record) => (record.change || record.deletion) && record.entry.state === "applied");
  }
  get reopenOperation() {
    const record = this.latestChange;
    return record?.change?.after === this.accepted
      ? reopenOperation(record.entry.operation)
      : undefined;
  }
  reopen(): { candidate: SketchDocument; preview?: ReopenPreview } {
    const record = this.latestChange;
    if (!record?.change || !this.reopenOperation)
      throw new Error("The latest accepted edit cannot be reopened");
    this.checkLinks(record.change.before);
    this.expireNavigation();
    for (const selection of this.records) {
      if (!selection.selectionDocument) continue;
      selection.entry.state = "superseded";
      delete selection.selection;
      delete selection.selectionDocument;
    }
    this.restoredNavigation = undefined;
    this.restoredOperation = record.entry.operation;
    this.accepted = record.change.before;
    if (record.selection) this.selection = structuredClone(record.selection.before);
    record.entry.state = "undone";
    return { candidate: record.change.after, preview: record.preview };
  }
  get canUndo(): boolean {
    return this.records.some((record) => record.entry.state === "applied");
  }
  get canRedo(): boolean {
    return this.records.some((record) => record.entry.state === "undone");
  }
  record(
    operation: HistoryOperation,
    outcome: "noop" | "failed" | "cancelled",
    error?: string,
  ): void {
    this.records.push({ entry: this.entry(operation, outcome, error) });
  }
  accept(
    candidate: SketchDocument,
    operation: HistoryOperation = { kind: "accept", parameters: {} },
    preview?: ReopenPreview,
  ): boolean {
    if (operation.kind !== "guide-point") candidate = pruneGuides(candidate);
    validateDocument(candidate);
    this.checkLinks(candidate);
    if (JSON.stringify(candidate) === JSON.stringify(this.accepted)) {
      this.record(operation, "noop");
      return false;
    }
    this.expireNavigation();
    this.supersede();
    for (const record of this.records) {
      if (record.entry.operation.kind !== "selection") continue;
      record.entry.state = "superseded";
      delete record.selection;
      delete record.selectionDocument;
    }
    this.records.push({
      entry: { ...this.entry(operation, "changed"), state: "applied" },
      change: { before: this.accepted, after: candidate },
      preview: preview ? structuredClone(preview) : undefined,
      selection: { before: this.selection, after: this.selection },
    });
    this.accepted = candidate;
    return true;
  }
  undo(): void {
    const record = [...this.records].reverse().find((record) => record.entry.state === "applied");
    if (record?.change) this.checkLinks(record.change.before);
    record?.deletion?.undo();
    this.restoredNavigation = undefined;
    this.restoredOperation = undefined;
    if (!record?.navigation) this.expireNavigation();
    if (!record) return;
    this.restoredOperation = record.entry.operation;
    this.restoredNavigation = record.navigation?.before;
    if (record.change) this.accepted = record.change.before;
    if (record.selection) this.selection = record.selection.before;
    record.entry.state = "undone";
  }
  redo(): void {
    // Selection navigation stays at its geometry state until its suffix is replayed.
    const record =
      this.records.find((record) => record.navigation && record.entry.state === "undone") ??
      this.records.find(
        (record) => record.entry.state === "undone" && record.selectionDocument === this.accepted,
      ) ??
      this.records.find((record) => record.entry.state === "undone");
    if (record?.change) this.checkLinks(record.change.after);
    record?.deletion?.redo();
    this.restoredNavigation = undefined;
    this.restoredOperation = undefined;
    if (!record?.navigation) this.expireNavigation();
    if (!record) return;
    this.restoredOperation = record.entry.operation;
    this.restoredNavigation = record.navigation?.after;
    if (record.change) {
      // Intervening selections describe the pre-Redo document. The restored
      // operation's own result selection is authoritative in its new geometry.
      for (const selection of this.records) {
        if (!selection.selectionDocument || selection.entry.state !== "applied") continue;
        selection.entry.state = "superseded";
        delete selection.selection;
        delete selection.selectionDocument;
      }
      this.accepted = record.change.after;
    }
    if (record.selection) this.selection = record.selection.after;
    record.entry.state = "applied";
  }
  private checkLinks(document: SketchDocument): void {
    if (document.smartObjects !== this.accepted.smartObjects) this.validateLinks?.(document);
  }
  private entry(
    operation: HistoryOperation,
    outcome: OperationHistoryEntry["outcome"],
    error?: string,
  ): OperationHistoryEntry {
    return {
      id: this.nextId++,
      timestamp: new Date().toISOString(),
      operation: structuredClone(operation),
      outcome,
      state: null,
      ...(error ? { error } : {}),
    };
  }
}
