import { describe, expect, it } from "vitest";
import { parseInlineLinks, parseJobshopHref } from "./jobshopLinks";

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

  it("splits inline text containing markdown external and jobshop links", () => {
    const parts = parseInlineLinks(
      "See jobshop://ticket/abc-1 and [PR #4](https://example.com/pr/4).",
    );
    expect(
      parts.some((p) => p.link?.jobshop?.kind === "ticket" && p.link.jobshop.id === "abc-1"),
    ).toBe(true);
    expect(parts.some((p) => p.link?.external && p.link.href === "https://example.com/pr/4")).toBe(
      true,
    );
  });
});
