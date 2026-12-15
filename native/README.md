# 轻绘 Windows 宿主

轻绘面向 Windows 11 x64。发布时只需分发 `QingHui.exe`。程序无需管理员权限，无安装向导，无本地服务器。运行依赖通常随 Windows 11 提供的 [Microsoft Edge WebView2 Evergreen 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。精简系统如果缺少该组件，请先从微软安装 x64 运行时。

首次启动会把随 EXE 打包的微软加载器写入 `%LOCALAPPDATA%\QingHui`。每次启动都会核对加载器与内嵌文件是否一致。WebView2 用户资料、缓存和本机草稿保存在同一目录的 `WebView2` 子目录中。移动到其他电脑之前，请手动保存并复制 `.qinghui` 工程。彻底清理本机数据时，先备份工程，再关闭所有轻绘窗口并删除上述目录。

## 在 Linux 上交叉编译

在项目根目录运行。依赖 Node.js、npm、MinGW-w64 的 x64 C++ 编译器和 windres、curl、unzip、sha256sum、Python 3。Debian 软件包名为 `g++-mingw-w64-x86-64-posix` 和 `binutils-mingw-w64-x86-64`。

```sh
npm ci
npm run build
bash native/build.sh
python3 native/verify.py
```

宿主脚本依次接受 HTML 输入、EXE 输出、ICO 图标三个可选路径。默认使用 `dist/index.html`、`dist/QingHui.exe`、`icon.ico`。首次构建会从官方 NuGet 下载 Microsoft.Web.WebView2 1.0.2903.40，核对 SHA-256 后缓存到 `~/.cache/qinghui-sdk`。微软许可证见 `WebView2-LICENSE.txt`，同时嵌入 EXE 资源。

`verify.py` 读取 PE 表，检查架构、图形子系统、导入库、DPI 清单、图标、版本、许可证、加载器哈希和 HTML 内容。每次更新前端后都要重新执行构建与校验。

## 宿主接口

- 内置 HTML 使用固定来源 `https://qinghui.invalid/`，由进程内的 WebResourceRequested 回调直接提供。其他 HTTP 请求返回 404。跳转、弹窗、浏览器缩放与浏览器快捷键已禁用。
- 页面可调用 `window.chrome.webview.postMessage('dirty')` 标记未保存，成功保存后发送 `'clean'`。关闭窗口时，宿主会根据该状态提示用户。
- 页面通过 Blob 下载链接发起保存。宿主在 WebView2 回调之外打开 Windows 文件对话框，支持 qinghui、png、jpg、jpeg、pdf。保存完成、取消或失败时，通过 WebView2 的 message 事件返回 `saved:`、`cancelled:` 或 `failed:` 加建议文件名。
- 建议发布前在 Windows 11 上复测中文输入与文件名、剪贴板、跨屏 DPI、项目保存和恢复、取消导出以及未保存退出提示。
