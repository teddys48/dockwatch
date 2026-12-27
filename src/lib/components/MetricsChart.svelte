<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import uPlot from 'uplot';

  export interface TimeSeriesPoint {
    time: number; // unix seconds
    value: number;
  }

  let {
    title,
    points,
    stroke,
    fill,
    unit = '%',
    height = 148,
    currentValue = null
  }: {
    title: string;
    points: TimeSeriesPoint[];
    stroke: string;
    fill: string;
    unit?: string;
    height?: number;
    currentValue?: string | null;
  } = $props();

  let containerEl: HTMLDivElement | undefined = $state();
  let chart: uPlot | null = null;
  let resizeObserver: ResizeObserver | null = null;

  function buildData(list: TimeSeriesPoint[]): uPlot.AlignedData {
    if (list.length === 0) {
      const now = Math.floor(Date.now() / 1000);
      return [
        [now - 60, now],
        [0, 0]
      ];
    }
    if (list.length === 1) {
      return [
        [list[0].time - 2, list[0].time],
        [list[0].value, list[0].value]
      ];
    }
    const xs = new Array<number>(list.length);
    const ys = new Array<number>(list.length);
    for (let i = 0; i < list.length; i++) {
      xs[i] = list[i].time;
      ys[i] = list[i].value;
    }
    return [xs, ys];
  }

  function createChart(el: HTMLDivElement) {
    const width = Math.max(240, Math.floor(el.clientWidth));
    const opts: uPlot.Options = {
      width,
      height,
      padding: [10, 8, 0, 0],
      legend: { show: false },
      cursor: {
        drag: { x: false, y: false },
        points: {
          size: 6,
          fill: stroke,
          stroke: '#0b0e13',
          width: 2
        }
      },
      scales: {
        x: { time: true },
        y: {
          auto: true,
          range: (_u, _min, max) => {
            const top = Math.max(10, Math.ceil(max * 1.2));
            return [0, unit === '%' ? Math.min(100, Math.max(10, top)) : top];
          }
        }
      },
      axes: [
        {
          stroke: '#7c899e',
          grid: { stroke: 'rgba(148, 163, 184, 0.08)', width: 1 },
          ticks: { stroke: 'rgba(148, 163, 184, 0.14)', width: 1 },
          font: '11px Inter, system-ui, sans-serif',
          space: 64
        },
        {
          stroke: '#7c899e',
          grid: { stroke: 'rgba(148, 163, 184, 0.08)', width: 1 },
          ticks: { show: false },
          font: '11px JetBrains Mono, monospace',
          size: 46,
          values: (_u, vals) => vals.map((v) => `${v.toFixed(0)}${unit}`)
        }
      ],
      series: [
        {},
        {
          label: title,
          stroke,
          width: 2,
          fill,
          points: { show: false }
        }
      ]
    };

    chart = new uPlot(opts, buildData(points), el);
  }

  onMount(() => {
    if (!containerEl) return;
    createChart(containerEl);

    resizeObserver = new ResizeObserver((entries) => {
      if (!chart) return;
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0) {
        chart.setSize({ width: Math.floor(rect.width), height });
      }
    });
    resizeObserver.observe(containerEl);
  });

  $effect(() => {
    const data = buildData(points);
    if (chart) {
      chart.setData(data);
    }
  });

  onDestroy(() => {
    resizeObserver?.disconnect();
    resizeObserver = null;
    chart?.destroy();
    chart = null;
  });
</script>

<div class="chart-box">
  <div class="chart-header">
    <span class="chart-title">
      <span class="swatch" style="background: {stroke}" aria-hidden="true"></span>
      {title}
    </span>
    {#if currentValue !== null}
      <span class="chart-value mono tabular" style="color: {stroke}">{currentValue}</span>
    {/if}
  </div>
  <div class="chart-canvas" bind:this={containerEl}></div>
</div>

<style>
  .chart-box {
    background: var(--bg-inset);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    padding: 12px 12px 8px;
  }

  .chart-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
    padding: 0 2px;
  }

  .chart-title {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-size: 12.5px;
    font-weight: 500;
    color: var(--text-secondary);
  }

  .swatch {
    width: 8px;
    height: 8px;
    border-radius: 2px;
  }

  .chart-value {
    font-size: 13px;
    font-weight: 600;
  }

  .chart-canvas {
    width: 100%;
    min-height: 120px;
  }
</style>
