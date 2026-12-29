import { describe, expect, it } from "vitest";
import { attentionChatItemId, cleanAttentionBody, cleanAttentionTitle } from "@/lib/attention";

describe("cleanAttentionBody", () => {
  it("strips standalone Recommended option lines", () => {
    const input = "Summary line.\n\n**Your choices:**\n- Option 1\n\nRecommended option: 1\n";
    expect(cleanAttentionBody(input)).toBe("Summary line.\n\n**Your choices:**\n- Option 1");
  });

  it("handles case-insensitive Recommended option lines and collapses blank lines", () => {
    const input = "First\n\nrecommended option: 2\n\n\nLast";
    expect(cleanAttentionBody(input)).toBe("First\n\nLast");
  });

  it("preserves normal prose mentioning recommended options inline", () => {
    const input = "See the recommended option: 1 is safest when CI is green.";
    expect(cleanAttentionBody(input)).toBe(input);
  });
});

describe("cleanAttentionTitle", () => {
  it("collapses doubled Question: question: prefixes", () => {
    expect(cleanAttentionTitle("Question: question: clear trade#6037?")).toBe(
      "Question: clear trade#6037?",
    );
  });

  it("leaves single Question: prefixes untouched", () => {
    expect(cleanAttentionTitle("Question: Should trade#6029 retry?")).toBe(
      "Question: Should trade#6029 retry?",
    );
  });
});

describe("attentionChatItemId", () => {
  it("extracts item IDs from attention and escalation keys", () => {
    expect(attentionChatItemId("attention:question:gfx-123")).toBe("gfx-123");
    expect(attentionChatItemId("escalation:gfx-456")).toBe("gfx-456");
    expect(attentionChatItemId("escalate:gfx-789")).toBe("gfx-789");
  });

  it("returns null for non-attention chats", () => {
    expect(attentionChatItemId("desk:abc")).toBeNull();
    expect(attentionChatItemId("room:ops")).toBeNull();
    expect(attentionChatItemId(undefined)).toBeNull();
  });
});
