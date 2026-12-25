#pragma once

#include <cstddef>
#include <optional>
#include <vector>

namespace fb2k_dnd {

// The rows keep their relative order and land where position points, both in
// pre-move coordinates. order[i] is the current row that ends up at row i, as
// playlist_reorder_items takes it.
struct RowMovePlan {
    std::vector<std::size_t> order;
    std::size_t start = 0;  // first moved row after the move
    bool identity = false;  // the playlist would not change
};

// nullopt unless rows is non-empty, strictly increasing and within total, and position <= total.
inline std::optional<RowMovePlan> PlanRowMove(std::size_t total, const std::vector<std::size_t>& rows,
                                              std::size_t position) {
    if (rows.empty() || position > total) return std::nullopt;
    for (std::size_t i = 0; i < rows.size(); ++i) {
        if (rows[i] >= total || (i > 0 && rows[i] <= rows[i - 1])) return std::nullopt;
    }
    std::vector<std::size_t> unmoved;
    unmoved.reserve(total - rows.size());
    std::size_t before = 0;
    for (std::size_t row = 0, next = 0; row < total; ++row) {
        if (next < rows.size() && rows[next] == row) { ++next; continue; }
        if (row < position) ++before;
        unmoved.push_back(row);
    }
    RowMovePlan plan;
    plan.order.reserve(total);
    plan.order.insert(plan.order.end(), unmoved.begin(), unmoved.begin() + static_cast<std::ptrdiff_t>(before));
    plan.order.insert(plan.order.end(), rows.begin(), rows.end());
    plan.order.insert(plan.order.end(), unmoved.begin() + static_cast<std::ptrdiff_t>(before), unmoved.end());
    plan.start = before;
    plan.identity = true;
    for (std::size_t i = 0; i < total && plan.identity; ++i) plan.identity = plan.order[i] == i;
    return plan;
}

} // namespace fb2k_dnd
