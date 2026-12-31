import {
  ArrowDown,
  Bot,
  Branch,
  CheckmarkFilled,
  ChevronDown,
  ChevronRight,
  Code,
  ErrorFilled,
  InProgress,
  Terminal,
  UpToTop,
} from "@carbon/icons-react";
import { Button, InlineLoading, InlineNotification, Tag } from "@carbon/react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { InlineText } from "@/components/InlineText";
import { Markdown } from "@/components/Markdown";
import type { ChatSession, SessionEvent, StreamState } from "@/lib/client";
import type { JobshopLinkKind } from "@/lib/jobshopLinks";
import {
  buildTranscriptRows,
  rawExtra,
  roleOf,
  senderOf,
  turnLabel,
  turnPhase,
  type PendingMessage,
  type TranscriptRow,
} from "@/lib/session";
import { cx, formatTime } from "@/lib/utils";

const EMPTY_THREADS: ChatSession[] = [];

interface TranscriptViewProps {
  frames: SessionEvent[];
  pending?: PendingMessage[];
  connection: StreamState;
  error?: string;
  currentUser?: string;
  busy?: boolean;
  showControllerTurns?: boolean;
  hasOlder?: boolean;
  loadingOlder?: boolean;
  childThreads?: ChatSession[];
  canForkThread?: boolean;
  onLoadOlder?: () => void;
  onForkThread?: (row: TranscriptRow, textPreview: string) => void;
  onSelectThread?: (thread: ChatSession) => void;
  onJobshopLink?: (kind: JobshopLinkKind, id: string) => void;
}

const ToolCallCard = memo(function ToolCallCard({ row }: { row: TranscriptRow }) {
  const [open, setOpen] = useState(false);
  const tool = row.tool;
  if (!tool) return null;

  const done = tool.status === "completed";
  const failed = tool.status === "failed" || tool.status === "cancelled";

  return (
    <div className="js-tool-card">
      <button
        type="button"
        className="js-tool-header"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        <Terminal size={14} />
        <span style={{ fontWeight: 600 }}>{tool.intent || tool.title || "Tool call"}</span>
        {tool.target && (
          <span className="js-mono js-muted" style={{ fontSize: "0.75rem" }}>
            {tool.target}
          </span>
        )}
        <span
          style={{
            marginLeft: "auto",
            display: "inline-flex",
            alignItems: "center",
            gap: "0.25rem",
          }}
        >
          {done ? (
            <CheckmarkFilled size={14} style={{ color: "var(--cds-support-success)" }} />
          ) : failed ? (
            <ErrorFilled size={14} style={{ color: "var(--cds-support-error)" }} />
          ) : (
            <InProgress size={14} style={{ color: "var(--cds-support-info)" }} />
          )}
          <span className="js-muted" style={{ fontSize: "0.6875rem" }}>
            {tool.status}
          </span>
        </span>
      </button>

      {open && (
        <div className="js-tool-detail">
          {tool.input && (
            <div>
              <div className="js-muted" style={{ fontSize: "0.6875rem", marginBottom: "0.25rem" }}>
                INPUT
              </div>
              <pre className="js-code-block">{tool.input}</pre>
            </div>
          )}
          {tool.output && (
            <div>
              <div className="js-muted" style={{ fontSize: "0.6875rem", marginBottom: "0.25rem" }}>
                OUTPUT
              </div>
              <pre className="js-code-block">{tool.output}</pre>
            </div>
          )}
          {row.images && row.images.length > 0 && (
            <div className="js-row">
              {row.images.map((img, i) => (
                <img
                  key={i}
                  src={`data:${img.mime_type};base64,${img.data}`}
                  alt="Tool output"
                  style={{
                    maxWidth: "100%",
                    maxHeight: "20rem",
                    border: "1px solid var(--cds-border-subtle-01)",
                  }}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
});

const ReasoningDisclosure = memo(function ReasoningDisclosure({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="js-tool-card">
      <button
        type="button"
        className="js-tool-header"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        <span className="js-muted">Reasoning ({text.length} chars)</span>
      </button>
      {open && (
        <div className="js-tool-detail">
          <pre className="js-code-block">{text}</pre>
        </div>
      )}
    </div>
  );
});

const PromptDebugDisclosure = memo(function PromptDebugDisclosure({
  context,
  rawPrompt,
}: {
  context?: string;
  rawPrompt?: string;
}) {
  const [open, setOpen] = useState(false);
  const extra = useMemo(
    () => (rawPrompt ? rawExtra(rawPrompt, context) : ""),
    [rawPrompt, context],
  );
  if (!context && !extra) return null;

  return (
    <div style={{ marginTop: "0.25rem" }}>
      <button
        type="button"
        className="js-tool-header"
        style={{ padding: "0.25rem 0.5rem", width: "auto" }}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <Code size={12} />
        <span className="js-muted" style={{ fontSize: "0.75rem" }}>
          Prompt context
        </span>
      </button>
      {open && (
        <div className="js-stack" style={{ marginTop: "0.375rem" }}>
          {context && <pre className="js-code-block">{context}</pre>}
          {extra && <pre className="js-code-block">{extra}</pre>}
        </div>
      )}
    </div>
  );
});

interface TranscriptRowItemProps {
  row: TranscriptRow;
  linkedThreads: ChatSession[];
  currentUser?: string;
  showControllerTurns: boolean;
  canForkThread: boolean;
  onForkThread?: (row: TranscriptRow, textPreview: string) => void;
  onSelectThread?: (thread: ChatSession) => void;
  onJobshopLink?: (kind: JobshopLinkKind, id: string) => void;
}

function areTranscriptRowPropsEqual(
  prev: TranscriptRowItemProps,
  next: TranscriptRowItemProps,
): boolean {
  if (
    prev.currentUser !== next.currentUser ||
    prev.showControllerTurns !== next.showControllerTurns ||
    prev.canForkThread !== next.canForkThread ||
    prev.linkedThreads !== next.linkedThreads ||
    prev.onForkThread !== next.onForkThread ||
    prev.onSelectThread !== next.onSelectThread ||
    prev.onJobshopLink !== next.onJobshopLink
  ) {
    return false;
  }
  const a = prev.row;
  const b = next.row;
  if (a === b) return true;
  return (
    a.key === b.key &&
    a.type === b.type &&
    a.text === b.text &&
    a.error === b.error &&
    a.time === b.time &&
    a.context === b.context &&
    a.raw_prompt === b.raw_prompt &&
    a.tool?.id === b.tool?.id &&
    a.tool?.status === b.tool?.status &&
    a.tool?.output === b.tool?.output &&
    a.tool?.input === b.tool?.input &&
    a.tool?.title === b.tool?.title &&
    a.tool?.intent === b.tool?.intent &&
    a.tool?.target === b.tool?.target &&
    a.images?.length === b.images?.length &&
    a.messages?.length === b.messages?.length &&
    a.pending?.state === b.pending?.state &&
    a.pending?.text === b.pending?.text
  );
}

const TranscriptRowItem = memo(function TranscriptRowItem({
  row,
  linkedThreads,
  currentUser,
  showControllerTurns,
  canForkThread,
  onForkThread,
  onSelectThread,
  onJobshopLink,
}: TranscriptRowItemProps) {
  const role = roleOf(row);

  if (row.error) {
    return (
      <InlineNotification
        kind="error"
        lowContrast
        title="Session error"
        subtitle={row.error}
        hideCloseButton
      />
    );
  }

  if (row.pending) {
    return (
      <div className="js-msg-human-wrap js-msg-human-wrap--self">
        <div className="js-msg-bubble js-msg-bubble--self" style={{ opacity: 0.85 }}>
          <div style={{ whiteSpace: "pre-wrap" }}>{row.pending.text}</div>
          {row.pending.attachments.length > 0 && (
            <div className="js-row" style={{ marginTop: "0.375rem" }}>
              {row.pending.attachments.map((name, i) => (
                <Tag key={i} type="cool-gray" size="sm">
                  {name}
                </Tag>
              ))}
            </div>
          )}
          <div className="js-muted" style={{ fontSize: "0.6875rem", marginTop: "0.25rem" }}>
            {row.pending.state === "sending" ? "Sending…" : "Queued"}
          </div>
        </div>
      </div>
    );
  }

  if (role === "human") {
    const msgs = row.messages || [];
    const isNote = row.type === "note";
    return (
      <div className="js-stack" style={{ gap: "0.375rem" }}>
        {msgs.map((m) => {
          const who = m.origin?.author || senderOf(m.from, currentUser);
          const isSelf = who === "You" && !m.origin;
          return (
            <div
              key={m.id}
              className={cx(
                "js-msg-human-wrap",
                isSelf ? "js-msg-human-wrap--self" : "js-msg-human-wrap--other",
              )}
            >
              <div
                className={cx(
                  "js-msg-bubble",
                  isSelf && "js-msg-bubble--self",
                  (isNote || m.passive) && "js-msg-bubble--note",
                )}
              >
                <div className="js-row-between" style={{ marginBottom: "0.25rem" }}>
                  <div className="js-row" style={{ gap: "0.375rem" }}>
                    <span style={{ fontSize: "0.75rem", fontWeight: 600 }}>{who}</span>
                    {m.origin && (
                      <Tag type="purple" size="sm">
                        {m.origin.gateway}
                      </Tag>
                    )}
                    {(isNote || m.passive) && (
                      <Tag type="gray" size="sm">
                        note
                      </Tag>
                    )}
                  </div>
                  <span className="js-muted" style={{ fontSize: "0.6875rem" }}>
                    {formatTime(row.time)}
                  </span>
                </div>
                <div style={{ whiteSpace: "pre-wrap" }}>
                  <InlineText text={m.text} onJobshopLink={onJobshopLink} />
                </div>
                {(canForkThread || linkedThreads.length > 0) && (
                  <div className="js-row" style={{ marginTop: "0.5rem" }}>
                    {linkedThreads.map((th) => (
                      <Button
                        key={th.id}
                        kind="ghost"
                        size="sm"
                        renderIcon={Branch}
                        onClick={() => onSelectThread?.(th)}
                      >
                        {th.title || th.id.slice(0, 8)}
                      </Button>
                    ))}
                    {canForkThread && row.seq && onForkThread && (
                      <Button
                        kind="ghost"
                        size="sm"
                        renderIcon={Branch}
                        onClick={() => onForkThread(row, m.text.slice(0, 140))}
                      >
                        Thread
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {showControllerTurns && (
          <PromptDebugDisclosure context={row.context} rawPrompt={row.raw_prompt} />
        )}
      </div>
    );
  }

  if (role === "controller") {
    if (!showControllerTurns) return null;
    return (
      <div className="js-tool-card" style={{ padding: "0.5rem 0.75rem" }}>
        <div className="js-row-between">
          <span className="js-muted" style={{ fontSize: "0.75rem" }}>
            Controller turn started
          </span>
          <span className="js-muted" style={{ fontSize: "0.6875rem" }}>
            {formatTime(row.time)}
          </span>
        </div>
        {showControllerTurns && (
          <PromptDebugDisclosure context={row.context} rawPrompt={row.raw_prompt} />
        )}
      </div>
    );
  }

  if (row.type === "tool") {
    return <ToolCallCard row={row} />;
  }

  if (row.type === "reasoning" && row.text) {
    return <ReasoningDisclosure text={row.text} />;
  }

  if (row.type === "image" && row.images?.length) {
    return (
      <div className="js-msg-agent">
        <div className="js-msg-avatar">
          <Bot size={16} />
        </div>
        <div className="js-msg-agent-body">
          {row.images.map((img, i) => (
            <img
              key={i}
              src={`data:${img.mime_type};base64,${img.data}`}
              alt="Agent image"
              style={{
                maxWidth: "100%",
                maxHeight: "24rem",
                border: "1px solid var(--cds-border-subtle-01)",
              }}
            />
          ))}
        </div>
      </div>
    );
  }

  if (row.type === "text" && row.text) {
    return (
      <div className="js-msg-agent">
        <div className="js-msg-avatar">
          <Bot size={16} />
        </div>
        <div className="js-msg-agent-body">
          <Markdown content={row.text} onJobshopLink={onJobshopLink} />
          {(canForkThread || linkedThreads.length > 0) && (
            <div className="js-row" style={{ marginTop: "0.25rem" }}>
              {linkedThreads.map((th) => (
                <Button
                  key={th.id}
                  kind="ghost"
                  size="sm"
                  renderIcon={Branch}
                  onClick={() => onSelectThread?.(th)}
                >
                  {th.title || th.id.slice(0, 8)}
                </Button>
              ))}
              {canForkThread && row.seq && onForkThread && (
                <Button
                  kind="ghost"
                  size="sm"
                  renderIcon={Branch}
                  onClick={() => onForkThread(row, (row.text || "").slice(0, 140))}
                >
                  Fork thread
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  return null;
}, areTranscriptRowPropsEqual);

export function TranscriptView({
  frames,
  pending = [],
  connection,
  error,
  currentUser,
  busy = false,
  showControllerTurns = false,
  hasOlder = false,
  loadingOlder = false,
  childThreads = [],
  canForkThread = false,
  onLoadOlder,
  onForkThread,
  onSelectThread,
  onJobshopLink,
}: TranscriptViewProps) {
  const rowKeysRef = useRef(new Map<number, string>());
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pinnedBottom, setPinnedBottom] = useState(true);

  const rows = useMemo(
    () => buildTranscriptRows(frames, pending, rowKeysRef.current),
    [frames, pending],
  );

  const threadsBySeq = useMemo(() => {
    const map = new Map<number, ChatSession[]>();
    for (const t of childThreads) {
      if (!t.root_seq) continue;
      const list = map.get(t.root_seq) || [];
      list.push(t);
      map.set(t.root_seq, list);
    }
    return map;
  }, [childThreads]);

  const phase = useMemo(() => turnPhase(frames, busy), [frames, busy]);

  useEffect(() => {
    if (!pinnedBottom) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [rows.length, phase?.kind, pinnedBottom]);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    setPinnedBottom(dist < 64);
  }

  function scrollToBottom() {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
    setPinnedBottom(true);
  }

  return (
    <div className="js-transcript-wrap">
      <div ref={scrollRef} className="js-transcript-scroll" onScroll={handleScroll}>
        <div className="js-transcript-inner">
          {hasOlder && onLoadOlder && (
            <div style={{ display: "flex", justifyContent: "center", marginBottom: "0.5rem" }}>
              <Button
                kind="ghost"
                size="sm"
                renderIcon={UpToTop}
                disabled={loadingOlder}
                onClick={onLoadOlder}
              >
                {loadingOlder ? "Loading earlier messages…" : "Load earlier messages"}
              </Button>
            </div>
          )}

          {error && (
            <InlineNotification
              kind="error"
              lowContrast
              title="Stream error"
              subtitle={error}
              hideCloseButton
            />
          )}

          {rows.length === 0 && connection === "connecting" && (
            <InlineLoading description="Connecting to session stream…" />
          )}

          {rows.length === 0 && connection === "connected" && !busy && (
            <div className="js-muted" style={{ textAlign: "center", padding: "3rem 1rem" }}>
              No messages in this session yet. Send a message below to begin.
            </div>
          )}

          {rows.map((row) => (
            <TranscriptRowItem
              key={row.key}
              row={row}
              linkedThreads={(row.seq ? threadsBySeq.get(row.seq) : undefined) || EMPTY_THREADS}
              currentUser={currentUser}
              showControllerTurns={showControllerTurns}
              canForkThread={canForkThread}
              onForkThread={onForkThread}
              onSelectThread={onSelectThread}
              onJobshopLink={onJobshopLink}
            />
          ))}

          {phase && (
            <div style={{ padding: "0.25rem 0" }}>
              <InlineLoading description={turnLabel(phase)} />
            </div>
          )}
        </div>
      </div>

      {!pinnedBottom && (
        <div className="js-jump-bottom">
          <Button kind="secondary" size="sm" renderIcon={ArrowDown} onClick={scrollToBottom}>
            Jump to latest
          </Button>
        </div>
      )}
    </div>
  );
}
