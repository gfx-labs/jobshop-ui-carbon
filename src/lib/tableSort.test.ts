import { describe, expect, it } from "vitest";
import { nextSortState, sortByAccessor, timestampSortValue } from "./tableSort";

describe("tableSort", () => {
  it("cycles sort state NONE -> ASC -> DESC -> NONE", () => {
    const s0 = { key: null as "a" | "b" | null, direction: "NONE" as const };
    const s1 = nextSortState(s0, "a");
    expect(s1).toEqual({ key: "a", direction: "ASC" });
    const s2 = nextSortState(s1, "a");
    expect(s2).toEqual({ key: "a", direction: "DESC" });
    const s3 = nextSortState(s2, "a");
    expect(s3).toEqual({ key: null, direction: "NONE" });
    const s4 = nextSortState(s2, "b");
    expect(s4).toEqual({ key: "b", direction: "ASC" });
  });

  it("sorts numbers, natural strings, and keeps empty values last in both directions", () => {
    const rows = [
      { id: "r10", n: 10 },
      { id: "r2", n: 2 },
      { id: "", n: null as number | null },
      { id: "r1", n: 1 },
    ];
    expect(sortByAccessor(rows, (r) => r.n, "ASC").map((r) => r.n)).toEqual([1, 2, 10, null]);
    expect(sortByAccessor(rows, (r) => r.n, "DESC").map((r) => r.n)).toEqual([10, 2, 1, null]);
    expect(sortByAccessor(rows, (r) => r.id, "ASC").map((r) => r.id)).toEqual([
      "r1",
      "r2",
      "r10",
      "",
    ]);
  });

  it("converts ISO timestamps for chronological sorting", () => {
    const a = timestampSortValue("2026-12-28T10:00:00Z");
    const b = timestampSortValue("2026-12-29T10:00:00Z");
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(b!).toBeGreaterThan(a!);
    expect(timestampSortValue(undefined)).toBeNull();
  });
});
