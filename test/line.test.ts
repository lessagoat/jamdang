import { describe, expect, it } from "vitest";
import { readConfig } from "../src/env";
import { chatFromSource, verifySignature } from "../src/line";
import { buildUserContent } from "../src/translator";

const secret = "test-channel-secret";
async function sign(body: string, key = secret): Promise<string> {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(body)));
  return btoa(String.fromCharCode(...mac));
}

describe("verifySignature", () => {
  const body = JSON.stringify({ destination: "U0", events: [{ type: "message", message: { text: "안녕 你好" } }] });

  it("accepts LINE's signature", async () => {
    expect(await verifySignature(body, await sign(body), secret)).toBe(true);
  });
  it("rejects a wrong secret, a changed body, or a missing header", async () => {
    expect(await verifySignature(body, await sign(body, "other"), secret)).toBe(false);
    expect(await verifySignature(body + " ", await sign(body), secret)).toBe(false);
    expect(await verifySignature(body, null, secret)).toBe(false);
    expect(await verifySignature(body, "not base64!!", secret)).toBe(false);
  });
});

describe("chatFromSource", () => {
  it("uses the group, room or user id", () => {
    expect(chatFromSource({ type: "group", groupId: "C1", userId: "U1" })).toEqual({ type: "group", id: "C1" });
    expect(chatFromSource({ type: "room", roomId: "R1" })).toEqual({ type: "room", id: "R1" });
    expect(chatFromSource({ type: "user", userId: "U1" })).toEqual({ type: "user", id: "U1" });
    expect(chatFromSource({ type: "user" })).toBeNull();
    expect(chatFromSource(undefined)).toBeNull();
  });
});

describe("readConfig", () => {
  it("uses safe defaults", () => {
    expect(readConfig({})).toEqual({
      model: "claude-haiku-5-5",
      effort: "low",
      batchDelayMs: 2000,
      batchMaxWaitMs: 6000,
      historySize: 30,
      showNotes: true,
      pushFallback: true,
      owners: [],
    });
  });
  it("reads overrides and rejects junk", () => {
    const c = readConfig({ CLAUDE_MODEL: "claude-opus-5-5", CLAUDE_EFFORT: "", SHOW_NOTES: "false", HISTORY_SIZE: "abc" });
    expect(c.model).toBe("claude-opus-5-5");
    expect(c.effort).toBeNull();
    expect(c.showNotes).toBe(false);
    expect(c.historySize).toBe(30);
  });
  it("reads owner ids separated by commas, spaces or newlines", () => {
    expect(readConfig({ OWNER_USER_IDS: " U111, U222\nU333 " }).owners).toEqual(["U111", "U222", "U333"]);
  });
  it("never lets the max wait be shorter than the delay", () => {
    expect(readConfig({ BATCH_DELAY_MS: "5000", BATCH_MAX_WAIT_MS: "1000" }).batchMaxWaitMs).toBe(5000);
  });
});

describe("buildUserContent", () => {
  it("lists the history and the new messages", () => {
    const content = buildUserContent(
      [{ speaker: "민수", text: "뭐해" }],
      [{ id: "1", speaker: "小雨", text: "刚下班" }],
    );
    expect(content).toContain("[민수] 뭐해");
    expect(content).toContain('"text": "刚下班"');
  });
  it("says when there is no history", () => {
    expect(buildUserContent([], [{ id: "1", speaker: "?", text: "hi" }])).toContain("(no earlier messages)");
  });
});
