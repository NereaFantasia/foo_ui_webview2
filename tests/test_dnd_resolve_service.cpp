#include "pch.h"
#include "compat/fb2k_types.h"
#include "webview/dnd/DndResolveService.h"

#include <deque>

using namespace fb2k_dnd;
namespace {
namespace wire = api::dnd;
using json = nlohmann::json;

class FakeCollection final : public ResolveCollection {
public:
    std::vector<wire::ResolvedItem> items;
    mutable int names = 0;
    mutable int identityReads = 0;
    std::function<void()> onItem;
    std::function<void()> onMetadata;
    std::function<void()> onName;
    std::function<void()> onDestroy;
    ~FakeCollection() override { if (onDestroy) onDestroy(); }
    std::size_t Size() const override { return items.size(); }
    wire::ResolvedItem Item(std::size_t index) const override {
        ++identityReads;
        if (onItem) onItem();
        return items.at(index);
    }
    bool MetadataAvailable(std::size_t index) const override {
        if (onMetadata) onMetadata();
        return items.at(index).metadataAvailable;
    }
    wire::SuggestPlaylistNameResult SuggestName() const override {
        ++names;
        if (onName) onName();
        return {true, "suggested"};
    }
};

class FakeInput final : public ResolveInput {
public:
    std::vector<wire::ResolveHandle> added;
    std::function<void(ResolveNativeCompletion)> complete;
    std::function<void()> onDispatch;
    void Add(const std::string& path, std::uint32_t subsong) override { added.push_back({path, subsong}); }
    void Dispatch(bool, const ResolveOwner&, std::function<void(ResolveNativeCompletion)> callback) override {
        complete = std::move(callback);
        if (onDispatch) onDispatch();
    }
};

class StorageResource final : public std::pmr::memory_resource {
public:
    bool fail = false;
private:
    void* do_allocate(std::size_t bytes, std::size_t alignment) override {
        if (fail) throw std::bad_alloc();
        return std::pmr::get_default_resource()->allocate(bytes, alignment);
    }
    void do_deallocate(void* pointer, std::size_t bytes, std::size_t alignment) override {
        std::pmr::get_default_resource()->deallocate(pointer, bytes, alignment);
    }
    bool do_is_equal(const std::pmr::memory_resource& other) const noexcept override { return this == &other; }
};

class DndResolveServiceTest : public testing::Test {
protected:
    StorageResource storageResource;
    ResolveOwner owner{1, 2, 3, 4};
    std::int64_t now = 0;
    std::string ownerError;
    bool allowed = true;
    bool failEmit = false;
    bool failNormalize = false;
    bool failTimer = false;
    bool changeDocumentOnNormalize = false;
    int normalizations = 0;
    int validations = 0;
    int ids = 0;
    std::function<void()> onOwner;
    std::string captureError;
    int captures = 0;
    std::deque<std::function<void()>> queued;
    std::vector<wire::ResolveCompletedPayload> events;
    std::shared_ptr<FakeInput> input = std::make_shared<FakeInput>();
    std::unique_ptr<DndResolveService> service;
    void SetUp() override {
        ResolveHooks hooks;
        hooks.storageResource = &storageResource;
        hooks.now = [this] { return now; };
        hooks.newId = [this] { return std::to_string(++ids); };
        hooks.ownerError = [this](const ResolveOwner&) {
            if (onOwner) onOwner();
            return ownerError;
        };
        hooks.normalize = [this](const std::string& path) {
            ++normalizations;
            if (failNormalize) throw std::runtime_error("bad path");
            if (changeDocumentOnNormalize) ownerError = "NOT_FOUND";
            return path;
        };
        hooks.allowed = [this](const std::string&) { ++validations; return allowed; };
        hooks.newInput = [this](bool) { return input; };
        hooks.captureRows = [this](const ResolveOwner&, const wire::DndRowSource& rows) {
            ++captures;
            ResolveRowCapture captured;
            captured.error = captureError;
            captured.collection = Collection(rows.indices.size());
            captured.origin = {rows.playlistGuid, rows.contentVersion, {}};
            for (const auto row : rows.indices) captured.origin.rows.push_back(static_cast<std::size_t>(row));
            return captured;
        };
        hooks.schedule = [this](std::function<void()> task) { queued.push_back(std::move(task)); };
        hooks.expireAfter = [this](std::int64_t, std::function<void()>) {
            if (failTimer) throw std::runtime_error("timer unavailable");
        };
        hooks.emit = [this](const ResolveOwner&, const wire::ResolveCompletedPayload& event) {
            if (failEmit) throw std::runtime_error("document vanished");
            events.push_back(event);
        };
        service = std::make_unique<DndResolveService>(std::move(hooks));
    }
    void Drain() {
        while (!queued.empty()) {
            auto task = std::move(queued.front());
            queued.pop_front();
            task();
        }
    }
    json Start(wire::ResolveAsyncParams params) {
        json result;
        service->Resolve(owner, params, [&](api::Result<wire::ResolveAsyncResult> value) { result = value.ToJson(); });
        Drain();
        return result;
    }
    json StartPaths() {
        wire::ResolveAsyncParams params;
        params.paths = std::vector<std::string>{"E:\\music.wav"};
        return Start(params);
    }
    std::shared_ptr<FakeCollection> Collection(std::size_t count, std::size_t pathBytes = 20) {
        auto result = std::make_shared<FakeCollection>();
        for (std::size_t i = 0; i < count; ++i) {
            const auto path = std::string(pathBytes, 'x') + std::to_string(i);
            result->items.push_back({static_cast<std::int64_t>(i), path, path, 0, true});
        }
        return result;
    }
    void Complete(std::shared_ptr<FakeCollection> collection) {
        input->complete({collection, false, ""});
        Drain();
    }
};
}

TEST_F(DndResolveServiceTest, ShapeThenOriginThenPathValidation) {
    ownerError = "ORIGIN_DENIED";
    wire::ResolveAsyncParams invalid;
    EXPECT_EQ(Start(invalid)["code"], "INVALID_PARAMS");
    EXPECT_EQ(StartPaths()["code"], "ORIGIN_DENIED");
    EXPECT_EQ(normalizations, 0);
    EXPECT_EQ(validations, 0);
    ownerError.clear();
    allowed = false;
    EXPECT_EQ(StartPaths()["code"], "PERMISSION_DENIED");
    EXPECT_FALSE(input->complete);
    EXPECT_TRUE(events.empty());
}

TEST_F(DndResolveServiceTest, OwnedInputReservesBeforeAcquisitionAndDispatchesAfterReceipt) {
    const auto receipt = service->AcceptOwned(owner, [&] {
        EXPECT_EQ(service->AdmissionError(owner), "BUSY");
        return ResolveOwnedInput{input, {}};
    });
    ASSERT_TRUE(receipt.error.empty());
    EXPECT_FALSE(input->complete);
    EXPECT_EQ(service->State(owner, receipt.operationId).ToJson()["status"], "pending");
    Drain();
    EXPECT_TRUE(input->complete);
    EXPECT_TRUE(input->added.empty());
    EXPECT_EQ(normalizations, 0);
    auto collection = Collection(2);
    collection->items[0].subsong = 7;
    collection->items[1] = collection->items[0];
    collection->items[1].index = 1;
    Complete(collection);
    auto lease = service->Borrow(owner, receipt.operationId);
    ASSERT_TRUE(lease.lease);
    EXPECT_EQ(&lease.lease->Collection(), collection.get());
    EXPECT_EQ(lease.lease->Items()[1].subsong, 7);
}

TEST_F(DndResolveServiceTest, OwnedInputAcquisitionFailureReleasesReservationWithoutEvent) {
    const auto rejected = service->AcceptOwned(owner, [] {
        return ResolveOwnedInput{nullptr, "PERMISSION_DENIED"};
    });
    EXPECT_EQ(rejected.error, "PERMISSION_DENIED");
    EXPECT_TRUE(rejected.operationId.empty());
    EXPECT_TRUE(events.empty());
    EXPECT_TRUE(service->AdmissionError(owner).empty());
    EXPECT_TRUE(StartPaths()["success"]);
}

TEST_F(DndResolveServiceTest, DocumentLossBeforeOwnedDispatchNeverStartsNativeWork) {
    const auto receipt = service->AcceptOwned(owner, [&] { return ResolveOwnedInput{input, {}}; });
    ASSERT_TRUE(receipt.error.empty());
    service->Invalidate(owner);
    ownerError = "NOT_FOUND";
    Drain();
    EXPECT_FALSE(input->complete);
    EXPECT_TRUE(events.empty());
    ownerError.clear();
    EXPECT_TRUE(service->AdmissionError(owner).empty());
}

TEST_F(DndResolveServiceTest, ReentrantDocumentLossDuringAcquisitionKeepsStorageAliveAndRejects) {
    const auto receipt = service->AcceptOwned(owner, [&] {
        service->Invalidate(owner);
        return ResolveOwnedInput{input, {}};
    });
    EXPECT_EQ(receipt.error, "CANCELLED");
    EXPECT_TRUE(receipt.operationId.empty());
    EXPECT_TRUE(events.empty());
    Drain();
    EXPECT_FALSE(input->complete);
    EXPECT_TRUE(service->AdmissionError(owner).empty());
}

TEST_F(DndResolveServiceTest, OwnedNativeWorkRetainsReservationUntilRealCompletionAfterClose) {
    const auto receipt = service->AcceptOwned(owner, [&] { return ResolveOwnedInput{input, {}}; });
    ASSERT_TRUE(receipt.error.empty());
    Drain();
    ASSERT_TRUE(input->complete);
    service->Invalidate(owner);
    EXPECT_EQ(service->AdmissionError(owner), "BUSY");
    Complete(Collection(1));
    EXPECT_TRUE(events.empty());
    EXPECT_TRUE(service->AdmissionError(owner).empty());
}

TEST_F(DndResolveServiceTest, NativeWorkAndValidationBothRetainBusySlot) {
    ASSERT_TRUE(StartPaths()["success"]);
    EXPECT_EQ(StartPaths()["code"], "BUSY");
    EXPECT_TRUE(service->Cancel(owner, "1").ToJson()["nativePending"]);
    EXPECT_EQ(StartPaths()["code"], "BUSY");
    Complete(Collection(3));
    EXPECT_EQ(service->State(owner, "1").ToJson()["status"], "cancelled");
    ASSERT_EQ(events.size(), 1u);
    EXPECT_EQ(events[0].status, "cancelled");
    json page;
    service->Page(owner, "1", 0, 100, [&](auto result) { page = result.ToJson(); });
    Drain();
    EXPECT_EQ(page["code"], "CANCELLED");
}

TEST_F(DndResolveServiceTest, DispatchExceptionReturnsReceiptAndLateCallbackDoesNotReviveResult) {
    input->onDispatch = [] { throw std::runtime_error("unknown dispatch"); };
    const auto receipt = StartPaths();
    EXPECT_TRUE(receipt["success"]);
    EXPECT_EQ(receipt["status"], "pending");
    EXPECT_EQ(service->State(owner, "1").ToJson()["status"], "failed");
    ASSERT_EQ(events.size(), 1u);
    EXPECT_TRUE(service->Release(owner, "1").ToJson()["success"]);
    EXPECT_EQ(StartPaths()["code"], "BUSY");
    Complete(Collection(2));
    EXPECT_EQ(events.size(), 1u);
    EXPECT_EQ(service->State(owner, "1").ToJson()["code"], "NOT_FOUND");
}

TEST_F(DndResolveServiceTest, SynchronousAndDuplicateNativeCallbacksProduceOneTerminal) {
    input->onDispatch = [&] {
        input->complete({Collection(2), false, ""});
        input->complete({Collection(3), false, ""});
    };
    const auto receipt = StartPaths();
    EXPECT_TRUE(receipt["success"]);
    EXPECT_EQ(events.size(), 1u);
    EXPECT_EQ(service->State(owner, "1").ToJson()["count"], 2);
}

TEST_F(DndResolveServiceTest, NavigationAndPermissionChangesBetweenBatchesDenyDelivery) {
    ASSERT_TRUE(StartPaths()["success"]);
    input->complete({Collection(40), false, ""});
    auto callback = std::move(queued.front());
    queued.pop_front();
    callback();
    allowed = false;
    Drain();
    EXPECT_EQ(service->State(owner, "1").ToJson()["failureCode"], "PERMISSION_DENIED");
    EXPECT_EQ(events.size(), 1u);
    EXPECT_TRUE(service->Release(owner, "1").ToJson()["success"]);
    allowed = true;
    ASSERT_TRUE(StartPaths()["success"]);
    service->Invalidate(owner);
    Complete(Collection(1));
    EXPECT_EQ(events.size(), 1u);
    EXPECT_EQ(service->State(owner, "2").ToJson()["code"], "NOT_FOUND");
    EXPECT_TRUE(StartPaths()["success"]);
}

TEST_F(DndResolveServiceTest, NativeAbortAndResultLimitsHaveDistinctTerminalReasons) {
    ASSERT_TRUE(StartPaths()["success"]);
    input->complete({nullptr, true, ""});
    Drain();
    auto state = service->State(owner, "1").ToJson();
    EXPECT_EQ(state["status"], "cancelled");
    EXPECT_TRUE(state["cancellationRequested"]);
    ASSERT_TRUE(StartPaths()["success"]);
    Complete(Collection(2049));
    EXPECT_EQ(service->State(owner, "2").ToJson()["failureCode"], "RESOURCE_LIMIT");
}

TEST_F(DndResolveServiceTest, PagesAreContinuousBudgetedAndDoNotResolveAgain) {
    ASSERT_TRUE(StartPaths()["success"]);
    auto collection = Collection(60, 1500);
    Complete(collection);
    const int normalizedBefore = normalizations;
    std::int64_t start = 0;
    while (start < 60) {
        json page;
        service->Page(owner, "1", start, 256, [&](auto result) { page = result.ToJson(); });
        Drain();
        ASSERT_TRUE(page["success"]);
        EXPECT_LE(page.dump().size(), 64u * 1024);
        const auto count = page["count"].get<std::int64_t>();
        ASSERT_GT(count, 0);
        for (std::int64_t i = 0; i < count; ++i) EXPECT_EQ(page["items"][i]["index"], start + i);
        start += count;
    }
    json name;
    service->SuggestName(owner, "1", [&](auto result) { name = result.ToJson(); });
    Drain();
    EXPECT_EQ(name["name"], "suggested");
    EXPECT_EQ(collection->names, 1);
    EXPECT_EQ(collection->identityReads, 60);
    EXPECT_EQ(normalizations, normalizedBefore);
    json empty;
    service->Page(owner, "1", 9007199254740991LL, 256, [&](auto result) { empty = result.ToJson(); });
    Drain();
    EXPECT_EQ(empty["start"], 9007199254740991LL);
    EXPECT_EQ(empty["count"], 0);
}

TEST_F(DndResolveServiceTest, ReadingRechecksWholeResultAndInvalidatesReadyCollection) {
    ASSERT_TRUE(StartPaths()["success"]);
    Complete(Collection(5));
    allowed = false;
    json page;
    service->Page(owner, "1", 0, 1, [&](auto result) { page = result.ToJson(); });
    Drain();
    EXPECT_EQ(page["code"], "PERMISSION_DENIED");
    EXPECT_EQ(service->State(owner, "1").ToJson()["status"], "failed");
    EXPECT_EQ(events.size(), 1u);
}

TEST_F(DndResolveServiceTest, HandlesPreserveOrderSubsongAndHashCharacters) {
    wire::ResolveAsyncParams params;
    params.handles = std::vector<wire::ResolveHandle>{{"E:\\a#3.wav", 2}, {"E:\\a#3.wav", 2}};
    ASSERT_TRUE(Start(params)["success"]);
    ASSERT_EQ(input->added.size(), 2u);
    EXPECT_EQ(input->added[0].path, "E:\\a#3.wav");
    EXPECT_EQ(input->added[1].subsong, 2);
    Complete(Collection(0));
    EXPECT_EQ(service->State(owner, "1").ToJson()["count"], 0);
}

TEST_F(DndResolveServiceTest, NotificationFailureNeverReplacesAcceptedReceipt) {
    failEmit = true;
    input->onDispatch = [] { throw std::runtime_error("dispatch status unknown"); };
    const auto receipt = StartPaths();
    ASSERT_TRUE(receipt["success"]);
    EXPECT_EQ(receipt["operationId"], "1");
    EXPECT_EQ(service->State(owner, "1").ToJson()["failureCode"], "OPERATION_FAILED");
}

TEST_F(DndResolveServiceTest, NormalizationFailureUsesInvalidPathBeforeAcceptance) {
    failNormalize = true;
    EXPECT_EQ(StartPaths()["code"], "INVALID_PATH");
    EXPECT_TRUE(events.empty());
}

TEST_F(DndResolveServiceTest, TerminalTimerFailureDoesNotEscapeNativeCompletion) {
    failTimer = true;
    ASSERT_TRUE(StartPaths()["success"]);
    EXPECT_NO_THROW(Complete(Collection(0)));
    EXPECT_EQ(service->State(owner, "1").ToJson()["status"], "ready");
}

TEST_F(DndResolveServiceTest, InputBoundsAndExclusiveShapeAreEnforcedBeforeDispatch) {
    wire::ResolveAsyncParams params;
    params.paths = std::vector<std::string>(257, "x");
    EXPECT_EQ(Start(params)["code"], "RESOURCE_LIMIT");
    params.paths = std::vector<std::string>{std::string(4097, 'x')};
    EXPECT_EQ(Start(params)["code"], "RESOURCE_LIMIT");
    params.paths = std::vector<std::string>(17, std::string(4096, 'x'));
    EXPECT_EQ(Start(params)["code"], "RESOURCE_LIMIT");
    params.paths = std::vector<std::string>{"E:\\a|subsong:1"};
    EXPECT_EQ(Start(params)["code"], "INVALID_PATH");
    params.handles = std::vector<wire::ResolveHandle>{};
    EXPECT_EQ(Start(params)["code"], "INVALID_PARAMS");
    params.paths.reset();
    params.noFilter = false;
    EXPECT_EQ(Start(params)["code"], "INVALID_PARAMS");
    EXPECT_FALSE(input->complete);
}

TEST_F(DndResolveServiceTest, SingleOversizePageItemFailsAndKeepsOriginalTtl) {
    ASSERT_TRUE(StartPaths()["success"]);
    Complete(Collection(1, 33000));
    now = 119999;
    json page;
    service->Page(owner, "1", 0, 1, [&](auto result) { page = result.ToJson(); });
    Drain();
    EXPECT_EQ(page["code"], "RESOURCE_LIMIT");
    EXPECT_EQ(service->State(owner, "1").ToJson()["status"], "failed");
    EXPECT_EQ(events.size(), 1u);
    now = 120000;
    EXPECT_EQ(service->State(owner, "1").ToJson()["code"], "NOT_FOUND");
}

TEST_F(DndResolveServiceTest, RetainedResultBytesLimitIsIndependentOfItemCount) {
    ASSERT_TRUE(StartPaths()["success"]);
    Complete(Collection(100, DndResolveRegistry::kMaxResultBytes / 200 + 100));
    EXPECT_EQ(service->State(owner, "1").ToJson()["failureCode"], "RESOURCE_LIMIT");
}

TEST_F(DndResolveServiceTest, FullCountFitsWithLongPaths) {
    // Handle and path each carry the whole path, so long paths used to exhaust the byte
    // budget well before the item count limit.
    ASSERT_TRUE(StartPaths()["success"]);
    Complete(Collection(DndResolveRegistry::kMaxResultCount, 200));
    const auto state = service->State(owner, "1").ToJson();
    EXPECT_EQ(state["status"], "ready");
    EXPECT_EQ(state["count"], DndResolveRegistry::kMaxResultCount);
}

TEST_F(DndResolveServiceTest, NormalizationReentryChecksDocumentBeforeProbingPermission) {
    changeDocumentOnNormalize = true;
    EXPECT_EQ(StartPaths()["code"], "NOT_FOUND");
    EXPECT_EQ(validations, 0);
    EXPECT_FALSE(input->complete);
}

TEST_F(DndResolveServiceTest, IdentityReentryChecksDocumentBeforeProbingPermission) {
    ASSERT_TRUE(StartPaths()["success"]);
    const auto validationsBefore = validations;
    auto collection = Collection(1);
    collection->onItem = [&] { ownerError = "NOT_FOUND"; };
    Complete(collection);
    EXPECT_TRUE(events.empty());
    EXPECT_EQ(validations, validationsBefore);
    ownerError.clear();
    EXPECT_TRUE(StartPaths()["success"]);
}

TEST_F(DndResolveServiceTest, PageBudgetUsesActualCountAtExactByteBoundary) {
    ASSERT_TRUE(StartPaths()["success"]);
    auto collection = Collection(1);
    wire::GetResolvedItemsResult expected{"1", 0, 1, 1, collection->items};
    const auto initialBytes = api::Result<wire::GetResolvedItemsResult>(expected).ToJson().dump().size();
    collection->items[0].handle.append(64 * 1024 - initialBytes, 'x');
    Complete(collection);
    json page;
    service->Page(owner, "1", 0, 256, [&](auto result) { page = result.ToJson(); });
    Drain();
    ASSERT_TRUE(page["success"]);
    EXPECT_EQ(page["count"], 1);
    EXPECT_EQ(page.dump().size(), 64u * 1024);
}

TEST_F(DndResolveServiceTest, MetadataReleaseStopsBeforeFurtherPermissionProbes) {
    ASSERT_TRUE(StartPaths()["success"]);
    auto collection = Collection(1);
    Complete(collection);
    const int before = validations;
    collection->onMetadata = [&] { EXPECT_TRUE(service->Release(owner, "1").ToJson()["success"]); };
    json page;
    service->Page(owner, "1", 0, 1, [&](auto result) { page = result.ToJson(); });
    Drain();
    EXPECT_EQ(page["code"], "NOT_FOUND");
    EXPECT_EQ(validations, before);
}

TEST_F(DndResolveServiceTest, MetadataCancellationPreservesStateButStopsPermissionProbes) {
    ASSERT_TRUE(StartPaths()["success"]);
    auto collection = Collection(1);
    Complete(collection);
    const int before = validations;
    collection->onMetadata = [&] { EXPECT_TRUE(service->Cancel(owner, "1").ToJson()["success"]); };
    json page;
    service->Page(owner, "1", 0, 1, [&](auto result) { page = result.ToJson(); });
    Drain();
    EXPECT_EQ(page["code"], "CANCELLED");
    EXPECT_EQ(validations, before);
    EXPECT_EQ(service->State(owner, "1").ToJson()["status"], "cancelled");
}

TEST_F(DndResolveServiceTest, MetadataInvalidationStopsNamingBeforePermissionProbes) {
    ASSERT_TRUE(StartPaths()["success"]);
    auto collection = Collection(1);
    Complete(collection);
    const int before = validations;
    collection->onMetadata = [&] { service->Invalidate(owner); };
    json name;
    service->SuggestName(owner, "1", [&](auto result) { name = result.ToJson(); });
    Drain();
    EXPECT_EQ(name["code"], "NOT_FOUND");
    EXPECT_EQ(validations, before);
    EXPECT_EQ(collection->names, 0);
}

TEST_F(DndResolveServiceTest, BorrowSharesNativeIdentityAndCountsEachStorageOnce) {
    ASSERT_TRUE(StartPaths()["success"]);
    auto original = Collection(2048, 1);
    Complete(original);
    auto first = service->Borrow(owner, "1");
    auto second = service->Borrow(owner, "1");
    ASSERT_TRUE(first.lease) << first.error;
    ASSERT_TRUE(second.lease) << second.error;
    EXPECT_EQ(&first.lease->Collection(), original.get());
    EXPECT_EQ(&first.lease->Collection(), &second.lease->Collection());
    EXPECT_EQ(first.lease->Items().size(), 2048u);
    EXPECT_TRUE(service->ValidateLease(owner, *first.lease).empty());
    ASSERT_TRUE(service->Release(owner, "1").ToJson()["success"]);
    EXPECT_EQ(service->ValidateLease(owner, *first.lease), "NOT_FOUND");
    ASSERT_TRUE(StartPaths()["success"]);
    Complete(Collection(1));
    EXPECT_EQ(StartPaths()["code"], "RESOURCE_LIMIT");
    first.lease.reset();
    EXPECT_EQ(StartPaths()["code"], "RESOURCE_LIMIT");
    second.lease.reset();
    EXPECT_TRUE(StartPaths()["success"]);
}

TEST_F(DndResolveServiceTest, BorrowRejectsOtherDocumentsPendingAndExpiredResults) {
    ASSERT_TRUE(StartPaths()["success"]);
    EXPECT_EQ(service->Borrow(owner, "1").error, "OPERATION_PENDING");
    auto other = owner;
    ++other.navigationGeneration;
    EXPECT_EQ(service->Borrow(other, "1").error, "NOT_FOUND");
    Complete(Collection(1));
    auto borrowed = service->Borrow(owner, "1");
    ASSERT_TRUE(borrowed.lease);
    EXPECT_EQ(service->ValidateLease(other, *borrowed.lease), "NOT_FOUND");
    now = 120000;
    EXPECT_EQ(service->ValidateLease(owner, *borrowed.lease), "NOT_FOUND");
    EXPECT_EQ(service->Borrow(owner, "1").error, "NOT_FOUND");
    EXPECT_EQ(borrowed.lease->Items().size(), 1u);
}

TEST_F(DndResolveServiceTest, CancelledLeaseKeepsMemoryButCannotBeConsumed) {
    ASSERT_TRUE(StartPaths()["success"]);
    Complete(Collection(2));
    auto borrowed = service->Borrow(owner, "1");
    ASSERT_TRUE(borrowed.lease);
    EXPECT_TRUE(service->Cancel(owner, "1").ToJson()["success"]);
    EXPECT_EQ(service->State(owner, "1").ToJson()["status"], "cancelled");
    EXPECT_EQ(service->ValidateLease(owner, *borrowed.lease), "CANCELLED");
    EXPECT_EQ(borrowed.lease->Items().size(), 2u);
    service->Invalidate(owner);
    EXPECT_EQ(service->ValidateLease(owner, *borrowed.lease), "NOT_FOUND");
    service.reset();
    EXPECT_EQ(borrowed.lease->Collection().Size(), 2u);
    borrowed.lease.reset();
}

TEST_F(DndResolveServiceTest, LastLeaseDestructionRetainsCapacityUntilCollectionDestructorReturns) {
    ASSERT_TRUE(StartPaths()["success"]);
    auto collection = Collection(2048, 1);
    std::weak_ptr<FakeCollection> weak = collection;
    input->complete({std::move(collection), false, ""});
    Drain();
    auto lease = service->Borrow(owner, "1");
    ASSERT_TRUE(lease.lease);
    ASSERT_TRUE(StartPaths()["success"]);
    Complete(Collection(1));
    bool destroyed = false;
    weak.lock()->onDestroy = [&] {
        destroyed = true;
        EXPECT_EQ(StartPaths()["code"], "RESOURCE_LIMIT");
        EXPECT_EQ(service->State(owner, "1").ToJson()["code"], "NOT_FOUND");
    };
    EXPECT_TRUE(service->Release(owner, "1").ToJson()["success"]);
    EXPECT_FALSE(destroyed);
    lease.lease.reset();
    EXPECT_TRUE(destroyed);
    EXPECT_TRUE(weak.expired());
    EXPECT_TRUE(StartPaths()["success"]);
}

TEST_F(DndResolveServiceTest, CollectDetachesBeforeDestructionReentersItsRegistryAndWorkMap) {
    ASSERT_TRUE(StartPaths()["success"]);
    auto collection = Collection(2048, 1);
    std::weak_ptr<FakeCollection> weak = collection;
    input->complete({std::move(collection), false, ""});
    Drain();
    ASSERT_TRUE(StartPaths()["success"]);
    Complete(Collection(1));
    int destroyed = 0;
    weak.lock()->onDestroy = [&] {
        ++destroyed;
        EXPECT_EQ(service->State(owner, "1").ToJson()["code"], "NOT_FOUND");
        EXPECT_EQ(service->Release(owner, "1").ToJson()["code"], "NOT_FOUND");
        EXPECT_EQ(StartPaths()["code"], "RESOURCE_LIMIT");
        service->Invalidate(owner);
    };
    EXPECT_TRUE(service->Release(owner, "1").ToJson()["success"]);
    EXPECT_EQ(destroyed, 1);
    EXPECT_EQ(events.size(), 2u);
    EXPECT_TRUE(StartPaths()["success"]);
}

TEST_F(DndResolveServiceTest, CancelledNativeCompletionKeepsReservationThroughReturnedCollectionDestruction) {
    ASSERT_TRUE(StartPaths()["success"]);
    Complete(Collection(1));
    ++owner.hwnd;
    ASSERT_TRUE(StartPaths()["success"]);
    EXPECT_TRUE(service->Cancel(owner, "2").ToJson()["nativePending"]);
    bool destroyed = false;
    auto collection = Collection(2048, 1);
    collection->onDestroy = [&] {
        destroyed = true;
        ++owner.hwnd;
        EXPECT_EQ(StartPaths()["code"], "RESOURCE_LIMIT");
    };
    input->complete({std::move(collection), false, ""});
    Drain();
    EXPECT_TRUE(destroyed);
    EXPECT_EQ(events.size(), 2u);
    EXPECT_TRUE(StartPaths()["success"]);
}

TEST_F(DndResolveServiceTest, InvalidatedNativeCompletionKeepsReservationUntilReturnedDataIsDestroyed) {
    ASSERT_TRUE(StartPaths()["success"]);
    Complete(Collection(1));
    ++owner.hwnd;
    ASSERT_TRUE(StartPaths()["success"]);
    service->Invalidate(owner);
    bool destroyed = false;
    auto collection = Collection(2048, 1);
    collection->onDestroy = [&] {
        destroyed = true;
        ++owner.hwnd;
        EXPECT_EQ(StartPaths()["code"], "RESOURCE_LIMIT");
    };
    input->complete({std::move(collection), false, ""});
    Drain();
    EXPECT_TRUE(destroyed);
    EXPECT_EQ(events.size(), 1u);
    EXPECT_TRUE(StartPaths()["success"]);
}

TEST_F(DndResolveServiceTest, ReleasedDispatchFailureKeepsReservationThroughItsLateCallback) {
    ASSERT_TRUE(StartPaths()["success"]);
    Complete(Collection(1));
    ++owner.hwnd;
    input->onDispatch = [] { throw std::runtime_error("dispatch status unknown"); };
    ASSERT_TRUE(StartPaths()["success"]);
    EXPECT_TRUE(service->Release(owner, "2").ToJson()["success"]);
    input->onDispatch = {};
    bool destroyed = false;
    auto collection = Collection(2048, 1);
    collection->onDestroy = [&] {
        destroyed = true;
        ++owner.hwnd;
        EXPECT_EQ(StartPaths()["code"], "RESOURCE_LIMIT");
    };
    input->complete({std::move(collection), false, ""});
    Drain();
    EXPECT_TRUE(destroyed);
    EXPECT_EQ(events.size(), 2u);
    EXPECT_TRUE(StartPaths()["success"]);
}

TEST_F(DndResolveServiceTest, NamingReentryCannotReturnSuccessAfterSourceRelease) {
    ASSERT_TRUE(StartPaths()["success"]);
    auto collection = Collection(1);
    Complete(collection);
    collection->onName = [&] { EXPECT_TRUE(service->Release(owner, "1").ToJson()["success"]); };
    json name;
    service->SuggestName(owner, "1", [&](auto result) { name = result.ToJson(); });
    Drain();
    EXPECT_EQ(name["code"], "NOT_FOUND");
    EXPECT_EQ(collection->names, 1);
    EXPECT_EQ(events.size(), 1u);
}

TEST_F(DndResolveServiceTest, LeaseValidationPinsItsInputBeforeOwnerCheckReentryDestroysTheCaller) {
    ASSERT_TRUE(StartPaths()["success"]);
    Complete(Collection(1));
    auto borrowed = service->Borrow(owner, "1");
    ASSERT_TRUE(borrowed.lease);
    auto* checking = borrowed.lease.get();
    bool entered = false;
    onOwner = [&] {
        if (entered) return;
        entered = true;
        borrowed.lease.reset();
        service->Invalidate(owner);
    };
    EXPECT_EQ(service->ValidateLease(owner, *checking), "NOT_FOUND");
    EXPECT_TRUE(entered);
    onOwner = {};
    EXPECT_TRUE(StartPaths()["success"]);
}

TEST_F(DndResolveServiceTest, AllocationFailureAfterDispatchStillReturnsAnAcceptedOperationId) {
    input->onDispatch = [] { throw std::bad_alloc(); };
    const auto receipt = StartPaths();
    ASSERT_TRUE(receipt["success"]);
    EXPECT_EQ(receipt["operationId"], "1");
    EXPECT_EQ(service->State(owner, "1").ToJson()["failureCode"], "OPERATION_FAILED");
    EXPECT_TRUE(service->Release(owner, "1").ToJson()["success"]);
    EXPECT_EQ(StartPaths()["code"], "BUSY");
    Complete(Collection(0));
    input->onDispatch = {};
    EXPECT_TRUE(StartPaths()["success"]);
}

TEST_F(DndResolveServiceTest, StorageAllocationFailureAfterAdmissionKeepsItsReceiptAndReleasesTheUndispatchedSlot) {
    storageResource.fail = true;
    const auto receipt = StartPaths();
    ASSERT_TRUE(receipt["success"]);
    EXPECT_EQ(receipt["operationId"], "1");
    EXPECT_FALSE(input->complete);
    EXPECT_EQ(service->State(owner, "1").ToJson()["failureCode"], "OPERATION_FAILED");
    ASSERT_EQ(events.size(), 1u);
    EXPECT_EQ(events[0].operationId, "1");
    EXPECT_TRUE(service->Release(owner, "1").ToJson()["success"]);
    storageResource.fail = false;
    EXPECT_TRUE(StartPaths()["success"]);
}

TEST_F(DndResolveServiceTest, DestroyingOnlyTheBorrowerDuringValidationDoesNotRevokeTheReadySource) {
    ASSERT_TRUE(StartPaths()["success"]);
    Complete(Collection(1));
    auto borrowed = service->Borrow(owner, "1");
    ASSERT_TRUE(borrowed.lease);
    auto* checking = borrowed.lease.get();
    onOwner = [&] { borrowed.lease.reset(); };
    EXPECT_TRUE(service->ValidateLease(owner, *checking).empty());
    onOwner = {};
    EXPECT_EQ(service->State(owner, "1").ToJson()["status"], "ready");
}

TEST_F(DndResolveServiceTest, RowsAreExclusiveAscendingAndSkipNativeDispatch) {
    wire::ResolveAsyncParams params;
    params.rows = wire::DndRowSource{"guid", "v1", {2, 1}};
    EXPECT_EQ(Start(params)["code"], "INVALID_PARAMS");
    params.rows->indices = {1, 1};
    EXPECT_EQ(Start(params)["code"], "INVALID_PARAMS");
    params.rows->indices = {1, 3};
    params.noFilter = true;
    EXPECT_EQ(Start(params)["code"], "INVALID_PARAMS");
    params.noFilter.reset();
    params.paths = std::vector<std::string>{"E:\\music.wav"};
    EXPECT_EQ(Start(params)["code"], "INVALID_PARAMS");
    params.paths.reset();
    params.rows->indices.resize(DndResolveRegistry::kMaxResultCount + 1);
    for (std::size_t i = 0; i < params.rows->indices.size(); ++i) params.rows->indices[i] = static_cast<std::int64_t>(i);
    EXPECT_EQ(Start(params)["code"], "RESOURCE_LIMIT");
    EXPECT_EQ(captures, 0);

    params.rows->indices = {1, 3};
    captureError = "STALE_TARGET";
    EXPECT_EQ(Start(params)["code"], "STALE_TARGET");
    captureError.clear();
    const auto receipt = Start(params);
    ASSERT_EQ(receipt.value("status", ""), "pending") << receipt;
    const std::string id = receipt.at("operationId");
    const auto state = service->State(owner, id).ToJson();
    EXPECT_EQ(state.at("status"), "ready") << state;
    EXPECT_EQ(state.at("count"), 2);
    EXPECT_EQ(validations, 2);
    EXPECT_FALSE(input->complete);
    const auto borrowed = service->Borrow(owner, id);
    ASSERT_TRUE(borrowed.lease);
    ASSERT_TRUE(borrowed.lease->Origin());
    EXPECT_EQ(borrowed.lease->Origin()->guid, "guid");
    EXPECT_EQ(borrowed.lease->Origin()->rows, (std::vector<std::size_t>{1, 3}));
}
