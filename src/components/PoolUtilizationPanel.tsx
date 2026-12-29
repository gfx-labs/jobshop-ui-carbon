import { ScaleTypes, StackedBarChart, type BarChartOptions } from "@carbon/charts-react";
import { ContentSwitcher, Switch, Tag } from "@carbon/react";
import { useMemo, useState } from "react";
import type { PoolStatusResult } from "@/lib/client";
import { groupPoolsByInstance, summarizePools, topActivePools } from "@/lib/pools";
import type { CarbonThemeName } from "@/state/atoms";

interface PoolUtilizationPanelProps {
  poolStatus?: PoolStatusResult;
  theme: CarbonThemeName;
  title?: string;
  topLimit?: number;
}

type PoolChartMode = "instance" | "active";

export function PoolUtilizationPanel({
  poolStatus,
  theme,
  title = "Worker pools",
  topLimit = 12,
}: PoolUtilizationPanelProps) {
  const pools = poolStatus?.pools ?? [];
  const summary = useMemo(() => summarizePools(poolStatus), [poolStatus]);
  const [mode, setMode] = useState<PoolChartMode>(() =>
    pools.length > 10 ? "instance" : "active",
  );

  const grouped = useMemo(() => groupPoolsByInstance(pools), [pools]);
  const activeTop = useMemo(() => topActivePools(pools, topLimit), [pools, topLimit]);

  const activeGroups = useMemo(() => {
    const busy = grouped.filter(
      (g) => g.working > 0 || g.parked > 0 || g.idle > 0 || g.open > 0 || g.desired > 0,
    );
    return (busy.length > 0 ? busy : grouped).slice(0, topLimit);
  }, [grouped, topLimit]);

  const chartData = useMemo(() => {
    const rows: Array<{ group: string; key: string; value: number }> = [];
    if (mode === "instance") {
      for (const g of activeGroups) {
        const label = `${g.key} (${g.activePoolCount}/${g.poolCount})`;
        if (g.working > 0) rows.push({ group: "Working", key: label, value: g.working });
        if (g.parked > 0) rows.push({ group: "Parked", key: label, value: g.parked });
        if (g.idle > 0) rows.push({ group: "Idle", key: label, value: g.idle });
        if (g.open > 0) rows.push({ group: "Queued", key: label, value: g.open });
      }
    } else {
      for (const p of activeTop) {
        const label = p.max > 0 ? `${p.name} (/${p.max})` : p.name;
        if (p.working > 0) rows.push({ group: "Working", key: label, value: p.working });
        if ((p.parked ?? 0) > 0) rows.push({ group: "Parked", key: label, value: p.parked ?? 0 });
        if (p.idle > 0) rows.push({ group: "Idle", key: label, value: p.idle });
        if (p.open > 0) rows.push({ group: "Queued", key: label, value: p.open });
      }
    }
    return rows;
  }, [mode, activeGroups, activeTop]);

  const rowCount = mode === "instance" ? activeGroups.length : activeTop.length;
  const chartHeight = `${Math.max(220, Math.min(440, rowCount * 30 + 76))}px`;

  const chartOptions: BarChartOptions = useMemo(
    () => ({
      title: "",
      resizable: true,
      height: chartHeight,
      theme,
      axes: {
        left: {
          mapsTo: "key",
          scaleType: ScaleTypes.LABELS,
          truncation: {
            type: "end_line",
            threshold: 28,
            numCharacter: 26,
          },
        },
        bottom: {
          mapsTo: "value",
          title: "Sessions & queued work",
          stacked: true,
        },
      },
      color: {
        scale: {
          Working: "#24a148",
          Parked: "#8a3ffc",
          Idle: "#4589ff",
          Queued: "#ff832b",
        },
      },
      toolbar: {
        enabled: false,
      },
      legend: {
        alignment: "left",
      },
    }),
    [theme, chartHeight],
  );

  return (
    <div className="js-stack" style={{ gap: "0.75rem" }}>
      <div className="js-row-between">
        <div>
          <h3 className="js-section-heading">{title}</h3>
          <div className="js-muted" style={{ fontSize: "0.75rem", marginTop: "0.125rem" }}>
            {summary.activePools} of {summary.totalPools} pools active
            {mode === "active" && summary.activePools > activeTop.length
              ? ` · showing top ${activeTop.length}`
              : mode === "instance"
                ? ` · grouped into ${grouped.length} instances`
                : ""}
          </div>
        </div>
        {pools.length > 0 && (
          <div style={{ width: "16rem", flexShrink: 0 }}>
            <ContentSwitcher
              size="sm"
              selectedIndex={mode === "instance" ? 0 : 1}
              onChange={(e) => {
                if (e.name === "instance" || e.name === "active") {
                  setMode(e.name);
                }
              }}
            >
              <Switch name="instance" text="By instance" />
              <Switch name="active" text="Active pools" />
            </ContentSwitcher>
          </div>
        )}
      </div>

      {pools.length > 0 && (
        <div className="js-row">
          <Tag type={summary.working > 0 ? "green" : "gray"} size="sm">
            {summary.working} working
          </Tag>
          {summary.parked > 0 && (
            <Tag type="purple" size="sm">
              {summary.parked} parked
            </Tag>
          )}
          {summary.idle > 0 && (
            <Tag type="blue" size="sm">
              {summary.idle} idle
            </Tag>
          )}
          {summary.open > 0 && (
            <Tag type="warm-gray" size="sm">
              {summary.open} queued
            </Tag>
          )}
          {summary.quarantinedCount > 0 && (
            <Tag type="red" size="sm">
              {summary.quarantinedCount} quarantined
            </Tag>
          )}
          {summary.pausedCount > 0 && (
            <Tag type="warm-gray" size="sm">
              {summary.pausedCount} paused
            </Tag>
          )}
        </div>
      )}

      {pools.length === 0 ? (
        <p className="js-muted" style={{ marginTop: "0.5rem" }}>
          No pool metrics reported yet.
        </p>
      ) : chartData.length === 0 ? (
        <p className="js-muted" style={{ marginTop: "0.5rem" }}>
          All {summary.totalPools} pools are currently idle with no queued work.
        </p>
      ) : (
        <StackedBarChart data={chartData} options={chartOptions} />
      )}
    </div>
  );
}
