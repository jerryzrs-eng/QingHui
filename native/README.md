# 轻绘 Windows 宿主

轻绘面向 Windows 11 x64。发布时只需分发 `QingHui.exe`。程序无需管理员权限，无安装向导，无本地服务器。运行依赖通常随 Windows 11 提供的 [Microsoft Edge WebView2 Evergreen 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。精简系统如果缺少该组件，请先从微软安装 x64 运行时。

首次启动会把随 EXE 打包的微软加载器写入 `%LOCALAPPDATA%\QingHui`。每次启动都会核对加载器与内嵌文件是否一致。WebView2 用户资料、缓存和本机草稿保存在同一目录的 `WebView2` 子目录中。移动到其他电脑之前，请手动保存并复制 `.qinghui` 工程。彻底清理本机数据时，先备份工程，再关闭所有轻绘窗口并删除上述目录。

## 启动与画布资源

- 桌面版正常启动时，宿主在初始化 WebView2 之前切入全屏。前端优先恢复本机草稿，没有草稿时打开深色点阵无限画布。按 F11 可切换到编辑布局。最近使用的 12 种形状及两种布局各自的形状库浏览位置保存在当前 WebView2 用户资料的 `localStorage` 中，独立于工程文件。
- 无限画布使用 `infinite.js` 按 1024 × 1024 个画布像素分块索引对象。渲染时查询当前视野，向外多预取一圈。空白区域无需分配额外画布，平移到远处会释放已离开预取范围的图片解码引用。工程中的对象和压缩原图仍在内存中，实际内存占用也受 WebView2 缓存与垃圾回收影响。
- 白板画布列表使用 `IntersectionObserver` 追踪可见行，每张缩略图的绘制缓冲区至多 168 × 96 像素。仅绘制预览范围内的对象，复用主画布已有图片，其他图片逐张解码，绘制后关闭临时位图。行离开列表或菜单关闭时取消待绘任务并释放画布。
- 无限画布默认导出当前视野。导出全部内容时，按可见对象的范围向四周各扩展 16 个画布像素，按绘制顺序解码所需图片。输出上限为 3200 万像素，单边不超过 32767 像素，超限时下调无限画布的导出比例。

## PDF 试卷导入

- 桌面版从文件选择器或拖放的本地 PDF 取得 WebView2 File 对象。宿主只接受这份对象，不接收脚本指定的文件路径。通过 Windows.Data.Pdf 异步加载和渲染，使用只读共享缓冲区传送单张 PNG。原 PDF 和路径不进入工程。无需另带 PDF 运行库。浏览器备用版仍可打开已导入题图的工程并导出 PDF。
- `pdf.h` 只声明 MinGW 缺少的 WinRT 接口槽位。Windows 与交叉构建均链接系统的 RuntimeObject 和 Shcore。使用 WebView2 的附加对象和共享缓冲区接口，请保持运行时已更新。可参见 [WebView2 文件传递](https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/javascript/webview#postmessagewithadditionalobjects) 与 [Windows PDF 接口](https://github.com/microsoft/windows-rs/blob/master/crates/libs/windows/src/Windows/Data/Pdf/mod.rs)。
- `pdf_import.py` 模拟宿主，验证触控框题、快速点按、页码、深色适配、极小缩放、批量撤销和中途取消。发行前还应在独立 WebView2 用户资料中运行 EXE，检查实际 PDF 的翻页、选区、取消后文件释放及损坏文件提示。
- `materials.py` 用两个独立配置迁移可编辑电路。素材库位于独立的 `qinghui-materials` IndexedDB。复制 EXE 不会携带素材，需要导出 `.qhlib`。清除本机资料前请先另存工程和素材。
- `recovery.py` 验证定时恢复、容量淘汰和事务失败。历史索引和副本保留在现有草稿数据库，不改变原版的当前草稿和上一份草稿键。 `print.py` 检查 PDF 目录、分页、白底、课前状态、批注与取消。

## 在 Windows 11 x64 上构建

先确保命令行能调用 Python 3（`py -3` 或 `python`）。在项目根目录运行 `.\build.bat`，也可以在允许执行脚本的 PowerShell 里运行 `.\build.ps1`。批处理使用 Windows 自带的 PowerShell 5.1，不修改系统执行策略。路径可以包含中文和空格。

1. 首次构建从 Node.js 官网、w64devkit 的 GitHub Releases 和微软 NuGet 下载 Node.js 24.24.0（含 npm）、w64devkit 2.12.1（MinGW-w64 x64）和 Microsoft.Web.WebView2 1.0.2903.40。脚本先核对固定的 SHA-256，再用 Windows 自带的 tar 解包。
2. npm 根据 `package-lock.json` 安装 esbuild 和 Lucide。前端依赖、编译工具和临时文件放在 `%LOCALAPPDATA%\QingHui-build`，避免 OneDrive 同步大量小文件。可用 `.\build.bat -Cache D:\QingHui-build` 指定其他缓存目录。工具和依赖齐备后，同一版本可离线重建。
3. `build.js` 将脚本、样式和海报打包到 `dist\index.html`。windres 和 g++ 将页面、图标、清单、许可证及微软加载器嵌入宿主，静态链接 C++ 运行库。`native/verify.py` 校验通过后才复制到 `dist\QingHui.exe`。若提示文件占用，先关闭对应的轻绘窗口。

### 测试

安装 `playwright Pillow PyMuPDF` 后执行 `.\build.bat -Test`，会先校验 EXE，再运行 `tests/` 中的 164 项 Node 单元测试及 56 组浏览器回归。测试使用独立的浏览器配置，模拟原生消息。

- `long_class.py` 覆盖密集、分散和跨页笔迹，检查 5,000 笔后连续撤销和重做 50 次、重启恢复。计时只包含同步事件处理，不包含屏幕显示延迟。测试中记录的内存是垃圾回收后的 JS 堆。
- `drafts.py` 注入存储空间不足、事务中断和损坏草稿，检查回滚、上一份草稿、未保存提示及连续书写的定时保存。`protection.py` 检查白板锁定、解锁、清理范围、擦除和混合历史。
- 另行运行 `py -3 -X utf8 tests/class_session.py` 可按实际时间试写 45 分钟，共 5 页、5,400 笔，穿插翻页、平移、撤销和自动保存，最后重载核对全部内容。加 `--fast` 可缩短批次之间的等待。两种方式均使用合成输入。

- `text.py`、`shapes.py`、`files.py`、`library.py`、`interface.py` 和 `connections.py` 覆盖原有编辑、工程读写和导出。形状库测试逐个插入全部预设，保存、重开并导出透明 PNG。
- `whiteboard.py`、`curves.py` 和 `gestures.py` 覆盖布局切换、退出确认、橡皮擦、函数曲线、特殊角吸附及拖动复制。
- `quick.py` 验证触控菜单、混合选区和最近形状。`infinite.py` 验证跨区书写、位图释放与重新解码、视野恢复、旧页兼容和两种导出范围。
- `multitouch.py` 模拟多点触摸和触控笔，检查手势接管、两指中心定位、取消和防误触。`pages.py` 检查列表侧滑、右键、合并翻页按钮和 10 秒撤销删除。实机测试时还需确认屏幕驱动能分别上报笔和手指。
- `page_order.py` 检查鼠标拖动和触摸长按排序、侧滑与上下滚动的区分、边缘自动滚动、取消、撤销重做和草稿恢复。
- `thumbnails.py` 检查无限页视野、有限页整页、可见行按需加载、排序时的缩略图归属，以及离屏和延迟返回的图片资源回收。
- `graph.py` 检查同一坐标系内多条曲线的添加、点选、独立编辑、拖动原点、截断、工程读写、删除撤销、白板触控和导出像素。
- `graph_transform.py` 检查单条曲线的框外拖动、独立缩放、还原、复制、撤销重做和旋转后的移动。`graph_eraser.py` 检查交叉处的两种擦除、坐标轴保护、移动原点后的缺口位置和文件往返。
- `graph_markers.py` 检查独立曲线吸附合并、截断和比例转换、长按标点、游标拖动、投影虚线、双曲线分支、文件往返及撤销。双指平移锁定缩放、缩放档位防抖和手势切换由 `multitouch.py` 验证。
- `teaching.py` 验证停笔规整、继续书写、双指打断、套索和加选，以及物理元件的参数、接线端点和工程读写。
- `vectors.py` 验证几何吸附、等距对齐、受力标注、正交分解和连接跟随。`ink_refine.py` 覆盖停笔调整及双指打断。`dock.py` 验证底栏自适应、四位数页码、跨屏 DPI 变化和窄屏菜单。

第七组 `tests/whiteboard.py` 覆盖白板切换、视图恢复、翻页、画笔、像素擦和对象擦、透明 PNG 和保存重开。测试模拟 WebView2 窗口消息，并在浏览器备用版验证全屏 API。桌面版需另行检查全屏、最小化和复原。

第八组 `tests/curves.py` 覆盖函数参数、显示范围、可恢复截断、旋转后的手柄操作、物理量轴名、渐近线分支、白板快选样式和工程读写。

第九组 `tests/gestures.py` 覆盖角度吸附、实时读数、悬浮工具栏、复制模式、取消拖动、Ctrl 拖动及白板小窗口布局。复制按钮的测试使用独立的剪贴板事件，不覆盖 Windows 剪贴板。

测试访问的是本地拦截的页面，浏览器使用独立配置。可通过环境变量 `CHROMIUM` 指定浏览器可执行文件。未指定时优先查找 PATH 上的 Chromium 和 Windows 的 Edge，也可用 `py -3 -m playwright install chromium` 准备 Playwright 自带的 Chromium。

Windows 上的剪贴板测试默认在页面内传递数据。仅在允许覆盖系统剪贴板时才设置 `QINGHUI_SYSTEM_CLIPBOARD=1`。测试不会操作 Windows 文件对话框。手工复测 EXE 时可在启动它的终端为 `WEBVIEW2_USER_DATA_FOLDER` 指定独立的空目录，避免覆盖日常草稿。请先退出其他轻绘实例。

## 在 Linux 上交叉编译

在项目根目录运行。依赖 Node.js、npm、MinGW-w64 的 x64 C++ 编译器和 windres、curl、unzip、sha256sum、Python 3。Debian 软件包名为 `g++-mingw-w64-x86-64-posix` 和 `binutils-mingw-w64-x86-64`。

```sh
npm ci
npm run build
bash native/build.sh
python3 native/verify.py
```

宿主脚本依次接受 HTML 输入、EXE 输出、ICO 图标三个可选路径。默认使用 `dist/index.html`、`dist/QingHui.exe`、`icon.ico`。首次构建会从官方 NuGet 下载 Microsoft.Web.WebView2 1.0.2903.40，核对 SHA-256 后缓存到 `~/.cache/qinghui-sdk`。微软许可证见 `WebView2-LICENSE.txt`，同时嵌入 EXE 资源。

`verify.py` 读取 PE 表，检查架构、图形子系统、导入库、DPI 清单、图标、版本、许可证、加载器哈希和 HTML 内容。每次更新前端后都要重新执行构建与校验。安装 Chromium 及上述 Python 测试依赖后可运行 `npm test`。

## 宿主接口

- 页面用 `fullscreen-on` 和 `fullscreen-off` 请求进入或退出白板，宿主在窗口线程切换边框，并以同名消息回传实际状态。切换失败另发 `fullscreen-error`。全屏使用所在显示器的完整边界，退出时恢复原窗口位置和最大化状态。`minimize` 最小化窗口，`close` 进入现有 WM_CLOSE 保存检查。

- 内置 HTML 使用固定来源 `https://qinghui.invalid/`，由进程内的 WebResourceRequested 回调直接提供。其他 HTTP 请求返回 404。跳转、弹窗、浏览器缩放与浏览器快捷键已禁用。
- 页面可调用 `window.chrome.webview.postMessage('dirty')` 标记未保存，成功保存后发送 `'clean'`。处于全屏白板或有未保存更改时，宿主拦截关闭请求并向页面发送 `confirm-exit`，由页面显示确认框并返回 `exit-cancelled` 或 `exit-confirmed`。宿主在 WebView2 回调返回后再关闭窗口，保存进行中仍会阻止退出。
- 页面通过 Blob 下载链接发起保存。宿主在 WebView2 回调之外打开 Windows 文件对话框，支持 qinghui、qhlib、png、jpg、jpeg、pdf。保存完成时，通过 WebView2 的 message 事件返回 `saved:` 加用户选定的文件名。取消或失败时返回 `cancelled:` 或 `failed:` 和当时的文件名。
- 建议发布前在 Windows 11 上分别复测无草稿启动、恢复有限页与无限页、F11 切换、远距离平移后回到原点、当前视野和全部内容导出。另需检查中文输入与文件名、剪贴板、跨屏 DPI、项目保存和恢复、取消导出以及未保存退出提示。
