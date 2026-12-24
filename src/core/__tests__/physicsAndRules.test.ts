import { describe, expect, it } from 'vitest';
import {
  computeAccuracyBreakdown,
  sampleTriangularAngleOffsetRad,
} from '../accuracy';
import { assembleBlueprint } from '../assembly';
import { DeskPhysicsWorld, getSpawnLayout } from '../physicsWorld';
import { STATIONERY_CATALOG } from '../stationeryCatalog';
import { PRESET_BLUEPRINTS } from '../storage';
import type { StationeryBlueprint } from '../types';

describe('彈射準確度與散射扇形系統', () => {
  it('不同文具基礎散射角符合設計排序（橡皮擦與狙擊筆芯盒最準、直尺最易偏）', () => {
    const eraser = computeAccuracyBreakdown('eraser', 0, 0.5);
    const lead = computeAccuracyBreakdown('lead_box', 0, 0.5);
    const tape = computeAccuracyBreakdown('correction_tape', 0, 0.5);
    const iron = computeAccuracyBreakdown('pencil_case', 0, 0.5);
    const ruler = computeAccuracyBreakdown('ruler', 0, 0.5);

    expect(eraser.spreadDeg).toBeLessThan(lead.spreadDeg);
    expect(lead.spreadDeg).toBeLessThan(tape.spreadDeg);
    expect(tape.spreadDeg).toBeLessThan(iron.spreadDeg);
    expect(iron.spreadDeg).toBeLessThan(ruler.spreadDeg);
  });

  it('點擊邊角與拉滿力道會擴大散射扇形', () => {
    const centerLight = computeAccuracyBreakdown('pencil_case', 0.0, 0.25);
    const edgeLight = computeAccuracyBreakdown('pencil_case', 0.9, 0.25);
    const edgeFull = computeAccuracyBreakdown('pencil_case', 0.9, 1.0);

    expect(edgeLight.spreadDeg).toBeGreaterThan(centerLight.spreadDeg);
    expect(edgeFull.spreadDeg).toBeGreaterThan(edgeLight.spreadDeg);
  });

  it('三角分佈取樣角度必定落在 [-spreadRad, +spreadRad] 之內', () => {
    const spreadRad = 0.2;
    for (let i = 0; i < 100; i++) {
      const sample = sampleTriangularAngleOffsetRad(spreadRad);
      expect(Math.abs(sample)).toBeLessThanOrEqual(spreadRad + 1e-9);
    }
  });
});

describe('複合剛體改裝與質心計算', () => {
  it('橡皮擦疊在鐵鉛筆盒上方時：質心升高且底層維持鐵盒低摩擦', () => {
    const ironOnly: StationeryBlueprint = {
      id: 't1',
      name: '鐵盒',
      createdAt: 1,
      parts: [{ uid: '1', kind: 'pencil_case', x: 0, z: 0, rotationY: 0, layer: 0 }],
    };
    const stacked = PRESET_BLUEPRINTS.find((b) => b.id === 'preset-iron-tank')!;

    const mBase = assembleBlueprint(ironOnly);
    const mStacked = assembleBlueprint(stacked);

    expect(mStacked.isValid).toBe(true);
    expect(mStacked.totalMass).toBeCloseTo(
      STATIONERY_CATALOG.pencil_case.mass + STATIONERY_CATALOG.eraser.mass,
      3
    );
    expect(mStacked.centerOfMass.y).toBeGreaterThan(mBase.centerOfMass.y);
    expect(mStacked.centerOfMass.x).toBeGreaterThan(0); // 橡皮擦疊在 x=+0.5，質心往前移
    expect(mStacked.baseFriction).toBeCloseTo(
      STATIONERY_CATALOG.pencil_case.friction,
      4
    );
    expect(mStacked.rubberBands.length).toBeGreaterThan(0);
  });

  it('同層嚴重穿模或超過點數上限會回報不合法', () => {
    const overlapBp: StationeryBlueprint = {
      id: 'bad1',
      name: '重疊',
      createdAt: 1,
      parts: [
        { uid: '1', kind: 'eraser', x: 0, z: 0, rotationY: 0, layer: 0 },
        { uid: '2', kind: 'eraser', x: 0.1, z: 0, rotationY: 0, layer: 0 },
      ],
    };
    expect(assembleBlueprint(overlapBp).isValid).toBe(false);

    const overBudgetBp: StationeryBlueprint = {
      id: 'bad2',
      name: '超預算',
      createdAt: 1,
      parts: [
        { uid: '1', kind: 'pencil_case', x: 0, z: -0.4, rotationY: 0, layer: 0 },
        { uid: '2', kind: 'pencil_case', x: 0, z: 0.4, rotationY: 0, layer: 0 },
      ],
    };
    expect(assembleBlueprint(overBudgetBp).isValid).toBe(false);
  });
});

describe('3D 剛體物理引擎（力矩、材質摩擦與重力落桌）', () => {
  it('點擊長條文具邊角產生顯著水平旋轉角速度，點擊中心則幾乎不旋轉', () => {
    const rulerBp: StationeryBlueprint = {
      id: 'r1',
      name: '直尺',
      createdAt: 1,
      parts: [{ uid: '1', kind: 'ruler', x: 0, z: 0, rotationY: 0, layer: 0 }],
    };

    const wCenter = new DeskPhysicsWorld();
    wCenter.clearObstacles();
    const pCenter = wCenter.addPlayerPiece('p1', rulerBp, { x: 0, z: 0 }, 0);
    wCenter.applyFlick({
      playerId: 'p1',
      hitPartIndex: 0,
      localPoint: { x: 0, y: 0, z: 0 },
      direction: { x: 0, z: 1 },
      power: 0.7,
      actualAngleOffsetRad: 0,
      powerJitter: 1,
    });
    wCenter.step(1 / 60);

    const wEdge = new DeskPhysicsWorld();
    wEdge.clearObstacles();
    const pEdge = wEdge.addPlayerPiece('p1', rulerBp, { x: 0, z: 0 }, 0);
    wEdge.applyFlick({
      playerId: 'p1',
      hitPartIndex: 0,
      localPoint: { x: 0.95, y: 0, z: 0 },
      direction: { x: 0, z: 1 },
      power: 0.7,
      actualAngleOffsetRad: 0,
      powerJitter: 1,
    });
    wEdge.step(1 / 60);

    expect(Math.abs(pCenter.body.angularVelocity.y)).toBeLessThan(0.15);
    expect(Math.abs(pEdge.body.angularVelocity.y)).toBeGreaterThan(4.0);
  });

  it('相同初速度下，低摩擦鐵鉛筆盒滑行距離明顯遠於高摩擦象鼻擦', () => {
    const eraserBp = PRESET_BLUEPRINTS.find((b) => b.id === 'single-eraser')!;
    const ironBp: StationeryBlueprint = {
      id: 'iron',
      name: '鐵盒',
      createdAt: 1,
      parts: [{ uid: '1', kind: 'pencil_case', x: 0, z: 0, rotationY: 0, layer: 0 }],
    };

    const runSlide = (bp: StationeryBlueprint): number => {
      const world = new DeskPhysicsWorld();
      world.clearObstacles();
      const piece = world.addPlayerPiece('p1', bp, { x: -3.2, z: 0 }, 0);
      piece.body.velocity.set(4.5, 0, 0);
      for (let i = 0; i < 240; i++) {
        world.step(1 / 60);
      }
      return piece.body.position.x - -3.2;
    };

    const eraserDist = runSlide(eraserBp);
    const ironDist = runSlide(ironBp);
    expect(ironDist).toBeGreaterThan(eraserDist * 1.8);
  });

  it('文具被強力彈出課桌邊界後會在重力下掉落並判定淘汰', () => {
    const eraserBp = PRESET_BLUEPRINTS.find((b) => b.id === 'single-eraser')!;
    const world = new DeskPhysicsWorld();
    let eliminatedId = '';
    world.onEliminated = (id) => {
      eliminatedId = id;
    };
    world.addPlayerPiece('p1', eraserBp, { x: 3.4, z: 0 }, 0);
    world.applyFlick({
      playerId: 'p1',
      hitPartIndex: 0,
      localPoint: { x: 0, y: 0, z: 0 },
      direction: { x: 1, z: 0 },
      power: 1.0,
      actualAngleOffsetRad: 0,
      powerJitter: 1,
    });

    for (let i = 0; i < 180; i++) {
      world.step(1 / 60);
    }
    expect(eliminatedId).toBe('p1');
    expect(world.getPiece('p1')?.eliminated).toBe(true);
  });

  it('開局斜對角安全出生點下，先手滿力正中直線撞擊不會第一回合就秒殺對手', () => {
    const ironBp = PRESET_BLUEPRINTS.find((b) => b.id === 'single-pencil_case')!;
    const eraserBp = PRESET_BLUEPRINTS.find((b) => b.id === 'single-eraser')!;
    const world = new DeskPhysicsWorld();
    const spawns = getSpawnLayout(2);

    const p1 = world.addPlayerPiece(
      'p1',
      ironBp,
      { x: spawns[0].x, z: spawns[0].z },
      spawns[0].yaw
    );
    const p2 = world.addPlayerPiece(
      'p2',
      eraserBp,
      { x: spawns[1].x, z: spawns[1].z },
      spawns[1].yaw
    );

    const dx = p2.body.position.x - p1.body.position.x;
    const dz = p2.body.position.z - p1.body.position.z;
    const dist = Math.hypot(dx, dz);

    world.applyFlick({
      playerId: 'p1',
      hitPartIndex: 0,
      localPoint: { x: 0, y: 0, z: 0 },
      direction: { x: dx / dist, z: dz / dist },
      power: 1.0,
      actualAngleOffsetRad: 0,
      powerJitter: 1,
    });

    for (let i = 0; i < 300; i++) {
      world.step(1 / 60);
    }

    // 對手會被障礙物保護或緩衝，不會開局一發直接掉下桌！
    expect(p2.eliminated).toBe(false);
    expect(p1.eliminated).toBe(false);
  });

  it('教室後方置物櫃（back_cabinet）往靠牆側彈射會真實反彈回場內', () => {
    const eraserBp = PRESET_BLUEPRINTS.find((b) => b.id === 'single-eraser')!;
    const world = new DeskPhysicsWorld('back_cabinet');
    const p1 = world.addPlayerPiece('p1', eraserBp, { x: 0, z: -0.6 }, 0);

    // 朝 -Z 牆壁方向強力彈射
    world.applyFlick({
      playerId: 'p1',
      hitPartIndex: 0,
      localPoint: { x: 0, y: 0, z: 0 },
      direction: { x: 0, z: -1 },
      power: 0.9,
      actualAngleOffsetRad: 0,
      powerJitter: 1,
    });

    let bouncedBack = false;
    for (let i = 0; i < 120; i++) {
      world.step(1 / 60);
      if (p1.body.velocity.z > 0.5) {
        bouncedBack = true;
      }
    }

    expect(bouncedBack).toBe(true);
    expect(p1.eliminated).toBe(false);
  });
});
