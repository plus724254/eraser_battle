import './styles.css';
import type { ArenaId } from './core/arenaCatalog';
import {
  getActiveBlueprint,
  loadPlayerName,
  savePlayerName,
  setActiveBlueprintId,
} from './core/storage';
import type { StationeryBlueprint } from './core/types';
import { GameController, type HudSnapshot } from './game/gameController';
import { soundFX } from './game/audio';
import { P2PManager } from './net/p2pManager';
import { renderHudView } from './ui/hudView';
import { renderLobbyView, renderRoomWaitView } from './ui/lobbyView';
import { WorkshopView } from './ui/workshopView';

type Screen = 'lobby' | 'room' | 'workshop' | 'match';

class DeskBattleApp {
  private readonly uiRoot: HTMLElement;
  private readonly game: GameController;
  private readonly p2p = new P2PManager();

  private screen: Screen = 'lobby';
  private returnScreenFromWorkshop: Screen = 'lobby';
  private workshopView: WorkshopView | null = null;

  private playerName = loadPlayerName();
  private activeBlueprint: StationeryBlueprint = getActiveBlueprint();
  private selectedArenaId: ArenaId = 'classic_desk';
  private prefillRoomCode = '';
  private busyMessage: string | null = null;
  private errorMessage: string | null = null;
  private copiedHint = false;
  private lastSoloAiCount = 1;
  private lastHud: HudSnapshot | null = null;

  constructor() {
    const canvasContainer = document.getElementById('canvas-container')!;
    this.uiRoot = document.getElementById('ui-root')!;
    this.game = new GameController(canvasContainer);

    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) {
      this.prefillRoomCode = roomParam.trim().toUpperCase();
    }

    this.game.onHudChange = (hud) => {
      this.lastHud = hud;
      if (this.screen === 'match') {
        this.renderCurrentScreen();
      }
    };

    this.p2p.events = {
      onRoomState: (state) => {
        this.selectedArenaId = state.arenaId;
        this.game.setPreviewArena(state.arenaId);
        if (this.screen === 'room') {
          this.renderCurrentScreen();
        }
      },
      onMessage: (fromId, msg) => {
        if (msg.type === 'start_game' && !this.p2p.isHost) {
          this.screen = 'match';
          this.game.attachGuestSession(this.p2p);
        } else if (msg.type === 'return_to_room' && !this.p2p.isHost) {
          this.game.stopMatch();
          this.screen = 'room';
          this.renderCurrentScreen();
          return;
        }
        this.game.handleNetworkMessage(fromId, msg);
      },
      onError: (msg) => {
        this.busyMessage = null;
        this.errorMessage = msg;
        if (this.screen !== 'match') {
          this.renderCurrentScreen();
        }
      },
      onDisconnected: () => {
        this.game.stopMatch();
        this.p2p.destroy();
        this.screen = 'lobby';
        this.errorMessage = '與房主連線中斷，已返回大廳';
        this.renderCurrentScreen();
      },
    };

    this.renderCurrentScreen();
  }

  private renderCurrentScreen(): void {
    this.workshopView?.dispose();
    this.workshopView = null;

    if (this.screen === 'lobby') {
      renderLobbyView(
        this.uiRoot,
        {
          playerName: this.playerName,
          activeBlueprint: this.activeBlueprint,
          selectedArenaId: this.selectedArenaId,
          prefillRoomCode: this.prefillRoomCode,
          showOnlinePanel: false,
          busyMessage: this.busyMessage,
          errorMessage: this.errorMessage,
        },
        {
          onNameChange: (name) => {
            this.playerName = name;
            savePlayerName(name);
          },
          onSelectBlueprint: (bp) => {
            this.activeBlueprint = bp;
            setActiveBlueprintId(bp.id);
            this.renderCurrentScreen();
          },
          onSelectArena: (arenaId) => {
            this.selectedArenaId = arenaId;
            this.game.setPreviewArena(arenaId);
            this.renderCurrentScreen();
          },
          onOpenWorkshop: () => {
            this.returnScreenFromWorkshop = 'lobby';
            this.screen = 'workshop';
            this.renderCurrentScreen();
          },
          onStartSolo: (aiCount) => {
            soundFX.unlock();
            this.errorMessage = null;
            this.lastSoloAiCount = aiCount;
            this.screen = 'match';
            this.game.startSoloMatch(
              this.playerName || '三年二班小明',
              this.activeBlueprint,
              aiCount,
              this.selectedArenaId
            );
          },
          onCreateRoom: async (maxPlayers) => {
            soundFX.unlock();
            this.errorMessage = null;
            this.busyMessage = '正在透過 PeerJS 建立 P2P 房間...';
            this.renderCurrentScreen();
            try {
              await this.p2p.createRoom(
                this.playerName || '三年二班小明',
                this.activeBlueprint,
                maxPlayers,
                this.selectedArenaId
              );
              this.busyMessage = null;
              this.screen = 'room';
              this.renderCurrentScreen();
            } catch (err) {
              this.busyMessage = null;
              this.errorMessage =
                err instanceof Error ? err.message : '建立房間失敗';
              this.renderCurrentScreen();
            }
          },
          onJoinRoom: async (roomCode) => {
            soundFX.unlock();
            this.errorMessage = null;
            this.prefillRoomCode = roomCode;
            this.busyMessage = `正在連線至房間 ${roomCode}...`;
            this.renderCurrentScreen();
            try {
              await this.p2p.joinRoom(
                roomCode,
                this.playerName || '三年二班同學',
                this.activeBlueprint
              );
              this.busyMessage = null;
              this.screen = 'room';
              this.renderCurrentScreen();
            } catch (err) {
              this.busyMessage = null;
              this.errorMessage =
                err instanceof Error ? err.message : '加入房間失敗';
              this.renderCurrentScreen();
            }
          },
        }
      );
      return;
    }

    if (this.screen === 'workshop') {
      this.workshopView = new WorkshopView(
        this.uiRoot,
        this.activeBlueprint,
        {
          onConfirm: (bp) => {
            this.activeBlueprint = bp;
            if (this.returnScreenFromWorkshop === 'room') {
              this.p2p.updateLocalBlueprint(bp);
            }
            this.screen = this.returnScreenFromWorkshop;
            this.renderCurrentScreen();
          },
          onCancel: () => {
            this.screen = this.returnScreenFromWorkshop;
            this.renderCurrentScreen();
          },
        }
      );
      return;
    }

    if (this.screen === 'room') {
      renderRoomWaitView(
        this.uiRoot,
        {
          roomCode: this.p2p.roomCode,
          maxPlayers: this.p2p.maxPlayers,
          arenaId: this.p2p.arenaId,
          activeBlueprint: this.activeBlueprint,
          players: this.p2p.players,
          localPlayerId: this.p2p.localPlayerId,
          isHost: this.p2p.isHost,
          copiedHint: this.copiedHint,
        },
        {
          onSelectBlueprint: (bp) => {
            this.activeBlueprint = bp;
            setActiveBlueprintId(bp.id);
            this.p2p.updateLocalBlueprint(bp);
            this.renderCurrentScreen();
          },
          onSelectArena: (arenaId) => {
            if (!this.p2p.isHost) return;
            this.selectedArenaId = arenaId;
            this.p2p.setArena(arenaId);
            this.game.setPreviewArena(arenaId);
            this.renderCurrentScreen();
          },
          onOpenWorkshop: () => {
            this.returnScreenFromWorkshop = 'room';
            this.screen = 'workshop';
            this.renderCurrentScreen();
          },
          onToggleReady: () => {
            const me = this.p2p.players.find(
              (p) => p.id === this.p2p.localPlayerId
            );
            this.p2p.setLocalReady(!(me?.ready ?? false));
          },
          onStartMatch: () => {
            if (!this.p2p.isHost) return;
            this.screen = 'match';
            this.game.startHostMatch(this.p2p, this.p2p.arenaId);
          },
          onLeaveRoom: () => {
            this.p2p.destroy();
            this.screen = 'lobby';
            this.renderCurrentScreen();
          },
          onCopyInvite: () => {
            const url = this.p2p.getInviteUrl();
            void navigator.clipboard?.writeText(url).catch(() => {});
            this.copiedHint = true;
            this.renderCurrentScreen();
            window.setTimeout(() => {
              this.copiedHint = false;
              if (this.screen === 'room') this.renderCurrentScreen();
            }, 2200);
          },
        }
      );
      return;
    }

    if (this.screen === 'match' && this.lastHud) {
      renderHudView(this.uiRoot, this.lastHud, {
        onToggleTopDown: () => this.game.toggleTopDownCamera(),
        onResetView: () => this.game.resetCameraView(),
        onRematch: () => {
          if (this.lastHud?.mode === 'solo') {
            this.game.startSoloMatch(
              this.playerName || '三年二班小明',
              this.activeBlueprint,
              this.lastSoloAiCount,
              this.selectedArenaId
            );
          } else if (this.lastHud?.mode === 'host') {
            this.game.startHostMatch(this.p2p, this.p2p.arenaId);
          }
        },
        onReturnToRoom: () => {
          if (!this.p2p.isHost) return;
          this.game.stopMatch();
          this.screen = 'room';
          this.p2p.returnAllToRoom();
          this.renderCurrentScreen();
        },
        onOpenWorkshop: () => {
          this.game.stopMatch();
          this.returnScreenFromWorkshop = 'lobby';
          this.screen = 'workshop';
          this.renderCurrentScreen();
        },
        onExitToLobby: () => {
          this.game.stopMatch();
          this.p2p.destroy();
          this.screen = 'lobby';
          this.renderCurrentScreen();
        },
      });
    }
  }
}

new DeskBattleApp();
