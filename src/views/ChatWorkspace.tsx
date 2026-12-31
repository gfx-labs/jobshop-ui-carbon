import {
  ArrowLeft,
  Branch,
  Checkmark,
  Copy,
  Edit,
  Forum,
  Link as LinkIcon,
  Settings,
  TrashCan,
} from "@carbon/icons-react";
import {
  Button,
  ComposedModal,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  OverflowMenu,
  OverflowMenuItem,
  Select,
  SelectItem,
  Tag,
  TextArea,
  TextInput,
  Toggle,
} from "@carbon/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChatComposer, type ComposerSubmit } from "@/components/ChatComposer";
import { InlineText } from "@/components/InlineText";
import { TranscriptView } from "@/components/TranscriptView";
import { deskKeys, useDeskChats, useDeskRefresh, useDeskWhoami } from "@/hooks/useDeskLive";
import { useSessionFrames } from "@/hooks/useSessionFrames";
import { deskClient, type ChatSession, type RoomBinding } from "@/lib/client";
import { plainInlineText, type JobshopLinkKind } from "@/lib/jobshopLinks";
import { sessionActivity, type PendingMessage, type TranscriptRow } from "@/lib/session";

interface ChatWorkspaceProps {
  sessionId: string;
  watchOnly?: boolean;
  onSelectChat: (chat: ChatSession) => void;
  onJobshopLink: (kind: JobshopLinkKind, id: string) => void;
  onBackHome: () => void;
}

export function ChatWorkspace({
  sessionId,
  watchOnly = false,
  onSelectChat,
  onJobshopLink,
  onBackHome,
}: ChatWorkspaceProps) {
  const queryClient = useQueryClient();
  const { whoami, writable, admin } = useDeskWhoami();
  const { chats } = useDeskChats();
  const refresh = useDeskRefresh();

  const chat = useMemo(() => chats.find((c) => c.id === sessionId) || null, [chats, sessionId]);
  const parentRoom = useMemo(
    () => (chat?.parent_session ? chats.find((c) => c.id === chat.parent_session) || null : null),
    [chats, chat?.parent_session],
  );
  const childThreads = useMemo(
    () => chats.filter((c) => c.parent_session === sessionId && c.state !== "archived"),
    [chats, sessionId],
  );

  const { frames, connection, error: streamError, prepend } = useSessionFrames(sessionId);

  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [actionError, setActionError] = useState("");
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [copied, setCopied] = useState(false);

  // Modals
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState("");

  const [promptOpen, setPromptOpen] = useState(false);
  const [promptValue, setPromptValue] = useState("");

  const [forkRow, setForkRow] = useState<{ seq: number; preview: string } | null>(null);
  const [forkTitle, setForkTitle] = useState("");
  const [forkText, setForkText] = useState("");

  const [bindingsOpen, setBindingsOpen] = useState(false);
  const [bindGateway, setBindGateway] = useState("");
  const [bindChannel, setBindChannel] = useState("");
  const [bindLabel, setBindLabel] = useState("");
  const [bindDirection, setBindDirection] = useState<"bidirectional" | "inbound" | "outbound">(
    "bidirectional",
  );
  const [bindRelayHumans, setBindRelayHumans] = useState(true);

  useEffect(() => {
    setPending([]);
    setActionError("");
  }, [sessionId]);

  const gatewaysQ = useQuery({
    queryKey: deskKeys.gateways,
    queryFn: ({ signal }) => deskClient.listGateways("", signal),
    enabled: bindingsOpen,
  });

  const bindingsQ = useQuery({
    queryKey: deskKeys.bindings(sessionId),
    queryFn: ({ signal }) => deskClient.listRoomBindings({ session: sessionId }, signal),
    enabled: bindingsOpen || !!chat?.room,
  });

  const bindings: RoomBinding[] = bindingsQ.data ?? chat?.bindings ?? [];

  const activity = sessionActivity(frames, chat?.state === "working" ? "working" : "idle");
  const isBusy = activity === "working";
  const isArchived = chat?.state === "archived";
  const isAttention =
    !!chat?.key &&
    (chat.key.startsWith("attention:") ||
      chat.key.startsWith("escalation:") ||
      chat.key.startsWith("escalate:"));

  const earliestSeq = useMemo(() => {
    for (const f of frames) {
      if (f.seq && f.seq > 0) return f.seq;
    }
    return 0;
  }, [frames]);

  const firstSeq = useMemo(() => {
    for (const f of frames) {
      if (f.first && f.first > 0) return f.first;
    }
    return 1;
  }, [frames]);

  const hasOlder = earliestSeq > firstSeq;

  const handleLoadOlder = useCallback(async () => {
    if (!earliestSeq || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await deskClient.sessionEvents(sessionId, earliestSeq, 200);
      prepend(page.events);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingOlder(false);
    }
  }, [earliestSeq, loadingOlder, prepend, sessionId]);

  const handleForkThread = useCallback((row: TranscriptRow, preview: string) => {
    if (!row.seq) return;
    setForkRow({ seq: row.seq, preview });
    setForkTitle("");
    setForkText("");
  }, []);

  async function handleSend(payload: ComposerSubmit) {
    const tempId = `pending-${Date.now()}`;
    setPending((prev) => [
      ...prev,
      {
        id: tempId,
        text: payload.text,
        attachments: payload.attachmentNames,
        state: "sending",
      },
    ]);
    try {
      const res = await deskClient.sendChat({
        session: sessionId,
        key: chat?.key,
        text: payload.text,
        interrupt: payload.interrupt,
        no_reply: payload.noReply,
        reply: payload.reply,
        refs: payload.refs,
        attachments: payload.attachments,
      });
      setPending((prev) =>
        prev.map((m) =>
          m.id === tempId ? { ...m, id: res.message.id || tempId, state: "queued" } : m,
        ),
      );
      void refresh();
    } catch (err) {
      setPending((prev) => prev.filter((m) => m.id !== tempId));
      throw err;
    }
  }

  async function handleStop() {
    setActionError("");
    try {
      await deskClient.cancelChat(sessionId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleToggleReplyMode() {
    if (!chat) return;
    setActionError("");
    const nextMode = chat.reply_mode === "mention" ? "always" : "mention";
    try {
      await deskClient.manageChat({ action: "reply_mode", id: chat.id, reply_mode: nextMode });
      void refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleRename() {
    if (!chat || !renameValue.trim()) return;
    setActionError("");
    try {
      await deskClient.manageChat({ action: "rename", id: chat.id, name: renameValue.trim() });
      setRenameOpen(false);
      void refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleSavePrompt() {
    if (!chat) return;
    setActionError("");
    try {
      await deskClient.manageChat({ action: "prompt", id: chat.id, prompt: promptValue });
      setPromptOpen(false);
      void refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleArchiveOrResolve(action: "archive" | "resolve") {
    if (!chat) return;
    setActionError("");
    try {
      await deskClient.manageChat({ action, id: chat.id });
      void refresh();
      if (action === "archive") onBackHome();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleCreateThread() {
    if (!forkRow || !chat) return;
    setActionError("");
    try {
      const info = await deskClient.manageChat({
        action: "thread",
        parent_session: chat.id,
        root_seq: forkRow.seq,
        root_message: forkRow.preview,
        name: forkTitle.trim() || undefined,
        text: forkText.trim() || undefined,
      });
      setForkRow(null);
      setForkTitle("");
      setForkText("");
      const created: ChatSession = {
        id: info.id,
        key: `thread:${info.id}`,
        pool: chat.pool,
        title: info.display_name || forkTitle.trim() || "Thread",
        alive: info.alive,
        state: info.busy ? "working" : "idle",
        parent_session: chat.id,
        root_seq: forkRow.seq,
        root_message: forkRow.preview,
        updated: new Date().toISOString(),
      };
      void refresh();
      onSelectChat(created);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleAddBinding() {
    if (!bindGateway.trim() || !bindChannel.trim()) return;
    setActionError("");
    try {
      await deskClient.bindRoom({
        session: sessionId,
        gateway: bindGateway.trim(),
        channel: bindChannel.trim(),
        label: bindLabel.trim() || undefined,
        direction: bindDirection,
        relay_humans: bindRelayHumans,
      });
      setBindChannel("");
      setBindLabel("");
      await queryClient.invalidateQueries({ queryKey: deskKeys.bindings(sessionId) });
      void refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleUnbind(b: RoomBinding) {
    setActionError("");
    try {
      await deskClient.unbindRoom({
        gateway: b.gateway,
        channel: b.channel,
        session: b.session,
      });
      await queryClient.invalidateQueries({ queryKey: deskKeys.bindings(sessionId) });
      void refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  const title = chat?.title || (watchOnly ? `Session ${sessionId.slice(0, 12)}` : sessionId);

  return (
    <>
      <div className="js-page-header">
        <div className="js-page-header-left">
          {parentRoom && (
            <Button
              kind="ghost"
              size="sm"
              hasIconOnly
              renderIcon={ArrowLeft}
              iconDescription={`Back to ${parentRoom.title || parentRoom.id}`}
              onClick={() => onSelectChat(parentRoom)}
            />
          )}
          {chat?.room ? <Forum size={18} /> : chat?.parent_session ? <Branch size={18} /> : null}
          <h1 className="js-page-title">
            <InlineText text={title} onJobshopLink={onJobshopLink} />
          </h1>
          {chat?.pool && (
            <Tag type="cool-gray" size="sm">
              {chat.pool}
            </Tag>
          )}
          {isBusy ? (
            <Tag type="green" size="sm">
              working
            </Tag>
          ) : isArchived ? (
            <Tag type="gray" size="sm">
              archived
            </Tag>
          ) : watchOnly ? (
            <Tag type="cyan" size="sm">
              watch
            </Tag>
          ) : null}
          {bindings.length > 0 && (
            <Tag type="purple" size="sm">
              {bindings.length} gateway{bindings.length === 1 ? "" : "s"}
            </Tag>
          )}
        </div>

        <div className="js-page-header-right">
          {chat?.room && admin && (
            <Button kind="ghost" size="sm" onClick={() => void handleToggleReplyMode()}>
              Mode: {chat.reply_mode === "mention" ? "@mention" : "always"}
            </Button>
          )}
          {chat?.room && admin && (
            <Button
              kind="ghost"
              size="sm"
              renderIcon={LinkIcon}
              onClick={() => {
                setBindGateway(gatewaysQ.data?.[0]?.name || "");
                setBindingsOpen(true);
              }}
            >
              Bindings
            </Button>
          )}
          <Button
            kind="ghost"
            size="sm"
            hasIconOnly
            renderIcon={copied ? Checkmark : Copy}
            iconDescription="Copy session ID"
            onClick={() => {
              void navigator.clipboard?.writeText(sessionId);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          />
          {chat && !watchOnly && writable && (
            <OverflowMenu size="sm" flipped aria-label="Chat options">
              <OverflowMenuItem
                itemText="Rename"
                onClick={() => {
                  setRenameValue(chat.title || "");
                  setRenameOpen(true);
                }}
              />
              {chat.room && admin && (
                <OverflowMenuItem
                  itemText="Room prompt"
                  onClick={() => {
                    setPromptValue(chat.prompt || "");
                    setPromptOpen(true);
                  }}
                />
              )}
              {isAttention && (
                <OverflowMenuItem
                  itemText="Resolve escalation"
                  onClick={() => void handleArchiveOrResolve("resolve")}
                />
              )}
              {!isArchived && (
                <OverflowMenuItem
                  hasDivider
                  isDelete
                  itemText="Archive"
                  onClick={() => void handleArchiveOrResolve("archive")}
                />
              )}
            </OverflowMenu>
          )}
        </div>
      </div>

      {/* Child threads strip for rooms */}
      {childThreads.length > 0 && (
        <div
          className="js-row"
          style={{
            padding: "0.375rem 1.5rem",
            borderBottom: "1px solid var(--cds-border-subtle-01)",
            background: "var(--cds-layer-01)",
          }}
        >
          <span className="js-muted" style={{ fontSize: "0.75rem" }}>
            Threads:
          </span>
          {childThreads.map((th) => (
            <Button
              key={th.id}
              kind="ghost"
              size="sm"
              renderIcon={Branch}
              onClick={() => onSelectChat(th)}
            >
              {plainInlineText(th.title) || th.id.slice(0, 8)}
            </Button>
          ))}
        </div>
      )}

      {actionError && (
        <div style={{ padding: "0.5rem 1.5rem 0" }}>
          <InlineNotification
            kind="error"
            lowContrast
            title="Action failed"
            subtitle={actionError}
            onCloseButtonClick={() => setActionError("")}
          />
        </div>
      )}

      <TranscriptView
        frames={frames}
        pending={pending}
        connection={connection}
        error={streamError}
        currentUser={whoami?.user}
        busy={isBusy}
        showControllerTurns={watchOnly}
        hasOlder={hasOlder}
        loadingOlder={loadingOlder}
        childThreads={childThreads}
        canForkThread={!!chat?.room && writable && !isArchived}
        onLoadOlder={handleLoadOlder}
        onForkThread={handleForkThread}
        onSelectThread={onSelectChat}
        onJobshopLink={onJobshopLink}
      />

      {!watchOnly && !isArchived && (
        <ChatComposer
          busy={isBusy}
          disabled={!writable}
          readOnlyMessage={
            !writable ? "Your account has viewer permissions and cannot send messages." : undefined
          }
          replyMode={chat?.room ? chat.reply_mode || "mention" : undefined}
          onSubmit={handleSend}
          onStop={handleStop}
        />
      )}

      {/* Rename modal */}
      <ComposedModal open={renameOpen} onClose={() => setRenameOpen(false)} size="sm">
        <ModalHeader label="Session" title="Rename conversation" />
        <ModalBody hasForm>
          <TextInput
            id="js-rename-input"
            labelText="Title"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
          />
        </ModalBody>
        <ModalFooter>
          <Button kind="secondary" onClick={() => setRenameOpen(false)}>
            Cancel
          </Button>
          <Button
            kind="primary"
            renderIcon={Edit}
            disabled={!renameValue.trim()}
            onClick={() => void handleRename()}
          >
            Save
          </Button>
        </ModalFooter>
      </ComposedModal>

      {/* Room prompt modal */}
      <ComposedModal open={promptOpen} onClose={() => setPromptOpen(false)} size="md">
        <ModalHeader label="Room settings" title="Room system prompt" />
        <ModalBody hasForm>
          <TextArea
            id="js-room-prompt-edit"
            labelText="Additional instructions for agents in this room"
            rows={6}
            value={promptValue}
            onChange={(e) => setPromptValue(e.target.value)}
          />
        </ModalBody>
        <ModalFooter>
          <Button kind="secondary" onClick={() => setPromptOpen(false)}>
            Cancel
          </Button>
          <Button kind="primary" renderIcon={Settings} onClick={() => void handleSavePrompt()}>
            Save prompt
          </Button>
        </ModalFooter>
      </ComposedModal>

      {/* Fork thread modal */}
      <ComposedModal open={!!forkRow} onClose={() => setForkRow(null)} size="sm">
        <ModalHeader label="Room thread" title="Start a thread from message" />
        <ModalBody hasForm>
          <div className="js-stack">
            {forkRow?.preview && (
              <div className="js-tool-card" style={{ padding: "0.5rem 0.75rem" }}>
                <div className="js-muted" style={{ fontSize: "0.75rem" }}>
                  Quoted message (#{forkRow.seq})
                </div>
                <div style={{ fontSize: "0.8125rem", marginTop: "0.25rem" }}>{forkRow.preview}</div>
              </div>
            )}
            <TextInput
              id="js-thread-title"
              labelText="Thread title (optional)"
              placeholder="e.g. investigate flaky step"
              value={forkTitle}
              onChange={(e) => setForkTitle(e.target.value)}
            />
            <TextArea
              id="js-thread-msg"
              labelText="Opening message (optional)"
              rows={3}
              value={forkText}
              onChange={(e) => setForkText(e.target.value)}
            />
          </div>
        </ModalBody>
        <ModalFooter>
          <Button kind="secondary" onClick={() => setForkRow(null)}>
            Cancel
          </Button>
          <Button kind="primary" renderIcon={Branch} onClick={() => void handleCreateThread()}>
            Create thread
          </Button>
        </ModalFooter>
      </ComposedModal>

      {/* Gateway bindings modal */}
      <ComposedModal open={bindingsOpen} onClose={() => setBindingsOpen(false)} size="md">
        <ModalHeader label="External channels" title="Room gateway bindings" />
        <ModalBody hasForm>
          <div className="js-stack">
            {bindings.length === 0 ? (
              <div className="js-muted">No external channels bound to this room yet.</div>
            ) : (
              bindings.map((b) => (
                <div
                  key={`${b.gateway}:${b.channel}`}
                  className="js-tool-card js-row-between"
                  style={{ padding: "0.625rem 0.75rem" }}
                >
                  <div>
                    <div className="js-row">
                      <Tag type="purple" size="sm">
                        {b.gateway}
                      </Tag>
                      <span className="js-mono" style={{ fontSize: "0.8125rem" }}>
                        {b.channel}
                      </span>
                      {b.label && <span className="js-muted">({b.label})</span>}
                    </div>
                    <div className="js-muted" style={{ fontSize: "0.75rem", marginTop: "0.25rem" }}>
                      {b.direction} · relay humans: {b.relay_humans ? "on" : "off"}
                    </div>
                  </div>
                  <Button
                    kind="danger--ghost"
                    size="sm"
                    hasIconOnly
                    renderIcon={TrashCan}
                    iconDescription="Unbind channel"
                    onClick={() => void handleUnbind(b)}
                  />
                </div>
              ))
            )}

            <hr
              style={{
                width: "100%",
                border: 0,
                borderTop: "1px solid var(--cds-border-subtle-01)",
              }}
            />

            <div className="js-two-col" style={{ marginBottom: 0 }}>
              {gatewaysQ.data && gatewaysQ.data.length > 0 ? (
                <Select
                  id="js-bind-gw"
                  labelText="Gateway"
                  value={bindGateway || gatewaysQ.data[0].name}
                  onChange={(e) => setBindGateway(e.target.value)}
                >
                  {gatewaysQ.data.map((g) => (
                    <SelectItem key={g.name} value={g.name} text={`${g.name} (${g.kind})`} />
                  ))}
                </Select>
              ) : (
                <TextInput
                  id="js-bind-gw-input"
                  labelText="Gateway name"
                  placeholder="e.g. matrix-ops"
                  value={bindGateway}
                  onChange={(e) => setBindGateway(e.target.value)}
                />
              )}
              <TextInput
                id="js-bind-channel"
                labelText="External channel / room ID"
                placeholder="e.g. !room:matrix.org or C01234"
                value={bindChannel}
                onChange={(e) => setBindChannel(e.target.value)}
              />
            </div>

            <div className="js-two-col" style={{ marginBottom: 0 }}>
              <TextInput
                id="js-bind-label"
                labelText="Label (optional)"
                placeholder="#ops-channel"
                value={bindLabel}
                onChange={(e) => setBindLabel(e.target.value)}
              />
              <Select
                id="js-bind-dir"
                labelText="Direction"
                value={bindDirection}
                onChange={(e) =>
                  setBindDirection(e.target.value as "bidirectional" | "inbound" | "outbound")
                }
              >
                <SelectItem value="bidirectional" text="Bidirectional" />
                <SelectItem value="inbound" text="Inbound only" />
                <SelectItem value="outbound" text="Outbound only" />
              </Select>
            </div>

            <Toggle
              id="js-bind-relay"
              size="sm"
              labelText="Relay human messages"
              labelA="Off"
              labelB="On"
              toggled={bindRelayHumans}
              onToggle={(checked) => setBindRelayHumans(checked)}
            />
          </div>
        </ModalBody>
        <ModalFooter>
          <Button kind="secondary" onClick={() => setBindingsOpen(false)}>
            Close
          </Button>
          <Button
            kind="primary"
            disabled={!(bindGateway || gatewaysQ.data?.[0]?.name) || !bindChannel.trim()}
            onClick={() => void handleAddBinding()}
          >
            Bind channel
          </Button>
        </ModalFooter>
      </ComposedModal>
    </>
  );
}
