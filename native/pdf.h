// Windows.Data.Pdf is part of Windows 11. The MinGW package has the WinRT
// plumbing, but no PDF projections. Declare only the ABI slots used here.
// https://github.com/microsoft/windows-rs/blob/master/crates/libs/windows/src/Windows/Data/Pdf/mod.rs
#pragma once
#include <roapi.h>
#include <winstring.h>
#include <asyncinfo.h>
#include <shcore.h>
#include <cmath>

namespace pdf {
constexpr UINT_PTR Timer = 81;
constexpr IID AccessId = {0x905a0fe1,0xbc53,0x11df,{0x8c,0x49,0x00,0x1e,0x4f,0xc6,0x86,0xda}};
constexpr IID FactoryId = {0x433a0b5f,0xc007,0x4788,{0x90,0xf2,0x08,0x14,0x3d,0x92,0x25,0x99}};
constexpr IID OptionsId = {0x3c98056f,0xb7cf,0x4c29,{0x9a,0x04,0x52,0xd9,0x02,0x67,0xf4,0x25}};
struct Rect { float x, y, width, height; };
struct Size { float width, height; };
struct Options : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE get_SourceRect(Rect*) = 0;
    virtual HRESULT STDMETHODCALLTYPE put_SourceRect(Rect) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_DestinationWidth(UINT32*) = 0;
    virtual HRESULT STDMETHODCALLTYPE put_DestinationWidth(UINT32) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_DestinationHeight(UINT32*) = 0;
    virtual HRESULT STDMETHODCALLTYPE put_DestinationHeight(UINT32) = 0;
};
struct Action : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE put_Completed(IUnknown*) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_Completed(IUnknown**) = 0;
    virtual HRESULT STDMETHODCALLTYPE GetResults() = 0;
};
struct Page : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE RenderToStreamAsync(IInspectable*, Action**) = 0;
    virtual HRESULT STDMETHODCALLTYPE RenderWithOptionsToStreamAsync(IInspectable*, Options*, Action**) = 0;
    virtual HRESULT STDMETHODCALLTYPE PreparePageAsync(Action**) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_Index(UINT32*) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_Size(Size*) = 0;
};
struct Document : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE GetPage(UINT32, Page**) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_PageCount(UINT32*) = 0;
};
struct Load : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE put_Completed(IUnknown*) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_Completed(IUnknown**) = 0;
    virtual HRESULT STDMETHODCALLTYPE GetResults(Document**) = 0;
};
struct Factory : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE LoadFromFileAsync(IInspectable*, Load**) = 0;
    virtual HRESULT STDMETHODCALLTYPE LoadFromFileWithPasswordAsync(IInspectable*, HSTRING, Load**) = 0;
    virtual HRESULT STDMETHODCALLTYPE LoadFromStreamAsync(IInspectable*, Load**) = 0;
};
struct Session {
    UINT id = 0;
    UINT32 count = 0;
    ULONGLONG deadline = 0;
    ComPtr<Document> document;
    ComPtr<Load> loading;
    ComPtr<Page> page;
    ComPtr<Action> painting;
    ComPtr<IAsyncInfo> info;
    ComPtr<IStream> output;
};
static Session task;

static void close() {
    KillTimer(window, Timer);
    if (task.info) task.info->Cancel();
    task = Session{};
}

static void error(UINT id) {
    close();
    if (browser) browser->PostWebMessageAsString((L"pdf:error:" + std::to_wstring(id)).c_str());
}

// The path comes only from a File chosen or dropped by the user. Never accept
// filesystem paths from script, or post the path or whole PDF back to script.
static HRESULT open(ICoreWebView2WebMessageReceivedEventArgs *args) {
    ComPtr<ICoreWebView2WebMessageReceivedEventArgs2> extra;
    CHECK(args->QueryInterface(IID_ICoreWebView2WebMessageReceivedEventArgs2,
              reinterpret_cast<void**>(extra.GetAddressOf())));
    ComPtr<ICoreWebView2ObjectCollectionView> items;
    CHECK(extra->get_AdditionalObjects(&items));
    if (!items) return E_INVALIDARG;
    ComPtr<IUnknown> item;
    CHECK(items->GetValueAtIndex(0, &item));
    if (!item) return E_INVALIDARG;
    ComPtr<ICoreWebView2File> file;
    CHECK(item->QueryInterface(IID_ICoreWebView2File, reinterpret_cast<void**>(file.GetAddressOf())));
    LPWSTR path = nullptr;
    CHECK(file->get_Path(&path));
    ComPtr<IStream> stream;
    HRESULT hr = path && !_wcsicmp(PathFindExtensionW(path), L".pdf") ?
        SHCreateStreamOnFileEx(path, STGM_READ | STGM_SHARE_DENY_WRITE, 0, FALSE, nullptr, &stream) : E_INVALIDARG;
    CoTaskMemFree(path);
    CHECK(hr);
    ComPtr<IInspectable> input;
    CHECK(CreateRandomAccessStreamOverStream(stream.Get(), BSOS_DEFAULT, AccessId,
                                             reinterpret_cast<void**>(input.GetAddressOf())));
    constexpr wchar_t name[] = L"Windows.Data.Pdf.PdfDocument";
    HSTRING_HEADER header;
    HSTRING type;
    CHECK(WindowsCreateStringReference(name, ARRAYSIZE(name)-1, &header, &type));
    ComPtr<Factory> factory;
    CHECK(RoGetActivationFactory(type, FactoryId, reinterpret_cast<void**>(factory.GetAddressOf())));
    CHECK(factory->LoadFromStreamAsync(input.Get(), &task.loading));
    return task.loading.As(&task.info);
}

static HRESULT render(UINT index, UINT side, UINT x, UINT y, UINT w, UINT h) {
    if (!task.document || index >= task.count || side < 128 || side > 3200 ||
        x >= 10000 || y >= 10000 || !w || !h || w > 10000-x || h > 10000-y) return E_INVALIDARG;
    CHECK(task.document->GetPage(index, &task.page));
    Size size;
    CHECK(task.page->get_Size(&size));
    if (!(size.width > 0 && size.height > 0 && size.width < 1e6 && size.height < 1e6)) return E_INVALIDARG;
    constexpr wchar_t name[] = L"Windows.Data.Pdf.PdfPageRenderOptions";
    HSTRING_HEADER header;
    HSTRING type;
    CHECK(WindowsCreateStringReference(name, ARRAYSIZE(name)-1, &header, &type));
    ComPtr<IInspectable> obj;
    CHECK(RoActivateInstance(type, &obj));
    ComPtr<Options> options;
    CHECK(obj->QueryInterface(OptionsId, reinterpret_cast<void**>(options.GetAddressOf())));
    Rect rect{size.width*x/10000, size.height*y/10000, size.width*w/10000, size.height*h/10000};
    if (w != 10000 || h != 10000) CHECK(options->put_SourceRect(rect));
    const float scale = side / std::fmax(rect.width, rect.height);
    CHECK(options->put_DestinationWidth(std::max(1L, std::lround(rect.width * scale))));
    CHECK(options->put_DestinationHeight(std::max(1L, std::lround(rect.height * scale))));
    CHECK(CreateStreamOnHGlobal(nullptr, TRUE, &task.output));
    ComPtr<IInspectable> dest;
    CHECK(CreateRandomAccessStreamOverStream(task.output.Get(), BSOS_DEFAULT, AccessId,
                                             reinterpret_cast<void**>(dest.GetAddressOf())));
    CHECK(task.page->RenderWithOptionsToStreamAsync(dest.Get(), options.Get(), &task.painting));
    return task.painting.As(&task.info);
}

static HRESULT sendImage() {
    // Transfer one encoded PNG, avoiding a large UTF-16 string in the host.
    STATSTG stat{};
    CHECK(task.output->Stat(&stat, STATFLAG_NONAME));
    if (!stat.cbSize.QuadPart || stat.cbSize.QuadPart > 48*1024*1024) return E_FAIL;
    ComPtr<ICoreWebView2Environment12> env;
    ComPtr<ICoreWebView2_17> view;
    CHECK(environment->QueryInterface(IID_ICoreWebView2Environment12,
          reinterpret_cast<void**>(env.GetAddressOf())));
    CHECK(browser->QueryInterface(IID_ICoreWebView2_17, reinterpret_cast<void**>(view.GetAddressOf())));
    ComPtr<ICoreWebView2SharedBuffer> buffer;
    CHECK(env->CreateSharedBuffer(stat.cbSize.LowPart, &buffer));
    BYTE *bytes = nullptr;
    ULONG read = 0;
    CHECK(buffer->get_Buffer(&bytes));
    CHECK(task.output->Seek({}, STREAM_SEEK_SET, nullptr));
    CHECK(task.output->Read(bytes, stat.cbSize.LowPart, &read));
    if (read != stat.cbSize.LowPart) return E_FAIL;
    wstring label = L"{\"pdf\":" + std::to_wstring(task.id) + L"}";
    return view->PostSharedBufferToScript(buffer.Get(), COREWEBVIEW2_SHARED_BUFFER_ACCESS_READ_ONLY, label.c_str());
}

// Both asynchronous operations stay off the UI thread. Check completion only
// while work is outstanding; no nested message loop or STA waits.
static HRESULT tick() {
    if (!task.info) return S_OK;
    AsyncStatus status;
    CHECK(task.info->get_Status(&status));
    if (status == Started && GetTickCount64() < task.deadline) return S_OK;
    if (status != Completed) return E_FAIL;
    KillTimer(window, Timer);
    task.info.Reset();
    if (task.loading) {
        CHECK(task.loading->GetResults(&task.document));
        task.loading.Reset();
        CHECK(task.document->get_PageCount(&task.count));
        if (!task.count) return E_FAIL;
        return browser->PostWebMessageAsString((L"pdf:ready:" + std::to_wstring(task.id) +
                                                  L":" + std::to_wstring(task.count)).c_str());
    }
    CHECK(task.painting->GetResults());
    task.painting.Reset();
    task.page.Reset();
    CHECK(sendImage());
    task.output.Reset();
    return S_OK;
}

static void request(const wchar_t *msg, ICoreWebView2WebMessageReceivedEventArgs *args) {
    if (!wcscmp(msg, L"pdf:close")) return close();
    UINT id = 0, index, side, x, y, w, h;
    HRESULT hr = E_INVALIDARG;
    if (swscanf(msg, L"pdf:open:%u", &id) == 1) {
        close();
        hr = open(args);
    } else if (swscanf(msg, L"pdf:render:%u:%u:%u:%u:%u:%u:%u", &id, &index, &side, &x, &y, &w, &h) == 7 &&
               !task.info) {
        hr = render(index, side, x, y, w, h);
    }
    task.id = id;
    task.deadline = GetTickCount64() + 45000;
    if (FAILED(hr) || !SetTimer(window, Timer, 20, nullptr)) error(id);
}
} // namespace pdf
