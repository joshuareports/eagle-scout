import * as THREE from 'three';

export {
  MenuOverlay,
  Overlay,
  clamp,
  formatTime,
  gameAudio,
  useAutoFocus,
  useIsMobile,
  usePageVisibility,
  type GameState,
  type MenuOverlayProps,
  type MusicTrack,
  type OverlayProps,
  type OverlayTone,
} from './utils/helper';

/** Converts degrees to radians. */
export function degToRad(deg: number): number {
  return deg * (Math.PI / 180);
}

/** Converts radians to degrees. */
export function radToDeg(rad: number): number {
  return rad * (180 / Math.PI);
}

/** Random float in [min, max). */
export function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/** Random integer in [min, max] (inclusive). */
export function randomInt(min: number, max: number): number {
  return Math.floor(randomRange(min, max + 1));
}

/** Seeded pseudo-random number generator (Mulberry32). */
export function createSeededRandom(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function finite(n: number): number {
  return Number.isFinite(n) ? n : 0;
}

/** Rapier-safe plain {x,y,z} conversion. */
export function toVec3(v: Vec3): Vec3 {
  return {x: finite(v.x), y: finite(v.y), z: finite(v.z)};
}

/** Returns false if the RigidBody ref is stale or belonging to a freed physics world. */
export function isBodyAlive(
  body: {isValid(): boolean} | null | undefined,
): boolean {
  try {
    return Boolean(body?.isValid());
  } catch {
    return false;
  }
}

/** Convenience no-op re-export to keep THREE import used in type helpers. */
export type Vec3Like = THREE.Vector3 | Vec3;
