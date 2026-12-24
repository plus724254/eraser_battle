import type { StationeryKind, StationerySpec } from './types';

/** 測試模式開關：開啟時所有文具與改裝道具皆開放使用，未來可改為 false 啟用進度解鎖 */
export const TEST_UNLOCK_ALL = true;

export const MAX_BLUEPRINT_BUDGET = 100;
export const MAX_BLUEPRINT_PARTS = 4;
export const GRID_STEP = 0.1;

/** 3D 課桌尺寸（比例 3:2，頂面位於 y = 0） */
export const DESK_WIDTH = 9.0;
export const DESK_DEPTH = 6.0;
export const DESK_THICKNESS = 0.45;
export const FALL_ELIMINATION_Y = -2.0;

/** 單次滿力彈射最大衝量與手指極速上限（常用 60% 力道即有爽快擊飛感） */
export const MAX_FLICK_IMPULSE = 38.0;
export const MIN_FLICK_IMPULSE = 6.5;
export const MAX_FLICK_SPEED = 11.2;

export const PLAYER_COLORS = ['#e05246', '#2e7bb8', '#3c9a5f', '#d48b28'];

export const STATIONERY_CATALOG: Record<StationeryKind, StationerySpec> = {
  eraser: {
    kind: 'eraser',
    name: '藍白橡皮擦',
    shortName: '橡皮擦',
    description: '高摩擦止滑、下盤極穩、彈射最精準，適合急煞卡位或當重盾配重。',
    size: { x: 0.72, y: 0.28, z: 0.48 },
    mass: 2.4,
    material: 'rubber',
    friction: 0.58,
    restitution: 0.34,
    baseSpreadDeg: 1.5,
    flickPowerScale: 0.85,
    maxSpeedScale: 1.0,
    spinTorqueScale: 1.0,
    cost: 30,
    unlockCost: 0,
    accentColor: '#1f5ea8',
    shapeType: 'box',
  },
  pencil_case: {
    kind: 'pencil_case',
    name: '傳統鐵製鉛筆盒',
    shortName: '鐵鉛筆盒',
    description: '超重坦克正面撞飛霸王、低摩擦遠衝，但懸空過半容易翻下桌。',
    size: { x: 2.05, y: 0.36, z: 0.72 },
    mass: 5.4,
    material: 'metal',
    friction: 0.22,
    restitution: 0.76,
    baseSpreadDeg: 4.5,
    flickPowerScale: 1.38,
    maxSpeedScale: 1.0,
    spinTorqueScale: 1.0,
    cost: 55,
    unlockCost: 0,
    accentColor: '#3f7c85',
    shapeType: 'box',
  },
  lead_box: {
    kind: 'lead_box',
    name: '自動筆芯盒 (2B)',
    shortName: '筆芯盒',
    description: '全場最快初速＋高準度狙擊飛彈，專穿障礙物縫隙精準偷襲。',
    size: { x: 1.18, y: 0.16, z: 0.36 },
    mass: 1.7,
    material: 'plastic',
    friction: 0.18,
    restitution: 0.70,
    baseSpreadDeg: 2.4,
    flickPowerScale: 1.05,
    maxSpeedScale: 1.28,
    spinTorqueScale: 1.05,
    cost: 20,
    unlockCost: 0,
    accentColor: '#1f3b6e',
    shapeType: 'box',
  },
  ruler: {
    kind: 'ruler',
    name: '15cm 木頭直尺',
    shortName: '木頭直尺',
    description: '2.1 倍旋風甩尾力矩！彈兩端直接變大風車橫掃掩體後的敵人。',
    size: { x: 2.25, y: 0.08, z: 0.32 },
    mass: 2.0,
    material: 'wood',
    friction: 0.32,
    restitution: 0.58,
    baseSpreadDeg: 6.8,
    flickPowerScale: 1.08,
    maxSpeedScale: 1.05,
    spinTorqueScale: 2.1,
    cost: 25,
    unlockCost: 50,
    accentColor: '#c9934c',
    shapeType: 'box',
  },
  correction_tape: {
    kind: 'correction_tape',
    name: '立可帶（修正帶）',
    shortName: '立可帶',
    description: '全場最高彈性（0.88）圓弧撞球王，撞牆與撞道具反彈幾乎不掉速！',
    size: { x: 0.95, y: 0.26, z: 0.50 },
    mass: 2.6,
    material: 'plastic',
    friction: 0.24,
    restitution: 0.88,
    baseSpreadDeg: 2.8,
    flickPowerScale: 1.08,
    maxSpeedScale: 1.08,
    spinTorqueScale: 1.15,
    cost: 35,
    unlockCost: 40,
    accentColor: '#2d9c8e',
    shapeType: 'rounded_tape',
  },
};

export const STATIONERY_LIST: StationerySpec[] = [
  STATIONERY_CATALOG.eraser,
  STATIONERY_CATALOG.pencil_case,
  STATIONERY_CATALOG.correction_tape,
  STATIONERY_CATALOG.lead_box,
  STATIONERY_CATALOG.ruler,
];

export function isStationeryUnlocked(
  kind: StationeryKind,
  unlockedKinds: StationeryKind[] = []
): boolean {
  if (TEST_UNLOCK_ALL) return true;
  const spec = STATIONERY_CATALOG[kind];
  return spec.unlockCost === 0 || unlockedKinds.includes(kind);
}
