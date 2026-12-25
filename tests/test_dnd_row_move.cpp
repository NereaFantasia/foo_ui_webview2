#include "pch.h"
#include "webview/dnd/DndRowMove.h"

using namespace fb2k_dnd;
using Rows = std::vector<std::size_t>;

TEST(DndRowMove, MovesABlockUpOrDownInPreMoveCoordinates) {
    auto plan = PlanRowMove(5, {4}, 1);
    ASSERT_TRUE(plan);
    EXPECT_EQ(plan->order, (Rows{0, 4, 1, 2, 3}));
    EXPECT_EQ(plan->start, 1u);
    plan = PlanRowMove(5, {2}, 0);
    ASSERT_TRUE(plan);
    EXPECT_EQ(plan->order, (Rows{2, 0, 1, 3, 4}));
    EXPECT_EQ(plan->start, 0u);
    plan = PlanRowMove(5, {0}, 3);
    ASSERT_TRUE(plan);
    EXPECT_EQ(plan->order, (Rows{1, 2, 0, 3, 4}));
    EXPECT_EQ(plan->start, 2u);
}

TEST(DndRowMove, ScatteredRowsJoinInOrderAndAppendUsesTotal) {
    const auto plan = PlanRowMove(5, {1, 3}, 5);
    ASSERT_TRUE(plan);
    EXPECT_EQ(plan->order, (Rows{0, 2, 4, 1, 3}));
    EXPECT_EQ(plan->start, 3u);
    EXPECT_FALSE(plan->identity);
}

TEST(DndRowMove, PositionsInsideOrBesideTheBlockChangeNothing) {
    for (std::size_t position : {1u, 2u, 3u}) {
        const auto plan = PlanRowMove(5, {1, 2}, position);
        ASSERT_TRUE(plan);
        EXPECT_TRUE(plan->identity) << position;
        EXPECT_EQ(plan->start, 1u);
    }
    EXPECT_FALSE(PlanRowMove(5, {1, 2}, 4)->identity);
}

TEST(DndRowMove, RejectsMalformedRows) {
    EXPECT_FALSE(PlanRowMove(5, {}, 0));
    EXPECT_FALSE(PlanRowMove(5, {2, 1}, 0));
    EXPECT_FALSE(PlanRowMove(5, {1, 1}, 0));
    EXPECT_FALSE(PlanRowMove(5, {5}, 0));
    EXPECT_FALSE(PlanRowMove(5, {1}, 6));
}
