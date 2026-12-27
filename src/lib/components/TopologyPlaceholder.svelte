<script lang="ts">
  let { onSwitchToTable }: { onSwitchToTable: () => void } = $props();
</script>

<section class="placeholder" aria-label="3D Topology placeholder">
  <div class="icon-wrap" aria-hidden="true">
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d="M12 2 2 7l10 5 10-5-10-5Z"></path>
      <path d="m2 17 10 5 10-5"></path>
      <path d="m2 12 10 5 10-5"></path>
    </svg>
  </div>

  <h2>3D Topology — Coming in Phase 4</h2>
  <p>
    Interactive Three.js visualization mapping containers across Docker networks with real-time
    SSE telemetry will live here. Engine code will be lazily loaded in its own chunk inside
    <code class="mono">web/src/lib/three/</code>.
  </p>

  <button type="button" class="back-btn" onclick={onSwitchToTable}>
    Return to 2D Table
  </button>
</section>

<style>
  .placeholder {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 72px 24px;
    background: var(--bg-surface);
    border: 1px dashed var(--border-default);
    border-radius: var(--radius-lg);
    min-height: 360px;
  }

  .icon-wrap {
    width: 56px;
    height: 56px;
    border-radius: var(--radius-md);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--accent);
    background: var(--accent-soft);
    border: 1px solid var(--accent-border);
    margin-bottom: 18px;
  }

  h2 {
    margin: 0 0 8px;
    font-size: 18px;
    font-weight: 600;
    color: var(--text-primary);
  }

  p {
    margin: 0;
    max-width: 52ch;
    font-size: 13.5px;
    color: var(--text-secondary);
    line-height: 1.55;
  }

  code {
    font-size: 12.5px;
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--bg-inset);
    border: 1px solid var(--border-subtle);
    color: var(--text-primary);
  }

  .back-btn {
    margin-top: 22px;
    padding: 8px 16px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-default);
    background: var(--bg-surface-elevated);
    color: var(--text-primary);
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    transition: border-color 140ms var(--ease-out), color 140ms var(--ease-out);
  }

  .back-btn:hover {
    border-color: var(--accent-border);
    color: var(--accent);
  }
</style>
