# Verification, setup and delivery

Read when this procedure is needed. [Process overview](../development-process.md).

## Bounded edge-finish fuzzing

After activating the repository's `.nvmrc` Node version and building the native
kernel, run `npx tsc -p tsconfig.test.json && node scripts/fuzz-edge-finishes.mjs`.
Optional arguments are case count (1–1000, default 160) and integer seed. Each
native call has a five-second deadline. The sweep varies hole sizes/positions,
near-tangent clearances, fillet/chamfer combinations and direct versus resized
finishes; accepted material is checked with independent cross-section integration.
It reports rejected candidates separately from incorrect accepted results and
writes reproducible parameters to `.cache/edge-finish-fuzz-results.json`.
The compact fixed seed regression runs in the normal model tests; the larger
sweep is an explicit investigation tool, not additional UI or CI matrix coverage.

## Captured face performance

Add `--split-depth 7` to time the identical edits on the full body and its end
split 7 mm behind the selected face. The benchmark requires the cut to preserve
that face and its rim. With `--reference`, every reply on each model is compared
against the corresponding reference build.

With the repository's Node version active, compare straight extrusion, inward
cut, signed face offsets and rim fillets on a captured planar face. Each edit
starts a fresh calculator and then varies the distance on the same body. The
runner times the first reply and the complete editable result and compares every
reply field when a reference build is supplied.

```sh
node tests/geometry-performance/run-face-edits.mjs /path/to/fixture.json --mm 1 --reference /path/to/previous/makeshift-kernel
```

## Test placement and cost

Founder decision, 2026-10-09: optimize test scope before buying CI capacity.
Default to fast unit tests. Use real native model tests for geometry and a small
Electron smoke plus focused integration regressions for the application boundary.
Do not prove every feature and every parameter combination through a browser.
A large test count or an exhaustive feature journey is not a delivery requirement.

The retired routine UI journeys already have lower-level coverage: curve creation,
constraints and transforms in `rectangle`, `circle`, `arc`, `bezier`, `point-links`,
`trim` and `scale` tests; solid operations in `body-*` and `plane-cut*`; mode/shortcut
combinations in `tool-switching` and `modeling-shortcuts`; layout families in
`widget-clearance`, `widget-viewport` and `orientable-frames`; decorator validation,
meshes and history in `decorator-*`; and Reopen state/topology in `reopen-*`.
These are `.test.ts` files under `tests/`, automatically included in the model gate.
The focused UI inventory keeps only the additional integration boundary checks.

Choose the lowest layer that can catch the failure:

| Behavior | Required test layer |
| --- | --- |
| Pure calculations, selection order, shortcuts, layout math, parameter validity | Unit test |
| Native geometry, topology, document ownership, persistence data, Undo/Redo matrices | Direct model/native integration test |
| App boot, preload sandbox, real pointer-to-native geometry, native file dialogs | Compact hidden Electron smoke |
| Escaped focus, event ordering, stale worker presentation, keyboard/menu dispatch or reload failures | One focused Electron regression |
| WebKit-specific layout, touch delivery or browser-only file/runtime behavior | A focused named compatibility case in that runtime |

Prefer extending an existing lower-level fixture over creating a second journey.
For a geometry bug, reproduce the captured model directly and compare independent
coordinates, dimensions, areas or volumes. Do not mock the solver and call that
geometry acceptance. Keep actual geometry and latency assertions intact.

Wait for the outcome under assertion. `appIdle` (with the older `settled` alias)
only guarantees calculator/camera/startup idle; `inspect` can intentionally inspect
an active preview. `previewActionReady` waits for a visible enabled acceptance
control after its background checks. `modalCompleted` additionally waits for the
interaction owner to exit, and belongs before accepted-document/Undo assertions.
New/Open routes must also observe document replacement. Use controlled completion
barriers for worker independence, rather than requiring one real calculation to
take longer than another.

A permanent UI regression needs a concrete failure and an explanation of why a
unit/model test cannot catch its boundary. Cover that failure once in Electron;
put the case matrix below the UI. A file named "regressions" that replays ordinary
creation, editing and adjacent tools is still broad feature coverage. Do not add
it to CI by default. Do not add repeated screenshots, reloads, save/reopen or
adjacent feature tours to every bug fixture. Retain these only when they exercise
the failure. Run one focused real pointer/keyboard route for changed interaction
wiring; run both a button and a shortcut only when their distinct dispatch matters.

`scripts/ci-ui-suites.mjs` owns the bounded PR regression inventory, reasons and
linked lower-level coverage. It has an aggregate timing budget and a suite-count
cap checked by `tests/ci-partition.mjs`. Adding a case normally means replacing or
narrowing redundant coverage, not adding another shard. A justified budget change
must be explicit and measured; do not pad timing estimates or bypass the inventory
with extra workflow steps. The same policy applies to unit tests: add a distinct
behavioral assertion, not tests mirroring implementation details.

The document-window lifecycle regression covers native window/IPC routing and
canceled application Quit, which document-owner tests cannot exercise. Section
regressions cover GPU composition, cavities, captured cap overlap/hover/selection,
distant-camera clipping, and localized X-ray masks. CPU geometry tests cannot
observe these escaped rendering failures.
The inventory permits 28 suites, totaling 591 seconds with the existing shard count.
The mesh-first movement and Offset/Fillet regressions cover real paint ordering,
numeric supersession and acceptance while metadata is pending. The surface case
also covers captured diameter typing through rejection, explicit nearest search,
and continued drag limiting. They measured
4.59 and 12.41 seconds in hidden macOS Electron, respectively; allocations of 10
and 15 seconds include startup/software-rendering headroom. Offset and Fillet
share one app session. These add 25 seconds to the previous 555-second budget;
they do not add shards or repeat a cross-browser matrix. Geometry and clamping
combinations remain in lower-level tests. Linux timings are not yet measured.
The transform entry regression includes escaped Tab focus, released body/sketch
widget refinement and cross-layer acceptance in the same app session. Its measured
18.2-second hidden macOS Electron run has a 20-second allocation (previously 14).
The six-second increase raised the aggregate budget to 586 seconds without adding
a suite or shard. The movement preview session now includes the escaped captured
edge-drag refusal/recovery case and measures 10.26 seconds in hidden macOS Electron.
Its allocation increases from 10 to 15 seconds, raising the aggregate to 591 seconds
with no additional suite or shard. Linux timing remains unmeasured. Geometry
calculations remain covered below the UI.
Feature-demo recording runs separately as one Linux job per recipe. Each uploads
its own media and manifest; the final `feature-demos` job requires all recordings,
checks their source/configuration and completeness, then validates the assembled
gallery and uploads the combined artifact. A failed recipe does not cancel others.
The three additional section cases were measured in hidden Electron on macOS:
X-ray mask/settings/resize/pinch 7.05s, distant-camera ink/fill 6.72s, and cap
overlap/selection/extrusion/chooser plus sketch-grid priority 11.40s. The X-ray route
including New/XY/circle frame freshness now measures 9.18s locally. The distant-camera
case also covers coplanar Project plane-hover fill and clearing (90,000 GPU pixels),
measuring 12.00s in hidden macOS Electron within its existing 15-second allocation. Their allocations are 20/15/20 seconds,
adding 55 seconds to the earlier 498-second inventory, with startup and software
rendering headroom. These are local timings, not Linux runner measurements.
Linux run 38146139847 measured partial sections at 23 seconds, section fills at
13 seconds and primitive handoff at 10 seconds; their allocations remain 30, 20
and 35 seconds. No existing coverage or assertion is removed.
Primitive handoff now also covers the captured back-view extrusion, orbit/reopen
and underside Cube/Cylinder/Cone creation. Hidden Electron on macOS measures
22.99 seconds; the existing 35-second allocation and suite count are unchanged.

Broad historical UI journeys remain available for targeted diagnosis in
`scripts/ui-review-suites.mjs` and `ui-review-routes.mjs`; they are not automatic
PR/release gates. Do not respond to a failing focused regression by launching the
entire historical suite in every runtime. Local UI helpers default to one runtime,
Electron when supported. Select a browser explicitly with `MAKESHIFT_TEST_BROWSER`
when investigating that browser. Explicit browser-only fixtures remain supported.

## Routine acceptance

For a focused change, run the affected lower-level tests and a small adjacent set.
Do not rerun the entire model/UI inventory after every edit. CI runs the complete
required gate once per pushed commit; repeat a local full run only when a changed
boundary or unresolved failure justifies it.

Run `npm run typecheck` and `npm run check` before native compilation. `test:setup`
checks launcher/setup and runtime selection; `typecheck:ui` covers the opted-in
JavaScript fixtures in `tsconfig.ui.json`.

`npm test` runs the complete unit/model inventory serially. CI balances it across
five Linux workers with `scripts/ci-model-tests.mjs` and measured file durations.
Each worker preserves `--test-concurrency=1`: concurrent native calculations can
exhaust the existing wall-clock limits. New test files remain included by default.
Only seven individually reproduced numerical/timing failures run on Mac, selected
by exact test names in `scripts/ci-model-suites.mjs`; the Mac gate requires seven
passes. Calculation limits and assertions remain unchanged.

The PR workflow builds each native runtime once and shares its executable archive,
preserving permissions and symlinks. Exact native caches include sources, recipes,
locked dependencies, platform/architecture and SDK/toolchain identity. Cache misses
build normally, SDK libraries are required, and native coverage assertions still
run on cache hits. Renderer and host TypeScript rebuild on every run.

Linux Electron installs system/display dependencies through
`scripts/ci-browser-deps.sh`, retaining three-minute setup limits, 30-second apt
network timeouts and two retries. It uses the npm-installed Electron binary and
does not download Chromium/WebKit browser binaries. The demo and web release
jobs use the same script. On hosted Ubuntu 24.04 runners, apt uses the image's
Ubuntu sources for browser libraries and ffmpeg, so a third-party feed outage
cannot block setup. Ubuntu package or browser installation failures still fail the job.

`npm run test:smoke` exercises the built hidden Electron app: sandbox, pointer-drawn
rectangle, real native extrusion, temporary preview, acceptance, Undo/Redo, renderer
reload and native Save/Open. It runs on Linux and Mac. `npm run test:regressions`
runs the focused Electron inventory; CI divides it into three serial Linux workers.
`test:ui` aliases the smoke; `test:electron` runs smoke plus focused regressions.
The old full sweeps require explicit `test:ui:extended` or `test:electron:extended`.
No general Chromium/WebKit/Electron feature matrix or second exhaustive Electron
sweep runs on every push. Unit/model coverage remains required for those features.

macOS retains Finder PATH/process setup regressions, native navigation and the
WebKit high-DPI narrow-header Settings regression. These are platform exceptions,
not authorization for another broad browser sweep. The seven model exceptions
cover filleted-sphere erosion/placement, captured erosion calculation limits,
captured plate-hole movement volume, spherical thickness signature and conic
projection validity. The erosion cancellation case still runs on Linux. Restore
an exception to Linux after resolving its reproduced failure; a single successful
probe does not establish that a timing failure is resolved.

Standalone WASM/browser release acceptance remains in `test:web`: Electron cannot
establish browser file behavior or a standalone WASM runtime. Desktop WebKit also
does not establish iPad touch/Pencil usability; actual device feedback remains
separate. Signing and notarization remain desktop release checks.

Linux Electron runs under Xvfb with SwiftShader and offscreen hidden windows.
`MAKESHIFT_TEST_FRAME_MODE=on-demand` preserves input/native/DOM behavior while
captures request fresh GPU frames. The demand-frame regression protects this test
mode. Ordinary application rendering is unchanged. Native navigation retains its
Mac fixture sequence because offscreen Linux navigation is not accepted.

The final `check` job requires every lane to succeed even if another fails or is
skipped; cancelled runs skip that job. Runtime artifacts expire after one day.
Every test owns and closes its app, native children, browser, profile and port,
including after failure. Visible apps are for founder review. Do not inspect or
control the founder's browser without asking; use owned isolated test sessions.
Report the actual runtime and route tested, including any unverified device gap.

## Setup, commits and handoff

The first reset increment delivers reproducible setup and one documented development
command. Use Node 24 and npm, with one checked-in lockfile. Do not depend on an
agent runtime's package manager, personal PATH, prebuilt ignored cache, or hidden
environment variables. A fresh-checkout test must demonstrate the instructions.
Mark planned commands as planned until they exist and have been run.

Review tracked **and untracked/ignored** workspace artifacts when touching setup.
Validate generated paths before downloads/builds. A clean Git status alone would
not have detected the malformed `${P0_CACHE_DIR:-` cache tree. Identify ownership
and dependencies before deleting any existing cache or user's saved work.

Commit small, working, reviewed units with purpose-based messages. Keep unrelated
changes separate, preserve existing user work, and leave the old prototype
recoverable in Git. Do not delete it or promise old archive compatibility as part
of writing a restart plan.

A product handoff states: what the user can now do, how to run it, a short review
route, the runtimes actually tested, known gaps, and the commit. A pass count alone
is not readiness. Update the relevant topic documentation for lasting behavior or
limitations;
keep transient checks and the immediate next action in the local brief.

Use the current user request to choose the next increment. Do not resume
the old pocket, archive or terminal agenda from an outdated ticket or handoff.

### Omnibus review from the worktree terminal

Prepare the integration worktree so the founder can reproduce the review app
with `npm run dev` from the worktree's embedded terminal. Complete the normal
dependency and native setup in that worktree before handing it off. From its
repository root, activate the version in `.nvmrc` with `nvm use`, then run:

```sh
npm run dev
```

Include the integration worktree path and commit in the handoff. If the chat's
terminal opens in another checkout, give the exact `cd` command. Use the standard
dev entry point for the initial review too. If the initial run uses a separate
profile or port, include those settings so the founder can resume that session.
Close the previous dev run before relaunching with the same port and profile.
