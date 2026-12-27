<script lang="ts">
  import type { ContainerAction, ContainerSummary } from '../api/types';
  import { normalizeStateCategory } from '../utils/format';

  let {
    container,
    readOnly = false,
    pendingAction = null,
    compact = false,
    onAction
  }: {
    container: ContainerSummary;
    readOnly?: boolean;
    pendingAction?: ContainerAction | null;
    compact?: boolean;
    onAction: (container: ContainerSummary, action: ContainerAction) => void;
  } = $props();

  const category = $derived(normalizeStateCategory(container.state));
  const isBusy = $derived(pendingAction !== null);

  interface ActionDef {
    action: ContainerAction;
    label: string;
    tone: 'default' | 'primary' | 'danger' | 'warn';
    title: string;
  }

  const actions = $derived.by<ActionDef[]>(() => {
    if (category === 'running') {
      return [
        {
          action: 'pause',
          label: 'Pause',
          tone: 'warn',
          title: 'Pause container processes'
        },
        {
          action: 'restart',
          label: 'Restart',
          tone: 'default',
          title: 'Restart container'
        },
        {
          action: 'stop',
          label: 'Stop',
          tone: 'danger',
          title: 'Stop container gracefully (10s timeout)'
        }
      ];
    }
    if (category === 'paused') {
      return [
        {
          action: 'unpause',
          label: 'Unpause',
          tone: 'primary',
          title: 'Resume paused container'
        },
        {
          action: 'stop',
          label: 'Stop',
          tone: 'danger',
          title: 'Stop container gracefully (10s timeout)'
        }
      ];
    }
    return [
      {
        action: 'start',
        label: 'Start',
        tone: 'primary',
        title: 'Start container'
      }
    ];
  });

  function handleClick(event: MouseEvent, action: ContainerAction) {
    event.stopPropagation();
    if (readOnly || isBusy) return;
    onAction(container, action);
  }
</script>

<div class="actions-group" class:compact role="group" aria-label="Container controls for {container.name}">
  {#each actions as item (item.action)}
    {@const isThisPending = pendingAction === item.action}
    <button
      type="button"
      class="action-btn {item.tone}"
      class:loading={isThisPending}
      disabled={readOnly || isBusy}
      title={readOnly ? 'Disabled in Read-Only Mode' : item.title}
      aria-label="{item.label} {container.name}"
      onclick={(e) => handleClick(e, item.action)}
    >
      {#if isThisPending}
        <span class="btn-spinner" aria-hidden="true"></span>
      {:else if item.action === 'start' || item.action === 'unpause'}
        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <polygon points="6 4 20 12 6 20 6 4"></polygon>
        </svg>
      {:else if item.action === 'pause'}
        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <rect x="6" y="4" width="4" height="16" rx="1"></rect>
          <rect x="14" y="4" width="4" height="16" rx="1"></rect>
        </svg>
      {:else if item.action === 'stop'}
        <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="2"></rect>
        </svg>
      {:else}
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"></path>
          <path d="M21 3v5h-5"></path>
        </svg>
      {/if}
      {#if !compact}
        <span>{item.label}</span>
      {/if}
    </button>
  {/each}
</div>

<style>
  .actions-group {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .actions-group.compact {
    gap: 4px;
    flex-wrap: nowrap;
  }

  .action-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    height: 28px;
    padding: 0 9px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-default);
    background: var(--bg-surface-elevated);
    color: var(--text-secondary);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    transition: background 140ms var(--ease-out), border-color 140ms var(--ease-out),
      color 140ms var(--ease-out);
  }

  .compact .action-btn {
    width: 26px;
    height: 26px;
    padding: 0;
  }

  .action-btn:hover:not(:disabled) {
    color: var(--text-primary);
    border-color: var(--border-strong);
    background: var(--bg-surface-hover);
  }

  .action-btn.primary:hover:not(:disabled) {
    color: var(--status-running);
    border-color: var(--status-running-border);
    background: var(--status-running-bg);
  }

  .action-btn.warn:hover:not(:disabled) {
    color: var(--status-paused);
    border-color: var(--status-paused-border);
    background: var(--status-paused-bg);
  }

  .action-btn.danger:hover:not(:disabled) {
    color: var(--status-stopped);
    border-color: var(--status-stopped-border);
    background: var(--status-stopped-bg);
  }

  .action-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .action-btn.loading {
    opacity: 0.85;
    cursor: wait;
  }

  .btn-spinner {
    width: 11px;
    height: 11px;
    border-radius: 999px;
    border: 2px solid currentColor;
    border-top-color: transparent;
    animation: btn-spin 0.7s linear infinite;
  }

  @keyframes btn-spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
