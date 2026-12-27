import { describe, expect, it } from "vitest";
import { isLargePaste, validateAttachments } from "./attachments";

describe("attachments", () => {
  it("rejects empty files and unsupported image types", async () => {
    const empty = new File([], "empty.txt", { type: "text/plain" });
    await expect(validateAttachments([], [empty])).rejects.toThrow("Empty files");

    const svg = new File(["<svg/>"], "bad.svg", { type: "image/svg+xml" });
    await expect(validateAttachments([], [svg])).rejects.toThrow("PNG, JPEG, or GIF");
  });

  it("accepts valid UTF-8 text and flags large pastes", async () => {
    const txt = new File(["hello world"], "notes.txt", { type: "text/plain" });
    await expect(validateAttachments([], [txt])).resolves.toBeUndefined();
    expect(isLargePaste("x".repeat(4001))).toBe(true);
    expect(isLargePaste("short")).toBe(false);
  });
});
