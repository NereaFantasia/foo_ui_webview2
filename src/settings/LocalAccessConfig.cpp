#include "pch.h"
#include "settings/LocalAccessConfig.h"

#include "utils/I18n.h"

#include <algorithm>
#include <map>
#include <set>

namespace local_access {
namespace {

// {BD20BBB4-9E4D-4AE3-9D90-5DF7D67F0959}
constexpr GUID guid_cfg_local_access = {0xbd20bbb4, 0x9e4d, 0x4ae3, {0x9d, 0x90, 0x5d, 0xf7, 0xd6, 0x7f, 0x09, 0x59}};

// JSON 对象：作用域到来源数组
cfg_var_modern::cfg_string g_cfg_local_access(guid_cfg_local_access, "{}");

constexpr std::string_view kTemplatePrefix = "template:";

using Table = std::map<std::string, std::set<std::string>>;

// 存储的文本损坏时按没有授权处理
Table Load() {
    Table table;
    pfc::string8 text;
    g_cfg_local_access.get(text);
    const nlohmann::json j = nlohmann::json::parse(text.c_str(), nullptr, false);
    if (!j.is_object()) return table;
    for (const auto& [scope, origins] : j.items()) {
        if (!origins.is_array()) continue;
        for (const auto& origin : origins) {
            if (origin.is_string()) table[scope].insert(origin.get<std::string>());
        }
    }
    return table;
}

void Save(const Table& table) {
    nlohmann::json j = nlohmann::json::object();
    for (const auto& [scope, origins] : table) {
        if (!origins.empty()) j[scope] = origins;
    }
    g_cfg_local_access.set(j.dump().c_str());
}

}  // namespace

std::vector<std::string> AllowedOrigins(const std::string& scope) {
    const Table table = Load();
    const auto it = table.find(scope);
    if (it == table.end()) return {};
    return {it->second.begin(), it->second.end()};
}

void Allow(const std::string& scope, const std::string& origin) {
    Table table = Load();
    if (table[scope].insert(origin).second) Save(table);
}

void Revoke(const std::string& scope, const std::string& origin) {
    Table table = Load();
    if (table[scope].erase(origin) != 0) Save(table);
}

void RevokeTemplate(const std::string& templateName) {
    Table table = Load();
    if (table.erase(std::string(kTemplatePrefix) + templateName) != 0) Save(table);
}

std::vector<Grant> All() {
    std::vector<Grant> grants;
    for (const auto& [scope, origins] : Load()) {
        for (const auto& origin : origins) grants.push_back({scope, origin});
    }
    return grants;
}

std::wstring ScopeDisplayName(const std::string& scope) {
    if (scope.starts_with(kTemplatePrefix)) {
        const std::wstring name = pfc::stringcvt::string_wide_from_utf8(scope.c_str() + kTemplatePrefix.size()).get_ptr();
        return TR("template “", "模板“") + name + L"”";
    }
    const std::wstring origin = pfc::stringcvt::string_wide_from_utf8(scope.c_str()).get_ptr();
    return TR("page from ", "来自 ") + origin + TR("", " 的页面");
}

}  // namespace local_access
