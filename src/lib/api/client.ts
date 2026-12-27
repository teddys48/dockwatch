import type {
  Alert,
  ContainerAction,
  ContainerActionResponse,
  ContainerDetail,
  ContainerMetricsHistoryResponse,
  ContainerSummary,
  HealthResponse,
  SystemInfo
} from './types';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function fetchJSON<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, {
    headers: { Accept: 'application/json' },
    signal
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body?.error) {
        message = body.error;
      }
    } catch {
      // Ignore non-JSON error bodies
    }
    throw new ApiError(res.status, message);
  }

  return (await res.json()) as T;
}

export function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return fetchJSON<HealthResponse>('/api/health', signal);
}

export function getSystemInfo(signal?: AbortSignal): Promise<SystemInfo> {
  return fetchJSON<SystemInfo>('/api/system/info', signal);
}

export function getContainers(signal?: AbortSignal): Promise<ContainerSummary[]> {
  return fetchJSON<ContainerSummary[]>('/api/containers', signal);
}

export function getContainerDetail(id: string, signal?: AbortSignal): Promise<ContainerDetail> {
  return fetchJSON<ContainerDetail>(`/api/containers/${encodeURIComponent(id)}`, signal);
}

export function getContainerMetricsHistory(
  id: string,
  signal?: AbortSignal
): Promise<ContainerMetricsHistoryResponse> {
  return fetchJSON<ContainerMetricsHistoryResponse>(
    `/api/containers/${encodeURIComponent(id)}/metrics/history`,
    signal
  );
}

export function getAlerts(signal?: AbortSignal): Promise<Alert[]> {
  return fetchJSON<Alert[]>('/api/alerts', signal);
}

export async function runContainerAction(
  id: string,
  action: ContainerAction,
  signal?: AbortSignal
): Promise<ContainerActionResponse> {
  const res = await fetch(`/api/containers/${encodeURIComponent(id)}/${action}`, {
    method: 'POST',
    headers: { Accept: 'application/json' },
    signal
  });

  if (!res.ok) {
    let message = `Action "${action}" failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body?.error) {
        message = body.error;
      }
    } catch {
      // Ignore non-JSON error bodies
    }
    throw new ApiError(res.status, message);
  }

  return (await res.json()) as ContainerActionResponse;
}
