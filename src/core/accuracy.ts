import { STATIONERY_CATALOG } from './stationeryCatalog';
import type { StationeryKind, Vec3 } from './types';

export interface AccuracyBreakdown {
  baseSpreadDeg: number;
  edgeFactor: number;
  power: number;
  /** 最終半角散射（度），實際彈射會在 [-spreadDeg, +spreadDeg] 之間分佈 */
  spreadDeg: number;
  spreadRad: number;
  /** 0..100 顯示用穩定度分數 */
  stabilityScore: number;
}

/**
 * 計算點擊位置相對於該零件與整體的偏心程度（0 = 穩固中心，1 = 極端邊角）
 */
export function computeEdgeFactor(
  hitLocalToCom: Vec3,
  partCenterLocalToCom: Vec3,
  partSize: Vec3,
  partRotationY: number
): number {
  const dx = hitLocalToCom.x - partCenterLocalToCom.x;
  const dz = hitLocalToCom.z - partCenterLocalToCom.z;

  // 轉回零件自身局部座標
  const cos = Math.cos(-partRotationY);
  const sin = Math.sin(-partRotationY);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;

  const rx = Math.min(1, Math.abs(lx) / Math.max(0.05, partSize.x * 0.5));
  const rz = Math.min(1, Math.abs(lz) / Math.max(0.05, partSize.z * 0.5));
  const partEdge = Math.min(1, Math.hypot(rx, rz) / Math.SQRT2);

  // 距離整體質心越遠，施力打滑風險也微幅增加
  const comDist = Math.hypot(hitLocalToCom.x, hitLocalToCom.z);
  const comEdge = Math.min(1, comDist / 1.25);

  return Math.max(0, Math.min(1, partEdge * 0.65 + comEdge * 0.35));
}

/**
 * 純散射扇形（機率偏差）計算公式：
 * spreadDeg = baseSpreadDeg * (1 + 0.65 * edgeFactor) * (0.6 + 0.9 * power^1.6)
 */
export function computeAccuracyBreakdown(
  hitKind: StationeryKind,
  edgeFactor: number,
  power: number
): AccuracyBreakdown {
  const spec = STATIONERY_CATALOG[hitKind];
  const clampedEdge = Math.max(0, Math.min(1, edgeFactor));
  const clampedPower = Math.max(0, Math.min(1, power));

  const edgeMultiplier = 1 + 0.65 * clampedEdge;
  // 輕中力道（<= 65%）穩定超準；超過 75% 滿力暴衝時散射明顯張開，形成手滑風險換大招
  const powerMultiplier =
    clampedPower <= 0.65
      ? 0.45 + (clampedPower / 0.65) * 0.4
      : 0.85 + Math.pow((clampedPower - 0.65) / 0.35, 1.55) * 0.9;
  const spreadDeg = spec.baseSpreadDeg * edgeMultiplier * powerMultiplier;
  const spreadRad = (spreadDeg * Math.PI) / 180;

  // 換算成直覺的 0..100 準確度評分
  const stabilityScore = Math.max(
    10,
    Math.min(99, Math.round(100 - spreadDeg * 4.2))
  );

  return {
    baseSpreadDeg: spec.baseSpreadDeg,
    edgeFactor: clampedEdge,
    power: clampedPower,
    spreadDeg,
    spreadRad,
    stabilityScore,
  };
}

/**
 * 三角分佈取樣：中心準星附近機率最高，扇形兩側邊緣機率遞減，手感自然公平
 */
export function sampleTriangularAngleOffsetRad(
  spreadRad: number,
  rng: () => number = Math.random
): number {
  const u1 = rng();
  const u2 = rng();
  // (u1 + u2 - 1) 落在 [-1, 1] 且呈對稱三角分佈
  return (u1 + u2 - 1) * spreadRad;
}

/**
 * 依據散射大小給出輕微力道波動（越容易手滑的文具，滿力時力道也越容易微幅偏掉）
 */
export function samplePowerJitter(
  spreadDeg: number,
  rng: () => number = Math.random
): number {
  const maxPct = Math.min(0.12, spreadDeg * 0.006);
  const tri = rng() + rng() - 1;
  return 1 + tri * maxPct;
}
