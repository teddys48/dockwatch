<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { subscribeLogsStream, type SSEConnection } from '../api/sse';
  import type { LogEntry, StreamStatus } from '../api/types';
  import { splitLogTimestamp } from '../utils/format';
  import ConnectionBadge from './ConnectionBadge.svelte';

  const MAX_LOG_LINES = 1800;

  interface IndexedLogEntry extends LogEntry {
    id: number;
    timestamp: string | null;
    text: string;
  }

  let {
    containerId
  }: {
    containerId: string;
  } = $props();

  let logs = $state<IndexedLogEntry[]>([]);
  let streamStatus = $state<StreamStatus>('reconnecting');
  let searchQuery = $state('');
  let streamFilter = $state<'all' | 'stdout' | 'stderr'>('all');
  let autoScroll = $state(true);
  let droppedCount = $state(0);

  let viewportEl: HTMLDivElement | undefined = $state();
  let connection: SSEConnection | null = null;
  let nextLogId = 1;
  let scrollQueued = false;

  const filteredLogs = $derived.by(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((entry) => {
      if (streamFilter !== 'all' && entry.stream !== streamFilter) {
        return false;
      }
      if (q && !entry.line.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  });

  function scrollToBottom() {
    if (!autoScroll || !viewportEl || scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => {
      scrollQueued = false;
      if (viewportEl && autoScroll) {
        viewportEl.scrollTop = viewportEl.scrollHeight;
      }
    });
  }

  function appendLog(entry: LogEntry) {
    const { timestamp, text } = splitLogTimestamp(entry.line);
    const nextItem: IndexedLogEntry = {
      id: nextLogId++,
      stream: entry.stream === 'stderr' ? 'stderr' : 'stdout',
      line: entry.line,
      timestamp,
      text
    };

    if (logs.length >= MAX_LOG_LINES) {
      const trim = logs.length - MAX_LOG_LINES + 1;
      droppedCount += trim;
      logs = [...logs.slice(trim), nextItem];
    } else {
      logs.push(nextItem);
    }

    scrollToBottom();
  }

  function clearLogs() {
    logs = [];
    droppedCount = 0;
  }

  function disconnect() {
    if (connection) {
      connection.close();
      connection = null;
    }
  }

  function connect(id: string) {
    disconnect();
    logs = [];
    droppedCount = 0;
    streamStatus = 'reconnecting';

    connection = subscribeLogsStream({
      containerId: id,
      tail: 200,
      timestamps: true,
      onLog: appendLog,
      onStatus: (status) => {
        streamStatus = status;
      }
    });
  }

  $effect(() => {
    const id = containerId;
    if (id) {
      connect(id);
    }
    return () => {
      disconnect();
    };
  });

  $effect(() => {
    if (autoScroll && filteredLogs.length > 0) {
      void tick().then(() => scrollToBottom());
    }
  });

  onDestroy(() => {
    disconnect();
  });
</script>

<div class="log-viewer">
  <div class="log-toolbar">
    <div class="toolbar-left">
      <div class="search-wrap">
        <svg
          class="search-icon"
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
          <circle cx="11" cy="11" r="8"></circle>
          <path d="m21 21-4.3-4.3"></path>
        </svg>
        <input
          type="search"
          bind:value={searchQuery}
          placeholder="Search logs..."
          aria-label="Search logs"
        />
      </div>

      <div class="stream-filter" role="group" aria-label="Filter log stream">
        <button
          type="button"
          class:active={streamFilter === 'all'}
          onclick={() => (streamFilter = 'all')}
        >
          All
        </button>
        <button
          type="button"
          class:active={streamFilter === 'stdout'}
          onclick={() => (streamFilter = 'stdout')}
        >
          stdout
        </button>
        <button
          type="button"
          class:active={streamFilter === 'stderr'}
          class:stderr-btn={true}
          onclick={() => (streamFilter = 'stderr')}
        >
          stderr
        </button>
      </div>
    </div>

    <div class="toolbar-right">
      <ConnectionBadge status={streamStatus} />
      <button
        type="button"
        class="action-btn"
        class:active={autoScroll}
        aria-pressed={autoScroll}
        onclick={() => (autoScroll = !autoScroll)}
      >
        Auto-scroll
      </button>
      <button type="button" class="action-btn" onclick={clearLogs}>Clear</button>
    </div>
  </div>

  <div class="log-meta tabular">
    <span>
      {filteredLogs.length} / {logs.length} lines (max {MAX_LOG_LINES})
    </span>
    {#if droppedCount > 0}
      <span class="dropped">{droppedCount} older lines trimmed</span>
    {/if}
  </div>

  <div class="log-viewport mono" bind:this={viewportEl} role="log" aria-live="polite">
    {#if filteredLogs.length === 0}
      <div class="log-empty">
        {#if logs.length === 0}
          Waiting for log output from container...
        {:else}
          No log lines match the current filter.
        {/if}
      </div>
    {:else}
      {#each filteredLogs as entry (entry.id)}
        <div class="log-line" class:stderr={entry.stream === 'stderr'}>
          <span class="stream-tag">{entry.stream === 'stderr' ? 'ERR' : 'OUT'}</span>
          {#if entry.timestamp}
            <span class="log-ts tabular">{entry.timestamp}</span>
          {/if}
          <span class="log-text">{entry.text}</span>
        </div>
      {/each}
    {/if}
  </div>
</div>

<style>
  .log-viewer {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 360px;
    gap: 10px;
  }

  .log-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }

  .toolbar-left,
  .toolbar-right {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  .search-wrap {
    position: relative;
    display: flex;
    align-items: center;
  }

  .search-icon {
    position: absolute;
    left: 9px;
    color: var(--text-muted);
    pointer-events: none;
  }

  .search-wrap input {
    width: 190px;
    height: 30px;
    padding: 0 10px 0 28px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-default);
    background: var(--bg-inset);
    color: var(--text-primary);
    font-size: 12.5px;
  }

  .search-wrap input:focus {
    outline: none;
    border-color: var(--accent);
  }

  .stream-filter {
    display: inline-flex;
    background: var(--bg-inset);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    padding: 2px;
    gap: 2px;
  }

  .stream-filter button {
    border: none;
    background: transparent;
    color: var(--text-secondary);
    font-size: 11.5px;
    font-weight: 500;
    padding: 4px 8px;
    border-radius: 4px;
    cursor: pointer;
  }

  .stream-filter button.active {
    background: var(--bg-surface-elevated);
    color: var(--text-primary);
  }

  .stream-filter button.stderr-btn.active {
    color: var(--status-stopped);
  }

  .action-btn {
    height: 30px;
    padding: 0 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-default);
    background: var(--bg-surface-elevated);
    color: var(--text-secondary);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    transition: border-color 140ms var(--ease-out), color 140ms var(--ease-out),
      background 140ms var(--ease-out);
  }

  .action-btn:hover {
    color: var(--text-primary);
    border-color: var(--border-strong);
  }

  .action-btn.active {
    color: var(--accent);
    border-color: var(--accent-border);
    background: var(--accent-soft);
  }

  .log-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11.5px;
    color: var(--text-muted);
    padding: 0 2px;
  }

  .dropped {
    color: var(--status-paused);
  }

  .log-viewport {
    flex: 1 1 auto;
    overflow: auto;
    background: var(--bg-inset);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    padding: 10px 0;
    font-size: 12px;
    line-height: 1.55;
    min-height: 280px;
  }

  .log-empty {
    padding: 36px 16px;
    text-align: center;
    color: var(--text-muted);
    font-family: var(--font-sans);
    font-size: 13px;
  }

  .log-line {
    display: flex;
    align-items: baseline;
    gap: 10px;
    padding: 1px 12px;
    white-space: pre-wrap;
    word-break: break-word;
  }

  .log-line:hover {
    background: rgba(148, 163, 184, 0.06);
  }

  .log-line.stderr {
    background: rgba(248, 113, 113, 0.06);
  }

  .stream-tag {
    flex-shrink: 0;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.03em;
    color: var(--text-muted);
    width: 26px;
  }

  .log-line.stderr .stream-tag {
    color: var(--status-stopped);
  }

  .log-ts {
    flex-shrink: 0;
    color: var(--text-muted);
    font-size: 11px;
  }

  .log-text {
    color: var(--text-primary);
    min-width: 0;
  }

  .log-line.stderr .log-text {
    color: #fca5a5;
  }
</style>
