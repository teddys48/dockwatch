<script lang="ts">
  import type { Alert } from '../api/types';
  import { formatRelativeTime } from '../utils/format';

  let {
    alerts,
    unreadCount = 0,
    onMarkAllRead,
    onInspectContainer
  }: {
    alerts: Alert[];
    unreadCount?: number;
    onMarkAllRead: () => void;
    onInspectContainer: (containerId: string) => void;
  } = $props();

  let open = $state(false);
  let wrapperEl: HTMLDivElement | null = $state(null);

  function togglePopover() {
    open = !open;
    if (open && unreadCount > 0) {
      onMarkAllRead();
    }
  }

  function handleWindowClick(event: MouseEvent) {
    if (!open || !wrapperEl) return;
    if (!wrapperEl.contains(event.target as Node)) {
      open = false;
    }
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && open) {
      open = false;
    }
  }

  function alertTypeLabel(type: Alert['type']): string {
    switch (type) {
      case 'oom':
        return 'OOM';
      case 'die':
        return 'CRASH';
      case 'cpu_threshold':
        return 'CPU';
      case 'mem_threshold':
        return 'MEM';
    }
  }
</script>

<svelte:window onclick={handleWindowClick} onkeydown={handleKeydown} />

<div class="alert-center" bind:this={wrapperEl}>
  <button
    type="button"
    class="bell-btn"
    class:has-unread={unreadCount > 0}
    aria-haspopup="dialog"
    aria-expanded={open}
    aria-label="Alert history ({unreadCount} unread)"
    onclick={togglePopover}
  >
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"></path>
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"></path>
    </svg>
    <span>Alerts</span>
    {#if unreadCount > 0}
      <span class="unread-badge tabular">{unreadCount > 99 ? '99+' : unreadCount}</span>
    {/if}
  </button>

  {#if open}
    <div class="popover" role="dialog" aria-label="Alert history">
      <div class="popover-head">
        <strong>Alert History</strong>
        <span class="count tabular">{alerts.length} recent</span>
      </div>

      {#if alerts.length === 0}
        <div class="empty">
          <p>No alerts triggered yet.</p>
          <span>OOM, crashes, and sustained threshold breaches will appear here.</span>
        </div>
      {:else}
        <ul class="alert-list">
          {#each alerts as alert (alert.id)}
            <li>
              <button
                type="button"
                class="alert-item {alert.severity}"
                onclick={() => {
                  open = false;
                  onInspectContainer(alert.container_id);
                }}
              >
                <div class="item-top">
                  <span class="type-pill {alert.severity}">{alertTypeLabel(alert.type)}</span>
                  <span class="ctr-name mono">{alert.container_name}</span>
                  <span class="time">{formatRelativeTime(alert.timestamp)}</span>
                </div>
                <p class="item-msg">{alert.message}</p>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {/if}
</div>

<style>
  .alert-center {
    position: relative;
  }

  .bell-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 10px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-default);
    background: var(--bg-surface);
    color: var(--text-secondary);
    font-size: 12.5px;
    font-weight: 500;
    cursor: pointer;
    transition: border-color 140ms var(--ease-out), color 140ms var(--ease-out);
  }

  .bell-btn:hover {
    color: var(--text-primary);
    border-color: var(--border-strong);
  }

  .bell-btn.has-unread {
    border-color: var(--status-stopped-border);
    color: #fecaca;
    background: var(--status-stopped-bg);
  }

  .unread-badge {
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    border-radius: 999px;
    background: #ef4444;
    color: #fff;
    font-size: 11px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .popover {
    position: absolute;
    top: calc(100% + 8px);
    right: 0;
    width: min(390px, calc(100vw - 24px));
    max-height: 440px;
    display: flex;
    flex-direction: column;
    border-radius: var(--radius-lg);
    border: 1px solid var(--border-strong);
    background: var(--bg-surface-elevated);
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.55);
    z-index: 60;
    overflow: hidden;
  }

  .popover-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 14px;
    border-bottom: 1px solid var(--border-subtle);
    font-size: 13px;
  }

  .popover-head .count {
    font-size: 11.5px;
    color: var(--text-muted);
  }

  .empty {
    padding: 28px 18px;
    text-align: center;
    color: var(--text-muted);
    font-size: 12.5px;
  }

  .empty p {
    margin: 0 0 4px;
    color: var(--text-secondary);
    font-weight: 500;
  }

  .alert-list {
    list-style: none;
    margin: 0;
    padding: 0;
    overflow-y: auto;
  }

  .alert-list li {
    border-bottom: 1px solid var(--border-subtle);
  }

  .alert-list li:last-child {
    border-bottom: none;
  }

  .alert-item {
    width: 100%;
    text-align: left;
    border: none;
    background: transparent;
    padding: 10px 14px;
    cursor: pointer;
    transition: background 120ms var(--ease-out);
  }

  .alert-item:hover {
    background: var(--bg-surface-hover);
  }

  .item-top {
    display: flex;
    align-items: center;
    gap: 7px;
    margin-bottom: 4px;
  }

  .type-pill {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.04em;
    padding: 1px 6px;
    border-radius: 4px;
  }

  .type-pill.critical {
    color: #fecaca;
    background: var(--status-stopped-bg);
    border: 1px solid var(--status-stopped-border);
  }

  .type-pill.warning {
    color: #fde68a;
    background: var(--status-paused-bg);
    border: 1px solid var(--status-paused-border);
  }

  .ctr-name {
    font-size: 12px;
    font-weight: 600;
    color: var(--text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .time {
    margin-left: auto;
    font-size: 11px;
    color: var(--text-muted);
    white-space: nowrap;
  }

  .item-msg {
    margin: 0;
    font-size: 12px;
    color: var(--text-secondary);
    line-height: 1.4;
  }
</style>
