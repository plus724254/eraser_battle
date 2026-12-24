import {
  GRID_STEP,
  MAX_BLUEPRINT_BUDGET,
  MAX_BLUEPRINT_PARTS,
  STATIONERY_CATALOG,
} from './stationeryCatalog';
import type {
  AssembledMetrics,
  BlueprintPart,
  ResolvedPartTransform,
  RubberBandVisual,
  StationeryBlueprint,
  Vec3,
} from './types';

interface Box2D {
  cx: number;
  cz: number;
  hx: number;
  hz: number;
  rotY: number;
}

export function snapToGrid(value: number): number {
  return Math.round(value / GRID_STEP) * GRID_STEP;
}

function getPartFootprint(part: BlueprintPart): Box2D {
  const spec = STATIONERY_CATALOG[part.kind];
  return {
    cx: part.x,
    cz: part.z,
    hx: spec.size.x * 0.5,
    hz: spec.size.z * 0.5,
    rotY: part.rotationY,
  };
}

function getBoxCorners(box: Box2D): Array<[number, number]> {
  const cos = Math.cos(box.rotY);
  const sin = Math.sin(box.rotY);
  const signs: Array<[number, number]> = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  return signs.map(([sx, sz]) => {
    const lx = sx * box.hx;
    const lz = sz * box.hz;
    return [box.cx + lx * cos - lz * sin, box.cz + lx * sin + lz * cos];
  });
}

function getBoxAxes(box: Box2D): Array<[number, number]> {
  const cos = Math.cos(box.rotY);
  const sin = Math.sin(box.rotY);
  return [
    [cos, sin],
    [-sin, cos],
  ];
}

function projectCorners(
  corners: Array<[number, number]>,
  axis: [number, number]
): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const [x, z] of corners) {
    const p = x * axis[0] + z * axis[1];
    if (p < min) min = p;
    if (p > max) max = p;
  }
  return [min, max];
}

/**
 * 2D OBB 分離軸測試，回傳兩矩形在平面上的有號間距：
 * 負值 = 重疊深度，0 = 剛好相貼，正值 = 最小分離間距
 */
export function obbSignedDistance(a: Box2D, b: Box2D): number {
  const cornersA = getBoxCorners(a);
  const cornersB = getBoxCorners(b);
  const axes = [...getBoxAxes(a), ...getBoxAxes(b)];
  let maxSep = -Infinity;

  for (const axis of axes) {
    const [minA, maxA] = projectCorners(cornersA, axis);
    const [minB, maxB] = projectCorners(cornersB, axis);
    const sep = Math.max(minB - maxA, minA - maxB);
    if (sep > maxSep) maxSep = sep;
  }
  return maxSep;
}

function pointInBox2D(px: number, pz: number, box: Box2D, margin = 0.04): boolean {
  const dx = px - box.cx;
  const dz = pz - box.cz;
  const cos = Math.cos(-box.rotY);
  const sin = Math.sin(-box.rotY);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  return (
    Math.abs(lx) <= box.hx + margin && Math.abs(lz) <= box.hz + margin
  );
}

/**
 * 解析改裝藍圖：計算每個零件的 3D 位置、複合剛體 3D 質心、轉動慣量、底層摩擦、橡皮筋綁帶與合法性驗證
 */
export function assembleBlueprint(
  blueprint: StationeryBlueprint
): AssembledMetrics {
  const parts = blueprint.parts;
  if (parts.length === 0) {
    return {
      totalMass: 0,
      totalCost: 0,
      centerOfMass: { x: 0, y: 0, z: 0 },
      baseFriction: 0.4,
      restitution: 0.4,
      flickPowerScale: 1.0,
      maxSpeedScale: 1.0,
      spinTorqueScale: 1.0,
      avgSpreadDeg: 5,
      inertiaY: 0,
      resolvedParts: [],
      rubberBands: [],
      isValid: false,
      validationError: '請至少放置 1 個文具零件',
    };
  }

  let totalCost = 0;
  let totalMass = 0;
  for (const p of parts) {
    const spec = STATIONERY_CATALOG[p.kind];
    totalCost += spec.cost;
    totalMass += spec.mass;
  }

  const baseParts = parts.filter((p) => p.layer === 0);
  const topParts = parts.filter((p) => p.layer === 1);

  let validationError: string | undefined;
  if (parts.length > MAX_BLUEPRINT_PARTS) {
    validationError = `最多只能組合 ${MAX_BLUEPRINT_PARTS} 個零件`;
  } else if (totalCost > MAX_BLUEPRINT_BUDGET) {
    validationError = `改裝點數超過上限 (${totalCost} / ${MAX_BLUEPRINT_BUDGET})`;
  } else if (baseParts.length === 0) {
    validationError = '至少需要 1 個底層（貼桌）文具';
  }

  // 1. 檢查同層穿模（允許最多 0.05 單位輕微貼合誤差）
  if (!validationError) {
    const checkLayerOverlap = (layerParts: BlueprintPart[], label: string) => {
      for (let i = 0; i < layerParts.length; i++) {
        for (let j = i + 1; j < layerParts.length; j++) {
          const dist = obbSignedDistance(
            getPartFootprint(layerParts[i]),
            getPartFootprint(layerParts[j])
          );
          if (dist < -0.06) {
            validationError = `${label}有零件重疊穿模，請微調位置`;
            return;
          }
        }
      }
    };
    checkLayerOverlap(baseParts, '底層');
    if (!validationError) checkLayerOverlap(topParts, '上層');
  }

  // 2. 計算每個零件的原始 3D 中心（底層貼 y=0，上層疊在下方最高底層零件頂面）
  const rawCenters = new Map<string, Vec3>();
  for (const p of baseParts) {
    const spec = STATIONERY_CATALOG[p.kind];
    rawCenters.set(p.uid, { x: p.x, y: spec.size.y * 0.5, z: p.z });
  }

  for (const tp of topParts) {
    const spec = STATIONERY_CATALOG[tp.kind];
    let supportTopY = 0;
    let hasSupport = false;
    const tpBox = getPartFootprint(tp);

    for (const bp of baseParts) {
      const bpBox = getPartFootprint(bp);
      const dist = obbSignedDistance(tpBox, bpBox);
      if (dist < -0.02 || pointInBox2D(tp.x, tp.z, bpBox)) {
        const bpSpec = STATIONERY_CATALOG[bp.kind];
        supportTopY = Math.max(supportTopY, bpSpec.size.y);
        hasSupport = true;
      }
    }

    if (!hasSupport && !validationError) {
      validationError = '上層堆疊的文具必須放在底層文具上方';
    }
    rawCenters.set(tp.uid, {
      x: tp.x,
      y: supportTopY + spec.size.y * 0.5,
      z: tp.z,
    });
  }

  // 3. 檢查底層連通性（若有多個底層零件，必須靠橡皮筋相連：彼此間距 <= 0.16 或透過上層橋接）
  if (!validationError && parts.length > 1) {
    const adj: number[][] = parts.map(() => []);
    for (let i = 0; i < parts.length; i++) {
      for (let j = i + 1; j < parts.length; j++) {
        const pi = parts[i];
        const pj = parts[j];
        const dist = obbSignedDistance(
          getPartFootprint(pi),
          getPartFootprint(pj)
        );
        const connected =
          pi.layer === pj.layer ? dist <= 0.18 : dist < 0.02;
        if (connected) {
          adj[i].push(j);
          adj[j].push(i);
        }
      }
    }

    const visited = new Set<number>([0]);
    const queue = [0];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const next of adj[cur]) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    if (visited.size < parts.length) {
      validationError = '零件之間距離太遠，橡皮筋綁不到！請拉近貼合。';
    }
  }

  // 4. 計算 3D 質心 (Center of Mass)
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  for (const p of parts) {
    const spec = STATIONERY_CATALOG[p.kind];
    const rc = rawCenters.get(p.uid)!;
    sumX += rc.x * spec.mass;
    sumY += rc.y * spec.mass;
    sumZ += rc.z * spec.mass;
  }
  const centerOfMass: Vec3 = {
    x: sumX / totalMass,
    y: sumY / totalMass,
    z: sumZ / totalMass,
  };

  // 5. 建立每個零件相對於質心的偏移量與計算平行軸定理 Y 軸轉動慣量
  let inertiaY = 0;
  let spreadWeightedSum = 0;
  const resolvedParts: ResolvedPartTransform[] = parts.map((part) => {
    const spec = STATIONERY_CATALOG[part.kind];
    const rawCenter = rawCenters.get(part.uid)!;
    const comOffset: Vec3 = {
      x: rawCenter.x - centerOfMass.x,
      y: rawCenter.y - centerOfMass.y,
      z: rawCenter.z - centerOfMass.z,
    };
    const localIy =
      (spec.mass * (spec.size.x * spec.size.x + spec.size.z * spec.size.z)) /
      12;
    const distSq = comOffset.x * comOffset.x + comOffset.z * comOffset.z;
    inertiaY += localIy + spec.mass * distSq;
    spreadWeightedSum += spec.baseSpreadDeg * spec.mass;

    return { part, spec, rawCenter, comOffset };
  });

  // 6. 底層材質加權計算桌面摩擦（上層堆疊不影響桌面接觸摩擦！）
  let baseAreaSum = 0;
  let baseFrictionSum = 0;
  let restitutionSum = 0;
  let flickPowerSum = 0;
  let maxSpeedSum = 0;
  let spinTorqueSum = 0;
  for (const rp of resolvedParts) {
    if (rp.part.layer === 0) {
      const area = rp.spec.size.x * rp.spec.size.z;
      baseAreaSum += area;
      baseFrictionSum += rp.spec.friction * area;
    }
    restitutionSum += rp.spec.restitution * rp.spec.mass;
    flickPowerSum += rp.spec.flickPowerScale * rp.spec.mass;
    maxSpeedSum += rp.spec.maxSpeedScale * rp.spec.mass;
    spinTorqueSum += rp.spec.spinTorqueScale * rp.spec.mass;
  }
  const baseFriction =
    baseAreaSum > 0 ? baseFrictionSum / baseAreaSum : 0.35;
  const restitution = restitutionSum / totalMass;
  const flickPowerScale = flickPowerSum / totalMass;
  const maxSpeedScale = maxSpeedSum / totalMass;
  const spinTorqueScale = spinTorqueSum / totalMass;
  const avgSpreadDeg = spreadWeightedSum / totalMass;

  // 7. 自動生成 3D 橡皮筋綁帶視覺（當零件數 >= 2 時包覆相鄰接合處）
  const rubberBands: RubberBandVisual[] = [];
  if (resolvedParts.length >= 2) {
    for (let i = 0; i < resolvedParts.length; i++) {
      for (let j = i + 1; j < resolvedParts.length; j++) {
        const a = resolvedParts[i];
        const b = resolvedParts[j];
        const dist = obbSignedDistance(
          getPartFootprint(a.part),
          getPartFootprint(b.part)
        );
        const isPairConnected =
          a.part.layer === b.part.layer ? dist <= 0.18 : dist < 0.02;
        if (!isPairConnected) continue;

        const midX = (a.comOffset.x + b.comOffset.x) * 0.5;
        const midY = (a.comOffset.y + b.comOffset.y) * 0.5;
        const midZ = (a.comOffset.z + b.comOffset.z) * 0.5;

        const minY = Math.min(
          a.comOffset.y - a.spec.size.y * 0.5,
          b.comOffset.y - b.spec.size.y * 0.5
        );
        const maxY = Math.max(
          a.comOffset.y + a.spec.size.y * 0.5,
          b.comOffset.y + b.spec.size.y * 0.5
        );
        const spanY = Math.max(0.14, maxY - minY) + 0.025;

        if (a.part.layer !== b.part.layer) {
          // 上下堆疊：在疊合中心垂直環繞一條橡皮筋
          const topSpec = a.part.layer === 1 ? a.spec : b.spec;
          const baseSpec = a.part.layer === 0 ? a.spec : b.spec;
          const wrapZ = Math.max(topSpec.size.z, baseSpec.size.z) + 0.03;
          rubberBands.push({
            center: {
              x: (a.part.layer === 1 ? a.comOffset.x : b.comOffset.x),
              y: (minY + maxY) * 0.5,
              z: (a.part.layer === 1 ? a.comOffset.z : b.comOffset.z),
            },
            size: { x: 0.055, y: spanY, z: wrapZ },
            rotationY: a.part.layer === 0 ? a.part.rotationY : b.part.rotationY,
          });
        } else {
          // 並排綑綁：沿兩者連線方向生成環繞綁帶
          const dx = b.comOffset.x - a.comOffset.x;
          const dz = b.comOffset.z - a.comOffset.z;
          const angle = Math.atan2(dz, dx);
          const spanLen =
            Math.hypot(dx, dz) +
            Math.min(a.spec.size.x, a.spec.size.z) * 0.65 +
            Math.min(b.spec.size.x, b.spec.size.z) * 0.65;
          rubberBands.push({
            center: { x: midX, y: midY, z: midZ },
            size: { x: spanLen, y: spanY, z: 0.055 },
            rotationY: -angle,
          });
        }
      }
    }
  }

  return {
    totalMass,
    totalCost,
    centerOfMass,
    baseFriction,
    restitution,
    flickPowerScale,
    maxSpeedScale,
    spinTorqueScale,
    avgSpreadDeg,
    inertiaY,
    resolvedParts,
    rubberBands,
    isValid: !validationError,
    validationError,
  };
}
