import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { ContainerStats, ContainerSummary } from '../api/types';
import {
  computeTargetHeight,
  computeTopologyLayout,
  NODE_FOOTPRINT,
  resolveVisualState,
  VISUAL_STATE_COLORS,
  type NetworkClusterMeta,
  type NetworkEdge
} from './layout';
import type { MetricMode, NodeVisualState, TopologyCallbacks } from './types';

interface NodeObject {
  id: string;
  container: ContainerSummary;
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  bodyMaterial: THREE.MeshStandardMaterial;
  edgeLine: THREE.LineSegments;
  edgeMaterial: THREE.LineBasicMaterial;
  padMesh: THREE.Mesh;
  padMaterial: THREE.MeshBasicMaterial;
  labelSprite: THREE.Sprite;
  labelTexture: THREE.CanvasTexture;
  labelMaterial: THREE.SpriteMaterial;
  labelText: string;

  targetX: number;
  targetZ: number;
  currentX: number;
  currentZ: number;
  targetHeight: number;
  currentHeight: number;
  targetBaseColor: THREE.Color;
  targetEmissiveColor: THREE.Color;
  targetEdgeColor: THREE.Color;
  targetEmissiveIntensity: number;
  visualState: NodeVisualState;
}

const MAX_DPR = 2;
const BG_COLOR = 0x0b0e13;
const CLICK_MOVE_THRESHOLD_PX = 6;
const LERP_SPEED_POSITION = 7.5;
const LERP_SPEED_HEIGHT = 6.2;
const LERP_SPEED_COLOR = 5.0;
const LERP_SPEED_CAMERA = 4.8;

function truncateLabel(name: string, maxLen = 18): string {
  if (name.length <= maxLen) return name;
  return `${name.slice(0, maxLen - 1)}…`;
}

function createLabelTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  const width = 256;
  const height = 56;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, width, height);

    // Subtle dark pill background
    ctx.fillStyle = 'rgba(11, 14, 19, 0.78)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 2;

    const r = 10;
    const x = 6;
    const y = 8;
    const w = width - 12;
    const h = height - 16;

    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 21px Inter, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateLabel(text), width / 2, height / 2 + 1);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export class TopologyScene {
  private readonly hostEl: HTMLElement;
  private readonly callbacks: TopologyCallbacks;

  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNDC = new THREE.Vector2();

  private readonly sharedBodyGeometry: THREE.BoxGeometry;
  private readonly sharedEdgeGeometry: THREE.EdgesGeometry;
  private readonly sharedPadGeometry: THREE.PlaneGeometry;

  private readonly nodesGroup = new THREE.Group();
  private readonly clustersGroup = new THREE.Group();
  private readonly edgesGroup = new THREE.Group();
  private readonly hostBaseGroup = new THREE.Group();

  private readonly nodeMap = new Map<string, NodeObject>();
  private metricMode: MetricMode = 'cpu';
  private networkFilter = 'all';
  private containers: ContainerSummary[] = [];
  private metricsById: Record<string, ContainerStats> = {};
  private alertedIds = new Set<string>();
  private currentEdges: NetworkEdge[] = [];
  private edgeLines: Array<{
    line: THREE.Line;
    fromId: string;
    toId: string;
    material: THREE.LineBasicMaterial;
  }> = [];

  private hoveredId: string | null = null;
  private selectedId: string | null = null;
  private hasAutoFramed = false;
  private currentGridSize = 0;

  private defaultCamPos = new THREE.Vector3(12, 11, 14);
  private defaultTarget = new THREE.Vector3(0, 0.8, 0);
  private camAnimGoalPos: THREE.Vector3 | null = null;
  private camAnimGoalTarget: THREE.Vector3 | null = null;

  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;
  private paused = false;
  private disposed = false;

  private pointerDownX = 0;
  private pointerDownY = 0;
  private lastPointerClientX = 0;
  private lastPointerClientY = 0;

  private readonly resizeObserver: ResizeObserver;

  private readonly handleVisibilityChange = () => {
    if (document.hidden) {
      this.stopLoop();
    } else if (!this.paused && !this.disposed) {
      this.lastTime = performance.now();
      this.startLoop();
    }
  };

  private readonly handleContextLost = (event: Event) => {
    event.preventDefault();
    this.stopLoop();
    this.callbacks.onContextLost();
  };

  private readonly handlePointerDown = (event: PointerEvent) => {
    this.pointerDownX = event.clientX;
    this.pointerDownY = event.clientY;
    // Cancel camera tween if user begins dragging manually.
    this.camAnimGoalPos = null;
    this.camAnimGoalTarget = null;
  };

  private readonly handlePointerMove = (event: PointerEvent) => {
    this.lastPointerClientX = event.clientX;
    this.lastPointerClientY = event.clientY;
    this.updatePointerNDC(event.clientX, event.clientY);
    this.evaluateHover();
  };

  private readonly handlePointerLeave = () => {
    if (this.hoveredId !== null) {
      this.hoveredId = null;
      this.renderer.domElement.style.cursor = 'grab';
      this.callbacks.onHover(null);
    }
  };

  private readonly handlePointerUp = (event: PointerEvent) => {
    const dx = event.clientX - this.pointerDownX;
    const dy = event.clientY - this.pointerDownY;
    if (Math.hypot(dx, dy) > CLICK_MOVE_THRESHOLD_PX) return;

    this.updatePointerNDC(event.clientX, event.clientY);
    const hitId = this.pickNodeId();
    if (hitId) {
      this.focusNode(hitId);
      this.callbacks.onSelect(hitId);
    }
  };

  private readonly handleWheel = () => {
    this.camAnimGoalPos = null;
    this.camAnimGoalTarget = null;
  };

  static isWebGLAvailable(): boolean {
    try {
      const canvas = document.createElement('canvas');
      return !!(
        window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl'))
      );
    } catch {
      return false;
    }
  }

  constructor(hostEl: HTMLElement, callbacks: TopologyCallbacks) {
    this.hostEl = hostEl;
    this.callbacks = callbacks;

    const width = Math.max(hostEl.clientWidth, 1);
    const height = Math.max(hostEl.clientHeight, 1);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(BG_COLOR);
    this.scene.fog = new THREE.FogExp2(BG_COLOR, 0.016);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 180);
    this.camera.position.copy(this.defaultCamPos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    const dom = this.renderer.domElement;
    dom.style.display = 'block';
    dom.style.width = '100%';
    dom.style.height = '100%';
    dom.style.cursor = 'grab';
    hostEl.appendChild(dom);

    this.controls = new OrbitControls(this.camera, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.06;
    this.controls.minDistance = 4.5;
    this.controls.maxDistance = 68;
    this.controls.target.copy(this.defaultTarget);
    this.controls.update();

    // Shared geometries across all container nodes to keep GPU footprint minimal.
    this.sharedBodyGeometry = new THREE.BoxGeometry(NODE_FOOTPRINT, 1, NODE_FOOTPRINT);
    this.sharedEdgeGeometry = new THREE.EdgesGeometry(this.sharedBodyGeometry);
    this.sharedPadGeometry = new THREE.PlaneGeometry(NODE_FOOTPRINT + 0.34, NODE_FOOTPRINT + 0.34);

    this.setupLights();
    this.buildHostGrid(28);

    this.scene.add(this.hostBaseGroup);
    this.scene.add(this.clustersGroup);
    this.scene.add(this.edgesGroup);
    this.scene.add(this.nodesGroup);

    // Events & observers
    dom.addEventListener('webglcontextlost', this.handleContextLost, false);
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerleave', this.handlePointerLeave);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: true });
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.resizeObserver = new ResizeObserver((entries) => {
      if (this.disposed) return;
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width === 0 || rect.height === 0) return;
      this.camera.aspect = rect.width / rect.height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(rect.width, rect.height);
    });
    this.resizeObserver.observe(hostEl);

    if (!document.hidden) {
      this.lastTime = performance.now();
      this.startLoop();
    }
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight(0xbdd7ff, 0x111827, 0.95);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xe0f2fe, 1.35);
    key.position.set(16, 26, 18);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x38bdf8, 0.55);
    rim.position.set(-18, 12, -16);
    this.scene.add(rim);
  }

  private buildHostGrid(size: number): void {
    if (this.currentGridSize === size) return;
    this.currentGridSize = size;
    this.disposeGroupChildren(this.hostBaseGroup);

    const planeGeo = new THREE.PlaneGeometry(size, size);
    const planeMat = new THREE.MeshStandardMaterial({
      color: 0x0f1520,
      roughness: 0.94,
      metalness: 0.08
    });
    const plane = new THREE.Mesh(planeGeo, planeMat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = -0.02;
    this.hostBaseGroup.add(plane);

    const majorDivisions = Math.max(4, Math.round(size / 2));
    const grid = new THREE.GridHelper(size, majorDivisions, 0x24344d, 0x182233);
    grid.position.y = -0.008;
    const gridMat = grid.material;
    if (Array.isArray(gridMat)) {
      for (const m of gridMat) {
        m.transparent = true;
        m.opacity = 0.65;
      }
    } else {
      gridMat.transparent = true;
      gridMat.opacity = 0.65;
    }
    this.hostBaseGroup.add(grid);
  }

  private rebuildClusterPads(clusters: NetworkClusterMeta[]): void {
    this.disposeGroupChildren(this.clustersGroup);

    for (const cluster of clusters) {
      const geo = new THREE.PlaneGeometry(cluster.width, cluster.depth);
      const mat = new THREE.MeshBasicMaterial({
        color: cluster.isNetwork ? cluster.color : 0x334155,
        transparent: true,
        opacity: cluster.isNetwork ? 0.065 : 0.035,
        depthWrite: false
      });
      const pad = new THREE.Mesh(geo, mat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(cluster.centerX, 0.004, cluster.centerZ);
      this.clustersGroup.add(pad);

      const borderGeo = new THREE.EdgesGeometry(geo);
      const borderMat = new THREE.LineBasicMaterial({
        color: cluster.isNetwork ? cluster.color : 0x475569,
        transparent: true,
        opacity: cluster.isNetwork ? 0.42 : 0.24
      });
      const border = new THREE.LineSegments(borderGeo, borderMat);
      border.rotation.x = -Math.PI / 2;
      border.position.set(cluster.centerX, 0.006, cluster.centerZ);
      this.clustersGroup.add(border);
    }
  }

  private rebuildEdges(edges: NetworkEdge[]): void {
    this.disposeGroupChildren(this.edgesGroup);
    this.edgeLines = [];
    this.currentEdges = edges;

    const segments = 24;
    for (const edge of edges) {
      const from = this.nodeMap.get(edge.fromId);
      const to = this.nodeMap.get(edge.toId);
      if (!from || !to) continue;

      const geo = new THREE.BufferGeometry();
      const positions = new Float32Array((segments + 1) * 3);
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

      const mat = new THREE.LineBasicMaterial({
        color: edge.color,
        transparent: true,
        opacity: 0.44
      });

      const line = new THREE.Line(geo, mat);
      this.edgesGroup.add(line);
      this.edgeLines.push({ line, fromId: edge.fromId, toId: edge.toId, material: mat });
    }

    this.updateEdgeCurves();
  }

  private updateEdgeCurves(): void {
    const start = new THREE.Vector3();
    const end = new THREE.Vector3();
    const mid = new THREE.Vector3();
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);

    for (const entry of this.edgeLines) {
      const from = this.nodeMap.get(entry.fromId);
      const to = this.nodeMap.get(entry.toId);
      if (!from || !to) continue;

      start.set(from.currentX, Math.max(0.28, from.currentHeight * 0.52), from.currentZ);
      end.set(to.currentX, Math.max(0.28, to.currentHeight * 0.52), to.currentZ);

      const dist = start.distanceTo(end);
      const arcHeight = Math.max(start.y, end.y) + Math.min(2.8, Math.max(0.65, dist * 0.22));
      mid.set((start.x + end.x) / 2, arcHeight, (start.z + end.z) / 2);

      const attr = entry.line.geometry.getAttribute('position') as THREE.BufferAttribute;
      const count = attr.count;
      for (let i = 0; i < count; i++) {
        const pt = curve.getPoint(i / (count - 1));
        attr.setXYZ(i, pt.x, pt.y, pt.z);
      }
      attr.needsUpdate = true;

      const touchesFocus =
        this.hoveredId !== null
          ? entry.fromId === this.hoveredId || entry.toId === this.hoveredId
          : this.selectedId !== null
            ? entry.fromId === this.selectedId || entry.toId === this.selectedId
            : false;

      if (this.hoveredId !== null || this.selectedId !== null) {
        entry.material.opacity = touchesFocus ? 0.92 : 0.16;
      } else {
        entry.material.opacity = 0.44;
      }
    }
  }

  private createNodeObject(container: ContainerSummary, x: number, z: number): NodeObject {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const stats = this.metricsById[container.id] ?? null;
    const visualState = resolveVisualState(
      container,
      stats,
      this.metricMode,
      this.alertedIds.has(container.id)
    );
    const palette = VISUAL_STATE_COLORS[visualState];
    const targetHeight = computeTargetHeight(container, stats, this.metricMode);

    const bodyMaterial = new THREE.MeshStandardMaterial({
      color: palette.base,
      emissive: palette.emissive,
      emissiveIntensity: palette.emissiveIntensity,
      roughness: 0.34,
      metalness: 0.42
    });
    const bodyMesh = new THREE.Mesh(this.sharedBodyGeometry, bodyMaterial);
    bodyMesh.scale.y = targetHeight;
    bodyMesh.position.y = targetHeight / 2;
    bodyMesh.userData.containerId = container.id;
    group.add(bodyMesh);

    const edgeMaterial = new THREE.LineBasicMaterial({
      color: palette.edge,
      transparent: true,
      opacity: 0.72
    });
    const edgeLine = new THREE.LineSegments(this.sharedEdgeGeometry, edgeMaterial);
    edgeLine.scale.y = targetHeight;
    edgeLine.position.y = targetHeight / 2;
    group.add(edgeLine);

    const padMaterial = new THREE.MeshBasicMaterial({
      color: palette.edge,
      transparent: true,
      opacity: visualState === 'stopped' ? 0.06 : 0.18,
      depthWrite: false
    });
    const padMesh = new THREE.Mesh(this.sharedPadGeometry, padMaterial);
    padMesh.rotation.x = -Math.PI / 2;
    padMesh.position.y = 0.012;
    group.add(padMesh);

    const labelTexture = createLabelTexture(container.name);
    const labelMaterial = new THREE.SpriteMaterial({
      map: labelTexture,
      transparent: true,
      depthTest: false
    });
    const labelSprite = new THREE.Sprite(labelMaterial);
    labelSprite.scale.set(2.35, 0.52, 1);
    labelSprite.position.y = targetHeight + 0.58;
    group.add(labelSprite);

    this.nodesGroup.add(group);

    return {
      id: container.id,
      container,
      group,
      bodyMesh,
      bodyMaterial,
      edgeLine,
      edgeMaterial,
      padMesh,
      padMaterial,
      labelSprite,
      labelTexture,
      labelMaterial,
      labelText: container.name,
      targetX: x,
      targetZ: z,
      currentX: x,
      currentZ: z,
      targetHeight,
      currentHeight: targetHeight,
      targetBaseColor: new THREE.Color(palette.base),
      targetEmissiveColor: new THREE.Color(palette.emissive),
      targetEdgeColor: new THREE.Color(palette.edge),
      targetEmissiveIntensity: palette.emissiveIntensity,
      visualState
    };
  }

  private disposeNodeObject(node: NodeObject): void {
    this.nodesGroup.remove(node.group);
    node.bodyMaterial.dispose();
    node.edgeMaterial.dispose();
    node.padMaterial.dispose();
    node.labelTexture.dispose();
    node.labelMaterial.dispose();
  }

  public syncContainers(containers: ContainerSummary[], networkFilter: string): void {
    if (this.disposed) return;

    this.containers = containers;
    this.networkFilter = networkFilter;

    const layout = computeTopologyLayout(containers, networkFilter);
    this.buildHostGrid(layout.gridSize);
    this.rebuildClusterPads(layout.clusters);

    const nextIds = new Set(layout.nodes.keys());

    // Remove destroyed or filtered-out nodes cleanly.
    for (const [id, node] of this.nodeMap.entries()) {
      if (!nextIds.has(id)) {
        this.disposeNodeObject(node);
        this.nodeMap.delete(id);
        if (this.hoveredId === id) {
          this.hoveredId = null;
          this.callbacks.onHover(null);
        }
      }
    }

    // Add new nodes or update existing node targets.
    for (const container of containers) {
      const pos = layout.nodes.get(container.id);
      if (!pos) continue;

      const existing = this.nodeMap.get(container.id);
      if (!existing) {
        const created = this.createNodeObject(container, pos.x, pos.z);
        this.nodeMap.set(container.id, created);
      } else {
        existing.container = container;
        existing.targetX = pos.x;
        existing.targetZ = pos.z;

        if (existing.labelText !== container.name) {
          existing.labelTexture.dispose();
          existing.labelTexture = createLabelTexture(container.name);
          existing.labelMaterial.map = existing.labelTexture;
          existing.labelMaterial.needsUpdate = true;
          existing.labelText = container.name;
        }
        this.applyNodeTargets(existing);
      }
    }

    this.rebuildEdges(layout.edges);

    // Compute default overview framing from layout radius.
    const dist = Math.max(12, layout.radius * 1.95);
    this.defaultCamPos.set(dist * 0.72, dist * 0.64, dist * 0.88);
    this.defaultTarget.set(0, 0.75, 0);

    if (!this.hasAutoFramed) {
      this.camera.position.copy(this.defaultCamPos);
      this.controls.target.copy(this.defaultTarget);
      this.controls.update();
      this.hasAutoFramed = true;
    }
  }

  public updateMetrics(metricsById: Record<string, ContainerStats>): void {
    if (this.disposed) return;
    this.metricsById = metricsById;
    for (const node of this.nodeMap.values()) {
      this.applyNodeTargets(node);
    }
    if (this.hoveredId && this.nodeMap.has(this.hoveredId)) {
      this.emitHover(this.hoveredId);
    }
  }

  public setMetricMode(mode: MetricMode): void {
    if (this.disposed || this.metricMode === mode) return;
    this.metricMode = mode;
    for (const node of this.nodeMap.values()) {
      this.applyNodeTargets(node);
    }
  }

  public setAlertedContainers(alertIds: Iterable<string>): void {
    if (this.disposed) return;
    this.alertedIds = new Set(alertIds);
    for (const node of this.nodeMap.values()) {
      this.applyNodeTargets(node);
    }
    if (this.hoveredId && this.nodeMap.has(this.hoveredId)) {
      this.emitHover(this.hoveredId);
    }
  }

  public setSelectedContainer(containerId: string | null): void {
    if (this.disposed) return;
    this.selectedId = containerId;
    if (containerId && this.nodeMap.has(containerId)) {
      this.focusNode(containerId);
    }
  }

  public focusNode(containerId: string): void {
    const node = this.nodeMap.get(containerId);
    if (!node) return;
    const targetY = Math.max(0.65, node.targetHeight * 0.55);
    this.camAnimGoalTarget = new THREE.Vector3(node.targetX, targetY, node.targetZ);
    this.camAnimGoalPos = new THREE.Vector3(
      node.targetX + 5.8,
      targetY + 4.4,
      node.targetZ + 6.4
    );
  }

  public resetCamera(): void {
    this.camAnimGoalTarget = this.defaultTarget.clone();
    this.camAnimGoalPos = this.defaultCamPos.clone();
  }

  public getEdgeCount(): number {
    return this.currentEdges.length;
  }

  public getCurrentNetworkFilter(): string {
    return this.networkFilter;
  }

  public getContainerCount(): number {
    return this.containers.length;
  }

  private applyNodeTargets(node: NodeObject): void {
    const stats = this.metricsById[node.id] ?? null;
    const visualState = resolveVisualState(
      node.container,
      stats,
      this.metricMode,
      this.alertedIds.has(node.id)
    );
    const palette = VISUAL_STATE_COLORS[visualState];

    node.visualState = visualState;
    node.targetHeight = computeTargetHeight(node.container, stats, this.metricMode);
    node.targetBaseColor.setHex(palette.base);
    node.targetEmissiveColor.setHex(palette.emissive);
    node.targetEdgeColor.setHex(palette.edge);
    node.targetEmissiveIntensity = palette.emissiveIntensity;
  }

  private updatePointerNDC(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  private pickNodeId(): string | null {
    const meshes: THREE.Mesh[] = [];
    for (const node of this.nodeMap.values()) {
      meshes.push(node.bodyMesh);
    }
    if (meshes.length === 0) return null;

    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(meshes, false);
    if (hits.length === 0) return null;
    const id = hits[0].object.userData?.containerId;
    return typeof id === 'string' ? id : null;
  }

  private evaluateHover(): void {
    const hitId = this.pickNodeId();
    if (hitId !== this.hoveredId) {
      this.hoveredId = hitId;
      this.renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
    }
    if (hitId) {
      this.emitHover(hitId);
    } else {
      this.callbacks.onHover(null);
    }
  }

  private emitHover(id: string): void {
    const node = this.nodeMap.get(id);
    if (!node) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.callbacks.onHover({
      container: node.container,
      stats: this.metricsById[id] ?? null,
      screenX: this.lastPointerClientX - rect.left,
      screenY: this.lastPointerClientY - rect.top,
      visualState: node.visualState
    });
  }

  private startLoop(): void {
    if (this.rafId !== null || this.disposed) return;
    const tick = (now: number) => {
      if (this.disposed || this.paused || document.hidden) {
        this.rafId = null;
        return;
      }
      const rawDt = (now - this.lastTime) / 1000;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.1);
      this.lastTime = now;
      this.elapsed += dt;

      this.step(dt);
      this.renderer.render(this.scene, this.camera);

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public pause(): void {
    this.paused = true;
    this.stopLoop();
  }

  public resume(): void {
    this.paused = false;
    if (!document.hidden && !this.disposed) {
      this.lastTime = performance.now();
      this.startLoop();
    }
  }

  private step(dt: number): void {
    const posAlpha = 1 - Math.exp(-LERP_SPEED_POSITION * dt);
    const heightAlpha = 1 - Math.exp(-LERP_SPEED_HEIGHT * dt);
    const colorAlpha = 1 - Math.exp(-LERP_SPEED_COLOR * dt);

    for (const node of this.nodeMap.values()) {
      node.currentX = THREE.MathUtils.lerp(node.currentX, node.targetX, posAlpha);
      node.currentZ = THREE.MathUtils.lerp(node.currentZ, node.targetZ, posAlpha);
      node.currentHeight = THREE.MathUtils.lerp(node.currentHeight, node.targetHeight, heightAlpha);

      const isHovered = this.hoveredId === node.id;
      const isSelected = this.selectedId === node.id;
      const displayHeight = node.currentHeight + (isHovered ? 0.14 : 0);

      node.group.position.set(node.currentX, 0, node.currentZ);
      node.bodyMesh.scale.y = displayHeight;
      node.bodyMesh.position.y = displayHeight / 2;

      node.edgeLine.scale.y = displayHeight;
      node.edgeLine.position.y = displayHeight / 2;

      node.labelSprite.position.y = displayHeight + 0.56;

      node.bodyMaterial.color.lerp(node.targetBaseColor, colorAlpha);
      node.bodyMaterial.emissive.lerp(node.targetEmissiveColor, colorAlpha);
      node.edgeMaterial.color.lerp(node.targetEdgeColor, colorAlpha);
      node.padMaterial.color.lerp(node.targetEdgeColor, colorAlpha);

      let targetIntensity = node.targetEmissiveIntensity;
      const isAlerted = this.alertedIds.has(node.id);
      if (isAlerted) {
        // Stronger, faster red pulse for containers with active critical alerts.
        targetIntensity += 0.34 + Math.sin(this.elapsed * 7.2) * 0.34;
      } else if (node.visualState === 'high' || node.visualState === 'error') {
        targetIntensity += Math.sin(this.elapsed * 4.2) * 0.16;
      }
      if (isSelected) targetIntensity += 0.32;
      else if (isHovered) targetIntensity += 0.22;

      node.bodyMaterial.emissiveIntensity = THREE.MathUtils.lerp(
        node.bodyMaterial.emissiveIntensity,
        Math.max(0.04, targetIntensity),
        colorAlpha
      );
      node.edgeMaterial.opacity = isAlerted
        ? 0.72 + (Math.sin(this.elapsed * 7.2) * 0.5 + 0.5) * 0.28
        : isSelected
          ? 1
          : isHovered
            ? 0.95
            : 0.68;
      node.padMaterial.opacity = isAlerted
        ? 0.24 + (Math.sin(this.elapsed * 7.2) * 0.5 + 0.5) * 0.34
        : isSelected
          ? 0.42
          : isHovered
            ? 0.32
            : node.visualState === 'stopped'
              ? 0.06
              : 0.18;
    }

    this.updateEdgeCurves();

    if (this.camAnimGoalPos && this.camAnimGoalTarget) {
      const camAlpha = 1 - Math.exp(-LERP_SPEED_CAMERA * dt);
      this.camera.position.lerp(this.camAnimGoalPos, camAlpha);
      this.controls.target.lerp(this.camAnimGoalTarget, camAlpha);

      if (
        this.camera.position.distanceTo(this.camAnimGoalPos) < 0.08 &&
        this.controls.target.distanceTo(this.camAnimGoalTarget) < 0.05
      ) {
        this.camera.position.copy(this.camAnimGoalPos);
        this.controls.target.copy(this.camAnimGoalTarget);
        this.camAnimGoalPos = null;
        this.camAnimGoalTarget = null;
      }
    }

    this.controls.update();
  }

  private disposeGroupChildren(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.LineSegments) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) {
          for (const m of child.material) m.dispose();
        } else {
          child.material.dispose();
        }
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();

    this.resizeObserver.disconnect();
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    const dom = this.renderer.domElement;
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerleave', this.handlePointerLeave);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('wheel', this.handleWheel);

    for (const node of this.nodeMap.values()) {
      this.disposeNodeObject(node);
    }
    this.nodeMap.clear();

    this.disposeGroupChildren(this.hostBaseGroup);
    this.disposeGroupChildren(this.clustersGroup);
    this.disposeGroupChildren(this.edgesGroup);

    this.sharedBodyGeometry.dispose();
    this.sharedEdgeGeometry.dispose();
    this.sharedPadGeometry.dispose();

    this.controls.dispose();
    this.renderer.dispose();

    if (dom.parentElement === this.hostEl) {
      this.hostEl.removeChild(dom);
    }
  }
}
