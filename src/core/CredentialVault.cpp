#include "pch.h"
#include "core/CredentialVault.h"

#include <wincrypt.h>
#include <nlohmann/json.hpp>

#include <algorithm>

#pragma comment(lib, "crypt32.lib")

namespace credential_vault {
namespace {

size_t Utf16Length(const std::string& text) {
    if (text.empty()) return 0;
    return static_cast<size_t>(
        MultiByteToWideChar(CP_UTF8, 0, text.data(), static_cast<int>(text.size()), nullptr, 0));
}

DATA_BLOB BlobOf(const std::string& bytes) {
    return {static_cast<DWORD>(bytes.size()), reinterpret_cast<BYTE*>(const_cast<char*>(bytes.data()))};
}

std::optional<std::string> Encrypt(const std::string& plain, const std::string& scope) {
    DATA_BLOB in = BlobOf(plain);
    DATA_BLOB entropy = BlobOf(scope);
    DATA_BLOB out = {};
    if (!CryptProtectData(&in, nullptr, &entropy, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &out)) {
        return std::nullopt;
    }
    DWORD length = 0;
    std::optional<std::string> text;
    constexpr DWORD kFormat = CRYPT_STRING_BASE64 | CRYPT_STRING_NOCRLF;
    if (CryptBinaryToStringA(out.pbData, out.cbData, kFormat, nullptr, &length)) {
        std::string encoded(length, '\0');
        if (CryptBinaryToStringA(out.pbData, out.cbData, kFormat, encoded.data(), &length)) {
            encoded.resize(length);
            text = std::move(encoded);
        }
    }
    LocalFree(out.pbData);
    return text;
}

std::optional<std::string> Decrypt(const std::string& encoded, const std::string& scope) {
    DWORD size = 0;
    if (!CryptStringToBinaryA(encoded.data(), static_cast<DWORD>(encoded.size()), CRYPT_STRING_BASE64, nullptr,
                              &size, nullptr, nullptr)) {
        return std::nullopt;
    }
    std::string cipher(size, '\0');
    if (!CryptStringToBinaryA(encoded.data(), static_cast<DWORD>(encoded.size()), CRYPT_STRING_BASE64,
                              reinterpret_cast<BYTE*>(cipher.data()), &size, nullptr, nullptr)) {
        return std::nullopt;
    }
    cipher.resize(size);
    DATA_BLOB in = BlobOf(cipher);
    DATA_BLOB entropy = BlobOf(scope);
    DATA_BLOB out = {};
    if (!CryptUnprotectData(&in, nullptr, &entropy, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &out)) {
        return std::nullopt;
    }
    std::string plain(reinterpret_cast<const char*>(out.pbData), out.cbData);
    SecureZeroMemory(out.pbData, out.cbData);
    LocalFree(out.pbData);
    return plain;
}

}  // namespace

std::optional<std::string> CheckName(const std::string& name) {
    if (name.empty()) return "name is empty";
    if (Utf16Length(name) > kMaxNameChars) return "name is longer than 64 characters";
    return std::nullopt;
}

std::optional<std::string> CheckFields(const Fields& fields) {
    if (fields.empty()) return "fields is empty";
    if (fields.size() > kMaxFields) return "fields has more than 16 entries";
    for (const auto& [key, value] : fields) {
        if (key.empty()) return "a field name is empty";
        if (Utf16Length(key) > kMaxNameChars) return "a field name is longer than 64 characters";
        if (value.size() > kMaxValueBytes) return "the value of field \"" + key + "\" is longer than 8 KiB";
    }
    return std::nullopt;
}

Vault::Vault(const std::string& text) {
    const nlohmann::json j = nlohmann::json::parse(text, nullptr, false);
    if (!j.is_object()) return;
    for (const auto& [scope, credentials] : j.items()) {
        if (!credentials.is_object()) continue;
        for (const auto& [name, record] : credentials.items()) {
            if (!record.is_object()) continue;
            const auto updatedAt = record.find("updatedAt");
            const auto data = record.find("data");
            if (updatedAt == record.end() || !updatedAt->is_number_integer() || data == record.end() ||
                !data->is_string()) {
                continue;
            }
            scopes_[scope][name] = {updatedAt->get<std::int64_t>(), data->get<std::string>()};
        }
    }
}

std::string Vault::Serialize() const {
    nlohmann::json j = nlohmann::json::object();
    for (const auto& [scope, credentials] : scopes_) {
        if (credentials.empty()) continue;
        nlohmann::json& out = j[scope];
        for (const auto& [name, record] : credentials) {
            out[name] = {{"updatedAt", record.updatedAt}, {"data", record.data}};
        }
    }
    return j.dump();
}

Vault::StoreResult Vault::Store(const std::string& scope, const std::string& name, const Fields& fields,
                                std::int64_t now) {
    auto& credentials = scopes_[scope];
    if (!credentials.contains(name) && credentials.size() >= kMaxCredentialsPerScope) return StoreResult::TooMany;
    std::string plain = nlohmann::json(fields).dump();
    std::optional<std::string> data = Encrypt(plain, scope);
    SecureZeroMemory(plain.data(), plain.size());
    if (!data) return StoreResult::EncryptFailed;
    credentials[name] = {now, std::move(*data)};
    return StoreResult::Stored;
}

std::optional<Credential> Vault::Get(const std::string& scope, const std::string& name) const {
    const auto credentials = scopes_.find(scope);
    if (credentials == scopes_.end()) return std::nullopt;
    const auto record = credentials->second.find(name);
    if (record == credentials->second.end()) return std::nullopt;
    std::optional<std::string> plain = Decrypt(record->second.data, scope);
    if (!plain) return std::nullopt;
    const nlohmann::json j = nlohmann::json::parse(*plain, nullptr, false);
    SecureZeroMemory(plain->data(), plain->size());
    if (!j.is_object()) return std::nullopt;
    Credential credential;
    credential.updatedAt = record->second.updatedAt;
    for (const auto& [key, value] : j.items()) {
        if (value.is_string()) credential.fields[key] = value.get<std::string>();
    }
    return credential;
}

bool Vault::Contains(const std::string& scope, const std::string& name) const {
    const auto credentials = scopes_.find(scope);
    return credentials != scopes_.end() && credentials->second.contains(name);
}

std::vector<Entry> Vault::List(const std::string& scope) const {
    std::vector<Entry> entries;
    const auto credentials = scopes_.find(scope);
    if (credentials == scopes_.end()) return entries;
    entries.reserve(credentials->second.size());
    for (const auto& [name, record] : credentials->second) entries.push_back({name, record.updatedAt});
    return entries;
}

bool Vault::Remove(const std::string& scope, const std::string& name) {
    const auto credentials = scopes_.find(scope);
    if (credentials == scopes_.end() || credentials->second.erase(name) == 0) return false;
    if (credentials->second.empty()) scopes_.erase(credentials);
    return true;
}

bool Vault::RemoveScope(const std::string& scope) {
    return scopes_.erase(scope) != 0;
}

std::vector<ScopedEntry> Vault::All() const {
    std::vector<ScopedEntry> all;
    for (const auto& [scope, credentials] : scopes_) {
        for (const auto& [name, record] : credentials) all.push_back({scope, {name, record.updatedAt}});
    }
    return all;
}

}  // namespace credential_vault
