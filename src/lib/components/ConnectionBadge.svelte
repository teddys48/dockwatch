<script lang="ts">
  import type { StreamStatus } from '../api/types';

  let {
    status,
    label
  }: {
    status: StreamStatus;
    label?: string;
  } = $props();

  const text = $derived.by(() => {
    if (status === 'connected') return label ? `${label} Live` : 'Live';
    if (status === 'reconnecting') return 'Reconnecting';
    return 'Disconnected';
  });
</script>

<span
  class="badge"
  class:connected={status === 'connected'}
  class:reconnecting={status === 'reconnecting'}
  class:disconnected={status === 'disconnected'}
  role="status"
  aria-live="polite"
>
  <span class="dot" aria-hidden="true"></span>
  <span>{text}</span>
</span>

<style>
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border-radius: var(--radius-full);
    font-size: 12px;
    font-weight: 500;
    border: 1px solid var(--border-default);
    background: var(--bg-surface-elevated);
    color: var(--text-secondary);
    white-space: nowrap;
  }

  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: currentColor;
  }

  .connected {
    color: var(--status-running);
    background: var(--status-running-bg);
    border-color: var(--status-running-border);
  }

  .connected .dot {
    animation: pulse 2.2s ease-in-out infinite;
  }

  .reconnecting {
    color: var(--status-paused);
    background: var(--status-paused-bg);
    border-color: var(--status-paused-border);
  }

  .disconnected {
    color: var(--status-stopped);
    background: var(--status-stopped-bg);
    border-color: var(--status-stopped-border);
  }

  @keyframes pulse {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.45;
    }
  }
</style>
