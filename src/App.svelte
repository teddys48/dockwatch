<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { getAlerts, getContainers, getSystemInfo, runContainerAction } from './lib/api/client';
  import {
    subscribeAlertsStream,
    subscribeEventsStream,
    subscribeMetricsStream,
    type SSEConnection
  } from './lib/api/sse';
  import type {
    Alert,
    ContainerAction,
    ContainerStats,
    ContainerSummary,
    DockerEvent,
    StreamStatus,
    SystemInfo
  } from './lib/api/types';
  import AlertCenter from './lib/components/AlertCenter.svelte';
  import AlertToasts from './lib/components/AlertToasts.svelte';
  import ConfirmDialog from './lib/components/ConfirmDialog.svelte';
  import ConnectionBadge from './lib/components/ConnectionBadge.svelte';
  import ContainerDrawer from './lib/components/ContainerDrawer.svelte';
  import ContainerTable, { type StatusFilter } from './lib/components/ContainerTable.svelte';
  import HostSummary from './lib/components/HostSummary.svelte';
  import { normalizeStateCategory } from './lib/utils/format';

  type ActiveView = 'table' | 'topology';
  type TopologyComponent = typeof import('./lib/components/Topology3D.svelte').default;

  const MAX_ALERT_HISTORY = 50;
  const TOAST_TTL_MS = 7000;
  const ACTIVE_ALERT_WINDOW_MS = 65_000;

  let activeView = $state<ActiveView>('table');
  let systemInfo = $state<SystemInfo | null>(null);
  let containers = $state<ContainerSummary[]>([]);
  let metricsById = $state<Record<string, ContainerStats>>({});

  let initialLoading = $state(true);
  let refreshing = $state(false);
  let loadError = $state<string | null>(null);
  let actionError = $state<string | null>(null);

  let metricsStatus = $state<StreamStatus>('reconnecting');
  let eventsStatus = $state<StreamStatus>('reconnecting');
  let lastUpdated = $state<string | null>(null);

  let searchQuery = $state('');
  let statusFilter = $state<StatusFilter>('all');
  let selectedContainerId = $state<string | null>(null);

  let pendingActions = $state<Record<string, ContainerAction>>({});
  let confirmRequest = $state<{ container: ContainerSummary; action: 'stop' | 'restart' } | null>(
    null
  );

  let alerts = $state<Alert[]>([]);
  let unreadAlertCount = $state(0);
  let toasts = $state<Alert[]>([]);
  let activeAlertExpiry = $state<Record<string, number>>({});
  let nowTick = $state(Date.now());

  let TopologyComponentRef = $state.raw<TopologyComponent | null>(null);
  let topologyLoading = $state(false);
  let topologyLoadError = $state<string | null>(null);
  let topologyImportStarted = false;

  let metricsConn: SSEConnection | null = null;
  let eventsConn: SSEConnection | null = null;
  let alertsConn: SSEConnection | null = null;
  let refreshTimer: ReturnType<typeof setTimeout> | null = null;
  let expiryTimer: ReturnType<typeof setInterval> | null = null;
  const toastTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const readOnly = $derived(systemInfo?.readOnly ?? false);

  const alertedIds = $derived.by(() => {
    const ids: string[] = [];
    for (const [id, exp] of Object.entries(activeAlertExpiry)) {
      if (exp > nowTick) {
        ids.push(id);
      }
    }
    return ids;
  });

  const overallStatus = $derived.by<StreamStatus>(() => {
    if (metricsStatus === 'connected' && eventsStatus === 'connected') return 'connected';
    if (metricsStatus === 'disconnected' && eventsStatus === 'disconnected') return 'disconnected';
    if (metricsStatus === 'connected' || eventsStatus === 'connected') return 'connected';
    return 'reconnecting';
  });

  const containerCounts = $derived.by(() => {
    if (containers.length === 0 && systemInfo) {
      return {
        total: systemInfo.containers_total,
        running: systemInfo.containers_running,
        paused: systemInfo.containers_paused,
        stopped: systemInfo.containers_stopped
      };
    }
    let running = 0;
    let paused = 0;
    let stopped = 0;
    for (const c of containers) {
      const cat = normalizeStateCategory(c.state);
      if (cat === 'running') running++;
      else if (cat === 'paused') paused++;
      else stopped++;
    }
    return {
      total: containers.length,
      running,
      paused,
      stopped
    };
  });

  const selectedContainer = $derived(
    selectedContainerId
      ? containers.find((c) => c.id === selectedContainerId) ?? null
      : null
  );

  const selectedLiveStats = $derived(
    selectedContainerId ? metricsById[selectedContainerId] ?? null : null
  );

  async function refreshOverview(isManual = false) {
    if (isManual) refreshing = true;
    try {
      const [infoRes, listRes] = await Promise.all([getSystemInfo(), getContainers()]);
      systemInfo = infoRes;
      containers = listRes;
      loadError = null;
    } catch (err) {
      loadError = err instanceof Error ? err.message : 'Unable to reach Docker monitoring API';
    } finally {
      initialLoading = false;
      refreshing = false;
    }
  }

  function scheduleRefresh() {
    if (refreshTimer) return;
    refreshTimer = setTimeout(() => {
      refreshTimer = null;
      void refreshOverview(false);
    }, 400);
  }

  function handleDockerEvent(_event: DockerEvent) {
    scheduleRefresh();
  }

  function dismissToast(id: string) {
    const t = toastTimers.get(id);
    if (t) {
      clearTimeout(t);
      toastTimers.delete(id);
    }
    toasts = toasts.filter((item) => item.id !== id);
  }

  function handleIncomingAlert(alert: Alert) {
    if (alerts.some((a) => a.id === alert.id)) return;
    alerts = [alert, ...alerts].slice(0, MAX_ALERT_HISTORY);
    unreadAlertCount += 1;

    // Track active alert window for 3D red pulse highlight and 2D table dot.
    activeAlertExpiry = {
      ...activeAlertExpiry,
      [alert.container_id]: Date.now() + ACTIVE_ALERT_WINDOW_MS
    };
    nowTick = Date.now();

    toasts = [alert, ...toasts].slice(0, 4);
    const timer = setTimeout(() => {
      dismissToast(alert.id);
    }, TOAST_TTL_MS);
    toastTimers.set(alert.id, timer);
  }

  function inspectById(containerId: string) {
    const match = containers.find((c) => c.id === containerId || c.id.startsWith(containerId));
    if (match) {
      selectedContainerId = match.id;
    }
  }

  async function executeContainerAction(container: ContainerSummary, action: ContainerAction) {
    if (readOnly || pendingActions[container.id]) return;
    actionError = null;
    pendingActions = { ...pendingActions, [container.id]: action };
    try {
      await runContainerAction(container.id, action);
      scheduleRefresh();
    } catch (err) {
      actionError =
        err instanceof Error
          ? err.message
          : `Failed to ${action} container ${container.name}`;
    } finally {
      const next = { ...pendingActions };
      delete next[container.id];
      pendingActions = next;
      if (confirmRequest?.container.id === container.id && confirmRequest.action === action) {
        confirmRequest = null;
      }
    }
  }

  function requestContainerAction(container: ContainerSummary, action: ContainerAction) {
    if (readOnly || pendingActions[container.id]) return;
    if (action === 'stop' || action === 'restart') {
      confirmRequest = { container, action };
      return;
    }
    void executeContainerAction(container, action);
  }

  function ensureTopologyLoaded() {
    if (TopologyComponentRef || topologyImportStarted) return;
    topologyImportStarted = true;
    topologyLoading = true;
    topologyLoadError = null;
    import('./lib/components/Topology3D.svelte')
      .then((mod) => {
        TopologyComponentRef = mod.default;
      })
      .catch((err) => {
        topologyImportStarted = false;
        topologyLoadError =
          err instanceof Error ? err.message : 'Failed to load 3D topology module';
      })
      .finally(() => {
        topologyLoading = false;
      });
  }

  function switchView(view: ActiveView) {
    activeView = view;
    if (view === 'topology') {
      ensureTopologyLoaded();
    }
  }

  onMount(() => {
    void refreshOverview(false);

    void getAlerts()
      .then((list) => {
        if (Array.isArray(list)) {
          alerts = list.slice(0, MAX_ALERT_HISTORY);
        }
      })
      .catch(() => {
        // Alerts endpoint may be temporarily unreachable during startup.
      });

    metricsConn = subscribeMetricsStream(
      (snapshot) => {
        const next: Record<string, ContainerStats> = { ...metricsById };
        for (const item of snapshot.containers) {
          next[item.id] = item.stats;
        }
        metricsById = next;
        lastUpdated = new Date(snapshot.timestamp).toLocaleTimeString(undefined, {
          hour12: false
        });
      },
      (status) => {
        metricsStatus = status;
      }
    );

    eventsConn = subscribeEventsStream(handleDockerEvent, (status) => {
      eventsStatus = status;
    });

    alertsConn = subscribeAlertsStream(handleIncomingAlert);

    expiryTimer = setInterval(() => {
      nowTick = Date.now();
    }, 5000);
  });

  onDestroy(() => {
    metricsConn?.close();
    metricsConn = null;
    eventsConn?.close();
    eventsConn = null;
    alertsConn?.close();
    alertsConn = null;
    if (refreshTimer) {
      clearTimeout(refreshTimer);
      refreshTimer = null;
    }
    if (expiryTimer) {
      clearInterval(expiryTimer);
      expiryTimer = null;
    }
    for (const timer of toastTimers.values()) {
      clearTimeout(timer);
    }
    toastTimers.clear();
  });
</script>

<div class="app-shell">
  <header class="topbar">
    <div class="brand">
      <div class="logo" aria-hidden="true">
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
          <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"></path>
          <path d="m3.3 7 8.7 5 8.7-5"></path>
          <path d="M12 22V12"></path>
        </svg>
      </div>
      <div class="brand-text">
        <h1>Dockwatch</h1>
        {#if lastUpdated}
          <span class="updated mono tabular">Synced {lastUpdated}</span>
        {/if}
      </div>
    </div>

    <div class="topbar-controls">
      <nav class="view-switch" aria-label="View mode">
        <button
          type="button"
          class:active={activeView === 'table'}
          aria-pressed={activeView === 'table'}
          onclick={() => switchView('table')}
        >
          2D Table
        </button>
        <button
          type="button"
          class:active={activeView === 'topology'}
          aria-pressed={activeView === 'topology'}
          onclick={() => switchView('topology')}
        >
          3D Topology
        </button>
      </nav>

      <button
        type="button"
        class="refresh-btn"
        onclick={() => refreshOverview(true)}
        disabled={refreshing}
        title="Refresh host and container list"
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
          class:spinning={refreshing}
          aria-hidden="true"
        >
          <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path>
          <path d="M3 3v5h5"></path>
          <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"></path>
          <path d="M16 16h5v5"></path>
        </svg>
        <span>Refresh</span>
      </button>

      <AlertCenter
        {alerts}
        unreadCount={unreadAlertCount}
        onMarkAllRead={() => (unreadAlertCount = 0)}
        onInspectContainer={inspectById}
      />

      {#if readOnly}
        <span class="readonly-badge" title="Container control actions are disabled by server configuration">
          Read-Only Mode
        </span>
      {/if}

      <ConnectionBadge status={overallStatus} label="SSE" />
    </div>
  </header>

  <main class="main-content">
    {#if loadError}
      <div class="error-banner" role="alert">
        <span>{loadError}. Verify the Go backend is running and accessible at <code class="mono">/api</code>.</span>
        <button type="button" onclick={() => refreshOverview(true)}>Retry</button>
      </div>
    {/if}

    {#if actionError}
      <div class="error-banner" role="alert">
        <span>{actionError}</span>
        <button type="button" onclick={() => (actionError = null)}>Dismiss</button>
      </div>
    {/if}

    <HostSummary info={systemInfo} loading={initialLoading} counts={containerCounts} />

    {#if activeView === 'table'}
      <ContainerTable
        {containers}
        {metricsById}
        selectedId={selectedContainerId}
        loading={initialLoading}
        {readOnly}
        {pendingActions}
        {alertedIds}
        bind:searchQuery
        bind:statusFilter
        onSelect={(container) => (selectedContainerId = container.id)}
        onAction={requestContainerAction}
      />
    {:else if TopologyComponentRef}
      <TopologyComponentRef
        {containers}
        {metricsById}
        selectedId={selectedContainerId}
        {alertedIds}
        onSelect={(container) => (selectedContainerId = container.id)}
        onSwitchToTable={() => switchView('table')}
      />
    {:else if topologyLoadError}
      <section class="topology-status" role="alert">
        <p>{topologyLoadError}</p>
        <div class="topology-status-actions">
          <button type="button" class="refresh-btn" onclick={ensureTopologyLoaded}>Retry</button>
          <button type="button" class="refresh-btn" onclick={() => switchView('table')}>
            Return to 2D Table
          </button>
        </div>
      </section>
    {:else}
      <section class="topology-status" aria-busy={topologyLoading} aria-label="Loading 3D Topology">
        <div class="loader-spinner" aria-hidden="true"></div>
        <p>Loading 3D Topology engine…</p>
      </section>
    {/if}
  </main>
</div>

{#if selectedContainer}
  <ContainerDrawer
    container={selectedContainer}
    liveStats={selectedLiveStats}
    {readOnly}
    pendingAction={pendingActions[selectedContainer.id] ?? null}
    onAction={requestContainerAction}
    onClose={() => (selectedContainerId = null)}
  />
{/if}

{#if confirmRequest}
  <ConfirmDialog
    title={confirmRequest.action === 'stop'
      ? `Stop container "${confirmRequest.container.name}"?`
      : `Restart container "${confirmRequest.container.name}"?`}
    description={confirmRequest.action === 'stop'
      ? 'Docker will send a graceful shutdown signal and force-stop after 10 seconds if it does not exit.'
      : 'Active connections inside this container will be briefly interrupted while it restarts.'}
    confirmLabel={confirmRequest.action === 'stop' ? 'Stop Container' : 'Restart Container'}
    tone={confirmRequest.action === 'stop' ? 'danger' : 'warn'}
    busy={pendingActions[confirmRequest.container.id] === confirmRequest.action}
    onConfirm={() => {
      if (confirmRequest) {
        void executeContainerAction(confirmRequest.container, confirmRequest.action);
      }
    }}
    onCancel={() => {
      if (!confirmRequest || !pendingActions[confirmRequest.container.id]) {
        confirmRequest = null;
      }
    }}
  />
{/if}

<AlertToasts {toasts} onDismiss={dismissToast} onInspect={inspectById} />

<style>
  .app-shell {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
  }

  .topbar {
    position: sticky;
    top: 0;
    z-index: 20;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 12px 24px;
    background: rgba(11, 14, 19, 0.92);
    border-bottom: 1px solid var(--border-subtle);
    flex-wrap: wrap;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 11px;
  }

  .logo {
    width: 32px;
    height: 32px;
    border-radius: var(--radius-md);
    background: var(--accent-soft);
    border: 1px solid var(--accent-border);
    color: var(--accent);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .brand-text {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }

  h1 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--text-primary);
  }

  .updated {
    font-size: 11.5px;
    color: var(--text-muted);
  }

  .topbar-controls {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  .readonly-badge {
    display: inline-flex;
    align-items: center;
    height: 30px;
    padding: 0 10px;
    border-radius: var(--radius-md);
    border: 1px solid var(--status-paused-border);
    background: var(--status-paused-bg);
    color: var(--status-paused);
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
  }

  .view-switch {
    display: inline-flex;
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    padding: 3px;
    gap: 2px;
  }

  .view-switch button {
    border: none;
    background: transparent;
    color: var(--text-secondary);
    font-size: 12.5px;
    font-weight: 500;
    padding: 5px 12px;
    border-radius: var(--radius-sm);
    cursor: pointer;
    transition: background 140ms var(--ease-out), color 140ms var(--ease-out);
  }

  .view-switch button:hover {
    color: var(--text-primary);
  }

  .view-switch button.active {
    background: var(--bg-surface-elevated);
    color: var(--text-primary);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
  }

  .refresh-btn {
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
    transition: color 140ms var(--ease-out), border-color 140ms var(--ease-out);
  }

  .refresh-btn:hover:not(:disabled) {
    color: var(--text-primary);
    border-color: var(--border-strong);
  }

  .refresh-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .spinning {
    animation: spin 0.9s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  .main-content {
    width: 100%;
    max-width: 1440px;
    margin: 0 auto;
    padding: 20px 24px 40px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .error-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 14px;
    border-radius: var(--radius-md);
    background: var(--status-stopped-bg);
    border: 1px solid var(--status-stopped-border);
    color: #fecaca;
    font-size: 13px;
  }

  .error-banner code {
    padding: 1px 4px;
    border-radius: 3px;
    background: rgba(0, 0, 0, 0.25);
  }

  .error-banner button {
    border: 1px solid var(--status-stopped-border);
    background: rgba(0, 0, 0, 0.2);
    color: #fff;
    padding: 4px 10px;
    border-radius: var(--radius-sm);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    flex-shrink: 0;
  }

  .topology-status {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    min-height: 460px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--border-subtle);
    background: var(--bg-surface);
    color: var(--text-secondary);
    font-size: 13px;
    text-align: center;
    padding: 24px;
  }

  .topology-status p {
    margin: 0;
  }

  .topology-status-actions {
    display: flex;
    gap: 8px;
  }

  .loader-spinner {
    width: 24px;
    height: 24px;
    border-radius: 999px;
    border: 2px solid var(--border-default);
    border-top-color: var(--accent);
    animation: spin 0.75s linear infinite;
  }

  @media (max-width: 640px) {
    .topbar {
      padding: 12px 16px;
    }

    .main-content {
      padding: 16px 16px 32px;
    }
  }
</style>
