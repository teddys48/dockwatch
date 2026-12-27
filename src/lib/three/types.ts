import type { ContainerStats, ContainerSummary } from '../api/types';

export type MetricMode = 'cpu' | 'ram';

export type NodeVisualState = 'running' | 'high' | 'error' | 'paused' | 'stopped';

export interface HoverInfo {
  container: ContainerSummary;
  stats: ContainerStats | null;
  screenX: number;
  screenY: number;
  visualState: NodeVisualState;
}

export interface TopologyCallbacks {
  onHover: (info: HoverInfo | null) => void;
  onSelect: (containerId: string) => void;
  onContextLost: () => void;
}

export interface NodeColorSpec {
  base: number;
  emissive: number;
  edge: number;
  emissiveIntensity: number;
}
