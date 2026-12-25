#include "pch.h"
#include "webview/dnd/DndResolveService.h"

#include <algorithm>
#include <atomic>
#include <chrono>

namespace fb2k_dnd {

struct ResolveLease::Storage {
    explicit Storage(ResolveRecordPtr value) : record(std::move(value)) { record->storageRetained = true; }
    ~Storage() {
        // Native destructors can reenter admission. Keep the independent capacity
        // record charged until all owned data has actually been released.
        input.reset();
        collection.reset();
        { std::vector<api::dnd::ResolvedItem> released; released.swap(items); }
        DndResolveRegistry::StorageReleased(record);
    }
    ResolveRecordPtr record;
    std::shared_ptr<ResolveInput> input;
    std::shared_ptr<const ResolveCollection> collection;
    std::vector<api::dnd::ResolvedItem> items;
    std::optional<ResolveRowOrigin> origin;
    std::size_t bytes = 2;
};

const ResolveCollection& ResolveLease::Collection() const { return *storage_->collection; }
std::int64_t ResolveLease::ExpiresAt() const { return storage_->record->terminalAt + DndResolveRegistry::kTtlMs; }
const std::vector<api::dnd::ResolvedItem>& ResolveLease::Items() const { return storage_->items; }
const std::optional<ResolveRowOrigin>& ResolveLease::Origin() const { return storage_->origin; }

std::string DndResolveService::ValidateLease(const ResolveOwner& owner, const ResolveLease& lease) {
    const auto storage = lease.storage_;
    const auto capturedOwner = owner;
    if (!storage) return "NOT_FOUND";
    ResolveRecordPtr record;
    auto error = Lookup(capturedOwner, storage->record->id, record);
    if (!error.empty()) return error;
    if (record != storage->record) return "NOT_FOUND";
    return CheckReadable(record);
}
namespace {
namespace wire = api::dnd;
constexpr std::size_t kBatch = 16;
constexpr std::size_t kInputBytes = 64 * 1024;
constexpr std::size_t kPathBytes = 4096;
constexpr std::size_t kPageBytes = 64 * 1024;

class BatchMeasurement {
public:
    BatchMeasurement(const ResolveHooks& hooks, const char* name) : hooks_(hooks), name_(name) {}
    ~BatchMeasurement() noexcept {
        try {
            if (hooks_.batchMeasured) hooks_.batchMeasured(name_, std::chrono::duration_cast<std::chrono::microseconds>(
                std::chrono::steady_clock::now() - start_).count());
        } catch (...) {}
    }
private:
    const ResolveHooks& hooks_;
    const char* name_;
    std::chrono::steady_clock::time_point start_ = std::chrono::steady_clock::now();
};

api::Failure Failure(const std::string& code) {
    return api::Fail("Could not access the requested resolve operation: " + code, code);
}

std::string InputError(const wire::ResolveAsyncParams& params) {
    const int inputs = int{params.paths.has_value()} + int{params.handles.has_value()} + int{params.rows.has_value()};
    if (inputs != 1 || (!params.paths && params.noFilter)) return "INVALID_PARAMS";
    if (params.rows) {
        const auto& rows = *params.rows;
        if (rows.playlistGuid.empty() || rows.contentVersion.empty() || rows.indices.empty() ||
            rows.contentVersion.find('\0') != std::string::npos) return "INVALID_PARAMS";
        for (std::size_t i = 0; i < rows.indices.size(); ++i) {
            if (rows.indices[i] < 0 || (i > 0 && rows.indices[i] <= rows.indices[i - 1])) return "INVALID_PARAMS";
        }
    } else if (params.paths) {
        for (const auto& path : *params.paths) {
            if (path.empty() || path.find('\0') != std::string::npos) return "INVALID_PARAMS";
        }
    } else {
        for (const auto& handle : *params.handles) {
            if (handle.path.empty() || handle.path.find('\0') != std::string::npos ||
                handle.path.find("|subsong:") != std::string::npos ||
                handle.subsong < 0 || handle.subsong > UINT32_MAX) return "INVALID_PARAMS";
        }
    }
    return {};
}
}

struct DndResolveService::Preparation {
    ResolveOwner owner;
    std::vector<wire::ResolveHandle> inputs;
    bool handles = false;
    bool noFilter = false;
    std::size_t offset = 0;
    std::size_t bytes = 0;
    bool building = false;
    std::shared_ptr<ResolveInput> native;
    Reply<wire::ResolveAsyncResult> reply;
};

struct DndResolveService::Work {
    ResolveRecordPtr record;
    std::shared_ptr<ResolveLease::Storage> storage;
};

struct DndResolveService::Read {
    std::shared_ptr<ResolveLease::Storage> storage;
    std::size_t offset = 0;
    std::int64_t start = 0;
    std::int64_t count = 0;
    Reply<wire::GetResolvedItemsResult> pageReply;
    Reply<wire::SuggestPlaylistNameResult> nameReply;
    wire::GetResolvedItemsResult page;
    std::size_t pageBytes = 0;
    bool pageFull = false;
};

DndResolveService::DndResolveService(ResolveHooks hooks) : hooks_(std::move(hooks)) {}

std::string DndResolveService::AdmissionError(const ResolveOwner& owner) {
    auto error = hooks_.ownerError(owner);
    if (!error.empty()) return error;
    Collect();
    return preparing_ ? "BUSY" : registry_.AdmissionError(owner, hooks_.now());
}

ResolveOwnedReceipt DndResolveService::AcceptOwned(
    ResolveOwner owner, const std::function<ResolveOwnedInput()>& acquire) {
    auto error = AdmissionError(owner);
    if (!error.empty()) return {{}, error};
    auto work = std::make_shared<Work>();
    const auto admission = registry_.Admit(owner, hooks_.newId(), hooks_.now());
    if (!admission.error.empty()) return {{}, admission.error};
    const auto record = admission.record;
    work->record = record;
    try {
        const auto storage = std::allocate_shared<ResolveLease::Storage>(
            std::pmr::polymorphic_allocator<ResolveLease::Storage>(hooks_.storageResource), record);
        work->storage = storage;
        work_.emplace(record->id, work);
        auto acquired = acquire();
        storage->input = std::move(acquired.input);
        error = hooks_.ownerError(owner);
        if (error.empty()) error = acquired.error;
        if (error.empty() && (!record->visible || record->cancellationRequested)) error = "CANCELLED";
        if (error.empty() && !storage->input) error = "OPERATION_FAILED";
        if (error.empty()) {
            hooks_.schedule([this, work] { DispatchOwned(work); });
            return {record->id, {}};
        }
    } catch (...) { error = "OPERATION_FAILED"; }
    registry_.Finish(record, ResolveStatus::Failed, error, hooks_.now());
    registry_.Release(record);
    Collect();
    return {{}, error};
}

void DndResolveService::DispatchOwned(const std::shared_ptr<Work>& work) {
    const auto record = work->record;
    try {
        const auto storage = work->storage;
        const auto ownerError = hooks_.ownerError(record->owner);
        if (!record->visible || record->cancellationRequested || !ownerError.empty()) {
            Terminal(work, ResolveStatus::Cancelled);
            Collect();
            return;
        }
        if (!storage || !storage->input) { Terminal(work, ResolveStatus::Failed, "OPERATION_FAILED"); return; }
        registry_.MarkDispatched(record);
        storage->input->Dispatch(false, record->owner, [this, work](ResolveNativeCompletion completion) {
            hooks_.schedule([this, work, completion = std::move(completion)]() mutable {
                NativeComplete(work, std::move(completion));
            });
        });
    } catch (...) { Terminal(work, ResolveStatus::Failed, "OPERATION_FAILED"); }
}

ResolveBorrow DndResolveService::Borrow(const ResolveOwner& owner, const std::string& id) {
    ResolveRecordPtr record;
    auto error = Lookup(owner, id, record);
    if (error.empty()) error = registry_.ReadError(record);
    if (!error.empty()) return {nullptr, error};
    const auto found = work_.find(id);
    if (found == work_.end() || !found->second->storage || !found->second->storage->collection) {
        return {nullptr, "OPERATION_FAILED"};
    }
    return {std::unique_ptr<ResolveLease>(new ResolveLease(found->second->storage)), {}};
}

void DndResolveService::Collect() {
    registry_.Expire(hooks_.now());
    for (;;) {
        std::shared_ptr<ResolveLease::Storage> released;
        bool detached = false;
        {
            // Do not allocate in cleanup or retain an iterator across native
            // destruction. A destructor may recursively collect another entry.
            for (auto it = work_.begin(); it != work_.end(); ++it) {
                const auto& record = it->second->record;
                if ((!record->visible || record->status == ResolveStatus::Cancelled ||
                     record->status == ResolveStatus::Failed) && !record->nativePending) {
                    released = std::move(it->second->storage);
                    work_.erase(it);
                    detached = true;
                    break;
                }
            }
        }
        if (!detached) return;
    }
}

void DndResolveService::Resolve(const ResolveOwner& owner, const wire::ResolveAsyncParams& params,
                               Reply<wire::ResolveAsyncResult> reply) {
    auto error = InputError(params);
    if (error.empty()) error = hooks_.ownerError(owner);
    if (!error.empty()) { reply(Failure(error)); return; }
    Collect();
    if (params.rows) { ResolveRows(owner, *params.rows, reply); return; }
    const std::size_t count = params.paths ? params.paths->size() : params.handles->size();
    if (count > 256) { reply(Failure("RESOURCE_LIMIT")); return; }
    std::size_t bytes = 0;
    for (std::size_t i = 0; i < count; ++i) {
        const auto& path = params.paths ? params.paths->at(i) : params.handles->at(i).path;
        if (path.size() > kPathBytes || path.size() > kInputBytes - bytes) {
            reply(Failure("RESOURCE_LIMIT")); return;
        }
        bytes += path.size();
        if (params.paths && path.find("|subsong:") != std::string::npos) {
            reply(Failure("INVALID_PATH")); return;
        }
    }
    error = preparing_ ? "BUSY" : registry_.AdmissionError(owner, hooks_.now());
    if (!error.empty()) { reply(Failure(error)); return; }
    auto request = std::make_shared<Preparation>();
    request->owner = owner;
    request->handles = params.handles.has_value();
    request->noFilter = params.noFilter.value_or(false);
    request->reply = std::move(reply);
    if (params.handles) request->inputs = *params.handles;
    else for (const auto& path : *params.paths) request->inputs.push_back({path, 0});
    preparing_ = true;
    Prepare(request);
}

void DndResolveService::ResolveRows(const ResolveOwner& owner, const wire::DndRowSource& rows,
                                    const Reply<wire::ResolveAsyncResult>& reply) {
    if (rows.indices.size() > DndResolveRegistry::kMaxResultCount) { reply(Failure("RESOURCE_LIMIT")); return; }
    auto error = preparing_ ? "BUSY" : registry_.AdmissionError(owner, hooks_.now());
    if (!error.empty()) { reply(Failure(error)); return; }
    ResolveRowCapture captured;
    try { captured = hooks_.captureRows(owner, rows); }
    catch (...) { captured.error = "OPERATION_FAILED"; }
    // Capture reads the playlist; the document or admission may have changed meanwhile.
    if (captured.error.empty()) captured.error = hooks_.ownerError(owner);
    if (captured.error.empty() && !captured.collection) captured.error = "OPERATION_FAILED";
    if (!captured.error.empty()) { reply(Failure(captured.error)); return; }
    auto work = std::make_shared<Work>();
    const auto admission = registry_.Admit(owner, hooks_.newId(), hooks_.now());
    if (!admission.error.empty()) { reply(Failure(admission.error)); return; }
    work->record = admission.record;
    try {
        work->storage = std::allocate_shared<ResolveLease::Storage>(
            std::pmr::polymorphic_allocator<ResolveLease::Storage>(hooks_.storageResource), work->record);
        work->storage->collection = std::move(captured.collection);
        work->storage->origin = std::move(captured.origin);
        work_.emplace(work->record->id, work);
        // No native dispatch: the rows are already tracks. Validation still runs per item.
        hooks_.schedule([this, work] { ValidateResult(work); });
    } catch (...) { Terminal(work, ResolveStatus::Failed, "OPERATION_FAILED"); }
    reply(wire::ResolveAsyncResult{work->record->id, "pending"});
}

void DndResolveService::Prepare(const std::shared_ptr<Preparation>& request) {
    const BatchMeasurement measurement(hooks_, request->building ? "input-handles" : "input-validation");
    std::string error;
    try {
        error = hooks_.ownerError(request->owner);
        if (error.empty()) {
            const auto end = std::min(request->offset + kBatch, request->inputs.size());
            for (; request->offset < end; ++request->offset) {
                auto& item = request->inputs[request->offset];
                if (!request->building) {
                    try { item.path = hooks_.normalize(item.path); }
                    catch (...) { error = "INVALID_PATH"; break; }
                    error = hooks_.ownerError(request->owner);
                    if (!error.empty()) break;
                    if (item.path.empty() || item.path.find('\0') != std::string::npos ||
                        item.path.find("|subsong:") != std::string::npos) { error = "INVALID_PATH"; break; }
                    if (item.path.size() > kPathBytes || item.path.size() > kInputBytes - request->bytes) {
                        error = "RESOURCE_LIMIT"; break;
                    }
                    request->bytes += item.path.size();
                    const bool allowed = hooks_.allowed(item.path);
                    error = hooks_.ownerError(request->owner);
                    if (error.empty() && !allowed) error = "PERMISSION_DENIED";
                } else {
                    request->native->Add(item.path, static_cast<std::uint32_t>(item.subsong));
                    error = hooks_.ownerError(request->owner);
                }
                if (!error.empty()) break;
            }
        }
        if (error.empty()) {
            if (request->offset == request->inputs.size()) {
                if (request->building) { Dispatch(request); return; }
                request->building = true;
                request->offset = 0;
                request->native = hooks_.newInput(request->handles);
            }
            hooks_.schedule([this, request] { Prepare(request); });
            return;
        }
    } catch (...) { error = "OPERATION_FAILED"; }
    preparing_ = false;
    request->reply(Failure(error));
}

void DndResolveService::Dispatch(const std::shared_ptr<Preparation>& request) {
    preparing_ = false;
    const auto error = hooks_.ownerError(request->owner);
    if (!error.empty()) { request->reply(Failure(error)); return; }
    auto work = std::make_shared<Work>();
    const auto admission = registry_.Admit(request->owner, hooks_.newId(), hooks_.now());
    if (!admission.error.empty()) { request->reply(Failure(admission.error)); return; }
    const auto record = admission.record;
    work->record = record;
    try {
        work->storage = std::allocate_shared<ResolveLease::Storage>(
            std::pmr::polymorphic_allocator<ResolveLease::Storage>(hooks_.storageResource), record);
        work_.emplace(record->id, work);
        // Even an inline native callback is queued. The record already exists, and
        // an exception after dispatch cannot turn its receipt into an ID-less error.
        registry_.MarkDispatched(record);
        request->native->Dispatch(request->noFilter, request->owner,
            [this, work](ResolveNativeCompletion completion) {
                hooks_.schedule([this, work, completion = std::move(completion)]() mutable {
                    NativeComplete(work, std::move(completion));
                });
            });
    } catch (...) { Terminal(work, ResolveStatus::Failed, "OPERATION_FAILED"); }
    request->reply(wire::ResolveAsyncResult{record->id, "pending"});
}

void DndResolveService::NativeComplete(const std::shared_ptr<Work>& work, ResolveNativeCompletion completion) {
    struct Delivery {
        // Destruction runs in reverse order: returned native data must disappear
        // before its reservation, including completion rejected before ready.
        std::shared_ptr<ResolveLease::Storage> storage;
        ResolveNativeCompletion completion;
    } delivery{work->storage, std::move(completion)};
    auto& received = delivery.completion;
    if (delivery.storage) delivery.storage->input.reset();
    if (!registry_.NativeReturned(work->record)) { Collect(); return; }
    if (received.aborted) work->record->cancellationRequested = true;
    if (work->record->cancellationRequested || !hooks_.ownerError(work->record->owner).empty()) {
        Terminal(work, ResolveStatus::Cancelled); return;
    }
    if (!received.error.empty() || !received.collection) {
        Terminal(work, ResolveStatus::Failed, received.error.empty() ? "OPERATION_FAILED" : received.error);
        return;
    }
    if (received.collection->Size() > DndResolveRegistry::kMaxResultCount) {
        Terminal(work, ResolveStatus::Failed, "RESOURCE_LIMIT"); return;
    }
    delivery.storage->collection = std::move(received.collection);
    ValidateResult(work);
}

void DndResolveService::ValidateResult(const std::shared_ptr<Work>& work) {
    const BatchMeasurement measurement(hooks_, "result-validation");
    try {
        const auto record = work->record;
        if (record->status != ResolveStatus::Pending) { Collect(); return; }
        const auto storage = work->storage;
        const auto ownerError = hooks_.ownerError(record->owner);
        if (!ownerError.empty()) {
            registry_.Invalidate(record->owner);
            Terminal(work, ResolveStatus::Cancelled); return;
        }
        if (record->cancellationRequested) { Terminal(work, ResolveStatus::Cancelled); return; }
        const auto collection = storage->collection;
        const auto end = std::min(storage->items.size() + kBatch, collection->Size());
        while (storage->items.size() < end) {
            auto item = collection->Item(storage->items.size());
            item.index = static_cast<std::int64_t>(storage->items.size());
            if (!hooks_.ownerError(record->owner).empty()) {
                registry_.Invalidate(record->owner);
                Terminal(work, ResolveStatus::Cancelled); return;
            }
            const bool allowed = hooks_.allowed(item.path);
            if (!hooks_.ownerError(record->owner).empty()) {
                registry_.Invalidate(record->owner);
                Terminal(work, ResolveStatus::Cancelled); return;
            }
            if (record->status != ResolveStatus::Pending) { Collect(); return; }
            if (record->cancellationRequested) { Terminal(work, ResolveStatus::Cancelled); return; }
            if (!allowed) { Terminal(work, ResolveStatus::Failed, "PERMISSION_DENIED"); return; }
            const auto bytes = wire::ToJson(item).dump().size() + (storage->items.empty() ? 0 : 1);
            if (bytes > DndResolveRegistry::kMaxResultBytes - storage->bytes) {
                Terminal(work, ResolveStatus::Failed, "RESOURCE_LIMIT"); return;
            }
            storage->bytes += bytes;
            storage->items.push_back(std::move(item));
        }
        if (storage->items.size() == collection->Size()) { Terminal(work, ResolveStatus::Ready); return; }
        hooks_.schedule([this, work] { ValidateResult(work); });
    } catch (...) { Terminal(work, ResolveStatus::Failed, "OPERATION_FAILED"); }
}

void DndResolveService::Notify(const ResolveRecordPtr& record) {
    if (!registry_.TakeTerminal(record)) return;
    try {
        if (hooks_.ownerError(record->owner).empty()) {
            wire::ResolveCompletedPayload payload;
            payload.operationId = record->id;
            payload.status = ResolveStatusName(record->status);
            if (record->status == ResolveStatus::Ready) payload.count = static_cast<std::int64_t>(record->count);
            if (record->status == ResolveStatus::Failed) payload.failureCode = record->failureCode;
            hooks_.emit(record->owner, payload);
        }
    } catch (...) {
        // Transport failure does not undo acceptance or change the recorded
        // terminal state. A surviving document can query that state by ID.
    }
    try { hooks_.expireAfter(DndResolveRegistry::kTtlMs, [this] { Collect(); }); }
    catch (...) {
        // Lookups also expire records against the same monotonic deadline.
    }
}

void DndResolveService::Terminal(const std::shared_ptr<Work>& work, ResolveStatus status, const std::string& code) {
    const auto storage = work->storage;
    registry_.Finish(work->record, status, code, hooks_.now(), storage ? storage->items.size() : 0,
                     storage ? storage->bytes : 0);
    Notify(work->record);
    Collect();
}

std::string DndResolveService::Lookup(const ResolveOwner& owner, const std::string& id, ResolveRecordPtr& record) {
    auto error = hooks_.ownerError(owner);
    if (!error.empty()) return error;
    Collect();
    record = registry_.Find(owner, id, hooks_.now());
    return record ? std::string() : "NOT_FOUND";
}

api::Result<wire::GetResolveStateResult> DndResolveService::State(const ResolveOwner& owner, const std::string& id) {
    ResolveRecordPtr record;
    const auto error = Lookup(owner, id, record);
    if (!error.empty()) return Failure(error);
    wire::GetResolveStateResult result;
    result.status = ResolveStatusName(record->status);
    result.cancellationRequested = record->cancellationRequested;
    result.nativePending = record->nativePending;
    if (record->status == ResolveStatus::Ready) result.count = static_cast<std::int64_t>(record->count);
    if (record->status == ResolveStatus::Failed) result.failureCode = record->failureCode;
    return result;
}

api::Result<wire::CancelResolveResult> DndResolveService::Cancel(const ResolveOwner& owner, const std::string& id) {
    ResolveRecordPtr record;
    const auto error = Lookup(owner, id, record);
    if (!error.empty()) return Failure(error);
    registry_.Cancel(record, hooks_.now());
    Notify(record);
    Collect();
    return wire::CancelResolveResult{record->cancellationRequested, record->nativePending};
}

api::Result<void> DndResolveService::Release(const ResolveOwner& owner, const std::string& id) {
    ResolveRecordPtr record;
    auto error = Lookup(owner, id, record);
    if (error.empty()) error = registry_.Release(record);
    Collect();
    return error.empty() ? api::Ok() : api::Result<void>(Failure(error));
}

void DndResolveService::Invalidate(const ResolveOwner& owner) {
    registry_.Invalidate(owner);
    Collect();
}

std::string DndResolveService::CheckReadable(const ResolveRecordPtr& record) {
    auto error = hooks_.ownerError(record->owner);
    if (!error.empty()) return error;
    Collect();
    return registry_.ReadError(record);
}

void DndResolveService::Page(const ResolveOwner& owner, const std::string& id, std::int64_t start,
                            std::int64_t count, Reply<wire::GetResolvedItemsResult> reply) {
    if (start < 0 || start > 9007199254740991LL || count < 1 || count > 256) {
        reply(Failure("INVALID_PARAMS")); return;
    }
    ResolveRecordPtr record;
    auto error = Lookup(owner, id, record);
    if (error.empty()) error = registry_.ReadError(record);
    if (!error.empty()) { reply(Failure(error)); return; }
    auto request = std::make_shared<Read>();
    request->storage = work_.at(id)->storage;
    request->start = start;
    request->count = count;
    request->page = {id, start, 0, static_cast<std::int64_t>(record->count), {}};
    request->pageBytes = api::Result<wire::GetResolvedItemsResult>(request->page).ToJson().dump().size();
    request->pageReply = std::move(reply);
    ReadBatch(request);
}

void DndResolveService::SuggestName(const ResolveOwner& owner, const std::string& id,
                                   Reply<wire::SuggestPlaylistNameResult> reply) {
    ResolveRecordPtr record;
    auto error = Lookup(owner, id, record);
    if (error.empty()) error = registry_.ReadError(record);
    if (!error.empty()) { reply(Failure(error)); return; }
    auto request = std::make_shared<Read>();
    request->storage = work_.at(id)->storage;
    request->nameReply = std::move(reply);
    ReadBatch(request);
}

void DndResolveService::ReadBatch(const std::shared_ptr<Read>& request) {
    const BatchMeasurement measurement(hooks_, request->pageReply ? "page" : "name-validation");
    const auto record = request->storage->record;
    auto error = CheckReadable(record);
    try {
        if (error.empty()) {
            const auto collection = request->storage->collection;
            const auto end = std::min(request->offset + kBatch, record->count);
            for (; request->offset < end; ++request->offset) {
                auto item = request->storage->items.at(request->offset);
                item.metadataAvailable = collection->MetadataAvailable(request->offset);
                error = CheckReadable(record);
                if (!error.empty()) break;
                item.index = static_cast<std::int64_t>(request->offset);
                const bool allowed = hooks_.allowed(item.path);
                error = CheckReadable(record);
                if (!error.empty()) break;
                if (!allowed) {
                    registry_.FailReady(record, "PERMISSION_DENIED");
                    error = "PERMISSION_DENIED"; break;
                }
                if (request->pageReply && !request->pageFull && item.index >= request->start &&
                    static_cast<std::int64_t>(request->page.items.size()) < request->count) {
                    const auto currentCount = request->page.items.size();
                    // The wire count is actual, not requested. Account for its
                    // digit growth without repeatedly serializing the whole page.
                    const auto countGrowth = std::to_string(currentCount + 1).size() - std::to_string(currentCount).size();
                    const auto bytes = wire::ToJson(item).dump().size() + (currentCount == 0 ? 0 : 1) + countGrowth;
                    if (bytes > kPageBytes - request->pageBytes) {
                        if (request->page.items.empty()) {
                            registry_.FailReady(record, "RESOURCE_LIMIT");
                            error = "RESOURCE_LIMIT"; break;
                        }
                        request->pageFull = true;
                    } else {
                        request->pageBytes += bytes;
                        request->page.items.push_back(std::move(item));
                    }
                }
            }
            if (error.empty() && request->offset < record->count) {
                hooks_.schedule([this, request] { ReadBatch(request); }); return;
            }
            if (error.empty() && request->nameReply) {
                auto result = collection->SuggestName();
                error = CheckReadable(record);
                if (error.empty()) {
                    if (!result.available) result.name.clear();
                    request->nameReply(std::move(result)); return;
                }
            }
            if (error.empty()) {
                request->page.count = static_cast<std::int64_t>(request->page.items.size());
                request->pageReply(std::move(request->page)); return;
            }
        }
    } catch (...) { error = "OPERATION_FAILED"; }
    Collect();
    if (request->pageReply) request->pageReply(Failure(error));
    else request->nameReply(Failure(error));
}

} // namespace fb2k_dnd
