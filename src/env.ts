import type { ChatRoom } from "./chat-room";

export interface Env {
  CHAT_ROOM: DurableObjectNamespace<ChatRoom>;

  // Secrets (Cloudflare dashboard > Settings > Variables and Secrets)
  LINE_CHANNEL_SECRET: string;
  LINE_CHANNEL_ACCESS_TOKEN: string;
  ANTHROPIC_API_KEY: string;
  /** Owner lock: LINE user IDs allowed to use the bot (comma separated). Empty = anyone. */
  OWNER_USER_IDS?: string;

  // Plain settings (wrangler.jsonc "vars")
  CLAUDE_MODEL?: string;
  CLAUDE_EFFORT?: string;
  BATCH_DELAY_MS?: string;
  BATCH_MAX_WAIT_MS?: string;
  HISTORY_SIZE?: string;
  SHOW_NOTES?: string;
  PUSH_FALLBACK?: string;

  // Only for local testing: point the bot at mock servers.
  LINE_API_BASE?: string;
  ANTHROPIC_BASE_URL?: string;
}

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export interface Config {
  model: string;
  effort: Effort | null;
  batchDelayMs: number;
  batchMaxWaitMs: number;
  historySize: number;
  showNotes: boolean;
  pushFallback: boolean;
  /** LINE user IDs of the owners. Empty means anyone may use the bot. */
  owners: string[];
}

const EFFORTS: readonly string[] = ["low", "medium", "high", "xhigh", "max"];

function int(value: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(value ?? "", 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === "") return fallback;
  return !["false", "0", "no", "off"].includes(value.trim().toLowerCase());
}

export function readConfig(env: Partial<Env>): Config {
  const effort = (env.CLAUDE_EFFORT ?? "low").trim().toLowerCase();
  const batchDelayMs = int(env.BATCH_DELAY_MS, 2000, 0, 20_000);
  return {
    model: env.CLAUDE_MODEL?.trim() || "claude-haiku-5-5",
    // An empty value leaves effort to the model's default (needed for older models
    // that reject the parameter).
    effort: EFFORTS.includes(effort) ? (effort as Effort) : null,
    batchDelayMs,
    batchMaxWaitMs: Math.max(batchDelayMs, int(env.BATCH_MAX_WAIT_MS, 6000, 0, 30_000)),
    historySize: int(env.HISTORY_SIZE, 30, 0, 200),
    showNotes: bool(env.SHOW_NOTES, true),
    pushFallback: bool(env.PUSH_FALLBACK, true),
    owners: (env.OWNER_USER_IDS ?? "")
      .split(/[\s,]+/)
      .map((id) => id.trim())
      .filter(Boolean),
  };
}
