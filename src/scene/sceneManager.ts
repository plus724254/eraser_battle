import * as THREE from 'three';
import { ARENA_CATALOG, type ArenaId } from '../core/arenaCatalog';
import type { CameraMode } from '../core/types';
import { createClassroomArenaGroup } from './deskMesh';

export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public deskGroup: THREE.Group;

  private arenaId: ArenaId = 'classic_desk';
  private cameraMode: CameraMode = 'overview';
  private readonly targetCamPos = new THREE.Vector3(0, 6.2, 7.6);
  private readonly targetLookAt = new THREE.Vector3(0, 0, 0.15);
  private readonly currentLookAt = new THREE.Vector3(0, 0, 0.15);
  private overviewOrbitYaw = 0;

  constructor(container: HTMLElement) {
    this.scene = new THREE.Scene();
    // 午後陽光台灣教室暖色環境背景
    this.scene.background = new THREE.Color(0xefe3ce);
    this.scene.fog = new THREE.Fog(0xefe3ce, 18, 38);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 80);
    this.camera.position.copy(this.targetCamPos);
    this.camera.lookAt(this.currentLookAt);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.setupAfternoonClassroomLights();
    this.deskGroup = createClassroomArenaGroup(ARENA_CATALOG[this.arenaId]);
    this.scene.add(this.deskGroup);

    window.addEventListener('resize', this.handleResize);
  }

  private setupAfternoonClassroomLights(): void {
    // 教室窗外自然天光 + 暖木反射地光
    const hemi = new THREE.HemisphereLight(0xfff6e5, 0x9b7a58, 0.82);
    this.scene.add(hemi);

    // 午後斜射暖黃陽光（投射清晰柔和長陰影）
    const sun = new THREE.DirectionalLight(0xffe0a6, 1.55);
    sun.position.set(7.5, 11.5, 5.2);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 28;
    const d = 7.5;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    // 另一側微弱教室日光燈補光，避免暗部過黑
    const fill = new THREE.DirectionalLight(0xd9ecff, 0.38);
    fill.position.set(-6, 7, -4);
    this.scene.add(fill);
  }

  public setArena(arenaId: ArenaId): void {
    if (this.arenaId === arenaId && this.deskGroup) return;
    this.arenaId = arenaId;
    this.scene.remove(this.deskGroup);
    this.deskGroup = createClassroomArenaGroup(ARENA_CATALOG[arenaId]);
    this.scene.add(this.deskGroup);
    if (this.cameraMode === 'overview') {
      this.applyOverviewCamera();
    } else if (this.cameraMode === 'topdown') {
      this.setCameraMode('topdown');
    }
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    if (mode === 'overview') {
      this.applyOverviewCamera();
    } else if (mode === 'topdown') {
      const w = ARENA_CATALOG[this.arenaId].width;
      this.targetCamPos.set(0, Math.max(10.6, w * 1.12), 0.01);
      this.targetLookAt.set(0, 0, 0);
    }
  }

  public getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  public rotateOverviewOrbit(deltaYaw: number): void {
    this.overviewOrbitYaw += deltaYaw;
    if (this.cameraMode === 'overview') {
      this.applyOverviewCamera();
    }
  }

  private applyOverviewCamera(): void {
    const arena = ARENA_CATALOG[this.arenaId];
    const radius = arena.width > 10 ? 8.9 : 7.8;
    const height = arena.width > 10 ? 6.8 : 6.2;
    this.targetCamPos.set(
      Math.sin(this.overviewOrbitYaw) * radius,
      height,
      Math.cos(this.overviewOrbitYaw) * radius
    );
    this.targetLookAt.set(0, -0.1, 0.1);
  }

  /**
   * 趴在課桌邊瞄準特寫視角：鏡頭平滑拉近並放低至文具後方，清楚看清 3D 手指、施力點與散射扇形
   */
  public setAimingCamera(
    piecePos: THREE.Vector3,
    aimDirX: number,
    aimDirZ: number
  ): void {
    this.cameraMode = 'aiming';
    const backDist = 3.25;
    const height = 2.05;
    // 稍微偏側一點讓 3D 手指與目標都不被遮擋
    const sideX = -aimDirZ * 0.45;
    const sideZ = aimDirX * 0.45;

    this.targetCamPos.set(
      piecePos.x - aimDirX * backDist + sideX,
      Math.max(1.4, piecePos.y + height),
      piecePos.z - aimDirZ * backDist + sideZ
    );
    this.targetLookAt.set(
      piecePos.x + aimDirX * 1.55,
      Math.max(0.05, piecePos.y + 0.08),
      piecePos.z + aimDirZ * 1.55
    );
  }

  /**
   * 彈射後平滑退回全景並微幅注視移動中的文具
   */
  public setFollowCamera(focusPoint: THREE.Vector3): void {
    this.cameraMode = 'follow';
    const radius = 7.7;
    this.targetCamPos.set(
      Math.sin(this.overviewOrbitYaw) * radius + focusPoint.x * 0.2,
      6.1,
      Math.cos(this.overviewOrbitYaw) * radius + focusPoint.z * 0.16
    );
    this.targetLookAt.set(focusPoint.x * 0.35, 0, focusPoint.z * 0.35);
  }

  public update(dt: number): void {
    const smooth = 1 - Math.exp(-dt * 6.5);
    this.camera.position.lerp(this.targetCamPos, smooth);
    this.currentLookAt.lerp(this.targetLookAt, smooth);
    this.camera.lookAt(this.currentLookAt);
  }

  public render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private handleResize = (): void => {
    const parent = this.renderer.domElement.parentElement;
    const width = parent?.clientWidth || window.innerWidth;
    const height = parent?.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  public dispose(): void {
    window.removeEventListener('resize', this.handleResize);
    this.renderer.dispose();
  }
}
