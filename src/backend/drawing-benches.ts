import {
  type Bench,
  type BenchEdit,
  type BenchTab,
  type Drawing,
  singleBench,
} from "../model/benches.js";
import { type InlineLink, type SmartObject, validateSmartLinks } from "../model/smart-object.js";
import { validName } from "../security/text.js";
import { newId, type SketchDocument } from "../sketch/document.js";
import type { HistoryOperation } from "../sketch/operation-history.js";
import { DocumentStore } from "./document-store.js";

/** The owner keeps one accepted snapshot and history per bench in the open drawing. */
export class DrawingBenches {
  private entries: { tab: BenchTab; store: DocumentStore }[];
  active: string;
  private path: InlineLink[] = [];

  constructor(drawing = singleBench({ units: "mm", sketches: [] })) {
    this.entries = drawing.benches.map(({ id, name, document }) => ({
      tab: { id, name },
      store: this.createStore(id, document),
    }));
    this.active = drawing.activeBench;
  }

  get store() {
    return this.entry(this.editing).store;
  }

  get editing(): string {
    return this.path.at(-1)?.placement.source ?? this.active;
  }

  get inline(): readonly InlineLink[] {
    return this.path;
  }

  get tabs(): BenchTab[] {
    return this.entries.map((entry) => entry.tab);
  }

  snapshot(activeDocument = this.store.data, editing = this.editing): Drawing {
    return {
      activeBench: this.active,
      benches: this.entries.map(({ tab, store }) => ({
        ...tab,
        document: tab.id === editing ? activeDocument : store.data,
      })),
    };
  }

  edit(edit: BenchEdit, operation: HistoryOperation): void {
    switch (edit.action) {
      case "create": {
        const document: SketchDocument = {
          units: "mm",
          sketches: [],
          sketchGrid: this.store.data.sketchGrid,
        };
        const tab = nextBenchTab(this.tabs, "Bench", this.entries.length + 1);
        this.entries.push({ tab, store: this.createStore(tab.id, document, this.store) });
        this.focus(tab.id);
        break;
      }
      case "switch":
        this.focus(edit.id);
        break;
      case "reorder": {
        const entry = this.entry(edit.id);
        const before = edit.beforeId === null ? null : this.entry(edit.beforeId);
        if (before === entry) break;
        this.entries.splice(this.entries.indexOf(entry), 1);
        this.entries.splice(before ? this.entries.indexOf(before) : this.entries.length, 0, entry);
        break;
      }
      case "delete":
        this.deleteBench(edit.id, operation);
        break;
      case "rename": {
        if (!validName(edit.name)) throw new Error("Enter a valid bench name");
        const entry = this.entry(edit.id);
        entry.tab = { ...entry.tab, name: edit.name.trim() };
        break;
      }
      default:
        throw new Error("Unknown bench command");
    }
  }

  private deleteBench(id: string, operation: HistoryOperation): void {
    const entry = this.entry(id);
    const index = this.entries.indexOf(entry);
    const stores = this.entries.map(({ store }) => store);
    let fallback: string | undefined;
    const remove = () => {
      if (this.entries.length === 1) throw new Error("A drawing needs at least one bench");
      const parent = this.entries.find(({ store }) =>
        store.data.smartObjects?.some((object) => object.source === id),
      );
      if (parent)
        throw new Error(
          `“${parent.tab.name}” uses this bench. Delete its linked instances or make them independent first.`,
        );
      const current = this.entries.indexOf(entry);
      fallback = undefined;
      if (this.active === id) {
        this.focus((this.entries[current + 1] ?? this.entries[current - 1]).tab.id);
        fallback = this.active;
      }
      this.entries.splice(current, 1);
    };
    remove();
    DocumentStore.recordBenchDeletion(stores, operation, {
      undo: () => {
        entry.store.inheritBenchDeletions(this.store);
        this.entries.splice(index, 0, entry);
        if (this.active === fallback && !this.path.length) this.focus(id);
      },
      redo: remove,
    });
  }

  document(id: string): SketchDocument {
    return this.entry(id).store.data;
  }

  relatedDocuments(): { id: string; document: SketchDocument }[] {
    const documents: { id: string; document: SketchDocument }[] = [];
    const seen = new Set<string>();
    const pending = [this.active];
    while (pending.length) {
      const id = pending.pop() as string;
      if (seen.has(id)) continue;
      seen.add(id);
      const document = this.document(id);
      if (id !== this.editing) documents.push({ id, document });
      for (const object of document.smartObjects ?? []) pending.push(object.source);
    }
    return documents;
  }

  enter(placement: SmartObject): void {
    this.path = [...this.path, { parent: this.editing, placement }];
  }

  exit(): void {
    this.path = this.path.slice(0, -1);
  }

  focus(id: string): void {
    this.active = this.entry(id).tab.id;
    this.path = [];
  }

  acceptWithSources(
    document: SketchDocument,
    sources: readonly Bench[],
    operation: HistoryOperation,
  ): boolean {
    const count = this.entries.length;
    const store = this.store;
    try {
      for (const { id, name, document } of sources)
        this.entries.push({ tab: { id, name }, store: this.createStore(id, document, store) });
      return store.accept(document, operation) || sources.length > 0;
    } catch (error) {
      this.entries.length = count;
      throw error;
    }
  }

  private createStore(
    id: string,
    document: SketchDocument,
    previous?: DocumentStore,
  ): DocumentStore {
    const store = new DocumentStore(document, (candidate) =>
      validateSmartLinks(this.snapshot(candidate, id)),
    );
    if (previous) store.inheritBenchDeletions(previous);
    return store;
  }

  private entry(id: string) {
    const entry = this.entries.find(({ tab }) => tab.id === id);
    if (!entry) throw new Error("Drawing bench not found");
    return entry;
  }
}

export function nextBenchTab(tabs: readonly BenchTab[], prefix: string, number = 1): BenchTab {
  const names = new Set(tabs.map(({ name }) => name));
  while (names.has(`${prefix} ${number}`)) number++;
  return { id: newId(), name: `${prefix} ${number}` };
}
