#include "offset-corner-fillets.h"
#include "calculation-failure.h"
#include "edge-finish-construction.h"
#include "offset-geometry.h"
#include "planar-face-offset.h"
#include "planar-offset-prisms.h"
#include <BRepAdaptor_Curve.hxx>
#include <BRepAdaptor_Surface.hxx>
#include <BRepBuilderAPI_MakeEdge.hxx>
#include <BRepBuilderAPI_MakeFace.hxx>
#include <BRepBuilderAPI_MakeVertex.hxx>
#include <BRepBuilderAPI_MakeWire.hxx>
#include <BRepPrimAPI_MakePrism.hxx>
#include <ShapeUpgrade_UnifySameDomain.hxx>
#include <Standard_Failure.hxx>
#include <TopExp.hxx>
#include <TopExp_Explorer.hxx>
#include <TopTools_IndexedDataMapOfShapeListOfShape.hxx>
#include <TopTools_IndexedMapOfShape.hxx>
#include <TopoDS.hxx>
#include <algorithm>
#include <cmath>
#include <map>

namespace {
bool isPlane(const TopoDS_Face& face) {
    return BRepAdaptor_Surface(face).GetType() == GeomAbs_Plane;
}

bool includesFace(const std::vector<TopoDS_Face>& faces, const TopoDS_Shape& target) {
    return std::any_of(faces.begin(), faces.end(), [&](const auto& face) { return face.IsSame(target); });
}

const SourceEntity& sourceOf(const Operand& body, const TopoDS_Face& face) {
    const auto source = std::find_if(body.entities.begin(), body.entities.end(),
        [&](const auto& entity) { return entity.shape.IsSame(face); });
    if (source == body.entities.end()) throw GeometricFailure("Offset could not identify a corner support");
    return *source;
}

TopoDS_Face correspondingFace(const Result& result, const TopTools_IndexedMapOfShape& current,
                              const std::string& id) {
    TopoDS_Face face;
    for (const auto& candidate : result.predecessors) {
        if (candidate.id != id) continue;
        const auto index = current.FindIndex(candidate.shape);
        if (!index) continue;
        if (!face.IsNull() && !face.IsSame(current(index)))
            throw GeometricFailure("Offset would split a corner support");
        face = TopoDS::Face(current(index));
    }
    if (face.IsNull()) throw GeometricFailure("Offset could not continue a corner support");
    return face;
}

struct Corner {
    BlendFace blend;
    std::string id, firstSupport, secondSupport;
};

std::vector<Corner> affectedCorners(const Operand& body, const std::vector<TopoDS_Face>& selected) {
    if (selected.size() < 2 || !std::all_of(selected.begin(), selected.end(), isPlane)) return {};
    std::vector<Corner> corners;
    bool selectedPair = false;
    for (const auto& blend : recognizeBlends(body.shape)) {
        if (!isPlanarCornerFillet(blend)) continue;
        const bool first = includesFace(selected, blend.supports[0]);
        const bool second = includesFace(selected, blend.supports[1]);
        if (!first && !second) continue;
        selectedPair |= first && second;
        corners.push_back({blend, sourceOf(body, blend.face).id, sourceOf(body, blend.supports[0]).id,
                           sourceOf(body, blend.supports[1]).id});
    }
    if (!selectedPair) return {};
    return corners;
}

TopoDS_Edge cornerEdge(const TopTools_IndexedDataMapOfShapeListOfShape& adjacency,
                       const TopoDS_Face& first, const TopoDS_Face& second) {
    TopoDS_Edge edge;
    for (int i = 1; i <= adjacency.Extent(); ++i) {
        const auto& incident = adjacency.FindFromIndex(i);
        if (incident.Extent() != 2) continue;
        if (!(incident.First().IsSame(first) && incident.Last().IsSame(second)) &&
            !(incident.First().IsSame(second) && incident.Last().IsSame(first))) continue;
        const auto candidate = TopoDS::Edge(adjacency.FindKey(i));
        if (!edge.IsNull() || BRepAdaptor_Curve(candidate).GetType() != GeomAbs_Line)
            throw GeometricFailure("Offset could not recover a single straight corner edge");
        edge = candidate;
    }
    if (edge.IsNull()) throw GeometricFailure("Offset could not recover a corner edge");
    return edge;
}

// Between two planes, the removed volume of a straight corner fillet is
// the arc and its two tangents swept between the face's two circular ends.
std::optional<TopoDS_Shape> cornerWedge(const TopoDS_Face& face) {
    const auto axis = BRepAdaptor_Surface(face).Cylinder().Axis().Direction();
    std::vector<TopoDS_Edge> rims;
    for (TopExp_Explorer it(face, TopAbs_EDGE); it.More(); it.Next()) {
        const auto edge = TopoDS::Edge(it.Current());
        const BRepAdaptor_Curve curve(edge);
        if (curve.GetType() == GeomAbs_Circle && curve.Circle().Axis().Direction().IsParallel(axis, 1e-7))
            rims.push_back(edge);
        else if (curve.GetType() != GeomAbs_Line || !curve.Line().Direction().IsParallel(axis, 1e-7))
            return std::nullopt;
    }
    if (rims.size() != 2) return std::nullopt;
    const BRepAdaptor_Curve arc(rims[0]), opposite(rims[1]);
    const double sweep = std::abs(arc.LastParameter() - arc.FirstParameter());
    if (sweep < 1e-7 || sweep >= std::acos(-1.0) - 1e-7) return std::nullopt;
    const auto start = arc.Value(arc.FirstParameter());
    const auto end = arc.Value(arc.LastParameter());
    const auto center = arc.Circle().Location();
    const double radius = arc.Circle().Radius();
    const auto bisector = (gp_Vec(center, start) + gp_Vec(center, end)).Normalized();
    const auto tip = center.Translated(bisector * (radius / std::cos(sweep / 2)));
    const gp_Vec travel = gp_Vec(axis) * gp_Vec(center, opposite.Circle().Location()).Dot(gp_Vec(axis));
    // The other rim must be the same arc translated along the axis.
    for (double fraction : {0.0, 0.5, 1.0}) {
        const auto at = [&](const auto& curve, double t) {
            return curve.Value(curve.FirstParameter() * (1-t) + curve.LastParameter() * t);
        };
        const auto point = at(arc, fraction).Translated(travel);
        if (std::min(point.Distance(at(opposite, fraction)),
                     point.Distance(at(opposite, 1-fraction))) > 1e-7) return std::nullopt;
    }
    TopoDS_Vertex first, last;
    TopExp::Vertices(rims[0], first, last);
    const auto corner = BRepBuilderAPI_MakeVertex(tip).Vertex();
    BRepBuilderAPI_MakeWire wire(rims[0], BRepBuilderAPI_MakeEdge(last, corner).Edge(),
                                BRepBuilderAPI_MakeEdge(corner, first).Edge());
    const auto section = BRepBuilderAPI_MakeFace(wire.Wire(), true).Face();
    return BRepPrimAPI_MakePrism(section, travel, true).Shape();
}

Result sharpenCorners(const Operand& body, const std::vector<Corner>& corners) {
    auto shape = body.shape;
    auto origins = body.entities;
    TopTools_IndexedMapOfShape cornerEdges;
    for (const auto& corner : corners) {
        const auto wedge = cornerWedge(corner.blend.face);
        if (!wedge) throw GeometricFailure("Offset requires straight corner fillets with circular ends");
        TopExp::MapShapes(corner.blend.face, TopAbs_EDGE, cornerEdges);
        shape = booleanShape(shape, *wedge, corner.blend.outward > 0 ? "union" : "subtract", origins);
    }
    ShapeUpgrade_UnifySameDomain unify(shape, true, true, false);
    TopTools_IndexedMapOfShape survivingEdges;
    TopExp::MapShapes(shape, TopAbs_EDGE, survivingEdges);
    for (const auto& entity : body.entities)
        if (survivingEdges.Contains(entity.shape) && !cornerEdges.Contains(entity.shape))
            unify.KeepShape(entity.shape);
    unify.Build();
    auto continued = origins;
    for (const auto& origin : origins)
        for (const auto& modified : unify.History()->Modified(origin.shape))
            if (modified.ShapeType() == origin.shape.ShapeType()) continued.push_back({origin.id, modified});
    std::vector<Result> results;
    solids(results, unify.Shape(), continued, {body.id});
    if (results.size() != 1) throw GeometricFailure("Offset could not recover the sharp corners");
    return std::move(results.front());
}

Result offsetSharpSupports(const Operand& body, Result result,
                           const std::vector<TopoDS_Face>& selected, double distance) {
    for (const auto& source : selected) {
        TopTools_IndexedMapOfShape current;
        TopExp::MapShapes(result.shape, current);
        const auto face = correspondingFace(result, current, sourceOf(body, source).id);
        std::vector<SourceEntity> origins;
        for (const auto& entity : result.predecessors) {
            const auto index = current.FindIndex(entity.shape);
            if (index) origins.push_back({entity.id, current(index)});
        }
        const Operand carrier{body.id, result.shape, std::move(origins)};
        auto moved = planarFaceOffset(carrier, {face}, distance);
        if (!moved) moved = planarOffsetPrisms(carrier, {face}, distance, true);
        if (!moved) throw GeometricFailure("Offset could not move a planar corner support");
        result = std::move(*moved);
    }
    return result;
}

Result restoreCorners(const Operand& body, Result result, const std::vector<Corner>& corners) {
    // Independent straight corners can have different original radii.
    std::map<double, std::vector<const Corner*>> byRadius;
    for (const auto& corner : corners) byRadius[corner.blend.radius].push_back(&corner);
    for (const auto& [radius, group] : byRadius) {
        TopTools_IndexedDataMapOfShapeListOfShape adjacency;
        TopExp::MapShapesAndAncestors(result.shape, TopAbs_EDGE, TopAbs_FACE, adjacency);
        TopTools_IndexedMapOfShape faces;
        TopExp::MapShapes(result.shape, TopAbs_FACE, faces);
        std::vector<TopoDS_Edge> edges;
        std::vector<SourceEntity> continuing;
        for (const auto* corner : group) {
            const auto first = correspondingFace(result, faces, corner->firstSupport);
            const auto second = correspondingFace(result, faces, corner->secondSupport);
            const auto edge = cornerEdge(adjacency, first, second);
            edges.push_back(edge);
            continuing.push_back({corner->id, edge});
        }
        result = constructEdgeFinish({body.id, result.shape, result.predecessors}, edges, radius, false,
                                     continuing);
    }
    return result;
}

void verifyCornerOffset(const Operand& body, const std::vector<TopoDS_Face>& selected,
                        const std::vector<Corner>& corners, double distance, Result& result) {
    TopTools_IndexedMapOfShape current, original;
    TopExp::MapShapes(result.shape, TopAbs_FACE, current);
    TopExp::MapShapes(body.shape, TopAbs_FACE, original);
    TopTools_MapOfShape matched;
    const auto rebuilt = recognizeBlends(result.shape);
    for (int i = 1; i <= original.Extent(); ++i) {
        const auto source = TopoDS::Face(original(i));
        const auto& id = sourceOf(body, source).id;
        const auto target = correspondingFace(result, current, id);
        if (!matched.Add(target)) throw GeometricFailure("Offset would merge corner supports");
        const auto corner = std::find_if(corners.begin(), corners.end(),
            [&](const auto& c) { return c.id == id; });
        if (corner != corners.end()) {
            const auto first = correspondingFace(result, current, corner->firstSupport);
            const auto second = correspondingFace(result, current, corner->secondSupport);
            if (std::none_of(rebuilt.begin(), rebuilt.end(), [&](const auto& blend) {
                    return blend.face.IsSame(target) && isPlanarCornerFillet(blend) &&
                           std::abs(blend.radius - corner->blend.radius) < 1e-7 &&
                           blend.outward == corner->blend.outward &&
                           includesFace(blend.supports, first) && includesFace(blend.supports, second);
                })) throw GeometricFailure("Offset could not preserve a corner fillet");
        } else if (includesFace(selected, source)) {
            offset_geometry::checkParallel(source, target, distance, "Corner fillet offset", true);
            result.selectedFaces.push_back(target);
        } else checkUnselectedSupport(source, target);
    }
    if (matched.Extent() != current.Extent())
        throw GeometricFailure("Offset introduced unrelated faces near the corner fillets");
    checkOffsetVolume(body.shape, result.shape, distance);
}
}

bool isPlanarCornerFillet(const BlendFace& blend) {
    if (BRepAdaptor_Surface(blend.face).GetType() != GeomAbs_Cylinder ||
        blend.supports.size() != 2 || !std::all_of(blend.supports.begin(), blend.supports.end(), isPlane))
        return false;
    const auto first = BRepAdaptor_Surface(blend.supports[0]).Plane();
    const auto second = BRepAdaptor_Surface(blend.supports[1]).Plane();
    return !first.Axis().IsParallel(second.Axis(), 1e-7);
}

std::optional<Result> offsetWithCornerFillets(const Operand& body,
        const std::vector<TopoDS_Face>& selected, double distance) {
    if (std::abs(distance) < 1e-8) return std::nullopt;
    const auto corners = affectedCorners(body, selected);
    if (corners.empty()) return std::nullopt;

    try {
        auto sharp = offsetSharpSupports(body, sharpenCorners(body, corners), selected, distance);
        auto result = restoreCorners(body, std::move(sharp), corners);
        verifyCornerOffset(body, selected, corners, distance, result);
        return result;
    } catch (const Standard_Failure&) {
        throw GeometricFailure("These faces cannot be offset while preserving their corner fillets");
    }
}
