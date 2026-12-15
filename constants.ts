/**
 * Configuration for Eagle Scout (2026)
 */
export const CONFIG = {
  title: {
    value: 'Eagle Scout (2026)',
    type: 'string',
    label: 'Game Title',
    group: 'GAME',
  },
  baseCanvasWidth: {
    value: 1376,
    type: 'number',
    label: 'Base Canvas Width',
    group: 'GAME',
  },
  baseCanvasHeight: {
    value: 768,
    type: 'number',
    label: 'Base Canvas Height',
    group: 'GAME',
  },

  // System Constants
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

  // Audio Levels
  defaultMusicVolume: {
    value: 0.6,
    type: 'number',
    label: 'Default Music Volume',
    group: 'AUDIO',
  },
  defaultSfxVolume: {
    value: 0.8,
    type: 'number',
    label: 'Default SFX Volume',
    group: 'AUDIO',
  },

  // Gameplay Rules & Difficulty
  startingSquadRating: {
    value: 78.5,
    type: 'number',
    label: 'Starting Squad Rating',
    group: 'Rules',
  },
  targetSquadRating: {
    value: 88.0,
    type: 'number',
    label: 'Target Squad Rating',
    group: 'Rules',
  },
  tournamentSquadLimit: {
    value: 26,
    type: 'number',
    label: 'Tournament Squad Limit',
    group: 'Rules',
  },
  maxWeeks: {
    value: 14,
    type: 'number',
    label: 'Max Scouting Weeks',
    group: 'Rules',
  },
  rivalCommitRiskRate: {
    value: 25,
    type: 'number',
    label: 'Rival Commit Risk %',
    group: 'Rules',
  },
  jerseyBonusLeverage: {
    value: 20,
    type: 'number',
    label: 'Jersey Bonus Leverage',
    group: 'Rules',
  },
  initialNegotiationBudget: {
    value: 120,
    type: 'number',
    label: 'Scouting Budget (Points)',
    group: 'Rules',
  },

  // Theme Constants
  primaryColor: {
    value: '#008751', // Nigerian Emerald Green
    type: 'color',
    label: 'Primary Green',
    group: 'THEME',
  },
  accentGold: {
    value: '#FDB913', // Championship Gold
    type: 'color',
    label: 'Accent Gold',
    group: 'THEME',
  },
  darkBg: {
    value: '#0A1A12', // Deep Forest Midnight
    type: 'color',
    label: 'Dark Background',
    group: 'THEME',
  },
  fontFamily: {
    value: 'Inter, system-ui, sans-serif',
    type: 'string',
    label: 'Font Family',
    group: 'THEME',
  },

  // Asset Dimensions and Aspect Ratios (from read_assets_metadata)
  assetOfficeWidth: {
    value: 1376,
    type: 'number',
    label: 'Office Background Width',
    group: 'ASSETS',
  },
  assetOfficeHeight: {
    value: 768,
    type: 'number',
    label: 'Office Background Height',
    group: 'ASSETS',
  },
  assetOfficeAspectRatio: {
    value: 1.7916,
    type: 'number',
    label: 'Office Background Aspect Ratio',
    group: 'ASSETS',
  },

  assetDinnerWidth: {
    value: 1376,
    type: 'number',
    label: 'Dinner Venue Width',
    group: 'ASSETS',
  },
  assetDinnerHeight: {
    value: 768,
    type: 'number',
    label: 'Dinner Venue Height',
    group: 'ASSETS',
  },
  assetDinnerAspectRatio: {
    value: 1.7916,
    type: 'number',
    label: 'Dinner Venue Aspect Ratio',
    group: 'ASSETS',
  },

  assetPitchWidth: {
    value: 1376,
    type: 'number',
    label: 'Pitch Venue Width',
    group: 'ASSETS',
  },
  assetPitchHeight: {
    value: 768,
    type: 'number',
    label: 'Pitch Venue Height',
    group: 'ASSETS',
  },
  assetPitchAspectRatio: {
    value: 1.7916,
    type: 'number',
    label: 'Pitch Venue Aspect Ratio',
    group: 'ASSETS',
  },

  assetCoachWidth: {
    value: 566,
    type: 'number',
    label: 'Coach Portrait Width',
    group: 'ASSETS',
  },
  assetCoachHeight: {
    value: 718,
    type: 'number',
    label: 'Coach Portrait Height',
    group: 'ASSETS',
  },
  assetCoachAspectRatio: {
    value: 0.7883,
    type: 'number',
    label: 'Coach Portrait Aspect Ratio',
    group: 'ASSETS',
  },
  assetCoachUsaWidth: {
    value: 694,
    type: 'number',
    label: 'Coach USA Portrait Width',
    group: 'ASSETS',
  },
  assetCoachUsaHeight: {
    value: 722,
    type: 'number',
    label: 'Coach USA Portrait Height',
    group: 'ASSETS',
  },
  assetCoachUsaAspectRatio: {
    value: 0.9612,
    type: 'number',
    label: 'Coach USA Portrait Aspect Ratio',
    group: 'ASSETS',
  },

  assetAgentWidth: {
    value: 627,
    type: 'number',
    label: 'Agent Portrait Width',
    group: 'ASSETS',
  },
  assetAgentHeight: {
    value: 750,
    type: 'number',
    label: 'Agent Portrait Height',
    group: 'ASSETS',
  },
  assetAgentAspectRatio: {
    value: 0.836,
    type: 'number',
    label: 'Agent Portrait Aspect Ratio',
    group: 'ASSETS',
  },

  assetProspectForwardWidth: {
    value: 594,
    type: 'number',
    label: 'Forward Portrait Width',
    group: 'ASSETS',
  },
  assetProspectForwardHeight: {
    value: 808,
    type: 'number',
    label: 'Forward Portrait Height',
    group: 'ASSETS',
  },
  assetProspectForwardAspectRatio: {
    value: 0.7351,
    type: 'number',
    label: 'Forward Portrait Aspect Ratio',
    group: 'ASSETS',
  },

  assetProspectMidfielderWidth: {
    value: 578,
    type: 'number',
    label: 'Midfielder Portrait Width',
    group: 'ASSETS',
  },
  assetProspectMidfielderHeight: {
    value: 704,
    type: 'number',
    label: 'Midfielder Portrait Height',
    group: 'ASSETS',
  },
  assetProspectMidfielderAspectRatio: {
    value: 0.821,
    type: 'number',
    label: 'Midfielder Portrait Aspect Ratio',
    group: 'ASSETS',
  },

  assetProspectDefenderWidth: {
    value: 663,
    type: 'number',
    label: 'Defender Portrait Width',
    group: 'ASSETS',
  },
  assetProspectDefenderHeight: {
    value: 822,
    type: 'number',
    label: 'Defender Portrait Height',
    group: 'ASSETS',
  },
  assetProspectDefenderAspectRatio: {
    value: 0.8065,
    type: 'number',
    label: 'Defender Portrait Aspect Ratio',
    group: 'ASSETS',
  },

  assetCelebrationWidth: {
    value: 805,
    type: 'number',
    label: 'Celebration Cutscene Width',
    group: 'ASSETS',
  },
  assetCelebrationHeight: {
    value: 680,
    type: 'number',
    label: 'Celebration Cutscene Height',
    group: 'ASSETS',
  },
  assetCelebrationAspectRatio: {
    value: 1.1838,
    type: 'number',
    label: 'Celebration Cutscene Aspect Ratio',
    group: 'ASSETS',
  },
  assetCelebrationUsaWidth: {
    value: 1024,
    type: 'number',
    label: 'Celebration USA Cutscene Width',
    group: 'ASSETS',
  },
  assetCelebrationUsaHeight: {
    value: 1024,
    type: 'number',
    label: 'Celebration USA Cutscene Height',
    group: 'ASSETS',
  },
  assetCelebrationUsaAspectRatio: {
    value: 1.0,
    type: 'number',
    label: 'Celebration USA Cutscene Aspect Ratio',
    group: 'ASSETS',
  },

  assetJerseyWidth: {
    value: 830,
    type: 'number',
    label: 'Jersey Icon Width',
    group: 'ASSETS',
  },
  assetJerseyHeight: {
    value: 835,
    type: 'number',
    label: 'Jersey Icon Height',
    group: 'ASSETS',
  },
  assetJerseyAspectRatio: {
    value: 0.994,
    type: 'number',
    label: 'Jersey Icon Aspect Ratio',
    group: 'ASSETS',
  },

  assetClipboardWidth: {
    value: 854,
    type: 'number',
    label: 'Clipboard Icon Width',
    group: 'ASSETS',
  },
  assetClipboardHeight: {
    value: 629,
    type: 'number',
    label: 'Clipboard Icon Height',
    group: 'ASSETS',
  },
  assetClipboardAspectRatio: {
    value: 1.3577,
    type: 'number',
    label: 'Clipboard Icon Aspect Ratio',
    group: 'ASSETS',
  },

  assetEagleLogoWidth: {
    value: 699,
    type: 'number',
    label: 'Eagle Logo Width',
    group: 'ASSETS',
  },
  assetEagleLogoHeight: {
    value: 520,
    type: 'number',
    label: 'Eagle Logo Height',
    group: 'ASSETS',
  },
  assetEagleLogoAspectRatio: {
    value: 1.3442,
    type: 'number',
    label: 'Eagle Logo Aspect Ratio',
    group: 'ASSETS',
  },

  assetAvatarStaffWidth: {
    value: 668,
    type: 'number',
    label: 'Avatar Staff Width',
    group: 'ASSETS',
  },
  assetAvatarStaffHeight: {
    value: 658,
    type: 'number',
    label: 'Avatar Staff Height',
    group: 'ASSETS',
  },
  assetAvatarStaffAspectRatio: {
    value: 1.0152,
    type: 'number',
    label: 'Avatar Staff Aspect Ratio',
    group: 'ASSETS',
  },

  assetAvatarOjeaWidth: {
    value: 730,
    type: 'number',
    label: 'Avatar Ojea Width',
    group: 'ASSETS',
  },
  assetAvatarOjeaHeight: {
    value: 788,
    type: 'number',
    label: 'Avatar Ojea Height',
    group: 'ASSETS',
  },
  assetAvatarOjeaAspectRatio: {
    value: 0.9264,
    type: 'number',
    label: 'Avatar Ojea Aspect Ratio',
    group: 'ASSETS',
  },

  assetAvatarSanchezWidth: {
    value: 779,
    type: 'number',
    label: 'Avatar Sanchez Width',
    group: 'ASSETS',
  },
  assetAvatarSanchezHeight: {
    value: 755,
    type: 'number',
    label: 'Avatar Sanchez Height',
    group: 'ASSETS',
  },
  assetAvatarSanchezAspectRatio: {
    value: 1.0318,
    type: 'number',
    label: 'Avatar Sanchez Aspect Ratio',
    group: 'ASSETS',
  },

  assetAvatarRuffinWidth: {
    value: 736,
    type: 'number',
    label: 'Avatar Ruffin Width',
    group: 'ASSETS',
  },
  assetAvatarRuffinHeight: {
    value: 698,
    type: 'number',
    label: 'Avatar Ruffin Height',
    group: 'ASSETS',
  },
  assetAvatarRuffinAspectRatio: {
    value: 1.0544,
    type: 'number',
    label: 'Avatar Ruffin Aspect Ratio',
    group: 'ASSETS',
  },

  assetAvatarKoleoshoWidth: {
    value: 682,
    type: 'number',
    label: 'Avatar Koleosho Width',
    group: 'ASSETS',
  },
  assetAvatarKoleoshoHeight: {
    value: 740,
    type: 'number',
    label: 'Avatar Koleosho Height',
    group: 'ASSETS',
  },
  assetAvatarKoleoshoAspectRatio: {
    value: 0.9216,
    type: 'number',
    label: 'Avatar Koleosho Aspect Ratio',
    group: 'ASSETS',
  },

  assetAvatarEmenaloWidth: {
    value: 734,
    type: 'number',
    label: 'Avatar Emenalo Width',
    group: 'ASSETS',
  },
  assetAvatarEmenaloHeight: {
    value: 658,
    type: 'number',
    label: 'Avatar Emenalo Height',
    group: 'ASSETS',
  },
  assetAvatarEmenaloAspectRatio: {
    value: 1.1155,
    type: 'number',
    label: 'Avatar Emenalo Aspect Ratio',
    group: 'ASSETS',
  },

  assetAvatarDemarziWidth: {
    value: 700,
    type: 'number',
    label: 'Avatar De Marzi Width',
    group: 'ASSETS',
  },
  assetAvatarDemarziHeight: {
    value: 700,
    type: 'number',
    label: 'Avatar De Marzi Height',
    group: 'ASSETS',
  },
  assetAvatarPrescottWidth: {
    value: 700,
    type: 'number',
    label: 'Avatar Prescott Width',
    group: 'ASSETS',
  },
  assetAvatarPrescottHeight: {
    value: 700,
    type: 'number',
    label: 'Avatar Prescott Height',
    group: 'ASSETS',
  },
  assetAvatarLightskinShortWidth: {
    value: 722,
    type: 'number',
    label: 'Avatar Lightskin Short Width',
    group: 'ASSETS',
  },
  assetAvatarLightskinShortHeight: {
    value: 748,
    type: 'number',
    label: 'Avatar Lightskin Short Height',
    group: 'ASSETS',
  },

  // Reusable Generic Archetype Avatar Keys
  avatarLightskinShortKey: {
    value: 'avatar_lightskin_short',
    type: 'string',
    label: 'Generic Light-Skinned Black Short Hair Avatar',
    group: 'ASSETS',
  },
  avatarWhitePlayerKey: {
    value: 'avatar_staff',
    type: 'string',
    label: 'Generic Fair-Skinned Player Avatar',
    group: 'ASSETS',
  },
  avatarDreadlocksPlayerKey: {
    value: 'avatar_emenalo',
    type: 'string',
    label: 'Generic Dreadlocks / Biracial Avatar',
    group: 'ASSETS',
  },
  avatarAthleticLocksKey: {
    value: 'avatar_ruffin',
    type: 'string',
    label: 'Generic Athletic Locks Avatar',
    group: 'ASSETS',
  },
  avatarDynamicWingerKey: {
    value: 'avatar_koleosho',
    type: 'string',
    label: 'Generic Dynamic Winger Avatar',
    group: 'ASSETS',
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

/**
 * Type helper for reading values in game code
 */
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
