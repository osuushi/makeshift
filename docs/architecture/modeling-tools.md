# Selection-driven modeling tools

Read for work in this area, not on every resume. [Architecture index](../architecture.md).
Later founder decisions override earlier proposals.
Cubic editing/projection (2026-09-16) supersedes any earlier spline exclusion.

## Implicit revolution axes

Revolve picks straight sketch/solid edges, cylindrical faces (including partial
cylinders), or world axes. Explicit finite edges have priority, then the nearest
visible face's exact cylinder axis, then world axes. A planar face in front of a
cylinder does not expose the cylinder through it; hidden bodies do not participate.
The evaluated axis must lie in the section plane. Hover shows the implied center
axis and direction only for a valid candidate; leaving the canvas clears it.
Changing the axis allows selecting the same reference again and restores a fresh
preview. Inputs copy the evaluated native axis; no saved axis object or dependency
on the reference body is introduced. Existing angle/height, acceptance and Undo apply.

## Selection, operations and tools (founder decision, 2026-09-17)

Selection records ordered user targets. `selection-context.ts` derives complete
body coverage, partial faces and explicit edges from accepted stable topology IDs;
it does not replace that selection or own document data. A body token and all its
faces describe equivalent coverage. Redundant targets are deduplicated, preserving
first encounter order for Boolean operands and existing face order for face tools.

An operation is a document change with concrete targets and parameters. The typed
`OperationInputs`/`Resolution` contract in `operation-selection.ts` resolves current
selection to all required inputs or an unavailable reason. Toolbar eligibility,
shortcuts and operation controllers use this same resolution. Applicability does
not promise that every parameter value will succeed; the exact kernel remains the
geometry authority. Operation resolution never drops targets. Explicit tool entry
may narrow whole categories, or collect replacement inputs, under the
[selection-first entry](../design/tool-menu.md#selection-first-entry-2026-10-17) contract.

Planar Extrude and Revolve accept parallel supports with either normal orientation. The
first selected support sets the stored common extrusion direction. Interactive
Extrude chooses its positive side toward the viewer on entry (screen up at an
exactly edge-on view), then holds it through orbit and parameter edits. Distance
and twist convert together to the stored source-normal coordinates; draft and
sketch frames are unchanged. Reopen converts stored parameters to the current
viewer side without changing the result. Scripted operations retain source-normal
signed coordinates. Curved-face extrusion retains its material-outward direction.
Revolve uses the first support for its section
frame and requires its selected axis to lie in the section plane. Manual and script
paths use the same parallel-normal predicate. Nonparallel planar supports remain unavailable.
Curved-face Extrude uses the bounded normal-face route described below.

A tool is the interactive parameter-gathering and preview route for an operation.
`tool-policy.ts` owns the interactive tool IDs and default preference separately
from operation eligibility. Delete is immediate and has no ongoing tool. Move can
resolve to a body transform, component reconnection or both. Existing exclusive
interaction leases, temporary candidates and DocumentOwner acceptance remain the
only edit lifecycle; there is no new command framework or document owner.

Complete bodies prefer Move, partial face-only sets prefer Offset, explicit edges
prefer Fillet and profiles prefer Extrude, provided the preferred operation is
available. Mixed coverage has no automatic default, but can offer explicit tools.
Explicit choices survive preview replies; fresh selection restores the default.

Whole bodies and complete face coverage both expose rigid Move/Rotate, Duplicate,
Boolean, [Mirror](transforms.md#mirror-founder-approved-interaction-2026-09-20),
whole-body Delete/Cleanup, and applicable face operations. Offset expands
the coverage to its faces. Projection uses the same whole-body interpretation for
complete face coverage. Body selection does not implicitly select edges for Fillet
or Chamfer. Explicitly invoking either tool on faces converts their boundaries to selected edges and opens
the size control. Periodic seam edges, used twice in a face wire, are excluded from
that face's modeling boundaries; explicit edge targets retain kernel validation.
Mixed faces and explicit edges use raw selection encounter order,
deduplicating shared edges; Cancel preserves the resolved/expanded edge selection.
For Move/Delete, edges already covered by a whole body add no second edit.

Explicit Boolean, Duplicate, Mirror and Erode invocations expand selected solid
faces and edges to their owning bodies. Split bodies does the same for cutting
targets. Body order follows the first selected target of each body, and repeated
faces/edges contribute only one operand. Eligibility and operation inputs share
this interpretation; stale topology still rejects. Explicit tool entry can remove
whole sketch/profile categories before resolving inputs under the selection-first
entry contract above.
Boolean operand collection and Duplicate/Erode selection show complete bodies.
Move/Delete retain partial topology edits, Shell retains selected opening faces,
and face/edge operations retain their own input interpretation.

Mixed whole-body and partial face movement transforms the complete bodies rigidly
and reconnects the partial bodies, using the same translation/pivot/rotation. Mixed
whole-body and edge movement supports translation. A request computes all results
before one acceptance; failure leaves every accepted body unchanged. Partial faces
and edges together remain unavailable. Mixed Delete removes complete bodies/sketches
and heals remaining topology atomically; a failed heal removes nothing.

Refinement expands body tokens to faces where needed. Toggle-clicking a face of a
selected body removes that face and leaves the others selected; adding the missing
face restores complete-body behavior. The raw ordered selection remains inspectable.
Marquee release consumes its synthetic click before sketch-plane entry can run.

## Modifier refinement

Modeling viewport refinement uses Shift/Command/Ctrl-click addition and Option/Alt-click
subtraction. Fillet and Chamfer translate faces to their non-seam boundary edges
without requiring a second modifier. Removal subtracts even a partially selected
boundary; it never adds missing edges. Empty selection remains in the tool.
An unmodified background click accepts the current valid Fillet/Chamfer preview.

The active interaction exposes an optional refinement callback. Edge finishing
implements it using accepted topology, retaining size and mode, recalculating the
preview and including edge selection in local Undo. Command-drag still orbits.
Other preview controllers must implement this callback before they can refine
their inputs without completing the current edit; this is currently a limitation.

## Selection-driven modeling tools (founder decision, 2026-09-16)

In 3D, filled sketch regions default to Extrude, partial face-only selections to
Offset, complete bodies to Move, and edge-only selections to Fillet. “Sketch planes” in this
interaction means filled regions, not whole sketch objects or empty planes.
Mixed target kinds have no automatic editing tool. Show one tool's local handles
at a time; toolbar buttons and E/O/M/F explicitly choose Extrude/Offset/Move/Fillet.
Shift+F chooses Chamfer, Shift+R chooses Revolve. Shift+U/S/I choose Union/Subtract/Intersect,
Loft and Erode are available through Tools without keyboard shortcuts. Shared
shortcut metadata supplies Tools badges and dispatch. Released finish-capable foreign
tools can switch through ordinary acceptance; Extrude retains U/S/I as local Boolean
modes, including shifted keys. Held gestures, fields, search, terminal, key repeat and
composition retain keyboard ownership. L selects Line in both sketch and 3D views;
3D tool shortcuts must not override sketch tool bindings. Focused buttons permit
CAD letter shortcuts while retaining ordinary Space/Enter activation. Shift+O/M remain
compatibility aliases. Shift bypasses geometry snaps during captured gestures; grid
snapping retains its independent toggle. Fillet's local small icon button
switches to Chamfer and back, including recalculating an active candidate.
The edge-size control uses a capsule arrow with a rounded fillet or beveled chamfer contour;
the compact panel uses distinct corner icons in fixed Fillet, Chamfer order with
an active highlight, followed by accept and cancel. The size
field stays visible above the buttons, including at zero; a valid zero preview can
be accepted and restores the original hard edges when revising a finish operation.
Acceptance is
disabled without a valid nonzero change. Cleanup is a separate standalone tool. Unfocused sizes display four significant
digits without reducing model precision. Tab/Shift+Tab cycles visible numeric
fields in both modeling and sketch controls. The operation anchor stays at the nearest
displayed edge point from the last click among selected edges. Its outward direction
is the incident faces' normal bisector, evaluated from nearby oriented presentation
triangles. Its glyph keeps that outward rigid geometry frame. Pointer size follows
the resulting surface movement: increasing size cuts inward at convex edges and
fills outward at concave edges. Nearby interior presentation samples determine
that sign; conflicting, tangent, opposing or degenerate samples offer typed size
entry. The signed drag direction is projected into the viewport and normalized;
each gesture holds its initial direction. Orbit reprojects the widget. A view
directly along the movement axis also offers typed size entry until orbit reveals
a direction. The click anchor is UI state and clears when accepted body geometry changes.
A white capsule fill and near-black outline follow the
[orientable widget guide](../design/orientable-widgets.md). Blue hover and red
geometry-limit/rejection feedback supplement the contours. Dragging limits sizes
to verified geometry and retains its valid preview and acceptance behavior.
Fillet/Chamfer surface snap targets are calculated only after pointer movement
crosses the drag threshold. Clicking a handle to focus its numeric field must not
start a background search through trial finish sizes. Releasing or cancelling the
gesture cancels active and queued snap searches; their worker is independent of
measurements and the editing calculator.

Typed Offset, Fillet and Chamfer values request exact previews. An infeasible value
keeps its text and focus, clears the candidate, disables acceptance, and shows the
error inline in the local panel. Normal face offsets and edge finishes offer
**Find Nearest** to explicitly search toward the requested value from verified
geometry. Only that action or a drag can replace the field with a searched value.
Correcting the text always requests the new exact value, even after a prior search.
If OCCT builds an edge finish with invalid topology, the kernel makes one shape
repair pass and validates the repaired solid before offering a preview. A repair
that remains invalid still rejects the edit.

Fillet and Chamfer separate finish construction from trimming at enclosed cavities. Inner
loops on the selected edges' supporting faces identify connected cavity walls
and floors topologically, independent of their curve/surface types. The kernel
temporarily heals these interruptions, maps every selected spine through the
healing history, and builds all selected blends together on that carrier. Exact
Boolean differences verify that healing only filled cavities, isolate the original
voids, and trim them back out of the finished carrier. Thus holes intersect the
natural planar/conical/cylindrical/toroidal finish instead of producing transition patches or
premature radius limits. Straight and curved edges, multi-edge rims, notched
supports and blind pockets use this same path; there is no shape-specific cutter.
It also applies to current-geometry fillet and chamfer resizing. Source data and unambiguous
hole/wall identities continue through ordinary history mapping.
Operands with closed toroidal supports have their closed faces partitioned into
quarters before cavity extraction and trimming, then recombined afterward, with source precision checked
against every resulting pcurve. A failed trim gets one finer partition into eighths;
both attempts must pass identical validity checks. Original geometry and accepted
data stay unchanged during either attempt.
Original seam identities survive the intermediate partitions; original non-seam
boundaries remain protected during recombination. When resizing, support checks
compare the underlying surface rather than a temporary partition’s UV bounds. Chamfer
recognition resolves the underlying support pair when other bevels meet a strip
at its ends; equally plausible support pairs remain unrecognized.

If joint construction fails, an exterior rim with one unambiguous planar support
can be calculated on a temporary end section. Only the material removed by that
local finish is transferred back to the original solid. This preserves an existing
opposite-end finish and through holes even when their openings already cross a
round. The section is computed in the support's coordinate frame, so rotated
bodies follow the same path. Removed material must stay clear of the temporary
section plane; separate rim cuts must not overlap. The final solid must remain
manifold and conserve the original volume minus those disjoint cuts. Interacting
finishes still require joint construction, and ambiguous/non-exterior supports
retain the normal feasibility failure. No section faces become document geometry.

When a finish reaches an intervening shelf boundary, both Fillet and Chamfer can
consume that loop and terminate on the continuing wall. This applies to convex
cuts, concave fills and chamfer resizing on planar shelves with exact prismatic
supports. Construction extends the unchanged supports on a temporary carrier and
clips its removed/added material to the opposite wall. A sub-micron size correction
to the exact contact is permitted only after the existing complete-solid material
proof; it does not perform a nearest-feasible search or replace the typed field.
See [boundary consumption](solid-cleanup.md#finish-boundary-consumption-2026-11-08)
for the supported geometry and validation contract.

Every finish result also requires exactly two uses per non-degenerate boundary
edge (including both uses of a periodic seam), with connected face neighborhoods
at vertices. OCCT's ordinary/exact validity and self-intersection analyzers can
accept a three-face edge, so they do not replace these manifold checks. For a
cavity-trimmed finish, sampled boundary curves and trimmed surface interiors must
remain within the finished envelope and outside the cavity interior. A suspicious
point classification is checked against boundary-face distance at the same geometry
tolerance, since periodic seams and tangencies can be misclassified. This is a
bounded material sanity check, not a proof for arbitrary BReps. Failed checks
reject that candidate and retain the existing feasibility/preview behavior. Some
near-tangent combinations still reject; this construction does not guarantee every
mathematically valid fillet or chamfer can be built.

Selected opening rims are protected. Open boundary interruptions, unsupported
healing or spine correspondence, and feature groups whose removal also removes
material retain ordinary edge-finish construction. Material-adding finishes also retain
that path: finite recovered voids cannot establish how a bore should extend into
new material. All results must remain one validated solid; genuine support
consumption keeps existing feasibility clamping. Preview, Cancel, acceptance and
Undo retain their existing ownership.

Failed edge-chain validation keeps the Fillet/Chamfer control open with its error,
numeric focus and disabled acceptance; Escape/Cancel explicitly releases it.
For a linear extrusion of a nonrational cubic Bézier with an endpoint handle
collapsed onto its endpoint, finishing conditions a temporary BRep operand. It
moves only those handles along their limiting tangent by at most 1e-6 mm, updates
matching boundary/pcurves and recomputes edge smoothness. The Bézier convex-hull
bound limits support displacement to 1e-6 mm; endpoints stay fixed. Both the
conditioned operand and finished solid must pass normal geometry validation.
Accepted data changes only on acceptance, and Undo restores the original BRep.
This works from saved solid geometry without its source sketch. Unsupported
neighboring surfaces retain the original operand. On the captured thin Bézier
extrusion, the sharp vertical corners now round; rounding its complete top rim
still fails to find a feasible size. Smooth vertical junctions correctly reject.

Extrude and Offset share the outlined directional drawing and compact control card.
Extrude uses a lifted circular profile; Offset uses separated curved contours. Their signed
positive direction is the projected extrusion axis or material-outward face normal;
when viewed end-on, the existing upward drag fallback remains available. Each drag
holds its starting projection and scale. Distance fields remain visible at zero;
extrusion retains its draft row and fixed Boolean mode icons, followed by accept,
and cancel. Clean up is a separate selection tool. Offset defaults to absolute thickness for planar walls with a
directly reachable parallel face, or cylindrical/spherical walls with a directly
reachable concentric face in the same body. A labeled mode dropdown offers Thickness,
Radius and Offset where applicable; switching units preserves the preview. These
fields use at most three decimal places for generated text,
including focus and restored edits. Formatting does not round geometry or explicitly
typed values. Radius
sets the absolute cylindrical/spherical radius and defaults when no thickness reference
exists. Offset is the signed material-outward change. Multiple radius targets must
share a radius and orientation response. Positive radii/thicknesses are required.
Faces with neither measurement offer Offset only. Recognized fillet
resizing retains its radius control. A zero fillet radius heals the complete
recognized blend group back to its supporting edges. Equal-setback chamfers between
planar supports, and 45-degree chamfers between a coaxial cylinder and its cap,
offer a chamfer distance control derived from current geometry. It rebuilds the
chamfer at a positive distance and heals it at zero. A tangent chamfer strip
resizes and heals together when every face has the same recognized setback;
partially recognized strips retain ordinary Offset. Normal drag travel converts
to setback distance using the supporting angle; dragging past zero stops at the
hard edge. Failed healing rejects without changing accepted geometry. Healing
also applies to signed face Offset requests at the recognized finish's exact
zero-size endpoint: zero offset surface radius for fillets, or zero setback
for chamfers using their supporting angle.
The complete connected finish must reach that endpoint together. This can remove
multiple faces and their boundary edges while recovering the supporting intersection.
Removal retains body identity, selects affected bodies, and supports Cancel and Undo.
Unrecognized chamfers retain ordinary face Offset. Parallel non-concentric cylinders do not qualify.

When a body's selected faces are all planar and two meet across a recognized
cylindrical corner fillet, Offset moves the selected planes and rebuilds the
adjacent corner fillets at their original radii. Only the selected planes drive
the offset. This path supports straight fillets with matching circular ends
and preserves the continuing face identities. Offsets that cannot keep the
fillets and continuing supports use the ordinary invalid preview and limit
feedback. The preview remains temporary and acceptance is one Undo step.

The kernel sorts matching supports by normal separation, then checks exact trimmed
ray intersections from 11×11 parameter grids on both faces, excluding intervening faces.
Sampling the reference as well as the selected face recovers small recessed patches
that a coarse grid on the larger face can miss; the nearest such patch wins.
The distance is analytic; narrow facing regions can be missed by this conservative
sample search. The reference and conversion stay fixed through an edit. Multiple
selected walls must agree in thickness and signed response, and no reference may
belong to the expanded moving face set. Thickness must be positive. Existing kernel
validation and limit clamping still determine legal geometry; accepted edits and Undo
use the ordinary signed-offset operation, with no saved thickness constraint.
A complete one-face spherical shell can change radius through an exact centered
scale when the ordinary offset builder cannot process its closed shells. Only the
selected shell changes; stable topology correspondence, signed parallel-surface
checks, strict solid/interference validation and the existing volume checks apply.
When ordinary offset construction rejects a complete internal cylindrical wall
with circular rims on perpendicular planar faces, a local reconnection can
resize the bore. It keeps the depth and planar supports fixed, preserves the
existing face and edge topology, and verifies that the volume change matches
only the resized cylindrical region. Periodic seams may contain axial lines
and coaxial circular arcs left by Boolean edits. Reconnection preserves shared
seam endpoints and uses the final solid's face orientations for offset validation.
Draft display rounding does not change the driving value. Ordinary completion
preserves subdivisions; neither tool probes cleanup availability. Rejected extrusion
and rejected/clamped offset requests turn their arrows red. Sketch-entry actions sit
below the card so the larger arrow cannot cover them.

Offset consumes disappearing boundaries rather than stopping at an old extrusion
rib. For inward planar movement, a connected wall fully crossed by the moving plane
can merge with an adjacent wall on the same plane or cylinder before retrimming.
Unreached subdivisions remain intact. This preparation is temporary with the
gesture; reversal restores them, and acceptance remains one Undo step. Merged walls
receive new identities while the continuing selected cap remains selected.
The captured legacy defect with a short open seam whose endpoints were merged is
healed on those same supports, checking unchanged volume and continuing surfaces.
New offsets reject vertex tolerances above 2e-6 mm. This is bounded boundary
absorption, not general removal of arbitrary curved faces or permission to cross
complete body collapse.

For a single planar face that normal offset construction cannot rebuild, Offset
may use the existing boundary reconnection machinery. The selected support must
translate by the requested signed normal distance, every unselected support must
remain fixed, and the strict solid checks still apply. This permits lifting an
interior cup floor without adopting Move's neighboring-face warping behavior.
The ordinary offset path runs first to preserve contact merging.
If those paths fail for a single outward planar offset, a swept-material Boolean
fallback can fill a cavity and absorb contacted coplanar caps. It uses the same
finite-face contact rule, removes consumed walls, and unifies the resulting cap.
The cap plane moves by its signed normal distance while adjoining wall supports
continue unchanged. Straight oblique tubes continue along their existing generator,
not along the cap normal. Linear extrusion surfaces and degree-one B-spline control
rows certify that generator; unsupported curved supports reject this fallback.
Connected walls sharing that generator extend their existing trims from a common
stationary rim plane. This preserves wall topology through sheared or split tubes
and creates no join ring between the old wall and its continuation.
Complete conical walls perpendicular to the cap rebuild their circular intersection
at the new plane, changing its radius and area. Their cone supports remain fixed.
The resulting solid still passes interference, topology and tolerance checks.
Cylinder support comparison ignores reversal of its parameter axis, while retaining
the same angular, axis-line distance and radius tolerances.
Merged faces receive fresh IDs and remain selected. Contact is constructed at the
requested position, not approximated by the last successful bisection step.
Intentionally requested sub-contact steps remain exact; the 0.001 mm adjustment
budget does not mean snapping away real small features. A watertight solid with
an unintended residual ledge is still a failed operation outcome.

Offset also accepts verified nonanalytic supports, including spline bends and
existing offset surfaces. It prepares parameter correspondence on a deep copy,
uses local intersection joins to retain sharp caps, and reconstructs overly coarse
generated spatial boundaries from their pcurves. Every incident surface and curve
endpoint must agree within 1e-6 mm before conservative vertex bounds are tightened;
the final topology budget remains 2e-6 mm. Source geometry stays unchanged.
Every result face must correspond to a source face: selected supports match their
signed normal offset across C2 spans, unselected supports remain fixed, and continuing
face orientations agree. Exact BRep validity, positive volume/orientation, closed
boundaries, self-interference and minimum separation supplement the sampled checks.
This conservatively rejects unaccounted topology changes; it does not guarantee all
freeform offsets. Verified-limit search during drags or explicit Find Nearest can
be slow because each trial repeats native construction and validation.

An explicit tool choice survives geometry preview replies. A fresh selection
restores its default. Switching tools completes a valid operation through its
existing one-step Undo route; an untouched operation can exit without an edit,
and invalid pending geometry remains recoverable. Numeric fields retain ordinary
text input; Enter leaves the extrusion/revolution field before tool hotkeys apply.
Extrude stays active through drag release and never becomes Offset mid-operation.

The toolbar's **Modify selection** submenu removes edges/faces, keeps only either
type, adds incident faces from selected edges or incident edges from selected faces,
selects owning bodies, selects the boundary of the selected face set, and clears.
Expansion retains existing ordered targets and adds unique stable topology IDs;
it uses published face-edge incidence, not visual proximity. Boundary selection
replaces the set with exterior/hole boundary edges, excluding shared interior edges.
Selection changes do not mutate geometry or create document Undo entries. Refinement
first completes a released modal: commit valid settings or cancel invalid ones,
then resolve the new selection against accepted geometry.

## Delete faces and edges (founder decision, 2026-09-17)

Select solid faces/edges, then Delete/Backspace or **Delete** in the modeling tools.
Deletion calculates and accepts one closed-solid change immediately, with no modal
preview or confirmation. Undo restores it. During calculation other edits are
disabled and the ordinary busy indicator can appear; camera navigation remains
available. On failure, geometry and selection remain unchanged, the status shows
the reason, and the attempted operation and error remain in the unified history.
The user can revise selection and try again directly. Text fields retain ordinary
deletion. This supersedes the first modal deletion design on the same date.

Selected faces heal by extending neighboring surfaces, using current exact BRep,
not construction history. Select all relevant hole walls or pocket/boss walls and
floor/cap; fillet/chamfer faces can recover their supporting intersection. Edges
between matching supporting surfaces dissolve using scoped same-domain cleanup.
Other edges remove their incident face regions and reconnect the surviving
boundaries with ruled lofts (founder decision, 2026-11-15). Selected edges that share
faces form one region before reconstruction, so multi-edge deletion does not depend
on selection order. Each region must have two closed boundary loops. Circular
shoulders become conical transitions; polygonal loops can produce several loft
faces. The boundary curves stay fixed; tangency to neighboring faces and a global
minimum-energy surface are not imposed. Open-edge regions with one loop, regions
with more than two loops, boundaryless regions and invalid or self-intersecting
results reject without changing the document. No open-shell mode is implied.
Every selected face/edge must disappear;
partial healing and kernel warnings reject the rigorous repair candidate. Mixed selections heal
faces first, dissolve same-support edges, then reconnect surviving selected edges.
Partial-body healing across multiple bodies is atomic, each retaining one valid
closed solid and its body identity. Complete body coverage instead removes that
body directly, including when selected through all its faces.

DocumentOwner owns accepted data and history. Immediate kernel correspondence
retains one-to-one topology IDs; splits/merges get new IDs. Unrelated subdivisions
remain protected in edge dissolution, as with explicit cleanup. Loft replacement
faces get new IDs; unaffected faces and surviving boundary edges retain theirs,
including boundaries shared by two replacement regions. After acceptance,
selection becomes the affected bodies because removed topology no longer exists.
Save/Open stores the healed BRep, which remains available for ordinary later edits.

### Transition-band fallback (2026-11-08)

Only after rigorous face repair fails, Delete can replace a complete connected
annular band of selected faces with one planar shelf. Internal edges and periodic
seams are excluded from its two closed, unbranched boundary loops. At least one
loop must be planar. If both are planar, their planes must be distinct and parallel;
the outer loop, determined by planar nesting, anchors the shelf. Otherwise the sole
planar loop anchors it. Placement uses current geometry, not the height of a lost
historical shelf. Face count need not decrease: a conical transition can become an
annular plane while retaining the same number of faces.

The moving boundary is reconstructed on the shelf plane by continuing neighboring
supports. The initial exact domain is planar walls perpendicular to the shelf and
cylinders with axes normal to it; other moving supports or nonstraight neighboring
connectors reject. Stationary neighbors need not have these support types. Surviving
faces and edges retain one-to-one identities; the replacement shelf gets a new ID.
Projected loops must be disjoint and nested. Incomplete bands, coplanar loops,
nonparallel planar loops, consumed walls, lost correspondence, changed surviving
supports/orientations, open shells and self-interference reject. A successful
rigorous repair remains authoritative, including partial selections it can heal.
The fallback uses the same immediate, atomic acceptance and Undo behavior as Delete.

## Boundary reconnection (2026-09-17)

The founder chose shared boundary reconnection as the only edge/face movement
path, replacing the limited feature reconstruction and constrained edge prototype.
Move/M always allows neighboring faces to warp; there is no mode switch or
operation flag. Unexpected surface results will be addressed as they arise in use.
World-axis translation and an optional edge boundary-normal handle remain available;
faces also have rotation. No edge rotation or movement of partial faces and edges together yet.

Each gesture or typed quantity is one axis operation. Release retains a temporary
preview. Enter/check accepts one Undo step; Escape/cross cancels. Tool switching
finishes only a valid request. Invalid requests show a red gizmo, retain the last
valid image and disable acceptance; typed values are never silently clamped.
An explanatory refusal stays beside the movement controls until the value changes
or the edit ends. Dismissing workspace feedback or reading/capturing the document
does not clear this tool-local refusal, and rejected input never offers acceptance.
Camera navigation and pivot repositioning remain available.

There is one selection/neighborhood rule:

- Selected faces and edges move rigidly, including their boundaries/endpoints.
- A face whose complete non-seam boundary moves is carried rigidly too. A top rim
  and its enclosed cap therefore express the same movement in the tested examples.
- Shared edges are reconstructed once. An unselected straight edge connects its
  new endpoints; other partially moved curves blend endpoint displacement across
  their spline poles. Boundaries whose endpoints both move retain a rigid transform.
- Faces incident to moved vertices reconnect to those boundaries. Other faces and
  the outer boundary of the affected neighborhood stay fixed. There is no automatic
  feature classification, loop selection, remote propagation or sketch dependency.

Reconstruction is driven by boundary structure, not hole/boss/chamfer labels.
Coplanar boundaries produce a plane, retaining holes as trimming loops. Boundaries
that remain on their original cylindrical support retain that cylinder and its
trim loops; projected boundary parameters preserve the original periodic branches
and both seam occurrences. This allows a neck with a threaded lower boundary to
lengthen when its cap moves axially. Projection correspondence and resulting edge/
vertex tolerances must remain within 1e-6 mm. A periodic band with two closed
boundary edges otherwise uses a ruled connection. The rims retain their directions
relative to the source wire, including opposite natural analytic/spline parameter
directions. Segmented seams retain every requested edge and stationary junction;
both periodic branches are trimmed and checked against their spatial curves.
A nonplanar single loop uses a
fitted surface. This changes accepted BRep surfaces, not just the mesh.
The kernel checks fitting error against 1e-6 mm, sews within that tolerance and
requires one valid, positive, non-self-intersecting solid. Sewing history continues
face IDs; edge continuation requires length and bidirectional sampled-distance
agreement with the constructed boundary, with a bijection and unchanged topology.
These are bounded numerical checks, not certified global error/swept-path proofs.

Cylindrical wires are rebuilt in connected traversal order, checking each edge
addition. Storage order can contain nonadjacent edges; accepting only the builder's
final status can omit an earlier rejected edge and make ordinary cap lowering fail.

Only positional boundary continuity is requested. Tangency, original interior
curvature and surface fairness are not additional acceptance constraints. An
unselected curved neighbor may change substantially when refitted. Those outcomes
are subjects for founder review, not reasons to add shape-specific eligibility rules.
Zero movement returns the current geometry. A selected already-warped face still
moves rigidly; reopening does not require the operation that originally produced it.

The existing owner retains temporary preview, invalid recovery, one-step Undo and
Save/Open. Known limits: nonplanar faces with multiple boundary loops outside the
cylindrical-support/periodic-band cases, topology changes, and some unsupported/degenerate boundaries
still reject. Through-hole wall tilt currently hits the nonplanar multi-loop
limit; the removed analytic retrimming path no longer handles it. This does not
imply universal arbitrary-BRep movement support.
Hole/pocket/boss translation on planar stock uses this same path and preserves
flat attachments and unchanged outer stock boundaries in the verified examples.

## Known captured limitations

The captured 12-face deletion still exceeds the native 10-second deadline;
responsive cancellation does not mean that geometry can be healed.
Adding 1 mm to the top of the helically cut cylinder in
`tests/agent-revolve.mjs` rejects with `BRep_API: command not done`, preserving
accepted geometry. Neither case has a geometry fix established by the earlier checks.

The captured notched cylinder now shells inward/outward, but subsequently offsetting
its filleted interior floor by +0.2 mm still clamps to zero: the expanded tangent-face
chain fails the current check against joining distinct boundary endpoints. This remains a face-offset
limitation, separate from the shell's solid/boundary and export validation.

A local planar face Offset can preserve untouched geometry with inherited loose
vertex tolerances. Only vertices outside the edited boundary qualify: their
positions must remain within 1e-12 mm of the originals and their recorded bounds
must not increase. New or moved vertices keep the existing 2e-6 mm limit. This
is preservation of accepted geometry, not precision recovery; the usual support,
closed-solid, self-interference and boundary correspondence checks still apply.

## Loft

[Loft](loft.md) is an explicit tool for ordered filled regions and planar faces;
it does not replace the existing selection defaults. It can start with two or more
selected sections or with an empty selection for in-tool collection. Its local card
owns section order, correspondence and Smooth/Ruled controls, sharing the existing
Boolean targets and temporary acceptance lifecycle.

## Boolean operands

Union, Subtract and Intersect enter their actual controller with any selection,
including no selection. Their normal panel remains visible; a red requirement
under its controls names the next missing input. There is no separate selection
screen or Next action. Apply is disabled until a valid preview exists. Enter
with incomplete inputs leaves the tool open; Cancel or switching tools can leave
without an edit. Successful empty results remain explicitly labeled on Apply.

Faces/edges expand to their owning bodies, preserving selection order. Subtract
starts with the first preselected body as target and remaining bodies as cutters.
With no operands, the first click selects a target; the next selects a cutting
tool. New clicks fill a missing target role first, otherwise add cutters. Selected
body clicks cycle target → cutting tool → unselected. Each selected body has a
+/− widget anchored to it in the 3D viewport and a matching Entities-row button.
Either flips only that body's role without removing it. The viewport widgets
follow the original operands through previews and camera changes; overlapping
anchors are separated so enclosed bodies retain reachable controls. These buttons are absent outside Subtract. Changing one body never
reassigns any other body; zero targets, zero cutters and multiple targets are
representable. Red requirements explain incomplete combinations.

Each target is cut by all cutting tools independently in one temporary operation.
`BodyBoolean.targetIds` specifies the targets; older requests omitting it retain
the first-ID target convention. Accepted geometry, correspondence and document
Undo remain owned by DocumentOwner. Input roles and parameter edits use local
interaction history. Acceptance is atomic across targets.

Subtract viewport role controls use conservative projected operand bounds. Within
the viewport, placement minimizes overlap with other selected bodies first, keeps
role controls separate, then minimizes distance to the owning bounds center.
Only visible selected operands contribute obstacles; the accepted bodies remain
the placement reference while a Boolean preview is active.

Union/Intersect clicks toggle membership. Viewport picks and Entities rows remain
available throughout, including enclosed bodies. Reference planes do not intercept
operand picking, and empty-space clicks leave the tool open. Translucent blue
target/input surfaces and orange cutting tools with outlines reveal operands
through the preview; Entities use matching role colors.

The keep-originals choice displays Keep/Remove tools for Subtract and Keep/Remove
originals for Union/Intersect. Each mode remembers its last explicit choice in
local window preferences, including after Cancel. Preferences stay outside both
document and temporary interaction Undo. Subtract consumes every target and
optionally retains cutters; the other modes optionally retain all inputs.

Extrude, Revolve and Loft also show their generated tool with these translucent
surfaces and outlines during Subtract and Intersect, including automatic Subtract.
The displayed tool is the complete pre-Boolean sweep from the kernel. It remains
temporary, follows the displayed candidate (including a last valid preview), and
clears on acceptance, cancellation or switching to a result without a tool overlay.
It is never added to accepted bodies.

## Bounded normal face extrusion (2026-10-06)

Extrude/E also accepts supported curved solid faces. It constructs material between
those exact trimmed faces and their normal offsets, closing their boundary with new
faces. It does not expand selection to Offset's tangent neighbors. Pulling one of
two coaxial cylinder bands therefore creates an annular shoulder and changes only
that band's radius. Positive signed distance adds material through automatic Union;
negative distance removes it through automatic Subtract. The existing explicit
Boolean modes and targets remain available. Radius is the default quantity when
selected cylinders/spheres share a radius and orientation; Distance is signed
material-outward travel. Switching quantity preserves the candidate.

Planar faces and sketch regions retain their existing common-direction extrusion.
Curved-face normal extrusion requires face-only selection, and hides planar draft,
twist and symmetry controls. Mixed curved faces and sketch regions reject. Native
construction copies each selected face, builds and orients a closed layer, then
runs strict solid/interference/tolerance validation before the existing Boolean
path. Offset construction and self-intersection limits can still reject curved
faces or distances; failed requests do not alter accepted geometry. Preview,
release, acceptance, tool switching, Cancel and one-step Undo use the existing
Extrusion lifecycle. Bodies continue to store materialized BRep rather than a
feature dependency on the original face.
The offset surface carries face correspondence through the Boolean, retaining
one-to-one face identity and selection. New shoulder faces receive new identities.

A translated cap on a straight cylindrical extrusion carries internal periodic seam
subdivisions with the wall. The opposite parallel cap stays fixed; a single affine
shear/axial stretch defines the connecting walls. Collapsed or inverted results
reject. This applies to Move; Offset instead preserves adjoining supports.
