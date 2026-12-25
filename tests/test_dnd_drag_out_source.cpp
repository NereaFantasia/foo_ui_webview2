// test_dnd_drag_out_source.cpp - the data object view the host's drag-out runs over.
//
// Chromium drop targets clear the file list of a drag that carries the
// renderer-origin marker, so the view hides that format and passes the rest.
#include "pch.h"
#include "../src/webview/dnd/DragOutSource.h"

#include <algorithm>
#include <vector>

using Microsoft::WRL::ComPtr;

namespace {

CLIPFORMAT RendererMarker() {
    return static_cast<CLIPFORMAT>(::RegisterClipboardFormatW(L"chromium/x-renderer-taint"));
}

CLIPFORMAT PageData() {
    return static_cast<CLIPFORMAT>(::RegisterClipboardFormatW(L"foo_ui_webview2.test.page-data"));
}

FORMATETC Format(CLIPFORMAT format) {
    return {format, nullptr, DVASPECT_CONTENT, -1, TYMED_HGLOBAL};
}

void Put(IDataObject* data, CLIPFORMAT format) {
    HGLOBAL block = ::GlobalAlloc(GMEM_MOVEABLE, 4);
    ASSERT_NE(block, nullptr);
    FORMATETC formatEtc = Format(format);
    STGMEDIUM medium = {};
    medium.tymed = TYMED_HGLOBAL;
    medium.hGlobal = block;
    ASSERT_HRESULT_SUCCEEDED(data->SetData(&formatEtc, &medium, TRUE));
}

std::vector<CLIPFORMAT> Enumerated(IDataObject* data) {
    std::vector<CLIPFORMAT> formats;
    ComPtr<IEnumFORMATETC> all;
    if (FAILED(data->EnumFormatEtc(DATADIR_GET, &all)) || !all) {
        return formats;
    }
    FORMATETC format = {};
    while (all->Next(1, &format, nullptr) == S_OK) {
        if (format.ptd) {
            ::CoTaskMemFree(format.ptd);
        }
        formats.push_back(format.cfFormat);
    }
    return formats;
}

struct ComScope {
    HRESULT hr = ::CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    ~ComScope() {
        if (SUCCEEDED(hr)) {
            ::CoUninitialize();
        }
    }
};

// A drag as WebView2 hands it over: page data plus the renderer-origin marker.
ComPtr<IDataObject> MarkedDrag() {
    ComPtr<IDataObject> data;
    if (FAILED(::SHCreateDataObject(nullptr, 0, nullptr, nullptr, IID_PPV_ARGS(&data)))) {
        return nullptr;
    }
    Put(data.Get(), PageData());
    Put(data.Get(), RendererMarker());
    return data;
}

}  // namespace

TEST(DragOutSource, HidesTheRendererMarker) {
    ComScope com;
    const ComPtr<IDataObject> inner = MarkedDrag();
    ASSERT_TRUE(inner);
    const ComPtr<IDataObject> view = fb2k_dnd::HideRendererTaint(inner.Get());
    ASSERT_TRUE(view);

    FORMATETC marker = Format(RendererMarker());
    EXPECT_EQ(view->QueryGetData(&marker), DV_E_FORMATETC);
    STGMEDIUM medium = {};
    EXPECT_EQ(view->GetData(&marker, &medium), DV_E_FORMATETC);
    const std::vector<CLIPFORMAT> formats = Enumerated(view.Get());
    EXPECT_EQ(std::count(formats.begin(), formats.end(), RendererMarker()), 0);
}

TEST(DragOutSource, PassesEverythingElse) {
    ComScope com;
    const ComPtr<IDataObject> inner = MarkedDrag();
    ASSERT_TRUE(inner);
    const ComPtr<IDataObject> view = fb2k_dnd::HideRendererTaint(inner.Get());
    ASSERT_TRUE(view);

    FORMATETC page = Format(PageData());
    EXPECT_EQ(view->QueryGetData(&page), S_OK);
    STGMEDIUM medium = {};
    ASSERT_HRESULT_SUCCEEDED(view->GetData(&page, &medium));
    ::ReleaseStgMedium(&medium);
    const std::vector<CLIPFORMAT> formats = Enumerated(view.Get());
    EXPECT_EQ(std::count(formats.begin(), formats.end(), PageData()), 1);
}

TEST(DragOutSource, TargetWritesReachTheInnerObject) {
    // Drop targets and the shell's drag image helper store state on the data
    // object during the drag and read it back.
    ComScope com;
    const ComPtr<IDataObject> inner = MarkedDrag();
    ASSERT_TRUE(inner);
    const ComPtr<IDataObject> view = fb2k_dnd::HideRendererTaint(inner.Get());
    ASSERT_TRUE(view);

    const auto written = static_cast<CLIPFORMAT>(::RegisterClipboardFormatW(L"DropDescription"));
    Put(view.Get(), written);
    FORMATETC format = Format(written);
    EXPECT_EQ(inner->QueryGetData(&format), S_OK);
}

TEST(DragOutSource, NoInnerObjectGivesNoView) {
    EXPECT_EQ(fb2k_dnd::HideRendererTaint(nullptr).Get(), nullptr);
}
