#include "pch.h"
#include "webview/dnd/DndResolveRegistry.h"

using namespace fb2k_dnd;

namespace {
const ResolveOwner owner{1, 10, 20, 30};
const ResolveOwner other{2, 10, 20, 30};
ResolveRecordPtr Accept(DndResolveRegistry& registry, const ResolveOwner& who, const char* id) {
    auto admission = registry.Admit(who, id, 0);
    EXPECT_TRUE(admission.error.empty());
    return admission.record;
}
}

TEST(DndResolveRegistry, CancellationDoesNotReleaseNativeSlot) {
    DndResolveRegistry registry;
    auto record = Accept(registry, owner, "one");
    registry.MarkDispatched(record);
    registry.Cancel(record, 1);
    EXPECT_EQ(record->status, ResolveStatus::Pending);
    EXPECT_TRUE(record->nativePending);
    EXPECT_EQ(registry.ReadError(record), "CANCELLED");
    EXPECT_EQ(registry.Release(record), "OPERATION_PENDING");
    EXPECT_EQ(registry.Admit(other, "two", 2).error, "BUSY");
    ASSERT_TRUE(registry.NativeReturned(record));
    registry.Finish(record, ResolveStatus::Cancelled, "", 3);
    EXPECT_TRUE(registry.Admit(other, "two", 4).error.empty());
}

TEST(DndResolveRegistry, ReleasedUnknownDispatchRemainsBusyUntilRealCallback) {
    DndResolveRegistry registry;
    auto record = Accept(registry, owner, "one");
    registry.MarkDispatched(record);
    registry.Finish(record, ResolveStatus::Failed, "OPERATION_FAILED", 10);
    EXPECT_TRUE(record->nativePending);
    EXPECT_TRUE(registry.Release(record).empty());
    EXPECT_FALSE(registry.Find(owner, "one", 20));
    EXPECT_EQ(registry.Admit(other, "two", 200000).error, "BUSY");
    EXPECT_FALSE(registry.NativeReturned(record));
    EXPECT_FALSE(record->nativePending);
    EXPECT_EQ(record->status, ResolveStatus::Failed);
    EXPECT_TRUE(registry.Admit(other, "two", 200001).error.empty());
}

TEST(DndResolveRegistry, LateCompletionCannotReviveFailureOrNotifyTwice) {
    DndResolveRegistry registry;
    auto record = Accept(registry, owner, "one");
    registry.MarkDispatched(record);
    registry.Finish(record, ResolveStatus::Failed, "OPERATION_FAILED", 10);
    ASSERT_TRUE(registry.TakeTerminal(record));
    EXPECT_FALSE(registry.NativeReturned(record));
    registry.Finish(record, ResolveStatus::Ready, "", 20);
    EXPECT_EQ(record->status, ResolveStatus::Failed);
    EXPECT_FALSE(registry.TakeTerminal(record));
    EXPECT_EQ(record->terminalAt, 10);
}

TEST(DndResolveRegistry, NativeCompletionStillOccupiesSlotDuringValidation) {
    DndResolveRegistry registry;
    auto record = Accept(registry, owner, "one");
    registry.MarkDispatched(record);
    ASSERT_TRUE(registry.NativeReturned(record));
    EXPECT_FALSE(record->nativePending);
    EXPECT_EQ(registry.Admit(other, "two", 1).error, "BUSY");
    registry.Cancel(record, 2);
    EXPECT_EQ(record->status, ResolveStatus::Cancelled);
    EXPECT_TRUE(registry.TakeTerminal(record));
    EXPECT_TRUE(registry.Admit(other, "two", 3).error.empty());
}

TEST(DndResolveRegistry, ExactDocumentOwnershipAndInvalidation) {
    DndResolveRegistry registry;
    auto record = Accept(registry, owner, "one");
    registry.MarkDispatched(record);
    for (const ResolveOwner changed : {other, ResolveOwner{1, 11, 20, 30},
             ResolveOwner{1, 10, 21, 30}, ResolveOwner{1, 10, 20, 31}}) {
        EXPECT_FALSE(registry.Find(changed, "one", 0));
    }
    registry.Invalidate(owner);
    EXPECT_FALSE(registry.Find(owner, "one", 0));
    EXPECT_EQ(registry.Admit(other, "two", 1).error, "BUSY");
    ASSERT_TRUE(registry.NativeReturned(record));
    registry.Finish(record, ResolveStatus::Cancelled, "", 2);
    EXPECT_FALSE(registry.TakeTerminal(record));
}

TEST(DndResolveRegistry, ReadyCancellationKeepsFirstTerminalExpiry) {
    DndResolveRegistry registry;
    auto record = Accept(registry, owner, "one");
    registry.Finish(record, ResolveStatus::Ready, "", 10, 4, 100);
    EXPECT_TRUE(registry.TakeTerminal(record));
    EXPECT_TRUE(registry.Find(owner, "one", 119999));
    registry.Cancel(record, 120000);
    EXPECT_EQ(record->terminalAt, 10);
    EXPECT_FALSE(registry.TakeTerminal(record));
    EXPECT_TRUE(registry.Find(owner, "one", 120009));
    EXPECT_FALSE(registry.Find(owner, "one", 120010));
}

TEST(DndResolveRegistry, AdmissionReservesMaximumResultNotOnlyReadyCount) {
    DndResolveRegistry registry;
    auto first = Accept(registry, owner, "one");
    registry.Finish(first, ResolveStatus::Ready, "", 1, 2048, DndResolveRegistry::kMaxResultBytes);
    auto second = Accept(registry, other, "two");
    registry.Finish(second, ResolveStatus::Ready, "", 2, 1, 1);
    EXPECT_EQ(registry.Admit({3, 10, 20, 30}, "three", 3).error, "RESOURCE_LIMIT");
    EXPECT_TRUE(registry.Release(second).empty());
    EXPECT_TRUE(registry.Admit({3, 10, 20, 30}, "three", 4).error.empty());
}

TEST(DndResolveRegistry, DocumentAndProcessRegistrationCapsIncludeTerminalStates) {
    DndResolveRegistry registry;
    for (int i = 0; i < 4; ++i) {
        auto admission = registry.Admit(i < 2 ? owner : other, std::to_string(i), 0);
        ASSERT_TRUE(admission.record);
        registry.Finish(admission.record, ResolveStatus::Ready, "", 0);
        if (i == 1) EXPECT_EQ(registry.Admit(owner, "extra", 0).error, "RESOURCE_LIMIT");
    }
    EXPECT_EQ(registry.Admit({3, 10, 20, 30}, "extra", 0).error, "RESOURCE_LIMIT");
    EXPECT_TRUE(registry.Admit(owner, "after-expiry", 120000).error.empty());
}

TEST(DndResolveRegistry, PendingNeverExpiresAndFailureCancellationPreservesReason) {
    DndResolveRegistry registry;
    auto record = Accept(registry, owner, "one");
    registry.MarkDispatched(record);
    EXPECT_TRUE(registry.Find(owner, "one", 10000000));
    registry.Finish(record, ResolveStatus::Failed, "PERMISSION_DENIED", 10000001);
    registry.Cancel(record, 10000002);
    EXPECT_FALSE(record->cancellationRequested);
    EXPECT_EQ(registry.ReadError(record), "PERMISSION_DENIED");
}

TEST(DndResolveRegistry, HandleAndByteReservationsAreIndependentLimits) {
    for (const auto& usage : {std::pair<std::size_t, std::size_t>{2048, 100}, {1, DndResolveRegistry::kMaxResultBytes}}) {
        DndResolveRegistry registry;
        auto first = Accept(registry, owner, "one");
        registry.Finish(first, ResolveStatus::Ready, "", 1, usage.first, usage.second);
        auto second = Accept(registry, other, "two");
        registry.Finish(second, ResolveStatus::Ready, "", 2, 1, 1);
        EXPECT_EQ(registry.Admit({3, 10, 20, 30}, "three", 3).error, "RESOURCE_LIMIT");
    }
}

TEST(DndResolveRegistry, HiddenStorageStillConsumesCapacityUntilPhysicallyReleased) {
    for (const std::string action : {"release", "cancel", "expire", "invalidate"}) {
        DndResolveRegistry registry;
        auto first = Accept(registry, owner, "one");
        first->storageRetained = true;
        registry.Finish(first, ResolveStatus::Ready, "", 1, 2048, DndResolveRegistry::kMaxResultBytes);
        auto second = Accept(registry, other, "two");
        registry.Finish(second, ResolveStatus::Ready, "", 1000, 1, 1);
        if (action == "release") EXPECT_TRUE(registry.Release(first).empty());
        if (action == "cancel") registry.Cancel(first, 2);
        if (action == "expire") registry.Expire(120001);
        if (action == "invalidate") registry.Invalidate(owner);
        EXPECT_EQ(first->retainedCount, 2048u) << action;
        const auto now = action == "expire" ? 120001 : 1001;
        ASSERT_EQ(registry.AdmissionError({3, 1, 1, 1}, now), "RESOURCE_LIMIT") << action;
        DndResolveRegistry::StorageReleased(first);
        EXPECT_TRUE(registry.AdmissionError({3, 1, 1, 1}, now).empty()) << action;
    }
}

TEST(DndResolveRegistry, HiddenEmptyStorageHasAPhysicalSlotLimit) {
    DndResolveRegistry registry;
    std::vector<ResolveRecordPtr> held;
    for (int index = 0; index < 4; ++index) {
        auto record = registry.Admit(owner, std::to_string(index), 0).record;
        ASSERT_TRUE(record);
        record->storageRetained = true;
        registry.Finish(record, ResolveStatus::Ready, "", 0, 0, 2);
        EXPECT_TRUE(registry.Release(record).empty());
        held.push_back(record);
    }
    EXPECT_EQ(registry.AdmissionError(owner, 1), "RESOURCE_LIMIT");
    DndResolveRegistry::StorageReleased(held.front());
    EXPECT_TRUE(registry.AdmissionError(owner, 1).empty());
}

TEST(DndResolveRegistry, StorageReleaseDoesNotInventNativeCompletion) {
    DndResolveRegistry registry;
    const auto record = Accept(registry, owner, "one");
    record->storageRetained = true;
    registry.MarkDispatched(record);
    registry.Finish(record, ResolveStatus::Failed, "OPERATION_FAILED", 0);
    EXPECT_TRUE(registry.Release(record).empty());
    DndResolveRegistry::StorageReleased(record);
    EXPECT_EQ(registry.AdmissionError(other, 1), "BUSY");
    EXPECT_EQ(record->retainedCount, 2048u);
    registry.NativeReturned(record);
    EXPECT_TRUE(registry.AdmissionError(other, 2).empty());
}
