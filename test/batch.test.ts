import { describe, expect, it } from "vitest";
import {
  appendCapped,
  groupRuns,
  layoutBubbles,
  nextAlarmTime,
  parseCommand,
  type PendingMessage,
} from "../src/batch";
import { readConfig } from "../src/env";
import type { Translation } from "../src/translator";

const msg = (id: string, userId: string | undefined, text = id): PendingMessage => ({
  messageId: id,
  userId,
  text,
  quoteToken: `q-${id}`,
  replyToken: `r-${id}`,
  timestamp: 0,
});

const tr = (id: string, translation: string, extra: Partial<Translation> = {}): [string, Translation] => [
  id,
  { id, skip: false, translation, note: "", ...extra },
];

const base = { showNotes: true, quote: false, names: new Map([["me", "민수"], ["friend", "小雨"]]) };

describe("parseCommand", () => {
  it("recognises Korean, Chinese and English commands", () => {
    expect(parseCommand("/끄기")).toBe("off");
    expect(parseCommand(" /关闭 ")).toBe("off");
    expect(parseCommand("/ON")).toBe("on");
    expect(parseCommand("/켜기")).toBe("on");
    expect(parseCommand("/帮助")).toBe("help");
  });
  it("ignores ordinary messages", () => {
    expect(parseCommand("끄기")).toBeNull();
    expect(parseCommand("/off 지금")).toBeNull();
    expect(parseCommand("오늘 뭐해")).toBeNull();
  });
});

describe("nextAlarmTime", () => {
  const config = readConfig({ BATCH_DELAY_MS: "2000", BATCH_MAX_WAIT_MS: "6000" });
  it("waits for a quiet period", () => {
    expect(nextAlarmTime(1000, 1000, config)).toBe(3000);
  });
  it("never waits past the max wait", () => {
    expect(nextAlarmTime(6000, 1000, config)).toBe(7000);
  });
});

describe("groupRuns", () => {
  it("groups consecutive messages by sender", () => {
    const runs = groupRuns([msg("1", "me"), msg("2", "me"), msg("3", "friend"), msg("4", "me")]);
    expect(runs.map((r) => [r.speakerKey, r.messages.length])).toEqual([
      ["me", 2],
      ["friend", 1],
      ["me", 1],
    ]);
  });
  it("treats senders without a user id as one speaker", () => {
    expect(groupRuns([msg("1", undefined), msg("2", undefined)])).toHaveLength(1);
  });
});

describe("layoutBubbles", () => {
  it("puts one sender's burst into a single bubble", () => {
    const bubbles = layoutBubbles(
      [msg("a", "me"), msg("b", "me")],
      new Map([tr("1", "你在干嘛"), tr("2", "要不要吃饭")]),
      base,
    );
    expect(bubbles).toEqual([{ type: "text", text: "你在干嘛\n要不要吃饭" }]);
  });

  it("quotes the first message of each run when asked", () => {
    const bubbles = layoutBubbles(
      [msg("a", "me"), msg("b", "friend")],
      new Map([tr("1", "吃饭了吗"), tr("2", "아직")]),
      { ...base, quote: true },
    );
    expect(bubbles).toEqual([
      { type: "text", text: "吃饭了吗", quoteToken: "q-a" },
      { type: "text", text: "아직", quoteToken: "q-b" },
    ]);
  });

  it("drops skipped and missing translations, and empty bubbles", () => {
    const bubbles = layoutBubbles(
      [msg("a", "me"), msg("b", "me"), msg("c", "friend")],
      new Map([tr("1", "", { skip: true }), tr("3", "好的")]),
      base,
    );
    expect(bubbles).toEqual([{ type: "text", text: "好的" }]);
  });

  it("adds notes only when enabled", () => {
    const messages = [msg("a", "friend")];
    const translations = new Map([tr("1", "대박", { note: "yyds는 '역대급'이라는 뜻의 인터넷 용어예요." })]);
    expect(layoutBubbles(messages, translations, base)[0]?.text).toBe(
      "대박\n💡 yyds는 '역대급'이라는 뜻의 인터넷 용어예요.",
    );
    expect(layoutBubbles(messages, translations, { ...base, showNotes: false })[0]?.text).toBe("대박");
  });

  it("merges into one labelled bubble when there are more than 5 turns", () => {
    const messages = ["me", "friend", "me", "friend", "me", "friend"].map((u, i) => msg(String(i), u));
    const translations = new Map(messages.map((_, i) => tr(String(i + 1), `t${i + 1}`)));
    const bubbles = layoutBubbles(messages, translations, base);
    expect(bubbles).toHaveLength(1);
    expect(bubbles[0]?.text).toBe("[민수]\nt1\n\n[小雨]\nt2\n\n[민수]\nt3\n\n[小雨]\nt4\n\n[민수]\nt5\n\n[小雨]\nt6");
  });

  it("keeps text within LINE's 5000 character limit", () => {
    const bubbles = layoutBubbles([msg("a", "me")], new Map([tr("1", "字".repeat(6000))]), base);
    expect(bubbles[0]?.text.length).toBe(5000);
  });
});

describe("appendCapped", () => {
  it("keeps only the newest entries", () => {
    expect(appendCapped([1, 2, 3], [4, 5], 3)).toEqual([3, 4, 5]);
    expect(appendCapped([1], [2], 0)).toEqual([]);
  });
});
