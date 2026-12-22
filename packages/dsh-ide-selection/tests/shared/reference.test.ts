// ABOUTME: Check live reference selection, tag formatting, and context rendering.
// ABOUTME: Keep selection precedence, visible-window fallback, and persisted tag validation aligned.
import { describe, expect, it } from "vitest";
import {
  activeIdeReference,
  formatReferenceContext,
  formatReferenceTag,
} from "../../src/shared/format.js";
import {
  formatReferenceLabel,
  formatReferenceRanges,
  ideReferencesFromSource,
  isIdeReferenceTag,
  toReferencePath,
} from "../../src/shared/reference.js";
import { validateSnapshot } from "../../src/shared/client.js";
import type { EditorSelectionSnapshot, IdeLockFile } from "../../src/shared/protocol.js";

const selectionSnapshot: EditorSelectionSnapshot = {
  source: "vscode",
  filePath: "/project/src/example.ts",
  workspaceFolder: "/project",
  ranges: [
    {
      text: "const a = 1;\nconst b = 2;",
      selection: { start: { line: 9, character: 0 }, end: { line: 10, character: 12 } },
    },
  ],
  window: { startLine: 5, endLine: 30, text: "window code" },
};

const windowSnapshot: EditorSelectionSnapshot = {
  source: "vscode",
  filePath: "/project/src/example.ts",
  workspaceFolder: "/project",
  ranges: [],
  window: { startLine: 11, endLine: 14, text: "line 12\nline 13\nline 14\nline 15" },
};

describe("reference selection", () => {
  it("prefers an explicit selection over the visible window", () => {
    const active = activeIdeReference(selectionSnapshot);
    expect(active?.kind).toBe("selection");
    expect(active?.ranges).toEqual([{ start: 10, end: 11 }]);
    expect(formatReferenceTag(selectionSnapshot)).toEqual({
      kind: "selection",
      path: "src/example.ts",
      label: "example.ts:10–11",
      ranges: [{ start: 10, end: 11 }],
    });
  });

  it("falls back to visible lines when there is no selection", () => {
    expect(activeIdeReference(windowSnapshot)?.kind).toBe("window");
    expect(formatReferenceTag(windowSnapshot)).toEqual({
      kind: "window",
      path: "src/example.ts",
      label: "example.ts:12–15",
      ranges: [{ start: 12, end: 15 }],
    });
  });

  it("emits no tag when there is neither a selection nor visible text", () => {
    const { window: _window, ...withoutWindow } = windowSnapshot;
    expect(formatReferenceTag(withoutWindow)).toBeUndefined();
    expect(
      formatReferenceTag({ ...windowSnapshot, window: { startLine: 0, endLine: 0, text: "" } }),
    ).toBeUndefined();
  });

  it("renders visible-window context with kind, lines, path, and bounded code", () => {
    const text = formatReferenceContext(windowSnapshot)!;
    expect(text).toContain('kind="window"');
    expect(text).toContain("L12-L15");
    expect(text).toContain("/project/src/example.ts");
    expect(text).toContain("line 12\nline 13");
    const bounded = formatReferenceContext(windowSnapshot, { maxChars: 5 })!;
    expect(bounded).toContain("line ");
    expect(bounded).not.toContain("line 13");
    expect(bounded).toContain("Visible window text truncated");
  });

  it("keeps the original selected-context format for explicit selections", () => {
    const text = formatReferenceContext(selectionSnapshot)!;
    expect(text).toContain("<system-reminder><selected-context>");
    expect(text).toContain("The user selected L10-L11");
    expect(text).not.toContain("window code");
  });

  it("returns undefined context only when nothing is referenced", () => {
    const { window: _window, ...withoutWindow } = windowSnapshot;
    expect(formatReferenceContext(withoutWindow)).toBeUndefined();
  });
});

describe("reference paths and persisted tags", () => {
  it("normalizes workspace-relative POSIX paths and falls back to absolute paths", () => {
    expect(toReferencePath("/project/src/example.ts", "/project")).toBe("src/example.ts");
    expect(toReferencePath("/elsewhere/example.ts", "/project")).toBe("/elsewhere/example.ts");
    expect(toReferencePath("C:\\project\\src\\example.ts", "C:\\project", ["\\"])).toBe(
      "src/example.ts",
    );
    expect(toReferencePath("/project/src/example.ts", "/project/")).toBe("src/example.ts");
  });

  it("formats ranges and labels compactly", () => {
    expect(
      formatReferenceLabel("a.rs", [
        { start: 3, end: 3 },
        { start: 8, end: 10 },
      ]),
    ).toBe("a.rs:3, 8–10");
    expect(
      formatReferenceRanges([
        { start: 3, end: 3 },
        { start: 8, end: 10 },
      ]),
    ).toBe("L3, L8-L10");
  });

  it("validates durable source tags and rejects malformed shapes", () => {
    const tag = formatReferenceTag(windowSnapshot)!;
    expect(isIdeReferenceTag(tag)).toBe(true);
    expect(ideReferencesFromSource({ kind: "user", ideReferences: [tag] })).toEqual([tag]);
    expect(ideReferencesFromSource({ kind: "user" })).toBeUndefined();
    expect(
      ideReferencesFromSource({ kind: "user", ideReferences: [{ ...tag, kind: "bogus" }] }),
    ).toBeUndefined();
    expect(
      ideReferencesFromSource({
        kind: "user",
        ideReferences: [{ ...tag, ranges: [{ start: 0, end: 1 }] }],
      }),
    ).toBeUndefined();
    expect(
      ideReferencesFromSource({ kind: "ide-selection-context", ideReferences: [tag] }),
    ).toBeUndefined();
    expect(
      ideReferencesFromSource({ kind: "user", ideReferences: [{ ...tag, path: "" }] }),
    ).toBeUndefined();
  });
});

describe("snapshot window validation", () => {
  const lock: IdeLockFile = {
    version: 1,
    ide: "vscode",
    name: "Visual Studio Code",
    transport: "ws",
    host: "127.0.0.1",
    port: 1234,
    authToken: "secret",
    workspaceFolders: ["/project"],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  const base = {
    source: "vscode",
    filePath: "/project/src/a.ts",
    workspaceFolder: "/project",
    ranges: [],
  };

  it("accepts a bounded contiguous visible window", () => {
    const snapshot = validateSnapshot(
      { ...base, window: { startLine: 0, endLine: 2, text: "a\nb\nc" } },
      lock,
    );
    expect(snapshot?.window).toEqual({ startLine: 0, endLine: 2, text: "a\nb\nc" });
  });

  it("drops malformed or oversized windows while keeping the selection snapshot", () => {
    for (const window of [
      { startLine: -1, endLine: 2, text: "x" },
      { startLine: 3, endLine: 2, text: "x" },
      { startLine: 0, endLine: 2, text: "" },
      { startLine: 0, endLine: 400, text: "x" },
      { startLine: 0.5, endLine: 2, text: "x" },
      { startLine: 0, endLine: 2, text: "x".repeat(64_001) },
      "not-a-window",
    ]) {
      const snapshot = validateSnapshot({ ...base, window }, lock);
      expect(snapshot).toBeDefined();
      expect(snapshot?.window).toBeUndefined();
    }
  });
});
