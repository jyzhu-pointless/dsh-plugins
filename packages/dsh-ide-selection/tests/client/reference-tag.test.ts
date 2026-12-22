// ABOUTME: Verify status-event parsing and durable-source selection for reference tags.
// ABOUTME: Ensure malformed references are ignored and only tagged user messages are elected.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react", () => ({
  createElement: (type: unknown, props: unknown) => ({ type, props }),
  useEffect: vi.fn(),
  useLayoutEffect: vi.fn(),
  useMemo: vi.fn((factory: () => unknown) => factory()),
  useState: vi.fn((initial: unknown) => [initial, vi.fn()]),
}));

import {
  selectSentReferences,
  sentReferences,
  statusReference,
} from "../../src/client/reference-tag.js";
import type { IdeReferenceTag } from "../../src/shared/protocol.js";

const tag: IdeReferenceTag = {
  kind: "window",
  path: "src/example.ts",
  label: "example.ts:12–15",
  ranges: [{ start: 12, end: 15 }],
};

afterEach(() => vi.clearAllMocks());

describe("reference tag parsing", () => {
  it("reads a valid reference from a connected status event only", () => {
    expect(statusReference({ type: "status", connected: true, reference: tag })).toEqual(tag);
    expect(statusReference({ type: "status", connected: false, reference: tag })).toBeUndefined();
    expect(statusReference({ type: "status", connected: true })).toBeUndefined();
    expect(
      statusReference({ type: "status", connected: true, reference: { ...tag, ranges: [] } }),
    ).toBeUndefined();
    expect(
      statusReference({ type: "status", connected: true, reference: { ...tag, kind: "file" } }),
    ).toBeUndefined();
    expect(statusReference(null)).toBeUndefined();
  });

  it("elects only durable user messages that carry validated ideReferences", () => {
    const message = { kind: "user", ideReferences: [tag] };
    expect(sentReferences(message)).toEqual([tag]);
    expect(selectSentReferences({ source: message })).toEqual([tag]);
    expect(selectSentReferences({ source: { kind: "user" } })).toBeUndefined();
    expect(
      selectSentReferences({ source: { kind: "assistant", ideReferences: [tag] } }),
    ).toBeUndefined();
    expect(selectSentReferences({ source: null })).toBeUndefined();
    expect(
      selectSentReferences({ source: { kind: "user", ideReferences: [{ ...tag, label: "" }] } }),
    ).toBeUndefined();
  });
});
