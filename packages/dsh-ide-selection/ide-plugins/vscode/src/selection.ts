// ABOUTME: Converts VS Code editor selections into DSH IDE context snapshots.
// ABOUTME: Preserves the adapted upstream terminal-editor cache for selection continuity.
// Adapted from pi-x-ide/ide-plugins/vscode/src/selection.ts under Apache-2.0; imports and protocol typing adapted for DSH.
import * as vscode from "vscode";
import {
  MAX_VISIBLE_WINDOW_CHARS,
  MAX_VISIBLE_WINDOW_LINES,
  type EditorSelectionSnapshot,
  type SelectionRange,
  type VisibleWindow,
} from "../../../src/shared/protocol.js";

let cachedSelectionSnapshot: EditorSelectionSnapshot | undefined;

export function getActiveSelectionSnapshot(): EditorSelectionSnapshot | undefined {
  const snapshot = createSelectionSnapshot(vscode.window.activeTextEditor);
  if (snapshot) {
    cachedSelectionSnapshot = snapshot;
    return snapshot;
  }

  if (shouldUseCachedSelectionSnapshot()) {
    return cachedSelectionSnapshot;
  }

  cachedSelectionSnapshot = undefined;
  return undefined;
}

function createSelectionSnapshot(
  editor: vscode.TextEditor | undefined,
): EditorSelectionSnapshot | undefined {
  if (!editor) return undefined;
  const document = editor.document;
  if (document.uri.scheme !== "file") return undefined;

  const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri)?.uri.fsPath;
  const ranges: SelectionRange[] = editor.selections
    .filter((selection) => !selection.isEmpty)
    .map((selection) => ({
      text: document.getText(selection),
      selection: {
        start: { line: selection.start.line, character: selection.start.character },
        end: { line: selection.end.line, character: selection.end.character },
      },
    }));

  const window = readVisibleWindow(editor);
  return {
    source: "vscode",
    filePath: document.uri.fsPath,
    ...(workspaceFolder === undefined ? {} : { workspaceFolder }),
    ranges,
    ...(window === undefined ? {} : { window }),
  };
}

/**
 * Read the lines the editor window currently shows, straight from the open
 * document buffer (never from disk). Invisible folding and wrapped display
 * rows do not change the reported line range. The window is bounded so a huge
 * editor can never flood the bridge; long text is clipped on a line boundary.
 */
export function readVisibleWindow(editor: vscode.TextEditor): VisibleWindow | undefined {
  const document = editor.document;
  const visible = editor.visibleRanges;
  if (!visible || visible.length === 0) return undefined;
  let startLine = Number.POSITIVE_INFINITY;
  let endLine = -1;
  for (const range of visible) {
    startLine = Math.min(startLine, range.start.line);
    endLine = Math.max(endLine, range.end.line);
  }
  if (!Number.isFinite(startLine) || endLine < startLine) return undefined;
  const lastDocumentLine = Math.max(0, document.lineCount - 1);
  startLine = Math.max(0, Math.min(startLine, lastDocumentLine));
  endLine = Math.max(startLine, Math.min(endLine, lastDocumentLine));
  const cappedEnd = Math.min(endLine, startLine + MAX_VISIBLE_WINDOW_LINES - 1);
  const lines: string[] = [];
  let chars = 0;
  let lastIncluded = startLine - 1;
  for (let line = startLine; line <= cappedEnd; line += 1) {
    const text = document.lineAt(line).text;
    const separator = lines.length === 0 ? 0 : 1;
    if (chars + separator + text.length > MAX_VISIBLE_WINDOW_CHARS) {
      const room = MAX_VISIBLE_WINDOW_CHARS - chars - separator;
      if (room > 0) {
        lines.push(text.slice(0, room));
        lastIncluded = line;
      }
      break;
    }
    lines.push(text);
    chars += separator + text.length;
    lastIncluded = line;
  }
  if (lines.length === 0) lines.push("");
  const text = lines.join("\n");
  if (text.length === 0) return undefined;
  return {
    startLine,
    endLine: lastIncluded,
    text,
  };
}

function shouldUseCachedSelectionSnapshot(): boolean {
  if (!cachedSelectionSnapshot) return false;
  if (!isActiveTerminalEditorTab()) return false;
  return isSnapshotOpenInTab(cachedSelectionSnapshot);
}

function isActiveTerminalEditorTab(): boolean {
  const activeTab = vscode.window.tabGroups.activeTabGroup.activeTab;
  return activeTab?.input instanceof vscode.TabInputTerminal;
}

function isSnapshotOpenInTab(snapshot: EditorSelectionSnapshot): boolean {
  return vscode.window.tabGroups.all.some((group) =>
    group.tabs.some((tab) => tabInputContainsFilePath(tab.input, snapshot.filePath)),
  );
}

function tabInputContainsFilePath(input: vscode.Tab["input"], filePath: string): boolean {
  if (
    input instanceof vscode.TabInputText ||
    input instanceof vscode.TabInputCustom ||
    input instanceof vscode.TabInputNotebook
  ) {
    return uriMatchesFilePath(input.uri, filePath);
  }

  if (input instanceof vscode.TabInputTextDiff || input instanceof vscode.TabInputNotebookDiff) {
    return (
      uriMatchesFilePath(input.original, filePath) || uriMatchesFilePath(input.modified, filePath)
    );
  }

  return false;
}

function uriMatchesFilePath(uri: vscode.Uri, filePath: string): boolean {
  return uri.scheme === "file" && uri.fsPath === filePath;
}
