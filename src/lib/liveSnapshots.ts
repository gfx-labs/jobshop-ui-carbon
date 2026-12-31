import type { OverviewResponse, RunResult, SystemViewResponse, Ticket } from "./client";

/**
 * Fast byte-for-byte equality for Uint8Array payloads returned by ConnectRPC
 * streaming snapshots. Avoids running TextDecoder + JSON.parse + React Query
 * updates when a reconnected or repeated snapshot has identical bytes.
 */
export function bytesEqual(
  a: Uint8Array | null | undefined,
  b: Uint8Array | null | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b || a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function slimTicket(t: Ticket): Ticket {
  // Overview/Work/ChatComposer only render summary metadata; full ticket bodies
  // (~40 KB per run across steps) are loaded on demand by TicketDrawer via traceView.
  if (!t.body) return t;
  const { body: _dropped, ...rest } = t;
  return rest;
}

function slimRunResult(r: RunResult): RunResult {
  const run = slimTicket(r.run);
  const steps = r.steps?.map(slimTicket);
  if (run === r.run && (!steps || steps.every((s, i) => s === r.steps?.[i]))) {
    return r;
  }
  return { ...r, run, ...(steps ? { steps } : {}) };
}

/**
 * Strip heavy unused ticket/step body strings from overview snapshots so
 * large active run sets don't bloat memory or stall main-thread diffing.
 */
export function slimOverviewResponse(res: OverviewResponse): OverviewResponse {
  if (!res.runs?.length) return res;
  let changed = false;
  const runs = res.runs.map((r) => {
    const slim = slimRunResult(r);
    if (slim !== r) changed = true;
    return slim;
  });
  return changed ? { ...res, runs } : res;
}

/**
 * Apply an inline scheduler event's `system` tick telemetry onto the cached
 * SystemViewResponse without triggering a full GetSystem/GetOverview refetch.
 */
export function patchSystemStatus(
  prev: SystemViewResponse | undefined,
  schedulerEvent: unknown,
): SystemViewResponse | undefined {
  if (!prev || !schedulerEvent || typeof schedulerEvent !== "object") return prev;
  const rec = schedulerEvent as { system?: SystemViewResponse["status"] };
  if (!rec.system || typeof rec.system !== "object") return prev;
  return {
    ...prev,
    status: rec.system,
  };
}

/**
 * Lazily caches raw JSON bytes from StreamLive for heavy off-screen views
 * (like /improvements with 500+ learnings and 500+ edits), decoding only when
 * the view is actually mounted/observed.
 */
export function createLazyJsonCache<T>(decode: (bytes: Uint8Array) => T) {
  let raw: Uint8Array | null = null;
  let decoded: T | null = null;

  return {
    update(bytes: Uint8Array): boolean {
      if (bytesEqual(raw, bytes)) return false;
      raw = bytes;
      decoded = null;
      return true;
    },
    hasData(): boolean {
      return raw !== null;
    },
    read(): T | null {
      if (!raw) return null;
      if (decoded === null) {
        decoded = decode(raw);
      }
      return decoded;
    },
    clear(): void {
      raw = null;
      decoded = null;
    },
  };
}

/**
 * Combine an optional caller AbortSignal with a timeout AbortController without
 * relying on AbortSignal.any / AbortSignal.timeout browser support.
 */
export function createTimedAbortSignal(
  parentSignal: AbortSignal | undefined,
  timeoutMs: number,
): { signal: AbortSignal; cleanup: () => void } {
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const onParentAbort = () => {
    ctrl.abort(parentSignal?.reason ?? new DOMException("Aborted", "AbortError"));
  };

  if (parentSignal?.aborted) {
    onParentAbort();
  } else {
    parentSignal?.addEventListener("abort", onParentAbort, { once: true });
    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        timer = null;
        ctrl.abort(new DOMException(`Request timed out after ${timeoutMs}ms`, "TimeoutError"));
      }, timeoutMs);
    }
  }

  return {
    signal: ctrl.signal,
    cleanup: () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      parentSignal?.removeEventListener("abort", onParentAbort);
    },
  };
}
