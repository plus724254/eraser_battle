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
  private readonly panOffset = new THREE.Vector3(0, 0, 0);

  private isPortraitViewport(): boolean {
    return this.camera.aspect < 0.85;
  }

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
    this.applyOverviewCamera();
    this.camera.position.copy(this.targetCamPos);
    this.currentLookAt.copy(this.targetLookAt);
    this.camera.lookAt(this.currentLookAt);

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
      const arena = ARENA_CATALOG[this.arenaId];
      const portrait = this.isPortraitViewport();
      const aspect = Math.max(0.4, this.camera.aspect);
      const vFov = THREE.MathUtils.degToRad(this.camera.fov);
      const tanHalfV = Math.tan(vFov * 0.5);
      const tanHalfH = tanHalfV * aspect;

      // 直屏時俯視也自動配合縱向長邊（玩家在下方、對手在上方），確保整張桌完整入鏡！
      const spanScreenV = (portrait ? arena.width : arena.depth) * 1.18;
      const spanScreenH = (portrait ? arena.depth : arena.width) * 1.18;
      const neededHeight = Math.max(
        spanScreenV / (2 * tanHalfV),
        spanScreenH / (2 * tanHalfH),
        9.5
      );

      if (portrait) {
        // 稍微從 -X 偏移 0.04 讓 camera.up 自然對齊：-X（玩家1）在畫面下方、+X（對手）在畫面上方
        this.targetCamPos.set(
          -0.04 + this.panOffset.x,
          neededHeight,
          this.panOffset.z
        );
      } else {
        this.targetCamPos.set(
          this.panOffset.x,
          neededHeight,
          0.04 + this.panOffset.z
        );
      }
      this.targetLookAt.set(this.panOffset.x, 0, this.panOffset.z);
    }
  }

  public getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  public rotateOverviewOrbit(deltaYaw: number): void {
    this.overviewOrbitYaw += deltaYaw;
    if (this.cameraMode === 'overview' || this.cameraMode === 'follow') {
      this.applyOverviewCamera();
    }
  }

  /**
   * 依螢幕拖曳像素平滑平移課桌視角（像拖動地圖一樣自然，並限制在課桌安全範圍內）
   */
  public panCameraByScreenDelta(deltaX: number, deltaY: number): void {
    const arena = ARENA_CATALOG[this.arenaId];
    // 取得攝影機水平右向量與水平前向量
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 0.0001) {
      forward.set(0, 0, -1);
    } else {
      forward.normalize();
    }
    const right = new THREE.Vector3()
      .crossVectors(forward, new THREE.Vector3(0, 1, 0))
      .normalize();

    const speed = 0.014;
    this.panOffset.addScaledVector(right, -deltaX * speed);
    this.panOffset.addScaledVector(forward, deltaY * speed);

    // 限制平移範圍不超出課桌太多
    const maxX = arena.width * 0.48;
    const maxZ = arena.depth * 0.55;
    this.panOffset.x = Math.max(-maxX, Math.min(maxX, this.panOffset.x));
    this.panOffset.z = Math.max(-maxZ, Math.min(maxZ, this.panOffset.z));

    if (this.cameraMode === 'topdown') {
      this.setCameraMode('topdown');
    } else {
      this.cameraMode = 'overview';
      this.applyOverviewCamera();
    }
  }

  public resetView(): void {
    this.panOffset.set(0, 0, 0);
    this.overviewOrbitYaw = 0;
    this.cameraMode = 'overview';
    this.applyOverviewCamera();
  }

  private applyOverviewCamera(): void {
    const arena = ARENA_CATALOG[this.arenaId];
    const portrait = this.isPortraitViewport();
    const aspect = Math.max(0.4, this.camera.aspect);
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const tanHalfV = Math.tan(vFov * 0.5);
    const tanHalfH = tanHalfV * aspect;

    // 手機直屏自動將鏡頭轉 -90°（從 -X 側看向 +X），讓玩家在畫面下方、對手在畫面上方，長條課桌完美填滿直屏！
    const baseYaw = portrait ? -Math.PI * 0.5 : 0;
    const totalYaw = baseYaw + this.overviewOrbitYaw;

    const screenWidthSpan = (portrait ? arena.depth : arena.width) * 1.18;
    const screenDepthSpan = (portrait ? arena.width : arena.depth) * 1.16;
    const distForWidth = screenWidthSpan / (2 * tanHalfH);
    const distForDepth = screenDepthSpan / (2 * tanHalfV);
    const dist = Math.max(9.8, distForWidth * 0.98, distForDepth * 0.94);

    // 俯斜仰角（手機直屏略微抬高仰角並微調視點偏玩家側，讓課桌居中偏上、底部空出大拇指拉弓空間）
    const elev = portrait ? 0.92 : 0.68;
    const radius = Math.cos(elev) * dist;
    const height = Math.sin(elev) * dist;

    const baseLookX = (portrait ? -0.55 : 0) + this.panOffset.x;
    const baseLookZ = this.panOffset.z;

    this.targetCamPos.set(
      Math.sin(totalYaw) * radius + baseLookX,
      height,
      Math.cos(totalYaw) * radius + baseLookZ
    );
    this.targetLookAt.set(baseLookX, -0.1, baseLookZ);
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
    this.applyOverviewCamera();
    this.targetLookAt.set(focusPoint.x * 0.22, -0.05, focusPoint.z * 0.22);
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
    if (this.cameraMode === 'overview') {
      this.applyOverviewCamera();
    } else if (this.cameraMode === 'topdown') {
      this.setCameraMode('topdown');
    }
  };

  public dispose(): void {
    window.removeEventListener('resize', this.handleResize);
    this.renderer.dispose();
  }
}
