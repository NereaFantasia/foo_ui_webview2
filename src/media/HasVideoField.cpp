#include "pch.h"
#include "media/HasVideoField.h"
#include "media/ContainerInfo.h"
#include "media/MediaFile.h"
#include "media/MediaService.h"
#include "utils/SubsongUtils.h"

#include <algorithm>
#include <atomic>
#include <condition_variable>
#include <deque>
#include <mutex>
#include <thread>
#include <unordered_set>
#include <vector>

// %webview_has_video%：文件含视频轨时为 1，否则为空。结果存在 metadb_index 里，跨重启保留。
// 标题格式求值时只读记录；没有记录或文件已变时排进后台线程解析，完成后 dispatch_refresh
namespace media::has_video {
namespace {

constexpr GUID kIndexGuid = {0x6ff76889, 0xacfb, 0x43b1, {0x9f, 0x53, 0xcd, 0x99, 0x5c, 0x78, 0xfd, 0xb9}};
constexpr char kFieldName[] = "webview_has_video";
// 媒体库里暂时找不到对应曲目时，记录保留的时长
constexpr t_filetimestamp kRetention = system_time_periods::week * 4;
// 结果达到这个条数或队列已空时，回主线程写入并刷新一次
constexpr std::size_t kPublishBatch = 32;

std::atomic<bool> g_indexReady{false};
std::atomic<bool> g_stopping{false};

// 按文件路径取键，同一文件的各个子曲目共用一条记录
metadb_index_hash HashPath(const char* path) {
    return static_api_ptr_t<hasher_md5>()->process_single_string(path).xorHalve();
}

metadb_index_manager::ptr IndexApi() {
    static metadb_index_manager* cached = metadb_index_manager::get().detach();
    return cached;
}

class IndexClient : public metadb_index_client {
public:
    metadb_index_hash transform(const file_info&, const playable_location& location) override {
        return HashPath(location.get_path());
    }
};

struct Pending {
    metadb_index_hash hash = 0;
    std::string path;
    // 本地路径；为空时由后台线程从 path 推出
    std::string native;
    std::uint64_t size = 0;
    std::uint64_t timestamp = 0;
};

struct Finished {
    metadb_index_hash hash = 0;
    Record record;
};

// 容器已识别但结构损坏或超出解析预算时返回 false，文件变化后重新解析。
// 打不开或读取失败时返回 nullopt，本次运行内不再重试
std::optional<bool> InspectHasVideo(const std::wstring& native) {
    try {
        MediaFile file(native);
        const auto identity = file.Identity();
        const auto info = InspectContainer(identity.size, [&file](std::uint64_t offset, std::size_t length) {
            return file.Read(offset, length);
        });
        return std::ranges::any_of(info.tracks, [](const auto& track) { return track.type == "video"; });
    } catch (const ContainerError&) {
        return false;
    } catch (...) {
        return std::nullopt;
    }
}

class Scanner {
public:
    // 任何线程都可能调用，包括持有 metadb 锁的标题格式求值线程，所以只操作自己的队列
    void Request(Pending item) {
        std::lock_guard lock(mutex_);
        if (stopping_ || !seen_.insert(item.hash).second) return;
        queue_.push_back(std::move(item));
        if (!thread_.joinable()) {
            try {
                thread_ = std::thread([this] { Run(); });
            } catch (...) {
                // 线程创建失败时字段保持为空。seen_ 保留这些文件，本次运行内不再请求
                queue_.clear();
                return;
            }
        }
        wake_.notify_one();
    }

    // 主线程写入记录之后调用：这些文件之后再变化时可以重新排队
    void Forget(const std::vector<Finished>& done) {
        std::lock_guard lock(mutex_);
        for (const auto& item : done) seen_.erase(item.hash);
    }

    void Stop() {
        {
            std::lock_guard lock(mutex_);
            stopping_ = true;
            queue_.clear();
        }
        wake_.notify_all();
        if (!thread_.joinable()) return;
        // 正在读文件时由 CancelSynchronousIo 打断，与 MediaIoQueue 的退出方式相同
        while (WaitForSingleObject(thread_.native_handle(), 20) == WAIT_TIMEOUT)
            CancelSynchronousIo(thread_.native_handle());
        thread_.join();
    }

private:
    void Run() {
        // 后台模式同时降低 CPU 与磁盘 IO 优先级，避免全库查询触发的批量解析影响播放与界面响应
        SetThreadPriority(GetCurrentThread(), THREAD_MODE_BACKGROUND_BEGIN);
        std::vector<Finished> done;
        for (;;) {
            Pending item;
            {
                std::unique_lock lock(mutex_);
                wake_.wait(lock, [this] { return stopping_ || !queue_.empty(); });
                if (stopping_) return;
                item = std::move(queue_.front());
                queue_.pop_front();
            }
            if (item.native.empty() && !SubsongUtils::TryMakeNativeMediaPath(item.path, item.native)) {
                ResolveOnMainThread(std::move(item));
            } else if (const auto hasVideo = InspectHasVideo(Wide(item.native))) {
                done.push_back({item.hash, {*hasVideo, item.size, item.timestamp}});
            }
            bool idle = false;
            {
                std::lock_guard lock(mutex_);
                idle = queue_.empty();
            }
            if (!done.empty() && (idle || done.size() >= kPublishBatch)) {
                Publish(std::move(done));
                done.clear();
            }
        }
    }

    // file-relative:// 只有 foobar2000 能解析，而 TryResolveNativeMediaPath 只能在主线程调用
    void ResolveOnMainThread(Pending item) {
        fb2k::inMainThread([this, item = std::move(item)]() mutable {
            if (g_stopping.load()) return;
            std::string native;
            if (!SubsongUtils::TryResolveNativeMediaPath(item.path, native)) return;
            item.native = std::move(native);
            std::lock_guard lock(mutex_);
            if (stopping_) return;
            queue_.push_back(std::move(item));
            wake_.notify_one();
        });
    }

    void Publish(std::vector<Finished> done) {
        fb2k::inMainThread([this, done = std::move(done)] {
            if (g_stopping.load()) return;
            auto api = IndexApi();
            pfc::list_t<metadb_index_hash> hashes;
            for (const auto& item : done) {
                const auto bytes = Encode(item.record);
                api->set_user_data(kIndexGuid, item.hash, bytes.data(), bytes.size());
                hashes.add_item(item.hash);
            }
            Forget(done);
            api->dispatch_refresh(kIndexGuid, hashes);
        });
    }

    std::mutex mutex_;
    std::condition_variable wake_;
    std::deque<Pending> queue_;
    // 已排队、正在解析或本次运行内解析失败的文件
    std::unordered_set<metadb_index_hash> seen_;
    std::thread thread_;
    bool stopping_ = false;
};

Scanner& TheScanner() {
    static Scanner scanner;
    return scanner;
}

class FieldProvider : public metadb_display_field_provider_v2 {
public:
    t_uint32 get_field_count() override { return 1; }
    void get_field_name(t_uint32, pfc::string_base& out) override { out = kFieldName; }

    bool process_field(t_uint32 index, metadb_handle* handle, titleformat_text_out* out) override {
        return process_field_v2(index, handle, handle->query_v2_(), out);
    }

    bool process_field_v2(t_uint32, metadb_handle* handle, metadb_v2::rec_t const& rec, titleformat_text_out* out) override {
        if (!g_indexReady.load() || !rec.info.is_valid()) return false;
        const char* path = handle->get_location().get_path();
        if (!IsCandidatePath(path)) return false;
        const auto hash = HashPath(path);
        const auto& stats = rec.info->stats();
        mem_block_container_impl data;
        IndexApi()->get_user_data(kIndexGuid, hash, data);
        const auto record = Decode(static_cast<const std::uint8_t*>(data.get_ptr()), data.get_size());
        if (record && record->size == stats.m_size && record->timestamp == stats.m_timestamp) {
            if (!record->hasVideo) return false;
            out->write_int(titleformat_inputtypes::meta, 1);
            return true;
        }
        TheScanner().Request({hash, path, {}, stats.m_size, stats.m_timestamp});
        return false;
    }
};

static service_factory_single_t<FieldProvider> g_fieldProvider;

class IndexInit : public init_stage_callback {
public:
    void on_init_stage(t_uint32 stage) override {
        // SDK 建议在读配置之前登记索引，此时界面与播放列表还没加载，全局刷新的代价最小
        if (stage != init_stages::before_config_read) return;
        auto api = IndexApi();
        try {
            api->add(fb2k::service_new<IndexClient>(), kIndexGuid, kRetention);
        } catch (const std::exception& e) {
            // 已保存的索引文件损坏时 add 会抛异常；此后字段始终为空
            api->remove(kIndexGuid);
            FB2K_console_formatter() << "[foo_ui_webview2] %" << kFieldName << "% is unavailable: " << e;
            return;
        }
        g_indexReady.store(true);
        api->dispatch_global_refresh();
    }
};

static service_factory_single_t<IndexInit> g_indexInit;

class Shutdown : public initquit {
public:
    void on_quit() override {
        g_stopping.store(true);
        TheScanner().Stop();
    }
};

static initquit_factory_t<Shutdown> g_shutdown;

}  // namespace
}  // namespace media::has_video
