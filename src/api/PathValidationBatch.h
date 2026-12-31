#pragma once

#include "api/SkippedPathFilter.h"
#include <optional>
#include <utility>

namespace api {

struct PathValidationBatch {
    struct Failure {
        std::string message;
        bool shapeError = false;
    };
    std::optional<Failure> error;
    std::vector<SkippedEntries> skipped;
    std::size_t skippedCount = 0;
};

// 只有缺键和 null 表示未传路径。空数组或形状错误的值仍按有路径的调用校验
template <class Specs>
bool HasPathArguments(const nlohmann::json& params, const Specs& specs) {
    for (const auto& spec : specs) {
        const auto it = params.find(spec.paramKey);
        if (it != params.end() && !it->is_null()) return true;
    }
    return false;
}

// 只为队列选择通道收集字符串。参数形状和授权仍由 CheckPathSpecs 按声明顺序检查
template <class Specs>
std::vector<std::string> PathArgumentValues(const nlohmann::json& params, const Specs& specs) {
    std::vector<std::string> paths;
    for (const auto& spec : specs) {
        const auto it = params.find(spec.paramKey);
        if (it == params.end()) continue;
        const auto append = [&](const nlohmann::json& value) {
            if (value.is_string() && (spec.nestedKey.empty() || spec.stringElements)) {
                paths.push_back(value.get<std::string>());
            } else if (!spec.nestedKey.empty() && value.is_object()) {
                const auto member = value.find(spec.nestedKey);
                if (member != value.end() && member->is_string()) paths.push_back(member->get<std::string>());
            }
        };
        if (spec.isArray) {
            if (it->is_array()) {
                paths.reserve(paths.size() + it->size());
                for (const auto& item : *it) append(item);
            }
        } else {
            append(*it);
        }
    }
    return paths;
}

// The validator runs before dispatch. Both synchronous and deferred calls use
// this aggregation, including removal of every entry rejected by skipInvalid.
template <class Specs, class Validator>
PathValidationBatch CheckPathSpecs(const nlohmann::json& params, const Specs& specs, Validator validate) {
    PathValidationBatch checked;
    for (const auto& spec : specs) {
        auto verdict = validate(params, spec);
        if (!verdict.success) {
            checked.error = PathValidationBatch::Failure{verdict.errorMsg, verdict.shapeError};
            return checked;
        }
        if (!verdict.skippedIndices.empty()) {
            checked.skippedCount += verdict.skippedIndices.size();
            checked.skipped.push_back({spec.paramKey, std::move(verdict.skippedIndices)});
        }
    }
    return checked;
}

inline void AddSkippedPathCount(nlohmann::json& result, std::size_t count) {
    if (count > 0 && result.is_object() && result.value("success", false)) result["skippedPaths"] = count;
}

}  // namespace api
