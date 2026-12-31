import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  canWrite,
  decodeImprovementsJson,
  deskClient,
  isAdmin,
  isProjectLimited,
  type AttentionItem,
  type AttentionResult,
  type ChatListResponse,
  type ChatSession,
  type DeskWhoami,
  type Embed,
  type ImprovementsResponse,
  type LiveSnapshotEvent,
  type OverviewResponse,
  type RunResult,
  type StreamState,
  type SystemViewResponse,
} from "@/lib/client";
import { createLazyJsonCache, patchSystemStatus } from "@/lib/liveSnapshots";
import { liveConnectionAtom, liveErrorAtom, liveFallbackFetchAtom } from "@/state/atoms";

export const deskKeys = {
  whoami: ["desk", "whoami"] as const,
  chats: ["desk", "chats"] as const,
  attention: ["desk", "attention"] as const,
  overview: ["desk", "overview"] as const,
  system: ["desk", "system"] as const,
  improvements: ["desk", "improvements"] as const,
  embeds: ["desk", "embeds"] as const,
  gateways: ["desk", "gateways"] as const,
  bindings: (session?: string) => ["desk", "bindings", session ?? "all"] as const,
  tickets: (status: string) => ["desk", "tickets", status] as const,
  trace: (ref: string) => ["desk", "trace", ref] as const,
};

const EMPTY_CHATS: ChatSession[] = [];
const EMPTY_ATTENTION: AttentionItem[] = [];
const EMPTY_RUNS: RunResult[] = [];
const EMPTY_POOLS: string[] = [];

// Lazily holds raw improvements JSON pushed by StreamLive so we never decode
// 700+ KB of learnings/edits on routes that don't render /improvements.
const improvementsCache = createLazyJsonCache<ImprovementsResponse>(decodeImprovementsJson);

const STREAM_FALLBACK_DELAY_MS = 4_000;

/**
 * Keeps the TanStack Query cache hydrated from the single `DeskService.StreamLive`
 * connection without firing redundant unary refetches on initial load or on
 * every scheduler/desk event.
 *
 * When the browser tab is hidden, incoming snapshots are coalesced in memory
 * and flushed in a single pass when the tab becomes visible again.
 */
export function DeskLiveSync({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const setConnection = useSetAtom(liveConnectionAtom);
  const setError = useSetAtom(liveErrorAtom);
  const setFallbackFetch = useSetAtom(liveFallbackFetchAtom);
  const [reconnectNonce, setReconnectNonce] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    let hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
    let pendingHidden = new Map<LiveSnapshotEvent["kind"], unknown>();
    let improvementsDirtyWhileHidden = false;
    let currentState: StreamState = "connecting";

    // Only allow fallback unary fetches if StreamLive fails or hasn't connected
    // within STREAM_FALLBACK_DELAY_MS. Normal loads hydrate directly from the stream.
    const fallbackTimer = setTimeout(() => {
      if (currentState !== "connected") {
        setFallbackFetch(true);
      }
    }, STREAM_FALLBACK_DELAY_MS);

    const hasObservers = (queryKey: readonly unknown[]) => {
      const q = queryClient.getQueryCache().find({ queryKey });
      return !!q && q.getObserversCount() > 0;
    };

    const applyEvent = (ev: LiveSnapshotEvent) => {
      switch (ev.kind) {
        case "chats":
          queryClient.setQueryData<ChatListResponse>(deskKeys.chats, ev.data as ChatListResponse);
          break;
        case "attention":
          queryClient.setQueryData<AttentionResult>(deskKeys.attention, ev.data as AttentionResult);
          break;
        case "overview":
          queryClient.setQueryData<OverviewResponse>(
            deskKeys.overview,
            ev.data as OverviewResponse,
          );
          break;
        case "system":
          queryClient.setQueryData<SystemViewResponse>(
            deskKeys.system,
            ev.data as SystemViewResponse,
          );
          break;
        case "improvementsRaw": {
          const changed = improvementsCache.update(ev.data as Uint8Array);
          if (changed && hasObservers(deskKeys.improvements)) {
            const decoded = improvementsCache.read();
            if (decoded) {
              queryClient.setQueryData<ImprovementsResponse>(deskKeys.improvements, decoded);
            }
          }
          break;
        }
        case "improvements":
          queryClient.setQueryData<ImprovementsResponse>(
            deskKeys.improvements,
            ev.data as ImprovementsResponse,
          );
          break;
        case "embeds":
          queryClient.setQueryData<Embed[]>(deskKeys.embeds, ev.data as Embed[]);
          break;
        case "scheduler":
          // Update controller tick telemetry in place instead of refetching full
          // GetOverview (1.7MB) and GetSystem (287KB) payloads every 2 seconds.
          queryClient.setQueryData<SystemViewResponse | undefined>(deskKeys.system, (prev) =>
            patchSystemStatus(prev, ev.data),
          );
          break;
        case "desk":
          // StreamLive already pushes fresh chats and attention snapshots when state changes.
          break;
      }
    };

    const flushHidden = () => {
      if (improvementsDirtyWhileHidden && hasObservers(deskKeys.improvements)) {
        improvementsDirtyWhileHidden = false;
        const decoded = improvementsCache.read();
        if (decoded) {
          queryClient.setQueryData<ImprovementsResponse>(deskKeys.improvements, decoded);
        }
      }
      if (pendingHidden.size === 0) return;
      const queued = pendingHidden;
      pendingHidden = new Map();
      for (const [kind, data] of queued) {
        applyEvent({ kind, data });
      }
    };

    const onVisibilityChange = () => {
      hidden = document.visibilityState === "hidden";
      if (!hidden) {
        flushHidden();
        if (currentState === "error" || currentState === "reconnecting") {
          setReconnectNonce((n) => n + 1);
        }
      }
    };

    const onOnline = () => {
      if (currentState !== "connected") {
        setReconnectNonce((n) => n + 1);
      }
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("online", onOnline);
    }

    const close = deskClient.live(
      (ev) => {
        if (ev.kind === "improvementsRaw") {
          // Always cache latest raw bytes cheaply; decode only when observed & visible.
          const changed = improvementsCache.update(ev.data as Uint8Array);
          if (changed) {
            if (hidden) {
              improvementsDirtyWhileHidden = true;
            } else if (hasObservers(deskKeys.improvements)) {
              const decoded = improvementsCache.read();
              if (decoded) {
                queryClient.setQueryData<ImprovementsResponse>(deskKeys.improvements, decoded);
              }
            }
          }
          return;
        }
        if (hidden) {
          pendingHidden.set(ev.kind, ev.data);
          return;
        }
        applyEvent(ev);
      },
      {
        signal: abort.signal,
        onState: (state, detail) => {
          currentState = state;
          setConnection(state);
          if (state === "error") {
            setError(detail?.error || "Live stream disconnected");
            setFallbackFetch(true);
          } else if (state === "connected") {
            setError("");
          }
        },
      },
    );

    return () => {
      clearTimeout(fallbackTimer);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("online", onOnline);
      }
      abort.abort();
      close();
    };
  }, [queryClient, setConnection, setError, setFallbackFetch, reconnectNonce]);

  return <>{children}</>;
}

/**
 * Returns a stable `refresh` callback without subscribing the caller to any
 * live query caches.
 */
export function useDeskRefresh(): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await Promise.all([
      queryClient.fetchQuery({
        queryKey: deskKeys.whoami,
        queryFn: ({ signal }) => deskClient.whoami(signal),
      }),
      queryClient.fetchQuery({
        queryKey: deskKeys.chats,
        queryFn: ({ signal }) => deskClient.chats(signal),
      }),
      queryClient.fetchQuery({
        queryKey: deskKeys.attention,
        queryFn: ({ signal }) => deskClient.attention(signal),
      }),
      queryClient.fetchQuery({
        queryKey: deskKeys.overview,
        queryFn: ({ signal }) => deskClient.overview(signal),
      }),
    ]).catch(() => {
      // Individual queries surface errors through their own query state.
    });
  }, [queryClient]);
}

export function useDeskWhoami() {
  const whoamiQ = useQuery({
    queryKey: deskKeys.whoami,
    queryFn: ({ signal }) => deskClient.whoami(signal),
    staleTime: 60_000,
    retry: 1,
  });
  const whoami = whoamiQ.data ?? null;
  return {
    whoami,
    writable: canWrite(whoami),
    admin: isAdmin(whoami),
    projectLimited: isProjectLimited(whoami),
    isLoading: whoamiQ.isLoading,
  };
}

export function useDeskConnection() {
  const connection = useAtomValue(liveConnectionAtom);
  const error = useAtomValue(liveErrorAtom);
  return { connection, error };
}

export function useDeskChats() {
  const fallbackFetch = useAtomValue(liveFallbackFetchAtom);
  const { whoami } = useDeskWhoami();
  const chatsQ = useQuery({
    queryKey: deskKeys.chats,
    queryFn: ({ signal }) => deskClient.chats(signal),
    staleTime: Infinity,
    enabled: fallbackFetch,
    structuralSharing: false,
  });

  const chatPool = chatsQ.data?.pool || "";
  const chatPools = chatsQ.data?.pools?.length
    ? chatsQ.data.pools
    : whoami?.chat_pools?.length
      ? whoami.chat_pools
      : chatPool
        ? [chatPool]
        : EMPTY_POOLS;

  return {
    chats: chatsQ.data?.sessions ?? EMPTY_CHATS,
    chatPool,
    chatPools,
    isLoading: chatsQ.isLoading,
  };
}

export function useDeskAttention() {
  const fallbackFetch = useAtomValue(liveFallbackFetchAtom);
  const attentionQ = useQuery({
    queryKey: deskKeys.attention,
    queryFn: ({ signal }) => deskClient.attention(signal),
    staleTime: Infinity,
    enabled: fallbackFetch,
    structuralSharing: false,
  });
  return {
    attention: attentionQ.data?.items ?? EMPTY_ATTENTION,
    isLoading: attentionQ.isLoading,
  };
}

export function useDeskRuns() {
  const fallbackFetch = useAtomValue(liveFallbackFetchAtom);
  const overviewQ = useQuery({
    queryKey: deskKeys.overview,
    queryFn: ({ signal }) => deskClient.overview(signal),
    staleTime: Infinity,
    enabled: fallbackFetch,
    structuralSharing: false,
  });
  return {
    runs: overviewQ.data?.runs ?? EMPTY_RUNS,
    runsTruncated: !!overviewQ.data?.truncated,
    isLoading: overviewQ.isLoading,
  };
}

export function useDeskSystem() {
  const fallbackFetch = useAtomValue(liveFallbackFetchAtom);
  return useQuery({
    queryKey: deskKeys.system,
    queryFn: ({ signal }) => deskClient.system(signal),
    staleTime: Infinity,
    enabled: fallbackFetch,
    structuralSharing: false,
  });
}

export function useDeskImprovements() {
  const fallbackFetch = useAtomValue(liveFallbackFetchAtom);
  return useQuery({
    queryKey: deskKeys.improvements,
    queryFn: ({ signal }) => deskClient.improvements(signal),
    initialData: () => improvementsCache.read() ?? undefined,
    staleTime: Infinity,
    enabled: fallbackFetch,
    structuralSharing: false,
  });
}

export interface DeskLiveValue {
  whoami: DeskWhoami | null;
  writable: boolean;
  admin: boolean;
  projectLimited: boolean;
  chatPool: string;
  chatPools: string[];
  chats: ChatSession[];
  attention: AttentionItem[];
  runs: RunResult[];
  runsTruncated: boolean;
  connection: StreamState;
  error: string;
  loading: boolean;
  refresh: () => Promise<void>;
}

export function useDeskLive(): DeskLiveValue {
  const { whoami, writable, admin, projectLimited, isLoading: whoamiLoading } = useDeskWhoami();
  const { chats, chatPool, chatPools, isLoading: chatsLoading } = useDeskChats();
  const { attention } = useDeskAttention();
  const { runs, runsTruncated } = useDeskRuns();
  const { connection, error } = useDeskConnection();
  const refresh = useDeskRefresh();

  return {
    whoami,
    writable,
    admin,
    projectLimited,
    chatPool,
    chatPools,
    chats,
    attention,
    runs,
    runsTruncated,
    connection,
    error,
    loading: whoamiLoading && chatsLoading,
    refresh,
  };
}
