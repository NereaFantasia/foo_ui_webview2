#pragma once
// 本机端点授权：页面经 http.requestLocalAccess 申请、用户允许后保存，按页面作用域（ResolveCallerScope）
// 隔离。http.fetch 只为已授权的来源放行回环地址。只在主线程调用

#include <string>
#include <vector>

namespace local_access {

struct Grant {
    std::string scope;
    std::string origin;
};

// 来源都是 http_fetch::LoopbackOrigin 规范化后的形式
std::vector<std::string> AllowedOrigins(const std::string& scope);
void Allow(const std::string& scope, const std::string& origin);
void Revoke(const std::string& scope, const std::string& origin);
// 删除或重命名模板后调用：之后装进同名目录的主题不能沿用这些授权
void RevokeTemplate(const std::string& templateName);
// 按作用域、再按来源排序
std::vector<Grant> All();

// 作用域在对话框与首选项里的名字，例如“模板“foo””或“来自 http://localhost:5173 的页面”
std::wstring ScopeDisplayName(const std::string& scope);

}  // namespace local_access
