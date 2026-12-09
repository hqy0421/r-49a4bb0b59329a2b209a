# MarkupContract

本机富文本契约校验台。编校员读入结构化稿件，按当期版别处理拒收理由，排字员从合规章节制作校样并登记交印。交印后可下载结构化印张，也可与本机留存印次核对。

## Windows 本机运行

需要 Node.js 22 或更新版本。项目使用 Node.js 自带运行库，浏览器只加载本机静态文件。

```powershell
npm ci
npm test
npm run build
npm start
```

在浏览器打开 [本机工作台](http://127.0.0.1:4176/)。为另一个进程改端口时，在启动前设置 `$env:PORT`。关闭服务可在运行窗口按 Ctrl+C。

```powershell
npm run test:browser
```

此命令使用默认安装路径的 Chrome。使用合适的其他安装时可为 `CHROME_BIN` 设置 Chromium 可执行文件路径。探针要求先构建，临时使用随机回环端口及隔离浏览器配置，输出 Chrome 版本、作业时序、资源记录、校样行和断言结果。

## 走一遍样稿

1. 在底稿选择「岸线抄录」，打开「取样交印」。此时可查看隔离原因，取样与交印不可用。
2. 点「文字校核接件」，选择 `align 改为 start`。它会消除 `quay-p` 的属性拒收理由，再点「取样交印」制作校样并交印。
3. 进入「版别试校」，比较袖珍本与当前编校大样。切换到袖珍本后，「图册附记」中的面板和分隔线规格会产生新的拒收理由。
4. 进入「印次记录」查看已交印的原版印张。下载 JSON 后可粘贴到「核对已下载印张」，工作台按本机印次逐项核对。
5. 在「底稿」可用搜索定位节点，单独试校一个操作，也可编辑整份 JSON 后先核对差异。样稿的信封有 `key`、`title` 和 `root`。树节点有 `id`、`kind`，按需要带 `attrs`、`text`、`children`。

## 入口和数据

- `web/app.mjs` 负责窗口导航、作业提交和显示。
- `desk/workspace.mjs` 的 `Workspace.execute()` 是校改、换版、取样与交印入口。传入作业 `type`、当前 `revision` 和该作业的参数。
- `audit/inspect.mjs` 的 `Inspection` 核对稿树和版别；`audit/projection.mjs` 的 `projectUnit()` 生成可排字的章节结构。
- `press/packet.mjs` 的 `deliveryPacket()` 从印次生成允许输出和版页。它可与实际留存印次核对。
- 浏览器按站点本地保存作业记录。目录内的 `samples/reed.json` 是自制样稿，工作台使用固定页面元素和纯文本显示内容。浏览器清理该站点数据后，重新打开会使用初始样稿。
