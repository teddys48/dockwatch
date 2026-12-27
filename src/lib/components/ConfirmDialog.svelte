<script lang="ts">
  let {
    title,
    description,
    confirmLabel = 'Confirm',
    tone = 'danger',
    busy = false,
    onConfirm,
    onCancel
  }: {
    title: string;
    description: string;
    confirmLabel?: string;
    tone?: 'danger' | 'warn';
    busy?: boolean;
    onConfirm: () => void;
    onCancel: () => void;
  } = $props();

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && !busy) {
      onCancel();
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

<div class="dialog-backdrop" role="presentation" onclick={() => !busy && onCancel()}>
  <div
    class="dialog"
    role="alertdialog"
    aria-modal="true"
    aria-labelledby="confirm-dialog-title"
    aria-describedby="confirm-dialog-desc"
    tabindex="-1"
    onclick={(e) => e.stopPropagation()}
  >
    <div class="dialog-head">
      <div class="icon-badge {tone}" aria-hidden="true">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path>
          <path d="M12 9v4"></path>
          <path d="M12 17h.01"></path>
        </svg>
      </div>
      <div class="head-text">
        <h3 id="confirm-dialog-title">{title}</h3>
        <p id="confirm-dialog-desc">{description}</p>
      </div>
    </div>

    <div class="dialog-actions">
      <button type="button" class="cancel-btn" disabled={busy} onclick={onCancel}>
        Cancel
      </button>
      <button type="button" class="confirm-btn {tone}" disabled={busy} onclick={onConfirm}>
        {#if busy}
          <span class="spinner" aria-hidden="true"></span>
        {/if}
        <span>{confirmLabel}</span>
      </button>
    </div>
  </div>
</div>

<style>
  .dialog-backdrop {
    position: fixed;
    inset: 0;
    z-index: 90;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: rgba(5, 8, 12, 0.72);
    backdrop-filter: blur(4px);
  }

  .dialog {
    width: min(440px, 100%);
    background: var(--bg-surface-elevated);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-lg);
    padding: 20px;
    box-shadow: 0 20px 52px rgba(0, 0, 0, 0.6);
    animation: pop-in 160ms var(--ease-out);
  }

  @keyframes pop-in {
    from {
      opacity: 0;
      transform: translateY(8px) scale(0.98);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  .dialog-head {
    display: flex;
    align-items: flex-start;
    gap: 12px;
  }

  .icon-badge {
    width: 36px;
    height: 36px;
    border-radius: var(--radius-md);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .icon-badge.danger {
    color: var(--status-stopped);
    background: var(--status-stopped-bg);
    border: 1px solid var(--status-stopped-border);
  }

  .icon-badge.warn {
    color: var(--status-paused);
    background: var(--status-paused-bg);
    border: 1px solid var(--status-paused-border);
  }

  .head-text h3 {
    margin: 0 0 6px;
    font-size: 15px;
    font-weight: 600;
    color: var(--text-primary);
  }

  .head-text p {
    margin: 0;
    font-size: 13px;
    color: var(--text-secondary);
    line-height: 1.5;
  }

  .dialog-actions {
    margin-top: 20px;
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  .cancel-btn,
  .confirm-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 34px;
    padding: 0 14px;
    border-radius: var(--radius-md);
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
  }

  .cancel-btn {
    border: 1px solid var(--border-default);
    background: var(--bg-surface);
    color: var(--text-secondary);
  }

  .cancel-btn:hover:not(:disabled) {
    color: var(--text-primary);
    border-color: var(--border-strong);
  }

  .confirm-btn.danger {
    border: 1px solid var(--status-stopped-border);
    background: rgba(239, 68, 68, 0.22);
    color: #fecaca;
  }

  .confirm-btn.danger:hover:not(:disabled) {
    background: rgba(239, 68, 68, 0.34);
  }

  .confirm-btn.warn {
    border: 1px solid var(--status-paused-border);
    background: rgba(245, 158, 11, 0.22);
    color: #fde68a;
  }

  .confirm-btn.warn:hover:not(:disabled) {
    background: rgba(245, 158, 11, 0.32);
  }

  .cancel-btn:disabled,
  .confirm-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .spinner {
    width: 12px;
    height: 12px;
    border-radius: 999px;
    border: 2px solid currentColor;
    border-top-color: transparent;
    animation: spin 0.75s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
