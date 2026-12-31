#include "pch.h"
#include "mocks/MockPlaylistService.h"
#include "api/AutoplaylistQuery.h"

namespace {

using nlohmann::json;
using api::playlist::SetAutoplaylistQueryParams;
using managed_autoplaylist::Config;
using managed_autoplaylist::ValidationError;
using Status = IPlaylistService::AutoplaylistQueryStatus;
namespace query = api::autoplaylist_query;

constexpr GUID TargetGuid{1, 2, 3, {4, 5, 6, 7, 8, 9, 10, 11}};
constexpr GUID OtherGuid{2, 2, 3, {4, 5, 6, 7, 8, 9, 10, 11}};
constexpr uint32_t OtherFlag = 0x40;

class QueryService final : public MockPlaylistService {
public:
    bool managed = false;
    bool identityFailed = false;
    mutable std::vector<Config> compiled;
    std::function<void()> onCompile;
    std::function<void()> onRemove;
    std::function<void()> onAdd;
    std::function<void()> onSetFlags;
    int setFlagsCount = 0;
    int failuresLeft = 0;
    struct Attempt {
        size_t index;
        std::string query;
        std::string sort;
        uint32_t flags;
    };
    std::vector<Attempt> attempts;

    QueryService() {
        playlists = {{"List", 6, true, true, "", TargetGuid}, {"List", 7, false, false, "", OtherGuid}};
        activePlaylist = 1;
        detectAutoplaylistResult.isAutoplaylist = true;
        autoplaylistQueryReadResult = {Status::Ok, "ALL", "%path%"};
        autoplaylistFlagsResult = OtherFlag | autoplaylist_flag_sort;
    }

    bool is_managed_autoplaylist(size_t) const override { return managed; }

    bool is_builtin_autoplaylist(size_t index) const override {
        if (identityFailed) throw std::runtime_error("client unavailable");
        return MockPlaylistService::is_builtin_autoplaylist(index);
    }

    void validate_autoplaylist_query(const Config& config) const override {
        compiled.push_back(config);
        if (onCompile) onCompile();
    }

    void set_autoplaylist_flags(size_t index, uint32_t flags) override {
        EXPECT_EQ(get_playlist_guid(index), TargetGuid);
        ++setFlagsCount;
        MockPlaylistService::set_autoplaylist_flags(index, flags);
        if (onSetFlags) onSetFlags();
    }

    void remove_autoplaylist_client(size_t index) override {
        EXPECT_EQ(get_playlist_guid(index), TargetGuid);
        MockPlaylistService::remove_autoplaylist_client(index);
        playlists.at(index).isAutoplaylist = false;
        autoplaylistQueryReadResult = {};
        if (onRemove) onRemove();
    }

    void add_autoplaylist_client(size_t index, const char* expression, const char* sort, uint32_t flags) override {
        EXPECT_EQ(get_playlist_guid(index), TargetGuid);
        attempts.push_back({index, expression, sort, flags});
        MockPlaylistService::add_autoplaylist_client(index, expression, sort, flags);
        if (failuresLeft > 0) {
            --failuresLeft;
            if (onAdd) onAdd();
            throw std::runtime_error("attachment failed");
        }
        playlists.at(index).isAutoplaylist = true;
        autoplaylistQueryReadResult = {Status::Ok, expression, sort};
        autoplaylistFlagsResult = flags;
        if (onAdd) onAdd();
    }
};

class AutoplaylistQueryTest : public ::testing::Test {
protected:
    QueryService service;
    SetAutoplaylistQueryParams params;

    void SetUp() override {
        params.playlistGuid = GuidUtils::GuidToString(TargetGuid);
        params.expectedQuery = "ALL";
        params.expectedSort = "%path%";
        params.query = "artist IS Example";
    }

    json Update() { return query::Update(service, params).ToJson(); }
    json Info() const {
        return ToJson(query::AutoplaylistStateOf<api::playlist::GetAutoplaylistInfoResult>(service, 0));
    }
    json Read() const { return ToJson(query::Read(service, 0)); }

    void ExpectNoWrite() const {
        EXPECT_EQ(service.removeAutoplaylistClientCallCount, 0);
        EXPECT_EQ(service.addAutoplaylistClientCallCount, 0);
        EXPECT_EQ(service.setFlagsCount, 0);
        EXPECT_EQ(service.playlists.at(0).trackCount, 6u);
        EXPECT_EQ(service.autoplaylistFlagsResult, OtherFlag | autoplaylist_flag_sort);
    }

    void ExpectUnsupported(const char* reason) {
        const auto result = Update();
        EXPECT_EQ(result.at("code"), "NOT_SUPPORTED");
        EXPECT_EQ(result.at("details").at("reason"), reason);
        EXPECT_TRUE(service.compiled.empty());
        ExpectNoWrite();
    }

    void ExpectPreflightFailure(const char* param) {
        const auto before = Read();
        const auto result = Update();
        EXPECT_EQ(result.at("code"), "INVALID_PARAMS");
        EXPECT_EQ(result.at("details").at("param"), param);
        EXPECT_EQ(Read(), before);
        ExpectNoWrite();
    }
};

TEST_F(AutoplaylistQueryTest, BothReadersRecognizeTheBuiltinClientEvenIfDecodingFails) {
    for (const auto& result : {Info(), Read()}) {
        EXPECT_EQ(result.at("provider"), "builtin");
        EXPECT_EQ(result.at("source"), "sdk");
        EXPECT_EQ(result.at("keepSorted"), true);
    }
    EXPECT_EQ(Read().at("query"), "ALL");
    EXPECT_EQ(Read().at("sort"), "%path%");
    service.autoplaylistQueryReadResult = {Status::Unreadable, "", ""};
    EXPECT_EQ(Info().at("provider"), "builtin");
    const auto unreadable = Read();
    EXPECT_EQ(unreadable.at("provider"), "builtin");
    EXPECT_TRUE(unreadable.at("query").is_null());
    EXPECT_TRUE(unreadable.at("sort").is_null());
    EXPECT_TRUE(unreadable.contains("note"));
    const auto failed = Update();
    EXPECT_EQ(failed.at("code"), "OPERATION_FAILED");
    EXPECT_EQ(failed.at("details").at("state"), "unchanged");
    ExpectNoWrite();
}

TEST_F(AutoplaylistQueryTest, OrdinaryPlaylistHasNoProviderOrSourceAndCannotBeEdited) {
    service.detectAutoplaylistResult = {};
    for (const auto& result : {Info(), Read()}) {
        EXPECT_EQ(result.at("isAutoplaylist"), false);
        EXPECT_FALSE(result.contains("provider"));
        EXPECT_FALSE(result.contains("source"));
        EXPECT_FALSE(result.contains("keepSorted"));
    }
    ExpectUnsupported("notAutoplaylist");
}

TEST_F(AutoplaylistQueryTest, ManagedClientKeepsItsOwnConfigurationProtocol) {
    service.autoplaylistQueryReadResult = {};
    service.managed = true;
    for (const auto& result : {Info(), Read()}) {
        EXPECT_EQ(result.at("provider"), "managed");
        EXPECT_EQ(result.at("source"), "sdk");
    }
    const auto result = Read();
    EXPECT_TRUE(result.at("query").is_null());
    EXPECT_NE(result.at("note").get<std::string>().find("getAutoplaylistConfig"), std::string::npos);
    ExpectUnsupported("managedProvider");
}

TEST_F(AutoplaylistQueryTest, OtherClientsAndUnknownIdentitiesAreExternal) {
    service.autoplaylistQueryReadResult = {};
    for (const bool failed : {false, true}) {
        service.identityFailed = failed;
        for (const auto& result : {Info(), Read()}) {
            EXPECT_EQ(result.at("provider"), "external");
            EXPECT_EQ(result.at("source"), "sdk");
        }
        EXPECT_TRUE(Read().at("query").is_null());
        ExpectUnsupported("notBuiltinProvider");
    }
}

TEST_F(AutoplaylistQueryTest, AutoNamedLockKeepsDuiSourceAndPlaceholderFlag) {
    service.detectAutoplaylistResult = {true, true, "Custom Auto Lock"};
    for (const auto& result : {Info(), Read()}) {
        EXPECT_EQ(result.at("provider"), "lock");
        EXPECT_EQ(result.at("source"), "dui");
        EXPECT_EQ(result.at("lockName"), "Custom Auto Lock");
        EXPECT_EQ(result.at("keepSorted"), false);
    }
    EXPECT_EQ(service.getAutoplaylistFlagsCallCount, 0);
    ExpectUnsupported("notBuiltinProvider");
}

TEST_F(AutoplaylistQueryTest, RequiresOneExplicitTargetAndNeverFallsBackToActive) {
    params.playlist = 0;
    EXPECT_EQ(Update().at("code"), "INVALID_PARAMS");
    params.playlistGuid.reset();
    params.playlist.reset();
    EXPECT_EQ(Update().at("code"), "INVALID_PARAMS");
    params.playlist = 2;
    EXPECT_EQ(Update().at("code"), "INVALID_INDEX");
    params.playlist.reset();
    params.playlistGuid = "not a guid";
    EXPECT_EQ(Update().at("code"), "INVALID_PARAMS");
    params.playlistGuid = GuidUtils::GuidToString(GUID{});
    EXPECT_EQ(Update().at("code"), "NOT_FOUND");
    EXPECT_EQ(service.detectAutoplaylistCallCount, 0);
    ExpectNoWrite();
}

TEST(AutoplaylistQueryParams, RequiresBothExpectedStringsAndAllowsAnEmptyExpectedSort) {
    const json valid{{"playlist", 0}, {"expectedQuery", "ALL"}, {"expectedSort", ""}, {"keepSorted", false}};
    SetAutoplaylistQueryParams p;
    std::string error;
    ASSERT_TRUE(FromJson(valid, p, error)) << error;
    EXPECT_EQ(p.keepSorted, false);
    for (const auto* key : {"expectedQuery", "expectedSort"}) {
        auto invalid = valid;
        invalid.erase(key);
        EXPECT_FALSE(FromJson(invalid, p, error));
        invalid[key] = 1;
        EXPECT_FALSE(FromJson(invalid, p, error));
    }
}

TEST_F(AutoplaylistQueryTest, ComparesEachExpectedTextBeforePreflightOrNoOp) {
    params.query = "ALL";
    for (const bool staleQuery : {true, false}) {
        params.expectedQuery = staleQuery ? "ALL " : "ALL";
        params.expectedSort = staleQuery ? "%path%" : "%PATH%";
        const auto failed = Update();
        EXPECT_EQ(failed.at("code"), "STALE_TARGET");
        EXPECT_EQ(failed.at("details").at("current"),
            (json{{"query", "ALL"}, {"sort", "%path%"}, {"keepSorted", true}}));
    }
    EXPECT_TRUE(service.compiled.empty());
    ExpectNoWrite();
}

TEST_F(AutoplaylistQueryTest, IdenticalRulesReturnTheSnapshotWithoutCompilingOrWriting) {
    params.query = "ALL";
    params.sort = "%path%";
    params.keepSorted = true;
    EXPECT_EQ(Update(), (json{{"playlist", 0}, {"playlistGuid", *params.playlistGuid}, {"success", true},
        {"query", "ALL"}, {"sort", "%path%"}, {"keepSorted", true}}));
    EXPECT_TRUE(service.compiled.empty());
    ExpectNoWrite();
}

TEST_F(AutoplaylistQueryTest, RejectsEmptyPatchBlankQueryNulAndTooManyBytes) {
    params.query.reset();
    ExpectPreflightFailure("query,sort,keepSorted");
    for (const auto& text : {std::string(""), std::string(" \t\n"), std::string("x\0y", 3),
                             std::string(65535, 'a') + "\xc3\xa9"}) {
        params.query = text;
        ExpectPreflightFailure("query");
    }
    params.query.reset();
    for (const auto& text : {std::string("\0", 1), std::string(65537, 'a')}) {
        params.sort = text;
        ExpectPreflightFailure("sort");
    }
    EXPECT_TRUE(service.compiled.empty());
}

TEST_F(AutoplaylistQueryTest, QueryCompilerRefusalLeavesRulesFlagsAndItemsIntact) {
    params.query = "NOT ALL";
    params.keepSorted = false;
    service.onCompile = [] { throw ValidationError("query", "invalid filter"); };
    ExpectPreflightFailure("query");
    ASSERT_EQ(service.compiled.size(), 1u);
    EXPECT_EQ(service.compiled.front(), (Config{"NOT ALL", "%path%", false}));
}

TEST_F(AutoplaylistQueryTest, SortCompilerRefusalLeavesRulesFlagsAndItemsIntact) {
    params.query.reset();
    params.sort = "$bad(";
    service.onCompile = [] { throw ValidationError("sort", "invalid pattern"); };
    ExpectPreflightFailure("sort");
    ASSERT_EQ(service.compiled.size(), 1u);
    EXPECT_EQ(service.compiled.front(), (Config{"ALL", "$bad(", true}));
}

TEST_F(AutoplaylistQueryTest, ExplicitQueryOrderingConflictsWithRetainedSort) {
    params.query = "ALL SORT DESCENDING BY %path%";
    service.onCompile = [] { throw ValidationError("sort", "conflicting sort"); };
    ExpectPreflightFailure("sort");
    ASSERT_EQ(service.compiled.size(), 1u);
    EXPECT_EQ(service.compiled.front(), (Config{*params.query, "%path%", true}));
}

TEST_F(AutoplaylistQueryTest, FlagOnlyUpdateCompilesAndPreservesUnrelatedBitsWithoutReplacing) {
    params.query.reset();
    params.keepSorted = false;
    const auto result = Update();
    EXPECT_EQ(result.at("keepSorted"), false);
    EXPECT_EQ(result.at("query"), "ALL");
    EXPECT_EQ(result.at("sort"), "%path%");
    EXPECT_EQ(service.compiled.size(), 1u);
    EXPECT_EQ(service.autoplaylistFlagsResult, OtherFlag);
    params.keepSorted = true;
    EXPECT_EQ(Update().at("keepSorted"), true);
    EXPECT_EQ(service.autoplaylistFlagsResult, OtherFlag | autoplaylist_flag_sort);
    EXPECT_EQ(service.setFlagsCount, 2);
    EXPECT_EQ(service.removeAutoplaylistClientCallCount, 0);
    EXPECT_EQ(service.addAutoplaylistClientCallCount, 0);
}

TEST_F(AutoplaylistQueryTest, FlagOnlyUpdateChecksTheRetainedQueryAndSortBeforeChangingFlags) {
    params.query.reset();
    params.keepSorted = false;
    service.onCompile = [] { throw ValidationError("sort", "conflicting sort"); };
    ExpectPreflightFailure("sort");
    ASSERT_EQ(service.compiled.size(), 1u);
    EXPECT_EQ(service.compiled.front(), (Config{"ALL", "%path%", false}));
}

TEST_F(AutoplaylistQueryTest, ProviderChangeDuringPreflightCannotDetachTheNewClient) {
    service.onCompile = [&] { service.autoplaylistQueryReadResult = {}; };
    EXPECT_EQ(Update().at("code"), "OPERATION_FAILED");
    ExpectNoWrite();
}

TEST_F(AutoplaylistQueryTest, IndexTargetClearsSortAndPreservesFlagBits) {
    params.playlist = 0;
    params.playlistGuid.reset();
    params.query.reset();
    params.sort = "";
    const auto result = Update();
    ASSERT_EQ(result.at("success"), true);
    EXPECT_EQ(result.at("playlistGuid"), GuidUtils::GuidToString(TargetGuid));
    EXPECT_EQ(result.at("sort"), "");
    EXPECT_EQ(result.at("query"), "ALL");
    EXPECT_EQ(service.removeAutoplaylistClientCallCount, 1);
    EXPECT_EQ(service.addAutoplaylistClientCallCount, 1);
    EXPECT_EQ(service.lastAddAutoFlags, OtherFlag | autoplaylist_flag_sort);
    EXPECT_EQ(service.setFlagsCount, 0);
}

TEST_F(AutoplaylistQueryTest, ReadsTheHostsActualRulesAndFlagsAfterWriting) {
    service.onAdd = [&] {
        service.autoplaylistQueryReadResult = {Status::Ok, "host query", "host sort"};
        service.autoplaylistFlagsResult = OtherFlag;
    };
    const auto result = Update();
    EXPECT_EQ(result.at("query"), "host query");
    EXPECT_EQ(result.at("sort"), "host sort");
    EXPECT_EQ(result.at("keepSorted"), false);
}

TEST_F(AutoplaylistQueryTest, FailedAttachmentRestoresOriginalTextAndAllFlagsOnce) {
    service.failuresLeft = 1;
    params.keepSorted = false;
    params.sort = "";
    const auto before = Read();
    const auto failed = Update();
    EXPECT_EQ(failed.at("code"), "OPERATION_FAILED");
    EXPECT_EQ(failed.at("details").at("state"), "unchanged");
    EXPECT_EQ(Read(), before);
    ASSERT_EQ(service.attempts.size(), 2u);
    EXPECT_EQ(service.attempts[0].flags, OtherFlag);
    EXPECT_EQ(service.attempts[1].flags, OtherFlag | autoplaylist_flag_sort);
    EXPECT_EQ(service.attempts[1].query, "ALL");
    EXPECT_EQ(service.attempts[1].sort, "%path%");
    EXPECT_EQ(service.removeAutoplaylistClientCallCount, 1);
}

TEST_F(AutoplaylistQueryTest, FailedRollbackReportsUnknownStateAndLeavesTracksAlone) {
    service.failuresLeft = 2;
    const auto failed = Update();
    EXPECT_EQ(failed.at("code"), "OPERATION_FAILED");
    EXPECT_EQ(failed.at("details").at("state"), "unknown");
    EXPECT_EQ(failed.at("details").at("reason"), "rollbackFailed");
    EXPECT_EQ(service.attempts.size(), 2u);
    EXPECT_FALSE(service.playlists[0].isAutoplaylist);
    EXPECT_EQ(service.playlists[0].trackCount, 6u);
}

TEST_F(AutoplaylistQueryTest, DetachmentCallbackMovesTargetAndNewRulesFollowItsGuid) {
    service.onRemove = [&] { std::swap(service.playlists[0], service.playlists[1]); };
    const auto result = Update();
    EXPECT_EQ(result.at("playlist"), 1);
    EXPECT_EQ(result.at("playlistGuid"), *params.playlistGuid);
    EXPECT_EQ(service.lastAddAutoPlaylist, 1u);
    EXPECT_FALSE(service.playlists[0].isAutoplaylist);
}

TEST_F(AutoplaylistQueryTest, DetachmentCallbackDeletesTargetAndNewOccupantIsUntouched) {
    service.onRemove = [&] { service.playlists.erase(service.playlists.begin()); };
    EXPECT_EQ(Update().at("code"), "OPERATION_FAILED");
    EXPECT_TRUE(service.attempts.empty());
    EXPECT_EQ(service.playlists[0].guid, OtherGuid);
    EXPECT_FALSE(service.playlists[0].isAutoplaylist);
}

TEST_F(AutoplaylistQueryTest, DetachmentCallbackCanGiveTheSamePlaylistToAnotherClient) {
    service.onRemove = [&] { service.playlists[0].isAutoplaylist = true; };
    const auto failed = Update();
    EXPECT_EQ(failed.at("code"), "OPERATION_FAILED");
    EXPECT_EQ(failed.at("details").at("state"), "unknown");
    EXPECT_TRUE(service.attempts.empty());
    EXPECT_EQ(service.removeAutoplaylistClientCallCount, 1);
    EXPECT_TRUE(service.playlists[0].isAutoplaylist);
}

TEST_F(AutoplaylistQueryTest, AFailedRestoreReadbackCannotReportUnchanged) {
    service.failuresLeft = 1;
    service.onAdd = [&] {
        if (service.attempts.size() == 2) service.autoplaylistFlagsResult = OtherFlag;
    };
    const auto failed = Update();
    EXPECT_EQ(failed.at("code"), "OPERATION_FAILED");
    EXPECT_EQ(failed.at("details").at("state"), "unknown");
    EXPECT_EQ(failed.at("details").at("reason"), "rollbackFailed");
    EXPECT_EQ(service.attempts.size(), 2u);
}

TEST_F(AutoplaylistQueryTest, AttachmentFailureAfterReorderRestoresOnlyTheOriginalGuid) {
    service.failuresLeft = 1;
    service.onAdd = [&] {
        if (service.attempts.size() == 1) std::swap(service.playlists[0], service.playlists[1]);
    };
    const auto failed = Update();
    EXPECT_EQ(failed.at("details").at("state"), "unchanged");
    ASSERT_EQ(service.attempts.size(), 2u);
    EXPECT_EQ(service.attempts[0].index, 0u);
    EXPECT_EQ(service.attempts[1].index, 1u);
    EXPECT_FALSE(service.playlists[0].isAutoplaylist);
}

TEST_F(AutoplaylistQueryTest, DeletedTargetPreventsRollbackToAnUnrelatedList) {
    service.failuresLeft = 1;
    service.onAdd = [&] { service.playlists.erase(service.playlists.begin()); };
    const auto failed = Update();
    EXPECT_EQ(failed.at("code"), "OPERATION_FAILED");
    EXPECT_EQ(failed.at("details").at("reason"), "rollbackFailed");
    EXPECT_EQ(service.attempts.size(), 1u);
    EXPECT_FALSE(service.playlists[0].isAutoplaylist);
}

TEST_F(AutoplaylistQueryTest, FlagCallbackCannotRedirectReadbackAfterDeletion) {
    params.query.reset();
    params.keepSorted = false;
    service.onSetFlags = [&] { service.playlists.erase(service.playlists.begin()); };
    EXPECT_EQ(Update().at("code"), "OPERATION_FAILED");
    EXPECT_TRUE(service.attempts.empty());
    EXPECT_EQ(service.setFlagsCount, 1);
}

}  // namespace
