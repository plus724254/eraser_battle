import { STATIONERY_CATALOG } from './stationeryCatalog';
import type { StationeryBlueprint, StationeryKind } from './types';

const STORAGE_KEY_BLUEPRINTS = 'desk_battle_3d_blueprints_v1';
const STORAGE_KEY_ACTIVE_ID = 'desk_battle_3d_active_bp_v1';
const STORAGE_KEY_PLAYER_NAME = 'desk_battle_3d_player_name_v1';

/** 5 大經典單體文具（首頁主角） */
export function createSingleStationeryBlueprint(
  kind: StationeryKind
): StationeryBlueprint {
  const spec = STATIONERY_CATALOG[kind];
  return {
    id: `single-${kind}`,
    name: spec.name,
    createdAt: 1,
    isPreset: true,
    parts: [{ uid: 'p1', kind, x: 0, z: 0, rotationY: 0, layer: 0 }],
  };
}

export const DEFAULT_SINGLE_BLUEPRINTS: StationeryBlueprint[] = [
  createSingleStationeryBlueprint('eraser'),
  createSingleStationeryBlueprint('pencil_case'),
  createSingleStationeryBlueprint('correction_tape'),
  createSingleStationeryBlueprint('lead_box'),
  createSingleStationeryBlueprint('ruler'),
];

/** 經典預設藍圖（供 AI 與測試使用） */
export const PRESET_BLUEPRINTS: StationeryBlueprint[] = [
  ...DEFAULT_SINGLE_BLUEPRINTS,
  {
    id: 'preset-iron-tank',
    name: '配重鐵盒戰車',
    createdAt: 10,
    isPreset: true,
    parts: [
      { uid: 'p1', kind: 'pencil_case', x: 0, z: 0, rotationY: 0, layer: 0 },
      { uid: 'p2', kind: 'eraser', x: 0.5, z: 0, rotationY: 0, layer: 1 },
    ],
  },
];

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadCustomBlueprints(): StationeryBlueprint[] {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY_BLUEPRINTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StationeryBlueprint[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((b) => !b.isPreset);
  } catch {
    return [];
  }
}

export function loadSavedBlueprints(): StationeryBlueprint[] {
  return [...DEFAULT_SINGLE_BLUEPRINTS, ...loadCustomBlueprints()];
}

export function saveCustomBlueprint(
  blueprint: StationeryBlueprint
): StationeryBlueprint[] {
  const custom = loadCustomBlueprints();
  const idx = custom.findIndex((b) => b.id === blueprint.id);
  const clean: StationeryBlueprint = {
    ...blueprint,
    isPreset: false,
    createdAt: blueprint.createdAt || Date.now(),
  };
  if (idx >= 0) {
    custom[idx] = clean;
  } else {
    custom.unshift(clean);
  }
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(STORAGE_KEY_BLUEPRINTS, JSON.stringify(custom.slice(0, 6)));
    } catch {
      // ignore
    }
  }
  return loadSavedBlueprints();
}

export function deleteCustomBlueprint(id: string): StationeryBlueprint[] {
  const custom = loadCustomBlueprints().filter((b) => b.id !== id);
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(STORAGE_KEY_BLUEPRINTS, JSON.stringify(custom));
    } catch {
      // ignore
    }
  }
  return loadSavedBlueprints();
}

export function getActiveBlueprintId(): string {
  const storage = getStorage();
  const saved = storage?.getItem(STORAGE_KEY_ACTIVE_ID);
  const all = loadSavedBlueprints();
  if (saved && all.some((b) => b.id === saved)) return saved;
  return 'single-eraser'; // 預設最經典好上手的藍白象鼻擦
}

export function setActiveBlueprintId(id: string): void {
  const storage = getStorage();
  try {
    storage?.setItem(STORAGE_KEY_ACTIVE_ID, id);
  } catch {
    // ignore
  }
}

export function getActiveBlueprint(): StationeryBlueprint {
  const all = loadSavedBlueprints();
  const id = getActiveBlueprintId();
  return all.find((b) => b.id === id) ?? DEFAULT_SINGLE_BLUEPRINTS[0];
}

export function loadPlayerName(): string {
  const storage = getStorage();
  const saved = storage?.getItem(STORAGE_KEY_PLAYER_NAME);
  return saved && saved.trim().length > 0 ? saved.trim() : '小明';
}

export function savePlayerName(name: string): void {
  const storage = getStorage();
  try {
    storage?.setItem(STORAGE_KEY_PLAYER_NAME, name.trim() || '小明');
  } catch {
    // ignore
  }
}
