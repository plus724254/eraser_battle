import type { ArenaId } from '../core/arenaCatalog';
import type {
  BodySnapshot,
  CollisionInfo,
  FlickCommand,
  ObstacleSnapshot,
  PlayerInfo,
  StationeryBlueprint,
} from '../core/types';

export type NetMessage =
  | {
      type: 'join_hello';
      playerName: string;
      blueprint: StationeryBlueprint;
    }
  | {
      type: 'room_state';
      roomCode: string;
      maxPlayers: number;
      arenaId: ArenaId;
      players: PlayerInfo[];
      started: boolean;
    }
  | {
      type: 'update_blueprint';
      blueprint: StationeryBlueprint;
    }
  | {
      type: 'set_ready';
      ready: boolean;
    }
  | {
      type: 'start_game';
      arenaId: ArenaId;
      players: PlayerInfo[];
      turnOrder: string[];
      activePlayerId: string;
      initialSnapshots: BodySnapshot[];
      initialObstacles: ObstacleSnapshot[];
    }
  | {
      type: 'guest_flick_request';
      hitPartIndex: number;
      localPoint: { x: number; y: number; z: number };
      direction: { x: number; z: number };
      power: number;
    }
  | {
      type: 'play_flick_anim';
      command: FlickCommand;
    }
  | {
      type: 'physics_snapshot';
      snapshots: BodySnapshot[];
      obstacles: ObstacleSnapshot[];
    }
  | {
      type: 'collision_fx';
      info: CollisionInfo;
    }
  | {
      type: 'turn_change';
      activePlayerId: string;
      turnNumber: number;
    }
  | {
      type: 'game_over';
      winnerId: string | null;
      winnerName: string;
    }
  | {
      type: 'return_to_room';
    };
