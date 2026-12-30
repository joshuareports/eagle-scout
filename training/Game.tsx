import {Canvas, useFrame, useThree} from '@react-three/fiber';
import {Bloom, EffectComposer} from '@react-three/postprocessing';
import {
  CapsuleCollider,
  CuboidCollider,
  Physics,
  type RapierRigidBody,
  RigidBody,
} from '@react-three/rapier';
import type {MutableRefObject} from 'react';
import {Html} from '@react-three/drei';
import React, {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import {
  type ArticulatedPlayerRefs,
  AgilityHurdle,
  BallPile,
  CampTree,
  CoachModel,
  CornerFlag,
  FiveManWall,
  FloodlightTower,
  FootballerModel,
  HazeWall,
  MiniTargetGoal,
  ShotCannon,
  SidelineEquipment,
  SpeedLadder,
  TrainingCone,
  TrainingFacilityComplex,
  TrainingGoal,
} from './FootballEntities';
import {PITCH, getConfig} from './constants';
import {type InputSnapshot, pollStandardGamepad, useInput} from './input';
import {
  createFootballTexture,
  createPitchTexture,
  createSurroundGrassTexture,
} from './pitchTextures';
import {approach, shapeStick, type TouchState} from './TouchControls';
import {
  DRILL_ORDER,
  DRILL_STATIONS,
  TEAM_PROFILES,
  getAllowedDrillsForPosition,
  getDrillLockLabel,
  isDrillAllowedForPosition,
  type ActiveMode,
  type DribbleStateLabel,
  type DrillId,
  type DrillSummary,
  type GkPhase,
  type HeadingPhase,
  type LiveHudSnapshot,
  type LongPassPhase,
  type MedalTier,
  type PassingPhase,
  type Position3D,
  type RosterPlayer,
  type ShotStyle,
  type TeamId,
  type TeamProfile,
  type TrapSurface,
} from './types';
import {type GameState, gameAudio, usePageVisibility} from './utils/helper';
import {isBodyAlive, toVec3} from './utils';

declare interface PlaygroundWindow extends Window {
  __PLAYGROUND_RENDER_ON_CAPTURE__?: boolean;
  __PLAYGROUND_WRAP_WEBGL_RENDERER__?: unknown;
}

export interface GameCommand {
  type: 'startDrill' | 'restartDrill' | 'exitDrill' | 'resetBall';
  drillId?: DrillId;
  nonce: number;
}

export interface GameProps {
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  gameStateRef: MutableRefObject<GameState>;
  externalInputRef: MutableRefObject<InputSnapshot>;
  touchRef: MutableRefObject<TouchState>;
  teamId: TeamId;
  activePlayer: RosterPlayer;
  currentOverall: number;
  initialMedals: Record<DrillId, MedalTier>;
  initialBestScores: Record<DrillId, number>;
  isGameMenuOpen: boolean;
  isHowToPlayOpen: boolean;
  isDrillPickerOpen: boolean;
  isResultBannerOpen: boolean;
  assistOn: boolean;
  command: GameCommand | null;
  onHudUpdate: (snapshot: LiveHudSnapshot) => void;
  onDrillComplete: (summary: DrillSummary) => void;
  onOpenDrillPicker: () => void;
  onRequestMenuToggle: () => void;
  exitChat: (payload: Record<string, unknown>) => Promise<void>;
}

// Static module-scope camera init to prevent R3F camera resets on React re-render
const INITIAL_CAM_CONFIG = {
  fov: 52,
  near: 0.15,
  far: 320,
  position: [0, 3.65, 14.5] as [number, number, number],
};

// Module-scope scratch math objects (zero allocations in useFrame)
const _moveVec = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _sunFocus = new THREE.Vector3();
const _sunForward = new THREE.Vector3();
const _tmpAxis = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _dummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();
const _landingOut = {valid: false, x: 0, z: 0, time: 0};
const _coachInterceptOut = {valid: false, x: 0, z: 0, y: 0, dist: Infinity, time: 0};
const _finesseOut = {dirX: 0, dirZ: -1, vY0: 4.5, tFlight: 0.9, lateralOffset: 0};

// Shooting preview arc beads (zero runtime allocations)
const PREVIEW_BEAD_COUNT = 14;

// Shot timing constants
const SHOT_CHARGE_DURATION = 0.9; // Smooth 0.9s fill duration for precise control
const VOLLEY_BUFFER_WINDOW = 0.45; // 0.45s forgiving volley input buffer
const VOLLEY_OPTIMAL_MIN_Y = 0.36;
const VOLLEY_OPTIMAL_MAX_Y = 1.28;
const GOAL_AIM_MISS_MARGIN = 0.32; // Narrow outer miss margin past each goalpost

/**
 * Decoupled shot height resolver:
 * Vertical stick tilt (stickY: -1 up = top corner, +1 down = bottom corner) takes priority
 * when tilted past a modest threshold; otherwise falls back smoothly to shot power thresholds.
 */
function getShotTargetY(charge: number, verticalTilt = 0): number {
  if (verticalTilt < -0.35) {
    // Tilted UP -> top-corner height (~1.94m..2.12m, centered on top panel 2.01m)
    const up01 = THREE.MathUtils.clamp((-verticalTilt - 0.35) / 0.65, 0, 1);
    return 1.94 + up01 * 0.16;
  }
  if (verticalTilt > 0.35) {
    // Tilted DOWN -> bottom-corner height (~0.48m..0.62m, centered on bottom panel 0.54m)
    const dn01 = THREE.MathUtils.clamp((verticalTilt - 0.35) / 0.65, 0, 1);
    return 0.62 - dn01 * 0.14;
  }
  const c = THREE.MathUtils.clamp(charge, 0, 1);
  if (c <= 0.4) {
    return 0.48 + (c / 0.4) * 0.18; // 0.48m..0.66m (stays cleanly low even at high speed!)
  }
  if (c >= 0.65) {
    return 1.94 + ((c - 0.65) / 0.35) * 0.18; // 1.94m..2.12m (dead center top panel 2.01m!)
  }
  const mid = (c - 0.4) / 0.25;
  const smooth = mid * mid * (3 - 2 * mid);
  return 0.66 + smooth * (1.94 - 0.66);
}

/** Classifies target height into 'low' | 'mid' | 'top' for clear reticle & HUD feedback. */
function classifyAimHeight(targetY: number): 'low' | 'mid' | 'top' {
  if (targetY <= 0.85) return 'low';
  if (targetY >= 1.68) return 'top';
  return 'mid';
}

/**
 * Exact numerical ballistic solver that decouples shot speed from target height!
 * Converges BOTH lateral launch angle (compensating exact Magnus curve & air drag)
 * AND initial vertical velocity vY0 (compensating exact gravity & topspin dip) so
 * full-power low shots scream straight into the bottom corners and high shots dip
 * cleanly beneath the crossbar onto (targetX, targetY, goalZ).
 */
function solveExactBallisticShot(
  bx: number,
  by: number,
  bz: number,
  targetX: number,
  targetY: number,
  goalZ: number,
  speed: number,
  spinY: number,
  topspin: number,
  gravity: number,
) {
  const dzTotal = goalZ - bz; // negative (heading toward -Z)
  const dxDirect = targetX - bx;
  const dDirect = Math.max(4.0, Math.hypot(dxDirect, dzTotal));
  let theta = Math.atan2(dxDirect, -dzTotal);

  const step = 1 / 60;
  const airDragStep = Math.exp(-0.18 * step);
  const spinDampStep = Math.exp(-0.48 * step);
  const gEff = gravity - topspin;
  let tFlight = dDirect / Math.max(speed, 10);
  let firstErr = 0;

  for (let iter = 0; iter < 6; iter++) {
    let x = bx;
    let z = bz;
    let vx = Math.sin(theta) * speed;
    let vz = -Math.cos(theta) * speed;
    let curSpin = spinY;
    let t = 0;

    for (let s = 0; s < 150; s++) {
      if (Math.abs(curSpin) > 0.05) {
        const hSpd = Math.hypot(vx, vz);
        if (hSpd > 1.8) {
          const ca = curSpin * 0.34 * step;
          const cosA = Math.cos(ca);
          const sinA = Math.sin(ca);
          const nvx = vx * cosA - vz * sinA;
          const nvz = vx * sinA + vz * cosA;
          vx = nvx;
          vz = nvz;
        }
        curSpin *= spinDampStep;
      }
      const prevX = x;
      const prevZ = z;
      x += vx * step;
      z += vz * step;
      vx *= airDragStep;
      vz *= airDragStep;
      t += step;

      if (z <= goalZ) {
        const frac = THREE.MathUtils.clamp((prevZ - goalZ) / Math.max(prevZ - z, 0.0001), 0, 1);
        const crossX = prevX + (x - prevX) * frac;
        tFlight = t - step + frac * step;
        const errX = crossX - targetX;
        if (iter === 0) firstErr = errX;
        theta -= Math.atan2(errX, dDirect) * 0.94;
        break;
      }
    }
  }

  // Now converge vY0 against the exact same discrete Euler vertical step used in useFrame
  // so low shots NEVER hit the grass early AND full-power low shots NEVER soar above targetY!
  let vY0 =
    (targetY - by - 0.5 * gEff * tFlight * tFlight) / Math.max(0.22, tFlight);
  const stepsToGoal = Math.max(1, Math.round(tFlight / step));
  for (let vi = 0; vi < 4; vi++) {
    let simY = by;
    let simVy = vY0;
    let bounced = false;
    for (let s = 0; s < stepsToGoal; s++) {
      simVy += gEff * step;
      simY += simVy * step;
      if (simY < 0.22) {
        bounced = true;
        simY = 0.22;
        simVy = Math.abs(simVy) * BALL_RESTITUTION;
      }
    }
    const errY = simY - targetY;
    vY0 -= (errY / Math.max(0.22, tFlight)) * (bounced ? 0.65 : 0.95);
    if (Math.abs(errY) < 0.025 && !bounced) break;
  }

  _finesseOut.dirX = Math.sin(theta);
  _finesseOut.dirZ = -Math.cos(theta);
  _finesseOut.vY0 = vY0;
  _finesseOut.tFlight = Math.max(0.22, tFlight);
  _finesseOut.lateralOffset = -firstErr;
  return _finesseOut;
}

// Knee bend angles (NEGATIVE rotation.x bends the lower leg backward so heel kicks up behind!)
const KNEE_MIN_BEND = THREE.MathUtils.degToRad(15); // Slight 15° flex on foot impact
const KNEE_MAX_BEND = THREE.MathUtils.degToRad(95); // Sharp 95° bend during forward swing

/**
 * Predicts the closest catchable point along an in-flight or rolling pass to the coach's
 * anchor position (homeX, homeZ), simulating exact gravity, air drag, topspin, Magnus curve,
 * bounce restitution, and grass rolling resistance.
 */
function solveCoachIntercept(
  px: number,
  py: number,
  pz: number,
  vx: number,
  vy: number,
  vz: number,
  spinY: number,
  topspin: number,
  backspin: number,
  homeX: number,
  homeZ: number,
  gravity: number,
  ballR: number,
) {
  let x = px;
  let y = py;
  let z = pz;
  let curVx = vx;
  let curVy = vy;
  let curVz = vz;
  let curSpin = spinY;
  let curBackspin = backspin;
  const step = 0.04;
  const airDragStep = Math.exp(-0.18 * step);
  const groundDragStep = Math.exp(-1.28 * step);
  const spinDampStep = Math.exp(-0.55 * step);

  let bestDist = Infinity;
  let bestX = homeX;
  let bestZ = homeZ;
  let bestY = ballR;
  let bestTime = 0;
  let found = false;

  for (let i = 1; i <= 105; i++) {
    curVy += (gravity - topspin) * step;
    if (Math.abs(curSpin) > 0.05) {
      const hSpd = Math.hypot(curVx, curVz);
      if (hSpd > 1.8) {
        const ca = curSpin * 0.28 * step;
        const cosA = Math.cos(ca);
        const sinA = Math.sin(ca);
        const nvx = curVx * cosA - curVz * sinA;
        const nvz = curVx * sinA + curVz * cosA;
        curVx = nvx;
        curVz = nvz;
      }
      curSpin *= spinDampStep;
    }

    x += curVx * step;
    y += curVy * step;
    z += curVz * step;

    if (y < ballR) {
      y = ballR;
      if (Math.abs(curVy) > 0.78) {
        const rest = curBackspin > 0.8 ? 0.42 : BALL_RESTITUTION;
        curVy = -curVy * rest;
        if (curBackspin > 0.5) {
          curVx *= 0.68;
          curVz *= 0.68;
          curBackspin *= 0.4;
        }
        curSpin *= 0.82;
      } else {
        curVy = 0;
      }
      curVx *= groundDragStep;
      curVz *= groundDragStep;
    } else {
      curVx *= airDragStep;
      curVz *= airDragStep;
    }

    if (y <= 2.05) {
      const d = Math.hypot(x - homeX, z - homeZ);
      if (d < bestDist) {
        bestDist = d;
        bestX = x;
        bestZ = z;
        bestY = y;
        bestTime = i * step;
        found = true;
      }
    }
    if (y <= ballR + 0.01 && Math.hypot(curVx, curVz) < 0.35) break;
  }

  _coachInterceptOut.valid = found;
  _coachInterceptOut.x = bestX;
  _coachInterceptOut.z = bestZ;
  _coachInterceptOut.y = bestY;
  _coachInterceptOut.dist = bestDist;
  _coachInterceptOut.time = bestTime;
  return _coachInterceptOut;
}

// Precomputed radians for athletic arm biomechanics
const ELBOW_OPEN_BACKSWING = THREE.MathUtils.degToRad(65); // 115° interior angle
const ELBOW_CLOSED_FORWARD = THREE.MathUtils.degToRad(105); // 75° interior angle
const ELBOW_RIGHT_ANGLE = Math.PI * 0.5; // 90° bend
const FOREARM_INWARD_RAD = THREE.MathUtils.degToRad(12); // ~12° toward sternum
const HEADER_SHOULDER_ABD = THREE.MathUtils.degToRad(80); // ~80° outward abduction

/**
 * Steps the airborne ball forward using the exact simulation gravity, topspin dip,
 * air drag, and lateral Magnus curve to find its ground landing coordinates (x, z).
 */
function predictBallLanding(
  px: number,
  py: number,
  pz: number,
  vx: number,
  vy: number,
  vz: number,
  spinY: number,
  topspin: number,
  gravity: number,
  ballR: number,
) {
  let x = px;
  let y = py;
  let z = pz;
  let curVx = vx;
  let curVy = vy;
  let curVz = vz;
  let curSpin = spinY;
  const step = 0.04;
  const airDragStep = Math.exp(-0.18 * step);
  const spinDampStep = Math.exp(-0.55 * step);

  for (let i = 1; i <= 90; i++) {
    curVy += (gravity - topspin) * step;
    if (Math.abs(curSpin) > 0.05) {
      const hSpd = Math.hypot(curVx, curVz);
      if (hSpd > 1.8) {
        const ca = curSpin * 0.28 * step;
        const cosA = Math.cos(ca);
        const sinA = Math.sin(ca);
        const nvx = curVx * cosA - curVz * sinA;
        const nvz = curVx * sinA + curVz * cosA;
        curVx = nvx;
        curVz = nvz;
      }
      curSpin *= spinDampStep;
    }
    const prevX = x;
    const prevY = y;
    const prevZ = z;
    x += curVx * step;
    y += curVy * step;
    z += curVz * step;
    curVx *= airDragStep;
    curVz *= airDragStep;

    if (y <= ballR) {
      const frac = THREE.MathUtils.clamp((prevY - ballR) / Math.max(prevY - y, 0.0001), 0, 1);
      _landingOut.valid = true;
      _landingOut.x = prevX + (x - prevX) * frac;
      _landingOut.z = prevZ + (z - prevZ) * frac;
      _landingOut.time = (i - 1 + frac) * step;
      return _landingOut;
    }
  }
  _landingOut.valid = false;
  _landingOut.x = x;
  _landingOut.z = z;
  _landingOut.time = 3.6;
  return _landingOut;
}

// Outside-the-box Free-Kick Shooting drill constants (22–28 yards out, 5-man wall 10 yds ahead)
const METERS_PER_YARD = 0.9144;
const FIVE_WALL_HALF_W = 1.38; // 5 silhouettes spanning ~2.76m (slightly forgiving edge clearance)
const FIVE_WALL_HEIGHT = 1.62; // Slightly forgiving top clearance vs 1.74m visual mannequin tops
const APPROACH_ANGLE_RAD = THREE.MathUtils.degToRad(30); // ~30° angled off to the right behind the ball
const APPROACH_DIST = 2.65;
const RUNUP_DURATION = 0.38; // Crisp, snappy curved 3-step run-up for responsive timing!
const MINI_GOAL_HALF_W = 1.05;
const MINI_GOAL_HEIGHT = 1.2;
const MINI_GOAL_DEPTH = 0.72;

// 4 destructible blue target panel centers relative to North Goal (PITCH.GOAL_Z = -41.5)
const CORNER_PANEL_LOCAL: readonly [number, number][] = [
  [-PITCH.GOAL_WIDTH / 2 + 0.56, PITCH.GOAL_HEIGHT - 0.54], // Top-left
  [PITCH.GOAL_WIDTH / 2 - 0.56, PITCH.GOAL_HEIGHT - 0.54],  // Top-right
  [-PITCH.GOAL_WIDTH / 2 + 0.56, 0.54],                     // Bottom-left
  [PITCH.GOAL_WIDTH / 2 - 0.56, 0.54],                      // Bottom-right
];
const CORNER_PANEL_HALF = 0.64; // Generous hit window so clean corner strikes always shatter panels!

/**
 * Transforms a world XZ/Y point into a MiniTargetGoal's local frame (front mouth at localZ = 0, net at localZ < 0).
 */
function worldToMiniGoalLocal(
  wx: number,
  wy: number,
  wz: number,
  gx: number,
  gz: number,
  rotY: number,
): {x: number; y: number; z: number} {
  const dx = wx - gx;
  const dz = wz - gz;
  const c = Math.cos(-rotY);
  const s = Math.sin(-rotY);
  return {
    x: dx * c + dz * s,
    y: wy,
    z: -dx * s + dz * c,
  };
}

// Dribble slalom gates (6 alternating curved gates narrowing mid-course for close-control challenge)
const DRIBBLE_GATES: {center: [number, number]; width: number; cones: [Position3D, Position3D]}[] = [
  {center: [-15.0, 7.5], width: 2.6, cones: [[-16.3, 0, 7.5], [-13.7, 0, 7.5]]},
  {center: [-12.6, 3.2], width: 2.15, cones: [[-13.675, 0, 3.2], [-11.525, 0, 3.2]]},
  {center: [-16.9, -1.2], width: 1.85, cones: [[-17.825, 0, -1.2], [-15.975, 0, -1.2]]},
  {center: [-12.9, -5.8], width: 1.68, cones: [[-13.74, 0, -5.8], [-12.06, 0, -5.8]]},
  {center: [-16.4, -10.6], width: 1.65, cones: [[-17.225, 0, -10.6], [-15.575, 0, -10.6]]},
  {center: [-14.2, -15.4], width: 2.05, cones: [[-15.225, 0, -15.4], [-13.175, 0, -15.4]]},
];

// Anti-cheat shooting line boundary (15m from goal line at z = -41.5)
const SHOOTING_LINE_Z = -26.5;
const CONE_PENALTY_PTS = 25;
const BALL_RESTITUTION = 0.58; // 0.55-0.65 realistic turf restitution (2-3 diminishing hops)
const SHOT_FIRST_TIME_BONUS = 25;
const SHOT_TOUCH_PENALTY = 15;
const SHOT_MAX_TOUCH_PENALTY = 45;

// Target passing mini-goals around passing hub (14, 0, 8)
const PASSING_TARGETS: {pos: Position3D; rotY: number}[] = [
  {pos: [10.0, 0, -2.5], rotY: 0.34},
  {pos: [17.8, 0, -1.8], rotY: -0.38},
  {pos: [5.5, 0, 3.5], rotY: 1.05},
  {pos: [22.2, 0, 3.0], rotY: -1.02},
  {pos: [14.0, 0, -7.2], rotY: 0},
];
const PASS_SPOT_X = 14.0;
const PASS_SPOT_Z = 7.8;
const PASS_SPOT_RADIUS = 1.95;

// Long Passing progressive vertical distance ladder (coach retreats farther north each round!)
// Central lane x in [-5.8, +2.0] stays clear of mini-goals (x >= 5.5) and slalom cones (x <= -11.5).
const LONG_PASS_PLAYER_Z = 22.0;
const LONG_PASS_COACH_Z_BASE = 0.0;
const LONG_PASS_STAGES: readonly {coachZ: number; minDist: number}[] = [
  {coachZ: 0.0, minDist: 16.0},    // Round 1: ~22m
  {coachZ: -8.0, minDist: 22.0},   // Round 2: ~30m
  {coachZ: -16.0, minDist: 28.0},  // Round 3: ~38m
  {coachZ: -24.5, minDist: 35.0},  // Round 4: ~46.5m
  {coachZ: -33.0, minDist: 42.0},  // Round 5: ~55m
];
const LONG_PASS_DIST_MARKERS_Z = [-33, -24, -16, -8, 0, 8, 16];
const TRAP_ANTICIPATION_RADIUS = 3.0;
const TRAP_RECOIL_DURATION = 0.30;

// Aerial Heading & South Goal constants (South Goal line is z = +41.5)
const HEADER_MIN_HEIGHT = 1.5;
const HEADER_MAX_HEIGHT = 2.4;
const HEADER_DURATION = 0.56;
const HEADING_CORNER_X = 24.6;
const HEADING_CORNER_Z = 40.0;
const HEADING_BOX_Z_MIN = 31.8;
const HEADING_BOX_Z_MAX = 35.6;

/**
 * Computes exact initial launch velocity (vx, vy, vz) for an aerial corner cross
 * so it arrives dead-on (targetX, targetY, targetZ) at time T, accounting for
 * the exact discrete Euler gravity, air drag (exp(-0.18*dt)), and Magnus curve used in useFrame.
 */
function solveHeadingCrossVelocity(
  startX: number,
  startY: number,
  startZ: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  T: number,
  spinY: number,
  gravity: number,
): {vx: number; vy: number; vz: number} {
  const kDrag = 0.18;
  const dragIntegral = (1 - Math.exp(-kDrag * T)) / kDrag;
  let vx = (targetX - startX) / Math.max(0.35, dragIntegral);
  let vz = (targetZ - startZ) / Math.max(0.35, dragIntegral);
  let vy = (targetY - startY - 0.5 * gravity * T * T) / Math.max(0.35, T);

  const step = 1 / 60;
  const steps = Math.max(1, Math.round(T / step));
  const airDragStep = Math.exp(-kDrag * step);
  const spinDampStep = Math.exp(-0.48 * step);

  for (let iter = 0; iter < 5; iter++) {
    let x = startX;
    let y = startY;
    let z = startZ;
    let cvx = vx;
    let cvy = vy;
    let cvz = vz;
    let sp = spinY;
    for (let i = 0; i < steps; i++) {
      cvy += gravity * step;
      if (Math.abs(sp) > 0.05) {
        const hSpd = Math.hypot(cvx, cvz);
        if (hSpd > 1.8) {
          const ca = sp * 0.34 * step;
          const cosA = Math.cos(ca);
          const sinA = Math.sin(ca);
          const nvx = cvx * cosA - cvz * sinA;
          const nvz = cvx * sinA + cvz * cosA;
          cvx = nvx;
          cvz = nvz;
        }
        sp *= spinDampStep;
      }
      x += cvx * step;
      y += cvy * step;
      z += cvz * step;
      cvx *= airDragStep;
      cvz *= airDragStep;
    }
    const errX = x - targetX;
    const errY = y - targetY;
    const errZ = z - targetZ;
    vx -= (errX / Math.max(0.35, dragIntegral)) * 0.92;
    vz -= (errZ / Math.max(0.35, dragIntegral)) * 0.92;
    vy -= (errY / Math.max(0.35, T)) * 0.95;
    if (Math.hypot(errX, errY, errZ) < 0.04) break;
  }

  return {vx, vy, vz};
}

// Goalkeeper Shot-Stopping Drill constants (3 cannons stationed outside North penalty box)
const GK_LINE_Z = -40.2;
const GK_MAX_X = 3.55;
const GK_DIVE_DURATION = 0.68; // Snappy dive + fast scramble-up for barrage follow-ups!
const GK_CANNON_POSITIONS: readonly Position3D[] = [
  [-10.8, 0, -23.0],
  [0, 0, -21.4],
  [10.8, 0, -23.0],
];
const GK_PILE_POS: Position3D = [-2.2, 0, -25.4];
const GK_SHOOT_SPOT: Position3D = [-0.85, 0, -25.9];
const GK_BALL_SLOTS = 3;

interface GkShotBall {
  active: boolean;
  resolved: boolean;
  source: 'coach' | 'cannon';
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  vx: number;
  vy: number;
  vz: number;
  spinY: number;
  life: number;
}

/**
 * Predicts the parabolic intercept point and arrival time where an airborne ball
 * enters the player's vertical jump-header reach window (1.5m..2.4m).
 */
function solveAerialIntercept(
  px: number,
  py: number,
  pz: number,
  vx: number,
  vy: number,
  vz: number,
  gravity: number,
): {valid: boolean; t: number; x: number; y: number; z: number} {
  if (py < 0.7 && vy < 1.2) {
    return {valid: false, t: 0, x: px, y: py, z: pz};
  }
  const step = 0.025;
  let best = {valid: false, t: 0, x: px, y: py, z: pz};
  for (let t = 0.025; t <= 2.1; t += step) {
    const y = py + vy * t + 0.5 * gravity * t * t;
    if (y < 0.22) break;
    const x = px + vx * t;
    const z = pz + vz * t;
    if (y >= HEADER_MIN_HEIGHT && y <= HEADER_MAX_HEIGHT) {
      const vyAtT = vy + gravity * t;
      // Prefer the descending/peak strike window when available
      if (!best.valid || vyAtT <= 1.2) {
        best = {valid: true, t, x, y, z};
        if (vyAtT <= 0.4) break;
      }
    }
  }
  return best;
}

// Static trees positioned around compound outside pitch perimeter
const COMPOUND_TREES: {pos: Position3D; scale: number}[] = [
  {pos: [-42, 0, -32], scale: 1.15},
  {pos: [-40, 0, 24], scale: 1.0},
  {pos: [-44, 0, 34], scale: 1.25},
  {pos: [-36, 0, -52], scale: 1.1},
  {pos: [38, 0, -36], scale: 1.05},
  {pos: [40, 0, 34], scale: 1.18},
  {pos: [32, 0, 52], scale: 1.1},
  {pos: [-24, 0, 55], scale: 1.2},
  {pos: [18, 0, 56], scale: 1.0},
  {pos: [-12, 0, 58], scale: 0.92},
  {pos: [46, 0, -50], scale: 1.3},
  {pos: [-48, 0, -48], scale: 1.28},
  {pos: [48, 0, 46], scale: 1.15},
  {pos: [-49, 0, 44], scale: 1.08},
];

const PARTICLE_COUNT = 96;

interface ParticleData {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

const COACH_QUOTES = {
  dribblePass: [
    'Close control! Keep the ball glued to your boots.',
    'Sharp touches between the cones!',
    'Good rhythm — head up as you accelerate out!',
  ],
  passingHit: [
    'Crisp weight of pass! Dead center!',
    'Clean strike — right into the target window.',
    'Lovely vision! Keep checking your shoulder.',
  ],
  goalScored: [
    'Clinical finish! Picked the corner!',
    'Rocket into the netting — brilliant technique!',
    'Keeper had no chance. Pure composure!',
  ],
  longPassCatch: [
    'Soft cushion! Killed the pace dead!',
    'Textbook touch — right into your stride!',
    'Smooth absorption — now drive it back!',
  ],
  longPassReturn: [
    'Pinpoint range! Dead on my chest!',
    'Brilliant weight on that long ball!',
    'Class distribution across the grass!',
  ],
  headerScored: [
    'Bullet header! Met that cross at the peak!',
    'Towering leap! Directed straight past the line!',
    'Cracking connection with the forehead!',
  ],
  missReset: [
    'Reset your stance and go again.',
    'Keep the strike smooth — follow through to the target.',
    'Watch your angle, take a calm touch.',
  ],
} as const;

function pickQuote(list: readonly string[]): string {
  return list[Math.floor(Math.random() * list.length)];
}

function getMedal(drillId: DrillId, score: number, passed: boolean): MedalTier {
  if (!passed) return 'NONE';
  const meta = DRILL_STATIONS[drillId];
  if (score >= meta.goldScore) return 'GOLD';
  if (score >= meta.silverScore) return 'SILVER';
  if (score >= meta.bronzeScore) return 'BRONZE';
  return 'BRONZE';
}

function getOvrNorm(overall: number): number {
  return THREE.MathUtils.clamp((overall - 62) / 28, 0, 1);
}

function getDrillDuration(
  drillId: DrillId,
  assistOn: boolean,
  overall: number,
): number {
  if (drillId === 'gkSave') {
    // Strictly a full 60-second endurance barrage as requested!
    return getConfig('gkSaveTimeLimit');
  }
  const base =
    drillId === 'dribble'
      ? getConfig('dribbleTimeLimit')
      : drillId === 'passing'
        ? getConfig('passingTimeLimit')
        : drillId === 'shooting'
          ? getConfig('shootingTimeLimit')
          : drillId === 'heading'
            ? getConfig('headingTimeLimit')
            : getConfig('longPassTimeLimit');
  // Higher overall = slightly more breathing room; lower overall = tighter clock!
  const ovrMult = THREE.MathUtils.lerp(0.86, 1.18, getOvrNorm(overall));
  const scaled = Math.round(base * ovrMult);
  return assistOn ? Math.round(scaled * 1.18) : scaled;
}

function FootballPitchScene({
  gameState,
  setGameState,
  gameStateRef,
  inputRef,
  touchRef,
  teamId,
  activePlayer,
  currentOverall,
  initialMedals,
  initialBestScores,
  isGameMenuOpen,
  isHowToPlayOpen,
  isDrillPickerOpen,
  isResultBannerOpen,
  assistOn,
  command,
  onHudUpdate,
  onDrillComplete,
  onOpenDrillPicker,
  onRequestMenuToggle,
  htmlPortal,
}: Omit<GameProps, 'externalInputRef' | 'exitChat'> & {
  inputRef: MutableRefObject<InputSnapshot>;
  htmlPortal: {current: HTMLDivElement};
}) {
  const profile: TeamProfile = TEAM_PROFILES[teamId];
  const {camera, size} = useThree();

  const playerBodyRef = useRef<RapierRigidBody>(null);
  const playerVisualRef = useRef<THREE.Group>(null);
  const playerAnimRef = useRef<ArticulatedPlayerRefs>({
    leftLeg: null,
    rightLeg: null,
    leftKnee: null,
    rightKnee: null,
    leftFoot: null,
    rightFoot: null,
    leftArm: null,
    rightArm: null,
    leftElbow: null,
    rightElbow: null,
    leftWrist: null,
    rightWrist: null,
    torso: null,
    upperTorso: null,
    head: null,
  });

  const coachRef = useRef<THREE.Group>(null);
  const coachAnimRef = useRef<ArticulatedPlayerRefs>({
    leftLeg: null,
    rightLeg: null,
    leftKnee: null,
    rightKnee: null,
    leftFoot: null,
    rightFoot: null,
    leftArm: null,
    rightArm: null,
    leftElbow: null,
    rightElbow: null,
    leftWrist: null,
    rightWrist: null,
    torso: null,
    upperTorso: null,
    head: null,
  });

  const ballRef = useRef<THREE.Group>(null);
  const ballShadowRef = useRef<THREE.Mesh>(null);
  const aimArrowRef = useRef<THREE.Group>(null);
  const guideRingRef = useRef<THREE.Mesh>(null);
  const aerialRingRef = useRef<THREE.Mesh>(null);
  const aerialRingMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const aerialRingFadeRef = useRef(0);
  const coachTargetRingRef = useRef<THREE.Group>(null);
  const passingSpotRingRef = useRef<THREE.Group>(null);
  const passingSpotRingMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const looseBallRingRef = useRef<THREE.Mesh>(null);
  const looseBallRingMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const longPassLineRef = useRef<THREE.Group>(null);
  const coneHitRingRef = useRef<THREE.Mesh>(null);
  const particlesRef = useRef<THREE.InstancedMesh>(null);
  const netRippleRef = useRef(0);
  const southNetRippleRef = useRef(0);
  const wallRef = useRef<THREE.Group>(null);
  const shootAimLineRef = useRef<THREE.Group>(null);
  const shootAimRingRef = useRef<THREE.Mesh>(null);
  const shootAimRingMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const shootAimDotMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const shotCurveBeadRefs = useRef<(THREE.Mesh | null)[]>([]);
  const sunLightRef = useRef<THREE.DirectionalLight>(null);
  const gkBallRefs = useRef<(THREE.Group | null)[]>([null, null, null]);
  const gkCoachBallRef = useRef<THREE.Group>(null);
  const cannonFlash0 = useRef(0);
  const cannonFlash1 = useRef(0);
  const cannonFlash2 = useRef(0);
  const cannonFlashRefs = useRef([cannonFlash0, cannonFlash1, cannonFlash2]);

  // Pre-allocated concurrent GK barrage ball slots
  const gkBallsRef = useRef<GkShotBall[]>(
    Array.from({length: GK_BALL_SLOTS}, () => ({
      active: false,
      resolved: false,
      source: 'coach',
      x: 0,
      y: -10,
      z: 0,
      prevX: 0,
      prevY: -10,
      prevZ: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      spinY: 0,
      life: 0,
    })),
  );

  // Discrete render states (updated rarely!)
  const [activeMode, setActiveMode] = useState<ActiveMode>('free');
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [gkArmedCannon, setGkArmedCannon] = useState<-1 | 0 | 1 | 2>(-1);
  const [gkPileCount, setGkPileCount] = useState(9);
  const [hitCorners, setHitCorners] = useState<boolean[]>([false, false, false, false]);
  const [shootWallState, setShootWallState] = useState<{pos: Position3D; yards: number}>({
    pos: [0.6, 0, -28.7],
    yards: 24,
  });
  const [longPassMinDistLabel, setLongPassMinDistLabel] = useState(16);
  const [passingSpotCue, setPassingSpotCue] = useState(false);
  const [showWorldLabels, setShowWorldLabels] = useState(true);

  // Textures memoized per team
  const pitchTextures = useMemo(() => createPitchTexture(profile), [profile]);
  const surroundGrassTex = useMemo(() => createSurroundGrassTexture(profile), [profile]);
  const ballTex = useMemo(() => createFootballTexture(profile), [profile]);

  // Pre-allocated particle pool
  const particlePool = useRef<ParticleData[]>(
    Array.from({length: PARTICLE_COUNT}, () => ({
      active: false,
      x: 0,
      y: -10,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 1,
      size: 0.1,
      color: '#4ade80',
    })),
  );

  // Core simulation refs
  const simRef = useRef({
    playerPos: new THREE.Vector3(0, 0, 6),
    playerRotY: 0,
    playerVelX: 0,
    playerVelZ: 0,
    prevSpeed: 0,
    smoothedAccel: 0,
    smoothedTurnRate: 0,
    smoothedLeanX: 0,
    smoothedBankZ: 0,
    stutterPhase: 0,
    idlePhase: 0,
    animPhase: 0,
    isControlledSprint: false,
    // Dribbling state machine (LB Close / RB Control / RT Knock-on / Cut)
    dribbleState: 'NONE' as DribbleStateLabel,
    dribbleTouchTimer: 0,
    dribbleFootAlt: 0,
    dribbleAnimKind: 'none' as 'none' | 'sole' | 'instepIn' | 'instepOut' | 'knockOn' | 'cut',
    dribbleAnimTimer: 0,
    dribbleTargetLead: 0.78,
    cutCooldown: 0,
    cutSpinDir: 1,
    prevDirX: 0,
    prevDirZ: -1,
    // Predictive First-Touch Trapping System
    trapAnticipateSurface: 'NONE' as TrapSurface,
    trapAnticipateActive: false,
    trapRecoilSurface: 'NONE' as TrapSurface,
    trapRecoilTimer: 0,
    trapCooldown: 0,
    trapDirHintX: 0,
    trapDirHintZ: 0,
    trapIncomingDirX: 0,
    trapIncomingDirZ: 1,
    lastTrapSurfaceHud: 'NONE' as TrapSurface,
    // Action / Procedural Kick State Machine
    actionKind: 'none' as 'none' | 'pass' | 'drivenPass' | 'lob' | 'shot' | 'finesse' | 'chip',
    actionTimer: 0,
    actionDuration: 0,
    actionContactTime: 0,
    actionImpactFired: false,
    actionCharge: 0,
    actionIsVolley: false,
    isChargingShot: false,
    isChargingPass: false,
    isChargingLob: false,
    passStyleDriven: false,
    shotCharge: 0,
    shotStyle: 'none' as ShotStyle,
    kickCooldown: 0,
    stepAudioTimer: 0,
    lastActionLabel: '',
    lastActionLabelTimer: 0,
    camPunch: 0,
    // Ball physics & spin
    prevBallPos: new THREE.Vector3(0, 0.22, 4.4),
    ballPos: new THREE.Vector3(0, 0.22, 4.4),
    ballVel: new THREE.Vector3(0, 0, 0),
    ballSpinY: 0, // Magnus lateral curve (rad/s)
    ballTopspin: 0, // Downward Magnus dip (m/s^2) so charged shots dip over the wall!
    ballBackspin: 0, // Top/back spin for chip & lob check
    ballControlled: true,
    ballResetTimer: 0,
    ballShotInFlight: false,
    // Outside-the-box Free-Kick Shooting drill state (5-man wall, 22-28 yds, 30° angled 3-step run-up)
    shotRoundTouches: 0,
    shotTouchAccum: 0,
    shotPassState: 'waiting' as 'waiting' | 'incoming' | 'live',
    shotPassPace: 'soft' as 'soft' | 'fast',
    shotPassIsAerial: false,
    shootYards: 24,
    shootBallX: 0,
    shootBallZ: -41.5 + 24 * METERS_PER_YARD,
    shootWallX: 0.65,
    shootWallZ: -41.5 + 24 * METERS_PER_YARD - 9.144,
    shootAimOffset: 0, // Lateral aim target X at goal line (-3.4..+3.4)
    shootRunupActive: false,
    shootRunupTimer: 0,
    shootRunupStartX: 1.5,
    shootRunupStartZ: -16.8,
    shootRunupCtrlX: 1.4,
    shootRunupCtrlZ: -18.5,
    shootRunupPlantX: -0.34,
    shootRunupPlantZ: -19.5,
    shootPendingKind: 'shot' as 'shot' | 'finesse' | 'chip',
    shootPendingCharge: 0.7,
    shootPendingFired: false,
    shootPanelsHit: 0,
    shootShotsTaken: 0,
    shootTargetLocked: false,
    shootTargetY: 1.98,
    shootAimHeight: 'top' as 'low' | 'mid' | 'top',
    shootVerticalTilt: 0, // -1 up (top corners) .. +1 down (bottom corners)
    // Forgiving 0.45s Volley Input Buffer
    volleyBufferTimer: 0,
    volleyBufferKind: 'shot' as 'shot' | 'finesse' | 'chip',
    volleyBufferCharge: 0.72,
    volleyBufferTargetY: 1.96,
    volleyBufferAimX: 0,
    wallSide: -1 as -1 | 1,
    coachPassTimer: 0.75,
    coachPassSide: 1 as -1 | 1,
    coachPassX: 9.2,
    coachPassZ: SHOOTING_LINE_Z + 2.8,
    coachKickTimer: 0,
    // Long Passing Drill state
    longPassPhase: 'waiting' as LongPassPhase,
    longPassCoachX: -1.5,
    longPassCoachZ: LONG_PASS_COACH_Z_BASE,
    longPassCoachTargetX: -1.5,
    longPassCoachTargetZ: LONG_PASS_COACH_Z_BASE,
    longPassMinDist: 16.0,
    longPassDistanceM: 22,
    longPassStageIdx: 0,
    longPassCoachShuffling: false,
    longPassCoachControlled: false,
    longPassCoachControlTimer: 0,
    longPassCoachTrapType: 'none' as 'none' | 'foot' | 'chest',
    longPassCoachPendingEarned: 0,
    longPassCoachPendingBullseye: false,
    longPassCoachTrapY: 0.22,
    longPassLandX: 0,
    longPassLandZ: LONG_PASS_PLAYER_Z,
    longPassTimer: 0.85,
    longPassFlightTime: 1.25,
    longPassElapsed: 0,
    longPassIsWide: false,
    longPassIsHigh: false,
    longPassTooClose: false,
    longPassReturnType: 'none' as 'none' | 'pass' | 'drivenPass' | 'lob',
    longPassReturnTooClose: false,
    longPassBouncedCount: 0,
    longPassWarnCooldown: 0,
    // Target Passing Drill state (chase missed balls & reset at designated spot)
    passingPhase: 'ready' as PassingPhase,
    passingAttemptFromSpot: true,
    passingLastMissedByPost: false,
    // Aerial Heading Drill state (on South Goal z = +41.5)
    headingPhase: 'waiting' as HeadingPhase,
    headingCornerSide: 1 as -1 | 1,
    headingCrossPace: 'fast' as 'slow' | 'fast',
    headingCoachX: HEADING_CORNER_X,
    headingCoachZ: HEADING_CORNER_Z,
    headingTargetX: 0,
    headingTargetZ: 32.0,
    headingTimer: 0.9,
    headingFlightTime: 1.28,
    headingElapsed: 0,
    // Aerial Header Targeting & Jump/Neck-Snap Animation System
    headerActive: false,
    headerReady: false,
    headerTimer: 0,
    headerDuration: HEADER_DURATION,
    headerContactTime: 0.28,
    headerImpactFired: false,
    headerTriggerKind: 'shoot' as 'shoot' | 'pass' | 'clear',
    headerStartX: 0,
    headerStartZ: 0,
    headerTargetX: 0,
    headerTargetY: 1.95,
    headerTargetZ: 0,
    headerAimX: 0,
    headerAimZ: 1,
    headerPeakJump: 0.55,
    // Goalkeeper Shot-Stopping Drill state
    gkPhase: 'rest' as GkPhase,
    gkPhaseTimer: 1.5,
    gkCoachX: GK_SHOOT_SPOT[0],
    gkCoachZ: GK_SHOOT_SPOT[2],
    gkCoachBallReady: false,
    gkPileCount: 9,
    gkActiveCannon: -1 as -1 | 0 | 1 | 2,
    gkSaves: 0,
    gkConceded: 0,
    gkShotsFired: 0,
    gkDiveActive: false,
    gkDiveDir: 0, // -1 = world -X (screen right), +1 = world +X (screen left), 0 = standing sprawl/parry
    gkDiveTimer: 0,
    gkDiveCooldown: 0,
    gkHighReach: false,
    // Coach (with matching articulated locomotion kinematics)
    coachPos: new THREE.Vector3(6.2, 0, 7.5),
    coachRotY: -0.7,
    coachSpeed: 0,
    coachSmoothedLeanX: 0,
    coachIdlePhase: 0,
    coachAnimPhase: 0,
    coachGestureTimer: 0,
    // Free-roam camera control (Right Stick orbit + RS-click recenter)
    camYaw: 0,
    camPitchOffset: 0,
    camRecentering: false,
    camRecenterTargetYaw: 0,
    lastRsClick: false,
    // Drill state
    activeMode: 'free' as ActiveMode,
    drillTimer: 0,
    drillProgress: 0,
    drillTarget: 0,
    drillScore: 0,
    combo: 0,
    conesClipped: 0,
    coneHitCooldown: 0,
    coneFlashTimer: 0,
    shootLineWarnCooldown: 0,
    hitCorners: [false, false, false, false],
    drillBestScores: {...initialBestScores} as Record<DrillId, number>,
    drillMedals: {...initialMedals} as Record<DrillId, MedalTier>,
    nearbyStation: null as DrillId | null,
    coachMessage: `${activePlayer.name} (${activePlayer.position} · OVR ${currentOverall}) ready at ${profile.campName}!`,
    coachTone: 'neutral' as 'neutral' | 'positive' | 'warn',
    // Edge detectors
    lastKickTap: 0,
    lastPassTap: 0,
    lastInteractTap: 0,
    lastEscPressed: false,
    lastPassHeld: false,
    lastLobHeld: false,
    lastShotHeld: false,
    lastInteractPressed: false,
    lastResetPressed: false,
    gamepadConnected: false,
    lastHudPush: 0,
    lastCommandNonce: -1,
    lastResult: null as DrillSummary | null,
    hasShownVictory: false,
  });

  const assistOnRef = useRef(assistOn);
  assistOnRef.current = assistOn;
  const ovrRef = useRef(currentOverall);
  ovrRef.current = currentOverall;
  const activePlayerRef = useRef(activePlayer);
  activePlayerRef.current = activePlayer;
  const isPausedRef = useRef(
    isGameMenuOpen || isHowToPlayOpen || isDrillPickerOpen || gameState.status !== 'PLAYING',
  );
  const wasPausedRef = useRef(isPausedRef.current);
  isPausedRef.current =
    isGameMenuOpen || isHowToPlayOpen || isDrillPickerOpen || gameState.status !== 'PLAYING';
  const resultBannerOpenRef = useRef(isResultBannerOpen);
  const wasResultOpenRef = useRef(isResultBannerOpen);
  resultBannerOpenRef.current = isResultBannerOpen;

  useEffect(() => {
    setShowWorldLabels(
      gameState.status === 'PLAYING' &&
        !isGameMenuOpen &&
        !isHowToPlayOpen &&
        !isDrillPickerOpen &&
        !isResultBannerOpen,
    );
  }, [gameState.status, isGameMenuOpen, isHowToPlayOpen, isDrillPickerOpen, isResultBannerOpen]);

  const spawnBurst = useCallback(
    (x: number, y: number, z: number, color: string, count = 12, speed = 4.5) => {
      const pool = particlePool.current;
      let spawned = 0;
      for (let i = 0; i < pool.length && spawned < count; i++) {
        const p = pool[i];
        if (!p.active) {
          p.active = true;
          p.x = x;
          p.y = y;
          p.z = z;
          const ang = Math.random() * Math.PI * 2;
          const spd = (0.4 + Math.random() * 0.8) * speed;
          p.vx = Math.cos(ang) * spd;
          p.vy = 1.6 + Math.random() * 3.8;
          p.vz = Math.sin(ang) * spd;
          p.life = 0;
          p.maxLife = 0.4 + Math.random() * 0.45;
          p.size = 0.08 + Math.random() * 0.09;
          p.color = color;
          spawned++;
        }
      }
    },
    [],
  );

  const pushHud = useCallback(
    (force = false) => {
      const now = performance.now();
      const s = simRef.current;
      if (!force && now - s.lastHudPush < 90) return;
      s.lastHudPush = now;
      onHudUpdate({
        activeMode: s.activeMode,
        drillTimer: Math.max(0, s.drillTimer),
        drillProgress: s.drillProgress,
        drillTarget: s.drillTarget,
        drillScore: s.drillScore,
        combo: s.combo,
        conesClipped: s.conesClipped,
        shotTouches: s.shotRoundTouches,
        shotPassStatus: s.shotPassState,
        shotPassPace: s.shotPassPace,
        shotPassIsAerial: s.shotPassIsAerial,
        shootYardage: s.shootYards,
        shootPanelsHit: s.shootPanelsHit,
        shootRunupActive: s.shootRunupActive,
        shootTargetLocked: s.shootTargetLocked,
        shootAimHeight: s.shootAimHeight,
        volleyBuffered: s.volleyBufferTimer > 0,
        longPassPhase: s.longPassPhase,
        longPassTooClose: s.longPassTooClose,
        longPassDistanceM: s.longPassDistanceM,
        longPassMinDistM: s.longPassMinDist,
        passingPhase: s.passingPhase,
        headingPhase: s.headingPhase,
        headingCrossPace: s.headingCrossPace,
        headerReady: s.headerReady,
        gkPhase: s.gkPhase,
        gkSaves: s.gkSaves,
        gkConceded: s.gkConceded,
        gkActiveCannon: s.gkActiveCannon,
        trapSurface: s.headerActive
          ? 'HEADER'
          : s.trapRecoilTimer > 0
            ? s.trapRecoilSurface
            : s.trapAnticipateActive
              ? s.trapAnticipateSurface
              : 'NONE',
        dribbleState: s.dribbleState,
        nearbyStation: s.nearbyStation,
        coachMessage: s.coachMessage,
        coachTone: s.coachTone,
        kickCharge:
          s.isChargingShot || s.isChargingPass || s.isChargingLob ? s.shotCharge : 0,
        isChargingShot: s.isChargingShot || s.isChargingPass || s.isChargingLob,
        shotStyle: s.shotStyle,
        isSprinting:
          !s.isControlledSprint &&
          Math.hypot(s.playerVelX, s.playerVelZ) > getConfig('playerSpeed') + 1.5,
        isControlledSprint: s.isControlledSprint,
        lastActionLabel: s.lastActionLabelTimer > 0 ? s.lastActionLabel : '',
        gamepadConnected: s.gamepadConnected,
        drillBestScores: {...s.drillBestScores},
        drillMedals: {...s.drillMedals},
        lastResult: s.lastResult,
      });
    },
    [onHudUpdate],
  );

  const placePlayerAndBall = useCallback(
    (px: number, pz: number, rotY: number, bx: number, bz: number) => {
      const s = simRef.current;
      s.playerPos.set(px, 0, pz);
      s.playerRotY = rotY;
      s.playerVelX = 0;
      s.playerVelZ = 0;
      const body = playerBodyRef.current;
      if (body && isBodyAlive(body)) {
        body.setTranslation({x: px, y: 0.02, z: pz}, true);
        body.setLinvel({x: 0, y: 0, z: 0}, true);
        body.setAngvel({x: 0, y: 0, z: 0}, true);
      }
      if (playerVisualRef.current) {
        playerVisualRef.current.rotation.y = rotY;
      }
      s.prevBallPos.set(bx, getConfig('ballRadius'), bz);
      s.ballPos.set(bx, getConfig('ballRadius'), bz);
      s.ballVel.set(0, 0, 0);
      s.ballSpinY = 0;
      s.ballTopspin = 0;
      s.ballBackspin = 0;
      s.ballControlled = Math.hypot(px - bx, pz - bz) < 2.2;
      s.ballResetTimer = 0;
      s.ballShotInFlight = false;
      s.actionKind = 'none';
      s.actionTimer = 0;
      s.isChargingShot = false;
      s.isChargingPass = false;
      s.isChargingLob = false;
      s.shotCharge = 0;
      s.shotStyle = 'none';
      s.dribbleAnimKind = 'none';
      s.dribbleAnimTimer = 0;
      s.trapAnticipateActive = false;
      s.trapAnticipateSurface = 'NONE';
      s.trapRecoilTimer = 0;
      s.trapRecoilSurface = 'NONE';
      s.headerActive = false;
      s.headerReady = false;
      s.headerTimer = 0;
      s.volleyBufferTimer = 0;
      if (playerVisualRef.current) {
        playerVisualRef.current.position.y = 0;
      }
      if (ballRef.current) {
        ballRef.current.position.set(bx, getConfig('ballRadius'), bz);
      }
    },
    [],
  );

  // Sets up a Long Passing Drill round: coach stays in the central vertical lane
  // (x in [-5.8, +1.8] — clear of mini-goals at x >= 5.5 and slalom cones at x <= -11.5!)
  // and gradually retreats farther north every round (~22m -> ~30m -> ~38m -> ~46.5m -> ~55m).
  const prepareLongPassRound = useCallback(
    (roundIdx: number, customTone?: 'neutral' | 'positive' | 'warn') => {
      const s = simRef.current;
      const stageIdx = Math.min(LONG_PASS_STAGES.length - 1, Math.max(0, roundIdx));
      const stage = LONG_PASS_STAGES[stageIdx];
      const coachX = stageIdx === 0 ? -1.5 : -5.4 + Math.random() * 6.8;
      const coachZ = stage.coachZ;
      const minDist = stage.minDist;

      // 42% wide deliveries (~2.8 - 4.8m left/right), 58% close deliveries (~0 - 1.6m)
      const isWide = stageIdx > 0 && Math.random() < 0.42;
      const wideSide = Math.random() < 0.5 ? -1 : 1;
      const targetOffsetX = isWide
        ? wideSide * (2.8 + Math.random() * 2.0)
        : (Math.random() - 0.5) * 2.6;
      const targetOffsetZ = (Math.random() - 0.5) * 2.2;

      const basePx = -1.5;
      const basePz = LONG_PASS_PLAYER_Z;
      const landX = THREE.MathUtils.clamp(basePx + targetOffsetX, -8.5, 4.5);
      const landZ = THREE.MathUtils.clamp(
        basePz + targetOffsetZ,
        coachZ + minDist + 3.2,
        30.5,
      );

      // Realistic flight time tied directly to distance & height:
      // Deeper stages stay crisp (driven ~20–24 m/s, high hanging balls ~15–17 m/s).
      const horizDist = Math.hypot(landX - coachX, landZ - coachZ);
      const distanceM = Math.round(Math.hypot(basePx - coachX, basePz - coachZ));
      const isHighBall = Math.random() < 0.34;
      const horizSpeed = isHighBall
        ? 15.2 + Math.random() * 1.8
        : 20.5 + Math.random() * 3.2;
      const flightTime = THREE.MathUtils.clamp(
        horizDist / horizSpeed,
        0.95,
        isHighBall ? 2.65 : 2.15,
      );

      const moveDist =
        roundIdx === 0
          ? 0
          : Math.hypot(coachX - s.coachPos.x, coachZ - s.coachPos.z);

      s.longPassStageIdx = stageIdx;
      s.longPassMinDist = minDist;
      s.longPassDistanceM = distanceM;
      setLongPassMinDistLabel(Math.round(minDist));
      s.longPassCoachX = coachX;
      s.longPassCoachZ = coachZ;
      s.longPassCoachTargetX = coachX;
      s.longPassCoachTargetZ = coachZ;
      s.longPassCoachShuffling = false;
      s.longPassCoachControlled = false;
      s.longPassCoachControlTimer = 0;
      s.longPassCoachTrapType = 'none';
      s.longPassCoachPendingEarned = 0;
      s.longPassCoachPendingBullseye = false;
      s.longPassCoachTrapY = getConfig('ballRadius');
      s.longPassLandX = landX;
      s.longPassLandZ = landZ;
      s.longPassIsWide = isWide;
      s.longPassIsHigh = isHighBall;
      s.longPassPhase = 'waiting';
      // Give coach a natural beat to visibly jog back to the new farther distance marker!
      s.longPassTimer =
        roundIdx === 0
          ? 0.7
          : 0.75 + Math.min(0.95, moveDist * 0.085);
      s.longPassFlightTime = flightTime;
      s.longPassElapsed = 0;
      s.longPassReturnType = 'none';
      s.longPassReturnTooClose = false;
      s.longPassTooClose = false;
      s.longPassBouncedCount = 0;

      s.coachKickTimer = 0;
      s.coachTone = customTone ?? 'neutral';
      s.coachMessage =
        stageIdx >= 3
          ? `Long test (${distanceM}m)! Coach backed deep — hold A / RB+A / X longer!`
          : isHighBall
            ? `Round ${stageIdx + 1} (${distanceM}m): High ball coming — trap & return behind ${minDist}m!`
            : isWide
              ? `Round ${stageIdx + 1} (${distanceM}m): Wide ball — stride across & return behind ${minDist}m!`
              : `Round ${stageIdx + 1} (${distanceM}m): Stay behind ${minDist}m & play it back!`;

      s.trapAnticipateActive = false;
      s.trapRecoilTimer = 0;
      s.headerActive = false;
      s.headerReady = false;
      s.actionKind = 'none';
      s.actionTimer = 0;
      s.isChargingShot = false;
      s.isChargingPass = false;
      s.isChargingLob = false;
      s.ballControlled = false;
      s.ballShotInFlight = false;
      s.ballResetTimer = 0;
      s.ballVel.set(0, 0, 0);
      s.ballSpinY = 0;
      s.ballTopspin = 0;
      s.ballBackspin = 0;

      if (roundIdx === 0) {
        s.coachPos.set(coachX, 0, coachZ);
        s.coachRotY = Math.atan2(landX - coachX, landZ - coachZ) + Math.PI;
        if (coachRef.current) {
          coachRef.current.position.set(coachX, 0, coachZ);
          coachRef.current.rotation.y = s.coachRotY;
        }
        const body = playerBodyRef.current;
        if (body && isBodyAlive(body)) {
          body.setTranslation({x: basePx, y: 0.02, z: basePz}, true);
          body.setLinvel({x: 0, y: 0, z: 0}, true);
        }
        s.playerPos.set(basePx, 0, basePz);
        s.playerRotY = 0;
      }

      // Place ball visibly at the coach's live position while he retreats into place
      s.prevBallPos.set(s.coachPos.x, getConfig('ballRadius'), s.coachPos.z + 1.05);
      s.ballPos.set(s.coachPos.x, getConfig('ballRadius'), s.coachPos.z + 1.05);
      if (ballRef.current) {
        ballRef.current.position.copy(s.ballPos);
      }
      pushHud(true);
    },
    [pushHud],
  );

  // Sets up an outside-the-box Free-Kick Shooting round (22–28 yds out, 5-man wheeled wall 10 yds ahead,
  // coach passes from left/right flank behind the line; player either controls & takes a run-up touch
  // or times their angled 3-step run-up right as the pass arrives in stride!).
  const prepareShootingRound = useCallback(
    (roundIdx: number, customTone?: 'neutral' | 'positive' | 'warn') => {
      const s = simRef.current;
      const yards = roundIdx === 0 ? 24 : 22 + Math.floor(Math.random() * 7);
      const distMeters = yards * METERS_PER_YARD;
      const spotX = roundIdx === 0 ? -0.35 : (Math.random() - 0.5) * 4.0;
      const spotZ = PITCH.GOAL_Z + distMeters;

      // 5-man wall sits 10 yards (9.144m) ahead of the shooting spot
      const wallZ = spotZ - 9.144;
      const wallSide: -1 | 1 = roundIdx % 2 === 0 ? -1 : 1;
      const frac = (spotZ - wallZ) / Math.max(distMeters, 1);
      const targetCenterX = spotX + (0 - spotX) * frac;
      const wallX = targetCenterX + wallSide * 0.65;

      // Position player at a 30° angle behind and to the right of the shooting spot
      const startX = spotX + Math.sin(APPROACH_ANGLE_RAD) * APPROACH_DIST;
      const startZ = spotZ + Math.cos(APPROACH_ANGLE_RAD) * APPROACH_DIST;
      const startRotY = Math.atan2(spotX - startX, spotZ - startZ) + Math.PI;

      // Coach alternates left & right flanks slightly behind the shooting line to play the pass in
      const passSide: -1 | 1 = roundIdx % 2 === 0 ? -1 : 1;
      const coachX = spotX + passSide * 7.8;
      const coachZ = spotZ + 0.55;
      const ballStartX = coachX - passSide * 0.85;
      const ballStartZ = coachZ - 0.1;

      s.shootYards = yards;
      s.shootBallX = spotX;
      s.shootBallZ = spotZ;
      s.shootWallX = wallX;
      s.shootWallZ = wallZ;
      s.wallSide = wallSide;
      // Default aim straight onto the center X of the first remaining intact blue corner panel
      // (preferring the open side away from the 5-man wall for an immediately inviting shot line!)
      const preferredOrder = wallSide < 0 ? [1, 3, 0, 2] : [0, 2, 1, 3];
      const nextPanelIdx = preferredOrder.find((idx) => !s.hitCorners[idx]) ?? 0;
      s.shootAimOffset = CORNER_PANEL_LOCAL[nextPanelIdx][0];
      s.shootTargetY = CORNER_PANEL_LOCAL[nextPanelIdx][1];
      s.shootAimHeight = classifyAimHeight(s.shootTargetY);
      s.shootVerticalTilt = 0;
      s.shootTargetLocked = true;
      s.shootRunupActive = false;
      s.volleyBufferTimer = 0;
      s.shootRunupTimer = 0;
      s.shootRunupStartX = startX;
      s.shootRunupStartZ = startZ;
      s.shootRunupCtrlX = startX + 0.55;
      s.shootRunupCtrlZ = (startZ + spotZ) * 0.5;
      s.shootRunupPlantX = spotX - 0.34;
      s.shootRunupPlantZ = spotZ + 0.14;
      s.shootPendingFired = false;

      s.coachPassSide = passSide;
      s.coachPassX = coachX;
      s.coachPassZ = coachZ;
      s.coachPassTimer = 0.55;
      s.coachKickTimer = 0;
      s.shotPassState = 'waiting';
      s.shotPassPace = Math.random() < 0.5 ? 'soft' : 'fast';
      s.shotPassIsAerial = false;
      s.shotRoundTouches = 0;
      s.shotTouchAccum = 0;
      s.coachPos.set(coachX, 0, coachZ);
      s.coachRotY = Math.atan2(spotX - coachX, spotZ - coachZ) + Math.PI;

      s.coachTone = customTone ?? 'neutral';
      s.coachMessage =
        roundIdx === 0
          ? `${yards} yds! Coach passes in — control & strike, or time B / Space in stride!`
          : `${yards} yds · Wall ${wallSide < 0 ? 'left' : 'right'} — hold B for top corners, RB+B to curl!`;

      setShootWallState({pos: [wallX, 0, wallZ], yards});
      if (wallRef.current) {
        wallRef.current.position.set(wallX, 0, wallZ);
      }

      placePlayerAndBall(startX, startZ, startRotY, ballStartX, ballStartZ);
      s.ballControlled = false;
      s.ballShotInFlight = false;
      s.ballResetTimer = 0;
      s.ballVel.set(0, 0, 0);
      if (coachRef.current) {
        coachRef.current.position.set(coachX, 0, coachZ);
        coachRef.current.rotation.y = s.coachRotY;
      }
      pushHud(true);
    },
    [placePlayerAndBall, pushHud],
  );

  // Sets up an Aerial Heading Drill round on the SOUTH goal (z = +41.5).
  // Coach crosses from either the left or right corner flag with varied fast/slow delivery pace!
  const prepareHeadingRound = useCallback(
    (roundIdx: number, customTone?: 'neutral' | 'positive' | 'warn') => {
      const s = simRef.current;
      const side: -1 | 1 =
        roundIdx === 0 ? -1 : roundIdx % 2 === 1 ? 1 : -1;
      const coachX = side * (HEADING_CORNER_X - Math.random() * 1.4);
      const coachZ = HEADING_CORNER_Z - Math.random() * 1.5;
      const crossPace: 'slow' | 'fast' = Math.random() < 0.5 ? 'fast' : 'slow';

      // Reset player position smoothly near the top of the six-yard attacking corridor so crosses
      // NEVER drop far behind them, while still allowing varied lateral & depth runs!
      const spawnX = roundIdx === 0 ? 0 : (Math.random() - 0.5) * 2.2;
      const spawnZ = 31.0;
      const body = playerBodyRef.current;
      const playerRefX = roundIdx === 0 ? spawnX : THREE.MathUtils.clamp(s.playerPos.x, -3.2, 3.2);
      const playerRefZ = roundIdx === 0 ? spawnZ : THREE.MathUtils.clamp(s.playerPos.z, 29.8, 33.4);

      // Always deliver the cross slightly AHEAD of the player (toward the South Goal at z=+41.5),
      // so they attack forward into the ball instead of twisting backward behind them!
      const targetX = THREE.MathUtils.clamp(playerRefX + (Math.random() - 0.5) * 2.8, -3.4, 3.4);
      const targetZ = THREE.MathUtils.clamp(
        playerRefZ + 1.4 + Math.random() * 1.4,
        HEADING_BOX_Z_MIN,
        HEADING_BOX_Z_MAX,
      );

      s.headingCornerSide = side;
      s.headingCrossPace = crossPace;
      s.headingCoachX = coachX;
      s.headingCoachZ = coachZ;
      s.headingTargetX = targetX;
      s.headingTargetZ = targetZ;
      s.headingPhase = 'waiting';
      s.headingTimer = 0.72 + Math.random() * 0.28;
      // Fast whipped cross arrives ~1.22–1.38s; slower hanging cross ~1.62–1.88s
      s.headingFlightTime =
        crossPace === 'fast' ? 1.22 + Math.random() * 0.16 : 1.62 + Math.random() * 0.26;
      s.headingElapsed = 0;

      s.coachPos.set(coachX, 0, coachZ);
      s.coachRotY = Math.atan2(targetX - coachX, targetZ - coachZ) + Math.PI;
      s.coachKickTimer = 0;
      s.coachTone = customTone ?? 'neutral';
      s.coachMessage =
        crossPace === 'fast'
          ? `Whipped cross from the ${side < 0 ? 'west' : 'east'} corner — attack the ring & press B / Space!`
          : `Hanging cross from the ${side < 0 ? 'west' : 'east'} corner — step forward & meet it!`;

      const startX = coachX - side * 0.9;
      const startZ = coachZ - 0.4;
      s.prevBallPos.set(startX, getConfig('ballRadius'), startZ);
      s.ballPos.set(startX, getConfig('ballRadius'), startZ);
      s.ballVel.set(0, 0, 0);
      s.ballSpinY = 0;
      s.ballTopspin = 0;
      s.ballBackspin = 0;
      s.ballControlled = false;
      s.ballShotInFlight = false;
      s.ballResetTimer = 0;
      s.trapAnticipateActive = false;
      s.trapRecoilTimer = 0;
      s.headerActive = false;
      s.headerReady = false;
      s.actionKind = 'none';
      s.actionTimer = 0;
      s.isChargingShot = false;
      s.isChargingPass = false;
      s.isChargingLob = false;

      if (roundIdx === 0 || s.playerPos.z > 35.8 || s.playerPos.z < 27.5 || Math.abs(s.playerPos.x) > 6.5) {
        if (body && isBodyAlive(body)) {
          body.setTranslation({x: spawnX, y: 0.02, z: spawnZ}, true);
          body.setLinvel({x: 0, y: 0, z: 0}, true);
        }
        s.playerPos.set(spawnX, 0, spawnZ);
        s.playerRotY = Math.PI; // Facing South Goal (+Z)
        if (playerVisualRef.current) {
          playerVisualRef.current.rotation.y = Math.PI;
          playerVisualRef.current.position.y = 0;
        }
      }

      if (coachRef.current) {
        coachRef.current.position.set(coachX, 0, coachZ);
        coachRef.current.rotation.y = s.coachRotY;
      }
      if (ballRef.current) {
        ballRef.current.position.copy(s.ballPos);
      }
      pushHud(true);
    },
    [pushHud],
  );

  // Spawns a live shot from either the Coach (pulling directly from the ball pile!) or one of the 3 launchers
  const spawnGkBarrageShot = useCallback(
    (source: 'coach' | 'cannon', cannonIdx: 0 | 1 | 2 = 1) => {
      const s = simRef.current;
      const pool = gkBallsRef.current;
      let slot = pool.find((b) => !b.active);
      if (!slot) slot = pool[0];

      const ballR = getConfig('ballRadius');
      let startX = s.gkCoachX;
      let startY = ballR;
      let startZ = s.gkCoachZ - 0.72;
      if (source === 'cannon') {
        const cp = GK_CANNON_POSITIONS[cannonIdx];
        startX = cp[0];
        startY = 1.04; // Dual-wheel discharge height!
        startZ = cp[2] - 0.45;
        cannonFlashRefs.current[cannonIdx].current = 1.0;
      } else {
        s.coachKickTimer = 0.45;
        s.gkCoachBallReady = false;
        if (gkCoachBallRef.current) gkCoachBallRef.current.visible = false;
      }

      // Target reachable goal opening (x: -3.05..+3.05, y: 0.28..2.02) with mild OVR difficulty scaling
      const ovrNorm = getOvrNorm(ovrRef.current);
      const aimX = (Math.random() - 0.5) * 6.0;
      const aimY = 0.3 + Math.random() * 1.72;
      const goalZ = PITCH.GOAL_Z;
      const dist = Math.hypot(aimX - startX, goalZ - startZ);
      const baseSpd =
        source === 'cannon'
          ? THREE.MathUtils.lerp(18.8, 15.8, ovrNorm)
          : THREE.MathUtils.lerp(17.2, 14.4, ovrNorm);
      const flightT = THREE.MathUtils.clamp(dist / baseSpd, 0.72, 1.38);
      const g = getConfig('gravity');
      // Air drag compensation factor (~exp(0.09*T)) so shots arrive cleanly inside goal frame
      const dragComp = Math.exp(0.09 * flightT);
      const vx = ((aimX - startX) / flightT) * dragComp;
      const vz = ((goalZ - startZ) / flightT) * dragComp;
      const vy = (aimY - startY - 0.5 * g * flightT * flightT) / flightT;

      slot.active = true;
      slot.resolved = false;
      slot.source = source;
      slot.x = startX;
      slot.y = startY;
      slot.z = startZ;
      slot.prevX = startX;
      slot.prevY = startY;
      slot.prevZ = startZ;
      slot.vx = vx;
      slot.vy = vy;
      slot.vz = vz;
      slot.spinY = (Math.random() - 0.5) * (source === 'cannon' ? 0.9 : 0.6);
      slot.life = 0;

      s.gkShotsFired += 1;
      gameAudio.playMeleePunch();
      spawnBurst(
        startX,
        startY,
        startZ,
        source === 'cannon' ? '#ef4444' : '#fde047',
        source === 'cannon' ? 14 : 8,
        source === 'cannon' ? 4.2 : 2.6,
      );
    },
    [spawnBurst],
  );

  const resetGkBalls = useCallback(() => {
    for (let i = 0; i < gkBallsRef.current.length; i++) {
      gkBallsRef.current[i].active = false;
      gkBallsRef.current[i].resolved = false;
      const m = gkBallRefs.current[i];
      if (m) m.visible = false;
    }
    cannonFlash0.current = 0;
    cannonFlash1.current = 0;
    cannonFlash2.current = 0;
    if (gkCoachBallRef.current) gkCoachBallRef.current.visible = false;
    setGkArmedCannon(-1);
  }, []);

  const startDrill = useCallback(
    (drillId: DrillId) => {
      const player = activePlayerRef.current;
      const lockLabel = getDrillLockLabel(drillId, player.position);
      if (lockLabel) {
        const s = simRef.current;
        s.coachMessage =
          drillId === 'gkSave'
            ? `Only Goalkeepers can enter the GK Shot Stopper drill!`
            : player.position === 'GK'
              ? `${player.name} (GK) trains Passing, Long Passing & GK Saves.`
              : `${player.name} (CB) has Shooting drills locked — pick another station!`;
        s.coachTone = 'warn';
        gameAudio.playErrorBuzz();
        pushHud(true);
        return;
      }
      const meta = DRILL_STATIONS[drillId];
      const s = simRef.current;
      resetGkBalls();
      s.activeMode = drillId;
      s.camYaw = 0;
      s.camPitchOffset = 0;
      s.camRecentering = false;
      s.drillTimer = getDrillDuration(drillId, assistOnRef.current, ovrRef.current);
      s.drillProgress = 0;
      s.drillTarget = meta.targetCount;
      s.drillScore = 0;
      s.combo = 0;
      s.conesClipped = 0;
      s.coneHitCooldown = 0;
      s.coneFlashTimer = 0;
      s.shootLineWarnCooldown = 0;
      s.longPassWarnCooldown = 0;
      s.hitCorners = [false, false, false, false];
      s.shootPanelsHit = 0;
      s.shootShotsTaken = 0;
      s.coachTone = 'neutral';
      s.lastResult = null;
      if (coneHitRingRef.current) coneHitRingRef.current.visible = false;
      setHitCorners([false, false, false, false]);
      setActiveMode(drillId);
      setActiveStepIdx(0);

      if (drillId === 'shooting') {
        prepareShootingRound(0, 'neutral');
      } else if (drillId === 'longPass') {
        prepareLongPassRound(0, 'neutral');
      } else if (drillId === 'heading') {
        prepareHeadingRound(0, 'neutral');
      } else if (drillId === 'gkSave') {
        s.gkPhase = 'rest';
        s.gkPhaseTimer = 1.35;
        s.gkCoachX = GK_PILE_POS[0] + 0.35;
        s.gkCoachZ = GK_PILE_POS[2] + 0.5;
        s.gkCoachBallReady = false;
        s.gkPileCount = 9;
        setGkPileCount(9);
        s.gkActiveCannon = -1;
        s.gkSaves = 0;
        s.gkConceded = 0;
        s.gkShotsFired = 0;
        s.gkDiveActive = false;
        s.gkDiveDir = 0;
        s.gkDiveTimer = 0;
        s.gkDiveCooldown = 0;
        s.coachPos.set(s.gkCoachX, 0, s.gkCoachZ);
        s.coachRotY = 0; // Facing North Goal (-Z)
        s.coachMessage =
          'Defend for 60s! Coach plays off the ball pile, then a launcher fires right after!';
        placePlayerAndBall(0, GK_LINE_Z, Math.PI, 0, -25.8);
        s.ballControlled = false;
        if (ballRef.current) ballRef.current.position.set(0, -10, 0);
        // Snap camera straight inside the goal mouth so the keeper is crystal-clear from frame 1
        camera.position.set(0, 1.98, -43.42);
        camera.lookAt(0, 0.85, -25.0);
      } else {
        if (drillId === 'passing') {
          s.passingPhase = 'ready';
          s.passingAttemptFromSpot = true;
          s.passingLastMissedByPost = false;
          setPassingSpotCue(false);
        }
        s.coachMessage =
          drillId === 'passing'
            ? 'Hold A / J to weight passes, or RB + A / C + J for a driven ground pass!'
            : 'Use LB (Close), RB (Control), RT (Sprint) — clipping cones docks 25 pts!';
        placePlayerAndBall(
          meta.spawnPos[0],
          meta.spawnPos[2],
          meta.spawnRotY,
          meta.ballSpawnPos[0],
          meta.ballSpawnPos[2],
        );
        // Place coach neatly on the flank out of camera line
        if (drillId === 'dribble') {
          s.coachPos.set(-8.0, 0, 4);
        } else {
          s.coachPos.set(8.5, 0, 11.5);
        }
      }
      gameAudio.playConfirmSelect();
      pushHud(true);
    },
    [
      placePlayerAndBall,
      prepareHeadingRound,
      prepareLongPassRound,
      prepareShootingRound,
      pushHud,
      resetGkBalls,
    ],
  );

  const finishDrill = useCallback(
    (drillId: DrillId, completed: boolean) => {
      const s = simRef.current;
      const meta = DRILL_STATIONS[drillId];
      resetGkBalls();
      const timeBonus =
        completed && drillId !== 'gkSave' ? Math.round(Math.max(0, s.drillTimer) * 6) : 0;
      const cleanDribbleBonus =
        completed && drillId === 'dribble' && s.conesClipped === 0 ? 80 : 0;
      const finalScore = s.drillScore + timeBonus + cleanDribbleBonus;
      const passed =
        drillId === 'gkSave'
          ? finalScore >= meta.bronzeScore
          : completed || finalScore >= meta.bronzeScore;
      const medal = getMedal(drillId, finalScore, passed);

      if (finalScore > s.drillBestScores[drillId]) {
        s.drillBestScores[drillId] = finalScore;
      }
      const tierRank: Record<MedalTier, number> = {NONE: 0, BRONZE: 1, SILVER: 2, GOLD: 3};
      if (tierRank[medal] > tierRank[s.drillMedals[drillId]]) {
        s.drillMedals[drillId] = medal;
      }

      const player = activePlayerRef.current;
      const allowed = getAllowedDrillsForPosition(player.position);
      const totalCampScore = allowed.reduce(
        (acc, d) => acc + (s.drillBestScores[d] ?? 0),
        0,
      );
      const completedCount = allowed.filter((d) => s.drillMedals[d] !== 'NONE').length;
      const remaining = Math.max(0, allowed.length - completedCount);

      const coachQuote =
        cleanDribbleBonus > 0
          ? `Flawless footwork (+80 bonus)! ${remaining > 0 ? `${remaining} drill${remaining > 1 ? 's' : ''} left before final rating.` : 'Concluding training — tallying points!'}`
          : medal === 'GOLD'
            ? `Gold standard! ${remaining > 0 ? `${remaining} drill${remaining > 1 ? 's' : ''} left before rating assessment.` : 'All drills done — tallying final rating!'}`
            : passed
              ? `Recorded! ${remaining > 0 ? `Finish ${remaining} more drill${remaining > 1 ? 's' : ''} to assess OVR.` : 'All drills complete — tallying rating!'}`
              : `Below target — retry this station to lift your camp tally!`;

      const summary: DrillSummary = {
        drillId,
        label: meta.label,
        score: finalScore,
        timeRemaining: Math.max(0, Math.round(s.drillTimer)),
        medal,
        progress: drillId === 'gkSave' ? s.gkSaves : s.drillProgress,
        target: drillId === 'gkSave' ? s.gkSaves + s.gkConceded : meta.targetCount,
        passed,
        coachQuote,
      };
      s.lastResult = summary;
      s.activeMode = 'free';
      s.passingPhase = 'ready';
      setPassingSpotCue(false);
      s.coachMessage = coachQuote;
      s.coachTone = passed ? 'positive' : 'warn';
      setActiveMode('free');

      // OVR does NOT increase inside individual drills — it is assessed ONLY when training concludes!
      setGameState((prev) => {
        const nextLevel = Math.min(allowed.length, Math.max(prev.level, completedCount + 1));
        return {
          ...prev,
          score: totalCampScore,
          level: completedCount >= allowed.length ? allowed.length : nextLevel,
        };
      });

      if (passed) {
        gameAudio.playLevelUpStinger();
        spawnBurst(s.playerPos.x, 1.2, s.playerPos.z, '#facc15', 22, 6.2);
      } else {
        gameAudio.playErrorBuzz();
      }

      onDrillComplete(summary);
      pushHud(true);

      // Conclude the full training session once all unlocked drills for this role are complete!
      if (completedCount === allowed.length && !s.hasShownVictory) {
        s.hasShownVictory = true;
        window.setTimeout(() => {
          setGameState((prev) => ({
            ...prev,
            status: 'VICTORY',
            score: totalCampScore,
            level: allowed.length,
          }));
        }, 1800);
      }
    },
    [onDrillComplete, pushHud, resetGkBalls, setGameState, spawnBurst],
  );

  // React to imperative UI commands (from Pause menu / Result toast)
  useEffect(() => {
    if (!command || command.nonce === simRef.current.lastCommandNonce) return;
    simRef.current.lastCommandNonce = command.nonce;
    if (command.type === 'startDrill' && command.drillId) {
      startDrill(command.drillId);
    } else if (command.type === 'restartDrill') {
      const target =
        simRef.current.activeMode !== 'free'
          ? simRef.current.activeMode
          : command.drillId ?? 'dribble';
      startDrill(target);
    } else if (command.type === 'exitDrill') {
      resetGkBalls();
      simRef.current.activeMode = 'free';
      simRef.current.camYaw = 0;
      simRef.current.camPitchOffset = 0;
      simRef.current.camRecentering = false;
      simRef.current.passingPhase = 'ready';
      setPassingSpotCue(false);
      simRef.current.coachMessage = `Back in open session. Choose any station!`;
      simRef.current.coachTone = 'neutral';
      setActiveMode('free');
      pushHud(true);
    } else if (command.type === 'resetBall') {
      const s = simRef.current;
      if (s.activeMode === 'passing') {
        const meta = DRILL_STATIONS.passing;
        s.passingPhase = 'ready';
        s.passingAttemptFromSpot = true;
        s.passingLastMissedByPost = false;
        setPassingSpotCue(false);
        placePlayerAndBall(
          meta.spawnPos[0],
          meta.spawnPos[2],
          0,
          meta.ballSpawnPos[0],
          meta.ballSpawnPos[2],
        );
        pushHud(true);
      } else {
        placePlayerAndBall(
          s.playerPos.x,
          s.playerPos.z,
          s.playerRotY,
          s.playerPos.x - Math.sin(s.playerRotY) * 1.4,
          s.playerPos.z - Math.cos(s.playerRotY) * 1.4,
        );
      }
    }
  }, [command, placePlayerAndBall, pushHud, resetGkBalls, startDrill]);

  const queueAction = useCallback(
    (
      kind: 'pass' | 'drivenPass' | 'lob' | 'shot' | 'finesse' | 'chip',
      charge = 0.55,
    ) => {
      const s = simRef.current;
      if (s.kickCooldown > 0 || s.actionKind !== 'none') return;

      const isPass = kind === 'pass' || kind === 'drivenPass' || kind === 'lob';
      s.actionKind = kind;
      s.actionTimer = 0;
      s.actionDuration = isPass ? 0.46 : 0.56;
      // Ball moves at the EXACT contact frame!
      s.actionContactTime = isPass ? 0.2 : 0.14;
      s.actionImpactFired = false;
      s.actionCharge = THREE.MathUtils.clamp(charge, 0.15, 1);
      s.actionIsVolley = s.ballPos.y > 0.52;
      s.kickCooldown = isPass ? 0.34 : 0.44;
      s.lastActionLabel =
        kind === 'finesse'
          ? 'FINESSE SHOT'
          : kind === 'chip'
            ? 'CHIP SHOT'
            : kind === 'drivenPass'
              ? 'DRIVEN PASS'
              : kind === 'lob'
                ? 'LOB PASS'
                : kind === 'pass'
                  ? 'GROUND PASS'
                  : s.actionIsVolley
                    ? 'VOLLEY!'
                    : 'POWER SHOT';
      s.lastActionLabelTimer = 1.35;
      pushHud(true);
    },
    [pushHud],
  );

  const fireActionImpact = useCallback(
    (kind: 'pass' | 'drivenPass' | 'lob' | 'shot' | 'finesse' | 'chip', charge: number) => {
      const s = simRef.current;
      // STRICT physical boot-to-ball contact check — NO phantom teleporting or swinging at air!
      const bootX = s.playerPos.x - Math.sin(s.playerRotY) * 0.55;
      const bootZ = s.playerPos.z - Math.cos(s.playerRotY) * 0.55;
      const distFromBoot = Math.hypot(s.ballPos.x - bootX, s.ballPos.z - bootZ);
      const distFromPlayer = Math.hypot(
        s.ballPos.x - s.playerPos.x,
        s.ballPos.z - s.playerPos.z,
      );
      const ovrEase = THREE.MathUtils.lerp(-0.08, 0.25, getOvrNorm(ovrRef.current));
      const maxReach =
        (assistOnRef.current ? 1.85 : touchRef.current.usingTouch ? 1.75 : 1.55) + ovrEase;
      const maxHeight = kind === 'shot' || kind === 'finesse' || kind === 'chip' ? 1.38 : 1.2;

      // In Free-Kick Shooting, after the curved 3-step run-up commits to the ball, be forgiving
      // on reach so players never suffer frustrating post-run-up whiffs!
      const effectiveReach = s.activeMode === 'shooting' ? Math.max(3.6, maxReach) : maxReach;
      const ballInReach =
        (s.ballControlled ||
          distFromBoot <= effectiveReach ||
          distFromPlayer <= effectiveReach) &&
        s.ballPos.y <= maxHeight;

      if (!ballInReach) {
        // Honest whiff: player swung too early, too late, or too far away from the ball!
        s.lastActionLabel = 'MISSED BALL';
        s.lastActionLabelTimer = 0.85;
        if (s.activeMode === 'shooting' || s.activeMode === 'passing' || s.activeMode === 'longPass') {
          s.coachMessage = 'Swing and a miss — move closer & time contact with the ball!';
          s.coachTone = 'warn';
        }
        gameAudio.playCrispClick();
        pushHud(true);
        return;
      }

      if (s.activeMode === 'shooting') {
        s.shotPassState = 'live';
      }
      if (s.activeMode === 'passing') {
        const distSpot = Math.hypot(s.ballPos.x - PASS_SPOT_X, s.ballPos.z - PASS_SPOT_Z);
        s.passingAttemptFromSpot = distSpot <= PASS_SPOT_RADIUS + 0.9;
        s.passingLastMissedByPost = false;
        s.passingPhase = 'inFlight';
        setPassingSpotCue(false);
        if (!s.passingAttemptFromSpot) {
          s.coachMessage = 'Take your attempt from inside the marked passing circle!';
          s.coachTone = 'warn';
        }
        pushHud(true);
      }
      if (s.activeMode === 'longPass') {
        const distFromCoach = Math.hypot(
          s.playerPos.x - s.longPassCoachX,
          s.playerPos.z - s.longPassCoachZ,
        );
        s.longPassReturnTooClose = distFromCoach < s.longPassMinDist;
        if (s.longPassReturnTooClose) {
          s.lastActionLabel = 'TOO CLOSE — NO SCORE';
          s.lastActionLabelTimer = 1.45;
          s.coachMessage = `Too close (<${s.longPassMinDist}m)! Step behind the amber line for a valid long pass.`;
          s.coachTone = 'warn';
          gameAudio.playErrorBuzz();
        }
        if (kind === 'pass' || kind === 'drivenPass' || kind === 'lob') {
          s.longPassReturnType = kind;
        } else {
          s.longPassReturnType = 'lob';
        }
        s.longPassPhase = 'return';
      }

      // Honest player-controlled aim vector matching footballer's true facing (-Z rotated by playerRotY).
      // Minimal aim forgiveness applies ONLY when Assist is ON (or touch) AND already aimed within ~20° of target.
      let dirX = -Math.sin(s.playerRotY);
      let dirZ = -Math.cos(s.playerRotY);
      let power = getConfig('passPower');
      let loft = 0.35;
      s.ballSpinY = 0;
      s.ballTopspin = 0;
      s.ballBackspin = 0;

      const ovrAimBonus = THREE.MathUtils.lerp(0, 0.14, getOvrNorm(ovrRef.current));
      const gentleAssist =
        (touchRef.current.usingTouch ? 0.16 : assistOnRef.current ? 0.22 : 0) + ovrAimBonus;

      if (kind === 'pass' || kind === 'drivenPass') {
        const isDriven = kind === 'drivenPass';
        if (s.activeMode === 'longPass') {
          // Calibrated pro long-range pass power so charged A / RB+A comfortably reaches 22m–55m+
          // while light taps still fall short and max overhits can sail long!
          power = isDriven
            ? 22.0 + charge * 18.0
            : 16.0 + charge * 18.0;
          loft = isDriven
            ? 0.9 + charge * 3.1
            : 1.2 + charge * 4.2;
        } else {
          power = isDriven
            ? 20.5 + charge * 15.0
            : 12.2 + charge * 18.5;
          loft = isDriven ? 0.16 + charge * 0.24 : 0.28 + charge * 0.6;
        }
        if (isDriven || charge > 0.48) {
          const whipSide = dirX >= 0 ? -1 : 1;
          s.ballSpinY = whipSide * (isDriven ? 1.25 + charge * 1.1 : (charge - 0.42) * 1.3);
        }
        if (gentleAssist > 0) {
          let tgtX: number | null = null;
          let tgtZ: number | null = null;
          if (s.activeMode === 'passing') {
            const tgt = PASSING_TARGETS[Math.min(PASSING_TARGETS.length - 1, s.drillProgress)];
            tgtX = tgt.pos[0];
            tgtZ = tgt.pos[2];
          } else if (s.activeMode === 'longPass') {
            tgtX = s.longPassCoachX;
            tgtZ = s.longPassCoachZ;
          }
          if (tgtX !== null && tgtZ !== null) {
            const tx = tgtX - s.ballPos.x;
            const tz = tgtZ - s.ballPos.z;
            const tLen = Math.hypot(tx, tz) || 1;
            const dot = dirX * (tx / tLen) + dirZ * (tz / tLen);
            if (dot > 0.93) {
              dirX = THREE.MathUtils.lerp(dirX, tx / tLen, gentleAssist);
              dirZ = THREE.MathUtils.lerp(dirZ, tz / tLen, gentleAssist);
              const dl = Math.hypot(dirX, dirZ) || 1;
              dirX /= dl;
              dirZ /= dl;
            }
          }
        }
        if (isDriven) {
          s.camPunch = 0.16;
          gameAudio.playMeleePunch();
          spawnBurst(s.ballPos.x, 0.1, s.ballPos.z, '#facc15', 10 + Math.round(charge * 6), 4.0);
        } else {
          gameAudio.playFootstepStone();
          spawnBurst(s.ballPos.x, 0.1, s.ballPos.z, '#93c5fd', 6 + Math.round(charge * 6), 2.8 + charge * 2.0);
        }
      } else if (kind === 'lob') {
        if (s.activeMode === 'longPass') {
          // True long-range diagonal/switch loft reaching up to ~60m when fully charged!
          power = 15.0 + charge * 17.5;
          loft = 6.2 + charge * 5.2;
        } else {
          power = 11.5 + charge * 11.5;
          loft = 5.6 + charge * 4.2;
        }
        s.ballBackspin = 1.6;
        if (gentleAssist > 0) {
          let tgtX: number | null = null;
          let tgtZ: number | null = null;
          if (s.activeMode === 'passing') {
            const tgt = PASSING_TARGETS[Math.min(PASSING_TARGETS.length - 1, s.drillProgress)];
            tgtX = tgt.pos[0];
            tgtZ = tgt.pos[2];
          } else if (s.activeMode === 'longPass') {
            tgtX = s.longPassCoachX;
            tgtZ = s.longPassCoachZ;
          }
          if (tgtX !== null && tgtZ !== null) {
            const tx = tgtX - s.ballPos.x;
            const tz = tgtZ - s.ballPos.z;
            const tLen = Math.hypot(tx, tz) || 1;
            const dot = dirX * (tx / tLen) + dirZ * (tz / tLen);
            if (dot > 0.92) {
              dirX = THREE.MathUtils.lerp(dirX, tx / tLen, gentleAssist);
              dirZ = THREE.MathUtils.lerp(dirZ, tz / tLen, gentleAssist);
              const dl = Math.hypot(dirX, dirZ) || 1;
              dirX /= dl;
              dirZ /= dl;
            }
          }
        }
        gameAudio.playMeleePunch();
        spawnBurst(s.ballPos.x, 0.12, s.ballPos.z, '#bae6fd', 9 + Math.round(charge * 5), 3.6);
      } else if (kind === 'finesse') {
        // Decoupled match-speed Finesse curl (RB + B):
        // Exact solver converges BOTH lateral curve angle AND vertical velocity onto (shootAimOffset, targetY).
        if (s.activeMode === 'shooting') {
          const curlSign = s.wallSide < 0 ? -1 : 1;
          const targetY = s.shootTargetY;
          const isHigh = targetY >= 1.5;
          power = 23.2 + charge * 5.4; // High match pace even for bottom-corner curlers!
          s.ballSpinY = curlSign * (3.5 + charge * 2.1);
          s.ballTopspin = isHigh ? 2.4 + charge * 2.6 : 0;

          const solved = solveExactBallisticShot(
            s.ballPos.x,
            s.ballPos.y,
            s.ballPos.z,
            s.shootAimOffset,
            targetY,
            PITCH.GOAL_Z,
            power,
            s.ballSpinY,
            s.ballTopspin,
            getConfig('gravity'),
          );
          dirX = solved.dirX;
          dirZ = solved.dirZ;
          loft = solved.vY0;
        } else {
          // Free-roam / non-shooting finesse shot with decoupled height toward North Goal if facing it
          const aimNorth = dirZ < -0.35 && s.ballPos.z > PITCH.GOAL_Z + 4;
          const aimSide = dirX >= 0 ? -1 : 1;
          power = 22.8 + charge * 5.2;
          s.ballSpinY = aimSide * (2.6 + charge * 1.9);
          if (aimNorth) {
            const targetY = getShotTargetY(charge, s.shootVerticalTilt);
            const targetX = THREE.MathUtils.clamp(
              s.ballPos.x + (dirX / Math.max(0.25, -dirZ)) * (s.ballPos.z - PITCH.GOAL_Z),
              -(PITCH.GOAL_WIDTH / 2 + GOAL_AIM_MISS_MARGIN),
              PITCH.GOAL_WIDTH / 2 + GOAL_AIM_MISS_MARGIN,
            );
            s.ballTopspin = targetY >= 1.5 ? 2.2 + charge * 2.0 : 0;
            const solved = solveExactBallisticShot(
              s.ballPos.x,
              s.ballPos.y,
              s.ballPos.z,
              targetX,
              targetY,
              PITCH.GOAL_Z,
              power,
              s.ballSpinY,
              s.ballTopspin,
              getConfig('gravity'),
            );
            dirX = solved.dirX;
            dirZ = solved.dirZ;
            loft = solved.vY0;
          } else {
            const isVolley = s.ballPos.y > 0.42;
            loft = isVolley ? 1.8 + charge * 2.4 : 3.2 + charge * 2.4;
            s.ballTopspin = 0;
            dirX -= aimSide * 0.12;
            const dl = Math.hypot(dirX, dirZ) || 1;
            dirX /= dl;
            dirZ /= dl;
          }
        }
        s.camPunch = 0.22 + charge * 0.14;
        gameAudio.playMeleePunch();
        spawnBurst(s.ballPos.x, Math.max(0.18, s.ballPos.y), s.ballPos.z, '#fde047', 12, 4.4);
      } else if (kind === 'chip') {
        if (s.activeMode === 'shooting') {
          const tx = s.shootAimOffset - s.ballPos.x;
          const tz = PITCH.GOAL_Z - s.ballPos.z;
          const tl = Math.hypot(tx, tz) || 1;
          dirX = tx / tl;
          dirZ = tz / tl;
        }
        power = 15.2 + charge * 5.8;
        loft = 7.4 + charge * 2.6;
        s.ballBackspin = 3.2;
        s.camPunch = 0.16;
        gameAudio.playFootstepStone();
        spawnBurst(s.ballPos.x, Math.max(0.16, s.ballPos.y), s.ballPos.z, '#38bdf8', 11, 3.8);
      } else {
        // Decoupled match-speed Shot / Volley (Hold B / Space):
        // Full-power low shots scream straight into the bottom corners at blazing speed WITHOUT flying over the bar;
        // top-corner targets dip cleanly over the 5-man wall and underneath the crossbar!
        if (s.activeMode === 'shooting') {
          const targetY = s.shootTargetY;
          const isHigh = targetY >= 1.5;
          power = 24.0 + charge * 5.8; // Decoupled high match pace for ALL heights!
          s.ballTopspin = isHigh ? 3.2 + charge * 3.0 : 0;
          s.ballSpinY = 0.35 * charge;

          const solved = solveExactBallisticShot(
            s.ballPos.x,
            s.ballPos.y,
            s.ballPos.z,
            s.shootAimOffset,
            targetY,
            PITCH.GOAL_Z,
            power,
            s.ballSpinY,
            s.ballTopspin,
            getConfig('gravity'),
          );
          dirX = solved.dirX;
          dirZ = solved.dirZ;
          loft = solved.vY0;
        } else {
          // Free-roam shooting/volleys toward the North Goal also decouple speed & height cleanly!
          const aimNorth = dirZ < -0.35 && s.ballPos.z > PITCH.GOAL_Z + 4;
          power = 23.4 + charge * 5.6;
          if (aimNorth) {
            const targetY = getShotTargetY(charge, s.shootVerticalTilt);
            const targetX = THREE.MathUtils.clamp(
              s.ballPos.x + (dirX / Math.max(0.25, -dirZ)) * (s.ballPos.z - PITCH.GOAL_Z),
              -(PITCH.GOAL_WIDTH / 2 + GOAL_AIM_MISS_MARGIN),
              PITCH.GOAL_WIDTH / 2 + GOAL_AIM_MISS_MARGIN,
            );
            s.ballTopspin = targetY >= 1.5 ? 2.4 + charge * 2.2 : 0;
            const solved = solveExactBallisticShot(
              s.ballPos.x,
              s.ballPos.y,
              s.ballPos.z,
              targetX,
              targetY,
              PITCH.GOAL_Z,
              power,
              0,
              s.ballTopspin,
              getConfig('gravity'),
            );
            dirX = solved.dirX;
            dirZ = solved.dirZ;
            loft = solved.vY0;
          } else {
            const isVolley = s.ballPos.y > 0.42;
            const targetY = getShotTargetY(charge, s.shootVerticalTilt);
            s.ballTopspin = 0;
            loft = isVolley
              ? THREE.MathUtils.clamp((targetY - s.ballPos.y) * 2.4 + 1.1, -1.6, 4.2)
              : THREE.MathUtils.clamp(targetY * 1.9 + 0.8, 1.4, 5.2);
          }
        }
        s.camPunch = 0.18 + charge * 0.25;
        gameAudio.playMeleePunch();
        spawnBurst(s.ballPos.x, Math.max(0.15, s.ballPos.y), s.ballPos.z, '#86efac', 12 + Math.round(charge * 8), 4.6);
      }

      s.ballVel.set(dirX * power, loft, dirZ * power);
      s.ballControlled = false;
      s.ballShotInFlight = true;
      s.trapAnticipateActive = false;
      s.ballResetTimer =
        s.activeMode === 'passing' || s.activeMode === 'shooting'
          ? 2.4
          : s.activeMode === 'longPass'
            ? 4.0
            : s.activeMode === 'heading'
              ? 2.2
              : 0;
    },
    [pushHud, spawnBurst, touchRef],
  );

  const triggerHeader = useCallback(
    (
      kind: 'shoot' | 'pass' | 'clear',
      intercept: {t: number; x: number; y: number; z: number},
      aimX: number,
      aimZ: number,
    ) => {
      const s = simRef.current;
      if (s.headerActive || s.kickCooldown > 0) return;

      s.headerActive = true;
      s.headerTimer = 0;
      const timeToContact = THREE.MathUtils.clamp(intercept.t, 0.22, 0.42);
      s.headerContactTime = timeToContact;
      s.headerDuration = timeToContact + 0.34;
      s.headerImpactFired = false;
      s.headerTriggerKind = kind;
      s.headerStartX = s.playerPos.x;
      s.headerStartZ = s.playerPos.z;
      s.headerTargetX = intercept.x;
      s.headerTargetY = THREE.MathUtils.clamp(intercept.y, HEADER_MIN_HEIGHT, HEADER_MAX_HEIGHT);
      s.headerTargetZ = intercept.z;
      s.headerPeakJump = THREE.MathUtils.clamp(s.headerTargetY - 1.66, 0.18, 0.88);
      s.headerAimX = aimX;
      s.headerAimZ = aimZ;
      s.kickCooldown = 0.58;
      s.trapAnticipateActive = false;
      s.isChargingShot = false;
      s.isChargingPass = false;
      s.isChargingLob = false;
      s.shotCharge = 0;
      s.shotStyle = 'none';
      s.lastActionLabel =
        kind === 'shoot' ? 'HEADER!' : kind === 'clear' ? 'HEADER CLEAR' : 'HEADED PASS';
      s.lastActionLabelTimer = 1.3;
      pushHud(true);
    },
    [pushHud],
  );

  const fireHeaderImpact = useCallback(() => {
    const s = simRef.current;
    // STRICT physical head-to-ball contact verification — NO phantom hits when ball is far away!
    const headY = 1.72 + (playerVisualRef.current?.position.y ?? 0);
    const horizDist = Math.hypot(
      s.ballPos.x - s.playerPos.x,
      s.ballPos.z - s.playerPos.z,
    );
    const vertDist = Math.abs(s.ballPos.y - headY);
    const maxHoriz = assistOnRef.current ? 1.5 : 1.18;
    const maxVert = assistOnRef.current ? 1.05 : 0.85;

    if (horizDist > maxHoriz || vertDist > maxVert) {
      s.lastActionLabel = 'MISSED HEADER';
      s.lastActionLabelTimer = 0.95;
      s.coachMessage = 'Missed contact — get right inside the white landing ring!';
      s.coachTone = 'warn';
      gameAudio.playCrispClick();
      pushHud(true);
      return;
    }

    // Direction follows Left Stick / keyboard aim (or current facing if neutral)
    let dirX = s.headerAimX;
    let dirZ = s.headerAimZ;
    const aimMag = Math.hypot(dirX, dirZ);
    if (aimMag < 0.2) {
      dirX = -Math.sin(s.playerRotY);
      dirZ = -Math.cos(s.playerRotY);
    } else {
      dirX /= aimMag;
      dirZ /= aimMag;
    }

    // Gentle goal bias ONLY when player is already aiming roughly toward the South Goal on B (Shoot)
    const isHeadingDrill = s.activeMode === 'heading';
    const goalZ = -PITCH.GOAL_Z; // South goal (+41.5)
    if (s.headerTriggerKind === 'shoot' && isHeadingDrill) {
      const cornerBiasX = THREE.MathUtils.clamp(dirX * 3.4, -2.6, 2.6);
      const gx = cornerBiasX - s.ballPos.x;
      const gz = goalZ - s.ballPos.z;
      const gLen = Math.hypot(gx, gz) || 1;
      const dot = dirX * (gx / gLen) + dirZ * (gz / gLen);
      if (dot > 0.35 || assistOnRef.current || touchRef.current.usingTouch) {
        const bias = assistOnRef.current || touchRef.current.usingTouch ? 0.52 : 0.28;
        dirX = THREE.MathUtils.lerp(dirX, gx / gLen, bias);
        dirZ = THREE.MathUtils.lerp(dirZ, gz / gLen, bias);
        const dl = Math.hypot(dirX, dirZ) || 1;
        dirX /= dl;
        dirZ /= dl;
      }
    } else if (s.activeMode === 'longPass' && s.headerTriggerKind !== 'clear') {
      const gx = s.longPassCoachX - s.ballPos.x;
      const gz = s.longPassCoachZ - s.ballPos.z;
      const gLen = Math.hypot(gx, gz) || 1;
      const dot = dirX * (gx / gLen) + dirZ * (gz / gLen);
      if (dot > 0.5) {
        dirX = THREE.MathUtils.lerp(dirX, gx / gLen, 0.28);
        dirZ = THREE.MathUtils.lerp(dirZ, gz / gLen, 0.28);
        const dl = Math.hypot(dirX, dirZ) || 1;
        dirX /= dl;
        dirZ /= dl;
      }
    }

    const pace =
      s.headerTriggerKind === 'shoot'
        ? 19.2 + s.headerPeakJump * 4.8
        : s.headerTriggerKind === 'clear'
          ? 21.0
          : 15.2;
    const vy =
      s.headerTriggerKind === 'shoot'
        ? THREE.MathUtils.clamp((1.15 - s.ballPos.y) * 2.1, -3.2, 0.8)
        : s.headerTriggerKind === 'clear'
          ? 3.8
          : 1.4;

    s.ballVel.set(dirX * pace, vy, dirZ * pace);
    s.ballSpinY = 0;
    s.ballTopspin = 0;
    s.ballBackspin = 0;
    s.ballControlled = false;
    s.ballShotInFlight = true;
    s.camPunch = 0.24;

    if (isHeadingDrill) {
      s.headingPhase = 'flight';
      s.ballResetTimer = 2.1;
    } else if (s.activeMode === 'longPass') {
      const distCoach = Math.hypot(
        s.playerPos.x - s.longPassCoachX,
        s.playerPos.z - s.longPassCoachZ,
      );
      s.longPassReturnTooClose = distCoach < s.longPassMinDist;
      s.longPassReturnType = 'lob';
      s.longPassPhase = 'return';
      s.ballResetTimer = 3.8;
    }

    gameAudio.playMeleePunch();
    spawnBurst(s.ballPos.x, s.ballPos.y, s.ballPos.z, '#e879f9', 16, 4.8);
    pushHud(true);
  }, [pushHud, spawnBurst, touchRef]);

  useFrame((_, delta) => {
    const body = playerBodyRef.current;
    const pGroup = playerVisualRef.current;
    const s = simRef.current;
    const dt = Math.min(delta, 0.08);

    // Poll standard plug-in / Xbox-style gamepad every frame
    const gp = pollStandardGamepad();
    s.gamepadConnected = gp.connected;

    // Handle Escape menu toggle for keyboard (App.tsx owns gamepad Start/Menu across all screens)
    const actions = inputRef.current?.actions;
    const escNow = Boolean(actions?.cancel);
    if (escNow && !s.lastEscPressed && gameStateRef.current.status === 'PLAYING' && !isPausedRef.current) {
      onRequestMenuToggle();
    }
    s.lastEscPressed = escNow;

    // Responsive portrait FOV / pullback calculation
    const aspect = size.width / Math.max(1, size.height);
    const baseFov = getConfig('fov');
    const curSpdPreview = Math.hypot(s.playerVelX, s.playerVelZ);
    const sprintFovBoost =
      THREE.MathUtils.clamp((curSpdPreview - getConfig('playerSpeed')) / 3.5, 0, 1) * 3.2;
    const targetFov =
      s.activeMode === 'gkSave'
        ? aspect < 1 ? 82 : 66
        : aspect < 1
          ? Math.min(78, baseFov / Math.pow(Math.max(aspect, 0.45), 0.38))
          : baseFov +
            sprintFovBoost -
            (s.isChargingShot ? 2.2 * s.shotCharge : 0);
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 6));
      camera.updateProjectionMatrix();
    }
    const portraitPull = aspect < 1 ? Math.min(1.52, 1 / Math.sqrt(Math.max(aspect, 0.45))) : 1;

    // Keep simulation frozen when paused/menus open, just position camera gently
    if (isPausedRef.current) {
      wasPausedRef.current = true;
      if (gameStateRef.current.status === 'START') {
        const t = performance.now() * 0.00018;
        _camDesired.set(Math.sin(t) * 18, 8.8, 18 + Math.cos(t) * 6);
        camera.position.lerp(_camDesired, Math.min(1, dt * 1.6));
        _camLook.set(0, 1.5, -18);
        camera.lookAt(_camLook);
      }
      return;
    }

    // Re-sync edge detectors on the exact frame gameplay resumes from a menu/picker/banner
    // so held A/B/X/Y buttons never fire an accidental kick or re-open the picker.
    if (wasPausedRef.current || (wasResultOpenRef.current && !resultBannerOpenRef.current)) {
      wasPausedRef.current = false;
      s.lastPassHeld = Boolean(actions?.pass || gp.pass);
      s.lastLobHeld = Boolean(actions?.lob || gp.lob);
      s.lastShotHeld = Boolean(actions?.shot || actions?.kick || gp.shot);
      s.lastInteractPressed = Boolean(actions?.interact || gp.interact);
      s.lastResetPressed = Boolean(actions?.resetBall || gp.resetBall);
      s.lastEscPressed = Boolean(actions?.cancel);
    }
    wasResultOpenRef.current = resultBannerOpenRef.current;

    if (!body || !pGroup || !isBodyAlive(body)) return;

    if (s.lastActionLabelTimer > 0) {
      s.lastActionLabelTimer = Math.max(0, s.lastActionLabelTimer - dt);
    }
    if (s.camPunch > 0) {
      s.camPunch = Math.max(0, s.camPunch - dt * 1.6);
    }

    // 1. Gather Movement Input (Keyboard + Gamepad LS + Touch Floating Stick)
    const tState = touchRef.current;
    _moveVec.set(0, 0, 0);
    if (actions?.left) _moveVec.x -= 1;
    if (actions?.right) _moveVec.x += 1;
    if (actions?.up) _moveVec.z -= 1;
    if (actions?.down) _moveVec.z += 1;

    if (gp.connected && Math.hypot(gp.moveX, gp.moveY) > 0.01) {
      _moveVec.x += gp.moveX;
      _moveVec.z += gp.moveY;
    }

    if (tState.stickActive) {
      const shaped = shapeStick(
        tState.stickX,
        tState.stickY,
        getConfig('touchDeadZone'),
        getConfig('touchSteerExpo'),
      );
      _moveVec.x += shaped.x;
      _moveVec.z += shaped.y;
    }

    // Heading & GK Save drills face SOUTH (+Z) from a camera looking south,
    // so flip screen-relative movement X/Z to match what the player sees!
    if (s.activeMode === 'heading' || s.activeMode === 'gkSave') {
      _moveVec.x = -_moveVec.x;
      _moveVec.z = -_moveVec.z;
    } else if (
      (s.activeMode === 'free' || s.activeMode === 'passing') &&
      Math.abs(s.camYaw) > 0.001
    ) {
      // Camera-relative movement in free roam & passing whenever the camera is orbited!
      const cy = Math.cos(s.camYaw);
      const sy = Math.sin(s.camYaw);
      const rx = _moveVec.x * cy + _moveVec.z * sy;
      const rz = -_moveVec.x * sy + _moveVec.z * cy;
      _moveVec.x = rx;
      _moveVec.z = rz;
    }

    const moveMag = Math.hypot(_moveVec.x, _moveVec.z);
    const isMoving = moveMag > 0.05;
    if (moveMag > 1) {
      _moveVec.x /= moveMag;
      _moveVec.z /= moveMag;
    }

    const controlMod = Boolean(actions?.controlSprint || gp.controlSprint); // RB / C: Controlled Sprint
    const closeMod = Boolean(actions?.chipMod || gp.chipMod); // LB / Q: Strafe / Close Control (+ Chip shot mod)
    const sprintHeld = Boolean(actions?.sprint || tState.held.sprint || gp.sprint); // RT / Shift: Full Sprint
    const rtAnalog = gp.connected && gp.sprint ? Math.max(0.55, gp.sprintValue) : 1.0;

    s.isControlledSprint = controlMod && !sprintHeld && isMoving;

    // Higher OVR players feel noticeably sharper & faster on the pitch!
    const ovrSpeedMult = THREE.MathUtils.lerp(0.95, 1.07, getOvrNorm(ovrRef.current));
    const jogSpeed = getConfig('playerSpeed') * ovrSpeedMult;
    const closeSpeed = 4.35 * ovrSpeedMult; // Tight strafe / sole-roll pace
    const ctrlSpeed = getConfig('controlSprintSpeed') * ovrSpeedMult;
    const fullSprintSpeed =
      jogSpeed + (getConfig('sprintSpeed') * ovrSpeedMult - jogSpeed) * rtAnalog;
    // Slight pace reduction while winding up a charged shot/pass for realism
    const isAnyCharging = s.isChargingShot || s.isChargingPass || s.isChargingLob;
    const chargeSlowdown = isAnyCharging ? 0.65 : s.actionKind !== 'none' ? 0.45 : 1.0;
    const baseTargetSpeed = sprintHeld
      ? fullSprintSpeed
      : controlMod
        ? ctrlSpeed
        : closeMod
          ? closeSpeed
          : jogSpeed;
    const targetSpeed = baseTargetSpeed * chargeSlowdown;

    const targetVx = isMoving ? _moveVec.x * targetSpeed * Math.min(1, moveMag) : 0;
    const targetVz = isMoving ? _moveVec.z * targetSpeed * Math.min(1, moveMag) : 0;
    const rate = isMoving
      ? controlMod
        ? getConfig('steerRate') * 1.25
        : getConfig('steerRate')
      : getConfig('steerReturnRate');

    s.playerVelX = approach(s.playerVelX, targetVx, rate, dt);
    s.playerVelZ = approach(s.playerVelZ, targetVz, rate, dt);

    const curLin = body.linvel();
    const curTr = body.translation();

    // Safety floor recovery & perimeter containment (player can NEVER sink or disappear off pitch!)
    if (curTr.y < -0.25 || !Number.isFinite(curTr.y)) {
      body.setTranslation(
        {
          x: THREE.MathUtils.clamp(Number.isFinite(curTr.x) ? curTr.x : 0, -31.5, 31.5),
          y: 0.08,
          z: THREE.MathUtils.clamp(Number.isFinite(curTr.z) ? curTr.z : 0, -44.8, 44.8),
        },
        true,
      );
      body.setLinvel({x: s.playerVelX, y: 0, z: s.playerVelZ}, true);
    }
    if (Math.abs(curTr.x) > 32.1 || Math.abs(curTr.z) > 45.7) {
      const cx = THREE.MathUtils.clamp(curTr.x, -32.1, 32.1);
      const cz = THREE.MathUtils.clamp(curTr.z, -45.7, 45.7);
      body.setTranslation({x: cx, y: Math.max(0.02, curTr.y), z: cz}, true);
      if (Math.abs(curTr.x) > 32.1 && Math.sign(s.playerVelX) === Math.sign(curTr.x)) s.playerVelX = 0;
      if (Math.abs(curTr.z) > 45.7 && Math.sign(s.playerVelZ) === Math.sign(curTr.z)) s.playerVelZ = 0;
    }

    // During an active Aerial Header jump, glide smoothly toward the predicted intercept point!
    if (s.headerActive) {
      const pNorm = THREE.MathUtils.clamp(s.headerTimer / Math.max(0.05, s.headerContactTime), 0, 1);
      const dxH = s.headerTargetX - curTr.x;
      const dzH = s.headerTargetZ - curTr.z;
      const pullSpd = pNorm < 1 ? 6.5 : 1.5;
      s.playerVelX = THREE.MathUtils.clamp(dxH * pullSpd, -6.2, 6.2);
      s.playerVelZ = THREE.MathUtils.clamp(dzH * pullSpd, -6.2, 6.2);
    }

    // GK Shot Stopper: lock keeper cleanly on the goal line & drive snappy lateral dive burst!
    if (s.activeMode === 'gkSave') {
      if (Math.abs(curTr.z - GK_LINE_Z) > 0.45) {
        body.setTranslation(
          {x: THREE.MathUtils.clamp(curTr.x, -GK_MAX_X, GK_MAX_X), y: curTr.y, z: GK_LINE_Z},
          true,
        );
      }
      if (Math.abs(curTr.x) > GK_MAX_X) {
        body.setTranslation(
          {x: THREE.MathUtils.clamp(curTr.x, -GK_MAX_X, GK_MAX_X), y: curTr.y, z: GK_LINE_Z},
          true,
        );
      }
      if (s.gkDiveActive) {
        const dtNorm = s.gkDiveTimer / GK_DIVE_DURATION;
        if (dtNorm < 0.56 && s.gkDiveDir !== 0) {
          const burst = (1 - dtNorm / 0.56) * 8.6;
          s.playerVelX = s.gkDiveDir * burst;
        } else {
          s.playerVelX *= 0.72;
        }
      }
      s.playerVelZ = 0;
    }

    // Outside-the-box Free-Kick Shooting:
    // NO setTranslation spam (eliminates 100% of Rapier physics jitter/glitching!).
    // Player moves freely to trap the coach's pass or line up behind the shooting zone,
    // and when B/Space is released, runs smoothly via velocity along a curved 3-step Bezier approach!
    if (s.activeMode === 'shooting') {
      if (s.shootRunupActive) {
        s.shootRunupTimer += dt;
        const u = THREE.MathUtils.clamp(s.shootRunupTimer / RUNUP_DURATION, 0, 1);
        const inv = 1 - u;
        // Dynamically steer the plant point gently if the coach's pass is still rolling into stride!
        const livePlantX =
          s.shotPassState === 'incoming'
            ? THREE.MathUtils.lerp(s.shootRunupPlantX, s.ballPos.x - 0.3, Math.min(1, dt * 8))
            : s.shootRunupPlantX;
        const livePlantZ =
          s.shotPassState === 'incoming'
            ? THREE.MathUtils.lerp(s.shootRunupPlantZ, s.ballPos.z + 0.14, Math.min(1, dt * 8))
            : s.shootRunupPlantZ;
        s.shootRunupPlantX = livePlantX;
        s.shootRunupPlantZ = livePlantZ;

        const rx =
          inv * inv * s.shootRunupStartX +
          2 * inv * u * s.shootRunupCtrlX +
          u * u * livePlantX;
        const rz =
          inv * inv * s.shootRunupStartZ +
          2 * inv * u * s.shootRunupCtrlZ +
          u * u * livePlantZ;

        // Smooth velocity steering (never stomps Y gravity!)
        s.playerVelX = THREE.MathUtils.clamp((rx - curTr.x) * 14.0, -9.5, 9.5);
        s.playerVelZ = THREE.MathUtils.clamp((rz - curTr.z) * 14.0, -9.5, 9.5);
        // Smoothly rotate shooter into the strike line rather than snapping abruptly!
        const targetAimAng =
          Math.atan2(s.shootAimOffset - s.ballPos.x, PITCH.GOAL_Z - s.ballPos.z) + Math.PI;
        const ballAng = Math.atan2(s.ballPos.x - curTr.x, s.ballPos.z - curTr.z) + Math.PI;
        const blendAng = u > 0.55 ? targetAimAng : ballAng;
        const angDelta =
          THREE.MathUtils.euclideanModulo(blendAng - s.playerRotY + Math.PI, Math.PI * 2) -
          Math.PI;
        s.playerRotY += THREE.MathUtils.clamp(angDelta, -11.5 * dt, 11.5 * dt);
        pGroup.rotation.y = s.playerRotY;

        if (!s.shootPendingFired && u >= 0.88) {
          s.shootPendingFired = true;
          const wasInStride = s.shotPassState === 'incoming';
          s.actionKind = s.shootPendingKind;
          // Enter fluid strike phase seamlessly from loaded backswing!
          s.actionTimer = 0.16;
          s.actionDuration = 0.62;
          s.actionContactTime = 0.16;
          s.actionImpactFired = true;
          s.actionCharge = s.shootPendingCharge;
          // Fire cleanly toward aimed goalmouth target without snapping player visual mesh
          const prevRot = s.playerRotY;
          s.playerRotY = targetAimAng;
          fireActionImpact(s.shootPendingKind, s.shootPendingCharge);
          s.playerRotY = THREE.MathUtils.lerp(prevRot, targetAimAng, 0.65);
          if (s.ballShotInFlight) {
            s.shootShotsTaken += 1;
            if (wasInStride && s.shotRoundTouches === 0) {
              s.lastActionLabel = `IN-STRIDE! +${SHOT_FIRST_TIME_BONUS}`;
              s.lastActionLabelTimer = 1.2;
            }
          }
        }
        if (u >= 1.0) {
          s.shootRunupActive = false;
        }
      } else {
        // Keep player anchored cleanly behind the ball while aiming so LS / WASD maps cleanly
        // across the Assisted Goal-Grid (X: posts + narrow miss margin; Y: bottom vs top corner height)!
        s.playerVelX *= 0.55;
        s.playerVelZ *= 0.55;
        if (!s.ballShotInFlight) {
          const maxGoalX = PITCH.GOAL_WIDTH / 2 + GOAL_AIM_MISS_MARGIN;
          const insideNetX = PITCH.GOAL_WIDTH / 2 - 0.56;
          if (gp.connected && Math.abs(gp.moveX) > 0.12) {
            const rawTargetX = THREE.MathUtils.clamp(gp.moveX * maxGoalX, -maxGoalX, maxGoalX);
            s.shootAimOffset = THREE.MathUtils.lerp(s.shootAimOffset, rawTargetX, Math.min(1, dt * 12));
          } else if (tState.stickActive && Math.abs(tState.stickX) > 0.12) {
            const rawTargetX = THREE.MathUtils.clamp(tState.stickX * maxGoalX, -maxGoalX, maxGoalX);
            s.shootAimOffset = THREE.MathUtils.lerp(s.shootAimOffset, rawTargetX, Math.min(1, dt * 12));
          } else {
            const keyAim = (actions?.right ? 1 : 0) - (actions?.left ? 1 : 0);
            if (keyAim !== 0) {
              s.shootAimOffset = THREE.MathUtils.clamp(
                s.shootAimOffset + keyAim * 4.8 * dt,
                -maxGoalX,
                maxGoalX,
              );
            }
          }

          // Vertical stick tilt (or W/S / Up/Down arrows) picks bottom-corner vs top-corner height!
          const stickVert =
            gp.connected && Math.abs(gp.moveY) > 0.2
              ? gp.moveY
              : tState.stickActive && Math.abs(tState.stickY) > 0.2
                ? tState.stickY
                : (actions?.down ? 0.95 : 0) - (actions?.up ? 0.95 : 0);
          s.shootVerticalTilt = THREE.MathUtils.lerp(
            s.shootVerticalTilt,
            stickVert,
            Math.min(1, dt * 14),
          );

          // Resolve exact goal-grid target height (stick vertical tilt OR power threshold fallback)
          const activeCharge = s.isChargingShot ? s.shotCharge : 0.78;
          const resolvedY = getShotTargetY(activeCharge, s.shootVerticalTilt);
          s.shootTargetY = resolvedY;
          s.shootAimHeight = classifyAimHeight(resolvedY);

          // Subtle inside-netting corner magnetism: pulls gently toward inside corner panel center
          // while preserving a narrow outer miss margin when tilted fully past the posts!
          let locked = false;
          const isExtremeMiss = Math.abs(s.shootAimOffset) > PITCH.GOAL_WIDTH / 2 + 0.12;
          if (!isExtremeMiss) {
            for (let pi = 0; pi < 4; pi++) {
              if (s.hitCorners[pi]) continue;
              const [px, py] = CORNER_PANEL_LOCAL[pi];
              if (Math.abs(s.shootAimOffset - px) <= 0.96) {
                if (Math.abs(s.shootAimOffset - px) <= 0.86) {
                  s.shootAimOffset = THREE.MathUtils.lerp(
                    s.shootAimOffset,
                    px,
                    Math.min(1, dt * (s.isChargingShot ? 9.5 : 5.5)),
                  );
                }
                const heightMatches = Math.abs(resolvedY - py) <= 0.58;
                if (heightMatches) {
                  s.shootTargetY = THREE.MathUtils.lerp(resolvedY, py, 0.55);
                  s.shootAimHeight = classifyAimHeight(s.shootTargetY);
                  locked = true;
                }
              }
            }
            // Even if a corner panel is already broken, keep subtle inside-post magnetism
            if (!locked && Math.abs(s.shootAimOffset) > insideNetX && Math.abs(s.shootAimOffset) <= PITCH.GOAL_WIDTH / 2 + 0.08) {
              s.shootAimOffset = THREE.MathUtils.lerp(
                s.shootAimOffset,
                Math.sign(s.shootAimOffset) * insideNetX,
                Math.min(1, dt * 4.5),
              );
            }
          }
          s.shootTargetLocked = locked;

          // Gently turn shooter toward the ball
          const faceAng =
            Math.atan2(s.ballPos.x - curTr.x, s.ballPos.z - curTr.z) + Math.PI;
          const dAng =
            THREE.MathUtils.euclideanModulo(faceAng - s.playerRotY + Math.PI, Math.PI * 2) -
            Math.PI;
          s.playerRotY += THREE.MathUtils.clamp(dAng, -8.5 * dt, 8.5 * dt);
          pGroup.rotation.y = s.playerRotY;
        } else {
          s.shootTargetLocked = false;
        }
      }
    }

    // Track Long Passing anti-cheat distance from coach (scales up with each deeper stage!)
    if (s.activeMode === 'longPass') {
      const distCoach = Math.hypot(curTr.x - s.longPassCoachX, curTr.z - s.longPassCoachZ);
      const tooClose = distCoach < s.longPassMinDist;
      if (tooClose && !s.longPassTooClose && s.longPassWarnCooldown <= 0) {
        s.longPassWarnCooldown = 2.4;
        s.coachMessage = `Too close (<${s.longPassMinDist}m)! Back up behind the amber line!`;
        s.coachTone = 'warn';
      }
      s.longPassTooClose = tooClose;
    } else {
      s.longPassTooClose = false;
    }

    body.setLinvel(toVec3({x: s.playerVelX, y: curLin.y, z: s.playerVelZ}), true);
    const tr = body.translation();
    s.playerPos.set(tr.x, Math.max(0, tr.y), tr.z);

    // Smoothly turn footballer toward travel direction (-Z native model facing)
    const speed = Math.hypot(s.playerVelX, s.playerVelZ);
    let turnDeltaFrame = 0;
    let sharpCutTriggered = false;
    if (s.cutCooldown > 0) s.cutCooldown = Math.max(0, s.cutCooldown - dt);
    if (isMoving && moveMag > 0.25 && speed > 3.1 && s.ballControlled && s.cutCooldown <= 0) {
      const curDirX = _moveVec.x / Math.max(moveMag, 0.001);
      const curDirZ = _moveVec.z / Math.max(moveMag, 0.001);
      const dot = curDirX * s.prevDirX + curDirZ * s.prevDirZ;
      if (dot < 0.42) {
        // Direction change > ~65° while dribbling -> Sharp Turn / Cut!
        sharpCutTriggered = true;
        s.cutCooldown = 0.42;
        const cross = s.prevDirX * curDirZ - s.prevDirZ * curDirX;
        s.cutSpinDir = cross >= 0 ? 1 : -1;
        s.dribbleAnimKind = 'cut';
        s.dribbleAnimTimer = 0.24;
        s.dribbleState = 'CUT';
        s.dribbleTouchTimer = 0.18;
        s.ballSpinY = s.cutSpinDir * 1.15; // Subtle chop/hook spin
        spawnBurst(s.ballPos.x, 0.08, s.ballPos.z, '#76b852', 7, 2.8);
        gameAudio.playCrispClick();
      }
      s.prevDirX = curDirX;
      s.prevDirZ = curDirZ;
    } else if (isMoving && moveMag > 0.2) {
      s.prevDirX = _moveVec.x / Math.max(moveMag, 0.001);
      s.prevDirZ = _moveVec.z / Math.max(moveMag, 0.001);
    }

    if (s.activeMode === 'gkSave') {
      // Keeper stays square facing the shooters (+Z = Math.PI)!
      s.playerRotY = Math.PI;
    } else if (s.activeMode === 'shooting' && (s.shootRunupActive || s.isChargingShot)) {
      // Rotation follows curved run-up or ball while charging
    } else if (speed > 0.35 && s.actionKind === 'none') {
      const desiredRotY = Math.atan2(s.playerVelX, s.playerVelZ) + Math.PI;
      const turnDelta =
        THREE.MathUtils.euclideanModulo(desiredRotY - s.playerRotY + Math.PI, Math.PI * 2) -
        Math.PI;
      const maxTurn = (closeMod ? 16.0 : controlMod ? 14.5 : sharpCutTriggered ? 18.0 : 11.2) * dt;
      turnDeltaFrame = THREE.MathUtils.clamp(turnDelta, -maxTurn, maxTurn);
      s.playerRotY += turnDeltaFrame;
    }
    pGroup.rotation.y = s.playerRotY;

    // 2. Gather Action Inputs (Ground Pass A, Lob X, Charged Shot B / Finesse RB+B / Chip LB+B, Interact Y/E)
    // Suppress action triggers while the drill result card is active so A/B/X/Y cleanly control the card.
    const blockActions = resultBannerOpenRef.current;
    const passPressed = !blockActions && Boolean(actions?.pass || gp.pass);
    const passTap = tState.taps.pass ?? 0;
    const lobPressed = !blockActions && Boolean(actions?.lob || gp.lob);
    const shotHeld = !blockActions && Boolean(actions?.shot || actions?.kick || gp.shot);
    const kickTap = tState.taps.kick ?? 0;
    const interactPressed = !blockActions && Boolean(actions?.interact || gp.interact);
    const interactTap = tState.taps.interact ?? 0;
    const resetPressed = !blockActions && Boolean(actions?.resetBall || gp.resetBall);

    const interactTriggered =
      (interactPressed && !s.lastInteractPressed) || interactTap > s.lastInteractTap;
    s.lastInteractPressed = interactPressed;
    s.lastInteractTap = interactTap;

    // --- AERIAL TRAJECTORY INTERCEPT SOLVER (NEVER active in main Shooting drill — volleys & shots ONLY!) ---
    const isAirborneForHeader =
      s.activeMode !== 'shooting' &&
      !s.ballControlled &&
      !s.ballShotInFlight &&
      !s.headerActive &&
      (s.ballPos.y > 0.85 || s.ballVel.y > 2.2) &&
      ((s.activeMode === 'heading' && s.headingPhase === 'incoming') ||
        (s.activeMode === 'longPass' && s.longPassPhase === 'incoming'));

    let headerIntercept = {valid: false, t: 0, x: 0, y: 0, z: 0};
    if (isAirborneForHeader) {
      headerIntercept = solveAerialIntercept(
        s.ballPos.x,
        s.ballPos.y,
        s.ballPos.z,
        s.ballVel.x,
        s.ballVel.y,
        s.ballVel.z,
        getConfig('gravity'),
      );
      if (headerIntercept.valid) {
        const hDist = Math.hypot(
          headerIntercept.x - s.playerPos.x,
          headerIntercept.z - s.playerPos.z,
        );
        // Realistic jump-step reach (scales subtly with player OVR!)
        const reachR =
          (assistOnRef.current ? 2.85 : 2.3) +
          THREE.MathUtils.lerp(-0.15, 0.35, getOvrNorm(ovrRef.current));
        s.headerReady =
          hDist <= reachR &&
          headerIntercept.y >= HEADER_MIN_HEIGHT &&
          headerIntercept.t <= 0.78;
      } else {
        s.headerReady = false;
      }
    } else {
      s.headerReady = false;
    }

    // Context Trigger: Pressing B (Shoot), A (Pass), or X (Clearance) while predicted height > 1.5m
    // immediately switches from chest-trapping into a timed Jump Header!
    const freshPassEdge = passPressed && !s.lastPassHeld;
    const freshLobEdge = lobPressed && !s.lastLobHeld;
    const freshShotEdge = shotHeld && !s.lastShotHeld;
    const freshKickTap = kickTap > s.lastKickTap;

    if (
      s.headerReady &&
      headerIntercept.valid &&
      headerIntercept.y > HEADER_MIN_HEIGHT &&
      !s.headerActive &&
      s.kickCooldown <= 0
    ) {
      if (freshShotEdge || freshKickTap) {
        triggerHeader('shoot', headerIntercept, _moveVec.x, _moveVec.z);
        s.lastShotHeld = shotHeld;
        s.lastKickTap = kickTap;
      } else if (freshPassEdge) {
        triggerHeader('pass', headerIntercept, _moveVec.x, _moveVec.z);
        s.lastPassHeld = passPressed;
      } else if (freshLobEdge) {
        triggerHeader('clear', headerIntercept, _moveVec.x, _moveVec.z);
        s.lastLobHeld = lobPressed;
      }
    }

    // --- GOALKEEPER DIVE TRIGGER (B / A / X / Space / Touch Kick/Pass) ---
    if (s.activeMode === 'gkSave') {
      const diveEdge =
        freshShotEdge || freshPassEdge || freshLobEdge || freshKickTap || passTap > s.lastPassTap;
      if (diveEdge && !s.gkDiveActive && s.gkDiveCooldown <= 0) {
        s.gkDiveActive = true;
        s.gkDiveTimer = 0;
        s.gkDiveCooldown = 0.72;
        if (Math.abs(_moveVec.x) > 0.18) {
          s.gkDiveDir = _moveVec.x > 0 ? 1 : -1;
        } else {
          // If no direction held, auto-bias slightly toward nearest incoming live ball!
          let nearest: GkShotBall | null = null;
          let bestDist = Infinity;
          for (let i = 0; i < gkBallsRef.current.length; i++) {
            const b = gkBallsRef.current[i];
            if (b.active && !b.resolved && b.vz < -1) {
              const d = Math.abs(b.z - GK_LINE_Z);
              if (d < bestDist) {
                bestDist = d;
                nearest = b;
              }
            }
          }
          s.gkDiveDir = nearest && Math.abs(nearest.x - s.playerPos.x) > 0.45
            ? nearest.x > s.playerPos.x ? 1 : -1
            : 0;
        }
        s.gkHighReach = Boolean(freshLobEdge || (passTap > s.lastPassTap));
        s.lastActionLabel =
          s.gkDiveDir === 0 ? 'PARRY REACH!' : s.gkDiveDir > 0 ? 'DIVE LEFT!' : 'DIVE RIGHT!';
        s.lastActionLabelTimer = 0.7;
        gameAudio.playCrispClick();
      }
      s.lastPassHeld = passPressed;
      s.lastLobHeld = lobPressed;
      s.lastShotHeld = shotHeld;
      s.lastKickTap = kickTap;
      s.lastPassTap = passTap;
    } else {
      // Ground Pass (Hold A / J / F) — Hold RB+A (or C+J) for a faster, harder DRIVEN ground pass!
      if (
        !s.headerActive &&
        passPressed &&
        !s.lastPassHeld &&
        !s.isChargingShot &&
        !s.isChargingLob &&
        s.kickCooldown <= 0 &&
        s.actionKind === 'none'
      ) {
        s.isChargingPass = true;
        s.passStyleDriven = controlMod;
        s.shotCharge = 0.2;
        s.shotStyle = controlMod ? 'drivenPass' : 'pass';
      }
      if (s.isChargingPass) {
        if (controlMod) s.passStyleDriven = true;
        s.shotStyle = s.passStyleDriven ? 'drivenPass' : 'pass';
        s.shotCharge = Math.min(1, s.shotCharge + dt * 1.32);
        if (!passPressed) {
          const finalCharge = s.shotCharge;
          const isDriven = s.passStyleDriven;
          s.isChargingPass = false;
          s.passStyleDriven = false;
          s.shotCharge = 0;
          s.shotStyle = 'none';
          queueAction(isDriven ? 'drivenPass' : 'pass', finalCharge);
        }
      }
      s.lastPassHeld = passPressed;

      // Touch PASS quick button (generous crisp driven pass)
      if (!s.headerActive && passTap > s.lastPassTap) {
        if (s.headerReady && headerIntercept.valid) {
          triggerHeader('pass', headerIntercept, _moveVec.x, _moveVec.z);
        } else {
          queueAction('pass', 0.68);
        }
      }
      s.lastPassTap = passTap;

      // Lob Pass / Cross (Hold X / L to charge loft & range; release to lob!)
      if (
        !s.headerActive &&
        lobPressed &&
        !s.lastLobHeld &&
        !s.isChargingShot &&
        !s.isChargingPass &&
        s.kickCooldown <= 0 &&
        s.actionKind === 'none'
      ) {
        s.isChargingLob = true;
        s.shotCharge = 0.2;
        s.shotStyle = 'lob';
      }
      if (s.isChargingLob) {
        s.shotStyle = 'lob';
        s.shotCharge = Math.min(1, s.shotCharge + dt * 1.25);
        if (!lobPressed) {
          const finalCharge = s.shotCharge;
          s.isChargingLob = false;
          s.shotCharge = 0;
          s.shotStyle = 'none';
          queueAction('lob', finalCharge);
        }
      }
      s.lastLobHeld = lobPressed;

      const beginShootRunup = (kind: 'shot' | 'finesse' | 'chip', charge: number) => {
        // Predict ball position accurately for snappy RUNUP_DURATION so curved run-up meets it dead-on!
        const leadT = s.shotPassState === 'incoming' ? RUNUP_DURATION * 0.85 : 0;
        const predBx = s.ballPos.x + s.ballVel.x * leadT * 0.65;
        const predBz = s.ballPos.z + s.ballVel.z * leadT * 0.65;
        const dxToBall = predBx - s.playerPos.x;
        const dzToBall = predBz - s.playerPos.z;
        const dToBall = Math.hypot(dxToBall, dzToBall);

        // Gently arc outward to the right behind the ball so the shooter plants & wraps their instep
        const midX = (s.playerPos.x + predBx) * 0.5;
        const midZ = (s.playerPos.z + predBz) * 0.5;
        const perpScale = dToBall > 0.65 ? 0.45 : 0.2;

        s.shootRunupActive = true;
        s.shootRunupTimer = 0;
        s.shootRunupStartX = s.playerPos.x;
        s.shootRunupStartZ = s.playerPos.z;
        s.shootRunupCtrlX = midX + perpScale;
        s.shootRunupCtrlZ = midZ + 0.1;
        s.shootRunupPlantX = predBx - 0.34;
        s.shootRunupPlantZ = predBz + 0.14;
        s.shootPendingKind = kind;
        s.shootPendingCharge = charge;
        s.shootPendingFired = false;
        s.kickCooldown = 0.62;
        s.lastActionLabel =
          kind === 'finesse'
            ? 'FINESSE CURL'
            : kind === 'chip'
              ? 'LOFTED CHIP'
              : charge >= 0.68
                ? 'TOP-CORNER DRIVE'
                : charge <= 0.4
                  ? 'LOW CORNER SHOT'
                  : 'POWER SHOT';
        s.lastActionLabelTimer = 1.1;
        pushHud(true);
      };

      // Helper: track vertical stick tilt in non-shooting modes too (for crisp volleys/free shots)
      if (s.activeMode !== 'shooting') {
        s.shootVerticalTilt =
          gp.connected && Math.abs(gp.moveY) > 0.25
            ? gp.moveY
            : tState.stickActive && Math.abs(tState.stickY) > 0.25
              ? tState.stickY
              : (actions?.down ? 0.9 : 0) - (actions?.up ? 0.9 : 0);
      }

      // Helper: queue a forgiving 0.45s volley input buffer when B/Shoot is pressed before an
      // airborne ball settles into optimal volley strike height!
      const canBufferVolley = (isAirborne: boolean, dist: number) =>
        isAirborne &&
        !s.ballControlled &&
        !s.ballShotInFlight &&
        (s.ballPos.y > VOLLEY_OPTIMAL_MAX_Y || dist > 1.85);

      const triggerVolleyOrShot = (kind: 'shot' | 'finesse' | 'chip', charge: number) => {
        const dBall = Math.hypot(s.ballPos.x - s.playerPos.x, s.ballPos.z - s.playerPos.z);
        const airborne = s.ballPos.y > VOLLEY_OPTIMAL_MIN_Y || s.ballVel.y > 0.55;
        if (canBufferVolley(airborne, dBall) && s.activeMode !== 'heading') {
          s.volleyBufferTimer = VOLLEY_BUFFER_WINDOW;
          s.volleyBufferKind = kind;
          s.volleyBufferCharge = charge;
          s.volleyBufferTargetY = getShotTargetY(charge, s.shootVerticalTilt);
          s.volleyBufferAimX = s.shootAimOffset;
          s.lastActionLabel = 'VOLLEY READY';
          s.lastActionLabelTimer = 0.55;
          pushHud(true);
          return true;
        }
        return false;
      };

      // Touch KICK quick button (instant well-weighted shot, volley buffer, or pass)
      if (!s.headerActive && kickTap > s.lastKickTap) {
        const kickStyle: 'shot' | 'finesse' | 'chip' = closeMod
          ? 'chip'
          : controlMod
            ? 'finesse'
            : 'shot';
        if (s.activeMode === 'passing') {
          queueAction('pass', 0.72);
        } else if (s.activeMode === 'shooting') {
          if (!s.shootRunupActive && !s.ballShotInFlight && s.kickCooldown <= 0) {
            const targetIsTop = !s.hitCorners[0] || !s.hitCorners[1];
            const chg = targetIsTop ? 0.84 : 0.26;
            if (!triggerVolleyOrShot(kickStyle, chg)) {
              beginShootRunup(kickStyle, chg);
            }
          }
        } else if (!triggerVolleyOrShot(kickStyle, 0.76)) {
          queueAction(kickStyle, 0.76);
        }
      }
      s.lastKickTap = kickTap;

      // Press-and-Hold Shot Charging (B / Space / K): smooth 0.90s fill duration for precise control!
      if (
        !s.headerActive &&
        shotHeld &&
        !s.lastShotHeld &&
        !s.isChargingPass &&
        !s.isChargingLob &&
        !s.shootRunupActive &&
        !(s.activeMode === 'shooting' && s.ballShotInFlight) &&
        s.kickCooldown <= 0 &&
        s.actionKind === 'none'
      ) {
        // Immediate 0.45s buffer capture if an airborne ball is already descending toward volley height!
        const dBallNow = Math.hypot(s.ballPos.x - s.playerPos.x, s.ballPos.z - s.playerPos.z);
        const airNow = !s.ballControlled && !s.ballShotInFlight && (s.ballPos.y > 0.55 || s.ballVel.y > 0.65);
        if (airNow && dBallNow <= 4.5 && s.activeMode !== 'heading') {
          s.volleyBufferTimer = VOLLEY_BUFFER_WINDOW;
          s.volleyBufferKind = closeMod ? 'chip' : controlMod ? 'finesse' : 'shot';
          s.volleyBufferCharge = 0.76;
          s.volleyBufferTargetY = getShotTargetY(0.76, s.shootVerticalTilt);
          s.volleyBufferAimX = s.shootAimOffset;
          s.lastActionLabel = 'VOLLEY BUFFER';
          s.lastActionLabelTimer = 0.5;
          pushHud(true);
        }
        s.isChargingShot = true;
        s.shotCharge = 0.08;
        s.shotStyle = closeMod ? 'chip' : controlMod ? 'finesse' : 'standard';
      }
      if (s.isChargingShot) {
        s.shotStyle = closeMod ? 'chip' : controlMod ? 'finesse' : 'standard';
        const chargeRate = 0.92 / SHOT_CHARGE_DURATION; // Full 0.08 -> 1.00 fill takes exactly 0.90s!
        s.shotCharge = Math.min(1, s.shotCharge + dt * chargeRate);
        if (!shotHeld) {
          const finalCharge = THREE.MathUtils.clamp(s.shotCharge, 0.14, 1);
          const style = s.shotStyle;
          const resolvedKind: 'shot' | 'finesse' | 'chip' =
            style === 'finesse' ? 'finesse' : style === 'chip' ? 'chip' : 'shot';
          s.isChargingShot = false;
          s.shotCharge = 0;
          s.shotStyle = 'none';
          // Update buffered charge if a volley buffer is already armed, otherwise fire normally
          if (s.volleyBufferTimer > 0) {
            s.volleyBufferKind = resolvedKind;
            s.volleyBufferCharge = finalCharge;
            s.volleyBufferTargetY = getShotTargetY(finalCharge, s.shootVerticalTilt);
            s.volleyBufferAimX = s.shootAimOffset;
          } else if (s.activeMode === 'shooting') {
            if (!triggerVolleyOrShot(resolvedKind, finalCharge)) {
              beginShootRunup(resolvedKind, finalCharge);
            }
          } else if (!triggerVolleyOrShot(resolvedKind, finalCharge)) {
            queueAction(resolvedKind, finalCharge);
          }
        }
      }
      s.lastShotHeld = shotHeld;
    }

    // --- FORGIVING 0.45s VOLLEY INPUT BUFFER: MICRO-STEP ALIGNMENT & OPTIMAL CONTACT RELEASE ---
    if (s.volleyBufferTimer > 0) {
      s.volleyBufferTimer = Math.max(0, s.volleyBufferTimer - dt);
      if (s.ballControlled || s.ballShotInFlight || s.actionKind !== 'none' || s.headerActive) {
        s.volleyBufferTimer = 0;
      } else {
        // Automatic micro-steps aligning shooter side-on with the incoming airborne ball
        const predT = Math.min(0.24, Math.max(0, (s.ballPos.y - 0.78) / 6.0));
        const predX = s.ballPos.x + s.ballVel.x * predT;
        const predZ = s.ballPos.z + s.ballVel.z * predT;
        const idealX = predX + 0.36;
        const idealZ = predZ + 0.32;
        const dxV = idealX - s.playerPos.x;
        const dzV = idealZ - s.playerPos.z;
        const dV = Math.hypot(dxV, dzV);
        if (dV > 0.14) {
          const stepSpd = Math.min(6.2, dV * 8.0);
          const vxStep = (dxV / dV) * stepSpd;
          const vzStep = (dzV / dV) * stepSpd;
          body.setLinvel(toVec3({x: vxStep, y: curLin.y, z: vzStep}), true);
          s.playerVelX = vxStep;
          s.playerVelZ = vzStep;
        }
        // Keep hips angled naturally toward the volley contact point
        const vDist = Math.hypot(s.ballPos.x - s.playerPos.x, s.ballPos.z - s.playerPos.z);
        const optimalHeight =
          s.ballPos.y >= VOLLEY_OPTIMAL_MIN_Y && s.ballPos.y <= VOLLEY_OPTIMAL_MAX_Y;
        const lastChance = s.volleyBufferTimer <= 0.045 && s.ballPos.y <= 1.48;
        if ((optimalHeight && vDist <= 2.35) || (lastChance && vDist <= 2.65)) {
          const kind = s.volleyBufferKind;
          const chg = s.volleyBufferCharge;
          s.volleyBufferTimer = 0;
          s.isChargingShot = false;
          s.shotCharge = 0;
          s.shotStyle = 'none';
          if (s.activeMode === 'shooting') {
            s.shootTargetY = s.volleyBufferTargetY;
            s.shootAimOffset = s.volleyBufferAimX;
          }
          // Fire crisp clean volley straight through the exact contact height!
          s.actionKind = kind;
          s.actionTimer = 0.14;
          s.actionDuration = 0.56;
          s.actionContactTime = 0.14;
          s.actionImpactFired = true;
          s.actionCharge = chg;
          s.actionIsVolley = s.ballPos.y > 0.36;
          s.kickCooldown = 0.44;
          s.lastActionLabel = s.actionIsVolley ? 'CRISP VOLLEY!' : 'BUFFERED STRIKE!';
          s.lastActionLabelTimer = 1.15;
          fireActionImpact(kind, chg);
          pushHud(true);
        }
      }
    }

    if (resetPressed && !s.lastResetPressed) {
      placePlayerAndBall(
        s.playerPos.x,
        s.playerPos.z,
        s.playerRotY,
        s.playerPos.x - Math.sin(s.playerRotY) * 1.35,
        s.playerPos.z - Math.cos(s.playerRotY) * 1.35,
      );
      gameAudio.playCrispClick();
    }
    s.lastResetPressed = resetPressed;

    if (s.kickCooldown > 0) s.kickCooldown = Math.max(0, s.kickCooldown - dt);
    if (s.gkDiveCooldown > 0) s.gkDiveCooldown = Math.max(0, s.gkDiveCooldown - dt);
    if (s.gkDiveActive) {
      s.gkDiveTimer += dt;
      if (s.gkDiveTimer >= GK_DIVE_DURATION) {
        s.gkDiveActive = false;
        s.gkDiveTimer = 0;
      }
    }
    if (s.coneHitCooldown > 0) s.coneHitCooldown = Math.max(0, s.coneHitCooldown - dt);
    if (s.trapCooldown > 0) s.trapCooldown = Math.max(0, s.trapCooldown - dt);
    if (s.trapRecoilTimer > 0) s.trapRecoilTimer = Math.max(0, s.trapRecoilTimer - dt);
    if (s.shootLineWarnCooldown > 0) {
      s.shootLineWarnCooldown = Math.max(0, s.shootLineWarnCooldown - dt);
    }
    if (s.longPassWarnCooldown > 0) {
      s.longPassWarnCooldown = Math.max(0, s.longPassWarnCooldown - dt);
    }

    // Advance active Aerial Header jump timer (Stage 1 takeoff knee dip -> Stage 2 airborne ascent -> Stage 3 impact & land)
    if (s.headerActive) {
      s.headerTimer += dt;
      const peakT = s.headerContactTime;
      const prepEnd = peakT * 0.3;
      let jumpY = 0;
      if (s.headerTimer <= prepEnd) {
        jumpY = 0; // Grounded during pre-jump knee dip!
      } else if (s.headerTimer <= peakT) {
        const k = (s.headerTimer - prepEnd) / Math.max(0.05, peakT - prepEnd);
        jumpY = Math.sin(k * Math.PI * 0.5) * s.headerPeakJump;
      } else {
        const k = THREE.MathUtils.clamp(
          (s.headerTimer - peakT) / Math.max(0.08, s.headerDuration - peakT),
          0,
          1,
        );
        jumpY = Math.cos(k * Math.PI * 0.5) * s.headerPeakJump;
      }
      pGroup.position.y = Math.max(0, jumpY);

      if (!s.headerImpactFired && s.headerTimer >= peakT) {
        s.headerImpactFired = true;
        // Do NOT teleport the ball onto the player's forehead — evaluate true physical contact!
        fireHeaderImpact();
      }
      if (s.headerTimer >= s.headerDuration) {
        s.headerActive = false;
        s.headerTimer = 0;
        pGroup.position.y = 0;
      }
    } else if (pGroup.position.y !== 0) {
      pGroup.position.y = 0;
    }

    // --- PREDICTIVE FIRST-TOUCH ANTICIPATION (3m radius / ~0.4s before arrival) ---
    const isBallIncoming =
      !s.ballControlled &&
      !s.ballShotInFlight &&
      !s.headerActive &&
      ((s.activeMode === 'longPass' && s.longPassPhase === 'incoming') ||
        (s.activeMode === 'shooting' && s.shotPassState === 'incoming'));

    if (isBallIncoming && s.trapCooldown <= 0 && s.actionKind === 'none') {
      const dxI = s.ballPos.x - s.playerPos.x;
      const dzI = s.ballPos.z - s.playerPos.z;
      const distI = Math.hypot(dxI, dzI);
      const approachDot = -(dxI * s.ballVel.x + dzI * s.ballVel.z);
      if (distI <= TRAP_ANTICIPATION_RADIUS && approachDot > 0.25) {
        // Predict ball height ~0.24s ahead along its ballistic arc
        const tAhead = Math.min(0.4, distI / Math.max(Math.hypot(s.ballVel.x, s.ballVel.z), 4.0));
        const predY = Math.max(
          getConfig('ballRadius'),
          s.ballPos.y + s.ballVel.y * tAhead + 0.5 * getConfig('gravity') * tAhead * tAhead,
        );
        s.trapAnticipateActive = true;
        s.trapAnticipateSurface = sprintHeld
          ? 'SPRINT'
          : predY < 0.4
            ? 'FOOT'
            : predY < 1.1
              ? 'THIGH'
              : 'CHEST';

        // Orient receiver's hips smoothly toward the incoming ball path before contact!
        if (!isMoving || moveMag < 0.45) {
          const faceBallRot = Math.atan2(dxI, dzI) + Math.PI;
          const bTurn =
            THREE.MathUtils.euclideanModulo(faceBallRot - s.playerRotY + Math.PI, Math.PI * 2) -
            Math.PI;
          s.playerRotY += THREE.MathUtils.clamp(bTurn, -9.5 * dt, 9.5 * dt);
          pGroup.rotation.y = s.playerRotY;
        }
      } else {
        s.trapAnticipateActive = false;
      }
    } else {
      s.trapAnticipateActive = false;
    }
    if (s.coneFlashTimer > 0) {
      s.coneFlashTimer = Math.max(0, s.coneFlashTimer - dt);
      if (coneHitRingRef.current) {
        const k = s.coneFlashTimer / 0.55;
        const sc = 1 + (1 - k) * 1.45;
        coneHitRingRef.current.scale.set(sc, sc, 1);
        coneHitRingRef.current.visible = s.coneFlashTimer > 0;
      }
    } else if (coneHitRingRef.current && coneHitRingRef.current.visible) {
      coneHitRingRef.current.visible = false;
    }

    // Advance active kick/pass procedural animation timer & trigger EXACT contact frame impact!
    if (s.actionKind !== 'none') {
      s.actionTimer += dt;
      if (!s.actionImpactFired && s.actionTimer >= s.actionContactTime) {
        s.actionImpactFired = true;
        fireActionImpact(s.actionKind, s.actionCharge);
      }
      if (s.actionTimer >= s.actionDuration) {
        s.actionKind = 'none';
        s.actionTimer = 0;
      }
    }

    // 3. ADVANCED PROCEDURAL ANIMATION SYSTEM
    const pa = playerAnimRef.current;
    const rawAccel = (speed - s.prevSpeed) / Math.max(dt, 0.001);
    s.prevSpeed = speed;
    s.smoothedAccel = THREE.MathUtils.lerp(s.smoothedAccel, rawAccel, Math.min(1, dt * 8));
    const rawTurnRate = turnDeltaFrame / Math.max(dt, 0.001);
    s.smoothedTurnRate = THREE.MathUtils.lerp(s.smoothedTurnRate, rawTurnRate, Math.min(1, dt * 9));

    const speedRatio = THREE.MathUtils.clamp(speed / jogSpeed, 0, 1.65);
    const isDecelerating = s.smoothedAccel < -5.2 && speed > 0.7;

    // Speed-synced stride cadence so cleats never slide on the grass!
    const strideLen = speed > 7.8 ? 1.55 : speed > 4.5 ? 1.25 : 1.0;
    if (speed > 0.22) {
      s.animPhase += (speed / strideLen) * Math.PI * dt;
      s.stepAudioTimer -= dt;
      if (s.stepAudioTimer <= 0) {
        s.stepAudioTimer = THREE.MathUtils.clamp(strideLen / Math.max(speed, 1.5), 0.19, 0.42);
        if (sprintHeld && speed > 7.6) {
          spawnBurst(s.playerPos.x, 0.05, s.playerPos.z, '#5fa346', 2, 1.9);
        } else if (isDecelerating) {
          spawnBurst(s.playerPos.x, 0.05, s.playerPos.z, '#688c4b', 3, 2.2);
        }
      }
    }
    s.idlePhase += dt * 2.1;
    if (isDecelerating) {
      s.stutterPhase += dt * 26;
    }

    // Smooth torso lean forward on acceleration / sprint, lean BACK on deceleration stutter!
    const targetLeanX = isDecelerating
      ? 0.16 + Math.abs(Math.sin(s.stutterPhase)) * 0.04
      : -(speedRatio * 0.11 + THREE.MathUtils.clamp(s.smoothedAccel * 0.009, -0.04, 0.11));
    // Inward body banking when turning sharply at speed!
    const targetBankZ = THREE.MathUtils.clamp(-s.smoothedTurnRate * speed * 0.0045, -0.22, 0.22);
    s.smoothedLeanX = THREE.MathUtils.lerp(s.smoothedLeanX, targetLeanX, Math.min(1, dt * 10));
    s.smoothedBankZ = THREE.MathUtils.lerp(s.smoothedBankZ, targetBankZ, Math.min(1, dt * 10));

    if (pa.torso && pa.leftLeg && pa.rightLeg && pa.leftArm && pa.rightArm) {
      // Reset rotational accents smoothly each frame before blending active pose
      let pLegX = 0;
      let pLegY = 0;
      let pKneeX = 0;
      let pFootX = 0;
      let pFootY = 0;
      let sLegX = 0;
      let sKneeX = 0;
      // Positive rotX = forward (-Z). Negative lArmZ = left outward abduction; Positive rArmZ = right outward abduction!
      let lArmX = 0;
      let lArmZ = -0.1;
      let lElbowX = 0.18;
      let lElbowY = 0;
      let lWristX = 0;
      let rArmX = 0;
      let rArmZ = 0.1;
      let rElbowX = 0.18;
      let rElbowY = 0;
      let rWristX = 0;
      let hipY = 0.9;
      let hipRotX = s.smoothedLeanX;
      let hipRotY = 0;
      let hipRotZ = s.smoothedBankZ;
      let upperTwistY = 0;
      let torsoRecoilZ = 0;
      let upperTorsoX = 0;
      let headRotX = 0;

      let sFootX = 0;

      // Remember: in Three.js (+Y up, -Z forward), NEGATIVE knee.rotation.x bends the lower leg
      // BACKWARD so the heel kicks up naturally behind the player!
      if (s.activeMode === 'gkSave' && s.gkDiveActive) {
        // --- GOALKEEPER HORIZONTAL DIVE & FAST SCRAMBLE-UP ANIMATION ---
        const t = s.gkDiveTimer / GK_DIVE_DURATION;
        const ext = t < 0.52 ? Math.sin((t / 0.52) * Math.PI * 0.5) : 1 - (t - 0.52) / 0.48;
        if (s.gkDiveDir !== 0) {
          hipRotZ = s.gkDiveDir * ext * 1.32;
          hipY = 0.9 - ext * 0.42;
          lArmZ = -0.35 - ext * 0.25;
          rArmZ = 0.35 + ext * 0.25;
          lArmX = ext * 2.55;
          rArmX = ext * 2.55;
          lElbowX = 0.14;
          rElbowX = 0.14;
          sLegX = 0.22 * ext;
          sKneeX = -0.52 * ext;
          pLegX = -0.15 * ext;
          pKneeX = -0.22 * ext;
        } else {
          hipY = s.gkHighReach ? 0.9 + ext * 0.42 : 0.86;
          lArmZ = -0.55 * ext - 0.15;
          rArmZ = 0.55 * ext + 0.15;
          lArmX = ext * (s.gkHighReach ? 2.65 : 1.35);
          rArmX = ext * (s.gkHighReach ? 2.65 : 1.35);
          lElbowX = 0.15;
          rElbowX = 0.15;
          sKneeX = -0.3 * ext;
          pKneeX = -0.3 * ext;
        }
      } else if (s.headerActive) {
        // --- 3-STAGE AERIAL HEADER JUMP & ARM MECHANICS ---
        const ct = s.headerContactTime;
        const prepEnd = ct * 0.3;
        if (s.headerTimer < prepEnd) {
          const k = THREE.MathUtils.clamp(s.headerTimer / Math.max(0.04, prepEnd), 0, 1);
          const dip = Math.sin(k * Math.PI * 0.5);
          sLegX = 0.32 * dip;
          sKneeX = -0.58 * dip;
          pLegX = 0.32 * dip;
          pKneeX = -0.58 * dip;
          lArmX = -0.95 * dip;
          rArmX = -0.95 * dip;
          lArmZ = -0.26 * dip;
          rArmZ = 0.26 * dip;
          lElbowX = 0.42 * dip;
          rElbowX = 0.42 * dip;
          lWristX = -0.18 * dip;
          rWristX = -0.18 * dip;
          hipRotX = -0.18 * dip;
          hipY = 0.9 - 0.11 * dip;
        } else if (s.headerTimer < ct) {
          const k = THREE.MathUtils.clamp((s.headerTimer - prepEnd) / Math.max(0.05, ct - prepEnd), 0, 1);
          const rise = Math.sin(k * Math.PI * 0.5);
          const archPhase = THREE.MathUtils.clamp((k - 0.45) / 0.55, 0, 1);
          sLegX = THREE.MathUtils.lerp(0.32, 0.88, rise);
          sKneeX = -THREE.MathUtils.lerp(0.58, 1.38, rise);
          pLegX = THREE.MathUtils.lerp(0.32, -0.35, rise);
          pKneeX = -THREE.MathUtils.lerp(0.58, 0.48, rise);

          lArmZ = THREE.MathUtils.lerp(-0.26, -HEADER_SHOULDER_ABD, rise);
          rArmZ = THREE.MathUtils.lerp(0.26, HEADER_SHOULDER_ABD, rise);
          lArmX = THREE.MathUtils.lerp(-0.95, 0.22, Math.min(1, k * 1.45)) - 0.62 * archPhase;
          rArmX = THREE.MathUtils.lerp(-0.95, 0.22, Math.min(1, k * 1.45)) - 0.62 * archPhase;
          lElbowX = THREE.MathUtils.lerp(0.42, ELBOW_RIGHT_ANGLE, rise);
          rElbowX = THREE.MathUtils.lerp(0.42, ELBOW_RIGHT_ANGLE, rise);
          lElbowY = -0.15 * archPhase;
          rElbowY = 0.15 * archPhase;

          hipRotX = THREE.MathUtils.lerp(-0.1, 0.34, archPhase);
          upperTorsoX = 0.26 * archPhase;
          headRotX = 0.34 * archPhase;
          hipY = 0.92;
        } else {
          const k = THREE.MathUtils.clamp(
            (s.headerTimer - ct) / Math.max(0.08, s.headerDuration - ct),
            0,
            1,
          );
          const snap = Math.sin(Math.min(1, k * 2.2) * Math.PI * 0.5) * (1 - k * 0.55);
          sLegX = 0.88 * (1 - k);
          sKneeX = -1.38 * (1 - k);
          pLegX = -0.35 * (1 - k);
          pKneeX = -0.48 * (1 - k);

          lArmZ = THREE.MathUtils.lerp(-HEADER_SHOULDER_ABD, -0.36, Math.min(1, k * 1.8));
          rArmZ = THREE.MathUtils.lerp(HEADER_SHOULDER_ABD, 0.36, Math.min(1, k * 1.8));
          lArmX = THREE.MathUtils.lerp(-0.4, 0.52, snap);
          rArmX = THREE.MathUtils.lerp(-0.4, 0.52, snap);
          lElbowX = THREE.MathUtils.lerp(ELBOW_RIGHT_ANGLE, 1.35, snap) * (1 - k * 0.5);
          rElbowX = THREE.MathUtils.lerp(ELBOW_RIGHT_ANGLE, 1.35, snap) * (1 - k * 0.5);
          lElbowY = -FOREARM_INWARD_RAD * (1 - k * 0.5);
          rElbowY = FOREARM_INWARD_RAD * (1 - k * 0.5);
          lWristX = -0.25 * snap;
          rWristX = -0.25 * snap;

          hipRotX = -0.44 * snap;
          upperTorsoX = -0.34 * snap;
          headRotX = -0.62 * snap;
          hipY = 0.9 - 0.05 * (1 - k);
        }
      } else if (s.activeMode === 'shooting' && s.shootRunupActive) {
        // --- FLUID CURVED 3-STEP RUN-UP BLENDING INTO LOADING BACKSWING ---
        const u = THREE.MathUtils.clamp(s.shootRunupTimer / RUNUP_DURATION, 0, 1);
        const runPhase = u * Math.PI * 3.0; // 3 crisp athletic strides!
        const legSin = Math.sin(runPhase);
        const coilBlend = THREE.MathUtils.smoothstep(u, 0.56, 0.92);

        // Articulated running stride with 90° lagging knees
        const runHipL = legSin * 0.68;
        const runHipR = -legSin * 0.68;
        const runKneeL = -THREE.MathUtils.lerp(KNEE_MIN_BEND, THREE.MathUtils.degToRad(88), Math.max(0, Math.sin(runPhase + Math.PI * 0.5)));
        const runKneeR = -THREE.MathUtils.lerp(KNEE_MIN_BEND, THREE.MathUtils.degToRad(88), Math.max(0, Math.sin(runPhase + Math.PI * 1.5)));

        // Smoothly load right leg back & plant left foot on final stride
        const plantLegX = 0.34;
        const plantKneeX = -THREE.MathUtils.degToRad(34);
        const coilLegX = -0.78 - 0.25 * s.shootPendingCharge;
        const coilKneeX = -THREE.MathUtils.degToRad(96);

        sLegX = THREE.MathUtils.lerp(runHipL, plantLegX, coilBlend);
        sKneeX = THREE.MathUtils.lerp(runKneeL, plantKneeX, coilBlend);
        pLegX = THREE.MathUtils.lerp(runHipR, coilLegX, coilBlend);
        pKneeX = THREE.MathUtils.lerp(runKneeR, coilKneeX, coilBlend);
        pFootX = -0.22 * coilBlend;

        // Opposite running arms opening gracefully into wide counterbalance flare
        lArmX = THREE.MathUtils.lerp(-legSin * 0.72, 0.52, coilBlend);
        lArmZ = THREE.MathUtils.lerp(-0.16, -0.96, coilBlend);
        lElbowX = THREE.MathUtils.lerp(ELBOW_RIGHT_ANGLE, 0.95, coilBlend);
        rArmX = THREE.MathUtils.lerp(legSin * 0.72, -0.36, coilBlend);
        rArmZ = THREE.MathUtils.lerp(0.16, 0.38, coilBlend);
        rElbowX = THREE.MathUtils.lerp(ELBOW_RIGHT_ANGLE, 0.72, coilBlend);

        hipRotX = THREE.MathUtils.lerp(-0.14, 0.08 - 0.14 * s.shootPendingCharge, coilBlend);
        hipRotY = 0.34 * coilBlend;
        hipRotZ = THREE.MathUtils.lerp(0.08, -0.14, coilBlend); // Athletic lean into the instep!
        upperTwistY = -0.28 * coilBlend;
        hipY = 0.9 - 0.04 * coilBlend + Math.abs(Math.cos(runPhase)) * 0.055 * (1 - coilBlend);
      } else if (s.actionKind === 'pass' || s.actionKind === 'drivenPass' || s.actionKind === 'lob') {
        // --- 3-STAGE PROCEDURAL PASSING ANIMATION (correct negative knee bend!) ---
        const t = s.actionTimer / s.actionDuration;
        if (t < 0.3) {
          const k = t / 0.3;
          sLegX = 0.24 * k;
          sKneeX = -0.32 * k;
          pLegX = -0.34 * k;
          pLegY = -0.78 * k;
          pKneeX = -0.44 * k;
          pFootY = -0.45 * k;
          hipRotY = 0.22 * k;
          upperTwistY = -0.18 * k;
          lArmZ = -0.48 * k - 0.1;
          rArmZ = 0.26 * k + 0.1;
          lElbowX = 0.72;
          rElbowX = 0.55;
          hipY = 0.9 - 0.045 * k;
        } else if (t < 0.52) {
          const k = (t - 0.3) / 0.22;
          const ease = k * k * (3 - 2 * k);
          sLegX = 0.24;
          sKneeX = -0.34;
          pLegX = THREE.MathUtils.lerp(-0.34, 0.52, ease);
          pLegY = -0.78;
          pKneeX = -THREE.MathUtils.lerp(0.44, 0.14, ease);
          pFootY = -0.48;
          pFootX = -0.12;
          hipRotY = THREE.MathUtils.lerp(0.22, -0.14, ease);
          hipRotX = s.actionKind === 'lob' ? 0.14 : -0.12;
          upperTwistY = 0.16 * ease;
          lArmZ = -0.62;
          rArmZ = 0.34;
          lElbowX = 0.85;
          rElbowX = 0.6;
          hipY = 0.855;
        } else {
          const k = 1 - (t - 0.52) / 0.48;
          const ease = k * k * (3 - 2 * k);
          sLegX = 0.24 * ease;
          sKneeX = -0.28 * ease;
          pLegX = 0.52 * ease;
          pLegY = -0.78 * ease;
          pKneeX = -0.22 * ease;
          pFootY = -0.48 * ease;
          hipRotY = -0.14 * ease;
          lArmZ = -0.52 * ease - 0.1;
          rArmZ = 0.28 * ease + 0.1;
          lElbowX = 0.6 * ease + 0.18;
          rElbowX = 0.45 * ease + 0.18;
          hipY = 0.9 - 0.03 * ease;
        }
      } else if (s.trapRecoilTimer > 0) {
        // --- FIRST-TOUCH LIMB "GIVE" (SPRING DAMPING RECOIL) ---
        const rt = 1 - s.trapRecoilTimer / TRAP_RECOIL_DURATION;
        const give = Math.sin(Math.min(1, rt) * Math.PI);
        const surf = s.trapRecoilSurface;
        if (surf === 'FOOT') {
          sLegX = 0.14;
          sKneeX = -0.22;
          pLegX = 0.24 - 0.48 * give;
          pLegY = -0.68;
          pKneeX = -(0.34 + 0.16 * give);
          pFootY = -0.45;
          pFootX = 0.12 - 0.2 * give;
          hipRotY = 0.18;
          hipY = 0.86 - 0.03 * give;
          lArmZ = -0.42;
          rArmZ = 0.36;
          lElbowX = 0.65;
          rElbowX = 0.65;
        } else if (surf === 'THIGH') {
          sLegX = 0.12;
          sKneeX = -0.22;
          pLegX = 0.92 * (1 - 0.72 * rt);
          pKneeX = -1.24 * (1 - 0.58 * rt);
          torsoRecoilZ = 0.14 * give;
          hipRotX = 0.06 + 0.08 * give;
          hipY = 0.87 - 0.04 * give;
          lArmZ = -0.58;
          rArmZ = 0.58;
          lElbowX = 0.8;
          rElbowX = 0.8;
        } else if (surf === 'CHEST') {
          hipRotX = 0.26 + 0.26 * give;
          torsoRecoilZ = 0.22 * give;
          lArmZ = -0.92 - 0.18 * give;
          rArmZ = 0.92 + 0.18 * give;
          lArmX = -0.22;
          rArmX = -0.22;
          lElbowX = 0.95;
          rElbowX = 0.95;
          sKneeX = -0.26;
          pKneeX = -0.26;
          hipY = 0.86;
        } else {
          pLegX = 0.42 * give;
          pLegY = 0.35;
          pKneeX = -0.35 * give;
          hipRotX = -0.22;
          lArmX = -0.55;
          rArmX = 0.4;
          lArmZ = -0.3;
          rArmZ = 0.3;
          lElbowX = 1.1;
          rElbowX = 1.1;
          hipY = 0.9;
        }
      } else if (s.trapAnticipateActive) {
        const surf = s.trapAnticipateSurface;
        if (surf === 'FOOT') {
          sLegX = 0.12;
          sKneeX = -0.2;
          pLegX = 0.28;
          pLegY = -0.66;
          pKneeX = -0.3;
          pFootY = -0.45;
          pFootX = 0.14;
          hipRotY = 0.16;
          hipY = 0.87;
          lArmZ = -0.36;
          rArmZ = 0.32;
          lElbowX = 0.55;
          rElbowX = 0.55;
        } else if (surf === 'THIGH') {
          sLegX = 0.1;
          sKneeX = -0.18;
          pLegX = 0.88;
          pKneeX = -1.22;
          hipY = 0.89;
          lArmZ = -0.54;
          rArmZ = 0.54;
          lElbowX = 0.78;
          rElbowX = 0.78;
        } else if (surf === 'CHEST') {
          hipRotX = 0.24;
          lArmZ = -0.88;
          rArmZ = 0.88;
          lArmX = -0.2;
          rArmX = -0.2;
          lElbowX = 0.9;
          rElbowX = 0.9;
          sKneeX = -0.22;
          pKneeX = -0.22;
          hipY = 0.88;
        } else {
          hipRotX = -0.18;
          pLegX = 0.22;
          pKneeX = -0.24;
          lArmZ = -0.32;
          rArmZ = 0.32;
          lElbowX = 1.0;
          rElbowX = 1.0;
        }
      } else if (s.isChargingPass || s.isChargingLob) {
        const c = s.shotCharge;
        sLegX = 0.22 * (0.4 + 0.6 * c);
        sKneeX = -0.28 * (0.4 + 0.6 * c);
        pLegX = -0.24 - 0.32 * c;
        pLegY = -0.62 * (0.5 + 0.5 * c);
        pKneeX = -(0.4 + 0.34 * c);
        pFootY = -0.38;
        hipRotY = 0.18 + 0.14 * c;
        upperTwistY = -0.14 - 0.1 * c;
        hipRotX = s.isChargingLob ? 0.08 + 0.08 * c : -0.05;
        lArmZ = -0.45 - 0.2 * c;
        rArmZ = 0.24;
        lElbowX = 0.82;
        rElbowX = 0.62;
        hipY = 0.87;
      } else if (s.isChargingShot) {
        // Fluid athletic pre-shot coil (keeps knees naturally bent backward!)
        const c = s.shotCharge;
        const e = c * c * (3 - 2 * c);
        sLegX = 0.24 * (0.35 + 0.65 * e);
        sKneeX = -(0.28 + 0.18 * e);
        pLegX = -0.32 - 0.52 * e;
        pKneeX = -(0.52 + 0.88 * e); // Tuck heel back while loading!
        pFootX = -0.18 * e;
        hipRotY = 0.24 + 0.2 * e;
        hipRotZ = -0.08 * e;
        upperTwistY = -0.22 - 0.16 * e;
        hipRotX = s.shotStyle === 'chip' ? 0.12 : 0.06 - 0.12 * e;
        lArmX = 0.36 + 0.28 * e;
        lArmZ = -0.58 - 0.34 * e;
        lElbowX = 0.92;
        rArmX = -0.28 * e;
        rArmZ = 0.26 * e;
        rElbowX = 0.68;
        hipY = 0.86;
      } else if (s.actionKind !== 'none') {
        // --- FLUID IN-STRIDE WHIP-AND-WRAP SHOOTING MOTION ---
        // Hip leads -> knee lags & snaps straight at impact -> full wrap-around follow-through!
        const t = THREE.MathUtils.clamp(s.actionTimer / s.actionDuration, 0, 1);
        const pow = 0.72 + s.actionCharge * 0.38;
        if (t < 0.26) {
          // Stage 1: Plant & explosive forward hip drive while knee stays cocked
          const k = t / 0.26;
          const ease = k * k * (3 - 2 * k);
          sLegX = 0.32;
          sKneeX = -THREE.MathUtils.degToRad(34);
          pLegX = THREE.MathUtils.lerp(-0.92 * pow, 0.28 * pow, ease);
          pKneeX = -THREE.MathUtils.lerp(THREE.MathUtils.degToRad(98), THREE.MathUtils.degToRad(62), ease);
          pFootX = -0.26;
          pLegY = s.actionKind === 'finesse' ? -0.32 : 0;
          hipRotY = THREE.MathUtils.lerp(0.4, -0.08, ease);
          upperTwistY = THREE.MathUtils.lerp(-0.34, 0.12, ease);
          hipRotX = s.actionKind === 'chip' ? 0.2 : -0.1 * pow;
          hipRotZ = -0.14;
          lArmX = THREE.MathUtils.lerp(0.48, -0.45, ease);
          lArmZ = -0.96;
          lElbowX = 1.05;
          rArmX = THREE.MathUtils.lerp(-0.32, 0.34, ease);
          rArmZ = 0.36;
          rElbowX = 0.85;
          hipY = 0.85;
        } else if (t < 0.46) {
          // Stage 2: Knee whip extension right through the ball (classic in-stride lash!)
          const k = (t - 0.26) / 0.2;
          const whip = Math.sin(k * Math.PI * 0.5);
          sLegX = THREE.MathUtils.lerp(0.32, 0.14, whip);
          sKneeX = -THREE.MathUtils.lerp(THREE.MathUtils.degToRad(34), THREE.MathUtils.degToRad(18), whip);
          pLegX = THREE.MathUtils.lerp(0.28 * pow, 0.94 * pow, whip);
          pKneeX = -THREE.MathUtils.lerp(THREE.MathUtils.degToRad(62), THREE.MathUtils.degToRad(12), whip);
          pFootX = -0.32;
          pLegY = s.actionKind === 'finesse' ? THREE.MathUtils.lerp(-0.32, 0.38, whip) : 0.1 * whip;
          hipRotY = THREE.MathUtils.lerp(-0.08, -0.42, whip);
          upperTwistY = THREE.MathUtils.lerp(0.12, 0.36, whip);
          hipRotX = s.actionKind === 'chip' ? 0.24 : -0.18 * pow;
          hipRotZ = THREE.MathUtils.lerp(-0.14, -0.2, whip);
          lArmX = -0.58;
          lArmZ = -0.88;
          lElbowX = 1.1;
          rArmX = 0.48;
          rArmZ = 0.32;
          rElbowX = 0.9;
          hipY = 0.87;
        } else {
          // Stage 3: Fluid wrap-around deceleration landing cleanly back in stride
          const k = (t - 0.46) / 0.54;
          const relax = 1 - k * k * (3 - 2 * k);
          sLegX = 0.14 * relax;
          sKneeX = -THREE.MathUtils.degToRad(18) * relax;
          pLegX = 0.94 * pow * relax;
          pKneeX = -THREE.MathUtils.lerp(THREE.MathUtils.degToRad(12), THREE.MathUtils.degToRad(48), Math.sin(k * Math.PI)) * relax;
          pLegY = (s.actionKind === 'finesse' ? 0.38 : 0.14) * relax;
          pFootX = -0.32 * relax;
          hipRotY = -0.42 * relax;
          upperTwistY = 0.36 * relax;
          hipRotX = (s.actionKind === 'chip' ? 0.24 : -0.14) * relax;
          hipRotZ = -0.2 * relax;
          lArmX = -0.55 * relax;
          lArmZ = -0.78 * relax - 0.1;
          lElbowX = 0.92 * relax + 0.18;
          rArmX = 0.48 * relax;
          rArmZ = 0.26 * relax + 0.1;
          rElbowX = 0.72 * relax + 0.18;
          hipY = 0.9 - 0.03 * relax;
        }
      } else {
        // --- HUMAN-LIKE LOCOMOTION: 2-SEGMENT LEGS WITH 90° PHASE-LAGGED KNEE BEND (15° -> 95°) ---
        const idleBreath = Math.sin(s.idlePhase) * 0.018;
        const locoBlend = THREE.MathUtils.clamp(speed / 1.4, 0, 1);
        const strideAmp = THREE.MathUtils.clamp(0.28 + speedRatio * 0.42, 0.28, 0.88);
        const legSin = Math.sin(s.animPhase);
        const swing = legSin * strideAmp;
        const stutter = isDecelerating ? Math.sin(s.stutterPhase) * 0.14 : 0;

        // Upper thigh hip swing (sine wave A)
        sLegX = swing * locoBlend + stutter;
        pLegX = -swing * locoBlend - stutter;

        // Lower calf/foot knee bend (sine wave B lagging hip by 90°!)
        // Bends sharply up to 95° as leg swings forward (heel tucks behind), extends to 15° on foot impact!
        const peakKneeFlex = THREE.MathUtils.lerp(
          THREE.MathUtils.degToRad(52),
          KNEE_MAX_BEND,
          THREE.MathUtils.clamp(speedRatio * 0.78, 0, 1),
        );
        const kneeWaveL = Math.max(0, Math.sin(s.animPhase + Math.PI * 0.5));
        const kneeWaveR = Math.max(0, Math.sin(s.animPhase + Math.PI + Math.PI * 0.5));
        // Negative X rotation bends lower leg BACKWARD naturally!
        const targetKneeL = -THREE.MathUtils.lerp(KNEE_MIN_BEND, peakKneeFlex, kneeWaveL);
        const targetKneeR = -THREE.MathUtils.lerp(KNEE_MIN_BEND, peakKneeFlex, kneeWaveR);
        sKneeX = targetKneeL * locoBlend - (isDecelerating ? 0.22 : 0.04 * (1 - locoBlend));
        pKneeX = targetKneeR * locoBlend - (isDecelerating ? 0.22 : 0.04 * (1 - locoBlend));

        // Subtle ankle plantar/dorsiflexion during stride
        sFootX = Math.sin(s.animPhase - 0.4) * 0.2 * locoBlend;
        pFootX = -Math.sin(s.animPhase - 0.4) * 0.2 * locoBlend;

        // Shoulders swing strictly OPPOSITE to legs!
        const armAmp = THREE.MathUtils.clamp(0.48 + speedRatio * 0.36, 0.45, 0.98);
        const lArmDir = -legSin;
        const rArmDir = legSin;
        lArmX = lArmDir * armAmp * locoBlend + (1 - locoBlend) * Math.sin(s.idlePhase) * 0.04;
        rArmX = rArmDir * armAmp * locoBlend - (1 - locoBlend) * Math.sin(s.idlePhase) * 0.04;
        lArmZ = -(0.11 + speedRatio * 0.06);
        rArmZ = 0.11 + speedRatio * 0.06;

        // Dynamic elbow bend: closes to ~75° at chest height forward, opens to ~115° driving past hip back!
        const lFwd01 = (lArmDir + 1) * 0.5;
        const rFwd01 = (rArmDir + 1) * 0.5;
        const runElbowL = THREE.MathUtils.lerp(ELBOW_OPEN_BACKSWING, ELBOW_CLOSED_FORWARD, lFwd01);
        const runElbowR = THREE.MathUtils.lerp(ELBOW_OPEN_BACKSWING, ELBOW_CLOSED_FORWARD, rFwd01);
        lElbowX = THREE.MathUtils.lerp(0.18, runElbowL, locoBlend);
        rElbowX = THREE.MathUtils.lerp(0.18, runElbowR, locoBlend);

        // Angle forearms slightly inward (~12° toward sternum)
        lElbowY = -FOREARM_INWARD_RAD * locoBlend;
        rElbowY = FOREARM_INWARD_RAD * locoBlend;

        // Phase-delayed wrist lag
        const wristLagSin = Math.sin(s.animPhase - 0.58);
        const lagAmp = 0.24 * locoBlend * Math.min(1.1, speedRatio);
        lWristX = -wristLagSin * lagAmp;
        rWristX = wristLagSin * lagAmp;

        hipY =
          0.9 +
          idleBreath * (1 - locoBlend) +
          Math.abs(Math.cos(s.animPhase)) * 0.068 * Math.min(1, speedRatio) * locoBlend -
          (isDecelerating ? 0.04 : 0);
        upperTwistY = -swing * 0.18 * locoBlend;
      }

      // Subtle foot-surface animation overlays for active dribbling touches
      if (s.dribbleAnimTimer > 0 && s.actionKind === 'none' && !isAnyCharging && !s.shootRunupActive) {
        s.dribbleAnimTimer = Math.max(0, s.dribbleAnimTimer - dt);
        const dk = Math.sin((s.dribbleAnimTimer / 0.24) * Math.PI);
        if (s.dribbleAnimKind === 'sole') {
          pFootX += 0.36 * dk;
          pFootY -= 0.28 * dk;
          pLegX += 0.14 * dk;
        } else if (s.dribbleAnimKind === 'instepIn') {
          pLegY -= 0.35 * dk;
          pFootY -= 0.32 * dk;
        } else if (s.dribbleAnimKind === 'instepOut' || s.dribbleAnimKind === 'knockOn') {
          pLegY += 0.32 * dk;
          pFootY += 0.28 * dk;
          pLegX += (s.dribbleAnimKind === 'knockOn' ? 0.34 : 0.18) * dk;
        } else if (s.dribbleAnimKind === 'cut') {
          pLegY -= 0.58 * s.cutSpinDir * dk;
          pKneeX -= 0.35 * dk;
          hipRotZ += -0.14 * s.cutSpinDir * dk;
        }
      }

      pa.leftLeg.rotation.x = sLegX;
      pa.leftLeg.rotation.y = 0;
      pa.rightLeg.rotation.x = pLegX;
      pa.rightLeg.rotation.y = pLegY;
      if (pa.leftKnee) pa.leftKnee.rotation.x = sKneeX;
      if (pa.rightKnee) pa.rightKnee.rotation.x = pKneeX;
      if (pa.rightFoot) {
        pa.rightFoot.rotation.x = pFootX;
        pa.rightFoot.rotation.y = pFootY;
      }
      if (pa.leftFoot) {
        pa.leftFoot.rotation.x = sFootX;
        pa.leftFoot.rotation.y = 0;
      }
      pa.leftArm.rotation.x = lArmX;
      pa.leftArm.rotation.z = lArmZ;
      pa.rightArm.rotation.x = rArmX;
      pa.rightArm.rotation.z = rArmZ;
      if (pa.leftElbow) {
        pa.leftElbow.rotation.x = lElbowX;
        pa.leftElbow.rotation.y = lElbowY;
      }
      if (pa.rightElbow) {
        pa.rightElbow.rotation.x = rElbowX;
        pa.rightElbow.rotation.y = rElbowY;
      }
      if (pa.leftWrist) pa.leftWrist.rotation.x = lWristX;
      if (pa.rightWrist) pa.rightWrist.rotation.x = rWristX;
      pa.torso.position.y = hipY;
      pa.torso.position.z = torsoRecoilZ;
      pa.torso.rotation.x = hipRotX;
      pa.torso.rotation.y = hipRotY;
      pa.torso.rotation.z = hipRotZ;
      if (pa.upperTorso) {
        pa.upperTorso.rotation.y = upperTwistY;
        pa.upperTorso.rotation.x = upperTorsoX;
      }
      if (pa.head) pa.head.rotation.x = headRotX;
    }

    // 4. Ball Physics, Dribbling State Machine, Magnus Curve & Realistic Grass Restitution
    const ballR = getConfig('ballRadius');
    const distToBall = Math.hypot(s.ballPos.x - s.playerPos.x, s.ballPos.z - s.playerPos.z);

    // --- PREDICTIVE FIRST-TOUCH BALL TRAPPING CONTACT ---
    const isIncomingForTrap =
      !s.ballControlled &&
      !s.ballShotInFlight &&
      s.trapCooldown <= 0 &&
      !s.isChargingShot &&
      s.actionKind === 'none' &&
      ((s.activeMode === 'shooting' && s.shotPassState === 'incoming') ||
        (s.activeMode === 'longPass' && s.longPassPhase === 'incoming'));

    if (isIncomingForTrap && distToBall < 1.45 && s.ballPos.y < 1.92) {
      const incomingSpd = Math.hypot(s.ballVel.x, s.ballVel.z);
      const surface: TrapSurface = sprintHeld
        ? 'SPRINT'
        : s.ballPos.y < 0.4
          ? 'FOOT'
          : s.ballPos.y < 1.1
            ? 'THIGH'
            : 'CHEST';

      s.trapRecoilSurface = surface;
      s.trapRecoilTimer = TRAP_RECOIL_DURATION;
      s.trapCooldown = 0.36;
      s.trapAnticipateActive = false;
      s.trapIncomingDirX = incomingSpd > 0.1 ? s.ballVel.x / incomingSpd : 0;
      s.trapIncomingDirZ = incomingSpd > 0.1 ? s.ballVel.z / incomingSpd : 1;

      if (s.activeMode === 'shooting' && s.shotPassState === 'incoming') {
        s.shotPassState = 'live';
        s.shotRoundTouches = 1;
        s.shotTouchAccum = 0;
      }

      if (sprintHeld) {
        // SPRINT RECEPTION (RT / Shift): Heavy knock-on touch 1.8m forward into open space!
        const pushDirX = isMoving ? _moveVec.x : -Math.sin(s.playerRotY);
        const pushDirZ = isMoving ? _moveVec.z : -Math.cos(s.playerRotY);
        const pushMag = Math.max(4.6, incomingSpd * 0.45);
        s.ballPos.x = s.playerPos.x + pushDirX * 1.15;
        s.ballPos.z = s.playerPos.z + pushDirZ * 1.15;
        s.ballPos.y = Math.min(0.45, Math.max(ballR, s.ballPos.y * 0.45));
        s.ballVel.set(pushDirX * pushMag, 0.35, pushDirZ * pushMag);
        s.ballControlled = false;
        s.lastActionLabel = 'HEAVY TOUCH (SPRINT)';
        s.lastActionLabelTimer = 1.25;
        spawnBurst(s.ballPos.x, Math.max(0.15, s.ballPos.y), s.ballPos.z, '#f97316', 10, 3.4);
      } else {
        // CUSHIONED TRAP: Absorb 75-85% incoming velocity, kill vertical bounce, settle smoothly onto grass!
        const damp = 0.18;
        const dropY = surface === 'FOOT' ? ballR : surface === 'THIGH' ? 0.55 : 0.92;
        if (isMoving && moveMag > 0.25) {
          // Directional First Touch (LS tilted): redirect 0.6m ahead & carry 35% incoming speed into new angle
          const redirSpd = Math.max(2.2, incomingSpd * 0.35);
          s.ballPos.x = s.playerPos.x + _moveVec.x * 0.65;
          s.ballPos.z = s.playerPos.z + _moveVec.z * 0.65;
          s.ballPos.y = dropY;
          s.ballVel.set(_moveVec.x * redirSpd, surface === 'FOOT' ? 0 : -0.6, _moveVec.z * redirSpd);
          s.lastActionLabel = `${surface} · DIRECTIONAL TOUCH`;
        } else {
          // Deadened cushion trap dropping cleanly into stride
          s.ballPos.x = s.playerPos.x - Math.sin(s.playerRotY) * 0.62;
          s.ballPos.z = s.playerPos.z - Math.cos(s.playerRotY) * 0.62;
          s.ballPos.y = dropY;
          s.ballVel.set(s.ballVel.x * damp, surface === 'FOOT' ? 0 : -0.4, s.ballVel.z * damp);
          s.lastActionLabel = `${surface} CUSHION`;
        }
        s.ballControlled = surface === 'FOOT';
        s.ballSpinY = 0;
        s.ballBackspin = 0;
        s.lastActionLabelTimer = 1.25;
        spawnBurst(
          s.ballPos.x,
          Math.max(0.15, s.ballPos.y),
          s.ballPos.z,
          surface === 'CHEST' ? '#38bdf8' : surface === 'THIGH' ? '#a78bfa' : '#4ade80',
          9,
          2.6,
        );
      }

      if (s.activeMode === 'longPass' && s.longPassPhase === 'incoming') {
        s.longPassPhase = 'return';
        if (!sprintHeld) {
          s.drillScore += 20;
          s.coachMessage = `Clean ${surface.toLowerCase()} trap (+20)! Aim & play a long pass back to me.`;
          s.coachTone = 'positive';
        } else {
          s.coachMessage = `Heavy sprint touch — chase it down and return the long pass!`;
          s.coachTone = 'warn';
        }
      }
      gameAudio.playCrispClick();
      pushHud(true);
    } else if (
      s.kickCooldown <= 0.08 &&
      s.actionKind === 'none' &&
      !s.isChargingShot &&
      !s.shootRunupActive &&
      !s.ballShotInFlight &&
      !(s.activeMode === 'shooting' && s.shotPassState === 'waiting') &&
      !(s.activeMode === 'longPass' && s.longPassPhase === 'waiting') &&
      distToBall < (closeMod ? 1.56 : controlMod ? 1.52 : sprintHeld ? 1.48 : 1.38) &&
      s.ballPos.y < 0.72
    ) {
      s.ballControlled = true;
      s.ballSpinY = 0;
      s.ballBackspin = 0;
    }

    // Extra dribble touch penalty counting while carrying the ball after receiving coach's pass
    if (s.activeMode === 'shooting' && s.ballControlled && s.shotRoundTouches >= 1 && speed > 0.7) {
      s.shotTouchAccum += dt;
      if (s.shotTouchAccum >= 0.72 && s.shotRoundTouches < 3) {
        s.shotTouchAccum = 0;
        s.shotRoundTouches += 1;
        const pen = Math.min(SHOT_MAX_TOUCH_PENALTY, s.shotRoundTouches * SHOT_TOUCH_PENALTY);
        s.lastActionLabel = `TOUCH ${s.shotRoundTouches} (-${pen} PTS)`;
        s.lastActionLabelTimer = 1.05;
        pushHud(true);
      }
    }

    if (
      s.ballShotInFlight &&
      !(s.activeMode === 'longPass' && s.longPassPhase === 'return') &&
      s.ballVel.length() < 3.6 &&
      s.ballPos.y <= ballR + 0.04
    ) {
      s.ballShotInFlight = false;
      s.ballSpinY = 0;
    }

    if (s.ballControlled) {
      // Update Dribbling State Machine with exact touch cadence, distance ahead & foot surface!
      if (s.dribbleTouchTimer > 0) s.dribbleTouchTimer = Math.max(0, s.dribbleTouchTimer - dt);

      if (s.actionKind !== 'none' || isAnyCharging) {
        s.dribbleTargetLead = 0.68;
      } else if (!isMoving) {
        s.dribbleState = 'NONE';
        s.dribbleTargetLead = 0.56;
      } else if (sharpCutTriggered) {
        s.dribbleTargetLead = 0.42;
      } else if (sprintHeld) {
        // FULL SPRINT (RT): Every 3-4 strides, 1.5 - 2.5m ahead, Outside Laces knock-on!
        s.dribbleState = 'SPRINT KNOCK-ON';
        if (s.dribbleTouchTimer <= 0) {
          s.dribbleTouchTimer = 0.82;
          s.dribbleTargetLead = 1.55 + Math.random() * 0.8; // 1.55m - 2.35m knock-on!
          s.dribbleAnimKind = 'knockOn';
          s.dribbleAnimTimer = 0.22;
          s.ballSpinY = (s.dribbleFootAlt % 2 === 0 ? 1 : -1) * 0.45; // Subtle outside-foot bend
          s.dribbleFootAlt += 1;
          spawnBurst(s.ballPos.x, 0.06, s.ballPos.z, '#86efac', 4, 2.2);
        }
      } else if (controlMod) {
        // CONTROLLED SPRINT (RB): Every 1-2 steps, 0.5 - 0.7m ahead, Inside & Outside Instep
        s.dribbleState = 'CONTROL SPRINT';
        if (s.dribbleTouchTimer <= 0) {
          s.dribbleTouchTimer = 0.38;
          s.dribbleTargetLead = 0.5 + Math.random() * 0.2;
          s.dribbleAnimKind = s.dribbleFootAlt % 2 === 0 ? 'instepIn' : 'instepOut';
          s.dribbleAnimTimer = 0.16;
          s.dribbleFootAlt += 1;
        }
      } else if (closeMod) {
        // STRAFE / CLOSE CONTROL (LB): Every step, 0.3 - 0.4m ahead, Sole Roll & Inside Foot
        s.dribbleState = 'CLOSE CONTROL';
        if (s.dribbleTouchTimer <= 0) {
          s.dribbleTouchTimer = 0.22;
          s.dribbleTargetLead = 0.3 + Math.random() * 0.1;
          s.dribbleAnimKind = 'sole';
          s.dribbleAnimTimer = 0.14;
        }
      } else {
        // Standard Jog carry
        s.dribbleState = 'NONE';
        if (s.dribbleTouchTimer <= 0) {
          s.dribbleTouchTimer = 0.48;
          s.dribbleTargetLead = 0.78 + Math.random() * 0.18;
          s.dribbleAnimKind = 'instepIn';
          s.dribbleAnimTimer = 0.15;
        }
      }

      const leadDist = s.dribbleTargetLead;
      const pullRate = closeMod ? 22.0 : controlMod ? 16.5 : sprintHeld ? 6.8 : 11.8;
      const desiredBx = s.playerPos.x - Math.sin(s.playerRotY) * leadDist;
      const desiredBz = s.playerPos.z - Math.cos(s.playerRotY) * leadDist;
      const pull = Math.min(1, dt * pullRate);
      s.prevBallPos.copy(s.ballPos);
      const oldX = s.ballPos.x;
      const oldZ = s.ballPos.z;
      s.ballPos.x = THREE.MathUtils.lerp(s.ballPos.x, desiredBx, pull);
      const nextBz = THREE.MathUtils.lerp(s.ballPos.z, desiredBz, pull);
      // Keep controlled ball behind the shooting zone (soft clamp matching active yardage)
      s.ballPos.z =
        s.activeMode === 'shooting' ? Math.max(s.shootBallZ - 1.5, nextBz) : nextBz;
      s.ballPos.y = ballR;
      s.ballVel.set(
        (s.ballPos.x - oldX) / Math.max(dt, 0.001),
        0,
        (s.ballPos.z - oldZ) / Math.max(dt, 0.001),
      );
    } else if (
      s.activeMode === 'longPass' &&
      s.longPassPhase === 'return' &&
      s.longPassCoachControlled
    ) {
      // Ball stays cushioned neatly at the coach's feet while he holds control before the next round
      s.dribbleState = 'NONE';
      s.prevBallPos.copy(s.ballPos);
      const bx = s.coachPos.x - Math.sin(s.coachRotY) * 0.52;
      const bz = s.coachPos.z - Math.cos(s.coachRotY) * 0.52;
      s.longPassCoachTrapY = THREE.MathUtils.lerp(s.longPassCoachTrapY, ballR, Math.min(1, dt * 11));
      s.ballPos.x = THREE.MathUtils.lerp(s.ballPos.x, bx, Math.min(1, dt * 16));
      s.ballPos.z = THREE.MathUtils.lerp(s.ballPos.z, bz, Math.min(1, dt * 16));
      s.ballPos.y = s.longPassCoachTrapY;
      s.ballVel.set(0, 0, 0);
      s.ballSpinY = 0;
    } else {
      s.dribbleState = 'NONE';
      s.prevBallPos.copy(s.ballPos);
      // Gravity + realistic downward topspin dip for high-charged shots clearing the wall!
      s.ballVel.y += (getConfig('gravity') - s.ballTopspin) * dt;

      // Realistic lateral Magnus curl for Finesse shots, Driven Passes & Outside-foot touches!
      if (Math.abs(s.ballSpinY) > 0.05) {
        const horizSpd = Math.hypot(s.ballVel.x, s.ballVel.z);
        if (horizSpd > 1.8) {
          const curveAngle = s.ballSpinY * 0.34 * dt;
          const cosA = Math.cos(curveAngle);
          const sinA = Math.sin(curveAngle);
          const nvx = s.ballVel.x * cosA - s.ballVel.z * sinA;
          const nvz = s.ballVel.x * sinA + s.ballVel.z * cosA;
          s.ballVel.x = nvx;
          s.ballVel.z = nvz;
        }
        s.ballSpinY *= Math.exp(-0.48 * dt);
      }

      s.ballPos.x += s.ballVel.x * dt;
      s.ballPos.y += s.ballVel.y * dt;
      s.ballPos.z += s.ballVel.z * dt;

      // Realistic grass friction & bounce restitution (0.58 => 2-3 diminishing hops)
      if (s.ballPos.y < ballR) {
        s.ballPos.y = ballR;
        s.ballTopspin = 0;
        if (Math.abs(s.ballVel.y) > 0.78) {
          const rest = s.ballBackspin > 0.8 ? 0.42 : BALL_RESTITUTION;
          s.ballVel.y = -s.ballVel.y * rest;
          if (s.ballBackspin > 0.5) {
            const check = 0.68;
            s.ballVel.x *= check;
            s.ballVel.z *= check;
            s.ballBackspin *= 0.4;
          }
          // Subtle spin damping on each grass hop
          s.ballSpinY *= 0.82;
          if (s.activeMode === 'longPass' && s.longPassPhase === 'incoming') {
            s.longPassBouncedCount += 1;
          }
          gameAudio.playFootstepStone();
        } else {
          s.ballVel.y = 0;
        }
        // Smooth natural-grass rolling resistance
        const drag = Math.exp(-1.28 * dt);
        s.ballVel.x *= drag;
        s.ballVel.z *= drag;
      } else {
        const airDrag = Math.exp(-0.18 * dt);
        s.ballVel.x *= airDrag;
        s.ballVel.z *= airDrag;
      }

      // Soft pitchside perimeter board rebounds
      const maxX = 32.6;
      const maxZ = 46.2;
      if (s.ballPos.x < -maxX) {
        s.ballPos.x = -maxX;
        s.ballVel.x = Math.abs(s.ballVel.x) * BALL_RESTITUTION;
      } else if (s.ballPos.x > maxX) {
        s.ballPos.x = maxX;
        s.ballVel.x = -Math.abs(s.ballVel.x) * BALL_RESTITUTION;
      }
      if (s.ballPos.z > maxZ && Math.abs(s.ballPos.x) > PITCH.GOAL_WIDTH / 2) {
        s.ballPos.z = maxZ;
        s.ballVel.z = -Math.abs(s.ballVel.z) * BALL_RESTITUTION;
      } else if (s.ballPos.z < -maxZ && Math.abs(s.ballPos.x) > PITCH.GOAL_WIDTH / 2) {
        s.ballPos.z = -maxZ;
        s.ballVel.z = Math.abs(s.ballVel.z) * BALL_RESTITUTION;
      }
    }

    // North & South Goal back-net & side-net containment + ripple
    const ghw = PITCH.GOAL_WIDTH / 2;
    if (
      s.ballPos.z <= PITCH.GOAL_Z &&
      s.ballPos.z >= PITCH.GOAL_Z - PITCH.GOAL_DEPTH &&
      Math.abs(s.ballPos.x) <= ghw &&
      s.ballPos.y <= PITCH.GOAL_HEIGHT
    ) {
      if (s.ballPos.z <= PITCH.GOAL_Z - PITCH.GOAL_DEPTH + ballR) {
        s.ballPos.z = PITCH.GOAL_Z - PITCH.GOAL_DEPTH + ballR;
        s.ballVel.z = Math.abs(s.ballVel.z) * 0.22;
        netRippleRef.current = 1.0;
      }
      if (s.ballPos.x <= -ghw + ballR) {
        s.ballPos.x = -ghw + ballR;
        s.ballVel.x = Math.abs(s.ballVel.x) * 0.25;
      } else if (s.ballPos.x >= ghw - ballR) {
        s.ballPos.x = ghw - ballR;
        s.ballVel.x = -Math.abs(s.ballVel.x) * 0.25;
      }
    }
    const southGoalZ = -PITCH.GOAL_Z; // +41.5
    if (
      s.ballPos.z >= southGoalZ &&
      s.ballPos.z <= southGoalZ + PITCH.GOAL_DEPTH &&
      Math.abs(s.ballPos.x) <= ghw &&
      s.ballPos.y <= PITCH.GOAL_HEIGHT
    ) {
      if (s.ballPos.z >= southGoalZ + PITCH.GOAL_DEPTH - ballR) {
        s.ballPos.z = southGoalZ + PITCH.GOAL_DEPTH - ballR;
        s.ballVel.z = -Math.abs(s.ballVel.z) * 0.22;
        southNetRippleRef.current = 1.0;
      }
      if (s.ballPos.x <= -ghw + ballR) {
        s.ballPos.x = -ghw + ballR;
        s.ballVel.x = Math.abs(s.ballVel.x) * 0.25;
      } else if (s.ballPos.x >= ghw - ballR) {
        s.ballPos.x = ghw - ballR;
        s.ballVel.x = -Math.abs(s.ballVel.x) * 0.25;
      }
    }

    // Exact Angular Velocity = linearSpeed / ballRadius around perpendicular roll axis
    if (ballRef.current) {
      const showMainBall = s.activeMode !== 'gkSave';
      ballRef.current.visible = showMainBall;
      if (showMainBall) {
        ballRef.current.position.copy(s.ballPos);
        const rollSpeed = Math.hypot(s.ballVel.x, s.ballVel.z);
        if (rollSpeed > 0.04) {
          _tmpAxis.set(s.ballVel.z, 0, -s.ballVel.x).normalize();
          const angularVelocity = rollSpeed / ballR;
          _tmpQuat.setFromAxisAngle(_tmpAxis, angularVelocity * dt);
          ballRef.current.quaternion.premultiply(_tmpQuat);
        }
        // Subtle visible Magnus curve spin around vertical Y axis while airborne
        if (Math.abs(s.ballSpinY) > 0.08 && s.ballPos.y > ballR + 0.04) {
          _tmpAxis.set(0, 1, 0);
          _tmpQuat.setFromAxisAngle(_tmpAxis, s.ballSpinY * 2.2 * dt);
          ballRef.current.quaternion.premultiply(_tmpQuat);
        }
      }
    }
    if (ballShadowRef.current) {
      const showShadow = s.activeMode !== 'gkSave';
      ballShadowRef.current.visible = showShadow;
      if (showShadow) {
        ballShadowRef.current.position.set(s.ballPos.x, 0.025, s.ballPos.z);
        const shScale = Math.max(0.45, 1 - (s.ballPos.y - ballR) * 0.12);
        ballShadowRef.current.scale.set(shScale, shScale, 1);
      }
    }

    // 5. Sync 5-Man Wheeled Free-Kick Wall position
    if (wallRef.current && s.activeMode === 'shooting') {
      wallRef.current.position.set(s.shootWallX, 0, s.shootWallZ);
    }

    // Physical post / crossbar rebounds on North & South regulation goals
    if (s.ballShotInFlight) {
      const postX = PITCH.GOAL_WIDTH / 2;
      const postR = 0.08 + ballR;
      const goalLines = [PITCH.GOAL_Z, -PITCH.GOAL_Z];
      for (let gi = 0; gi < 2; gi++) {
        const gz = goalLines[gi];
        const nearPlane = Math.abs(s.ballPos.z - gz) < postR;
        if (nearPlane && s.ballPos.y <= PITCH.GOAL_HEIGHT + postR) {
          for (const side of [-1, 1]) {
            const px = side * postX;
            const dPost = Math.hypot(s.ballPos.x - px, s.ballPos.z - gz);
            if (dPost < postR) {
              const nx = (s.ballPos.x - px) / Math.max(dPost, 0.001);
              const nz = (s.ballPos.z - gz) / Math.max(dPost, 0.001);
              const vn = s.ballVel.x * nx + s.ballVel.z * nz;
              if (vn < 0) {
                s.ballVel.x -= 1.65 * vn * nx;
                s.ballVel.z -= 1.65 * vn * nz;
                s.ballPos.x = px + nx * (postR + 0.02);
                s.ballPos.z = gz + nz * (postR + 0.02);
                gameAudio.playFootstepStone();
                spawnBurst(s.ballPos.x, s.ballPos.y, gz, '#f8fafc', 8, 3.0);
              }
            }
          }
          // Crossbar metallic deflection
          if (Math.abs(s.ballPos.x) <= postX && Math.abs(s.ballPos.y - PITCH.GOAL_HEIGHT) < postR) {
            const ny = s.ballPos.y >= PITCH.GOAL_HEIGHT ? 1 : -1;
            const nz = s.ballPos.z >= gz ? 1 : -1;
            s.ballVel.y = Math.abs(s.ballVel.y) * ny * 0.55;
            s.ballVel.z = Math.abs(s.ballVel.z) * nz * 0.55;
            gameAudio.playFootstepStone();
            spawnBurst(s.ballPos.x, PITCH.GOAL_HEIGHT, gz, '#f8fafc', 8, 3.0);
          }
        }
      }
    }

    // 6. Nearby Station Proximity Detection (in Free Roam — ignores locked stations for current role!)
    let closestStation: DrillId | null = null;
    if (s.activeMode === 'free') {
      let bestD = getConfig('stationInteractRadius');
      for (const id of DRILL_ORDER) {
        if (!isDrillAllowedForPosition(id, activePlayerRef.current.position)) continue;
        const bp = DRILL_STATIONS[id].beaconPos;
        const d = Math.hypot(s.playerPos.x - bp[0], s.playerPos.z - bp[2]);
        if (d < bestD) {
          bestD = d;
          closestStation = id;
        }
      }
      if (interactTriggered) {
        if (closestStation) {
          startDrill(closestStation);
        } else {
          // Allow selecting & starting ANY unlocked training station from anywhere on the pitch!
          onOpenDrillPicker();
        }
      }
    }
    s.nearbyStation = closestStation;

    // 7. Active Drill Objective Logic
    let activeTargetX: number | null = null;
    let activeTargetZ: number | null = null;

    if (s.activeMode !== 'free') {
      s.drillTimer -= dt;
      if (s.drillTimer <= 0) {
        finishDrill(s.activeMode, false);
      } else if (s.activeMode === 'dribble') {
        const gate = DRIBBLE_GATES[s.drillProgress];
        if (gate) {
          activeTargetX = gate.center[0];
          activeTargetZ = gate.center[1];
          // Check ALL cones across the entire slalom course (ball OR boot clipping docks points!)
          if (s.coneHitCooldown <= 0) {
            outer: for (let gIdx = 0; gIdx < DRIBBLE_GATES.length; gIdx++) {
              const gCones = DRIBBLE_GATES[gIdx].cones;
              for (let cIdx = 0; cIdx < gCones.length; cIdx++) {
                const c = gCones[cIdx];
                const ballCd = Math.hypot(s.ballPos.x - c[0], s.ballPos.z - c[2]);
                const playerCd = Math.hypot(s.playerPos.x - c[0], s.playerPos.z - c[2]);
                if (ballCd < 0.44 || playerCd < 0.46) {
                  s.coneHitCooldown = 0.72;
                  s.combo = 0;
                  s.conesClipped += 1;
                  s.drillScore = Math.max(0, s.drillScore - CONE_PENALTY_PTS);
                  s.lastActionLabel = `-${CONE_PENALTY_PTS} CONE HIT`;
                  s.lastActionLabelTimer = 1.25;
                  s.coneFlashTimer = 0.55;
                  if (coneHitRingRef.current) {
                    coneHitRingRef.current.position.set(c[0], 0.055, c[2]);
                    coneHitRingRef.current.scale.set(1, 1, 1);
                    coneHitRingRef.current.visible = true;
                  }
                  s.coachMessage = `Cone clipped (-${CONE_PENALTY_PTS} pts)! Keep the ball tight with RB / C.`;
                  s.coachTone = 'warn';
                  gameAudio.playErrorBuzz();
                  spawnBurst(c[0], 0.28, c[2], '#ef4444', 12, 3.2);
                  pushHud(true);
                  break outer;
                }
              }
            }
          }
          // Check gate clear STRICTLY through the gap width so wide bypasses around cones don't count!
          const halfGap = gate.width * 0.5;
          const ballInGate =
            Math.abs(s.ballPos.x - gate.center[0]) <= halfGap + (assistOnRef.current ? 0.2 : 0.05) &&
            Math.abs(s.ballPos.z - gate.center[1]) <= (assistOnRef.current ? 1.15 : 0.85);
          const playerInGate =
            s.ballControlled &&
            Math.abs(s.playerPos.x - gate.center[0]) <= halfGap + (assistOnRef.current ? 0.15 : 0.0) &&
            Math.abs(s.playerPos.z - gate.center[1]) <= (assistOnRef.current ? 1.1 : 0.85);
          if (ballInGate || playerInGate) {
            s.combo += 1;
            s.drillScore += 80 + Math.min(40, s.combo * 10);
            s.drillProgress += 1;
            setActiveStepIdx(s.drillProgress);
            s.coachMessage = pickQuote(COACH_QUOTES.dribblePass);
            s.coachTone = 'positive';
            s.coachGestureTimer = 1.0;
            spawnBurst(gate.center[0], 0.6, gate.center[1], '#fde047', 14, 4.5);
            gameAudio.playCoinPickup();
            if (s.drillProgress >= DRIBBLE_GATES.length) {
              finishDrill('dribble', true);
            }
          }
        }
      } else if (s.activeMode === 'passing') {
        const tgt = PASSING_TARGETS[Math.min(PASSING_TARGETS.length - 1, s.drillProgress)];
        const ballDistSpot = Math.hypot(s.ballPos.x - PASS_SPOT_X, s.ballPos.z - PASS_SPOT_Z);

        // EXACT swept plane crossing inside the active MiniTargetGoal's local frame!
        let miniScored = false;
        let hitPostThisFrame = false;
        if (s.ballShotInFlight && s.passingPhase === 'inFlight') {
          const prevL = worldToMiniGoalLocal(
            s.prevBallPos.x,
            s.prevBallPos.y,
            s.prevBallPos.z,
            tgt.pos[0],
            tgt.pos[2],
            tgt.rotY,
          );
          const currL = worldToMiniGoalLocal(
            s.ballPos.x,
            s.ballPos.y,
            s.ballPos.z,
            tgt.pos[0],
            tgt.pos[2],
            tgt.rotY,
          );
          if (prevL.z > 0 && currL.z <= 0) {
            const tCross = prevL.z / Math.max(prevL.z - currL.z, 0.0001);
            const xCross = THREE.MathUtils.lerp(prevL.x, currL.x, tCross);
            const yCross = THREE.MathUtils.lerp(prevL.y, currL.y, tCross);
            if (
              Math.abs(xCross) <= MINI_GOAL_HALF_W - ballR * 0.45 &&
              yCross >= 0 &&
              yCross <= MINI_GOAL_HEIGHT - ballR * 0.35
            ) {
              if (s.passingAttemptFromSpot) {
                miniScored = true;
              } else {
                // Gently remind player to take the pass from the marked spot
                s.ballVel.multiplyScalar(0.28);
                s.ballShotInFlight = false;
                s.passingPhase = 'retrieve';
                setPassingSpotCue(true);
                s.coachMessage = 'Good aim — grab the ball and retry from inside the passing spot.';
                s.coachTone = 'warn';
                gameAudio.playErrorBuzz();
                pushHud(true);
              }
            } else if (
              Math.abs(xCross) <= MINI_GOAL_HALF_W + ballR &&
              yCross <= MINI_GOAL_HEIGHT + ballR
            ) {
              // Realistic deflection off the mini-goal post or crossbar!
              s.ballVel.z = -s.ballVel.z * 0.55;
              s.ballVel.x += (xCross >= 0 ? 1 : -1) * 1.4;
              hitPostThisFrame = true;
              s.passingLastMissedByPost = true;
              gameAudio.playErrorBuzz();
            }
          }
          // Back-net stop if ball already entered goal depth
          if (
            !miniScored &&
            currL.z <= -MINI_GOAL_DEPTH &&
            Math.abs(currL.x) <= MINI_GOAL_HALF_W &&
            currL.y <= MINI_GOAL_HEIGHT
          ) {
            s.ballVel.multiplyScalar(0.25);
          }
        }

        if (miniScored) {
          s.combo += 1;
          s.drillScore += 90 + Math.min(40, s.combo * 10);
          s.drillProgress += 1;
          setActiveStepIdx(s.drillProgress);
          s.coachMessage = pickQuote(COACH_QUOTES.passingHit);
          s.coachTone = 'positive';
          s.coachGestureTimer = 1.0;
          s.passingPhase = 'ready';
          s.passingAttemptFromSpot = true;
          s.passingLastMissedByPost = false;
          setPassingSpotCue(false);
          spawnBurst(tgt.pos[0], 0.7, tgt.pos[2], '#38bdf8', 16, 5.0);
          gameAudio.playPowerupChime();
          const meta = DRILL_STATIONS.passing;
          if (s.drillProgress >= meta.targetCount) {
            finishDrill('passing', true);
          } else {
            s.camYaw = 0;
            s.camPitchOffset = 0;
            s.camRecentering = false;
            placePlayerAndBall(
              meta.spawnPos[0],
              meta.spawnPos[2],
              0,
              meta.ballSpawnPos[0],
              meta.ballSpawnPos[2],
            );
          }
        } else if (s.passingPhase === 'inFlight') {
          if (s.ballResetTimer > 0) s.ballResetTimer -= dt;
          if (
            hitPostThisFrame ||
            !s.ballShotInFlight ||
            s.ballResetTimer <= 0
          ) {
            s.combo = 0;
            s.ballShotInFlight = false;
            s.passingPhase = 'retrieve';
            setPassingSpotCue(true);
            s.coachMessage = s.passingLastMissedByPost
              ? 'Off the frame — chase it down and bring it back to the spot.'
              : 'Wide — chase the ball and reset inside the passing spot.';
            s.coachTone = 'warn';
            pushHud(true);
          }
        } else if (s.passingPhase === 'retrieve') {
          if (s.ballControlled) {
            if (ballDistSpot <= PASS_SPOT_RADIUS) {
              s.passingPhase = 'ready';
              s.passingAttemptFromSpot = true;
              setPassingSpotCue(false);
              s.coachMessage = 'Set inside the spot — pick your target and pass!';
              s.coachTone = 'neutral';
            } else {
              s.passingPhase = 'returnSpot';
              setPassingSpotCue(true);
              s.coachMessage = 'Bring the ball back to the passing spot to try again.';
              s.coachTone = 'neutral';
            }
            gameAudio.playCrispClick();
            pushHud(true);
          }
        } else if (s.passingPhase === 'returnSpot') {
          if (!s.ballControlled && !s.ballShotInFlight) {
            s.passingPhase = 'retrieve';
            s.coachMessage = 'Chase the ball and bring it back to the passing spot.';
            pushHud(true);
          } else if (ballDistSpot <= PASS_SPOT_RADIUS) {
            s.passingPhase = 'ready';
            s.passingAttemptFromSpot = true;
            setPassingSpotCue(false);
            s.coachMessage = 'Set inside the spot — pick your target and pass!';
            s.coachTone = 'neutral';
            gameAudio.playCrispClick();
            pushHud(true);
          }
        } else if (s.passingPhase === 'ready') {
          if (!s.ballControlled && !s.ballShotInFlight && ballDistSpot > PASS_SPOT_RADIUS + 1.0) {
            s.passingPhase = 'retrieve';
            setPassingSpotCue(true);
            s.coachMessage = 'Chase the ball and bring it back to the passing spot.';
            pushHud(true);
          } else if (s.ballControlled && ballDistSpot > PASS_SPOT_RADIUS + 1.0) {
            s.passingPhase = 'returnSpot';
            setPassingSpotCue(true);
            s.coachMessage = 'Dribble back inside the passing spot to line up your shot.';
            pushHud(true);
          }
        }

        // Aim arrow guides subtly to the loose ball while chasing, back to the spot when returning,
        // and to the active mini-goal target once ready!
        if (s.passingPhase === 'retrieve') {
          activeTargetX = s.ballPos.x;
          activeTargetZ = s.ballPos.z;
        } else if (s.passingPhase === 'returnSpot') {
          activeTargetX = PASS_SPOT_X;
          activeTargetZ = PASS_SPOT_Z;
        } else {
          activeTargetX = tgt.pos[0];
          activeTargetZ = tgt.pos[2];
        }
      } else if (s.activeMode === 'shooting') {
        activeTargetX = s.shootAimOffset;
        activeTargetZ = PITCH.GOAL_Z;

        // Coach rolls a smooth, well-weighted ground pass right into the shooting spot!
        if (s.shotPassState === 'waiting') {
          s.coachPassTimer -= dt;
          if (s.coachPassTimer <= 0) {
            const px = s.shootBallX - s.ballPos.x;
            const pz = s.shootBallZ - s.ballPos.z;
            const dist = Math.hypot(px, pz) || 1;
            const passSpeed = s.shotPassPace === 'soft' ? 6.6 : 7.8;
            s.ballVel.set((px / dist) * passSpeed, 0.16, (pz / dist) * passSpeed);
            s.ballSpinY = s.coachPassSide * 0.12;
            s.ballControlled = false;
            s.ballShotInFlight = false;
            s.shotPassState = 'incoming';
            s.coachKickTimer = 0.42;
            gameAudio.playFootstepStone();
            spawnBurst(s.ballPos.x, 0.1, s.ballPos.z, '#fde047', 6, 2.4);
            pushHud(true);
          }
        }

        // Gently cushion the coach's pass as it arrives at the shooting spot so it settles cleanly
        // right in front of the player while they aim — zero stressful chasing!
        if (
          s.shotPassState === 'incoming' &&
          !s.ballShotInFlight &&
          !s.shootRunupActive
        ) {
          const dSpot = Math.hypot(
            s.ballPos.x - s.shootBallX,
            s.ballPos.z - s.shootBallZ,
          );
          if (dSpot < 1.25) {
            const settleDamp = Math.exp(-5.8 * dt);
            s.ballVel.x *= settleDamp;
            s.ballVel.z *= settleDamp;
            s.ballSpinY *= settleDamp;
            if (s.ballVel.length() < 0.85) {
              s.ballVel.set(0, 0, 0);
              s.shotPassState = 'live';
              s.ballControlled = false;
            }
          }
        }

        // Exact swept collision against the 5-man wheeled mannequin wall (height 1.74m, width 2.92m)!
        if (s.ballShotInFlight && s.ballVel.z < -1.5) {
          const wz = s.shootWallZ;
          if (s.prevBallPos.z >= wz && s.ballPos.z <= wz + ballR) {
            const tw = (s.prevBallPos.z - wz) / Math.max(s.prevBallPos.z - s.ballPos.z, 0.0001);
            const wx = THREE.MathUtils.lerp(s.prevBallPos.x, s.ballPos.x, tw);
            const wy = THREE.MathUtils.lerp(s.prevBallPos.y, s.ballPos.y, tw);
            if (Math.abs(wx - s.shootWallX) <= FIVE_WALL_HALF_W + ballR * 0.5 && wy <= FIVE_WALL_HEIGHT + ballR * 0.45) {
              s.ballVel.z = Math.abs(s.ballVel.z) * 0.44;
              s.ballVel.x += (Math.random() - 0.5) * 4.2;
              s.ballTopspin = 0;
              s.ballSpinY *= 0.25;
              s.ballPos.z = wz + 0.28 + ballR;
              s.combo = 0;
              s.lastActionLabel = 'WALL BLOCK';
              s.lastActionLabelTimer = 1.1;
              s.coachMessage = 'Blocked by the 5-man wall! Curl RB+B around or hold B to dip over!';
              s.coachTone = 'warn';
              gameAudio.playErrorBuzz();
              spawnBurst(wx, wy, wz, '#d6c446', 14, 3.8);
            }
          }
        }

        // EXACT swept goal-line crossing check at PITCH.GOAL_Z (-41.5) + Destructible Blue Target Panels!
        let northGoalScored = false;
        let goalCrossX = s.ballPos.x;
        let goalCrossY = s.ballPos.y;
        if (
          s.ballShotInFlight &&
          s.prevBallPos.z > PITCH.GOAL_Z &&
          s.ballPos.z <= PITCH.GOAL_Z
        ) {
          const tCross =
            (s.prevBallPos.z - PITCH.GOAL_Z) /
            Math.max(s.prevBallPos.z - s.ballPos.z, 0.0001);
          goalCrossX = THREE.MathUtils.lerp(s.prevBallPos.x, s.ballPos.x, tCross);
          goalCrossY = THREE.MathUtils.lerp(s.prevBallPos.y, s.ballPos.y, tCross);
          if (
            Math.abs(goalCrossX) <= PITCH.GOAL_WIDTH / 2 - ballR * 0.4 &&
            goalCrossY >= 0 &&
            goalCrossY <= PITCH.GOAL_HEIGHT - ballR * 0.35
          ) {
            northGoalScored = true;
          }
        }

        if (northGoalScored) {
          netRippleRef.current = 1.0;
          s.combo += 1;

          // Check hit against the 4 destructible blue square corner panels!
          let hitPanelIdx = -1;
          for (let pi = 0; pi < 4; pi++) {
            if (s.hitCorners[pi]) continue;
            const [px, py] = CORNER_PANEL_LOCAL[pi];
            if (
              Math.abs(goalCrossX - px) <= CORNER_PANEL_HALF + ballR * 0.45 &&
              Math.abs(goalCrossY - py) <= CORNER_PANEL_HALF + ballR * 0.45
            ) {
              hitPanelIdx = pi;
              break;
            }
          }

          const firstTimeBonus = s.shotRoundTouches === 0 ? SHOT_FIRST_TIME_BONUS : 0;
          let earned = 85 + firstTimeBonus + Math.min(35, s.combo * 10);
          if (hitPanelIdx >= 0) {
            const nextCorners = [...s.hitCorners];
            nextCorners[hitPanelIdx] = true;
            s.hitCorners = nextCorners;
            setHitCorners(nextCorners);
            s.shootPanelsHit += 1;
            s.drillProgress = s.shootPanelsHit;
            setActiveStepIdx(s.drillProgress);
            earned = 180 + firstTimeBonus + Math.min(40, s.combo * 10);
            s.lastActionLabel =
              firstTimeBonus > 0
                ? `IN-STRIDE TARGET +${earned}!`
                : `TARGET SMASHED +${earned}!`;
            // Shatter blue target panel into flying royal-blue & white shards!
            const [px, py] = CORNER_PANEL_LOCAL[hitPanelIdx];
            spawnBurst(px, py, PITCH.GOAL_Z - 0.15, '#2563eb', 22, 6.8);
            spawnBurst(px, py, PITCH.GOAL_Z - 0.15, '#f8fafc', 12, 5.2);
          } else {
            s.lastActionLabel =
              firstTimeBonus > 0 ? `IN-STRIDE GOAL +${earned}` : `GOAL +${earned}`;
            spawnBurst(goalCrossX, goalCrossY, PITCH.GOAL_Z - 0.4, '#facc15', 16, 5.0);
          }

          s.drillScore += earned;
          s.lastActionLabelTimer = 1.4;
          s.coachGestureTimer = 1.2;
          gameAudio.playPowerupChime();

          if (s.shootPanelsHit >= 4) {
            finishDrill('shooting', true);
          } else {
            prepareShootingRound(s.shootShotsTaken, 'positive');
            s.coachMessage =
              hitPanelIdx >= 0
                ? `Panel shattered! ${4 - s.shootPanelsHit} blue target${4 - s.shootPanelsHit === 1 ? '' : 's'} left (${s.shootYards} yds).`
                : `In the net! Smash the blue corner panels (${4 - s.shootPanelsHit} left).`;
          }
        } else if (s.ballShotInFlight && s.ballResetTimer > 0) {
          s.ballResetTimer -= dt;
          if (s.ballResetTimer <= 0) {
            s.combo = 0;
            prepareShootingRound(s.shootShotsTaken, 'warn');
            s.coachMessage = pickQuote(COACH_QUOTES.missReset);
          }
        }
      } else if (s.activeMode === 'longPass') {
        if (s.longPassPhase === 'waiting') {
          // Keep the ball right in front of the coach while he visibly jogs back to the next distance!
          const startX = s.coachPos.x;
          const startZ = s.coachPos.z + 1.05;
          s.prevBallPos.set(startX, getConfig('ballRadius'), startZ);
          s.ballPos.set(startX, getConfig('ballRadius'), startZ);
          s.ballVel.set(0, 0, 0);

          const coachDistToSpot = Math.hypot(
            s.longPassCoachX - s.coachPos.x,
            s.longPassCoachZ - s.coachPos.z,
          );
          s.longPassTimer -= dt;
          if (s.longPassTimer <= 0 && coachDistToSpot < 1.1) {
            // Compute exact parabolic aerial launch toward (longPassLandX, longPassLandZ)
            // compensating exact air drag (exp(-0.18 * T)) so deep 46–55m deliveries STILL land on target!
            const T = s.longPassFlightTime;
            const g = getConfig('gravity');
            const startY = getConfig('ballRadius');
            const kDrag = 0.18;
            const dragIntegral = (1 - Math.exp(-kDrag * T)) / kDrag;
            const vx = (s.longPassLandX - startX) / Math.max(0.4, dragIntegral);
            const vz = (s.longPassLandZ - startZ) / Math.max(0.4, dragIntegral);
            const vy = (0.35 - startY - 0.5 * g * T * T) / T;

            s.ballPos.set(startX, startY, startZ);
            s.ballVel.set(vx, vy, vz);
            s.ballSpinY = s.longPassIsWide ? Math.sign(s.longPassLandX - startX) * 0.35 : 0.1;
            s.ballBackspin = 0.9;
            s.ballControlled = false;
            s.ballShotInFlight = false;
            s.longPassPhase = 'incoming';
            s.longPassElapsed = 0;
            s.coachKickTimer = 0.48;
            gameAudio.playMeleePunch();
            spawnBurst(startX, 0.15, startZ, '#38bdf8', 9, 3.0);
            pushHud(true);
          }
        } else if (s.longPassPhase === 'incoming') {
          s.longPassElapsed += dt;
          activeTargetX = s.longPassLandX;
          activeTargetZ = s.longPassLandZ;
          // If the aerial ball settles far past the player untouched, reset cleanly
          if (s.longPassElapsed > s.longPassFlightTime + 2.6 && s.ballVel.length() < 1.2) {
            s.combo = 0;
            s.coachMessage = 'Missed the aerial ball — watch the landing ring & adjust your feet!';
            prepareLongPassRound(s.drillProgress, 'warn');
          }
        } else if (s.longPassPhase === 'return') {
          activeTargetX = s.longPassCoachX;
          activeTargetZ = s.longPassCoachZ;

          if (s.longPassCoachControlled) {
            // Brief natural pause while the coach holds the controlled ball at his feet!
            s.longPassCoachControlTimer -= dt;
            if (s.longPassCoachControlTimer <= 0) {
              const wasBullseye = s.longPassCoachPendingBullseye;
              const earned = s.longPassCoachPendingEarned;
              s.longPassCoachControlled = false;
              const meta = DRILL_STATIONS.longPass;
              if (s.drillProgress >= meta.targetCount) {
                finishDrill('longPass', true);
              } else {
                prepareLongPassRound(s.drillProgress, 'positive');
                s.coachMessage = wasBullseye
                  ? `Bullseye (+${earned})! ${s.longPassIsHigh ? 'High hanging ball next!' : 'Crisp long ball next!'}`
                  : pickQuote(COACH_QUOTES.longPassReturn);
              }
            }
          } else if (s.ballShotInFlight) {
            if (s.longPassReturnTooClose) {
              // Anti-cheat: reject passes played from closer than LONG_PASS_MIN_DIST!
              s.longPassCoachShuffling = false;
              s.longPassCoachTargetX = s.longPassCoachX;
              s.longPassCoachTargetZ = s.longPassCoachZ;
              s.ballResetTimer -= dt;
              if (s.ballResetTimer <= 2.2) {
                s.combo = 0;
                prepareLongPassRound(s.drillProgress, 'warn');
                s.coachMessage = `Invalid — stay at least ${s.longPassMinDist}m back behind the amber line!`;
              }
            } else {
              const ovrRingBonus = THREE.MathUtils.lerp(-0.2, 0.45, getOvrNorm(ovrRef.current));
              const depthBonus = (s.longPassStageIdx / Math.max(1, LONG_PASS_STAGES.length - 1)) * 0.45;
              const outerR = (assistOnRef.current ? 4.3 : 3.7) + ovrRingBonus + depthBonus;
              const bullseyeR = (assistOnRef.current ? 2.3 : 1.9) + ovrRingBonus * 0.5 + depthBonus * 0.4;

              // While the pass is still airborne or rolling, predict where it comes closest to the coach's ring.
              // If it's marginally away but acceptable (<= outerR), the coach actively shuffles/steps to meet it!
              const pred = solveCoachIntercept(
                s.ballPos.x,
                s.ballPos.y,
                s.ballPos.z,
                s.ballVel.x,
                s.ballVel.y,
                s.ballVel.z,
                s.ballSpinY,
                s.ballTopspin,
                s.ballBackspin,
                s.longPassCoachX,
                s.longPassCoachZ,
                getConfig('gravity'),
                ballR,
              );
              if (pred.valid && pred.dist <= outerR) {
                s.longPassCoachTargetX = pred.x;
                s.longPassCoachTargetZ = pred.z;
                s.longPassCoachShuffling = true;
              } else {
                // Too far wide, too long, or too short — coach holds position and lets it go past!
                s.longPassCoachTargetX = s.longPassCoachX;
                s.longPassCoachTargetZ = s.longPassCoachZ;
                s.longPassCoachShuffling = false;
              }

              // Check physical reception (with swept segment distance so maxed driven passes never tunnel past!)
              const segDx = s.ballPos.x - s.prevBallPos.x;
              const segDz = s.ballPos.z - s.prevBallPos.z;
              const segLenSq = segDx * segDx + segDz * segDz;
              const segT =
                segLenSq > 0.0001
                  ? THREE.MathUtils.clamp(
                      ((s.coachPos.x - s.prevBallPos.x) * segDx +
                        (s.coachPos.z - s.prevBallPos.z) * segDz) /
                        segLenSq,
                      0,
                      1,
                    )
                  : 1;
              const nearX = s.prevBallPos.x + segDx * segT;
              const nearZ = s.prevBallPos.z + segDz * segT;
              const nearY = THREE.MathUtils.lerp(s.prevBallPos.y, s.ballPos.y, segT);
              const distToActualCoach = Math.hypot(
                nearX - s.coachPos.x,
                nearZ - s.coachPos.z,
              );
              const distFromHomeAnchor = Math.hypot(
                nearX - s.longPassCoachX,
                nearZ - s.longPassCoachZ,
              );

              if (
                distToActualCoach <= 1.28 &&
                distFromHomeAnchor <= outerR + 0.35 &&
                nearY <= 2.05
              ) {
                const isBullseye = distFromHomeAnchor <= bullseyeR;
                const styleBonus =
                  s.longPassReturnType === 'lob' || s.longPassReturnType === 'drivenPass' ? 25 : 0;
                const rangeBonus = s.longPassStageIdx * 15; // Rewards nailing deeper long-range passes!
                s.combo += 1;
                const earned =
                  (isBullseye ? 120 : 80) + styleBonus + rangeBonus + Math.min(30, s.combo * 8);
                s.drillScore += earned;
                s.drillProgress += 1;
                setActiveStepIdx(s.drillProgress);
                s.longPassCoachControlled = true;
                s.longPassCoachControlTimer = 0.52;
                s.longPassCoachShuffling = false;
                s.longPassCoachTrapType = nearY > 1.0 ? 'chest' : 'foot';
                s.longPassCoachTrapY = nearY > 1.0 ? 0.92 : ballR;
                s.ballPos.set(nearX, s.longPassCoachTrapY, nearZ);
                s.longPassCoachPendingBullseye = isBullseye;
                s.longPassCoachPendingEarned = earned;
                s.ballVel.set(0, 0, 0);
                s.ballSpinY = 0;
                s.ballTopspin = 0;
                s.ballBackspin = 0;
                s.lastActionLabel = isBullseye
                  ? `BULLSEYE +${earned}`
                  : `CONTROLLED +${earned}`;
                s.lastActionLabelTimer = 1.4;
                s.coachGestureTimer = 0.9;
                s.coachMessage = isBullseye
                  ? `Dead on my feet! Bullseye (+${earned})!`
                  : `Got a foot to it — controlled (+${earned})!`;
                s.coachTone = 'positive';
                spawnBurst(s.ballPos.x, Math.max(0.2, s.ballPos.y), s.ballPos.z, '#22c55e', 18, 4.8);
                gameAudio.playPowerupChime();
                pushHud(true);
              } else if (s.ballResetTimer > 0) {
                s.ballResetTimer -= dt;
                if (s.ballResetTimer <= 0) {
                  s.combo = 0;
                  prepareLongPassRound(s.drillProgress, 'warn');
                  s.coachMessage = 'Short or wide of the coach — hold A / RB+A / X longer!';
                }
              }
            }
          } else {
            s.longPassCoachTargetX = s.longPassCoachX;
            s.longPassCoachTargetZ = s.longPassCoachZ;
            s.longPassCoachShuffling = false;
          }
        }
      } else if (s.activeMode === 'heading') {
        if (s.headingPhase === 'waiting') {
          s.headingTimer -= dt;
          if (s.headingTimer <= 0) {
            // Exact drag- and curve-compensated corner cross arriving dead-on (headingTargetX, landY, headingTargetZ)
            // right in front of the player at clean jump-header height (1.78m–2.08m)!
            const T = s.headingFlightTime;
            const g = getConfig('gravity');
            const startX = s.headingCoachX - s.headingCornerSide * 0.9;
            const startZ = s.headingCoachZ - 0.4;
            const startY = getConfig('ballRadius');
            const landY = 1.78 + Math.random() * 0.3;
            const spinY = s.headingCornerSide * (s.headingCrossPace === 'fast' ? 0.48 : 0.24);
            const launch = solveHeadingCrossVelocity(
              startX,
              startY,
              startZ,
              s.headingTargetX,
              landY,
              s.headingTargetZ,
              T,
              spinY,
              g,
            );

            s.ballPos.set(startX, startY, startZ);
            s.ballVel.set(launch.vx, launch.vy, launch.vz);
            s.ballSpinY = spinY;
            s.ballBackspin = 0.35;
            s.ballControlled = false;
            s.ballShotInFlight = false;
            s.headingPhase = 'incoming';
            s.headingElapsed = 0;
            s.coachKickTimer = 0.48;
            gameAudio.playMeleePunch();
            spawnBurst(startX, 0.15, startZ, '#c084fc', 10, 3.2);
            pushHud(true);
          }
        } else if (s.headingPhase === 'incoming') {
          s.headingElapsed += dt;
          activeTargetX = s.headingTargetX;
          activeTargetZ = s.headingTargetZ;
          // If cross passes beyond box untouched or dies on the turf, reset next cross
          if (s.headingElapsed > s.headingFlightTime + 1.15) {
            s.combo = 0;
            s.coachMessage = 'Missed the cross — position inside the ring & press B / Space!';
            prepareHeadingRound(s.drillProgress, 'warn');
          }
        } else if (s.headingPhase === 'flight') {
          // EXACT swept South Goal line crossing check (z = +41.5)!
          const southGoalZ = -PITCH.GOAL_Z;
          let southGoalScored = false;
          let hCrossX = s.ballPos.x;
          let hCrossY = s.ballPos.y;
          if (
            s.ballShotInFlight &&
            s.prevBallPos.z < southGoalZ &&
            s.ballPos.z >= southGoalZ
          ) {
            const tCross =
              (southGoalZ - s.prevBallPos.z) /
              Math.max(s.ballPos.z - s.prevBallPos.z, 0.0001);
            hCrossX = THREE.MathUtils.lerp(s.prevBallPos.x, s.ballPos.x, tCross);
            hCrossY = THREE.MathUtils.lerp(s.prevBallPos.y, s.ballPos.y, tCross);
            if (
              Math.abs(hCrossX) <= PITCH.GOAL_WIDTH / 2 - ballR * 0.45 &&
              hCrossY >= 0 &&
              hCrossY <= PITCH.GOAL_HEIGHT - ballR * 0.4
            ) {
              southGoalScored = true;
            }
          }
          if (southGoalScored) {
            southNetRippleRef.current = 1.0;
            s.combo += 1;
            const isCorner = Math.abs(hCrossX) > 1.75;
            const isFastCross = s.headingCrossPace === 'fast';
            const earned = 105 + (isCorner ? 45 : 0) + (isFastCross ? 20 : 0) + Math.min(35, s.combo * 10);
            s.drillScore += earned;
            s.drillProgress += 1;
            setActiveStepIdx(s.drillProgress);
            s.lastActionLabel = isCorner ? `TOP HEADER +${earned}` : `GOAL +${earned}`;
            s.lastActionLabelTimer = 1.4;
            s.coachGestureTimer = 1.2;
            spawnBurst(hCrossX, hCrossY, southGoalZ + 0.4, '#c084fc', 22, 6.0);
            gameAudio.playPowerupChime();

            const meta = DRILL_STATIONS.heading;
            if (s.drillProgress >= meta.targetCount) {
              finishDrill('heading', true);
            } else {
              prepareHeadingRound(s.drillProgress, 'positive');
              s.coachMessage = isCorner
                ? `Thumping corner header (+${earned})! Next cross from the ${s.headingCornerSide < 0 ? 'west' : 'east'}!`
                : pickQuote(COACH_QUOTES.headerScored);
            }
          } else if (s.ballResetTimer > 0) {
            s.ballResetTimer -= dt;
            if (s.ballResetTimer <= 0) {
              s.combo = 0;
              prepareHeadingRound(s.drillProgress, 'warn');
              s.coachMessage = 'Header missed the frame — aim with LS / WASD & time the jump!';
            }
          }
        }
      } else if (s.activeMode === 'gkSave') {
        // Decay cannon recoil / muzzle flash glow
        for (let ci = 0; ci < 3; ci++) {
          const cf = cannonFlashRefs.current[ci];
          if (cf.current > 0) cf.current = Math.max(0, cf.current - dt * 3.4);
        }

        // Shot-pair barrage state machine (Coach takes next ball from the Ball Pile -> winds up -> shoots -> Launcher fires -> Rest!)
        s.gkPhaseTimer -= dt;
        if (s.gkPhase === 'rest') {
          // Walk coach right back beside the ball pile so the next pickup looks natural!
          s.gkCoachX = GK_PILE_POS[0] + 0.55;
          s.gkCoachZ = GK_PILE_POS[2] + 0.35;
          if (s.gkPhaseTimer <= 0) {
            // Pull next ball from the pile (refill rack smoothly if depleted)
            if (s.gkPileCount <= 0) {
              s.gkPileCount = 9;
            } else {
              s.gkPileCount -= 1;
            }
            setGkPileCount(s.gkPileCount);
            s.gkPhase = 'coachWindup';
            s.gkPhaseTimer = 0.72;
            s.gkCoachX = GK_SHOOT_SPOT[0];
            s.gkCoachZ = GK_SHOOT_SPOT[2];
            s.gkCoachBallReady = true;
            s.coachMessage = 'Coach sets a ball from the pile — get ready!';
            s.coachTone = 'neutral';
            pushHud(true);
          }
        } else if (s.gkPhase === 'coachWindup') {
          // Animate ball rolling cleanly from the pile straight in front of coach's shooting foot!
          if (gkCoachBallRef.current) {
            const k = THREE.MathUtils.clamp(1 - s.gkPhaseTimer / 0.72, 0, 1);
            const ease = 1 - (1 - k) * (1 - k);
            const bx = THREE.MathUtils.lerp(GK_PILE_POS[0], s.gkCoachX, ease);
            const bz = THREE.MathUtils.lerp(GK_PILE_POS[2], s.gkCoachZ - 0.72, ease);
            gkCoachBallRef.current.visible = true;
            gkCoachBallRef.current.position.set(bx, ballR, bz);
            gkCoachBallRef.current.rotation.z = -ease * 4.2;
            gkCoachBallRef.current.rotation.x = -ease * 1.4;
          }
          if (s.gkPhaseTimer <= 0) {
            spawnGkBarrageShot('coach');
            const nextCannon = Math.floor(Math.random() * 3) as 0 | 1 | 2;
            s.gkActiveCannon = nextCannon;
            setGkArmedCannon(nextCannon);
            s.gkPhase = 'cannonPrep';
            // Very little dive recovery time (~0.62s–0.85s) before follow-up launcher fires!
            s.gkPhaseTimer = THREE.MathUtils.lerp(0.62, 0.85, getOvrNorm(ovrRef.current));
            const cLabel = nextCannon === 0 ? 'RIGHT' : nextCannon === 1 ? 'CENTER' : 'LEFT';
            s.coachMessage = `RECOVER FAST! ${cLabel} launcher firing!`;
            s.coachTone = 'warn';
            pushHud(true);
          }
        } else if (s.gkPhase === 'cannonPrep' && s.gkPhaseTimer <= 0) {
          const cIdx = (s.gkActiveCannon >= 0 ? s.gkActiveCannon : 1) as 0 | 1 | 2;
          spawnGkBarrageShot('cannon', cIdx);
          s.gkActiveCannon = -1;
          setGkArmedCannon(-1);
          s.gkPhase = 'barrage';
          s.gkPhaseTimer = 1.6;
          pushHud(true);
        } else if (s.gkPhase === 'barrage') {
          const anyUnresolved = gkBallsRef.current.some((b) => b.active && !b.resolved);
          if (!anyUnresolved || s.gkPhaseTimer <= 0) {
            s.gkPhase = 'rest';
            s.gkPhaseTimer = 1.85;
            s.coachMessage = 'Quick breather — reset on your line for the next pair!';
            s.coachTone = 'neutral';
            pushHud(true);
          }
        }

        // Update all concurrent barrage balls (physics, keeper save hitbox, swept goal-line conceded check)
        const keeperReachX =
          (s.gkDiveActive ? 1.32 : 0.78) +
          THREE.MathUtils.lerp(-0.08, 0.25, getOvrNorm(ovrRef.current)) +
          (assistOnRef.current ? 0.28 : 0);
        const keeperReachY = s.gkDiveActive
          ? s.gkDiveDir === 0 && s.gkHighReach ? 2.45 : 1.92
          : 2.18;

        for (let i = 0; i < gkBallsRef.current.length; i++) {
          const b = gkBallsRef.current[i];
          const mesh = gkBallRefs.current[i];
          if (!b.active) {
            if (mesh) mesh.visible = false;
            continue;
          }
          b.life += dt;
          b.prevX = b.x;
          b.prevY = b.y;
          b.prevZ = b.z;
          b.vy += getConfig('gravity') * dt;
          if (Math.abs(b.spinY) > 0.05) {
            const hSpd = Math.hypot(b.vx, b.vz);
            if (hSpd > 2) {
              const ca = b.spinY * 0.25 * dt;
              const cosA = Math.cos(ca);
              const sinA = Math.sin(ca);
              const nvx = b.vx * cosA - b.vz * sinA;
              const nvz = b.vx * sinA + b.vz * cosA;
              b.vx = nvx;
              b.vz = nvz;
            }
            b.spinY *= Math.exp(-0.55 * dt);
          }
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.z += b.vz * dt;
          const airD = Math.exp(-0.18 * dt);
          b.vx *= airD;
          b.vz *= airD;

          if (b.y < ballR) {
            b.y = ballR;
            b.vy = Math.abs(b.vy) > 0.9 ? Math.abs(b.vy) * BALL_RESTITUTION : 0;
            const drag = Math.exp(-1.28 * dt);
            b.vx *= drag;
            b.vz *= drag;
          }

          if (!b.resolved) {
            // Swept save collision against keeper + outstretched gloved hands
            const zNear =
              (b.prevZ >= GK_LINE_Z - 0.5 && b.z <= GK_LINE_Z + 0.72) ||
              Math.abs(b.z - GK_LINE_Z) < 0.72;
            const dxK = Math.abs(b.x - s.playerPos.x);
            const inY = b.y >= 0 && b.y <= keeperReachY;
            if (zNear && dxK <= keeperReachX && inY && b.vz < -1.0) {
              b.resolved = true;
              // Crisp gloved deflection back outward & wide!
              b.vz = Math.abs(b.vz) * 0.42 + 2.8;
              b.vx = (b.x - s.playerPos.x) * 4.5 + (Math.random() - 0.5) * 4.0;
              b.vy = Math.max(1.8, Math.abs(b.vy) * 0.4);
              b.z = GK_LINE_Z + 0.75;
              s.gkSaves += 1;
              s.combo += 1;
              const isCannon = b.source === 'cannon';
              const isDive = s.gkDiveActive;
              const earned = (isCannon ? 110 : 85) + (isDive ? 25 : 0) + Math.min(30, s.combo * 8);
              s.drillScore += earned;
              s.lastActionLabel = isCannon ? `CANNON SAVE +${earned}` : `SAVED +${earned}`;
              s.lastActionLabelTimer = 0.95;
              s.coachMessage = isCannon
                ? `Unreal recovery save (+${earned})!`
                : `Strong hands! Stay sharp for the cannon!`;
              s.coachTone = 'positive';
              gameAudio.playPowerupChime();
              spawnBurst(b.x, b.y, GK_LINE_Z + 0.3, '#38bdf8', 18, 5.2);
              pushHud(true);
            } else if (b.prevZ > PITCH.GOAL_Z && b.z <= PITCH.GOAL_Z) {
              // Swept goal-line check!
              const tC = (b.prevZ - PITCH.GOAL_Z) / Math.max(b.prevZ - b.z, 0.0001);
              const xC = THREE.MathUtils.lerp(b.prevX, b.x, tC);
              const yC = THREE.MathUtils.lerp(b.prevY, b.y, tC);
              b.resolved = true;
              if (
                Math.abs(xC) <= PITCH.GOAL_WIDTH / 2 - ballR * 0.4 &&
                yC >= 0 &&
                yC <= PITCH.GOAL_HEIGHT - ballR * 0.35
              ) {
                netRippleRef.current = 1.0;
                s.gkConceded += 1;
                s.combo = 0;
                s.lastActionLabel = 'GOAL CONCEDED';
                s.lastActionLabelTimer = 0.9;
                s.coachMessage = 'Beaten! Get back up fast & cover the angles!';
                s.coachTone = 'warn';
                gameAudio.playErrorBuzz();
                spawnBurst(xC, yC, PITCH.GOAL_Z - 0.3, '#ef4444', 12, 3.8);
                pushHud(true);
              }
            }
          }

          // Contain shot gently inside back net or despawn after 3.2s
          if (b.z <= PITCH.GOAL_Z - PITCH.GOAL_DEPTH + ballR) {
            b.z = PITCH.GOAL_Z - PITCH.GOAL_DEPTH + ballR;
            b.vz = Math.abs(b.vz) * 0.2;
          }
          if (b.life > 3.1) {
            b.active = false;
          }
          if (mesh) {
            mesh.visible = b.active;
            mesh.position.set(b.x, b.y, b.z);
            const rSpd = Math.hypot(b.vx, b.vz);
            if (rSpd > 0.08) {
              _tmpAxis.set(b.vz, 0, -b.vx).normalize();
              _tmpQuat.setFromAxisAngle(_tmpAxis, (rSpd / ballR) * dt);
              mesh.quaternion.premultiply(_tmpQuat);
            }
          }
        }
      }
    }

    // 8. Update Directional Aim Arrow, Active Pulsing Ring & Long-Pass Rings
    if (aimArrowRef.current) {
      if (
        activeTargetX !== null &&
        activeTargetZ !== null &&
        !(s.activeMode === 'longPass' && s.longPassPhase === 'incoming') &&
        !(s.activeMode === 'shooting' && s.ballShotInFlight)
      ) {
        const isChasingLoose =
          s.activeMode === 'passing' && s.passingPhase === 'retrieve';
        const ax = isChasingLoose ? s.playerPos.x : s.ballPos.x;
        const az = isChasingLoose ? s.playerPos.z : s.ballPos.z;
        const arrowDist = Math.hypot(activeTargetX - ax, activeTargetZ - az);
        if (arrowDist > 0.75) {
          aimArrowRef.current.visible = true;
          const ang = Math.atan2(-(activeTargetX - ax), -(activeTargetZ - az));
          aimArrowRef.current.position.set(ax, 0.06, az);
          aimArrowRef.current.rotation.y = ang;
        } else {
          aimArrowRef.current.visible = false;
        }
      } else {
        aimArrowRef.current.visible = false;
      }
    }
    if (shootAimLineRef.current) {
      const showAim = s.activeMode === 'shooting' && !s.ballShotInFlight;
      shootAimLineRef.current.visible = showAim;
      if (showAim) {
        shootAimLineRef.current.position.set(s.shootAimOffset, 0.04, PITCH.GOAL_Z + 0.14);
        if (shootAimRingRef.current) {
          shootAimRingRef.current.position.set(0, s.shootTargetY, 0);
          const pulse = s.shootTargetLocked
            ? 1.12 + Math.sin(performance.now() * 0.012) * 0.1
            : 1.0;
          shootAimRingRef.current.scale.set(pulse, pulse, 1);
        }
        const outsidePost = Math.abs(s.shootAimOffset) > PITCH.GOAL_WIDTH / 2 + 0.08;
        const lockColor = s.shootTargetLocked
          ? '#22c55e'
          : outsidePost
            ? '#ef4444'
            : '#fde047';
        if (shootAimRingMatRef.current) shootAimRingMatRef.current.color.set(lockColor);
        if (shootAimDotMatRef.current) shootAimDotMatRef.current.color.set(lockColor);
      }
    }
    // Curved Finesse / Power Preview Beads matching EXACT solveExactBallisticShot physics!
    {
      const showCurve =
        s.activeMode === 'shooting' &&
        !s.ballShotInFlight &&
        !s.shootRunupActive &&
        s.shotPassState !== 'waiting';
      const beads = shotCurveBeadRefs.current;
      if (showCurve) {
        const isFinesse = controlMod || (s.isChargingShot && s.shotStyle === 'finesse');
        const previewCharge = s.isChargingShot ? s.shotCharge : 0.78;
        const tgtY = s.shootTargetY;
        const isHigh = tgtY >= 1.5;
        const pwr = isFinesse ? 23.2 + previewCharge * 5.4 : 24.0 + previewCharge * 5.8;
        const spinPreview = isFinesse
          ? (s.wallSide < 0 ? -1 : 1) * (3.5 + previewCharge * 2.1)
          : 0.35 * previewCharge;
        const topPreview = isHigh
          ? isFinesse
            ? 2.4 + previewCharge * 2.6
            : 3.2 + previewCharge * 3.0
          : 0;
        const solved = solveExactBallisticShot(
          s.ballPos.x,
          s.ballPos.y,
          s.ballPos.z,
          s.shootAimOffset,
          tgtY,
          PITCH.GOAL_Z,
          pwr,
          spinPreview,
          topPreview,
          getConfig('gravity'),
        );
        const gEff = getConfig('gravity') - topPreview;
        const simStep = solved.tFlight / PREVIEW_BEAD_COUNT;
        const airDragS = Math.exp(-0.18 * simStep);
        const spinDampS = Math.exp(-0.48 * simStep);
        let bx = s.ballPos.x;
        let by = s.ballPos.y;
        let bz = s.ballPos.z;
        let vx = solved.dirX * pwr;
        let vy = solved.vY0;
        let vz = solved.dirZ * pwr;
        let sp = spinPreview;
        for (let bi = 0; bi < PREVIEW_BEAD_COUNT; bi++) {
          vy += gEff * simStep;
          if (Math.abs(sp) > 0.05) {
            const ca = sp * 0.34 * simStep;
            const cosA = Math.cos(ca);
            const sinA = Math.sin(ca);
            const nvx = vx * cosA - vz * sinA;
            const nvz = vx * sinA + vz * cosA;
            vx = nvx;
            vz = nvz;
            sp *= spinDampS;
          }
          bx += vx * simStep;
          by = Math.max(0.08, by + vy * simStep);
          bz += vz * simStep;
          vx *= airDragS;
          vz *= airDragS;
          const m = beads[bi];
          if (m) {
            m.visible = true;
            m.position.set(bx, by, bz);
            const mat = m.material as THREE.MeshBasicMaterial;
            if (mat) {
              mat.color.set(
                s.shootTargetLocked ? '#22c55e' : isFinesse ? '#ffe36e' : '#38bdf8',
              );
            }
          }
        }
      } else {
        for (let bi = 0; bi < beads.length; bi++) {
          const m = beads[bi];
          if (m) m.visible = false;
        }
      }
    }
    if (guideRingRef.current) {
      if (
        activeTargetX !== null &&
        activeTargetZ !== null &&
        s.activeMode !== 'longPass' &&
        s.activeMode !== 'heading' &&
        s.activeMode !== 'shooting' &&
        !(s.activeMode === 'passing' && s.passingPhase !== 'ready')
      ) {
        guideRingRef.current.visible = true;
        const pulse = 1 + Math.sin(performance.now() * 0.008) * 0.14;
        guideRingRef.current.position.set(activeTargetX, 0.045, activeTargetZ);
        guideRingRef.current.scale.set(pulse, pulse, 1);
      } else {
        guideRingRef.current.visible = false;
      }
    }
    // Subtle Target Passing designated spot ring & loose ball chase ring
    if (passingSpotRingRef.current && passingSpotRingMatRef.current) {
      const showSpot = s.activeMode === 'passing';
      passingSpotRingRef.current.visible = showSpot;
      if (showSpot) {
        const needsReturn =
          s.passingPhase === 'retrieve' || s.passingPhase === 'returnSpot';
        const pulse = needsReturn
          ? 1 + Math.sin(performance.now() * 0.007) * 0.08
          : 1;
        passingSpotRingRef.current.scale.set(pulse, pulse, 1);
        passingSpotRingMatRef.current.color.set(
          needsReturn ? '#fde047' : '#38bdf8',
        );
        passingSpotRingMatRef.current.opacity = needsReturn ? 0.85 : 0.45;
      }
    }
    if (looseBallRingRef.current && looseBallRingMatRef.current) {
      const showLoose =
        s.activeMode === 'passing' && s.passingPhase === 'retrieve';
      looseBallRingRef.current.visible = showLoose;
      if (showLoose) {
        looseBallRingRef.current.position.set(s.ballPos.x, 0.036, s.ballPos.z);
        const lp = 1 + Math.sin(performance.now() * 0.01) * 0.18;
        looseBallRingRef.current.scale.set(lp, lp, 1);
        looseBallRingMatRef.current.opacity = 0.78;
      }
    }
    // Clean EA FC-style translucent white aerial ball landing indicator (height > 0.3m)
    const airHeight = s.ballPos.y - ballR;
    const isAirborne = s.activeMode !== 'gkSave' && !s.ballControlled && s.ballPos.y > 0.3;
    if (isAirborne) {
      const pred = predictBallLanding(
        s.ballPos.x,
        s.ballPos.y,
        s.ballPos.z,
        s.ballVel.x,
        s.ballVel.y,
        s.ballVel.z,
        s.ballSpinY,
        s.ballTopspin,
        getConfig('gravity'),
        ballR,
      );
      aerialRingFadeRef.current = Math.min(1, aerialRingFadeRef.current + dt * 9.0);
      if (aerialRingRef.current && aerialRingMatRef.current) {
        aerialRingRef.current.visible = true;
        aerialRingRef.current.position.set(pred.x, 0.02, pred.z);

        // Ring radius starts wide when high and shrinks smoothly to ballRadius right at impact
        const baseScale = ballR + THREE.MathUtils.clamp(airHeight * 0.34, 0, 1.55);
        const inVolleyHeaderRange =
          s.ballPos.y >= 1.2 &&
          s.ballPos.y <= 2.3 &&
          Math.hypot(s.playerPos.x - pred.x, s.playerPos.z - pred.z) <= 4.2;
        const pulse = inVolleyHeaderRange
          ? 1 + Math.sin(performance.now() * 0.014) * 0.09
          : 1;
        aerialRingRef.current.scale.set(baseScale * pulse, baseScale * pulse, 1);
        aerialRingMatRef.current.opacity =
          aerialRingFadeRef.current * (inVolleyHeaderRange ? 0.85 : 0.58);
      }
    } else {
      aerialRingFadeRef.current = Math.max(0, aerialRingFadeRef.current - dt * 5.2);
      if (aerialRingRef.current && aerialRingMatRef.current) {
        if (aerialRingFadeRef.current <= 0.01) {
          aerialRingRef.current.visible = false;
        } else {
          aerialRingMatRef.current.opacity = aerialRingFadeRef.current * 0.5;
        }
      }
    }
    if (coachTargetRingRef.current) {
      const showCoachTgt = s.activeMode === 'longPass' && s.longPassPhase === 'return';
      coachTargetRingRef.current.visible = showCoachTgt;
      if (showCoachTgt) {
        coachTargetRingRef.current.position.set(s.longPassCoachX, 0.045, s.longPassCoachZ);
        const pulse = 1 + Math.sin(performance.now() * 0.007) * 0.06;
        coachTargetRingRef.current.scale.set(pulse, pulse, 1);
      }
    }
    if (longPassLineRef.current) {
      const showLpLine = s.activeMode === 'longPass';
      longPassLineRef.current.visible = showLpLine;
      if (showLpLine) {
        longPassLineRef.current.position.set(0, 0.032, s.longPassCoachZ + s.longPassMinDist);
      }
    }

    // 9. Living Coach Following, Shooting-Line Passer, Long-Pass Server & Corner Crosser AI
    if (coachRef.current) {
      let cDist = 0;
      let moveSpd = 0;
      if (s.activeMode === 'shooting') {
        const dxC = s.coachPassX - s.coachPos.x;
        const dzC = s.coachPassZ - s.coachPos.z;
        cDist = Math.hypot(dxC, dzC);
        if (cDist > 0.25) {
          moveSpd = Math.min(6.2, cDist * 3.0);
          s.coachPos.x += (dxC / cDist) * moveSpd * dt;
          s.coachPos.z += (dzC / cDist) * moveSpd * dt;
        }
      } else if (s.activeMode === 'longPass') {
        // Shuffle/step briskly to intercept acceptable incoming balls while in flight!
        const tgtX =
          s.longPassPhase === 'return' && s.longPassCoachShuffling
            ? s.longPassCoachTargetX
            : s.longPassCoachX;
        const tgtZ =
          s.longPassPhase === 'return' && s.longPassCoachShuffling
            ? s.longPassCoachTargetZ
            : s.longPassCoachZ;
        const dxC = tgtX - s.coachPos.x;
        const dzC = tgtZ - s.coachPos.z;
        cDist = Math.hypot(dxC, dzC);
        if (cDist > 0.14) {
          moveSpd = s.longPassCoachShuffling
            ? Math.min(7.2, Math.max(3.6, cDist * 4.4))
            : Math.min(9.5, Math.max(4.6, cDist * 2.6));
          const stepDist = Math.min(cDist, moveSpd * dt);
          s.coachPos.x += (dxC / cDist) * stepDist;
          s.coachPos.z += (dzC / cDist) * stepDist;
        }
      } else if (s.activeMode === 'heading') {
        const dxC = s.headingCoachX - s.coachPos.x;
        const dzC = s.headingCoachZ - s.coachPos.z;
        cDist = Math.hypot(dxC, dzC);
        if (cDist > 0.25) {
          moveSpd = Math.min(6.5, cDist * 3.2);
          s.coachPos.x += (dxC / cDist) * moveSpd * dt;
          s.coachPos.z += (dzC / cDist) * moveSpd * dt;
        }
      } else if (s.activeMode === 'gkSave') {
        const dxC = s.gkCoachX - s.coachPos.x;
        const dzC = s.gkCoachZ - s.coachPos.z;
        cDist = Math.hypot(dxC, dzC);
        if (cDist > 0.25) {
          moveSpd = Math.min(6.2, cDist * 3.0);
          s.coachPos.x += (dxC / cDist) * moveSpd * dt;
          s.coachPos.z += (dzC / cDist) * moveSpd * dt;
        }
      } else {
        // Position coach respectfully off to the side of the player
        const targetCx = THREE.MathUtils.clamp(s.playerPos.x + 6.4, -27, 27);
        const targetCz = THREE.MathUtils.clamp(s.playerPos.z + 2.4, -36, 38);
        const dxC = targetCx - s.coachPos.x;
        const dzC = targetCz - s.coachPos.z;
        cDist = Math.hypot(dxC, dzC);
        if (cDist > 1.2) {
          moveSpd = Math.min(5.8, cDist * 1.6);
          s.coachPos.x += (dxC / cDist) * moveSpd * dt;
          s.coachPos.z += (dzC / cDist) * moveSpd * dt;
        }
      }

      // Smooth coach speed & speed-synced stride phase (matches player locomotion cadence!)
      s.coachSpeed = THREE.MathUtils.lerp(s.coachSpeed, moveSpd, Math.min(1, dt * 10));
      const cStrideLen = s.coachSpeed > 7.2 ? 1.5 : s.coachSpeed > 4.2 ? 1.22 : 0.98;
      if (s.coachSpeed > 0.22) {
        s.coachAnimPhase += (s.coachSpeed / cStrideLen) * Math.PI * dt;
      }
      s.coachIdlePhase += dt * 1.9;
      const cSpeedRatio = THREE.MathUtils.clamp(s.coachSpeed / jogSpeed, 0, 1.45);
      s.coachSmoothedLeanX = THREE.MathUtils.lerp(
        s.coachSmoothedLeanX,
        -(cSpeedRatio * 0.1),
        Math.min(1, dt * 9),
      );

      // Coach faces the incoming ball during long-pass reception, or the player otherwise!
      const trackBall =
        s.activeMode === 'longPass' &&
        s.longPassPhase === 'return' &&
        (s.ballShotInFlight || s.longPassCoachControlled);
      const lookX = (trackBall ? s.ballPos.x : s.playerPos.x) - s.coachPos.x;
      const lookZ = (trackBall ? s.ballPos.z : s.playerPos.z) - s.coachPos.z;
      const desiredCoachRot = Math.atan2(lookX, lookZ) + Math.PI;
      const cTurn =
        THREE.MathUtils.euclideanModulo(desiredCoachRot - s.coachRotY + Math.PI, Math.PI * 2) -
        Math.PI;
      s.coachRotY += THREE.MathUtils.clamp(cTurn, -8.5 * dt, 8.5 * dt);
      coachRef.current.position.set(s.coachPos.x, 0, s.coachPos.z);
      coachRef.current.rotation.y = s.coachRotY;

      // Drive coach with the EXACT same articulated 2-segment legs (90° lagging knee bends 15°–95°),
      // ankle flex, opposite arms, 75°–115° elbow bend, ~12° inward forearm angle, and wrist lag!
      const ca = coachAnimRef.current;
      if (ca.torso && ca.leftLeg && ca.rightLeg && ca.leftArm && ca.rightArm) {
        const cIdleBreath = Math.sin(s.coachIdlePhase) * 0.014;
        const cLocoBlend = THREE.MathUtils.clamp(s.coachSpeed / 1.3, 0, 1);
        const cStrideAmp = THREE.MathUtils.clamp(0.28 + cSpeedRatio * 0.42, 0.28, 0.86);
        const cLegSin = Math.sin(s.coachAnimPhase);
        const cSwing = cLegSin * cStrideAmp;

        let clLegX = cSwing * cLocoBlend;
        let crLegX = -cSwing * cLocoBlend;
        const cPeakKnee = THREE.MathUtils.lerp(
          THREE.MathUtils.degToRad(52),
          KNEE_MAX_BEND,
          THREE.MathUtils.clamp(cSpeedRatio * 0.78, 0, 1),
        );
        const cKneeWaveL = Math.max(0, Math.sin(s.coachAnimPhase + Math.PI * 0.5));
        const cKneeWaveR = Math.max(0, Math.sin(s.coachAnimPhase + Math.PI + Math.PI * 0.5));
        let clKneeX = -THREE.MathUtils.lerp(KNEE_MIN_BEND, cPeakKnee, cKneeWaveL) * cLocoBlend - 0.04 * (1 - cLocoBlend);
        let crKneeX = -THREE.MathUtils.lerp(KNEE_MIN_BEND, cPeakKnee, cKneeWaveR) * cLocoBlend - 0.04 * (1 - cLocoBlend);
        let clFootX = Math.sin(s.coachAnimPhase - 0.4) * 0.2 * cLocoBlend;
        let crFootX = -Math.sin(s.coachAnimPhase - 0.4) * 0.2 * cLocoBlend;

        // Opposite arm swing + dynamic elbow bend (75° forward to 115° back) + wrist lag
        const cArmAmp = THREE.MathUtils.clamp(0.46 + cSpeedRatio * 0.34, 0.42, 0.92);
        const cLArmDir = -cLegSin;
        const cRArmDir = cLegSin;
        let clArmX = cLArmDir * cArmAmp * cLocoBlend * 0.65 + (1 - cLocoBlend) * 0.35; // Holds clipboard comfortably
        let crArmX = cRArmDir * cArmAmp * cLocoBlend - (1 - cLocoBlend) * Math.sin(s.coachIdlePhase) * 0.04;
        const cLArmZ = -(0.11 + cSpeedRatio * 0.05);
        const cRArmZ = 0.11 + cSpeedRatio * 0.05;

        const cLFwd01 = (cLArmDir + 1) * 0.5;
        const cRFwd01 = (cRArmDir + 1) * 0.5;
        const cRunElbowL = THREE.MathUtils.lerp(ELBOW_OPEN_BACKSWING, ELBOW_CLOSED_FORWARD, cLFwd01);
        const cRunElbowR = THREE.MathUtils.lerp(ELBOW_OPEN_BACKSWING, ELBOW_CLOSED_FORWARD, cRFwd01);
        const clElbowX = THREE.MathUtils.lerp(0.85, cRunElbowL, cLocoBlend * 0.6); // Keeps clipboard readable
        const crElbowX = THREE.MathUtils.lerp(0.18, cRunElbowR, cLocoBlend);
        const cWristLagSin = Math.sin(s.coachAnimPhase - 0.58);
        const cLagAmp = 0.22 * cLocoBlend * Math.min(1.05, cSpeedRatio);
        const clWristX = -cWristLagSin * cLagAmp * 0.35;
        const crWristX = cWristLagSin * cLagAmp;

        let cHipY =
          0.9 +
          cIdleBreath * (1 - cLocoBlend) +
          Math.abs(Math.cos(s.coachAnimPhase)) * 0.062 * Math.min(1, cSpeedRatio) * cLocoBlend;
        let cHipRotX = s.coachSmoothedLeanX;
        let cUpperTwistY = -cSwing * 0.16 * cLocoBlend;

        if (s.activeMode === 'longPass' && s.longPassCoachControlled) {
          // Cushioning foot/chest trap pose while holding the ball!
          const tk = THREE.MathUtils.clamp(s.longPassCoachControlTimer / 0.52, 0, 1);
          clLegX = 0.16 * tk;
          clKneeX = -0.24 * tk;
          crLegX = s.longPassCoachTrapType === 'foot' ? 0.32 * Math.sin(tk * Math.PI) : 0;
          crKneeX = s.longPassCoachTrapType === 'foot' ? -0.38 * Math.sin(tk * Math.PI) : -0.18 * tk;
          crFootX = 0;
          clFootX = 0;
          cHipRotX = s.longPassCoachTrapType === 'chest' ? 0.2 * Math.sin(tk * Math.PI) : -0.06 * tk;
          crArmX = -0.35 * tk;
          clArmX = 0.35 + 0.18 * tk;
          cHipY = 0.87;
          cUpperTwistY = 0;
        } else {
          if (s.coachKickTimer > 0) {
            s.coachKickTimer = Math.max(0, s.coachKickTimer - dt);
            const ck = Math.sin((s.coachKickTimer / 0.42) * Math.PI);
            crLegX = ck * 0.72;
            crKneeX = -(1 - ck) * 0.42 - 0.18;
            clLegX = 0.24 * ck;
            clKneeX = -0.28 * ck;
            cHipRotX = -0.12 * ck;
          }
          if (s.coachGestureTimer > 0) {
            s.coachGestureTimer = Math.max(0, s.coachGestureTimer - dt);
            crArmX = -1.6 + Math.sin(performance.now() * 0.015) * 0.25;
          }
        }

        ca.leftLeg.rotation.x = clLegX;
        ca.rightLeg.rotation.x = crLegX;
        if (ca.leftKnee) ca.leftKnee.rotation.x = clKneeX;
        if (ca.rightKnee) ca.rightKnee.rotation.x = crKneeX;
        if (ca.leftFoot) ca.leftFoot.rotation.x = clFootX;
        if (ca.rightFoot) ca.rightFoot.rotation.x = crFootX;
        ca.leftArm.rotation.x = clArmX;
        ca.leftArm.rotation.z = cLArmZ;
        ca.rightArm.rotation.x = crArmX;
        ca.rightArm.rotation.z = cRArmZ;
        if (ca.leftElbow) {
          ca.leftElbow.rotation.x = clElbowX;
          ca.leftElbow.rotation.y = -FOREARM_INWARD_RAD * cLocoBlend;
        }
        if (ca.rightElbow) {
          ca.rightElbow.rotation.x = crElbowX;
          ca.rightElbow.rotation.y = FOREARM_INWARD_RAD * cLocoBlend;
        }
        if (ca.leftWrist) ca.leftWrist.rotation.x = clWristX;
        if (ca.rightWrist) ca.rightWrist.rotation.x = crWristX;
        ca.torso.position.y = cHipY;
        ca.torso.rotation.x = cHipRotX;
        if (ca.upperTorso) ca.upperTorso.rotation.y = cUpperTwistY;
      }
    }

    // 10. Third-Person Follow Camera (~3.65m height) with Free-Roam Right Stick Orbit & RT Re-Center!
    const camHeight = getConfig('cameraY') * (aspect < 1 ? 1.18 : 1.0);
    const camDist =
      getConfig('cameraZ') *
      portraitPull *
      (sprintHeld ? 1.12 : s.isControlledSprint ? 0.94 : 1.0) -
      s.camPunch * 0.85;
    let desiredCamX = s.playerPos.x + Math.sin(s.playerRotY * 0.1) * 0.6;
    let desiredCamY = camHeight;
    let desiredCamZ = s.playerPos.z + camDist;
    let lookX = s.playerPos.x * 0.6 + s.ballPos.x * 0.4;
    let lookY = 1.15;
    let lookZ = s.playerPos.z - 2.6;
    let camLerpRate = 6.2;

    if (s.activeMode === 'free') {
      const rsClickEdge = gp.rsClick && !s.lastRsClick;
      s.lastRsClick = gp.rsClick;

      // Manual camera orbit with Right Stick (axes 2, 3) while Left Stick drives movement.
      // Sprinting (RT / Shift) NEVER auto-rotates camYaw, preventing chaotic camera-spin feedback loops!
      if (gp.connected && Math.abs(gp.lookX) > 0.01) {
        s.camYaw -= gp.lookX * 2.2 * dt;
        s.camRecentering = false;
      }
      if (gp.connected && Math.abs(gp.lookY) > 0.01) {
        s.camPitchOffset = THREE.MathUtils.clamp(
          s.camPitchOffset + gp.lookY * 1.8 * dt,
          -0.65,
          2.2,
        );
        s.camRecentering = false;
      }

      // Single RS Click smoothly re-centers the camera back to default northward broadcast angle
      if (rsClickEdge) {
        s.camRecentering = true;
        s.camRecenterTargetYaw = 0;
      }
      if (s.camRecentering) {
        const yawDelta =
          THREE.MathUtils.euclideanModulo(s.camRecenterTargetYaw - s.camYaw + Math.PI, Math.PI * 2) -
          Math.PI;
        if (Math.abs(yawDelta) < 0.015 && Math.abs(s.camPitchOffset) < 0.015) {
          s.camYaw = s.camRecenterTargetYaw;
          s.camPitchOffset = 0;
          s.camRecentering = false;
        } else {
          s.camYaw += yawDelta * Math.min(1, dt * 8.0);
          s.camPitchOffset = THREE.MathUtils.lerp(s.camPitchOffset, 0, Math.min(1, dt * 8.0));
        }
      }

      desiredCamX = s.playerPos.x + Math.sin(s.camYaw) * camDist;
      desiredCamZ = s.playerPos.z + Math.cos(s.camYaw) * camDist;
      desiredCamY = Math.max(2.1, camHeight + s.camPitchOffset);
      // Calm forward look-ahead blended steadily between player and ball
      const fwdX = -Math.sin(s.camYaw);
      const fwdZ = -Math.cos(s.camYaw);
      lookX = s.playerPos.x * 0.65 + s.ballPos.x * 0.35 + fwdX * 1.8;
      lookZ = s.playerPos.z * 0.65 + s.ballPos.z * 0.35 + fwdZ * 1.8;
      // Steady follow rate with gentle boost while sprinting — keeps you centered without whipping!
      camLerpRate = sprintHeld ? 6.4 : 5.4;
    } else if (s.activeMode === 'shooting') {
      // Low behind-the-player camera framing shooter, incoming coach pass, 5-man wall & 4 blue corner panels!
      if (s.ballShotInFlight) {
        desiredCamX = s.ballPos.x * 0.48;
        desiredCamZ = Math.max(-24, s.shootBallZ + 5.8 * portraitPull);
        lookX = s.ballPos.x * 0.55;
        lookZ = PITCH.GOAL_Z;
      } else {
        desiredCamX = s.playerPos.x * 0.62 + s.shootBallX * 0.38;
        desiredCamZ = s.shootBallZ + 7.2 * portraitPull;
        lookX = s.shootAimOffset * 0.28 + s.shootWallX * 0.25;
        lookZ = PITCH.GOAL_Z;
      }
      desiredCamY = 2.25 * (aspect < 1 ? 1.18 : 1.0);
      lookY = 1.38;
      camLerpRate = 5.4;
    } else if (s.activeMode === 'passing') {
      const rsClickEdge = gp.rsClick && !s.lastRsClick;
      s.lastRsClick = gp.rsClick;

      // Full manual Right Stick camera orbit during Target Passing (no sprint auto-spin!)
      if (gp.connected && Math.abs(gp.lookX) > 0.01) {
        s.camYaw -= gp.lookX * 2.2 * dt;
        s.camRecentering = false;
      }
      if (gp.connected && Math.abs(gp.lookY) > 0.01) {
        s.camPitchOffset = THREE.MathUtils.clamp(
          s.camPitchOffset + gp.lookY * 1.8 * dt,
          -0.65,
          2.2,
        );
        s.camRecentering = false;
      }
      if (rsClickEdge) {
        s.camRecentering = true;
        s.camRecenterTargetYaw = 0;
      }
      if (s.camRecentering) {
        const yawDelta =
          THREE.MathUtils.euclideanModulo(s.camRecenterTargetYaw - s.camYaw + Math.PI, Math.PI * 2) -
          Math.PI;
        if (Math.abs(yawDelta) < 0.015 && Math.abs(s.camPitchOffset) < 0.015) {
          s.camYaw = s.camRecenterTargetYaw;
          s.camPitchOffset = 0;
          s.camRecentering = false;
        } else {
          s.camYaw += yawDelta * Math.min(1, dt * 8.0);
          s.camPitchOffset = THREE.MathUtils.lerp(s.camPitchOffset, 0, Math.min(1, dt * 8.0));
        }
      }

      const passDist = 9.0 * portraitPull;
      desiredCamX = s.playerPos.x + Math.sin(s.camYaw) * passDist;
      desiredCamZ = s.playerPos.z + Math.cos(s.camYaw) * passDist;
      desiredCamY = Math.max(2.2, camHeight + 0.35 + s.camPitchOffset);

      if (s.passingPhase === 'retrieve') {
        // Track player + loose ball clearly so you never lose sight while chasing!
        lookX = s.playerPos.x * 0.55 + s.ballPos.x * 0.45;
        lookZ = s.playerPos.z * 0.55 + s.ballPos.z * 0.45;
        camLerpRate = sprintHeld ? 7.6 : 6.8;
      } else if (s.passingPhase === 'returnSpot') {
        // Frame player + designated passing circle on the way back
        lookX = s.playerPos.x * 0.62 + PASS_SPOT_X * 0.38;
        lookZ = s.playerPos.z * 0.62 + PASS_SPOT_Z * 0.38;
        camLerpRate = sprintHeld ? 7.0 : 6.2;
      } else if (s.passingPhase === 'inFlight') {
        // Track shot smoothly between player, flying ball, and target
        lookX = s.playerPos.x * 0.35 + s.ballPos.x * 0.4 + (activeTargetX ?? 14) * 0.25;
        lookZ = s.playerPos.z * 0.35 + s.ballPos.z * 0.4 + (activeTargetZ ?? 0) * 0.25;
        camLerpRate = 6.4;
      } else {
        // Ready at spot: aim smoothly from behind player toward the active mini-goal
        const tgtX = activeTargetX ?? 14;
        const tgtZ = activeTargetZ ?? 0;
        const fwdX = -Math.sin(s.camYaw);
        const fwdZ = -Math.cos(s.camYaw);
        if (Math.abs(s.camYaw) > 0.08) {
          lookX = s.playerPos.x * 0.65 + s.ballPos.x * 0.35 + fwdX * 2.2;
          lookZ = s.playerPos.z * 0.65 + s.ballPos.z * 0.35 + fwdZ * 2.2;
        } else {
          lookX = s.playerPos.x * 0.45 + tgtX * 0.55;
          lookZ = s.playerPos.z * 0.45 + tgtZ * 0.55;
        }
        camLerpRate = 6.0;
      }
    } else if (s.activeMode === 'dribble') {
      desiredCamX = s.playerPos.x * 0.7 + -14.8 * 0.3;
      desiredCamZ = s.playerPos.z + 7.8 * portraitPull;
      lookX = activeTargetX ?? s.playerPos.x;
      lookZ = (activeTargetZ ?? s.playerPos.z - 4) - 1.5;
      camLerpRate = 7.2 + speed * 0.5;
    } else if (s.activeMode === 'longPass') {
      // Gradually elevate & look farther north as the coach retreats deeper across rounds!
      const stageFrac = s.longPassStageIdx / Math.max(1, LONG_PASS_STAGES.length - 1);
      desiredCamX = s.playerPos.x * 0.72 + s.longPassCoachX * 0.28;
      desiredCamZ = s.playerPos.z + (9.6 + stageFrac * 1.4) * portraitPull;
      desiredCamY = camHeight + 0.8 + stageFrac * 1.15;
      lookX =
        s.longPassPhase === 'incoming'
          ? s.ballPos.x * 0.45 + s.longPassLandX * 0.55
          : s.longPassCoachX * 0.62 + s.playerPos.x * 0.38;
      lookZ =
        s.longPassPhase === 'incoming'
          ? s.ballPos.z * 0.4 + s.longPassLandZ * 0.6
          : s.longPassCoachZ * (0.62 + stageFrac * 0.14) + s.playerPos.z * (0.38 - stageFrac * 0.14);
      camLerpRate = 5.8;
    } else if (s.activeMode === 'heading') {
      // Positioned pitch-side looking SOUTH (+Z) toward the South Goal & incoming corner cross!
      desiredCamX = s.playerPos.x * 0.45 + s.headingCornerSide * 2.8;
      desiredCamZ = s.playerPos.z - 9.8 * portraitPull;
      desiredCamY = camHeight + 0.9;
      lookX =
        s.headingPhase === 'incoming'
          ? s.ballPos.x * 0.28 + s.headingTargetX * 0.45
          : s.playerPos.x * 0.35;
      lookY = 1.55;
      lookZ = -PITCH.GOAL_Z; // +41.5
      camLerpRate = 6.2;
    } else if (s.activeMode === 'gkSave') {
      // Clean unobstructed GK camera inside the goal mouth (strictly in front of back net z=-43.85!)
      // Frames the ENTIRE goalkeeper clearly from cleats to gloves + coach, ball pile & all 3 launchers!
      desiredCamX = THREE.MathUtils.clamp(s.playerPos.x * 0.42, -1.6, 1.6);
      desiredCamZ = -43.42;
      desiredCamY = 1.98;
      lookX = s.playerPos.x * 0.16;
      lookY = 0.85;
      lookZ = -25.0;
      camLerpRate = 7.0;
    }

    _camDesired.set(
      THREE.MathUtils.clamp(desiredCamX, -36, 36),
      desiredCamY,
      THREE.MathUtils.clamp(
        desiredCamZ,
        s.activeMode === 'gkSave' ? -43.48 : -45.8,
        49.5,
      ),
    );
    camera.position.lerp(_camDesired, Math.min(1, dt * camLerpRate));

    // Soft anti-loss safety leash in free roam & passing: keeps fast chases in view without snapping
    if (s.activeMode === 'free' || s.activeMode === 'passing') {
      const lagX = camera.position.x - _camDesired.x;
      const lagZ = camera.position.z - _camDesired.z;
      const lagDist = Math.hypot(lagX, lagZ);
      const maxLag = 4.2;
      if (lagDist > maxLag) {
        const pull = maxLag / lagDist;
        camera.position.x = _camDesired.x + lagX * pull;
        camera.position.z = _camDesired.z + lagZ * pull;
      }
    }

    _camLook.set(lookX, lookY, lookZ);
    camera.lookAt(_camLook);

    // 11. Keep Sun shadow frustum centered on player action
    const sun = sunLightRef.current;
    if (sun) {
      camera.getWorldDirection(_sunForward);
      _sunFocus.copy(camera.position).addScaledVector(_sunForward, 14);
      _sunFocus.y = 0;
      sun.position.set(_sunFocus.x + 18, 34, _sunFocus.z + 18);
      sun.target.position.copy(_sunFocus);
      sun.target.updateMatrixWorld();
    }

    // 12. Update Instanced Particle Pool
    const pMesh = particlesRef.current;
    if (pMesh) {
      const pool = particlePool.current;
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        if (!p.active) {
          _dummy.position.set(0, -50, 0);
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          pMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          _dummy.position.set(0, -50, 0);
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          pMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        p.vy -= 12.5 * dt;
        p.x += p.vx * dt;
        p.y = Math.max(0.03, p.y + p.vy * dt);
        p.z += p.vz * dt;
        const sc = p.size * (1 - p.life / p.maxLife);
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.rotation.set(p.life * 8, p.life * 6, 0);
        _dummy.scale.set(sc, sc, sc);
        _dummy.updateMatrix();
        pMesh.setMatrixAt(i, _dummy.matrix);
        _tmpColor.set(p.color);
        pMesh.setColorAt(i, _tmpColor);
      }
      pMesh.instanceMatrix.needsUpdate = true;
      if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
    }

    // 13. Push throttled HUD snapshot to App.tsx
    pushHud(false);
  });

  return (
    <group>
      {/* Dynamic Environment Fog & Sky Horizon */}
      <color attach="background" args={[profile.skyColor]} />
      <fog attach="fog" args={[profile.fogColor, 58, 155]} />
      <HazeWall color={profile.fogColor} radius={132} height={46} />

      {/* 3-Point Realistic Daylight Rig */}
      <ambientLight color={getConfig('ambientColor')} intensity={getConfig('ambientIntensity')} />
      <hemisphereLight
        color={profile.hemiSky}
        groundColor={profile.hemiGround}
        intensity={profile.hemiIntensity}
      />
      <directionalLight
        ref={sunLightRef}
        color={profile.sunColor}
        intensity={profile.sunIntensity}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-near={1}
        shadow-camera-far={95}
        shadow-camera-left={-32}
        shadow-camera-right={32}
        shadow-camera-top={32}
        shadow-camera-bottom={-32}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
      />

      {/* Surrounding Natural Grass Apron (large horizon coverage) */}
      <mesh position={[0, -0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[260, 260]} />
        <meshStandardMaterial map={surroundGrassTex} roughness={0.94} />
      </mesh>

      {/* Main Natural Grass Pitch Surface + Compound-Wide Solid Rapier Floor Collider (no sinking off-pitch!) */}
      <RigidBody type="fixed" friction={0}>
        <CuboidCollider position={[0, -0.5, 0]} args={[130, 0.5, 130]} />
        <mesh position={[0, -0.5, 0]} receiveShadow>
          <boxGeometry args={[PITCH.WIDTH, 1, PITCH.LENGTH]} />
          <meshStandardMaterial
            map={pitchTextures.map}
            roughnessMap={pitchTextures.roughnessMap}
            roughness={0.86}
            metalness={0.0}
          />
        </mesh>
      </RigidBody>

      {/* Invisible Boundary Walls matching pitchside perimeter boards */}
      <RigidBody type="fixed">
        <CuboidCollider position={[0, 2, -46.8]} args={[36, 2.5, 0.5]} />
        <CuboidCollider position={[0, 2, 46.8]} args={[36, 2.5, 0.5]} />
        <CuboidCollider position={[-33.2, 2, 0]} args={[0.5, 2.5, 48]} />
        <CuboidCollider position={[33.2, 2, 0]} args={[0.5, 2.5, 48]} />
      </RigidBody>

      {/* Modern Training Complex, Stands, Floodlights & Boards */}
      <TrainingFacilityComplex profile={profile} />
      <SidelineEquipment position={[-28.5, 0, 1]} profile={profile} />
      {COMPOUND_TREES.map((tree, idx) => (
        <CampTree key={idx} position={tree.pos} scale={tree.scale} style={profile.treeStyle} />
      ))}

      {/* Main Regulation Training Goal (North — Shooting Drill) */}
      <TrainingGoal
        position={[0, 0, PITCH.GOAL_Z]}
        netRippleRef={netRippleRef}
        showCornerTargets={activeMode === 'shooting'}
        hitCorners={hitCorners}
      />

      {/* Opposite Regulation Training Goal (South — Aerial Heading Drill, opens toward -Z!) */}
      <TrainingGoal
        position={[0, 0, -PITCH.GOAL_Z]}
        rotationY={Math.PI}
        netRippleRef={southNetRippleRef}
      />

      {/* Authentic Corner Flags at all four corners (South corners host Heading crosses!) */}
      <CornerFlag position={[-25.2, 0, 40.5]} color={profile.kitAccent} rotationY={0.35} />
      <CornerFlag position={[25.2, 0, 40.5]} color={profile.kitAccent} rotationY={Math.PI - 0.35} />
      <CornerFlag position={[-25.2, 0, -40.5]} color={profile.kitAccent} rotationY={-0.35} />
      <CornerFlag position={[25.2, 0, -40.5]} color={profile.kitAccent} rotationY={Math.PI + 0.35} />

      {/* Practice mini-goal on south touchline for realism */}
      <MiniTargetGoal position={[-24, 0, 32]} rotationY={Math.PI * 0.42} />

      {/* 5-Man Wheeled Free-Kick Wall + Exact Yardage Pill above Wall during Shooting drill */}
      {activeMode === 'shooting' && (
        <group ref={wallRef} position={shootWallState.pos}>
          <FiveManWall position={[0, 0, 0]} color="#d6c446" />
          {showWorldLabels && (
            <Html portal={htmlPortal} position={[-1.4, 2.75, 0]} center zIndexRange={[10, 0]} distanceFactor={24}>
              <div className="pointer-events-none whitespace-nowrap px-3 py-1 rounded bg-[#1b202b]/90 border-l-4 border-[#38bdf8] text-white text-sm font-bold tracking-wide shadow-lg -skew-x-6">
                <span className="inline-block skew-x-6">{shootWallState.yards} Yds</span>
              </div>
            </Html>
          )}
        </group>
      )}

      {/* Live goal-line aim reticle tracking BOTH X & Y height and turning green when locked! */}
      <group ref={shootAimLineRef} visible={false}>
        <mesh ref={shootAimRingRef} position={[0, 1.25, 0]}>
          <ringGeometry args={[0.28, 0.4, 24]} />
          <meshBasicMaterial
            ref={shootAimRingMatRef}
            color="#22c55e"
            transparent
            opacity={0.92}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.32, 18]} />
          <meshBasicMaterial
            ref={shootAimDotMatRef}
            color="#22c55e"
            transparent
            opacity={0.55}
          />
        </mesh>
      </group>

      {/* Curved Finesse / Power Shot Trajectory Preview Beads */}
      {Array.from({length: PREVIEW_BEAD_COUNT}).map((_, bi) => (
        <mesh
          key={`pbead-${bi}`}
          ref={(el) => {
            shotCurveBeadRefs.current[bi] = el;
          }}
          visible={false}>
          <sphereGeometry args={[0.095, 8, 8]} />
          <meshBasicMaterial color="#22c55e" transparent opacity={0.78} />
        </mesh>
      ))}

      {/* Grounded Ball Pile beside the Coach + live preview ball rolling to his shooting foot */}
      {activeMode === 'gkSave' && (
        <>
          <BallPile position={GK_PILE_POS} ballTexture={ballTex} count={gkPileCount} />
          <group ref={gkCoachBallRef} visible={false}>
            <mesh castShadow receiveShadow>
              <sphereGeometry args={[0.22, 20, 16]} />
              <meshStandardMaterial map={ballTex} roughness={0.34} metalness={0.08} />
            </mesh>
          </group>
        </>
      )}

      {/* 3 Realistic Dual-Wheel Football Launchers OUTSIDE the North penalty box during GK Shot Stopper */}
      {activeMode === 'gkSave' &&
        GK_CANNON_POSITIONS.map((cp, idx) => (
          <ShotCannon
            key={`cannon-${idx}`}
            position={cp}
            rotationY={Math.atan2(cp[0], cp[2] - PITCH.GOAL_Z)}
            armed={gkArmedCannon === idx}
            ballTexture={ballTex}
            muzzleFlashRef={cannonFlashRefs.current[idx]}
          />
        ))}

      {/* Concurrent Barrage Footballs for GK Shot Stopper drill */}
      {[0, 1, 2].map((bi) => (
        <group
          key={`gkb-${bi}`}
          ref={(el) => {
            gkBallRefs.current[bi] = el;
          }}
          visible={false}>
          <mesh castShadow receiveShadow>
            <sphereGeometry args={[0.22, 20, 16]} />
            <meshStandardMaterial map={ballTex} roughness={0.34} metalness={0.08} />
          </mesh>
        </group>
      ))}

      {/* Shooting Line aligned cleanly just ahead of the active 22–28 yd shooting spot */}
      {activeMode === 'shooting' && (
        <group position={[0, 0.032, PITCH.GOAL_Z + shootWallState.yards * METERS_PER_YARD - 1.5]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[28, 0.22]} />
            <meshBasicMaterial color="#ef4444" transparent opacity={0.82} />
          </mesh>
          <TrainingCone position={[-12.5, 0, 0]} color="#ef4444" highlighted />
          <TrainingCone position={[12.5, 0, 0]} color="#ef4444" highlighted />
        </group>
      )}

      {/* Station 1 Props: Dribble Slalom Cones */}
      {DRIBBLE_GATES.map((gate, gIdx) => {
        const isCurrent = activeMode === 'dribble' && activeStepIdx === gIdx;
        return (
          <React.Fragment key={`dg-${gIdx}`}>
            <TrainingCone
              position={gate.cones[0]}
              color={gIdx % 2 === 0 ? '#f97316' : '#facc15'}
              highlighted={isCurrent}
            />
            <TrainingCone
              position={gate.cones[1]}
              color={gIdx % 2 === 0 ? '#f97316' : '#facc15'}
              highlighted={isCurrent}
            />
          </React.Fragment>
        );
      })}

      {/* Imperative Red Penalty Pulse Ring shown whenever any slalom cone is clipped */}
      <mesh ref={coneHitRingRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.35, 0.58, 24]} />
        <meshBasicMaterial color="#ef4444" transparent opacity={0.92} />
      </mesh>

      {/* Station 2 Props: Target Passing Miniature Goals & Designated Passing Spot */}
      {PASSING_TARGETS.map((pt, idx) => (
        <MiniTargetGoal
          key={`pt-${idx}`}
          position={pt.pos}
          rotationY={pt.rotY}
          isActive={activeMode === 'passing' && activeStepIdx === idx}
          isHit={activeMode === 'passing' && activeStepIdx > idx}
        />
      ))}
      <group
        ref={passingSpotRingRef}
        position={[PASS_SPOT_X, 0.038, PASS_SPOT_Z]}
        visible={false}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[PASS_SPOT_RADIUS - 0.16, PASS_SPOT_RADIUS, 40]} />
          <meshBasicMaterial
            ref={passingSpotRingMatRef}
            color="#38bdf8"
            transparent
            opacity={0.5}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.24, 18]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.75} />
        </mesh>
        {showWorldLabels && activeMode === 'passing' && passingSpotCue && (
          <Html portal={htmlPortal} position={[0, 1.05, 0]} center zIndexRange={[10, 0]} distanceFactor={24}>
            <div className="pointer-events-none whitespace-nowrap px-2 py-0.5 rounded-full bg-[#1b202b]/88 border border-[#ffe36e]/70 text-[#ffe36e] text-[10px] font-bold tracking-wider shadow-md">
              PASS SPOT
            </div>
          </Html>
        )}
      </group>
      {/* Subtle ring highlighting the loose ball after a missed pass */}
      <mesh
        ref={looseBallRingRef}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}>
        <ringGeometry args={[0.42, 0.62, 28]} />
        <meshBasicMaterial
          ref={looseBallRingMatRef}
          color="#38bdf8"
          transparent
          opacity={0.78}
        />
      </mesh>

      {/* Sideline agility props kept near west technical area for authentic club-camp atmosphere */}
      <SpeedLadder position={[-25.5, 0, 22]} rungs={7} />
      <AgilityHurdle position={[-23.2, 0, 19.5]} color="#eab308" />
      <AgilityHurdle position={[-23.2, 0, 22.0]} color="#22c55e" />

      {/* Station 4 Props: Long Passing Lane Markers & Predictive Landing/Target Rings */}
      {LONG_PASS_DIST_MARKERS_Z.map((mz) => (
        <React.Fragment key={`lpm-${mz}`}>
          <TrainingCone position={[-11, 0, mz]} color="#22c55e" highlighted={activeMode === 'longPass'} />
          <TrainingCone position={[11, 0, mz]} color="#22c55e" highlighted={activeMode === 'longPass'} />
        </React.Fragment>
      ))}
      {/* Clean EA FC-style translucent white aerial landing ring (scales smoothly down to ballRadius!) */}
      <mesh
        ref={aerialRingRef}
        position={[0, 0.02, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}>
        <ringGeometry args={[0.84, 1.0, 40]} />
        <meshBasicMaterial
          ref={aerialRingMatRef}
          color="#ffffff"
          transparent
          opacity={0.6}
          depthWrite={false}
        />
      </mesh>
      <group ref={coachTargetRingRef} visible={false}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[3.35, 3.7, 40]} />
          <meshBasicMaterial color="#22c55e" transparent opacity={0.78} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.55, 1.9, 36]} />
          <meshBasicMaterial color="#fde047" transparent opacity={0.92} />
        </mesh>
      </group>

      {/* Anti-Cheat Minimum Long-Pass Line (tracks coach depth - no short passes allowed!) */}
      <group ref={longPassLineRef} visible={false}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[26, 0.24]} />
          <meshBasicMaterial color="#f59e0b" transparent opacity={0.88} />
        </mesh>
        <TrainingCone position={[-12.8, 0, 0]} color="#f59e0b" highlighted />
        <TrainingCone position={[12.8, 0, 0]} color="#f59e0b" highlighted />
        {showWorldLabels && (
          <Html portal={htmlPortal} position={[-7.5, 0.9, 0]} center zIndexRange={[10, 0]} distanceFactor={24}>
            <div className="pointer-events-none whitespace-nowrap px-2 py-0.5 rounded-full bg-amber-600/90 border border-amber-200/70 text-slate-950 text-[9px] font-black tracking-wider shadow-md">
              MIN LONG-PASS LINE ({longPassMinDistLabel}m)
            </div>
          </Html>
        )}
      </group>

      {/* Station Beacons on Pitch (visible in Free Roam; blurred/locked per position!) */}
      {DRILL_ORDER.map((id) => {
        const meta = DRILL_STATIONS[id];
        const isActive = activeMode === id;
        const completed = simRef.current.drillMedals[id] !== 'NONE';
        const lockLabel = getDrillLockLabel(id, activePlayer.position);
        const locked = Boolean(lockLabel);
        return (
          <group key={id} position={[meta.beaconPos[0], 0.03, meta.beaconPos[2]]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[1.35, 1.72, 32]} />
              <meshBasicMaterial
                color={locked ? '#64748b' : completed ? '#22c55e' : meta.accentColor}
                transparent
                opacity={locked ? 0.25 : isActive ? 0.92 : 0.62}
              />
            </mesh>
            {showWorldLabels && activeMode === 'free' && (
              <Html
                portal={htmlPortal}
                position={[0, 2.1, 0]}
                center
                zIndexRange={[10, 0]}
                distanceFactor={26}>
                <button
                  type="button"
                  onClick={() => startDrill(id)}
                  className={`pointer-events-auto whitespace-nowrap px-2.5 py-1 rounded-full border text-[10px] font-bold tracking-wide shadow-md ${
                    locked
                      ? 'bg-[#1b202b]/75 border-[#bb2f38]/60 text-[#f07078] opacity-65 blur-[0.6px]'
                      : 'bg-[#1b202b]/90 border-white/30 text-white hover:bg-slate-800'
                  }`}>
                  <span
                    className="inline-block w-2 h-2 rounded-full mr-1.5"
                    style={{
                      backgroundColor: locked
                        ? '#bb2f38'
                        : completed
                          ? '#22c55e'
                          : meta.accentColor,
                    }}
                  />
                  {meta.shortLabel}
                  {lockLabel && <span className="ml-1 text-[9px] font-black">({lockLabel})</span>}
                </button>
              </Html>
            )}
          </group>
        );
      })}

      {/* Active Drill Objective Pulsing Ground Ring */}
      <mesh ref={guideRingRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[1.05, 1.38, 32]} />
        <meshBasicMaterial color="#fde047" transparent opacity={0.92} />
      </mesh>

      {/* Directional Floor Chevron Aim Arrow */}
      <group ref={aimArrowRef} visible={false}>
        <mesh position={[0, 0, -2.0]} rotation={[-Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.38, 0.95, 3]} />
          <meshBasicMaterial color="#fde047" transparent opacity={0.9} />
        </mesh>
        <mesh position={[0, 0, -1.15]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.24, 1.2]} />
          <meshBasicMaterial color="#fde047" transparent opacity={0.78} />
        </mesh>
      </group>

      {/* Match Football & Grounded Contact Shadow */}
      <group ref={ballRef} position={[0, 0.22, 4.4]}>
        <mesh castShadow receiveShadow>
          <sphereGeometry args={[0.22, 24, 18]} />
          <meshStandardMaterial map={ballTex} roughness={0.34} metalness={0.08} />
        </mesh>
      </group>
      <mesh ref={ballShadowRef} position={[0, 0.025, 4.4]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.28, 16]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.36} depthWrite={false} />
      </mesh>

      {/* Player Footballer RigidBody (foot-aligned at Y = 0) */}
      <RigidBody
        ref={playerBodyRef}
        colliders={false}
        mass={1}
        type="dynamic"
        position={[0, 0, 6]}
        lockRotations>
        <CapsuleCollider args={[0.45, 0.4]} position={[0, 0.85, 0]} friction={0} />
        <group ref={playerVisualRef}>
          <FootballerModel
            profile={profile}
            animRefs={playerAnimRef}
            jerseyNumber={activePlayer.jerseyNumber}
            skinTone={activePlayer.skinTone}
            hairColor={activePlayer.hairColor}
            isKeeper={activePlayer.position === 'GK'}
          />
        </group>
      </RigidBody>

      {/* Following Coach Character */}
      <CoachModel ref={coachRef} profile={profile} animRefs={coachAnimRef} />

      {/* Instanced Turf / Gold Celebration Particle Pool */}
      <instancedMesh ref={particlesRef} args={[undefined, undefined, PARTICLE_COUNT]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.6} />
      </instancedMesh>
    </group>
  );
}

function canCreateWebGLContext(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    const gl = c.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    c.width = 0;
    c.height = 0;
    return true;
  } catch {
    return false;
  }
}

function WebGlUnavailableFallback(): React.ReactElement {
  return (
    <div
      role="alert"
      className="w-full h-full flex items-center justify-center bg-slate-950 text-slate-200 p-6 text-center text-sm">
      3D graphics unavailable on this device or browser tab.
    </div>
  );
}

const WEBGL_CONTEXT_ERROR_RE = /webgl2? context/i;

class CanvasErrorBoundary extends Component {
  declare readonly props: {readonly children: React.ReactNode};
  state: {readonly error: Error | null} = {error: null};

  static getDerivedStateFromError(error: Error) {
    return {error};
  }

  render(): React.ReactNode {
    if (this.state.error) {
      if (!WEBGL_CONTEXT_ERROR_RE.test(this.state.error.message ?? '')) {
        throw this.state.error;
      }
      return <WebGlUnavailableFallback />;
    }
    return this.props.children;
  }
}

function CanvasSleepInvalidator({
  paused,
  visible,
}: {
  paused: boolean;
  visible: boolean;
}): null {
  const invalidate = useThree((s) => s.invalidate);
  const prevRef = useRef(paused);

  useEffect(() => {
    if (visible && prevRef.current !== paused) {
      invalidate();
    }
    prevRef.current = paused;
  }, [paused, visible, invalidate]);

  return null;
}

export function Game({
  gameState,
  setGameState,
  gameStateRef,
  externalInputRef,
  touchRef,
  teamId,
  activePlayer,
  currentOverall,
  initialMedals,
  initialBestScores,
  isGameMenuOpen,
  isHowToPlayOpen,
  isDrillPickerOpen,
  isResultBannerOpen,
  assistOn,
  command,
  onHudUpdate,
  onDrillComplete,
  onOpenDrillPicker,
  onRequestMenuToggle,
}: GameProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  // Stable portal for drei <Html> world labels. Appending them to the R3F canvas container
  // causes a removeChild conflict on repeated Canvas unmounts/remounts, so they live in a
  // dedicated full-size layer attached to the outer wrapper instead.
  const htmlPortal = useMemo(() => {
    const el = document.createElement('div');
    el.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:1;';
    return {current: el};
  }, []);
  useEffect(() => {
    const wrapper = containerRef.current;
    if (!wrapper) return;
    wrapper.style.position = 'relative';
    wrapper.appendChild(htmlPortal.current);
    return () => {
      if (htmlPortal.current.parentNode === wrapper) {
        wrapper.removeChild(htmlPortal.current);
      }
    };
  }, [htmlPortal]);
  // Keep useInput bound here so desktop keyboard stays active every frame
  const inputRef = useInput(containerRef, {enabled: true, externalInputRef});
  const [webGlAvailable, setWebGlAvailable] = useState(canCreateWebGLContext);
  const isPageVisible = usePageVisibility();
  const isPaused =
    isGameMenuOpen || isHowToPlayOpen || isDrillPickerOpen || gameState.status !== 'PLAYING';
  const pgWindow = typeof window !== 'undefined' ? (window as PlaygroundWindow) : undefined;
  const isHeadlessRenderThrottled =
    pgWindow?.__PLAYGROUND_RENDER_ON_CAPTURE__ === true ||
    typeof pgWindow?.__PLAYGROUND_WRAP_WEBGL_RENDERER__ === 'function';

  const createGlRenderer = useCallback((defaultProps: Record<string, unknown>) => {
    try {
      const context =
        !defaultProps.context && defaultProps.canvas instanceof HTMLCanvasElement
          ? (defaultProps.canvas.getContext('webgl2', {
              alpha: false,
              antialias: false,
              powerPreference: 'high-performance',
              preserveDrawingBuffer: false,
            }) ?? undefined)
          : undefined;
      const renderer = new THREE.WebGLRenderer({
        ...defaultProps,
        ...(context ? {context} : {}),
        alpha: false,
        antialias: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.02;
      return renderer;
    } catch (err) {
      console.error(err);
      setWebGlAvailable(false);
      return new Promise<never>(() => {});
    }
  }, []);

  return (
    <div ref={containerRef} className="w-full h-full canvas-wrapper">
      {webGlAvailable ? (
        <CanvasErrorBoundary>
          <Canvas
            frameloop={
              !isPageVisible
                ? 'never'
                : isPaused && !isHeadlessRenderThrottled && gameState.status !== 'START'
                  ? 'demand'
                  : 'always'
            }
            shadows
            dpr={[1, 1.25]}
            camera={INITIAL_CAM_CONFIG}
            gl={createGlRenderer}>
            <CanvasSleepInvalidator paused={isPaused} visible={isPageVisible} />
            <Suspense fallback={null}>
              <Physics
                gravity={[0, getConfig('gravity'), 0]}
                paused={isPaused}
                timeStep={1 / 60}
                interpolate={false}>
                <FootballPitchScene
                  gameState={gameState}
                  setGameState={setGameState}
                  gameStateRef={gameStateRef}
                  inputRef={inputRef}
                  touchRef={touchRef}
                  teamId={teamId}
                  activePlayer={activePlayer}
                  currentOverall={currentOverall}
                  initialMedals={initialMedals}
                  initialBestScores={initialBestScores}
                  isGameMenuOpen={isGameMenuOpen}
                  isHowToPlayOpen={isHowToPlayOpen}
                  isDrillPickerOpen={isDrillPickerOpen}
                  isResultBannerOpen={isResultBannerOpen}
                  assistOn={assistOn}
                  command={command}
                  onHudUpdate={onHudUpdate}
                  onDrillComplete={onDrillComplete}
                  onOpenDrillPicker={onOpenDrillPicker}
                  onRequestMenuToggle={onRequestMenuToggle}
                  htmlPortal={htmlPortal}
                />
              </Physics>

              <EffectComposer multisampling={4}>
                <Bloom
                  luminanceThreshold={1.2}
                  luminanceSmoothing={0.85}
                  intensity={0.28}
                  mipmapBlur
                />
              </EffectComposer>
            </Suspense>
          </Canvas>
        </CanvasErrorBoundary>
      ) : (
        <WebGlUnavailableFallback />
      )}
    </div>
  );
}
