// ABOUTME: Browser-safe identity for IDE code references carried by durable user messages.
// ABOUTME: Validate persisted tag metadata without depending on Node path modules or message code bodies.
import type {
  IdeReferenceLineRange,
  IdeReferenceTag,
  SelectionRange,
  VisibleWindow,
} from "./protocol.js";

/** Maximum number of references shown on one message. */
export const MAX_REFERENCE_TAGS = 8;
/** Maximum line spans accepted for one reference. */
export const MAX_REFERENCE_RANGES = 64;
const MAX_PATH_CHARS = 4096;
const MAX_LABEL_CHARS = 1024;
const LINE_OFFSET = 1;

/** Project selected editor ranges onto one-based inclusive line spans. */
export function selectionLineRanges(ranges: readonly SelectionRange[]): IdeReferenceLineRange[] {
  return ranges.map((range) => ({
    start: range.selection.start.line + LINE_OFFSET,
    end: range.selection.end.line + LINE_OFFSET,
  }));
}

/** Project a visible editor window onto one one-based inclusive line span. */
export function windowLineRanges(window: VisibleWindow): IdeReferenceLineRange[] {
  return [{ start: window.startLine + LINE_OFFSET, end: window.endLine + LINE_OFFSET }];
}

/** Format an inclusive line span compactly: `33`, `33–37`. */
export function formatReferenceLineRange(range: IdeReferenceLineRange): string {
  return range.start === range.end ? String(range.start) : `${range.start}\u2013${range.end}`;
}

/** Build the compact file label shown by the composer dock and transcript tag. */
export function formatReferenceLabel(
  fileName: string,
  ranges: readonly IdeReferenceLineRange[],
): string {
  return `${fileName}:${ranges.map(formatReferenceLineRange).join(", ")}`;
}

/** Human-readable line ranges for tooltips: `L33-L37, L51`. */
export function formatReferenceRanges(ranges: readonly IdeReferenceLineRange[]): string {
  return ranges
    .map((range) =>
      range.start === range.end ? `L${range.start}` : `L${range.start}-L${range.end}`,
    )
    .join(", ");
}

/**
 * Turn an absolute file path into the compact reference path: workspace-relative
 * POSIX path when the file lives under `workspaceFolder`, otherwise the
 * absolute POSIX path. Purely lexical so it behaves the same in Node and browsers.
 */
export function toReferencePath(
  filePath: string,
  workspaceFolder?: string,
  separators: readonly string[] = ["/", "\\"],
): string {
  let normalized = filePath;
  let folder = workspaceFolder;
  for (const separator of separators) {
    if (separator === "/") {
      normalized = normalized.split("\\").join("/");
      continue;
    }
    normalized = normalized.split(separator).join("/");
    if (folder !== undefined) folder = folder.split(separator).join("/");
  }
  normalized = normalized.replace(/\/+/g, "/");
  if (folder === undefined) return normalized;
  folder = folder.replace(/\/+$/, "");
  if (folder === "") return normalized;
  if (normalized.startsWith(`${folder}/`)) return normalized.slice(folder.length + 1);
  return normalized;
}

/** Last path segment of a POSIX-style reference path. */
export function referenceFileName(path: string): string {
  const segments = path.split("/").filter(Boolean);
  return segments.at(-1) ?? path;
}

/** Full path + ranges title for tooltips. */
export function referenceTitle(reference: Pick<IdeReferenceTag, "path" | "ranges">): string {
  return `${reference.path} ${formatReferenceRanges(reference.ranges)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLineNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

/** Validate one persisted line range. */
export function isIdeReferenceLineRange(value: unknown): value is IdeReferenceLineRange {
  return (
    isRecord(value) &&
    isLineNumber(value.start) &&
    isLineNumber(value.end) &&
    value.start <= value.end
  );
}

/** Validate one persisted reference tag (structural, bounded, JSON-safe). */
export function isIdeReferenceTag(value: unknown): value is IdeReferenceTag {
  if (!isRecord(value)) return false;
  if (value.kind !== "selection" && value.kind !== "window") return false;
  if (
    typeof value.path !== "string" ||
    value.path.length === 0 ||
    value.path.length > MAX_PATH_CHARS ||
    value.path.includes("\0")
  )
    return false;
  if (
    typeof value.label !== "string" ||
    value.label.length === 0 ||
    value.label.length > MAX_LABEL_CHARS
  )
    return false;
  if (
    !Array.isArray(value.ranges) ||
    value.ranges.length === 0 ||
    value.ranges.length > MAX_REFERENCE_RANGES ||
    !value.ranges.every(isIdeReferenceLineRange)
  )
    return false;
  return true;
}

/**
 * Read valid IDE reference tags from a durable `user/message` source.
 * Anything malformed is ignored rather than rendered, keeping old or foreign
 * sources harmless. Returns undefined when there is nothing to show.
 */
export function ideReferencesFromSource(source: unknown): readonly IdeReferenceTag[] | undefined {
  if (!isRecord(source) || source.kind !== "user") return undefined;
  const candidate = source.ideReferences;
  if (!Array.isArray(candidate) || candidate.length === 0 || candidate.length > MAX_REFERENCE_TAGS)
    return undefined;
  const references: IdeReferenceTag[] = [];
  for (const entry of candidate) {
    if (!isIdeReferenceTag(entry)) return undefined;
    references.push({
      kind: entry.kind,
      path: entry.path,
      label: entry.label,
      ranges: entry.ranges.map((range) => ({ start: range.start, end: range.end })),
    });
  }
  return references;
}
