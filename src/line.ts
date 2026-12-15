// Minimal LINE Messaging API helpers.
// Field names follow LINE's official OpenAPI spec (github.com/line/line-openapi).

export type Source =
  | { type: "user"; userId?: string }
  | { type: "group"; groupId: string; userId?: string }
  | { type: "room"; roomId: string; userId?: string };

export interface WebhookEvent {
  type: string;
  mode: "active" | "standby";
  timestamp: number;
  webhookEventId: string;
  deliveryContext?: { isRedelivery: boolean };
  source?: Source;
  replyToken?: string;
  message?: {
    id: string;
    type: string;
    text?: string;
    quoteToken?: string;
  };
  unsend?: { messageId: string };
}

export interface WebhookBody {
  destination?: string;
  events?: WebhookEvent[];
}

/** A chat the bot is in: a group, a multi-person chat (room), or a 1:1 chat with the bot. */
export interface ChatRef {
  type: "user" | "group" | "room";
  id: string;
}

export interface TextMessage {
  type: "text";
  text: string;
  quoteToken?: string;
}

/** LINE rejects text messages longer than this. */
export const MAX_TEXT_LENGTH = 5000;
/** At most this many message objects per reply/push request. */
export const MAX_MESSAGES_PER_REQUEST = 5;

export function chatFromSource(source: Source | undefined): ChatRef | null {
  if (!source) return null;
  switch (source.type) {
    case "group":
      return source.groupId ? { type: "group", id: source.groupId } : null;
    case "room":
      return source.roomId ? { type: "room", id: source.roomId } : null;
    case "user":
      return source.userId ? { type: "user", id: source.userId } : null;
    default:
      return null;
  }
}

function base64ToBytes(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Checks the x-line-signature header: base64(HMAC-SHA256(channelSecret, rawBody)).
 * crypto.subtle.verify compares in constant time.
 */
export async function verifySignature(
  rawBody: string,
  signature: string | null,
  channelSecret: string,
): Promise<boolean> {
  if (!signature || !channelSecret) return false;
  const sig = base64ToBytes(signature.trim());
  if (!sig) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(channelSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify("HMAC", key, sig, enc.encode(rawBody));
}

export function clampText(text: string): string {
  if (text.length <= MAX_TEXT_LENGTH) return text;
  return text.slice(0, MAX_TEXT_LENGTH - 1) + "…";
}

export interface SendResult {
  ok: boolean;
  status: number;
  body: string;
}

export class LineClient {
  private readonly accessToken: string;

  constructor(
    accessToken: string,
    private readonly baseUrl: string = "https://api.line.me",
  ) {
    // Tolerate copy-paste slips: surrounding spaces/newlines or a pasted "Bearer " prefix.
    this.accessToken = accessToken.trim().replace(/^Bearer\s+/i, "");
  }

  private async call(
    method: string,
    path: string,
    body?: unknown,
    extraHeaders: Record<string, string> = {},
  ): Promise<SendResult> {
    const res = await fetch(this.baseUrl + path, {
      method,
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...extraHeaders,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { ok: res.ok, status: res.status, body: await res.text() };
  }

  reply(replyToken: string, messages: TextMessage[]): Promise<SendResult> {
    return this.call("POST", "/v2/bot/message/reply", {
      replyToken,
      messages: messages.slice(0, MAX_MESSAGES_PER_REQUEST),
    });
  }

  push(to: string, messages: TextMessage[]): Promise<SendResult> {
    return this.call(
      "POST",
      "/v2/bot/message/push",
      { to, messages: messages.slice(0, MAX_MESSAGES_PER_REQUEST) },
      // Lets LINE drop a duplicate if this exact request is retried.
      { "X-Line-Retry-Key": crypto.randomUUID() },
    );
  }

  private memberPath(chat: ChatRef, userId: string): string {
    const uid = encodeURIComponent(userId);
    const cid = encodeURIComponent(chat.id);
    return chat.type === "group"
      ? `/v2/bot/group/${cid}/member/${uid}`
      : chat.type === "room"
        ? `/v2/bot/room/${cid}/member/${uid}`
        : `/v2/bot/profile/${uid}`;
  }

  /** Display name of a chat member, or null if LINE won't tell us. */
  async displayName(chat: ChatRef, userId: string): Promise<string | null> {
    try {
      const res = await this.call("GET", this.memberPath(chat, userId));
      if (!res.ok) return null;
      const profile = JSON.parse(res.body) as { displayName?: unknown };
      return typeof profile.displayName === "string" && profile.displayName.trim()
        ? profile.displayName.trim()
        : null;
    } catch {
      return null;
    }
  }

  /** True only when LINE confirms this user is in the chat. */
  async isMember(chat: ChatRef, userId: string): Promise<boolean> {
    if (chat.type === "user") return chat.id === userId;
    try {
      return (await this.call("GET", this.memberPath(chat, userId))).ok;
    } catch {
      return false;
    }
  }
}
