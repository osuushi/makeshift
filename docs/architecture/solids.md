# Materialized solids

Read for work in this area, not on every resume. [Architecture index](../architecture.md).
Later founder decisions override earlier proposals.
Cubic editing/projection (2026-09-16) supersedes any earlier spline exclusion.

## Solid tools and materialized bodies

Accepted and temporary solid meshes carry oriented normals evaluated from their
CAD surfaces at tessellation UV coordinates. Positions and normals share triangle
corner order; location and face orientation apply to both. Surface normals preserve
smooth shading independently of triangle layout and retain genuine sharp edges.
OCCT falls back to mesh normals where a surface normal cannot be evaluated;
legacy display data without normals retains renderer-side averaging. Rigid display
previews rotate normals without translating them. Normals are derived presentation
data and are regenerated from the exact body when opening a drawing.

Display meshing checks triangle area against exact trimmed-face area. If a coarse
boundary mesh overfills a face by more than 10%, boundary sampling is refined from
that face's area/perimeter scale and the whole shell is remeshed to keep adjacent
edges consistent. Interior surface deflection stays at the requested detail level.
A still-overfilled face rejects presentation instead of publishing overlapping
triangles. This prevents thin cavity rings from becoming disks that corrupt section
parity; it changes derived meshes, not accepted BReps or Undo history.

The first B1 increment separates the active workspace's sketch ID and plane frame
from the XY/XZ/YZ entry presets. Sketching owns point/curve/group selection;
Modeling owns typed whole-sketch or derived-profile selection. Plane equality is
not the identity of an explicitly entered sketch. Whole-sketch placement changes
only its orthonormal frame, preserving local curves and constraints; the existing
document owner validates and accepts that change as one snapshot Undo step.
Placement does not invoke the sketch solver or create dependencies on other objects.

Derived profiles use analytic boundary spans with immediate contained loops as
holes. Modeling hit tests use exact segment/circular ray crossings; triangulation
is only the highlight representation. Profile keys are temporary and selection
clears when accepted geometry changes. They are not persistent operation inputs.

Tangent profile holes must share native contact topology before sweeping. If
direct wire assembly reports intersecting wires, the temporary profile face is
constructed by subtracting the hole faces from its outer face, without added
Boolean fuzz. Every boundary and the result still validate; the result must be
one face with outer area minus the summed hole areas. Crossing/overlapping holes
therefore reject instead of being silently clipped. Straight crescent extrusion
supports either direction, symmetry, ordinary Boolean modes and document history.
Extrusion rounds the two tips of an internally tangent circular crescent before
sweeping. The founder approved visible relief for the 3D-printing-hobbyist target
on 2026-10-24. The default fillet radius is 0.01 mm, capped at 1% of the inner
radius and radial wall thickness for small parts; relief may remove at most 1%
of the original area. In the captured R10/R5 crescent it opens a roughly 1.24 mm
gap and removes less than 0.004% of the area. The preview, accepted body and
STL/3MF use the same rounded geometry; source sketch circles stay unchanged.
Ordinary annuli and finite gaps are not rounded. Existing saved singular bodies
are not silently rewritten; recompute their extrusion to get the relief.
The independent closed-mesh export guard remains in force.

A selected exact face can also contain INTERNAL edges, wires or vertices from
earlier edits. These remain accepted topology, but do not bound swept material.
The shared face-profile path for extrusion, revolve, path sweep and loft removes
removable INTERNAL entities from a temporary copied profile before construction,
preserving true outer/hole boundaries and the accepted BRep. Boundary preparation
does not relax geometry validation or repair invalid solids after sweeping.

B1 now uses a stateless OCCT 7.9.3 calculator for exact profile sweeps and Booleans.
The existing TypeScript document owner supplies current BReps and accepts the
whole candidate, including zero/multiple results, as one snapshot Undo step.

Settings → Experimental exposes **Fast trim checks**, off by default and saved
on the device. New standalone Subtract operations use this preference. `BodyBoolean.experimentalTrimFiltering`
is captured with the operation so reopening restores the choice. It runs OCCT's
original box filter first, then conservative cached trimming-aware UV-cell bounds;
uncertain pairs retain exact intersection processing. Fuzzy/contact tolerances
are unchanged. Failure or an invalid experimental result retries ordinary OCCT
processing before existing repair/validation. Other Boolean and automatic sweep
paths do not opt in. The native benchmark and focused model/UI tests cover the
shared implementation; broader geometry coverage and WASM runtime validation
remain necessary before changing the default.

Reported body volumes use adaptive integration of exact surfaces, with spline-span
quadrature for curved bodies. A nearby exterior reference plane along the shortest
bounding-box axis avoids unstable near-zero integrals on cut faces and limits
amplification of boundary tolerances. Planar bodies retain ordinary adaptive
integration. Nonfinite or failed integration rejects; tessellation is not a volume
source. Offset reversal, shell-cap differences, plane-cut conservation and rigid
placement are regression checks for these measurements.
The calculator reuses tight bounding boxes and surface properties of spline faces
with identical binary geometry, placement, trims and tolerances. Cold bounds and
source face areas can run on independent copies using the native thread pool.
Volume integration reuses each unchanged spline's signed flux when the integration
plane and projected reference point agree. Terms retain their face order. A separate
cache reuses signed mass and default-axis volume integrations of unchanged spline
solids. The face cache holds up to 512 entries and 16 MiB of keys, the solid cache
up to four entries and 8 MiB. Control hulls can reject disjoint thickness rays or
cap travel. Transform handles still use tight geometric bounds.

General offsets and shells prepare private copies of their inputs. When the exact
boundary and self-intersection checks succeed without changing any geometry or
tolerance, the calculator remembers that result for up to two source solids
(8 MiB of keys). Retargeting still checks the newly constructed solid.

On single-shell bodies, cap offsets and edge finishes can reuse a successful
intersection check on a group of distant faces. One binary key covers the group,
including shared edges and vertices. The kernel checks the faces near the edit
together with every face whose geometry or physical trim bounds could meet them.
A changed remote group or an inconclusive local check triggers the whole-solid
check. Boundary validity, trim-loop checks, orientation and volume keep their
ordinary edit-specific checks. An edge finish also requires a surviving face
image for each source face wholly outside the contour and generated finish region.
At an annular shoulder, a finish can meet a taper exactly when its material
fits inside the shelf. A finish extending beyond an unsupported wall is rejected.

Display meshes/outlines and planar frames derive from the exact geometry. Body
edge polylines use the active face triangulation's boundary nodes so curved
chords cannot sink beneath independently sampled surface triangles. Exact curve
descriptions and landmarks remain independent of display sampling; edges without
a face mesh retain curve sampling. Body results report `center` as the bounding-box
midpoint for widget placement and
nearby mesh coordinates, without a separate center-of-mass integration. Precise uniform-density
center of mass is a read-only `center-of-mass` query or
`makeshift.centerOfMass({body})` script call. Each calculator caches up to 16
exact-BRep results in memory; changed geometry misses, failed queries are evicted,
and closing the calculator clears the cache. These derivatives are not saved or
recorded in Undo. Agent inspection labels the ordinary center as a bounding-box midpoint.
Face eligibility uses its geometric surface, not how it was generated. Native operation
history supplies immediate face/edge correspondence; one-to-one continuations
retain IDs, while splits/merges receive new ones. Future label policy is deferred.
Thickness-guide visibility uses analytic plane/cylinder/sphere coordinates and
exact trimming checks. A projected point must actually lie on the support;
a distant stationary projection onto the opposite curved sector is not eligible.
Conservative projected bounds reject disjoint patches. The unchanged 11-by-11
sample grid is visited diagonally, with reverse sampling for small patches.
Exact target intersection and earlier/tied obstruction checks decide visibility;
per-body surface, classifier, sample and ray caches expire after presentation.
An exact hit on an identical ray can reject a farther candidate but cannot prove
visibility. No cap edges or faces are merged to accelerate presentation, and no
display triangle substitutes for an exact guide witness.
Use edge copies supported coplanar line/circular geometry into ordinary sketch
curves, attaching unambiguous endpoints by the existing creation rule. Body snaps
supply coordinates only; they create no body/sketch dependency. Hide bodies is a
view control for accessing covered sketches. A local Select face choice resolves
profile/face overlap. These are interaction state, not model relationships.
Accepting Extrude, Revolve or Loft hides each source sketch whose filled regions all
participate in that operation. Partial region coverage, previews, cancellation
and failed acceptance leave visibility unchanged. Open curves do not prevent
full region coverage. The sketch remains available through Show or reopening it
for editing. Undo reveals the automatically hidden source sketch and Redo hides
it again, in the same step as the sweep. The renderer uses the traversed operation
from the existing history; visibility remains per-window state outside Save/Open.
Save/Open serializes exact BReps with their verified topology identity envelope;
meshes are regenerated and no source sketch is replayed. Sketch-only data remains
ordinary curves/constraints. Opening validates a candidate before replacing work.

Every native edit and query sends the same reduced exact-body envelope: BRep plus
ordered face/edge IDs and signatures. Display triangles, polylines, measurements
and analytic descriptors stay out of that input. Replies have request-specific
contracts: queries return their own required fields, and only geometry operations
return materialization results (`inspect` has its own mode). The adapter validates
finite geometry, bounds, topology indexes and typed predecessor references before
exposing a reply. OCCT still owns shape feasibility; reply validation does not run
a second shape inspection. Immediate topology correspondence lives in the shared
body model layer for metadata continuation and is never archived.

Body drawing owns face meshes and feature-edge resources separately from style.
Each body submits ordinary feature edges as one line-segment buffer. Hard
sections filter the segments by topology, and edge highlights keep their own
drawables.
Hover, selection, section stencil ownership and visibility update existing objects.
A retained body object is a fast reuse check; transport copies compare actual
triangle/feature-edge inputs before reusing GPU geometry. IDs locate a drawable
but do not establish geometric equality. Changed presentation replaces geometry
and picking metadata while retaining materials when face/feature-edge counts
remain compatible. Newly created preview bodies use local display slots so fresh
model IDs do not force repeated shader setup; those slots carry no topology
correspondence. Count changes rebuild the drawable; removed bodies and view
disposal release its resources. Edge-finish previews
continue highlighting the accepted source chain when the candidate consumes it.

Straight extrusion from a sketch or planar face uses a visual reply while its
distance handle is captured, including Auto, Union, Subtract and Intersect.
An isolated outward circular cap adjoining a tapered or curved wall can draw its
translated disk and cylindrical wall directly during a drag. The renderer keeps
the distant meshes in a stationary batch. The cap's support plane and exact
body or face bounds must exclude any other eligible material from the sweep.
Sectioned views and X-ray use the kernel drawing. A pointer pause starts the
exact operation, and release immediately requests or completes the latest one.
Draft, twist and curved-face normal extrusion use complete previews. A kernel
visual result computes and validates the exact Boolean and meshes its faces. It
contains triangles, feature outlines, bounds, section plane frames and appearance
references, with no BRep, persistent topology IDs or editing metadata. Participants
hide the accepted bodies replaced by that visual result; cutting tools retain their
ordinary translucent display. Empty subtraction/intersection results are valid.
Thickness counterparts, face chains, blend recognition and exact edge landmarks
are built for the latest complete target instead. New-body extrusion sends only
bodies supplying selected faces to the calculator; sketch-only New sends no
existing BReps, regardless of document size or placement. Visibility and explicit
target lists also narrow the operands sent for Booleans. Face Offset and edge
finishes send the selected owners.

`ExtrudePreview` owns one serial calculation and one replaceable target. Pointer
release or a request to confirm a guide target completes the latest extrusion;
acceptance waits for that complete candidate. If that target supplied the visible
mesh, completion reads editing metadata from the retained solid. A newer undrawn
target computes its own geometry. The mesh stays visible during completion.
`DocumentOwner` clears any older acceptable candidate before a
visual calculation and cannot accept visual data. Cancellation retires both forms.
Visual drawing batches faces and outlines, separately retaining coplanar section
stencil ownership, and does not expose its display slots as pickable topology.

Renderer transport retains unchanged read-only source sketches and their ordered
collection. Region-fill invalidation follows that collection, visibility and view
scale, so changing only a solid preview does not reconstruct sketch regions or
X-ray masks. Any changed sketch content replaces the retained reference.
Unchanged read-only bodies and their collection are also retained across transport
copies so mesh-query caches survive preview replies. Reuse compares complete body
content, including presentation and topology metadata; an equal BRep alone is
insufficient. Changed bodies always replace the retained reference.

Held visual extrusion requests reuse the renderer's accepted snapshot. Successful
transport replies omit that unchanged document, returning the visual result and
current feedback; the backend's own view remains complete. Errors, full candidates,
completion, acceptance and ordinary API reads still return complete data. This is
an operation-specific transport optimization, with no document revisions or second
owner. Repeated empty selection-history writes are skipped only while their entire
baseline is unchanged; edits, navigation and document replacement invalidate that
reuse. Captured extrusion drags share sketch dragging's once-per-frame refresh so busy
notifications and preview publication do not each rebuild the same viewport.
Other solid controls retain synchronous refresh when revealing numeric fields
before transferring keyboard focus.

The founder's 2026-09-15 feedback opens planning of the first solid modeling loop
while further sketch work remains. The [sketch → solid → sketch proposal](../sketch-solid-loop.md)
develops these requirements into interactions, concrete model ownership and bounded
delivery increments. Consult the actual implementation before treating proposals
as delivered behavior.

The following are constraints on future design, not classes or frameworks to
implement during sketch work:

- A planar face is eligible as a sketch support because its geometry lies on a
  plane within model tolerance, irrespective of how the body was created. A face
  with holes still lies on a plane; its trimmed boundary is not the workspace's
  drawing limit. Straight edges can provide axes. Persistent attachment/remapping
  after a body edit is separate from geometric eligibility.
- A tool can consume multiple selected profiles/faces and produce multiple bodies.
  Cutting across the middle of one solid must be able to yield two solids. Empty
  results, touching results and disconnected results need explicit UX in that
  tool's plan. No general `one input -> one body` assumption in shared data.
- Extrude separates sweep distance from Boolean mode. U/S/I/N and the local widget
  select union/subtraction/intersection/new body; positive-volume overlap defaults
  to subtraction. Multi-profile/multi-face semantics, participant bodies and split
  outputs are acceptance cases before extrusion can be called complete.
- Founder decision, 2026-09-15: a visible sketch is an independently movable
  object. Sketching and modeling are distinct modes; limited sketch edits during
  modeling are deferred. Creating a body introduces no ongoing dependency on
  the visible sketch. Moving/editing/deleting it does not change existing bodies.
  This supersedes the earlier source-edit propagation requirement. Materialized
  exact bodies are selected: current geometry is authoritative, not a private
  recipe or executable generator. Face/edge identity and operation correspondence
  must support future labels without requiring construction-history replay. The
  solid-loop design records proposed split/merge semantics and deferred explicit
  post-processing; no scripting engine is authorized for B1.
- Extrusion remains an active adjustment until the user completes and exits it.
  Drag release and quantity edits update a temporary result, including split
  bodies; they do not commit a split or hand off to offset-face. Recompute from
  the original operation inputs, not by repeatedly cutting the previous preview.
  Completion accepts the valid result as one Undo step. Explicit cancel restores
  the original bodies; focus loss alone is not completion. Keep controls local
  and permit camera navigation so the interaction feels continuous. Specify the
  exact accept/exit, cancel and field-Enter gestures before implementation.
  Revolve gets an explicit axis, angle, input and adjustment design.
  [Loft](loft.md) uses multiple ordered sections. Their differing inputs are not extra fields
  bolted onto an extrusion-shaped operation record.
- The agent edits the same model through the same serialized entry points. Source
  access stays a requirement; terminal and remote-workspace implementation follows
  a useful manual editor.

Follow the current user request for the next implementation and founder review.
This design does not authorize a full application scaffold,
new solid tool, old-protocol expansion or background agent infrastructure outside
that agreed sequence.

## Visibility and operation eligibility

Hidden geometry is excluded from UI selection and sweep Boolean participation.
Extrude and Revolve pass the current visible body IDs separately from explicit
Boolean targets, so automatic overlap/contact detection and every chosen mode
ignore hidden bodies. The target picker lists visible bodies with their normal
entity numbers. The global Hide bodies toggle has the same eligibility effect;
a new sweep preview can still display while accepted bodies stay hidden.
Hidden entities remain listed with a Show control, but cannot be selected there.
Visibility remains window state, not document deletion or an Undo edit. Hidden
bodies retain their exact accepted geometry through operations and remain in
saved documents and whole-document exports.

## Sketch-plane cross sections

Entering a planar sketch workspace clips visible bodies at that plane and fills
its material cross sections. A read-only exact solid/plane intersection supplies
separate regions with holes; presentation triangles never define their boundaries.
Section and measurement queries share a serialized read-only kernel worker.
Plane/body/visibility changes invalidate sections; stale replies cannot install them.

In Select, hovering an uncopied section interior highlights that region. Clicking
copies its entire boundary, including holes, into the current sketch (or creates
one on that workspace), in one Undo step. Separate regions remain independently
clickable. Existing sketch handles/curves take picking priority; drawing tools and
navigation retain their gestures. Fully copied regions no longer intercept clicks.
With a manual cut active, capture is available only when that cut is coplanar with
the sketch. The visible manual-cut controls explain the mismatch and let the user
turn it off. Queued presentation frames do not clear section hover; camera
transitions and navigation still do.
The copied curves are independent, editable ordinary sketch curves with joined
endpoints. Lines/circles/arcs remain analytic; other curves use the existing
0.001 mm bounded cubic approximation. Section endpoints use shared native vertices
projected onto the plane, preserving connectivity across independently evaluated
edge curves. Endpoint corrections consume the existing conversion budget; sketch
region tolerances remain unchanged. Bodies are unchanged and no dependency is
created. Hidden bodies contribute no caps or click targets. The cap itself is
transient view geometry and creates neither a saved object nor an Undo entry.
Whole-body selection tints its section pattern blue and deselection restores its
assigned palette. Overlap-chooser hover keeps its amber tint while active.

## Body appearance

Each body has an optional document-owned RGB color and alpha (0–1). Its Entities
actions menu's Color item opens Color and Opacity (%) fields; Apply accepts both in one Undo step,
while Cancel/Escape leaves the document unchanged. Save/Open preserves appearance.
Geometry edits retain appearance by body identity or immediate operation origins;
copies and split pieces inherit it, and merged results use their first source.
Deleting bodies removes their appearance metadata in the same Undo step.

Surface alpha uses transparent drawing without depth/stencil writes. Outlines stay
visible and pickable even at zero alpha, so transparent bodies can be reselected.
Selection/hover still use the standard highlight colors with the body's alpha.
Section caps and decorator preview overlays retain their existing presentation.
Overlapping translucent surfaces use Three.js object sorting, not order-independent
transparency. Appearance is presentation metadata, not an exported mesh material.
