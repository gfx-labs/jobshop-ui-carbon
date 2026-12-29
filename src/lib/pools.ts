import type { PoolScale, PoolStatusResult } from "@/lib/client";

export interface PoolAggregateSummary {
  totalPools: number;
  activePools: number;
  working: number;
  parked: number;
  idle: number;
  open: number;
  desired: number;
  capacity: number;
  pausedCount: number;
  quarantinedCount: number;
  drainedCount: number;
}

export interface PoolGroupRollup {
  key: string;
  working: number;
  parked: number;
  idle: number;
  open: number;
  desired: number;
  max: number;
  poolCount: number;
  activePoolCount: number;
}

export function isPoolActive(p: PoolScale): boolean {
  return p.working > 0 || p.idle > 0 || (p.parked ?? 0) > 0 || p.open > 0 || p.desired > 0;
}

export function poolActivityScore(p: PoolScale): number {
  return p.working * 100 + p.open * 20 + (p.parked ?? 0) * 10 + p.idle * 5 + p.desired;
}

export function poolGroupKey(p: PoolScale): string {
  for (const lbl of p.labels ?? []) {
    if (lbl.startsWith("instance:")) {
      const inst = lbl.slice("instance:".length).trim();
      if (inst) return inst;
    }
  }
  const dash = p.name.indexOf("-");
  if (dash > 0) {
    return p.name.slice(0, dash);
  }
  return p.project?.trim() || "other";
}

export function summarizePools(status?: PoolStatusResult): PoolAggregateSummary {
  const pools = status?.pools ?? [];
  let activePools = 0;
  let working = 0;
  let parked = 0;
  let idle = 0;
  let open = 0;
  let desired = 0;
  let capacity = 0;
  let pausedCount = 0;
  let quarantinedCount = 0;
  let drainedCount = 0;

  for (const p of pools) {
    if (isPoolActive(p)) activePools++;
    working += p.working;
    parked += p.parked ?? 0;
    idle += p.idle;
    open += p.open;
    desired += p.desired;
    capacity += p.max;
    if (status?.paused?.[p.name]) pausedCount++;
    if (status?.quarantined?.[p.name]) quarantinedCount++;
    if (p.drained) drainedCount++;
  }

  return {
    totalPools: pools.length,
    activePools,
    working,
    parked,
    idle,
    open,
    desired,
    capacity,
    pausedCount,
    quarantinedCount,
    drainedCount,
  };
}

export function groupPoolsByInstance(pools: PoolScale[]): PoolGroupRollup[] {
  const byKey = new Map<string, PoolGroupRollup>();
  for (const p of pools) {
    const key = poolGroupKey(p);
    let g = byKey.get(key);
    if (!g) {
      g = {
        key,
        working: 0,
        parked: 0,
        idle: 0,
        open: 0,
        desired: 0,
        max: 0,
        poolCount: 0,
        activePoolCount: 0,
      };
      byKey.set(key, g);
    }
    g.working += p.working;
    g.parked += p.parked ?? 0;
    g.idle += p.idle;
    g.open += p.open;
    g.desired += p.desired;
    g.max += p.max;
    g.poolCount += 1;
    if (isPoolActive(p)) g.activePoolCount += 1;
  }

  return Array.from(byKey.values()).sort((a, b) => {
    const scoreA = a.working * 100 + a.open * 20 + a.parked * 10 + a.idle * 5 + a.desired;
    const scoreB = b.working * 100 + b.open * 20 + b.parked * 10 + b.idle * 5 + b.desired;
    if (scoreB !== scoreA) return scoreB - scoreA;
    if (b.max !== a.max) return b.max - a.max;
    return a.key.localeCompare(b.key);
  });
}

export function topActivePools(pools: PoolScale[], limit = 12): PoolScale[] {
  return [...pools]
    .filter(isPoolActive)
    .sort((a, b) => {
      const diff = poolActivityScore(b) - poolActivityScore(a);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name);
    })
    .slice(0, limit);
}

export function sortPoolsByActivity(pools: PoolScale[], status?: PoolStatusResult): PoolScale[] {
  return [...pools].sort((a, b) => {
    const alertA = (status?.quarantined?.[a.name] ? 2 : 0) + (status?.paused?.[a.name] ? 1 : 0);
    const alertB = (status?.quarantined?.[b.name] ? 2 : 0) + (status?.paused?.[b.name] ? 1 : 0);
    if (alertB !== alertA) return alertB - alertA;
    const diff = poolActivityScore(b) - poolActivityScore(a);
    if (diff !== 0) return diff;
    return a.name.localeCompare(b.name);
  });
}
