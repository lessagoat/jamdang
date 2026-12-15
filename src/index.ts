import { HELP_TEXT } from "./batch";
import type { Env } from "./env";
import { chatFromSource, LineClient, verifySignature, type WebhookBody, type WebhookEvent } from "./line";

export { ChatRoom } from "./chat-room";

const JOIN_TEXT = `안녕하세요! 👋\n${HELP_TEXT}`;

async function handleEvent(event: WebhookEvent, env: Env): Promise<void> {
  // Another channel (e.g. a chat tool) owns the account while in standby; stay quiet.
  if (event.mode === "standby") return;
  const chat = chatFromSource(event.source);
  if (!chat) return;
  const room = () => env.CHAT_ROOM.get(env.CHAT_ROOM.idFromName(`${chat.type}:${chat.id}`));

  switch (event.type) {
    case "message": {
      const m = event.message;
      if (!m || m.type !== "text" || !m.text?.trim()) return;
      await room().receiveText({
        chat,
        messageId: m.id,
        userId: event.source?.userId,
        text: m.text,
        quoteToken: m.quoteToken,
        replyToken: event.replyToken,
        timestamp: event.timestamp,
      });
      return;
    }
    case "unsend": {
      if (event.unsend?.messageId) await room().unsend(event.unsend.messageId);
      return;
    }
    case "join": {
      if (!event.replyToken) return;
      const line = new LineClient(env.LINE_CHANNEL_ACCESS_TOKEN, env.LINE_API_BASE || undefined);
      const res = await line.reply(event.replyToken, [{ type: "text", text: JOIN_TEXT }]);
      if (!res.ok) console.warn("join greeting failed", res.status, res.body);
      return;
    }
    case "leave": {
      await room().reset();
      return;
    }
    default:
      return;
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/" && request.method === "GET") {
      return new Response("jamdang translator is running\n");
    }
    if (url.pathname !== "/webhook") return new Response("Not found\n", { status: 404 });
    if (request.method !== "POST") return new Response("Method not allowed\n", { status: 405 });

    if (!env.LINE_CHANNEL_SECRET || !env.LINE_CHANNEL_ACCESS_TOKEN || !env.ANTHROPIC_API_KEY) {
      console.error("Missing secret: set LINE_CHANNEL_SECRET, LINE_CHANNEL_ACCESS_TOKEN and ANTHROPIC_API_KEY");
      return new Response("Server is not configured\n", { status: 500 });
    }

    const body = await request.text();
    const valid = await verifySignature(body, request.headers.get("x-line-signature"), env.LINE_CHANNEL_SECRET);
    if (!valid) return new Response("Bad signature\n", { status: 401 });

    let payload: WebhookBody;
    try {
      payload = JSON.parse(body) as WebhookBody;
    } catch {
      return new Response("Bad JSON\n", { status: 400 });
    }

    // Answer LINE right away; the work continues in the background.
    // Events are handled in order so messages keep their sequence.
    const events = payload.events ?? [];
    ctx.waitUntil(
      (async () => {
        for (const event of events) {
          try {
            await handleEvent(event, env);
          } catch (err) {
            console.error("event failed", event.type, err);
          }
        }
      })(),
    );
    return new Response("OK\n");
  },
} satisfies ExportedHandler<Env>;
