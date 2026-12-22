// ABOUTME: Verifies VS Code selection extraction and terminal-editor cache behavior.
// ABOUTME: Exercises real selection logic with a mocked VS Code API surface.
import { beforeEach, describe, expect, it, vi } from "vitest";

const { state, TabInputTerminal, TabInputText } = vi.hoisted(() => {
  class TabInputTerminal {}
  class TabInputText {
    constructor(readonly uri: { scheme: string; fsPath: string }) {}
  }
  const state = {
    activeTextEditor: undefined as unknown,
    activeTab: undefined as unknown,
    tabs: [] as unknown[],
    getWorkspaceFolder: vi.fn(),
  };
  return { state, TabInputTerminal, TabInputText };
});

vi.mock("vscode", () => ({
  window: {
    get activeTextEditor() {
      return state.activeTextEditor;
    },
    tabGroups: {
      get activeTabGroup() {
        return { activeTab: state.activeTab };
      },
      get all() {
        return [{ tabs: state.tabs }];
      },
    },
  },
  workspace: { getWorkspaceFolder: state.getWorkspaceFolder },
  TabInputTerminal,
  TabInputText,
  TabInputCustom: class {
    uri: unknown;
  },
  TabInputNotebook: class {
    uri: unknown;
  },
  TabInputTextDiff: class {
    original: unknown;
    modified: unknown;
  },
  TabInputNotebookDiff: class {
    original: unknown;
    modified: unknown;
  },
}));

function editor(
  path: string,
  selections: Array<{
    empty: boolean;
    text: string;
    start: { line: number; character: number };
    end: { line: number; character: number };
  }> = [],
  options: {
    lines?: string[];
    visibleRanges?: Array<{ start: { line: number }; end: { line: number } }>;
  } = {},
) {
  const uri = { scheme: "file", fsPath: path };
  const lines = options.lines ?? [];
  const document = {
    uri,
    lineCount: lines.length,
    lineAt: (line: number) => ({ text: lines[line] ?? "" }),
    getText: (selection: { text: string }) => selection.text,
  };
  return {
    document,
    selections: selections.map(({ empty, ...selection }) => ({ ...selection, isEmpty: empty })),
    visibleRanges: options.visibleRanges,
  };
}

beforeEach(() => {
  vi.resetModules();
  state.activeTextEditor = undefined;
  state.activeTab = undefined;
  state.tabs = [];
  state.getWorkspaceFolder.mockReset().mockReturnValue({ uri: { fsPath: "/work" } });
});

describe("getActiveSelectionSnapshot", () => {
  it("returns no snapshot without an active editor or for a non-file document", async () => {
    const { getActiveSelectionSnapshot } = await import("../src/selection.js");
    expect(getActiveSelectionSnapshot()).toBeUndefined();

    state.activeTextEditor = {
      document: { uri: { scheme: "untitled", fsPath: "untitled:buffer" }, getText: () => "text" },
      selections: [],
    };
    expect(getActiveSelectionSnapshot()).toBeUndefined();
  });

  it("collects multiple non-empty selections and includes workspace metadata", async () => {
    const active = editor("/work/file.ts", [
      {
        empty: false,
        text: "chosen",
        start: { line: 1, character: 2 },
        end: { line: 2, character: 0 },
      },
      {
        empty: false,
        text: "also chosen",
        start: { line: 4, character: 1 },
        end: { line: 4, character: 12 },
      },
      { empty: true, text: "", start: { line: 3, character: 0 }, end: { line: 3, character: 0 } },
    ]);
    state.activeTextEditor = active;
    const { getActiveSelectionSnapshot } = await import("../src/selection.js");

    expect(getActiveSelectionSnapshot()).toEqual({
      source: "vscode",
      filePath: "/work/file.ts",
      workspaceFolder: "/work",
      ranges: [
        {
          text: "chosen",
          selection: { start: { line: 1, character: 2 }, end: { line: 2, character: 0 } },
        },
        {
          text: "also chosen",
          selection: { start: { line: 4, character: 1 }, end: { line: 4, character: 12 } },
        },
      ],
    });
  });

  it("uses the cached file only while its terminal editor tab is active and the file remains open", async () => {
    state.activeTextEditor = editor("/work/file.ts", [
      {
        empty: false,
        text: "cached",
        start: { line: 0, character: 0 },
        end: { line: 0, character: 6 },
      },
    ]);
    const { getActiveSelectionSnapshot } = await import("../src/selection.js");
    const initial = getActiveSelectionSnapshot();
    expect(initial?.filePath).toBe("/work/file.ts");

    state.activeTextEditor = undefined;
    state.activeTab = { input: new TabInputTerminal() };
    state.tabs = [{ input: new TabInputText({ scheme: "file", fsPath: "/work/file.ts" }) }];
    expect(getActiveSelectionSnapshot()).toEqual(initial);

    state.tabs = [];
    expect(getActiveSelectionSnapshot()).toBeUndefined();
  });

  it("captures the visible editor window as the window when nothing is selected", async () => {
    state.activeTextEditor = editor("/work/file.ts", [], {
      lines: ["zero", "one", "two", "three", "four"],
      visibleRanges: [{ start: { line: 1 }, end: { line: 3 } }],
    });
    // visibleRanges union: min start line 1 .. max end line 3
    const { getActiveSelectionSnapshot } = await import("../src/selection.js");
    const snapshot = getActiveSelectionSnapshot();
    expect(snapshot?.ranges).toEqual([]);
    expect(snapshot?.window).toEqual({ startLine: 1, endLine: 3, text: "one\ntwo\nthree" });
  });

  it("keeps the selection while still reporting its visible window", async () => {
    state.activeTextEditor = editor(
      "/work/file.ts",
      [
        {
          empty: false,
          text: "two",
          start: { line: 2, character: 0 },
          end: { line: 2, character: 3 },
        },
      ],
      {
        lines: ["zero", "one", "two", "three"],
        visibleRanges: [{ start: { line: 1 }, end: { line: 2 } }],
      },
    );
    const { getActiveSelectionSnapshot } = await import("../src/selection.js");
    const snapshot = getActiveSelectionSnapshot();
    expect(snapshot?.ranges).toHaveLength(1);
    expect(snapshot?.ranges[0]?.text).toBe("two");
    expect(snapshot?.window).toEqual({ startLine: 1, endLine: 2, text: "one\ntwo" });
  });

  it("bounds the visible window to the line and character limits and omits it without visible ranges", async () => {
    const huge = Array.from({ length: 500 }, (_, index) => `line-${index}`);
    const { readVisibleWindow } = await import("../src/selection.js");
    const bounded = readVisibleWindow(
      editor("/work/big.ts", [], {
        lines: huge,
        visibleRanges: [{ start: { line: 0 }, end: { line: 499 } }],
      }) as never,
    );
    expect(bounded).toBeDefined();
    expect(bounded!.startLine).toBe(0);
    expect(bounded!.endLine).toBe(399);
    expect(bounded!.text.split("\n")).toHaveLength(400);

    const wide = readVisibleWindow(
      editor("/work/wide.ts", [], {
        lines: ["a".repeat(70_000)],
        visibleRanges: [{ start: { line: 0 }, end: { line: 0 } }],
      }) as never,
    );
    expect(wide).toEqual({ startLine: 0, endLine: 0, text: "a".repeat(64_000) });

    const none = readVisibleWindow(editor("/work/none.ts", [], { lines: ["x"] }) as never);
    expect(none).toBeUndefined();
  });
});
