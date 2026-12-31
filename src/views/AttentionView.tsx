import { Chat, Launch, Search as SearchIcon, View, WarningAlt } from "@carbon/icons-react";
import { Button, InlineNotification, Search, Tag, TextInput, Tile } from "@carbon/react";
import { useSetAtom } from "jotai";
import { useMemo, useState } from "react";
import { InlineText } from "@/components/InlineText";
import { Markdown } from "@/components/Markdown";
import { useDeskAttention, useDeskRefresh, useDeskWhoami } from "@/hooks/useDeskLive";
import { cleanAttentionBody, cleanAttentionTitle } from "@/lib/attention";
import { deskClient, type AttentionItem, type ChatSession } from "@/lib/client";
import { plainInlineText, type JobshopLinkKind } from "@/lib/jobshopLinks";
import { formatRelativeTime } from "@/lib/utils";
import { inspectedTicketIdAtom } from "@/state/atoms";

interface AttentionViewProps {
  onOpenAttentionItem: (item: AttentionItem) => Promise<void>;
  onSelectChat: (chat: ChatSession) => void;
  onJobshopLink: (kind: JobshopLinkKind, id: string) => void;
}

export function AttentionView({
  onOpenAttentionItem,
  onSelectChat,
  onJobshopLink,
}: AttentionViewProps) {
  const { attention } = useDeskAttention();
  const { writable } = useDeskWhoami();
  const refresh = useDeskRefresh();
  const setInspectTicket = useSetAtom(inspectedTicketIdAtom);

  const [filter, setFilter] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [answeredKeys, setAnsweredKeys] = useState<Record<string, boolean>>({});
  const [lastAnswered, setLastAnswered] = useState<{
    title: string;
    option: string;
    chat?: ChatSession;
  } | null>(null);
  const [error, setError] = useState("");

  function itemKey(item: AttentionItem): string {
    return `${item.kind}:${item.id || item.title}`;
  }

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return attention.filter((it) => {
      if (answeredKeys[itemKey(it)]) return false;
      if (!q) return true;
      return [it.title, it.why, it.kind, it.id, it.ref, it.repo, it.project, it.summary]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q));
    });
  }, [attention, filter, answeredKeys]);

  async function handleAnswer(
    item: AttentionItem,
    opt: NonNullable<AttentionItem["options"]>[number],
  ) {
    const key = itemKey(item);
    setSubmitting(key);
    setError("");
    try {
      const res = await deskClient.answerAttention({
        kind: item.kind,
        id: item.id,
        // Controller checks expected_title against the selected option's raw title.
        expected_title: opt.title,
        option: opt.id,
        note: notes[key]?.trim() || undefined,
      });
      setAnsweredKeys((prev) => ({ ...prev, [key]: true }));
      setNotes((prev) => {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setLastAnswered({
        title: plainInlineText(cleanAttentionTitle(item.title)),
        option: plainInlineText(opt.title),
        chat: res.session
          ? {
              id: res.session,
              key: res.key,
              pool: res.pool,
              title: item.title,
              alive: true,
              state: "working",
              updated: new Date().toISOString(),
            }
          : undefined,
      });
      void refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <>
      <div className="js-page-header">
        <div className="js-page-header-left">
          <WarningAlt size={18} />
          <h1 className="js-page-title">Needs attention</h1>
          <Tag type={attention.length > 0 ? "warm-gray" : "green"} size="sm">
            {attention.length}
          </Tag>
        </div>
        <div className="js-page-header-right" style={{ width: "18rem" }}>
          <Search
            size="sm"
            labelText="Filter attention items"
            placeholder="Filter escalations & questions…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
      </div>

      <div className="js-page-scroll">
        <div className="js-stack" style={{ maxWidth: "64rem" }}>
          {error && (
            <InlineNotification
              kind="error"
              lowContrast
              title="Could not answer attention item"
              subtitle={error}
              onCloseButtonClick={() => setError("")}
            />
          )}

          {lastAnswered && (
            <div className="js-row-between">
              <div style={{ flex: 1, minWidth: 0 }}>
                <InlineNotification
                  kind="success"
                  lowContrast
                  title={`Answered: ${lastAnswered.option}`}
                  subtitle={lastAnswered.title}
                  onCloseButtonClick={() => setLastAnswered(null)}
                />
              </div>
              {lastAnswered.chat && (
                <Button
                  kind="ghost"
                  size="sm"
                  renderIcon={Chat}
                  onClick={() => onSelectChat(lastAnswered.chat!)}
                >
                  Open chat
                </Button>
              )}
            </div>
          )}

          {filtered.length === 0 ? (
            <Tile>
              <div className="js-row">
                <SearchIcon size={16} />
                <span className="js-muted">
                  {filter
                    ? "No attention items match your search."
                    : "All clear — nothing is waiting for operator input."}
                </span>
              </div>
            </Tile>
          ) : (
            filtered.map((item) => {
              const key = itemKey(item);
              const isBusy = submitting === key;
              const body = cleanAttentionBody(item.context || item.summary || "");
              return (
                <Tile key={key}>
                  <div className="js-stack">
                    <div className="js-row-between">
                      <div className="js-row">
                        <Tag type="warm-gray" size="sm">
                          {item.kind}
                        </Tag>
                        {item.project && (
                          <Tag type="cool-gray" size="sm">
                            {item.project}
                          </Tag>
                        )}
                        {item.repo && (
                          <Tag type="purple" size="sm">
                            {item.repo}
                          </Tag>
                        )}
                        {item.ref && (
                          <span className="js-mono" style={{ fontSize: "0.75rem" }}>
                            {item.ref}
                          </span>
                        )}
                      </div>
                      <span className="js-muted" style={{ fontSize: "0.75rem" }}>
                        {formatRelativeTime(item.since)}
                      </span>
                    </div>

                    <div style={{ fontSize: "1rem", fontWeight: 600 }}>
                      <InlineText
                        text={cleanAttentionTitle(item.title)}
                        onJobshopLink={onJobshopLink}
                      />
                    </div>
                    {item.why && (
                      <div className="js-muted">
                        <InlineText text={item.why} onJobshopLink={onJobshopLink} />
                      </div>
                    )}
                    {body && (
                      <div className="js-attention-body">
                        <Markdown content={body} onJobshopLink={onJobshopLink} />
                      </div>
                    )}

                    {item.options && item.options.length > 0 && (
                      <div className="js-stack" style={{ gap: "0.5rem", marginTop: "0.25rem" }}>
                        <TextInput
                          id={`att-note-${key}`}
                          size="sm"
                          labelText="Optional note"
                          placeholder="Add context for your decision…"
                          disabled={!writable || isBusy}
                          value={notes[key] || ""}
                          onChange={(e) => setNotes((prev) => ({ ...prev, [key]: e.target.value }))}
                        />
                        <div className="js-row">
                          {item.options.map((opt) => (
                            <Button
                              key={opt.id}
                              kind={opt.recommended ? "primary" : "tertiary"}
                              size="sm"
                              disabled={!writable || isBusy}
                              onClick={() => void handleAnswer(item, opt)}
                              title={plainInlineText(opt.description)}
                            >
                              {plainInlineText(opt.title)}
                              {opt.recommended ? " (Recommended)" : ""}
                            </Button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="js-row" style={{ marginTop: "0.25rem" }}>
                      <Button
                        kind="secondary"
                        size="sm"
                        renderIcon={Chat}
                        disabled={!writable || isBusy}
                        onClick={() => void onOpenAttentionItem(item)}
                      >
                        Open escalation chat
                      </Button>
                      {(item.ref || item.id) && (
                        <Button
                          kind="ghost"
                          size="sm"
                          renderIcon={View}
                          onClick={() => setInspectTicket(item.ref || item.id)}
                        >
                          Inspect ticket
                        </Button>
                      )}
                      {item.url && (
                        <Button
                          as="a"
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          kind="ghost"
                          size="sm"
                          renderIcon={Launch}
                        >
                          External link
                        </Button>
                      )}
                    </div>
                  </div>
                </Tile>
              );
            })
          )}
        </div>
      </div>
    </>
  );
}
