import { describe, expect, it } from "vitest";
import { parseInlineLinks, parseJobshopHref, plainInlineText } from "./jobshopLinks";

describe("jobshopLinks", () => {
  it("parses jobshop:// ticket, run, session, and room links", () => {
    expect(parseJobshopHref("jobshop://ticket/job-123")).toEqual({
      kind: "ticket",
      id: "job-123",
      href: "?ticket=job-123",
    });
    expect(parseJobshopHref("jobshop://run/run-9")).toEqual({
      kind: "ticket",
      id: "run-9",
      href: "?ticket=run-9",
    });
    expect(parseJobshopHref("jobshop://session/sess_abc")).toEqual({
      kind: "session",
      id: "sess_abc",
      href: "?session=sess_abc",
    });
    expect(parseJobshopHref("jobshop://room/ops-triage")).toEqual({
      kind: "room",
      id: "ops-triage",
      href: "?room=ops-triage",
    });
    expect(parseJobshopHref("https://example.com")).toBeNull();
  });

  it("splits inline text containing markdown external, jobshop, bare URL, and code tokens", () => {
    const parts = parseInlineLinks(
      "See jobshop://ticket/abc-1, [`b54de84f`](https://example.com/commit/b54) and `f3927df2` at https://example.com/pr/4.",
    );
    expect(
      parts.some((p) => p.link?.jobshop?.kind === "ticket" && p.link.jobshop.id === "abc-1"),
    ).toBe(true);
    expect(
      parts.some(
        (p) =>
          p.text === "b54de84f" &&
          p.code === true &&
          p.link?.external === true &&
          p.link.href === "https://example.com/commit/b54",
      ),
    ).toBe(true);
    expect(parts.some((p) => p.text === "f3927df2" && p.code === true && !p.link)).toBe(true);
    expect(parts.some((p) => p.link?.external && p.link.href === "https://example.com/pr/4")).toBe(
      true,
    );
  });

  it("cleans up clipped markdown links at the end of truncated titles", () => {
    const raw =
      "Question: clear opStandard in [account#1518](https://github.com/oku-trade/account/pull/...";
    expect(plainInlineText(raw)).toBe("Question: clear opStandard in account#1518…");
  });

  it("strips markdown syntax cleanly for button labels via plainInlineText", () => {
    const raw =
      "Question: Should [trade#6029](https://github.com/oku-trade/trade/pull/6029) at `f3927df2` restore Prove?";
    expect(plainInlineText(raw)).toBe("Question: Should trade#6029 at f3927df2 restore Prove?");
  });
});
