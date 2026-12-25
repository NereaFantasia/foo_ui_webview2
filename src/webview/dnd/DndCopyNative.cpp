#include "pch.h"
#include "webview/dnd/DndCopyNative.h"
#include "webview/dnd/DndPlaylistVersions.h"
#include "webview/dnd/DndResolveNative.h"
#include "webview/dnd/DndRowMove.h"
#include "api/EventEmit.h"
#include "api/TrackRow.h"
#include "core/QueueManager.h"
#include "core/WebViewContext.h"
#include "domain/PathSecurity.h"
#include "utils/GuidUtils.h"
#include "webview/WebViewHost.h"
#include <chrono>
#include <limits>

namespace fb2k_dnd {
namespace {
namespace wire = api::dnd;
struct InsertEvidence {
    std::string guid;
    const pfc::list_base_const_t<metadb_handle_ptr>* expected = nullptr;
    std::size_t changes = 0;
    std::size_t added = 0;
    std::size_t position = 0;
    bool matches = false;
    std::string version;
};
// Reorder or removal of existing rows in one playlist.
struct RowChangeEvidence {
    std::string guid;
    std::size_t total = 0;
    const std::vector<std::size_t>* removed = nullptr;  // null for a reorder
    std::size_t changes = 0;
    std::size_t matched = 0;
    std::string version;
};
struct CreateEvidence {
    const std::string* name = nullptr;
    std::size_t callbacks = 0;
    std::size_t index = 0;
    std::uint64_t topology = 0;
    std::string guid;
    std::string version;
    bool empty = false;
};
struct NativeState {
    DndPlaylistVersions versions{NewDndId()};
    InsertEvidence* insertion = nullptr;
    RowChangeEvidence* change = nullptr;
    CreateEvidence* creation = nullptr;
    std::uint64_t topology = 0;
    bool failed = false;
};
NativeState& Native() { static NativeState state; return state; }

class VersionCallbacks final : public playlist_callback_impl_base {
public:
    VersionCallbacks() : playlist_callback_impl_base(flag_on_items_added | flag_on_items_removed |
        flag_on_items_reordered | flag_on_items_replaced | flag_on_playlist_created |
        flag_on_playlists_reorder | flag_on_playlists_removed) {}
    void Changed(std::size_t index) {
        auto& state = Native();
        if (auto* evidence = state.insertion) {
            const auto entry = state.versions.Find(evidence->guid);
            if (entry && entry->index == index) ++evidence->changes;
        }
        if (auto* evidence = state.change) {
            const auto entry = state.versions.Find(evidence->guid);
            if (entry && entry->index == index) ++evidence->changes;
        }
        state.versions.ContentChanged(index);
    }
    // Records a callback on the evidence playlist; matches says whether it is the requested change.
    template <typename Matches>
    static void Matched(std::size_t index, bool removal, const Matches& matches) {
        auto& state = Native();
        auto* evidence = state.change;
        if (!evidence || (evidence->removed != nullptr) != removal) return;
        const auto entry = state.versions.Find(evidence->guid);
        if (!entry || entry->index != index) return;
        if (matches(*evidence)) ++evidence->matched;
        evidence->version = entry->value;
    }
    void on_items_added(t_size index, t_size start, metadb_handle_list_cref items, const bit_array&) override try {
        Changed(index);
        auto& state = Native();
        if (auto* evidence = state.insertion) {
            const auto entry = state.versions.Find(evidence->guid);
            if (entry && entry->index == index) {
                ++evidence->added;
                evidence->position = start;
                evidence->matches = items.get_count() == evidence->expected->get_count();
                for (std::size_t i = 0; evidence->matches && i < items.get_count(); ++i) {
                    evidence->matches = items[i] == (*evidence->expected)[i];
                }
                evidence->version = entry->value;
            }
        }
    } catch (...) { Native().failed = true; }
    void on_items_removed(t_size index, const bit_array& mask, t_size oldCount, t_size newCount) override try {
        Changed(index);
        Matched(index, true, [&](const RowChangeEvidence& evidence) {
            const auto& rows = *evidence.removed;
            if (oldCount != evidence.total || newCount != oldCount - rows.size()) return false;
            for (std::size_t i = 0, next = 0; i < oldCount; ++i) {
                const bool expected = next < rows.size() && rows[next] == i;
                if (expected) ++next;
                if (mask[i] != expected) return false;
            }
            return true;
        });
    } catch (...) { Native().failed = true; }
    void on_items_reordered(t_size index, const t_size*, t_size count) override try {
        Changed(index);
        // The resulting rows are checked after the call, so the permutation itself is not compared.
        Matched(index, false, [&](const RowChangeEvidence& evidence) { return count == evidence.total; });
    } catch (...) { Native().failed = true; }
    void on_items_replaced(t_size index, const bit_array&,
        const pfc::list_base_const_t<t_on_items_replaced_entry>&) override try {
        Changed(index);
    } catch (...) { Native().failed = true; }
    void on_playlist_created(t_size index, const char* name, t_size length) override try {
        auto& state = Native();
        ++state.topology;
        state.versions.Created(index);
        auto* evidence = state.creation;
        if (!evidence || ++evidence->callbacks != 1) return;
        pfc::string8 callbackName;
        callbackName.set_string(name, length);
        if (*evidence->name != callbackName.get_ptr()) return;
        evidence->index = index;
        evidence->topology = state.topology;
        auto pm = playlist_manager_v5::get();
        const auto guid = pm->playlist_get_guid(index);
        if (state.topology != evidence->topology) return;
        evidence->guid = GuidUtils::GuidToString(guid);
        evidence->version = state.versions.Observe(evidence->guid, index).value;
        evidence->empty = pm->playlist_get_item_count(index) == 0;
    } catch (...) { Native().failed = true; }
    void on_playlists_reorder(const t_size* order, t_size count) override try {
        ++Native().topology;
        Native().versions.Reordered(std::vector<std::size_t>(order, order + count));
    } catch (...) { Native().failed = true; }
    void on_playlists_removed(const bit_array& mask, t_size oldCount, t_size) override try {
        ++Native().topology;
        std::vector<bool> removed(oldCount);
        for (std::size_t i = 0; i < oldCount; ++i) removed[i] = mask[i];
        Native().versions.Removed(removed);
    } catch (...) { Native().failed = true; }
};
class CopyLifetime : public initquit {
public:
    void on_init() override { callbacks_ = std::make_unique<VersionCallbacks>(); }
    void on_quit() override { callbacks_.reset(); }
private:
    std::unique_ptr<VersionCallbacks> callbacks_;
};
static initquit_factory_t<CopyLifetime> copyLifetime;

struct Target {
    std::string error;
    std::string guid;
    std::string version;
    std::size_t index = 0;
    std::size_t total = 0;
};

// A callback that threw may have left versions or playlist positions wrong. Outside a write, start
// a new ledger under a new id: every version handed out so far then reads as STALE_TARGET, and a
// page re-reads its snapshot instead of failing until foobar2000 restarts. The write that saw the
// failure still ends from its own evidence.
void RecoverFromFailedCallback() {
    auto& state = Native();
    if (!state.failed || state.insertion || state.change || state.creation) return;
    state.versions = DndPlaylistVersions{NewDndId()};
    state.failed = false;
}

std::string MemoryError(const Target& target) {
    if (Native().failed) return "OPERATION_FAILED";
    const auto entry = Native().versions.Find(target.guid);
    if (!entry || entry->index != target.index || entry->value != target.version) return "STALE_TARGET";
    if (QueueManager::GetInstance().GetShadowPlaylistIndex() == target.index) return "PERMISSION_DENIED";
    return {};
}

Target ReadTarget(const std::string& value, const CopyGuard& guard) {
    Target target;
    GUID guid{};
    if (!GuidUtils::StringToGuid(value, guid)) { target.error = "INVALID_PARAMS"; return target; }
    target.guid = GuidUtils::GuidToString(guid);
    RecoverFromFailedCallback();
    auto pm = playlist_manager_v5::get();
    const auto topology = Native().topology;
    target.index = pm->find_playlist_by_guid(guid);
    if (target.index == pfc::infinite_size) { target.error = "NOT_FOUND"; return target; }
    if (Native().topology != topology) { target.error = "STALE_TARGET"; return target; }
    const auto actual = pm->playlist_get_guid(target.index);
    if (guid != actual || Native().topology != topology) { target.error = "STALE_TARGET"; return target; }
    target.version = Native().versions.Observe(target.guid, target.index).value;
    target.total = pm->playlist_get_item_count(target.index);
    target.error = guard();
    if (target.error.empty()) target.error = MemoryError(target);
    return target;
}

Target WriteTarget(const wire::PrepareCopyParams& params, const CopyGuard& guard,
                   const std::string* afterVersion = nullptr) {
    auto target = ReadTarget(params.playlistGuid, guard);
    if (!target.error.empty()) return target;
    const auto* expected = afterVersion ? afterVersion :
        (params.contentVersion ? &*params.contentVersion : nullptr);
    if (expected && *expected != target.version) target.error = "STALE_TARGET";
    if (!afterVersion && params.position && static_cast<std::uint64_t>(*params.position) > target.total) {
        target.error = "STALE_TARGET";
    }
    return target;
}

bool RowsMatch(const Target& target, std::size_t position, metadb_handle_list_cref handles) {
    if (position > target.total || handles.get_count() > target.total - position) return false;
    auto pm = playlist_manager::get();
    for (std::size_t i = 0; i < handles.get_count(); ++i) {
        if (!MemoryError(target).empty()) return false;
        const auto current = pm->playlist_get_item_handle(target.index, position + i);
        if (current != handles[i] || !MemoryError(target).empty()) return false;
    }
    return true;
}

CopyCreation Create(const std::string& name, const CopyGuard& guard,
                    const CopyEnter& enter, const CopyEnter& returned) {
    CopyCreation result;
    auto pm = playlist_manager_v5::get();
    result.error = guard();
    if (!result.error.empty()) { result.knownNoCreate = true; return result; }
    RecoverFromFailedCallback();
    if (Native().failed || Native().creation) return {"OPERATION_FAILED", true, {}, {}};
    CreateEvidence evidence;
    evidence.name = &name;
    const auto before = Native().topology;
    if (before == (std::numeric_limits<std::uint64_t>::max)()) return {"OPERATION_FAILED", true, {}, {}};
    std::size_t index = pfc::infinite_size;
    try {
        struct CreationScope {
            NativeState& state;
            explicit CreationScope(CreateEvidence& e) : state(Native()) { state.creation = &e; }
            ~CreationScope() { state.creation = nullptr; }
        };
        {
            CreationScope scope(evidence);
            enter();
            index = pm->create_playlist(name.c_str(), name.size(), pfc::infinite_size);
            returned();
        }
        if (evidence.callbacks == 0 && index == pfc::infinite_size && Native().topology == before && !Native().failed) {
            return {"OPERATION_FAILED", true, {}, {}};
        }
        if (Native().failed || evidence.callbacks != 1 || evidence.guid.empty() ||
            index != evidence.index || evidence.topology != before + 1 || Native().topology != evidence.topology) {
            return {"OPERATION_FAILED", false, {}, {}};
        }
        const auto current = Native().versions.Find(evidence.guid);
        if (!current || current->index != index) return {"OPERATION_FAILED", false, {}, {}};
        result.guid = evidence.guid;
        result.version = evidence.version;
        // Keep creation facts even if content or the originating document has changed.
        const auto target = ReadTarget(evidence.guid, [] { return std::string{}; });
        if (!target.error.empty()) result.error = target.error;
        else if (!evidence.empty || target.total != 0 || target.version != evidence.version) result.error = "STALE_TARGET";
    } catch (...) { result.error = "OPERATION_FAILED"; }
    return result;
}

std::string Backup(const wire::PrepareCopyParams& params, const CopyGuard& guard, const CopyEnter& enter) {
    auto pm = playlist_manager::get();
    const auto target = WriteTarget(params, guard);
    if (!target.error.empty()) return target.error;
    enter();
    pm->playlist_undo_backup(target.index);
    return {};
}

CopyInsertion Insert(const wire::PrepareCopyParams& params, const ResolveLease& lease,
                     const CopyGuard& guard, const CopyEnter& enter) {
    auto pm = playlist_manager::get();
    const auto& handles = NativeResolvedHandles(lease);
    const auto target = WriteTarget(params, guard);
    if (!target.error.empty()) return {target.error, true, {}, {}, {}};
    const auto position = params.position ? static_cast<std::size_t>(*params.position) : target.total;
    InsertEvidence evidence;
    evidence.guid = target.guid;
    evidence.expected = &handles;
    struct EvidenceScope {
        NativeState& state;
        explicit EvidenceScope(InsertEvidence& e) : state(Native()) { state.insertion = &e; }
        ~EvidenceScope() { state.insertion = nullptr; }
    };
    std::size_t returned;
    {
        EvidenceScope scope(evidence);
        enter();
        returned = pm->playlist_insert_items(target.index, position, handles, pfc::bit_array_false());
    }
    if (evidence.changes == 0 && returned == pfc::infinite_size && MemoryError(target).empty()) {
        const bool locked = pm->playlist_lock_is_present(target.index);
        if (MemoryError(target).empty()) {
            return {locked ? "LOCKED" : "OPERATION_FAILED", true, {}, {}, {}};
        }
    }
    if (evidence.changes != 1 || evidence.added != 1 || !evidence.matches ||
        returned != evidence.position || returned != position) return {"OPERATION_FAILED", false, {}, {}, {}};
    // Observe effects even if the source document disappeared inside insertion.
    const auto after = ReadTarget(target.guid, [] { return std::string{}; });
    if (!after.error.empty() || after.version != evidence.version ||
        after.total != target.total + handles.get_count() || !RowsMatch(after, returned, handles) ||
        !MemoryError(after).empty()) return {"OPERATION_FAILED", false, {}, {}, {}};
    return {{}, false, static_cast<std::int64_t>(handles.get_count()),
        static_cast<std::int64_t>(returned), after.version};
}

struct ChangeScope {
    NativeState& state;
    explicit ChangeScope(RowChangeEvidence& e) : state(Native()) { state.change = &e; }
    ~ChangeScope() { state.change = nullptr; }
    ChangeScope(const ChangeScope&) = delete;
    ChangeScope& operator=(const ChangeScope&) = delete;
};

// A call that returned false with nothing changed: LOCKED when a lock is present.
std::string Rejection(const Target& target) {
    const bool locked = playlist_manager::get()->playlist_lock_is_present(target.index);
    if (!MemoryError(target).empty()) return "STALE_TARGET";
    return locked ? "LOCKED" : "OPERATION_FAILED";
}

CopyInsertion Reorder(const wire::PrepareCopyParams& params, const ResolveRowOrigin& origin,
                      const ResolveLease& lease, const CopyGuard& guard, const CopyEnter& enter) {
    auto pm = playlist_manager::get();
    const auto& handles = NativeResolvedHandles(lease);
    const auto target = WriteTarget(params, guard, &origin.version);
    if (!target.error.empty()) return {target.error, true, {}, {}, {}};
    if (target.guid != origin.guid) return {"STALE_TARGET", true, {}, {}, {}};
    const auto position = params.position ? static_cast<std::size_t>(*params.position) : target.total;
    const auto plan = PlanRowMove(target.total, origin.rows, position);
    if (!plan || plan->identity) return {"STALE_TARGET", true, {}, {}, {}};
    RowChangeEvidence evidence;
    evidence.guid = target.guid;
    evidence.total = target.total;
    bool returned;
    {
        ChangeScope scope(evidence);
        enter();
        returned = pm->playlist_reorder_items(target.index, plan->order.data(), plan->order.size());
    }
    if (evidence.changes == 0 && !returned && MemoryError(target).empty()) return {Rejection(target), true, {}, {}, {}};
    if (!returned || evidence.changes != 1 || evidence.matched != 1) return {"OPERATION_FAILED", false, {}, {}, {}};
    const auto after = ReadTarget(target.guid, [] { return std::string{}; });
    if (!after.error.empty() || after.version != evidence.version || after.total != target.total ||
        !RowsMatch(after, plan->start, handles) || !MemoryError(after).empty()) return {"OPERATION_FAILED", false, {}, {}, {}};
    return {{}, false, static_cast<std::int64_t>(handles.get_count()),
        static_cast<std::int64_t>(plan->start), after.version};
}

CopySourceRemoval RemoveSource(const ResolveRowOrigin& origin, const CopyGuard& guard,
                               const CopyEnter& attempted, const CopyEnter& returnedCall) {
    bool entered = false;
    try {
        auto pm = playlist_manager::get();
        auto target = ReadTarget(origin.guid, guard);
        if (target.error.empty() && target.version != origin.version) target.error = "STALE_TARGET";
        if (!target.error.empty()) return {target.error, 0};
        pfc::bit_array_bittable mask(target.total);
        for (const auto row : origin.rows) {
            if (row >= target.total) return {"STALE_TARGET", 0};
            mask.set(row, true);
        }
        attempted();
        pm->playlist_undo_backup(target.index);
        // Backup does not touch content; a change or cancellation seen here keeps the rows.
        auto error = guard();
        if (error.empty()) error = MemoryError(target);
        if (!error.empty()) return {error, 0};
        RowChangeEvidence evidence;
        evidence.guid = target.guid;
        evidence.total = target.total;
        evidence.removed = &origin.rows;
        bool removed;
        {
            ChangeScope scope(evidence);
            entered = true;
            removed = pm->playlist_remove_items(target.index, mask);
            returnedCall();
        }
        if (evidence.changes == 0 && !removed && MemoryError(target).empty()) return {Rejection(target), 0};
        if (!removed || evidence.changes != 1 || evidence.matched != 1) return {"OPERATION_FAILED", {}};
        const auto after = ReadTarget(target.guid, [] { return std::string{}; });
        if (!after.error.empty() || after.version != evidence.version ||
            after.total != target.total - origin.rows.size()) return {"OPERATION_FAILED", {}};
        return {{}, static_cast<std::int64_t>(origin.rows.size())};
    } catch (...) {
        // Before the removal call nothing was removed; once entered, its effect is unknown.
        if (entered) return {"OPERATION_FAILED", {}};
        return {"OPERATION_FAILED", 0};
    }
}

Target OptionTarget(const wire::PrepareCopyParams& params, const ResolveLease& lease,
                    const CopyInsertion& insertion, const CopyGuard& guard) {
    auto target = WriteTarget(params, [] { return std::string{}; }, &insertion.version);
    if (!target.error.empty()) return target;
    if (!insertion.position || !RowsMatch(target, static_cast<std::size_t>(*insertion.position),
                                         NativeResolvedHandles(lease))) target.error = "STALE_TARGET";
    if (target.error.empty()) target.error = guard();
    if (target.error.empty()) target.error = MemoryError(target);
    return target;
}

std::string Selection(const wire::PrepareCopyParams& params, const ResolveLease& lease,
                      const CopyInsertion& insertion, const CopyGuard& guard) {
    auto pm = playlist_manager::get();
    const auto target = OptionTarget(params, lease, insertion, guard);
    if (!target.error.empty()) return target.error;
    const auto start = static_cast<std::size_t>(*insertion.position);
    const auto count = lease.Items().size();
    pfc::bit_array_bittable affected(target.total), selected(target.total);
    for (std::size_t i = 0; i < target.total; ++i) {
        const bool inserted = i >= start && i - start < count;
        affected.set(i, params.clearSelection || (params.selectInserted && inserted));
        selected.set(i, params.selectInserted && inserted);
    }
    pm->playlist_set_selection(target.index, affected, selected);
    auto error = guard();
    if (error.empty()) error = MemoryError(target);
    if (!error.empty()) return error;
    for (std::size_t i = 0; i < target.total; ++i) {
        if (!affected[i]) continue;
        const bool actual = pm->playlist_is_item_selected(target.index, i);
        if (!MemoryError(target).empty()) return "STALE_TARGET";
        if (actual != selected[i]) return "OPERATION_FAILED";
    }
    return MemoryError(target);
}

std::string Focus(const wire::PrepareCopyParams& params, const ResolveLease& lease,
                  const CopyInsertion& insertion, const CopyGuard& guard) {
    auto pm = playlist_manager::get();
    const auto target = OptionTarget(params, lease, insertion, guard);
    if (!target.error.empty()) return target.error;
    const auto position = static_cast<std::size_t>(*insertion.position);
    pm->playlist_set_focus_item(target.index, position);
    auto error = guard();
    if (error.empty()) error = MemoryError(target);
    if (!error.empty()) return error;
    const auto actual = pm->playlist_get_focus_item(target.index);
    error = MemoryError(target);
    if (!error.empty()) return error;
    return actual == position ? "" : "OPERATION_FAILED";
}

bool MediaAllowed(const std::string& path) {
    std::wstring error;
    return PathSecurity::Instance().ValidateMediaAccess(Utf8ToWide(path), error);
}

CopyHooks Hooks() {
    CopyHooks hooks;
    hooks.now = [] { return std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::steady_clock::now().time_since_epoch()).count(); };
    hooks.newId = NewDndId;
    hooks.ownerError = ValidateResolveOwner;
    hooks.borrow = [](const ResolveOwner& owner, const std::string& id) { return ResolveService().Borrow(owner, id); };
    hooks.validateLease = [](const ResolveOwner& owner, const ResolveLease& lease) { return ResolveService().ValidateLease(owner, lease); };
    hooks.allowed = MediaAllowed;
    hooks.schedule = [](std::function<void()> run) { fb2k::inMainThread(std::move(run)); };
    hooks.target = [](const wire::PrepareCopyParams& params, const CopyGuard& guard) {
        const auto target = WriteTarget(params, guard);
        return CopyTarget{target.error, target.guid, target.total, target.version};
    };
    hooks.create = Create;
    hooks.backup = Backup;
    hooks.insert = Insert;
    hooks.reorder = Reorder;
    hooks.removeSource = RemoveSource;
    hooks.selection = Selection;
    hooks.focus = Focus;
    hooks.emit = [](const ResolveOwner& owner, const wire::CopyCompletedPayload& payload) {
        const auto hwnd = reinterpret_cast<HWND>(owner.hwnd);
        if (CaptureResolveOwner(hwnd) != owner) return;
        if (auto* host = WebViewContext::GetInstance().GetWebViewHost(hwnd)) {
            api::emit::Post<wire::events::CopyCompleted>(*host, payload);
        }
    };
    return hooks;
}
}

DndCopyService& CopyService() { static DndCopyService service(Hooks()); return service; }

ResolveRowCapture CapturePlaylistRows(const ResolveOwner& owner, const wire::DndRowSource& rows) {
    ResolveRowCapture result;
    const auto guard = [&] { return ValidateResolveOwner(owner); };
    const auto target = ReadTarget(rows.playlistGuid, guard);
    if (!target.error.empty()) { result.error = target.error; return result; }
    if (target.version != rows.contentVersion) { result.error = "STALE_TARGET"; return result; }
    auto pm = playlist_manager::get();
    metadb_handle_list handles;
    handles.prealloc(rows.indices.size());
    std::vector<std::size_t> indices;
    indices.reserve(rows.indices.size());
    for (const auto index : rows.indices) {
        // The version matched, so a row past the end is the caller's mistake.
        if (static_cast<std::uint64_t>(index) >= target.total) { result.error = "INVALID_PARAMS"; return result; }
        auto item = pm->playlist_get_item_handle(target.index, static_cast<std::size_t>(index));
        if (!item.is_valid() || !MemoryError(target).empty()) { result.error = "STALE_TARGET"; return result; }
        handles.add_item(item);
        indices.push_back(static_cast<std::size_t>(index));
    }
    result.error = guard();
    if (result.error.empty()) result.error = MemoryError(target);
    if (!result.error.empty()) return result;
    result.collection = MakeNativeCollection(handles);
    result.origin = {target.guid, target.version, std::move(indices)};
    return result;
}

api::Result<wire::GetPlaylistSnapshotResult> GetPlaylistSnapshot(
    const ResolveOwner& owner, const wire::GetPlaylistSnapshotParams& params) {
    auto error = ValidateResolveOwner(owner);
    const auto fail = [](const std::string& code) { return api::Fail("Could not read the playlist snapshot: " + code, code); };
    if (!error.empty()) return fail(error);
    const auto guard = [&] { return ValidateResolveOwner(owner); };
    const auto target = ReadTarget(params.playlistGuid, guard);
    if (!target.error.empty()) return fail(target.error);
    wire::GetPlaylistSnapshotResult result{target.guid, target.version, params.start, 0,
        static_cast<std::int64_t>(target.total), {}};
    auto pm = playlist_manager::get();
    const auto start = static_cast<std::uint64_t>(params.start);
    for (std::size_t i = 0; i < static_cast<std::size_t>(params.count) && start < target.total &&
         i < target.total - start; ++i) {
        error = MemoryError(target);
        if (!error.empty()) return fail(error);
        auto item = pm->playlist_get_item_handle(target.index, static_cast<std::size_t>(start) + i);
        if (!item.is_valid() || !MemoryError(target).empty()) return fail("STALE_TARGET");
        const auto identity = TrackIdentityOf(item);
        const bool allowed = MediaAllowed(identity.path);
        error = guard();
        if (!error.empty()) return fail(error);
        error = MemoryError(target);
        if (!error.empty()) return fail(error);
        if (!allowed) return fail("PERMISSION_DENIED");
        result.items.push_back({static_cast<std::int64_t>(start + i), identity.handle, identity.path, identity.subsong});
        result.count = static_cast<std::int64_t>(result.items.size());
        if (wire::ToJson(result).dump().size() + 15 > 64 * 1024) {
            result.items.pop_back();
            result.count = static_cast<std::int64_t>(result.items.size());
            if (result.items.empty()) return fail("RESOURCE_LIMIT");
            break;
        }
    }
    error = guard();
    if (error.empty()) error = MemoryError(target);
    if (!error.empty()) return fail(error);
    return result;
}
} // namespace fb2k_dnd
