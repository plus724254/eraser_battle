import type { HudSnapshot } from '../game/gameController';
import { soundFX } from '../game/audio';

export interface HudCallbacks {
  onToggleTopDown: () => void;
  onResetView: () => void;
  onRematch: () => void;
  onReturnToRoom: () => void;
  onOpenWorkshop: () => void;
  onExitToLobby: () => void;
}

export function renderHudView(
  container: HTMLElement,
  hud: HudSnapshot,
  callbacks: HudCallbacks
): void {
  const activePlayer = hud.players.find((p) => p.id === hud.activePlayerId);
  const isMyTurn =
    hud.phase === 'aiming' && hud.activePlayerId === hud.localPlayerId;

  const powerColor =
    hud.aimPreview && hud.aimPreview.powerPct > 78
      ? '#e05246'
      : hud.aimPreview && hud.aimPreview.powerPct > 45
        ? '#f2b94b'
        : '#3c9a5f';

  const accWord = !hud.aimPreview
    ? ''
    : hud.aimPreview.stabilityScore >= 82
      ? '🟢 超準'
      : hud.aimPreview.stabilityScore >= 60
        ? '🟡 普通'
        : '🔴 易歪';

  container.innerHTML = `
    <div class="hud-top-bar">
      <div class="blackboard-card hud-turn-banner pointer-auto" style="border-width:4px;">
        <strong style="color:${isMyTurn ? 'var(--chalk-yellow)' : '#fff'};font-size:15px;">
          ${
            hud.phase === 'game_over'
              ? '🏁 比賽結束'
              : isMyTurn
                ? '👉 輪到你了！'
                : hud.phase === 'simulating' || hud.phase === 'flicking'
                  ? `💥 ${activePlayer?.name ?? ''} 彈出中`
                  : `⏳ ${activePlayer?.name ?? ''} 思考中`
          }
        </strong>
      </div>

      <div class="hud-players">
        ${hud.players
          .map(
            (p) => `
          <div class="hud-player-pill ${p.id === hud.activePlayerId ? 'active' : ''} ${p.eliminated ? 'eliminated' : ''}">
            <span class="color-dot" style="background:${p.color};"></span>
            <span>${p.name}</span>
          </div>
        `
          )
          .join('')}
      </div>
    </div>

    ${
      hud.aimPreview
        ? `
      <div class="notebook-card hud-aim-meter" style="min-width:220px;">
        <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700;">
          <span>力道 ${hud.aimPreview.powerPct}%</span>
          <span>${accWord}</span>
        </div>
        <div class="power-bar-track">
          <div class="power-bar-fill" style="width:${hud.aimPreview.powerPct}%;background:${powerColor};"></div>
        </div>
      </div>
    `
        : ''
    }

    ${
      hud.phase !== 'game_over' && isMyTurn && !hud.aimPreview
        ? `
      <div class="hud-bottom-tip">
        👆 按住文具往後拉彈出｜拖曳空白處可移動視角
      </div>
    `
        : ''
    }

    <div class="hud-controls-br pointer-auto">
      <button class="btn btn-paper btn-sm" id="hud-reset-btn">🎯 回正</button>
      <button class="btn btn-paper btn-sm" id="hud-cam-btn">
        ${hud.cameraMode === 'topdown' ? '🎥 斜視' : '🗺️ 俯視'}
      </button>
      <button class="btn btn-paper btn-sm" id="hud-mute-btn">
        ${soundFX.muted ? '🔇' : '🔊'}
      </button>
      ${
        hud.mode === 'host'
          ? '<button class="btn btn-paper btn-sm" id="hud-room-btn">🏠 回房間</button>'
          : ''
      }
      <button class="btn btn-danger btn-sm" id="hud-exit-btn">
        ${hud.mode === 'solo' ? '離開' : '斷線'}
      </button>
    </div>

    ${
      hud.phase === 'game_over'
        ? `
      <div class="overlay-center pointer-auto">
        <div class="blackboard-card gameover-card">
          <div style="font-size:40px;">🏆</div>
          <h2 style="margin:0;color:var(--chalk-yellow);font-size:26px;">
            ${hud.winnerId === hud.localPlayerId ? '你贏了！' : '比賽結束'}
          </h2>
          <p style="margin:0;font-size:16px;">獲勝：<strong>${hud.winnerName}</strong></p>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:6px;">
            ${
              hud.mode !== 'guest'
                ? '<button class="btn btn-primary" id="go-rematch">🔄 再玩一場</button>'
                : '<span style="font-size:13px;opacity:0.85;">等待房主開下一局或回房間...</span>'
            }
            ${
              hud.mode === 'host'
                ? '<button class="btn btn-green" id="go-return-room">🏠 回房間換文具/關卡</button>'
                : ''
            }
            <button class="btn btn-ghost" id="go-lobby">
              ${hud.mode === 'solo' ? '回首頁' : '斷線回首頁'}
            </button>
          </div>
        </div>
      </div>
    `
        : ''
    }
  `;

  container
    .querySelector('#hud-reset-btn')
    ?.addEventListener('click', callbacks.onResetView);
  container
    .querySelector('#hud-cam-btn')
    ?.addEventListener('click', callbacks.onToggleTopDown);

  container.querySelector('#hud-mute-btn')?.addEventListener('click', () => {
    soundFX.muted = !soundFX.muted;
    renderHudView(container, hud, callbacks);
  });

  container
    .querySelector('#hud-room-btn')
    ?.addEventListener('click', callbacks.onReturnToRoom);
  container
    .querySelector('#hud-exit-btn')
    ?.addEventListener('click', callbacks.onExitToLobby);
  container
    .querySelector('#go-rematch')
    ?.addEventListener('click', callbacks.onRematch);
  container
    .querySelector('#go-return-room')
    ?.addEventListener('click', callbacks.onReturnToRoom);
  container
    .querySelector('#go-lobby')
    ?.addEventListener('click', callbacks.onExitToLobby);
}
