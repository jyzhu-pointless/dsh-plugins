// ABOUTME: Render the live IDE code reference above the composer and above acknowledged user messages.
// ABOUTME: Reuse the code-free tag shared by status events and durable message sources.
import {
  createElement,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactElement,
} from "react";
import type { IdeReferenceTag } from "../shared/protocol.js";
import {
  formatReferenceRanges,
  ideReferencesFromSource,
  isIdeReferenceTag,
} from "../shared/reference.js";
import { subscribeIdeEvents } from "./ide-stream.js";
import { LOCALE_NS } from "./locales.js";
import type { Translate } from "./targets.js";

const REFERENCE_STYLE_ID = "dsh-ide-selection-reference";
const REFERENCE_FONT_FALLBACK = "var(--dsh-content-font-size-secondary, 13px)";

const REFERENCE_CSS = [
  ".dsh-ide-ref-dock{display:flex;flex-wrap:wrap;align-items:center;gap:6px;box-sizing:border-box;min-width:0;margin:0 0 6px;padding:0 2px}",
  ".dsh-ide-ref-chips{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0;max-width:100%}",
  ".dsh-ide-ref-dock .dsh-ide-ref-chips{justify-content:flex-start}",
  ".dsh-ide-ref-sent{align-self:flex-end;display:flex;justify-content:flex-end;max-width:100%;margin:0 0 2px}",
  ".dsh-ide-ref-chip{display:inline-flex;align-items:center;gap:5px;box-sizing:border-box;max-width:100%;min-width:0;padding:1px 9px 1px 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:calc(" +
    REFERENCE_FONT_FALLBACK +
    " - 1px);line-height:calc(20px + var(--dsh-content-font-delta-secondary, 0px));vertical-align:middle}",
  ".dsh-ide-ref-chip-icon{flex:none;display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;color:var(--dsw-alias-brand-primary)}",
  ".dsh-ide-ref-chip-kind{flex:none;color:var(--dsw-alias-label-tertiary)}",
  ".dsh-ide-ref-chip-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}",
].join("");

interface StyleElement {
  id: string;
  textContent: string;
  remove(): void;
}

interface StyleRoot {
  getElementById(id: string): StyleElement | null;
  createElement(tag: "style"): StyleElement;
  head: { appendChild(node: unknown): void };
}

let referenceStyleUsers = 0;

/** Install the reference-tag stylesheet while at least one reference component is mounted. */
function retainReferenceStyle(): () => void {
  const root = (globalThis as { document?: StyleRoot }).document;
  if (!root) return () => {};
  referenceStyleUsers += 1;
  if (!root.getElementById(REFERENCE_STYLE_ID)) {
    const style = root.createElement("style");
    style.id = REFERENCE_STYLE_ID;
    style.textContent = REFERENCE_CSS;
    root.head.appendChild(style);
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    referenceStyleUsers -= 1;
    if (referenceStyleUsers > 0) return;
    referenceStyleUsers = 0;
    root.getElementById(REFERENCE_STYLE_ID)?.remove();
  };
}

/** Parse the reference tag carried by a status event; anything malformed is ignored. */
export function statusReference(value: unknown): IdeReferenceTag | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const event = value as { type?: unknown; connected?: unknown; reference?: unknown };
  if (event.type !== "status" || event.connected !== true) return undefined;
  return isIdeReferenceTag(event.reference) ? event.reference : undefined;
}

/** Parse the reference tags attached to a durable user message source. */
export function sentReferences(source: unknown): readonly IdeReferenceTag[] | undefined {
  return ideReferencesFromSource(source);
}

interface LocaleService {
  register(namespace: string, locale: string, dictionary: Record<string, string>): () => void;
  bind(namespace: string): Translate;
  subscribe?(listener: () => void): () => void;
}

let clientContext: { get(name: string): unknown } | undefined;

/** Re-read the active dictionary; the parameter only invalidates the memo. */
function translateAt(_revision: number): Translate {
  const locale = clientContext?.get("locale") as LocaleService | undefined;
  const bound = locale?.bind(LOCALE_NS);
  if (!bound) {
    return (key) => key;
  }
  return bound;
}

function codeIcon(): ReactElement {
  return createElement(
    "svg",
    {
      className: "dsh-ide-ref-chip-icon",
      viewBox: "0 0 16 16",
      width: 14,
      height: 14,
      "aria-hidden": true,
      focusable: false,
    },
    createElement("path", {
      d: "M4.5 1.75h4.6L12.25 4.9v8.85a.5.5 0 0 1-.5.5h-7.25a.5.5 0 0 1-.5-.5V2.25a.5.5 0 0 1 .5-.5Z",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: 1.2,
      strokeLinejoin: "round",
    }),
    createElement("path", {
      d: "M9 1.9v3.1h3.1M5.8 8h4.4M5.8 10.3h3.1",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: 1.2,
      strokeLinecap: "round",
      strokeLinejoin: "round",
    }),
  );
}

/** One compact reference chip; `t` is optional for the composer dock's fallback path. */
export function ReferenceChip({
  reference,
  t,
}: {
  reference: IdeReferenceTag;
  t?: Translate | undefined;
}): ReactElement {
  const kind = t
    ? t(reference.kind === "selection" ? "reference.selection" : "reference.window")
    : reference.kind === "selection"
      ? "Selection"
      : "Visible window";
  const title = t
    ? t(reference.kind === "selection" ? "reference.title.selection" : "reference.title.window", {
        path: reference.path,
        ranges: formatReferenceRanges(reference.ranges),
      })
    : `${reference.path} ${formatReferenceRanges(reference.ranges)}`;
  const aria = t
    ? t("reference.aria", { label: reference.label, kind })
    : `${kind}: ${reference.label}`;
  return createElement(
    "span",
    {
      className: "dsh-ide-ref-chip",
      "data-ide-reference": reference.kind,
      "data-ide-reference-path": reference.path,
      title,
      "aria-label": aria,
      role: "note",
    },
    codeIcon(),
    createElement("span", { className: "dsh-ide-ref-chip-kind" }, kind),
    createElement("span", { className: "dsh-ide-ref-chip-label" }, reference.label),
  );
}

/**
 * Live reference tag above the composer card. It mirrors the connected IDE:
 * an explicit selection wins, otherwise the visible editor window is offered.
 */
export function ReferenceDock({ sessionId }: { sessionId?: string }): ReactElement | null {
  const [state, setState] = useState<{ sessionId: string; tag: IdeReferenceTag } | undefined>(
    undefined,
  );
  const [localeRevision, setLocaleRevision] = useState(0);
  useLayoutEffect(() => retainReferenceStyle(), []);
  useEffect(() => {
    const locale = clientContext?.get("locale") as LocaleService | undefined;
    return locale?.subscribe?.(() => setLocaleRevision((revision) => revision + 1));
  }, []);
  useEffect(() => {
    if (!sessionId) return undefined;
    const id = sessionId;
    return subscribeIdeEvents(
      id,
      "status",
      (event) => {
        const tag = statusReference(event);
        setState((current) => {
          if (tag === undefined) return current?.sessionId === id ? undefined : current;
          return { sessionId: id, tag };
        });
      },
      () => {
        setState((current) => (current?.sessionId === id ? undefined : current));
      },
    );
  }, [sessionId]);
  const t = useMemo(() => translateAt(localeRevision), [localeRevision]);
  const tag = state?.sessionId === sessionId ? state?.tag : undefined;
  if (tag === undefined) return null;
  return createElement(
    "div",
    { className: "dsh-ide-ref-dock", "data-ide-reference-dock": "" },
    createElement(
      "div",
      { className: "dsh-ide-ref-chips" },
      createElement(ReferenceChip, { reference: tag, t }),
    ),
  );
}

/**
 * Durable transcript tag above an acknowledged user message. Elected by the
 * `conversation.chat.user.before` chain only when the message source carries
 * validated `ideReferences`; every other message renders nothing here.
 */
export function SentReferences({
  matched,
  t,
}: {
  matched?: readonly IdeReferenceTag[];
  t?: Translate;
}): ReactElement | null {
  useLayoutEffect(() => retainReferenceStyle(), []);
  if (!matched || matched.length === 0) return null;
  return createElement(
    "div",
    { className: "dsh-ide-ref-sent", "data-ide-reference-sent": "" },
    createElement(
      "div",
      { className: "dsh-ide-ref-chips" },
      matched.map((reference, index) =>
        createElement(ReferenceChip, {
          key: `${reference.kind}:${reference.path}:${index}`,
          reference,
          t,
        }),
      ),
    ),
  );
}

/** Chain selector for `conversation.chat.user.before`: only messages tagged by this plugin are elected. */
export function selectSentReferences(owner: {
  source?: unknown;
}): readonly IdeReferenceTag[] | undefined {
  return sentReferences(owner.source);
}

/** Bind the client context used by the dock's locale lookup. */
export function bindReferenceContext(ctx: { get(name: string): unknown }): void {
  clientContext = ctx;
}
