# Standalone web mode

Founder direction, 2026-10-03: iPad-first access and a link people can try without
installing Makeshift. The web build runs locally in the browser, without a paired
computer. It shares the sketch/solid editor and existing touch/Pencil gestures.
The Agent tab explains how to open the drawing in a harness browser that supports WebMCP.
The page registers `makeshift_run` for inspection, on-demand API types and JavaScript modeling
through the existing document owner's script transaction. Each run uses an isolated QuickJS
worker with JSON modeling calls and commits as one Undo step. Cancellation or failure
discards the candidate. No provider credentials or Makeshift server are required.
`makeshift_bench` lists drawing benches in tab order with their stable IDs. Its
`inspect` action reads accepted geometry by bench ID, with an optional geometry ID.
`open` switches the editor through the ordinary bench controls so subsequent
`makeshift_run` calls operate on the opened bench.
`create` adds and opens a blank bench using the editor's automatic naming. It
returns the new ID as `activeBench`.
`makeshift_find_overhangs` accepts a world `up` vector such as `[0,0,1]`, optional
`angle` in degrees from the plate and optional body or smart object `ids`. It returns
the [desktop slope report](agent-shell.md) and four-view PNG as text and image
content, without writing workspace files. Threads and bridges can be false positives.

`makeshift_visibility` takes an `action` of `hide` or `show` and a list of sketch or
body `ids` from inspection. It changes the active view and returns the resulting
visibility of those entities. Visibility is outside geometry Undo and drawing saves.
`makeshift_workspace` lists, reads, writes, appends, copies, moves and removes files
relative to the drawing's `workspace/`. Directories are implied by file paths.
UTF-8 and base64 payloads support text and binary data. File edits participate in
unsaved-document checks and archive saves, outside geometry Undo.

Touch-capable browsers default to the iPad/Pencil interaction: Pencil edits,
one finger rotates, and two fingers pan/pinch/twist. The visible Camera/Pointer
toggle switches fingers between navigation and ordinary geometry editing, making
the editor usable without a stylus. The choice persists locally, outside document
Undo. Mouse/trackpad settings remain available for attached desktop input devices.

## Ownership and calculation

The existing TypeScript DocumentOwner owns the accepted document and snapshot Undo.
The browser model adapter clones requests/replies, preserving the same separation
between accepted data and renderer copies as the desktop transport. PlaneGCS and
the same adapted OCCT 7.9.3 calculator compile with pinned Emscripten 4.0.20.
They are stateless calculators in module workers; worker termination cancels a
calculation without replacing the document owner or losing accepted work.
One pending calculation per calculator and the existing owner edit gate still apply.

The WASM wrapper reuses the native calculator's JSON protocol and operation code.
OCCT and the C++ runtime form an Emscripten main module; Makeshift geometry
implementation is a separately linked side module in the same worker and memory.
A fixed protocol trampoline connects them. The solver remains a standalone module.
C++ exceptions remain enabled through standardized native WASM exceptions by
default. A separate JavaScript-exception build remains available for comparison
and compatibility investigation; see [build settings](../web-build.md#exception-runtime-and-profiling-builds).
Inputs use heap memory rather than the small WASM
stack. The web kernel uses one thread and requires neither SharedArrayBuffer nor
cross-origin isolation headers. Manifold and QuickJS use the existing browser WASM
paths for decorated mesh export and custom decorators.

## Loading and deployment

`build:web` produces only static files in `.build/web`. Relative URLs support a
GitHub Pages project subpath. The [startup screen](startup.md) remains visible while
the existing solver and OCCT workers load and answer empty, read-only warm-up
calculations. The first successful document read and draw completes readiness.
Mesh/JavaScript decorator
runtimes retain their own worker paths. WASM and generated glue have content hashes,
independent of editor code. OCCT/runtime and Makeshift geometry also have separate
content hashes: implementation changes that preserve the imported OCCT/runtime
interface leave the large download unchanged. The main module retains the symbols
required by the side module rather than exporting all of OCCT. Adding/removing API
usage, upgrading OCCT/Emscripten or changing compiler options may change its bytes.
All modules in a release use the same pinned compiler and exception ABI.
Unchanged modules therefore keep the same URLs across releases. Browser HTTP caching
follows the host's cache headers; there is no service worker or offline-install guarantee.

All build/test/release logic and release assets belong to the main Makeshift repo.
A separate Pages repository contains generated output on `gh-pages`, written with
a deploy key that grants access only to that repository. Its normal Pages branch
publication serves the files. The existing macOS update-feed deployment is untouched.
Web release publication is serialized. Pushes never force overwrite another writer.
Hashed assets from earlier deployments remain available for lazy loads in open tabs;
cleanup of that static asset history must be a deliberate maintenance action.

## Files and device limits

The File / Edit menu and ordinary keyboard shortcuts expose New, Open, Save and
Save As. Opening validates the existing `.makeshift`/legacy `.freac` archive through
the same document owner, including exact BReps. Opening preserves portable files
and conversations. First access to imported agent content uses the drawing's workspace
trust decision. Choosing an empty workspace discards the included agent files and
conversations. WebMCP file operations can only address paths under `workspace/`. Unsaved New/Open offers
Save, Cancel and Don't Save. A failed or cancelled save does not replace file identity
or the saved-content baseline. Browser close/navigation gets a beforeunload prompt
where the browser supports it.

Save stores a complete archive in IndexedDB on this browser and origin. First Save
asks for a name; subsequent Save updates the same drawing. Save As asks for a name
and creates an independent copy. Open shows the browser library, newest saved first,
with an Import file action. Imported files acquire a browser identity on first Save.
Names are labels; distinct drawings can share a name. The saved baseline and identity
change only after the storage transaction commits. Failed storage writes leave work dirty.
Import, Save, Download and workspace edits use the shared
[archive limits](persistence.md#portable-agent-workspace).
Available memory and the browser's storage quota can still limit large drawings.

Download drawing asks for a name and exports a portable copy through a file picker
where available, or a browser download in Safari. Download does not mark unsaved
browser changes clean. Camera and portable workspace bytes travel with both forms
of save; navigation alone is not an edit. Undo back to saved contents is clean.

Browser storage belongs to this browser profile and site; clearing site data removes
the library and private browsing may discard it. Downloaded copies remain the backup
and device-transfer route. There is no automatic recovery of edits since the last Save
after tab eviction or termination. The Home Screen manifest supplies a
standalone window and icon, without promising offline availability. Physical
Pencil/palm behavior and large-model memory limits require device review, even
when desktop WebKit tests pass.
