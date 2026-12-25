#include "pch.h"
#include "settings/CredentialStore.h"

namespace credential_store {
namespace {

// {C1083274-7ED6-40D2-A6D6-532E8C27E6B8}
constexpr GUID guid_cfg_credentials = {0xc1083274, 0x7ed6, 0x40d2, {0xa6, 0xd6, 0x53, 0x2e, 0x8c, 0x27, 0xe6, 0xb8}};

cfg_var_modern::cfg_string g_cfg_credentials(guid_cfg_credentials, "{}");

}  // namespace

credential_vault::Vault Load() {
    pfc::string8 text;
    g_cfg_credentials.get(text);
    return credential_vault::Vault(text.c_str());
}

void Save(const credential_vault::Vault& vault) {
    g_cfg_credentials.set(vault.Serialize().c_str());
}

void RemoveTemplate(const std::string& templateName) {
    credential_vault::Vault vault = Load();
    if (vault.RemoveScope("template:" + templateName)) Save(vault);
}

}  // namespace credential_store
