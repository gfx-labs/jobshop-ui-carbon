import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtom, useSetAtom } from "jotai";
import { useCallback, useEffect, type ReactNode } from "react";
import {
  canWrite,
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
  type OverviewResponse,
  type RunResult,
  type StreamState,
  type SystemViewResponse,
} from "@/lib/client";
import { liveConnectionAtom, liveErrorAtom } from "@/state/atoms";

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

/**
 * Keeps the TanStack Query cache hydrated with live ConnectRPC stream pushes
 * from `DeskService.StreamLive`.
 */
export function DeskLiveSync({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const setConnection = useSetAtom(liveConnectionAtom);
  const setError = useSetAtom(liveErrorAtom);

  useEffect(() => {
    const abort = new AbortController();
    let deskTimer: ReturnType<typeof setTimeout> | null = null;
    let schedulerTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleDeskRefresh = () => {
      if (deskTimer) return;
      deskTimer = setTimeout(() => {
        deskTimer = null;
        void queryClient.invalidateQueries({ queryKey: deskKeys.chats });
        void queryClient.invalidateQueries({ queryKey: deskKeys.attention });
      }, 500);
    };

    const scheduleSchedulerRefresh = () => {
      if (schedulerTimer) return;
      schedulerTimer = setTimeout(() => {
        schedulerTimer = null;
        void queryClient.invalidateQueries({ queryKey: deskKeys.overview });
        void queryClient.invalidateQueries({ queryKey: deskKeys.system });
      }, 2000);
    };

    const close = deskClient.live(
      (ev) => {
        setError("");
        switch (ev.kind) {
          case "chats":
            queryClient.setQueryData<ChatListResponse>(deskKeys.chats, ev.data as ChatListResponse);
            break;
          case "attention":
            queryClient.setQueryData<AttentionResult>(
              deskKeys.attention,
              ev.data as AttentionResult,
            );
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
          case "improvements":
            queryClient.setQueryData<ImprovementsResponse>(
              deskKeys.improvements,
              ev.data as ImprovementsResponse,
            );
            break;
          case "embeds":
            queryClient.setQueryData<Embed[]>(deskKeys.embeds, ev.data as Embed[]);
            break;
          case "desk":
            scheduleDeskRefresh();
            break;
          case "scheduler":
            scheduleSchedulerRefresh();
            break;
        }
      },
      {
        signal: abort.signal,
        onState: (state, detail) => {
          setConnection(state);
          if (state === "error") {
            setError(detail?.error || "Live stream disconnected");
          } else if (state === "connected") {
            setError("");
          }
        },
      },
    );
    return () => {
      if (deskTimer) clearTimeout(deskTimer);
      if (schedulerTimer) clearTimeout(schedulerTimer);
      abort.abort();
      close();
    };
  }, [queryClient, setConnection, setError]);

  return <>{children}</>;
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
  const queryClient = useQueryClient();
  const [connection] = useAtom(liveConnectionAtom);
  const [error] = useAtom(liveErrorAtom);

  const whoamiQ = useQuery({
    queryKey: deskKeys.whoami,
    queryFn: ({ signal }) => deskClient.whoami(signal),
    staleTime: 60_000,
    retry: 1,
  });

  const chatsQ = useQuery({
    queryKey: deskKeys.chats,
    queryFn: ({ signal }) => deskClient.chats(signal),
    staleTime: 30_000,
  });

  const attentionQ = useQuery({
    queryKey: deskKeys.attention,
    queryFn: ({ signal }) => deskClient.attention(signal),
    staleTime: 30_000,
  });

  const overviewQ = useQuery({
    queryKey: deskKeys.overview,
    queryFn: ({ signal }) => deskClient.overview(signal),
    staleTime: 30_000,
  });

  const refresh = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: deskKeys.whoami }),
      queryClient.invalidateQueries({ queryKey: deskKeys.chats }),
      queryClient.invalidateQueries({ queryKey: deskKeys.attention }),
      queryClient.invalidateQueries({ queryKey: deskKeys.overview }),
    ]);
  }, [queryClient]);

  const whoami = whoamiQ.data ?? null;
  const chatPool = chatsQ.data?.pool || "";
  const chatPools = chatsQ.data?.pools?.length
    ? chatsQ.data.pools
    : whoami?.chat_pools?.length
      ? whoami.chat_pools
      : chatPool
        ? [chatPool]
        : [];

  return {
    whoami,
    writable: canWrite(whoami),
    admin: isAdmin(whoami),
    projectLimited: isProjectLimited(whoami),
    chatPool,
    chatPools,
    chats: chatsQ.data?.sessions ?? [],
    attention: attentionQ.data?.items ?? [],
    runs: overviewQ.data?.runs ?? [],
    runsTruncated: !!overviewQ.data?.truncated,
    connection,
    error,
    loading: whoamiQ.isLoading && chatsQ.isLoading,
    refresh,
  };
}
