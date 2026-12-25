#include "pch.h"
#include "webview/dnd/DndCopyService.h"
#include "webview/dnd/DndRowMove.h"
#include <algorithm>

namespace fb2k_dnd {
namespace {
namespace wire = api::dnd;
constexpr std::int64_t kTtl = 120000;
bool Terminal(const std::string& status) {
    return status != "prepared" && status != "pending" && status != "committing";
}
api::Failure Failure(const std::string& code) {
    return api::Fail("Could not complete the requested COPY operation: " + code, code);
}
bool ValidText(const std::string& value) {
    return !value.empty() && value.find('\0') == std::string::npos;
}
}

struct DndCopyService::Work {
    ResolveOwner owner;
    wire::PrepareCopyParams params;
    wire::GetCopyStateResult state;
    std::int64_t deadline = 0;
    bool visible = true;
    bool notified = false;
    bool insertEntered = false;
    bool knownNoCreate = false;
    bool reorder = false;  // same-playlist MOVE
    ResolveRowOrigin origin;  // rows a MOVE takes; empty for COPY
    std::size_t offset = 0;
    std::shared_ptr<ResolveLease> lease;
    CopyInsertion insertion;
};

struct DndCopyService::Preparation {
    std::string error;
    WorkPtr work;
    std::int64_t remaining = 0;
};

DndCopyService::DndCopyService(CopyHooks hooks) : hooks_(std::move(hooks)) {}

void DndCopyService::Collect() {
    const auto now = hooks_.now();
    for (;;) {
        WorkPtr detached;
        {
            for (auto it = records_.begin(); it != records_.end(); ++it) {
                const auto& work = it->second;
                if (work->state.status != "committing" && now >= work->deadline) work->visible = false;
                if (!work->visible && work != active_) {
                    detached = std::move(it->second);
                    records_.erase(it);
                    break;
                }
            }
        }
        if (!detached) break;
    }
}

std::string DndCopyService::Lookup(const ResolveOwner& owner, const std::string& id, WorkPtr& out) {
    auto error = hooks_.ownerError(owner);
    if (!error.empty()) return error;
    Collect();
    const auto found = records_.find(id);
    if (found == records_.end() || !found->second->visible || found->second->owner != owner) return "NOT_FOUND";
    out = found->second;
    return {};
}

api::Result<wire::PrepareCopyResult> DndCopyService::Prepare(const ResolveOwner& owner, const wire::PrepareCopyParams& params) {
    if (!ValidText(params.resolveOperationId) || !ValidText(params.playlistGuid) ||
        (params.placement != "append" && params.placement != "insert") ||
        (params.effect != "copy" && params.effect != "move") ||
        (params.placement == "append" && (params.position || params.contentVersion)) ||
        (params.placement == "insert" && (!params.position || *params.position < 0 ||
            !params.contentVersion || !ValidText(*params.contentVersion)))) return Failure("INVALID_PARAMS");
    auto prepared = PrepareIntent(owner, params, std::nullopt);
    if (!prepared.error.empty()) return Failure(prepared.error);
    const auto& state = prepared.work->state;
    return wire::PrepareCopyResult{state.copyId, "prepared", state.count, state.playlistGuid, prepared.remaining};
}

api::Result<wire::PrepareNewPlaylistCopyResult> DndCopyService::PrepareNew(
    const ResolveOwner& owner, const wire::PrepareNewPlaylistCopyParams& params) {
    if (!ValidText(params.resolveOperationId) || params.name.size() > 1024 ||
        params.name.find('\0') != std::string::npos) return Failure("INVALID_PARAMS");
    wire::PrepareCopyParams intent;
    intent.resolveOperationId = params.resolveOperationId;
    intent.placement = "append";
    intent.clearSelection = params.clearSelection;
    intent.selectInserted = params.selectInserted;
    intent.focusInserted = params.focusInserted;
    auto prepared = PrepareIntent(owner, std::move(intent), params.name);
    if (!prepared.error.empty()) return Failure(prepared.error);
    const auto& state = prepared.work->state;
    return wire::PrepareNewPlaylistCopyResult{state.copyId, "prepared", state.count, params.name, prepared.remaining};
}

DndCopyService::Preparation DndCopyService::PrepareIntent(
    const ResolveOwner& owner, wire::PrepareCopyParams params, std::optional<std::string> newName) {
    auto error = hooks_.ownerError(owner);
    if (!error.empty()) return {error, {}, 0};
    if (params.resolveOperationId.size() + params.playlistGuid.size() +
        params.contentVersion.value_or("").size() + newName.value_or("").size() + 256 > 8192) return {"RESOURCE_LIMIT", {}, 0};
    auto borrowed = hooks_.borrow(owner, params.resolveOperationId);
    if (!borrowed.error.empty()) return {borrowed.error, {}, 0};
    if (!borrowed.lease) return {"OPERATION_FAILED", {}, 0};
    const auto lease = std::move(borrowed.lease);
    const CopyGuard guard = [&] { return hooks_.validateLease(owner, *lease); };
    const auto& origin = lease->Origin();
    if (params.effect == "move" && !origin) return {"INVALID_PARAMS", {}, 0};
    bool reorder = false;
    if (!newName) {
        const auto target = hooks_.target(params, guard);
        if (!target.error.empty()) return {target.error, {}, 0};
        params.playlistGuid = target.guid;
        if (params.effect == "move" && origin && origin->guid == target.guid) {
            // Same-playlist positions are in the coordinates the rows were read in.
            if (target.version != origin->version) return {"STALE_TARGET", {}, 0};
            params.contentVersion = origin->version;
            reorder = true;
        }
    }
    Collect();
    error = guard();
    if (!error.empty()) return {error, {}, 0};
    std::size_t owned = 0;
    for (const auto& [id, work] : records_) if (work->visible && work->owner == owner) ++owned;
    if (owned >= 2 || records_.size() >= 4) return {"RESOURCE_LIMIT", {}, 0};
    const auto id = hooks_.newId();
    if (id.empty() || records_.contains(id)) return {"OPERATION_FAILED", {}, 0};
    auto work = std::make_shared<Work>();
    work->owner = owner;
    work->params = std::move(params);
    work->reorder = reorder;
    if (work->params.effect == "move" && origin) work->origin = *origin;
    work->state.copyId = id;
    work->state.effect = work->params.effect;
    work->state.status = "prepared";
    work->state.count = static_cast<std::int64_t>(lease->Items().size());
    work->state.playlistGuid = work->params.playlistGuid;
    work->state.newPlaylistName = std::move(newName);
    work->deadline = (std::min)(hooks_.now() + kTtl, lease->ExpiresAt());
    const auto remaining = work->deadline - hooks_.now();
    if (remaining <= 0) return {"NOT_FOUND", {}, 0};
    records_.emplace(id, work);
    return {{}, std::move(work), remaining};
}

api::Result<wire::CommitCopyResult> DndCopyService::Commit(const ResolveOwner& owner, const std::string& id) {
    WorkPtr work;
    const auto error = Lookup(owner, id, work);
    if (!error.empty()) return Failure(error);
    if (work->state.status != "prepared") return wire::CommitCopyResult{id, work->state.status};
    if (active_) return Failure("BUSY");
    work->state.status = "pending";
    active_ = work;
    const wire::CommitCopyResult receipt{id, "pending"};
    Schedule(work);
    return receipt;
}

api::Result<wire::GetCopyStateResult> DndCopyService::State(const ResolveOwner& owner, const std::string& id) {
    WorkPtr work;
    const auto error = Lookup(owner, id, work);
    if (!error.empty()) return Failure(error);
    return work->state;
}

api::Result<wire::CancelCopyResult> DndCopyService::Cancel(const ResolveOwner& owner, const std::string& id) {
    WorkPtr work;
    const auto error = Lookup(owner, id, work);
    if (!error.empty()) return Failure(error);
    if (!Terminal(work->state.status)) {
        work->state.cancellationRequested = true;
        if (!work->state.backupAttempted && !work->state.creationAttempted) Finish(work, "cancelled", "CANCELLED");
    }
    return wire::CancelCopyResult{work->state.cancellationRequested,
        work->state.backupAttempted || work->state.creationAttempted, work->state.status};
}

api::Result<void> DndCopyService::Release(const ResolveOwner& owner, const std::string& id) {
    WorkPtr work;
    const auto error = Lookup(owner, id, work);
    if (!error.empty()) return Failure(error);
    if (work->state.status == "pending" || work->state.status == "committing") return Failure("OPERATION_PENDING");
    work->visible = false;
    records_.erase(id);
    return api::Ok();
}

void DndCopyService::Invalidate(const ResolveOwner& owner) {
    // Hide every ID before cleanup can destroy a collection and reenter this service.
    for (const auto& [id, work] : records_) if (work->owner == owner) work->visible = false;
    Collect();
}

std::string DndCopyService::Guard(const WorkPtr& work) {
    const auto lease = work->lease;
    if (!lease) return "NOT_FOUND";
    auto error = hooks_.validateLease(work->owner, *lease);
    if (!work->visible) return "NOT_FOUND";
    if (work->state.cancellationRequested) return "CANCELLED";
    if (hooks_.now() >= work->deadline) return "NOT_FOUND";
    return error;
}

void DndCopyService::Schedule(const WorkPtr& work) {
    try { hooks_.schedule([this, work] { Step(work); }); }
    catch (...) { Stop(work, "OPERATION_FAILED"); }
}

void DndCopyService::Finish(const WorkPtr& work, const std::string& status, const std::string& error) {
    if (Terminal(work->state.status)) return;
    work->state.status = status;
    if (!error.empty()) work->state.failureCode = error;
    work->deadline = hooks_.now() + kTtl;
    auto released = std::move(work->lease);
    released.reset();
    if (active_ == work) active_.reset();
    if (work->notified) return;
    work->notified = true;
    try {
        const auto ownerError = hooks_.ownerError(work->owner);
        if (!work->visible || !ownerError.empty()) return;
        const auto& s = work->state;
        hooks_.emit(work->owner, {s.copyId, s.status, s.cancellationRequested, s.count, s.playlistGuid,
            s.backupAttempted, s.backupReturned, s.undoHistoryMayHaveChanged, s.selectionApplied,
            s.focusApplied, s.actualPlaylistGuid, s.insertedCount, s.position, s.failureCode,
            s.newPlaylistName, s.creationAttempted, s.creationReturned, s.playlistCreated, s.effect,
            s.movedCount, s.sourceRemovalAttempted, s.sourceRemovalReturned, s.sourceRemovedCount,
            s.sourceFailureCode});
    } catch (...) {}
}

void DndCopyService::Stop(const WorkPtr& work, const std::string& error) {
    const auto& s = work->state;
    const bool inserted = (s.insertedCount && *s.insertedCount > 0) || (s.movedCount && *s.movedCount > 0);
    const bool insertionUnknown = work->insertEntered && !work->insertion.knownNoInsert;
    const bool creationUnknown = work->state.creationAttempted && !work->state.playlistCreated && !work->knownNoCreate;
    if (!inserted && (insertionUnknown || creationUnknown)) Finish(work, "unknown", error);
    else if (inserted || work->state.playlistCreated) Finish(work, "partial", error);
    else if (!work->state.backupAttempted && !work->state.creationAttempted && error == "CANCELLED") Finish(work, "cancelled", error);
    else Finish(work, "failed", error);
}

void DndCopyService::Step(const WorkPtr& work) {
    if (Terminal(work->state.status)) return;
    try {
        if (!work->lease) {
            auto borrowed = hooks_.borrow(work->owner, work->params.resolveOperationId);
            if (Terminal(work->state.status)) return;
            if (!borrowed.error.empty()) { Stop(work, borrowed.error); return; }
            work->lease = std::move(borrowed.lease);
        }
        // Every external call in this step can invalidate and clear the work record.
        const auto lease = work->lease;
        auto error = Guard(work);
        if (!error.empty()) { Stop(work, error); return; }
        const auto& items = lease->Items();
        const auto end = (std::min)(work->offset + 16, items.size());
        while (work->offset < end) {
            const bool allowed = hooks_.allowed(items[work->offset].path);
            error = Guard(work);
            if (!error.empty()) { Stop(work, error); return; }
            if (!allowed) { Stop(work, "PERMISSION_DENIED"); return; }
            ++work->offset;
        }
        if (work->offset < items.size()) { Schedule(work); return; }
        const CopyGuard guard = [this, work] { return Guard(work); };
        if (items.empty()) {
            if (!work->state.newPlaylistName) {
                const auto target = hooks_.target(work->params, guard);
                if (!target.error.empty()) { Stop(work, target.error); return; }
                work->state.actualPlaylistGuid = target.guid;
            }
            error = guard();
            if (!error.empty()) { Stop(work, error); return; }
            work->state.insertedCount = 0;
            Finish(work, "completed");
            return;
        }
        if (work->state.newPlaylistName && !work->state.creationAttempted) {
            const auto created = hooks_.create(*work->state.newPlaylistName, guard, [work] {
                work->state.status = "committing";
                work->state.creationAttempted = true;
            }, [work] { work->state.creationReturned = true; });
            work->knownNoCreate = created.knownNoCreate;
            if (!created.guid.empty()) {
                work->state.playlistCreated = true;
                work->state.actualPlaylistGuid = created.guid;
                work->params.playlistGuid = created.guid;
            }
            if (!created.error.empty()) { Stop(work, created.error); return; }
            if (created.guid.empty() || created.version.empty()) { Stop(work, "OPERATION_FAILED"); return; }
            work->params.placement = "insert";
            work->params.position = 0;
            work->params.contentVersion = created.version;
            error = guard();
            if (!error.empty()) { Stop(work, error); return; }
            work->offset = 0;
            Schedule(work);
            return;
        }
        if (work->reorder && !work->state.backupAttempted) {
            const auto target = hooks_.target(work->params, guard);
            if (!target.error.empty()) { Stop(work, target.error); return; }
            const auto position = work->params.position ? static_cast<std::size_t>(*work->params.position) : target.total;
            const auto plan = PlanRowMove(target.total, work->origin.rows, position);
            if (!plan) { Stop(work, "STALE_TARGET"); return; }
            // The rows already sit there: no undo point and no SDK call.
            if (plan->identity) {
                work->state.actualPlaylistGuid = target.guid;
                work->state.movedCount = work->state.count;
                work->state.position = static_cast<std::int64_t>(plan->start);
                Finish(work, "completed");
                return;
            }
        }
        if (!work->state.backupAttempted) {
            error = hooks_.backup(work->params, guard, [work] {
                work->state.status = "committing";
                work->state.backupAttempted = true;
                work->state.undoHistoryMayHaveChanged = true;
            });
            if (!error.empty()) { Stop(work, error); return; }
            work->state.backupReturned = true;
            error = guard();
            if (!error.empty()) { Stop(work, error); return; }
            work->offset = 0;
            Schedule(work);
            return;
        }
        const CopyEnter entered = [work] { work->insertEntered = true; };
        work->insertion = work->reorder ? hooks_.reorder(work->params, work->origin, *lease, guard, entered)
                                        : hooks_.insert(work->params, *lease, guard, entered);
        const auto& inserted = work->insertion;
        auto& confirmed = work->reorder ? work->state.movedCount : work->state.insertedCount;
        if (inserted.count && inserted.position && !inserted.version.empty()) {
            work->state.actualPlaylistGuid = work->params.playlistGuid;
            confirmed = inserted.count;
            work->state.position = inserted.position;
        } else if (inserted.knownNoInsert) confirmed = 0;
        if (!inserted.error.empty()) { Stop(work, inserted.error); return; }
        if (!confirmed || *confirmed != work->state.count) { Stop(work, "OPERATION_FAILED"); return; }
        if (work->params.effect == "move" && !work->reorder) {
            // The target keeps its rows whatever happens here; no cross-playlist rollback.
            CopySourceRemoval removal;
            try {
                removal = hooks_.removeSource(work->origin, guard,
                    [work] { work->state.sourceRemovalAttempted = true; },
                    [work] { work->state.sourceRemovalReturned = true; });
            } catch (...) {
                // The hook could not report how far it got, so the rows may have been removed.
                removal = {"OPERATION_FAILED", {}};
            }
            work->state.sourceRemovedCount = removal.count;
            error = removal.error;
            if (error.empty() && removal.count != work->state.count) error = "OPERATION_FAILED";
            if (!error.empty()) { work->state.sourceFailureCode = error; Stop(work, error); return; }
        }
        error = guard();
        if (!error.empty()) { Stop(work, error); return; }
        if (work->params.clearSelection || work->params.selectInserted) {
            error = hooks_.selection(work->params, *lease, inserted, guard);
            if (!error.empty()) { Stop(work, error); return; }
            work->state.selectionApplied = true;
            error = guard();
            if (!error.empty()) { Stop(work, error); return; }
        }
        if (work->params.focusInserted) {
            error = hooks_.focus(work->params, *lease, inserted, guard);
            if (!error.empty()) { Stop(work, error); return; }
            work->state.focusApplied = true;
            error = guard();
            if (!error.empty()) { Stop(work, error); return; }
        }
        Finish(work, "completed");
    } catch (...) { Stop(work, "OPERATION_FAILED"); }
}
} // namespace fb2k_dnd
