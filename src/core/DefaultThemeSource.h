#pragma once

// 引导页“下载并安装”的默认主题来源：根清单的验签、读取与选版，以及从取清单到取得安装包的流程。
// 规则与默认主题仓库 src/update/rootTrust.ts、contract.ts 一致，设计见
// docs/superpowers/specs/2026-12-02-onboarding-default-theme-install-design.md。
// 不依赖 foobar2000 SDK，不写文件，网络请求由调用方提供

#include "core/HttpFetch.h"

#include <cstdint>
#include <functional>
#include <map>
#include <optional>
#include <set>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace default_theme {

// 默认主题声明永不改动的地址
inline constexpr char kRootUrl[] = "https://cnb.cool/foo-ui-webview2/default-theme/-/git/raw/main/manifest.json";
inline constexpr std::uint64_t kMaxRootBytes = 2 * 1024 * 1024;

struct PublishedKey {
    std::string keyId;
    // SPKI DER 的标准 Base64
    std::string spki;
};

// 取自默认主题仓库 src/update/contract.ts 的 BUILT_IN_KEYS。主题换钥时随插件发版更新
const std::vector<PublishedKey>& BuiltInKeys();

struct Envelope {
    std::string payload;
    // keyId 与 sig
    std::vector<std::pair<std::string, std::string>> signatures;
};

// 不是 JSON 或不符合信封格式时返回 nullopt
std::optional<Envelope> ParseEnvelope(std::string_view text);

// 用 trusted 中 keyId 相同的公钥逐个验证签名，返回验证通过的 keyId。签名须是 64 字节 IEEE P1363 格式的
// 标准 Base64，签名对象是 payload 的 UTF-8 字节
std::set<std::string> VerifiedKeyIds(const Envelope& envelope, const std::vector<PublishedKey>& trusted);

// 可以直接装成模板的完整安装包
struct Package {
    std::string url;
    std::uint64_t size = 0;
    std::string sha256;
};

struct Candidate {
    std::string version;
    // 组件名到 ">=X.Y.Z"
    std::map<std::string, std::string> requirements;
    // 缺失或格式不对时为空，这个候选不能自动安装
    std::optional<Package> package;
};

struct Root {
    std::vector<std::string> revoked;
    std::vector<std::string> revokedKeys;
    // 格式合规的稳定版候选，按清单中的顺序
    std::vector<Candidate> stable;
};

enum class RootStatus {
    Ok,
    // 清单要求的格式版本或更新器版本高于本插件支持的版本
    Manual,
    Invalid,
};

struct RootReading {
    RootStatus status = RootStatus::Invalid;
    // status 为 Ok 时才有内容
    Root root;
};

// payload 须已通过验签
RootReading ReadRoot(std::string_view payload);

// 从可以自动安装的候选中取版本最高的一个。可以自动安装指：未被撤回，带有 package，
// requires 只含本插件且 pluginVersion 满足其下限
std::optional<Candidate> SelectCandidate(const Root& root, std::string_view pluginVersion);

// 与手动下载的附件同名。安装器以去掉扩展名的文件名作模板目录名
std::string PackageFileName(std::string_view version);

std::string Sha256Hex(std::string_view bytes);
// 只比较 X.Y.Z 形式的正式版。任一侧不是这种形式，或数字超出 2^53 - 1 时返回 nullopt
std::optional<int> CompareVersions(std::string_view a, std::string_view b);
// version 是组件自报的版本号，可以带 -nightly.N 这类后缀，只比较后缀之前的 X.Y.Z。
// range 只认 ">=X.Y.Z"，写法不对或版本无法比较时返回 false
bool Satisfies(std::string_view version, std::string_view range);
// 带补齐的标准 Base64，不合规时返回 nullopt
std::optional<std::string> DecodeBase64(std::string_view text);

enum class FetchError {
    // 网络失败，或取到的根清单不是签名信封
    DownloadFailed,
    // 根清单没有可信签名，或安装包的字节数、SHA-256 与清单不符
    Untrusted,
    // 已签名的根清单要求更高的格式或更新器版本、内容不合规，或签名钥已被吊销
    ManualOnly,
    NoCompatibleVersion,
};

const char* CodeOf(FetchError error);

struct FetchDeps {
    // 参数是地址与字节上限
    std::function<http_fetch::MemoryResponse(const std::string& url, std::uint64_t maxBytes)> fetch;
    std::vector<PublishedKey> trusted = BuiltInKeys();
    std::string pluginVersion;
    // 选定版本后、下载安装包前调用一次
    std::function<void(const std::string& version)> onVersion;
};

struct FetchResult {
    std::optional<FetchError> error;
    // 失败的阶段与原因，供控制台日志使用，不含响应内容
    std::string detail;
    std::string version;
    // 安装包的全部字节
    std::string package;
};

FetchResult FetchDefaultTheme(const FetchDeps& deps);

}  // namespace default_theme
