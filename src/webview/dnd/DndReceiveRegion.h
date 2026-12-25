#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <optional>
#include <string>

namespace fb2k_dnd {

struct ReceivePoint {
    long x = 0, y = 0;
};

struct ReceiveRect {
    long left = 0, top = 0, right = 0, bottom = 0;
    bool operator==(const ReceiveRect&) const = default;
    bool Valid() const { return left < right && top < bottom; }
    bool Contains(ReceivePoint point) const {
        return left <= point.x && point.x < right && top <= point.y && point.y < bottom;
    }
};

struct ReceiveView {
    ReceiveRect bounds;
    unsigned dpi = 96;
    double zoom = 1, scale = 1;
    bool operator==(const ReceiveView&) const = default;
};

// A receiving rectangle and the viewport the page measured it in, in CSS pixels.
struct ReceiveCssRect {
    double left = 0, top = 0, right = 0, bottom = 0;
};
struct ReceiveCssViewport {
    double width = 0, height = 0, devicePixelRatio = 0;
    double scale = 1, offsetX = 0, offsetY = 0, scrollX = 0, scrollY = 0;
};

// Maps the page's rectangle to screen pixels of view, or nullopt when the measurement does
// not belong to view. innerWidth and innerHeight are whole CSS pixels, and Chromium sizes
// its viewport by rounding the bounds up to whole DIPs: at 125 % a 1181 px wide view
// reports innerWidth 946, 1.2 CSS pixels more than the bounds. Two CSS pixels of slack
// cover that, and the rectangle is clipped to the bounds.
inline std::optional<ReceiveRect> ReceiveRegionPixels(const ReceiveCssRect& rect,
                                                      const ReceiveCssViewport& viewport,
                                                      const ReceiveView& view) {
    const double ratio = view.zoom * view.scale;
    const double width = static_cast<double>(view.bounds.right) - view.bounds.left;
    const double height = static_cast<double>(view.bounds.bottom) - view.bounds.top;
    const double slack = 2 * ratio;
    if (!std::isfinite(ratio) || ratio <= 0 || !std::isfinite(viewport.width) ||
        !std::isfinite(viewport.height) || !std::isfinite(viewport.devicePixelRatio) ||
        viewport.width <= 0 || viewport.height <= 0 || std::abs(viewport.devicePixelRatio - ratio) >= 0.0001 ||
        std::abs(viewport.width * ratio - width) > slack || std::abs(viewport.height * ratio - height) > slack ||
        viewport.scale != 1 || viewport.offsetX != 0 || viewport.offsetY != 0 ||
        viewport.scrollX != 0 || viewport.scrollY != 0 ||
        !std::isfinite(rect.left) || !std::isfinite(rect.top) || !std::isfinite(rect.right) || !std::isfinite(rect.bottom) ||
        rect.left < 0 || rect.top < 0 || rect.left >= rect.right || rect.top >= rect.bottom ||
        rect.right > viewport.width || rect.bottom > viewport.height) return std::nullopt;
    const ReceiveRect result{
        static_cast<long>(std::ceil(view.bounds.left + rect.left * ratio)),
        static_cast<long>(std::ceil(view.bounds.top + rect.top * ratio)),
        (std::min)(static_cast<long>(std::floor(view.bounds.left + rect.right * ratio)), view.bounds.right),
        (std::min)(static_cast<long>(std::floor(view.bounds.top + rect.bottom * ratio)), view.bounds.bottom)};
    return result.Valid() ? std::optional(result) : std::nullopt;
}

struct ReceiveGrant {
    std::int64_t version = 0;
    std::string target;
    ReceiveRect bounds;
    bool operator==(const ReceiveGrant&) const = default;
};

struct ReceiveQuery {
    std::string id;
    std::int64_t started = 0;
};

// The page must await retirement before changing a granted rectangle.
class DndReceiveRegion {
public:
    static constexpr std::int64_t kQueryIntervalMs = 100;
    static constexpr std::int64_t kGrantLifetimeMs = 250;
    bool NeedsQuery(std::int64_t now) const {
        return active_ && (!queried_ || now - lastQuery_ >= kQueryIntervalMs) &&
            (!query_ || now - query_->started > kGrantLifetimeMs);
    }
    bool Request(std::string id, std::int64_t now) {
        if (id.empty() || !NeedsQuery(now)) return false;
        query_ = ReceiveQuery{std::move(id), now};
        queried_ = true;
        lastQuery_ = now;
        return true;
    }
    bool Answer(const std::string& id, const ReceiveGrant& grant, std::int64_t now) {
        if (!active_ || !query_ || query_->id != id) return false;
        const auto started = query_->started;
        query_.reset();
        granted_ = false;
        if (now < started || now - started > kGrantLifetimeMs || !grant.bounds.Valid() ||
            grant.version <= retired_ || grant.target.empty() ||
            (grant_ && grant_->version > retired_ && *grant_ != grant)) return false;
        grant_ = grant;
        grantStarted_ = started;
        granted_ = true;
        return true;
    }
    bool Revoke(std::int64_t version) {
        if (version <= 0 || (grant_ && version < grant_->version)) return false;
        retired_ = std::max(retired_, version);
        granted_ = false;
        query_.reset();
        return true;
    }
    bool CanDrop(ReceivePoint point, bool copyAllowed, std::int64_t now) const {
        return active_ && granted_ && copyAllowed && grant_ && grant_->bounds.Contains(point) &&
            now >= grantStarted_ && now - grantStarted_ <= kGrantLifetimeMs;
    }
    bool TakeDrop(ReceivePoint point, bool copyAllowed, std::int64_t now) {
        const bool accepted = CanDrop(point, copyAllowed, now);
        End();
        return accepted;
    }
    void End() { active_ = false; granted_ = false; query_.reset(); }
    bool Active() const { return active_; }
    std::int64_t RetiredThrough() const { return retired_; }
    const std::optional<ReceiveGrant>& Grant() const { return grant_; }
    const std::optional<ReceiveQuery>& Query() const { return query_; }
private:
    std::optional<ReceiveQuery> query_;
    std::optional<ReceiveGrant> grant_;
    std::int64_t lastQuery_ = 0, grantStarted_ = 0, retired_ = 0;
    bool active_ = true, granted_ = false, queried_ = false;
};

} // namespace fb2k_dnd
