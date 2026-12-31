import { ScaleTypes, type BarChartOptions } from "@carbon/charts";
import { DataBase, Renew, Terminal } from "@carbon/icons-react";
import {
  Button,
  DataTable,
  InlineLoading,
  InlineNotification,
  Pagination,
  Search,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
  Tag,
  Tile,
  Toggle,
} from "@carbon/react";
import { useAtomValue } from "jotai";
import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { InlineText } from "@/components/InlineText";
import { PoolUtilizationPanel } from "@/components/PoolUtilizationPanel";
import { SafeCarbonChart } from "@/components/SafeCarbonChart";
import { useDeskSystem } from "@/hooks/useDeskLive";
import { plainInlineText, type JobshopLinkKind } from "@/lib/jobshopLinks";
import { isPoolActive, poolGroupKey, sortPoolsByActivity, summarizePools } from "@/lib/pools";
import { useTablePagination, useTableSort } from "@/lib/tableSort";
import { formatDurationMs, formatRelativeTime } from "@/lib/utils";
import { carbonThemeAtom } from "@/state/atoms";

const PAGE_SIZES = [25, 50, 100];

const POOL_HEADERS = [
  { key: "name", header: "Pool" },
  { key: "group", header: "Instance" },
  { key: "working", header: "Working" },
  { key: "parked", header: "Parked" },
  { key: "idle", header: "Idle" },
  { key: "open", header: "Queued" },
  { key: "bounds", header: "Desired / Max" },
  { key: "state", header: "State" },
];

const SESSION_HEADERS = [
  { key: "id", header: "Session" },
  { key: "title", header: "Title / Ticket" },
  { key: "pool", header: "Pool" },
  { key: "state", header: "State" },
  { key: "actions", header: "" },
];

interface SystemViewProps {
  onJobshopLink: (kind: JobshopLinkKind, id: string) => void;
}

export function SystemView({ onJobshopLink }: SystemViewProps) {
  const [, setLocation] = useLocation();
  const theme = useAtomValue(carbonThemeAtom);
  const [poolQuery, setPoolQuery] = useState("");
  const [activeOnly, setActiveOnly] = useState(true);

  const systemQ = useDeskSystem();

  const sys = systemQ.data;
  const waitingForData = !sys && !systemQ.isError;
  const pools = useMemo(() => sys?.pools?.pools ?? [], [sys?.pools?.pools]);
  const poolSummary = useMemo(() => summarizePools(sys?.pools), [sys?.pools]);
  const sessions = useMemo(() => sys?.sessions ?? [], [sys?.sessions]);
  const resources = sys?.resources?.use ?? [];
  const ingestWorkers = sys?.ingest?.workers ?? [];

  const filteredPools = useMemo(() => {
    const q = poolQuery.trim().toLowerCase();
    const sorted = sortPoolsByActivity(pools, sys?.pools);
    return sorted.filter((p) => {
      if (activeOnly && !q) {
        const flagged = !!sys?.pools?.quarantined?.[p.name] || !!sys?.pools?.paused?.[p.name];
        if (!isPoolActive(p) && !flagged) return false;
      }
      if (!q) return true;
      const group = poolGroupKey(p);
      return [p.name, p.project, group, ...(p.labels ?? [])]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q));
    });
  }, [pools, sys?.pools, poolQuery, activeOnly]);

  const poolSortAccessors = useMemo(
    () => ({
      name: (p: (typeof filteredPools)[number]) => p.name,
      group: (p: (typeof filteredPools)[number]) => poolGroupKey(p),
      working: (p: (typeof filteredPools)[number]) => p.working,
      parked: (p: (typeof filteredPools)[number]) => p.parked ?? 0,
      idle: (p: (typeof filteredPools)[number]) => p.idle,
      open: (p: (typeof filteredPools)[number]) => p.open,
      bounds: (p: (typeof filteredPools)[number]) => p.max || p.desired,
      state: (p: (typeof filteredPools)[number]) => {
        if (sys?.pools?.quarantined?.[p.name]) return "quarantined";
        if (sys?.pools?.paused?.[p.name]) return "paused";
        if (p.drained) return "drained";
        return isPoolActive(p) ? "active" : "idle";
      },
    }),
    [sys?.pools?.paused, sys?.pools?.quarantined],
  );
  const { sorted: sortedPools, headerSortProps: poolHeaderSortProps } = useTableSort(
    filteredPools,
    poolSortAccessors,
  );
  const poolPage = useTablePagination(sortedPools, 50);

  const sessionSortAccessors = useMemo(
    () => ({
      id: (s: (typeof sessions)[number]) => s.id,
      title: (s: (typeof sessions)[number]) =>
        plainInlineText(s.display_name || s.ticket?.title || ""),
      pool: (s: (typeof sessions)[number]) => s.ticket?.pool || "",
      state: (s: (typeof sessions)[number]) => (s.busy ? "busy" : s.alive ? "alive" : "idle"),
    }),
    [],
  );
  const { sorted: sortedSessions, headerSortProps: sessionHeaderSortProps } = useTableSort(
    sessions,
    sessionSortAccessors,
  );
  const sessionPage = useTablePagination(sortedSessions, 50);

  const stepChartData = useMemo(() => {
    const steps = sys?.status?.steps ?? {};
    return Object.entries(steps).map(([group, sec]) => ({
      group,
      value: Math.round(sec * 1000),
    }));
  }, [sys?.status?.steps]);

  const stepChartOptions: BarChartOptions = useMemo(
    () => ({
      title: "Supervisor tick step latency (ms)",
      height: "220px",
      theme,
      axes: {
        left: { mapsTo: "value", title: "Milliseconds" },
        bottom: { mapsTo: "group", scaleType: ScaleTypes.LABELS },
      },
      legend: { enabled: false },
    }),
    [theme],
  );

  return (
    <>
      <div className="js-page-header">
        <div className="js-page-header-left">
          <DataBase size={18} />
          <h1 className="js-page-title">System &amp; Pools</h1>
          {sys?.ingest?.mode && (
            <Tag type="cool-gray" size="sm">
              ingest: {sys.ingest.mode}
            </Tag>
          )}
        </div>
        <div className="js-page-header-right">
          <Button kind="ghost" size="sm" renderIcon={Renew} onClick={() => void systemQ.refetch()}>
            Refresh
          </Button>
        </div>
      </div>

      <div className="js-page-scroll">
        {waitingForData ? (
          <InlineLoading description="Loading system telemetry…" />
        ) : systemQ.isError ? (
          <InlineNotification
            kind="error"
            lowContrast
            title="Could not load system status"
            subtitle={
              systemQ.error instanceof Error ? systemQ.error.message : String(systemQ.error)
            }
            hideCloseButton
          />
        ) : (
          <div className="js-stack" style={{ gap: "1rem" }}>
            {/* KPI Strip */}
            <div className="js-kpi-grid" style={{ marginBottom: 0 }}>
              <Tile className="js-kpi-tile">
                <div className="js-kpi-label">Last tick duration</div>
                <div className="js-kpi-value">{formatDurationMs(sys?.status?.tick_seconds)}</div>
                <div className="js-kpi-sub">
                  {formatRelativeTime(sys?.status?.last_tick) || "No ticks recorded"}
                </div>
              </Tile>
              <Tile className="js-kpi-tile">
                <div className="js-kpi-label">Tick p95</div>
                <div className="js-kpi-value">{formatDurationMs(sys?.status?.p95_seconds)}</div>
                <div className="js-kpi-sub">{sys?.status?.samples ?? 0} samples</div>
              </Tile>
              <Tile className="js-kpi-tile">
                <div className="js-kpi-label">Active pools</div>
                <div className="js-kpi-value">
                  {poolSummary.activePools}
                  <span className="js-muted" style={{ fontSize: "1rem", fontWeight: 400 }}>
                    {" "}
                    / {poolSummary.totalPools}
                  </span>
                </div>
                <div className="js-kpi-sub">
                  {poolSummary.working} working · {poolSummary.open} queued · host max{" "}
                  {sys?.pools?.host_max ?? "unlimited"}
                </div>
              </Tile>
              <Tile className="js-kpi-tile">
                <div className="js-kpi-label">Live sessions</div>
                <div className="js-kpi-value">{sessions.length}</div>
                <div className="js-kpi-sub">{sessions.filter((s) => s.busy).length} busy</div>
              </Tile>
            </div>

            {/* Charts */}
            <div className="js-charts-grid" style={{ marginBottom: 0 }}>
              <Tile className="js-chart-tile">
                {stepChartData.length > 0 ? (
                  <SafeCarbonChart
                    kind="simple-bar"
                    title="Supervisor tick step latency"
                    data={stepChartData}
                    options={stepChartOptions}
                  />
                ) : (
                  <div>
                    <h3 className="js-section-heading">Supervisor tick step latency</h3>
                    <p className="js-muted" style={{ marginTop: "1rem" }}>
                      No step breakdown metrics yet.
                    </p>
                  </div>
                )}
              </Tile>
              <Tile className="js-chart-tile">
                <PoolUtilizationPanel
                  poolStatus={sys?.pools}
                  theme={theme}
                  title="Worker pools"
                  topLimit={14}
                />
              </Tile>
            </div>

            {/* Pools Table */}
            <div>
              <div className="js-row-between" style={{ marginBottom: "0.75rem" }}>
                <h2 className="js-section-heading">
                  Pools ({filteredPools.length}
                  {filteredPools.length !== pools.length ? ` of ${pools.length}` : ""})
                </h2>
                <div className="js-row">
                  <Toggle
                    id="js-pools-active-only"
                    size="sm"
                    labelA="All pools"
                    labelB="Active only"
                    toggled={activeOnly}
                    onToggle={(checked) => setActiveOnly(checked)}
                    hideLabel
                  />
                  <div style={{ width: "16rem" }}>
                    <Search
                      size="sm"
                      labelText="Filter pools"
                      placeholder="Filter pool or instance…"
                      value={poolQuery}
                      onChange={(e) => setPoolQuery(e.target.value)}
                    />
                  </div>
                </div>
              </div>
              <DataTable
                rows={poolPage.pageItems.map((p) => ({ id: p.name }))}
                headers={POOL_HEADERS}
                size="sm"
              >
                {({ headers, getHeaderProps, getTableProps }) => (
                  <TableContainer>
                    <Table {...getTableProps()} isSortable>
                      <TableHead>
                        <TableRow>
                          {headers.map((header) => (
                            <TableHeader
                              {...getHeaderProps({ header })}
                              {...poolHeaderSortProps(header.key)}
                              key={header.key}
                            >
                              {header.header}
                            </TableHeader>
                          ))}
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {poolPage.pageItems.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={headers.length}>
                              <span className="js-muted">
                                {activeOnly && !poolQuery
                                  ? "No active pools right now — switch to All pools to view idle pools."
                                  : "No matching pools found."}
                              </span>
                            </TableCell>
                          </TableRow>
                        ) : (
                          poolPage.pageItems.map((p) => {
                            const paused = !!sys?.pools?.paused?.[p.name];
                            const quarantined = !!sys?.pools?.quarantined?.[p.name];
                            const utilPct =
                              p.max > 0 ? Math.min(100, Math.round((p.working / p.max) * 100)) : 0;
                            return (
                              <TableRow key={p.name}>
                                <TableCell style={{ fontWeight: 600 }}>{p.name}</TableCell>
                                <TableCell>
                                  <Tag type="cool-gray" size="sm">
                                    {poolGroupKey(p)}
                                  </Tag>
                                </TableCell>
                                <TableCell>
                                  <div className="js-pool-bar-cell">
                                    <span className="js-mono">{p.working}</span>
                                    {p.max > 0 && (
                                      <span className="js-pool-bar" aria-hidden="true">
                                        <span
                                          className="js-pool-bar-fill"
                                          style={{ width: `${utilPct}%` }}
                                        />
                                      </span>
                                    )}
                                  </div>
                                </TableCell>
                                <TableCell className="js-mono">{p.parked ?? 0}</TableCell>
                                <TableCell className="js-mono">{p.idle}</TableCell>
                                <TableCell className="js-mono">{p.open}</TableCell>
                                <TableCell className="js-mono">
                                  {p.desired} / {p.max}
                                </TableCell>
                                <TableCell>
                                  <div className="js-row">
                                    {quarantined && (
                                      <Tag type="red" size="sm">
                                        quarantined
                                      </Tag>
                                    )}
                                    {paused && (
                                      <Tag type="warm-gray" size="sm">
                                        paused
                                      </Tag>
                                    )}
                                    {p.drained && (
                                      <Tag type="gray" size="sm">
                                        drained
                                      </Tag>
                                    )}
                                    {!quarantined && !paused && !p.drained && (
                                      <Tag type={isPoolActive(p) ? "green" : "gray"} size="sm">
                                        {isPoolActive(p) ? "active" : "idle"}
                                      </Tag>
                                    )}
                                  </div>
                                </TableCell>
                              </TableRow>
                            );
                          })
                        )}
                      </TableBody>
                    </Table>
                    {poolPage.totalItems > PAGE_SIZES[0] && (
                      <Pagination
                        size="sm"
                        page={poolPage.page}
                        pageSize={poolPage.pageSize}
                        pageSizes={PAGE_SIZES}
                        totalItems={poolPage.totalItems}
                        onChange={poolPage.onPaginationChange}
                      />
                    )}
                  </TableContainer>
                )}
              </DataTable>
            </div>

            {/* Active Sessions */}
            <div>
              <h2 className="js-section-heading" style={{ marginBottom: "0.75rem" }}>
                Active Sessions ({sessions.length})
              </h2>
              <DataTable
                rows={sessionPage.pageItems.map((s) => ({ id: s.id }))}
                headers={SESSION_HEADERS}
                size="sm"
              >
                {({ headers, getHeaderProps, getTableProps }) => (
                  <TableContainer>
                    <Table {...getTableProps()} isSortable>
                      <TableHead>
                        <TableRow>
                          {headers.map((header) => (
                            <TableHeader
                              {...getHeaderProps({ header })}
                              {...sessionHeaderSortProps(header.key)}
                              key={header.key}
                            >
                              {header.header}
                            </TableHeader>
                          ))}
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {sessionPage.pageItems.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={headers.length}>
                              <span className="js-muted">No active sessions.</span>
                            </TableCell>
                          </TableRow>
                        ) : (
                          sessionPage.pageItems.map((s) => (
                            <TableRow key={s.id}>
                              <TableCell className="js-mono">{s.id}</TableCell>
                              <TableCell>
                                <InlineText
                                  text={s.display_name || s.ticket?.title || "—"}
                                  onJobshopLink={onJobshopLink}
                                />
                              </TableCell>
                              <TableCell>{s.ticket?.pool || "—"}</TableCell>
                              <TableCell>
                                <Tag type={s.busy ? "green" : s.alive ? "blue" : "gray"} size="sm">
                                  {s.busy ? "busy" : s.alive ? "alive" : "idle"}
                                </Tag>
                              </TableCell>
                              <TableCell>
                                <Button
                                  kind="ghost"
                                  size="sm"
                                  renderIcon={Terminal}
                                  onClick={() =>
                                    setLocation(`/session/${encodeURIComponent(s.id)}`)
                                  }
                                >
                                  Watch
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                    {sessionPage.totalItems > PAGE_SIZES[0] && (
                      <Pagination
                        size="sm"
                        page={sessionPage.page}
                        pageSize={sessionPage.pageSize}
                        pageSizes={PAGE_SIZES}
                        totalItems={sessionPage.totalItems}
                        onChange={sessionPage.onPaginationChange}
                      />
                    )}
                  </TableContainer>
                )}
              </DataTable>
            </div>

            {/* Resources & Ingest */}
            <div className="js-two-col" style={{ marginBottom: 0 }}>
              <Tile>
                <h3 className="js-section-heading" style={{ marginBottom: "0.75rem" }}>
                  Resource locks ({resources.length})
                </h3>
                {resources.length === 0 ? (
                  <div className="js-muted">No resource slots currently held.</div>
                ) : (
                  <div className="js-stack">
                    {resources.map((r) => (
                      <div key={r.key} className="js-row-between">
                        <span className="js-mono" style={{ fontSize: "0.8125rem" }}>
                          {r.key}
                        </span>
                        <div className="js-row">
                          <Tag type="blue" size="sm">
                            held: {r.held}
                            {r.capacity ? ` / ${r.capacity}` : ""}
                          </Tag>
                          {r.waiting > 0 && (
                            <Tag type="warm-gray" size="sm">
                              waiting: {r.waiting}
                            </Tag>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Tile>

              <Tile>
                <h3 className="js-section-heading" style={{ marginBottom: "0.75rem" }}>
                  Ingest workers ({ingestWorkers.length})
                </h3>
                {ingestWorkers.length === 0 ? (
                  <div className="js-muted">Mode: {sys?.ingest?.mode || "internal"}</div>
                ) : (
                  <div className="js-stack">
                    {ingestWorkers.map((w) => (
                      <div key={w.worker} className="js-row-between">
                        <span className="js-mono" style={{ fontSize: "0.8125rem" }}>
                          {w.worker}
                        </span>
                        <span className="js-muted">
                          admitted {w.admitted ?? 0} · seen {formatRelativeTime(w.last_seen)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Tile>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
