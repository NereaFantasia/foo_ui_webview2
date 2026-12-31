#include "pch.h"

// 引导页“下载并安装”的根清单验签、读取、选版与下载流程。
// 签名来源有三种：线上 serial 8 根清单的快照（由内置 2026a 签名）、默认主题仓库
// scripts/release/signature-vectors.mjs 的固定向量，以及测试里现场生成的 P-256 测试钥

#include "core/DefaultThemeSource.h"
#include "utils/Base64.h"

#include <bcrypt.h>

#include <map>

using namespace default_theme;
using json = nlohmann::json;
namespace hf = http_fetch;

namespace {

// 2026-12-03 从 kRootUrl 取得的线上根清单，候选都没有 package
constexpr char kSerial8[] = R"json({
  "payload": "{\"format\":1,\"serial\":8,\"minUpdater\":1,\"channels\":{\"stable\":[{\"version\":\"0.4.1\",\"upgradeFrom\":\">=0.1.0\",\"requires\":{\"foo_ui_webview2\":\">=2.2.0\"},\"requiresLoader\":1,\"release\":\"https://cnb.cool/foo-ui-webview2/default-theme/-/releases/download/v0.4.1/release.json\",\"releaseSha256\":\"f9a764f28a7440c2f9b60290fe7e959f744c3d5063c8e35b821ca8e5a8fb4fb0\"},{\"version\":\"0.4.0\",\"upgradeFrom\":\">=0.1.0\",\"requires\":{\"foo_ui_webview2\":\">=2.2.0\"},\"requiresLoader\":1,\"release\":\"https://cnb.cool/foo-ui-webview2/default-theme/-/releases/download/v0.4.0/release.json\",\"releaseSha256\":\"e55dd9d3709770f1e7b3c3aa4b301b2be8cdc37f420876af20325fea0d0792a4\"},{\"version\":\"0.3.0\",\"upgradeFrom\":\">=0.1.0\",\"requires\":{\"foo_ui_webview2\":\">=2.1.0\"},\"requiresLoader\":1,\"release\":\"https://cnb.cool/foo-ui-webview2/default-theme/-/releases/download/v0.3.0/release.json\",\"releaseSha256\":\"c989cd0b41ff8a85b4713afec547461217bbde3d4a5f37de975debcd1e9936d7\"},{\"version\":\"0.2.0\",\"upgradeFrom\":\">=0.1.0\",\"requires\":{\"foo_ui_webview2\":\">=2.0.0\"},\"requiresLoader\":1,\"release\":\"https://cnb.cool/foo-ui-webview2/default-theme/-/releases/download/v0.2.0/release.json\",\"releaseSha256\":\"cd19cfab333e0856d760a44d12cf2273a5ad6c6b950a67bb2c0ba96b4a393893\"},{\"version\":\"0.1.0\",\"upgradeFrom\":\">=0.1.0\",\"requires\":{\"foo_ui_webview2\":\">=2.0.0\"},\"requiresLoader\":1,\"release\":\"https://cnb.cool/foo-ui-webview2/default-theme/-/releases/download/v0.1.0/release.json\",\"releaseSha256\":\"0bf660dccb36da13ca16f79bd30495cc21ffddc71a18a3eb73dc0e9aa662e747\"}]},\"plugins\":[{\"version\":\"2.2.0\",\"arch\":\"x86\",\"url\":\"https://cnb.cool/foo-ui-webview2/default-theme/-/releases/download/plugin-2.2.0-win-x86/plugin.json\",\"size\":1059,\"sha256\":\"44103ced0d75cd964139a66bef780f85c63814ecb265bb514b56cb90ac8c76a1\"},{\"version\":\"2.2.0\",\"arch\":\"x64\",\"url\":\"https://cnb.cool/foo-ui-webview2/default-theme/-/releases/download/plugin-2.2.0-win-x64/plugin.json\",\"size\":1059,\"sha256\":\"e52c255e04047c76eccbcbea94498de57b19459748b6028068e41439c83537c7\"},{\"version\":\"2.1.0\",\"arch\":\"x64\",\"url\":\"https://cnb.cool/foo-ui-webview2/default-theme/-/releases/download/plugin-2.1.0-win-x64/plugin.json\",\"size\":1026,\"sha256\":\"f986bb9e6221a824077e19c224c77227fae5ca76d3c2f068b29dc0a1f6600ff3\"}],\"changelog\":{\"url\":\"https://cnb.cool/foo-ui-webview2/default-theme/-/releases/download/v0.4.1/changelog.json\",\"size\":33997,\"sha256\":\"ee232c4ebd55de49009d30a7e99e973beac71873dbfcc04dcfb0c1a5b66988cf\"}}",
  "signatures": [
    {
      "keyId": "2026a",
      "sig": "n1/xuG9sqB+ElC8D3qGUSw/zGJevhTg3/0grlgwLXS4Sr3Se+JYPz7yvDAyOFgmdE9dHzTLTMZaXtrxujLUHWw=="
    }
  ]
})json";

// 默认主题仓库 scripts/release/signature-vectors.mjs，私钥生成后即丢弃
constexpr char kVectorSpki[] =
    "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEM26feRq4Ya4RljDrs5jqVtad3DLDX0RCTy2KoR5tYrv59rx/"
    "oKhPTDvZWBo6Ul3XkLMjOB+tE/L4adc8XfDRwQ==";
constexpr char kVectorPayload7[] =
    R"({"format":1,"serial":7,"minUpdater":1,"channels":{"stable":[{"version":"0.2.0","upgradeFrom":">=0.1.0","requires":{"foo_ui_webview2":">=2.0.0"},"requiresLoader":1,"release":"https://cnb.cool/foo-ui-webview2/default-theme/-/releases/download/v0.2.0/release.json","releaseSha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}]},"revoked":[],"keys":[],"revokedKeys":[],"note":"测试向量：签名对象是 UTF-8 字节"})";
constexpr char kVectorPayload8[] =
    R"({"format":1,"serial":8,"minUpdater":1,"channels":{"stable":[{"version":"0.2.0","upgradeFrom":">=0.1.0","requires":{"foo_ui_webview2":">=2.0.0"},"requiresLoader":1,"release":"https://cnb.cool/foo-ui-webview2/default-theme/-/releases/download/v0.2.0/release.json","releaseSha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}]},"revoked":[],"keys":[],"revokedKeys":[],"note":"测试向量：签名对象是 UTF-8 字节"})";
constexpr char kVectorSig[] = "HZFXBJjZKpdIIn5IkotUlfgW50AfjGLVZQ9j0lps2jwCec66Rde5jXXOk7grnoe8xtS7nfAhKFmNr8Fz56a/XQ==";
constexpr char kVectorSigTampered[] =
    "HZFXBJjZKpdIIn9IkotUlfgW50AfjGLVZQ9j0lps2jwCec66Rde5jXXOk7grnoe8xtS7nfAhKFmNr8Fz56a/XQ==";
constexpr char kVectorSigDer[] =
    "MEQCIEteIq1Vlo/p+QsAy6qjZqrpvHN26b8XTwmreKd3W4txAiB2HXokBs84x9/3z6eA2+r1aV8f0FGC0L9GigB9tZfrAw==";

// 现场生成的 P-256 钥，签名为 64 字节的 P1363 格式
class TestKey {
public:
    TestKey() {
        BCRYPT_ALG_HANDLE alg = nullptr;
        EXPECT_TRUE(BCRYPT_SUCCESS(BCryptOpenAlgorithmProvider(&alg, BCRYPT_ECDSA_P256_ALGORITHM, nullptr, 0)));
        EXPECT_TRUE(BCRYPT_SUCCESS(BCryptGenerateKeyPair(alg, &key_, 256, 0)));
        EXPECT_TRUE(BCRYPT_SUCCESS(BCryptFinalizeKeyPair(key_, 0)));
        BCryptCloseAlgorithmProvider(alg, 0);

        auto* oid = const_cast<LPSTR>(szOID_ECC_PUBLIC_KEY);
        DWORD size = 0;
        EXPECT_TRUE(CryptExportPublicKeyInfoFromBCryptKeyHandle(key_, X509_ASN_ENCODING, oid, 0, nullptr, nullptr, &size));
        std::vector<BYTE> buffer(size);
        auto* info = reinterpret_cast<CERT_PUBLIC_KEY_INFO*>(buffer.data());
        EXPECT_TRUE(CryptExportPublicKeyInfoFromBCryptKeyHandle(key_, X509_ASN_ENCODING, oid, 0, nullptr, info, &size));
        BYTE* der = nullptr;
        DWORD derSize = 0;
        EXPECT_TRUE(CryptEncodeObjectEx(X509_ASN_ENCODING, X509_PUBLIC_KEY_INFO, info, CRYPT_ENCODE_ALLOC_FLAG, nullptr,
                                        &der, &derSize));
        spki_ = utils::Base64Encode(der, derSize);
        LocalFree(der);
    }
    ~TestKey() { BCryptDestroyKey(key_); }
    TestKey(const TestKey&) = delete;
    TestKey& operator=(const TestKey&) = delete;

    const std::string& Spki() const { return spki_; }

    std::string Sign(const std::string& payload) const {
        UCHAR digest[32] = {};
        EXPECT_TRUE(BCRYPT_SUCCESS(BCryptHash(BCRYPT_SHA256_ALG_HANDLE, nullptr, 0,
                                              reinterpret_cast<PUCHAR>(const_cast<char*>(payload.data())),
                                              static_cast<ULONG>(payload.size()), digest, sizeof digest)));
        ULONG size = 0;
        EXPECT_TRUE(BCRYPT_SUCCESS(BCryptSignHash(key_, nullptr, digest, sizeof digest, nullptr, 0, &size, 0)));
        std::vector<UCHAR> signature(size);
        EXPECT_TRUE(BCRYPT_SUCCESS(
            BCryptSignHash(key_, nullptr, digest, sizeof digest, signature.data(), size, &size, 0)));
        return utils::Base64Encode(signature.data(), size);
    }

private:
    BCRYPT_KEY_HANDLE key_ = nullptr;
    std::string spki_;
};

std::string EnvelopeText(const std::string& payload, const std::vector<std::pair<std::string, std::string>>& sigs) {
    json signatures = json::array();
    for (const auto& [keyId, sig] : sigs) signatures.push_back({{"keyId", keyId}, {"sig", sig}});
    return json{{"payload", payload}, {"signatures", signatures}}.dump();
}

json Cand(const std::string& version, json requirements = {{"foo_ui_webview2", ">=2.0.0"}}) {
    return {{"version", version},
            {"upgradeFrom", ">=0.1.0"},
            {"requires", std::move(requirements)},
            {"requiresLoader", 1},
            {"release", "https://example.test/" + version + "/release.json"},
            {"releaseSha256", std::string(64, 'a')}};
}

json WithPackage(json candidate, const std::string& url, std::uint64_t size, const std::string& sha256) {
    candidate["package"] = {{"url", url}, {"size", size}, {"sha256", sha256}};
    return candidate;
}

json PayloadWith(json stable) {
    return {{"format", 1}, {"serial", 9}, {"minUpdater", 1}, {"channels", {{"stable", std::move(stable)}}}};
}

hf::MemoryResponse Ok(std::string body) {
    hf::MemoryResponse response;
    response.status = 200;
    response.body = std::move(body);
    return response;
}

hf::MemoryResponse Failed(hf::Failure failure, int status = 0) {
    hf::MemoryResponse response;
    response.status = status;
    response.outcome.failure = failure;
    response.outcome.message = "test failure";
    return response;
}

// 按地址返回预设的响应。响应体超过 maxBytes 时与内核一样以 TooLarge 结束
struct FakeServer {
    std::map<std::string, hf::MemoryResponse> responses;
    std::vector<std::pair<std::string, std::uint64_t>> requests;

    hf::MemoryResponse Fetch(const std::string& url, std::uint64_t maxBytes) {
        requests.emplace_back(url, maxBytes);
        const auto it = responses.find(url);
        if (it == responses.end()) return Failed(hf::Failure::Network);
        hf::MemoryResponse response = it->second;
        if (response.outcome.failure == hf::Failure::None && maxBytes != 0 && response.body.size() > maxBytes) {
            return Failed(hf::Failure::TooLarge, response.status);
        }
        return response;
    }
};

constexpr char kPackageUrl[] = "https://example.test/download/foo-webview-default-theme-0.5.0.zip";

struct Fixture {
    TestKey key;
    FakeServer server;
    std::vector<std::string> notified;
    std::string packageBytes = std::string("PK\x03\x04 fake zip", 13);

    // 以 test 钥签名 payload，作为根清单发布
    void Publish(json payload) {
        const std::string text = payload.dump();
        server.responses[kRootUrl] = Ok(EnvelopeText(text, {{"test", key.Sign(text)}}));
    }
    // 只有一个带 package 的 0.5.0 候选
    json GoodPayload() const {
        return PayloadWith(json::array({WithPackage(Cand("0.5.0"), kPackageUrl, packageBytes.size(),
                                                    Sha256Hex(packageBytes))}));
    }
    FetchResult Run() {
        FetchDeps deps;
        deps.fetch = [this](const std::string& url, std::uint64_t maxBytes) { return server.Fetch(url, maxBytes); };
        deps.trusted = {{"test", key.Spki()}};
        deps.pluginVersion = "2.3.0";
        deps.onVersion = [this](const std::string& version) { notified.push_back(version); };
        return FetchDefaultTheme(deps);
    }
};

}  // namespace

// ---- 信封 ----

TEST(DefaultThemeEnvelope, RejectsNonEnvelopes) {
    EXPECT_FALSE(ParseEnvelope("<html>portal</html>"));
    EXPECT_FALSE(ParseEnvelope("[]"));
    EXPECT_FALSE(ParseEnvelope(R"({"payload":1,"signatures":[]})"));
    EXPECT_FALSE(ParseEnvelope(R"({"payload":"x"})"));
    EXPECT_FALSE(ParseEnvelope(R"({"payload":"x","signatures":[1]})"));
    EXPECT_FALSE(ParseEnvelope(R"({"payload":"x","signatures":[{"keyId":"bad id","sig":"AA=="}]})"));
    EXPECT_FALSE(ParseEnvelope(R"({"payload":"x","signatures":[{"keyId":"k","sig":5}]})"));
    EXPECT_FALSE(ParseEnvelope(json{{"payload", "x"},
                                    {"signatures", json::array({{{"keyId", std::string(65, 'k')}, {"sig", ""}}})}}
                                   .dump()));
    EXPECT_TRUE(ParseEnvelope(R"({"payload":"x","signatures":[{"keyId":"a.b_c-1","sig":"not base64"}]})"));
}

TEST(DefaultThemeEnvelope, LimitsSignatureCount) {
    std::vector<std::pair<std::string, std::string>> sigs(16, {"k", "AA=="});
    EXPECT_TRUE(ParseEnvelope(EnvelopeText("x", sigs)));
    sigs.emplace_back("k", "AA==");
    EXPECT_FALSE(ParseEnvelope(EnvelopeText("x", sigs)));
}

TEST(DefaultThemeEnvelope, CountsPayloadInUtf16Units) {
    EXPECT_TRUE(ParseEnvelope(EnvelopeText(std::string(1024 * 1024, 'a'), {})));
    EXPECT_FALSE(ParseEnvelope(EnvelopeText(std::string(1024 * 1024 + 1, 'a'), {})));
    // U+1F600 占两个 UTF-16 码元
    std::string emoji;
    for (int i = 0; i < 512 * 1024; ++i) emoji += "\xF0\x9F\x98\x80";
    EXPECT_TRUE(ParseEnvelope(EnvelopeText(emoji, {})));
    EXPECT_FALSE(ParseEnvelope(EnvelopeText(emoji + "a", {})));
}

// ---- 验签 ----

TEST(DefaultThemeSignature, BuiltInKeyVerifiesLiveManifest) {
    const auto envelope = ParseEnvelope(kSerial8);
    ASSERT_TRUE(envelope);
    EXPECT_EQ(VerifiedKeyIds(*envelope, BuiltInKeys()), std::set<std::string>{"2026a"});
}

TEST(DefaultThemeSignature, ThemeFixedVectors) {
    const std::vector<PublishedKey> trusted{{"test-vector", kVectorSpki}};
    EXPECT_EQ(VerifiedKeyIds({kVectorPayload7, {{"test-vector", kVectorSig}}}, trusted).size(), 1u);
    EXPECT_TRUE(VerifiedKeyIds({kVectorPayload8, {{"test-vector", kVectorSig}}}, trusted).empty());
    EXPECT_TRUE(VerifiedKeyIds({kVectorPayload7, {{"test-vector", kVectorSigTampered}}}, trusted).empty());
    EXPECT_TRUE(VerifiedKeyIds({kVectorPayload7, {{"test-vector", kVectorSigDer}}}, trusted).empty());
}

TEST(DefaultThemeSignature, RejectsMalformedOrUntrustedSignatures) {
    const TestKey key;
    const TestKey other;
    const std::vector<PublishedKey> trusted{{"test", key.Spki()}};
    const std::string payload = "{}";
    const std::string good = key.Sign(payload);
    ASSERT_EQ(VerifiedKeyIds({payload, {{"test", good}}}, trusted).size(), 1u);

    std::string unpadded = good;
    while (unpadded.back() == '=') unpadded.pop_back();
    const auto raw = DecodeBase64(good);
    ASSERT_TRUE(raw);
    const std::string short63 = utils::Base64Encode(reinterpret_cast<const uint8_t*>(raw->data()), 63);

    EXPECT_TRUE(VerifiedKeyIds({payload, {{"test", unpadded}}}, trusted).empty());
    EXPECT_TRUE(VerifiedKeyIds({payload, {{"test", short63}}}, trusted).empty());
    EXPECT_TRUE(VerifiedKeyIds({payload, {{"other", good}}}, trusted).empty());
    EXPECT_TRUE(VerifiedKeyIds({payload, {{"test", other.Sign(payload)}}}, trusted).empty());
    // Base64 无效的签名只作废自身，同一 keyId 的有效签名仍然通过
    EXPECT_EQ(VerifiedKeyIds({payload, {{"test", "!!!!"}, {"test", good}}}, trusted).size(), 1u);
}

// ---- 读 payload ----

TEST(DefaultThemeRoot, ReadsLiveManifest) {
    const auto envelope = ParseEnvelope(kSerial8);
    ASSERT_TRUE(envelope);
    const RootReading reading = ReadRoot(envelope->payload);
    ASSERT_EQ(reading.status, RootStatus::Ok);
    ASSERT_EQ(reading.root.stable.size(), 5u);
    EXPECT_EQ(reading.root.stable[0].version, "0.4.1");
    EXPECT_EQ(reading.root.stable[0].requirements.at("foo_ui_webview2"), ">=2.2.0");
    EXPECT_FALSE(reading.root.stable[0].package);
}

TEST(DefaultThemeRoot, ManualForNewerFormatOrUpdater) {
    json payload = PayloadWith(json::array());
    payload["format"] = 2;
    EXPECT_EQ(ReadRoot(payload.dump()).status, RootStatus::Manual);
    payload.erase("format");
    EXPECT_EQ(ReadRoot(payload.dump()).status, RootStatus::Manual);
    payload["format"] = 1.0;
    EXPECT_EQ(ReadRoot(payload.dump()).status, RootStatus::Ok);
    payload["minUpdater"] = 2;
    EXPECT_EQ(ReadRoot(payload.dump()).status, RootStatus::Manual);
}

TEST(DefaultThemeRoot, InvalidWholePayload) {
    const auto statusWith = [](const char* key, json value) {
        json payload = PayloadWith(json::array());
        payload[key] = std::move(value);
        return ReadRoot(payload.dump()).status;
    };
    EXPECT_EQ(ReadRoot("not json").status, RootStatus::Invalid);
    EXPECT_EQ(statusWith("minUpdater", 1.5), RootStatus::Invalid);
    EXPECT_EQ(statusWith("minUpdater", "1"), RootStatus::Invalid);
    EXPECT_EQ(statusWith("serial", -1), RootStatus::Invalid);
    EXPECT_EQ(statusWith("serial", 9007199254740992.0), RootStatus::Invalid);
    EXPECT_EQ(statusWith("channels", json::array()), RootStatus::Invalid);
    EXPECT_EQ(statusWith("channels", {{"stable", nullptr}}), RootStatus::Invalid);
    EXPECT_EQ(statusWith("revoked", json(std::vector<std::string>(257, "1.0.0"))), RootStatus::Invalid);
    EXPECT_EQ(statusWith("revoked", json::array({"1.0"})), RootStatus::Invalid);
    EXPECT_EQ(statusWith("revokedKeys", json::array({"bad id"})), RootStatus::Invalid);
    const json key = {{"keyId", "k"}, {"spki", "AAAA"}};
    EXPECT_EQ(statusWith("keys", json::array({key, key})), RootStatus::Invalid);
    EXPECT_EQ(statusWith("keys", json::array({{{"keyId", "k"}, {"spki", "AAA"}}})), RootStatus::Invalid);
    EXPECT_EQ(statusWith("keys", json::array({{{"keyId", "k"}, {"spki", std::string(516, 'A')}}})),
              RootStatus::Invalid);
    EXPECT_EQ(statusWith("keys", json::array({key})), RootStatus::Ok);
    EXPECT_EQ(statusWith("channels", json::object()), RootStatus::Ok);
}

TEST(DefaultThemeRoot, DropsOnlyMalformedCandidates) {
    json badUpgrade = Cand("0.6.0");
    badUpgrade["upgradeFrom"] = "0.1.0";
    json badStone = Cand("0.7.0");
    badStone["stone"] = "yes";
    json httpRelease = Cand("0.8.0");
    httpRelease["release"] = "http://example.test/release.json";
    json tooManyRequires = Cand("0.9.0", json::object());
    for (int i = 0; i < 17; ++i) tooManyRequires["requires"]["c" + std::to_string(i)] = ">=1.0.0";
    json badLoader = Cand("0.10.0");
    badLoader["requiresLoader"] = 0;
    json stone = Cand("0.3.0");
    stone["stone"] = true;

    const RootReading reading = ReadRoot(
        PayloadWith(json::array({badUpgrade, Cand("0.5.0"), badStone, httpRelease, tooManyRequires, badLoader, stone, 7}))
            .dump());
    ASSERT_EQ(reading.status, RootStatus::Ok);
    ASSERT_EQ(reading.root.stable.size(), 2u);
    EXPECT_EQ(reading.root.stable[0].version, "0.5.0");
    EXPECT_EQ(reading.root.stable[1].version, "0.3.0");
}

TEST(DefaultThemeRoot, ReadsFirst256Listed) {
    json stable = json::array();
    for (int i = 0; i < 300; ++i) stable.push_back(Cand("0.0." + std::to_string(i)));
    const RootReading reading = ReadRoot(PayloadWith(stable).dump());
    ASSERT_EQ(reading.root.stable.size(), 256u);
    EXPECT_EQ(reading.root.stable.back().version, "0.0.255");
}

// ---- 选版 ----

TEST(DefaultThemeSelect, SkipsUnusableCandidates) {
    const std::string sha(64, 'b');
    const auto pkg = [&](const std::string& version, json requirements = {{"foo_ui_webview2", ">=2.0.0"}}) {
        return WithPackage(Cand(version, std::move(requirements)), "https://example.test/" + version + ".zip", 10, sha);
    };
    json payload = PayloadWith(json::array({
        pkg("0.9.0"),                                                  // 被撤回
        pkg("0.8.0", {{"foo_ui_webview2", ">=2.0.0"}, {"other", ">=1.0.0"}}),  // 要求其他组件
        pkg("0.7.0", {{"foo_ui_webview2", ">=2.4.0"}}),                // 要求更高插件版本
        Cand("0.6.0"),                                                 // 没有 package
        WithPackage(Cand("0.5.5"), "http://example.test/a.zip", 10, sha),
        WithPackage(Cand("0.5.4"), "https://example.test/a.zip", 64ull * 1024 * 1024 + 1, sha),
        WithPackage(Cand("0.5.3"), "https://example.test/a.zip", 0, sha),
        WithPackage(Cand("0.5.2"), "https://example.test/a.zip", 10, std::string(64, 'B')),
        pkg("0.2.0"),
        pkg("0.3.0", {{"foo_ui_webview2", ">=2.3.0"}}),
        pkg("0.1.0", json::object()),
    }));
    payload["revoked"] = {"0.9.0"};
    const RootReading reading = ReadRoot(payload.dump());
    ASSERT_EQ(reading.status, RootStatus::Ok);
    const auto selected = SelectCandidate(reading.root, "2.3.0");
    ASSERT_TRUE(selected);
    EXPECT_EQ(selected->version, "0.3.0");
    ASSERT_TRUE(selected->package);
    EXPECT_EQ(selected->package->url, "https://example.test/0.3.0.zip");

    EXPECT_EQ(SelectCandidate(reading.root, "1.0.0")->version, "0.1.0");
    EXPECT_EQ(SelectCandidate(reading.root, "2.4.0")->version, "0.7.0");
    EXPECT_EQ(SelectCandidate(reading.root, "2.5.0-nightly.2026123101")->version, "0.7.0");
}

TEST(DefaultThemeSelect, NoneWithoutPackages) {
    const auto envelope = ParseEnvelope(kSerial8);
    ASSERT_TRUE(envelope);
    EXPECT_FALSE(SelectCandidate(ReadRoot(envelope->payload).root, "2.3.0"));
}

TEST(DefaultThemeVersion, ComparesAndMatchesRanges) {
    EXPECT_EQ(CompareVersions("2.10.0", "2.9.0"), 1);
    EXPECT_EQ(CompareVersions("2.3.0", "2.3.0"), 0);
    EXPECT_EQ(CompareVersions("0.0.1", "0.1.0"), -1);
    EXPECT_FALSE(CompareVersions("2.3", "2.3.0"));
    EXPECT_FALSE(CompareVersions("02.3.0", "2.3.0"));
    EXPECT_FALSE(CompareVersions("2.3.0-beta", "2.3.0"));
    EXPECT_FALSE(CompareVersions("9007199254740992.0.0", "1.0.0"));
    EXPECT_EQ(CompareVersions("9007199254740991.0.0", "1.0.0"), 1);

    EXPECT_TRUE(Satisfies("2.3.0", ">=2.3.0"));
    EXPECT_TRUE(Satisfies("2.3.1", ">=2.3.0"));
    EXPECT_FALSE(Satisfies("2.3.0", ">=2.3.1"));
    EXPECT_FALSE(Satisfies("2.3.0", "2.3.0"));
    EXPECT_FALSE(Satisfies("2.3.0", "> =2.3.0"));
    EXPECT_FALSE(Satisfies("2.3.0", ">=2.3"));

    EXPECT_TRUE(Satisfies("2.4.0-nightly.1", ">=2.4.0"));
    EXPECT_FALSE(Satisfies("2.3.9-nightly.1", ">=2.4.0"));
    EXPECT_FALSE(Satisfies("2.5-nightly.1", ">=2.4.0"));
    EXPECT_FALSE(Satisfies("2.5.0", ">=2.4.0-nightly.1"));
}

TEST(DefaultThemeEncoding, DecodesStrictBase64AndHashes) {
    EXPECT_EQ(DecodeBase64(""), "");
    EXPECT_EQ(DecodeBase64("YWJj"), "abc");
    EXPECT_EQ(DecodeBase64("YWI="), "ab");
    EXPECT_EQ(DecodeBase64("YQ=="), "a");
    EXPECT_FALSE(DecodeBase64("YQ"));
    EXPECT_FALSE(DecodeBase64("YQ=a"));
    EXPECT_FALSE(DecodeBase64("Y==="));
    EXPECT_FALSE(DecodeBase64("YW-j"));
    EXPECT_FALSE(DecodeBase64("YW j"));

    EXPECT_EQ(Sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    EXPECT_EQ(PackageFileName("0.4.1"), "foo-webview-default-theme-0.4.1.zip");
}

// ---- 下载流程 ----

TEST(DefaultThemeFetch, InstallsVerifiedPackage) {
    Fixture f;
    f.Publish(f.GoodPayload());
    f.server.responses[kPackageUrl] = Ok(f.packageBytes);
    const FetchResult result = f.Run();
    ASSERT_FALSE(result.error) << result.detail;
    EXPECT_EQ(result.version, "0.5.0");
    EXPECT_EQ(result.package, f.packageBytes);
    EXPECT_EQ(f.notified, std::vector<std::string>{"0.5.0"});
    ASSERT_EQ(f.server.requests.size(), 2u);
    EXPECT_EQ(f.server.requests[0], (std::pair<std::string, std::uint64_t>{kRootUrl, kMaxRootBytes}));
    EXPECT_EQ(f.server.requests[1], (std::pair<std::string, std::uint64_t>{kPackageUrl, f.packageBytes.size()}));
}

TEST(DefaultThemeFetch, RootDownloadFailures) {
    Fixture f;
    EXPECT_EQ(f.Run().error, FetchError::DownloadFailed);
    f.server.responses[kRootUrl] = Failed(hf::Failure::Aborted, 404);
    EXPECT_EQ(f.Run().error, FetchError::DownloadFailed);
    f.server.responses[kRootUrl] = Ok("<html>captive portal</html>");
    EXPECT_EQ(f.Run().error, FetchError::DownloadFailed);
    EXPECT_TRUE(f.notified.empty());
}

TEST(DefaultThemeFetch, UntrustedRoot) {
    Fixture f;
    const TestKey stranger;
    const std::string text = f.GoodPayload().dump();
    f.server.responses[kRootUrl] = Ok(EnvelopeText(text, {{"test", stranger.Sign(text)}}));
    EXPECT_EQ(f.Run().error, FetchError::Untrusted);
}

TEST(DefaultThemeFetch, ManualOnlyRoots) {
    Fixture f;
    json payload = f.GoodPayload();
    payload["revokedKeys"] = {"test"};
    f.Publish(payload);
    EXPECT_EQ(f.Run().error, FetchError::ManualOnly);

    payload = f.GoodPayload();
    payload["format"] = 2;
    f.Publish(payload);
    EXPECT_EQ(f.Run().error, FetchError::ManualOnly);

    payload = f.GoodPayload();
    payload["serial"] = "9";
    f.Publish(payload);
    EXPECT_EQ(f.Run().error, FetchError::ManualOnly);
    EXPECT_TRUE(f.notified.empty());
}

TEST(DefaultThemeFetch, LiveManifestHasNoCompatiblePackage) {
    FakeServer server;
    server.responses[kRootUrl] = Ok(kSerial8);
    FetchDeps deps;
    deps.fetch = [&server](const std::string& url, std::uint64_t maxBytes) { return server.Fetch(url, maxBytes); };
    deps.pluginVersion = "2.3.0";
    EXPECT_EQ(FetchDefaultTheme(deps).error, FetchError::NoCompatibleVersion);
}

TEST(DefaultThemeFetch, PackageFailures) {
    Fixture f;
    f.Publish(f.GoodPayload());
    EXPECT_EQ(f.Run().error, FetchError::DownloadFailed);

    f.server.responses[kPackageUrl] = Failed(hf::Failure::Network);
    EXPECT_EQ(f.Run().error, FetchError::DownloadFailed);

    f.server.responses[kPackageUrl] = Ok(f.packageBytes.substr(1));
    EXPECT_EQ(f.Run().error, FetchError::Untrusted);

    f.server.responses[kPackageUrl] = Ok(f.packageBytes + "x");
    EXPECT_EQ(f.Run().error, FetchError::Untrusted);

    std::string altered = f.packageBytes;
    altered.back() ^= 1;
    f.server.responses[kPackageUrl] = Ok(altered);
    EXPECT_EQ(f.Run().error, FetchError::Untrusted);
    EXPECT_EQ(f.notified.size(), 5u);
}
