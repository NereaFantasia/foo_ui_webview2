#include "pch.h"
#include "ui/MessageDialog.h"

#include "utils/I18n.h"
#include <foobar2000/SDK/coreDarkMode.h>
#include <uxtheme.h>
#include <vssym32.h>

#include <algorithm>

#pragma comment(lib, "uxtheme.lib")

namespace message_dialog {
namespace {

// 钩子与 GDI 资源要与对话框同寿，所以放在 Show 的栈上
struct DialogState {
    const Options* options = nullptr;
    HFONT contentFont = nullptr;
    HFONT instructionFont = nullptr;
    HICON icon = nullptr;
    std::vector<HWND> inputs;
    int inputLineHeight = 0;
    std::vector<std::wstring>* values = nullptr;
    fb2k::CCoreDarkModeHooks darkMode;

    DialogState() = default;
    DialogState(const DialogState&) = delete;
    DialogState& operator=(const DialogState&) = delete;
    ~DialogState() {
        if (contentFont) DeleteObject(contentFont);
        if (instructionFont) DeleteObject(instructionFont);
        if (icon) DestroyIcon(icon);
    }
};

constexpr int kInputMaxChars = 8192;

// 控件全部在 WM_INITDIALOG 里按实际 DPI 创建，模板只描述一个空窗口
struct alignas(DWORD) EmptyDialogTemplate {
    DLGTEMPLATE tmpl;
    WORD menu;
    WORD windowClass;
    WORD title;
};

constexpr UINT kTextFormat = DT_NOPREFIX | DT_EXPANDTABS;

struct Extent {
    int width = 0;
    int height = 0;
};

// width 为 0 时量自然宽度，只在换行符处折行
Extent MeasureText(HDC dc, HFONT font, const std::wstring& text, int width) {
    if (text.empty()) return {};
    const HGDIOBJ previous = SelectObject(dc, font);
    RECT rect = {0, 0, width, 0};
    const UINT wrap = width > 0 ? DT_WORDBREAK | DT_EDITCONTROL : 0;
    DrawTextW(dc, text.c_str(), static_cast<int>(text.size()), &rect, DT_CALCRECT | kTextFormat | wrap);
    SelectObject(dc, previous);
    return {static_cast<int>(rect.right - rect.left), static_cast<int>(rect.bottom - rect.top)};
}

HWND AddControl(HWND dlg, const wchar_t* windowClass, const std::wstring& text, DWORD style, int id, RECT rect,
                HFONT font, DWORD exStyle = 0) {
    const HWND control = CreateWindowExW(exStyle, windowClass, text.c_str(), WS_CHILD | WS_VISIBLE | style, rect.left,
                                         rect.top, rect.right - rect.left, rect.bottom - rect.top, dlg,
                                         reinterpret_cast<HMENU>(static_cast<INT_PTR>(id)), nullptr, nullptr);
    if (control && font) SendMessageW(control, WM_SETFONT, reinterpret_cast<WPARAM>(font), FALSE);
    return control;
}

// 单行输入框总把文字行画在客户区顶部。在非客户区上下补出等高的空白，文字行与光标就在框内垂直居中。
// 边框须在非客户区（WS_EX_CLIENTEDGE）：WS_BORDER 会被 Edit 控件改成在客户区里自己画，补白后边框跟着缩进去。
// 补白用输入框的背景色填充，颜色由父窗口（含深色钩子）给出。dwRefData 是文字行的高度
LRESULT CALLBACK CenteredEditProc(HWND hwnd, UINT message, WPARAM wParam, LPARAM lParam, UINT_PTR,
                                  DWORD_PTR lineHeight) {
    switch (message) {
    case WM_NCCALCSIZE: {
        const LRESULT result = DefSubclassProc(hwnd, message, wParam, lParam);
        RECT& client = wParam ? reinterpret_cast<NCCALCSIZE_PARAMS*>(lParam)->rgrc[0] : *reinterpret_cast<RECT*>(lParam);
        const int pad = std::max(0, static_cast<int>(client.bottom - client.top) - static_cast<int>(lineHeight)) / 2;
        client.top += pad;
        client.bottom -= pad;
        return result;
    }
    case WM_NCPAINT: {
        const LRESULT result = DefSubclassProc(hwnd, message, wParam, lParam);
        RECT window = {};
        RECT client = {};
        GetWindowRect(hwnd, &window);
        GetClientRect(hwnd, &client);
        MapWindowPoints(hwnd, nullptr, reinterpret_cast<POINT*>(&client), 2);
        OffsetRect(&client, -window.left, -window.top);
        OffsetRect(&window, -window.left, -window.top);
        // 左右没有补白，客户区的左边距就是边框宽度
        const int border = client.left;
        const HDC dc = GetWindowDC(hwnd);
        auto brush = reinterpret_cast<HBRUSH>(SendMessageW(GetParent(hwnd), WM_CTLCOLOREDIT,
                                                          reinterpret_cast<WPARAM>(dc), reinterpret_cast<LPARAM>(hwnd)));
        if (!brush) brush = GetSysColorBrush(COLOR_WINDOW);
        const RECT top = {border, border, window.right - border, client.top};
        const RECT bottom = {border, client.bottom, window.right - border, window.bottom - border};
        FillRect(dc, &top, brush);
        FillRect(dc, &bottom, brush);
        ReleaseDC(hwnd, dc);
        return result;
    }
    case WM_NCDESTROY:
        RemoveWindowSubclass(hwnd, CenteredEditProc, 0);
        break;
    default:
        break;
    }
    return DefSubclassProc(hwnd, message, wParam, lParam);
}

// 居中用的子类在深色钩子之后安装，非客户区的计算与绘制由它最先处理
void CenterInputs(const DialogState& state) {
    for (const HWND input : state.inputs) {
        SetWindowSubclass(input, CenteredEditProc, 0, static_cast<DWORD_PTR>(state.inputLineHeight));
        SetWindowPos(input, nullptr, 0, 0, 0, 0,
                     SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
    }
    if (!state.inputs.empty()) SetFocus(state.inputs.front());
}

const wchar_t* IconResource(Icon icon) {
    switch (icon) {
    case Icon::Information: return IDI_INFORMATION;
    case Icon::Warning: return IDI_WARNING;
    case Icon::Error: return IDI_ERROR;
    case Icon::None: break;
    }
    return nullptr;
}

UINT IconSound(Icon icon) {
    switch (icon) {
    case Icon::Warning: return MB_ICONWARNING;
    case Icon::Error: return MB_ICONERROR;
    default: return MB_ICONINFORMATION;
    }
}

// 窗口居中于所有者；所有者隐藏或最小化时居中于它所在显示器的工作区
void PlaceWindow(HWND dlg, HWND owner, int clientWidth, int clientHeight, UINT dpi) {
    RECT frame = {0, 0, clientWidth, clientHeight};
    AdjustWindowRectExForDpi(&frame, static_cast<DWORD>(GetWindowLongPtrW(dlg, GWL_STYLE)), FALSE,
                             static_cast<DWORD>(GetWindowLongPtrW(dlg, GWL_EXSTYLE)), dpi);
    const int width = frame.right - frame.left;
    const int height = frame.bottom - frame.top;

    const HWND root = owner ? GetAncestor(owner, GA_ROOT) : nullptr;
    MONITORINFO monitor = {};
    monitor.cbSize = sizeof monitor;
    GetMonitorInfoW(MonitorFromWindow(root ? root : dlg, MONITOR_DEFAULTTONEAREST), &monitor);
    RECT anchor = monitor.rcWork;
    if (root && IsWindowVisible(root) && !IsIconic(root)) GetWindowRect(root, &anchor);

    const RECT& work = monitor.rcWork;
    const int x = std::clamp(static_cast<int>((anchor.left + anchor.right - width) / 2), static_cast<int>(work.left),
                             std::max(static_cast<int>(work.left), static_cast<int>(work.right - width)));
    const int y = std::clamp(static_cast<int>((anchor.top + anchor.bottom - height) / 2), static_cast<int>(work.top),
                             std::max(static_cast<int>(work.top), static_cast<int>(work.bottom - height)));
    SetWindowPos(dlg, nullptr, x, y, width, height, SWP_NOZORDER | SWP_NOACTIVATE);
}

// 对话框单位（DLU）按正文字体换算，与 MapDialogRect 相同：平均字符宽为横向 4 个单位，字高为纵向 8 个单位
struct DialogUnits {
    int baseX = 1;
    int baseY = 1;
    int X(int dlu) const { return MulDiv(dlu, baseX, 4); }
    int Y(int dlu) const { return MulDiv(dlu, baseY, 8); }
};

DialogUnits UnitsFor(HDC dc, HFONT font) {
    const HGDIOBJ previous = SelectObject(dc, font);
    SIZE size = {};
    GetTextExtentPoint32W(dc, L"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz", 52, &size);
    TEXTMETRICW metrics = {};
    GetTextMetricsW(dc, &metrics);
    SelectObject(dc, previous);
    return {std::max(1, static_cast<int>((size.cx / 26 + 1) / 2)), std::max(1, static_cast<int>(metrics.tmHeight))};
}

bool HasHan(const std::wstring& text) {
    return std::any_of(text.begin(), text.end(), [](wchar_t ch) {
        return (ch >= 0x3400 && ch <= 0x4DBF) || (ch >= 0x4E00 && ch <= 0x9FFF);
    });
}

bool FontHasGlyph(HDC dc, HFONT font, wchar_t ch) {
    const HGDIOBJ previous = SelectObject(dc, font);
    WORD index = 0xFFFF;
    GetGlyphIndicesW(dc, &ch, 1, &index, GGI_MARK_NONEXISTING_GLYPHS);
    SelectObject(dc, previous);
    return index != 0xFFFF;
}

// 间距取 Windows UX 指南的推荐值：边距、无关控件之间与段落之间 7 DLU，按钮 50×14 DLU、彼此相隔 4 DLU。
// 正文与按钮行之间取两倍，代替 TaskDialog 用来分隔按钮区的底色
constexpr int kSpacingDlu = 7;
constexpr int kButtonRowGapDlu = 14;
constexpr int kButtonGapDlu = 4;
constexpr int kButtonWidthDlu = 50;
constexpr int kButtonHeightDlu = 14;
constexpr int kLabelGapDlu = 3;  // 标签与它下方的输入框
constexpr int kMinTextDlu = 160;   // 只有一句话的提示也保持与 TaskDialog 相近的宽度
constexpr int kMaxLineChars = 65;  // UX 指南建议界面文字一行不超过 65 个字符

// 版式参照 TaskDialog：图标在左上，主提示与正文在右，按钮一行靠右
// ponytail: 按钮只排一行，正文不滚动，内容过长时窗口会超出屏幕。需要时改为按钮折行、正文加滚动条
void BuildDialog(HWND dlg, DialogState& state) {
    const Options& options = *state.options;
    const UINT dpi = GetDpiForWindow(dlg);
    const HDC dc = GetDC(dlg);

    NONCLIENTMETRICSW metrics = {};
    metrics.cbSize = sizeof metrics;
    SystemParametersInfoForDpi(SPI_GETNONCLIENTMETRICS, sizeof metrics, &metrics, 0, dpi);
    LOGFONTW body = metrics.lfMessageFont;
    state.contentFont = CreateFontIndirectW(&body);
    // 英文版 Windows 的 Segoe UI 没有汉字，系统回退时先找日文字体，中文会混入日文字形
    const bool han =
        HasHan(options.instruction) || HasHan(options.content) ||
        std::any_of(options.buttons.begin(), options.buttons.end(), [](const Button& b) { return HasHan(b.text); }) ||
        std::any_of(options.inputs.begin(), options.inputs.end(), [](const Input& i) { return HasHan(i.label); });
    if (han && !FontHasGlyph(dc, state.contentFont, L'中')) {
        wcscpy_s(body.lfFaceName, L"Microsoft YaHei UI");
        DeleteObject(state.contentFont);
        state.contentFont = CreateFontIndirectW(&body);
    }
    LOGFONTW large = body;
    large.lfHeight = MulDiv(large.lfHeight, 4, 3);  // UX 指南：主提示 12 磅，正文 9 磅
    state.instructionFont = CreateFontIndirectW(&large);

    const DialogUnits du = UnitsFor(dc, state.contentFont);
    const int marginX = du.X(kSpacingDlu);
    const int marginY = du.Y(kSpacingDlu);
    int textLeft = marginX;
    int iconSize = 0;
    if (const wchar_t* resource = IconResource(options.icon)) {
        iconSize = GetSystemMetricsForDpi(SM_CXICON, dpi);
        if (SUCCEEDED(LoadIconWithScaleDown(nullptr, resource, iconSize, iconSize, &state.icon))) {
            const HWND icon = AddControl(dlg, WC_STATICW, L"", SS_ICON | SS_REALSIZECONTROL, -1,
                                         {marginX, marginY, marginX + iconSize, marginY + iconSize}, nullptr);
            SendMessageW(icon, STM_SETICON, reinterpret_cast<WPARAM>(state.icon), 0);
        }
        textLeft += iconSize + du.X(kSpacingDlu);
    }

    const int buttonHeight = du.Y(kButtonHeightDlu);
    const int buttonGap = du.X(kButtonGapDlu);
    std::vector<int> buttonWidths;
    buttonWidths.reserve(options.buttons.size());
    int rowWidth = 0;
    for (const Button& button : options.buttons) {
        buttonWidths.push_back(
            std::max(du.X(kButtonWidthDlu), MeasureText(dc, state.contentFont, button.text, 0).width + du.X(8)));
        rowWidth += buttonWidths.back() + (rowWidth > 0 ? buttonGap : 0);
    }

    // 输入框比文字行高出边框与上下少量空白（96 DPI 下共 8 px），文字行由 CenteredEditProc 垂直居中
    const auto px = [dpi](int value) { return MulDiv(value, static_cast<int>(dpi), 96); };
    const int lineHeight = MeasureText(dc, state.contentFont, L"Ag", 0).height;
    const int inputHeight = lineHeight + px(8);
    state.inputLineHeight = lineHeight;
    struct TextBlock {
        int instruction = 0;
        int content = 0;
        int gap = 0;
        std::vector<int> labels;
        int Height(const DialogUnits& units, int input) const {
            int height = instruction + gap + content;
            for (const int label : labels) {
                if (height > 0) height += units.Y(kSpacingDlu);
                height += label + units.Y(kLabelGapDlu) + input;
            }
            return height;
        }
    };
    const auto measure = [&](int width) {
        TextBlock block;
        block.instruction = MeasureText(dc, state.instructionFont, options.instruction, width).height;
        block.content = MeasureText(dc, state.contentFont, options.content, width).height;
        block.gap = block.instruction > 0 && block.content > 0 ? du.Y(kSpacingDlu) : 0;
        for (const Input& input : options.inputs) {
            block.labels.push_back(MeasureText(dc, state.contentFont, input.label, width).height);
        }
        return block;
    };
    const auto clientWidth = [&](int width) { return std::max(textLeft + width + marginX, 2 * marginX + rowWidth); };
    const auto clientHeight = [&](const TextBlock& block) {
        return marginY + std::max(block.Height(du, inputHeight), iconSize) + du.Y(kButtonRowGapDlu) + buttonHeight +
               marginY;
    };

    // 取宽高比不超过 5:3 的最宽值，与 UX 指南推荐的 3:5 到 5:3 一致；短文字在最小宽度下仍可以更扁
    const int natural = std::max(MeasureText(dc, state.instructionFont, options.instruction, 0).width,
                                 MeasureText(dc, state.contentFont, options.content, 0).width);
    const int minText = du.X(kMinTextDlu);
    const int maxText = std::max(minText, kMaxLineChars * du.baseX);
    int textWidth = std::clamp(natural, minText, maxText);
    TextBlock block = measure(textWidth);
    while (textWidth > minText && 3 * clientWidth(textWidth) > 5 * clientHeight(block)) {
        textWidth = std::max(minText, textWidth - du.baseX);
        block = measure(textWidth);
    }
    ReleaseDC(dlg, dc);

    constexpr DWORD kTextStyle = SS_LEFT | SS_NOPREFIX | SS_EDITCONTROL;
    int y = marginY;
    if (block.instruction > 0) {
        AddControl(dlg, WC_STATICW, options.instruction, kTextStyle, -1,
                   {textLeft, y, textLeft + textWidth, y + block.instruction}, state.instructionFont);
        y += block.instruction + block.gap;
    }
    if (block.content > 0) {
        AddControl(dlg, WC_STATICW, options.content, kTextStyle, -1,
                   {textLeft, y, textLeft + textWidth, y + block.content}, state.contentFont);
        y += block.content;
    }
    for (size_t i = 0; i < options.inputs.size(); ++i) {
        if (y > marginY) y += du.Y(kSpacingDlu);
        AddControl(dlg, WC_STATICW, options.inputs[i].label, kTextStyle, -1,
                   {textLeft, y, textLeft + textWidth, y + block.labels[i]}, state.contentFont);
        y += block.labels[i] + du.Y(kLabelGapDlu);
        const DWORD style = WS_TABSTOP | ES_AUTOHSCROLL | (options.inputs[i].masked ? ES_PASSWORD : 0);
        const HWND input = AddControl(dlg, WC_EDITW, L"", style, -1,
                                      {textLeft, y, textLeft + textWidth, y + inputHeight}, state.contentFont,
                                      WS_EX_CLIENTEDGE);
        SendMessageW(input, EM_SETLIMITTEXT, kInputMaxChars, 0);
        SendMessageW(input, EM_SETMARGINS, EC_LEFTMARGIN | EC_RIGHTMARGIN, MAKELPARAM(px(4), px(4)));
        state.inputs.push_back(input);
        y += inputHeight;
    }

    const int width = clientWidth(textWidth);
    const int buttonTop = marginY + std::max(block.Height(du, inputHeight), iconSize) + du.Y(kButtonRowGapDlu);
    const auto isDefault = [&options](const Button& button) { return button.id == options.defaultButton; };
    const bool hasDefault = std::any_of(options.buttons.begin(), options.buttons.end(), isDefault);
    int x = width - marginX - rowWidth;
    HWND focus = nullptr;
    for (size_t i = 0; i < options.buttons.size(); ++i) {
        const Button& button = options.buttons[i];
        const bool primary = hasDefault ? isDefault(button) : i == 0;
        const HWND control =
            AddControl(dlg, WC_BUTTONW, button.text, WS_TABSTOP | (primary ? BS_DEFPUSHBUTTON : BS_PUSHBUTTON),
                       button.id, {x, buttonTop, x + buttonWidths[i], buttonTop + buttonHeight}, state.contentFont);
        if (primary) {
            SendMessageW(dlg, DM_SETDEFID, static_cast<WPARAM>(button.id), 0);
            focus = control;
        }
        x += buttonWidths[i] + buttonGap;
    }

    SetWindowTextW(dlg, options.title.c_str());
    PlaceWindow(dlg, options.owner, width, clientHeight(block), dpi);
    if (!state.inputs.empty()) focus = state.inputs.front();
    if (focus) SetFocus(focus);
    if (options.icon != Icon::None) MessageBeep(IconSound(options.icon));
}

INT_PTR CALLBACK DialogProc(HWND dlg, UINT message, WPARAM wParam, LPARAM lParam) {
    auto* state = reinterpret_cast<DialogState*>(GetWindowLongPtrW(dlg, DWLP_USER));
    switch (message) {
    case WM_INITDIALOG:
        state = reinterpret_cast<DialogState*>(lParam);
        SetWindowLongPtrW(dlg, DWLP_USER, lParam);
        BuildDialog(dlg, *state);
        state->darkMode.AddDialogWithControls(dlg);  // 跟随 foobar2000 的深浅色
        CenterInputs(*state);
        return FALSE;  // 焦点已交给第一个输入框或默认按钮
    case WM_COMMAND: {
        if (!state || HIWORD(wParam) != BN_CLICKED) break;
        // Esc 与关闭按钮都以 IDCANCEL 到达这里
        const int id = LOWORD(wParam);
        const auto& buttons = state->options->buttons;
        const bool clicked =
            std::any_of(buttons.begin(), buttons.end(), [id](const Button& button) { return button.id == id; });
        if (clicked || (id == IDCANCEL && state->options->cancellable)) {
            if (state->values) {
                state->values->clear();
                for (const HWND input : state->inputs) {
                    std::wstring text(static_cast<size_t>(GetWindowTextLengthW(input)) + 1, L'\0');
                    text.resize(static_cast<size_t>(GetWindowTextW(input, text.data(), static_cast<int>(text.size()))));
                    state->values->push_back(std::move(text));
                }
            }
            EndDialog(dlg, id);
            return TRUE;
        }
        break;
    }
    default:
        break;
    }
    return FALSE;
}

}  // namespace

int Show(const Options& options, std::vector<std::wstring>* values) {
    EmptyDialogTemplate dlg = {};
    dlg.tmpl.style = DS_MODALFRAME | WS_POPUP | WS_CAPTION | (options.cancellable ? WS_SYSMENU : 0);
    DialogState state;
    state.options = &options;
    state.values = values;
    const INT_PTR result =
        DialogBoxIndirectParamW(nullptr, &dlg.tmpl, options.owner, DialogProc, reinterpret_cast<LPARAM>(&state));
    return result > 0 ? static_cast<int>(result) : -1;
}

void Notify(HWND owner, const std::wstring& text, Icon icon, const std::wstring& title) {
    Options options;
    options.owner = owner;
    options.title = title;
    options.content = text;
    options.icon = icon;
    options.buttons = {{IDOK, TR("OK", "确定")}};
    options.defaultButton = IDOK;
    Show(options);
}

}  // namespace message_dialog
