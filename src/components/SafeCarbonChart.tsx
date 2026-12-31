import "@carbon/charts/styles.css";
import {
  ChartEvent,
  DonutChart,
  SimpleBarChart,
  StackedBarChart,
  type BarChartOptions,
  type Chart,
  type ChartTabularData,
  type DonutChartOptions,
  type StackedBarChartOptions,
} from "@carbon/charts";
import { useEffect, useMemo, useRef } from "react";
import { ErrorBoundary } from "./ErrorBoundary";

type CarbonChartKind = "donut" | "stacked-bar" | "simple-bar";

interface SafeCarbonChartProps {
  kind: CarbonChartKind;
  data: ChartTabularData;
  options: DonutChartOptions | StackedBarChartOptions | BarChartOptions;
  title?: string;
}

function createChartInstance(
  kind: CarbonChartKind,
  holder: HTMLDivElement,
  data: ChartTabularData,
  options: DonutChartOptions | StackedBarChartOptions | BarChartOptions,
): Chart {
  // Always disable @carbon/charts' built-in ResizeObserver (which never disconnects on
  // unmount) and disable continuous transitions so live ticks don't churn D3 RAF loops.
  const safeOptions = {
    ...options,
    resizable: false,
    animations: false,
  };
  switch (kind) {
    case "donut":
      return new DonutChart(holder, { data, options: safeOptions as DonutChartOptions });
    case "stacked-bar":
      return new StackedBarChart(holder, {
        data,
        options: safeOptions as StackedBarChartOptions,
      });
    case "simple-bar":
      return new SimpleBarChart(holder, { data, options: safeOptions as BarChartOptions });
  }
}

function SafeCarbonChartInner({ kind, data, options }: Omit<SafeCarbonChartProps, "title">) {
  const holderRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<Chart | null>(null);
  const lastDataSigRef = useRef<string>("");
  const lastOptionsSigRef = useRef<string>("");

  const dataSig = useMemo(() => JSON.stringify(data), [data]);
  const optionsSig = useMemo(() => JSON.stringify(options), [options]);

  // Mount chart once per `kind`, attach a single properly-cleaned-up ResizeObserver,
  // and destroy all chart components + DOM on unmount.
  useEffect(() => {
    const holder = holderRef.current;
    if (!holder) return;

    const chart = createChartInstance(kind, holder, data, options);
    chartRef.current = chart;
    lastDataSigRef.current = dataSig;
    lastOptionsSigRef.current = optionsSig;

    let rafId = 0;
    let lastW = holder.clientWidth;
    let lastH = holder.clientHeight;
    let ro: ResizeObserver | null = null;

    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => {
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          const el = holderRef.current;
          const activeChart = chartRef.current;
          if (!el || !activeChart) return;
          const w = el.clientWidth;
          const h = el.clientHeight;
          if (w === 0 || h === 0) return;
          if (Math.abs(w - lastW) > 2 || Math.abs(h - lastH) > 2) {
            lastW = w;
            lastH = h;
            activeChart.services.events.dispatchEvent(ChartEvent.RESIZE);
          }
        });
      });
      ro.observe(holder);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro?.disconnect();
      const activeChart = chartRef.current;
      chartRef.current = null;
      if (activeChart) {
        try {
          for (const comp of activeChart.components || []) {
            comp.destroy?.();
          }
        } catch {
          // Best-effort cleanup
        }
      }
      holder.replaceChildren();
    };
    // Intentionally recreate only when `kind` changes; data & options updates are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  // Apply data/options updates only when their serialized values actually changed.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    if (optionsSig !== lastOptionsSigRef.current) {
      lastOptionsSigRef.current = optionsSig;
      chart.model.setOptions({
        ...options,
        resizable: false,
        animations: false,
      });
    }

    if (dataSig !== lastDataSigRef.current) {
      lastDataSigRef.current = dataSig;
      chart.model.setData(data);
    }
  }, [data, dataSig, options, optionsSig]);

  return <div ref={holderRef} className="chart-holder" />;
}

export function SafeCarbonChart(props: SafeCarbonChartProps) {
  return (
    <ErrorBoundary compact title={props.title ? `${props.title} failed to render` : "Chart error"}>
      <SafeCarbonChartInner kind={props.kind} data={props.data} options={props.options} />
    </ErrorBoundary>
  );
}
