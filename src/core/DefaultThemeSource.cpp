#include "pch.h"
#include "core/DefaultThemeSource.h"

#include "core/HttpFetchRules.h"

#include <wincrypt.h>
#include <bcrypt.h>
#include <nlohmann/json.hpp>

#include <algorithm>
#include <array>
#include <cmath>

#pragma comment(lib, "bcrypt.lib")
#pragma comment(lib, "crypt32.lib")

namespace default_theme {
namespace {

using json = nlohmann::json;

constexpr std::size_t kMaxPayloadUnits = 1024 * 1024;
constexpr std::size_t kMaxSignatures = 16;
constexpr std::size_t kMaxListed = 256;
constexpr std::size_t kMaxKeys = 64;
constexpr std::size_t kMaxRequirements = 16;
constexpr std::uint64_t kMaxPackageBytes = 64 * 1024 * 1024;
constexpr std::int64_t kMaxSafeInteger = (std::int64_t{1} << 53) - 1;
constexpr char kPluginComponent[] = "foo_ui_webview2";

// 默认主题按 JS 字符串长度，即 UTF-16 码元计数。text 须是合法的 UTF-8。nlohmann 解析出的字符串满足这一要求
std::size_t Utf16Length(std::string_view text) {
    std::size_t units = 0;
    for (const char c : text) {
        const auto byte = static_cast<unsigned char>(c);
        if ((byte & 0xC0) != 0x80) ++units;
        if (byte >= 0xF0) ++units;
    }
    return units;
}

// 与 JS 的 Number.isSafeInteger 一致：值为整数的浮点数，如 1.0、1e2，同样视为整数
std::optional<std::int64_t> SafeInteger(const json& value) {
    if (value.is_number_unsigned()) {
        const auto n = value.get<std::uint64_t>();
        if (n > static_cast<std::uint64_t>(kMaxSafeInteger)) return std::nullopt;
        return static_cast<std::int64_t>(n);
    }
    if (value.is_number_integer()) {
        const auto n = value.get<std::int64_t>();
        if (n < -kMaxSafeInteger || n > kMaxSafeInteger) return std::nullopt;
        return n;
    }
    if (value.is_number_float()) {
        const double d = value.get<double>();
        if (!std::isfinite(d) || std::fabs(d) > static_cast<double>(kMaxSafeInteger)) return std::nullopt;
        const auto n = static_cast<std::int64_t>(d);
        if (static_cast<double>(n) != d) return std::nullopt;
        return n;
    }
    return std::nullopt;
}

const json* Member(const json& object, const char* name) {
    const auto it = object.find(name);
    return it == object.end() ? nullptr : &*it;
}

bool IsDigit(char c) { return c >= '0' && c <= '9'; }

// X.Y.Z，每段是不带前导零的十进制数字
std::optional<std::array<std::string_view, 3>> SplitStable(std::string_view text) {
    std::array<std::string_view, 3> parts;
    std::size_t pos = 0;
    for (std::size_t i = 0; i < parts.size(); ++i) {
        if (i > 0) {
            if (pos >= text.size() || text[pos] != '.') return std::nullopt;
            ++pos;
        }
        const std::size_t start = pos;
        while (pos < text.size() && IsDigit(text[pos])) ++pos;
        if (pos == start || (pos - start > 1 && text[start] == '0')) return std::nullopt;
        parts[i] = text.substr(start, pos - start);
    }
    if (pos != text.size()) return std::nullopt;
    return parts;
}

std::optional<std::array<std::int64_t, 3>> VersionCore(std::string_view text) {
    const auto parts = SplitStable(text);
    if (!parts) return std::nullopt;
    std::array<std::int64_t, 3> core{};
    for (std::size_t i = 0; i < core.size(); ++i) {
        if ((*parts)[i].size() > 16) return std::nullopt;
        std::int64_t n = 0;
        for (const char c : (*parts)[i]) n = n * 10 + (c - '0');
        if (n > kMaxSafeInteger) return std::nullopt;
        core[i] = n;
    }
    return core;
}

bool IsStableVersion(const json& value) {
    if (!value.is_string()) return false;
    const auto& text = value.get_ref<const std::string&>();
    return text.size() <= 48 && SplitStable(text).has_value();
}

bool IsRangeText(std::string_view text) {
    return text.starts_with(">=") && text.size() <= 50 && SplitStable(text.substr(2)).has_value();
}

bool IsRange(const json& value) {
    return value.is_string() && IsRangeText(value.get_ref<const std::string&>());
}

bool IsKeyId(const json& value) {
    if (!value.is_string()) return false;
    const auto& text = value.get_ref<const std::string&>();
    if (text.empty() || text.size() > 64) return false;
    return std::all_of(text.begin(), text.end(), [](char c) {
        return IsDigit(c) || (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || c == '.' || c == '_' || c == '-';
    });
}

bool IsSha256(const json& value) {
    if (!value.is_string()) return false;
    const auto& text = value.get_ref<const std::string&>();
    return text.size() == 64 &&
           std::all_of(text.begin(), text.end(), [](char c) { return IsDigit(c) || (c >= 'a' && c <= 'f'); });
}

bool IsBase64(const json& value) {
    return value.is_string() && DecodeBase64(value.get_ref<const std::string&>()).has_value();
}

// 默认主题用 new URL() 判断。这里改用 HttpFetch 内核的地址解析，要求协议为 https 且主机非空
bool IsHttpsUrl(const json& value) {
    if (!value.is_string()) return false;
    const auto& text = value.get_ref<const std::string&>();
    if (Utf16Length(text) > 2048) return false;
    const std::string origin = http_fetch::Origin(text);
    return origin.starts_with("https://") && origin.size() > 8 && origin[8] != ':';
}

bool IsLoaderVersion(const json& value) {
    const auto n = SafeInteger(value);
    return n && *n >= 1;
}

// 字段缺失时返回空表。字段存在时须是不超过 256 项、每项都合规的数组，否则返回 nullopt
template <class Valid>
std::optional<std::vector<std::string>> Strings(const json* value, Valid valid) {
    if (!value) return std::vector<std::string>{};
    if (!value->is_array() || value->size() > kMaxListed) return std::nullopt;
    std::vector<std::string> out;
    for (const json& item : *value) {
        if (!valid(item)) return std::nullopt;
        out.push_back(item.get<std::string>());
    }
    return out;
}

std::optional<Package> ReadPackage(const json* value) {
    if (!value || !value->is_object()) return std::nullopt;
    const json* url = Member(*value, "url");
    const json* size = Member(*value, "size");
    const json* sha256 = Member(*value, "sha256");
    if (!url || !IsHttpsUrl(*url) || !size || !sha256 || !IsSha256(*sha256)) return std::nullopt;
    const auto bytes = SafeInteger(*size);
    if (!bytes || *bytes <= 0 || static_cast<std::uint64_t>(*bytes) > kMaxPackageBytes) return std::nullopt;
    return Package{url->get<std::string>(), static_cast<std::uint64_t>(*bytes), sha256->get<std::string>()};
}

// 与默认主题的 candidate() 相同：全新安装不使用的字段同样须合规，否则丢弃这个候选
std::optional<Candidate> ReadCandidate(const json& value) {
    if (!value.is_object()) return std::nullopt;
    const json* version = Member(value, "version");
    const json* upgradeFrom = Member(value, "upgradeFrom");
    const json* requires_ = Member(value, "requires");
    const json* loader = Member(value, "requiresLoader");
    const json* stone = Member(value, "stone");
    const json* release = Member(value, "release");
    const json* releaseSha256 = Member(value, "releaseSha256");
    if (!version || !IsStableVersion(*version) || !upgradeFrom || !IsRange(*upgradeFrom) || !requires_ ||
        !requires_->is_object() || requires_->size() > kMaxRequirements || !loader || !IsLoaderVersion(*loader) ||
        (stone && !stone->is_boolean()) || !release || !IsHttpsUrl(*release) || !releaseSha256 ||
        !IsSha256(*releaseSha256)) {
        return std::nullopt;
    }
    Candidate candidate;
    candidate.version = version->get<std::string>();
    for (const auto& [name, range] : requires_->items()) {
        if (!IsRange(range)) return std::nullopt;
        candidate.requirements.emplace(name, range.get<std::string>());
    }
    candidate.package = ReadPackage(Member(value, "package"));
    return candidate;
}

struct KeyHandle {
    BCRYPT_KEY_HANDLE handle = nullptr;
    ~KeyHandle() {
        if (handle) BCryptDestroyKey(handle);
    }
};

std::optional<std::array<std::uint8_t, 32>> Sha256(std::string_view bytes) {
    std::array<std::uint8_t, 32> digest{};
    const NTSTATUS status = BCryptHash(BCRYPT_SHA256_ALG_HANDLE, nullptr, 0,
                                       reinterpret_cast<PUCHAR>(const_cast<char*>(bytes.data())),
                                       static_cast<ULONG>(bytes.size()), digest.data(),
                                       static_cast<ULONG>(digest.size()));
    if (!BCRYPT_SUCCESS(status)) return std::nullopt;
    return digest;
}

bool Verify(const std::string& spki, const std::string& payload, const std::string& sig) {
    const auto signature = DecodeBase64(sig);
    const auto der = DecodeBase64(spki);
    if (!signature || signature->size() != 64 || !der) return false;

    CERT_PUBLIC_KEY_INFO* info = nullptr;
    DWORD infoSize = 0;
    if (!CryptDecodeObjectEx(X509_ASN_ENCODING, X509_PUBLIC_KEY_INFO,
                             reinterpret_cast<const BYTE*>(der->data()), static_cast<DWORD>(der->size()),
                             CRYPT_DECODE_ALLOC_FLAG, nullptr, static_cast<void*>(&info), &infoSize)) {
        return false;
    }
    KeyHandle key;
    const BOOL imported =
        CryptImportPublicKeyInfoEx2(X509_ASN_ENCODING, info, CRYPT_OID_INFO_PUBKEY_SIGN_KEY_FLAG, nullptr, &key.handle);
    LocalFree(info);
    if (!imported) return false;

    const auto digest = Sha256(payload);
    if (!digest) return false;
    auto* signatureBytes = reinterpret_cast<PUCHAR>(const_cast<char*>(signature->data()));
    return BCRYPT_SUCCESS(BCryptVerifySignature(key.handle, nullptr, const_cast<PUCHAR>(digest->data()),
                                                static_cast<ULONG>(digest->size()), signatureBytes,
                                                static_cast<ULONG>(signature->size()), 0));
}

int Base64Value(char c) {
    if (c >= 'A' && c <= 'Z') return c - 'A';
    if (c >= 'a' && c <= 'z') return c - 'a' + 26;
    if (IsDigit(c)) return c - '0' + 52;
    if (c == '+') return 62;
    if (c == '/') return 63;
    return -1;
}

FetchResult Failed(FetchError error, std::string detail) {
    FetchResult result;
    result.error = error;
    result.detail = std::move(detail);
    return result;
}

}  // namespace

const std::vector<PublishedKey>& BuiltInKeys() {
    static const std::vector<PublishedKey> keys{
        {"2026a",
         "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE9mgh4xCr58tRmCrnFfrUEzONKhp1SwbcnUgPoadiB6/"
         "cY30Agm9asnnWIPSyNVUNbqMVXvYR8Tx1F5qrv/UQ8w=="},
        {"2026b",
         "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEDz0+HggqZI8MCIpAlKBjCldshL35nggUn84DY0VJiMUXKsMPr9/"
         "BgVB+cZACYOirgyz/x939ws0g0O2rRoxwBA=="},
    };
    return keys;
}

std::optional<Envelope> ParseEnvelope(std::string_view text) {
    const json value = json::parse(text, nullptr, false);
    if (!value.is_object()) return std::nullopt;
    const json* payload = Member(value, "payload");
    const json* signatures = Member(value, "signatures");
    if (!payload || !payload->is_string() || Utf16Length(payload->get_ref<const std::string&>()) > kMaxPayloadUnits ||
        !signatures || !signatures->is_array() || signatures->size() > kMaxSignatures) {
        return std::nullopt;
    }
    Envelope envelope;
    envelope.payload = payload->get<std::string>();
    for (const json& item : *signatures) {
        if (!item.is_object()) return std::nullopt;
        const json* keyId = Member(item, "keyId");
        const json* sig = Member(item, "sig");
        if (!keyId || !IsKeyId(*keyId) || !sig || !sig->is_string()) return std::nullopt;
        envelope.signatures.emplace_back(keyId->get<std::string>(), sig->get<std::string>());
    }
    return envelope;
}

std::set<std::string> VerifiedKeyIds(const Envelope& envelope, const std::vector<PublishedKey>& trusted) {
    std::set<std::string> signers;
    for (const auto& [keyId, sig] : envelope.signatures) {
        if (signers.contains(keyId)) continue;
        const auto key = std::find_if(trusted.begin(), trusted.end(),
                                      [&id = keyId](const PublishedKey& k) { return k.keyId == id; });
        if (key != trusted.end() && Verify(key->spki, envelope.payload, sig)) signers.insert(keyId);
    }
    return signers;
}

RootReading ReadRoot(std::string_view payload) {
    RootReading reading;
    const json value = json::parse(payload, nullptr, false);
    if (!value.is_object()) return reading;
    // 格式与更新器版本先于其余字段判断，新格式可能改变其余字段的结构
    const json* format = Member(value, "format");
    if (!format || SafeInteger(*format) != 1) {
        reading.status = RootStatus::Manual;
        return reading;
    }
    const json* minUpdater = Member(value, "minUpdater");
    if (!minUpdater || !IsLoaderVersion(*minUpdater)) return reading;
    if (*SafeInteger(*minUpdater) > 1) {
        reading.status = RootStatus::Manual;
        return reading;
    }

    const json* serial = Member(value, "serial");
    const json* channels = Member(value, "channels");
    const json* stable = channels && channels->is_object() ? Member(*channels, "stable") : nullptr;
    auto revoked = Strings(Member(value, "revoked"), IsStableVersion);
    auto revokedKeys = Strings(Member(value, "revokedKeys"), IsKeyId);
    const json* keys = Member(value, "keys");
    const auto serialValue = serial ? SafeInteger(*serial) : std::nullopt;
    if (!serialValue || *serialValue < 0 || !channels || !channels->is_object() || (stable && !stable->is_array()) ||
        !revoked || !revokedKeys || (keys && (!keys->is_array() || keys->size() > kMaxKeys))) {
        return reading;
    }
    if (keys) {
        std::set<std::string> seen;
        for (const json& item : *keys) {
            if (!item.is_object()) return reading;
            const json* keyId = Member(item, "keyId");
            const json* spki = Member(item, "spki");
            if (!keyId || !IsKeyId(*keyId) || !spki || !IsBase64(*spki) ||
                spki->get_ref<const std::string&>().size() > 512 || !seen.insert(keyId->get<std::string>()).second) {
                return reading;
            }
        }
    }

    reading.status = RootStatus::Ok;
    reading.root.revoked = std::move(*revoked);
    reading.root.revokedKeys = std::move(*revokedKeys);
    if (stable) {
        const std::size_t count = std::min(stable->size(), kMaxListed);
        for (std::size_t i = 0; i < count; ++i) {
            if (auto candidate = ReadCandidate((*stable)[i])) reading.root.stable.push_back(std::move(*candidate));
        }
    }
    return reading;
}

std::optional<Candidate> SelectCandidate(const Root& root, std::string_view pluginVersion) {
    const Candidate* best = nullptr;
    for (const Candidate& candidate : root.stable) {
        if (!candidate.package || !VersionCore(candidate.version) ||
            std::find(root.revoked.begin(), root.revoked.end(), candidate.version) != root.revoked.end()) {
            continue;
        }
        const bool compatible =
            std::all_of(candidate.requirements.begin(), candidate.requirements.end(), [&](const auto& entry) {
                return entry.first == kPluginComponent && Satisfies(pluginVersion, entry.second);
            });
        if (compatible && (!best || CompareVersions(candidate.version, best->version) > 0)) best = &candidate;
    }
    if (!best) return std::nullopt;
    return *best;
}

std::string PackageFileName(std::string_view version) {
    return "foo-webview-default-theme-" + std::string(version) + ".zip";
}

std::string Sha256Hex(std::string_view bytes) {
    const auto digest = Sha256(bytes);
    if (!digest) return {};
    static constexpr char kHex[] = "0123456789abcdef";
    std::string out;
    out.reserve(64);
    for (const std::uint8_t byte : *digest) {
        out.push_back(kHex[byte >> 4]);
        out.push_back(kHex[byte & 0x0F]);
    }
    return out;
}

std::optional<int> CompareVersions(std::string_view a, std::string_view b) {
    const auto left = VersionCore(a);
    const auto right = VersionCore(b);
    if (!left || !right) return std::nullopt;
    if (*left == *right) return 0;
    return *left < *right ? -1 : 1;
}

bool Satisfies(std::string_view version, std::string_view range) {
    if (!IsRangeText(range)) return false;
    const auto order = CompareVersions(version.substr(0, version.find_first_of("-+")), range.substr(2));
    return order && *order >= 0;
}

// 与默认主题的正则 ^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$ 一致。
// 末组多出的比特与 atob 一样丢弃
std::optional<std::string> DecodeBase64(std::string_view text) {
    if (text.size() % 4 != 0) return std::nullopt;
    std::size_t padding = 0;
    if (!text.empty() && text.back() == '=') padding = text[text.size() - 2] == '=' ? 2 : 1;
    std::string out;
    out.reserve(text.size() / 4 * 3);
    std::uint32_t buffer = 0;
    int bits = 0;
    for (std::size_t i = 0; i < text.size() - padding; ++i) {
        const int value = Base64Value(text[i]);
        if (value < 0) return std::nullopt;
        buffer = ((buffer << 6) | static_cast<std::uint32_t>(value)) & 0xFFFFFF;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out.push_back(static_cast<char>((buffer >> bits) & 0xFF));
        }
    }
    return out;
}

const char* CodeOf(FetchError error) {
    switch (error) {
        case FetchError::DownloadFailed: return "DOWNLOAD_FAILED";
        case FetchError::Untrusted: return "UNTRUSTED";
        case FetchError::ManualOnly: return "MANUAL_ONLY";
        case FetchError::NoCompatibleVersion: return "NO_COMPATIBLE_VERSION";
    }
    return "DOWNLOAD_FAILED";
}

FetchResult FetchDefaultTheme(const FetchDeps& deps) {
    using http_fetch::Failure;
    const http_fetch::MemoryResponse root = deps.fetch(kRootUrl, kMaxRootBytes);
    if (root.outcome.failure != Failure::None) {
        return Failed(FetchError::DownloadFailed, "Root manifest: " + root.outcome.message);
    }
    // 认证门户或代理返回的页面同样不是信封，按下载失败处理，与签名无关
    const auto envelope = ParseEnvelope(root.body);
    if (!envelope) return Failed(FetchError::DownloadFailed, "Root manifest: not a signed envelope");
    std::set<std::string> signers = VerifiedKeyIds(*envelope, deps.trusted);
    if (signers.empty()) return Failed(FetchError::Untrusted, "Root manifest: no trusted signature");

    const RootReading reading = ReadRoot(envelope->payload);
    if (reading.status == RootStatus::Manual) {
        return Failed(FetchError::ManualOnly, "Root manifest: a newer format or updater is required");
    }
    if (reading.status == RootStatus::Invalid) return Failed(FetchError::ManualOnly, "Root manifest: invalid payload");
    // 插件不沿清单的 keys 学习新公钥，签名钥都被吊销时只能请用户手动下载
    for (const std::string& keyId : reading.root.revokedKeys) signers.erase(keyId);
    if (signers.empty()) return Failed(FetchError::ManualOnly, "Root manifest: the signing keys are revoked");

    const auto candidate = SelectCandidate(reading.root, deps.pluginVersion);
    if (!candidate) return Failed(FetchError::NoCompatibleVersion, "No compatible version provides a package");
    if (deps.onVersion) deps.onVersion(candidate->version);

    const Package& package = *candidate->package;
    http_fetch::MemoryResponse response = deps.fetch(package.url, package.size);
    if (response.outcome.failure == Failure::TooLarge) {
        return Failed(FetchError::Untrusted, "Package: larger than the manifest states");
    }
    if (response.outcome.failure != Failure::None) {
        return Failed(FetchError::DownloadFailed, "Package: " + response.outcome.message);
    }
    if (response.body.size() != package.size) {
        return Failed(FetchError::Untrusted, "Package: the size differs from the manifest");
    }
    if (Sha256Hex(response.body) != package.sha256) {
        return Failed(FetchError::Untrusted, "Package: the SHA-256 differs from the manifest");
    }
    FetchResult result;
    result.version = candidate->version;
    result.package = std::move(response.body);
    return result;
}

}  // namespace default_theme
