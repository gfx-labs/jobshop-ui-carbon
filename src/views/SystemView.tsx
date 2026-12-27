import {
  GroupedBarChart,
  ScaleTypes,
  SimpleBarChart,
  type BarChartOptions,
} from "@carbon/charts-react";
import { DataBase, Renew, Terminal } from "@carbon/icons-react";
import {
  Button,
  DataTable,
  InlineLoading,
  InlineNotification,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
  Tag,
  Tile,
} from "@carbon/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useMemo } from "react";
import { useLocation } from "wouter";
import { deskKeys } from "@/hooks/useDeskLive";
import { deskClient } from "@/lib/client";
import { formatDurationMs, formatRelativeTime } from "@/lib/utils";
import { carbonThemeAtom } from "@/state/atoms";

const POOL_HEADERS = [
  { key: "name", header: "Pool" },
  { key: "project", header: "Project" },
  { key: "working", header: "Working" },
  { key: "idle", header: "Idle" },
  { key: "desired", header: "Desired" },
  { key: "bounds", header: "Min / Max" },
  { key: "open", header: "Open work" },
  { key: "state", header: "State" },
];

const SESSION_HEADERS = [
  { key: "id", header: "Session" },
  { key: "title", header: "Title / Ticket" },
  { key: "pool", header: "Pool" },
  { key: "state", header: "State" },
  { key: "actions", header: "" },
];

export function SystemView() {
  const [, setLocation] = useLocation();
  const theme = useAtomValue(carbonThemeAtom);

  const systemQ = useQuery({
    queryKey: deskKeys.system,
    queryFn: ({ signal }) => deskClient.system(signal),
    staleTime: 10_000,
  });

  const sys = systemQ.data;
  const pools = sys?.pools?.pools ?? [];
  const sessions = sys?.sessions ?? [];
  const resources = sys?.resources?.use ?? [];
  const ingestWorkers = sys?.ingest?.workers ?? [];

  const stepChartData = useMemo(() => {
    const steps = sys?.status?.steps ?? {};
    return Object.entries(steps).map(([group, sec]) => ({
      group,
      value: Math.round(sec * 1000),
    }));
  }, [sys?.status?.steps]);

  const poolChartData = useMemo(() => {
    const rows: Array<{ group: string; key: string; value: number }> = [];
    for (const p of pools) {
      rows.push({ group: "Working", key: p.name, value: p.working });
      rows.push({ group: "Idle", key: p.name, value: p.idle });
      rows.push({ group: "Max", key: p.name, value: p.max });
    }
    return rows;
  }, [pools]);

  const stepChartOptions: BarChartOptions = useMemo(
    () => ({
      title: "Supervisor tick step latency (ms)",
      resizable: true,
      height: "240px",
      theme,
      axes: {
        left: { mapsTo: "value", title: "Milliseconds" },
        bottom: { mapsTo: "group", scaleType: ScaleTypes.LABELS },
      },
      legend: { enabled: false },
    }),
    [theme],
  );

  const poolChartOptions: BarChartOptions = useMemo(
    () => ({
      title: "Worker pools (working / idle / max)",
      resizable: true,
      height: "240px",
      theme,
      axes: {
        left: { mapsTo: "value", title: "Workers" },
        bottom: { mapsTo: "key", scaleType: ScaleTypes.LABELS },
      },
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
        {systemQ.isLoading ? (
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
          <div className="js-stack" style={{ gap: "1.5rem" }}>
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
                <div className="js-kpi-value">{pools.length}</div>
                <div className="js-kpi-sub">Host max: {sys?.pools?.host_max ?? "unlimited"}</div>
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
                  <SimpleBarChart data={stepChartData} options={stepChartOptions} />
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
                {poolChartData.length > 0 ? (
                  <GroupedBarChart data={poolChartData} options={poolChartOptions} />
                ) : (
                  <div>
                    <h3 className="js-section-heading">Worker pools</h3>
                    <p className="js-muted" style={{ marginTop: "1rem" }}>
                      No pools configured.
                    </p>
                  </div>
                )}
              </Tile>
            </div>

            {/* Pools Table */}
            <div>
              <h2 className="js-section-heading" style={{ marginBottom: "0.75rem" }}>
                Pools ({pools.length})
              </h2>
              <DataTable rows={pools.map((p) => ({ id: p.name }))} headers={POOL_HEADERS} size="sm">
                {({ headers, getHeaderProps, getTableProps }) => (
                  <TableContainer>
                    <Table {...getTableProps()}>
                      <TableHead>
                        <TableRow>
                          {headers.map((header) => (
                            <TableHeader {...getHeaderProps({ header })} key={header.key}>
                              {header.header}
                            </TableHeader>
                          ))}
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {pools.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={headers.length}>
                              <span className="js-muted">No pools found.</span>
                            </TableCell>
                          </TableRow>
                        ) : (
                          pools.map((p) => {
                            const paused = !!sys?.pools?.paused?.[p.name];
                            const quarantined = !!sys?.pools?.quarantined?.[p.name];
                            return (
                              <TableRow key={p.name}>
                                <TableCell style={{ fontWeight: 600 }}>{p.name}</TableCell>
                                <TableCell>{p.project || "—"}</TableCell>
                                <TableCell>{p.working}</TableCell>
                                <TableCell>{p.idle}</TableCell>
                                <TableCell>{p.desired}</TableCell>
                                <TableCell className="js-mono">
                                  {p.min} / {p.max}
                                </TableCell>
                                <TableCell>{p.open}</TableCell>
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
                                      <Tag type="green" size="sm">
                                        active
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
                rows={sessions.map((s) => ({ id: s.id }))}
                headers={SESSION_HEADERS}
                size="sm"
              >
                {({ headers, getHeaderProps, getTableProps }) => (
                  <TableContainer>
                    <Table {...getTableProps()}>
                      <TableHead>
                        <TableRow>
                          {headers.map((header) => (
                            <TableHeader {...getHeaderProps({ header })} key={header.key}>
                              {header.header}
                            </TableHeader>
                          ))}
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {sessions.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={headers.length}>
                              <span className="js-muted">No active sessions.</span>
                            </TableCell>
                          </TableRow>
                        ) : (
                          sessions.map((s) => (
                            <TableRow key={s.id}>
                              <TableCell className="js-mono">{s.id}</TableCell>
                              <TableCell>{s.display_name || s.ticket?.title || "—"}</TableCell>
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
