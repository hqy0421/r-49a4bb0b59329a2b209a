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

## 跨节名单接续

同一份稿里的编号名单（`kind: "list"` 且 `attrs.style: "number"`）可用接续属性标明它接续哪一份前节名单：

```json
{
  "id": "lb",
  "kind": "list",
  "attrs": {"style": "number", "continues": "la"},
  "children": []
}
```

- `continues` 的值通常是前一份编号名单的节点 `id`；也可以写前节的章节 `id`（取该节文档顺序中的第一份编号名单）或章节标题。来稿使用 `continues-from`、`continuation`、`continue-from`、`follows`、`predecessor`、`source-list` 等拼写时识别为同一标记，契约中均登记为引用属性。
- 排号时续号从前段最后一项之后起：前段 6 项（`la` 为 1–6），续段 2 项即排为 7、8。多个节依次相接时，沿整条合法链递归连续（6 + 4 + 3 得到 7–10、11–13），链上各名单自身的 `start` 不再决定续段起号。
- 链分析在 `audit/continuation.mjs` 的 `buildContinuationPlan(index, options)` 中完成；`Inspection` 构造时运行并把诊断并入拒收理由，`projectUnit()` 把本节每个名单的实际首号放在投影的 `numbering` 中，`press/compose.mjs` 据此生成前缀。
- 以下情况续段隔离（产生 `continue-*` 拒收理由，本节不可取样、交印被拦），没有接续标记的普通名单一律照旧按自身 `start` 单排：
  - `continue-missing`：接续标识在本稿中不存在；
  - `continue-target`：目标不是编号名单（如标题、项目符号名单）；
  - `continue-order`：前段在稿树先序中排在本名单之后（包括前段被移动到后节）；
  - `continue-cycle`：接续图出现回环（环上及指向环的续段都隔离）；
  - `continue-blocked`：链上任一前段章节未通过当前版别核校（含常规结构/文字/属性拒收与换版后的规格不符）。
- 两位数上限按整条链的实际末号判定：链末号超过 99 时报告 `continue-overflow` 并退件，即使链上每份名单各自的 `start + 项数 - 1` 都不超过 99。处理方式是缩短或拆分整条链，或移除接续标记让该名单恢复自身起号；核校队列的对应理由会给出「移除接续属性」的校改建议，闭环后即可重新取样交印。
- 「取样与交印」面板的「跨节名单接续」表展示每节名单的标记、整条链号段、本名单号码与状态；「底稿」节点检视器展示同一链信息。工作台快照与本地回放保留续号校样和印次。

## 入口和数据

- `web/app.mjs` 负责窗口导航、作业提交和显示。
- `desk/workspace.mjs` 的 `Workspace.execute()` 是校改、换版、取样与交印入口。传入作业 `type`、当前 `revision` 和该作业的参数。
- `audit/inspect.mjs` 的 `Inspection` 核对稿树和版别，并运行 `audit/continuation.mjs` 的接续链分析；`audit/projection.mjs` 的 `projectUnit()` 生成可排字的章节结构与续号表。
- `press/compose.mjs` 按投影 `numbering` 排名单前缀；`press/packet.mjs` 的 `deliveryPacket()` 从印次生成允许输出和版页。它可与实际留存印次核对。
- 浏览器按站点本地保存作业记录。目录内的 `samples/reed.json` 是自制样稿，工作台使用固定页面元素和纯文本显示内容。浏览器清理该站点数据后，重新打开会使用初始样稿。
