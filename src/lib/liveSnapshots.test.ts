import { describe, expect, it, vi } from "vitest";
import type { OverviewResponse, SystemViewResponse } from "./client";
import {
  bytesEqual,
  createLazyJsonCache,
  createTimedAbortSignal,
  patchSystemStatus,
  slimOverviewResponse,
} from "./liveSnapshots";

describe("liveSnapshots", () => {
  it("compares Uint8Array payloads accurately", () => {
    const a = new Uint8Array([1, 2, 3]);
    const b = new Uint8Array([1, 2, 3]);
    const c = new Uint8Array([1, 2, 4]);
    const d = new Uint8Array([1, 2]);
    expect(bytesEqual(a, a)).toBe(true);
    expect(bytesEqual(a, b)).toBe(true);
    expect(bytesEqual(a, c)).toBe(false);
    expect(bytesEqual(a, d)).toBe(false);
    expect(bytesEqual(null, a)).toBe(false);
    expect(bytesEqual(null, null)).toBe(true);
  });

  it("strips heavy body fields from overview runs and steps while keeping metadata", () => {
    const input: OverviewResponse = {
      truncated: false,
      runs: [
        {
          run: {
            id: "r1",
            project: "retail",
            kind: "run",
            title: "Fix perf",
            status: "in_progress",
            body: "x".repeat(20_000),
            fields: { workflow: "retail-implement-v2", state: "running" },
            meta: { linear: { issue: "APP-1" } },
          },
          steps: [
            {
              id: "s1",
              project: "retail",
              kind: "step",
              title: "implement",
              status: "in_progress",
              body: "y".repeat(40_000),
              fields: { step: "implement" },
            },
          ],
        },
      ],
    };

    const slim = slimOverviewResponse(input);
    expect(slim.runs[0].run.body).toBeUndefined();
    expect(slim.runs[0].steps?.[0].body).toBeUndefined();
    expect(slim.runs[0].run.title).toBe("Fix perf");
    expect(slim.runs[0].run.meta).toEqual({ linear: { issue: "APP-1" } });
    expect(slim.runs[0].steps?.[0].fields).toEqual({ step: "implement" });
  });

  it("patches system tick status in place from scheduler events", () => {
    const prev: SystemViewResponse = {
      status: { tick_seconds: 0.1, p95_seconds: 0.2, samples: 10 },
      pools: { pools: [] },
      resources: {},
      sessions: [],
      ingest: { mode: "internal" },
    };
    const next = patchSystemStatus(prev, {
      kind: "system",
      system: {
        tick_seconds: 0.15,
        p95_seconds: 0.25,
        samples: 11,
        last_tick: "2026-12-30T00:00:00Z",
      },
    });
    expect(next?.status.samples).toBe(11);
    expect(next?.pools).toBe(prev.pools);
    expect(patchSystemStatus(prev, { kind: "other" })).toBe(prev);
    expect(patchSystemStatus(undefined, { system: prev.status })).toBeUndefined();
  });

  it("decodes lazy JSON snapshots only on read and skips identical updates", () => {
    const decoder = new TextDecoder();
    const parseSpy = vi.fn(
      (bytes: Uint8Array) => JSON.parse(decoder.decode(bytes)) as { n: number },
    );
    const cache = createLazyJsonCache(parseSpy);
    const enc = new TextEncoder();

    expect(cache.hasData()).toBe(false);
    expect(cache.update(enc.encode('{"n":1}'))).toBe(true);
    expect(parseSpy).not.toHaveBeenCalled();

    // Identical bytes are ignored
    expect(cache.update(enc.encode('{"n":1}'))).toBe(false);
    expect(cache.read()).toEqual({ n: 1 });
    expect(cache.read()).toEqual({ n: 1 });
    expect(parseSpy).toHaveBeenCalledTimes(1);

    // Changed bytes invalidate cached decode
    expect(cache.update(enc.encode('{"n":2}'))).toBe(true);
    expect(parseSpy).toHaveBeenCalledTimes(1);
    expect(cache.read()).toEqual({ n: 2 });
    expect(parseSpy).toHaveBeenCalledTimes(2);
  });

  it("aborts timed signals on timeout or parent abort", async () => {
    vi.useFakeTimers();
    try {
      const { signal, cleanup } = createTimedAbortSignal(undefined, 500);
      expect(signal.aborted).toBe(false);
      vi.advanceTimersByTime(500);
      expect(signal.aborted).toBe(true);
      cleanup();

      const parent = new AbortController();
      const child = createTimedAbortSignal(parent.signal, 5000);
      parent.abort();
      expect(child.signal.aborted).toBe(true);
      child.cleanup();
    } finally {
      vi.useRealTimers();
    }
  });
});
