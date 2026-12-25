#pragma once

#include "webview/dnd/DndResolveService.h"

namespace fb2k_dnd {
using CopyGuard = std::function<std::string()>;
using CopyEnter = std::function<void()>;

struct CopyTarget {
    std::string error;
    std::string guid;
    std::size_t total = 0;
    std::string version;
};

struct CopyInsertion {
    std::string error;
    bool knownNoInsert = false;
    std::optional<std::int64_t> count;
    std::optional<std::int64_t> position;
    std::string version;
};

struct CopySourceRemoval {
    std::string error;
    std::optional<std::int64_t> count;  // set only when observed, including a known zero
};

struct CopyCreation {
    std::string error;
    bool knownNoCreate = false;
    std::string guid;
    std::string version;
};

struct CopyHooks {
    std::function<std::int64_t()> now;
    std::function<std::string()> newId;
    std::function<std::string(const ResolveOwner&)> ownerError;
    std::function<ResolveBorrow(const ResolveOwner&, const std::string&)> borrow;
    std::function<std::string(const ResolveOwner&, const ResolveLease&)> validateLease;
    std::function<bool(const std::string&)> allowed;
    std::function<void(std::function<void()>)> schedule;
    std::function<CopyTarget(const api::dnd::PrepareCopyParams&, const CopyGuard&)> target;
    std::function<CopyCreation(const std::string&, const CopyGuard&, const CopyEnter&, const CopyEnter&)> create;
    std::function<std::string(const api::dnd::PrepareCopyParams&, const CopyGuard&, const CopyEnter&)> backup;
    std::function<CopyInsertion(const api::dnd::PrepareCopyParams&, const ResolveLease&,
                                const CopyGuard&, const CopyEnter&)> insert;
    // Same-playlist MOVE: one reorder of the origin rows; the result reports the moved block.
    std::function<CopyInsertion(const api::dnd::PrepareCopyParams&, const ResolveRowOrigin&, const ResolveLease&,
                                const CopyGuard&, const CopyEnter&)> reorder;
    // Cross-playlist MOVE after a confirmed insertion: backup, then one removal of the origin rows.
    std::function<CopySourceRemoval(const ResolveRowOrigin&, const CopyGuard&,
                                    const CopyEnter& attempted, const CopyEnter& returned)> removeSource;
    std::function<std::string(const api::dnd::PrepareCopyParams&, const ResolveLease&, const CopyInsertion&,
                             const CopyGuard&)> selection;
    std::function<std::string(const api::dnd::PrepareCopyParams&, const ResolveLease&, const CopyInsertion&,
                             const CopyGuard&)> focus;
    std::function<void(const ResolveOwner&, const api::dnd::CopyCompletedPayload&)> emit;
};

// All work is serialized on the main thread. Public IDs never confer source authority.
class DndCopyService {
public:
    explicit DndCopyService(CopyHooks hooks);
    api::Result<api::dnd::PrepareCopyResult> Prepare(const ResolveOwner&, const api::dnd::PrepareCopyParams&);
    api::Result<api::dnd::PrepareNewPlaylistCopyResult> PrepareNew(
        const ResolveOwner&, const api::dnd::PrepareNewPlaylistCopyParams&);
    api::Result<api::dnd::CommitCopyResult> Commit(const ResolveOwner&, const std::string& id);
    api::Result<api::dnd::GetCopyStateResult> State(const ResolveOwner&, const std::string& id);
    api::Result<api::dnd::CancelCopyResult> Cancel(const ResolveOwner&, const std::string& id);
    api::Result<void> Release(const ResolveOwner&, const std::string& id);
    void Invalidate(const ResolveOwner&);
private:
    struct Work;
    using WorkPtr = std::shared_ptr<Work>;
    struct Preparation;
    Preparation PrepareIntent(const ResolveOwner&, api::dnd::PrepareCopyParams, std::optional<std::string>);
    std::string Lookup(const ResolveOwner&, const std::string&, WorkPtr&);
    std::string Guard(const WorkPtr&);
    void Collect();
    void Schedule(const WorkPtr&);
    void Step(const WorkPtr&);
    void Finish(const WorkPtr&, const std::string& status, const std::string& error = {});
    void Stop(const WorkPtr&, const std::string& error);
    CopyHooks hooks_;
    std::map<std::string, WorkPtr> records_;
    WorkPtr active_;
};
} // namespace fb2k_dnd
