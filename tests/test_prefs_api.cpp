#include "pch.h"
#include "compat/fb2k_types.h"
#include "api/PrefsAccess.h"

namespace {

using prefs_store::Section;
namespace pf = api::prefs;
namespace overview = prefs_fields::overview;
namespace window = prefs_fields::window;
namespace performance = prefs_fields::performance;

TEST(PreferencesWire, NamesMatchStoredIndices) {
    const std::array backdrops{"none", "mica", "mica-alt", "acrylic", "tabbed"};
    const std::array languages{"auto", "en", "zh"};
    for (int i = 0; i < overview::kBackdropCount; ++i) {
        EXPECT_EQ(prefs_wire::BackdropName(i), backdrops.at(i));
        EXPECT_EQ(prefs_wire::BackdropIndex(backdrops.at(i)), i);
    }
    for (int i = 0; i < overview::kLanguageCount; ++i) {
        EXPECT_EQ(prefs_wire::LanguageName(i), languages.at(i));
        EXPECT_EQ(prefs_wire::LanguageIndex(languages.at(i)), i);
    }
    EXPECT_FALSE(prefs_wire::BackdropIndex("micaAlt"));
    EXPECT_FALSE(prefs_wire::LanguageIndex("en-US"));
    EXPECT_EQ(prefs_wire::BackdropName(-1), "mica");
    EXPECT_EQ(prefs_wire::LanguageName(3), "auto");
}

class PrefsApi : public testing::Test {
protected:
    const prefs_draft::FieldTable overviewFields = overview::Table([](const std::string&) { return false; });
    const prefs_draft::FieldTable windowFields = window::Table();
    const prefs_draft::FieldTable performanceFields = performance::Table();
    const prefs_draft::Snapshot initialOverview = prefs_draft::Defaults(overviewFields);
    const prefs_draft::Snapshot initialWindow = prefs_draft::Defaults(windowFields);
    const prefs_draft::Snapshot initialPerformance = prefs_draft::Defaults(performanceFields);
    prefs_access::Pages pages{
        {Section::Overview, overviewFields, initialOverview, initialOverview},
        {Section::Window, windowFields, initialWindow, initialWindow},
        {Section::Performance, performanceFields, initialPerformance, initialPerformance},
    };
    std::vector<json> events;
    std::vector<std::string> writes;
    std::vector<std::string> refreshed;
    std::string failAt;

    const std::string& Key(Section section, size_t field) {
        for (const auto* page : pages.All()) {
            if (page->section == section) return page->fields.at(field).key;
        }
        throw std::out_of_range("unexpected section");
    }

    json Save(const json& request) {
        pf::SetParams params;
        std::string error;
        if (!pf::FromJson(request, params, error)) {
            return ApiEnvelope::MakeError(error, ApiErrorCode::INVALID_PARAMS);
        }
        const auto write = [&](Section section, size_t field, const prefs_draft::Snapshot&) {
            writes.push_back(Key(section, field));
            return writes.back() != failAt;
        };
        const auto refresh = [&](Section section, std::span<const size_t> written) {
            for (const auto field : written) refreshed.push_back(Key(section, field));
        };
        return prefs_access::Set(pages, params, write, refresh, [&](const pf::ChangedPayload& event) {
            events.push_back(pf::ToJson(event));
        }).ToJson();
    }
};

TEST_F(PrefsApi, ValidatesOnlySuppliedKeysEvenWithMissingTemplate) {
    pages.overview.saved.SetString(overview::Template, "removed");
    ASSERT_FALSE(prefs_draft::Validate(overviewFields, pages.overview.saved).ok());
    const auto result = Save({{"backdrop", "mica-alt"}, {"zoomPercent", 125}});
    EXPECT_EQ(result.at("success"), true);
    EXPECT_EQ(pages.overview.saved.GetString(overview::Template), "removed");
    EXPECT_EQ(pages.overview.saved.GetInt(overview::Backdrop), 2);
    EXPECT_EQ(pages.performance.saved.GetInt(performance::ZoomPercent), 125);
}

TEST_F(PrefsApi, RejectsWholeRequestBeforeFirstWrite) {
    for (const auto& invalid : std::vector<json>{
             {{"zoomPercent", 101}}, {{"zoomPercent", 4294967396LL}}, {{"zoomPercent", 100.5}},
             {{"backdrop", "micaAlt"}}, {{"language", "fr"}}, {{"preheat", 0}},
             {{"devTools", true}}, {{"cdpRemote", true}}, {{"cdpPort", 9001}},
             {{"localNetwork", true}}, {{"insecureHttp", true}}, {{"insecureTls", true}},
             {{"template", "example"}}, {{"useDevServer", true}}, {{"devServerUrl", "http://localhost"}},
             {{"windowId", "main"}}, {{"changes", json::object()}}}) {
        auto request = invalid;
        request["closeToTray"] = true;
        EXPECT_EQ(Save(request).at("code"), "INVALID_PARAMS") << request.dump();
    }
    EXPECT_TRUE(writes.empty());
    EXPECT_TRUE(refreshed.empty());
    EXPECT_TRUE(events.empty());
}

TEST_F(PrefsApi, NoChangeSkipsWritesRefreshAndNotificationButKeepsRestartHint) {
    pages.window.saved.SetBool(window::BackgroundMode, true);
    const auto result = Save({{"backgroundMode", true}, {"backdrop", "mica"}, {"zoomPercent", 100}});
    EXPECT_EQ(result.at("changed"), json::array());
    EXPECT_EQ(result.at("restartRequired"), json::array({"backgroundMode"}));
    EXPECT_TRUE(writes.empty());
    EXPECT_TRUE(refreshed.empty());
    EXPECT_TRUE(events.empty());
}

TEST_F(PrefsApi, MergesThreePagesAndExcludesUnchangedKeys) {
    const json changes{{"language", "zh"}, {"taskbarButtons", false}, {"restoreVisibility", false},
                       {"relayWin", false}, {"relayMedia", true}, {"zoomPercent", 150}};
    auto request = changes;
    request["preheat"] = true;
    const auto result = Save(request);
    const json expected = {"language", "restoreVisibility", "taskbarButtons", "relayWin", "relayMedia", "zoomPercent"};
    EXPECT_EQ(json(writes), expected);
    EXPECT_EQ(json(refreshed), expected);
    EXPECT_EQ(result.at("changed"), expected);
    EXPECT_EQ(result.at("restartRequired"), json::array({"language", "taskbarButtons"}));
    ASSERT_EQ(events.size(), 1u);
    EXPECT_EQ(events.front().at("changes"), changes);
    EXPECT_EQ(events.front().at("restartRequired"), result.at("restartRequired"));
}

TEST_F(PrefsApi, PartialFailureReportsAndPublishesOnlyVerifiedWrites) {
    failAt = "preheat";
    const auto result = Save({{"language", "en"}, {"closeToTray", true}, {"preheat", false}, {"zoomPercent", 125}});
    EXPECT_EQ(result.at("code"), "OPERATION_FAILED");
    EXPECT_EQ(result.at("details").at("key"), "preheat");
    EXPECT_EQ(result.at("details").at("written"), json::array({"language", "closeToTray"}));
    EXPECT_EQ(json(refreshed), result.at("details").at("written"));
    ASSERT_EQ(events.size(), 1u);
    EXPECT_EQ(events.front().at("changes"), (json{{"language", "en"}, {"closeToTray", true}}));
    EXPECT_EQ(events.front().at("restartRequired"), json::array({"language"}));
    EXPECT_EQ(pages.performance.saved, initialPerformance);
}

TEST_F(PrefsApi, AFailedFirstWriteDoesNotRepeatAnEarlierEvent) {
    ASSERT_EQ(Save({{"relayCtrl", false}}).at("success"), true);
    ASSERT_EQ(events.size(), 1u);
    failAt = "backdrop";
    const auto result = Save({{"backdrop", "tabbed"}, {"zoomPercent", 125}});
    EXPECT_EQ(result.at("code"), "OPERATION_FAILED");
    EXPECT_TRUE(result.at("details").at("written").empty());
    EXPECT_EQ(events.size(), 1u);
    EXPECT_EQ(refreshed, (std::vector<std::string>{"relayCtrl"}));
}

TEST_F(PrefsApi, PublishesOnlyPublicFieldsFromANativeApply) {
    pages.overview.saved.SetString(overview::Template, "other");
    pages.overview.saved.SetInt(overview::Backdrop, 3);
    pages.overview.written = {overview::Template, overview::Backdrop};
    pages.window.saved.SetBool(window::TaskbarButtons, false);
    pages.window.written = {window::TaskbarButtons};
    pages.performance.saved.SetInt(performance::ZoomPercent, 150);
    pages.performance.written = {performance::ZoomPercent};

    prefs_access::Publish(pages, [&](const auto& event) { events.push_back(pf::ToJson(event)); });
    ASSERT_EQ(events.size(), 1u);
    EXPECT_EQ(events.front().at("changes"), (json{{"backdrop", "acrylic"}, {"taskbarButtons", false}, {"zoomPercent", 150}}));
    EXPECT_EQ(events.front().at("restartRequired"), json::array({"taskbarButtons"}));
}

TEST_F(PrefsApi, TemplateOnlyDoesNotPublish) {
    pages.overview.written = {overview::Template};
    const auto result = prefs_access::Publish(pages, [&](const auto& event) { events.push_back(pf::ToJson(event)); });
    EXPECT_TRUE(result.changed.empty());
    EXPECT_TRUE(events.empty());
}

TEST_F(PrefsApi, RestartHintsTrackAllSavedValuesAndDisappearOnRevert) {
    pages.overview.saved.SetInt(overview::Language, 2);
    pages.window.saved.SetBool(window::BackgroundMode, true);
    pages.window.saved.SetBool(window::TaskbarButtons, false);
    pages.performance.saved.SetBool(performance::Preheat, false);
    const auto before = prefs_access::Get(pages);
    EXPECT_EQ(before.restartRequired, (std::vector<std::string>{"language", "backgroundMode", "taskbarButtons", "preheat"}));
    EXPECT_EQ(pf::ToJson(before.values).size(), 18u);
    const auto result = Save({{"language", "auto"}, {"backgroundMode", false}, {"taskbarButtons", true}, {"preheat", true}});
    EXPECT_TRUE(result.at("restartRequired").empty());
    ASSERT_EQ(events.size(), 1u);
    EXPECT_TRUE(events.front().at("restartRequired").empty());
}

}  // namespace
