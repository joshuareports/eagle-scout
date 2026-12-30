import type {MusicTrack} from './utils/helper';

export const THEME = {
  fontFamily: "'Rajdhani', 'Barlow Condensed', 'Inter', system-ui, sans-serif",
  bodyFont: "'Inter', system-ui, sans-serif",
  nigeriaPrimary: '#0b6e4f',
  nigeriaAccent: '#22c55e',
  nigeriaHighlight: '#fde047',
  usaPrimary: '#1e3a8a',
  usaAccent: '#dc2626',
  usaHighlight: '#f8fafc',
  panelBg: 'rgba(27, 32, 43, 0.96)',
  hudBg: 'rgba(27, 32, 43, 0.80)',
  gold: '#f59e0b',
  silver: '#cbd5e1',
  bronze: '#c27138',
} as const;

/** Training list & squad card design tokens. */
export const TOKENS = {
  panel: '#1b202b',
  panelBorder: 'rgba(255, 255, 255, 0.13)',
  red: '#bb2f38',
  pink: '#f07078',
  yellow: '#ffe36e',
  green: '#22c55e',
  page: '#14351f',
  cardText: '#2b2208',
  potBg: '#e9ddb0',
  staminaTrack: '#14200f',
  goldBg: 'linear-gradient(135deg, #ffe58a, #c99a26 60%, #f5d266)',
  goldBorder: '#ecd67f',
  creamBg: 'linear-gradient(135deg, #f6e9bd, #dcc47e)',
  creamBorder: '#ecd67f',
  silverBg: 'linear-gradient(135deg, #f1f4f8, #9aa8bd 60%, #dbe2ec)',
  silverBorder: '#dbe2ec',
  font: "'Rajdhani', 'Arial Narrow', sans-serif",
} as const;

/** Game configuration schema. */
export const CONFIG = {
  // --- Game ---
  title: {
    value: 'Eagle Scout Training',
    type: 'string',
    label: 'Game Title',
    group: 'GAME',
  },
  baseCanvasWidth: {
    value: 1280,
    type: 'number',
    label: 'Base Canvas Width',
    group: 'GAME',
  },
  baseCanvasHeight: {
    value: 720,
    type: 'number',
    label: 'Base Canvas Height',
    group: 'GAME',
  },

  // --- Camera ---
  fov: {
    value: 52,
    type: 'number',
    label: 'Field of View',
    group: 'Camera',
    min: 35,
    max: 85,
    step: 1,
  },
  cameraX: {
    value: 0,
    type: 'number',
    label: 'Camera X Offset',
    group: 'Camera',
  },
  cameraY: {
    value: 3.65,
    type: 'number',
    label: 'Camera Height',
    group: 'Camera',
    min: 2.5,
    max: 8.0,
    step: 0.1,
  },
  cameraZ: {
    value: 8.2,
    type: 'number',
    label: 'Camera Follow Distance',
    group: 'Camera',
    min: 5.0,
    max: 15.0,
    step: 0.2,
  },

  // --- Visuals & Theme ---
  backgroundColor: {
    value: '#c8e4f7',
    type: 'color',
    label: 'Background Color',
    group: 'THEME',
  },
  primaryColor: {
    value: '#16a34a',
    type: 'color',
    label: 'Primary Color',
    group: 'THEME',
  },
  fontFamily: {
    value: "'Barlow Condensed', 'Inter', system-ui, sans-serif",
    type: 'string',
    label: 'Font Family',
    group: 'THEME',
  },
  ambientColor: {
    value: '#e6f0ff',
    type: 'color',
    label: 'Ambient Light Color',
    group: 'Visuals',
  },
  ambientIntensity: {
    value: 1.5,
    type: 'number',
    label: 'Ambient Intensity',
    group: 'Visuals',
    min: 0.5,
    max: 4,
    step: 0.1,
  },
  sunColor: {
    value: '#fff5df',
    type: 'color',
    label: 'Sun Color',
    group: 'Visuals',
  },
  sunIntensity: {
    value: 3.4,
    type: 'number',
    label: 'Sun Intensity',
    group: 'Visuals',
    min: 1,
    max: 8,
    step: 0.1,
  },
  hemiSkyColor: {
    value: '#98cbff',
    type: 'color',
    label: 'Hemisphere Sky Color',
    group: 'Visuals',
  },
  hemiGroundColor: {
    value: '#4d6d3b',
    type: 'color',
    label: 'Hemisphere Ground Color',
    group: 'Visuals',
  },
  hemiIntensity: {
    value: 1.25,
    type: 'number',
    label: 'Hemisphere Intensity',
    group: 'Visuals',
    min: 0.2,
    max: 3,
    step: 0.05,
  },

  // --- Physics & Gameplay ---
  gravity: {
    value: -9.81,
    type: 'number',
    label: 'Gravity',
    group: 'Physics',
    min: -30,
    max: -1,
    step: 0.5,
  },
  playerSpeed: {
    value: 6.4,
    type: 'number',
    label: 'Run Speed',
    group: 'Rules',
    min: 4.0,
    max: 10.0,
    step: 0.2,
  },
  controlSprintSpeed: {
    value: 7.9,
    type: 'number',
    label: 'Controlled Sprint Speed',
    group: 'Rules',
    min: 5.5,
    max: 11.5,
    step: 0.2,
  },
  sprintSpeed: {
    value: 10.1,
    type: 'number',
    label: 'Sprint Speed',
    group: 'Rules',
    min: 6.5,
    max: 14.0,
    step: 0.2,
  },
  kickPower: {
    value: 23.5,
    type: 'number',
    label: 'Shot Power',
    group: 'Rules',
    min: 14.0,
    max: 32.0,
    step: 0.5,
  },
  passPower: {
    value: 15.6,
    type: 'number',
    label: 'Pass Power',
    group: 'Rules',
    min: 8.0,
    max: 24.0,
    step: 0.4,
  },
  ballRadius: {
    value: 0.22,
    type: 'number',
    label: 'Ball Radius',
    group: 'Physics',
    min: 0.16,
    max: 0.35,
    step: 0.01,
  },
  stationInteractRadius: {
    value: 4.2,
    type: 'number',
    label: 'Station Interact Radius',
    group: 'Rules',
    min: 2.0,
    max: 6.5,
    step: 0.2,
  },

  // --- Drill Timers (Seconds) ---
  dribbleTimeLimit: {
    value: 45,
    type: 'number',
    label: 'Dribble Time Limit (s)',
    group: 'Rules',
    min: 25,
    max: 90,
    step: 5,
  },
  passingTimeLimit: {
    value: 50,
    type: 'number',
    label: 'Passing Time Limit (s)',
    group: 'Rules',
    min: 25,
    max: 90,
    step: 5,
  },
  shootingTimeLimit: {
    value: 80,
    type: 'number',
    label: 'Shooting Time Limit (s)',
    group: 'Rules',
    min: 30,
    max: 120,
    step: 5,
  },
  longPassTimeLimit: {
    value: 70,
    type: 'number',
    label: 'Long Passing Time Limit (s)',
    group: 'Rules',
    min: 35,
    max: 120,
    step: 5,
  },
  headingTimeLimit: {
    value: 65,
    type: 'number',
    label: 'Heading Time Limit (s)',
    group: 'Rules',
    min: 30,
    max: 120,
    step: 5,
  },
  gkSaveTimeLimit: {
    value: 60,
    type: 'number',
    label: 'GK Save Time Limit (s)',
    group: 'Rules',
    min: 30,
    max: 120,
    step: 5,
  },

  // --- Controls Tuning (Mobile & Analog) ---
  touchDeadZone: {
    value: 0.14,
    type: 'number',
    label: 'Touch Stick Dead Zone',
    group: 'CONTROLS',
  },
  touchSteerExpo: {
    value: 1.5,
    type: 'number',
    label: 'Touch Stick Expo',
    group: 'CONTROLS',
  },
  steerRate: {
    value: 12.0,
    type: 'number',
    label: 'Movement Response Rate',
    group: 'CONTROLS',
  },
  steerReturnRate: {
    value: 18.0,
    type: 'number',
    label: 'Movement Return Rate',
    group: 'CONTROLS',
  },
  stickRadiusPx: {
    value: 58,
    type: 'number',
    label: 'Touch Stick Radius (px)',
    group: 'CONTROLS',
  },
  aimAssistDegrees: {
    value: 18,
    type: 'number',
    label: 'Touch Aim Assist Cone',
    group: 'CONTROLS',
  },

  // --- System ---
  targetFPS: {
    value: 60,
    type: 'number',
    label: 'Target FPS',
    group: 'SYSTEM',
  },
  stepMs: {
    value: 1000 / 60,
    type: 'number',
    label: 'Step MS',
    group: 'SYSTEM',
  },
  maxSubSteps: {
    value: 5,
    type: 'number',
    label: 'Max Sub Steps',
    group: 'SYSTEM',
  },

  // --- Audio ---
  defaultMusicVolume: {
    value: 0.14,
    type: 'number',
    label: 'Default Music Volume',
    group: 'AUDIO',
    min: 0,
    max: 0.5,
    step: 0.02,
  },
  defaultSfxVolume: {
    value: 0.65,
    type: 'number',
    label: 'Default SFX Volume',
    group: 'AUDIO',
    min: 0,
    max: 1,
    step: 0.05,
  },
  backgroundMusicUrl: {
    // Main game soundtrack continues underneath the training camp overlay.
    value: '',
    type: 'string',
    label: 'Background Music URL',
    group: 'AUDIO',
  },
};

// Merge customized config values if present (injected by Playground)
const {playgroundConfig} = globalThis as {
  playgroundConfig?: Record<string, unknown>;
};
if (playgroundConfig) {
  for (const [key, value] of Object.entries(playgroundConfig)) {
    if (key in CONFIG) {
      Object.assign(CONFIG[key as keyof typeof CONFIG], {value});
    }
  }
}

/** Type helper for reading values in game code. */
export type ConfigKey = keyof typeof CONFIG;

/**
 * Gets a configuration value by key.
 * @param key The configuration key.
 * @return The configuration value.
 */
export function getConfig<K extends ConfigKey>(
  key: K,
): (typeof CONFIG)[K]['value'] {
  return CONFIG[key].value;
}

export const PRESETS = {};

/** World pitch & facility dimensions (meters). */
export const PITCH = {
  WIDTH: 60,
  LENGTH: 88,
  HALF_W: 30,
  HALF_L: 44,
  GOAL_Z: -41.5,
  GOAL_WIDTH: 7.32,
  GOAL_HEIGHT: 2.55,
  GOAL_DEPTH: 2.35,
  BOUND_W: 35,
  BOUND_L: 49,
} as const;

/** Background music tracks available for the game to use. */
export const AVAILABLE_MUSIC_TRACKS: readonly MusicTrack[] = [
  {
    name: 'stadium_rush',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/stadium_rush.mp3',
    description:
      'High-energy stadium anthem with stomp-claps, guitar and brass, 140 BPM.',
  },
  {
    name: 'funk_riff_emin',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/funk_riff_emin.mp3',
    description: 'Soulful funk riff with a fast-paced, high-energy beat.',
  },
  {
    name: 'meadow_morning',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/meadow_morning.mp3',
    description: 'Cozy acoustic folk with guitar, ukulele and glockenspiel.',
  },
];
