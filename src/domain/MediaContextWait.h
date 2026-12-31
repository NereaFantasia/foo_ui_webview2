#pragma once

#include <chrono>

namespace media_context {

// 关闭窗口时主线程也在等待封面工作线程，分段检查取消信号可避免双方互等
template <class Wait, class Stop>
void WaitForResult(Wait wait, Stop stop) {
    constexpr auto slice = std::chrono::milliseconds(100);
    constexpr auto timeout = std::chrono::seconds(30);
    for (auto elapsed = std::chrono::milliseconds::zero(); elapsed < timeout; elapsed += slice) {
        if (stop() || wait(slice)) return;
    }
}

} // namespace media_context
