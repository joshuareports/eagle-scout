// tslint:disable
/* eslint-disable */
/** 3D Vector. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** 3D Position as a tuple. */
export type Position3D = [number, number, number];

/** Represents an object in the 3D scene. */
export interface Entity3D {
  id: string | number;
  type?: string;
  position: Vec3 | Position3D;
  rotation?: Vec3 | Position3D;
  scale?: Vec3 | Position3D;
  velocity?: Vec3;
  active?: boolean;
  [key: string]: any;
}

/** Represents a particle in a particle system. */
export interface Particle {
  id: string | number;
  position: Vec3 | Position3D;
  velocity?: Vec3 | Position3D;
  life: number;
  maxLife: number;
  color?: string;
  size?: number;
  [key: string]: any;
}

export type TeamId = 'nigeria' | 'usa';

export type DrillId =
  | 'dribble'
  | 'passing'
  | 'shooting'
  | 'longPass'
  | 'heading'
  | 'gkSave';

export type ActiveMode = 'free' | DrillId;

export type MedalTier = 'NONE' | 'BRONZE' | 'SILVER' | 'GOLD';

export interface TeamProfile {
  id: TeamId;
  shortName: string;
  fullName: string;
  campName: string;
  cityLabel: string;
  coachName: string;
  kitPrimary: string;
  kitSecondary: string;
  kitAccent: string;
  shortsColor: string;
  socksColor: string;
  bootsColor: string;
  skinTone: string;
  coachSkinTone: string;
  coachJacket: string;
  coachTrim: string;
  boardPrimary: string;
  boardSecondary: string;
  boardAccent: string;
  skyColor: string;
  fogColor: string;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  grassLight: string;
  grassDark: string;
  buildingBase: string;
  buildingAccent: string;
  seatColor: string;
  treeStyle: 'tropical' | 'temperate';
}

export interface DrillStationMeta {
  id: DrillId;
  label: string;
  shortLabel: string;
  description: string;
  beaconPos: Position3D;
  spawnPos: Position3D;
  ballSpawnPos: Position3D;
  spawnRotY: number;
  targetCount: number;
  bronzeScore: number;
  silverScore: number;
  goldScore: number;
  accentColor: string;
}

export type PlayerPosition =
  | 'ST'
  | 'RW'
  | 'LW'
  | 'CAM'
  | 'CM'
  | 'CDM'
  | 'CB'
  | 'LB'
  | 'RB'
  | 'GK';

export type FlagCode = 'nigeria' | 'england' | 'usa' | (string & {});

export type PositionGroup = 'GK' | 'Defenders' | 'Midfielders' | 'Forwards';

export type CardTier = 'silver' | 'cream' | 'gold';

export interface RosterPlayer {
  id: string;
  teamId: TeamId;
  name: string;
  position: PlayerPosition;
  club: string;
  jerseyNumber: string;
  skinTone: string;
  hairColor: string;
  baseOverall: number;
  potential: number;
  flags: FlagCode[];
  photoUrl?: string;
  photoUrls?: string[];
  morale?: number;
}

export function getCardTierForOverall(overall: number): CardTier {
  if (overall >= 80) return 'gold';
  if (overall >= 75) return 'cream';
  return 'silver';
}

export function getPositionGroup(position: PlayerPosition): PositionGroup {
  if (position === 'GK') return 'GK';
  if (position === 'LB' || position === 'CB' || position === 'RB') return 'Defenders';
  if (position === 'CDM' || position === 'CM' || position === 'CAM') return 'Midfielders';
  return 'Forwards';
}

export interface DrillSummary {
  drillId: DrillId;
  label: string;
  score: number;
  timeRemaining: number;
  medal: MedalTier;
  progress: number;
  target: number;
  passed: boolean;
  coachQuote: string;
}

export interface SessionAssessment {
  playerId: string;
  totalScore: number;
  maxBronze: number;
  maxSilver: number;
  maxGold: number;
  overallTier: MedalTier;
  previousOverall: number;
  newOverall: number;
  ratingDelta: number;
  ratingReason: string;
  newStamina: number; // Always 60..79 after a completed session (yellow tired state)
}

export type ShotStyle =
  | 'none'
  | 'standard'
  | 'finesse'
  | 'chip'
  | 'pass'
  | 'drivenPass'
  | 'lob';

export type DribbleStateLabel =
  | 'NONE'
  | 'CLOSE CONTROL'
  | 'CONTROL SPRINT'
  | 'SPRINT KNOCK-ON'
  | 'CUT';

export type TrapSurface = 'NONE' | 'FOOT' | 'THIGH' | 'CHEST' | 'SPRINT' | 'HEADER';

export type LongPassPhase = 'waiting' | 'incoming' | 'return';

export type PassingPhase = 'ready' | 'inFlight' | 'retrieve' | 'returnSpot';

export type HeadingPhase = 'waiting' | 'incoming' | 'flight';

export type GkPhase = 'rest' | 'coachWindup' | 'cannonPrep' | 'barrage';

export interface LiveHudSnapshot {
  activeMode: ActiveMode;
  drillTimer: number;
  drillProgress: number;
  drillTarget: number;
  drillScore: number;
  combo: number;
  conesClipped: number;
  shotTouches: number;
  shotPassStatus: 'waiting' | 'incoming' | 'live';
  shotPassPace: 'soft' | 'fast';
  shotPassIsAerial: boolean;
  shootYardage: number;
  shootPanelsHit: number;
  shootRunupActive: boolean;
  shootTargetLocked: boolean;
  shootAimHeight: 'low' | 'mid' | 'top';
  volleyBuffered: boolean;
  longPassPhase: LongPassPhase;
  longPassTooClose: boolean;
  longPassDistanceM: number;
  longPassMinDistM: number;
  passingPhase: PassingPhase;
  headingPhase: HeadingPhase;
  headingCrossPace: 'slow' | 'fast';
  headerReady: boolean;
  gkPhase: GkPhase;
  gkSaves: number;
  gkConceded: number;
  gkActiveCannon: -1 | 0 | 1 | 2;
  trapSurface: TrapSurface;
  dribbleState: DribbleStateLabel;
  nearbyStation: DrillId | null;
  coachMessage: string;
  coachTone: 'neutral' | 'positive' | 'warn';
  kickCharge: number;
  isChargingShot: boolean;
  shotStyle: ShotStyle;
  isSprinting: boolean;
  isControlledSprint: boolean;
  lastActionLabel: string;
  gamepadConnected: boolean;
  drillBestScores: Record<DrillId, number>;
  drillMedals: Record<DrillId, MedalTier>;
  lastResult: DrillSummary | null;
}

export const TEAM_PROFILES: Record<TeamId, TeamProfile> = {
  nigeria: {
    id: 'nigeria',
    shortName: 'NIGERIA',
    fullName: "Nigeria Men's National Team",
    campName: 'Abuja Elite Performance Camp',
    cityLabel: 'Abuja Training Complex',
    coachName: 'Coach Adewale',
    kitPrimary: '#0b7a4b',
    kitSecondary: '#f4f8f5',
    kitAccent: '#22c55e',
    shortsColor: '#095c38',
    socksColor: '#f4f8f5',
    bootsColor: '#facc15',
    skinTone: '#6b4226',
    coachSkinTone: '#5a351e',
    coachJacket: '#0d3b29',
    coachTrim: '#4ade80',
    boardPrimary: '#065f46',
    boardSecondary: '#f8fafc',
    boardAccent: '#22c55e',
    skyColor: '#b9def8',
    fogColor: '#cfe6f4',
    sunColor: '#fff2cf',
    sunIntensity: 3.6,
    hemiSky: '#a4d3ff',
    hemiGround: '#4b6e35',
    hemiIntensity: 1.35,
    grassLight: '#3c8c30',
    grassDark: '#2f7225',
    buildingBase: '#e7e2d7',
    buildingAccent: '#0b7a4b',
    seatColor: '#0b7a4b',
    treeStyle: 'tropical',
  },
  usa: {
    id: 'usa',
    shortName: 'USA',
    fullName: "United States Men's National Team",
    campName: 'Carson National Performance Center',
    cityLabel: 'National Training Campus',
    coachName: 'Coach Miller',
    kitPrimary: '#f1f5f9',
    kitSecondary: '#172e63',
    kitAccent: '#c81e2b',
    shortsColor: '#172e63',
    socksColor: '#f1f5f9',
    bootsColor: '#dc2626',
    skinTone: '#d9a47f',
    coachSkinTone: '#cfa080',
    coachJacket: '#14254c',
    coachTrim: '#dc2626',
    boardPrimary: '#172e63',
    boardSecondary: '#f8fafc',
    boardAccent: '#dc2626',
    skyColor: '#c3dcf5',
    fogColor: '#d2e2f2',
    sunColor: '#fff6e8',
    sunIntensity: 3.4,
    hemiSky: '#9ecbff',
    hemiGround: '#456139',
    hemiIntensity: 1.3,
    grassLight: '#347d38',
    grassDark: '#28652c',
    buildingBase: '#cfd6df',
    buildingAccent: '#172e63',
    seatColor: '#1e3a8a',
    treeStyle: 'temperate',
  },
};

export const DRILL_STATIONS: Record<DrillId, DrillStationMeta> = {
  dribble: {
    id: 'dribble',
    label: 'Cone Dribble Slalom',
    shortLabel: 'Dribble',
    description: 'Weave tightly through 6 glowing cone gates without clipping cones.',
    beaconPos: [-15, 0, 12],
    spawnPos: [-15, 0, 12],
    ballSpawnPos: [-15, 0.22, 10.7],
    spawnRotY: 0,
    targetCount: 6,
    bronzeScore: 220,
    silverScore: 380,
    goldScore: 520,
    accentColor: '#f59e0b',
  },
  passing: {
    id: 'passing',
    label: 'Target Passing',
    shortLabel: 'Passing',
    description: 'Drive crisp passes into 5 highlighted target mini-goals.',
    beaconPos: [14, 0, 8],
    spawnPos: [14, 0, 9.2],
    ballSpawnPos: [14, 0.22, 7.8],
    spawnRotY: 0,
    targetCount: 5,
    bronzeScore: 220,
    silverScore: 380,
    goldScore: 500,
    accentColor: '#38bdf8',
  },
  shooting: {
    id: 'shooting',
    label: 'Free-Kick Shooting',
    shortLabel: 'Shooting',
    description: 'Curl finesse shots around or dip power drives over the 5-man wall into 4 corner targets.',
    beaconPos: [0, 0, -18.5],
    spawnPos: [1.55, 0, -16.8],
    ballSpawnPos: [0, 0.22, -19.5],
    spawnRotY: 0,
    targetCount: 4,
    bronzeScore: 220,
    silverScore: 440,
    goldScore: 680,
    accentColor: '#ef4444',
  },
  longPass: {
    id: 'longPass',
    label: 'Long Passing',
    shortLabel: 'Long Pass',
    description: 'Coach backs up each round (22m–55m) — trap aerial balls and ping passes back.',
    beaconPos: [0, 0, 14],
    spawnPos: [0, 0, 22],
    ballSpawnPos: [0, 0.22, -4],
    spawnRotY: 0,
    targetCount: 5,
    bronzeScore: 240,
    silverScore: 440,
    goldScore: 620,
    accentColor: '#22c55e',
  },
  heading: {
    id: 'heading',
    label: 'Aerial Heading',
    shortLabel: 'Heading',
    description: 'Read corner-flag crosses, time your jump, and power headers into goal.',
    beaconPos: [0, 0, 31],
    spawnPos: [0, 0, 31],
    ballSpawnPos: [-24, 0.22, 40],
    spawnRotY: Math.PI,
    targetCount: 5,
    bronzeScore: 240,
    silverScore: 420,
    goldScore: 600,
    accentColor: '#a855f7',
  },
  gkSave: {
    id: 'gkSave',
    label: 'GK Shot Stopper',
    shortLabel: 'GK Saves',
    description: 'Dive & recover fast against coach and 3 cannon shot pairs for 60s.',
    beaconPos: [0, 0, -37.2],
    spawnPos: [0, 0, -40.2],
    ballSpawnPos: [0, 0.22, -26.0],
    spawnRotY: Math.PI,
    targetCount: 0,
    bronzeScore: 260,
    silverScore: 500,
    goldScore: 760,
    accentColor: '#38bdf8',
  },
};

export const DRILL_ORDER: DrillId[] = [
  'dribble',
  'passing',
  'shooting',
  'longPass',
  'heading',
  'gkSave',
];

/** Role-based drill eligibility: CBs skip shooting; GKs train passing, long passing & GK saves; only GKs can do GK saves. */
export function isDrillAllowedForPosition(
  drillId: DrillId,
  position: PlayerPosition,
): boolean {
  if (drillId === 'gkSave') {
    return position === 'GK';
  }
  if (position === 'GK') {
    return drillId === 'passing' || drillId === 'longPass';
  }
  if (position === 'CB') {
    return drillId !== 'shooting';
  }
  return true;
}

export function getAllowedDrillsForPosition(position: PlayerPosition): DrillId[] {
  return DRILL_ORDER.filter((id) => isDrillAllowedForPosition(id, position));
}

export function getDrillLockLabel(
  drillId: DrillId,
  position: PlayerPosition,
): string | null {
  if (isDrillAllowedForPosition(drillId, position)) return null;
  if (drillId === 'gkSave') return 'GK ONLY';
  if (position === 'GK') return 'GK LOCKED';
  if (position === 'CB') return 'CB LOCKED';
  return 'LOCKED';
}

/**
 * Concludes a full training session by tallying points across ALL unlocked drills.
 * - Maximum +2 OVR jump at once, ONLY when the player earns a standout tally AND is far from potential.
 * - +1 OVR for solid overall completion when room remains.
 * - +0 OVR for poor sessions or players already at potential.
 * - Stamina drops from 100% (green) to 60–79% (yellow) depending on how well the session went.
 */
export function computeSessionAssessment(
  playerId: string,
  allowedDrills: DrillId[],
  scores: Record<DrillId, number>,
  medals: Record<DrillId, MedalTier>,
  currentOverall: number,
  potential: number,
): SessionAssessment {
  const maxBronze = allowedDrills.reduce((s, d) => s + DRILL_STATIONS[d].bronzeScore, 0);
  const maxSilver = allowedDrills.reduce((s, d) => s + DRILL_STATIONS[d].silverScore, 0);
  const maxGold = allowedDrills.reduce((s, d) => s + DRILL_STATIONS[d].goldScore, 0);
  const totalScore = allowedDrills.reduce((s, d) => s + (scores[d] ?? 0), 0);
  const passedCount = allowedDrills.filter((d) => (medals[d] ?? 'NONE') !== 'NONE').length;

  let overallTier: MedalTier = 'NONE';
  if (totalScore >= maxGold && passedCount === allowedDrills.length) {
    overallTier = 'GOLD';
  } else if (totalScore >= maxSilver && passedCount >= Math.max(1, allowedDrills.length - 1)) {
    overallTier = 'SILVER';
  } else if (totalScore >= maxBronze && passedCount >= 1) {
    overallTier = 'BRONZE';
  }

  // Normalized performance (0..1) scales post-session stamina cleanly within 60%–79% (yellow tired state).
  const perfNorm = Math.min(1, Math.max(0, totalScore / Math.max(1, maxGold)));
  const newStamina = Math.min(79, Math.max(60, Math.round(60 + perfNorm * 19)));

  const gap = Math.max(0, potential - currentOverall);
  let ratingDelta = 0;
  let ratingReason = '';
  if (gap === 0) {
    ratingDelta = 0;
    ratingReason = 'Already at max potential';
  } else if (overallTier === 'NONE') {
    ratingDelta = 0;
    ratingReason = 'Session score too low — no rating gain';
  } else if (
    (overallTier === 'GOLD' && gap >= 8) ||
    (overallTier === 'SILVER' && gap >= 14)
  ) {
    ratingDelta = Math.min(2, gap);
    ratingReason =
      ratingDelta === 2
        ? 'Outstanding camp — +2 jump toward potential!'
        : 'Strong camp — reached potential!';
  } else {
    ratingDelta = 1;
    ratingReason =
      overallTier === 'GOLD'
        ? 'Top camp — nearing peak potential (+1)'
        : 'Solid camp — +1 overall gain!';
  }

  return {
    playerId,
    totalScore,
    maxBronze,
    maxSilver,
    maxGold,
    overallTier,
    previousOverall: currentOverall,
    newOverall: currentOverall + ratingDelta,
    ratingDelta,
    ratingReason,
    newStamina,
  };
}
