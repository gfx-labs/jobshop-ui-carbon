import {
  DonutChart,
  GroupedBarChart,
  ScaleTypes,
  type BarChartOptions,
  type DonutChartOptions,
} from "@carbon/charts-react";
import {
  Add,
  ArrowRight,
  FlowData,
  Forum,
  Notification,
  Time,
  WarningAlt,
} from "@carbon/icons-react";
import { Button, ClickableTile, Tag, Tile } from "@carbon/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import { useMemo } from "react";
import { useLocation } from "wouter";
import { ChatComposer, type ComposerSubmit } from "@/components/ChatComposer";
import { deskKeys, useDeskLive } from "@/hooks/useDeskLive";
import { deskClient, type AttentionItem, type ChatSession } from "@/lib/client";
import { runSummary } from "@/lib/runs";
import { formatDurationMs, formatRelativeTime } from "@/lib/utils";
import { carbonThemeAtom, createRoomOpenAtom, inspectedTicketIdAtom } from "@/state/atoms";

interface OverviewViewProps {
  onSelectChat: (chat: ChatSession) => void;
  onOpenAttentionItem: (item: AttentionItem) => Promise<void>;
}

export function OverviewView({ onSelectChat, onOpenAttentionItem }: OverviewViewProps) {
  const [, setLocation] = useLocation();
  const theme = useAtomValue(carbonThemeAtom);
  const setInspectTicket = useSetAtom(inspectedTicketIdAtom);
  const setCreateRoomOpen = useSetAtom(createRoomOpenAtom);

  const { admin, writable, chatPool, chats, attention, runs, refresh } = useDeskLive();

  const systemQ = useQuery({
    queryKey: deskKeys.system,
    queryFn: ({ signal }) => deskClient.system(signal),
    staleTime: 20_000,
  });

  const openRooms = useMemo(() => chats.filter((c) => c.state !== "archived" && c.room), [chats]);

  const runStateData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of runs) {
      const state = runSummary(r).state || "open";
      counts.set(state, (counts.get(state) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([group, value]) => ({ group, value }));
  }, [runs]);

  const poolCapacityData = useMemo(() => {
    const pools = systemQ.data?.pools?.pools ?? [];
    const rows: Array<{ group: string; key: string; value: number }> = [];
    for (const p of pools.slice(0, 8)) {
      rows.push({ group: "Working", key: p.name, value: p.working });
      rows.push({ group: "Idle", key: p.name, value: p.idle });
      rows.push({ group: "Desired", key: p.name, value: p.desired });
    }
    return rows;
  }, [systemQ.data]);

  const donutOptions: DonutChartOptions = useMemo(
    () => ({
      title: "Active runs by state",
      resizable: true,
      height: "240px",
      theme,
      donut: {
        center: {
          label: "Runs",
        },
      },
      legend: {
        alignment: "center",
      },
    }),
    [theme],
  );

  const barOptions: BarChartOptions = useMemo(
    () => ({
      title: "Pool capacity & utilization",
      resizable: true,
      height: "240px",
      theme,
      axes: {
        left: { mapsTo: "value", title: "Workers" },
        bottom: { scaleType: ScaleTypes.LABELS, mapsTo: "key" },
      },
    }),
    [theme],
  );

  async function handleQuickChat(payload: ComposerSubmit) {
    const info = await deskClient.manageChat({
      action: "new",
      pool: chatPool || undefined,
      text: payload.text,
      refs: payload.refs,
      attachments: payload.attachments,
    });
    const created: ChatSession = {
      id: info.id,
      key: (info.ticket?.fields as { key?: string } | undefined)?.key || info.id,
      pool: info.ticket?.pool || chatPool,
      title: info.display_name || payload.text.slice(0, 48),
      alive: info.alive,
      state: info.busy ? "working" : "idle",
      updated: new Date().toISOString(),
    };
    void refresh();
    onSelectChat(created);
  }

  return (
    <>
      <div className="js-page-scroll">
        {/* KPI Strip */}
        <div className="js-kpi-grid">
          <Tile className="js-kpi-tile">
            <div className="js-kpi-label">
              <span>Needs attention</span>
              <Notification size={16} />
            </div>
            <div className="js-kpi-value">{attention.length}</div>
            <div className="js-kpi-sub">
              {attention.length === 0 ? "Queue clear" : "Awaiting operator input"}
            </div>
          </Tile>

          <Tile className="js-kpi-tile">
            <div className="js-kpi-label">
              <span>Active runs</span>
              <FlowData size={16} />
            </div>
            <div className="js-kpi-value">{runs.length}</div>
            <div className="js-kpi-sub">Tracked workflow executions</div>
          </Tile>

          <Tile className="js-kpi-tile">
            <div className="js-kpi-label">
              <span>Open rooms</span>
              <Forum size={16} />
            </div>
            <div className="js-kpi-value">{openRooms.length}</div>
            <div className="js-kpi-sub">
              {chats.filter((c) => c.state === "working").length} working sessions
            </div>
          </Tile>

          <Tile className="js-kpi-tile">
            <div className="js-kpi-label">
              <span>Controller tick p95</span>
              <Time size={16} />
            </div>
            <div className="js-kpi-value">
              {formatDurationMs(systemQ.data?.status?.p95_seconds)}
            </div>
            <div className="js-kpi-sub">
              Last tick {formatRelativeTime(systemQ.data?.status?.last_tick) || "—"}
            </div>
          </Tile>
        </div>

        {/* Carbon Charts */}
        <div className="js-charts-grid">
          <Tile className="js-chart-tile">
            {runStateData.length > 0 ? (
              <DonutChart data={runStateData} options={donutOptions} />
            ) : (
              <div>
                <h3 className="js-section-heading">Active runs by state</h3>
                <p className="js-muted" style={{ marginTop: "1rem" }}>
                  No active runs to chart yet.
                </p>
              </div>
            )}
          </Tile>

          <Tile className="js-chart-tile">
            {poolCapacityData.length > 0 ? (
              <GroupedBarChart data={poolCapacityData} options={barOptions} />
            ) : (
              <div>
                <h3 className="js-section-heading">Pool capacity &amp; utilization</h3>
                <p className="js-muted" style={{ marginTop: "1rem" }}>
                  No pool metrics reported yet.
                </p>
              </div>
            )}
          </Tile>
        </div>

        {/* Needs Attention + Rooms */}
        <div className="js-two-col">
          <div>
            <div className="js-section-bar">
              <h2 className="js-section-heading">
                <WarningAlt size={16} />
                Needs attention ({attention.length})
              </h2>
              <Button
                kind="ghost"
                size="sm"
                renderIcon={ArrowRight}
                onClick={() => setLocation("/attention")}
              >
                View all
              </Button>
            </div>
            {attention.length === 0 ? (
              <Tile>
                <span className="js-muted">No pending escalations or questions.</span>
              </Tile>
            ) : (
              <div className="js-stack">
                {attention.slice(0, 4).map((item) => (
                  <ClickableTile
                    key={`${item.kind}:${item.id || item.title}`}
                    onClick={() => void onOpenAttentionItem(item)}
                  >
                    <div className="js-row-between">
                      <div className="js-row">
                        <Tag type="warm-gray" size="sm">
                          {item.kind}
                        </Tag>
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
                    <div style={{ fontWeight: 600, marginTop: "0.375rem" }}>{item.title}</div>
                    {item.why && (
                      <div className="js-muted" style={{ marginTop: "0.25rem" }}>
                        {item.why}
                      </div>
                    )}
                  </ClickableTile>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="js-section-bar">
              <h2 className="js-section-heading">
                <Forum size={16} />
                Rooms ({openRooms.length})
              </h2>
              {admin && (
                <Button
                  kind="ghost"
                  size="sm"
                  renderIcon={Add}
                  onClick={() => setCreateRoomOpen(true)}
                >
                  New room
                </Button>
              )}
            </div>
            {openRooms.length === 0 ? (
              <Tile>
                <span className="js-muted">No rooms created yet.</span>
              </Tile>
            ) : (
              <div className="js-stack">
                {openRooms.slice(0, 4).map((room) => (
                  <ClickableTile key={room.id} onClick={() => onSelectChat(room)}>
                    <div className="js-row-between">
                      <span style={{ fontWeight: 600 }}>{room.title || room.key}</span>
                      <span className="js-muted" style={{ fontSize: "0.75rem" }}>
                        {formatRelativeTime(room.updated)}
                      </span>
                    </div>
                    <div className="js-row" style={{ marginTop: "0.375rem" }}>
                      {room.pool && (
                        <Tag type="cool-gray" size="sm">
                          {room.pool}
                        </Tag>
                      )}
                      <Tag type="blue" size="sm">
                        {room.reply_mode === "mention" ? "@mention" : "always"}
                      </Tag>
                      {room.thread_count ? (
                        <Tag type="teal" size="sm">
                          {room.thread_count} threads
                        </Tag>
                      ) : null}
                      {room.bindings?.length ? (
                        <Tag type="purple" size="sm">
                          {room.bindings.length} bindings
                        </Tag>
                      ) : null}
                    </div>
                  </ClickableTile>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Active Runs */}
        <div>
          <div className="js-section-bar">
            <h2 className="js-section-heading">
              <FlowData size={16} />
              Active runs ({runs.length})
            </h2>
            <Button
              kind="ghost"
              size="sm"
              renderIcon={ArrowRight}
              onClick={() => setLocation("/work")}
            >
              Work view
            </Button>
          </div>
          {runs.length === 0 ? (
            <Tile>
              <span className="js-muted">No active runs right now.</span>
            </Tile>
          ) : (
            <div className="js-card-grid">
              {runs.slice(0, 6).map((r) => {
                const info = runSummary(r);
                return (
                  <ClickableTile key={info.id} onClick={() => setInspectTicket(info.id)}>
                    <div className="js-row-between">
                      <span className="js-mono" style={{ fontSize: "0.75rem" }}>
                        {info.id}
                      </span>
                      <Tag type="blue" size="sm">
                        {info.state}
                      </Tag>
                    </div>
                    <div style={{ fontWeight: 600, marginTop: "0.375rem" }}>{info.title}</div>
                    <div className="js-row" style={{ marginTop: "0.375rem" }}>
                      {info.project && (
                        <Tag type="cool-gray" size="sm">
                          {info.project}
                        </Tag>
                      )}
                      {info.workflow && (
                        <Tag type="gray" size="sm">
                          {info.workflow}
                        </Tag>
                      )}
                      {info.externalRefs.map((ref) => (
                        <Tag key={`${ref.provider}:${ref.label}`} type="purple" size="sm">
                          {ref.provider}: {ref.label}
                        </Tag>
                      ))}
                    </div>
                  </ClickableTile>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Quick new direct chat composer */}
      <ChatComposer
        placeholder={`Start a new chat${chatPool ? ` on ${chatPool}` : ""}…`}
        disabled={!writable}
        readOnlyMessage={
          !writable ? "Your account has viewer permissions and cannot start chats." : undefined
        }
        onSubmit={handleQuickChat}
      />
    </>
  );
}
