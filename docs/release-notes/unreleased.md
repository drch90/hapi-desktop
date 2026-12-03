# 尚未发布的更新

当前源码版本号为 1.0.28，对齐 HAPI v0.37.0，见 [1.0.28 版本说明](v1.0.28.md)。Markdown 排版修复、工作区图片预览和此前 v0.36.7 对齐分别见 [1.0.27](v1.0.27.md)、[1.0.26](v1.0.26.md) 和 [1.0.25](v1.0.25.md)。公开发布状态以 [GitHub Releases](https://github.com/drch90/hapi-desktop/releases) 为准。

当前消息操作栏沿用 1.0.8 的行为：用户和 Agent 消息均采用 0.5 秒隐藏缓冲，用户按钮完整位于气泡下方。下方 1.0.7 的 1 秒缓冲及 24px 用户消息间隔是历史记录，已由 1.0.8 替代。

## HAPI v0.37.0 对齐（1.0.28）

- 会话组按主会话和成员嵌套显示，兼容搜索、置顶和标签定位。解散时先确认成员归档，再归档主会话；失败和响应丢失可重试，历史、草稿与工作树保留。
- 普通发送遵循 Hub 默认的排队／插入策略，运行中可显式“排队到下一轮”。旧 Hub、原生命令、定时和确认不存在后的重试保持排队，沿用原消息身份。
- 显示新版 runner 的磁盘已用、总量与可用空间；修正 Codex 子会话历史状态、逐文件补丁、Antigravity 原生用量及 Cursor 选项回显和自由输入能力。
- 保留新建模型/权限记忆、默认折叠、历史加载量和旧 Hub/Hermes 历史兼容；新 Hub 的 CLI 能力清单决定新建入口。桌面文案覆盖七种语言。

来源和保留差异见 [v0.37.0 对齐记录](../upstream-alignment.md#hapi-v0370-兼容对齐)，验证及本机安装包见 [1.0.28](v1.0.28.md)。

## Markdown 排版与代码示例（1.0.27）

- Agent 回复和 Markdown 文件预览现在按 `<br>` 换行，表格中的名称与型号说明可分行显示。上下标、按键等常用行内排版标签在聊天、长文预览和分享中也可正常显示。长文预览会保留不支持的 HTML 正文。[Markdown 使用说明](../markdown.md#其他格式)
- 修复中文括号或引号紧接后文时，加粗、斜体和双波浪线删除线标记露出或范围错位的问题。
- 修复 `<code>` 示例里的 `**`、反引号和 `<br>` 被当成排版，以及 `<pre>` 代码行缩进丢失的问题。显示和复制代码块时会保留空行、Tab 和示例里的表格分隔线。[代码写法](../markdown.md#代码)

## 聊天中的 Markdown 图片（1.0.26）

- Agent 回复、历史消息及放大阅读可直接显示会话工作区内的图片，点击缩略图可放大并切换到下一张。工作区内的 `file:///` 原图链接在文件栏打开。
- Markdown 文件预览按文档目录解析相对图片。聊天和文件预览均通过所属会话读取，每张内嵌图最多 10 MiB，读取失败可重试。使用示例见 [工作区图片](../markdown.md#工作区图片)。

## HAPI v0.36.7 兼容修复

- 接收新版会话派生工作与多任务心跳字段，修复合法 SSE 更新误触发全量同步。列表、标签和输入栏正确显示仍在执行的工作，保留原生优先插入的就绪限制。
- 首次读取时也保留请求期间的新设置与版本化状态；重连时核实活动时间戳相同的冲突，避免旧心跳把正在处理的会话显示为空闲，或把停止的会话重新显示运行。再次进入非归档离线会话时重新确认状态。
- 新增按会话“将输入翻译成英语”开关，读取 Hub 默认值，保存后以远端确认值为准；兼容旧 Hub，失败可刷新或重试。错误详情可用键盘滚动，窄双栏和最大字号下仍保留刷新与发送入口。
- 翻译消息默认显示完整原文，可切换实际发送译文；复制、放大和分享使用当前所见文本，大纲与排队编辑保留原文，翻译失败明确提示原文已发送。桌面文案覆盖七种语言。

来源、同步范围与保留行为见 [v0.36.7 对齐记录](../upstream-alignment.md#hapi-v0367-兼容对齐)，使用方式见 [输入翻译](../usage.md#输入翻译)。按本次授权升级为 1.0.25、本机打包并推送源码；安装包与轻量覆盖记录统一见 [版本说明](v1.0.25.md)。同级 Hub/runner 不在本次交付范围。远端已移除 Actions 构建发布工作流，当前推送源码或标签均不自动构建和公开发布；下方旧版本的工作流说明保留为历史记录。

初次对齐验证结果（审查修复后的增量验证另记于下方）：

- `bun run typecheck`、`bun run build` 与本次手写源码/来源 JSON 的 Prettier 检查通过；Electron 使用最终生产构建。
- 桌面定向单元/组件测试分两组通过：下方第一组 4 个文件、111 项，第二组 7 个文件、109 项，其中翻译测试重复 10 项。修改错误提示和布局后，翻译组件 10 项再次通过；不将重复执行累加为独立覆盖。
- `bun run test --project hapi-contract`：43 个文件、1,129 项通过。`node scripts/limit-cpu.mjs bun run --cwd vendor/hapi/shared test`：29 个文件、390 项通过。
- Electron 共 7 个不同用例通过：新增 4 项，以及既有的队列取消确认、取消期间新草稿、系统消息与模型错误展示 3 项。覆盖真实 IPC/SSE、发送、刷新、重载、复制和放大阅读，核对 920×640、最大字号、单双栏、深浅主题和法语；保存失败时刷新/发送按钮可操作，错误详情支持键盘滚动。截图在本机 `build/upstream-v0367/`。
- `bun run i18n:sync`：七种语言各 396 个键，无缺失。来源刷新与还原校验通过：993 个文件摘要一致，215 个补丁文件精确反向还原和正向重放。原基线与此前九份 backport 内容保持不变，13 个本次参考文件与源提交一致。

桌面定向命令：

```sh
bun run test --project desktop tests/session-sync.test.ts tests/input-translation.test.tsx tests/hub.test.ts tests/state.test.ts
bun run test --project desktop tests/input-translation.test.tsx tests/markdown.test.tsx tests/markdown-share.test.tsx tests/composer-commands.test.ts tests/message-batching.test.ts tests/navigation.test.ts tests/session-search.test.tsx
```

Electron 与来源命令：

```sh
xvfb-run -a bun run test:e2e tests/upstream-v0367.e2e.ts tests/upstream-v0364.e2e.ts tests/desktop.e2e.ts --grep 'derived work|translation settings|translated messages|editing a translated|Hub system notices|queue edit restores|queue edit keeps a draft' --max-failures=1
xvfb-run -a bun run test:e2e tests/upstream-v0367.e2e.ts --grep 'translated messages|editing a translated' --max-failures=1
node scripts/limit-cpu.mjs bun scripts/refresh-upstream-patch.mjs /root/workspace/hapi
node scripts/limit-cpu.mjs bun scripts/verify-upstream.mjs
```

Electron 第一条在最终构建下通过 5 项后遇到亚像素可见比例断言失败；改为测量实际裁切量并允许 1 CSS 像素舍入误差，保留真实点击校验，第二条完成剩余 2 项。过程中修复了测试定位/滚动方式与实际的长错误提示溢出，不改动已有自动跟随行为。

所有测试、构建、类型及来源检查均限制整棵进程树最多 2 CPU，重型任务串行。首次 Electron 运行因沙箱禁止 `127.0.0.1` 监听而未进入断言，获准本机监听后完成验证；来源脚本使用 Bun 执行以避免沙箱中的 Node `spawnSync git EPERM`。本次为 Linux/Xvfb 与模拟 Hub 验证，翻译响应使用受控 fixture，未调用真实翻译提供方，也未进行 Windows 实机或真实 Hub/runner 验证。

审查修复后的增量验证：

- 将首次读取丢失版本化更新、同活动时间戳旧心跳覆盖新工作状态纳入正式回归。`session-sync.test.ts` 增加 6 项，修复前共 15 项中 4 项失败，修复后全部通过；覆盖重复重放、核实期间的版本保留、团队清空、已读状态和相同后台任务快照不多发请求。
- `bun run typecheck`、`bun run build` 通过。`bun run test --project desktop tests/session-sync.test.ts tests/input-translation.test.tsx tests/message-batching.test.ts`：3 个文件、35 项通过；`bun run test --project hapi-contract vendor/hapi/web/src/lib/sessionPatch.fixtures.test.ts`：54 项通过。
- 下方 Electron 命令使用重新构建的应用，4 项全部通过：新增的首次读取设置更新、旧心跳与新轮次交错，以及原有的派生工作、翻译保存失败/等待验证。模拟 Hub 在捕获 REST 快照后阻塞响应，并确认 SSE 已通过主进程/preload 到达窗口，再释放请求。
- 已重新执行上述来源刷新、还原/重放命令，993 个文件、215 个补丁文件通过。共享读取器与补丁投影的本地修正已登记，13 个原始参考摘要不变。其余未受影响验证沿用初次对齐结果；本次仍限制 2 CPU、重型任务串行，未增加 Windows 或真实 Hub/runner 验证。

```sh
xvfb-run -a bun run test:e2e tests/session-read.e2e.ts tests/upstream-v0367.e2e.ts --grep 'first session read|equal-clock heartbeat|derived work|translation settings' --max-failures=1
```

## HAPI v0.36.4 兼容对齐（1.0.24）

- 同步新增会话身份和模型错误 metadata，保留旧 Hub 的缺省字段兼容；Cursor 问题正确归类为待回答。
- 问答保留迟到的自由输入限制，问题标题与等待状态更明确；修复翻译替换按钮文本导致提交异常，继续保留桌面备注、草稿和远端确认锁。
- DSH 会话设置接入原生思考档位，OpenCode 默认项去重；失败继续展示服务端确认值。
- Hub 任务唤醒单独显示为系统消息；Cursor 模型错误和服务端重发事件不再被隐藏，原始错误可展开查看。
- 消息管线保留 Codex 生成统计与 Antigravity 轮次数据，不改变桌面首屏数量、历史补载量、默认折叠和文章布局。

完整来源、保留差异与未接入功能见 [上游对齐记录](../upstream-alignment.md#hapi-v0364-兼容对齐)。按本次打包授权升级为 1.0.24；实际验证结果和交付校验统一记录在 [版本说明](v1.0.24.md)。

## HAPI v0.34.6 兼容对齐

- 对齐新版发送中回执与队列读回，确认前保持编辑、取消和重试锁定；断线恢复同时补齐遗漏消息和原地更新的工具调用，保留历史分页，并防止旧请求覆盖新结果。
- 兼容附属任务的版本化会话事件，支持选项问答禁止自填、跳过问题、忽略非阻塞问答和历史取消状态；等待远端确认时锁定重复操作，失败保留答案。修复最大字号、窄双栏下较长取消文案挤出提交按钮的问题，操作区按栏宽换行。
- 修正 OpenCode 小写工具名、命令输入、终端输出和文件读取展示；同步新轮次摘要解析及空思考内容的工具分组修复。
- Copilot/Kimi 会话设置从远端发现当前模型的思考档位，切换模型后重新发现；未发现的档位不发送，不影响模型选择。
- 取消 Agent 内部子任务消息引起的重复通知，保留真实会话结束、就绪、审批和问答提醒。新桌面文案覆盖七种语言。

来源为同级 HAPI `58565b47`（包含上游 v0.34.6），完整范围、保留行为与未接入功能见 [对齐记录](../upstream-alignment.md#hapi-v0346-兼容对齐)。原始 vendor 基线保持 `0239edf3`；未新增依赖或部署 Hub/runner。按交付请求纳入桌面 1.0.23，包级验证与覆盖升级见 [版本说明](v1.0.23.md)。

验证结果：

- `bun run typecheck`、`bun run build` 均通过；Electron 使用本次生产源码的构建。
- `bun run test --project hapi-contract`：38 个文件、947 项通过。其后新增的独立 `deliveryPending` 重新排队回归及涉及的共享改动，连同桌面测试按下方定向命令验证，11 个文件、210 项通过；自查移除新导入测试的多余类型断言后，`bun run test --project hapi-contract src/chat/reducer.test.ts` 的 25 项也通过。各组包含重复用例，不累加为独立测试总数。
- `node scripts/limit-cpu.mjs bun run --cwd vendor/hapi/shared test`：29 个文件、387 项通过。
- Electron 通过 `xvfb-run -a bun run test:e2e` 分批执行：`tests/upstream-compatibility.e2e.ts` 新增 6 项，`tests/native-steering.e2e.ts`、`tests/question-submission.e2e.ts`、`tests/session-models.e2e.ts` 共 11 项，合计 17 个不同用例通过。核对了窄单双栏、深浅主题、最大字号、法语长文案，以及 OpenCode 命令输出的实际界面和原文复制。
- `bun run i18n:sync`：七种语言各 382 个键，无缺失；本次桌面代码及来源 JSON 的 Prettier 检查通过。
- `node scripts/limit-cpu.mjs node scripts/refresh-upstream-patch.mjs ../hapi` 与 `node scripts/limit-cpu.mjs node scripts/verify-upstream.mjs`：992 个 vendor 文件摘要一致，209 个补丁文件精确还原、重放；本次 56 个参考文件的提交摘要和源工作树一致。普通文件 `git diff --check` 及文档链接检查通过。

最终定向单元/组件验证命令：

```sh
bun run test --project desktop \
  tests/state.test.ts tests/hub.test.ts tests/navigation.test.ts \
  tests/message-gap-recovery.test.ts tests/message-batching.test.ts \
  tests/agent-settings.test.tsx tests/notifications.test.ts \
  --project hapi-contract \
  src/components/ToolCard/AskUserQuestionFooter.test.tsx \
  src/components/ToolCard/ToolCard.test.ts \
  src/lib/message-window-delivery.test.ts \
  src/lib/queued-state-reconciliation.test.ts
```

测试、构建和类型检查的进程树均限制为 2 CPU，重型任务串行执行。Electron 在 Linux/Xvfb 下连接模拟 Hub，需要允许本机监听；这不是 Windows 实机或真实 Hub/runner 验证。检查过程中修复了取消文案导致的按钮溢出，并按桌面内联代码视图修正了工具详情测试的定位和换行断言，相关用例随后定向通过。

## 轻量覆盖升级与历史包清理（1.0.22）

- 兼容已有安装时默认提供轻量覆盖包，纳入仓库交付规则。生成流程核对两份已验证安装包的运行时、程序代码和外部资源；覆盖内容与已测试构建逐项比对。
- 提供基础版本与文件摘要校验、自动查找安装目录、备份、原子替换及恢复脚本；连续覆盖升级保留并验证兼容的基础可执行程序。
- 安装包与轻量包各自保留最新两份已验证产物；更早的轻量 ZIP 自动清理，历史基础关系、摘要、日志及源码证据继续保留。损坏或未知包保留并报告。

构建命令与兼容性核对见 [开发指南](../development.md#轻量覆盖升级)，升级与回退见 [使用指南](../usage.md#轻量覆盖升级)；本机产物与验证结果见 [1.0.22 版本说明](v1.0.22.md#本机安装包)。

## Markdown 数学公式（1.0.22）

- Agent 回复和文件预览支持 `$…$` 行内公式，分数、上下标等无需改写成括号分隔符。同行的 `$$…$$` 按独立公式排版，适用于列表计算步骤和引用。
- 普通金额、转义美元符号、行内代码和普通代码围栏保留文本；未完成的行内公式在结束符补齐后渲染，无效 TeX 保留可读内容。
- 放大阅读、长文后台预览和分享图片使用相同规则，复制保留完整原始 Markdown；用户消息继续按原文显示。

使用方式与美元符号边界见 [Markdown 使用说明](../markdown.md#公式)。

验证：`bun run typecheck`、`bun run build` 和本次 TS/TSX 的 Prettier 检查通过；以下定向验证通过 30 项单元／组件测试与 5 项 Electron 回归：

```sh
bun run test --project desktop tests/markdown-math.test.tsx tests/markdown.test.tsx tests/markdown-preview.test.tsx tests/markdown-share.test.tsx
xvfb-run -a bun run test:e2e tests/markdown-math.e2e.ts tests/desktop.e2e.ts --grep 'dollar math|same-line display equations|Markdown math, tasks|Markdown embedded code' --max-failures=1
```

以负分数乘整数的完整计算过程复现并修复 9 处行内公式缺失、3 处同行公式未独立排版的问题。检查覆盖金额、转义、代码、括号与 `math` 围栏、无效／流式公式、完整原文复制、放大阅读、文件与后台长文预览、分享图片，以及 920×640、最大字号、单栏／双栏和深浅主题。构建及测试串行执行，整个进程树限制为 2 个逻辑 CPU；Electron 初次启动受沙箱本地端口限制，调整执行权限后通过。使用 Linux / Xvfb 与模拟 Hub，未进行 Windows 实机验证。本次按请求纳入 1.0.22，产物记录见版本说明；实际渲染与界面截图位于本机 `build/markdown-math/`。

## 压缩报告默认折叠（1.0.21）

- Codex 等会话的上下文压缩报告对齐 Web：摘要默认折叠，标题与可用的 token 数始终显示；点击标题或使用键盘可展开完整 Markdown，再次进入会话或重载后恢复折叠。
- 空摘要不显示展开按钮；晚到的摘要默认折叠，后续 token 信息更新保留当前展开选择。沿用既有压缩记录合并与排队消息确认规则。

操作说明见 [使用指南：上下文与会话设置](../usage.md#通知上下文与会话设置)。本次按打包请求纳入 1.0.21，安装包校验与交付记录见 [版本说明](v1.0.21.md#本机安装包)。

核对来源为同级 HAPI `136c815c` 的 `CompactSummaryCard`，桌面入口为 [CompactSummary.tsx](../../src/renderer/components/CompactSummary.tsx)。`bun run typecheck`、`bun run build`、本次 TS/TSX 的 Prettier 检查及 `bun run test --project desktop tests/compact-summary.test.tsx` 的 5 项组件回归通过；另复用本轮已通过的 5 项文章分组测试结果。

Electron 共通过 3 项回归，覆盖压缩记录合并与排队确认、实时摘要与 token 更新、切回及重载、历史补载、回到最新消息、鼠标与键盘操作，以及 920×640、最大字号、单栏／双栏、深浅主题下的展开和滚动阅读。实际执行命令：

```sh
xvfb-run -a bun run test:e2e tests/compaction-summary.e2e.ts tests/alignment.e2e.ts --grep 'compaction' --max-failures=1
xvfb-run -a bun run test:e2e tests/compaction-summary.e2e.ts --grep 'historical compaction' --max-failures=1
```

首次启动受沙箱本地端口限制，调整测试执行权限后完成验证。历史用例补齐模拟分页配置，并补查窄栏滚动到报告末尾后定向复验通过，其余 2 项复用已通过结果。所有构建与测试均限制为 2 个逻辑 CPU、按组串行执行；Electron 使用 Linux / Xvfb 和模拟 Hub，未进行 Windows 实机验证。界面截图位于本机 `build/compaction-summary/`，展开截图使用 920×960 展示完整报告。

1.0.21 安装包已完成解包校验及归档，并在同一构建上通过 4 项 Electron 回归，包含压缩交互与界面版本号；大小、SHA-256、输入／输出比对及清理记录见 [1.0.21 版本说明](v1.0.21.md#本机安装包)。

## 工作区新建加号对齐（1.0.20）

- 新建加号固定在最右侧一列，数量放在左侧，不再随会话数量位数变化而横向移动。
- 目录名、数量、加号和折叠箭头共用首行高度；完整路径另起一行，避免按钮落在两行文字之间。
- 在 1.0.19 构建中复现约 13px 的横向错位；修复后类型检查、生产构建和 6 项 Electron 回归通过，覆盖 1／12／100 条会话、长路径、220px 侧栏、920×640、单栏／双栏、最大字号、深浅主题、法语与新建／复制／折叠交互。

操作说明见 [会话工作台](../usage.md#会话工作台)，新包与验证记录见 [1.0.20](v1.0.20.md)。

## 左侧会话列表精简（1.0.19）

- 按确认后的预览收紧顶部品牌与版本区域；会话状态行复用 Web 的 CLI 小图标，保留悬停名称和辅助技术可读名称。
- 历史工作区移除项目、机器装饰图标和机器名，保留目录名、完整路径、数量和新建加号；机器仍由顶部筛选框选择。
- 将复制路径移入工作区右键菜单，支持 Shift+F10、方向键、Enter 和 Escape；成功显示“已复制”，失败在菜单内提示并保留重试入口。搜索期间和机器离线时仍可复制，缺少路径时隐藏复制入口。

操作说明见 [会话工作台](../usage.md#会话工作台)。本次按打包请求纳入 1.0.19；新包验证及校验记录见 [版本说明](v1.0.19.md#本机安装包)，1.0.18 安装包保留原有内容。

验证：`bun run typecheck`、`bun run build` 和本次 TS/TSX/CSS 文件的 Prettier 检查通过；以下定向检查分别通过 38 项单元／组件测试和 10 项 Electron 回归：

```sh
bun run test --project desktop tests/navigation.test.ts tests/session-search.test.tsx
xvfb-run -a bun run test:e2e tests/sidebar.e2e.ts tests/desktop.e2e.ts --grep 'compact sidebar|workspace copy stays|workspace menus copy|workspace actions handle|workspace group menus|status sections separate|workspace group ordering|live sessions move individually|tab context operations|session search supports'
```

检查覆盖完整路径复制、失败重试、搜索／离线／缺少路径时的菜单、键盘焦点恢复、工作区创建与折叠、机器筛选及状态分区。实际界面检查覆盖 920×640、单栏／双栏、220px 侧栏、最大字号、深浅主题与法语长文案。构建及测试串行执行，进程树最多使用 2 个逻辑 CPU；Electron 使用 Linux / Xvfb 与模拟 Hub，未进行 Windows 实机验证。首轮测试被沙箱禁止监听本地端口，调整测试执行权限后 10 项均通过；日志及界面截图位于本机 `build/sidebar-preview/`。

## Antigravity 聊天命令与上下文（1.0.18）

- 同步本地 HAPI `136c815c` 的 Antigravity 专用命令目录，修复命令发现不可用时回退成 Claude、缺少 `/usage` 等命令的问题。
- 命令与 `/quota`、`/new`、`/permission` 别名按普通通道发送；输入框与排队区共用判断，隐藏不适用的“优先插入”。补全选择仅修改输入，成功提交前保留原草稿。
- 导入三份原生上下文回归样例，验证用量从正值下降与归零，SSE 更新和重载保留聊天历史；沿用共享计算和现有上下文指示器。
- 远端原生命令执行与回执空白兼容修复需配套 HAPI Hub/runner，桌面包不包含远端部署。来源与范围见[对齐记录](../upstream-alignment.md#antigravity-聊天命令与上下文1018)。

验证与安装包记录见 [1.0.18 版本说明](v1.0.18.md)。

## Antigravity 原生会话适配（1.0.17）

- 新建与会话设置新增 Auto／Plan 权限，继续默认请求确认，按既有 Hub/账户/机器范围记住成功创建的配置；Grok 的 Auto 检测不会限制 Antigravity。
- 远端报告原生轮已就绪后，输入框与排队消息提供“优先插入”。普通发送保持排队，接收前显示等待状态，送达不明保留原消息供显式处理，重载与切换不重发或覆盖新草稿。
- 原生流式回复按流 ID 合并，思考与工具生命周期沿用共享管线，历史任务日志保留兼容。审批使用新的回复 ID 关联原工具，支持允许、本会话允许和拒绝。
- 修复窄窗口双栏、大字号和较长权限文案下，排队区挤出底部发送／中断按钮的问题；队列按剩余空间收缩，仍可滚动读取完整内容。
- 选择性同步同级 HAPI 未提交的 11 个 Antigravity 源文件/fixture，记录确切摘要，保留原始基线。新增可重放补丁刷新脚本，来源与边界见[对齐记录](../upstream-alignment.md#antigravity-原生会话1017)。
- 远端需更新对应 HAPI Hub/runner 并使用 agy 1.5.2+；Auto 取决于原生账户资格。桌面安装包不包含远端部署。

验证与安装包 SHA-256 见 [1.0.17 版本说明](v1.0.17.md)。

## 新建会话选择记忆与首屏滚动修复（1.0.16）

- 对齐 Web 的新建选择记忆：CLI 选择立即保存；模型、思考强度和权限仅在创建成功后保存，并按 Hub、账户、机器和 CLI 隔离。切换、关闭新建窗口或重载会恢复对应记录，取消和失败不覆盖上次成功配置。
- 恢复选择时等待所需的目录和模型检查，回退已失效的模型、思考强度及不支持的权限；保持手动修改目录后的模型重置。计划模式、快速模式、Copilot 运行模式和工作树设置沿用按次选择。
- 修复首屏不足一屏时自动补载误入历史阅读状态：自动补载继续跟随最新消息，切回会话及后续回复也保持在末尾。旧版保存的数字位置若已位于底部，会恢复跟随；主动上翻、点击历史按钮或大纲仍保留阅读位置。
- 按要求移除 GitHub Actions 自动测试及普通推送、PR 的触发；保留手动与版本标签的版本检查、Windows 打包和发布流程。本地验证继续按仓库规范执行。

旧版 1.0.15 构建已通过新增 Electron 用例复现：没有上翻操作，首屏自动补载后就错误显示“回到最新消息”。修复后 `bun run typecheck`、`bun run build` 和 30 项相关单元回归通过；补齐机器切换期间的目录校验后，11 项配置测试及类型检查再次通过。

Electron 验证覆盖 31 项用例：新建选择成功保存、取消与失败保留、重载、机器/CLI 隔离、延迟模型目录、过期选项回退，以及首屏补载、切回会话、流式跟随、主动上翻、大纲、工具组、慢请求取消、目录选择、Hermes 和各 CLI 参数。Hermes 旧用例预期第二次创建重置权限，与本轮选择记忆要求冲突；改为断言保留上次成功的 `acceptEdits` 后单独复验通过，其余通过结果复用。实际命令：

```sh
bun run test --project desktop tests/agent-settings.test.tsx tests/new-session-preferences.test.ts tests/new-session-locations.test.ts tests/transcript-history.test.tsx
xvfb-run -a bun run test:e2e tests/new-session-preferences.e2e.ts tests/new-session-agents.e2e.ts tests/transcript-history.e2e.ts
xvfb-run -a bun run test:e2e tests/desktop.e2e.ts --grep 'new session locations|new sessions use the selected|Hermes creation uses|outline loads earlier pages|outline navigation and live message following|manual scrolling back|layout changes and late image|opening a partial exploration group'
xvfb-run -a bun run test:e2e tests/desktop.e2e.ts --grep 'Hermes creation uses'
```

真实界面检查覆盖 920×640、最大字号、单栏/双栏、深浅主题及法语长文案的按钮可见性、滚动与键盘操作。检查在 Linux / Xvfb 与模拟 Hub 下进行，构建及测试进程树均最多使用 2 个逻辑 CPU。工作流 YAML、手动/标签触发、任务依赖及版本输出引用检查通过；未在 GitHub 运行构建发布。日志和旧构建复现记录位于本机 `build/session-preferences-following/`，安装包验证另记于 [1.0.16 版本说明](v1.0.16.md)。

升级回归补齐旧版已保存的数字底部位置恢复后，重新打包并通过 16 项最终 Electron 检查及解包校验。包内 180 个构建文件与验证输出一致，1089 个源码及打包输入未变化；已归档并自动清理，保留 1.0.16 与 1.0.15 的已验证安装包，路径和 SHA-256 见[本机安装包记录](v1.0.16.md#本机安装包)。

## 历史消息滚动补载（1.0.15）

- 对齐 Web 的顶部位置判断：向上滚动到历史顶部约 200 像素内自动获取更早消息，首屏不足时也会尝试补载一页。沿用最新 20 条、历史每页最多 200 条的请求数量。
- 补载后保持当前阅读位置；一次上翻手势只触发一页，内容重排与滚动位置恢复不会连续拉取历史。保留顶部按钮、大纲及工具组的手动补载入口，失败时保留错误提示并允许重试。
- 自动请求返回前会重新检查当前阅读位置；离开顶部区域、回到最新消息或切换会话后丢弃迟到结果。滚轮、键盘和滚动条沿用各会话栏的独立导航状态。

验证：`bun run typecheck`、`bun run build` 和 `bun run test --project desktop tests/transcript-history.test.tsx` 通过，单元回归共 7 项。Electron 共覆盖 6 项新增用例及 6 项既有回归：滚轮、键盘、原生滚动条、首屏补载、失败重试、历史耗尽、慢请求取消、会话切换、双栏隔离、大纲、工具组补载、窗口裁剪后回到最新及流式跟随。首次运行新用例时，慢请求检查在 PageDown 动画结束前取样；改为等待 `scrollend` 后，保持原位置断言并重跑通过，其他 5 项未改用例复用通过结果。

实际 Electron 命令为 `xvfb-run -a bun run test:e2e tests/transcript-history.e2e.ts`，以及 `xvfb-run -a bun run test:e2e tests/transcript-history.e2e.ts tests/desktop.e2e.ts --grep 'leaving the preload area|outline loads earlier pages|return to latest reloads|opening a partial exploration group|outline navigation and live message following|manual scrolling back|layout changes and late image'`。检查覆盖 920×640、单栏/双栏、最大字号、深浅主题及法语长文案，截图位于本机 `build/transcript-history/`。所有构建、类型检查与测试最多使用 2 个逻辑 CPU；Electron 使用 Linux / Xvfb 与模拟 Hub，未做 Windows 实机验证。以上为打包前的功能验证，1.0.15 的本机包验证另记于[版本说明](v1.0.15.md#验证记录)。

1.0.15 本机包另通过新构建的 7 项 Electron 检查及安装包解包校验：包内 180 个构建文件与测试输出一致，1088 个源码及打包输入未变化。归档成功后自动清理，保留 1.0.15 与 1.0.14 安装包并复核二者 SHA-256；路径、大小与校验记录见 [1.0.15 本机安装包](v1.0.15.md#本机安装包)。

## OpenCode 运行中追加（1.0.14）

- 同步本地 HAPI 的 OpenCode 追加能力判断。远端报告运行中的远程会话可追加时，输入框与排队消息提供“优先插入”；未提供能力的旧 runner、未就绪或由终端控制的会话继续使用普通排队。
- 沿用现有消息身份、追加接口及接收确认；普通发送仍排队，确认期间禁用重复操作，明确失败或送达不明时保留原消息和新草稿。已知原生命令及定时消息继续按原规则发送。
- 回归中修复快速刷新早于草稿延迟保存的问题：页面离开前保存最新草稿，并沿用 Hub/账户/会话隔离和迁移保护。
- 需要配套 HAPI Hub/runner 和 OpenCode 2.x（至少 2.2.5）。接收确认不代表补充内容已执行，当前工具可能先完成。
- 仅同步所需共享规则与测试，保留原始上游基线，并记录本地 HAPI 未提交源码的摘要。此项按新包请求纳入 1.0.14，打包与校验记录见[版本说明](v1.0.14.md)。

验证：`bun run typecheck`、`bun run build` 通过；`node scripts/limit-cpu.mjs bun test ./vendor/hapi/shared/src/modes.test.ts` 的 24 项共享规则测试、`bun run test --project desktop tests/state.test.ts` 的 70 项桌面状态测试通过。旧共享代码在两项 OpenCode 能力判断中失败；刷新草稿回归通过暂停自动保存稳定复现旧构建丢失最后修改，修复后通过。

`xvfb-run -a bun run test:e2e tests/opencode-steering.e2e.ts` 的 3 项 Electron 回归通过，覆盖运行时能力变化、终端控制与离线限制、普通发送排队、命令限制、输入框与队列追加、连续点击、确认延迟、刷新后消息与草稿保留、明确失败及送达不明后的显式重试。实际界面检查覆盖 920×640、最大字号、单栏/双栏、深浅主题及键盘提交，截图位于本机 `build/opencode-steering/`。

`node scripts/limit-cpu.mjs node scripts/verify-upstream.mjs` 校验 973 个共享文件，176 个补丁文件均可还原并重放。构建、类型检查及测试按组串行，整个进程树最多使用 2 个逻辑 CPU。Electron 使用 Linux / Xvfb 和模拟 Hub，未进行 Windows 实机或真实 OpenCode 原生接收验证。以上为打包前的功能验证，1.0.14 的本机包验证另记于[版本说明](v1.0.14.md#验证记录)。

1.0.14 本机包另通过新构建的 4 项 Electron 检查及安装包解包校验：包内 180 个构建文件与测试输出一致，1087 个源码及打包输入未变化。已按规则归档并自动清理，保留 1.0.14 与 1.0.13 安装包；大小、摘要和完整记录见 [1.0.14 本机安装包](v1.0.14.md#本机安装包)。

## OpenCode 模型选择与 Codex 问答反馈（1.0.13）

- 修复 OpenCode 会话在没有思考档位或档位查询尚未完成时，模型选择被禁用并反复提示刷新的问题。对齐 Web，独立使用已发现的会话模型目录；切换模型后继续更新可用档位，模型目录查询失败仍可刷新重试。
- Codex 问答区分“提交中”和“已提交、等待 Agent 确认”。接口已接收答案但远端尚未完成时保持卡片只读，避免连续点击重复提交；普通刷新及同一问题的状态更新保留等待提示，明确失败保留答案供重试。
- 忽略切换问题后返回的旧提交结果；沿用原有问答标识和接口，卡片仍以远端状态为完成依据。新增提示同步七种桌面语言，共享组件补丁与来源记录同步更新。

本次按新版本打包请求升级至 1.0.13，安装包与校验记录见 [版本说明](v1.0.13.md#本机安装包)。远端 Agent 的实际处理耗时由 Hub/runner/CLI 决定；等待提示不表示 Agent 已处理完答案。

验证：`bun run typecheck`、`bun run build` 通过；`bun run test --project desktop tests/agent-settings.test.tsx --project hapi-contract src/components/ToolCard/RequestUserInputFooter.test.tsx` 的 19 项定向回归通过，随后 `bun run test --project hapi-contract` 的 711 项共享回归通过（包含上述 11 项问答测试）。共覆盖 8 项桌面配置测试和 711 项共享测试。旧源码已在“无档位仍可选模型”“档位加载期间刷新模型”“提交后等待确认”和“切换问题后的迟到响应”四项回归中复现失败。

`xvfb-run -a bun run test:e2e tests/session-models.e2e.ts tests/question-submission.e2e.ts` 的 5 项新增回归通过；`xvfb-run -a bun run test:e2e tests/alignment.e2e.ts tests/desktop.e2e.ts --grep 'HAPI interactive questions|session metadata and server-backed settings|Codex async questions|queued messages, questions'` 的 4 项既有回归通过。验证覆盖延迟接口响应与延迟完成通知、连续点击只提交一次、失败保留答案、刷新、动态模型档位、920×640、最大字号、单栏/双栏、深浅主题、法语长文案及键盘操作。界面截图保存在本机 `build/session-interaction-fixes/`。

七种语言的 377 个文案键无缺失；`node scripts/limit-cpu.mjs node scripts/verify-upstream.mjs` 校验 973 个共享文件，176 个补丁文件均可还原并重放。构建、类型检查与测试按组串行，进程及子进程最多使用 2 个逻辑 CPU；Electron 使用 Linux / Xvfb 和模拟 Hub，未进行 Windows 实机或真实远端延迟测量。

1.0.13 本机包另通过新构建的 6 项 Electron 检查及安装包解包校验：包内 180 个构建文件与测试输出一致，1087 个源码及打包输入未变化。已按规则归档并自动清理，保留 1.0.13 与 1.0.12 安装包，二者的 SHA-256 在清理后复核一致；大小、摘要和完整记录见 [1.0.13 本机安装包](v1.0.13.md#本机安装包)。

## 本机版本产物自动清理（工程流程）

- 每次本机安装包通过 `verify-package.mjs verify` 校验、归档后自动清理。保留本次与上一份已验证安装包，移除旧安装包、重复暂存副本和能核对来源的解包目录；历史说明、源码摘要、补丁与验证日志继续保留。
- 清理前核对保留安装包的 SHA-256；未知或校验失败的构建、目录链接、依赖、下载缓存、源码、工作树和发布准备文件均保留。删除清单与执行结果记录在 `build/cleanup-reports/`，支持 `bun run cleanup:build` 预览与 `--apply` 执行。
- `release.mjs prepare` 支持在暂存副本已清理后从归档读取安装包，并校验摘要；清理与发布准备测试已接入 CI。

这是桌面仓库的工程流程改动，不改变 1.0.12 安装包的内容、版本和既有校验记录。使用方式见 [产物保留与清理](../development.md#本地产物保留与清理)。

验证：`node scripts/limit-cpu.mjs node --test scripts/cleanup-builds.test.mjs scripts/release.test.mjs` 共 10 项通过；使用已验证安装包的隔离副本走通归档验证、自动清理及从归档准备发布文件的完整流程。检查覆盖摘要异常、未完成构建、版本排序、目录链接、重复执行和验证失败时保留产物。全部检查使用 Linux，进程及子进程最多使用 2 个逻辑 CPU。

本次实际清理 29 项产物，释放约 4.56 GiB；工作目录由约 6.33 GiB 降至 1.77 GiB，`build/` 降至约 328 MiB。保留的 1.0.12、1.0.11 安装包在清理前后 SHA-256 一致，依赖占用未变。执行清单和复核结果分别保存在本机 `build/cleanup-reports/` 与 `build/cleanup-result.json`。

## CLI 创建与设置对齐（1.0.12）

- 新建列表复用远端机器的 CLI 安装检测，只显示可用项；支持当前共享创建目录的 11 种 CLI，排除仅供历史兼容的 Gemini。切换机器时自动改选可用 CLI，检测中、失败、空列表禁止创建；提供刷新及旧 runner 升级提示。
- 补齐 Antigravity、Cursor、Grok、Copilot、Pi，以及服务端新增的 Kimi/DeepSeek Harness 模型目录；沿用已有 Claude、Codex、OpenCode、Hermes 能力。创建配置按机器/CLI 隔离，目录相关模型在切换项目时重置。
- 权限按各 CLI 的原生模式提供，Pi/DeepSeek 由 CLI 管理。支持 Antigravity/Grok/Pi 的模型思考档位、Cursor 完整变体、Copilot 运行模式；会话设置同时支持这些 CLI 及 Codex 快速模式，失败保留服务端原值。
- API 仅增加明确的模型查询与设置白名单；Kimi/DeepSeek 新接口在桌面 API 适配层校验，模型标识保留原文，Pi 的运行时模型按供应商与 ID 提交。不新增本机命令执行或 IPC 通用能力，不修改 vendor 来源文件。
- 主进程在受限大小的错误响应中保留安装检测的升级提示码和模型发现的 RPC 缺失码，其余服务端错误文本仍不进入界面；未知送达与写请求重试规则保持原有语义。
- CLI 配置拆入 `components/agent-settings/`，新建窗口和会话设置保留界面组合；新增文案同步七种语言。

远端需要支持安装检测及对应 CLI 模型/配置接口；桌面更新不会升级 Hub/runner。本次按新版本打包请求升级至 1.0.12，安装包与验证记录见 [版本说明](v1.0.12.md#本机安装包)。

验证：`bun run typecheck`、`bun run build` 通过；`bun run test --project desktop tests/agent-settings.test.tsx tests/discovery-errors.test.ts tests/hub.test.ts tests/state.test.ts` 共 105 项通过。`xvfb-run -a bun run test:e2e tests/new-session-agents.e2e.ts` 的 10 项新增用例及原有新建/目录/Hermes/设置的 9 项定向用例均通过；旧 OpenCode 用例同步了“最低”的中文断言并单独复验。检查覆盖远端安装结果、切换机器与迟到响应、旧 runner 升级提示、检测失败/重试、各 CLI 创建与运行时参数、设置失败保留原值，以及 920×640、最大字号、双栏、深浅主题和法语长文案的实际滚动、按钮可见性与键盘操作。

所有构建、类型检查及测试均经 CPU 限制脚本，重型任务串行，最多使用 2 个逻辑 CPU。Electron 验证使用 Linux / Xvfb 与模拟 Hub，未进行 Windows 实机或真实 CLI 验证。七种语言的 375 个文案键无缺失；相关维护文档、README 和版本记录的本地链接与标题锚点已核对。本机构建日志和界面截图保存在 `build/cli-alignment-*`，不进入源码提交。

## 归档会话的发送恢复（1.0.11）

- 待确认消息新增“取消发送”，使用原消息标识请求 Hub 取消；确认取消后解除输入锁定并保留正文、附件，取消仍未确认或请求失败则继续保留恢复记录。
- 消息已被 Agent 接收时保留历史，按消息身份和草稿版本清理对应内容，保护较新的草稿及其他恢复记录。切换标签期间返回的旧结果留待重新核验。
- 待确认发送不再禁用归档会话的“恢复会话”；恢复不会自动重发，Hermes 保持同一会话 ID。
- 恢复按钮与检查、取消入口集中在待确认提示区，放在长消息预览之前；高度不足时输入区域可滚动，避免大字号、小窗口和双栏下的按钮被挤出可视区域。
- 取消提示拆为独立组件，新增文案同步七种语言；模拟 Hub 对齐按 `localId` 取消和归档 Hermes 的取消响应。

旧构建已复现“恢复会话”被禁用；界面回归另复现长草稿、附件在小窗口下把底部按钮挤出可视区域的问题。修复后的类型检查、生产构建、108 项定向单元测试和 22 项 Electron 回归通过；其中 7 项新增用例覆盖归档恢复、取消失败与已接收竞争、会话切换、较新草稿、多条恢复记录和 ID 迁移。界面验证包含 920×640、最大字号、双栏、深浅主题及法语长文案，检查按钮可见性、点击和键盘操作。7 种语言的 357 个文案键无缺失，73 个本地链接及 11 个标题锚点检查通过。

构建、类型检查及测试均经 CPU 限制脚本串行执行，最多使用 2 个逻辑 CPU；Electron 使用 Linux / Xvfb 和模拟 Hub，未进行 Windows 实机或真实 Hermes CLI 验证。日志、截图及源码校验记录保存在本机 `build/send-recovery-fix/`，未受影响的验证结果按规范复用。

此项与下方路径消息修复均已纳入 1.0.11 本机安装包；打包验证和校验值见 [1.0.11 版本说明](v1.0.11.md)。

## 路径消息优先插入（1.0.11）

- 修复输入框把所有 `/` 开头的正文视为命令、隐藏“优先插入”的问题。路径、单层目录和不匹配当前命令目录的文本可以按原文提交，保留空格、Tab 和换行。
- 内置命令、当前会话发现的项目命令按完整名称识别；模糊补全结果不影响投递方式。共享会话的 `/clear`、`/new` 继续沿用原生处理，提交入口和按钮使用同一判断。

旧构建已复现路径输入后按钮消失的问题。修复后的类型检查、生产构建、26 项定向单元测试和 8 项 Electron 回归通过，覆盖原文提交、命令补全、原生新会话、定时发送及送达不明重试。验证在 2 个逻辑 CPU 上限下串行执行；Electron 使用 Linux / Xvfb 和模拟 Hub，日志保存在本机 `build/composer-command-fix/`。

此项自 1.0.11 起纳入安装包；远端执行仍受 Hub/runner 的能力与送达确认规则约束。

## 维护规范与文档

- 完善[根 AGENTS.md](../../AGENTS.md)及前端、主进程、测试、上游共享代码的目录规范，明确模块职责、边界校验、旧数据兼容与按改动选择验证的要求，保留 2 个逻辑 CPU 上限和安装包交付规则。
- 新增[维护导航](../maintenance.md)，提供功能入口、渐进拆分步骤，以及非全栈维护者可采用的验收方式。
- 统一用户消息原文与 Agent Markdown 的说明，补充压缩 token 的显示位置、历史加载数量和 1.0.10 标签栏操作说明。

## 标签栏与窄栏布局修复（1.0.10）

- 标签自动收窄并显示省略号，移除标签栏滚动条；右侧固定“全部标签”菜单，展示完整标题与当前选中项。菜单跟随所属栏宽度，支持键盘选择。
- 切换、缩放窗口和调整分栏后，当前标签与关闭按钮保持完整可见；保留拖动、中键关闭、右键操作和跨栏移动。
- 修复窄窗口、大字号下输入框的模型/权限设置与操作按钮重叠，宽度不足时自动换行。

验证和安装包记录见 [1.0.10 版本说明](v1.0.10.md)。

## HAPI v0.33.5 对齐与消息显示修复（1.0.9）

- 用户消息按原文显示，保留缩进、连续空行及 `#` 等 Markdown 字符；复制、重载和放大阅读一致，Agent 回复及文件预览继续使用 Markdown。
- 正文、排队、交互问答、暂存列表和输入框统一宽度与留白；暂存编辑弹窗跟随所属会话栏。
- 修复 Codex 异步问答 ID 被桌面路径校验拦截而返回 `ACTION_FAILED` 的问题。
- 对齐原生 Auto 权限、当前会话模型发现、Claude 动态模型/effort、压缩摘要及队列状态、晚到命令结果和首条输入临时标题。

来源和功能边界见 [HAPI v0.33.5 对齐记录](../upstream-alignment.md)。

### 验证

桌面单元及协议回归覆盖 967 项；补齐命令结果与工具耗时的同步依赖后，103 项相关用例重跑通过，其余结果复用。另有 360 项共享协议测试、29 项定向历史分页/子代理测试通过。模拟 Hub 的 Electron 回归覆盖 26 项，包括原文、复制与放大阅读、异步问答 IPC、排队/问答/暂存宽度、窄分栏点击、暂存弹窗缩放、模型设置、上下文压缩和既有发送流程。

类型检查、生产构建、7 种语言的 353 个本地文案键和共享源码来源校验通过。所有构建及测试遵守 2 个逻辑 CPU 上限，并按组串行执行。功能验证日志和模拟界面截图保存在本机 `build/upstream-alignment/`；1.0.9 安装包与打包验证记录见 [版本说明](v1.0.9.md#本机安装包)。现有桌面客户端需覆盖安装新版才能获得修复。

## 消息操作栏位置与 Agent 悬停

- 用户消息操作栏完整移到气泡下方，按钮与气泡保持 4px 间隔；保留 28×28px 点击区域，隐藏缓冲调整为 0.5 秒。底部间隔调整为 36px，给按钮及上下留白提供空间，修复 1.0.7 与气泡重叠的问题。
- Agent 消息也加入 0.5 秒隐藏缓冲，重新移入取消隐藏；复制反馈、键盘聚焦和时间显示保持一致，原有操作栏位置与最终回复的常驻淡显继续保留。
- 两类消息都用透明命中区域连通正文与操作栏，在空隙慢移或停留时持续显示，也可直接从下方移入按钮。Agent 正文、工具记录及执行摘要延续紧凑间距。

交互与布局说明见 [文章式对话设计](../design/chat-article.md#消息操作与间距)。

### 验证

在 1.0.7 构建中复现用户按钮重叠、Agent 中间回复及最终回复在悬停空隙过早淡出的三种情况。修复后，在 2 个逻辑 CPU 上限下通过类型检查、生产构建和相关 Electron 回归，覆盖 0.5 秒缓冲内移回、在连接区域停留、真实坐标点击、键盘复制及深色大字号下的按钮位置。

共覆盖 11 项 Electron 用例，包括文章布局、窄窗口、分享、消息发送、历史补载、滚动跟随、版本显示和健康悬浮。窗口缩放后的间距使用同一帧坐标核对，避免滚动锚点调整造成测量错位；最后重跑 3 项消息操作用例通过，其余 8 项结果复用。日志与截图保存在本机 `build/message-actions-placement/` 和 `build/v1.0.8/`，安装包记录见 [1.0.8 版本说明](v1.0.8.md#本机安装包)。

## 消息复制与紧凑间距（1.0.7）

- 用户消息操作栏贴近气泡底边，修复移向复制按钮时经过空隙导致按钮消失的问题；从下方直接移入按钮也可显示操作栏。
- 鼠标移开后延迟 1 秒隐藏，重新移入取消隐藏；复制反馈和键盘聚焦期间继续显示。按钮点击范围扩大到至少 28×28px。
- 用户消息底部间隔从 40px 收为 24px，普通正文间隔从 28px 收为 24px；操作栏复用正常间距，悬停不挤动正文。工具及工具组底部间隔从 16px 收为 8px，执行记录摘要同步收紧。

交互与布局说明见 [文章式对话设计](../design/chat-article.md#消息操作与间距)。

### 验证

先在旧构建中复现鼠标慢移导致操作栏消失的问题；修复后，在 2 个逻辑 CPU 上限下通过类型检查和生产构建。7 项相关 Electron 回归覆盖悬停、短暂移开、真实坐标点击、键盘复制、分享图片、紧凑间距、深浅主题、大字号、窄窗口、历史补载和流式滚动。补齐从下方直接移入的命中范围后，重跑 4 项受影响用例通过，包含发送新消息后直接复制；其余未受影响结果复用。

本轮交互与构建日志保存在本机 `build/message-actions/`，实际界面截图保存在 `build/chat-article/`。安装包验证记录见 [1.0.7 版本说明](v1.0.7.md#验证记录)。

## 机器负载与系统健康

- 侧栏机器筛选下加入健康摘要，单台及选中机器直接显示 CPU／内存占用；悬停显示与 Web 共用的负载、健康等级和运行时间，移出后自动关闭，不提供点击展开或固定。
- 多台机器分别展示，支持无会话的在线机器与侧栏折叠状态；Windows 不显示 Unix 的 1 分钟负载。
- 沿用 Hub 机器更新事件，在后续更新或重连时恢复读取；离线、连接中断及读取失败后隐藏缓存指标，未上报时显示“指标不可用”。
- 补齐七种语言，并适配深浅主题、大字号、键盘操作与窄窗口。

无需新增 Hub 接口；需要远端 Hub／runner 支持 Web 的机器健康功能。操作说明见 [使用指南：机器负载与系统健康](../usage.md#机器负载与系统健康)。

### 验证

在 2 个逻辑 CPU 上限下，18 项相关单元／组件测试、类型检查及生产构建通过。模拟 Hub 的 9 项 Electron 回归覆盖健康数据实时更新、机器离线、旧 runner、错误恢复、重连、多机和空会话列表，以及原有机器筛选、搜索、标签定位、侧栏和新建会话操作；七种语言在最大字号下的指标列无重叠。悬浮交互调整后重跑 9 项组件测试及 5 项 Electron 用例，确认移入显示、移出关闭、悬停不抢输入焦点、点击不会固定，并复用未受影响的共享及外围回归结果。937 个共享文件、50 个补丁文件的来源校验及本地化检查通过。

浅色和深色界面截图、构建日志保存在本机 `build/machine-health/`，截图使用模拟指标。本次已生成 1.0.6 本机安装包，记录见 [版本说明](v1.0.6.md#本机安装包)。

## 文章式对话界面

- 按确认后的 Codex 参考稿调整为连续文章排版。用户气泡靠右、随内容收缩，时间和操作栏位于气泡外。
- 普通工具和工具组采用无底色的灰色摘要行，宽度随内容变化；长摘要限制为两行，完整路径与耗时保留在悬停提示和展开详情中。
- 已完成的执行过程可整体折叠，结论、计划和提示继续显示；工具展开时保留阅读位置，支持回到最新消息后继续跟随流式输出。
- 浅色采用白底、灰气泡和蓝色链接，夜间底色为 `#181818`、用户气泡为 `#222222`，保留 Markdown、文件链接、复制、分享、放大阅读与工具组的历史补载。

实现前已保存检查点 `checkpoint/pre-article-chat-20261029`（`4087efc`）。设计说明见 [文章式对话](../design/chat-article.md)。

### 验证

在 2 个逻辑 CPU 上限下，类型检查、生产构建和 33 项相关单元／组件测试通过；937 个共享文件及 50 个补丁文件的来源校验通过。使用模拟 Hub 的 Electron 回归共覆盖 22 项，验证短消息与工具宽度、深浅主题、执行记录折叠、历史补载、工具展开位置、双栏滚动、Markdown、分享、附件、计划与定时发送。最后的图标动画修正重跑 4 项受影响用例，其余结果复用。

普通字号下，“好的”气泡实测 62px，两个工具摘要约 105px 和 152px，正文栏宽 824px；额外检查了 920×640 窗口、双栏和最大字号下的长路径、附件与工具输出。实际截图及宽度记录保存在本机 `build/chat-article/` 下。

## 定时消息发送

- 输入框新增与 Web 共用的时间选择器，支持 5 分钟、30 分钟、1 小时、4 小时后发送，以及未来 7 天内的指定时间；相对时间从点击发送时计算。
- 定时选择与正文一起保存在本机会话草稿中，兼容旧版绝对时间草稿。发送失败保留实际发送时间，送达不明时检查后重试，沿用原消息 ID。
- 会话列表显示定时消息数量和最近发送时间；提交后的消息沿用 Hub 队列、编辑和取消接口，与 Web 同步。
- 定时消息限制附件与优先插入，正确处理暂存模式、原生命令、会话恢复和取消排队期间的新草稿。过期的草稿时间需重新选择。

无需新增 Hub 接口；需要所连接的 Hub 已支持 Web 的定时消息功能。Hub 需保持运行，CLI 到时在线或之后重连时接收消息。操作说明见 [使用指南：定时发送](../usage.md#定时发送)。

### 验证

在 2 个逻辑 CPU 上限下，类型检查、生产构建和 610 项单元／协议测试通过。使用模拟 Hub 的 16 项 Electron 回归用例通过，覆盖定时时间选择与校验、发送时刻计算、失败及送达不明重试、会话恢复、排队编辑和取消，以及附件、暂存和原生命令。7 种界面的语言目录均无缺失键。
