#pragma once

// ============================================
// ConsoleLog.h - the component's own lines in the foobar2000 console
//
// Every line the component writes for itself goes through write(). With
// "Write routine messages to the console" (Advanced -> Tools -> WebView2 UI)
// turned off, only lines that report a problem are written. console::error /
// console::warning and what a page writes with fb.console.* are never filtered.
// ============================================

#include <foobar2000/SDK/foobar2000.h>
#include <string_view>
#include <utility>

namespace console_log {

// True when the line reports a problem.
bool IsProblem(std::string_view line);

void write(const char* line);

template <typename... Args>
void print(Args&&... args) { write(pfc::format(std::forward<Args>(args)...).c_str()); }

inline void info(const char* line) { write(line); }

template <typename... Args>
void printf(const char* format, Args... args) {
    pfc::string8 line;
    uPrintf(line, format, args...);
    write(line.c_str());
}

class formatter : public pfc::string_formatter {
public:
    ~formatter() { if (!is_empty()) write(get_ptr()); }
};

} // namespace console_log

// The SDK's logging macros, routed through the filter.
#undef FB2K_console_print
#define FB2K_console_print(...) ::console_log::print(__VA_ARGS__)
#undef FB2K_console_formatter
#define FB2K_console_formatter() ::console_log::formatter()._formatter()
