import { Chat, Close, Copy, Launch, Tag as TagIcon, Terminal } from "@carbon/icons-react";
import { Button, InlineLoading, InlineNotification, Tag, Tile } from "@carbon/react";
import { useQuery } from "@tanstack/react-query";
import { useAtom, useSetAtom } from "jotai";
import { useEffect } from "react";
import { InlineText } from "@/components/InlineText";
import { Markdown } from "@/components/Markdown";
import { deskKeys, useDeskChats, useDeskRefresh, useDeskWhoami } from "@/hooks/useDeskLive";
import { deskClient, type ChatSession, type Ticket } from "@/lib/client";
import type { JobshopLinkKind } from "@/lib/jobshopLinks";
import { stepLabel, ticketExternalRefs } from "@/lib/runs";
import { holderSession } from "@/lib/session";
import { formatRelativeTime } from "@/lib/utils";
import { draftRefsAtom, inspectedTicketIdAtom } from "@/state/atoms";

interface TicketDrawerProps {
  onSelectChat: (chat: ChatSession) => void;
  onWatchSession: (sessionId: string) => void;
  onJobshopLink: (kind: JobshopLinkKind, id: string) => void;
}

export function TicketDrawer({ onSelectChat, onWatchSession, onJobshopLink }: TicketDrawerProps) {
  const [ticketId, setTicketId] = useAtom(inspectedTicketIdAtom);
  if (!ticketId) return null;
  return (
    <TicketDrawerContent
      ticketId={ticketId}
      setTicketId={setTicketId}
      onSelectChat={onSelectChat}
      onWatchSession={onWatchSession}
      onJobshopLink={onJobshopLink}
    />
  );
}

function TicketDrawerContent({
  ticketId,
  setTicketId,
  onSelectChat,
  onWatchSession,
  onJobshopLink,
}: TicketDrawerProps & {
  ticketId: string;
  setTicketId: (id: string | null) => void;
}) {
  const setDraftRefs = useSetAtom(draftRefsAtom);
  const { writable } = useDeskWhoami();
  const { chatPool } = useDeskChats();
  const refresh = useDeskRefresh();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTicketId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setTicketId]);

  const traceQ = useQuery({
    queryKey: deskKeys.trace(ticketId),
    queryFn: ({ signal }) => deskClient.traceView(ticketId, signal),
    staleTime: 10_000,
  });

  const data = traceQ.data;
  const ticket: Ticket | undefined = data?.inspected ?? data?.ticket;
  const comments = data?.inspection?.comments ?? data?.comments ?? [];
  const steps = data?.run?.steps ?? [];
  const externalRefs = ticketExternalRefs(ticket?.meta);
  const sessionHolder = holderSession(ticket?.holder);

  async function handleDiscuss() {
    if (!ticket) return;
    const info = await deskClient.manageChat({
      action: "new",
      pool: chatPool || undefined,
      text: `Let's discuss ${ticket.id}: ${ticket.title}`,
      refs: [ticket.id],
    });
    const created: ChatSession = {
      id: info.id,
      key: info.id,
      pool: info.ticket?.pool || chatPool,
      title: info.display_name || ticket.title,
      alive: info.alive,
      state: info.busy ? "working" : "idle",
      updated: new Date().toISOString(),
    };
    setTicketId(null);
    void refresh();
    onSelectChat(created);
  }

  return (
    <div
      className="js-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Ticket inspector"
      onClick={(e) => {
        if (e.target === e.currentTarget) setTicketId(null);
      }}
    >
      <div className="js-drawer-panel">
        <div className="js-drawer-header">
          <div className="js-row-between">
            <div className="js-row">
              <span className="js-mono" style={{ fontSize: "0.8125rem", fontWeight: 600 }}>
                {ticketId}
              </span>
              {ticket?.kind && (
                <Tag type="cool-gray" size="sm">
                  {ticket.kind}
                </Tag>
              )}
              {ticket?.status && (
                <Tag
                  type={
                    ticket.status === "closed"
                      ? "green"
                      : ticket.status === "in_progress"
                        ? "blue"
                        : "gray"
                  }
                  size="sm"
                >
                  {ticket.status}
                </Tag>
              )}
            </div>
            <div className="js-row">
              <Button
                kind="ghost"
                size="sm"
                hasIconOnly
                renderIcon={Copy}
                iconDescription="Copy ticket ID"
                onClick={() => void navigator.clipboard?.writeText(ticketId)}
              />
              <Button
                kind="ghost"
                size="sm"
                hasIconOnly
                renderIcon={Close}
                iconDescription="Close inspector"
                onClick={() => setTicketId(null)}
              />
            </div>
          </div>
          {ticket?.title && (
            <h2 style={{ fontSize: "1.0625rem", margin: 0 }}>
              <InlineText text={ticket.title} onJobshopLink={onJobshopLink} />
            </h2>
          )}
        </div>

        <div className="js-drawer-body">
          {traceQ.isLoading ? (
            <InlineLoading description="Loading ticket trace…" />
          ) : traceQ.isError ? (
            <InlineNotification
              kind="error"
              lowContrast
              title="Could not load ticket"
              subtitle={traceQ.error instanceof Error ? traceQ.error.message : String(traceQ.error)}
              hideCloseButton
            />
          ) : ticket ? (
            <>
              {/* Quick actions */}
              <div className="js-row">
                <Button
                  kind="secondary"
                  size="sm"
                  renderIcon={TagIcon}
                  onClick={() => {
                    setDraftRefs((prev) =>
                      prev.includes(ticket.id) ? prev : [...prev, ticket.id],
                    );
                    setTicketId(null);
                  }}
                >
                  Attach to chat
                </Button>
                {writable && (
                  <Button
                    kind="tertiary"
                    size="sm"
                    renderIcon={Chat}
                    onClick={() => void handleDiscuss()}
                  >
                    Discuss
                  </Button>
                )}
                {sessionHolder && (
                  <Button
                    kind="ghost"
                    size="sm"
                    renderIcon={Terminal}
                    onClick={() => {
                      setTicketId(null);
                      onWatchSession(sessionHolder);
                    }}
                  >
                    Watch session
                  </Button>
                )}
              </div>

              {/* Metadata & External Refs (GitHub / Azure DevOps / Linear) */}
              <Tile>
                <div className="js-stack" style={{ gap: "0.5rem" }}>
                  <div className="js-row">
                    {ticket.project && (
                      <Tag type="cool-gray" size="sm">
                        project: {ticket.project}
                      </Tag>
                    )}
                    {ticket.pool && (
                      <Tag type="blue" size="sm">
                        pool: {ticket.pool}
                      </Tag>
                    )}
                    {ticket.resolution && (
                      <Tag type="teal" size="sm">
                        resolution: {ticket.resolution}
                      </Tag>
                    )}
                    {ticket.labels?.map((lbl) => (
                      <Tag key={lbl} type="gray" size="sm">
                        {lbl}
                      </Tag>
                    ))}
                  </div>

                  {externalRefs.length > 0 && (
                    <div className="js-row">
                      {externalRefs.map((ref) =>
                        ref.url ? (
                          <Button
                            key={`${ref.provider}:${ref.label}`}
                            as="a"
                            href={ref.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            kind="ghost"
                            size="sm"
                            renderIcon={Launch}
                          >
                            {ref.provider}: {ref.label}
                          </Button>
                        ) : (
                          <Tag key={`${ref.provider}:${ref.label}`} type="purple" size="sm">
                            {ref.provider}: {ref.label}
                          </Tag>
                        ),
                      )}
                    </div>
                  )}

                  <div className="js-muted" style={{ fontSize: "0.75rem" }}>
                    Updated {formatRelativeTime(ticket.updated_at) || "—"}
                    {ticket.created_by ? ` · by ${ticket.created_by}` : ""}
                  </div>
                </div>
              </Tile>

              {/* Description */}
              {ticket.body && (
                <div>
                  <h3 className="js-section-heading" style={{ marginBottom: "0.5rem" }}>
                    Description
                  </h3>
                  <Tile>
                    <Markdown content={ticket.body} onJobshopLink={onJobshopLink} />
                  </Tile>
                </div>
              )}

              {/* Run Steps */}
              {steps.length > 0 && (
                <div>
                  <h3 className="js-section-heading" style={{ marginBottom: "0.5rem" }}>
                    Run steps ({steps.length})
                  </h3>
                  <div className="js-stack" style={{ gap: "0.375rem" }}>
                    {steps.map((st) => (
                      <Tile key={st.id} style={{ padding: "0.625rem 0.75rem" }}>
                        <div className="js-row-between">
                          <div className="js-row">
                            <span style={{ fontWeight: 600, fontSize: "0.8125rem" }}>
                              {stepLabel(st)}
                            </span>
                            <Tag
                              size="sm"
                              type={
                                st.status === "closed"
                                  ? "green"
                                  : st.status === "in_progress"
                                    ? "blue"
                                    : "gray"
                              }
                            >
                              {st.status}
                            </Tag>
                          </div>
                          <Button kind="ghost" size="sm" onClick={() => setTicketId(st.id)}>
                            <span className="js-mono">{st.id}</span>
                          </Button>
                        </div>
                      </Tile>
                    ))}
                  </div>
                </div>
              )}

              {/* Comments */}
              {comments.length > 0 && (
                <div>
                  <h3 className="js-section-heading" style={{ marginBottom: "0.5rem" }}>
                    Comments ({comments.length})
                  </h3>
                  <div className="js-stack">
                    {comments.map((c) => (
                      <Tile key={c.id} style={{ padding: "0.75rem" }}>
                        <div className="js-row-between" style={{ marginBottom: "0.375rem" }}>
                          <span style={{ fontWeight: 600, fontSize: "0.8125rem" }}>{c.author}</span>
                          <span className="js-muted" style={{ fontSize: "0.75rem" }}>
                            {formatRelativeTime(c.created_at)}
                          </span>
                        </div>
                        <Markdown content={c.body} onJobshopLink={onJobshopLink} />
                      </Tile>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
