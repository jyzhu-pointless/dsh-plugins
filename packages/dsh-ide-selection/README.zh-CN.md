# dsh-ide-selection

[English](README.md) | 中文

在 dsh 中显示当前 VS Code 选区，并在你发送消息时带上该选区。

需要同时安装 dsh 插件和 VS Code 扩展。一方不会启动另一方。

<img width="1499" height="807" alt="image" src="https://github.com/user-attachments/assets/b3183386-b595-4414-95d7-ce0051d5b1b2" />

<img width="1497" height="430" alt="image" src="https://github.com/user-attachments/assets/c9fecce4-821a-4fcf-b0ba-ee8b3272ceb3" />

## 安装

### dsh 插件

从 npm 安装 [@balaenis/dsh-ide-selection](https://www.npmjs.com/package/@balaenis/dsh-ide-selection)：

```sh
dsh plugin --profile <profile> add @balaenis/dsh-ide-selection
```

将 `<profile>` 替换为你的 dsh 配置名称。

### VS Code 扩展

从 VS Code Marketplace 安装 [DSH IDE Selection](https://marketplace.visualstudio.com/items?itemName=balaenis.dsh-ide-selection-vscode)，或执行：

```sh
code --install-extension balaenis.dsh-ide-selection-vscode
```

安装后重新加载 VS Code。

扩展在受信任的本地工作区中运行，不会启动 dsh。如果没有启动，请查看 **DSH IDE Selection** 输出通道。

### 引用标签（本地 fork 新增）

在 VS Code 中只要窗口里打开了受信任的本地文件，dsh 输入框正上方就会出现一条引用标签：

- **有选区**：显示 `选区` 标签，例如 `migration.rs:33–37`，带选区内的代码。
- **没有选区**：显示 `可见窗口` 标签，例如 `migration.rs:33–60`，带编辑器当前可见的那些行（`editor.visibleRanges`）。
- **同时存在时**：只显示并发送选区，避免同一段代码重复出现。

标签只包含类型、路径和行范围，不含代码正文；悬停可以看到完整说明。发送消息后，Chat 里该条用户消息气泡上方会显示同一枚标签：标签记录在消息的 `source.ideReferences` 中并随会话持久化，代码文本不会写进气泡。模型收到的仍是原来的 `<system-reminder>` 上下文（新增窗口引用时为 `<ide-reference kind="window">` 包装），只发送一份。

窗口内容来自 VS Code 内存中的文档缓冲，不读磁盘；滚动、切换标签页都会刷新。多选时只引用第一段选区。上游的旧行为（每次选区变化都自动在草稿插入 `@path#Lx` 芯片）已移除，只保留右键 **Add to DSH Chat** 的显式插入。不要引用机密代码。

## 使用

1. 在 VS Code 中打开要引用的文件。有选区时引用选区，否则引用可见窗口。
2. 在包含 VS Code 文件夹的工作区根目录启动 dsh。
3. 在输入框上方确认标签，然后发送消息。

通过 IDE 长连接收到的最新引用会随消息一起加入会话，并保留在会话历史中。子代理不会带上引用。VS Code 未连接时，仍然可以发送消息。不要选中机密。

Web UI 输入区始终显示 IDE 状态：

| 选区                 | 状态            |
| -------------------- | --------------- |
| 未连接               | `⧉` （变灰）    |
| 已连接，没有选中文本 | `⧉`             |
| 一行                 | `⧉ 已选中`      |
| 多行                 | `⧉ 已选中 N 行` |

VS Code 未连接时，状态仍会显示，图标变暗；连接后图标恢复正常亮度。`N` 是选中的行数。悬停状态可查看文件和行范围，例如 `#L10-L20`。第一条消息发出之前，同一状态显示在工作区和预设控件旁边，状态中不显示选中的文本。状态和 `/select-ide` 的说明跟随 Web UI 的语言。

### 添加选区到聊天

在受信任的本地 VS Code 文件中，右键选择 **Add to DSH Chat**。保持对应的 dsh Web 输入框打开；也可以不选中文本。

操作会在输入框光标处为每个选区插入独立的文件引用标签，例如 `main.tsx:33–37` 和 `main.tsx:51`，每个标签都可以单独删除。发送时使用各标签对应的 `@relative/path#L33-L37` 文本，不额外添加换行；标签之间沿用编辑器的正常空格。标签不保存代码，也不会展开成 `<system-reminder>`。没有选区时，仅插入引用 `@relative/path` 的标签。

可用编辑器的删除操作移除标签。恢复草稿会保留引用；将标签复制为纯文本时，复制路径和行范围。此操作不会发送消息，也不改变自动注入当前 IDE 上下文的行为。请检查草稿后自行发送。

需要更新后的两端集成。操作沿用会话的 IDE 选择，只交给一个匹配的输入框；未送达的操作不会保留或重放。输入框拒绝插入时，可在重试面板重新插入同一引用。

### 发送诊断

1. 打开 VS Code 工作区对应的 dsh Web 会话，保持输入框打开。
2. 在 VS Code 中将光标放到错误或警告上，打开 **快速修复**（Windows/Linux：`Ctrl+.`，macOS：`Cmd+.`）。
3. 选择 **DSH: Send diagnostic**。

新会话的 Hero 输入框和普通聊天输入框都可以接收诊断。诊断、文件路径、文档版本和附近代码会插入 dsh 输入框的光标位置。输入框选区以外的原有文本和引用标签保持不变。检查草稿后自行发送；此操作不会启动代理。不要发送包含机密的代码。

诊断沿用会话的 IDE 选择；关闭 IDE 集成也会停止诊断接收。多个匹配的输入框同时打开时，只有最先连接的输入框接收，不会广播。需要指定接收方时，请关闭其他匹配的输入框。桥接层不会保存未送达的操作，也不会在重新连接后重放。输入框锁定时，Web UI 会保留诊断文本，并显示重试面板。

此功能需要同时更新 dsh 插件和 VS Code 扩展，仅支持 Web UI，不支持无界面会话。

### 修复诊断

在错误或警告处打开快速修复，选择 **DSH: Fix it**。此操作会将独立的修复提示和诊断上下文发送到对应会话。代理空闲时启动一轮，忙碌时排到下一轮；不会打断当前任务，也不会发送输入框中已有的草稿、引用或附件。修复请求以普通用户消息显示。

与 **Send diagnostic** 不同，此操作会运行代理，并可能按会话权限修改文件。发送失败时，Web UI 会保留提示并显示错误。**插入修复提示** 只把文本放入输入框供手动检查，不会再次发送。

两个诊断操作都需要保持更新后的 dsh 输入框打开。状态、选区更新和诊断操作复用每个 dsh Host 与 IDE 之间的一条 WebSocket；状态按钮和输入框接收端也复用同一条浏览器事件流。每个诊断操作只交给一个匹配的接收方，不会向所有会话广播。

### VS Code 连接状态

VS Code 状态栏显示桥接状态：

| 状态             | 含义                 |
| ---------------- | -------------------- |
| `DSH: waiting`   | 没有桥接客户端连接。 |
| `DSH: connected` | 已有 dsh Host 连接。 |

悬停可查看连接数量。点击状态栏，或运行 **DSH: Show IDE Connection Status**，可打开输出通道。连接或断开时立即更新，无需改变选区。

Quick Fix 要求受信任的本地文件、请求范围内的 Error 或 Warning 诊断，以及已连接的 dsh Host。两个 DSH 操作使用同一条连接。Information 和 Hint 不符合条件。仅选中文本，或其他扩展提供了通用 Fix 操作，均不符合条件。请保持对应会话的输入框打开，以接收操作。

### 选择 IDE

点击状态按钮或运行 `/select-ide` 打开选择器。状态弹窗显示所有可连接的 VS Code 窗口及文件夹；dsh 工作区之外的条目可见但不可选。`/select-ide` 只列出可选的匹配窗口，以及 **自动（按工作区匹配）** 和 **关闭 IDE 集成**。选择一项后会立即应用于当前会话。关闭列表会保留当前选择。

当 VS Code 窗口的任一工作区文件夹等于 dsh 工作区目录，或是它的子目录时，该窗口才匹配；IDE 文件夹是 dsh 工作区的上级目录时不匹配。自动选择优先使用同一目录，其次选择最近的子目录；距离相同时优先使用最近有更新的窗口。所选窗口断开后，dsh 不会改用另一个窗口。离开会话或重启插件后，该选择失效。

此功能只适用于同一台电脑上的 VS Code。
