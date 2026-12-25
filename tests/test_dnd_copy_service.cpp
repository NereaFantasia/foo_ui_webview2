#include "pch.h"
#include "compat/fb2k_types.h"
#include "webview/dnd/DndCopyService.h"

#include <deque>

using namespace fb2k_dnd;
namespace {
namespace wire = api::dnd;
using json = nlohmann::json;

class CopyCollection final : public ResolveCollection {
public:
    std::size_t count = 2;
    std::size_t Size() const override { return count; }
    wire::ResolvedItem Item(std::size_t i) const override {
        return {static_cast<std::int64_t>(i), "track", "track", 0, true};
    }
    bool MetadataAvailable(std::size_t) const override { return true; }
    wire::SuggestPlaylistNameResult SuggestName() const override { return {false, ""}; }
};
class CopyInput final : public ResolveInput {
public:
    std::shared_ptr<CopyCollection> collection = std::make_shared<CopyCollection>();
    void Add(const std::string&, std::uint32_t) override {}
    void Dispatch(bool, const ResolveOwner&, std::function<void(ResolveNativeCompletion)> complete) override {
        complete({collection, false, {}});
    }
};
class DndCopyServiceTest : public testing::Test {
protected:
    ResolveOwner owner{1, 2, 3, 4};
    std::int64_t now = 0;
    int serial = 0;
    int checks = 0;
    int backups = 0;
    int creates = 0;
    int inserts = 0;
    int selections = 0;
    int focuses = 0;
    int reorders = 0;
    int removals = 0;
    std::string targetVersion = "v1";
    std::size_t targetTotal = 5;
    bool allowed = true;
    bool failSchedule = false;
    std::string origin;
    std::string targetError;
    std::deque<std::function<void()>> queue;
    std::vector<wire::CopyCompletedPayload> events;
    std::function<void()> onBackup;
    std::function<void()> onCreate;
    std::function<void()> onInsert;
    std::function<void()> onSelection;
    std::function<void()> onRemove;
    std::function<void()> onAllowed;
    std::function<void()> onBorrow;
    CopyInsertion insertion{{}, false, 2, 4, "after"};
    CopyCreation creation{{}, false, "created-target", "created-empty"};
    CopyInsertion moved{{}, false, 2, 0, "moved"};
    CopySourceRemoval removal{{}, 2};
    std::string backupError;
    std::optional<wire::PrepareCopyParams> backupParams;
    std::shared_ptr<CopyInput> input = std::make_shared<CopyInput>();
    std::unique_ptr<DndResolveService> resolve;
    std::unique_ptr<DndCopyService> copy;
    std::string source;
    void Drain() {
        while (!queue.empty()) {
            auto run = std::move(queue.front()); queue.pop_front(); run();
        }
    }
    void SetUp() override {
        ResolveHooks rh;
        rh.now = [this] { return now; };
        rh.newId = [this] { return "resolve" + std::to_string(++serial); };
        rh.ownerError = [this](const ResolveOwner&) { return origin; };
        rh.normalize = [](const std::string& path) { return path; };
        rh.allowed = [](const std::string&) { return true; };
        rh.newInput = [this](bool) { return input; };
        rh.captureRows = [](const ResolveOwner&, const wire::DndRowSource& rows) {
            ResolveRowCapture captured;
            auto collection = std::make_shared<CopyCollection>();
            collection->count = rows.indices.size();
            captured.collection = collection;
            captured.origin = {rows.playlistGuid, rows.contentVersion, {}};
            for (const auto row : rows.indices) captured.origin.rows.push_back(static_cast<std::size_t>(row));
            return captured;
        };
        rh.schedule = [this](std::function<void()> run) { queue.push_back(std::move(run)); };
        rh.expireAfter = [](std::int64_t, std::function<void()>) {};
        rh.emit = [](const ResolveOwner&, const wire::ResolveCompletedPayload&) {};
        resolve = std::make_unique<DndResolveService>(std::move(rh));
        wire::ResolveAsyncParams params;
        params.paths = std::vector<std::string>{"track"};
        resolve->Resolve(owner, params, [this](api::Result<wire::ResolveAsyncResult> r) {
            source = r.ToJson().at("operationId");
        });
        Drain();
        CopyHooks h;
        h.now = [this] { return now; };
        h.newId = [this] { return "copy" + std::to_string(++serial); };
        h.ownerError = [this](const ResolveOwner&) { return origin; };
        h.borrow = [this](const ResolveOwner& o, const std::string& id) {
            auto borrowed = resolve->Borrow(o, id);
            if (onBorrow) { auto run = std::move(onBorrow); run(); }
            return borrowed;
        };
        h.validateLease = [this](const ResolveOwner& o, const ResolveLease& l) { return resolve->ValidateLease(o, l); };
        h.allowed = [this](const std::string&) { ++checks; if (onAllowed) onAllowed(); return allowed; };
        h.schedule = [this](std::function<void()> run) {
            if (failSchedule) throw std::runtime_error("schedule failed");
            queue.push_back(std::move(run));
        };
        h.target = [this](const wire::PrepareCopyParams& p, const CopyGuard& guard) {
            auto error = guard();
            return CopyTarget{error.empty() ? targetError : error, p.playlistGuid, targetTotal, targetVersion};
        };
        h.create = [this](const std::string&, const CopyGuard& guard, const CopyEnter& enter, const CopyEnter& returned) {
            const auto error = guard();
            if (!error.empty()) return CopyCreation{error, true, {}, {}};
            enter(); ++creates;
            if (onCreate) onCreate();
            returned();
            return creation;
        };
        h.backup = [this](const wire::PrepareCopyParams& p, const CopyGuard& guard, const CopyEnter& enter) {
            auto error = guard(); if (!error.empty()) return error;
            backupParams = p;
            if (!backupError.empty()) return backupError;
            enter(); ++backups; if (onBackup) onBackup(); return std::string{};
        };
        h.insert = [this](const wire::PrepareCopyParams&, const ResolveLease&, const CopyGuard& guard, const CopyEnter& enter) {
            auto error = guard(); if (!error.empty()) return CopyInsertion{error, true, {}, {}, {}};
            enter(); ++inserts; if (onInsert) onInsert(); return insertion;
        };
        h.reorder = [this](const wire::PrepareCopyParams&, const ResolveRowOrigin&, const ResolveLease&,
                           const CopyGuard& guard, const CopyEnter& enter) {
            auto error = guard(); if (!error.empty()) return CopyInsertion{error, true, {}, {}, {}};
            enter(); ++reorders; return moved;
        };
        h.removeSource = [this](const ResolveRowOrigin&, const CopyGuard& guard,
                                const CopyEnter& attempted, const CopyEnter& returned) {
            auto error = guard(); if (!error.empty()) return CopySourceRemoval{error, 0};
            attempted(); ++removals; if (onRemove) onRemove(); returned(); return removal;
        };
        h.selection = [this](const wire::PrepareCopyParams&, const ResolveLease&, const CopyInsertion&, const CopyGuard& guard) {
            auto error = guard(); if (!error.empty()) return error;
            ++selections; if (onSelection) onSelection(); return std::string{};
        };
        h.focus = [this](const wire::PrepareCopyParams&, const ResolveLease&, const CopyInsertion&, const CopyGuard& guard) {
            auto error = guard(); if (!error.empty()) return error;
            ++focuses; return std::string{};
        };
        h.emit = [this](const ResolveOwner&, const wire::CopyCompletedPayload& p) { events.push_back(p); };
        copy = std::make_unique<DndCopyService>(std::move(h));
    }
    wire::PrepareCopyParams Params() {
        wire::PrepareCopyParams p;
        p.resolveOperationId = source; p.playlistGuid = "target"; p.placement = "append";
        return p;
    }
    // A rows result from the given playlist, read at version v1.
    wire::PrepareCopyParams Move(const std::string& playlist, std::vector<std::int64_t> rows) {
        wire::ResolveAsyncParams params;
        params.rows = wire::DndRowSource{playlist, "v1", std::move(rows)};
        auto p = Params();
        resolve->Resolve(owner, params, [&](api::Result<wire::ResolveAsyncResult> r) {
            p.resolveOperationId = r.ToJson().at("operationId");
        });
        Drain();
        p.effect = "move";
        return p;
    }
    wire::PrepareNewPlaylistCopyParams NewParams() {
        wire::PrepareNewPlaylistCopyParams p;
        p.resolveOperationId = source;
        p.name = "";
        return p;
    }
};
}

TEST_F(DndCopyServiceTest, PrepareKeepsOnlyIntentAndDoesNotWrite) {
    const auto result = copy->Prepare(owner, Params()).ToJson();
    ASSERT_TRUE(result.at("success").get<bool>()) << result;
    EXPECT_EQ("prepared", result.at("status"));
    EXPECT_EQ(2, result.at("count"));
    EXPECT_EQ(0, backups);
    EXPECT_EQ(0, inserts);
}

TEST_F(DndCopyServiceTest, CommitRunsTwoPermissionPassesOnceAndConfirmsOptions) {
    auto p = Params(); p.clearSelection = true; p.selectInserted = true; p.focusInserted = true;
    const std::string id = copy->Prepare(owner, p).ToJson().at("copyId");
    EXPECT_EQ("pending", copy->Commit(owner, id).ToJson().at("status"));
    EXPECT_EQ("pending", copy->Commit(owner, id).ToJson().at("status"));
    Drain();
    const auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("completed", state.at("status"));
    EXPECT_EQ(4, checks);
    EXPECT_EQ(1, backups); EXPECT_EQ(1, inserts); EXPECT_EQ(1, selections); EXPECT_EQ(1, focuses);
    EXPECT_EQ(2, state.at("insertedCount"));
    EXPECT_TRUE(state.at("selectionApplied").get<bool>());
    EXPECT_TRUE(state.at("focusApplied").get<bool>());
    EXPECT_EQ(1u, events.size());
    EXPECT_EQ("completed", copy->Commit(owner, id).ToJson().at("status"));
    Drain(); EXPECT_EQ(1, inserts);
}

TEST_F(DndCopyServiceTest, PreparedAndPendingCancelHaveNoNativeEffects) {
    for (bool commit : {false, true}) {
        const std::string id = copy->Prepare(owner, Params()).ToJson().at("copyId");
        if (commit) copy->Commit(owner, id);
        const auto cancelled = copy->Cancel(owner, id).ToJson();
        EXPECT_EQ("cancelled", cancelled.at("status"));
        EXPECT_FALSE(cancelled.at("tooLate").get<bool>());
        Drain();
        EXPECT_EQ(0, backups); EXPECT_EQ(0, inserts);
        copy->Release(owner, id);
    }
    EXPECT_EQ(2u, events.size());
}

TEST_F(DndCopyServiceTest, CancellationInsideBackupPreservesUndoEvidence) {
    const std::string id = copy->Prepare(owner, Params()).ToJson().at("copyId");
    onBackup = [&] { EXPECT_TRUE(copy->Cancel(owner, id).ToJson().at("tooLate").get<bool>()); };
    copy->Commit(owner, id); Drain();
    const auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("failed", state.at("status"));
    EXPECT_EQ("CANCELLED", state.at("failureCode"));
    EXPECT_TRUE(state.at("backupReturned").get<bool>());
    EXPECT_TRUE(state.at("undoHistoryMayHaveChanged").get<bool>());
    EXPECT_EQ(0, inserts);
}

TEST_F(DndCopyServiceTest, SourceReleaseAfterBackupStopsInsertButKeepsQuery) {
    const std::string id = copy->Prepare(owner, Params()).ToJson().at("copyId");
    onBackup = [&] { resolve->Release(owner, source); };
    copy->Commit(owner, id); Drain();
    const auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("failed", state.at("status"));
    EXPECT_EQ("NOT_FOUND", state.at("failureCode"));
    EXPECT_EQ(1, backups); EXPECT_EQ(0, inserts);
    EXPECT_EQ("failed", copy->Commit(owner, id).ToJson().at("status"));
    EXPECT_TRUE(copy->Release(owner, id).ToJson().at("success").get<bool>());
}

TEST_F(DndCopyServiceTest, CancelInsideInsertPreservesConfirmedRowsAndSkipsOptions) {
    auto p = Params(); p.focusInserted = true; p.clearSelection = true;
    const std::string id = copy->Prepare(owner, p).ToJson().at("copyId");
    onInsert = [&] { copy->Cancel(owner, id); };
    copy->Commit(owner, id); Drain();
    const auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("partial", state.at("status"));
    EXPECT_EQ(2, state.at("insertedCount"));
    EXPECT_EQ(0, selections); EXPECT_EQ(0, focuses);
}

TEST_F(DndCopyServiceTest, UncertainInsertNeverReportsZeroOrRetries) {
    insertion = {"OPERATION_FAILED", false, {}, {}, {}};
    const std::string id = copy->Prepare(owner, Params()).ToJson().at("copyId");
    copy->Commit(owner, id); Drain();
    const auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("unknown", state.at("status"));
    EXPECT_FALSE(state.contains("insertedCount"));
    EXPECT_EQ("unknown", copy->Commit(owner, id).ToJson().at("status"));
    Drain(); EXPECT_EQ(1, inserts);
}

TEST_F(DndCopyServiceTest, ProvenLockRefusalRetainsBackupAndZeroInsertion) {
    insertion = {"LOCKED", true, {}, {}, {}};
    const std::string id = copy->Prepare(owner, Params()).ToJson().at("copyId");
    copy->Commit(owner, id); Drain();
    const auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("failed", state.at("status"));
    EXPECT_EQ("LOCKED", state.at("failureCode"));
    EXPECT_EQ(0, state.at("insertedCount"));
    EXPECT_TRUE(state.at("undoHistoryMayHaveChanged").get<bool>());
}

TEST_F(DndCopyServiceTest, SelectionExceptionLeavesPartialAndFalseDoesNotClaimNoEffect) {
    auto p = Params(); p.clearSelection = true; p.focusInserted = true;
    onSelection = [] { throw std::runtime_error("after selection"); };
    const std::string id = copy->Prepare(owner, p).ToJson().at("copyId");
    copy->Commit(owner, id); Drain();
    const auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("partial", state.at("status"));
    EXPECT_FALSE(state.at("selectionApplied").get<bool>());
    EXPECT_EQ(1, selections); EXPECT_EQ(0, focuses);
}

TEST_F(DndCopyServiceTest, PermissionRefusalStopsWholeRequestBeforeBackup) {
    allowed = false;
    const std::string id = copy->Prepare(owner, Params()).ToJson().at("copyId");
    copy->Commit(owner, id); Drain();
    const auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("failed", state.at("status"));
    EXPECT_EQ("PERMISSION_DENIED", state.at("failureCode"));
    EXPECT_EQ(0, backups); EXPECT_EQ(0, inserts);
}

TEST_F(DndCopyServiceTest, SecondPermissionPassRefusalKeepsBackupEffects) {
    const std::string id = copy->Prepare(owner, Params()).ToJson().at("copyId");
    onBackup = [&] { allowed = false; };
    copy->Commit(owner, id); Drain();
    EXPECT_EQ("PERMISSION_DENIED", copy->State(owner, id).ToJson().at("failureCode"));
    EXPECT_EQ(1, backups); EXPECT_EQ(0, inserts);
}

TEST_F(DndCopyServiceTest, InvalidationInsideNativeCallHidesIdAndSuppressesEvent) {
    auto p = Params(); p.focusInserted = true;
    const std::string id = copy->Prepare(owner, p).ToJson().at("copyId");
    onInsert = [&] { copy->Invalidate(owner); resolve->Invalidate(owner); };
    copy->Commit(owner, id); Drain();
    EXPECT_EQ("NOT_FOUND", copy->State(owner, id).ToJson().at("code"));
    EXPECT_TRUE(events.empty()); EXPECT_EQ(0, focuses);
}

TEST_F(DndCopyServiceTest, QuotaAndSingleActiveAdmissionApplyAcrossTickets) {
    const std::string first = copy->Prepare(owner, Params()).ToJson().at("copyId");
    const std::string second = copy->Prepare(owner, Params()).ToJson().at("copyId");
    EXPECT_EQ("RESOURCE_LIMIT", copy->Prepare(owner, Params()).ToJson().at("code"));
    copy->Commit(owner, first);
    EXPECT_EQ("BUSY", copy->Commit(owner, second).ToJson().at("code"));
    EXPECT_EQ("OPERATION_PENDING", copy->Release(owner, first).ToJson().at("code"));
    Drain();
    EXPECT_EQ("pending", copy->Commit(owner, second).ToJson().at("status"));
    Drain(); EXPECT_EQ(2, inserts);
}

TEST_F(DndCopyServiceTest, SourceDeadlineIsNotExtendedByPrepareOrRead) {
    now = 119999;
    const auto prepared = copy->Prepare(owner, Params()).ToJson();
    const std::string id = prepared.at("copyId");
    EXPECT_EQ(1, prepared.at("expiresInMs"));
    now = 120000;
    EXPECT_EQ("NOT_FOUND", copy->State(owner, id).ToJson().at("code"));
    EXPECT_EQ(0, backups);
}

TEST_F(DndCopyServiceTest, TerminalQueriesIgnoreSourceAndTargetButRespectDocument) {
    const std::string id = copy->Prepare(owner, Params()).ToJson().at("copyId");
    copy->Commit(owner, id); Drain();
    resolve->Release(owner, source); targetError = "NOT_FOUND";
    EXPECT_EQ("completed", copy->State(owner, id).ToJson().at("status"));
    const auto cancelled = copy->Cancel(owner, id).ToJson();
    EXPECT_FALSE(cancelled.at("cancellationRequested").get<bool>());
    EXPECT_TRUE(cancelled.at("tooLate").get<bool>());
    auto another = owner; ++another.navigationGeneration;
    EXPECT_EQ("NOT_FOUND", copy->State(another, id).ToJson().at("code"));
    now = 120000;
    EXPECT_EQ("NOT_FOUND", copy->State(owner, id).ToJson().at("code"));
}

TEST_F(DndCopyServiceTest, ScheduleFailureIsRecordedAndCannotBeRetried) {
    const std::string id = copy->Prepare(owner, Params()).ToJson().at("copyId");
    failSchedule = true;
    EXPECT_EQ("pending", copy->Commit(owner, id).ToJson().at("status").get<std::string>());
    EXPECT_EQ("failed", copy->State(owner, id).ToJson().at("status"));
    failSchedule = false;
    EXPECT_EQ("failed", copy->Commit(owner, id).ToJson().at("status"));
    Drain(); EXPECT_EQ(0, backups); EXPECT_EQ(1u, events.size());
}

TEST_F(DndCopyServiceTest, EmptyCollectionDoesNotChangeUndoSelectionOrFocus) {
    resolve->Release(owner, source);
    input->collection->count = 0;
    wire::ResolveAsyncParams rp; rp.paths = std::vector<std::string>{};
    resolve->Resolve(owner, rp, [&](api::Result<wire::ResolveAsyncResult> result) { source = result.ToJson().at("operationId"); });
    Drain();
    auto p = Params(); p.clearSelection = true; p.selectInserted = true; p.focusInserted = true;
    const std::string id = copy->Prepare(owner, p).ToJson().at("copyId");
    copy->Commit(owner, id); Drain();
    const auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("completed", state.at("status")); EXPECT_EQ(0, state.at("insertedCount"));
    EXPECT_FALSE(state.contains("position"));
    EXPECT_EQ(0, backups); EXPECT_EQ(0, inserts); EXPECT_EQ(0, selections); EXPECT_EQ(0, focuses);
}

TEST_F(DndCopyServiceTest, ReentrantBorrowCancellationDoesNotRetainTerminalLease) {
    const std::string id = copy->Prepare(owner, Params()).ToJson().at("copyId");
    std::weak_ptr<CopyCollection> collection = input->collection;
    input->collection.reset();
    onBorrow = [&] { copy->Cancel(owner, id); };
    copy->Commit(owner, id); Drain();
    EXPECT_EQ("cancelled", copy->State(owner, id).ToJson().at("status"));
    resolve->Release(owner, source);
    EXPECT_TRUE(collection.expired());
    EXPECT_EQ(0, backups);
}

TEST_F(DndCopyServiceTest, PlacementParametersAndTargetVersionAreCheckedAtPrepare) {
    auto p = Params(); p.position = 0;
    EXPECT_EQ("INVALID_PARAMS", copy->Prepare(owner, p).ToJson().at("code"));
    p.placement = "insert";
    EXPECT_EQ("INVALID_PARAMS", copy->Prepare(owner, p).ToJson().at("code"));
    p.contentVersion = "old"; targetError = "STALE_TARGET";
    EXPECT_EQ("STALE_TARGET", copy->Prepare(owner, p).ToJson().at("code"));
    EXPECT_EQ(0, backups);
}

TEST_F(DndCopyServiceTest, NewPlaylistPreparationAndCommitShareTheOriginalCollection) {
    const auto prepared = copy->PrepareNew(owner, NewParams()).ToJson();
    ASSERT_TRUE(prepared.at("success").get<bool>()) << prepared;
    const std::string id = prepared.at("copyId");
    EXPECT_EQ("", prepared.at("name"));
    EXPECT_EQ(0, creates);
    EXPECT_EQ(0, backups);
    copy->Commit(owner, id); Drain();
    const auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("completed", state.at("status"));
    EXPECT_EQ("", state.at("playlistGuid"));
    EXPECT_EQ("created-target", state.at("actualPlaylistGuid"));
    EXPECT_TRUE(state.at("playlistCreated").get<bool>());
    EXPECT_TRUE(state.at("creationReturned").get<bool>());
    ASSERT_TRUE(backupParams);
    EXPECT_EQ("insert", backupParams->placement);
    EXPECT_EQ(0, backupParams->position);
    EXPECT_EQ("created-empty", backupParams->contentVersion);
    EXPECT_EQ(6, checks);
    copy->Commit(owner, id); Drain();
    EXPECT_EQ(1, creates); EXPECT_EQ(1, backups); EXPECT_EQ(1, inserts);
    ASSERT_EQ(1u, events.size());
    EXPECT_TRUE(events[0].playlistCreated);
    EXPECT_EQ("", events[0].newPlaylistName);
}

TEST_F(DndCopyServiceTest, EmptyNewPlaylistCopyDoesNotCreateOrTouchOptions) {
    resolve->Release(owner, source);
    input->collection->count = 0;
    wire::ResolveAsyncParams rp; rp.paths = std::vector<std::string>{};
    resolve->Resolve(owner, rp, [&](api::Result<wire::ResolveAsyncResult> r) { source = r.ToJson().at("operationId"); });
    Drain();
    auto p = NewParams(); p.clearSelection = true; p.selectInserted = true; p.focusInserted = true;
    const std::string id = copy->PrepareNew(owner, p).ToJson().at("copyId");
    copy->Commit(owner, id); Drain();
    const auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("completed", state.at("status")); EXPECT_EQ(0, state.at("insertedCount"));
    EXPECT_FALSE(state.contains("actualPlaylistGuid")); EXPECT_FALSE(state.contains("position"));
    EXPECT_EQ(0, creates); EXPECT_EQ(0, backups); EXPECT_EQ(0, selections); EXPECT_EQ(0, focuses);
}

TEST_F(DndCopyServiceTest, CancellationBeforeCreationHasNoSideEffects) {
    const std::string id = copy->PrepareNew(owner, NewParams()).ToJson().at("copyId");
    copy->Commit(owner, id);
    EXPECT_FALSE(copy->Cancel(owner, id).ToJson().at("tooLate").get<bool>());
    Drain();
    EXPECT_EQ("cancelled", copy->State(owner, id).ToJson().at("status"));
    EXPECT_EQ(0, creates); EXPECT_EQ(0, inserts);
}

TEST_F(DndCopyServiceTest, CancellationInsideCreationKeepsTheSlotAndReportsPartial) {
    const std::string id = copy->PrepareNew(owner, NewParams()).ToJson().at("copyId");
    const std::string other = copy->Prepare(owner, Params()).ToJson().at("copyId");
    onCreate = [&] {
        EXPECT_TRUE(copy->Cancel(owner, id).ToJson().at("tooLate").get<bool>());
        EXPECT_EQ("BUSY", copy->Commit(owner, other).ToJson().at("code"));
    };
    copy->Commit(owner, id); Drain();
    const auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("partial", state.at("status"));
    EXPECT_TRUE(state.at("playlistCreated").get<bool>());
    EXPECT_EQ("created-target", state.at("actualPlaylistGuid"));
    EXPECT_EQ(0, backups); EXPECT_EQ(0, inserts);
}

TEST_F(DndCopyServiceTest, CreationExceptionIsUnknownAndCannotBeRetried) {
    const std::string id = copy->PrepareNew(owner, NewParams()).ToJson().at("copyId");
    onCreate = [] { throw std::runtime_error("creation outcome unknown"); };
    copy->Commit(owner, id); Drain();
    const auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("unknown", state.at("status"));
    EXPECT_TRUE(state.at("creationAttempted").get<bool>());
    EXPECT_FALSE(state.at("creationReturned").get<bool>());
    copy->Commit(owner, id); Drain();
    EXPECT_EQ(1, creates); EXPECT_EQ(0, backups);
}

TEST_F(DndCopyServiceTest, UnconfirmedCreationPreservesTheNativeReturnFact) {
    creation = {"OPERATION_FAILED", false, {}, {}};
    const std::string id = copy->PrepareNew(owner, NewParams()).ToJson().at("copyId");
    copy->Commit(owner, id); Drain();
    const auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("unknown", state.at("status"));
    EXPECT_TRUE(state.at("creationReturned").get<bool>());
    EXPECT_FALSE(state.at("playlistCreated").get<bool>());
    EXPECT_FALSE(state.contains("actualPlaylistGuid"));
}

TEST_F(DndCopyServiceTest, StaleCreatedTargetRetainsItsGuidWithoutBackupOrInsertion) {
    backupError = "STALE_TARGET";
    const std::string id = copy->PrepareNew(owner, NewParams()).ToJson().at("copyId");
    copy->Commit(owner, id); Drain();
    const auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("partial", state.at("status"));
    EXPECT_EQ("STALE_TARGET", state.at("failureCode"));
    EXPECT_EQ("created-target", state.at("actualPlaylistGuid"));
    EXPECT_EQ(0, backups); EXPECT_EQ(0, inserts);
}

TEST_F(DndCopyServiceTest, UnknownInsertionKeepsConfirmedCreationFacts) {
    insertion = {"OPERATION_FAILED", false, {}, {}, {}};
    const std::string id = copy->PrepareNew(owner, NewParams()).ToJson().at("copyId");
    copy->Commit(owner, id); Drain();
    const auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("unknown", state.at("status"));
    EXPECT_TRUE(state.at("playlistCreated").get<bool>());
    EXPECT_EQ("created-target", state.at("actualPlaylistGuid"));
    EXPECT_FALSE(state.contains("insertedCount"));
}

TEST_F(DndCopyServiceTest, NewPlaylistNameAndTicketQuotaAreChecked) {
    auto p = NewParams(); p.name = std::string("a\0b", 3);
    EXPECT_EQ("INVALID_PARAMS", copy->PrepareNew(owner, p).ToJson().at("code"));
    p.name = std::string(1025, 'a');
    EXPECT_EQ("INVALID_PARAMS", copy->PrepareNew(owner, p).ToJson().at("code"));
    copy->Prepare(owner, Params());
    copy->PrepareNew(owner, NewParams());
    EXPECT_EQ("RESOURCE_LIMIT", copy->PrepareNew(owner, NewParams()).ToJson().at("code"));
    EXPECT_EQ(0, creates);
}

TEST_F(DndCopyServiceTest, MoveNeedsARowsResult) {
    auto p = Params(); p.effect = "move";
    EXPECT_EQ("INVALID_PARAMS", copy->Prepare(owner, p).ToJson().at("code"));
}

TEST_F(DndCopyServiceTest, SameListMoveReordersOnceAndReportsTheMovedBlock) {
    auto p = Move("target", {1, 3});
    p.placement = "insert"; p.position = 0; p.contentVersion = "v1"; p.selectInserted = true;
    const std::string id = copy->Prepare(owner, p).ToJson().at("copyId");
    copy->Commit(owner, id); Drain();
    const auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("completed", state.at("status"));
    EXPECT_EQ("move", state.at("effect"));
    EXPECT_EQ(2, state.at("movedCount"));
    EXPECT_EQ(0, state.at("position"));
    EXPECT_FALSE(state.contains("insertedCount"));
    EXPECT_FALSE(state.at("sourceRemovalAttempted").get<bool>());
    EXPECT_EQ(1, backups); EXPECT_EQ(1, reorders); EXPECT_EQ(0, inserts); EXPECT_EQ(0, removals);
    EXPECT_EQ(1, selections);
    ASSERT_EQ(1u, events.size());
    EXPECT_TRUE(events[0].movedCount == 2);
}

TEST_F(DndCopyServiceTest, SameListMoveInPlaceCompletesWithoutUndoPoint) {
    auto p = Move("target", {1, 2});
    p.placement = "insert"; p.position = 3; p.contentVersion = "v1";
    const std::string id = copy->Prepare(owner, p).ToJson().at("copyId");
    copy->Commit(owner, id); Drain();
    const auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("completed", state.at("status"));
    EXPECT_EQ(2, state.at("movedCount"));
    EXPECT_EQ(1, state.at("position"));
    EXPECT_FALSE(state.at("backupAttempted").get<bool>());
    EXPECT_EQ(0, backups); EXPECT_EQ(0, reorders);
}

TEST_F(DndCopyServiceTest, SameListMoveNeedsTheRowsVersionAndNeverGuessesTheCount) {
    auto p = Move("target", {1});
    targetVersion = "v2";
    EXPECT_EQ("STALE_TARGET", copy->Prepare(owner, p).ToJson().at("code"));
    targetVersion = "v1";
    moved = {"OPERATION_FAILED", false, {}, {}, {}};
    const std::string id = copy->Prepare(owner, p).ToJson().at("copyId");
    copy->Commit(owner, id); Drain();
    const auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("unknown", state.at("status"));
    EXPECT_FALSE(state.contains("movedCount"));
}

TEST_F(DndCopyServiceTest, CrossListMoveRemovesSourceRowsOnlyAfterConfirmedInsert) {
    const auto p = Move("source", {0, 4});
    const std::string id = copy->Prepare(owner, p).ToJson().at("copyId");
    copy->Commit(owner, id); Drain();
    auto state = copy->State(owner, id).ToJson();
    EXPECT_EQ("completed", state.at("status"));
    EXPECT_EQ(2, state.at("insertedCount"));
    EXPECT_FALSE(state.contains("movedCount"));
    EXPECT_TRUE(state.at("sourceRemovalAttempted").get<bool>());
    EXPECT_TRUE(state.at("sourceRemovalReturned").get<bool>());
    EXPECT_EQ(2, state.at("sourceRemovedCount"));
    EXPECT_FALSE(state.contains("sourceFailureCode"));
    EXPECT_EQ(1, inserts); EXPECT_EQ(1, removals); EXPECT_EQ(0, reorders);

    insertion = {"LOCKED", true, {}, {}, {}};
    const std::string failed = copy->Prepare(owner, p).ToJson().at("copyId");
    copy->Commit(owner, failed); Drain();
    state = copy->State(owner, failed).ToJson();
    EXPECT_EQ("failed", state.at("status"));
    EXPECT_FALSE(state.at("sourceRemovalAttempted").get<bool>());
    EXPECT_EQ(1, removals);
}

TEST_F(DndCopyServiceTest, CrossListMoveRecordsSourceFailureWhenRemovalIsUnconfirmed) {
    // A throwing removal and an unconfirmed one both keep the target, record the failure
    // and leave the removed count out, because the rows may already be gone.
    for (bool throws : {true, false}) {
        auto p = Move("source", {0, 4});
        removal = {"OPERATION_FAILED", std::nullopt};
        onRemove = throws ? std::function<void()>([] { throw std::runtime_error("removal"); }) : nullptr;
        const std::string id = copy->Prepare(owner, p).ToJson().at("copyId");
        events.clear();
        copy->Commit(owner, id); Drain();
        const auto state = copy->State(owner, id).ToJson();
        EXPECT_EQ("partial", state.at("status"));
        EXPECT_EQ(2, state.at("insertedCount"));
        EXPECT_EQ("OPERATION_FAILED", state.at("sourceFailureCode").get<std::string>());
        EXPECT_TRUE(state.at("sourceRemovalAttempted").get<bool>());
        EXPECT_EQ(!throws, state.at("sourceRemovalReturned").get<bool>());
        EXPECT_FALSE(state.contains("sourceRemovedCount"));
        EXPECT_EQ(1u, events.size());
        copy->Release(owner, id);
        resolve->Release(owner, p.resolveOperationId);
    }
}

TEST_F(DndCopyServiceTest, CrossListMoveKeepsBothSidesWhenSourceRemovalFails) {
    for (bool cancel : {false, true}) {
        auto p = Move("source", {0, 4});
        removal = {"LOCKED", 0};
        const std::string id = copy->Prepare(owner, p).ToJson().at("copyId");
        onInsert = cancel ? std::function<void()>([&] { copy->Cancel(owner, id); }) : nullptr;
        copy->Commit(owner, id); Drain();
        const auto state = copy->State(owner, id).ToJson();
        const std::string code = cancel ? "CANCELLED" : "LOCKED";
        EXPECT_EQ("partial", state.at("status"));
        EXPECT_EQ(2, state.at("insertedCount"));
        EXPECT_EQ(code, state.at("sourceFailureCode").get<std::string>());
        EXPECT_EQ(code, state.at("failureCode").get<std::string>());
        EXPECT_EQ(0, state.at("sourceRemovedCount"));
        EXPECT_EQ(!cancel, state.at("sourceRemovalAttempted").get<bool>());
        copy->Release(owner, id);
        resolve->Release(owner, p.resolveOperationId);
    }
    EXPECT_EQ(1, removals);
}
