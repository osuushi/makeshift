import * as THREE from "three";
import type { DisplayDocument } from "../model/display-document.js";
import { gearColor } from "./gear-colors.js";
import { previewFaceKey } from "./preview-compositor.js";
import { threadPreviewPlanes } from "./thread-preview-surface.js";
import { threadDefinition } from "./thread-settings.js";

export function previewSupportInfo(document: DisplayDocument) {
  const adjacentById = new Map<string, Set<string>>();

  for (const instance of document.decorators ?? []) {
    const adjacent = new Set<string>();
    for (const body of document.bodies ?? []) {
      const ids = new Set(
        instance.faces.filter((ref) => ref.body === body.id).map((ref) => ref.face),
      );
      if (!ids.size) continue;
      const edges = new Set(
        body.faces.filter((face) => ids.has(face.id)).flatMap((face) => face.edges),
      );
      for (const face of body.faces)
        if (!ids.has(face.id) && face.edges.some((edge) => edges.has(edge)))
          adjacent.add(previewFaceKey(body.id, face.id));
    }
    adjacentById.set(instance.id, adjacent);
  }
  const displayModes = new Map(
    document.decorators?.map((instance) => [instance.id, instance.display]),
  );
  const colors = new Map(
    document.decorators?.map((d) => [d.id, gearColor(d, document.decorators ?? [])]),
  );
  const definitions = new Map(
    document.decorators?.map((instance) => [instance.id, instance.definition]),
  );
  const clipping = new Map(
    document.decorators?.flatMap((instance) => {
      if (instance.definition !== threadDefinition) return [];
      const bodies = document.bodies ?? [];
      const faces = instance.faces.flatMap((reference) => {
        const face = bodies
          .find((body) => body.id === reference.body)
          ?.faces.find((face) => face.id === reference.face);
        return face ? [face] : [];
      });
      const adjacent = bodies
        .filter((body) => instance.faces.some((reference) => reference.body === body.id))
        .flatMap((body) => body.faces);
      return [
        [
          instance.id,
          threadPreviewPlanes(faces, adjacent).map(
            ({ normal, constant }) => new THREE.Plane(new THREE.Vector3(...normal), constant),
          ),
        ] as const,
      ];
    }),
  );

  return { adjacent: adjacentById, clipping, colors, displayModes, definitions };
}
