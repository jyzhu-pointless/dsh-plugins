// ABOUTME: Add live VS Code context to accepted human turns through dsh's durable message path.
// ABOUTME: Share the IDE connection with browser events and stop it when the plugin unloads.
import type { Context } from "@deepseek-ai/cordis";
import type { PreStepDecision } from "@deepseek-ai/dsh-agent";
import {
  createUserMessage,
  freezeMessage,
  type ContextFormed,
  type UserMessage,
} from "@deepseek-ai/dsh-llm";
import z from "@deepseek-ai/schemastery";
import { isAbsolute } from "node:path";
import {
  formatEditorContext,
  formatReferenceContext,
  formatReferenceTag,
} from "../shared/format.js";
import { defaultLockDir } from "../shared/lock.js";
import { registerSelectionStatus } from "./status-stream.js";
import { registerTargetApi } from "./target-api.js";
import { IdeConnections } from "./ide-connections.js";
import { registerSelectIdeCommand } from "./commands.js";

declare module "@deepseek-ai/dsh-llm" {
  interface MessageSourceMap {
    "ide-selection-context": { kind: "ide-selection-context" } & ContextFormed;
  }
}

/** Attach the code-free IDE reference tag to the durable direct user message(s) of this step. */
function attachReferenceTags(
  messages: readonly UserMessage[],
  tag: ReturnType<typeof formatReferenceTag>,
): readonly UserMessage[] {
  if (tag === undefined) return messages;
  return messages.map((message) => {
    if (message.source.kind !== "user") return message;
    const source = message.source as typeof message.source & {
      ideReferences?: ReturnType<typeof formatReferenceTag>[];
    };
    if (source.ideReferences !== undefined) return message;
    return freezeMessage({ ...message, source: { ...source, ideReferences: [tag] } });
  });
}

const FIRST_STEP = 1;
const DEFAULT_TIMEOUT_MS = 1_000;
const DEFAULT_MAX_AGE_MS = 180_000;
const DEFAULT_MAX_CHARS = 24_000;
const MAX_TIMER_DELAY_MS = 2_147_483_647;

export const name = "ide-selection-context";
export const inject = ["agents"];

export interface Config {
  lockDir?: string;
  timeoutMs?: number;
  maxAgeMs?: number;
  maxChars?: number;
}

export const Config: z<Config> = z.object({
  lockDir: z.string(),
  timeoutMs: z.number(),
  maxAgeMs: z.number(),
  maxChars: z.number(),
});

function positiveInteger(label: string, value: number): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`${name}: ${label} must be a positive safe integer`);
  }
}

/** Register optional IDE context for root human turns; the loop records admitted messages. */
export function apply(ctx: Context, config: Config = {}): void {
  const lockDir = config.lockDir ?? defaultLockDir();
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxAgeMs = config.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
  const maxChars = config.maxChars ?? DEFAULT_MAX_CHARS;
  if (!isAbsolute(lockDir) || lockDir.includes("\0")) {
    throw new TypeError(`${name}: lockDir must be an absolute path`);
  }
  positiveInteger("timeoutMs", timeoutMs);
  if (timeoutMs > MAX_TIMER_DELAY_MS) {
    throw new RangeError(`${name}: timeoutMs exceeds the supported timer delay`);
  }
  if (!Number.isSafeInteger(maxAgeMs) || maxAgeMs < 0) {
    throw new RangeError(`${name}: maxAgeMs must be a non-negative safe integer`);
  }
  positiveInteger("maxChars", maxChars);

  const lifetime = new AbortController();
  ctx.effect(() => () => lifetime.abort());
  const connections = new IdeConnections({ lockDir, timeoutMs, maxAgeMs, signal: lifetime.signal });
  ctx.on("session/disposed", (session) => connections.forget(session.id), { global: true });
  registerSelectionStatus(ctx, { lockDir, maxAgeMs, signal: lifetime.signal, connections });
  registerSelectIdeCommand(ctx, connections, lifetime.signal);
  registerTargetApi(ctx, { connections, signal: lifetime.signal });
  ctx.on(
    "agent/pre-step",
    async ({ agent, step, signal }, next): Promise<PreStepDecision> => {
      const decision = await next();
      if (
        decision.kind === "reject" ||
        signal.aborted ||
        lifetime.signal.aborted ||
        step !== FIRST_STEP ||
        agent.session.header.origin === "subagent" ||
        !decision.messages.some((message) => message.source.kind === "user")
      )
        return decision;
      const cwd = agent.session.header.cwd;
      if (!cwd) return decision;
      const readSignal = AbortSignal.any([signal, lifetime.signal]);
      try {
        const snapshot = await connections.read(agent.id, cwd, readSignal);
        if (!snapshot || readSignal.aborted) return decision;
        const tag = formatReferenceTag(snapshot);
        const text =
          formatReferenceContext(snapshot, { maxChars }) ??
          formatEditorContext(snapshot, { maxChars });
        return {
          ...decision,
          messages: [
            ...attachReferenceTags(decision.messages, tag),
            createUserMessage({
              content: [{ type: "text", text }],
              source: { kind: name, form: "snapshot", sections: [{ name, text }] },
            }),
          ],
        };
      } catch (error) {
        if (!readSignal.aborted) {
          const message = error instanceof Error ? error.message : String(error);
          ctx.logger.warn(`${name}: cannot read IDE context: ${message}`);
        }
        return decision;
      }
    },
    { prepend: true },
  );
}
