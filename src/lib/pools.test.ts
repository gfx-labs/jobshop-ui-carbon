import { describe, expect, it } from "vitest";
import type { PoolScale } from "./client";
import { groupPoolsByInstance, poolGroupKey, summarizePools, topActivePools } from "./pools";

function mkPool(overrides: Partial<PoolScale> & { name: string }): PoolScale {
  return {
    min: 0,
    max: 4,
    desired: 0,
    open: 0,
    working: 0,
    idle: 0,
    cordoned: 0,
    ...overrides,
  };
}

describe("pools", () => {
  it("extracts group key from instance:* label first, then name prefix", () => {
    expect(poolGroupKey(mkPool({ name: "retail-review", labels: ["instance:retail"] }))).toBe(
      "retail",
    );
    expect(poolGroupKey(mkPool({ name: "oku-cli-review", labels: ["instance:oku-cli"] }))).toBe(
      "oku-cli",
    );
    expect(poolGroupKey(mkPool({ name: "operator", project: "gfx" }))).toBe("gfx");
    expect(poolGroupKey(mkPool({ name: "trade-implement" }))).toBe("trade");
  });

  it("rolls up pools by instance and ranks busiest first", () => {
    const pools = [
      mkPool({ name: "account-review", labels: ["instance:account"], working: 1, open: 2 }),
      mkPool({ name: "retail-review", labels: ["instance:retail"], working: 3, parked: 2 }),
      mkPool({ name: "retail-implement", labels: ["instance:retail"], working: 2, open: 4 }),
      mkPool({ name: "sap-review", labels: ["instance:sap"], working: 0, idle: 0 }),
    ];

    const grouped = groupPoolsByInstance(pools);
    expect(grouped.map((g) => g.key)).toEqual(["retail", "account", "sap"]);
    expect(grouped[0]).toMatchObject({
      key: "retail",
      working: 5,
      parked: 2,
      open: 4,
      poolCount: 2,
      activePoolCount: 2,
    });
  });

  it("filters topActivePools to non-zero pools and summarizes counts", () => {
    const pools = [
      mkPool({ name: "idle-only", idle: 1 }),
      mkPool({ name: "busy", working: 4, open: 2 }),
      mkPool({ name: "zero-1" }),
      mkPool({ name: "zero-2" }),
    ];

    expect(topActivePools(pools, 10).map((p) => p.name)).toEqual(["busy", "idle-only"]);
    expect(summarizePools({ pools, paused: { busy: "manual" } })).toMatchObject({
      totalPools: 4,
      activePools: 2,
      working: 4,
      idle: 1,
      open: 2,
      pausedCount: 1,
    });
  });
});
