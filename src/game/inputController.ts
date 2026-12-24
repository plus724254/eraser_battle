import * as THREE from 'three';
import {
  computeAccuracyBreakdown,
  computeEdgeFactor,
  type AccuracyBreakdown,
} from '../core/accuracy';
import type { AssembledMetrics, StationeryKind, Vec2, Vec3 } from '../core/types';

export interface ActiveAimState {
  playerId: string;
  hitPartIndex: number;
  hitPartKind: StationeryKind;
  localPoint: Vec3;
  worldHitPoint: THREE.Vector3;
  worldComPoint: THREE.Vector3;
  direction: Vec2;
  power: number;
  accuracy: AccuracyBreakdown;
}

export interface InputControllerCallbacks {
  getControllablePiece: () => {
    playerId: string;
    meshGroup: THREE.Group;
    metrics: AssembledMetrics;
  } | null;
  onAimUpdate: (aim: ActiveAimState | null) => void;
  onCommitFlick: (aim: ActiveAimState) => void;
  onOrbitDesk: (deltaYaw: number) => void;
  onPanDesk: (deltaX: number, deltaY: number) => void;
}

const MAX_DRAG_DISTANCE = 2.8;
const MIN_DRAG_DISTANCE = 0.18;

export class InputController {
  private readonly domElement: HTMLElement;
  private readonly camera: THREE.Camera;
  private readonly callbacks: InputControllerCallbacks;

  private readonly raycaster = new THREE.Raycaster();
  private readonly deskPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly pointerNdc = new THREE.Vector2();

  private enabled = false;
  private mode: 'none' | 'aiming' | 'orbit' | 'pan' = 'none';
  private activePointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private lockedHit: {
    playerId: string;
    hitPartIndex: number;
    hitPartKind: StationeryKind;
    localPoint: Vec3;
    worldHitPoint: THREE.Vector3;
    worldComPoint: THREE.Vector3;
    edgeFactor: number;
  } | null = null;
  private currentAim: ActiveAimState | null = null;

  constructor(
    domElement: HTMLElement,
    camera: THREE.Camera,
    callbacks: InputControllerCallbacks
  ) {
    this.domElement = domElement;
    this.camera = camera;
    this.callbacks = callbacks;

    this.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.domElement.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled && this.mode === 'aiming') {
      this.cancelAim();
    }
  }

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private updatePointerNdc(e: PointerEvent): void {
    const rect = this.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private intersectDeskPlane(e: PointerEvent): THREE.Vector3 | null {
    this.updatePointerNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const out = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.deskPlane, out);
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.activePointerId !== null) return;

    // 滑鼠右鍵旋轉鏡頭角度
    if (e.pointerType === 'mouse' && e.button === 2) {
      this.activePointerId = e.pointerId;
      this.mode = 'orbit';
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      return;
    }

    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const controllable = this.enabled
      ? this.callbacks.getControllablePiece()
      : null;

    if (controllable) {
      this.updatePointerNdc(e);
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);

      // 1. 先嘗試精準 Raycast 點中 3D 文具模型（保留點中心 vs 點邊角的精準施力點！）
      const hits = this.raycaster.intersectObject(controllable.meshGroup, true);
      const validHit = hits.find(
        (h) => typeof h.object.userData.partIndex === 'number'
      );

      let partIndex = 0;
      let partKind: StationeryKind =
        controllable.metrics.resolvedParts[0].spec.kind;
      let worldHitPoint: THREE.Vector3 | null = null;

      if (validHit) {
        partIndex = validHit.object.userData.partIndex as number;
        partKind = validHit.object.userData.partKind as StationeryKind;
        worldHitPoint = validHit.point.clone();
      } else {
        // 2. 適度磁吸容錯（不覆蓋整張桌，保留空白處拖動平移視角的空間）
        const planePt = this.intersectDeskPlane(e);
        if (planePt) {
          const localPlanePt = controllable.meshGroup.worldToLocal(
            planePt.clone()
          );
          let bestDist = Infinity;
          let bestClampedLocal = new THREE.Vector3();

          controllable.metrics.resolvedParts.forEach((rp, idx) => {
            const dx = localPlanePt.x - rp.comOffset.x;
            const dz = localPlanePt.z - rp.comOffset.z;
            const cos = Math.cos(-rp.part.rotationY);
            const sin = Math.sin(-rp.part.rotationY);
            const lx = dx * cos - dz * sin;
            const lz = dx * sin + dz * cos;

            const hx = rp.spec.size.x * 0.5;
            const hz = rp.spec.size.z * 0.5;
            const cx = Math.max(-hx, Math.min(hx, lx));
            const cz = Math.max(-hz, Math.min(hz, lz));
            const dist = Math.hypot(lx - cx, lz - cz);

            if (dist < bestDist) {
              bestDist = dist;
              partIndex = idx;
              partKind = rp.spec.kind;
              const wCos = Math.cos(rp.part.rotationY);
              const wSin = Math.sin(rp.part.rotationY);
              bestClampedLocal.set(
                rp.comOffset.x + cx * wCos - cz * wSin,
                rp.comOffset.y + rp.spec.size.y * 0.3,
                rp.comOffset.z + cx * wSin + cz * wCos
              );
            }
          });

          const magnetRadius = e.pointerType === 'touch' ? 1.05 : 0.75;
          if (bestDist <= magnetRadius) {
            worldHitPoint = controllable.meshGroup.localToWorld(
              bestClampedLocal.clone()
            );
          }
        }
      }

      if (worldHitPoint) {
        this.activePointerId = e.pointerId;
        const localVec = controllable.meshGroup.worldToLocal(
          worldHitPoint.clone()
        );
        const worldComPoint = controllable.meshGroup.position.clone();
        const rp = controllable.metrics.resolvedParts[partIndex];
        const edgeFactor = rp
          ? computeEdgeFactor(
              { x: localVec.x, y: localVec.y, z: localVec.z },
              rp.comOffset,
              rp.spec.size,
              rp.part.rotationY
            )
          : 0.25;

        this.lockedHit = {
          playerId: controllable.playerId,
          hitPartIndex: partIndex,
          hitPartKind: partKind,
          localPoint: { x: localVec.x, y: localVec.y, z: localVec.z },
          worldHitPoint,
          worldComPoint,
          edgeFactor,
        };
        this.mode = 'aiming';
        this.currentAim = null;
        return;
      }
    }

    // 點在課桌空白處：按住拖曳即可平移移動視角（手機與電腦皆適用！）
    this.activePointerId = e.pointerId;
    this.mode = 'pan';
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointerId) return;

    if (this.mode === 'orbit') {
      const dx = e.clientX - this.lastPointerX;
      this.lastPointerX = e.clientX;
      this.callbacks.onOrbitDesk(-dx * 0.0075);
      return;
    }

    if (this.mode === 'pan') {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.callbacks.onPanDesk(dx, dy);
      return;
    }

    if (this.mode === 'aiming' && this.lockedHit) {
      const planePt = this.intersectDeskPlane(e);
      if (!planePt) return;

      // 彈弓式拉弓：從當前拖曳點指向施力點，鏡頭完全不動所以 100% 精準穩定！
      const pullX = this.lockedHit.worldHitPoint.x - planePt.x;
      const pullZ = this.lockedHit.worldHitPoint.z - planePt.z;
      const dist = Math.hypot(pullX, pullZ);

      if (dist < MIN_DRAG_DISTANCE) {
        this.currentAim = null;
        this.callbacks.onAimUpdate(null);
        return;
      }

      const dirX = pullX / dist;
      const dirZ = pullZ / dist;
      const power = Math.min(
        1,
        (dist - MIN_DRAG_DISTANCE) / (MAX_DRAG_DISTANCE - MIN_DRAG_DISTANCE)
      );
      const accuracy = computeAccuracyBreakdown(
        this.lockedHit.hitPartKind,
        this.lockedHit.edgeFactor,
        power
      );

      this.currentAim = {
        playerId: this.lockedHit.playerId,
        hitPartIndex: this.lockedHit.hitPartIndex,
        hitPartKind: this.lockedHit.hitPartKind,
        localPoint: this.lockedHit.localPoint,
        worldHitPoint: this.lockedHit.worldHitPoint.clone(),
        worldComPoint: this.lockedHit.worldComPoint.clone(),
        direction: { x: dirX, z: dirZ },
        power,
        accuracy,
      };
      this.callbacks.onAimUpdate(this.currentAim);
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointerId) return;
    this.activePointerId = null;

    if (this.mode === 'aiming') {
      const committed = this.currentAim;
      this.mode = 'none';
      this.lockedHit = null;
      this.currentAim = null;
      if (committed && committed.power >= 0.06) {
        this.callbacks.onCommitFlick(committed);
      } else {
        this.callbacks.onAimUpdate(null);
      }
      return;
    }

    this.mode = 'none';
  };

  public cancelAim(): void {
    this.mode = 'none';
    this.activePointerId = null;
    this.lockedHit = null;
    this.currentAim = null;
    this.callbacks.onAimUpdate(null);
  }

  public dispose(): void {
    this.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.domElement.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
  }
}
