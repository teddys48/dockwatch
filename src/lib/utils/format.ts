import type { PortMapping } from '../api/types';

export function formatBytes(bytes: number | undefined | null, decimals = 1): string {
  if (bytes === undefined || bytes === null || !Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const k = 1024;
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), units.length - 1);
  const value = bytes / Math.pow(k, i);
  const precision = i === 0 ? 0 : value >= 100 ? 0 : decimals;
  return `${value.toFixed(precision)} ${units[i]}`;
}

export function formatPercent(value: number | undefined | null, decimals = 1): string {
  if (value === undefined || value === null || !Number.isFinite(value)) {
    return '0.0%';
  }
  return `${value.toFixed(decimals)}%`;
}

export function shortId(id: string): string {
  return id.length > 12 ? id.slice(0, 12) : id;
}

export function formatTimestamp(isoOrUnix: string | number | undefined): string {
  if (!isoOrUnix) return '—';
  const date =
    typeof isoOrUnix === 'number'
      ? new Date(isoOrUnix > 1e12 ? isoOrUnix : isoOrUnix * 1000)
      : new Date(isoOrUnix);
  if (Number.isNaN(date.getTime()) || date.getFullYear() <= 1970) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

export function formatRelativeTime(isoOrUnix: string | number | undefined): string {
  if (!isoOrUnix) return '—';
  const date =
    typeof isoOrUnix === 'number'
      ? new Date(isoOrUnix > 1e12 ? isoOrUnix : isoOrUnix * 1000)
      : new Date(isoOrUnix);
  if (Number.isNaN(date.getTime()) || date.getFullYear() <= 1970) return '—';

  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 0) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function formatPorts(ports: PortMapping[] | undefined): string[] {
  if (!ports || ports.length === 0) return [];
  const seen = new Set<string>();
  const formatted: string[] = [];

  for (const p of ports) {
    const label = p.public_port
      ? `${p.public_port}:${p.private_port}/${p.type}`
      : `${p.private_port}/${p.type}`;
    if (!seen.has(label)) {
      seen.add(label);
      formatted.push(label);
    }
  }
  return formatted;
}

export function normalizeStateCategory(state: string): 'running' | 'paused' | 'stopped' {
  const s = state.toLowerCase();
  if (s === 'running' || s === 'restarting') return 'running';
  if (s === 'paused') return 'paused';
  return 'stopped';
}

export function splitLogTimestamp(line: string): { timestamp: string | null; text: string } {
  const match = line.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\s+(.*)$/);
  if (!match) {
    return { timestamp: null, text: line };
  }
  const d = new Date(match[1]);
  const shortTime = Number.isNaN(d.getTime())
    ? match[1]
    : d.toLocaleTimeString(undefined, {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
  return { timestamp: shortTime, text: match[2] };
}
