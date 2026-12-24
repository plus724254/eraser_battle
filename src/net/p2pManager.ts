import Peer, { type DataConnection } from 'peerjs';
import type { ArenaId } from '../core/arenaCatalog';
import { PLAYER_COLORS } from '../core/stationeryCatalog';
import type { PlayerInfo, StationeryBlueprint } from '../core/types';
import type { NetMessage } from './protocol';

const PEER_PREFIX = 'desk-battle-3d-';
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return out;
}

export interface P2PEvents {
  onRoomState?: (state: {
    roomCode: string;
    maxPlayers: number;
    arenaId: ArenaId;
    players: PlayerInfo[];
    started: boolean;
  }) => void;
  onMessage?: (fromPlayerId: string, msg: NetMessage) => void;
  onError?: (message: string) => void;
  onDisconnected?: () => void;
}

export class P2PManager {
  private peer: Peer | null = null;
  private hostConn: DataConnection | null = null;
  private guestConns = new Map<string, DataConnection>();

  public isHost = false;
  public roomCode = '';
  public maxPlayers = 4;
  public arenaId: ArenaId = 'classic_desk';
  public localPlayerId = '';
  public players: PlayerInfo[] = [];
  public started = false;
  public events: P2PEvents = {};

  public createRoom(
    playerName: string,
    blueprint: StationeryBlueprint,
    maxPlayers = 4,
    arenaId: ArenaId = 'classic_desk'
  ): Promise<string> {
    this.destroy();
    this.isHost = true;
    this.maxPlayers = Math.max(2, Math.min(4, maxPlayers));
    this.arenaId = arenaId;
    this.roomCode = generateRoomCode();
    this.started = false;
    const peerId = `${PEER_PREFIX}${this.roomCode}`;

    return new Promise((resolve, reject) => {
      const peer = new Peer(peerId, { debug: 0 });
      this.peer = peer;

      const timeout = window.setTimeout(() => {
        reject(new Error('建立房間連線逾時，請檢查網路或重試'));
      }, 12000);

      peer.on('open', (id) => {
        window.clearTimeout(timeout);
        this.localPlayerId = id;
        this.players = [
          {
            id,
            name: playerName,
            color: PLAYER_COLORS[0],
            blueprint,
            isAI: false,
            isHost: true,
            ready: true,
            eliminated: false,
          },
        ];
        this.emitRoomState();
        resolve(this.roomCode);
      });

      peer.on('connection', (conn) => {
        this.handleIncomingGuest(conn);
      });

      peer.on('error', (err) => {
        window.clearTimeout(timeout);
        const msg = `連線失敗 (${err.type})，請稍後重試`;
        this.events.onError?.(msg);
        reject(new Error(msg));
      });
    });
  }

  public joinRoom(
    rawRoomCode: string,
    playerName: string,
    blueprint: StationeryBlueprint
  ): Promise<void> {
    this.destroy();
    this.isHost = false;
    this.roomCode = rawRoomCode.trim().toUpperCase();
    this.started = false;
    const hostPeerId = `${PEER_PREFIX}${this.roomCode}`;

    return new Promise((resolve, reject) => {
      const peer = new Peer({ debug: 0 });
      this.peer = peer;

      const timeout = window.setTimeout(() => {
        reject(new Error('找不到房間或連線逾時，請確認房號是否正確'));
      }, 12000);

      peer.on('open', (id) => {
        this.localPlayerId = id;
        const conn = peer.connect(hostPeerId, { reliable: true });
        this.hostConn = conn;

        conn.on('open', () => {
          window.clearTimeout(timeout);
          this.sendToHost({
            type: 'join_hello',
            playerName,
            blueprint,
          });
          resolve();
        });

        conn.on('data', (raw) => {
          const msg = raw as NetMessage;
          if (msg.type === 'room_state') {
            this.roomCode = msg.roomCode;
            this.maxPlayers = msg.maxPlayers;
            this.arenaId = msg.arenaId;
            this.players = msg.players;
            this.started = msg.started;
            this.events.onRoomState?.({
              roomCode: this.roomCode,
              maxPlayers: this.maxPlayers,
              arenaId: this.arenaId,
              players: this.players,
              started: this.started,
            });
          }
          this.events.onMessage?.(hostPeerId, msg);
        });

        conn.on('close', () => {
          this.events.onDisconnected?.();
        });

        conn.on('error', () => {
          window.clearTimeout(timeout);
          reject(new Error('無法連線至房主，可能受防火牆阻擋或房間已關閉'));
        });
      });

      peer.on('error', (err) => {
        window.clearTimeout(timeout);
        const msg =
          err.type === 'peer-unavailable'
            ? `找不到房號 ${this.roomCode}，請確認房主仍在線`
            : `網路連線錯誤 (${err.type})`;
        this.events.onError?.(msg);
        reject(new Error(msg));
      });
    });
  }

  private handleIncomingGuest(conn: DataConnection): void {
    conn.on('data', (raw) => {
      const msg = raw as NetMessage;
      const guestId = conn.peer;

      if (msg.type === 'join_hello') {
        if (this.started || this.players.length >= this.maxPlayers) {
          conn.close();
          return;
        }
        this.guestConns.set(guestId, conn);
        const color =
          PLAYER_COLORS[this.players.length % PLAYER_COLORS.length];
        this.players = [
          ...this.players.filter((p) => p.id !== guestId),
          {
            id: guestId,
            name: msg.playerName,
            color,
            blueprint: msg.blueprint,
            isAI: false,
            isHost: false,
            ready: false,
            eliminated: false,
          },
        ];
        this.broadcastRoomState();
        return;
      }

      if (msg.type === 'update_blueprint') {
        this.players = this.players.map((p) =>
          p.id === guestId ? { ...p, blueprint: msg.blueprint } : p
        );
        this.broadcastRoomState();
        return;
      }

      if (msg.type === 'set_ready') {
        this.players = this.players.map((p) =>
          p.id === guestId ? { ...p, ready: msg.ready } : p
        );
        this.broadcastRoomState();
        return;
      }

      this.events.onMessage?.(guestId, msg);
    });

    conn.on('close', () => {
      const guestId = conn.peer;
      this.guestConns.delete(guestId);
      this.players = this.players.filter((p) => p.id !== guestId);
      this.broadcastRoomState();
    });
  }

  public updateLocalBlueprint(blueprint: StationeryBlueprint): void {
    if (this.isHost) {
      this.players = this.players.map((p) =>
        p.id === this.localPlayerId ? { ...p, blueprint } : p
      );
      this.broadcastRoomState();
    } else {
      this.sendToHost({ type: 'update_blueprint', blueprint });
    }
  }

  public setLocalReady(ready: boolean): void {
    if (this.isHost) {
      this.players = this.players.map((p) =>
        p.id === this.localPlayerId ? { ...p, ready } : p
      );
      this.broadcastRoomState();
    } else {
      this.sendToHost({ type: 'set_ready', ready });
    }
  }

  public broadcast(msg: NetMessage): void {
    if (!this.isHost) return;
    for (const conn of this.guestConns.values()) {
      if (conn.open) conn.send(msg);
    }
  }

  public sendToHost(msg: NetMessage): void {
    if (this.hostConn && this.hostConn.open) {
      this.hostConn.send(msg);
    }
  }

  public setArena(arenaId: ArenaId): void {
    if (!this.isHost) return;
    this.arenaId = arenaId;
    this.broadcastRoomState();
  }

  public returnAllToRoom(): void {
    if (!this.isHost) return;
    this.started = false;
    this.players = this.players.map((p) => ({
      ...p,
      eliminated: false,
      ready: p.isHost ? true : false,
    }));
    this.broadcast({ type: 'return_to_room' });
    this.broadcastRoomState();
  }

  public broadcastRoomState(): void {
    const msg: NetMessage = {
      type: 'room_state',
      roomCode: this.roomCode,
      maxPlayers: this.maxPlayers,
      arenaId: this.arenaId,
      players: this.players,
      started: this.started,
    };
    this.broadcast(msg);
    this.emitRoomState();
  }

  private emitRoomState(): void {
    this.events.onRoomState?.({
      roomCode: this.roomCode,
      maxPlayers: this.maxPlayers,
      arenaId: this.arenaId,
      players: this.players,
      started: this.started,
    });
  }

  public getInviteUrl(): string {
    const url = new URL(window.location.href);
    url.searchParams.set('room', this.roomCode);
    return url.toString();
  }

  public destroy(): void {
    for (const c of this.guestConns.values()) c.close();
    this.guestConns.clear();
    this.hostConn?.close();
    this.hostConn = null;
    this.peer?.destroy();
    this.peer = null;
    this.players = [];
    this.roomCode = '';
    this.started = false;
  }
}
