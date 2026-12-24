import * as THREE from 'three';
import type { AssembledMetrics, StationerySpec } from '../core/types';

function createEraserSleeveTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // 經典台灣藍白黑紙套象鼻擦風格
  ctx.fillStyle = '#1b5dab';
  ctx.fillRect(0, 0, 256, 86);
  ctx.fillStyle = '#f8f9fb';
  ctx.fillRect(0, 86, 256, 84);
  ctx.fillStyle = '#1d2229';
  ctx.fillRect(0, 170, 256, 86);

  ctx.fillStyle = '#143b70';
  ctx.font = '900 38px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('橡皮擦', 128, 140);

  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('PLASTIC ERASER', 128, 52);
  ctx.fillText('SUPER CLEAN', 128, 222);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRulerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#dfb16c';
  ctx.fillRect(0, 0, 512, 128);

  // 木紋微線
  ctx.strokeStyle = 'rgba(120, 72, 24, 0.14)';
  for (let y = 0; y < 128; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // 0..15 cm 清晰刻度
  ctx.strokeStyle = '#2b1e10';
  ctx.fillStyle = '#2b1e10';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  const pad = 26;
  const span = 512 - pad * 2;
  for (let i = 0; i <= 30; i++) {
    const x = pad + (span * i) / 30;
    const isCm = i % 2 === 0;
    ctx.lineWidth = isCm ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, isCm ? 38 : 22);
    ctx.stroke();
    if (isCm && i % 4 === 0) {
      ctx.fillText(String(i / 2), x, 64);
    }
  }

  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('15 cm', 446, 108);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPencilCaseTopTexture(playerColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 256);
  grad.addColorStop(0, '#5a8e99');
  grad.addColorStop(0.5, '#41717c');
  grad.addColorStop(1, '#305761');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // 金屬拉絲高光
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let y = 0; y < 256; y += 8) {
    ctx.fillRect(0, y, 512, 2);
  }

  // 盒蓋壓紋邊框
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, 476, 220);

  // 玩家代表色塗裝條與校園貼紙
  ctx.fillStyle = playerColor;
  ctx.fillRect(36, 36, 70, 184);

  ctx.fillStyle = '#fdf8e8';
  ctx.beginPath();
  ctx.roundRect(140, 74, 240, 108, 12);
  ctx.fill();

  ctx.fillStyle = '#243c44';
  ctx.font = '900 32px "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('鐵盒戰車', 260, 124);
  ctx.font = 'bold 18px sans-serif';
  ctx.fillStyle = '#607a82';
  ctx.fillText('CLASS 3-2 SPECIAL', 260, 158);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLeadBoxTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1c3e75';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#e7edf5';
  ctx.fillRect(0, 0, 48, 128);

  ctx.fillStyle = '#ffd54f';
  ctx.font = '900 42px sans-serif';
  ctx.fillText('2B', 66, 66);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('0.5mm HI-POLYMER', 66, 102);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let cachedEraserTex: THREE.CanvasTexture | null = null;
let cachedRulerTex: THREE.CanvasTexture | null = null;
let cachedLeadTex: THREE.CanvasTexture | null = null;

function buildSinglePartMesh(
  spec: StationerySpec,
  playerColor: string,
  partIndex: number
): THREE.Group {
  const group = new THREE.Group();
  const { x: sx, y: sy, z: sz } = spec.size;

  const tagMesh = (mesh: THREE.Object3D) => {
    mesh.userData.partIndex = partIndex;
    mesh.userData.partKind = spec.kind;
    if (mesh instanceof THREE.Mesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  };

  if (spec.kind === 'eraser') {
    if (!cachedEraserTex) cachedEraserTex = createEraserSleeveTexture();
    // 米白橡皮本體
    const rubberMat = new THREE.MeshStandardMaterial({
      color: 0xf4efe3,
      roughness: 0.9,
      metalness: 0.0,
    });
    const bodyMesh = new THREE.Mesh(
      new THREE.BoxGeometry(sx, sy * 0.96, sz * 0.96),
      rubberMat
    );
    tagMesh(bodyMesh);
    group.add(bodyMesh);

    // 藍白黑紙套包覆中間 72%
    const sleeveMat = new THREE.MeshStandardMaterial({
      map: cachedEraserTex,
      roughness: 0.65,
      metalness: 0.02,
    });
    const sleeveMesh = new THREE.Mesh(
      new THREE.BoxGeometry(sx * 0.72, sy, sz),
      sleeveMat
    );
    sleeveMesh.position.x = -sx * 0.06;
    tagMesh(sleeveMesh);
    group.add(sleeveMesh);
  } else if (spec.kind === 'pencil_case') {
    const topTex = createPencilCaseTopTexture(playerColor);
    const metalSide = new THREE.MeshStandardMaterial({
      color: 0x3b6973,
      roughness: 0.28,
      metalness: 0.68,
    });
    const metalTop = new THREE.MeshStandardMaterial({
      map: topTex,
      roughness: 0.3,
      metalness: 0.58,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), [
      metalSide,
      metalSide,
      metalTop,
      metalSide,
      metalSide,
      metalSide,
    ]);
    tagMesh(box);
    group.add(box);

    // 銀色扣環裝飾
    const claspMat = new THREE.MeshStandardMaterial({
      color: 0xdce4e8,
      roughness: 0.2,
      metalness: 0.85,
    });
    const clasp = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, sy * 0.45, 0.05),
      claspMat
    );
    clasp.position.set(0, 0, sz * 0.5 + 0.02);
    tagMesh(clasp);
    group.add(clasp);
  } else if (spec.kind === 'lead_box') {
    if (!cachedLeadTex) cachedLeadTex = createLeadBoxTexture();
    const sideMat = new THREE.MeshStandardMaterial({
      color: 0x1a3869,
      roughness: 0.22,
      metalness: 0.08,
      transparent: true,
      opacity: 0.9,
    });
    const topMat = new THREE.MeshStandardMaterial({
      map: cachedLeadTex,
      roughness: 0.25,
      metalness: 0.08,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), [
      sideMat,
      sideMat,
      topMat,
      sideMat,
      sideMat,
      sideMat,
    ]);
    tagMesh(mesh);
    group.add(mesh);
  } else if (spec.kind === 'ruler') {
    if (!cachedRulerTex) cachedRulerTex = createRulerTexture();
    const edgeMat = new THREE.MeshStandardMaterial({
      color: 0xc48e48,
      roughness: 0.65,
    });
    const topMat = new THREE.MeshStandardMaterial({
      map: cachedRulerTex,
      roughness: 0.55,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), [
      edgeMat,
      edgeMat,
      topMat,
      edgeMat,
      edgeMat,
      edgeMat,
    ]);
    tagMesh(mesh);
    group.add(mesh);
  } else if (spec.kind === 'correction_tape') {
    // 立可帶：圓潤膠囊流線外殼 + 內部帶輪 + 前端出帶嘴
    const shellMat = new THREE.MeshStandardMaterial({
      color: 0x2ca598,
      roughness: 0.22,
      metalness: 0.08,
      transparent: true,
      opacity: 0.92,
    });
    const radius = sz * 0.5;
    const midLen = Math.max(0.12, sx - radius * 1.75);

    const core = new THREE.Mesh(
      new THREE.BoxGeometry(midLen, sy, sz),
      shellMat
    );
    tagMesh(core);
    group.add(core);

    const endGeo = new THREE.CylinderGeometry(radius, radius, sy, 20);
    const frontCyl = new THREE.Mesh(endGeo, shellMat);
    frontCyl.position.x = midLen * 0.5;
    tagMesh(frontCyl);
    group.add(frontCyl);

    const backCyl = new THREE.Mesh(endGeo, shellMat);
    backCyl.position.x = -midLen * 0.5;
    tagMesh(backCyl);
    group.add(backCyl);

    // 內部白色修正帶輪裝飾
    const wheelMat = new THREE.MeshStandardMaterial({
      color: 0xfafafa,
      roughness: 0.4,
    });
    const wheel = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, sy + 0.015, 16),
      wheelMat
    );
    wheel.position.x = -midLen * 0.22;
    tagMesh(wheel);
    group.add(wheel);

    // 前端白色出帶嘴
    const tip = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, sy * 0.48, 0.12),
      wheelMat
    );
    tip.position.x = sx * 0.5 + 0.03;
    tagMesh(tip);
    group.add(tip);
  }

  return group;
}

export interface BuiltStationeryGroup {
  root: THREE.Group;
  turnRing: THREE.Mesh;
  comMarker: THREE.Mesh;
}

export function buildStationeryAssemblyMesh(
  metrics: AssembledMetrics,
  playerId: string,
  playerColor: string
): BuiltStationeryGroup {
  const root = new THREE.Group();
  root.userData.playerId = playerId;

  metrics.resolvedParts.forEach((rp, idx) => {
    const partGroup = buildSinglePartMesh(rp.spec, playerColor, idx);
    partGroup.position.set(rp.comOffset.x, rp.comOffset.y, rp.comOffset.z);
    partGroup.rotation.y = rp.part.rotationY;
    partGroup.traverse((obj) => {
      obj.userData.playerId = playerId;
      obj.userData.partIndex = idx;
      obj.userData.partKind = rp.spec.kind;
    });
    root.add(partGroup);
  });

  // 3D 黃色橡皮筋綁帶
  const bandMat = new THREE.MeshStandardMaterial({
    color: 0xe7b63a,
    roughness: 0.72,
    metalness: 0.02,
  });
  for (const rb of metrics.rubberBands) {
    const bandGroup = new THREE.Group();
    bandGroup.position.set(rb.center.x, rb.center.y, rb.center.z);
    bandGroup.rotation.y = rb.rotationY;

    // 畫出空心環繞橡皮筋的四條邊（上下左右）
    const t = 0.024;
    const topStrip = new THREE.Mesh(
      new THREE.BoxGeometry(rb.size.x, t, rb.size.z),
      bandMat
    );
    topStrip.position.y = rb.size.y * 0.5;
    topStrip.castShadow = true;

    const botStrip = topStrip.clone();
    botStrip.position.y = -rb.size.y * 0.5;

    const leftStrip = new THREE.Mesh(
      new THREE.BoxGeometry(t, rb.size.y, rb.size.z),
      bandMat
    );
    leftStrip.position.x = -rb.size.x * 0.5;
    leftStrip.castShadow = true;

    const rightStrip = leftStrip.clone();
    rightStrip.position.x = rb.size.x * 0.5;

    bandGroup.add(topStrip, botStrip, leftStrip, rightStrip);
    root.add(bandGroup);
  }

  // 回合光環（輪到自己時點亮）
  const ringGeo = new THREE.RingGeometry(0.62, 0.74, 36);
  const ringMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(playerColor),
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.75,
  });
  const turnRing = new THREE.Mesh(ringGeo, ringMat);
  turnRing.rotation.x = -Math.PI * 0.5;
  turnRing.position.y = -metrics.centerOfMass.y + 0.018;
  turnRing.visible = false;
  root.add(turnRing);

  // 3D 質心標記球（瞄準或改裝工坊時顯示）
  const comGeo = new THREE.SphereGeometry(0.065, 16, 16);
  const comMat = new THREE.MeshBasicMaterial({
    color: 0xff4433,
    depthTest: false,
    transparent: true,
    opacity: 0.9,
  });
  const comMarker = new THREE.Mesh(comGeo, comMat);
  comMarker.renderOrder = 10;
  comMarker.visible = false;
  root.add(comMarker);

  return { root, turnRing, comMarker };
}
