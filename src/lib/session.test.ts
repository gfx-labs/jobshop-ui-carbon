import { describe, expect, it } from "vitest";
import { buildTranscriptRows, sessionActivity, turnPhase } from "./session";

describe("session transcript coalescing", () => {
  it("coalesces streaming text deltas and tool updates", () => {
    const keys = new Map<number, string>();
    const rows = buildTranscriptRows(
      [
        {
          session: "s1",
          seq: 1,
          type: "turn_start",
          raw_prompt: "hello",
          messages: [{ id: "m1", from: "desk:alice", text: "hello" }],
        },
        { session: "s1", seq: 2, type: "text", text: "Hi " },
        { session: "s1", seq: 3, type: "text", text: "there!" },
        {
          session: "s1",
          seq: 4,
          type: "tool",
          tool: { id: "t1", title: "bash", status: "running", input: "ls" },
        },
        {
          session: "s1",
          seq: 5,
          type: "tool",
          tool: { id: "t1", title: "bash", status: "completed", output: "ok" },
        },
      ],
      [{ id: "m1", text: "hello", attachments: [], state: "queued" }],
      keys,
    );

    expect(rows).toHaveLength(3);
    expect(rows[1]?.text).toBe("Hi there!");
    expect(rows[2]?.tool?.status).toBe("completed");
    expect(rows[2]?.tool?.output).toBe("ok");
  });

  it("derives session activity and turn phase accurately", () => {
    const working = [
      { session: "s1", seq: 1, type: "turn_start" },
      {
        session: "s1",
        seq: 2,
        type: "tool",
        tool: { id: "t1", intent: "Run tests", status: "running" },
      },
    ];
    expect(sessionActivity(working)).toBe("working");
    expect(turnPhase(working)).toEqual({ kind: "tool", title: "Run tests" });

    const done = [...working, { session: "s1", seq: 3, type: "turn_end" }];
    expect(sessionActivity(done)).toBe("idle");
    expect(turnPhase(done)).toBeNull();
  });
});
