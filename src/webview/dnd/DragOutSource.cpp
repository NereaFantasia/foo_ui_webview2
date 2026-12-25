// DragOutSource.cpp
#include "pch.h"
#include "webview/dnd/DragOutSource.h"

#include <ShlObj_core.h>
#include <wrl/implements.h>

#include <vector>

namespace fb2k_dnd {
namespace {

using Microsoft::WRL::ClassicCom;
using Microsoft::WRL::ComPtr;
using Microsoft::WRL::RuntimeClass;
using Microsoft::WRL::RuntimeClassFlags;

CLIPFORMAT RendererTaintFormat() noexcept {
    static const auto format =
        static_cast<CLIPFORMAT>(::RegisterClipboardFormatW(L"chromium/x-renderer-taint"));
    return format;
}

class TaintHidingDataObject
    : public RuntimeClass<RuntimeClassFlags<ClassicCom>, IDataObject> {
public:
    explicit TaintHidingDataObject(IDataObject* inner) : inner_(inner) {}

    STDMETHODIMP GetData(FORMATETC* format, STGMEDIUM* medium) override {
        return Hidden(format) ? DV_E_FORMATETC : inner_->GetData(format, medium);
    }
    STDMETHODIMP GetDataHere(FORMATETC* format, STGMEDIUM* medium) override {
        return Hidden(format) ? DV_E_FORMATETC : inner_->GetDataHere(format, medium);
    }
    STDMETHODIMP QueryGetData(FORMATETC* format) override {
        return Hidden(format) ? DV_E_FORMATETC : inner_->QueryGetData(format);
    }
    STDMETHODIMP GetCanonicalFormatEtc(FORMATETC* in, FORMATETC* out) override {
        return inner_->GetCanonicalFormatEtc(in, out);
    }
    // Drop targets and the shell's drag image helper store state here during
    // the drag, such as the drop description, and read it back.
    STDMETHODIMP SetData(FORMATETC* format, STGMEDIUM* medium, BOOL release) override {
        return inner_->SetData(format, medium, release);
    }
    STDMETHODIMP EnumFormatEtc(DWORD direction, IEnumFORMATETC** out) override {
        if (!out) {
            return E_POINTER;
        }
        *out = nullptr;
        if (direction != DATADIR_GET) {
            return E_NOTIMPL;
        }
        ComPtr<IEnumFORMATETC> all;
        const HRESULT hr = inner_->EnumFormatEtc(direction, &all);
        if (FAILED(hr)) {
            return hr;
        }
        if (!all) {
            return E_FAIL;
        }
        try {
            std::vector<FORMATETC> kept;
            FORMATETC format = {};
            while (all->Next(1, &format, nullptr) == S_OK) {
                if (format.ptd) {
                    ::CoTaskMemFree(format.ptd);
                } else if (!Hidden(&format)) {
                    kept.push_back(format);
                }
            }
            return ::SHCreateStdEnumFmtEtc(static_cast<UINT>(kept.size()), kept.data(), out);
        } catch (...) {
            return E_OUTOFMEMORY;
        }
    }
    STDMETHODIMP DAdvise(FORMATETC*, DWORD, IAdviseSink*, DWORD*) override {
        return OLE_E_ADVISENOTSUPPORTED;
    }
    STDMETHODIMP DUnadvise(DWORD) override { return OLE_E_ADVISENOTSUPPORTED; }
    STDMETHODIMP EnumDAdvise(IEnumSTATDATA**) override { return OLE_E_ADVISENOTSUPPORTED; }

private:
    static bool Hidden(const FORMATETC* format) noexcept {
        return format && format->cfFormat == RendererTaintFormat();
    }

    ComPtr<IDataObject> inner_;
};

class CopyDropSource : public RuntimeClass<RuntimeClassFlags<ClassicCom>, IDropSource> {
public:
    STDMETHODIMP QueryContinueDrag(BOOL escape, DWORD keys) override {
        if (escape || (keys & (MK_RBUTTON | MK_MBUTTON))) {
            return DRAGDROP_S_CANCEL;
        }
        if (keys & MK_LBUTTON) {
            return S_OK;
        }
        // Releasing over a target that refused ends the drag as cancelled.
        return lastEffect_ == DROPEFFECT_NONE ? DRAGDROP_S_CANCEL : DRAGDROP_S_DROP;
    }
    STDMETHODIMP GiveFeedback(DWORD effect) override {
        lastEffect_ = effect;
        return DRAGDROP_S_USEDEFAULTCURSORS;
    }

private:
    DWORD lastEffect_ = DROPEFFECT_NONE;
};

}  // namespace

ComPtr<IDataObject> HideRendererTaint(IDataObject* inner) {
    if (!inner) {
        return nullptr;
    }
    return Microsoft::WRL::Make<TaintHidingDataObject>(inner);
}

DWORD RunDragOut(IDataObject* data) noexcept {
    try {
        const ComPtr<IDataObject> view = HideRendererTaint(data);
        const ComPtr<CopyDropSource> source = Microsoft::WRL::Make<CopyDropSource>();
        if (!view || !source) {
            return DROPEFFECT_NONE;
        }
        DWORD effect = DROPEFFECT_NONE;
        const HRESULT hr = ::DoDragDrop(view.Get(), source.Get(), DROPEFFECT_COPY, &effect);
        return hr == DRAGDROP_S_DROP && (effect & DROPEFFECT_COPY) ? DROPEFFECT_COPY
                                                                   : DROPEFFECT_NONE;
    } catch (...) {
        return DROPEFFECT_NONE;
    }
}

}  // namespace fb2k_dnd
