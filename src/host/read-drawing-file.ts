import { open } from "node:fs/promises";
import { validateDocument } from "../backend/document-validation.js";
import { archivedDrawing } from "../model/document-archive.js";
import { readPortableArchive } from "../model/portable-archive.js";
import { checkEncodedArchiveSize } from "../model/portable-files.js";

/** Inspect and read the same file even if another save replaces the path. */
export async function readDrawingFile(path: string) {
  const file = await open(path, "r");
  try {
    checkEncodedArchiveSize((await file.stat()).size);
    const archive = readPortableArchive(await file.readFile());
    const drawing = archivedDrawing(archive);
    for (const { document } of drawing.benches) validateDocument(document);
    return { ...archive, drawing };
  } finally {
    await file.close();
  }
}
