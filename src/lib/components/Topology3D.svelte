<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import type { ContainerStats, ContainerSummary } from '../api/types';
  import {
    extractActiveNetworks,
    filterContainersByNetwork,
    getNetworkColor,
    HIGH_THRESHOLD_PERCENT
  } from '../three/layout';
  import { TopologyScene } from '../three/TopologyScene';
  import type { HoverInfo, MetricMode } from '../three/types';
  import { formatPercent } from '../utils/format';

  let {
    containers,
    metricsById,
    selectedId = null,
    alertedIds = [],
    onSelect,
    onSwitchToTable
  }: {
    containers: ContainerSummary[];
    metricsById: Record<string, ContainerStats>;
    selectedId?: string | null;
    alertedIds?: string[];
    onSelect: (container: ContainerSummary) => void;
    onSwitchToTable: () => void;
  } = $props();

  let viewportEl: HTMLDivElement | null = $state(null);
  let metricMode = $state<MetricMode>('cpu');
  let networkFilter = $state<string>('all');
  let webglFallbackReason = $state<string | null>(null);
  let hoverInfo = $state<HoverInfo | null>(null);
  let edgeCount = $state(0);

  // Non-reactive reference: never store Three.js / controller instances inside $state.
  let sceneController: TopologyScene | null = null;
  let lastViewportWidth = 0;
  let lastViewportHeight = 0;

  const availableNetworks = $derived(extractActiveNetworks(containers));

  const visibleContainers = $derived(filterContainersByNetwork(containers, networkFilter));

  const networkCount = $derived(
    networkFilter === 'all' ? availableNetworks.length : availableNetworks.includes(networkFilter) ? 1 : 0
  );

  // If the currently filtered network disappears after a container destroy event, reset to 'all'.
  $effect(() => {
    if (networkFilter !== 'all' && !availableNetworks.includes(networkFilter)) {
      networkFilter = 'all';
    }
  });

  // Sync container list & network filter to Three.js controller without recreating the scene.
  $effect(() => {
    const list = containers;
    const filter = networkFilter;
    if (!sceneController) return;
    sceneController.syncContainers(list, filter);
    edgeCount = sceneController.getEdgeCount();
  });

  // Push SSE metric updates directly to controller (smooth lerp inside rAF).
  $effect(() => {
    const metrics = metricsById;
    if (!sceneController) return;
    sceneController.updateMetrics(metrics);
  });

  // Sync CPU | RAM metric mode toggle.
  $effect(() => {
    const mode = metricMode;
    if (!sceneController) return;
    sceneController.setMetricMode(mode);
  });

  // Sync externally selected container (e.g. closing drawer clears highlight).
  $effect(() => {
    const id = selectedId;
    if (!sceneController) return;
    sceneController.setSelectedContainer(id);
  });

  // Sync active alerts so affected containers pulse red in the 3D scene.
  $effect(() => {
    const ids = alertedIds;
    if (!sceneController) return;
    sceneController.setAlertedContainers(ids);
  });

  function formatNetworkHex(name: string): string {
    return `#${getNetworkColor(name).toString(16).padStart(6, '0')}`;
  }

  function handleResetCamera() {
    sceneController?.resetCamera();
  }

  const tooltipStyle = $derived.by(() => {
    if (!hoverInfo) return '';
    const offsetX = 16;
    const offsetY = 14;
    const maxW = Math.max(lastViewportWidth - 220, 12);
    const maxH = Math.max(lastViewportHeight - 130, 12);
    const left = Math.min(Math.max(hoverInfo.screenX + offsetX, 12), maxW);
    const top = Math.min(Math.max(hoverInfo.screenY + offsetY, 12), maxH);
    return `left: ${left}px; top: ${top}px;`;
  });

  const visualStateLabel: Record<HoverInfo['visualState'], string> = {
    running: 'Running',
    high: `High Load (≥${HIGH_THRESHOLD_PERCENT}%)`,
    error: 'Error / OOM',
    paused: 'Paused',
    stopped: 'Stopped'
  };

  onMount(() => {
    if (!viewportEl) return;

    if (!TopologyScene.isWebGLAvailable()) {
      webglFallbackReason =
        'WebGL is not supported or is disabled in this browser environment.';
      return;
    }

    lastViewportWidth = viewportEl.clientWidth;
    lastViewportHeight = viewportEl.clientHeight;

    try {
      sceneController = new TopologyScene(viewportEl, {
        onHover: (info) => {
          if (info && viewportEl) {
            lastViewportWidth = viewportEl.clientWidth;
            lastViewportHeight = viewportEl.clientHeight;
          }
          hoverInfo = info;
        },
        onSelect: (containerId) => {
          const match = containers.find((c) => c.id === containerId);
          if (match) {
            onSelect(match);
          }
        },
        onContextLost: () => {
          webglFallbackReason =
            'The WebGL graphics context was lost. Return to the 2D table or reload the view to restore rendering.';
          hoverInfo = null;
        }
      });

      sceneController.syncContainers(containers, networkFilter);
      sceneController.updateMetrics(metricsById);
      sceneController.setMetricMode(metricMode);
      sceneController.setAlertedContainers(alertedIds);
      sceneController.setSelectedContainer(selectedId);
      edgeCount = sceneController.getEdgeCount();
    } catch (err) {
      webglFallbackReason =
        err instanceof Error
          ? err.message
          : 'Unable to initialize the 3D WebGL renderer on this device.';
    }
  });

  onDestroy(() => {
    hoverInfo = null;
    sceneController?.dispose();
    sceneController = null;
  });
</script>

<section class="topology-shell" aria-label="3D Container Topology">
  {#if webglFallbackReason}
    <div class="fallback" role="alert">
      <div class="fallback-icon" aria-hidden="true">
        <svg
          width="26"
          height="26"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path>
          <path d="M12 9v4"></path>
          <path d="M12 17h.01"></path>
        </svg>
      </div>
      <h2>3D View Unavailable</h2>
      <p>{webglFallbackReason}</p>
      <button type="button" class="primary-btn" onclick={onSwitchToTable}>
        Return to 2D Table
      </button>
    </div>
  {:else}
    <div class="canvas-stage" bind:this={viewportEl}></div>

    <!-- Top-left HUD controls -->
    <div class="hud hud-top-left" role="toolbar" aria-label="3D topology controls">
      <div class="segmented" role="group" aria-label="Node height metric">
        <button
          type="button"
          class:active={metricMode === 'cpu'}
          aria-pressed={metricMode === 'cpu'}
          onclick={() => (metricMode = 'cpu')}
        >
          CPU
        </button>
        <button
          type="button"
          class:active={metricMode === 'ram'}
          aria-pressed={metricMode === 'ram'}
          onclick={() => (metricMode = 'ram')}
        >
          RAM
        </button>
      </div>

      <label class="select-wrap">
        <span class="sr-only">Filter Docker network</span>
        <select bind:value={networkFilter} aria-label="Filter Docker network">
          <option value="all">All networks ({availableNetworks.length})</option>
          {#each availableNetworks as net (net)}
            <option value={net}>{net}</option>
          {/each}
        </select>
      </label>

      <button type="button" class="hud-btn" onclick={handleResetCamera} title="Reset camera view">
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
          <path d="M3 12a9 9 0 1 0 3-6.7L3 8"></path>
          <path d="M3 3v5h5"></path>
        </svg>
        <span>Reset Camera</span>
      </button>
    </div>

    <!-- Top-right telemetry summary -->
    <div class="hud hud-top-right mono tabular" aria-live="polite">
      <span>{visibleContainers.length} nodes</span>
      <span class="sep">·</span>
      <span>{networkCount} net</span>
      <span class="sep">·</span>
      <span>{edgeCount} links</span>
    </div>

    <!-- Empty state overlay -->
    {#if visibleContainers.length === 0}
      <div class="empty-overlay">
        <p>No containers match the current network view.</p>
        {#if networkFilter !== 'all'}
          <button type="button" class="hud-btn" onclick={() => (networkFilter = 'all')}>
            Show all networks
          </button>
        {/if}
      </div>
    {/if}

    <!-- Bottom-left status & network legend -->
    <div class="hud hud-bottom-left" aria-label="Color legend">
      <span class="legend-item">
        <span class="swatch running"></span>
        Running
      </span>
      <span class="legend-item">
        <span class="swatch high"></span>
        {metricMode.toUpperCase()} &ge; {HIGH_THRESHOLD_PERCENT}%
      </span>
      <span class="legend-item">
        <span class="swatch error"></span>
        OOM / Error
      </span>
      <span class="legend-item">
        <span class="swatch stopped"></span>
        Stopped / Paused
      </span>
      {#if availableNetworks.length > 0 && networkFilter !== 'all'}
        <span class="legend-item">
          <span
            class="line-swatch"
            style={`background: ${formatNetworkHex(networkFilter)};`}
          ></span>
          {networkFilter}
        </span>
      {/if}
    </div>

    <!-- Bottom-right interaction hint -->
    <div class="hud hud-bottom-right">
      Drag to orbit · Scroll to zoom · Click node to inspect
    </div>

    <!-- Raycasting floating tooltip -->
    {#if hoverInfo}
      <div class="tooltip" style={tooltipStyle} role="tooltip">
        <div class="tooltip-head">
          <span class={`status-dot ${hoverInfo.visualState}`}></span>
          <strong class="mono">{hoverInfo.container.name}</strong>
        </div>
        <div class="tooltip-state">
          {visualStateLabel[hoverInfo.visualState]} · {hoverInfo.container.state}
        </div>
        <div class="tooltip-metrics mono tabular">
          <div>
            <span class="k">CPU</span>
            <span class="v">{formatPercent(hoverInfo.stats?.cpu_percent)}</span>
          </div>
          <div>
            <span class="k">RAM</span>
            <span class="v">{formatPercent(hoverInfo.stats?.memory_percent)}</span>
          </div>
        </div>
      </div>
    {/if}
  {/if}
</section>

<style>
  .topology-shell {
    position: relative;
    width: 100%;
    height: clamp(460px, calc(100vh - 230px), 780px);
    min-height: 460px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--border-subtle);
    background: var(--bg-canvas);
    overflow: hidden;
  }

  .canvas-stage {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .hud {
    position: absolute;
    z-index: 5;
    display: flex;
    align-items: center;
    gap: 8px;
    pointer-events: auto;
  }

  .hud-top-left {
    top: 12px;
    left: 12px;
    flex-wrap: wrap;
    max-width: calc(100% - 220px);
  }

  .hud-top-right {
    top: 12px;
    right: 12px;
    padding: 6px 10px;
    border-radius: var(--radius-md);
    background: rgba(17, 22, 31, 0.84);
    border: 1px solid var(--border-subtle);
    backdrop-filter: blur(8px);
    font-size: 11.5px;
    color: var(--text-secondary);
    pointer-events: none;
  }

  .sep {
    color: var(--text-muted);
  }

  .segmented {
    display: inline-flex;
    padding: 2px;
    border-radius: var(--radius-md);
    background: rgba(17, 22, 31, 0.86);
    border: 1px solid var(--border-default);
    backdrop-filter: blur(8px);
    gap: 2px;
  }

  .segmented button {
    border: none;
    background: transparent;
    color: var(--text-secondary);
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.03em;
    padding: 5px 11px;
    border-radius: var(--radius-sm);
    cursor: pointer;
    transition: background 140ms var(--ease-out), color 140ms var(--ease-out);
  }

  .segmented button:hover {
    color: var(--text-primary);
  }

  .segmented button.active {
    background: var(--accent-soft);
    color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent-border);
  }

  .select-wrap select {
    height: 30px;
    padding: 0 10px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-default);
    background: rgba(17, 22, 31, 0.86);
    backdrop-filter: blur(8px);
    color: var(--text-primary);
    font-size: 12px;
    cursor: pointer;
  }

  .select-wrap select:hover {
    border-color: var(--border-strong);
  }

  .hud-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 10px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-default);
    background: rgba(17, 22, 31, 0.86);
    backdrop-filter: blur(8px);
    color: var(--text-secondary);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    transition: color 140ms var(--ease-out), border-color 140ms var(--ease-out);
  }

  .hud-btn:hover {
    color: var(--text-primary);
    border-color: var(--accent-border);
  }

  .hud-bottom-left {
    bottom: 12px;
    left: 12px;
    flex-wrap: wrap;
    gap: 12px;
    padding: 6px 12px;
    border-radius: var(--radius-md);
    background: rgba(17, 22, 31, 0.82);
    border: 1px solid var(--border-subtle);
    backdrop-filter: blur(8px);
    font-size: 11.5px;
    color: var(--text-secondary);
    pointer-events: none;
  }

  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }

  .swatch {
    width: 8px;
    height: 8px;
    border-radius: 2px;
  }

  .swatch.running {
    background: var(--status-running);
    box-shadow: 0 0 6px rgba(45, 212, 191, 0.55);
  }

  .swatch.high {
    background: var(--status-paused);
    box-shadow: 0 0 6px rgba(245, 158, 11, 0.55);
  }

  .swatch.error {
    background: var(--status-stopped);
    box-shadow: 0 0 6px rgba(239, 68, 68, 0.55);
  }

  .swatch.stopped {
    background: #475569;
  }

  .line-swatch {
    width: 14px;
    height: 2px;
    border-radius: 999px;
  }

  .hud-bottom-right {
    bottom: 12px;
    right: 12px;
    padding: 6px 10px;
    border-radius: var(--radius-md);
    background: rgba(11, 14, 19, 0.65);
    border: 1px solid var(--border-subtle);
    font-size: 11px;
    color: var(--text-muted);
    pointer-events: none;
  }

  .empty-overlay {
    position: absolute;
    inset: 0;
    z-index: 4;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    pointer-events: auto;
    color: var(--text-secondary);
    font-size: 13px;
  }

  .empty-overlay p {
    margin: 0;
    padding: 8px 14px;
    border-radius: var(--radius-md);
    background: rgba(17, 22, 31, 0.85);
    border: 1px solid var(--border-subtle);
  }

  .tooltip {
    position: absolute;
    z-index: 10;
    min-width: 185px;
    max-width: 240px;
    padding: 10px 12px;
    border-radius: var(--radius-md);
    background: rgba(17, 22, 31, 0.94);
    border: 1px solid var(--border-strong);
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5);
    backdrop-filter: blur(10px);
    pointer-events: none;
  }

  .tooltip-head {
    display: flex;
    align-items: center;
    gap: 7px;
    margin-bottom: 3px;
  }

  .tooltip-head strong {
    font-size: 12.5px;
    color: var(--text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .status-dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    flex-shrink: 0;
  }

  .status-dot.running {
    background: var(--status-running);
  }

  .status-dot.high {
    background: var(--status-paused);
  }

  .status-dot.error {
    background: var(--status-stopped);
  }

  .status-dot.paused {
    background: #fbbf24;
  }

  .status-dot.stopped {
    background: #64748b;
  }

  .tooltip-state {
    font-size: 11px;
    color: var(--text-muted);
    margin-bottom: 8px;
    text-transform: capitalize;
  }

  .tooltip-metrics {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    padding-top: 7px;
    border-top: 1px solid var(--border-subtle);
  }

  .tooltip-metrics .k {
    display: block;
    font-size: 10px;
    letter-spacing: 0.04em;
    color: var(--text-muted);
  }

  .tooltip-metrics .v {
    font-size: 12.5px;
    font-weight: 600;
    color: var(--text-primary);
  }

  .fallback {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 36px 24px;
    background: var(--bg-surface);
  }

  .fallback-icon {
    width: 52px;
    height: 52px;
    border-radius: var(--radius-md);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--status-paused);
    background: var(--status-paused-bg);
    border: 1px solid var(--status-paused-border);
    margin-bottom: 14px;
  }

  .fallback h2 {
    margin: 0 0 8px;
    font-size: 17px;
    font-weight: 600;
    color: var(--text-primary);
  }

  .fallback p {
    margin: 0;
    max-width: 48ch;
    font-size: 13px;
    color: var(--text-secondary);
    line-height: 1.55;
  }

  .primary-btn {
    margin-top: 20px;
    padding: 8px 16px;
    border-radius: var(--radius-md);
    border: 1px solid var(--accent-border);
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    transition: background 140ms var(--ease-out);
  }

  .primary-btn:hover {
    background: rgba(56, 189, 248, 0.22);
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  @media (max-width: 760px) {
    .hud-top-right,
    .hud-bottom-right {
      display: none;
    }

    .hud-top-left {
      max-width: calc(100% - 24px);
    }
  }
</style>
