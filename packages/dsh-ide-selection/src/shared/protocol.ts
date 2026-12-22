// ABOUTME: Defines DSH IDE selection protocol v1 and lock-file contracts.
// ABOUTME: Adapted from pi-x-ide's shared protocol types for the VS Code-only bridge.

export const PROTOCOL_VERSION = 1;
export const AUTH_HEADER = "x-pi-x-ide-authorization";
export const LOCK_FILE_EXTENSION = ".lock";
/** Bound the number of visible lines forwarded from one editor window. */
export const MAX_VISIBLE_WINDOW_LINES = 400;
/** Bound the visible text of one window snapshot. */
export const MAX_VISIBLE_WINDOW_CHARS = 64_000;

export interface Position {
  line: number;
  character: number;
}

export interface SelectionRange {
  text: string;
  selection: {
    start: Position;
    end: Position;
  };
}

/**
 * Lines the active editor window currently shows, with the text of those lines.
 *
 * Unlike a selection, a window is not something the user explicitly picked, so
 * it is carried separately and only reaches a model turn when the user sends a
 * reference to it. Text is always read from the VS Code document buffer, never
 * from disk.
 */
export interface VisibleWindow {
  /** Inclusive first visible line (zero-based, as VS Code reports it). */
  startLine: number;
  /** Inclusive last visible line (zero-based). */
  endLine: number;
  /** Visible text, one entry per line from `startLine` through `endLine`. */
  text: string;
}

export interface EditorSelectionSnapshot {
  source: "vscode";
  filePath: string;
  workspaceFolder?: string;
  ranges: SelectionRange[];
  /** Present when the bridge reports the visible editor window (additive v1 field). */
  window?: VisibleWindow;
  receivedAt?: number;
}

/** What the user is currently pointing at in the IDE. */
export type ReferenceKind = "selection" | "window";

/**
 * One code reference carried by a user message.
 *
 * `text` is the exact code for `kind`: the selected text, or the visible lines
 * of the window. `ranges` are one-based inclusive line spans for display/tool
 * routing. The list is recorded in the durable `user/message` source so the
 * transcript can show the same tag the composer showed before sending.
 */
export interface IdeReferenceLineRange {
  /** One-based inclusive first line. */
  start: number;
  /** One-based inclusive last line. */
  end: number;
}

export interface IdeReferenceTag {
  kind: ReferenceKind;
  /** Workspace-relative POSIX path when the file is inside the workspace, else absolute. */
  path: string;
  /** Compact display label, e.g. `migration.rs:33–37`. */
  label: string;
  /** One-based inclusive line spans, e.g. `[{start:33,end:37},{start:51,end:51}]`. */
  ranges: IdeReferenceLineRange[];
}

/**
 * Additive metadata recorded on the durable `user/message` source. The code
 * body itself is not copied here: it is prepared once as IDE context for the
 * same step, and the tag only lets the transcript show what was referenced.
 */
export interface IdeUserSourceExtras {
  ideReferences?: IdeReferenceTag[];
}

export interface IdeLockFile {
  version: 1;
  ide: "vscode";
  name: string;
  transport: "ws";
  host: "127.0.0.1";
  port: number;
  authToken: string;
  workspaceFolders: string[];
  pid?: number;
  runningInWindows?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DiagnosticContextLine {
  line: number;
  text: string;
}

export interface IdeDiagnostic {
  severity: "error" | "warning";
  message: string;
  source?: string;
  code?: string | number;
  range: { start: Position; end: Position };
  selectedText: string;
  contextLines: DiagnosticContextLine[];
}

export type DiagnosticAction = "send-diagnostic" | "fix";

export interface DiagnosticContext {
  source: "vscode";
  action?: DiagnosticAction;
  filePath: string;
  workspaceFolder?: string;
  documentVersion: number;
  diagnostics: IdeDiagnostic[];
}

export interface InitializeParams {
  protocolVersion: number;
  client?: { name?: string; version?: string };
  cwd?: string;
}

export interface InitializeResult {
  protocolVersion: number;
  server: { name: string; version?: string; ide: "vscode" };
}
