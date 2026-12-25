#pragma once

#include <cstdint>
#include <map>
#include <memory>
#include <string>
#include <vector>

namespace fb2k_dnd {

struct ResolveOwner {
    std::uintptr_t hwnd = 0;
    std::uint64_t hostSerial = 0;
    std::uint64_t navigationGeneration = 0;
    std::uint64_t hostGeneration = 0;
    bool operator==(const ResolveOwner&) const = default;
};

enum class ResolveStatus { Pending, Ready, Cancelled, Failed };
const char* ResolveStatusName(ResolveStatus status);

struct ResolveRecord {
    std::string id;
    ResolveOwner owner;
    ResolveStatus status = ResolveStatus::Pending;
    bool cancellationRequested = false;
    bool nativePending = false;
    bool visible = true;
    bool terminalTaken = false;
    std::int64_t terminalAt = 0;
    std::string failureCode;
    std::size_t count = 0;
    std::size_t retainedCount = 2048;
    std::size_t retainedBytes = 256 * 1024;
    bool storageRetained = false;
};

using ResolveRecordPtr = std::shared_ptr<ResolveRecord>;

struct ResolveAdmission {
    ResolveRecordPtr record;
    std::string error;
};

// Main-thread state. The active reservation outlives public release or document loss
// until native completion is known; no timeout may claim that native work stopped.
class DndResolveRegistry {
public:
    static constexpr std::size_t kMaxResultCount = 2048;
    static constexpr std::size_t kMaxResultBytes = 1024 * 1024;
    // Retained results plus pending reservations, process-wide: room for two maximum results.
    static constexpr std::size_t kMaxRetainedCount = 2 * kMaxResultCount;
    static constexpr std::size_t kMaxRetainedBytes = 2 * kMaxResultBytes;
    static constexpr std::int64_t kTtlMs = 120000;

    std::string AdmissionError(const ResolveOwner& owner, std::int64_t now);
    ResolveAdmission Admit(const ResolveOwner& owner, const std::string& id, std::int64_t now);
    ResolveRecordPtr Find(const ResolveOwner& owner, const std::string& id, std::int64_t now);
    void MarkDispatched(const ResolveRecordPtr& record);
    bool NativeReturned(const ResolveRecordPtr& record);
    void Finish(const ResolveRecordPtr& record, ResolveStatus status, const std::string& failureCode,
                std::int64_t now, std::size_t count = 0, std::size_t bytes = 0);
    void Cancel(const ResolveRecordPtr& record, std::int64_t now);
    void FailReady(const ResolveRecordPtr& record, const std::string& code);
    std::string Release(const ResolveRecordPtr& record);
    std::string ReadError(const ResolveRecordPtr& record) const;
    bool TakeTerminal(const ResolveRecordPtr& record);
    void Invalidate(const ResolveOwner& owner);
    void Expire(std::int64_t now);
    static void StorageReleased(const ResolveRecordPtr& record) noexcept;

private:
    void DropPublic(const ResolveRecordPtr& record);
    void ReleaseWork(const ResolveRecordPtr& record);
    std::map<std::string, ResolveRecordPtr> records_;
    std::vector<std::weak_ptr<ResolveRecord>> retained_;
    ResolveRecordPtr active_;
};

} // namespace fb2k_dnd
