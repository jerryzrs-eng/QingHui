// Native shell for the self-contained editor. All WebView2 events run on the
// window's STA. Keep dialogs off the WebView callback stack (use deferrals).
#include <windows.h>
#include <shlobj.h>
#include <shlwapi.h>
#include <wrl/client.h>
#include <WebView2.h>
#include <memory>
#include <string>
#include <vector>

using Microsoft::WRL::ComPtr;
using std::wstring;
constexpr auto Title = L"轻绘";
constexpr auto AppUrl = L"https://qinghui.invalid/";
constexpr UINT SaveMessage = WM_APP + 1;
constexpr UINT ErrorMessage = WM_APP + 2;
constexpr UINT ExitMessage = WM_APP + 3;
constexpr UINT FullscreenMessage = WM_APP + 4;
constexpr UINT MinimizeMessage = WM_APP + 5;
static HWND window;
static ComPtr<ICoreWebView2Environment> environment;
static ComPtr<ICoreWebView2Controller> controller;
static ComPtr<ICoreWebView2> browser;
static bool dirty;
static bool exitRequested;
static unsigned pendingSaves;

// MinGW has WRL ComPtr but no Callback helper. The SDK provides the IID for
// every callback. Deduce its exact two-argument Invoke signature at compile time.
template<class T, const IID &id, class A, class B, class Fn>
static ComPtr<T> callback(HRESULT (STDMETHODCALLTYPE T::*)(A,B), Fn fn) {
    struct Handler final : T {
        Fn call;
        LONG count = 1;
        explicit Handler(Fn fn):call(fn) {}
        HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void **p) override {
            if (!p) return E_POINTER;
            *p = nullptr;
            if (riid != IID_IUnknown && riid != id) return E_NOINTERFACE;
            *p = static_cast<T*>(this);
            AddRef();
            return S_OK;
        }
        ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&count); }
        ULONG STDMETHODCALLTYPE Release() override {
            auto left = InterlockedDecrement(&count);
            if (!left) delete this;
            return left;
        }
        HRESULT STDMETHODCALLTYPE Invoke(A a, B b) override { return call(a, b); }
    };
    ComPtr<T> obj;
    obj.Attach(new Handler(fn));
    return obj;
}
#define EVENT(T, fn) callback<T, IID_##T>(&T::Invoke, fn).Get()
#define CHECK(call) do { HRESULT hr_ = (call); if (FAILED(hr_)) return hr_; } while (false)

#include "pdf.h"

static void failure(HRESULT hr) {
    PostMessageW(window, ErrorMessage, static_cast<WPARAM>(hr), 0);
}

struct Resource {
    const BYTE *bytes = nullptr;
    DWORD size = 0;
    explicit Resource(int id) {
        HRSRC r = FindResourceW(nullptr, MAKEINTRESOURCEW(id), RT_RCDATA);
        if (r) {
            bytes = static_cast<const BYTE*>(LockResource(LoadResource(nullptr, r)));
            if (bytes) size = SizeofResource(nullptr, r);
        }
    }
};

// Cache only the Microsoft-signed loader beside the WebView profile. Hold
// the file read-only throughout verification and loading. Never execute a
// pre-existing DLL unless it is byte-for-byte equal to our PE resource.
static HMODULE loadRuntime(const wstring &directory) {
    Resource r(11);
    if (!r.size) return nullptr;
    const auto path = directory + L"\\WebView2Loader-1.0.2903.40.dll";
    HANDLE file = CreateFileW(path.c_str(), GENERIC_WRITE, 0, nullptr,
                              CREATE_NEW, FILE_ATTRIBUTE_NORMAL, nullptr);
    DWORD used = 0;
    if (file != INVALID_HANDLE_VALUE) {
        bool ok = WriteFile(file, r.bytes, r.size, &used, nullptr) && used == r.size;
        CloseHandle(file);
        if (!ok) {
            DeleteFileW(path.c_str());
            return nullptr;
        }
    }
    file = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr,
                       OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (file == INVALID_HANDLE_VALUE) return nullptr;
    std::vector<BYTE> data(r.size + 1);
    HMODULE module = nullptr;
    if (ReadFile(file, data.data(), r.size + 1, &used, nullptr) && used == r.size &&
        memcmp(data.data(), r.bytes, used) == 0) {
        module = LoadLibraryExW(path.c_str(), nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
    }
    CloseHandle(file);
    return module;
}

static HRESULT serveResource(ICoreWebView2 *, ICoreWebView2WebResourceRequestedEventArgs *args) {
    ComPtr<ICoreWebView2WebResourceRequest> request;
    CHECK(args->get_Request(&request));
    LPWSTR url = nullptr;
    CHECK(request->get_Uri(&url));
    bool home = url && wcscmp(url, AppUrl) == 0;
    CoTaskMemFree(url);
    ComPtr<IStream> content;
    if (home) {
        Resource page(10);
        if (!page.size) return E_FAIL;
        content.Attach(SHCreateMemStream(page.bytes, page.size));
        if (!content) return E_OUTOFMEMORY;
    }
    constexpr auto headers =
        L"Content-Type: text/html; charset=UTF-8\r\n"
        L"Cache-Control: no-store\r\n"
        L"X-Content-Type-Options: nosniff\r\n"
        L"Content-Security-Policy: default-src 'none'; script-src 'unsafe-inline'; "
        L"style-src 'unsafe-inline'; img-src data: blob:; font-src data:; "
        L"connect-src data: blob:; worker-src blob:; base-uri 'none'; "
        L"form-action 'none'; frame-ancestors 'none'\r\n";
    ComPtr<ICoreWebView2WebResourceResponse> response;
    CHECK(environment->CreateWebResourceResponse(content.Get(), home ? 200 : 404,
                home ? L"OK" : L"Not Found", headers, &response));
    return args->put_Response(response.Get());
}

static HRESULT blockNavigation(ICoreWebView2 *, ICoreWebView2NavigationStartingEventArgs *args) {
    LPWSTR url = nullptr;
    HRESULT hr = args->get_Uri(&url);
    bool allowed = SUCCEEDED(hr) && url && wcscmp(url, AppUrl) == 0;
    CoTaskMemFree(url);
    return args->put_Cancel(!allowed);
}

static bool isFullscreen(HWND hwnd) {
    return (GetWindowLongPtrW(hwnd, GWL_STYLE) & WS_POPUP) != 0;
}

static void reportFullscreen(bool success) {
    if (!browser) return;
    browser->PostWebMessageAsString(isFullscreen(window) ? L"fullscreen-on" : L"fullscreen-off");
    if (!success) browser->PostWebMessageAsString(L"fullscreen-error");
}

static HRESULT receivedMessage(ICoreWebView2 *, ICoreWebView2WebMessageReceivedEventArgs *args) {
    LPWSTR value = nullptr;
    if (SUCCEEDED(args->TryGetWebMessageAsString(&value)) && value) {
        if (!wcscmp(value, L"dirty")) dirty = true;
        else if (!wcsncmp(value, L"pdf:", 4)) pdf::request(value, args);
        else if (!wcscmp(value, L"clean")) dirty = false;
        else if (!wcscmp(value, L"fullscreen-on") || !wcscmp(value, L"fullscreen-off")) {
            if (!PostMessageW(window, FullscreenMessage, !wcscmp(value, L"fullscreen-on"), 0))
                reportFullscreen(false);
        } else if (!wcscmp(value, L"minimize")) PostMessageW(window, MinimizeMessage, 0, 0);
        else if (!wcscmp(value, L"close")) PostMessageW(window, WM_CLOSE, 0, 0);
        else if (!wcscmp(value, L"exit-cancelled")) exitRequested = false;
        else if (exitRequested && !wcscmp(value, L"exit-confirmed")) {
            // Tear down WebView2 only after this COM callback has returned.
            PostMessageW(window, ExitMessage, 0, 0);
        }
    }
    CoTaskMemFree(value);
    return S_OK;
}

static void postStatus(const wchar_t *status, const wstring &name) {
    if (browser) browser->PostWebMessageAsString((status + name).c_str());
}

static HRESULT chooseFile(const wstring &name, wstring &target) {
    auto ext = PathFindExtensionW(name.c_str());
    static const COMDLG_FILTERSPEC types[] = {
        {L"轻绘工程 (*.qinghui)", L"*.qinghui"},
        {L"轻绘素材包 (*.qhlib)", L"*.qhlib"},
        {L"PNG 图片 (*.png)", L"*.png"},
        {L"JPEG 图片 (*.jpg)", L"*.jpg"},
        {L"JPEG 图片 (*.jpeg)", L"*.jpeg"},
        {L"PDF 文档 (*.pdf)", L"*.pdf"}
    };
    const COMDLG_FILTERSPEC *type = nullptr;
    for (const auto &item : types) {
        if (!_wcsicmp(ext, item.pszSpec + 1)) type = &item;
    }
    if (!type) return E_INVALIDARG;
    ComPtr<IFileSaveDialog> dialog;
    CHECK(CoCreateInstance(CLSID_FileSaveDialog, nullptr, CLSCTX_INPROC_SERVER,
                            IID_IFileSaveDialog, reinterpret_cast<void**>(dialog.GetAddressOf())));
    FILEOPENDIALOGOPTIONS options;
    CHECK(dialog->GetOptions(&options));
    CHECK(dialog->SetOptions(options | FOS_FORCEFILESYSTEM | FOS_STRICTFILETYPES |
                             FOS_OVERWRITEPROMPT | FOS_PATHMUSTEXIST));
    CHECK(dialog->SetFileTypes(1, type));
    CHECK(dialog->SetDefaultExtension(ext + 1));
    CHECK(dialog->SetFileName(name.c_str()));
    CHECK(dialog->Show(window));
    ComPtr<IShellItem> result;
    CHECK(dialog->GetResult(&result));
    LPWSTR file = nullptr;
    CHECK(result->GetDisplayName(SIGDN_FILESYSPATH, &file));
    target = file;
    CoTaskMemFree(file);
    return S_OK;
}

struct SaveRequest {
    ComPtr<ICoreWebView2DownloadStartingEventArgs> args;
    ComPtr<ICoreWebView2Deferral> deferral;
};

static HRESULT startDownload(ICoreWebView2 *, ICoreWebView2DownloadStartingEventArgs *args) {
    auto item = std::make_unique<SaveRequest>();
    item->args = args;
    CHECK(args->put_Handled(TRUE));
    HRESULT hr = args->GetDeferral(&item->deferral);
    if (FAILED(hr)) {
        args->put_Cancel(TRUE);
        return hr;
    }
    if (!PostMessageW(window, SaveMessage, 0, reinterpret_cast<LPARAM>(item.get()))) {
        args->put_Cancel(TRUE);
        item->deferral->Complete();
        return E_FAIL;
    }
    ++pendingSaves;
    item.release();
    return S_OK;
}

static HRESULT beginSave(ICoreWebView2DownloadStartingEventArgs *args, wstring &name) {
    LPWSTR proposed = nullptr;
    CHECK(args->get_ResultFilePath(&proposed));
    name = PathFindFileNameW(proposed);
    CoTaskMemFree(proposed);
    wstring path;
    CHECK(chooseFile(name, path));
    name = PathFindFileNameW(path.c_str());
    CHECK(args->put_ResultFilePath(path.c_str()));
    ComPtr<ICoreWebView2DownloadOperation> op;
    CHECK(args->get_DownloadOperation(&op));

    // Report actual completion, not merely the user's choice in the dialog.
    auto completion = [name, keepAlive = op](ICoreWebView2DownloadOperation *op, IUnknown *) mutable -> HRESULT {
        if (name.empty()) return S_OK;
        COREWEBVIEW2_DOWNLOAD_STATE state;
        if (SUCCEEDED(op->get_State(&state))) {
            if (state == COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS) return S_OK;
        } else {
            state = COREWEBVIEW2_DOWNLOAD_STATE_INTERRUPTED;
        }
        postStatus(state == COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED ? L"saved:" : L"failed:", name);
        name.clear();
        --pendingSaves;
        keepAlive.Reset();
        return S_OK;
    };
    EventRegistrationToken token{};
    CHECK(op->add_StateChanged(EVENT(ICoreWebView2StateChangedEventHandler, completion), &token));
    return S_OK;
}

static void saveFile(std::unique_ptr<SaveRequest> item) {
    wstring name;
    HRESULT hr = beginSave(item->args.Get(), name);
    if (FAILED(hr)) {
        item->args->put_Cancel(TRUE);
        postStatus(hr == HRESULT_FROM_WIN32(ERROR_CANCELLED) ? L"cancelled:" : L"failed:", name);
        --pendingSaves;
    }
    item->deferral->Complete();
}

static void fitWindow() {
    if (!controller) return;
    RECT bounds{};
    GetClientRect(window, &bounds);
    controller->put_Bounds(bounds);
}

static HRESULT setupBrowser() {
    CHECK(controller->get_CoreWebView2(&browser));
    ComPtr<ICoreWebView2Settings> settings;
    CHECK(browser->get_Settings(&settings));
    settings->put_IsStatusBarEnabled(FALSE);
    settings->put_AreDevToolsEnabled(FALSE);
    settings->put_AreDefaultContextMenusEnabled(FALSE);
    settings->put_IsZoomControlEnabled(FALSE);
    settings->put_IsWebMessageEnabled(TRUE);
    ComPtr<ICoreWebView2Settings3> keys;
    CHECK(settings->QueryInterface(IID_ICoreWebView2Settings3,
          reinterpret_cast<void**>(keys.GetAddressOf())));
    CHECK(keys->put_AreBrowserAcceleratorKeysEnabled(FALSE));
    ComPtr<ICoreWebView2Settings6> gestures;
    if (SUCCEEDED(settings->QueryInterface(IID_ICoreWebView2Settings6,
                          reinterpret_cast<void**>(gestures.GetAddressOf())))) {
        gestures->put_IsPinchZoomEnabled(FALSE);
        gestures->put_IsSwipeNavigationEnabled(FALSE);
    }
    EventRegistrationToken token{};
    auto noPopups = [](ICoreWebView2 *, ICoreWebView2NewWindowRequestedEventArgs *args) {
        return args->put_Handled(TRUE);
    };
    CHECK(browser->add_NewWindowRequested(EVENT(ICoreWebView2NewWindowRequestedEventHandler,
          noPopups), &token));
    CHECK(browser->add_NavigationStarting(EVENT(ICoreWebView2NavigationStartingEventHandler,
          blockNavigation), &token));
    CHECK(browser->add_WebMessageReceived(EVENT(ICoreWebView2WebMessageReceivedEventHandler,
          receivedMessage), &token));
    CHECK(browser->add_WebResourceRequested(EVENT(ICoreWebView2WebResourceRequestedEventHandler,
          serveResource), &token));
    CHECK(browser->AddWebResourceRequestedFilter(L"https://*",
          COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL));
    CHECK(browser->AddWebResourceRequestedFilter(L"http://*",
          COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL));
    ComPtr<ICoreWebView2_4> downloads;
    CHECK(browser->QueryInterface(IID_ICoreWebView2_4,
          reinterpret_cast<void**>(downloads.GetAddressOf())));
    CHECK(downloads->add_DownloadStarting(EVENT(ICoreWebView2DownloadStartingEventHandler,
          startDownload), &token));
    fitWindow();
    CHECK(controller->put_IsVisible(!IsIconic(window)));
    controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
    return browser->Navigate(AppUrl);
}

static HRESULT gotController(HRESULT hr, ICoreWebView2Controller *view) {
    if (SUCCEEDED(hr) && view) {
        controller = view;
        hr = setupBrowser();
    }
    if (FAILED(hr) || !view) failure(hr);
    return S_OK;
}

static HRESULT gotEnvironment(HRESULT hr, ICoreWebView2Environment *env) {
    if (SUCCEEDED(hr) && env) {
        environment = env;
        hr = env->CreateCoreWebView2Controller(window,
            EVENT(ICoreWebView2CreateCoreWebView2ControllerCompletedHandler, gotController));
    }
    if (FAILED(hr) || !env) failure(hr);
    return S_OK;
}

static HRESULT startBrowser() {
    LPWSTR local = nullptr;
    CHECK(SHGetKnownFolderPath(FOLDERID_LocalAppData, KF_FLAG_CREATE, nullptr, &local));
    wstring base = wstring(local) + L"\\QingHui";
    CoTaskMemFree(local);
    if (!CreateDirectoryW(base.c_str(), nullptr) && GetLastError() != ERROR_ALREADY_EXISTS)
        return HRESULT_FROM_WIN32(GetLastError());
    HMODULE module = loadRuntime(base);
    if (!module) return HRESULT_FROM_WIN32(ERROR_MOD_NOT_FOUND);
    auto entry = GetProcAddress(module, "CreateCoreWebView2EnvironmentWithOptions");
    if (!entry) return HRESULT_FROM_WIN32(ERROR_PROC_NOT_FOUND);
    decltype(&CreateCoreWebView2EnvironmentWithOptions) create;
    memcpy(&create, &entry, sizeof(create));
    return create(nullptr, (base + L"\\WebView2").c_str(), nullptr,
        EVENT(ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler, gotEnvironment));
}

struct WindowFrame {
    LONG_PTR style;
    WINDOWPLACEMENT placement;
};

static bool restoreFrame(const WindowFrame &frame) {
    // Let SetWindowPlacement restore maximization and the normal restore rectangle.
    if (!SetWindowLongPtrW(window, GWL_STYLE, frame.style & ~WS_MAXIMIZE)) return false;
    if (!SetWindowPlacement(window, &frame.placement)) return false;
    return SetWindowPos(window, nullptr, 0, 0, 0, 0, SWP_FRAMECHANGED | SWP_NOMOVE |
                        SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
}

static bool coverMonitor(HMONITOR monitor) {
    MONITORINFO info{};
    info.cbSize = sizeof(info);
    if (!GetMonitorInfoW(monitor, &info)) return false;
    const RECT &r = info.rcMonitor;
    return SetWindowPos(window, nullptr, r.left, r.top, r.right - r.left, r.bottom - r.top,
                        SWP_FRAMECHANGED | SWP_NOZORDER | SWP_NOACTIVATE);
}

static bool setFullscreen(bool enable) {
    static WindowFrame windowed{};
    if (enable == isFullscreen(window)) return true;
    WindowFrame before{};
    before.style = GetWindowLongPtrW(window, GWL_STYLE);
    before.placement.length = sizeof(before.placement);
    if (!before.style || IsIconic(window) || !GetWindowPlacement(window, &before.placement))
        return false;

    if (enable) {
        // Restoring a maximized window may move it back to a different monitor.
        windowed = before;
        auto monitor = MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST);
        if (IsZoomed(window)) ShowWindow(window, SW_RESTORE);
        constexpr LONG_PTR remove = WS_CAPTION | WS_THICKFRAME | WS_MAXIMIZEBOX | WS_MAXIMIZE;
        LONG_PTR style = (before.style & ~remove) | WS_POPUP;
        if (SetWindowLongPtrW(window, GWL_STYLE, style) && coverMonitor(monitor)) return true;
    } else if (restoreFrame(windowed)) {
        return true;
    }
    // Either step can fail after changing the frame. Report the actual style after rollback.
    restoreFrame(before);
    return false;
}

static LRESULT CALLBACK procedure(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
    switch (msg) {
    case WM_TIMER:
        if (wp == pdf::Timer && FAILED(pdf::tick())) pdf::error(pdf::task.id);
        return 0;
    case WM_GETMINMAXINFO: {
        if (isFullscreen(hwnd)) return 0;
        auto mm = reinterpret_cast<MINMAXINFO*>(lp);
        UINT dpi = GetDpiForWindow(hwnd);
        mm->ptMinTrackSize = {MulDiv(840, dpi, 96), MulDiv(540, dpi, 96)};
        return 0;
    }
    case WM_DPICHANGED: {
        auto box = reinterpret_cast<RECT*>(lp);
        if (isFullscreen(hwnd)) {
            if (!IsIconic(hwnd) && !coverMonitor(MonitorFromRect(box, MONITOR_DEFAULTTONEAREST)))
                reportFullscreen(false);
        } else {
            SetWindowPos(hwnd, nullptr, box->left, box->top, box->right - box->left,
                         box->bottom - box->top, SWP_NOZORDER | SWP_NOACTIVATE);
        }
        // Two monitors may have the same logical viewport at different DPIs.
        if (browser) browser->PostWebMessageAsString(L"scale-changed");
        return 0;
    }
    case WM_DISPLAYCHANGE:
        if (isFullscreen(hwnd) && !IsIconic(hwnd) &&
            !coverMonitor(MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST)))
            reportFullscreen(false);
        break;
    case WM_SIZE:
        if (controller) {
            controller->put_IsVisible(wp != SIZE_MINIMIZED);
            if (wp != SIZE_MINIMIZED) fitWindow();
        }
        return 0;
    case WM_MOVE:
        if (controller) controller->NotifyParentWindowPositionChanged();
        return 0;
    case WM_SETFOCUS:
        if (controller) controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
        return 0;
    case FullscreenMessage:
        reportFullscreen(setFullscreen(wp != 0));
        return 0;
    case MinimizeMessage:
        ShowWindow(hwnd, SW_MINIMIZE);
        return 0;
    case SaveMessage:
        saveFile(std::unique_ptr<SaveRequest>(reinterpret_cast<SaveRequest*>(lp)));
        return 0;
    case ErrorMessage: {
        WCHAR text[300];
        swprintf_s(text, L"无法启动编辑器（0x%08X）。\n\n请检查 Microsoft Edge WebView2 运行时是否已安装，并确认当前账户可写入本地应用数据目录。", static_cast<unsigned>(wp));
        MessageBoxW(hwnd, text, Title, MB_ICONERROR);
        DestroyWindow(hwnd);
        return 0;
    }
    case ExitMessage:
        if (!exitRequested) return 0;
        exitRequested = false;
        if (!pendingSaves) {
            DestroyWindow(hwnd);
            return 0;
        }
        [[fallthrough]];
    case WM_CLOSE:
        if (pendingSaves) {
            MessageBoxW(hwnd, L"文件正在保存，请稍后再关闭。", Title, MB_ICONINFORMATION);
            return 0;
        }
        if (dirty || isFullscreen(hwnd)) {
            if (IsIconic(hwnd)) ShowWindow(hwnd, SW_RESTORE);
            if (browser && SUCCEEDED(browser->PostWebMessageAsString(L"confirm-exit"))) {
                exitRequested = true;
                return 0;
            }
            // Last resort if the WebView process has already failed.
            if (MessageBoxW(hwnd, dirty ? L"编辑器无法响应。工程还有未保存的更改，确定退出吗？"
                                       : L"编辑器无法响应，确定退出轻绘吗？",
                    Title, MB_ICONWARNING | MB_YESNO | MB_DEFBUTTON2) != IDYES) return 0;
        }
        DestroyWindow(hwnd);
        return 0;
    case WM_DESTROY:
        pdf::close();
        if (controller) controller->Close();
        browser.Reset();
        controller.Reset();
        environment.Reset();
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProcW(hwnd, msg, wp, lp);
}

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE, PWSTR, int show) {
    // There is one local recovery draft. A second writer would overwrite it.
    HANDLE instanceLock = CreateMutexW(nullptr, FALSE, L"Local\\QingHui.Editor.Singleton.1");
    if (instanceLock && GetLastError() == ERROR_ALREADY_EXISTS) {
        auto existing = FindWindowW(L"QingHui.Main", nullptr);
        if (existing) {
            if (IsIconic(existing)) ShowWindow(existing, SW_RESTORE);
            SetForegroundWindow(existing);
        }
        CloseHandle(instanceLock);
        return 0;
    }
    if (FAILED(RoInitialize(RO_INIT_SINGLETHREADED))) return 1;
    WNDCLASSW cls{};
    cls.lpfnWndProc = procedure;
    cls.hInstance = instance;
    cls.hIcon = LoadIconW(instance, MAKEINTRESOURCEW(1));
    cls.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    cls.hbrBackground = reinterpret_cast<HBRUSH>(COLOR_WINDOW + 1);
    cls.lpszClassName = L"QingHui.Main";
    if (!RegisterClassW(&cls)) return 1;
    window = CreateWindowExW(0, cls.lpszClassName, Title,
                  WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN,
                  CW_USEDEFAULT, CW_USEDEFAULT, CW_USEDEFAULT, CW_USEDEFAULT,
                  nullptr, nullptr, instance, nullptr);
    if (!window) return 1;
    ShowWindow(window, show == SW_SHOWNORMAL ? SW_SHOWMAXIMIZED : show);
    if (!IsIconic(window)) setFullscreen(true);
    UpdateWindow(window);
    HRESULT hr = startBrowser();
    if (FAILED(hr)) failure(hr);
    MSG m{};
    while (GetMessageW(&m, nullptr, 0, 0) > 0) {
        TranslateMessage(&m);
        DispatchMessageW(&m);
    }
    RoUninitialize();
    if (instanceLock) CloseHandle(instanceLock);
    return static_cast<int>(m.wParam);
}
