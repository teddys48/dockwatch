<script lang="ts">
  import { normalizeStateCategory } from '../utils/format';

  let { state }: { state: string } = $props();

  const category = $derived(normalizeStateCategory(state));
  const label = $derived(state ? state.charAt(0).toUpperCase() + state.slice(1) : 'Unknown');
</script>

<span
  class="status-pill"
  class:running={category === 'running'}
  class:paused={category === 'paused'}
  class:stopped={category === 'stopped'}
>
  <span class="dot" aria-hidden="true"></span>
  {label}
</span>

<style>
  .status-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 2px 8px;
    border-radius: var(--radius-full);
    font-size: 12px;
    font-weight: 500;
    border: 1px solid transparent;
    white-space: nowrap;
  }

  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
    flex-shrink: 0;
  }

  .running {
    color: var(--status-running);
    background: var(--status-running-bg);
    border-color: var(--status-running-border);
  }

  .paused {
    color: var(--status-paused);
    background: var(--status-paused-bg);
    border-color: var(--status-paused-border);
  }

  .stopped {
    color: var(--status-stopped);
    background: var(--status-stopped-bg);
    border-color: var(--status-stopped-border);
  }
</style>
