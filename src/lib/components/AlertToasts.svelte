<script lang="ts">
  import type { Alert } from '../api/types';

  let {
    toasts,
    onDismiss,
    onInspect
  }: {
    toasts: Alert[];
    onDismiss: (id: string) => void;
    onInspect: (containerId: string) => void;
  } = $props();

  function typeLabel(type: Alert['type']): string {
    switch (type) {
      case 'oom':
        return 'OOM Killed';
      case 'die':
        return 'Container Crashed';
      case 'cpu_threshold':
        return 'High CPU Alert';
      case 'mem_threshold':
        return 'High Memory Alert';
    }
  }
</script>

{#if toasts.length > 0}
  <div class="toast-stack" role="region" aria-label="Active alert notifications" aria-live="polite">
    {#each toasts as toast (toast.id)}
      <div class="toast {toast.severity}" role="alert">
        <button
          type="button"
          class="toast-body"
          onclick={() => {
            onInspect(toast.container_id);
            onDismiss(toast.id);
          }}
        >
          <div class="toast-head">
            <span class="dot {toast.severity}"></span>
            <strong>{typeLabel(toast.type)}</strong>
            <span class="ctr mono">{toast.container_name}</span>
          </div>
          <p>{toast.message}</p>
        </button>
        <button
          type="button"
          class="close-btn"
          aria-label="Dismiss notification"
          onclick={() => onDismiss(toast.id)}
        >
          <svg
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
            <path d="M18 6 6 18"></path>
            <path d="m6 6 12 12"></path>
          </svg>
        </button>
      </div>
    {/each}
  </div>
{/if}

<style>
  .toast-stack {
    position: fixed;
    right: 20px;
    bottom: 20px;
    z-index: 80;
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: min(370px, calc(100vw - 32px));
    pointer-events: none;
  }

  .toast {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 11px 12px;
    border-radius: var(--radius-md);
    background: rgba(17, 22, 31, 0.96);
    border: 1px solid var(--border-strong);
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.52);
    backdrop-filter: blur(8px);
    pointer-events: auto;
    animation: slide-up 180ms var(--ease-out);
  }

  .toast.critical {
    border-color: var(--status-stopped-border);
  }

  .toast.warning {
    border-color: var(--status-paused-border);
  }

  @keyframes slide-up {
    from {
      opacity: 0;
      transform: translateY(10px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  .toast-body {
    flex: 1 1 auto;
    min-width: 0;
    text-align: left;
    border: none;
    background: transparent;
    padding: 0;
    cursor: pointer;
  }

  .toast-head {
    display: flex;
    align-items: center;
    gap: 7px;
    margin-bottom: 3px;
    font-size: 12.5px;
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    flex-shrink: 0;
  }

  .dot.critical {
    background: #ef4444;
    box-shadow: 0 0 8px rgba(239, 68, 68, 0.8);
  }

  .dot.warning {
    background: #f59e0b;
    box-shadow: 0 0 8px rgba(245, 158, 11, 0.7);
  }

  .toast-head strong {
    color: var(--text-primary);
  }

  .ctr {
    font-size: 11.5px;
    color: var(--text-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .toast-body p {
    margin: 0;
    font-size: 12px;
    color: var(--text-secondary);
    line-height: 1.4;
  }

  .close-btn {
    flex-shrink: 0;
    width: 24px;
    height: 24px;
    border-radius: var(--radius-sm);
    border: none;
    background: transparent;
    color: var(--text-muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }

  .close-btn:hover {
    color: var(--text-primary);
    background: rgba(148, 163, 184, 0.14);
  }
</style>
