#pragma once

// 凭据表：按作用域（ResolveCallerScope）分组，每条凭据的字段整体用当前 Windows 用户的 DPAPI 加密，
// 作用域键作为附加熵，所以密文搬到别的作用域下解不开。凭据名与更新时间不加密，供列表与首选项显示。
// 不做线程同步，调用方在同一线程上使用

#include <cstdint>
#include <map>
#include <optional>
#include <string>
#include <vector>

namespace credential_vault {

using Fields = std::map<std::string, std::string>;

constexpr size_t kMaxCredentialsPerScope = 64;
constexpr size_t kMaxNameChars = 64;  // 凭据名与字段名，按 UTF-16 码元计
constexpr size_t kMaxFields = 16;
constexpr size_t kMaxValueBytes = 8 * 1024;  // 字段值的 UTF-8 字节数

struct Entry {
    std::string name;
    std::int64_t updatedAt = 0;  // 自 Unix 纪元起的毫秒数
};

struct Credential {
    Fields fields;
    std::int64_t updatedAt = 0;
};

struct ScopedEntry {
    std::string scope;
    Entry entry;
};

// 名字不合规时返回原因，用作 INVALID_PARAMS 的错误信息，不含字段值
std::optional<std::string> CheckName(const std::string& name);
std::optional<std::string> CheckFields(const Fields& fields);

class Vault {
public:
    // 文本损坏时按空表处理
    explicit Vault(const std::string& text);
    std::string Serialize() const;

    enum class StoreResult { Stored, TooMany, EncryptFailed };
    // 同名凭据整体替换。名字与字段由调用方先用 CheckName、CheckFields 检查
    StoreResult Store(const std::string& scope, const std::string& name, const Fields& fields, std::int64_t now);
    // 不存在或解不开时返回 nullopt
    std::optional<Credential> Get(const std::string& scope, const std::string& name) const;
    bool Contains(const std::string& scope, const std::string& name) const;
    // 按名字排序
    std::vector<Entry> List(const std::string& scope) const;
    // 返回是否删除了凭据
    bool Remove(const std::string& scope, const std::string& name);
    bool RemoveScope(const std::string& scope);
    // 按作用域、再按名字排序
    std::vector<ScopedEntry> All() const;

private:
    struct Record {
        std::int64_t updatedAt = 0;
        std::string data;  // DPAPI 密文的 Base64
    };
    std::map<std::string, std::map<std::string, Record>> scopes_;
};

}  // namespace credential_vault
