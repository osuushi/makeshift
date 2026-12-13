#pragma once
#include "blends.h"

bool isPlanarCornerFillet(const BlendFace&);
std::optional<Result> offsetWithCornerFillets(const Operand&, const std::vector<TopoDS_Face>&, double);
