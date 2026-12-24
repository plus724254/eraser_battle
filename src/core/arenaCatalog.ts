export type ArenaId = 'classic_desk' | 'back_cabinet' | 'double_desk';

export type ObstacleKind =
  | 'pencil'
  | 'whiteout'
  | 'eraser_board'
  | 'chalk_box'
  | 'mini_book';

export interface ArenaWallSpec {
  x: number;
  y: number;
  z: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
}

export interface ArenaObstacleSpec {
  id: string;
  kind: ObstacleKind;
  x: number;
  z: number;
  yaw: number;
  size: { x: number; y: number; z: number };
  mass: number;
  friction: number;
  restitution: number;
}

export interface ArenaSpec {
  id: ArenaId;
  name: string;
  shortName: string;
  icon: string;
  tag: string;
  width: number;
  depth: number;
  thickness: number;
  walls: ArenaWallSpec[];
  obstacles: ArenaObstacleSpec[];
  spawns2: Array<{ x: number; z: number; yaw: number }>;
  spawns3: Array<{ x: number; z: number; yaw: number }>;
  spawns4: Array<{ x: number; z: number; yaw: number }>;
}

export const ARENA_CATALOG: Record<ArenaId, ArenaSpec> = {
  classic_desk: {
    id: 'classic_desk',
    name: '經典木頭課桌',
    shortName: '木頭課桌',
    icon: '🪑',
    tag: '四面懸崖・中央鉛筆立可白掩體',
    width: 9.0,
    depth: 6.0,
    thickness: 0.45,
    walls: [],
    obstacles: [
      {
        id: 'obs-whiteout-center',
        kind: 'whiteout',
        x: 0,
        z: 0,
        yaw: 0.3,
        size: { x: 0.46, y: 0.56, z: 0.28 },
        mass: 2.2,
        friction: 0.38,
        restitution: 0.55,
      },
      {
        id: 'obs-pencil-1',
        kind: 'pencil',
        x: -0.35,
        z: -0.95,
        yaw: 1.35,
        size: { x: 1.75, y: 0.14, z: 0.14 },
        mass: 0.9,
        friction: 0.26,
        restitution: 0.52,
      },
      {
        id: 'obs-pencil-2',
        kind: 'pencil',
        x: 0.35,
        z: 0.95,
        yaw: 1.35,
        size: { x: 1.75, y: 0.14, z: 0.14 },
        mass: 0.9,
        friction: 0.26,
        restitution: 0.52,
      },
    ],
    spawns2: [
      { x: -2.45, z: -0.45, yaw: 0.15 },
      { x: 2.45, z: 0.45, yaw: Math.PI + 0.15 },
    ],
    spawns3: [
      { x: -2.6, z: 1.35, yaw: -0.35 },
      { x: 2.6, z: 1.35, yaw: Math.PI + 0.35 },
      { x: 0, z: -1.75, yaw: Math.PI * 0.5 },
    ],
    spawns4: [
      { x: -2.6, z: 1.45, yaw: -0.4 },
      { x: 2.6, z: 1.45, yaw: Math.PI + 0.4 },
      { x: 2.6, z: -1.45, yaw: Math.PI - 0.4 },
      { x: -2.6, z: -1.45, yaw: 0.4 },
    ],
  },

  back_cabinet: {
    id: 'back_cabinet',
    name: '教室後方置物櫃',
    shortName: '後方置物櫃',
    icon: '🗄️',
    tag: '長條地形・靠牆可撞牆反彈偷襲！',
    width: 11.4,
    depth: 3.7,
    thickness: 0.48,
    walls: [
      // 後側（-Z）一整面真實 3D 教室水泥白牆，可撞牆反彈！
      {
        x: 0,
        y: 1.5,
        z: -3.7 * 0.5 - 0.18,
        sizeX: 11.8,
        sizeY: 3.2,
        sizeZ: 0.36,
      },
    ],
    obstacles: [
      {
        id: 'obs-board-eraser',
        kind: 'eraser_board',
        x: 0,
        z: -0.15,
        yaw: Math.PI * 0.5,
        size: { x: 1.35, y: 0.36, z: 0.52 },
        mass: 2.6,
        friction: 0.48,
        restitution: 0.42,
      },
      {
        id: 'obs-chalk-1',
        kind: 'chalk_box',
        x: -1.55,
        z: 0.55,
        yaw: 0.15,
        size: { x: 0.72, y: 0.42, z: 0.56 },
        mass: 2.0,
        friction: 0.42,
        restitution: 0.45,
      },
      {
        id: 'obs-chalk-2',
        kind: 'chalk_box',
        x: 1.55,
        z: -0.65,
        yaw: -0.2,
        size: { x: 0.72, y: 0.42, z: 0.56 },
        mass: 2.0,
        friction: 0.42,
        restitution: 0.45,
      },
    ],
    spawns2: [
      { x: -3.7, z: 0.15, yaw: 0 },
      { x: 3.7, z: -0.15, yaw: Math.PI },
    ],
    spawns3: [
      { x: -3.9, z: 0.15, yaw: 0 },
      { x: 3.9, z: 0.15, yaw: Math.PI },
      { x: 0, z: 0.95, yaw: -Math.PI * 0.5 },
    ],
    spawns4: [
      { x: -4.1, z: -0.45, yaw: 0 },
      { x: 4.1, z: -0.45, yaw: Math.PI },
      { x: -2.4, z: 0.75, yaw: -0.2 },
      { x: 2.4, z: 0.75, yaw: Math.PI + 0.2 },
    ],
  },

  double_desk: {
    id: 'double_desk',
    name: '雙人併桌大戰場',
    shortName: '雙人併桌',
    icon: '📚',
    tag: '超寬桌面・課本與文具堆掩體混戰',
    width: 10.6,
    depth: 6.6,
    thickness: 0.45,
    walls: [],
    obstacles: [
      {
        id: 'obs-book-1',
        kind: 'mini_book',
        x: 0,
        z: -0.95,
        yaw: 0.18,
        size: { x: 1.35, y: 0.28, z: 0.95 },
        mass: 3.4,
        friction: 0.44,
        restitution: 0.35,
      },
      {
        id: 'obs-book-2',
        kind: 'mini_book',
        x: 0,
        z: 0.95,
        yaw: -0.22,
        size: { x: 1.35, y: 0.28, z: 0.95 },
        mass: 3.4,
        friction: 0.44,
        restitution: 0.35,
      },
      {
        id: 'obs-whiteout-l',
        kind: 'whiteout',
        x: -1.45,
        z: 0,
        yaw: 0.5,
        size: { x: 0.46, y: 0.56, z: 0.28 },
        mass: 2.2,
        friction: 0.38,
        restitution: 0.55,
      },
      {
        id: 'obs-whiteout-r',
        kind: 'whiteout',
        x: 1.45,
        z: 0,
        yaw: -0.5,
        size: { x: 0.46, y: 0.56, z: 0.28 },
        mass: 2.2,
        friction: 0.38,
        restitution: 0.55,
      },
    ],
    spawns2: [
      { x: -3.2, z: -0.5, yaw: 0.1 },
      { x: 3.2, z: 0.5, yaw: Math.PI + 0.1 },
    ],
    spawns3: [
      { x: -3.3, z: 1.55, yaw: -0.35 },
      { x: 3.3, z: 1.55, yaw: Math.PI + 0.35 },
      { x: 0, z: -2.2, yaw: Math.PI * 0.5 },
    ],
    spawns4: [
      { x: -3.3, z: 1.65, yaw: -0.4 },
      { x: 3.3, z: 1.65, yaw: Math.PI + 0.4 },
      { x: 3.3, z: -1.65, yaw: Math.PI - 0.4 },
      { x: -3.3, z: -1.65, yaw: 0.4 },
    ],
  },
};

export const ARENA_LIST: ArenaSpec[] = [
  ARENA_CATALOG.classic_desk,
  ARENA_CATALOG.back_cabinet,
  ARENA_CATALOG.double_desk,
];
