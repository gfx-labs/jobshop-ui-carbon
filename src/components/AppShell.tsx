import {
  Add,
  Archive,
  Branch,
  Chat,
  ChevronDown,
  ChevronRight,
  ConnectionSignal,
  Dashboard,
  DataBase,
  FlowData,
  Forum,
  Light,
  Menu,
  Moon,
  Notification,
  Settings,
  Sun,
  WarningAlt,
} from "@carbon/icons-react";
import {
  Button,
  ComposedModal,
  Header,
  HeaderGlobalAction,
  HeaderGlobalBar,
  HeaderMenuButton,
  HeaderName,
  HeaderNavigation,
  HeaderMenuItem,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Search,
  Select,
  SelectItem,
  Tag,
  TextArea,
  TextInput,
} from "@carbon/react";
import { useAtom } from "jotai";
import { useMemo, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { useDeskLive } from "@/hooks/useDeskLive";
import { deskClient, type AttentionItem, type ChatSession } from "@/lib/client";
import { plainInlineText } from "@/lib/jobshopLinks";
import { cx } from "@/lib/utils";
import { carbonThemeAtom, createRoomOpenAtom, sideNavExpandedAtom } from "@/state/atoms";

function isAttentionChat(chat: ChatSession): boolean {
  const key = chat.key || "";
  return (
    key.startsWith("attention:") || key.startsWith("escalation:") || key.startsWith("escalate:")
  );
}

function chatLabel(chat: ChatSession): string {
  const raw =
    chat.title?.trim() ||
    chat.key?.replace(/^(attention|escalation|escalate|room|thread):/, "") ||
    chat.id.slice(0, 10);
  return plainInlineText(raw) || raw;
}

interface AppShellProps {
  activeChatId: string | null;
  onSelectChat: (chat: ChatSession) => void;
  onOpenAttentionItem: (item: AttentionItem) => Promise<void>;
  children: ReactNode;
}

export function AppShell({
  activeChatId,
  onSelectChat,
  onOpenAttentionItem,
  children,
}: AppShellProps) {
  const [location, setLocation] = useLocation();
  const [theme, setTheme] = useAtom(carbonThemeAtom);
  const [sideNavExpanded, setSideNavExpanded] = useAtom(sideNavExpandedAtom);
  const [createRoomOpen, setCreateRoomOpen] = useAtom(createRoomOpenAtom);

  const {
    whoami,
    admin,
    projectLimited,
    chatPool,
    chatPools,
    chats,
    attention,
    runs,
    connection,
    refresh,
  } = useDeskLive();

  const [filter, setFilter] = useState("");
  const [archivedOpen, setArchivedOpen] = useState(false);

  const [roomName, setRoomName] = useState("");
  const [roomPool, setRoomPool] = useState("");
  const [roomMode, setRoomMode] = useState<"always" | "mention">("mention");
  const [roomPrompt, setRoomPrompt] = useState("");
  const [roomError, setRoomError] = useState("");
  const [creatingRoom, setCreatingRoom] = useState(false);

  const grouped = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const matches = (c: ChatSession) =>
      !q ||
      [c.title, c.key, c.id, c.pool].filter(Boolean).some((v) => v!.toLowerCase().includes(q));

    const threadsByParent = new Map<string, ChatSession[]>();
    const openRoomIds = new Set<string>();
    for (const c of chats) {
      if (c.state !== "archived" && c.room) openRoomIds.add(c.id);
    }
    for (const c of chats) {
      if (c.state === "archived" || !c.parent_session) continue;
      const list = threadsByParent.get(c.parent_session) || [];
      list.push(c);
      threadsByParent.set(c.parent_session, list);
    }

    const rooms: ChatSession[] = [];
    const working: ChatSession[] = [];
    const regular: ChatSession[] = [];
    const escalated: ChatSession[] = [];
    const archived: ChatSession[] = [];

    for (const c of chats) {
      if (c.state === "archived") {
        if (matches(c)) archived.push(c);
        continue;
      }
      if (c.room) {
        const childThreads = threadsByParent.get(c.id) || [];
        if (matches(c) || childThreads.some(matches)) rooms.push(c);
        continue;
      }
      if (c.parent_session && openRoomIds.has(c.parent_session)) {
        continue;
      }
      if (!matches(c)) continue;
      if (c.state === "working") working.push(c);
      else if (isAttentionChat(c)) escalated.push(c);
      else regular.push(c);
    }

    return { rooms, threadsByParent, working, regular, escalated, archived };
  }, [chats, filter]);

  async function handleCreateRoom() {
    if (!roomName.trim()) return;
    setCreatingRoom(true);
    setRoomError("");
    try {
      const targetPool = (roomPool || chatPool || chatPools[0] || "").trim();
      const info = await deskClient.manageChat({
        action: "room",
        name: roomName.trim(),
        pool: targetPool || undefined,
        reply_mode: roomMode,
        prompt: roomPrompt.trim() || undefined,
      });
      const fields = info.ticket?.fields as
        | { key?: string; reply_mode?: string; prompt?: string }
        | undefined;
      const created: ChatSession = {
        id: info.id,
        key: fields?.key || `room:${info.id}`,
        pool: info.ticket?.pool || targetPool || chatPool,
        title: info.display_name || roomName.trim(),
        alive: info.alive,
        state: info.busy ? "working" : "suspended",
        named: true,
        room: true,
        reply_mode: fields?.reply_mode || roomMode,
        prompt: fields?.prompt || roomPrompt.trim() || undefined,
        updated: info.ticket?.updated_at || new Date().toISOString(),
      };
      setCreateRoomOpen(false);
      setRoomName("");
      setRoomPool("");
      setRoomPrompt("");
      onSelectChat(created);
      void refresh();
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : String(err));
    } finally {
      setCreatingRoom(false);
    }
  }

  const dotClass =
    connection === "connected"
      ? "js-status-dot--ok"
      : connection === "error"
        ? "js-status-dot--err"
        : "js-status-dot--warn";

  const isNav = (prefix: string) =>
    prefix === "/" ? location === "/" : location === prefix || location.startsWith(`${prefix}/`);

  return (
    <>
      <Header aria-label="Jobshop Desk">
        <HeaderMenuButton
          aria-label={sideNavExpanded ? "Hide navigation" : "Show navigation"}
          isActive={sideNavExpanded}
          onClick={() => setSideNavExpanded((v) => !v)}
        />
        <HeaderName
          href="#/"
          prefix="GFX"
          onClick={(e) => {
            e.preventDefault();
            setLocation("/");
          }}
        >
          Jobshop Desk
        </HeaderName>
        <HeaderNavigation aria-label="Primary navigation">
          <HeaderMenuItem isActive={isNav("/")} onClick={() => setLocation("/")}>
            Overview
          </HeaderMenuItem>
          <HeaderMenuItem isActive={isNav("/attention")} onClick={() => setLocation("/attention")}>
            Attention {attention.length > 0 ? `(${attention.length})` : ""}
          </HeaderMenuItem>
          <HeaderMenuItem isActive={isNav("/work")} onClick={() => setLocation("/work")}>
            Work {runs.length > 0 ? `(${runs.length})` : ""}
          </HeaderMenuItem>
          <HeaderMenuItem isActive={isNav("/system")} onClick={() => setLocation("/system")}>
            System
          </HeaderMenuItem>
          <HeaderMenuItem isActive={isNav("/gateways")} onClick={() => setLocation("/gateways")}>
            Gateways
          </HeaderMenuItem>
          <HeaderMenuItem
            isActive={isNav("/improvements")}
            onClick={() => setLocation("/improvements")}
          >
            Learnings
          </HeaderMenuItem>
        </HeaderNavigation>
        <HeaderGlobalBar>
          <HeaderGlobalAction
            aria-label={connection === "connected" ? "Live stream connected" : "Live stream status"}
            tooltipAlignment="end"
            onClick={() => void refresh()}
          >
            <ConnectionSignal size={20} />
          </HeaderGlobalAction>
          <HeaderGlobalAction
            aria-label={
              theme === "g100" ? "Switch to light theme (g10)" : "Switch to dark theme (g100)"
            }
            tooltipAlignment="end"
            onClick={() => setTheme(theme === "g100" ? "g10" : "g100")}
          >
            {theme === "g100" ? <Sun size={20} /> : <Moon size={20} />}
          </HeaderGlobalAction>
          {admin && (
            <HeaderGlobalAction
              aria-label="New room"
              tooltipAlignment="end"
              onClick={() => {
                setRoomError("");
                setCreateRoomOpen(true);
              }}
            >
              <Add size={20} />
            </HeaderGlobalAction>
          )}
        </HeaderGlobalBar>
      </Header>

      <div className="js-shell-body">
        <aside
          aria-label="Workspace navigation"
          className={cx("js-sidenav", !sideNavExpanded && "js-sidenav--hidden")}
        >
          <div
            style={{ padding: "0.75rem", borderBottom: "1px solid var(--cds-border-subtle-01)" }}
          >
            <Search
              size="sm"
              labelText="Filter rooms and chats"
              placeholder="Filter rooms & chats…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>

          <div className="js-sidenav-scroll">
            {/* Compact views */}
            <div className="js-sidenav-section">
              <span>Views</span>
              <span className={cx("js-status-dot", dotClass)} title={`Stream: ${connection}`} />
            </div>
            <button
              type="button"
              className={cx("js-sidenav-item", isNav("/") && "js-sidenav-item--active")}
              onClick={() => setLocation("/")}
            >
              <Dashboard size={16} />
              <span className="js-sidenav-item-label">Overview</span>
            </button>
            <button
              type="button"
              className={cx("js-sidenav-item", isNav("/attention") && "js-sidenav-item--active")}
              onClick={() => setLocation("/attention")}
            >
              <Notification size={16} />
              <span className="js-sidenav-item-label">Attention</span>
              {attention.length > 0 && (
                <Tag type="warm-gray" size="sm">
                  {attention.length}
                </Tag>
              )}
            </button>
            <button
              type="button"
              className={cx("js-sidenav-item", isNav("/work") && "js-sidenav-item--active")}
              onClick={() => setLocation("/work")}
            >
              <FlowData size={16} />
              <span className="js-sidenav-item-label">Runs &amp; Tickets</span>
              {runs.length > 0 && (
                <Tag type="blue" size="sm">
                  {runs.length}
                </Tag>
              )}
            </button>
            <button
              type="button"
              className={cx("js-sidenav-item", isNav("/system") && "js-sidenav-item--active")}
              onClick={() => setLocation("/system")}
            >
              <DataBase size={16} />
              <span className="js-sidenav-item-label">System &amp; Pools</span>
            </button>
            <button
              type="button"
              className={cx("js-sidenav-item", isNav("/gateways") && "js-sidenav-item--active")}
              onClick={() => setLocation("/gateways")}
            >
              <Settings size={16} />
              <span className="js-sidenav-item-label">Gateways &amp; Bindings</span>
            </button>
            <button
              type="button"
              className={cx("js-sidenav-item", isNav("/improvements") && "js-sidenav-item--active")}
              onClick={() => setLocation("/improvements")}
            >
              <Light size={16} />
              <span className="js-sidenav-item-label">Learnings</span>
            </button>

            {/* Rooms & threads */}
            <div className="js-sidenav-section" style={{ marginTop: "0.75rem" }}>
              <span>Rooms ({grouped.rooms.length})</span>
              {admin && (
                <Button
                  kind="ghost"
                  size="sm"
                  hasIconOnly
                  renderIcon={Add}
                  iconDescription="Create room"
                  onClick={() => {
                    setRoomError("");
                    setCreateRoomOpen(true);
                  }}
                />
              )}
            </div>
            {grouped.rooms.length === 0 ? (
              <div className="js-muted" style={{ padding: "0.25rem 0.75rem", fontSize: "0.75rem" }}>
                {filter ? "No matching rooms" : "No rooms yet"}
              </div>
            ) : (
              grouped.rooms.map((room) => {
                const threads = grouped.threadsByParent.get(room.id) || [];
                return (
                  <div key={room.id}>
                    <button
                      type="button"
                      className={cx(
                        "js-sidenav-item",
                        activeChatId === room.id && "js-sidenav-item--active",
                      )}
                      onClick={() => onSelectChat(room)}
                    >
                      <Forum size={16} />
                      <span className="js-sidenav-item-label">{chatLabel(room)}</span>
                      {room.state === "working" && (
                        <span className="js-status-dot js-status-dot--ok" />
                      )}
                    </button>
                    {threads.map((th) => (
                      <button
                        key={th.id}
                        type="button"
                        className={cx(
                          "js-sidenav-item js-sidenav-item--thread",
                          activeChatId === th.id && "js-sidenav-item--active",
                        )}
                        onClick={() => onSelectChat(th)}
                      >
                        <Branch size={14} />
                        <span className="js-sidenav-item-label">{chatLabel(th)}</span>
                      </button>
                    ))}
                  </div>
                );
              })
            )}

            {/* Escalations */}
            {(attention.length > 0 || grouped.escalated.length > 0) && (
              <>
                <div className="js-sidenav-section" style={{ marginTop: "0.75rem" }}>
                  <span>Escalations ({attention.length + grouped.escalated.length})</span>
                </div>
                {attention.slice(0, 5).map((item) => (
                  <button
                    key={`${item.kind}:${item.id || item.title}`}
                    type="button"
                    className="js-sidenav-item"
                    onClick={() => void onOpenAttentionItem(item)}
                  >
                    <WarningAlt size={16} style={{ color: "var(--cds-support-warning)" }} />
                    <span className="js-sidenav-item-label">
                      {item.ref
                        ? `${item.ref} · ${plainInlineText(item.title)}`
                        : plainInlineText(item.title)}
                    </span>
                  </button>
                ))}
                {grouped.escalated.map((chat) => (
                  <button
                    key={chat.id}
                    type="button"
                    className={cx(
                      "js-sidenav-item",
                      activeChatId === chat.id && "js-sidenav-item--active",
                    )}
                    onClick={() => onSelectChat(chat)}
                  >
                    <WarningAlt size={16} style={{ color: "var(--cds-support-warning)" }} />
                    <span className="js-sidenav-item-label">{chatLabel(chat)}</span>
                  </button>
                ))}
              </>
            )}

            {/* Working */}
            {grouped.working.length > 0 && (
              <>
                <div className="js-sidenav-section" style={{ marginTop: "0.75rem" }}>
                  <span>Working ({grouped.working.length})</span>
                </div>
                {grouped.working.map((chat) => (
                  <button
                    key={chat.id}
                    type="button"
                    className={cx(
                      "js-sidenav-item",
                      activeChatId === chat.id && "js-sidenav-item--active",
                    )}
                    onClick={() => onSelectChat(chat)}
                  >
                    <Chat size={16} />
                    <span className="js-sidenav-item-label">{chatLabel(chat)}</span>
                    <span className="js-status-dot js-status-dot--ok" />
                  </button>
                ))}
              </>
            )}

            {/* Direct chats */}
            <div className="js-sidenav-section" style={{ marginTop: "0.75rem" }}>
              <span>Direct chats ({grouped.regular.length})</span>
            </div>
            {grouped.regular.length === 0 ? (
              <div className="js-muted" style={{ padding: "0.25rem 0.75rem", fontSize: "0.75rem" }}>
                {filter ? "No matching chats" : "No direct chats"}
              </div>
            ) : (
              grouped.regular.map((chat) => (
                <button
                  key={chat.id}
                  type="button"
                  className={cx(
                    "js-sidenav-item",
                    activeChatId === chat.id && "js-sidenav-item--active",
                  )}
                  onClick={() => onSelectChat(chat)}
                >
                  <Chat size={16} />
                  <span className="js-sidenav-item-label">{chatLabel(chat)}</span>
                </button>
              ))
            )}

            {/* Archived */}
            {grouped.archived.length > 0 && (
              <div style={{ marginTop: "0.75rem" }}>
                <button
                  type="button"
                  className="js-sidenav-item"
                  onClick={() => setArchivedOpen((v) => !v)}
                >
                  {archivedOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  <Archive size={14} />
                  <span className="js-sidenav-item-label">
                    Archived ({grouped.archived.length})
                  </span>
                </button>
                {archivedOpen &&
                  grouped.archived.map((chat) => (
                    <button
                      key={chat.id}
                      type="button"
                      className={cx(
                        "js-sidenav-item js-sidenav-item--thread",
                        activeChatId === chat.id && "js-sidenav-item--active",
                      )}
                      onClick={() => onSelectChat(chat)}
                    >
                      <span className="js-sidenav-item-label">{chatLabel(chat)}</span>
                    </button>
                  ))}
              </div>
            )}
          </div>

          {/* Identity footer */}
          <div className="js-sidenav-footer">
            <div className="js-row-between">
              <div className="js-row" style={{ minWidth: 0 }}>
                <Menu size={14} style={{ opacity: 0.7 }} />
                <span style={{ fontSize: "0.8125rem", fontWeight: 600 }}>
                  {whoami?.user || "local"}
                </span>
              </div>
              <Tag type={whoami?.role === "viewer" ? "gray" : "cool-gray"} size="sm">
                {whoami?.role || "admin"}
              </Tag>
            </div>
            {(projectLimited || (whoami?.tags && whoami.tags.length > 0)) && (
              <div className="js-row">
                {whoami?.projects?.map((p) => (
                  <Tag key={p} type="teal" size="sm">
                    {p}
                  </Tag>
                ))}
                {whoami?.tags?.map((t) => (
                  <Tag key={t} type="purple" size="sm">
                    {t}
                  </Tag>
                ))}
              </div>
            )}
          </div>
        </aside>

        <main className="js-main">{children}</main>
      </div>

      {/* Create Room Modal */}
      <ComposedModal open={createRoomOpen} onClose={() => setCreateRoomOpen(false)} size="sm">
        <ModalHeader label="Jobshop Rooms" title="Create chat room" />
        <ModalBody hasForm>
          <div className="js-stack">
            {roomError && (
              <InlineNotification
                kind="error"
                lowContrast
                title="Could not create room"
                subtitle={roomError}
                hideCloseButton
              />
            )}
            <TextInput
              id="carbon-room-name"
              labelText="Room name"
              placeholder="e.g. ops-triage"
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
            />
            {chatPools.length > 0 && (
              <Select
                id="carbon-room-pool"
                labelText="Agent pool"
                value={roomPool || chatPool || chatPools[0] || ""}
                onChange={(e) => setRoomPool(e.target.value)}
              >
                {chatPools.map((p) => (
                  <SelectItem key={p} value={p} text={p} />
                ))}
              </Select>
            )}
            <Select
              id="carbon-room-mode"
              labelText="Reply mode"
              value={roomMode}
              onChange={(e) => setRoomMode(e.target.value as "always" | "mention")}
            >
              <SelectItem value="mention" text="@mention only (multi-user)" />
              <SelectItem value="always" text="Always reply" />
            </Select>
            <TextArea
              id="carbon-room-prompt"
              labelText="Room system prompt (optional)"
              placeholder="Custom instructions for agents in this room…"
              rows={3}
              value={roomPrompt}
              onChange={(e) => setRoomPrompt(e.target.value)}
            />
          </div>
        </ModalBody>
        <ModalFooter>
          <Button kind="secondary" onClick={() => setCreateRoomOpen(false)}>
            Cancel
          </Button>
          <Button
            kind="primary"
            disabled={!roomName.trim() || creatingRoom}
            onClick={() => void handleCreateRoom()}
          >
            {creatingRoom ? "Creating…" : "Create room"}
          </Button>
        </ModalFooter>
      </ComposedModal>
    </>
  );
}
