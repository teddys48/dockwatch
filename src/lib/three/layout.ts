import type { ContainerStats, ContainerSummary } from '../api/types';
import type { MetricMode, NodeColorSpec, NodeVisualState } from './types';

export const HIGH_THRESHOLD_PERCENT = 75;
export const IGNORED_NETWORK = 'none';

export const NODE_FOOTPRINT = 1.45;
const NODE_SPACING = 2.65;
const CLUSTER_GAP = 4.2;

export const NETWORK_LINK_PALETTE = [
  0x38bdf8, // sky / accent
  0x2dd4bf, // teal
  0x818cf8, // indigo
  0x34d399, // emerald
  0xfbbf24, // amber
  0xc084fc, // violet
  0x60a5fa, // blue
  0xf472b6 // pink
] as const;

export const VISUAL_STATE_COLORS: Record<NodeVisualState, NodeColorSpec> = {
  running: {
    base: 0x0f766e,
    emissive: 0x2dd4bf,
    edge: 0x38bdf8,
    emissiveIntensity: 0.34
  },
  high: {
    base: 0xb45309,
    emissive: 0xf59e0b,
    edge: 0xfbbf24,
    emissiveIntensity: 0.56
  },
  error: {
    base: 0x991b1b,
    emissive: 0xef4444,
    edge: 0xf87171,
    emissiveIntensity: 0.62
  },
  paused: {
    base: 0x475569,
    emissive: 0x94a3b8,
    edge: 0xfbbf24,
    emissiveIntensity: 0.14
  },
  stopped: {
    base: 0x263142,
    emissive: 0x334155,
    edge: 0x64748b,
    emissiveIntensity: 0.08
  }
};

export interface PositionedNode {
  id: string;
  x: number;
  z: number;
  clusterKey: string;
}

export interface NetworkClusterMeta {
  key: string;
  label: string;
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
  color: number;
  isNetwork: boolean;
}

export interface NetworkEdge {
  network: string;
  fromId: string;
  toId: string;
  color: number;
}

export interface TopologyLayout {
  nodes: Map<string, PositionedNode>;
  clusters: NetworkClusterMeta[];
  edges: NetworkEdge[];
  activeNetworks: string[];
  radius: number;
  gridSize: number;
}

/**
 * Extract all non-`none` Docker networks from a container list, sorted alphabetically.
 */
export function extractActiveNetworks(containers: ContainerSummary[]): string[] {
  const set = new Set<string>();
  for (const c of containers) {
    for (const net of c.networks ?? []) {
      const normalized = net.trim();
      if (normalized && normalized.toLowerCase() !== IGNORED_NETWORK) {
        set.add(normalized);
      }
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function getNetworkColor(networkName: string): number {
  let hash = 0;
  for (let i = 0; i < networkName.length; i++) {
    hash = (hash * 31 + networkName.charCodeAt(i)) >>> 0;
  }
  return NETWORK_LINK_PALETTE[hash % NETWORK_LINK_PALETTE.length];
}

export function getActiveMetricValue(
  stats: ContainerStats | null | undefined,
  mode: MetricMode
): number {
  if (!stats) return 0;
  const raw = mode === 'cpu' ? stats.cpu_percent : stats.memory_percent;
  if (!Number.isFinite(raw) || raw < 0) return 0;
  return Math.min(raw, 100);
}

/**
 * Determines semantic visual state matching the Phase 4 spec:
 * - running normal -> cyan/green
 * - running CPU or RAM > 75% -> yellow/orange
 * - dead / OOM / exited non-zero -> red
 * - paused / stopped / exited(0) -> dim slate
 */
export function resolveVisualState(
  container: ContainerSummary,
  stats: ContainerStats | null | undefined,
  mode: MetricMode,
  hasActiveAlert = false
): NodeVisualState {
  if (hasActiveAlert) {
    return 'error';
  }

  const state = container.state.toLowerCase();
  const statusText = container.status.toLowerCase();

  if (state === 'dead' || statusText.includes('oom')) {
    return 'error';
  }

  if (state === 'exited') {
    const exitMatch = statusText.match(/exited\s*\((\d+)\)/);
    if (exitMatch) {
      const code = Number(exitMatch[1]);
      if (Number.isFinite(code) && code !== 0) {
        return 'error';
      }
    }
    return 'stopped';
  }

  if (state === 'paused') {
    return 'paused';
  }

  if (state === 'running' || state === 'restarting') {
    const metricValue = getActiveMetricValue(stats, mode);
    if (metricValue >= HIGH_THRESHOLD_PERCENT) {
      return 'high';
    }
    return 'running';
  }

  return 'stopped';
}

export function computeTargetHeight(
  container: ContainerSummary,
  stats: ContainerStats | null | undefined,
  mode: MetricMode
): number {
  const state = container.state.toLowerCase();
  if (state !== 'running' && state !== 'restarting') {
    return 0.48;
  }
  const value = getActiveMetricValue(stats, mode);
  // Subtle non-linear curve so low-usage containers still show alive motion while high usage stands tall.
  const normalized = Math.pow(Math.min(value, 100) / 100, 0.72);
  return 0.68 + normalized * 3.1;
}

/**
 * Filters containers according to the selected network filter ('all' or specific network name).
 */
export function filterContainersByNetwork(
  containers: ContainerSummary[],
  networkFilter: string
): ContainerSummary[] {
  if (!networkFilter || networkFilter === 'all') {
    return containers;
  }
  return containers.filter((c) => (c.networks ?? []).includes(networkFilter));
}

function getPrimaryClusterKey(container: ContainerSummary, networkFilter: string): string {
  if (networkFilter && networkFilter !== 'all') {
    return networkFilter;
  }
  const validNets = (container.networks ?? [])
    .map((n) => n.trim())
    .filter((n) => n && n.toLowerCase() !== IGNORED_NETWORK)
    .sort((a, b) => a.localeCompare(b));

  if (validNets.length > 0) {
    return validNets[0];
  }
  const state = container.state.toLowerCase();
  if (state === 'running' || state === 'restarting') {
    return '__standalone_running__';
  }
  return '__standalone_stopped__';
}

function getClusterLabel(key: string): { label: string; isNetwork: boolean } {
  if (key === '__standalone_running__') {
    return { label: 'standalone', isNetwork: false };
  }
  if (key === '__standalone_stopped__') {
    return { label: 'inactive / none', isNetwork: false };
  }
  return { label: key, isNetwork: true };
}

/**
 * Computes a deterministic, non-overlapping cluster layout on the XZ plane
 * grouped by primary Docker network (or status bucket when isolated).
 */
export function computeTopologyLayout(
  allContainers: ContainerSummary[],
  networkFilter: string
): TopologyLayout {
  const activeNetworks = extractActiveNetworks(allContainers);
  const containers = filterContainersByNetwork(allContainers, networkFilter);

  const nodes = new Map<string, PositionedNode>();
  const clusters: NetworkClusterMeta[] = [];
  const edges: NetworkEdge[] = [];

  if (containers.length === 0) {
    return {
      nodes,
      clusters,
      edges,
      activeNetworks,
      radius: 9,
      gridSize: 24
    };
  }

  // Group containers by cluster key.
  const groups = new Map<string, ContainerSummary[]>();
  for (const c of containers) {
    const key = getPrimaryClusterKey(c, networkFilter);
    const list = groups.get(key);
    if (list) list.push(c);
    else groups.set(key, [c]);
  }

  // Sort cluster keys: real networks first (largest first), then standalone buckets.
  const sortedKeys = Array.from(groups.keys()).sort((a, b) => {
    const aStandalone = a.startsWith('__standalone_');
    const bStandalone = b.startsWith('__standalone_');
    if (aStandalone !== bStandalone) return aStandalone ? 1 : -1;
    const lenDiff = (groups.get(b)?.length ?? 0) - (groups.get(a)?.length ?? 0);
    if (lenDiff !== 0) return lenDiff;
    return a.localeCompare(b);
  });

  // Measure each cluster's local grid footprint.
  interface MeasuredCluster {
    key: string;
    items: ContainerSummary[];
    cols: number;
    rows: number;
    width: number;
    depth: number;
  }

  const measured: MeasuredCluster[] = sortedKeys.map((key) => {
    const items = (groups.get(key) ?? []).slice().sort((a, b) => a.name.localeCompare(b.name));
    const cols = Math.max(1, Math.ceil(Math.sqrt(items.length)));
    const rows = Math.max(1, Math.ceil(items.length / cols));
    const width = Math.max(NODE_FOOTPRINT + 1.1, (cols - 1) * NODE_SPACING + NODE_FOOTPRINT + 1.2);
    const depth = Math.max(NODE_FOOTPRINT + 1.1, (rows - 1) * NODE_SPACING + NODE_FOOTPRINT + 1.2);
    return { key, items, cols, rows, width, depth };
  });

  // Arrange clusters into balanced horizontal shelves.
  const maxRowWidth = Math.max(
    measured[0]?.width ?? 6,
    Math.sqrt(measured.reduce((acc, c) => acc + (c.width + CLUSTER_GAP) * (c.depth + CLUSTER_GAP), 0)) *
      1.15
  );

  interface Shelf {
    clusters: MeasuredCluster[];
    width: number;
    depth: number;
  }

  const shelves: Shelf[] = [];
  let currentShelf: Shelf = { clusters: [], width: 0, depth: 0 };

  for (const cluster of measured) {
    const projectedWidth =
      currentShelf.clusters.length === 0
        ? cluster.width
        : currentShelf.width + CLUSTER_GAP + cluster.width;

    if (currentShelf.clusters.length > 0 && projectedWidth > maxRowWidth) {
      shelves.push(currentShelf);
      currentShelf = {
        clusters: [cluster],
        width: cluster.width,
        depth: cluster.depth
      };
    } else {
      currentShelf.clusters.push(cluster);
      currentShelf.width = projectedWidth;
      currentShelf.depth = Math.max(currentShelf.depth, cluster.depth);
    }
  }
  if (currentShelf.clusters.length > 0) {
    shelves.push(currentShelf);
  }

  const totalDepth =
    shelves.reduce((sum, s) => sum + s.depth, 0) + Math.max(0, shelves.length - 1) * CLUSTER_GAP;

  let cursorZ = -totalDepth / 2;
  let maxAbsExtent = 5.5;

  for (const shelf of shelves) {
    let cursorX = -shelf.width / 2;
    const centerZ = cursorZ + shelf.depth / 2;

    for (const cluster of shelf.clusters) {
      const centerX = cursorX + cluster.width / 2;
      const { label, isNetwork } = getClusterLabel(cluster.key);
      const color = isNetwork ? getNetworkColor(cluster.key) : 0x475569;

      clusters.push({
        key: cluster.key,
        label,
        centerX,
        centerZ,
        width: cluster.width,
        depth: cluster.depth,
        color,
        isNetwork
      });

      const localWidth = (cluster.cols - 1) * NODE_SPACING;
      const localDepth = (cluster.rows - 1) * NODE_SPACING;

      cluster.items.forEach((item, index) => {
        const col = index % cluster.cols;
        const row = Math.floor(index / cluster.cols);
        const x = centerX - localWidth / 2 + col * NODE_SPACING;
        const z = centerZ - localDepth / 2 + row * NODE_SPACING;

        nodes.set(item.id, {
          id: item.id,
          x,
          z,
          clusterKey: cluster.key
        });

        maxAbsExtent = Math.max(maxAbsExtent, Math.abs(x) + 2.2, Math.abs(z) + 2.2);
      });

      cursorX += cluster.width + CLUSTER_GAP;
    }

    cursorZ += shelf.depth + CLUSTER_GAP;
  }

  // Build curved connection edges for containers sharing the same Docker network.
  // Use a clean spanning chain (plus closing arc when > 2) so dense networks stay legible.
  const membership = new Map<string, string[]>();
  for (const c of containers) {
    for (const rawNet of c.networks ?? []) {
      const net = rawNet.trim();
      if (!net || net.toLowerCase() === IGNORED_NETWORK) continue;
      if (networkFilter !== 'all' && net !== networkFilter) continue;
      const list = membership.get(net);
      if (list) list.push(c.id);
      else membership.set(net, [c.id]);
    }
  }

  const seenPairs = new Set<string>();
  const orderedNets = Array.from(membership.keys()).sort((a, b) => a.localeCompare(b));

  for (const net of orderedNets) {
    const ids = (membership.get(net) ?? []).filter((id) => nodes.has(id));
    if (ids.length < 2) continue;

    // Sort deterministically by position so chains don't needlessly crisscross.
    ids.sort((a, b) => {
      const pa = nodes.get(a)!;
      const pb = nodes.get(b)!;
      if (Math.abs(pa.x - pb.x) > 0.01) return pa.x - pb.x;
      return pa.z - pb.z;
    });

    const color = getNetworkColor(net);
    const linkPairs: Array<[string, string]> = [];

    for (let i = 0; i < ids.length - 1; i++) {
      linkPairs.push([ids[i], ids[i + 1]]);
    }
    if (ids.length > 2 && ids.length <= 8) {
      linkPairs.push([ids[ids.length - 1], ids[0]]);
    }

    for (const [a, b] of linkPairs) {
      const pairKey = a < b ? `${net}:${a}:${b}` : `${net}:${b}:${a}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      edges.push({ network: net, fromId: a, toId: b, color });
    }
  }

  const gridSize = Math.max(26, Math.ceil(maxAbsExtent * 2.8 / 4) * 4);

  return {
    nodes,
    clusters,
    edges,
    activeNetworks,
    radius: maxAbsExtent,
    gridSize
  };
}
