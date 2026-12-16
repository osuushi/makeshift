import { scriptGuide } from "./script-guide.js";
import { startupGuide } from "./startup-guide.js";

export { types } from "./api-types.js";

export const guide = `${startupGuide}
## Interactive previews

Use makeshift preview with one JSON argument to show local static apps and images.
Open: {"action":"open","directory":"preview","title":"Profile editor"}.
Create preview/index.html and assets in this drawing workspace first. Default content
size is 640×480; users move, resize, collapse or close the pane. Presets:
{"action":"image","path":"render.png"} or {"action":"annotate","path":"diagram.png"}.
In page JavaScript, await preview.read() and preview.write(value) read/replace
preview/data.json (1 MiB maximum), which scripts can also read directly. Register
preview.onTrigger((name, detail) => ...) to reread on a data trigger.
Other actions: read, reload, trigger (name/detail), eval (code), screenshot, close.
Screenshot returns a PNG path even while collapsed. Apps have local assets and
JavaScript, without Node/CAD access, network or device permissions. See the
makeshift-previews skill for examples and persistence details.

## Inspection reference

makeshift selection returns ordered explicit targets, selected point coordinates, geometry summaries,
and kernel measurements for one or two measurable face/edge/curve/region targets.
An empty selection is reported as empty; hover and visible handles are not selection.
Point owners are context, not whole-curve selection. IDs belong to this document;
re-read them after edits. Profile keys are derived from the current sketch geometry.

makeshift inspect lists bodies/sketches and their IDs. makeshift inspect ID describes a body,
face, edge, sketch, curve or editing group. Body bounds/dimensions are conservative
kernel bounding boxes, not exact metrology; body volumes are in cubic millimeters.
Use makeshift bench for the ordered bench names and IDs, the active tab, and the
bench being edited (which may be a smart-object source). Use makeshift inspect
--bench BENCH_ID [ID] to read accepted geometry in that bench independently of the
viewport. Use makeshift bench BENCH_ID to open its tab for rendering or modeling.
Use makeshift new-bench to create and open a blank, automatically named bench.
Both commands use the editor's normal bench controls. Opening an existing bench
restores its view. Creation is a drawing organization action outside geometry Undo.
Planes/curves and sketch coordinates
are explicit; sketch coordinates are local to the supplied plane. Positions and
camera coordinates are world coordinates. Measurement units accompany each value;
honor approximate and gapReason instead of treating sampled values as exact.
If measurement is null, check measurementError; the target/count may be unsupported.

makeshift visibility hide|show ID... accepts sketch and body IDs from makeshift inspect.
It changes the active view outside geometry Undo and returns each ID's visibility.

makeshift find-overhangs --up X Y Z [--angle DEGREES] [ID...] checks visible solids
on the current bench, or just the specified body and smart object IDs (even if hidden).
For example, use makeshift find-overhangs --up 0 0 1 for +Z or --up 0 -1 0 for -Y.
The nonzero world vector points up from a shared buildplate at the lowest analyzed
point. Specify one part at a time to evaluate parts printed separately. Direct bodies
include export decorators. Linked instances use placed base solids.

Open the temporary PNG to see four views of the translucent model. Orange marks
potentially unsupported downward-facing mesh regions shallower than the chosen
angle from the plate (default 45°, strictly between 0° and 90°). Plate contact is
excluded. The report gives approximate total surface area, region count and world
bounds for the 12 largest connected patches. Treat this as a slope check only.
Self-supporting threads, short bridges and contacts between parts can give false
positives. Check layer support in a slicer before deciding to add supports.

makeshift render returns an absolute PNG path plus camera, selection, visibility and
clipping metadata. Open that PNG using your image-viewing tool to examine the view.
It captures the current geometry viewport with selection highlights, excluding HTML
controls and labels. Sketch cutaway is visual clipping, not a computed section.
It does not move the camera or selection. Images are temporary and expire with this
launch; copy one into the workspace only if the user wants it saved with the drawing.
Inspection rejects unfinished edits and moving cameras; wait or ask the user to
finish/cancel. Do not change their view or selection to work around that response.
Use makeshift run script.ts for typed modeling; see the scripting section below.
Geometry is owned by Makeshift; never edit an archive or private host files to change it.
Units are millimeters. Manual modeling remains available while you work on files.

Keep project notes, decisions, scripts and project skills in this working directory.
These files and Codex conversations travel with the CAD file on Save/Open/Save As.
File changes mark the document edited, separately from geometry Undo. Credentials
and generated CLI/docs remain local. Do not put credentials in the workspace.

The CLI is bound to this launch and drawing. Save As retains the connection and
updates its name. Stop, restart, New, Open and recovery invalidate the old connection.
If status reports a disconnected session, ask the user to reopen/restart Agent;
do not search for another session's endpoint or target the current drawing by name.
Live commands use a private temporary file channel, requiring temporary-file writes
(Codex workspace-write supports this). The Codex preset defaults to workspace-write
with automatic approval review; explicit user arguments can override those defaults.
Settings apply immediately on the editing device, outside document files and Undo.
Read makeshift settings first; patch only requested values with makeshift settings 'JSON'
or await makeshift.settings(patch) in a view script. See the makeshift-settings skill
when users complain about plane clutter, faint planes or accidental selection.
${scriptGuide}`;

export const help = `Makeshift — document-bound CAD assistant interface
Usage: makeshift [help | docs | types | status | bench [BENCH_ID] | new-bench | selection | select [OPTIONS] [ID...] | inspect [--bench BENCH_ID] [ID] | render | find-overhangs --up X Y Z [--angle DEGREES] [ID...] | run script.ts | view script.ts | faces | context | settings [JSON]]

  preview JSON  Open/control an interactive preview; see the makeshift-previews skill
  help     Show available commands
  docs     Print the current interface and workspace guide
  types    Print TypeScript declarations for CLI JSON results
  status   Read this drawing's current name, saved/edited state and capabilities
  bench [BENCH_ID]  List drawing benches, or open one by its ID
  new-bench  Create and open a blank bench, returning its ID as activeBench
  settings [JSON]  Read or patch device-local plane visibility, colors and viewport opacity
  context  Read view context without measurements
  faces    Query all accepted faces with typed surface metadata and visibility
  selection  Read ordered selection, geometry and available measurements
  select [--add|--remove] ID...  Change ordered selection (default: replace)
  select [--add|--remove] --surface cylinder|plane|other  Select matching faces
  select --clear  Clear selection
  inspect [--bench BENCH_ID] [ID]  List geometry or describe one ID, optionally in another bench
  visibility hide|show ID...  Set visibility of the given sketches and bodies
  find-overhangs --up X Y Z [--angle DEGREES] [ID...]  Highlight shallow undersides in a four-view PNG
  render   Capture the current geometry viewport; return PNG path and view metadata

  view script.ts  Typecheck and run face queries/selection outside geometry Undo
  run script.ts  Typecheck and run a script; apply all changes as one Undo step

Inspection, selection control and typed modeling scripts.
Successful commands exit 0; errors go to stderr and exit 1.
`;
