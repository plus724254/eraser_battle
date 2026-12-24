import * as THREE from 'three';

interface ImpactWave {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  maxScale: number;
}

export class AimVisuals {
  public readonly root = new THREE.Group();

  private readonly hitRing: THREE.Mesh;
  private readonly coneMesh: THREE.Mesh;
  private readonly coneMat: THREE.MeshBasicMaterial;
  private readonly centerLine: THREE.Line;
  private readonly centerLineMat: THREE.LineBasicMaterial;
  private readonly torqueArc: THREE.Line;
  private readonly torqueArcMat: THREE.LineBasicMaterial;
  private readonly waves: ImpactWave[] = [];

  constructor() {
    // 施力點亮環
    const ringGeo = new THREE.RingGeometry(0.055, 0.095, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd54f,
      side: THREE.DoubleSide,
      depthTest: false,
      transparent: true,
      opacity: 0.95,
    });
    this.hitRing = new THREE.Mesh(ringGeo, ringMat);
    this.hitRing.rotation.x = -Math.PI * 0.5;
    this.hitRing.renderOrder = 12;
    this.hitRing.visible = false;
    this.root.add(this.hitRing);

    // 散射扇形（Aim Cone）
    this.coneMat = new THREE.MeshBasicMaterial({
      color: 0x39b56a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.coneMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.coneMat);
    this.coneMesh.visible = false;
    this.coneMesh.renderOrder = 6;
    this.root.add(this.coneMesh);

    // 中心發射方向線
    this.centerLineMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
    this.centerLine = new THREE.Line(
      new THREE.BufferGeometry(),
      this.centerLineMat
    );
    this.centerLine.visible = false;
    this.centerLine.renderOrder = 11;
    this.root.add(this.centerLine);

    // 力矩甩尾旋轉預覽弧線
    this.torqueArcMat = new THREE.LineBasicMaterial({
      color: 0xffa726,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
    this.torqueArc = new THREE.Line(
      new THREE.BufferGeometry(),
      this.torqueArcMat
    );
    this.torqueArc.visible = false;
    this.torqueArc.renderOrder = 11;
    this.root.add(this.torqueArc);
  }

  public showHitPoint(worldPoint: THREE.Vector3): void {
    this.hitRing.visible = true;
    this.hitRing.position.set(
      worldPoint.x,
      Math.max(0.03, worldPoint.y + 0.03),
      worldPoint.z
    );
  }

  /**
   * 更新散射扇形、中心方向線與質心旋轉力矩預覽
   */
  public updateAim(
    worldHitPoint: THREE.Vector3,
    worldComPoint: THREE.Vector3,
    dirX: number,
    dirZ: number,
    power: number,
    spreadRad: number,
    spreadDeg: number
  ): void {
    this.showHitPoint(worldHitPoint);

    const y = Math.max(0.04, worldHitPoint.y * 0.5 + 0.03);
    const length = 0.75 + power * 2.85;
    const baseAngle = Math.atan2(dirZ, dirX);

    // 建立散射扇形三角網格
    const segments = 18;
    const positions: number[] = [];
    for (let i = 0; i < segments; i++) {
      const a0 = baseAngle - spreadRad + (2 * spreadRad * i) / segments;
      const a1 = baseAngle - spreadRad + (2 * spreadRad * (i + 1)) / segments;
      positions.push(
        worldHitPoint.x,
        y,
        worldHitPoint.z,
        worldHitPoint.x + Math.cos(a0) * length,
        y,
        worldHitPoint.z + Math.sin(a0) * length,
        worldHitPoint.x + Math.cos(a1) * length,
        y,
        worldHitPoint.z + Math.sin(a1) * length
      );
    }

    this.coneMesh.geometry.dispose();
    const coneGeo = new THREE.BufferGeometry();
    coneGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(positions, 3)
    );
    this.coneMesh.geometry = coneGeo;
    this.coneMesh.visible = true;

    // 顏色依散射角度從翠綠（超準）漸變至橘紅（易歪）
    const danger = Math.max(0, Math.min(1, (spreadDeg - 2.0) / 11.0));
    const color = new THREE.Color().setHSL(0.36 * (1 - danger), 0.78, 0.5);
    this.coneMat.color.copy(color);

    // 中心方向線
    this.centerLine.geometry.dispose();
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(worldHitPoint.x, y + 0.01, worldHitPoint.z),
      new THREE.Vector3(
        worldHitPoint.x + dirX * length,
        y + 0.01,
        worldHitPoint.z + dirZ * length
      ),
    ]);
    this.centerLine.geometry = lineGeo;
    this.centerLine.visible = true;

    // 計算水平叉積 r x F（判斷會不會產生甩尾旋轉）
    const rx = worldHitPoint.x - worldComPoint.x;
    const rz = worldHitPoint.z - worldComPoint.z;
    // 在 Three.js 右手座標系 Y 軸向上：tau_y = rz * Fx - rx * Fz
    const torqueY = (rz * dirX - rx * dirZ) * power;
    if (Math.abs(torqueY) > 0.08) {
      const sign = Math.sign(torqueY);
      const arcSpan = Math.min(Math.PI * 1.25, Math.abs(torqueY) * 2.2);
      const radius = 0.55;
      const pts: THREE.Vector3[] = [];
      const steps = 16;
      const startAngle = baseAngle;
      for (let i = 0; i <= steps; i++) {
        const a = startAngle - sign * (arcSpan * i) / steps;
        pts.push(
          new THREE.Vector3(
            worldComPoint.x + Math.cos(a) * radius,
            Math.max(0.08, worldComPoint.y + 0.16),
            worldComPoint.z + Math.sin(a) * radius
          )
        );
      }
      this.torqueArc.geometry.dispose();
      this.torqueArc.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      this.torqueArc.visible = true;
    } else {
      this.torqueArc.visible = false;
    }
  }

  public hideAim(): void {
    this.hitRing.visible = false;
    this.coneMesh.visible = false;
    this.centerLine.visible = false;
    this.torqueArc.visible = false;
  }

  /**
   * 彈指擊中或文具劇烈碰撞時產生 3D 衝擊環特效
   */
  public spawnImpactWave(
    worldPoint: THREE.Vector3,
    colorHex = 0xffe082,
    maxScale = 1.2
  ): void {
    const geo = new THREE.RingGeometry(0.1, 0.18, 24);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI * 0.5;
    mesh.position.set(
      worldPoint.x,
      Math.max(0.05, worldPoint.y + 0.05),
      worldPoint.z
    );
    this.root.add(mesh);
    this.waves.push({ mesh, age: 0, maxAge: 0.34, maxScale });
  }

  public update(dt: number): void {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.age += dt;
      const t = w.age / w.maxAge;
      if (t >= 1) {
        this.root.remove(w.mesh);
        w.mesh.geometry.dispose();
        (w.mesh.material as THREE.Material).dispose();
        this.waves.splice(i, 1);
      } else {
        const scale = 1 + t * w.maxScale * 3.5;
        w.mesh.scale.set(scale, scale, 1);
        (w.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
      }
    }
  }
}
