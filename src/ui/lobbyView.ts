import { ARENA_LIST, type ArenaId } from '../core/arenaCatalog';
import { STATIONERY_CATALOG, STATIONERY_LIST } from '../core/stationeryCatalog';
import {
  createSingleStationeryBlueprint,
  loadCustomBlueprints,
} from '../core/storage';
import type { PlayerInfo, StationeryBlueprint, StationeryKind } from '../core/types';

export interface LobbyCallbacks {
  onNameChange: (name: string) => void;
  onSelectBlueprint: (blueprint: StationeryBlueprint) => void;
  onSelectArena: (arenaId: ArenaId) => void;
  onOpenWorkshop: () => void;
  onStartSolo: (aiCount: number) => void;
  onCreateRoom: (maxPlayers: number) => void;
  onJoinRoom: (roomCode: string) => void;
}

export interface RoomWaitCallbacks {
  onOpenWorkshop: () => void;
  onToggleReady: () => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
  onCopyInvite: () => void;
}

const SHORT_TAGS: Record<StationeryKind, { icon: string; tag: string }> = {
  eraser: { icon: '🧽', tag: '最穩最準・防禦卡位王' },
  pencil_case: { icon: '📦', tag: '超重坦克・正面撞飛霸王' },
  correction_tape: { icon: '🌀', tag: '超高彈性・靠牆反彈撞球王' },
  lead_box: { icon: '🖊️', tag: '極速超準・穿縫隙狙擊彈' },
  ruler: { icon: '📏', tag: '2.1倍甩尾・大風車掃台王' },
};

function renderStatBar(label: string, pct: number, color: string): string {
  return `
    <div class="mini-stat">
      <span>${label}</span>
      <div class="mini-bar"><div style="width:${Math.round(pct)}%;background:${color};"></div></div>
    </div>
  `;
}

export function renderLobbyView(
  container: HTMLElement,
  state: {
    playerName: string;
    activeBlueprint: StationeryBlueprint;
    selectedArenaId: ArenaId;
    prefillRoomCode: string;
    showOnlinePanel: boolean;
    busyMessage: string | null;
    errorMessage: string | null;
  },
  callbacks: LobbyCallbacks
): void {
  const customList = loadCustomBlueprints();
  const isOnlineOpen = state.showOnlinePanel || Boolean(state.prefillRoomCode);

  container.innerHTML = `
    <div class="overlay-center pointer-auto">
      <div class="blackboard-card lobby-panel" style="width:min(820px, 100%);gap:16px;">
        <div class="lobby-header" style="padding-bottom:10px;">
          <div>
            <h1 class="lobby-title">✏️ 課桌文具大戰 3D</h1>
            <p class="lobby-subtitle">選一個文具，按住往後拉，把對手彈下課桌！</p>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <input
              class="input-text"
              id="lobby-name"
              value="${state.playerName.replace(/"/g, '&quot;')}"
              maxlength="12"
              placeholder="輸入暱稱"
              style="width:128px;padding:7px 10px;"
            />
          </div>
        </div>

        ${state.errorMessage ? `<div class="error-banner">⚠️ ${state.errorMessage}</div>` : ''}
        ${
          state.busyMessage
            ? `<div class="notebook-card" style="padding:10px 14px;font-weight:700;color:var(--board-deep);">⏳ ${state.busyMessage}</div>`
            : ''
        }

        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <span style="font-size:14px;font-weight:700;color:var(--chalk-yellow);">👇 選擇你的出戰文具</span>
            <button class="btn btn-ghost btn-sm" id="lobby-open-ws">🔗 橡皮筋綑綁（進階）</button>
          </div>

          <div class="stationery-pick-grid">
            ${STATIONERY_LIST.map((spec) => {
              const id = `single-${spec.kind}`;
              const selected = state.activeBlueprint.id === id;
              const info = SHORT_TAGS[spec.kind];
              const weightPct = Math.min(100, (spec.mass / 5.0) * 100);
              const slidePct = Math.min(100, ((0.75 - spec.friction) / 0.62) * 100);
              const accPct = Math.max(15, Math.min(100, 100 - spec.baseSpreadDeg * 9));

              return `
                <button class="stationery-card ${selected ? 'selected' : ''}" data-pick-kind="${spec.kind}">
                  <div class="sc-top">
                    <span class="sc-icon">${info.icon}</span>
                    <strong>${spec.shortName}</strong>
                  </div>
                  <div class="sc-tag">${info.tag}</div>
                  <div class="sc-bars">
                    ${renderStatBar('重量', weightPct, '#d97a29')}
                    ${renderStatBar('滑行', slidePct, '#3b82c4')}
                    ${renderStatBar('準度', accPct, '#2c7a52')}
                  </div>
                </button>
              `;
            }).join('')}
          </div>

          ${
            customList.length > 0
              ? `
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:10px;">
              <span style="font-size:12px;opacity:0.85;">我的綑綁改裝：</span>
              ${customList
                .map(
                  (bp) => `
                <button class="part-chip ${state.activeBlueprint.id === bp.id ? 'selected' : ''}" data-pick-custom="${bp.id}">
                  🔗 ${bp.name}
                </button>
              `
                )
                .join('')}
            </div>
          `
              : ''
          }
        </div>

        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span style="font-size:13.5px;font-weight:700;color:var(--chalk-yellow);">🏫 選戰場：</span>
          ${ARENA_LIST.map(
            (arena) => `
            <button
              class="part-chip ${state.selectedArenaId === arena.id ? 'selected' : ''}"
              data-pick-arena="${arena.id}"
              title="${arena.tag}"
            >
              ${arena.icon} ${arena.shortName}
            </button>
          `
          ).join('')}
          <span style="font-size:12px;opacity:0.85;">
            ${ARENA_LIST.find((a) => a.id === state.selectedArenaId)?.tag ?? ''}
          </span>
        </div>

        <div class="lobby-actions-bar">
          <div style="display:flex;gap:8px;align-items:center;flex:1;flex-wrap:wrap;">
            <button class="btn btn-primary" id="lobby-start-solo" style="padding:12px 24px;font-size:16px;">
              ▶ 馬上開打
            </button>
            <select class="select-box" id="lobby-ai-count" style="max-width:145px;">
              <option value="1">1v1 單挑</option>
              <option value="2">3 人混戰</option>
              <option value="3">4 人大亂鬥</option>
            </select>
          </div>
          <button class="btn btn-blue" id="lobby-toggle-online" style="padding:12px 18px;">
            👥 找朋友連線 ${isOnlineOpen ? '▲' : '▼'}
          </button>
        </div>

        ${
          isOnlineOpen
            ? `
          <div class="notebook-card" style="padding:12px 14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:space-between;">
            <div style="display:flex;gap:8px;align-items:center;">
              <button class="btn btn-green btn-sm" id="lobby-create-room" ${state.busyMessage ? 'disabled' : ''}>🏠 建立房間（取得邀請連結）</button>
            </div>
            <div style="display:flex;gap:6px;align-items:center;flex:1;min-width:210px;justify-content:flex-end;">
              <input
                class="input-text"
                id="lobby-room-code"
                placeholder="輸入 6 碼房號"
                value="${state.prefillRoomCode}"
                maxlength="8"
                style="max-width:150px;text-transform:uppercase;letter-spacing:2px;font-weight:700;padding:7px 10px;"
              />
              <button class="btn btn-blue btn-sm" id="lobby-join-room" ${state.busyMessage ? 'disabled' : ''}>加入</button>
            </div>
          </div>
        `
            : ''
        }
      </div>
    </div>
  `;

  const nameInput = container.querySelector<HTMLInputElement>('#lobby-name');
  nameInput?.addEventListener('input', () => {
    callbacks.onNameChange(nameInput.value);
  });

  container.querySelectorAll<HTMLElement>('[data-pick-kind]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.pickKind as StationeryKind;
      callbacks.onSelectBlueprint(createSingleStationeryBlueprint(kind));
    });
  });

  container
    .querySelectorAll<HTMLElement>('[data-pick-custom]')
    .forEach((btn) => {
      btn.addEventListener('click', () => {
        const bp = customList.find((b) => b.id === btn.dataset.pickCustom);
        if (bp) callbacks.onSelectBlueprint(bp);
      });
    });

  container
    .querySelectorAll<HTMLElement>('[data-pick-arena]')
    .forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onSelectArena(btn.dataset.pickArena as ArenaId);
      });
    });

  container
    .querySelector('#lobby-open-ws')
    ?.addEventListener('click', callbacks.onOpenWorkshop);

  container.querySelector('#lobby-start-solo')?.addEventListener('click', () => {
    const sel = container.querySelector<HTMLSelectElement>('#lobby-ai-count');
    callbacks.onStartSolo(Number(sel?.value || 1));
  });

  container
    .querySelector('#lobby-toggle-online')
    ?.addEventListener('click', () => {
      renderLobbyView(
        container,
        { ...state, showOnlinePanel: !isOnlineOpen, prefillRoomCode: '' },
        callbacks
      );
    });

  container
    .querySelector('#lobby-create-room')
    ?.addEventListener('click', () => {
      callbacks.onCreateRoom(4);
    });

  container.querySelector('#lobby-join-room')?.addEventListener('click', () => {
    const input = container.querySelector<HTMLInputElement>('#lobby-room-code');
    const code = (input?.value || '').trim().toUpperCase();
    if (!code) return;
    callbacks.onJoinRoom(code);
  });
}

export function renderRoomWaitView(
  container: HTMLElement,
  state: {
    roomCode: string;
    maxPlayers: number;
    players: PlayerInfo[];
    localPlayerId: string;
    isHost: boolean;
    copiedHint: boolean;
  },
  callbacks: RoomWaitCallbacks
): void {
  const local = state.players.find((p) => p.id === state.localPlayerId);
  const allReady =
    state.players.length >= 2 && state.players.every((p) => p.ready);

  container.innerHTML = `
    <div class="overlay-center pointer-auto">
      <div class="blackboard-card lobby-panel" style="width:min(680px, 100%);">
        <div class="lobby-header">
          <div>
            <h2 class="lobby-title" style="font-size:22px;">🏫 朋友連線房間（${state.players.length}/${state.maxPlayers}）</h2>
            <p class="lobby-subtitle">複製邀請連結給朋友，2 人以上準備好就能開打</p>
          </div>
          <button class="btn btn-ghost btn-sm" id="room-leave">離開</button>
        </div>

        <div class="room-code-box">
          <div>
            <div style="font-size:12px;opacity:0.8;">房號</div>
            <div class="room-code-text">${state.roomCode}</div>
          </div>
          <button class="btn btn-primary" id="room-copy-link">
            ${state.copiedHint ? '✅ 已複製連結！' : '🔗 複製邀請連結'}
          </button>
        </div>

        <div class="player-list">
          ${state.players
            .map(
              (p) => `
            <div class="player-card" style="border-left-color:${p.color};">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong>${p.name} ${p.isHost ? '👑' : ''}</strong>
                <span style="font-size:12px;font-weight:700;color:${p.ready ? '#247a4c' : '#b86e1c'};">
                  ${p.ready ? '✅ 準備好' : '⏳ 等待中'}
                </span>
              </div>
              <div style="font-size:12px;color:var(--ink-muted);">
                ${p.blueprint.name}
              </div>
            </div>
          `
            )
            .join('')}
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <button class="btn btn-paper btn-sm" id="room-open-ws">🔄 更換／綑綁文具</button>
          <div>
            ${
              !state.isHost
                ? `<button class="btn ${local?.ready ? 'btn-ghost' : 'btn-green'}" id="room-toggle-ready">
                    ${local?.ready ? '取消準備' : '✅ 我準備好了'}
                  </button>`
                : `<button class="btn btn-primary" id="room-start" ${!allReady ? 'disabled' : ''}>
                    ▶ 開始對戰
                  </button>`
            }
          </div>
        </div>
      </div>
    </div>
  `;

  container
    .querySelector('#room-leave')
    ?.addEventListener('click', callbacks.onLeaveRoom);
  container
    .querySelector('#room-copy-link')
    ?.addEventListener('click', callbacks.onCopyInvite);
  container
    .querySelector('#room-open-ws')
    ?.addEventListener('click', callbacks.onOpenWorkshop);
  container
    .querySelector('#room-toggle-ready')
    ?.addEventListener('click', callbacks.onToggleReady);
  container
    .querySelector('#room-start')
    ?.addEventListener('click', callbacks.onStartMatch);
}

// 保留引用避免 unused
void STATIONERY_CATALOG;
