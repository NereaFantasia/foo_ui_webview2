#pragma once

#include "api/generated/DndSchema.h"
#include "webview/dnd/DndResolveRegistry.h"
#include <functional>
#include <memory_resource>
#include <optional>
#include <vector>

namespace fb2k_dnd {

class ResolveCollection {
public:
    virtual ~ResolveCollection() = default;
    virtual std::size_t Size() const = 0;
    virtual api::dnd::ResolvedItem Item(std::size_t index) const = 0;
    virtual bool MetadataAvailable(std::size_t index) const = 0;
    virtual api::dnd::SuggestPlaylistNameResult SuggestName() const = 0;
};

struct ResolveNativeCompletion {
    std::shared_ptr<const ResolveCollection> collection;
    bool aborted = false;
    std::string error;
};

class ResolveInput {
public:
    virtual ~ResolveInput() = default;
    virtual void Add(const std::string& path, std::uint32_t subsong) = 0;
    virtual void Dispatch(bool noFilter, const ResolveOwner& owner,
                          std::function<void(ResolveNativeCompletion)> complete) = 0;
};

struct ResolveOwnedInput {
    std::shared_ptr<ResolveInput> input;
    std::string error;
};

// Playlist rows a rows input was taken from, kept for a later MOVE of the same tracks.
struct ResolveRowOrigin {
    std::string guid;
    std::string version;
    std::vector<std::size_t> rows;
};

struct ResolveRowCapture {
    std::shared_ptr<const ResolveCollection> collection;
    ResolveRowOrigin origin;
    std::string error;
};

struct ResolveOwnedReceipt {
    std::string operationId;
    std::string error;
};

struct ResolveHooks {
    // The resource must outlive every storage allocation, including borrowed results.
    std::pmr::memory_resource* storageResource = std::pmr::get_default_resource();
    std::function<std::int64_t()> now;
    std::function<std::string()> newId;
    std::function<std::string(const ResolveOwner&)> ownerError;
    std::function<std::string(const std::string&)> normalize;
    std::function<bool(const std::string&)> allowed;
    std::function<std::shared_ptr<ResolveInput>(bool)> newInput;
    // Main thread; reads the rows at the given version without filtering or expansion.
    std::function<ResolveRowCapture(const ResolveOwner&, const api::dnd::DndRowSource&)> captureRows;
    std::function<void(std::function<void()>)> schedule;
    std::function<void(std::int64_t, std::function<void()>)> expireAfter;
    std::function<void(const ResolveOwner&, const api::dnd::ResolveCompletedPayload&)> emit;
    std::function<void(const char*, std::int64_t)> batchMeasured;
};

// A main-thread borrow keeps the original collection alive, not its authority.
// References remain valid only while this lease lives; validate again before use.
class ResolveLease {
public:
    ResolveLease(const ResolveLease&) = delete;
    ResolveLease& operator=(const ResolveLease&) = delete;
    ResolveLease(ResolveLease&&) noexcept = default;
    ResolveLease& operator=(ResolveLease&&) noexcept = default;
    const ResolveCollection& Collection() const;
    const std::vector<api::dnd::ResolvedItem>& Items() const;
    // Present only for a rows input.
    const std::optional<ResolveRowOrigin>& Origin() const;
    std::int64_t ExpiresAt() const;
private:
    struct Storage;
    explicit ResolveLease(std::shared_ptr<Storage> storage) : storage_(std::move(storage)) {}
    std::shared_ptr<Storage> storage_;
    friend class DndResolveService;
};

struct ResolveBorrow {
    std::unique_ptr<ResolveLease> lease;
    std::string error;
};

class DndResolveService {
public:
    template<class T> using Reply = std::function<void(api::Result<T>)>;
    explicit DndResolveService(ResolveHooks hooks);
    void Resolve(const ResolveOwner& owner, const api::dnd::ResolveAsyncParams& params,
                 Reply<api::dnd::ResolveAsyncResult> reply);
    // Reserve before acquiring OLE input; queue native processing after acquisition.
    ResolveOwnedReceipt AcceptOwned(ResolveOwner owner, const std::function<ResolveOwnedInput()>& acquire);
    std::string AdmissionError(const ResolveOwner& owner);
    api::Result<api::dnd::GetResolveStateResult> State(const ResolveOwner& owner, const std::string& id);
    api::Result<api::dnd::CancelResolveResult> Cancel(const ResolveOwner& owner, const std::string& id);
    api::Result<void> Release(const ResolveOwner& owner, const std::string& id);
    void Page(const ResolveOwner& owner, const std::string& id, std::int64_t start, std::int64_t count,
              Reply<api::dnd::GetResolvedItemsResult> reply);
    void SuggestName(const ResolveOwner& owner, const std::string& id,
                     Reply<api::dnd::SuggestPlaylistNameResult> reply);
    void Invalidate(const ResolveOwner& owner);
    ResolveBorrow Borrow(const ResolveOwner& owner, const std::string& id);
    std::string ValidateLease(const ResolveOwner& owner, const ResolveLease& lease);

private:
    struct Preparation;
    struct Work;
    struct Read;
    void ResolveRows(const ResolveOwner& owner, const api::dnd::DndRowSource& rows,
                     const Reply<api::dnd::ResolveAsyncResult>& reply);
    void Prepare(const std::shared_ptr<Preparation>& request);
    void Dispatch(const std::shared_ptr<Preparation>& request);
    void DispatchOwned(const std::shared_ptr<Work>& work);
    void NativeComplete(const std::shared_ptr<Work>& work, ResolveNativeCompletion completion);
    void ValidateResult(const std::shared_ptr<Work>& work);
    void Terminal(const std::shared_ptr<Work>& work, ResolveStatus status, const std::string& code = {});
    void Notify(const ResolveRecordPtr& record);
    void Collect();
    std::string Lookup(const ResolveOwner& owner, const std::string& id, ResolveRecordPtr& record);
    void ReadBatch(const std::shared_ptr<Read>& request);
    std::string CheckReadable(const ResolveRecordPtr& record);
    ResolveHooks hooks_;
    DndResolveRegistry registry_;
    std::map<std::string, std::shared_ptr<Work>> work_;
    bool preparing_ = false;
};

} // namespace fb2k_dnd
