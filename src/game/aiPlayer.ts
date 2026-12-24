import {
  computeAccuracyBreakdown,
  computeEdgeFactor,
  samplePowerJitter,
  sampleTriangularAngleOffsetRad,
} from '../core/accuracy';
import type { DeskPhysicsWorld } from '../core/physicsWorld';
import { DESK_DEPTH, DESK_WIDTH } from '../core/stationeryCatalog';
import type { FlickCommand } from '../core/types';

/**
 * 單機 AI 決策：挑選最靠近桌緣或最近的存活對手，決定施力點（中心直推或邊角甩尾）與力道
 */
export function computeAIFlick(
  world: DeskPhysicsWorld,
  aiPlayerId: string
): FlickCommand | null {
  const self = world.getPiece(aiPlayerId);
  if (!self || self.eliminated) return null;

  const opponents = world
    .getAllPieces()
    .filter((p) => p.playerId !== aiPlayerId && !p.eliminated);
  if (opponents.length === 0) return null;

  // 優先攻擊最靠近桌緣或距離最近的對手
  let bestTarget = opponents[0];
  let bestScore = -Infinity;
  for (const opp of opponents) {
    const dist = Math.hypot(
      opp.body.position.x - self.body.position.x,
      opp.body.position.z - self.body.position.z
    );
    const edgeProximity = Math.max(
      Math.abs(opp.body.position.x) / (DESK_WIDTH * 0.5),
      Math.abs(opp.body.position.z) / (DESK_DEPTH * 0.5)
    );
    const score = edgeProximity * 3.0 - dist * 0.35;
    if (score > bestScore) {
      bestScore = score;
      bestTarget = opp;
    }
  }

  const dx = bestTarget.body.position.x - self.body.position.x;
  const dz = bestTarget.body.position.z - self.body.position.z;
  const dist = Math.max(0.01, Math.hypot(dx, dz));
  const dirX = dx / dist;
  const dirZ = dz / dist;

  // 挑選一個零件作為施力點（預設優先選最準的零件）
  let bestPartIndex = 0;
  let lowestSpread = Infinity;
  self.metrics.resolvedParts.forEach((rp, idx) => {
    if (rp.spec.baseSpreadDeg < lowestSpread) {
      lowestSpread = rp.spec.baseSpreadDeg;
      bestPartIndex = idx;
    }
  });
  const chosenPart = self.metrics.resolvedParts[bestPartIndex];

  // 若距離對手很近且自身為長條文具，有 40% 機率點邊角甩尾橫掃！
  const wantSpin = dist < 2.8 && chosenPart.spec.size.x > 1.2 && Math.random() < 0.4;
  const localPoint = {
    x: chosenPart.comOffset.x + (wantSpin ? chosenPart.spec.size.x * 0.34 : 0),
    y: chosenPart.comOffset.y + chosenPart.spec.size.y * 0.3,
    z: chosenPart.comOffset.z,
  };

  // 根據距離、對手離桌緣程度與自身質量推算合適力道（平時中力道穩推，對手瀕臨桌緣再加大力道收頭）
  const oppEdgeProximity = Math.max(
    Math.abs(bestTarget.body.position.x) / (DESK_WIDTH * 0.5),
    Math.abs(bestTarget.body.position.z) / (DESK_DEPTH * 0.5)
  );
  const desiredPower = Math.max(
    0.45,
    Math.min(
      0.95,
      (dist / 4.2) * (self.metrics.totalMass / 3.4) +
        (oppEdgeProximity > 0.65 ? 0.22 : 0.08)
    )
  );

  const edgeFactor = computeEdgeFactor(
    localPoint,
    chosenPart.comOffset,
    chosenPart.spec.size,
    chosenPart.part.rotationY
  );
  const acc = computeAccuracyBreakdown(
    chosenPart.spec.kind,
    edgeFactor,
    desiredPower
  );

  return {
    playerId: aiPlayerId,
    hitPartIndex: bestPartIndex,
    localPoint,
    direction: { x: dirX, z: dirZ },
    power: desiredPower,
    actualAngleOffsetRad: sampleTriangularAngleOffsetRad(acc.spreadRad),
    powerJitter: samplePowerJitter(acc.spreadDeg),
  };
}
