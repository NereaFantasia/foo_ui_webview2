#pragma once

// 跟随 foobar2000 深浅色的模态消息框。系统的 TaskDialog 与 MessageBox 不支持深色模式，
// fb2k 的 popup_message_v3 只有预置按钮，放不下自定义按钮文字

#include <string>
#include <vector>

namespace message_dialog {

enum class Icon { None, Information, Warning, Error };

struct Button {
    int id = 0;  // 正数
    std::wstring text;
};

// 正文下方的输入框，标签在上
struct Input {
    std::wstring label;
    bool masked = false;  // 遮蔽输入的内容
};

struct Options {
    HWND owner = nullptr;
    std::wstring title = L"WebView2 UI";
    std::wstring instruction;  // 加大字号的主提示，可为空
    std::wstring content;
    Icon icon = Icon::None;
    std::vector<Input> inputs;
    std::vector<Button> buttons;  // 从左到右排列，靠右对齐
    int defaultButton = 0;        // 按钮 id；不在 buttons 中时取第一个按钮
    bool cancellable = true;      // 为 false 时没有关闭按钮，Esc 也不关闭对话框
};

// 返回所点按钮的 id；用 Esc 或关闭按钮取消时返回 IDCANCEL；对话框建不出来时返回 -1。
// 对话框关闭时，values 按 inputs 的顺序收到各输入框的内容，取消时也一样。
// 模态期间会重入消息循环，只能在主线程调用
int Show(const Options& options, std::vector<std::wstring>* values = nullptr);

// 只有一个“确定”按钮的提示，代替 MessageBox(MB_OK)
void Notify(HWND owner, const std::wstring& text, Icon icon, const std::wstring& title = L"WebView2 UI");

}  // namespace message_dialog
