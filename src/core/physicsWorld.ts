import * as CANNON from 'cannon-es';
import {
  ARENA_CATALOG,
  type ArenaId,
  type ArenaObstacleSpec,
  type ArenaSpec,
} from './arenaCatalog';
import { assembleBlueprint } from './assembly';
import {
  FALL_ELIMINATION_Y,
  MAX_FLICK_IMPULSE,
  MAX_FLICK_SPEED,
  MIN_FLICK_IMPULSE,
} from './stationeryCatalog';
import type {
  AssembledMetrics,
  BodySnapshot,
  CollisionInfo,
  FlickCommand,
  MaterialType,
  ObstacleSnapshot,
  StationeryBlueprint,
} from './types';

export interface PieceRuntime {
  playerId: string;
  body: CANNON.Body;
  metrics: AssembledMetrics;
  eliminated: boolean;
  dominantMaterial: MaterialType;
}

export interface ObstacleRuntime {
  spec: ArenaObstacleSpec;
  body: CANNON.Body;
  fallen: boolean;
}

const FIXED_DT = 1 / 60;
const GRAVITY_Y = -18.0;
const SETTLE_LINEAR_SPEED = 0.09;
const SETTLE_ANGULAR_SPEED = 0.12;
const SETTLE_HOLD_SECONDS = 0.28;

export class DeskPhysicsWorld {
  public readonly world: CANNON.World;
  public deskBody!: CANNON.Body;
  private readonly deskMaterial: CANNON.Material;
  private readonly wallMaterial: CANNON.Material;
  private readonly obstacleMaterial: CANNON.Material;

  private arena: ArenaSpec = ARENA_CATALOG.classic_desk;
  private wallBodies: CANNON.Body[] = [];
  private readonly obstacles = new Map<string, ObstacleRuntime>();
  private readonly pieces = new Map<string, PieceRuntime>();
  private readonly bodyToPlayer = new Map<number, string>();
  private settleTimer = 0;

  public onCollision?: (info: CollisionInfo) => void;
  public onEliminated?: (playerId: string) => void;

  constructor(arenaId: ArenaId = 'classic_desk') {
    this.world = new CANNON.World();
    this.world.gravity.set(0, GRAVITY_Y, 0);
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = false;

    const solver = this.world.solver as CANNON.GSSolver;
    solver.iterations = 14;
    solver.tolerance = 0.001;

    this.deskMaterial = new CANNON.Material('desk');
    this.wallMaterial = new CANNON.Material('wall');
    this.obstacleMaterial = new CANNON.Material('obstacle');

    // 障礙物與桌面無內建多點摩擦，統一由庫倫摩擦控制
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.deskMaterial, this.obstacleMaterial, {
        friction: 0.0,
        restitution: 0.25,
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.wallMaterial, this.obstacleMaterial, {
        friction: 0.1,
        restitution: 0.72,
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.obstacleMaterial, this.obstacleMaterial, {
        friction: 0.25,
        restitution: 0.45,
      })
    );

    this.setArena(arenaId);
  }

  public getArenaSpec(): ArenaSpec {
    return this.arena;
  }

  public setArena(arenaId: ArenaId): void {
    this.arena = ARENA_CATALOG[arenaId];
    if (this.deskBody) {
      this.world.removeBody(this.deskBody);
    }
    for (const w of this.wallBodies) {
      this.world.removeBody(w);
    }
    this.wallBodies = [];

    this.deskBody = new CANNON.Body({
      mass: 0,
      material: this.deskMaterial,
      position: new CANNON.Vec3(0, -this.arena.thickness * 0.5, 0),
    });
    this.deskBody.addShape(
      new CANNON.Box(
        new CANNON.Vec3(
          this.arena.width * 0.5,
          this.arena.thickness * 0.5,
          this.arena.depth * 0.5
        )
      )
    );
    this.world.addBody(this.deskBody);

    // 建立真實 3D 反彈牆壁（例如教室後方置物櫃的靠牆側！）
    for (const wall of this.arena.walls) {
      const wallBody = new CANNON.Body({
        mass: 0,
        material: this.wallMaterial,
        position: new CANNON.Vec3(wall.x, wall.y, wall.z),
      });
      wallBody.addShape(
        new CANNON.Box(
          new CANNON.Vec3(wall.sizeX * 0.5, wall.sizeY * 0.5, wall.sizeZ * 0.5)
        )
      );
      this.world.addBody(wallBody);
      this.wallBodies.push(wallBody);
    }

    this.resetObstacles();
  }

  public clearObstacles(): void {
    for (const obs of this.obstacles.values()) {
      this.world.removeBody(obs.body);
    }
    this.obstacles.clear();
  }

  public resetObstacles(): void {
    this.clearObstacles();

    for (const spec of this.arena.obstacles) {
      const body = new CANNON.Body({
        mass: spec.mass,
        material: this.obstacleMaterial,
        linearDamping: 0.04,
        angularDamping: 0.08,
        position: new CANNON.Vec3(spec.x, spec.size.y * 0.5 + 0.01, spec.z),
      });
      body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), spec.yaw);
      body.addShape(
        new CANNON.Box(
          new CANNON.Vec3(spec.size.x * 0.5, spec.size.y * 0.5, spec.size.z * 0.5)
        )
      );
      this.world.addBody(body);
      this.obstacles.set(spec.id, { spec, body, fallen: false });
    }
  }

  public clearPieces(): void {
    for (const p of this.pieces.values()) {
      this.world.removeBody(p.body);
    }
    this.pieces.clear();
    this.bodyToPlayer.clear();
    this.settleTimer = 0;
  }

  public addPlayerPiece(
    playerId: string,
    blueprint: StationeryBlueprint,
    spawnPos: { x: number; z: number },
    spawnYaw = 0
  ): PieceRuntime {
    const metrics = assembleBlueprint(blueprint);
    const pieceMat = new CANNON.Material(`piece_${playerId}`);

    // 與課桌：摩擦統一由 applyDeskCoulombFriction 精準控制
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.deskMaterial, pieceMat, {
        friction: 0.0,
        restitution: Math.min(0.28, metrics.restitution * 0.35),
        contactEquationStiffness: 1e7,
        contactEquationRelaxation: 3,
      })
    );

    // 與牆壁：依文具彈性反彈，立可帶（0.88）幾乎無損反彈！
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.wallMaterial, pieceMat, {
        friction: 0.06,
        restitution: Math.min(0.95, Math.max(0.74, metrics.restitution * 1.06)),
        contactEquationStiffness: 1e7,
        contactEquationRelaxation: 3,
      })
    );

    // 與可撞擊障礙物：真實物理推動與能量緩衝
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.obstacleMaterial, pieceMat, {
        friction: 0.25,
        restitution: Math.min(0.65, metrics.restitution * 0.75 + 0.15),
        contactEquationStiffness: 1e7,
        contactEquationRelaxation: 3,
      })
    );

    // 與其他玩家文具
    for (const other of this.pieces.values()) {
      if (!other.body.material) continue;
      this.world.addContactMaterial(
        new CANNON.ContactMaterial(pieceMat, other.body.material, {
          friction: Math.min(
            0.55,
            (metrics.baseFriction + other.metrics.baseFriction) * 0.45
          ),
          restitution: Math.max(metrics.restitution, other.metrics.restitution) * 0.85,
          contactEquationStiffness: 1e7,
          contactEquationRelaxation: 3,
        })
      );
    }

    const body = new CANNON.Body({
      mass: Math.max(0.5, metrics.totalMass),
      material: pieceMat,
      linearDamping: 0.03,
      angularDamping: 0.06,
      position: new CANNON.Vec3(
        spawnPos.x,
        metrics.centerOfMass.y + 0.02,
        spawnPos.z
      ),
    });
    body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), spawnYaw);

    for (const rp of metrics.resolvedParts) {
      const halfX = rp.spec.size.x * 0.5;
      const halfY = rp.spec.size.y * 0.5;
      const halfZ = rp.spec.size.z * 0.5;
      const offset = new CANNON.Vec3(
        rp.comOffset.x,
        rp.comOffset.y,
        rp.comOffset.z
      );
      const q = new CANNON.Quaternion();
      q.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), rp.part.rotationY);

      if (rp.spec.shapeType === 'rounded_tape') {
        const radius = halfZ;
        const cyl = new CANNON.Cylinder(radius, radius, rp.spec.size.y, 12);
        const bodyLen = Math.max(0.1, rp.spec.size.x - radius * 1.4);
        const coreBox = new CANNON.Box(
          new CANNON.Vec3(bodyLen * 0.5, halfY, halfZ * 0.92)
        );
        body.addShape(coreBox, offset, q);

        const noseLocal = new CANNON.Vec3(halfX - radius * 0.85, 0, 0);
        q.vmult(noseLocal, noseLocal);
        body.addShape(cyl, offset.vadd(noseLocal), q);

        const tailLocal = new CANNON.Vec3(-(halfX - radius * 0.85), 0, 0);
        q.vmult(tailLocal, tailLocal);
        body.addShape(cyl, offset.vadd(tailLocal), q);
      } else {
        const box = new CANNON.Box(new CANNON.Vec3(halfX, halfY, halfZ));
        body.addShape(box, offset, q);
      }
    }

    body.updateMassProperties();
    body.updateBoundingRadius();

    const heaviest = [...metrics.resolvedParts].sort(
      (a, b) => b.spec.mass - a.spec.mass
    )[0];
    const dominantMaterial: MaterialType = heaviest
      ? heaviest.spec.material
      : 'rubber';

    const runtime: PieceRuntime = {
      playerId,
      body,
      metrics,
      eliminated: false,
      dominantMaterial,
    };

    body.addEventListener(
      'collide',
      (ev: { body: CANNON.Body; contact: CANNON.ContactEquation }) => {
        const impactSpeed = Math.abs(ev.contact.getImpactVelocityAlongNormal());
        if (impactSpeed < 0.45) return;
        const otherPlayerId = this.bodyToPlayer.get(ev.body.id);
        const otherMat: MaterialType | 'desk' = otherPlayerId
          ? this.pieces.get(otherPlayerId)?.dominantMaterial ?? 'rubber'
          : 'desk';

        if (otherPlayerId && body.id > ev.body.id) return;

        const worldPt = new CANNON.Vec3();
        body.position.vadd(ev.contact.ri, worldPt);
        this.onCollision?.({
          materialA: dominantMaterial,
          materialB: otherMat,
          impactSpeed,
          worldPoint: { x: worldPt.x, y: worldPt.y, z: worldPt.z },
        });
      }
    );

    this.pieces.set(playerId, runtime);
    this.bodyToPlayer.set(body.id, playerId);
    this.world.addBody(body);
    return runtime;
  }

  public getPiece(playerId: string): PieceRuntime | undefined {
    return this.pieces.get(playerId);
  }

  public getAllPieces(): PieceRuntime[] {
    return Array.from(this.pieces.values());
  }

  public getAllObstacles(): ObstacleRuntime[] {
    return Array.from(this.obstacles.values());
  }

  public applyFlick(cmd: FlickCommand): boolean {
    const piece = this.pieces.get(cmd.playerId);
    if (!piece || piece.eliminated) return false;

    const clampedPower = Math.max(0.05, Math.min(1, cmd.power));
    const rawImpulseMag =
      (MIN_FLICK_IMPULSE +
        (MAX_FLICK_IMPULSE - MIN_FLICK_IMPULSE) * clampedPower) *
      piece.metrics.flickPowerScale *
      (cmd.powerJitter || 1);
    const maxImpulseByFingerSpeed =
      piece.body.mass *
      MAX_FLICK_SPEED *
      piece.metrics.maxSpeedScale *
      (0.45 + 0.55 * clampedPower);
    const impulseMag = Math.min(rawImpulseMag, maxImpulseByFingerSpeed);

    const baseAngle = Math.atan2(cmd.direction.z, cmd.direction.x);
    const finalAngle = baseAngle + cmd.actualAngleOffsetRad;
    const impulse = new CANNON.Vec3(
      Math.cos(finalAngle) * impulseMag,
      0.16 * impulseMag * 0.035,
      Math.sin(finalAngle) * impulseMag
    );

    // 依文具專屬 spinTorqueScale 放大偏心施力臂（直尺彈邊角＝2.1x 旋風大風車！）
    const spinScale = piece.metrics.spinTorqueScale;
    const localRel = new CANNON.Vec3(
      cmd.localPoint.x * spinScale,
      Math.max(-0.08, Math.min(0.08, cmd.localPoint.y * 0.25)),
      cmd.localPoint.z * spinScale
    );
    const worldRel = piece.body.quaternion.vmult(localRel);

    piece.body.wakeUp();
    piece.body.applyImpulse(impulse, worldRel);
    this.settleTimer = 0;
    return true;
  }

  public step(dt = FIXED_DT): void {
    this.applyDeskCoulombFriction(dt);
    this.world.step(FIXED_DT, dt, 3);

    const halfW = this.arena.width * 0.5;
    const halfD = this.arena.depth * 0.5;

    let allSettled = true;

    for (const p of this.pieces.values()) {
      if (p.eliminated) continue;

      if (p.body.position.y < FALL_ELIMINATION_Y) {
        p.eliminated = true;
        p.body.velocity.set(0, 0, 0);
        p.body.angularVelocity.set(0, 0, 0);
        p.body.type = CANNON.Body.STATIC;
        p.body.collisionResponse = false;
        this.onEliminated?.(p.playerId);
        continue;
      }

      const linSpeed = p.body.velocity.length();
      const angSpeed = p.body.angularVelocity.length();
      const isOverDesk =
        Math.abs(p.body.position.x) <= halfW + 0.2 &&
        Math.abs(p.body.position.z) <= halfD + 0.2;

      if (
        linSpeed > SETTLE_LINEAR_SPEED ||
        angSpeed > SETTLE_ANGULAR_SPEED ||
        (!isOverDesk && p.body.position.y > FALL_ELIMINATION_Y)
      ) {
        allSettled = false;
      }
    }

    for (const obs of this.obstacles.values()) {
      if (obs.fallen) continue;
      if (obs.body.position.y < FALL_ELIMINATION_Y) {
        obs.fallen = true;
        obs.body.velocity.set(0, 0, 0);
        obs.body.angularVelocity.set(0, 0, 0);
        obs.body.type = CANNON.Body.STATIC;
        obs.body.collisionResponse = false;
        continue;
      }
      if (obs.body.velocity.length() > SETTLE_LINEAR_SPEED * 1.4) {
        allSettled = false;
      }
    }

    if (allSettled) {
      this.settleTimer += dt;
    } else {
      this.settleTimer = 0;
    }
  }

  private applyFrictionToBody(
    body: CANNON.Body,
    mu: number,
    expectedY: number,
    dt: number
  ): void {
    const halfW = this.arena.width * 0.52;
    const halfD = this.arena.depth * 0.52;
    const isOnDeskSurface =
      body.position.y <= expectedY + 0.16 &&
      body.position.y >= -0.15 &&
      Math.abs(body.position.x) <= halfW &&
      Math.abs(body.position.z) <= halfD;

    if (!isOnDeskSurface) return;

    const vx = body.velocity.x;
    const vz = body.velocity.z;
    const hSpeed = Math.hypot(vx, vz);
    if (hSpeed > 0.0001) {
      // 黃金甜蜜點木桌庫倫摩擦（既有滑行與擊飛爽感，又比冰壺收尾俐落）
      const decel = mu * Math.abs(GRAVITY_Y) * 0.68 * dt;
      if (hSpeed <= decel) {
        body.velocity.x = 0;
        body.velocity.z = 0;
      } else {
        const scale = (hSpeed - decel) / hSpeed;
        body.velocity.x *= scale;
        body.velocity.z *= scale;
      }
    }

    const wy = body.angularVelocity.y;
    if (Math.abs(wy) > 0.0001) {
      const angDecel = mu * 13.0 * dt;
      if (Math.abs(wy) <= angDecel) {
        body.angularVelocity.y = 0;
      } else {
        body.angularVelocity.y -= Math.sign(wy) * angDecel;
      }
    }
  }

  private applyDeskCoulombFriction(dt: number): void {
    for (const p of this.pieces.values()) {
      if (p.eliminated) continue;
      this.applyFrictionToBody(
        p.body,
        p.metrics.baseFriction,
        p.metrics.centerOfMass.y,
        dt
      );
    }
    for (const obs of this.obstacles.values()) {
      if (obs.fallen) continue;
      this.applyFrictionToBody(
        obs.body,
        obs.spec.friction,
        obs.spec.size.y * 0.5,
        dt
      );
    }
  }

  public isSettled(): boolean {
    return this.settleTimer >= SETTLE_HOLD_SECONDS;
  }

  public resetSettleTimer(): void {
    this.settleTimer = 0;
  }

  public getSnapshots(): BodySnapshot[] {
    const out: BodySnapshot[] = [];
    for (const p of this.pieces.values()) {
      out.push({
        playerId: p.playerId,
        position: [p.body.position.x, p.body.position.y, p.body.position.z],
        quaternion: [
          p.body.quaternion.x,
          p.body.quaternion.y,
          p.body.quaternion.z,
          p.body.quaternion.w,
        ],
        eliminated: p.eliminated,
        speed: p.body.velocity.length(),
      });
    }
    return out;
  }

  public getObstacleSnapshots(): ObstacleSnapshot[] {
    const out: ObstacleSnapshot[] = [];
    for (const obs of this.obstacles.values()) {
      out.push({
        id: obs.spec.id,
        position: [
          obs.body.position.x,
          obs.body.position.y,
          obs.body.position.z,
        ],
        quaternion: [
          obs.body.quaternion.x,
          obs.body.quaternion.y,
          obs.body.quaternion.z,
          obs.body.quaternion.w,
        ],
        fallen: obs.fallen,
      });
    }
    return out;
  }
}

export function getSpawnLayout(
  playerCount: number,
  arenaId: ArenaId = 'classic_desk'
): Array<{ x: number; z: number; yaw: number }> {
  const arena = ARENA_CATALOG[arenaId];
  if (playerCount <= 2) return arena.spawns2;
  if (playerCount === 3) return arena.spawns3;
  return arena.spawns4;
}
