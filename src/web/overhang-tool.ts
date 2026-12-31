import { inspectOverhangs } from "../agent/overhang-inspection.js";
import { overhangNote } from "../agent/overhangs.js";
import type { SketchEditor } from "../sketch/editor.js";

export function overhangTool(editor: SketchEditor, busy: () => boolean, lifetime: AbortSignal) {
  let running = false;
  return {
    name: "makeshift_find_overhangs",
    description: `Check visible solids on the current bench for possible print overhangs. Returns a four-view PNG and the 12 largest connected regions with world bounds and surface areas. ${overhangNote}`,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["up"],
      properties: {
        up: {
          type: "array",
          items: { type: "number" },
          minItems: 3,
          maxItems: 3,
          description: "World [x,y,z] pointing up from the buildplate, e.g. [0,0,1].",
        },
        angle: {
          type: "number",
          exclusiveMinimum: 0,
          exclusiveMaximum: 90,
          default: 45,
          description: "Flag slopes below this angle in degrees from the buildplate.",
        },
        ids: {
          type: "array",
          items: { type: "string" },
          minItems: 1,
          description:
            "Optional body or smart object IDs instead of visible solids. Linked instances include source decorators.",
        },
      },
    },
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    async execute(input: unknown, client?: { signal?: AbortSignal }) {
      if (running || busy()) return { error: "Finish the current operation first." };
      running = true;
      try {
        const signal = client?.signal ? AbortSignal.any([lifetime, client.signal]) : lifetime;
        const { overhangs, image } = await inspectOverhangs(editor, input, signal);
        return {
          content: [
            { type: "text", text: JSON.stringify(overhangs) },
            { type: "image", mimeType: "image/png", data: image.data.split(",")[1] },
          ],
        };
      } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
      } finally {
        running = false;
      }
    },
  };
}
