#include "pch.h"
#include "webview/dnd/DndReceiveRegion.h"

using namespace fb2k_dnd;

namespace {
ReceiveGrant Grant(std::int64_t version = 1) { return {version, "playlist", {10, 20, 110, 120}}; }
}

TEST(DndReceiveRegion, ContinuousMovementUsesTheWholeRegionAndDropCoordinates) {
    DndReceiveRegion region;
    ASSERT_TRUE(region.Request("q1", 100));
    ASSERT_TRUE(region.Answer("q1", Grant(), 101));
    EXPECT_TRUE(region.CanDrop({10, 20}, true, 102));
    EXPECT_TRUE(region.CanDrop({109, 119}, true, 103));
    EXPECT_FALSE(region.CanDrop({110, 30}, true, 104));
    EXPECT_FALSE(region.CanDrop({30, 120}, true, 104));
    EXPECT_FALSE(region.CanDrop({9, 30}, true, 104));
    EXPECT_FALSE(region.CanDrop({30, 19}, true, 104));
    EXPECT_FALSE(region.TakeDrop({110, 30}, true, 105));
    EXPECT_FALSE(region.TakeDrop({50, 50}, true, 106));
}

TEST(DndReceiveRegion, LateOrLostQueriesNeverExtendAuthorization) {
    DndReceiveRegion region;
    ASSERT_TRUE(region.Request("q1", 100));
    EXPECT_FALSE(region.Answer("other", Grant(), 101));
    EXPECT_FALSE(region.Answer("q1", Grant(), 351));
    ASSERT_TRUE(region.Request("q2", 351));
    EXPECT_FALSE(region.NeedsQuery(601));
    ASSERT_TRUE(region.Request("q3", 602));
    EXPECT_FALSE(region.Answer("q2", Grant(), 603));
    ASSERT_TRUE(region.Answer("q3", Grant(), 604));
    EXPECT_TRUE(region.CanDrop({50, 50}, true, 852));
    EXPECT_FALSE(region.CanDrop({50, 50}, true, 853));
}

TEST(DndReceiveRegion, RevocationRetiresPendingRepliesAndAllowsOnlyNewLayouts) {
    DndReceiveRegion region;
    ASSERT_TRUE(region.Request("q1", 0));
    ASSERT_TRUE(region.Answer("q1", Grant(), 1));
    ASSERT_TRUE(region.Request("q2", 100));
    ASSERT_TRUE(region.Revoke(1));
    EXPECT_TRUE(region.Revoke(1));
    EXPECT_FALSE(region.CanDrop({50, 50}, true, 101));
    EXPECT_FALSE(region.Answer("q2", Grant(), 101));
    ASSERT_TRUE(region.Request("q3", 200));
    EXPECT_FALSE(region.Answer("q3", Grant(), 201));
    ASSERT_TRUE(region.Request("q4", 300));
    EXPECT_TRUE(region.Answer("q4", Grant(2), 301));
    EXPECT_TRUE(region.TakeDrop({50, 50}, true, 302));
    EXPECT_FALSE(region.TakeDrop({50, 50}, true, 303));
    EXPECT_TRUE(region.Revoke(2));
}

TEST(DndReceiveRegion, RenewalsCannotChangeTheTargetOrGeometry) {
    DndReceiveRegion region;
    ASSERT_TRUE(region.Request("q1", 0));
    ASSERT_TRUE(region.Answer("q1", Grant(), 1));
    auto changed = Grant();
    changed.bounds.left = 11;
    ASSERT_TRUE(region.Request("q2", 100));
    EXPECT_FALSE(region.Answer("q2", changed, 101));
    ASSERT_TRUE(region.Request("q3", 200));
    EXPECT_TRUE(region.Answer("q3", Grant(), 201));
    EXPECT_FALSE(region.CanDrop({50, 50}, false, 202));
    region.End();
    EXPECT_FALSE(region.Request("q4", 300));
    EXPECT_FALSE(region.CanDrop({50, 50}, true, 202));
}

namespace {
// The main window measured at 125 %: bounds 1181x1237, which Chromium reports as innerWidth
// 946 and innerHeight 990 with a 945.6 CSS pixel wide visual viewport.
const ReceiveView kView125{{100, 200, 1281, 1437}, 120, 1, 1.25};
const ReceiveCssViewport kViewport125{946, 990, 1.25};
}

TEST(DndReceiveRegionPixels, RoundedInnerSizeAtFractionalScaleStillMatchesTheView) {
    const auto pixels = ReceiveRegionPixels({20, 112, 925.6, 372}, kViewport125, kView125);
    ASSERT_TRUE(pixels.has_value());
    EXPECT_EQ(*pixels, (ReceiveRect{125, 340, 1257, 665}));
}

TEST(DndReceiveRegionPixels, FullWidthRectangleIsClippedToTheView) {
    const auto pixels = ReceiveRegionPixels({0, 0, 945.6, 990}, kViewport125, kView125);
    ASSERT_TRUE(pixels.has_value());
    EXPECT_EQ(*pixels, (ReceiveRect{100, 200, 1281, 1437}));
}

TEST(DndReceiveRegionPixels, MeasurementFromAnotherSizeOrScaleIsRejected) {
    EXPECT_FALSE(ReceiveRegionPixels({20, 20, 100, 100}, {949, 990, 1.25}, kView125));
    EXPECT_FALSE(ReceiveRegionPixels({20, 20, 100, 100}, {946, 987, 1.25}, kView125));
    EXPECT_FALSE(ReceiveRegionPixels({20, 20, 100, 100}, {946, 990, 1.5}, kView125));
    EXPECT_FALSE(ReceiveRegionPixels({20, 20, 100, 100}, {946, 990, 1.25, 1, 0, 0, 0, 8}, kView125));
}

TEST(DndReceiveRegionPixels, RectangleOutsideTheViewportIsRejected) {
    EXPECT_FALSE(ReceiveRegionPixels({20, 20, 947, 100}, kViewport125, kView125));
    EXPECT_FALSE(ReceiveRegionPixels({-1, 20, 100, 100}, kViewport125, kView125));
    EXPECT_FALSE(ReceiveRegionPixels({100, 20, 100, 100}, kViewport125, kView125));
}

TEST(DndReceiveRegionPixels, WholePixelScaleKeepsItsExactMapping) {
    const ReceiveView view{{0, 0, 1612, 976}, 96, 1, 1};
    const auto pixels = ReceiveRegionPixels({24, 160, 344, 340}, {1612, 976, 1}, view);
    ASSERT_TRUE(pixels.has_value());
    EXPECT_EQ(*pixels, (ReceiveRect{24, 160, 344, 340}));
}
