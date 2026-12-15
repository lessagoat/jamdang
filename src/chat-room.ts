import { DurableObject } from "cloudflare:workers";
import {
  appendCapped,
  FAILED_TEXT,
  groupRuns,
  HELP_TEXT,
  JOIN_TEXT,
  layoutBubbles,
  nextAlarmTime,
  parseCommand,
  PAUSED_TEXT,
  RESUMED_TEXT,
  speakerKey,
  translationId,
  type Command,
  type PendingMessage,
} from "./batch";
import { readConfig, type Env } from "./env";
import { LineClient, type ChatRef, type TextMessage } from "./line";
import { createClient, translate, type NewMessage } from "./translator";

export interface IncomingText extends PendingMessage {
  chat: ChatRef;
}

interface HistoryEntry {
  id: string;
  speaker: string;
  text: string;
}

// Storage keys
const CHAT = "chat";
const PENDING = "pending";
const FIRST_PENDING_AT = "firstPendingAt";
const HISTORY = "history";
const NAMES = "names";
const PAUSED = "paused";
const SEEN = "seen";
const UNSENT = "unsent";
const APPROVED = "approved";

/**
 * One instance per LINE chat. Collects messages for a moment, then translates them
 * together with the recent conversation as context and posts the result.
 */
export class ChatRoom extends DurableObject<Env> {
  private line(): LineClient {
    return new LineClient(this.env.LINE_CHANNEL_ACCESS_TOKEN, this.env.LINE_API_BASE || undefined);
  }

  /**
   * Owner lock. With OWNER_USER_IDS set, the bot only works in chats an owner is in:
   * a chat is approved once LINE confirms an owner is a member, or an owner speaks.
   * Anything else is ignored, so strangers can't spend the owner's API credits.
   */
  private async isApproved(senderId?: string): Promise<boolean> {
    const owners = readConfig(this.env).owners;
    if (owners.length === 0) return true;
    if (await this.ctx.storage.get<boolean>(APPROVED)) return true;
    if (senderId && owners.includes(senderId)) {
      await this.ctx.storage.put(APPROVED, true);
      return true;
    }
    return false;
  }

  /** The bot was invited into a group or multi-person chat. */
  async joined(chat: ChatRef, replyToken: string): Promise<void> {
    const storage = this.ctx.storage;
    // A fresh start, in case anything was left from an earlier stay.
    await storage.deleteAlarm();
    await storage.deleteAll();
    await storage.put(CHAT, chat);

    const owners = readConfig(this.env).owners;
    if (owners.length > 0) {
      const line = this.line();
      const present = await Promise.all(owners.map((id) => line.isMember(chat, id)));
      if (!present.some(Boolean)) {
        // Not confirmed: stay silent. An owner's first message will approve the chat.
        console.log("joined a chat without a confirmed owner; staying quiet", chat.type);
        return;
      }
      await storage.put(APPROVED, true);
    }
    const res = await this.line().reply(replyToken, [{ type: "text", text: JOIN_TEXT }]);
    if (!res.ok) console.warn("join greeting failed", res.status, res.body);
  }

  /** Called by the webhook for every text message. */
  async receiveText(msg: IncomingText): Promise<void> {
    const storage = this.ctx.storage;
    if (!(await this.isApproved(msg.userId))) return;
    await storage.put(CHAT, msg.chat);

    const command = parseCommand(msg.text);
    if (command) {
      await this.runCommand(command, msg);
      return;
    }
    if (await storage.get<boolean>(PAUSED)) return;

    // LINE can redeliver a webhook; translate each message once.
    const seen = (await storage.get<string[]>(SEEN)) ?? [];
    if (seen.includes(msg.messageId)) return;
    await storage.put(SEEN, appendCapped(seen, [msg.messageId], 200));

    const pending = (await storage.get<PendingMessage[]>(PENDING)) ?? [];
    pending.push({
      messageId: msg.messageId,
      userId: msg.userId,
      text: msg.text,
      quoteToken: msg.quoteToken,
      replyToken: msg.replyToken,
      timestamp: msg.timestamp,
    });
    await storage.put(PENDING, pending);

    const now = Date.now();
    let firstPendingAt = await storage.get<number>(FIRST_PENDING_AT);
    if (firstPendingAt === undefined) {
      firstPendingAt = now;
      await storage.put(FIRST_PENDING_AT, firstPendingAt);
    }
    await storage.setAlarm(nextAlarmTime(now, firstPendingAt, readConfig(this.env)));
  }

  /** Someone unsent a message: forget it, and don't translate it if it's still waiting. */
  async unsend(messageId: string): Promise<void> {
    const storage = this.ctx.storage;
    await storage.put(UNSENT, appendCapped((await storage.get<string[]>(UNSENT)) ?? [], [messageId], 100));

    const pending = (await storage.get<PendingMessage[]>(PENDING)) ?? [];
    const keep = pending.filter((m) => m.messageId !== messageId);
    if (keep.length !== pending.length) {
      if (keep.length) {
        await storage.put(PENDING, keep);
      } else {
        await storage.delete([PENDING, FIRST_PENDING_AT]);
        await storage.deleteAlarm();
      }
    }
    const history = (await storage.get<HistoryEntry[]>(HISTORY)) ?? [];
    const keptHistory = history.filter((h) => h.id !== messageId);
    if (keptHistory.length !== history.length) await storage.put(HISTORY, keptHistory);
  }

  /** The bot left the chat: forget everything about it. */
  async reset(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async alarm(): Promise<void> {
    try {
      await this.translateBatch();
    } catch (err) {
      // Don't rethrow: a retry would find an empty queue anyway, and the reply token
      // would likely have expired by then.
      console.error("translateBatch failed", err);
    }
  }

  private async translateBatch(): Promise<void> {
    const storage = this.ctx.storage;
    const batch = (await storage.get<PendingMessage[]>(PENDING)) ?? [];
    // Messages that arrive from here on go into the next batch.
    await storage.delete([PENDING, FIRST_PENDING_AT]);
    if (batch.length === 0) return;
    const chat = await storage.get<ChatRef>(CHAT);
    if (!chat) return;

    const config = readConfig(this.env);
    const names = await this.resolveNames(chat, batch);
    const nameOf = (m: PendingMessage) => names.get(speakerKey(m)) ?? "?";
    const history = (await storage.get<HistoryEntry[]>(HISTORY)) ?? [];
    const newMessages: NewMessage[] = batch.map((m, i) => ({
      id: translationId(i),
      speaker: nameOf(m),
      text: m.text,
    }));

    let bubbles: TextMessage[];
    try {
      const client = createClient(this.env.ANTHROPIC_API_KEY, this.env.ANTHROPIC_BASE_URL);
      const translations = await translate(client, config, history, newMessages);
      const missing = newMessages.filter((m) => !translations.has(m.id)).map((m) => m.id);
      if (missing.length) console.warn("model returned no translation for ids", missing);

      // Skip anything unsent while we were translating.
      const unsent = new Set((await storage.get<string[]>(UNSENT)) ?? []);
      batch.forEach((m, i) => {
        if (unsent.has(m.messageId)) translations.delete(translationId(i));
      });

      const arrivedMeanwhile = ((await storage.get<PendingMessage[]>(PENDING)) ?? []).length > 0;
      bubbles = layoutBubbles(batch, translations, {
        showNotes: config.showNotes,
        quote: arrivedMeanwhile || groupRuns(batch).length > 1,
        names,
      });
    } catch (err) {
      console.error("translation failed", err);
      bubbles = [{ type: "text", text: FAILED_TEXT }];
    }

    if (bubbles.length) await this.send(chat, batch, bubbles);

    const unsent = new Set((await storage.get<string[]>(UNSENT)) ?? []);
    const entries = batch
      .filter((m) => !unsent.has(m.messageId))
      .map((m) => ({ id: m.messageId, speaker: nameOf(m), text: m.text }));
    await storage.put(HISTORY, appendCapped(history, entries, config.historySize));
  }

  /** Replies with the newest reply token; falls back to a push message if that fails. */
  private async send(chat: ChatRef, batch: PendingMessage[], bubbles: TextMessage[]): Promise<void> {
    const line = this.line();
    const replyToken = [...batch].reverse().find((m) => m.replyToken)?.replyToken;
    if (replyToken) {
      const res = await line.reply(replyToken, bubbles);
      if (res.ok) return;
      console.warn("reply failed", res.status, res.body);
    }
    if (!readConfig(this.env).pushFallback) return;
    const res = await line.push(chat.id, bubbles);
    if (!res.ok) console.error("push failed", res.status, res.body);
  }

  private async runCommand(command: Command, msg: IncomingText): Promise<void> {
    const storage = this.ctx.storage;
    let text: string;
    if (command === "off") {
      await storage.put(PAUSED, true);
      text = PAUSED_TEXT;
    } else if (command === "on") {
      await storage.delete(PAUSED);
      text = RESUMED_TEXT;
    } else {
      text = HELP_TEXT;
    }
    await this.send(msg.chat, [msg], [{ type: "text", text }]);
  }

  /** Display names by speaker key, cached per chat. */
  private async resolveNames(chat: ChatRef, batch: PendingMessage[]): Promise<Map<string, string>> {
    const storage = this.ctx.storage;
    const cache = (await storage.get<Record<string, string>>(NAMES)) ?? {};
    const missing = [
      ...new Set(batch.map((m) => m.userId).filter((id): id is string => !!id && !(id in cache))),
    ];
    if (missing.length) {
      const line = this.line();
      const found = await Promise.all(missing.map(async (id) => [id, await line.displayName(chat, id)] as const));
      let changed = false;
      for (const [id, name] of found) {
        if (name) {
          cache[id] = name;
          changed = true;
        }
      }
      if (changed) await storage.put(NAMES, cache);
    }

    const names = new Map<string, string>(Object.entries(cache));
    for (const id of missing) {
      // Profile lookup failed: still tell people apart.
      if (!names.has(id)) names.set(id, `user-${id.slice(-4)}`);
    }
    names.set("unknown", "?");
    return names;
  }
}
