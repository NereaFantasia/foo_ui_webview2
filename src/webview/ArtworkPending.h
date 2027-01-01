#pragma once

#include <algorithm>
#include <cstdint>
#include <functional>
#include <list>
#include <memory>
#include <string>
#include <utility>
#include <vector>

namespace artwork_worker {

// 后台只生成数据，WebView2 响应由窗口线程创建
struct ArtworkResult {
    int statusCode = 500;
    std::shared_ptr<const std::vector<uint8_t>> bytes;
    std::string mime;
    std::string etag;
    bool is304 = false;
    bool isNegative = false;  // 只缓存提取器确认缺图的 404
    std::string negCacheKey;
    std::string cacheKey;  // 命中缓存时留空，避免重复写入
    std::string fingerprint;  // 与图像一起写回，供下次查询核对源文件
};

using CompletionFn = std::function<void(const ArtworkResult&)>;

// 只在窗口线程登记和取出回调。后台仅持有请求号和表的弱引用，不能复制或释放 WebView2 接口
class ArtworkPending {
public:
    bool Join(const std::string& key, uint64_t nav, uint64_t host, CompletionFn& complete) {
        if (key.empty()) return false;
        for (auto& group : groups_) {
            if (group.nav == nav && group.host == host && group.key == key) {
                group.callbacks.push_back(std::move(complete));
                return true;
            }
        }
        return false;
    }

    void Add(uint64_t id, std::string key, uint64_t nav, uint64_t host, CompletionFn complete) {
        Group group{id, std::move(key), nav, host, {}};
        group.callbacks.push_back(std::move(complete));
        groups_.push_back(std::move(group));
    }

    void Rollback() noexcept { groups_.pop_back(); }

    void Complete(uint64_t id, const ArtworkResult& result) noexcept {
        const auto it = std::ranges::find(groups_, id, &Group::id);
        if (it == groups_.end()) return;
        auto callbacks = std::move(it->callbacks);
        groups_.erase(it);
        Notify(callbacks, result);
    }

    void CancelStale(uint64_t nav, uint64_t host) noexcept {
        // Complete 可能同步触发新的导航或请求，先摘下整批，避免误清新文档
        for (auto it = groups_.begin(); it != groups_.end();) {
            auto current = it++;
            if (current->nav != nav || current->host != host) cancelled_.splice(cancelled_.end(), groups_, current);
        }
        CompleteCancelled();
    }

    void DrainAll() noexcept {
        cancelled_.splice(cancelled_.end(), groups_);
        CompleteCancelled();
    }

private:
    struct Group {
        uint64_t id;
        std::string key;
        uint64_t nav, host;
        std::vector<CompletionFn> callbacks;
    };

    static void Notify(const std::vector<CompletionFn>& callbacks, const ArtworkResult& result) noexcept {
        for (const auto& complete : callbacks) {
            try {
                if (complete) complete(result);
            } catch (...) {
                // 单个响应创建失败不影响同组其他 deferral
            }
        }
    }

    void CompleteCancelled() noexcept {
        ArtworkResult cancelled;
        cancelled.statusCode = 503;
        while (!cancelled_.empty()) {
            auto callbacks = std::move(cancelled_.front().callbacks);
            cancelled_.pop_front();
            Notify(callbacks, cancelled);
        }
    }

    // 取消路径也可能由内存分配失败触发，转移节点时不再分配容器
    std::list<Group> groups_, cancelled_;
};

}  // namespace artwork_worker
