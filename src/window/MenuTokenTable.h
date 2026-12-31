#pragma once
// 自绘菜单每次打开时重新建表。选择与改值都只按本次令牌解析

#include "window/MenuActionContract.h"
#include <nlohmann/json.hpp>
#include <algorithm>
#include <functional>
#include <optional>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

class MenuTokenTable {
public:
    struct Entry {
        menu_action::ResolvedAction action;  // publicId + trusted origin/builtin
        std::string kind;                    // item type
        bool enabled = true;
        bool volumeBlocked = false;          // 设备接管音量不改变调用方的授权
        bool canSelect = false;              // selectable leaf (normal / nowplaying)
        bool keepOpen = false;
        int sliderMin = 0;
        int sliderMax = 0;
        int ratingStars = menu_action::kDefaultRatingStars;
        std::vector<char> segmentEnabled;    // segmented: per-index enabled (1/0)
    };

    struct Selection {
        menu_action::ResolvedAction action;
        bool keepOpen;
    };

    // 宿主使用随机 GUID，测试可注入生成失败或令牌冲突
    using TokenGen = std::function<std::optional<std::string>()>;

    // Assign a token per actionable node (skips separators) and (re)build the
    // index, mutating `items` in place: each node gains a `_token`, the internal
    // `_origin` / `_builtinAction` are stripped. Recurses into submenus. Private
    // action fields are untrusted by default; only the tray owner path opts in
    // after it has stamped the payload in C++.
    //
    // TRANSACTIONAL: if the generator fails or a unique token cannot be produced
    // within the retry budget, the table is left EMPTY and false is returned —
    // the caller must NOT show a partial token set. On success the table holds
    // exactly the actionable nodes and true is returned.
    bool Rebuild(nlohmann::json& items, const TokenGen& gen,
                 bool trustInternalActionFields = false) {
        index_.clear();
        if (!BuildRecursive(items, gen, trustInternalActionFields)) {
            index_.clear();   // no partial token set escapes
            return false;
        }
        return true;
    }

    // TrayZones model: `zones` is an array of `{ id, items: [...] }`. Walks every
    // zone's items array with the same transactional rebuild semantics as Rebuild.
    // Private action fields remain untrusted unless the tray owner explicitly opts in.
    bool RebuildZones(nlohmann::json& zones, const TokenGen& gen,
                      bool trustInternalActionFields = false) {
        index_.clear();
        if (!zones.is_array()) return true;
        for (auto& z : zones) {
            if (!z.is_object() || !z.contains("items")) continue;
            if (!BuildRecursive(z["items"], gen, trustInternalActionFields)) {
                index_.clear();
                return false;
            }
        }
        return true;
    }

    // Resolve a select: valid only for a known token whose entry is enabled AND
    // selectable. Unknown / expired (cleared) token, disabled item, submenu
    // parent or value control -> nullopt.
    std::optional<menu_action::ResolvedAction> ResolveSelect(const std::string& token) const {
        const auto* entry = FindSelectable(token);
        if (!entry) return std::nullopt;
        return entry->action;
    }

    // 关闭型选择在执行动作前就使整张表失效，阻止重入和退场动画期间的重复操作
    std::optional<Selection> AcceptSelect(const std::string& token) {
        const auto* entry = FindSelectable(token);
        if (!entry) return std::nullopt;
        Selection selection{entry->action, entry->keepOpen};
        if (!selection.keepOpen) Clear();
        return selection;
    }

    bool HasKeepOpen() const {
        return std::any_of(index_.begin(), index_.end(),
                           [](const auto& pair) { return pair.second.keepOpen; });
    }

    // Resolve a value change: valid only for a known, enabled value control whose
    // value is in range (rating 0..stars / slider [min,max] / segmented existing +
    // enabled index). Returns the item's resolved action (public id plus trusted
    // route), else nullopt.
    std::optional<menu_action::ResolvedAction> ResolveValue(const std::string& token, int value) const {
        auto it = index_.find(token);
        if (it == index_.end()) return std::nullopt;
        if (!it->second.enabled || it->second.volumeBlocked) return std::nullopt;
        if (!menu_action::RichValueInRange(it->second.kind, value, it->second.sliderMin,
                                           it->second.sliderMax, it->second.segmentEnabled,
                                           it->second.ratingStars)) {
            return std::nullopt;
        }
        return it->second.action;
    }

    std::optional<bool> SetVolumeBlocked(const std::string& token, bool blocked) {
        auto it = index_.find(token);
        if (it == index_.end() || it->second.kind != "slider" ||
            it->second.action.builtin != menu_action::Builtin::SetVolume) return std::nullopt;
        it->second.volumeBlocked = it->second.enabled && blocked;
        return it->second.enabled && !blocked;
    }

    void Clear() { index_.clear(); }
    bool Empty() const { return index_.empty(); }
    std::size_t Size() const { return index_.size(); }

    static constexpr int kMaxTokenRetries = 8;

private:
    const Entry* FindSelectable(const std::string& token) const {
        const auto it = index_.find(token);
        if (it == index_.end() || !it->second.enabled || !it->second.canSelect) return nullptr;
        return &it->second;
    }

    bool BuildRecursive(nlohmann::json& items, const TokenGen& gen,
                        bool trustInternalActionFields) {
        if (!items.is_array()) return true;
        for (auto& it : items) {
            if (!it.is_object()) continue;
            // menu.show 接受原始 JSON，页面只能看到托盘宿主核准的标志
            const bool requested = trustInternalActionFields && it.contains("_keepOpen")
                && it["_keepOpen"].is_boolean() && it["_keepOpen"].get<bool>();
            it.erase("keepOpen");
            it.erase("_keepOpen");
            std::string type = it.value("type", std::string("normal"));
            if (type == "separator") continue;   // separators carry no token
            const bool hasSub = it.contains("submenu") && it["submenu"].is_array()
                                && !it["submenu"].empty();

            Entry entry;
            entry.action.publicId = it.value("id", std::string());
            std::optional<std::string> origin;
            std::optional<std::string> builtin;
            if (trustInternalActionFields && it.contains("_origin") && it["_origin"].is_string()) {
                origin = it["_origin"].get<std::string>();
            }
            if (trustInternalActionFields && it.contains("_builtinAction") &&
                it["_builtinAction"].is_string()) {
                builtin = it["_builtinAction"].get<std::string>();
            }
            int arg = 0;
            if (trustInternalActionFields && it.contains("_builtinArg") &&
                it["_builtinArg"].is_number_integer()) {
                arg = it["_builtinArg"].get<int>();
            }
            entry.action = menu_action::ResolveInternalActionFields(
                entry.action.publicId, origin, builtin, arg);
            // Tray owner-mode inputs explicitly opt into trusted internal
            // stamps. Public menu.show always opts out, so private JSON fields
            // and exact reserved ids remain ordinary user actions there.
            entry.kind = type;
            entry.enabled = it.value("enabled", true);
            if (type == "slider" && entry.action.builtin == menu_action::Builtin::SetVolume) {
                entry.volumeBlocked = it.value("_volumeBlocked", false);
                it["enabled"] = entry.enabled && !entry.volumeBlocked;
            }
            it.erase("_volumeBlocked");
            entry.canSelect = menu_action::CanSelectLeaf(type, entry.enabled, hasSub);
            entry.keepOpen = requested && entry.canSelect && menu_action::IsNormalLeaf(type, hasSub);
            if (entry.keepOpen) it["_keepOpen"] = true;
            if (type == "slider") {
                int mn = it.value("min", 0);
                int mx = it.value("max", 100);
                if (mx < mn) std::swap(mn, mx);   // normalize for range validation
                entry.sliderMin = mn;
                entry.sliderMax = mx;
                // Constant slider (min==max): never accept value changes.
                // ResolveValue rejects via RichValueInRange when
                // sliderMin==sliderMax after the constant gate below.
            } else if (type == "rating") {
                std::optional<long long> max;
                if (it.contains("max") && it["max"].is_number_integer()) max = it["max"].get<long long>();
                entry.ratingStars = menu_action::RatingStarCount(max);
            } else if (type == "segmented" && it.contains("segments") && it["segments"].is_array()) {
                for (const auto& s : it["segments"]) {
                    entry.segmentEnabled.push_back(
                        (s.is_object() && s.value("enabled", true)) ? 1 : 0);
                }
            }

            // Unique token with finite retry. Generator failure or an
            // unresolvable collision aborts the whole build (transactional).
            std::string token;
            bool got = false;
            for (int attempt = 0; attempt < kMaxTokenRetries; ++attempt) {
                std::optional<std::string> candidate = gen();
                if (!candidate.has_value() || candidate->empty()) return false;  // generator failure
                if (index_.find(*candidate) == index_.end()) {
                    token = std::move(*candidate);
                    got = true;
                    break;
                }
                // collision -> retry
            }
            if (!got) return false;   // could not obtain a unique token

            index_[token] = std::move(entry);
            it["_token"] = token;
            it.erase("_origin");        // internal routing fields never reach the renderer
            it.erase("_builtinAction");
            it.erase("_builtinArg");

            if (hasSub && !BuildRecursive(it["submenu"], gen, trustInternalActionFields)) return false;
        }
        return true;
    }

    std::unordered_map<std::string, Entry> index_;
};
