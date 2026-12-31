#include "pch.h"
#include "settings/SecurityConfig.h"

#include <algorithm>
#include <array>

namespace console_log {

bool IsProblem(std::string_view line) {
    static constexpr std::array<std::string_view, 19> words{
        "fail", "error", "exception", "invalid", "cannot", "could not", "unable", "warn", "reject", "refus",
        "denied", "crash", "timed out", "timeout", "unavailable", "not available", "missing", "not found", "deprecated"};
    // ASCII only: a byte of a UTF-8 path is never lowered.
    const auto same = [](char a, char b) { return (a >= 'A' && a <= 'Z' ? static_cast<char>(a + ('a' - 'A')) : a) == b; };
    return std::any_of(words.begin(), words.end(), [&](std::string_view word) {
        return std::search(line.begin(), line.end(), word.begin(), word.end(), same) != line.end();
    });
}

void write(const char* line) {
    if (line == nullptr) return;
    if (!security_config::AreRoutineMessagesEnabled() && !IsProblem(line)) return;
    ::console::print(line);
}

} // namespace console_log
