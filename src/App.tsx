import { InlineLoading, preview_Layout as Layout, Theme } from "@carbon/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider, useAtomValue, useSetAtom } from "jotai";
import { lazy, Suspense, useCallback, useEffect, useMemo } from "react";
import { Route, Router, Switch, useLocation } from "wouter";
import { AppShell } from "@/components/AppShell";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { TicketDrawer } from "@/components/TicketDrawer";
import { DeskLiveSync, useDeskChats, useDeskRefresh } from "@/hooks/useDeskLive";
import { deskClient, type AttentionItem, type ChatSession } from "@/lib/client";
import type { JobshopLinkKind } from "@/lib/jobshopLinks";
import { carbonThemeAtom, inspectedTicketIdAtom } from "@/state/atoms";

const OverviewView = lazy(() =>
  import("@/views/OverviewView").then((m) => ({ default: m.OverviewView })),
);
const AttentionView = lazy(() =>
  import("@/views/AttentionView").then((m) => ({ default: m.AttentionView })),
);
const ChatWorkspace = lazy(() =>
  import("@/views/ChatWorkspace").then((m) => ({ default: m.ChatWorkspace })),
);
const GatewaysView = lazy(() =>
  import("@/views/GatewaysView").then((m) => ({ default: m.GatewaysView })),
);
const ImprovementsView = lazy(() =>
  import("@/views/ImprovementsView").then((m) => ({ default: m.ImprovementsView })),
);
const SystemView = lazy(() =>
  import("@/views/SystemView").then((m) => ({ default: m.SystemView })),
);
const WorkView = lazy(() => import("@/views/WorkView").then((m) => ({ default: m.WorkView })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function resolveRouterBase(): string {
  if (typeof document === "undefined") return "";
  const baseEl = document.querySelector("base[href]");
  if (!baseEl) return "";
  try {
    const pathname = new URL(baseEl.getAttribute("href") || "/", window.location.origin).pathname;
    const trimmed = pathname.replace(/\/+$/, "");
    return trimmed === "/" ? "" : trimmed;
  } catch {
    return "";
  }
}

function ViewFallback() {
  return (
    <div className="js-page-scroll">
      <InlineLoading description="Loading view…" />
    </div>
  );
}

function RoomRoute({
  roomRef,
  onSelectChat,
  onJobshopLink,
  onBackHome,
}: {
  roomRef: string;
  onSelectChat: (chat: ChatSession) => void;
  onJobshopLink: (kind: JobshopLinkKind, id: string) => void;
  onBackHome: () => void;
}) {
  const { chats } = useDeskChats();
  const decoded = decodeURIComponent(roomRef);
  const resolved = useMemo(() => {
    const lower = decoded.toLowerCase();
    return (
      chats.find(
        (c) =>
          c.id === decoded ||
          c.key === decoded ||
          c.key === `room:${decoded}` ||
          (c.room && c.title?.toLowerCase() === lower),
      ) || null
    );
  }, [chats, decoded]);

  const targetId = resolved?.id ?? decoded;
  return (
    <ChatWorkspace
      key={targetId}
      sessionId={targetId}
      onSelectChat={onSelectChat}
      onJobshopLink={onJobshopLink}
      onBackHome={onBackHome}
    />
  );
}

function DeskAppInner() {
  const theme = useAtomValue(carbonThemeAtom);
  const setInspectTicket = useSetAtom(inspectedTicketIdAtom);
  const [location, setLocation] = useLocation();
  const refresh = useDeskRefresh();

  // Handle legacy Desk query params (?view=, ?chat=, ?room=, ?session=, ?ticket=)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const ticket = params.get("ticket") || params.get("ref");
    if (ticket) setInspectTicket(ticket);

    const chat = params.get("chat");
    const room = params.get("room");
    const session = params.get("session");
    const view = params.get("view");

    if (chat) {
      setLocation(`/chat/${encodeURIComponent(chat)}`, { replace: true });
    } else if (room) {
      setLocation(`/room/${encodeURIComponent(room)}`, { replace: true });
    } else if (session) {
      setLocation(`/session/${encodeURIComponent(session)}`, { replace: true });
    } else if (view === "attention") {
      setLocation("/attention", { replace: true });
    } else if (view === "work" || view === "trace") {
      setLocation("/work", { replace: true });
    } else if (view === "system") {
      setLocation("/system", { replace: true });
    }
  }, [setInspectTicket, setLocation]);

  // Global Cmd/Ctrl+K shortcut returns to Overview & quick composer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setLocation("/");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setLocation]);

  const handleSelectChat = useCallback(
    (chat: ChatSession) => {
      setLocation(`/chat/${encodeURIComponent(chat.id)}`);
    },
    [setLocation],
  );

  const handleWatchSession = useCallback(
    (sessionId: string) => {
      setLocation(`/session/${encodeURIComponent(sessionId)}`);
    },
    [setLocation],
  );

  const handleBackHome = useCallback(() => {
    setLocation("/");
  }, [setLocation]);

  const handleOpenAttentionItem = useCallback(
    async (item: AttentionItem) => {
      const res = await deskClient.openAttentionChat({
        kind: item.kind,
        id: item.id,
        title: item.title,
        why: item.why,
      });
      void refresh();
      if (res.session) {
        setLocation(`/chat/${encodeURIComponent(res.session)}`);
      }
    },
    [refresh, setLocation],
  );

  const handleJobshopLink = useCallback(
    (kind: JobshopLinkKind, id: string) => {
      if (kind === "ticket") {
        setInspectTicket(id);
      } else if (kind === "session") {
        setLocation(`/session/${encodeURIComponent(id)}`);
      } else if (kind === "room") {
        setLocation(`/room/${encodeURIComponent(id)}`);
      }
    },
    [setInspectTicket, setLocation],
  );

  const activeChatId = useMemo(() => {
    const match = location.match(/^\/chat\/([^/]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  }, [location]);

  return (
    <Theme theme={theme} className="js-theme-root">
      <Layout density="condensed" size="sm" className="js-theme-root">
        <AppShell
          activeChatId={activeChatId}
          onSelectChat={handleSelectChat}
          onOpenAttentionItem={handleOpenAttentionItem}
        >
          <ErrorBoundary resetKey={location} title="View failed to render">
            <Suspense fallback={<ViewFallback />}>
              <Switch>
                <Route path="/">
                  {() => (
                    <OverviewView
                      onSelectChat={handleSelectChat}
                      onOpenAttentionItem={handleOpenAttentionItem}
                      onJobshopLink={handleJobshopLink}
                    />
                  )}
                </Route>
                <Route path="/chat/:id">
                  {(params) => {
                    const id = decodeURIComponent(params.id);
                    return (
                      <ChatWorkspace
                        key={id}
                        sessionId={id}
                        onSelectChat={handleSelectChat}
                        onJobshopLink={handleJobshopLink}
                        onBackHome={handleBackHome}
                      />
                    );
                  }}
                </Route>
                <Route path="/room/:ref">
                  {(params) => (
                    <RoomRoute
                      roomRef={params.ref}
                      onSelectChat={handleSelectChat}
                      onJobshopLink={handleJobshopLink}
                      onBackHome={handleBackHome}
                    />
                  )}
                </Route>
                <Route path="/session/:id">
                  {(params) => {
                    const id = decodeURIComponent(params.id);
                    return (
                      <ChatWorkspace
                        key={`watch:${id}`}
                        sessionId={id}
                        watchOnly
                        onSelectChat={handleSelectChat}
                        onJobshopLink={handleJobshopLink}
                        onBackHome={handleBackHome}
                      />
                    );
                  }}
                </Route>
                <Route path="/attention">
                  {() => (
                    <AttentionView
                      onOpenAttentionItem={handleOpenAttentionItem}
                      onSelectChat={handleSelectChat}
                      onJobshopLink={handleJobshopLink}
                    />
                  )}
                </Route>
                <Route path="/work">{() => <WorkView onJobshopLink={handleJobshopLink} />}</Route>
                <Route path="/system">
                  {() => <SystemView onJobshopLink={handleJobshopLink} />}
                </Route>
                <Route path="/gateways" component={GatewaysView} />
                <Route path="/improvements">
                  {() => <ImprovementsView onJobshopLink={handleJobshopLink} />}
                </Route>
                <Route>
                  {() => (
                    <OverviewView
                      onSelectChat={handleSelectChat}
                      onOpenAttentionItem={handleOpenAttentionItem}
                      onJobshopLink={handleJobshopLink}
                    />
                  )}
                </Route>
              </Switch>
            </Suspense>
          </ErrorBoundary>
        </AppShell>

        <TicketDrawer
          onSelectChat={handleSelectChat}
          onWatchSession={handleWatchSession}
          onJobshopLink={handleJobshopLink}
        />
      </Layout>
    </Theme>
  );
}

export function App() {
  const routerBase = useMemo(() => resolveRouterBase(), []);
  return (
    <ErrorBoundary title="Jobshop Desk encountered an error">
      <QueryClientProvider client={queryClient}>
        <JotaiProvider>
          <DeskLiveSync>
            <Router base={routerBase}>
              <DeskAppInner />
            </Router>
          </DeskLiveSync>
        </JotaiProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
