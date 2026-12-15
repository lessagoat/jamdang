// Pure helpers for batching messages and laying out the bot's replies.
import type { Config } from "./env";
import { clampText, MAX_MESSAGES_PER_REQUEST, type TextMessage } from "./line";
import type { Translation } from "./translator";

export interface PendingMessage {
  messageId: string;
  /** Missing for some senders (LINE only reports it for the iOS/Android apps). */
  userId?: string;
  text: string;
  quoteToken?: string;
  replyToken?: string;
  timestamp: number;
}

export interface Run {
  speakerKey: string;
  messages: { index: number; message: PendingMessage }[];
}

export type Command = "on" | "off" | "help";

const COMMANDS: Record<string, Command> = {
  "/on": "on",
  "/켜기": "on",
  "/번역켜기": "on",
  "/开启": "on",
  "/開啟": "on",
  "/off": "off",
  "/끄기": "off",
  "/번역끄기": "off",
  "/关闭": "off",
  "/關閉": "off",
  "/help": "help",
  "/도움말": "help",
  "/帮助": "help",
  "/幫助": "help",
};

export function parseCommand(text: string): Command | null {
  const key = text.trim().toLowerCase().replace(/\s+/g, "");
  return COMMANDS[key] ?? null;
}

export const HELP_TEXT = [
  "🌏 번역 봇이에요. 한국어 ↔ 중국어 메시지를 대화 흐름에 맞게 번역해요.",
  "/끄기 · /켜기 · /도움말",
  "",
  "🌏 我是翻译机器人，会根据聊天上下文翻译中文 ↔ 韩语消息。",
  "/关闭 · /开启 · /帮助",
].join("\n");

export const JOIN_TEXT = `안녕하세요! 👋\n${HELP_TEXT}`;

export const PAUSED_TEXT = "⏸ 번역을 멈췄어요. 다시 켜려면 /켜기\n⏸ 翻译已暂停。重新开启：/开启";
export const RESUMED_TEXT = "▶️ 번역을 다시 시작해요.\n▶️ 翻译已重新开启。";
export const FAILED_TEXT = "⚠️ 번역에 실패했어요. 잠시 후 다시 보내주세요.\n⚠️ 翻译失败，请稍后再发一次。";

/** When the batch should be translated: after a quiet period, but never later than the max wait. */
export function nextAlarmTime(now: number, firstPendingAt: number, config: Config): number {
  return Math.min(now + config.batchDelayMs, firstPendingAt + config.batchMaxWaitMs);
}

export function speakerKey(m: PendingMessage): string {
  return m.userId ?? "unknown";
}

/** Splits messages into runs of consecutive messages from the same sender. */
export function groupRuns(messages: PendingMessage[]): Run[] {
  const runs: Run[] = [];
  messages.forEach((message, index) => {
    const key = speakerKey(message);
    const last = runs[runs.length - 1];
    if (last && last.speakerKey === key) last.messages.push({ index, message });
    else runs.push({ speakerKey: key, messages: [{ index, message }] });
  });
  return runs;
}

/** Translation id used for the message at this position in the batch. */
export function translationId(index: number): string {
  return String(index + 1);
}

function runText(run: Run, translations: Map<string, Translation>, showNotes: boolean): string {
  const lines: string[] = [];
  for (const { index } of run.messages) {
    const t = translations.get(translationId(index));
    if (!t || t.skip || !t.translation.trim()) continue;
    lines.push(t.translation.trim());
    if (showNotes && t.note.trim()) lines.push(`💡 ${t.note.trim()}`);
  }
  return lines.join("\n");
}

export interface LayoutOptions {
  showNotes: boolean;
  /**
   * Quote the original message above each translation. Used when the translation
   * would not appear right under what it translates (several senders in one batch,
   * or new messages arrived while translating).
   */
  quote: boolean;
  /** Display names by speaker key, used only when bubbles must be merged. */
  names: Map<string, string>;
}

/** One chat bubble per run of messages from the same sender, at most 5 per send. */
export function layoutBubbles(
  messages: PendingMessage[],
  translations: Map<string, Translation>,
  options: LayoutOptions,
): TextMessage[] {
  const runs = groupRuns(messages)
    .map((run) => ({ run, text: runText(run, translations, options.showNotes) }))
    .filter((r) => r.text.length > 0);
  if (runs.length === 0) return [];

  if (runs.length > MAX_MESSAGES_PER_REQUEST) {
    // Too many back-and-forth turns for one send: merge into a single labelled bubble.
    const text = runs
      .map(({ run, text }) => `[${options.names.get(run.speakerKey) ?? "?"}]\n${text}`)
      .join("\n\n");
    return [{ type: "text", text: clampText(text) }];
  }

  return runs.map(({ run, text }) => {
    const bubble: TextMessage = { type: "text", text: clampText(text) };
    const quoteToken = run.messages[0]?.message.quoteToken;
    if (options.quote && quoteToken) bubble.quoteToken = quoteToken;
    return bubble;
  });
}

/** Appends to a list and keeps only the newest `limit` entries. */
export function appendCapped<T>(list: T[], items: T[], limit: number): T[] {
  const merged = list.concat(items);
  return limit <= 0 ? [] : merged.slice(-limit);
}
