<script lang="ts">
  import { getContainerDetail, getContainerMetricsHistory } from '../api/client';
  import type {
    ContainerAction,
    ContainerDetail,
    ContainerStats,
    ContainerSummary
  } from '../api/types';
  import {
    formatBytes,
    formatPercent,
    formatPorts,
    formatRelativeTime,
    formatTimestamp,
    normalizeStateCategory,
    shortId
  } from '../utils/format';
  import ContainerActions from './ContainerActions.svelte';
  import LogViewer from './LogViewer.svelte';
  import MetricsChart, { type TimeSeriesPoint } from './MetricsChart.svelte';
  import StatusBadge from './StatusBadge.svelte';

  const MAX_HISTORY_POINTS = 90;

  let {
    container,
    liveStats = null,
    readOnly = false,
    pendingAction = null,
    onAction,
    onClose
  }: {
    container: ContainerSummary;
    liveStats?: ContainerStats | null;
    readOnly?: boolean;
    pendingAction?: ContainerAction | null;
    onAction: (container: ContainerSummary, action: ContainerAction) => void;
    onClose: () => void;
  } = $props();

  let activeTab = $state<'metrics' | 'logs'>('metrics');
  let detail = $state<ContainerDetail | null>(null);
  let detailLoading = $state(false);
  let detailError = $state<string | null>(null);

  let samples = $state<ContainerStats[]>([]);
  let lastAppendedTimestamp = '';

  const isRunning = $derived(normalizeStateCategory(container.state) === 'running');
  const latestStats = $derived(
    liveStats ?? (samples.length > 0 ? samples[samples.length - 1] : detail?.stats ?? null)
  );

  const cpuSeries = $derived<TimeSeriesPoint[]>(
    samples.map((s) => ({
      time: Math.floor(new Date(s.timestamp).getTime() / 1000),
      value: Number(s.cpu_percent.toFixed(2))
    }))
  );

  const ramSeries = $derived<TimeSeriesPoint[]>(
    samples.map((s) => ({
      time: Math.floor(new Date(s.timestamp).getTime() / 1000),
      value: Number(s.memory_percent.toFixed(2))
    }))
  );

  const formattedPorts = $derived(formatPorts(container.ports));

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      onClose();
    }
  }

  $effect(() => {
    const id = container.id;
    const controller = new AbortController();
    detail = null;
    detailError = null;
    detailLoading = true;
    samples = [];
    lastAppendedTimestamp = '';

    void (async () => {
      try {
        const res = await getContainerDetail(id, controller.signal);
        if (!controller.signal.aborted) {
          detail = res;
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          detailError = err instanceof Error ? err.message : 'Failed to load container details';
        }
      } finally {
        if (!controller.signal.aborted) {
          detailLoading = false;
        }
      }
    })();

    void (async () => {
      try {
        const history = await getContainerMetricsHistory(id, controller.signal);
        if (!controller.signal.aborted && Array.isArray(history.samples)) {
          samples = history.samples.slice(-MAX_HISTORY_POINTS);
          if (samples.length > 0) {
            lastAppendedTimestamp = samples[samples.length - 1].timestamp;
          }
        }
      } catch {
        // Container may be stopped or have no collected history yet.
      }
    })();

    return () => {
      controller.abort();
    };
  });

  $effect(() => {
    const incoming = liveStats;
    if (!incoming || !incoming.timestamp) return;
    if (incoming.timestamp === lastAppendedTimestamp) return;
    lastAppendedTimestamp = incoming.timestamp;

    if (samples.length >= MAX_HISTORY_POINTS) {
      samples = [...samples.slice(samples.length - MAX_HISTORY_POINTS + 1), incoming];
    } else {
      samples.push(incoming);
    }
  });
</script>

<svelte:window onkeydown={handleKeydown} />

<div class="backdrop" role="presentation" onclick={onClose}></div>

<aside
  class="drawer"
  role="dialog"
  aria-modal="true"
  aria-label="Details for {container.name}"
>
  <header class="drawer-header">
    <div class="title-block">
      <div class="title-row">
        <h2>{container.name || shortId(container.id)}</h2>
        <StatusBadge state={container.state} />
      </div>
      <div class="subtitle mono">
        <span>{shortId(container.id)}</span>
        <span class="sep">·</span>
        <span class="img-text" title={container.image}>{container.image}</span>
      </div>
    </div>

    <button type="button" class="close-btn" aria-label="Close drawer" onclick={onClose}>
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M18 6 6 18"></path>
        <path d="m6 6 12 12"></path>
      </svg>
    </button>
  </header>

  <div class="drawer-actions-bar">
    <ContainerActions {container} {readOnly} {pendingAction} {onAction} />
    {#if readOnly}
      <span class="ro-chip">Read-Only Mode</span>
    {/if}
  </div>

  <nav class="drawer-tabs" role="tablist" aria-label="Container detail sections">
    <button
      type="button"
      role="tab"
      aria-selected={activeTab === 'metrics'}
      class:active={activeTab === 'metrics'}
      onclick={() => (activeTab = 'metrics')}
    >
      Overview & Metrics
    </button>
    <button
      type="button"
      role="tab"
      aria-selected={activeTab === 'logs'}
      class:active={activeTab === 'logs'}
      onclick={() => (activeTab = 'logs')}
    >
      Live Logs
    </button>
  </nav>

  <div class="drawer-body" class:logs-mode={activeTab === 'logs'}>
    {#if activeTab === 'metrics'}
      <section class="section">
        <div class="charts-grid">
          <MetricsChart
            title="CPU Usage"
            points={cpuSeries}
            stroke="#38bdf8"
            fill="rgba(56, 189, 248, 0.14)"
            unit="%"
            currentValue={isRunning && latestStats ? formatPercent(latestStats.cpu_percent) : '—'}
          />
          <MetricsChart
            title="Memory Usage"
            points={ramSeries}
            stroke="#2dd4bf"
            fill="rgba(45, 212, 191, 0.14)"
            unit="%"
            currentValue={isRunning && latestStats
              ? `${formatPercent(latestStats.memory_percent)} (${formatBytes(latestStats.memory_usage_bytes)})`
              : '—'}
          />
        </div>
        {#if !isRunning}
          <p class="section-note">
            Container is currently {container.state}. Live metric sampling resumes automatically
            when running.
          </p>
        {/if}
      </section>

      <section class="section">
        <h3>I/O Statistics</h3>
        <div class="io-grid tabular">
          <div class="io-cell">
            <span class="io-label">Network Rx</span>
            <span class="io-val mono">
              {latestStats ? formatBytes(latestStats.net_rx_bytes) : '—'}
            </span>
          </div>
          <div class="io-cell">
            <span class="io-label">Network Tx</span>
            <span class="io-val mono">
              {latestStats ? formatBytes(latestStats.net_tx_bytes) : '—'}
            </span>
          </div>
          <div class="io-cell">
            <span class="io-label">Block Read</span>
            <span class="io-val mono">
              {latestStats ? formatBytes(latestStats.blk_read_bytes) : '—'}
            </span>
          </div>
          <div class="io-cell">
            <span class="io-label">Block Write</span>
            <span class="io-val mono">
              {latestStats ? formatBytes(latestStats.blk_write_bytes) : '—'}
            </span>
          </div>
        </div>
      </section>

      <section class="section">
        <h3>Metadata</h3>
        {#if detailError}
          <p class="error-text">{detailError}</p>
        {/if}
        <dl class="meta-grid">
          <div class="meta-row">
            <dt>Container ID</dt>
            <dd class="mono">{container.id}</dd>
          </div>
          <div class="meta-row">
            <dt>Status</dt>
            <dd>{container.status}</dd>
          </div>
          <div class="meta-row">
            <dt>Created</dt>
            <dd>
              {formatTimestamp(detail?.created ?? container.created)}
              <span class="muted">
                ({formatRelativeTime(detail?.created ?? container.created)})
              </span>
            </dd>
          </div>
          <div class="meta-row">
            <dt>Ports</dt>
            <dd class="mono">
              {#if formattedPorts.length > 0}
                {formattedPorts.join(', ')}
              {:else}
                <span class="muted">None published</span>
              {/if}
            </dd>
          </div>
          <div class="meta-row">
            <dt>Networks</dt>
            <dd>
              {#if detail?.networks && detail.networks.length > 0}
                <div class="net-list">
                  {#each detail.networks as net}
                    <span class="net-chip mono">
                      {net.name}
                      {#if net.ip_address}
                        <span class="muted">· {net.ip_address}</span>
                      {/if}
                    </span>
                  {/each}
                </div>
              {:else if container.networks.length > 0}
                <div class="net-list">
                  {#each container.networks as name}
                    <span class="net-chip mono">{name}</span>
                  {/each}
                </div>
              {:else}
                <span class="muted">None</span>
              {/if}
            </dd>
          </div>
          {#if detail}
            <div class="meta-row">
              <dt>Restart Policy</dt>
              <dd class="mono">
                {detail.restart_policy || 'no'} · restarts: {detail.restart_count}
              </dd>
            </div>
            <div class="meta-row">
              <dt>PID / Exit</dt>
              <dd class="mono tabular">
                PID {detail.pid} · Exit {detail.exit_code}
                {#if detail.oom_killed}
                  <span class="oom-flag">OOMKilled</span>
                {/if}
              </dd>
            </div>
          {:else if detailLoading}
            <div class="meta-row">
              <dt>Runtime</dt>
              <dd class="muted">Loading inspect metadata...</dd>
            </div>
          {/if}
        </dl>
      </section>
    {:else}
      <LogViewer containerId={container.id} />
    {/if}
  </div>
</aside>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    background: rgba(5, 8, 12, 0.62);
    z-index: 40;
  }

  .drawer {
    position: fixed;
    top: 0;
    right: 0;
    bottom: 0;
    width: min(760px, 100vw);
    background: var(--bg-surface);
    border-left: 1px solid var(--border-default);
    box-shadow: var(--shadow-drawer);
    z-index: 50;
    display: flex;
    flex-direction: column;
    animation: slide-in 200ms var(--ease-out);
  }

  @keyframes slide-in {
    from {
      transform: translateX(24px);
      opacity: 0.7;
    }
    to {
      transform: translateX(0);
      opacity: 1;
    }
  }

  .drawer-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    padding: 18px 22px 14px;
    border-bottom: 1px solid var(--border-subtle);
  }

  .title-block {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .title-row {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  h2 {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
    color: var(--text-primary);
  }

  .subtitle {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--text-muted);
    min-width: 0;
  }

  .img-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .close-btn {
    flex-shrink: 0;
    width: 32px;
    height: 32px;
    border-radius: var(--radius-sm);
    border: 1px solid transparent;
    background: transparent;
    color: var(--text-secondary);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }

  .close-btn:hover {
    background: var(--bg-surface-hover);
    color: var(--text-primary);
  }

  .drawer-tabs {
    display: flex;
    gap: 4px;
    padding: 0 22px;
    border-bottom: 1px solid var(--border-subtle);
  }

  .drawer-actions-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 22px;
    border-bottom: 1px solid var(--border-subtle);
    background: rgba(9, 12, 16, 0.35);
    flex-wrap: wrap;
  }

  .ro-chip {
    font-size: 11px;
    font-weight: 600;
    padding: 2px 8px;
    border-radius: 999px;
    color: var(--status-paused);
    background: var(--status-paused-bg);
    border: 1px solid var(--status-paused-border);
  }

  .drawer-tabs button {
    position: relative;
    border: none;
    background: transparent;
    padding: 10px 4px;
    margin-right: 16px;
    font-size: 13px;
    font-weight: 500;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .drawer-tabs button:hover {
    color: var(--text-primary);
  }

  .drawer-tabs button.active {
    color: var(--accent);
  }

  .drawer-tabs button.active::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    bottom: -1px;
    height: 2px;
    background: var(--accent);
  }

  .drawer-body {
    flex: 1 1 auto;
    overflow-y: auto;
    padding: 20px 22px 28px;
    display: flex;
    flex-direction: column;
    gap: 22px;
  }

  .drawer-body.logs-mode {
    overflow: hidden;
    padding-bottom: 18px;
  }

  .section h3 {
    margin: 0 0 10px;
    font-size: 12px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--text-muted);
  }

  .charts-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 12px;
  }

  .section-note {
    margin: 10px 0 0;
    font-size: 12.5px;
    color: var(--text-muted);
  }

  .io-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--bg-inset);
    overflow: hidden;
  }

  .io-cell {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 12px 14px;
    border-right: 1px solid var(--border-subtle);
  }

  .io-cell:last-child {
    border-right: none;
  }

  .io-label {
    font-size: 11px;
    color: var(--text-muted);
  }

  .io-val {
    font-size: 14px;
    font-weight: 600;
    color: var(--text-primary);
  }

  .meta-grid {
    margin: 0;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--bg-inset);
    overflow: hidden;
  }

  .meta-row {
    display: grid;
    grid-template-columns: 140px 1fr;
    gap: 12px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--border-subtle);
    font-size: 12.5px;
  }

  .meta-row:last-child {
    border-bottom: none;
  }

  dt {
    color: var(--text-muted);
    font-weight: 500;
  }

  dd {
    margin: 0;
    color: var(--text-primary);
    word-break: break-all;
  }

  .net-list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .net-chip {
    display: inline-block;
    padding: 2px 7px;
    border-radius: var(--radius-sm);
    font-size: 11.5px;
    background: var(--bg-surface-elevated);
    border: 1px solid var(--border-subtle);
  }

  .muted {
    color: var(--text-muted);
  }

  .error-text {
    margin: 0 0 10px;
    color: var(--status-stopped);
    font-size: 12.5px;
  }

  .oom-flag {
    margin-left: 6px;
    padding: 1px 6px;
    border-radius: 4px;
    font-size: 11px;
    color: var(--status-stopped);
    background: var(--status-stopped-bg);
    border: 1px solid var(--status-stopped-border);
  }

  @media (max-width: 640px) {
    .io-grid {
      grid-template-columns: 1fr 1fr;
    }

    .io-cell:nth-child(2) {
      border-right: none;
    }

    .io-cell:nth-child(1),
    .io-cell:nth-child(2) {
      border-bottom: 1px solid var(--border-subtle);
    }

    .meta-row {
      grid-template-columns: 1fr;
      gap: 3px;
    }
  }
</style>
