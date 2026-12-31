# Undo and saving

Read for work in this area, not on every resume. [Architecture index](../architecture.md).
Later founder decisions override earlier proposals.
Cubic editing/projection (2026-09-16) supersedes any earlier spline exclusion.

## Undo and saving

Start with before/after sketch data for each accepted user edit. One drag is one
Undo step, a multi-selection move is one step, and a numeric confirmation is one
step. Undo/Redo restores geometry, constraints and group membership together.
Transient previews, focus and camera movement are not history. Clear invalid
selection/handles after restoration and keep the current plane usable.

Use straightforward snapshots initially; optimize memory only after measuring a
real sketch workload. No inverse-operation framework or saved undo log is required.
Opening a document starts fresh Undo/Redo history. That is an intentional simplification
from the old archive, not a claim that old saved history has been migrated.

Save a readable, version-tagged JSON sketch document: units, plane frames, typed
curves, constraints and editing groups. A **file format version** describes its
schema; it is not a document edit counter. Do not serialize meshes, region IDs,
solver memory, command logs or native BReps for sketch-only files. Validate finite
geometry, IDs and references into a temporary document before replacing live work.
Preserve the existing file on failed saves, using the host's ordinary safe-write
path. Save/Open and unsaved-work handling are required product interactions, not
a storage research project. No migration framework for hypothetical old versions.

## System clipboard

Copy/Paste uses DOM clipboard events for keyboard and native Edit-menu actions,
and `navigator.clipboard` for browser File/Edit buttons. The system pasteboard
stores versioned `makeshift-geometry` JSON as plain text, shared across windows,
New/Open and renderer reloads. Text inputs, editable content and the agent retain
ordinary text copy/paste. Clipboard buttons need the browser's clipboard access;
keyboard events remain the route on LAN HTTP where async clipboard APIs are absent.

In a sketch, copy includes selected curves/groups and the owning curves of selected
points (points are curve features, not independent entities). Internal constraints
and complete convenience groups survive; relationships to uncopied curves do not.
In Modeling, copy accepts whole sketches, selected region boundary spans, whole
bodies and sets of these. Selecting all faces also counts as a whole body; partial
solid face/edge selections do not copy a body. Region boundaries become ordinary
editable curves, with shared identical spans included once.

Paste creates fresh sketch, curve, constraint, group, body and topology identities.
Exact B-reps are inspected by the kernel before one atomic document acceptance;
invalid data leaves accepted work untouched. Body names, appearance, tagged groups
and decorators follow the copies. Bundled custom decorator definitions receive
fresh namespaced identities to avoid conflicts with installed code.
A sketch-only paste into a planar workspace appends local coordinates on that
workspace's plane. Otherwise sketches and bodies retain world placement. Paste
selects the copies for ordinary Move/editing and is one geometry Undo step.
Copy/Paste is unavailable during an active edit or calculation; finish or cancel
it first. There is no private in-memory clipboard or host pasteboard bridge.

## Native document lifecycle

Electron uses one window and one complete session per document. Each session owns
its DocumentOwner, Undo/Redo, accepted data and previews, file identity and saved
baseline, agent workspace/process/script connection and export calculators. Renderer selection, tools and camera live in that window's renderer.
Application preferences, agent installation/settings, menus and updates are shared.
IPC handlers register once and select their session from the actual main-frame
WebContents sender; an active window is never used to route model or agent requests.

New always creates an independent untitled window. Open reuses its originating
window when it is clean and untitled, with no pending geometry, file operation or
agent workspace/lifecycle. It validates before replacing that blank
document, then reloads the editor to reset tools, selection and camera. Failed Open
retains the blank window. Other Open requests (including further files in a multiple
selection) create a window per file; opening an already open path or
symlink focuses its existing window and preserves its geometry, history and view.
Untitled windows have distinct names. Save As rejects a destination owned by another
open/opening/saving document. Native File/Edit commands target the focused document,
with the last document window retained when an auxiliary window owns focus.

Native Save writes back to that session's current path; first Save and Save As use a
native save panel. A temporary sibling file is fully written before replacing the
destination; failure retains the old identity and dirty state. Open validates and
materializes before replacing blank work or showing a new editor; failure retains
the blank window or closes only its provisional new window and reports the error. The current file's folder is
the default for its file panels; untitled panels use the application's last used
folder, falling back to Documents.

The desktop model transport accepts geometry/history requests only.
New/Open use document commands, so geometry replacement cannot bypass file identity,
unsaved-work choices or agent workspace binding. The standalone calculator owner
retains New/Open for browser archive loading and internal session use.

File menu commands and Cmd/Ctrl-N/O/S, Shift-Cmd/Ctrl-S and Cmd/Ctrl-W share these routes.
The title and macOS represented-file/edited indicators reflect the current document.
Dirty state compares accepted archive contents to the saved baseline, including Undo
back to saved contents; previews and navigation do not dirty the document. File dialogs
and loading block edits. Quit, window close and update restart complete a released
active operation through its normal acceptance path before asking about unsaved work.
Canceling the save prompt keeps that accepted operation available to Undo. Failed
completion keeps the window open and the operation available for correction. Held
pointer gestures must finish first. New and Open into another window leave the
current window's tools and agent running, while Save and Close complete released
operations normally.

Close stops only that document's agent before the final unsaved-work prompt, so
final process writes are included. Cancel keeps the document open; a stopped agent
can be started again. Quit and update restart prepare documents sequentially and
close no windows until every document agrees. Cancel, a failed save, an unfinished
gesture or an unresponsive/crashed renderer aborts shutdown. Previously prepared
windows regain editing, and their accepted geometry/history remain intact. A busy
file operation in another window is never unlocked by canceled Quit.

On macOS, Finder/Open With, Dock file opening and the native Open Recent menu feed
the same deduplicated Open route. The bundle declares `.makeshift` and legacy
`.freac` documents, with a dedicated PEI build-plate document icon. Both the
document declaration and exported UTI reference the bundled ICNS; the application
and Dock keep their own icon. Closing the last document leaves the app available;
New/Open and Dock activation create a document window. The native Window menu lists document
windows. New windows cascade from the active window and use the remembered default
size. Launch restores all windows from the last successful Quit/update, with each
saved file's last saved camera and its window position/size; bounds are clamped to
an available display. Untitled windows restore blank. Individually closed windows
are removed from the restoration set. The former single-document preference is
read on first launch after upgrading. Preferences contain paths, folders and window
bounds, never geometry or Undo. Missing or invalid restored files are reported;
remaining files still reopen, with an untitled fallback if none can open.

Autosave, unsaved geometry/crash recovery and persisted Undo remain unimplemented.
The saved camera is a validated file-envelope field outside accepted geometry and
Undo. Navigation alone does not dirty the document; Save/Save As captures the current
view. Dirty state includes portable agent content as described below.

Standalone [web mode](web.md) uses the same archive codec with upload/download and
an optional browser save picker. New/Open protect unsaved changes; native filesystem
and dialog APIs stay behind the preload bridge. Browser session restoration remains
unimplemented; beforeunload cannot protect work from mobile tab eviction.

## Mesh export

STL, 3MF and STEP downloads use the current document name, replacing its
`.makeshift` or legacy `.freac` suffix with the export extension. Desktop export
save dialogs default to the drawing directory, or Documents for an unsaved drawing.
Browser download destinations remain controlled by the browser.

STL and 3MF export visible accepted solid bodies at their current world positions.
Both individual body visibility and the global body visibility toggle apply.
Sketches and temporary operation previews are excluded;
export is disabled during active interactions and with no visible bodies. No document or
Undo mutation occurs. Conversion/compression runs in a disposable browser worker,
shared by web and Electron; download uses the same host route as Save.

Both formats use the accepted kernel-derived face tessellation (current mesher
settings: 0.05 mm absolute linear deflection, 0.2 rad angular deflection). Export
welds coordinates within 1e-7 mm across faces, checks finite/nondegenerate triangles
and closed, consistently oriented edges, and reports failure instead of emitting
an open mesh. These are mesh integrity checks, not a general printability or
self-intersection certificate. There is no export-quality setting yet.

Binary STL stores float32 coordinates in millimeters; STL itself has no unit field
or separate-body semantics. 3MF explicitly declares millimeters, shares vertex
indexes and keeps one model object/build item per body in an OPC ZIP package per
the [3MF Core specification](https://github.com/3MFConsortium/spec_core/blob/master/3MF%20Core%20Specification.md).
Placement is baked into vertices. Exports contain geometry only, without printer,
material or slicing settings. Exact editable geometry remains in the Makeshift file.

## DXF sketch import and exchange menus

Top-level **Import** and **Export** dropdowns share the tool catalog's availability
and execution rules in desktop and browser builds. Import exposes DXF sketch,
STEP and mesh; Export exposes STL, 3MF and STEP.

**Import DXF sketch** reads ASCII DXF files up to 25 MB / 10,000 curves. LINE,
CIRCLE, ARC, LWPOLYLINE and ordinary 2D POLYLINE become editable sketch curves;
polyline bulges preserve circular arcs, including clockwise and major arcs.
Coordinates are local to the current planar workspace, or XY in Modeling.
Declared `$INSUNITS` are converted to millimeters; absent/unitless declarations
use millimeters and report that assumption. The import selects and frames the new
geometry, appends through DocumentOwner with fresh IDs, and is one Undo step.
Imported geometry supports ordinary selection, Move, curve editing and Save/Open.
Parsing runs in a disposable worker; Escape cancels reading/parsing before atomic
acceptance. Invalid/unsupported geometry leaves the document unchanged.

This is a planar model-space curve importer. Binary DXF, blocks/INSERT, splines,
ellipses, meshes, non-XY source coordinates/extrusion directions and fitted
polylines are rejected with an error. Explode blocks and convert unsupported curves
to ordinary 2D polylines in the source application. Text, dimensions and points are
omitted with a count; layers, styling and polyline widths are not retained (curves
represent centerlines). No source constraints are inferred.

The parser implements group-code semantics from Autodesk's
[LWPOLYLINE reference](https://help.autodesk.com/cloudhelp/2020/ENU/AutoCAD-DXF/files/GUID-748FC305-F3F2-4F74-825A-61F04D757A50.htm)
and [HEADER units reference](https://help.autodesk.com/cloudhelp/2026/ENU/AutoCAD-DXF/files/GUID-A85E8E67-27CD-4C59-BE61-4DC9FADBE74A.htm);
no upstream implementation code is copied.

## STEP import

**Import STEP** in Document & Edit accepts `.step` and `.stp` files up to 25 MB
from Modeling. OCCT reads exact solid geometry and converts declared units to
millimeters. Assembly instances become independent bodies at their placed world
coordinates; hierarchy, part names, colors and source feature history are not
retained. Imported faces and edges receive fresh document-local identities and
remain available to the ordinary solid editing tools and Makeshift Save/Open.

Reading and calculation block conflicting edits and support cancellation. A
successful import appends all bodies in one Undo step, selects them and frames
the camera around them. Existing bodies remain intact. Invalid files, failed root
transfers, open surfaces/curves, tessellation-only bodies and solids below the
kernel's minimum volume are rejected without accepting a partial import.

## STEP export

STEP exports the same visible accepted bodies and world placement as STL/3MF,
excluding sketches and temporary previews. The native OCCT writer produces AP242
with explicit millimeter units and separate body products. This is geometry
exchange, without Makeshift IDs, constraints, decorator code/settings, feature history,
entity names, colors or a product assembly hierarchy. Export does not change the
accepted document, dirty state or Undo.

When a visible body has decorators, a modal offers **Include decorators** or
**Exact bodies only**, plus Cancel/Escape. Including decorators runs the existing
mesh pipeline and writes each decorated body's entire final mesh as native AP242
tessellated geometry. Undecorated bodies retain exact BReps in that same file.
The warning explains that decorated bodies are meshes rather than smooth editable
CAD solids, and receiving apps may not support them. Do not substitute the nominal
solid as an alternative representation of the modified mesh.

Exact bodies only explicitly omits decorators and writes the underlying exact
solids for every visible body. It does not execute decorator code or require
decorator resolution. Including decorators retains the existing repair/missing-code
export failures. Hidden decorators do not cause a warning or block visible-body
export. There is no triangle-to-BRep conversion, analytic reconstruction of meshes,
or target-app compatibility certification in this increment.

Conversion runs in a disposable worker for decorator meshes and a cancellable
native child for STEP serialization. Temporary exact/mesh items come from one
captured accepted snapshot; later document edits cannot alter that export. Cancel
export stops mesh/STEP work and suppresses late downloads; a pending shared
geometry-refinement query may finish. The host APIs remain
behind the existing model transport; browser/WebKit and Electron use the same path.

## Drawing benches

Drawings with multiple benches or a renamed first bench use version 4. The
archive contains the ordered benches with stable IDs, names and exact geometry,
plus the selected tab and its camera at Save. Opening validates and prepares every
bench before publishing the drawing. Older drawings open as one bench named
**Bench 1**. A drawing with the default bench alone retains the existing format.
Switching tabs alone leaves the drawing clean.

Drawings containing smart objects use version 5. Each placement stores a source
bench ID and twelve row-major affine values. The source bench holds its own
exact geometry. Open validates every placement, including referenced bench IDs
and cycles, before publishing the drawing. Saving during an in-place edit
records the parent tab and its camera and includes accepted edits to the source.
STL and 3MF include decorators on visible placements, including nested links.
Export refines each decorated source once, generates its meshes in source coordinates,
then applies the placement transforms and reverses winding for reflections. Custom
code uses the source bench's session enablement. STEP offers the same decorator
choice for linked and local bodies. Exact export uses placed base solids.

## Portable agent workspace

Single default-bench saves with portable files or embedded decorator definitions use a
version-3 envelope. Older readers reject that version before loading active content.
Portable files use ZIP, while a drawing with only decorator definitions uses JSON.
The reader also accepts version-2 ZIP and version-1 JSON. `model.json`
contains the version-tagged accepted model (exact BReps, no display meshes),
`workspace/` carries project files and `conversations/codex/` carries only
`sessions/**/*.jsonl` and `archived_sessions/**/*.jsonl`. Drawings without embedded definitions or workspace files
continue using version-1 JSON. Browser upload/download preserves portable bytes even
without a terminal host; its codec runs in a disposable worker.

The host's AgentWorkspace owns these files independently of geometry Undo. Workspace
capture excludes symbolic links and special files without following or opening them.
Python environment directories identified by a regular `pyvenv.cfg` marker are
also excluded. These machine-local files remain on disk; they do not block Save,
dirty-state checks or Close and are not restored from an archive.
A recursive watcher updates dirty state; Save rescans all portable files. It checks inode, size
and modification/change times before/after reading and rescans the directory listing.
Changes during capture reject visibly, retaining the previous file and dirty state.
Writes after capture are detected by a further scan and remain unsaved. Save As keeps
the live workspace and process. New/Open/Close asks about unsaved changes and agent
termination, stops before a final saved capture, and rechecks after shutdown when the
initial document was clean. Cancel preserves the current data; cancel after stopping
may require Start again. A failed save never discards local workspace bytes.

POSIX harness launches verify their private terminal session before executing the
configured program. A quiet process keeps that session identifiable after natural
root exit; a private FIFO closes that member when the host exits. The host checks
its process-group and precise birth identity before
signalling the session's groups, including interactive shell jobs. Natural exit
also drains this cleanup. Exited/Start availability and final file capture wait for
it. The read-only `makeshift-agent-scope` helper reports OS process identity; it owns no
document and makes no termination decisions. This covers ordinary POSIX jobs;
programs that deliberately create another OS session are outside that scope.
Windows retains the existing ConPTY shutdown path and needs target verification.

The macOS adapter uses the group and birth fields declared in Apple's
[proc_bsdinfo](https://github.com/apple-oss-distributions/xnu/blob/f6217f891ac0bb64f3d375211650a4c1ff8ca1ea/bsd/sys/proc_info.h#L54-L77).
The Linux adapter reads session/group/start-time fields from
[/proc/pid/stat](https://www.man7.org/linux/man-pages/man5/proc_pid_stat.5.html).
These are OS interface observations; the launch gate, retained member and cleanup
policy are Makeshift's implementation. No upstream implementation was copied.

Open checks ZIP structure, expanded limits, CRCs, model validity and component signatures.
The desktop keeps imported workspace and conversation bytes in memory until the user opens
Agent and authorizes them. The host also checks direct start, attachment and recovery routes.
Choosing an empty workspace replaces the included workspace in the editing session. Saving
that session writes the replacement. An unopened workspace can pass through Save As.

Archives accept unique regular files, with portable paths, no links or special files,
no absolute/traversal/Windows device paths and no case-folded or file/directory conflicts.
Limits are 60,000 portable files and 2 GiB expanded model plus portable bytes. Directories
are implicit in file paths; empty directories and executable mode bits are not preserved.
The writer uses uncompressed ZIP entries; the reader also supports compressed entries.
Desktop and browser Open check the same encoded size before reading the file. ZIP
headers have a separate allowance derived from the file count and maximum UTF-8 path
length. Both readers enforce the same expanded limit as Save for ZIP and model-only
JSON. A failed size check happens before the destination write and preserves file
identity and Edited state. The limits keep the writer within classic ZIP size and
entry-count boundaries. The writer does not support ZIP64.

Each document gets its own local Codex home beside (outside) its workspace. Base
Makeshift configuration and auth are copied there at launch and synchronized locally on
Stop/restart. Only session JSONL records enter the archive; credentials, preferences,
SQLite indexes and caches do not. Resume selects the latest activity timestamp among
main CLI conversations, excludes subagent sessions, and invokes `codex resume UUID
--cd CURRENT_WORKSPACE`. It does not rewrite historical paths inside messages.
Unknown records remain intact; unsupported/missing metadata cannot select a resume ID.
This adapter is verified with Codex 0.155.1, not promised across arbitrary CLI versions.
Custom harnesses preserve workspace files, not external harness-specific chat stores.

Working directories are retained rather than deleted automatically. Agent Settings
provides Recover agent files: select a retained document folder and confirm importing
its files/conversations into the current document, preserving geometry and marking
it unsaved. Save then embeds the recovered content. Recovery also handles area 1 flat
workspace folders and selects matching session metadata from Makeshift's former shared
Codex home. It never imports personal Codex homes. Geometry autosave/crash recovery
and automatic recovery selection remain outside this increment.

## Sharing drawings and author trust

Settings → Security owns the local Ed25519 identity, public display name, OpenSSH SHA-256
fingerprint, downloadable visual fingerprint, and local trust decisions. The visual
fingerprint uses a grid of colored shapes for quick comparison. Signed trust and
publication prompts display the artwork and full SHA-256 fingerprint together.
On desktop, a modal window owns this prompt even while the drawing opens. Desktop private
key storage requires a protected system key store. The standalone browser wraps its
identity with a non-extractable AES key in IndexedDB. Private-key transfer uses a
passphrase-encrypted backup. The settings interface lets the user import a published
public key and remove individual author or content approvals.

The envelope carries independent signatures for the workspace and custom decorators.
The workspace digest covers each sorted path and its SHA-256 byte digest, including all
portable conversation and attachment entries. The decorator digest covers definitions,
sources, custom instances, bindings, saved settings/state and presets. Signatures bind
the format, content kind, digest, public name and key. Geometry and camera are outside
these signatures. An author name is self-asserted. The full fingerprint can be compared
with the author's independently published key.

An unchanged component retains its original signature or unsigned status across a save.
Changed imported content requires an explicit endorsement to publish under the local
key. The dialog names the previous signer and explains that signing vouches for the
whole component and can suppress warnings for recipients who trust the new signer.
Save unsigned and Cancel save are available. Broken signatures keep the component
disabled. A verified key can be trusted for one exact version or future versions of
that content kind. Approval leaves the existing runtime restrictions in effect.

Export without agent workspace writes a separate drawing, removing every portable file,
conversation and workspace signature. Custom decorators remain and the export warns
when any bench uses them. The decorator signature covers embedded content across
every bench, including inactive ones. Ordinary agent inspection projects geometry and summarizes
bundled definitions. Model names are limited to 96 printable Unicode code points.
Earlier names are migrated on file open. Model data, including a short label, can still
carry misleading text. Signatures attest who endorsed the content and do not verify
what it will do. A custom harness retains its configured permissions.

## Diagnostic fixtures

Capture fixture is available in production and preserves the active tool, preview,
accepted model and Undo. It writes a self-contained, timestamped JSON fixture under
the OS temporary directory (makeshift-fixtures), independent of the working directory.
Accepted/preview .makeshift sidecars remain available for local reproduction. The result
provides native Electron file drag, reveal, download and copy path; browsers download
the same JSON bytes. Native actions resolve only the last capture for that window,
never a renderer-supplied path. Captures are local, retained for attachment and subject
to OS temporary-file cleanup; they are never automatically uploaded.

## Makeshift naming compatibility

New saves use `.makeshift` and the `makeshift` archive tag. The readers also accept
the existing `freac` version 1 JSON and version 2 portable ZIP tags. Built-in
decorator IDs, browser preference keys and the macOS bundle identifier remain
stable. Existing desktop user-data directories are reused, keeping private agent
settings, workspaces, window size and the last-opened drawing. An explicit
`--user-data-dir` continues to take precedence. The former `freac` CLI command,
scripting global and agent connection environment names remain compatibility aliases.
Native SDK receipt names and recipe provenance retain their original vocabulary,
allowing the same audited SDK to be reused without changing its contents.
The earlier binary prototype format remains unsupported and unchanged.
