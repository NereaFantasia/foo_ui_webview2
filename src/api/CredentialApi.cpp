#include "pch.h"
#include "api/CredentialApi.h"

#include "api/CallerContext.h"
#include "api/ErrorEnvelope.h"
#include "api/TypedApi.h"
#include "api/WebviewApi.h"
#include "api/generated/CredentialSchema.h"
#include "core/CredentialVault.h"
#include "settings/CredentialStore.h"
#include "settings/LocalAccessConfig.h"
#include "ui/MessageDialog.h"
#include "utils/HostTime.h"
#include "utils/I18n.h"

#include <set>

// 错误信息会进日志，只写字段名与限制，不写字段值
namespace {

namespace cr = api::credential;
namespace cv = credential_vault;

constexpr const char* kNoScope = "This page cannot use credentials";

std::wstring Wide(const std::string& text) {
    return pfc::stringcvt::string_wide_from_utf8(text.c_str()).get_ptr();
}

std::string Utf8(const std::wstring& text) {
    return pfc::stringcvt::string_utf8_from_wide(text.c_str()).get_ptr();
}

std::int64_t Now() {
    return static_cast<std::int64_t>(host_time::NowUnixMs());
}

std::optional<api::Failure> StoreFields(const std::string& scope, const std::string& name, const cv::Fields& fields) {
    cv::Vault vault = credential_store::Load();
    switch (vault.Store(scope, name, fields, Now())) {
    case cv::Vault::StoreResult::TooMany:
        return api::Fail("64 credentials are already saved for this page", ApiErrorCode::RESOURCE_LIMIT);
    case cv::Vault::StoreResult::EncryptFailed:
        return api::Fail("The credential could not be encrypted", ApiErrorCode::OPERATION_FAILED);
    case cv::Vault::StoreResult::Stored:
        break;
    }
    credential_store::Save(vault);
    return std::nullopt;
}

// 对话框文字由宿主写定，页面只提供凭据用途与各输入框的标签
std::vector<std::wstring> AskForFields(HWND owner, const std::string& scope, const cr::CreateParams& p,
                                       bool replacing, bool& saved) {
    message_dialog::Options dialog;
    dialog.owner = owner;
    dialog.instruction = TR("Save “", "保存“") + Wide(p.label) + TR("” for the ", "”，供") +
                         local_access::ScopeDisplayName(scope) + TR("", "使用");
    dialog.content = TR("Once saved, it can read what you enter here and send it anywhere. Only fill this in for a "
                        "theme you trust, and do not enter your Windows sign-in password here.",
                        "保存后，它能读取这里填写的内容，并能把内容发送到任何地方。请只为信任的主题填写，"
                        "不要在这里输入 Windows 登录密码。");
    if (replacing) {
        dialog.content += TR("\n\nThis replaces the credential already saved under this name.",
                             "\n\n已保存的同名凭据会被替换。");
    }
    for (const cr::CredentialField& field : p.fields) dialog.inputs.push_back({Wide(field.label), field.masked});
    dialog.buttons = {{IDOK, TR("Save", "保存")}, {IDCANCEL, TR("Cancel", "取消")}};
    dialog.defaultButton = IDOK;
    std::vector<std::wstring> values;
    saved = message_dialog::Show(dialog, &values) == IDOK && values.size() == p.fields.size();
    return values;
}

api::Result<cr::CreateResult> CredentialCreate(const cr::CreateParams& p, const CallerContext& caller) {
    if (auto error = cv::CheckName(p.name)) return api::Fail(*error, ApiErrorCode::INVALID_PARAMS);
    if (Wide(p.label).size() > cv::kMaxNameChars) {
        return api::Fail("label is longer than 64 characters", ApiErrorCode::INVALID_PARAMS);
    }
    if (p.fields.size() > cv::kMaxFields) {
        return api::Fail("fields has more than 16 entries", ApiErrorCode::INVALID_PARAMS);
    }
    std::set<std::string> keys;
    for (const cr::CredentialField& field : p.fields) {
        if (auto error = cv::CheckName(field.key)) {
            return api::Fail("a field key: " + *error, ApiErrorCode::INVALID_PARAMS);
        }
        if (!keys.insert(field.key).second) {
            return api::Fail("field key \"" + field.key + "\" appears more than once", ApiErrorCode::INVALID_PARAMS);
        }
        if (Wide(field.label).size() > cv::kMaxNameChars) {
            return api::Fail("a field label is longer than 64 characters", ApiErrorCode::INVALID_PARAMS);
        }
    }
    const std::optional<std::string> scope = ResolveCallerScope(caller);
    if (!scope) return api::Fail(kNoScope, ApiErrorCode::PERMISSION_DENIED);

    const cv::Vault before = credential_store::Load();
    const bool replacing = before.Contains(*scope, p.name);
    if (!replacing && before.List(*scope).size() >= cv::kMaxCredentialsPerScope) {
        return api::Fail("64 credentials are already saved for this page", ApiErrorCode::RESOURCE_LIMIT);
    }

    // 对话框打开期间消息循环照常运行，同一页面或其他页面可能再次调用
    static bool s_asking = false;
    if (s_asking) return api::Fail("Another credential dialog is open", ApiErrorCode::OPERATION_FAILED);
    struct AskingScope {
        AskingScope() { s_asking = true; }
        ~AskingScope() { s_asking = false; }
    } asking;
    const HWND owner = caller.callerHwnd && IsWindow(caller.callerHwnd) ? GetAncestor(caller.callerHwnd, GA_ROOT)
                                                                        : core_api::get_main_window();
    bool saved = false;
    std::vector<std::wstring> values = AskForFields(owner, *scope, p, replacing, saved);
    cr::CreateResult result;
    if (saved) {
        cv::Fields fields;
        for (size_t i = 0; i < p.fields.size(); ++i) fields[p.fields[i].key] = Utf8(values[i]);
        for (std::wstring& value : values) SecureZeroMemory(value.data(), value.size() * sizeof(wchar_t));
        if (auto error = cv::CheckFields(fields)) return api::Fail(*error, ApiErrorCode::INVALID_PARAMS);
        if (std::optional<api::Failure> failure = StoreFields(*scope, p.name, fields)) return std::move(*failure);
        result.saved = true;
    }
    return result;
}

api::Result<void> CredentialStore(const cr::StoreParams& p, const CallerContext& caller) {
    if (auto error = cv::CheckName(p.name)) return api::Fail(*error, ApiErrorCode::INVALID_PARAMS);
    if (auto error = cv::CheckFields(p.fields)) return api::Fail(*error, ApiErrorCode::INVALID_PARAMS);
    const std::optional<std::string> scope = ResolveCallerScope(caller);
    if (!scope) return api::Fail(kNoScope, ApiErrorCode::PERMISSION_DENIED);
    if (std::optional<api::Failure> failure = StoreFields(*scope, p.name, p.fields)) return std::move(*failure);
    return api::Ok();
}

api::Result<cr::GetResult> CredentialGet(const cr::GetParams& p, const CallerContext& caller) {
    const std::optional<std::string> scope = ResolveCallerScope(caller);
    if (!scope) return api::Fail(kNoScope, ApiErrorCode::PERMISSION_DENIED);
    cr::GetResult result;
    if (std::optional<cv::Credential> credential = credential_store::Load().Get(*scope, p.name)) {
        result.found = true;
        result.fields = std::move(credential->fields);
        result.updatedAt = credential->updatedAt;
    }
    return result;
}

api::Result<cr::ListResult> CredentialList(const cr::ListParams&, const CallerContext& caller) {
    const std::optional<std::string> scope = ResolveCallerScope(caller);
    if (!scope) return api::Fail(kNoScope, ApiErrorCode::PERMISSION_DENIED);
    cr::ListResult result;
    for (const cv::Entry& entry : credential_store::Load().List(*scope)) {
        result.credentials.push_back({entry.name, entry.updatedAt});
    }
    return result;
}

api::Result<void> CredentialRemove(const cr::RemoveParams& p, const CallerContext& caller) {
    const std::optional<std::string> scope = ResolveCallerScope(caller);
    if (!scope) return api::Fail(kNoScope, ApiErrorCode::PERMISSION_DENIED);
    cv::Vault vault = credential_store::Load();
    if (vault.Remove(*scope, p.name)) credential_store::Save(vault);
    return api::Ok();
}

}  // namespace

void RegisterCredentialApi() {
    api::RegisterApi("credential.create", CredentialCreate);
    api::RegisterApi("credential.store", CredentialStore);
    api::RegisterApi("credential.get", CredentialGet);
    api::RegisterApi("credential.list", CredentialList);
    api::RegisterApi("credential.remove", CredentialRemove);
}
