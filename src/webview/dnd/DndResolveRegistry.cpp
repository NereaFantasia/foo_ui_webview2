#include "pch.h"
#include "webview/dnd/DndResolveRegistry.h"

namespace fb2k_dnd {

void DndResolveRegistry::StorageReleased(const ResolveRecordPtr& record) noexcept {
    record->storageRetained = false;
    if (!record->nativePending) {
        record->retainedCount = 0;
        record->retainedBytes = 0;
    }
}

const char* ResolveStatusName(ResolveStatus status) {
    switch (status) {
    case ResolveStatus::Pending: return "pending";
    case ResolveStatus::Ready: return "ready";
    case ResolveStatus::Cancelled: return "cancelled";
    case ResolveStatus::Failed: return "failed";
    }
    return "failed";
}

void DndResolveRegistry::Expire(std::int64_t now) {
    for (auto it = records_.begin(); it != records_.end();) {
        const auto record = it->second;
        if (record->status != ResolveStatus::Pending && now - record->terminalAt >= kTtlMs) {
            it = records_.erase(it);
            DropPublic(record);
        } else {
            ++it;
        }
    }
}

std::string DndResolveRegistry::AdmissionError(const ResolveOwner& owner, std::int64_t now) {
    Expire(now);
    if (active_) return "BUSY";
    std::size_t owned = 0;
    std::size_t count = 0;
    std::size_t bytes = 0;
    std::size_t physical = 0;
    for (const auto& [id, record] : records_) {
        (void)id;
        if (record->owner == owner) ++owned;
    }
    for (auto it = retained_.begin(); it != retained_.end();) {
        const auto record = it->lock();
        if (!record || (!record->storageRetained && !record->nativePending &&
            record->retainedCount == 0 && record->retainedBytes == 0)) {
            it = retained_.erase(it);
            continue;
        }
        count += record->retainedCount;
        bytes += record->retainedBytes;
        if (record->storageRetained || record->nativePending ||
            record->retainedCount != 0 || record->retainedBytes != 0) ++physical;
        ++it;
    }
    if (owned >= 2 || records_.size() >= 4 || physical >= 4 ||
        count > kMaxRetainedCount - kMaxResultCount || bytes > kMaxRetainedBytes - kMaxResultBytes) {
        return "RESOURCE_LIMIT";
    }
    return {};
}

ResolveAdmission DndResolveRegistry::Admit(const ResolveOwner& owner, const std::string& id,
                                          std::int64_t now) {
    const auto error = AdmissionError(owner, now);
    if (!error.empty()) return {nullptr, error};
    if (id.empty() || records_.contains(id)) return {nullptr, "OPERATION_FAILED"};
    auto record = std::make_shared<ResolveRecord>();
    record->id = id;
    record->owner = owner;
    retained_.emplace_back(record);
    records_.emplace(id, record);
    active_ = record;
    return {record, {}};
}

ResolveRecordPtr DndResolveRegistry::Find(const ResolveOwner& owner, const std::string& id,
                                         std::int64_t now) {
    Expire(now);
    const auto it = records_.find(id);
    return it != records_.end() && it->second->owner == owner ? it->second : nullptr;
}

void DndResolveRegistry::MarkDispatched(const ResolveRecordPtr& record) {
    if (active_ == record && record->status == ResolveStatus::Pending) record->nativePending = true;
}

void DndResolveRegistry::ReleaseWork(const ResolveRecordPtr& record) {
    if (record->nativePending) return;
    if (active_ == record) active_.reset();
    if (record->storageRetained) return;
    if (record->status != ResolveStatus::Ready || !record->visible) {
        record->retainedCount = 0;
        record->retainedBytes = 0;
    }
}

bool DndResolveRegistry::NativeReturned(const ResolveRecordPtr& record) {
    if (!record->nativePending) return false;
    record->nativePending = false;
    if (record->status != ResolveStatus::Pending) ReleaseWork(record);
    return record->status == ResolveStatus::Pending;
}

void DndResolveRegistry::Finish(const ResolveRecordPtr& record, ResolveStatus status,
                               const std::string& failureCode, std::int64_t now,
                               std::size_t count, std::size_t bytes) {
    if (record->status != ResolveStatus::Pending) return;
    if (status == ResolveStatus::Ready &&
        (count > kMaxResultCount || bytes > kMaxResultBytes)) {
        status = ResolveStatus::Failed;
        record->failureCode = "RESOURCE_LIMIT";
    } else {
        record->failureCode = failureCode;
    }
    record->status = status;
    record->terminalAt = now;
    record->count = status == ResolveStatus::Ready ? count : 0;
    if (status == ResolveStatus::Ready) {
        record->retainedCount = count;
        record->retainedBytes = bytes;
    }
    ReleaseWork(record);
}

void DndResolveRegistry::Cancel(const ResolveRecordPtr& record, std::int64_t now) {
    if (record->status == ResolveStatus::Failed) return;
    record->cancellationRequested = true;
    if (record->status == ResolveStatus::Pending && !record->nativePending) {
        Finish(record, ResolveStatus::Cancelled, "", now);
    } else if (record->status == ResolveStatus::Ready) {
        record->status = ResolveStatus::Cancelled;
        record->count = 0;
        ReleaseWork(record);
    }
}

void DndResolveRegistry::FailReady(const ResolveRecordPtr& record, const std::string& code) {
    if (record->status != ResolveStatus::Ready) return;
    record->status = ResolveStatus::Failed;
    record->failureCode = code;
    record->count = 0;
    ReleaseWork(record);
}

std::string DndResolveRegistry::ReadError(const ResolveRecordPtr& record) const {
    if (!record || !record->visible) return "NOT_FOUND";
    if (record->status == ResolveStatus::Failed) return record->failureCode;
    if (record->cancellationRequested || record->status == ResolveStatus::Cancelled) return "CANCELLED";
    if (record->status == ResolveStatus::Pending) return "OPERATION_PENDING";
    return {};
}

void DndResolveRegistry::DropPublic(const ResolveRecordPtr& record) {
    record->visible = false;
    if (record->status == ResolveStatus::Pending) record->cancellationRequested = true;
    if (active_ != record && !record->storageRetained) {
        record->retainedCount = 0;
        record->retainedBytes = 0;
    }
}

std::string DndResolveRegistry::Release(const ResolveRecordPtr& record) {
    if (record->status == ResolveStatus::Pending) return "OPERATION_PENDING";
    records_.erase(record->id);
    DropPublic(record);
    return {};
}

bool DndResolveRegistry::TakeTerminal(const ResolveRecordPtr& record) {
    if (!record->visible || record->status == ResolveStatus::Pending || record->terminalTaken) return false;
    record->terminalTaken = true;
    return true;
}

void DndResolveRegistry::Invalidate(const ResolveOwner& owner) {
    for (auto it = records_.begin(); it != records_.end();) {
        if (it->second->owner == owner) {
            const auto record = it->second;
            it = records_.erase(it);
            DropPublic(record);
        } else {
            ++it;
        }
    }
}

} // namespace fb2k_dnd
