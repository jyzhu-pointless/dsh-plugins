// ABOUTME: Render IDE selections in the selected-context reminder format.
// ABOUTME: Adapted from pi-x-ide (Apache-2.0); bound text across selected ranges.
import { basename, isAbsolute, relative, sep } from "node:path";
import type {
  EditorSelectionSnapshot,
  IdeReferenceTag,
  IdeReferenceLineRange,
} from "./protocol.js";
import { createSelectionReference, type SelectionReference } from "./selection-reference.js";
import {
  formatReferenceLabel,
  MAX_REFERENCE_TAGS,
  referenceFileName,
  selectionLineRanges,
  toReferencePath,
  windowLineRanges,
} from "./reference.js";

const DEFAULT_MAX_CHARS = 24_000;
const LINE_OFFSET = 1;
const TRUNCATION_NOTICE = "\n[Selection text truncated to keep the prompt size bounded.]";
const WINDOW_TRUNCATION_NOTICE =
  "\n[Visible window text truncated to keep the prompt size bounded.]";

/** Format the first selected range as a pi-x-ide-style input reference. */
export function formatRangeMention(snapshot: EditorSelectionSnapshot): string {
  let path = snapshot.filePath;
  if (snapshot.workspaceFolder) {
    const rel = relative(snapshot.workspaceFolder, path);
    if (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)) path = rel;
  }
  path = path.replaceAll("\\", "/");
  const first = snapshot.ranges[0];
  if (!first) return `@${path}`;
  const start = first.selection.start.line + LINE_OFFSET;
  const end = first.selection.end.line + LINE_OFFSET;
  return `@${path}#L${start}${start === end ? "" : `-L${end}`}`;
}

/** Display one path and range as a native chip, without storing selected code. */
export function formatSelectionReference(snapshot: EditorSelectionSnapshot): SelectionReference {
  const first = snapshot.ranges[0];
  let label = basename(snapshot.filePath.replaceAll("\\", "/"));
  if (first) {
    const start = first.selection.start.line + LINE_OFFSET;
    const end = first.selection.end.line + LINE_OFFSET;
    label += `:${start}${start === end ? "" : `–${end}`}`;
  }
  return createSelectionReference(formatRangeMention(snapshot), label);
}

/** Expand each selected range into its own independently editable path reference. */
export function formatSelectionReferences(snapshot: EditorSelectionSnapshot): SelectionReference[] {
  return snapshot.ranges.length === 0
    ? [formatSelectionReference(snapshot)]
    : snapshot.ranges.map((range) => formatSelectionReference({ ...snapshot, ranges: [range] }));
}

/** Render local editor context without reading any file from disk. */
export function formatEditorContext(
  snapshot: EditorSelectionSnapshot,
  options: { maxChars?: number } = {},
): string {
  const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS;
  if (!Number.isSafeInteger(maxChars) || maxChars <= 0) {
    throw new RangeError("maxChars must be a positive safe integer");
  }
  if (snapshot.ranges.length === 0) {
    return `<system-reminder><selected-context>\nThe user currently has \`${snapshot.filePath}\` open in ${snapshot.source}. This may or may not be relevant.\n</selected-context></system-reminder>\n`;
  }

  const sections: string[] = [];
  let remaining = maxChars;
  let truncated = false;
  for (const [index, range] of snapshot.ranges.entries()) {
    if (remaining === 0) {
      truncated = true;
      break;
    }
    const start = range.selection.start.line + LINE_OFFSET;
    const end = range.selection.end.line + LINE_OFFSET;
    const lineRange = start === end ? `L${start}` : `L${start}-L${end}`;
    const label =
      snapshot.ranges.length === 1 ? "The user selected" : `Selection ${index + LINE_OFFSET}`;
    const text = range.text.slice(0, remaining);
    truncated ||= text.length < range.text.length;
    remaining -= text.length;
    sections.push(
      `${label} ${lineRange} from \`${snapshot.filePath}\` in ${snapshot.source}:\n\`\`\`\n${text}\n\`\`\``,
    );
  }
  return `<system-reminder><selected-context>\n${sections.join("\n")}\nThis may or may not be relevant.${truncated ? TRUNCATION_NOTICE : ""}\n</selected-context></system-reminder>\n`;
}

/** The reference the user is currently pointing at: explicit selection first, else the visible window. */
export type ActiveIdeReference =
  | { kind: "selection"; ranges: IdeReferenceLineRange[]; text: string }
  | { kind: "window"; ranges: IdeReferenceLineRange[]; text: string };

/**
 * Pick the active reference from a snapshot. Selection wins; when there is no
 * selection (or only collapsed carets), the editor window's visible lines are
 * the reference. Returns undefined when neither carries text.
 */
export function activeIdeReference(
  snapshot: EditorSelectionSnapshot,
): ActiveIdeReference | undefined {
  if (snapshot.ranges.length > 0) {
    return {
      kind: "selection",
      ranges: selectionLineRanges(snapshot.ranges),
      text: snapshot.ranges.map((range) => range.text).join("\n"),
    };
  }
  if (snapshot.window !== undefined && snapshot.window.text.length > 0) {
    return {
      kind: "window",
      ranges: windowLineRanges(snapshot.window),
      text: snapshot.window.text,
    };
  }
  return undefined;
}

/** Workspace-relative POSIX path when the file lives inside the workspace, else absolute. */
export function referencePathFor(snapshot: EditorSelectionSnapshot): string {
  return toReferencePath(snapshot.filePath, snapshot.workspaceFolder);
}

/** Code-free tag describing what the user references; shown above the composer and on sent messages. */
export function formatReferenceTag(snapshot: EditorSelectionSnapshot): IdeReferenceTag | undefined {
  const active = activeIdeReference(snapshot);
  if (!active) return undefined;
  const path = referencePathFor(snapshot);
  const ranges = active.ranges.slice(0, MAX_REFERENCE_TAGS);
  return {
    kind: active.kind,
    path,
    label: formatReferenceLabel(referenceFileName(path), ranges),
    ranges,
  };
}

/**
 * Render the referenced code as IDE context for the turn.
 *
 * Selection text and visible-window text are both captured from the editor's
 * in-memory snapshot; nothing is read from disk. The renderer only emits the
 * active reference (selection first) so the same code is never attached twice
 * when a selection sits inside the visible window.
 */
export function formatReferenceContext(
  snapshot: EditorSelectionSnapshot,
  options: { maxChars?: number } = {},
): string | undefined {
  const active = activeIdeReference(snapshot);
  if (!active) return undefined;
  const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS;
  if (!Number.isSafeInteger(maxChars) || maxChars <= 0) {
    throw new RangeError("maxChars must be a positive safe integer");
  }
  if (active.kind === "selection") {
    // Preserve the historical selected-context reminder format for explicit selections.
    return formatEditorContext(snapshot, { maxChars });
  }
  const path = snapshot.filePath;
  const ranges = active.ranges;
  const lineRanges = ranges
    .map((range) =>
      range.start === range.end ? `L${range.start}` : `L${range.start}-L${range.end}`,
    )
    .join(", ");
  const text = active.text.slice(0, maxChars);
  const truncated = text.length < active.text.length;
  const language = languageHint(path);
  const intro = `The user is referencing the visible lines ${lineRanges} of \`${path}\` in ${snapshot.source} (the editor window they were looking at, not a text selection):`;
  return (
    `<system-reminder><ide-reference kind="window" path=${JSON.stringify(path)} lines=${JSON.stringify(lineRanges)}>\n` +
    `${intro}\n` +
    "```" +
    language +
    "\n" +
    text +
    "\n```\n" +
    `This may or may not be relevant.${truncated ? WINDOW_TRUNCATION_NOTICE : ""}\n` +
    "</ide-reference></system-reminder>\n"
  );
}

function languageHint(filePath: string): string {
  const ext = filePath.slice(filePath.lastIndexOf(".") + 1).toLowerCase();
  if (!filePath.includes(".") || !/^[a-z0-9]{1,12}$/.test(ext)) return "";
  const hints: Record<string, string> = {
    ts: "ts",
    tsx: "tsx",
    js: "js",
    jsx: "jsx",
    rs: "rust",
    py: "python",
    md: "markdown",
    json: "json",
    css: "css",
    html: "html",
    sh: "bash",
    bash: "bash",
    zsh: "bash",
    go: "go",
    c: "c",
    h: "c",
    cpp: "cpp",
  };
  return hints[ext] ?? ext;
}
