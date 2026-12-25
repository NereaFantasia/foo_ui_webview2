#include "pch.h"
#include "window/WindowGeometryMath.h"

#include <algorithm>
#include <cmath>

namespace window_geometry {

namespace {

// 复刻 Win32 MulDiv 的取整语义（四舍五入，.5 远离零），但不依赖 Windows.h。
// 用 int64_t 中间量避免 value * numerator 溢出。
int MulDivRound(int value, int numerator, int denominator) {
    if (denominator == 0) return value;

    const std::int64_t product =
        static_cast<std::int64_t>(value) * static_cast<std::int64_t>(numerator);
    const std::int64_t den = static_cast<std::int64_t>(denominator);

    // 结果符号决定 .5 的取整方向：远离零。
    const bool negativeResult = (product < 0) != (den < 0);
    const std::int64_t absProduct = product < 0 ? -product : product;
    const std::int64_t absDen = den < 0 ? -den : den;

    const std::int64_t rounded = (absProduct + absDen / 2) / absDen;
    return static_cast<int>(negativeResult ? -rounded : rounded);
}

int NormalizeDpi(int dpi) {
    return dpi > 0 ? dpi : kBaselineDpi;
}

}  // namespace

int DipToPhysical(int dip, int dpi) {
    return MulDivRound(dip, NormalizeDpi(dpi), kBaselineDpi);
}

int PhysicalToDip(int physical, int dpi) {
    return MulDivRound(physical, kBaselineDpi, NormalizeDpi(dpi));
}

SizeClampResult ClampSize(int reqW, int reqH, int minW, int minH, int maxW, int maxH) {
    SizeClampResult result;
    result.width = reqW;
    result.height = reqH;

    bool hitMin = false;
    bool hitMax = false;

    // 步骤 1: 下限。min <= 0 视为该维度无下限。
    if (minW > 0 && result.width < minW) {
        result.width = minW;
        hitMin = true;
    }
    if (minH > 0 && result.height < minH) {
        result.height = minH;
        hitMin = true;
    }

    // 步骤 2: 上限。max <= 0 视为该维度无上限。
    // 在 min > max 的矛盾输入下，本步骤覆盖步骤 1 的结果（max 胜出）。
    if (maxW > 0 && result.width > maxW) {
        result.width = maxW;
        hitMax = true;
    }
    if (maxH > 0 && result.height > maxH) {
        result.height = maxH;
        hitMax = true;
    }

    result.clamped = hitMin || hitMax;
    if (hitMin && hitMax) {
        result.clampedBy = kClampedByBoth;
    } else if (hitMin) {
        result.clampedBy = kClampedByMin;
    } else if (hitMax) {
        result.clampedBy = kClampedByMax;
    } else {
        result.clampedBy = kClampedByNone;
    }

    return result;
}

ResizeRect ResizeFromEdges(const ResizeRect& start, int dx, int dy, const ResizeEdges& edges,
                          int minW, int minH, int maxW, int maxH) {
    const int requestedWidth = start.width + (edges.left ? -dx : edges.right ? dx : 0);
    const int requestedHeight = start.height + (edges.top ? -dy : edges.bottom ? dy : 0);
    const auto size = ClampSize(requestedWidth, requestedHeight, minW, minH, maxW, maxH);
    return {
        edges.left ? start.x + start.width - size.width : start.x,
        edges.top ? start.y + start.height - size.height : start.y,
        size.width,
        size.height
    };
}

ResizeRect FitToAspectRatio(const ResizeRect& proposed, const ResizeEdges& edges, double ratio,
                            int frameW, int frameH, int minW, int minH, int maxW, int maxH) {
    if (!(ratio > 0)) return proposed;

    // 以客户区宽为自变量，把最小、最大尺寸换成它的区间。由高换算的下限向上取整、上限向下取整，
    // 再由宽算回的高才不会越过原来的界。极端比例下限制在 kMaxExtent 以内，免得溢出 int。
    constexpr double kMaxExtent = 1 << 20;
    // 吸收 16 / 9 这类比例的浮点误差，免得整数结果被多取一像素
    constexpr double kRoundingSlack = 1e-6;
    double low = 1;
    if (minW > 0) low = std::max(low, static_cast<double>(minW - frameW));
    if (minH > 0) low = std::max(low, std::ceil(static_cast<double>(minH - frameH) * ratio - kRoundingSlack));
    double high = kMaxExtent;
    if (maxW > 0) high = std::min(high, static_cast<double>(maxW - frameW));
    if (maxH > 0) high = std::min(high, std::floor(static_cast<double>(maxH - frameH) * ratio + kRoundingSlack));

    const bool widthDrives = edges.left || edges.right;
    const int proposedClientH = proposed.height - frameH;
    const double requested = widthDrives ? proposed.width - frameW : proposedClientH * ratio;
    const double clientW = std::clamp(std::min(std::max(requested, low), high), 1.0, kMaxExtent);
    const int width = static_cast<int>(std::lround(clientW));
    // 只拖上下边且宽没被约束时，高保持用户拖到的值
    const int height = !widthDrives && clientW == requested && proposedClientH > 0
        ? proposedClientH
        : static_cast<int>(std::lround(std::clamp(clientW / ratio, 1.0, kMaxExtent)));

    const int windowW = width + frameW;
    const int windowH = height + frameH;
    return {
        edges.left ? proposed.x + proposed.width - windowW : proposed.x,
        edges.top ? proposed.y + proposed.height - windowH : proposed.y,
        windowW,
        windowH
    };
}

ResizeRect MoveIntoArea(const ResizeRect& rect, const ResizeRect& area) {
    return {
        std::max(area.x, std::min(rect.x, area.x + area.width - rect.width)),
        std::max(area.y, std::min(rect.y, area.y + area.height - rect.height)),
        rect.width,
        rect.height
    };
}

bool SizeMatchesWithinTolerance(int actual, int expected, int tolerance) {
    const int allowed = tolerance < 0 ? 0 : tolerance;
    const int delta = actual - expected;
    return (delta < 0 ? -delta : delta) <= allowed;
}

}  // namespace window_geometry
