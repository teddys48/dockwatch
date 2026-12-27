export interface HealthResponse {
  status: 'ok' | 'unhealthy';
  docker: 'connected' | 'disconnected';
  api_version?: string;
  error?: string;
}

export interface SystemInfo {
  hostname: string;
  os: string;
  kernel_version: string;
  architecture: string;
  docker_version: string;
  cgroup_version: string;
  total_cpu: number;
  total_ram_bytes: number;
  containers_total: number;
  containers_running: number;
  containers_paused: number;
  containers_stopped: number;
  readOnly?: boolean;
}

export interface PortMapping {
  ip?: string;
  private_port: number;
  public_port?: number;
  type: string;
}

export interface ContainerSummary {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  created: number;
  ports: PortMapping[];
  networks: string[];
}

export interface NetworkDetail {
  name: string;
  ip_address: string;
  gateway: string;
  aliases?: string[];
}

export interface ContainerStats {
  timestamp: string;
  cpu_percent: number;
  memory_usage_bytes: number;
  memory_limit_bytes: number;
  memory_percent: number;
  net_rx_bytes: number;
  net_tx_bytes: number;
  blk_read_bytes: number;
  blk_write_bytes: number;
  pids: number;
}

export interface ContainerDetail {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  created: string;
  started_at: string;
  finished_at: string;
  exit_code: number;
  oom_killed: boolean;
  pid: number;
  restart_count: number;
  restart_policy: string;
  command?: string[];
  entrypoint?: string[];
  labels?: Record<string, string>;
  platform: string;
  networks: NetworkDetail[];
  stats?: ContainerStats;
}

export interface ContainerMetricsHistoryResponse {
  container_id: string;
  samples: ContainerStats[];
}

export interface ContainerMetricsItem {
  id: string;
  name: string;
  image: string;
  state: string;
  stats: ContainerStats;
}

export interface MetricsSnapshot {
  timestamp: string;
  containers: ContainerMetricsItem[];
}

export interface DockerEvent {
  time: string;
  type: string;
  action: string;
  container_id: string;
  container_name?: string;
  image?: string;
  attributes?: Record<string, string>;
}

export interface LogEntry {
  stream: 'stdout' | 'stderr';
  line: string;
}

export type ContainerAction = 'start' | 'stop' | 'restart' | 'pause' | 'unpause';

export interface ContainerActionResponse {
  id: string;
  action: ContainerAction;
  status: string;
}

export type AlertType = 'oom' | 'die' | 'cpu_threshold' | 'mem_threshold';
export type AlertSeverity = 'critical' | 'warning';

export interface Alert {
  id: string;
  timestamp: string;
  type: AlertType;
  severity: AlertSeverity;
  container_id: string;
  container_name: string;
  message: string;
  value?: number;
  threshold?: number;
  exit_code?: number;
}

export type StreamStatus = 'connected' | 'reconnecting' | 'disconnected';
