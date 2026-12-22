# dsh-ide-selection

English | [中文](README.zh-CN.md)

Shows the current VS Code selection in dsh, and includes it when you send a message.

Install the dsh plugin and the VS Code extension. One does not start the other.

<img width="1499" height="807" alt="image" src="https://github.com/user-attachments/assets/b3183386-b595-4414-95d7-ce0051d5b1b2" />

<img width="1497" height="430" alt="image" src="https://github.com/user-attachments/assets/c9fecce4-821a-4fcf-b0ba-ee8b3272ceb3" />

## Install

### dsh plugin

Install [@balaenis/dsh-ide-selection](https://www.npmjs.com/package/@balaenis/dsh-ide-selection) from npm:

```sh
dsh plugin --profile <profile> add @balaenis/dsh-ide-selection
```

Replace `<profile>` with your dsh profile name.

### VS Code extension

Install [DSH IDE Selection](https://marketplace.visualstudio.com/items?itemName=balaenis.dsh-ide-selection-vscode) from the VS Code Marketplace, or run:

```sh
code --install-extension balaenis.dsh-ide-selection-vscode
```

Reload VS Code after installation.

The extension runs in a trusted local workspace. It does not start dsh. If it does not start, check the **DSH IDE Selection** output channel.

### Reference tags (local fork)

While a trusted local file is open in the VS Code editor, a reference tag appears directly above the dsh composer:

- **With a selection**: a `Selection` tag such as `migration.rs:33–37`, carrying the selected code.
- **Without a selection**: a `Visible window` tag such as `migration.rs:33–60`, carrying the lines currently visible in the editor (`editor.visibleRanges`).
- **Both present**: only the selection is shown and sent, so the same code never appears twice.

The tag holds only kind, path and line ranges; hover for the full title. After sending, the same tag is rendered above that user message bubble in Chat. It is recorded as `source.ideReferences` on the durable `user/message` and persisted with the session; the code text is never copied into the bubble. The model receives the existing `<system-reminder>` context (wrapped as `<ide-reference kind="window">` for window references) — once only.

Window text comes from VS Code's in-memory document buffer, never from disk, and refreshes on scroll or tab changes. With multiple selections only the first range is referenced. The upstream auto-insert of `@path#Lx` chips on every selection change is removed; the explicit right-click **Add to DSH Chat** action remains. Do not reference secrets.

## Use

1. Open the file to reference in VS Code. A selection wins; otherwise the visible window is referenced.
2. Start dsh in the workspace root that contains the VS Code folder.
3. Confirm the tag above the composer, then send your message.

The latest reference received over the live IDE connection is included with the message and kept in the session history. It is not added for a subagent. You can still send a message when VS Code is not connected. Do not select secrets.

The Web UI composer always shows the IDE status:

| Selection                   | Status               |
| --------------------------- | -------------------- |
| Not connected               | `⧉` (dimmed)         |
| Connected, nothing selected | `⧉`                  |
| One line                    | `⧉ Selected`         |
| More than one line          | `⧉ N Lines Selected` |

When VS Code is disconnected, the status remains visible with a dimmed icon; when connected, the icon has normal brightness. `N` is the number of selected lines. Hover the status to see the file and line range, such as `#L10-L20`. Before the first message, the same status appears beside the workspace and preset controls, and it does not show the selected text. The status and the `/select-ide` description follow the Web UI language.

### Add a selection to chat

In a trusted local VS Code file, right-click and select **Add to DSH Chat**. A text selection is optional. Keep the matching dsh Web input open.

The action inserts one file reference chip per selected range, e.g. `main.tsx:33–37` and `main.tsx:51`, at the input cursor. Each chip can be deleted separately. Sending the draft uses each chip's `@relative/path#L33-L37` text without adding a newline; the editor supplies normal spacing between chips. Chips do not store code or expand into `<system-reminder>`. With no selection, one chip refers only to `@relative/path`.

You can delete the chip with the editor's normal delete action. Draft restoration keeps the reference; copying it as plain text copies the path and line range. Adding a chip does not send a message or change automatic live IDE context. Review the draft, then send it yourself.

Update both integrations. The action follows the session's IDE choice and goes to one matching input. Undelivered actions are not retained or replayed. If the input refuses the edit, use the retry panel.

### Send a diagnostic

1. Open a dsh Web session for the VS Code workspace. Keep its composer open.
2. In VS Code, put the cursor on an error or warning. Open **Quick Fix** (`Ctrl+.` on Windows/Linux, `Cmd+.` on macOS).
3. Select **DSH: Send diagnostic**.

The blank-session Hero and the normal chat input both receive diagnostics. The diagnostic, file path, document version, and nearby code are inserted at the dsh input cursor. Existing text and reference chips outside the input selection stay unchanged. Review the draft, then send it yourself. This action does not start an agent turn. Do not send code that contains secrets.

Diagnostics follow the session's IDE choice. Disabling IDE integration stops diagnostic delivery too. If several matching composers are open, the first connected composer receives the action; delivery is not broadcast. Close other matching composers to choose the receiver. The bridge does not retain undelivered actions or replay them after a reconnect. If the input is locked, the Web UI keeps the text in a retry panel.

Update both the dsh plugin and the VS Code extension to use this feature. It works in the Web UI, not a headless session.

### Fix a diagnostic

Open Quick Fix on an error or warning and select **DSH: Fix it**. This sends a separate repair prompt with the diagnostic context to the connected session. It starts a turn when the agent is idle, or queues a new turn when the agent is busy. It does not interrupt the current turn or send the composer's existing draft, references, or attachments. The repair request appears as a normal user message.

Unlike **Send diagnostic**, this action runs the agent and can change files under the session's permissions. If sending fails, the Web UI keeps the prompt and shows the error. **Insert fix prompt** puts that text into the input for manual review; it does not send it again.

Keep an updated dsh composer open for both diagnostic actions. Status, selection updates, and diagnostic actions share one WebSocket per dsh Host and IDE. The status pill and input receiver also share one browser event stream. Each diagnostic action goes to one matching receiver, not every session.

### VS Code connection status

The VS Code status bar shows the bridge state:

| Label            | Meaning                        |
| ---------------- | ------------------------------ |
| `DSH: waiting`   | No bridge client is connected. |
| `DSH: connected` | A dsh Host is connected.       |

Hover for connection counts. Click the item, or run **DSH: Show IDE Connection Status**, to open the output channel. The state updates when clients connect or disconnect; no selection gesture is required.

Quick Fix needs a trusted local file, an Error or Warning diagnostic in the requested range, and a connected dsh Host. Both DSH actions use the same connection. Information and Hint diagnostics do not qualify. A selection alone, or another extension's generic Fix action, does not qualify. Keep the matching composer open to receive the action.

### Choose an IDE

Click the status button or run `/select-ide` to open the picker. The status popup shows all reachable VS Code windows and folders; entries outside the dsh workspace are visible but disabled. `/select-ide` lists only selectable matching windows, plus **Automatic (workspace match)** and **Disable IDE integration**. Pick an option to apply it to this session immediately. Closing the list keeps the current choice.

A VS Code window matches when any of its workspace folders is the dsh workspace directory or a subdirectory. An IDE folder that is a parent of the dsh workspace does not match. Automatic selection prefers the same directory, then the nearest descendant; freshness breaks ties. If the selected window disconnects, dsh does not switch to another one. The choice lasts until you leave the session or the plugin restarts.

This works with VS Code on the same computer only.
