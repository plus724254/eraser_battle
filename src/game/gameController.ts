import * as THREE from 'three';
import {
  computeAccuracyBreakdown,
  computeEdgeFactor,
  samplePowerJitter,
  sampleTriangularAngleOffsetRad,
} from '../core/accuracy';
import { ARENA_CATALOG, type ArenaId } from '../core/arenaCatalog';
import { assembleBlueprint } from '../core/assembly';
import { DeskPhysicsWorld, getSpawnLayout } from '../core/physicsWorld';
import { PLAYER_COLORS } from '../core/stationeryCatalog';
import { PRESET_BLUEPRINTS } from '../core/storage';
import type {
  AssembledMetrics,
  BodySnapshot,
  CameraMode,
  CollisionInfo,
  FlickCommand,
  GamePhase,
  ObstacleSnapshot,
  PlayerInfo,
  StationeryBlueprint,
} from '../core/types';
import type { P2PManager } from '../net/p2pManager';
import type { NetMessage } from '../net/protocol';
import { AimVisuals } from '../scene/aimVisuals';
import { createObstacleMesh } from '../scene/deskMesh';
import { HandFlickAnimator } from '../scene/handFlickMesh';
import { SceneManager } from '../scene/sceneManager';
import {
  buildStationeryAssemblyMesh,
  type BuiltStationeryGroup,
} from '../scene/stationeryMesh';
import { computeAIFlick } from './aiPlayer';
import { soundFX } from './audio';
import { InputController, type ActiveAimState } from './inputController';

export interface HudSnapshot {
  mode: 'solo' | 'host' | 'guest';
  phase: GamePhase;
  players: PlayerInfo[];
  activePlayerId: string;
  localPlayerId: string;
  turnNumber: number;
  cameraMode: CameraMode;
  aimPreview: {
    partName: string;
    powerPct: number;
    spreadDeg: number;
    stabilityScore: number;
  } | null;
  winnerId: string | null;
  winnerName: string;
}

const PART_NAMES: Record<string, string> = {
  eraser: '藍白橡皮擦',
  pencil_case: '鐵製鉛筆盒',
  lead_box: '自動筆芯盒',
  ruler: '15cm 木頭直尺',
  correction_tape: '立可帶',
};

export class GameController {
  public readonly sceneManager: SceneManager;
  private readonly physics = new DeskPhysicsWorld();
  private readonly handAnimator = new HandFlickAnimator();
  private readonly aimVisuals = new AimVisuals();
  private readonly inputController: InputController;

  private readonly pieceMeshes = new Map<
    string,
    { built: BuiltStationeryGroup; metrics: AssembledMetrics }
  >();
  private readonly obstacleMeshes = new Map<string, THREE.Group>();

  private arenaId: ArenaId = 'classic_desk';
  private mode: 'solo' | 'host' | 'guest' = 'solo';
  private p2p: P2PManager | null = null;
  private players: PlayerInfo[] = [];
  private localPlayerId = 'local';
  private activePlayerId = '';
  private turnOrder: string[] = [];
  private turnNumber = 1;
  private phase: GamePhase = 'idle';
  private winnerId: string | null = null;
  private winnerName = '';

  private currentAimHud: HudSnapshot['aimPreview'] = null;
  private aiThinkTimer = 0;
  private snapshotFrameCounter = 0;
  private simSafetyTimer = 0;
  private animFrameId = 0;
  private lastTimestamp = 0;

  // Guest 端插值目標
  private guestTargets = new Map<
    string,
    { pos: THREE.Vector3; quat: THREE.Quaternion; eliminated: boolean }
  >();
  private guestObstacleTargets = new Map<
    string,
    { pos: THREE.Vector3; quat: THREE.Quaternion }
  >();

  public onHudChange?: (hud: HudSnapshot) => void;

  constructor(canvasContainer: HTMLElement) {
    this.sceneManager = new SceneManager(canvasContainer);
    this.sceneManager.scene.add(this.handAnimator.root);
    this.sceneManager.scene.add(this.aimVisuals.root);

    this.physics.onCollision = (info) => {
      this.handleCollisionFx(info);
      if (this.mode === 'host' && this.p2p) {
        this.p2p.broadcast({ type: 'collision_fx', info });
      }
    };

    this.physics.onEliminated = (playerId) => {
      soundFX.playEliminated();
      this.players = this.players.map((p) =>
        p.id === playerId ? { ...p, eliminated: true } : p
      );
      this.emitHud();
    };

    this.inputController = new InputController(
      this.sceneManager.renderer.domElement,
      this.sceneManager.camera,
      {
        getControllablePiece: () => {
          if (this.phase !== 'aiming') return null;
          if (this.activePlayerId !== this.localPlayerId) return null;
          const entry = this.pieceMeshes.get(this.localPlayerId);
          if (!entry) return null;
          return {
            playerId: this.localPlayerId,
            meshGroup: entry.built.root,
            metrics: entry.metrics,
          };
        },
        onAimUpdate: (aim) => this.handleLocalAimUpdate(aim),
        onCommitFlick: (aim) => this.handleLocalCommitFlick(aim),
        onOrbitDesk: (deltaYaw) => {
          this.sceneManager.rotateOverviewOrbit(deltaYaw);
        },
        onPanDesk: (dx, dy) => {
          this.sceneManager.panCameraByScreenDelta(dx, dy);
        },
      }
    );

    this.lastTimestamp = performance.now();
    this.loop(this.lastTimestamp);
  }

  public setPreviewArena(arenaId: ArenaId): void {
    this.arenaId = arenaId;
    this.sceneManager.setArena(arenaId);
  }

  public startSoloMatch(
    playerName: string,
    playerBlueprint: StationeryBlueprint,
    aiCount = 1,
    arenaId: ArenaId = this.arenaId
  ): void {
    this.arenaId = arenaId;
    this.mode = 'solo';
    this.p2p = null;
    this.localPlayerId = 'player-1';

    const list: PlayerInfo[] = [
      {
        id: 'player-1',
        name: playerName,
        color: PLAYER_COLORS[0],
        blueprint: playerBlueprint,
        isAI: false,
        isHost: true,
        ready: true,
        eliminated: false,
      },
    ];

    const aiNames = ['阿傑（班長）', '小美（學霸）', '胖虎（體育股長）'];
    for (let i = 0; i < Math.max(1, Math.min(3, aiCount)); i++) {
      const bp =
        PRESET_BLUEPRINTS[(i + 1) % PRESET_BLUEPRINTS.length];
      list.push({
        id: `ai-${i + 1}`,
        name: aiNames[i],
        color: PLAYER_COLORS[i + 1],
        blueprint: bp,
        isAI: true,
        isHost: false,
        ready: true,
        eliminated: false,
      });
    }

    this.setupMatchWorld(list, list.map((p) => p.id), list[0].id, true);
  }

  public startHostMatch(p2p: P2PManager, arenaId: ArenaId = this.arenaId): void {
    this.arenaId = arenaId;
    this.mode = 'host';
    this.p2p = p2p;
    this.localPlayerId = p2p.localPlayerId;
    p2p.started = true;

    const list = p2p.players.map((p) => ({ ...p, eliminated: false }));
    const turnOrder = list.map((p) => p.id);
    this.setupMatchWorld(list, turnOrder, turnOrder[0], true);

    p2p.broadcast({
      type: 'start_game',
      arenaId: this.arenaId,
      players: list,
      turnOrder,
      activePlayerId: turnOrder[0],
      initialSnapshots: this.physics.getSnapshots(),
      initialObstacles: this.physics.getObstacleSnapshots(),
    });
  }

  public attachGuestSession(p2p: P2PManager): void {
    this.mode = 'guest';
    this.p2p = p2p;
    this.localPlayerId = p2p.localPlayerId;
  }

  public handleNetworkMessage(fromPlayerId: string, msg: NetMessage): void {
    if (this.mode === 'host' && msg.type === 'guest_flick_request') {
      if (this.phase !== 'aiming' || this.activePlayerId !== fromPlayerId) {
        return;
      }
      const piece = this.physics.getPiece(fromPlayerId);
      if (!piece || piece.eliminated) return;
      const rp = piece.metrics.resolvedParts[msg.hitPartIndex] ?? piece.metrics.resolvedParts[0];
      const edgeFactor = computeEdgeFactor(
        msg.localPoint,
        rp.comOffset,
        rp.spec.size,
        rp.part.rotationY
      );
      const acc = computeAccuracyBreakdown(rp.spec.kind, edgeFactor, msg.power);
      const cmd: FlickCommand = {
        playerId: fromPlayerId,
        hitPartIndex: msg.hitPartIndex,
        localPoint: msg.localPoint,
        direction: msg.direction,
        power: msg.power,
        actualAngleOffsetRad: sampleTriangularAngleOffsetRad(acc.spreadRad),
        powerJitter: samplePowerJitter(acc.spreadDeg),
      };
      this.executeFlickAuthoritative(cmd);
      return;
    }

    if (this.mode === 'guest') {
      if (msg.type === 'start_game') {
        this.arenaId = msg.arenaId;
        this.setupMatchWorld(
          msg.players,
          msg.turnOrder,
          msg.activePlayerId,
          false
        );
        this.applyGuestSnapshots(msg.initialSnapshots, msg.initialObstacles, true);
      } else if (msg.type === 'play_flick_anim') {
        this.playFlickVisualOnly(msg.command);
      } else if (msg.type === 'physics_snapshot') {
        this.applyGuestSnapshots(msg.snapshots, msg.obstacles, false);
      } else if (msg.type === 'collision_fx') {
        this.handleCollisionFx(msg.info);
      } else if (msg.type === 'turn_change') {
        this.activePlayerId = msg.activePlayerId;
        this.turnNumber = msg.turnNumber;
        this.phase = 'aiming';
        this.inputController.setEnabled(
          this.activePlayerId === this.localPlayerId
        );
        this.sceneManager.setCameraMode('overview');
        this.updateTurnRings();
        this.emitHud();
      } else if (msg.type === 'game_over') {
        this.phase = 'game_over';
        this.winnerId = msg.winnerId;
        this.winnerName = msg.winnerName;
        this.inputController.setEnabled(false);
        soundFX.playVictory();
        this.emitHud();
      }
    }
  }

  private setupMatchWorld(
    players: PlayerInfo[],
    turnOrder: string[],
    activePlayerId: string,
    runPhysics: boolean
  ): void {
    this.clearMeshes();
    this.physics.clearPieces();
    this.physics.setArena(this.arenaId);
    this.sceneManager.setArena(this.arenaId);
    this.guestTargets.clear();
    this.guestObstacleTargets.clear();
    this.handAnimator.hide();
    this.aimVisuals.hideAim();

    // 建立場上可撞擊 3D 教室道具網格
    const arenaSpec = ARENA_CATALOG[this.arenaId];
    for (const obsSpec of arenaSpec.obstacles) {
      const obsMesh = createObstacleMesh(obsSpec);
      obsMesh.position.set(obsSpec.x, obsSpec.size.y * 0.5 + 0.01, obsSpec.z);
      obsMesh.rotation.y = obsSpec.yaw;
      this.sceneManager.scene.add(obsMesh);
      this.obstacleMeshes.set(obsSpec.id, obsMesh);
    }

    this.players = players.map((p) => ({ ...p, eliminated: false }));
    this.turnOrder = turnOrder;
    this.activePlayerId = activePlayerId;
    this.turnNumber = 1;
    this.phase = 'aiming';
    this.winnerId = null;
    this.winnerName = '';
    this.currentAimHud = null;
    this.aiThinkTimer = 0.9;

    const spawns = getSpawnLayout(players.length, this.arenaId);
    players.forEach((p, idx) => {
      const sp = spawns[idx % spawns.length];
      const metrics = assembleBlueprint(p.blueprint);
      const built = buildStationeryAssemblyMesh(metrics, p.id, p.color);
      built.root.position.set(sp.x, metrics.centerOfMass.y + 0.02, sp.z);
      built.root.rotation.y = sp.yaw;
      this.sceneManager.scene.add(built.root);
      this.pieceMeshes.set(p.id, { built, metrics });

      if (runPhysics) {
        this.physics.addPlayerPiece(p.id, p.blueprint, { x: sp.x, z: sp.z }, sp.yaw);
      }
    });

    this.inputController.setEnabled(this.activePlayerId === this.localPlayerId);
    this.sceneManager.setCameraMode('overview');
    this.updateTurnRings();
    this.emitHud();
  }

  private clearMeshes(): void {
    for (const entry of this.pieceMeshes.values()) {
      this.sceneManager.scene.remove(entry.built.root);
    }
    this.pieceMeshes.clear();
    for (const obsMesh of this.obstacleMeshes.values()) {
      this.sceneManager.scene.remove(obsMesh);
    }
    this.obstacleMeshes.clear();
  }

  private updateTurnRings(): void {
    for (const [pid, entry] of this.pieceMeshes.entries()) {
      const p = this.players.find((pl) => pl.id === pid);
      entry.built.turnRing.visible =
        this.phase === 'aiming' && pid === this.activePlayerId && !p?.eliminated;
      entry.built.comMarker.visible =
        this.phase === 'aiming' &&
        pid === this.localPlayerId &&
        pid === this.activePlayerId &&
        this.currentAimHud !== null;
    }
  }

  private handleLocalAimUpdate(aim: ActiveAimState | null): void {
    if (!aim) {
      this.aimVisuals.hideAim();
      this.handAnimator.hide();
      this.currentAimHud = null;
      this.updateTurnRings();
      this.emitHud();
      return;
    }

    this.aimVisuals.updateAim(
      aim.worldHitPoint,
      aim.worldComPoint,
      aim.direction.x,
      aim.direction.z,
      aim.power,
      aim.accuracy.spreadRad,
      aim.accuracy.spreadDeg
    );
    this.handAnimator.setCharging(
      aim.worldHitPoint,
      aim.direction.x,
      aim.direction.z,
      aim.power
    );
    // 拉弓期間保持課桌鏡頭完全穩定不亂轉，避免拖曳座標飄移！

    this.currentAimHud = {
      partName: PART_NAMES[aim.hitPartKind] ?? aim.hitPartKind,
      powerPct: Math.round(aim.power * 100),
      spreadDeg: Number(aim.accuracy.spreadDeg.toFixed(1)),
      stabilityScore: aim.accuracy.stabilityScore,
    };
    this.updateTurnRings();
    this.emitHud();
  }

  private handleLocalCommitFlick(aim: ActiveAimState): void {
    soundFX.unlock();
    this.aimVisuals.hideAim();
    this.currentAimHud = null;
    this.inputController.setEnabled(false);

    if (this.mode === 'guest' && this.p2p) {
      this.phase = 'flicking';
      this.p2p.sendToHost({
        type: 'guest_flick_request',
        hitPartIndex: aim.hitPartIndex,
        localPoint: aim.localPoint,
        direction: aim.direction,
        power: aim.power,
      });
      this.emitHud();
      return;
    }

    const cmd: FlickCommand = {
      playerId: aim.playerId,
      hitPartIndex: aim.hitPartIndex,
      localPoint: aim.localPoint,
      direction: aim.direction,
      power: aim.power,
      actualAngleOffsetRad: sampleTriangularAngleOffsetRad(
        aim.accuracy.spreadRad
      ),
      powerJitter: samplePowerJitter(aim.accuracy.spreadDeg),
    };
    this.executeFlickAuthoritative(cmd);
  }

  private executeFlickAuthoritative(cmd: FlickCommand): void {
    this.phase = 'flicking';
    this.inputController.setEnabled(false);
    this.updateTurnRings();
    this.emitHud();

    if (this.mode === 'host' && this.p2p) {
      this.p2p.broadcast({ type: 'play_flick_anim', command: cmd });
    }

    const entry = this.pieceMeshes.get(cmd.playerId);
    const worldHit = entry
      ? entry.built.root.localToWorld(
          new THREE.Vector3(cmd.localPoint.x, cmd.localPoint.y, cmd.localPoint.z)
        )
      : new THREE.Vector3();

    const finalAngle =
      Math.atan2(cmd.direction.z, cmd.direction.x) + cmd.actualAngleOffsetRad;
    const fx = Math.cos(finalAngle);
    const fz = Math.sin(finalAngle);

    this.handAnimator.triggerFlick(worldHit, fx, fz, cmd.power, () => {
      soundFX.playFlickSnap(cmd.power);
      this.aimVisuals.spawnImpactWave(worldHit, 0xffe082, 0.9 + cmd.power * 0.7);
      this.physics.applyFlick(cmd);
      this.phase = 'simulating';
      this.simSafetyTimer = 0;
      this.sceneManager.setFollowCamera(worldHit);
      this.emitHud();
    });
  }

  private playFlickVisualOnly(cmd: FlickCommand): void {
    this.phase = 'flicking';
    this.aimVisuals.hideAim();
    this.updateTurnRings();

    const entry = this.pieceMeshes.get(cmd.playerId);
    const worldHit = entry
      ? entry.built.root.localToWorld(
          new THREE.Vector3(cmd.localPoint.x, cmd.localPoint.y, cmd.localPoint.z)
        )
      : new THREE.Vector3();

    const finalAngle =
      Math.atan2(cmd.direction.z, cmd.direction.x) + cmd.actualAngleOffsetRad;
    this.handAnimator.triggerFlick(
      worldHit,
      Math.cos(finalAngle),
      Math.sin(finalAngle),
      cmd.power,
      () => {
        soundFX.playFlickSnap(cmd.power);
        this.aimVisuals.spawnImpactWave(
          worldHit,
          0xffe082,
          0.9 + cmd.power * 0.7
        );
        this.phase = 'simulating';
        this.sceneManager.setFollowCamera(worldHit);
        this.emitHud();
      }
    );
  }

  private handleCollisionFx(info: CollisionInfo): void {
    soundFX.playCollision(info.materialA, info.materialB, info.impactSpeed);
    if (info.impactSpeed > 2.2) {
      this.aimVisuals.spawnImpactWave(
        new THREE.Vector3(
          info.worldPoint.x,
          info.worldPoint.y,
          info.worldPoint.z
        ),
        info.materialA === 'metal' || info.materialB === 'metal'
          ? 0xffffff
          : 0xffb74d,
        Math.min(1.5, info.impactSpeed * 0.14)
      );
    }
  }

  private applyGuestSnapshots(
    snapshots: BodySnapshot[],
    obstacles: ObstacleSnapshot[] | undefined,
    immediate: boolean
  ): void {
    for (const s of snapshots) {
      const pos = new THREE.Vector3(...s.position);
      const quat = new THREE.Quaternion(...s.quaternion);
      this.guestTargets.set(s.playerId, {
        pos,
        quat,
        eliminated: s.eliminated,
      });

      const entry = this.pieceMeshes.get(s.playerId);
      if (entry && immediate) {
        entry.built.root.position.copy(pos);
        entry.built.root.quaternion.copy(quat);
      }

      if (s.eliminated) {
        const p = this.players.find((pl) => pl.id === s.playerId);
        if (p && !p.eliminated) {
          p.eliminated = true;
          soundFX.playEliminated();
          this.emitHud();
        }
      }
    }

    if (obstacles) {
      for (const o of obstacles) {
        const pos = new THREE.Vector3(...o.position);
        const quat = new THREE.Quaternion(...o.quaternion);
        this.guestObstacleTargets.set(o.id, { pos, quat });
        const mesh = this.obstacleMeshes.get(o.id);
        if (mesh && immediate) {
          mesh.position.copy(pos);
          mesh.quaternion.copy(quat);
        }
      }
    }
  }

  private advanceTurnAuthoritative(): void {
    const alive = this.players.filter((p) => !p.eliminated);
    if (alive.length <= 1) {
      this.phase = 'game_over';
      this.winnerId = alive[0]?.id ?? null;
      this.winnerName = alive[0]?.name ?? '平手（全數落桌！）';
      this.inputController.setEnabled(false);
      soundFX.playVictory();
      if (this.mode === 'host' && this.p2p) {
        this.p2p.broadcast({
          type: 'game_over',
          winnerId: this.winnerId,
          winnerName: this.winnerName,
        });
      }
      this.emitHud();
      return;
    }

    const curIdx = this.turnOrder.indexOf(this.activePlayerId);
    for (let step = 1; step <= this.turnOrder.length; step++) {
      const nextId = this.turnOrder[(curIdx + step) % this.turnOrder.length];
      const nextPlayer = this.players.find((p) => p.id === nextId);
      if (nextPlayer && !nextPlayer.eliminated) {
        this.activePlayerId = nextId;
        break;
      }
    }

    this.turnNumber += 1;
    this.phase = 'aiming';
    this.aiThinkTimer = 0.85;
    this.sceneManager.setCameraMode('overview');
    this.inputController.setEnabled(this.activePlayerId === this.localPlayerId);
    this.updateTurnRings();

    if (this.mode === 'host' && this.p2p) {
      this.p2p.broadcast({
        type: 'turn_change',
        activePlayerId: this.activePlayerId,
        turnNumber: this.turnNumber,
      });
    }
    this.emitHud();
  }

  public toggleTopDownCamera(): void {
    const next: CameraMode =
      this.sceneManager.getCameraMode() === 'topdown' ? 'overview' : 'topdown';
    this.sceneManager.setCameraMode(next);
    this.emitHud();
  }

  public resetCameraView(): void {
    this.sceneManager.resetView();
    this.emitHud();
  }

  public stopMatch(): void {
    this.phase = 'idle';
    this.inputController.setEnabled(false);
    this.handAnimator.hide();
    this.aimVisuals.hideAim();
    this.clearMeshes();
    this.physics.clearPieces();
    this.sceneManager.setCameraMode('overview');
  }

  private emitHud(): void {
    this.onHudChange?.({
      mode: this.mode,
      phase: this.phase,
      players: this.players.map((p) => ({ ...p })),
      activePlayerId: this.activePlayerId,
      localPlayerId: this.localPlayerId,
      turnNumber: this.turnNumber,
      cameraMode: this.sceneManager.getCameraMode(),
      aimPreview: this.currentAimHud,
      winnerId: this.winnerId,
      winnerName: this.winnerName,
    });
  }

  private loop = (now: number): void => {
    this.animFrameId = window.requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
    this.lastTimestamp = now;

    // 單機 AI 思考與出招
    if (this.mode === 'solo' && this.phase === 'aiming') {
      const active = this.players.find((p) => p.id === this.activePlayerId);
      if (active && active.isAI && !active.eliminated) {
        this.aiThinkTimer -= dt;
        if (this.aiThinkTimer <= 0) {
          const cmd = computeAIFlick(this.physics, active.id);
          if (cmd) {
            this.executeFlickAuthoritative(cmd);
          } else {
            this.advanceTurnAuthoritative();
          }
        }
      }
    }

    // 權威端物理步進與同步
    if (this.mode !== 'guest' && this.phase !== 'idle') {
      this.physics.step(dt);

      let focusPoint: THREE.Vector3 | null = null;
      let maxSpeed = 0;
      for (const p of this.physics.getAllPieces()) {
        const entry = this.pieceMeshes.get(p.playerId);
        if (!entry) continue;
        entry.built.root.position.set(
          p.body.position.x,
          p.body.position.y,
          p.body.position.z
        );
        entry.built.root.quaternion.set(
          p.body.quaternion.x,
          p.body.quaternion.y,
          p.body.quaternion.z,
          p.body.quaternion.w
        );
        const sp = p.body.velocity.length();
        if (!p.eliminated && sp > maxSpeed) {
          maxSpeed = sp;
          focusPoint = entry.built.root.position;
        }
      }

      for (const obs of this.physics.getAllObstacles()) {
        const mesh = this.obstacleMeshes.get(obs.spec.id);
        if (!mesh) continue;
        mesh.position.set(
          obs.body.position.x,
          obs.body.position.y,
          obs.body.position.z
        );
        mesh.quaternion.set(
          obs.body.quaternion.x,
          obs.body.quaternion.y,
          obs.body.quaternion.z,
          obs.body.quaternion.w
        );
      }

      if (this.phase === 'simulating') {
        this.simSafetyTimer += dt;
        if (focusPoint && maxSpeed > 0.35) {
          this.sceneManager.setFollowCamera(focusPoint);
        }

        if (this.mode === 'host' && this.p2p) {
          this.snapshotFrameCounter++;
          if (this.snapshotFrameCounter % 2 === 0) {
            this.p2p.broadcast({
              type: 'physics_snapshot',
              snapshots: this.physics.getSnapshots(),
              obstacles: this.physics.getObstacleSnapshots(),
            });
          }
        }

        if (this.physics.isSettled() || this.simSafetyTimer > 8.5) {
          if (this.mode === 'host' && this.p2p) {
            this.p2p.broadcast({
              type: 'physics_snapshot',
              snapshots: this.physics.getSnapshots(),
              obstacles: this.physics.getObstacleSnapshots(),
            });
          }
          this.advanceTurnAuthoritative();
        }
      }
    } else if (this.mode === 'guest') {
      // Guest 端平滑插值 3D 剛體與障礙物姿態
      const alpha = 1 - Math.exp(-dt * 20);
      for (const [pid, target] of this.guestTargets.entries()) {
        const entry = this.pieceMeshes.get(pid);
        if (!entry) continue;
        entry.built.root.position.lerp(target.pos, alpha);
        entry.built.root.quaternion.slerp(target.quat, alpha);
      }
      for (const [oid, target] of this.guestObstacleTargets.entries()) {
        const mesh = this.obstacleMeshes.get(oid);
        if (!mesh) continue;
        mesh.position.lerp(target.pos, alpha);
        mesh.quaternion.slerp(target.quat, alpha);
      }
    }

    // 回合光環脈動動畫
    const pulse = 1 + Math.sin(now * 0.005) * 0.08;
    for (const entry of this.pieceMeshes.values()) {
      if (entry.built.turnRing.visible) {
        entry.built.turnRing.scale.set(pulse, pulse, 1);
      }
    }

    this.handAnimator.update(dt, now * 0.001);
    this.aimVisuals.update(dt);
    this.sceneManager.update(dt);
    this.sceneManager.render();
  };

  public dispose(): void {
    window.cancelAnimationFrame(this.animFrameId);
    this.inputController.dispose();
    this.sceneManager.dispose();
  }
}
