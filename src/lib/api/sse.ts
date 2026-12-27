import type { Alert, DockerEvent, LogEntry, MetricsSnapshot, StreamStatus } from './types';

export interface SSEConnection {
  close: () => void;
}

export interface SSEOptions<T> {
  url: string;
  eventName: string;
  onData: (payload: T) => void;
  onStatus?: (status: StreamStatus) => void;
  onParseError?: (error: unknown, rawData: string) => void;
}

/**
 * Creates a typed EventSource wrapper with lifecycle status reporting.
 * Relies on the browser's built-in EventSource reconnection semantics while
 * distinguishing initial connect/reconnect from explicit teardown.
 */
export function createSSEStream<T>(options: SSEOptions<T>): SSEConnection {
  const { url, eventName, onData, onStatus, onParseError } = options;
  let closed = false;

  onStatus?.('reconnecting');

  const source = new EventSource(url);

  const handleOpen = () => {
    if (!closed) {
      onStatus?.('connected');
    }
  };

  const handleError = () => {
    if (closed) return;
    if (source.readyState === EventSource.CLOSED) {
      onStatus?.('disconnected');
    } else {
      onStatus?.('reconnecting');
    }
  };

  const handleMessage = (event: MessageEvent<string>) => {
    if (closed) return;
    onStatus?.('connected');
    try {
      const parsed = JSON.parse(event.data) as T;
      onData(parsed);
    } catch (err) {
      onParseError?.(err, event.data);
    }
  };

  source.addEventListener('open', handleOpen);
  source.addEventListener('error', handleError);
  source.addEventListener(eventName, handleMessage as EventListener);

  return {
    close() {
      if (closed) return;
      closed = true;
      source.removeEventListener('open', handleOpen);
      source.removeEventListener('error', handleError);
      source.removeEventListener(eventName, handleMessage as EventListener);
      source.close();
      onStatus?.('disconnected');
    }
  };
}

export function subscribeMetricsStream(
  onSnapshot: (snapshot: MetricsSnapshot) => void,
  onStatus?: (status: StreamStatus) => void
): SSEConnection {
  return createSSEStream<MetricsSnapshot>({
    url: '/api/stream/metrics',
    eventName: 'metrics',
    onData: onSnapshot,
    onStatus
  });
}

export function subscribeEventsStream(
  onEvent: (event: DockerEvent) => void,
  onStatus?: (status: StreamStatus) => void
): SSEConnection {
  return createSSEStream<DockerEvent>({
    url: '/api/stream/events',
    eventName: 'docker_event',
    onData: onEvent,
    onStatus
  });
}

export function subscribeAlertsStream(
  onAlert: (alert: Alert) => void,
  onStatus?: (status: StreamStatus) => void
): SSEConnection {
  return createSSEStream<Alert>({
    url: '/api/stream/alerts',
    eventName: 'alert',
    onData: onAlert,
    onStatus
  });
}

export interface LogStreamOptions {
  containerId: string;
  tail?: number;
  timestamps?: boolean;
  onLog: (entry: LogEntry) => void;
  onStatus?: (status: StreamStatus) => void;
}

export function subscribeLogsStream(options: LogStreamOptions): SSEConnection {
  const { containerId, tail = 200, timestamps = true, onLog, onStatus } = options;
  const params = new URLSearchParams({
    tail: String(tail),
    timestamps: String(timestamps)
  });

  return createSSEStream<LogEntry>({
    url: `/api/containers/${encodeURIComponent(containerId)}/logs/stream?${params.toString()}`,
    eventName: 'log',
    onData: onLog,
    onStatus
  });
}
