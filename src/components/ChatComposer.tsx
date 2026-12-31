import {
  Attachment,
  Close,
  Document,
  Flash,
  SendFilled,
  StopFilledAlt,
  Tag as TagIcon,
} from "@carbon/icons-react";
import {
  Button,
  ComposedModal,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Search,
  Tag,
  Toggle,
} from "@carbon/react";
import { useAtom } from "jotai";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import { useDeskRuns } from "@/hooks/useDeskLive";
import {
  createAttachment,
  encodeAttachments,
  isLargePaste,
  revokeAttachments,
  validateAttachments,
  type ComposerAttachment,
} from "@/lib/attachments";
import type { AttachmentContent } from "@/lib/client";
import { runSummary } from "@/lib/runs";
import { cx, formatBytes } from "@/lib/utils";
import { draftRefsAtom } from "@/state/atoms";

export interface ComposerSubmit {
  text: string;
  attachments: AttachmentContent[];
  attachmentNames: string[];
  refs: string[];
  interrupt: boolean;
  noReply: boolean;
  reply: boolean;
}

interface ChatComposerProps {
  placeholder?: string;
  busy?: boolean;
  disabled?: boolean;
  readOnlyMessage?: string;
  replyMode?: "always" | "mention" | string;
  showRefs?: boolean;
  onSubmit: (payload: ComposerSubmit) => Promise<void> | void;
  onStop?: () => Promise<void> | void;
}

function RefPickerModal({
  draftRefs,
  onToggleRef,
  onClose,
}: {
  draftRefs: string[];
  onToggleRef: (id: string) => void;
  onClose: () => void;
}) {
  const { runs } = useDeskRuns();
  const [refSearch, setRefSearch] = useState("");

  const filteredRuns = useMemo(() => {
    const q = refSearch.trim().toLowerCase();
    return runs
      .map((r) => runSummary(r))
      .filter((r) => {
        if (!q) return true;
        return [r.id, r.title, r.project, r.workflow, ...r.externalRefs.map((e) => e.label)]
          .filter(Boolean)
          .some((v) => v.toLowerCase().includes(q));
      });
  }, [runs, refSearch]);

  return (
    <ComposedModal open onClose={onClose} size="sm">
      <ModalHeader label="Context references" title="Attach runs or tickets to message" />
      <ModalBody>
        <div className="js-stack">
          <Search
            size="sm"
            labelText="Filter active runs"
            placeholder="Search by run ID, title, project, PR…"
            value={refSearch}
            onChange={(e) => setRefSearch(e.target.value)}
          />
          {filteredRuns.length === 0 ? (
            <div className="js-muted">No matching active runs.</div>
          ) : (
            <div
              className="js-stack"
              style={{ gap: "0.375rem", maxHeight: "18rem", overflowY: "auto" }}
            >
              {filteredRuns.slice(0, 25).map((run) => {
                const selected = draftRefs.includes(run.id);
                return (
                  <button
                    key={run.id}
                    type="button"
                    className={cx("js-sidenav-item", selected && "js-sidenav-item--active")}
                    onClick={() => onToggleRef(run.id)}
                  >
                    <span className="js-mono" style={{ fontSize: "0.75rem" }}>
                      {run.id}
                    </span>
                    <span className="js-sidenav-item-label">{run.title}</span>
                    {selected && <Close size={14} />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </ModalBody>
      <ModalFooter>
        <Button kind="primary" onClick={onClose}>
          Done
        </Button>
      </ModalFooter>
    </ComposedModal>
  );
}

export function ChatComposer({
  placeholder = "Message Jobshop…",
  busy = false,
  disabled = false,
  readOnlyMessage,
  replyMode,
  showRefs = true,
  onSubmit,
  onStop,
}: ChatComposerProps) {
  const [draftRefs, setDraftRefs] = useAtom(draftRefsAtom);

  const [text, setText] = useState("");
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [askAgent, setAskAgent] = useState(false);
  const [noteOnly, setNoteOnly] = useState(false);
  const [refPickerOpen, setRefPickerOpen] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const attachmentsRef = useRef<ComposerAttachment[]>([]);
  attachmentsRef.current = attachments;

  useEffect(() => {
    return () => revokeAttachments(attachmentsRef.current);
  }, []);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 192)}px`;
  }, [text]);

  async function addFiles(files: File[]) {
    if (files.length === 0) return;
    setError("");
    try {
      await validateAttachments(attachments, files);
      setAttachments((prev) => [...prev, ...files.map(createAttachment)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  function removeAttachment(id: string) {
    setAttachments((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target) revokeAttachments([target]);
      return prev.filter((a) => a.id !== id);
    });
  }

  function toggleRef(id: string) {
    setDraftRefs((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function handlePaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const files = Array.from(e.clipboardData.files || []);
    if (files.length > 0) {
      e.preventDefault();
      void addFiles(files);
      return;
    }
    const pasted = e.clipboardData.getData("text/plain");
    if (pasted && isLargePaste(pasted)) {
      e.preventDefault();
      const file = new File([pasted], `pasted-${Date.now()}.txt`, { type: "text/plain" });
      void addFiles([file]);
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) void addFiles(files);
  }

  async function submit(interrupt = false) {
    const trimmed = text.trim();
    if ((!trimmed && attachments.length === 0) || disabled || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const encoded = await encodeAttachments(attachments);
      const attachmentNames = attachments.map((a) => a.file.name);
      const refs = showRefs ? [...draftRefs] : [];
      await onSubmit({
        text: trimmed,
        attachments: encoded,
        attachmentNames,
        refs,
        interrupt,
        noReply: replyMode === "always" ? noteOnly : false,
        reply: replyMode === "mention" ? askAgent : false,
      });
      setText("");
      revokeAttachments(attachments);
      setAttachments([]);
      if (showRefs && refs.length > 0) setDraftRefs([]);
      if (replyMode === "mention") setAskAgent(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit(false);
    }
  }

  const canSend = !disabled && !submitting && (text.trim().length > 0 || attachments.length > 0);

  return (
    <div className="js-composer-bar">
      <div className="js-composer-inner">
        {readOnlyMessage && (
          <InlineNotification
            kind="info"
            lowContrast
            title="Read-only access"
            subtitle={readOnlyMessage}
            hideCloseButton
          />
        )}

        {error && (
          <InlineNotification
            kind="error"
            lowContrast
            title="Message error"
            subtitle={error}
            onCloseButtonClick={() => setError("")}
          />
        )}

        {/* Attached refs & files */}
        {(attachments.length > 0 || (showRefs && draftRefs.length > 0)) && (
          <div className="js-row">
            {showRefs &&
              draftRefs.map((ref) => (
                <Tag
                  key={ref}
                  type="blue"
                  size="sm"
                  filter
                  onClose={() => toggleRef(ref)}
                  title={`Attached context: ${ref}`}
                >
                  <span className="js-mono">{ref}</span>
                </Tag>
              ))}
            {attachments.map((att) => (
              <Tag
                key={att.id}
                type="cool-gray"
                size="sm"
                filter
                onClose={() => removeAttachment(att.id)}
              >
                <span className="js-row" style={{ gap: "0.25rem" }}>
                  <Document size={12} />
                  <span>
                    {att.file.name} ({formatBytes(att.file.size)})
                  </span>
                </span>
              </Tag>
            ))}
          </div>
        )}

        <div
          className={cx("js-composer-box", dragging && "js-composer-box--drag")}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
        >
          <textarea
            ref={textareaRef}
            className="js-composer-textarea"
            rows={2}
            disabled={disabled || submitting}
            placeholder={
              replyMode === "mention"
                ? askAgent
                  ? "Ask the agent in this room…"
                  : "Post a note to the room (or toggle Ask agent / use @agent)…"
                : placeholder
            }
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
          />

          <div className="js-composer-toolbar">
            <div className="js-row">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                hidden
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  e.target.value = "";
                  void addFiles(files);
                }}
              />
              <Button
                kind="ghost"
                size="sm"
                hasIconOnly
                renderIcon={Attachment}
                iconDescription="Attach files or images"
                disabled={disabled}
                onClick={() => fileInputRef.current?.click()}
              />
              {showRefs && (
                <Button
                  kind="ghost"
                  size="sm"
                  renderIcon={TagIcon}
                  disabled={disabled}
                  onClick={() => setRefPickerOpen(true)}
                >
                  Context{draftRefs.length > 0 ? ` (${draftRefs.length})` : ""}
                </Button>
              )}
              {replyMode === "mention" && (
                <Toggle
                  id="js-ask-agent-toggle"
                  size="sm"
                  labelA="Note"
                  labelB="Ask agent"
                  toggled={askAgent}
                  disabled={disabled}
                  onToggle={(checked) => setAskAgent(checked)}
                />
              )}
              {replyMode === "always" && (
                <Toggle
                  id="js-note-only-toggle"
                  size="sm"
                  labelA="Reply"
                  labelB="Note only"
                  toggled={noteOnly}
                  disabled={disabled}
                  onToggle={(checked) => setNoteOnly(checked)}
                />
              )}
            </div>

            <div className="js-row">
              {busy && onStop && (
                <Button
                  kind="danger--ghost"
                  size="sm"
                  renderIcon={StopFilledAlt}
                  disabled={disabled}
                  onClick={() => void onStop()}
                >
                  Stop
                </Button>
              )}
              {busy && canSend && (
                <Button
                  kind="tertiary"
                  size="sm"
                  renderIcon={Flash}
                  disabled={!canSend}
                  onClick={() => void submit(true)}
                >
                  Interrupt
                </Button>
              )}
              <Button
                kind="primary"
                size="sm"
                renderIcon={SendFilled}
                disabled={!canSend}
                onClick={() => void submit(false)}
              >
                {submitting ? "Sending…" : busy ? "Queue" : "Send"}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Run / Ticket context picker modal — only mounts & subscribes to runs when open */}
      {refPickerOpen && (
        <RefPickerModal
          draftRefs={draftRefs}
          onToggleRef={toggleRef}
          onClose={() => setRefPickerOpen(false)}
        />
      )}
    </div>
  );
}
