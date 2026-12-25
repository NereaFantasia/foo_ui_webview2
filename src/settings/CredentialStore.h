#pragma once
// 凭据表在 foobar2000 配置中的存储项，与 config.* 的存储分开，不随导出带走。只在主线程调用

#include "core/CredentialVault.h"

#include <string>

namespace credential_store {

credential_vault::Vault Load();
void Save(const credential_vault::Vault& vault);
// 删除或重命名模板后调用：之后装进同名目录的主题不能读到这些凭据
void RemoveTemplate(const std::string& templateName);

}  // namespace credential_store
