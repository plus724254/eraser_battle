export type MaterialType = 'rubber' | 'metal' | 'plastic' | 'wood';

export type StationeryKind =
  | 'eraser'
  | 'pencil_case'
  | 'lead_box'
  | 'ruler'
  | 'correction_tape';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Vec2 {
  x: number;
  z: number;
}

export interface StationerySpec {
  kind: StationeryKind;
  name: string;
  shortName: string;
  description: string;
  size: Vec3; // x = length, y = height, z = width
  mass: number;
  material: MaterialType;
  friction: number;
  restitution: number;
  baseSpreadDeg: number; // 半角誤差（度）
  flickPowerScale: number; // 專屬推力動量倍率
  maxSpeedScale: number; // 專屬初速上限倍率（筆芯盒極速狙擊）
  spinTorqueScale: number; // 專屬偏心力矩倍率（直尺大風車甩尾）
  cost: number;
  unlockCost: number; // 0 = 預設解鎖；測試模式全開放
  accentColor: string;
  shapeType: 'box' | 'rounded_tape';
}

export interface BlueprintPart {
  uid: string;
  kind: StationeryKind;
  x: number;
  z: number;
  rotationY: number; // radians
  layer: 0 | 1;
}

export interface StationeryBlueprint {
  id: string;
  name: string;
  parts: BlueprintPart[];
  createdAt: number;
  isPreset?: boolean;
}

export interface ResolvedPartTransform {
  part: BlueprintPart;
  spec: StationerySpec;
  /** 相對於藍圖原點（底面 y=0）的 3D 中心 */
  rawCenter: Vec3;
  /** 相對於複合剛體質心（CoM）的 3D 中心 */
  comOffset: Vec3;
}

export interface RubberBandVisual {
  /** 相對於質心的中心位置 */
  center: Vec3;
  /** 包覆軸向與尺寸 */
  size: Vec3;
  rotationY: number;
}

export interface AssembledMetrics {
  totalMass: number;
  totalCost: number;
  centerOfMass: Vec3;
  baseFriction: number;
  restitution: number;
  flickPowerScale: number;
  maxSpeedScale: number;
  spinTorqueScale: number;
  avgSpreadDeg: number;
  inertiaY: number;
  resolvedParts: ResolvedPartTransform[];
  rubberBands: RubberBandVisual[];
  isValid: boolean;
  validationError?: string;
}

export interface PlayerInfo {
  id: string;
  name: string;
  color: string;
  blueprint: StationeryBlueprint;
  isAI: boolean;
  isHost: boolean;
  ready: boolean;
  eliminated: boolean;
}

export interface BodySnapshot {
  playerId: string;
  position: [number, number, number];
  quaternion: [number, number, number, number];
  eliminated: boolean;
  speed: number;
}

export interface ObstacleSnapshot {
  id: string;
  position: [number, number, number];
  quaternion: [number, number, number, number];
  fallen: boolean;
}

export interface FlickCommand {
  playerId: string;
  hitPartIndex: number;
  /** 相對於複合剛體質心的局部施力點 */
  localPoint: Vec3;
  /** 單位水平方向（世界座標） */
  direction: Vec2;
  /** 0..1 */
  power: number;
  /** 實際套用的角度偏移（弧度），由 Host 或單機端結算 */
  actualAngleOffsetRad: number;
  /** 實際套用的力道微調係數 */
  powerJitter: number;
}

export interface CollisionInfo {
  materialA: MaterialType | 'desk';
  materialB: MaterialType | 'desk';
  impactSpeed: number;
  worldPoint: Vec3;
}

export type GamePhase =
  | 'idle'
  | 'aiming'
  | 'flicking'
  | 'simulating'
  | 'game_over';

export type CameraMode = 'overview' | 'aiming' | 'topdown' | 'follow';
