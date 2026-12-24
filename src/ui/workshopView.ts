import * as THREE from 'three';
import { assembleBlueprint, snapToGrid } from '../core/assembly';
import { STATIONERY_CATALOG, STATIONERY_LIST } from '../core/stationeryCatalog';
import { saveCustomBlueprint, setActiveBlueprintId } from '../core/storage';
import type { StationeryBlueprint, StationeryKind } from '../core/types';
import { buildStationeryAssemblyMesh } from '../scene/stationeryMesh';

export interface WorkshopCallbacks {
  onConfirm: (blueprint: StationeryBlueprint) => void;
  onCancel: () => void;
}

type BindStyle = 'side' | 'stack';

/**
 * 簡化版 3D 橡皮筋綑綁工坊：
 * 只需選「主文具」＋「副文具」＋「並排綁 / 疊上方」，自動精準貼合不穿模！
 */
export class WorkshopView {
  private readonly root: HTMLElement;
  private readonly callbacks: WorkshopCallbacks;

  private mainKind: StationeryKind;
  private subKind: StationeryKind | null;
  private bindStyle: BindStyle;
  private customName: string;

  private previewRenderer: THREE.WebGLRenderer | null = null;
  private previewOrbitYaw = 0.65;
  private previewRaf = 0;

  constructor(
    container: HTMLElement,
    initialBlueprint: StationeryBlueprint,
    callbacks: WorkshopCallbacks
  ) {
    this.root = container;
    this.callbacks = callbacks;

    this.mainKind = initialBlueprint.parts[0]?.kind ?? 'pencil_case';
    this.subKind = initialBlueprint.parts[1]?.kind ?? 'eraser';
    this.bindStyle =
      initialBlueprint.parts[1]?.layer === 1 ? 'stack' : 'side';
    this.customName = this.buildDefaultName();
    this.render();
  }

  private buildDefaultName(): string {
    const main = STATIONERY_CATALOG[this.mainKind].shortName;
    if (!this.subKind) return main;
    const sub = STATIONERY_CATALOG[this.subKind].shortName;
    return this.bindStyle === 'stack' ? `${main}疊${sub}` : `${main}綁${sub}`;
  }

  private buildCurrentBlueprint(): StationeryBlueprint {
    const mainSpec = STATIONERY_CATALOG[this.mainKind];
    const parts: StationeryBlueprint['parts'] = [
      { uid: 'p1', kind: this.mainKind, x: 0, z: 0, rotationY: 0, layer: 0 },
    ];

    if (this.subKind) {
      const subSpec = STATIONERY_CATALOG[this.subKind];
      if (this.bindStyle === 'stack') {
        // 疊在主文具上方微偏前，形成配重戰車效果
        const offsetX = snapToGrid(
          Math.max(0, (mainSpec.size.x - subSpec.size.x) * 0.28)
        );
        parts.push({
          uid: 'p2',
          kind: this.subKind,
          x: offsetX,
          z: 0,
          rotationY: 0,
          layer: 1,
        });
      } else {
        // 並排緊貼在主文具側面，自動加上橡皮筋綁帶
        const offsetZ = snapToGrid((mainSpec.size.z + subSpec.size.z) * 0.5);
        parts.push({
          uid: 'p2',
          kind: this.subKind,
          x: 0,
          z: offsetZ,
          rotationY: 0,
          layer: 0,
        });
      }
    }

    return {
      id: `custom-${this.mainKind}-${this.subKind ?? 'none'}-${this.bindStyle}`,
      name: this.customName.trim() || this.buildDefaultName(),
      parts,
      createdAt: Date.now(),
      isPreset: false,
    };
  }

  private render(): void {
    this.disposePreview();
    const bp = this.buildCurrentBlueprint();
    const metrics = assembleBlueprint(bp);

    const slideText =
      metrics.baseFriction <= 0.22
        ? '超滑'
        : metrics.baseFriction >= 0.48
          ? '超穩急煞'
          : '適中';
    const accText =
      metrics.avgSpreadDeg <= 2.5
        ? '超準'
        : metrics.avgSpreadDeg >= 6.0
          ? '較飄'
          : '普通';

    this.root.innerHTML = `
      <div class="overlay-center pointer-auto">
        <div class="blackboard-card workshop-shell" style="width:min(820px, 100%);">
          <div class="workshop-left">
            <div>
              <h2 style="margin:0;color:var(--chalk-yellow);font-size:20px;">🔗 橡皮筋綑綁改裝</h2>
              <div style="font-size:12.5px;opacity:0.85;">把兩個文具用橡皮筋綁在一起，重算重量與質心！</div>
            </div>

            <div class="workshop-canvas-wrap" id="ws-canvas-host">
              <div class="workshop-canvas-hint">3D 即時預覽（紅點為質心）</div>
            </div>

            <div class="metrics-grid">
              <div class="metric-chip">總重量 <strong>${metrics.totalMass.toFixed(1)} kg</strong></div>
              <div class="metric-chip">滑行手感 <strong>${slideText}</strong></div>
              <div class="metric-chip">彈射準度 <strong>${accText}</strong></div>
              <div class="metric-chip">組合點數 <strong>${metrics.totalCost} / 100</strong></div>
            </div>

            ${!metrics.isValid ? `<div class="error-banner">⚠️ ${metrics.validationError}</div>` : ''}
          </div>

          <div class="notebook-card workshop-right" style="justify-content:space-between;">
            <div style="display:flex;flex-direction:column;gap:14px;">
              <div>
                <div style="font-size:13.5px;font-weight:700;margin-bottom:6px;color:var(--board-deep);">1. 選底層主文具（決定滑行摩擦力）</div>
                <div class="parts-chip-list">
                  ${STATIONERY_LIST.map(
                    (s) => `
                    <button class="part-chip ${this.mainKind === s.kind ? 'selected' : ''}" data-main="${s.kind}">
                      ${s.shortName}
                    </button>
                  `
                  ).join('')}
                </div>
              </div>

              <div>
                <div style="font-size:13.5px;font-weight:700;margin-bottom:6px;color:var(--board-deep);">2. 選要綁上去的副文具</div>
                <div class="parts-chip-list">
                  <button class="part-chip ${this.subKind === null ? 'selected' : ''}" data-sub="none">不綁副文具</button>
                  ${STATIONERY_LIST.map(
                    (s) => `
                    <button class="part-chip ${this.subKind === s.kind ? 'selected' : ''}" data-sub="${s.kind}">
                      + ${s.shortName}
                    </button>
                  `
                  ).join('')}
                </div>
              </div>

              ${
                this.subKind
                  ? `
                <div>
                  <div style="font-size:13.5px;font-weight:700;margin-bottom:6px;color:var(--board-deep);">3. 選橡皮筋綁法</div>
                  <div class="field-row">
                    <button class="btn btn-sm ${this.bindStyle === 'side' ? 'btn-green' : 'btn-paper'}" id="ws-style-side">
                      ↔️ 並排綁旁邊（變寬好掃人）
                    </button>
                    <button class="btn btn-sm ${this.bindStyle === 'stack' ? 'btn-green' : 'btn-paper'}" id="ws-style-stack">
                      ⬆️ 疊在上方（加重又保底層滑度）
                    </button>
                  </div>
                </div>
              `
                  : ''
              }
            </div>

            <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px;">
              <button class="btn btn-paper" id="ws-cancel">返回</button>
              <button class="btn btn-primary" id="ws-confirm" ${!metrics.isValid ? 'disabled' : ''}>✅ 用這個出戰</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.bindEvents();
    this.mountPreviewScene(metrics);
  }

  private bindEvents(): void {
    this.root.querySelector('#ws-cancel')?.addEventListener('click', () => {
      this.dispose();
      this.callbacks.onCancel();
    });

    this.root.querySelector('#ws-confirm')?.addEventListener('click', () => {
      const bp = this.buildCurrentBlueprint();
      const metrics = assembleBlueprint(bp);
      if (!metrics.isValid) return;
      if (bp.parts.length >= 2) {
        saveCustomBlueprint(bp);
      }
      setActiveBlueprintId(bp.id);
      this.dispose();
      this.callbacks.onConfirm(bp);
    });

    this.root.querySelectorAll<HTMLElement>('[data-main]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.mainKind = btn.dataset.main as StationeryKind;
        this.customName = this.buildDefaultName();
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.sub!;
        this.subKind = val === 'none' ? null : (val as StationeryKind);
        this.customName = this.buildDefaultName();
        this.render();
      });
    });

    this.root.querySelector('#ws-style-side')?.addEventListener('click', () => {
      this.bindStyle = 'side';
      this.customName = this.buildDefaultName();
      this.render();
    });

    this.root
      .querySelector('#ws-style-stack')
      ?.addEventListener('click', () => {
        this.bindStyle = 'stack';
        this.customName = this.buildDefaultName();
        this.render();
      });
  }

  private mountPreviewScene(metrics: ReturnType<typeof assembleBlueprint>): void {
    const host = this.root.querySelector<HTMLElement>('#ws-canvas-host');
    if (!host) return;
    const w = host.clientWidth || 380;
    const h = host.clientHeight || 240;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xebd9bc);
    const camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 40);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    host.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xfff6e5, 0xa0805c, 0.9));
    const sun = new THREE.DirectionalLight(0xffe0a6, 1.4);
    sun.position.set(3, 5, 3);
    sun.castShadow = true;
    scene.add(sun);

    const table = new THREE.Mesh(
      new THREE.CylinderGeometry(2.0, 2.1, 0.18, 36),
      new THREE.MeshStandardMaterial({ color: 0xc99257, roughness: 0.65 })
    );
    table.position.y = -0.09;
    table.receiveShadow = true;
    scene.add(table);

    const built = buildStationeryAssemblyMesh(metrics, 'preview', '#e05246');
    built.root.position.set(0, metrics.centerOfMass.y, 0);
    built.comMarker.visible = true;
    scene.add(built.root);

    this.previewRenderer = renderer;

    const tick = () => {
      this.previewRaf = window.requestAnimationFrame(tick);
      this.previewOrbitYaw += 0.008;
      const dist = 3.4;
      camera.position.set(
        Math.sin(this.previewOrbitYaw) * dist,
        2.0,
        Math.cos(this.previewOrbitYaw) * dist
      );
      camera.lookAt(0, 0.2, 0);
      renderer.render(scene, camera);
    };
    tick();
  }

  private disposePreview(): void {
    window.cancelAnimationFrame(this.previewRaf);
    this.previewRenderer?.dispose();
    this.previewRenderer = null;
  }

  public dispose(): void {
    this.disposePreview();
  }
}
