<script lang="ts">
  import type { ContainerAction, ContainerStats, ContainerSummary } from '../api/types';
  import { formatBytes, formatPercent, normalizeStateCategory, shortId } from '../utils/format';
  import ContainerActions from './ContainerActions.svelte';
  import StatusBadge from './StatusBadge.svelte';

  export type StatusFilter = 'all' | 'running' | 'stopped';

  let {
    containers,
    metricsById,
    selectedId = null,
    loading = false,
    readOnly = false,
    pendingActions = {},
    alertedIds = [],
    searchQuery = $bindable(''),
    statusFilter = $bindable<StatusFilter>('all'),
    onSelect,
    onAction
  }: {
    containers: ContainerSummary[];
    metricsById: Record<string, ContainerStats>;
    selectedId?: string | null;
    loading?: boolean;
    readOnly?: boolean;
    pendingActions?: Record<string, ContainerAction>;
    alertedIds?: string[];
    searchQuery?: string;
    statusFilter?: StatusFilter;
    onSelect: (container: ContainerSummary) => void;
    onAction: (container: ContainerSummary, action: ContainerAction) => void;
  } = $props();

  const alertedSet = $derived(new Set(alertedIds));

  const filtered = $derived.by(() => {
    const q = searchQuery.trim().toLowerCase();
    return containers.filter((c) => {
      if (statusFilter === 'running' && normalizeStateCategory(c.state) !== 'running') {
        return false;
      }
      if (statusFilter === 'stopped' && normalizeStateCategory(c.state) !== 'stopped') {
        return false;
      }
      if (q) {
        const hay = `${c.name} ${c.image} ${c.id} ${c.networks.join(' ')}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  });

  const filterCounts = $derived.by(() => {
    let running = 0;
    let stopped = 0;
    for (const c of containers) {
      const cat = normalizeStateCategory(c.state);
      if (cat === 'running') running++;
      if (cat === 'stopped') stopped++;
    }
    return { all: containers.length, running, stopped };
  });

  function clampPercent(value: number): number {
    if (!Number.isFinite(value) || value <= 0) return 0;
    return Math.min(100, value);
  }
</script>

<section class="table-panel" aria-label="Containers">
  <div class="toolbar">
    <div class="filter-group" role="tablist" aria-label="Filter containers by status">
      <button
        type="button"
        role="tab"
        aria-selected={statusFilter === 'all'}
        class="filter-btn"
        class:active={statusFilter === 'all'}
        onclick={() => (statusFilter = 'all')}
      >
        All <span class="tab-count tabular">{filterCounts.all}</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={statusFilter === 'running'}
        class="filter-btn"
        class:active={statusFilter === 'running'}
        onclick={() => (statusFilter = 'running')}
      >
        Running <span class="tab-count tabular">{filterCounts.running}</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={statusFilter === 'stopped'}
        class="filter-btn"
        class:active={statusFilter === 'stopped'}
        onclick={() => (statusFilter = 'stopped')}
      >
        Stopped <span class="tab-count tabular">{filterCounts.stopped}</span>
      </button>
    </div>

    <div class="search-box">
      <svg
        class="search-icon"
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="8"></circle>
        <path d="m21 21-4.3-4.3"></path>
      </svg>
      <input
        type="search"
        bind:value={searchQuery}
        placeholder="Filter by name, image, or network..."
        aria-label="Search containers"
      />
      {#if searchQuery}
        <button
          type="button"
          class="clear-search"
          aria-label="Clear search"
          onclick={() => (searchQuery = '')}
        >
          <svg
            width="13"
            height="13"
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
      {/if}
    </div>
  </div>

  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th class="col-name">Container</th>
          <th class="col-image">Image</th>
          <th class="col-status">Status</th>
          <th class="col-cpu numeric">CPU</th>
          <th class="col-ram numeric">Memory</th>
          <th class="col-net numeric">Network I/O</th>
          <th class="col-networks">Networks</th>
          <th class="col-actions numeric">Actions</th>
        </tr>
      </thead>
      <tbody>
        {#if loading && containers.length === 0}
          {#each [0, 1, 2, 3, 4] as row}
            <tr class="skeleton-row" aria-hidden="true">
              <td><span class="sk sk-name" style="width: {60 + (row % 3) * 12}%"></span></td>
              <td><span class="sk sk-img"></span></td>
              <td><span class="sk sk-pill"></span></td>
              <td class="numeric"><span class="sk sk-num"></span></td>
              <td class="numeric"><span class="sk sk-mem"></span></td>
              <td class="numeric"><span class="sk sk-net"></span></td>
              <td><span class="sk sk-tag"></span></td>
              <td class="numeric"><span class="sk sk-num"></span></td>
            </tr>
          {/each}
        {:else if filtered.length === 0}
          <tr>
            <td colspan="8" class="empty-state">
              {#if containers.length === 0}
                <p class="empty-title">No containers found on this Docker host</p>
                <p class="empty-hint">
                  Start a container with Docker and it will appear here automatically.
                </p>
              {:else}
                <p class="empty-title">No matching containers</p>
                <p class="empty-hint">
                  Adjust the status filter or search query to see other containers.
                </p>
                <button
                  type="button"
                  class="reset-btn"
                  onclick={() => {
                    searchQuery = '';
                    statusFilter = 'all';
                  }}
                >
                  Reset filters
                </button>
              {/if}
            </td>
          </tr>
        {:else}
          {#each filtered as container (container.id)}
            {@const stats = metricsById[container.id]}
            {@const isSelected = selectedId === container.id}
            {@const isRunning = normalizeStateCategory(container.state) === 'running'}
            <tr
              class="data-row"
              class:selected={isSelected}
              tabindex="0"
              aria-selected={isSelected}
              onclick={() => onSelect(container)}
              onkeydown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(container);
                }
              }}
            >
              <td class="col-name">
                <div class="name-cell">
                  <span class="name-line">
                    {#if alertedSet.has(container.id)}
                      <span class="alert-dot" title="Active alert on this container" aria-label="Active alert"></span>
                    {/if}
                    <span class="container-name">{container.name || shortId(container.id)}</span>
                  </span>
                  <span class="container-id mono">{shortId(container.id)}</span>
                </div>
              </td>
              <td class="col-image">
                <span class="image-name mono" title={container.image}>{container.image}</span>
              </td>
              <td class="col-status">
                <StatusBadge state={container.state} />
              </td>
              <td class="col-cpu numeric tabular">
                {#if isRunning && stats}
                  <div class="metric-stack">
                    <span class="mono">{formatPercent(stats.cpu_percent)}</span>
                    <div class="mini-bar" aria-hidden="true">
                      <div
                        class="mini-bar-fill cpu"
                        style="width: {clampPercent(stats.cpu_percent)}%"
                      ></div>
                    </div>
                  </div>
                {:else}
                  <span class="muted">—</span>
                {/if}
              </td>
              <td class="col-ram numeric tabular">
                {#if isRunning && stats}
                  <div class="metric-stack">
                    <span class="mono">
                      {formatBytes(stats.memory_usage_bytes)}
                      <span class="limit">/ {formatBytes(stats.memory_limit_bytes)}</span>
                    </span>
                    <div class="mini-bar" aria-hidden="true">
                      <div
                        class="mini-bar-fill ram"
                        style="width: {clampPercent(stats.memory_percent)}%"
                      ></div>
                    </div>
                  </div>
                {:else}
                  <span class="muted">—</span>
                {/if}
              </td>
              <td class="col-net numeric tabular">
                {#if isRunning && stats}
                  <div class="io-pair mono">
                    <span class="io-rx" title="Received">↓ {formatBytes(stats.net_rx_bytes)}</span>
                    <span class="io-tx" title="Transmitted">↑ {formatBytes(stats.net_tx_bytes)}</span>
                  </div>
                {:else}
                  <span class="muted">—</span>
                {/if}
              </td>
              <td class="col-networks">
                {#if container.networks.length > 0}
                  <div class="net-tags">
                    {#each container.networks.slice(0, 2) as net}
                      <span class="net-tag mono">{net}</span>
                    {/each}
                    {#if container.networks.length > 2}
                      <span class="net-tag extra">+{container.networks.length - 2}</span>
                    {/if}
                  </div>
                {:else}
                  <span class="muted">none</span>
                {/if}
              </td>
              <td class="col-actions numeric">
                <ContainerActions
                  {container}
                  {readOnly}
                  pendingAction={pendingActions[container.id] ?? null}
                  compact
                  {onAction}
                />
              </td>
            </tr>
          {/each}
        {/if}
      </tbody>
    </table>
  </div>
</section>

<style>
  .table-panel {
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-lg);
    overflow: hidden;
  }

  .toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 16px;
    border-bottom: 1px solid var(--border-subtle);
    flex-wrap: wrap;
  }

  .filter-group {
    display: inline-flex;
    align-items: center;
    background: var(--bg-inset);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    padding: 3px;
    gap: 2px;
  }

  .filter-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border: none;
    background: transparent;
    color: var(--text-secondary);
    font-size: 12.5px;
    font-weight: 500;
    padding: 5px 11px;
    border-radius: var(--radius-sm);
    cursor: pointer;
    transition: background 140ms var(--ease-out), color 140ms var(--ease-out);
  }

  .filter-btn:hover {
    color: var(--text-primary);
    background: rgba(148, 163, 184, 0.08);
  }

  .filter-btn.active {
    background: var(--bg-surface-elevated);
    color: var(--text-primary);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
  }

  .tab-count {
    font-size: 11px;
    color: var(--text-muted);
  }

  .filter-btn.active .tab-count {
    color: var(--accent);
  }

  .search-box {
    position: relative;
    display: flex;
    align-items: center;
    min-width: 240px;
    flex: 0 1 320px;
  }

  .search-icon {
    position: absolute;
    left: 10px;
    color: var(--text-muted);
    pointer-events: none;
  }

  .search-box input {
    width: 100%;
    height: 34px;
    padding: 0 30px 0 32px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-default);
    background: var(--bg-inset);
    color: var(--text-primary);
    font-size: 13px;
    transition: border-color 140ms var(--ease-out);
  }

  .search-box input::placeholder {
    color: var(--text-muted);
  }

  .search-box input:focus {
    outline: none;
    border-color: var(--accent);
  }

  .clear-search {
    position: absolute;
    right: 6px;
    width: 22px;
    height: 22px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: none;
    background: transparent;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
    cursor: pointer;
  }

  .clear-search:hover {
    color: var(--text-primary);
    background: rgba(148, 163, 184, 0.14);
  }

  .table-wrap {
    overflow-x: auto;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    text-align: left;
  }

  thead th {
    padding: 10px 16px;
    font-size: 11px;
    font-weight: 600;
    color: var(--text-muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    border-bottom: 1px solid var(--border-subtle);
    white-space: nowrap;
    background: rgba(9, 12, 16, 0.45);
  }

  th.numeric,
  td.numeric {
    text-align: right;
  }

  tbody tr.data-row {
    border-bottom: 1px solid var(--border-subtle);
    cursor: pointer;
    transition: background 120ms var(--ease-out);
  }

  tbody tr.data-row:last-child {
    border-bottom: none;
  }

  tbody tr.data-row:hover {
    background: var(--bg-surface-hover);
  }

  tbody tr.data-row.selected {
    background: var(--bg-surface-selected);
  }

  tbody td {
    padding: 12px 16px;
    vertical-align: middle;
    font-size: 13px;
  }

  .name-cell {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 150px;
  }

  .container-name {
    font-weight: 600;
    color: var(--text-primary);
  }

  .name-line {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .alert-dot {
    width: 7px;
    height: 7px;
    border-radius: 999px;
    background: #ef4444;
    box-shadow: 0 0 8px rgba(239, 68, 68, 0.85);
    flex-shrink: 0;
  }

  .col-actions {
    white-space: nowrap;
  }

  .container-id {
    font-size: 11.5px;
    color: var(--text-muted);
  }

  .col-image {
    max-width: 240px;
  }

  .image-name {
    display: block;
    font-size: 12px;
    color: var(--text-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .metric-stack {
    display: inline-flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 4px;
    min-width: 84px;
    font-size: 12.5px;
  }

  .col-ram .metric-stack {
    min-width: 140px;
  }

  .limit {
    color: var(--text-muted);
    font-size: 11.5px;
  }

  .mini-bar {
    width: 100%;
    height: 3px;
    border-radius: var(--radius-full);
    background: rgba(148, 163, 184, 0.14);
    overflow: hidden;
  }

  .mini-bar-fill {
    height: 100%;
    border-radius: var(--radius-full);
    transition: width 320ms var(--ease-out);
  }

  .mini-bar-fill.cpu {
    background: var(--chart-cpu);
  }

  .mini-bar-fill.ram {
    background: var(--chart-ram);
  }

  .io-pair {
    display: inline-flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 1px;
    font-size: 12px;
    line-height: 1.3;
    white-space: nowrap;
  }

  .io-rx {
    color: var(--text-primary);
  }

  .io-tx {
    color: var(--text-secondary);
  }

  .net-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .net-tag {
    display: inline-block;
    padding: 2px 7px;
    border-radius: var(--radius-sm);
    font-size: 11px;
    background: rgba(148, 163, 184, 0.08);
    border: 1px solid var(--border-subtle);
    color: var(--text-secondary);
    white-space: nowrap;
  }

  .net-tag.extra {
    color: var(--text-muted);
  }

  .muted {
    color: var(--text-muted);
  }

  .empty-state {
    padding: 48px 20px;
    text-align: center;
  }

  .empty-title {
    margin: 0 0 4px;
    font-size: 14px;
    font-weight: 600;
    color: var(--text-primary);
  }

  .empty-hint {
    margin: 0;
    font-size: 13px;
    color: var(--text-muted);
  }

  .reset-btn {
    margin-top: 14px;
    padding: 6px 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-default);
    background: var(--bg-surface-elevated);
    color: var(--text-primary);
    font-size: 12.5px;
    font-weight: 500;
    cursor: pointer;
  }

  .reset-btn:hover {
    border-color: var(--accent-border);
    color: var(--accent);
  }

  .skeleton-row td {
    padding: 16px;
    border-bottom: 1px solid var(--border-subtle);
  }

  .sk {
    display: inline-block;
    height: 12px;
    border-radius: 4px;
    background: rgba(148, 163, 184, 0.12);
    animation: pulse-sk 1.4s ease-in-out infinite;
  }

  .sk-img {
    width: 150px;
  }
  .sk-pill {
    width: 68px;
    height: 20px;
    border-radius: 9999px;
  }
  .sk-num {
    width: 52px;
  }
  .sk-mem {
    width: 108px;
  }
  .sk-net {
    width: 72px;
  }
  .sk-tag {
    width: 64px;
  }

  @keyframes pulse-sk {
    0%,
    100% {
      opacity: 0.45;
    }
    50% {
      opacity: 0.9;
    }
  }
</style>
