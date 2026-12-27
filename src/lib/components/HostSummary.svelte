<script lang="ts">
  import type { SystemInfo } from '../api/types';
  import { formatBytes } from '../utils/format';

  let {
    info,
    loading = false,
    counts
  }: {
    info: SystemInfo | null;
    loading?: boolean;
    counts: { total: number; running: number; paused: number; stopped: number };
  } = $props();
</script>

<section class="summary-bar" aria-label="Host summary">
  <div class="metric-cell host-cell">
    <span class="label">Host</span>
    {#if loading && !info}
      <span class="skeleton wide"></span>
      <span class="skeleton sub"></span>
    {:else if info}
      <span class="value host-name">{info.hostname}</span>
      <span class="sub mono">{info.os} · {info.architecture}</span>
    {:else}
      <span class="value muted">—</span>
      <span class="sub">Unavailable</span>
    {/if}
  </div>

  <div class="divider" aria-hidden="true"></div>

  <div class="metric-cell">
    <span class="label">Docker</span>
    {#if loading && !info}
      <span class="skeleton mid"></span>
      <span class="skeleton sub"></span>
    {:else if info}
      <span class="value mono tabular">v{info.docker_version}</span>
      <span class="sub">cgroup v{info.cgroup_version || '?'}</span>
    {:else}
      <span class="value muted">—</span>
      <span class="sub">—</span>
    {/if}
  </div>

  <div class="divider" aria-hidden="true"></div>

  <div class="metric-cell">
    <span class="label">Host Capacity</span>
    {#if loading && !info}
      <span class="skeleton mid"></span>
      <span class="skeleton sub"></span>
    {:else if info}
      <span class="value tabular">{info.total_cpu} CPU · {formatBytes(info.total_ram_bytes)}</span>
      <span class="sub mono">{info.kernel_version}</span>
    {:else}
      <span class="value muted">—</span>
      <span class="sub">—</span>
    {/if}
  </div>

  <div class="divider" aria-hidden="true"></div>

  <div class="metric-cell counts-cell">
    <span class="label">Containers</span>
    <div class="counts-row tabular">
      <span class="count-item running">
        <span class="count-dot" aria-hidden="true"></span>
        <strong>{counts.running}</strong> running
      </span>
      <span class="count-item paused">
        <span class="count-dot" aria-hidden="true"></span>
        <strong>{counts.paused}</strong> paused
      </span>
      <span class="count-item stopped">
        <span class="count-dot" aria-hidden="true"></span>
        <strong>{counts.stopped}</strong> stopped
      </span>
    </div>
    <span class="sub tabular">{counts.total} total indexed</span>
  </div>
</section>

<style>
  .summary-bar {
    display: flex;
    align-items: stretch;
    gap: 0;
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-lg);
    overflow: hidden;
  }

  .metric-cell {
    flex: 1 1 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 3px;
    padding: 14px 18px;
  }

  .host-cell {
    flex: 1.25 1 0;
  }

  .counts-cell {
    flex: 1.35 1 0;
  }

  .divider {
    width: 1px;
    background: var(--border-subtle);
    align-self: stretch;
    flex-shrink: 0;
  }

  .label {
    font-size: 11px;
    font-weight: 500;
    color: var(--text-muted);
    letter-spacing: 0.03em;
    text-transform: uppercase;
  }

  .value {
    font-size: 15px;
    font-weight: 600;
    color: var(--text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .value.muted {
    color: var(--text-muted);
  }

  .sub {
    font-size: 12px;
    color: var(--text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .counts-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    font-size: 13px;
    color: var(--text-secondary);
  }

  .count-item {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
  }

  .count-item strong {
    font-weight: 600;
    color: var(--text-primary);
  }

  .count-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }

  .count-item.running .count-dot {
    background: var(--status-running);
  }

  .count-item.paused .count-dot {
    background: var(--status-paused);
  }

  .count-item.stopped .count-dot {
    background: var(--status-stopped);
  }

  .skeleton {
    display: inline-block;
    height: 14px;
    border-radius: 4px;
    background: linear-gradient(
      90deg,
      rgba(148, 163, 184, 0.08) 25%,
      rgba(148, 163, 184, 0.16) 50%,
      rgba(148, 163, 184, 0.08) 75%
    );
    background-size: 200% 100%;
    animation: shimmer 1.4s ease-in-out infinite;
  }

  .skeleton.wide {
    width: 72%;
  }

  .skeleton.mid {
    width: 58%;
  }

  .skeleton.sub {
    height: 11px;
    width: 48%;
    margin-top: 2px;
  }

  @keyframes shimmer {
    0% {
      background-position: 200% 0;
    }
    100% {
      background-position: -200% 0;
    }
  }

  @media (max-width: 960px) {
    .summary-bar {
      display: grid;
      grid-template-columns: 1fr 1fr;
    }

    .divider {
      display: none;
    }

    .metric-cell {
      border-bottom: 1px solid var(--border-subtle);
    }

    .metric-cell:nth-child(odd) {
      border-right: 1px solid var(--border-subtle);
    }
  }

  @media (max-width: 560px) {
    .summary-bar {
      grid-template-columns: 1fr;
    }

    .metric-cell:nth-child(odd) {
      border-right: none;
    }
  }
</style>
