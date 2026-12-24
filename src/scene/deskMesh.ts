import * as THREE from 'three';
import type { ArenaObstacleSpec, ArenaSpec } from '../core/arenaCatalog';

function createWoodSurfaceTexture(arena: ArenaSpec): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 682;
  const ctx = canvas.getContext('2d')!;

  const isCabinet = arena.id === 'back_cabinet';
  const baseGrad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  if (isCabinet) {
    baseGrad.addColorStop(0, '#c89660');
    baseGrad.addColorStop(0.5, '#bc8750');
    baseGrad.addColorStop(1, '#af7944');
  } else {
    baseGrad.addColorStop(0, '#d8a66c');
    baseGrad.addColorStop(0.5, '#cf985c');
    baseGrad.addColorStop(1, '#c48a4f');
  }
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 木紋
  for (let y = 0; y < canvas.height; y += 3) {
    const wave = Math.sin(y * 0.04) * 8 + Math.cos(y * 0.015) * 14;
    ctx.strokeStyle =
      y % 9 === 0 ? 'rgba(110, 62, 24, 0.14)' : 'rgba(155, 96, 42, 0.09)';
    ctx.lineWidth = y % 12 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= canvas.width; x += 64) {
      ctx.lineTo(x, y + Math.sin((x + wave) * 0.012) * 3.2);
    }
    ctx.stroke();
  }

  if (arena.id === 'double_desk') {
    // 雙人併桌中央拼接縫
    ctx.fillStyle = 'rgba(72, 38, 12, 0.45)';
    ctx.fillRect(canvas.width * 0.5 - 4, 0, 8, canvas.height);
  } else if (arena.id === 'classic_desk') {
    // 傳統課桌上方筆槽與楚河漢界
    const grooveGrad = ctx.createLinearGradient(0, 44, 0, 70);
    grooveGrad.addColorStop(0, 'rgba(72, 38, 12, 0.42)');
    grooveGrad.addColorStop(1, 'rgba(255, 224, 178, 0.25)');
    ctx.fillStyle = grooveGrad;
    ctx.beginPath();
    ctx.roundRect(120, 44, canvas.width - 240, 26, 13);
    ctx.fill();

    ctx.strokeStyle = 'rgba(248, 248, 244, 0.22)';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 12]);
    ctx.beginPath();
    ctx.moveTo(canvas.width * 0.5, 96);
    ctx.lineTo(canvas.width * 0.5, canvas.height - 56);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(250, 250, 245, 0.16)';
    ctx.font = 'bold 20px "Noto Sans TC", sans-serif';
    ctx.fillText('楚河漢界', canvas.width * 0.5 - 40, canvas.height - 26);
  } else if (isCabinet) {
    // 置物櫃頂面分隔線
    ctx.strokeStyle = 'rgba(75, 42, 16, 0.35)';
    ctx.lineWidth = 4;
    for (const ratio of [0.25, 0.5, 0.75]) {
      ctx.beginPath();
      ctx.moveTo(canvas.width * ratio, 0);
      ctx.lineTo(canvas.width * ratio, canvas.height);
      ctx.stroke();
    }
  }

  // 桌緣微深色框線
  ctx.strokeStyle = 'rgba(85, 44, 15, 0.42)';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, canvas.width - 14, canvas.height - 14);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createClassroomWallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;

  // 上半台灣教室粉刷米白牆、下半懷舊淺綠油漆護牆
  ctx.fillStyle = '#f2efe6';
  ctx.fillRect(0, 0, 1024, 240);
  ctx.fillStyle = '#c5d9c6';
  ctx.fillRect(0, 240, 1024, 144);
  ctx.fillStyle = '#8d6e4e';
  ctx.fillRect(0, 236, 1024, 8);

  // 牆上貼著「整潔比賽冠軍獎狀」與「值日生表」懷舊彩蛋
  ctx.fillStyle = '#fff9e6';
  ctx.strokeStyle = '#c9973e';
  ctx.lineWidth = 6;
  ctx.fillRect(140, 56, 170, 130);
  ctx.strokeRect(140, 56, 170, 130);
  ctx.fillStyle = '#7a4a18';
  ctx.font = 'bold 26px "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('整潔獎狀', 225, 112);
  ctx.font = '18px "Noto Sans TC", sans-serif';
  ctx.fillText('三年二班 榮獲第一', 225, 150);

  ctx.fillStyle = '#f4f9ff';
  ctx.strokeStyle = '#4b7aa8';
  ctx.lineWidth = 4;
  ctx.fillRect(720, 62, 160, 124);
  ctx.strokeRect(720, 62, 160, 124);
  ctx.fillStyle = '#24486b';
  ctx.font = 'bold 22px "Noto Sans TC", sans-serif';
  ctx.fillText('值日生', 800, 106);
  ctx.font = '18px "Noto Sans TC", sans-serif';
  ctx.fillText('05 號・18 號', 800, 146);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTerrazzoFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#c8c3b8';
  ctx.fillRect(0, 0, 512, 512);

  const colors = ['#9f998e', '#e3dfd5', '#7e7971', '#b4ac9f', '#6d7570'];
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = colors[i % colors.length];
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233) * 24634.6345) % 1;
    ctx.beginPath();
    ctx.arc(Math.abs(x) * 512, Math.abs(y) * 512, 1.4 + (i % 3) * 0.8, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(145, 128, 92, 0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 508, 508);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

let cachedFloorTex: THREE.CanvasTexture | null = null;
let cachedWallTex: THREE.CanvasTexture | null = null;

export function createClassroomArenaGroup(arena: ArenaSpec): THREE.Group {
  const group = new THREE.Group();

  const woodTex = createWoodSurfaceTexture(arena);
  const sideWoodMat = new THREE.MeshStandardMaterial({
    color: arena.id === 'back_cabinet' ? 0xa56f3b : 0xb97d42,
    roughness: 0.72,
    metalness: 0.04,
  });
  const topWoodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.56,
    metalness: 0.05,
  });

  // 桌面／置物櫃頂面
  const deskMesh = new THREE.Mesh(
    new THREE.BoxGeometry(arena.width, arena.thickness, arena.depth),
    [sideWoodMat, sideWoodMat, topWoodMat, sideWoodMat, sideWoodMat, sideWoodMat]
  );
  deskMesh.position.set(0, -arena.thickness * 0.5, 0);
  deskMesh.receiveShadow = true;
  deskMesh.castShadow = true;
  group.add(deskMesh);

  const lowerWoodMat = new THREE.MeshStandardMaterial({
    color: 0x9c6530,
    roughness: 0.8,
  });

  if (arena.id === 'back_cabinet') {
    // 後方木頭置物櫃櫃身＋櫃門
    const cabinetBody = new THREE.Mesh(
      new THREE.BoxGeometry(arena.width - 0.16, 3.6, arena.depth - 0.18),
      lowerWoodMat
    );
    cabinetBody.position.set(0, -arena.thickness - 1.8, 0);
    cabinetBody.castShadow = true;
    cabinetBody.receiveShadow = true;
    group.add(cabinetBody);
  } else {
    // 課桌抽屜與四根桌腳
    const drawer = new THREE.Mesh(
      new THREE.BoxGeometry(arena.width - 0.8, 0.72, arena.depth - 0.9),
      lowerWoodMat
    );
    drawer.position.set(0, -arena.thickness - 0.36, 0);
    drawer.castShadow = true;
    drawer.receiveShadow = true;
    group.add(drawer);

    const legGeo = new THREE.BoxGeometry(0.32, 3.6, 0.32);
    const legs: Array<[number, number]> = [
      [-arena.width * 0.5 + 0.55, -arena.depth * 0.5 + 0.55],
      [arena.width * 0.5 - 0.55, -arena.depth * 0.5 + 0.55],
      [-arena.width * 0.5 + 0.55, arena.depth * 0.5 - 0.55],
      [arena.width * 0.5 - 0.55, arena.depth * 0.5 - 0.55],
    ];
    for (const [lx, lz] of legs) {
      const leg = new THREE.Mesh(legGeo, lowerWoodMat);
      leg.position.set(lx, -arena.thickness - 1.8, lz);
      leg.castShadow = true;
      leg.receiveShadow = true;
      group.add(leg);
    }
  }

  // 真實 3D 反彈牆壁（教室後方水泥白牆）
  if (arena.walls.length > 0) {
    if (!cachedWallTex) cachedWallTex = createClassroomWallTexture();
    const wallSideMat = new THREE.MeshStandardMaterial({
      color: 0xe8e4d9,
      roughness: 0.88,
    });
    const wallFrontMat = new THREE.MeshStandardMaterial({
      map: cachedWallTex,
      roughness: 0.82,
    });
    for (const w of arena.walls) {
      const wallMesh = new THREE.Mesh(
        new THREE.BoxGeometry(w.sizeX, w.sizeY, w.sizeZ),
        [
          wallSideMat,
          wallSideMat,
          wallSideMat,
          wallSideMat,
          wallFrontMat, // +Z 朝向玩家與置物櫃的那一面
          wallSideMat,
        ]
      );
      wallMesh.position.set(w.x, w.y, w.z);
      wallMesh.receiveShadow = true;
      wallMesh.castShadow = true;
      group.add(wallMesh);
    }
  }

  // 教室磨石子地板
  if (!cachedFloorTex) cachedFloorTex = createTerrazzoFloorTexture();
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(52, 52),
    new THREE.MeshStandardMaterial({
      map: cachedFloorTex,
      roughness: 0.85,
      metalness: 0.05,
    })
  );
  floor.rotation.x = -Math.PI * 0.5;
  floor.position.y = -4.05;
  floor.receiveShadow = true;
  group.add(floor);

  return group;
}

/**
 * 建立場上可撞擊的 3D 教室道具障礙物模型
 */
export function createObstacleMesh(spec: ArenaObstacleSpec): THREE.Group {
  const group = new THREE.Group();
  const { x: sx, y: sy, z: sz } = spec.size;

  const setShadow = (m: THREE.Mesh) => {
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  if (spec.kind === 'pencil') {
    // 經典黃色六角鉛筆（桿身＋金屬圈＋粉紅橡皮頭＋削尖筆芯）
    const bodyLen = sx * 0.78;
    const body = setShadow(
      new THREE.Mesh(
        new THREE.CylinderGeometry(sy * 0.48, sy * 0.48, bodyLen, 6),
        new THREE.MeshStandardMaterial({ color: 0xf4c430, roughness: 0.42 })
      )
    );
    body.rotation.z = Math.PI * 0.5;
    group.add(body);

    const tip = setShadow(
      new THREE.Mesh(
        new THREE.ConeGeometry(sy * 0.48, sx * 0.16, 6),
        new THREE.MeshStandardMaterial({ color: 0xe6c391, roughness: 0.7 })
      )
    );
    tip.rotation.z = -Math.PI * 0.5;
    tip.position.x = bodyLen * 0.5 + sx * 0.08;
    group.add(tip);

    const eraser = setShadow(
      new THREE.Mesh(
        new THREE.CylinderGeometry(sy * 0.46, sy * 0.46, sx * 0.1, 10),
        new THREE.MeshStandardMaterial({ color: 0xf08c99, roughness: 0.8 })
      )
    );
    eraser.rotation.z = Math.PI * 0.5;
    eraser.position.x = -bodyLen * 0.5 - sx * 0.05;
    group.add(eraser);
  } else if (spec.kind === 'whiteout') {
    // 經典藍白瓶裝立可白（修正液瓶）
    const bottle = setShadow(
      new THREE.Mesh(
        new THREE.BoxGeometry(sx, sy * 0.72, sz),
        new THREE.MeshStandardMaterial({ color: 0x2665b5, roughness: 0.3 })
      )
    );
    bottle.position.y = -sy * 0.14;
    group.add(bottle);

    const cap = setShadow(
      new THREE.Mesh(
        new THREE.CylinderGeometry(sz * 0.34, sz * 0.4, sy * 0.28, 12),
        new THREE.MeshStandardMaterial({ color: 0xf7f8fa, roughness: 0.35 })
      )
    );
    cap.position.y = sy * 0.36;
    group.add(cap);
  } else if (spec.kind === 'eraser_board') {
    // 懷舊黑板板擦（橘色塑膠背＋深灰絨毛底）
    const top = setShadow(
      new THREE.Mesh(
        new THREE.BoxGeometry(sx, sy * 0.45, sz),
        new THREE.MeshStandardMaterial({ color: 0xe67e22, roughness: 0.45 })
      )
    );
    top.position.y = sy * 0.27;
    group.add(top);

    const felt = setShadow(
      new THREE.Mesh(
        new THREE.BoxGeometry(sx * 0.98, sy * 0.55, sz * 0.96),
        new THREE.MeshStandardMaterial({ color: 0x454a4f, roughness: 0.95 })
      )
    );
    felt.position.y = -sy * 0.22;
    group.add(felt);
  } else if (spec.kind === 'chalk_box') {
    // 懷舊粉筆盒
    const box = setShadow(
      new THREE.Mesh(
        new THREE.BoxGeometry(sx, sy, sz),
        new THREE.MeshStandardMaterial({ color: 0x2e7d52, roughness: 0.65 })
      )
    );
    group.add(box);
    const stripe = setShadow(
      new THREE.Mesh(
        new THREE.BoxGeometry(sx + 0.01, sy * 0.28, sz + 0.01),
        new THREE.MeshStandardMaterial({ color: 0xf9f6ec, roughness: 0.6 })
      )
    );
    group.add(stripe);
  } else {
    // 國小作業本小疊（mini_book）
    const cover = setShadow(
      new THREE.Mesh(
        new THREE.BoxGeometry(sx, sy, sz),
        new THREE.MeshStandardMaterial({ color: 0x3b78b0, roughness: 0.65 })
      )
    );
    group.add(cover);
    const pages = setShadow(
      new THREE.Mesh(
        new THREE.BoxGeometry(sx * 0.94, sy * 0.72, sz * 0.94),
        new THREE.MeshStandardMaterial({ color: 0xfaf7ee, roughness: 0.85 })
      )
    );
    pages.position.x = 0.04;
    group.add(pages);
  }

  return group;
}
