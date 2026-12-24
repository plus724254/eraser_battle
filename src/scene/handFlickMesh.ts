import * as THREE from 'three';

type HandState = 'hidden' | 'charging' | 'flicking' | 'fading';

export class HandFlickAnimator {
  public readonly root = new THREE.Group();
  private readonly handPivot = new THREE.Group();
  private readonly indexBasePivot = new THREE.Group();
  private readonly indexTipPivot = new THREE.Group();
  private readonly thumbPivot = new THREE.Group();
  private readonly materials: THREE.MeshStandardMaterial[] = [];

  private state: HandState = 'hidden';
  private chargePower = 0;
  private flickElapsed = 0;
  private fadeElapsed = 0;
  private hitTriggered = false;
  private onImpactCallback: (() => void) | null = null;
  private basePos = new THREE.Vector3();
  private baseYaw = 0;

  constructor() {
    this.buildHandModel();
    this.root.visible = false;
  }

  private buildHandModel(): void {
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xf4c39c,
      roughness: 0.58,
      metalness: 0.02,
      transparent: true,
      opacity: 1,
    });
    const sleeveMat = new THREE.MeshStandardMaterial({
      color: 0xf7f9fc,
      roughness: 0.85,
      transparent: true,
      opacity: 1,
    });
    const nailMat = new THREE.MeshStandardMaterial({
      color: 0xfce1d0,
      roughness: 0.35,
      transparent: true,
      opacity: 1,
    });
    this.materials.push(skinMat, sleeveMat, nailMat);

    // 整個手部以 +X 為彈指前方（指尖朝 +X 方向敲擊施力點）
    this.root.add(this.handPivot);

    // 手掌
    const palm = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.24, 0.56),
      skinMat
    );
    palm.position.set(-0.62, 0.16, 0.06);
    palm.castShadow = true;
    this.handPivot.add(palm);

    // 手腕與白色小學生制服袖口
    const wrist = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.21, 0.5, 14),
      skinMat
    );
    wrist.rotation.z = Math.PI * 0.5;
    wrist.position.set(-1.12, 0.18, 0.06);
    wrist.castShadow = true;
    this.handPivot.add(wrist);

    const sleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.26, 0.55, 14),
      sleeveMat
    );
    sleeve.rotation.z = Math.PI * 0.5;
    sleeve.position.set(-1.56, 0.2, 0.06);
    sleeve.castShadow = true;
    this.handPivot.add(sleeve);

    // 收起的另外三根手指（中指、無名指、小指）
    for (let i = 0; i < 3; i++) {
      const curled = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.062, 0.24, 6, 10),
        skinMat
      );
      curled.rotation.z = Math.PI * 0.5;
      curled.position.set(-0.28, 0.08, 0.1 + i * 0.13);
      curled.castShadow = true;
      this.handPivot.add(curled);
    }

    // 大拇指（負責扣住蓄力的食指）
    this.thumbPivot.position.set(-0.34, 0.12, -0.2);
    const thumbSeg = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.072, 0.28, 6, 10),
      skinMat
    );
    thumbSeg.rotation.z = Math.PI * 0.5;
    thumbSeg.rotation.y = -0.45;
    thumbSeg.position.set(0.14, 0, 0.06);
    thumbSeg.castShadow = true;
    this.thumbPivot.add(thumbSeg);
    this.handPivot.add(this.thumbPivot);

    // 食指（兩段關節：近端 + 遠端，負責向後彎曲蓄力並瞬間向前彈直！）
    this.indexBasePivot.position.set(-0.3, 0.18, -0.14);
    const seg1 = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.064, 0.24, 6, 10),
      skinMat
    );
    seg1.rotation.z = Math.PI * 0.5;
    seg1.position.set(0.14, 0, 0);
    seg1.castShadow = true;
    this.indexBasePivot.add(seg1);

    this.indexTipPivot.position.set(0.28, 0, 0);
    const seg2 = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.056, 0.22, 6, 10),
      skinMat
    );
    seg2.rotation.z = Math.PI * 0.5;
    seg2.position.set(0.13, 0, 0);
    seg2.castShadow = true;
    this.indexTipPivot.add(seg2);

    const nail = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.025, 0.07),
      nailMat
    );
    nail.position.set(0.22, 0.045, 0);
    this.indexTipPivot.add(nail);

    this.indexBasePivot.add(this.indexTipPivot);
    this.handPivot.add(this.indexBasePivot);
  }

  private setOpacity(alpha: number): void {
    for (const m of this.materials) {
      m.opacity = alpha;
    }
  }

  /**
   * 蓄力中更新 3D 手部位置與彎指張力
   */
  public setCharging(
    worldHitPoint: THREE.Vector3,
    directionX: number,
    directionZ: number,
    power: number
  ): void {
    this.state = 'charging';
    this.chargePower = Math.max(0, Math.min(1, power));
    this.root.visible = true;
    this.setOpacity(0.95);

    const yaw = Math.atan2(-directionZ, directionX);
    this.baseYaw = yaw;
    // 讓指尖對準施力點稍微後方一點，蓄力越滿手腕稍微往後拉
    const pullback = 0.24 + this.chargePower * 0.22;
    this.basePos.set(
      worldHitPoint.x - directionX * pullback,
      Math.max(0.08, worldHitPoint.y + 0.04),
      worldHitPoint.z - directionZ * pullback
    );

    this.root.position.copy(this.basePos);
    this.root.rotation.set(0, yaw, 0);

    // 隨力道把食指向下／向內彎曲扣在大拇指後
    this.indexBasePivot.rotation.z = -0.25 - this.chargePower * 0.85;
    this.indexTipPivot.rotation.z = -0.35 - this.chargePower * 1.15;
    this.thumbPivot.rotation.z = 0.1 + this.chargePower * 0.25;
  }

  /**
   * 開始播放「啪！」彈指擊打演出，並在敲擊瞬間觸發 onImpact
   */
  public triggerFlick(
    worldHitPoint: THREE.Vector3,
    directionX: number,
    directionZ: number,
    power: number,
    onImpact: () => void
  ): void {
    this.setCharging(worldHitPoint, directionX, directionZ, power);
    this.state = 'flicking';
    this.flickElapsed = 0;
    this.hitTriggered = false;
    this.onImpactCallback = onImpact;
  }

  public hide(): void {
    this.state = 'hidden';
    this.root.visible = false;
    this.onImpactCallback = null;
  }

  public update(dt: number, elapsedTime: number): void {
    if (this.state === 'hidden') return;

    if (this.state === 'charging') {
      // 高蓄力（> 75%）出現手指微幅高張力顫抖
      if (this.chargePower > 0.72) {
        const shake = (this.chargePower - 0.72) * 0.065;
        this.handPivot.position.set(
          Math.sin(elapsedTime * 68) * shake,
          Math.cos(elapsedTime * 82) * shake,
          Math.sin(elapsedTime * 54) * shake
        );
      } else {
        this.handPivot.position.set(0, 0, 0);
      }
      return;
    }

    if (this.state === 'flicking') {
      this.flickElapsed += dt;
      this.handPivot.position.set(0, 0, 0);
      const strikeDuration = 0.075;
      const t = Math.min(1, this.flickElapsed / strikeDuration);
      // 快速彈出曲線（easeOutBack）
      const snap = 1 - Math.pow(1 - t, 3);

      // 整隻手往前小幅推進並把食指瞬間彈直過衝
      const dirX = Math.cos(this.baseYaw);
      const dirZ = -Math.sin(this.baseYaw);
      const lunge = snap * (0.18 + this.chargePower * 0.12);
      this.root.position.set(
        this.basePos.x + dirX * lunge,
        this.basePos.y,
        this.basePos.z + dirZ * lunge
      );

      this.indexBasePivot.rotation.z = THREE.MathUtils.lerp(
        -0.25 - this.chargePower * 0.85,
        0.22,
        snap
      );
      this.indexTipPivot.rotation.z = THREE.MathUtils.lerp(
        -0.35 - this.chargePower * 1.15,
        0.15,
        snap
      );

      if (!this.hitTriggered && this.flickElapsed >= strikeDuration * 0.85) {
        this.hitTriggered = true;
        this.onImpactCallback?.();
        this.onImpactCallback = null;
      }

      if (this.flickElapsed >= 0.2) {
        this.state = 'fading';
        this.fadeElapsed = 0;
      }
      return;
    }

    if (this.state === 'fading') {
      this.fadeElapsed += dt;
      const alpha = Math.max(0, 1 - this.fadeElapsed / 0.25);
      this.setOpacity(alpha);
      if (alpha <= 0.01) {
        this.hide();
      }
    }
  }
}
