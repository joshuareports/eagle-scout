// tslint:disable
/* eslint-disable */
import {
  Activity,
  AlertTriangle,
  Award,
  Briefcase,
  Calendar,
  CheckCircle,
  ChevronRight,
  Clock,
  Compass,
  FileText,
  Flag,
  Flame,
  Gamepad,
  HelpCircle,
  Inbox as InboxIcon,
  Info,
  Lock,
  Mail,
  Menu as MenuIcon,
  Newspaper,
  Play,
  Search,
  RotateCw,
  Shield,
  Send,
  Sparkles,
  SkipForward,
  Star,
  Trophy,
  TrendingUp,
  Dumbbell,
  Unlock,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {getConfig} from './constants';
import {
  applyChemistryTraining,
  CHEMISTRY_LINK_COLORS,
  CHEMISTRY_LINK_LABELS,
  getBondLevel,
  getChemistryLinkColor,
  getChemistryPairKey,
  getChemistryScore,
  getConnectedCountries,
  getPitchChemistryLinks,
  isCommittedToFederation,
  LEGACY_CONNECTED_COUNTRIES,
  normalizeCountryName,
  type ChemistryLinkColor,
  type PitchChemistryConfig,
  type PitchChemistryLink,
} from './chemistry';
import {
  autosaveSlotFor,
  deleteSave,
  formatSavedTime,
  listSaves,
  loadSave,
  MANUAL_SLOT_IDS,
  saveCampaign,
  setLastPlayed,
  type CampaignSave,
  type CampaignSnapshot,
  type FederationCode,
  type SaveMeta,
  type SlotId,
} from './saveSystem';
import {getCardTheme, getPlayerPhotoUrls} from './playerPortraits';
import BackgroundMusic from './utils/BackgroundMusic';
import {
  createFixedStepper,
  drawBackground,
  formatTime,
  gameAudio,
  GameState,
  MenuOverlay,
  Overlay,
  prepareCanvas,
  useAssets,
  useInput,
  useIsMobile,
} from './utils/helper';
import {
  usePlayground,
  usePlaygroundGameLifecycle,
  useRpc,
} from './utils/usePlayground';

const NATION_SELECT_TEAMS = [
  {
    key: 'NIGERIA' as const,
    name: 'NIGERIA',
    kicker: "MEN'S NATIONAL TEAM",
    teamLabel: 'Super Eagles',
    stars: 3.5,
    attack: 82,
    midfield: 78,
    defense: 77,
    competition: 'AFRICA CUP OF NATIONS',
    note: 'SOUTH AFRICA 2028',
    logo: './afcon_2028_logo.png',
    logoAlt: 'Africa Cup of Nations South Africa 2028 logo',
    cta: 'Manage Nigeria',
    competitionDisabled: false,
  },
  {
    key: 'USA' as const,
    name: 'UNITED STATES',
    kicker: "MEN'S NATIONAL TEAM",
    teamLabel: 'Olympic U-23 Team',
    stars: 3,
    attack: 80,
    midfield: 79,
    defense: 78,
    competition: 'LA OLYMPICS',
    note: 'LOS ANGELES 2028',
    logo: './la28_olympics_logo.png',
    logoAlt: 'LA 2028 Olympic Games logo',
    cta: 'Manage USA',
    competitionDisabled: true,
  },
] as const;

const BACKGROUND_MUSIC_PLAYLIST = Object.values(
  import.meta.glob<string>('./assets/audio/*.mp3', {
    eager: true,
    import: 'default',
    query: '?url',
  }),
);

function getTrackMeta(trackUrl: string): {artist: string; title: string} {
  const raw = decodeURIComponent((trackUrl.split('/').pop() || '').replace(/\?.*$/, ''))
    .replace(/\.(mp3|wav|ogg)$/i, '')
    .trim();
  // strip Vite build hash like "Name-abc123" or "Name.abc123"
  const noHash = raw.replace(/[-_.][A-Za-z0-9_-]{6,10}$/, '').trim();
  const file = noHash.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  const byFile: Record<string, {artist: string; title: string}> = {
    'After - Deep Diving (Official Music Video)': {artist: 'After', title: 'Deep Diving'},
    'COWARD': {artist: 'Polem WitDafro', title: 'COWARD'},
    'Dua Saleh - Anemic (feat. Gaidaa) [Official Visualizer]': {artist: 'Dua Saleh feat. Gaidaa', title: 'Anemic'},
    'Dua Saleh - Anemic (feat. Gaidaa)': {artist: 'Dua Saleh feat. Gaidaa', title: 'Anemic'},
    'Grands Fonds': {artist: 'Binary Sunset', title: 'Grands Fonds'},
    'WILLOW - The Thread (Official Visualizer)': {artist: 'WILLOW', title: 'The Thread'},
    'WAITING ON A MIRACLE': {artist: 'Fred Kingdom', title: 'WAITING ON A MIRACLE'},
    "Can't You See": {artist: 'Samuel Samura', title: "Can't You See"},
    "Can t You See": {artist: 'Samuel Samura', title: "Can't You See"},
  };
  // try exact, then case-insensitive contains
  if (byFile[file]) return byFile[file];
  const lower = file.toLowerCase();
  for (const [k,v] of Object.entries(byFile)) {
    const kk = k.toLowerCase();
    if (lower === kk || lower.includes(kk) || kk.includes(lower)) return v;
  }
  const parts = file.split(' - ');
  if (parts.length >= 2) return {artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim()};
  return {artist: 'Soundtrack', title: file || 'Unknown Track'};
}

const COUNTRY_FLAG_IMAGE_FILES: Record<string, string> = {
  Morocco: 'morocco.png',
  Nigeria: 'nigeria.png',
  England: 'england.png',
  France: 'france.png',
  Germany: 'germany.png',
  Spain: 'spain.png',
  Italy: 'italy.png',
  USA: 'usa.png',
  'Congo DR': 'congo-dr.png',
};

// Use supplied flag images where available, keeping vector fallbacks for missing flags.
export const renderMiniFlagSvg = (country: string) => {
  const normalizedCountry = normalizeCountryName(country);
  const imageFile = COUNTRY_FLAG_IMAGE_FILES[normalizedCountry];
  if (imageFile) {
    return (
      <img
        src={`assets/images/flags/${imageFile}`}
        alt=""
        className="w-4 h-2.5 object-cover rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden"
      />
    );
  }

  switch (normalizedCountry.toLowerCase()) {
    case 'england':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="36" fill="#ffffff" />
          <rect x="25" width="10" height="36" fill="#ce1124" />
          <rect y="13" width="60" height="10" fill="#ce1124" />
        </svg>
      );
    case 'nigeria':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="20" height="36" fill="#008751" />
          <rect x="20" width="20" height="36" fill="#ffffff" />
          <rect x="40" width="20" height="36" fill="#008751" />
        </svg>
      );
    case 'france':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="20" height="36" fill="#002395" />
          <rect x="20" width="20" height="36" fill="#ffffff" />
          <rect x="40" width="20" height="36" fill="#ed2939" />
        </svg>
      );
    case 'germany':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="12" fill="#000000" />
          <rect y="12" width="60" height="12" fill="#dd0000" />
          <rect y="24" width="60" height="12" fill="#ffce00" />
        </svg>
      );
    case 'spain':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="9" fill="#aa151b" />
          <rect y="9" width="60" height="18" fill="#f1bf00" />
          <rect y="27" width="60" height="9" fill="#aa151b" />
        </svg>
      );
    case 'italy':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="20" height="36" fill="#009246" />
          <rect x="20" width="20" height="36" fill="#ffffff" />
          <rect x="40" width="20" height="36" fill="#ce2b37" />
        </svg>
      );
    case 'netherlands':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="12" fill="#ae1c28" />
          <rect y="12" width="60" height="12" fill="#ffffff" />
          <rect y="24" width="60" height="12" fill="#21468b" />
        </svg>
      );
    case 'usa':
    case 'united states':
      return (
        <svg viewBox="0 0 7410 3900" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden" preserveAspectRatio="none">
          <rect width="7410" height="3900" fill="#b22234" />
          <rect y="300" width="7410" height="300" fill="#fff" />
          <rect y="900" width="7410" height="300" fill="#fff" />
          <rect y="1500" width="7410" height="300" fill="#fff" />
          <rect y="2100" width="7410" height="300" fill="#fff" />
          <rect y="2700" width="7410" height="300" fill="#fff" />
          <rect y="3300" width="7410" height="300" fill="#fff" />
          <rect width="2964" height="2100" fill="#3c3b6e" />
        </svg>
      );
    case 'canada':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="15" height="36" fill="#ff0000" />
          <rect x="15" width="30" height="36" fill="#ffffff" />
          <rect x="45" width="15" height="36" fill="#ff0000" />
          <polygon points="30,8 33,16 38,15 35,20 37,25 30,23 23,25 25,20 22,15 27,16" fill="#ff0000" />
        </svg>
      );
    case 'austria':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="12" fill="#ed2939" />
          <rect y="12" width="60" height="12" fill="#ffffff" />
          <rect y="24" width="60" height="12" fill="#ed2939" />
        </svg>
      );
    case 'togo':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="7.2" fill="#006a4e" />
          <rect y="7.2" width="60" height="7.2" fill="#ffce00" />
          <rect y="14.4" width="60" height="7.2" fill="#006a4e" />
          <rect y="21.6" width="60" height="7.2" fill="#ffce00" />
          <rect y="28.8" width="60" height="7.2" fill="#006a4e" />
          <rect width="24" height="21.6" fill="#d21034" />
          <polygon points="12,4 14,10 20,10 15,13.5 17,19 12,15.5 7,19 9,13.5 4,10 10,10" fill="#ffffff" />
        </svg>
      );
    case 'japan':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="36" fill="#ffffff" />
          <circle cx="30" cy="18" r="10" fill="#bc002d" />
        </svg>
      );
    case 'mexico':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="20" height="36" fill="#006847" />
          <rect x="20" width="20" height="36" fill="#ffffff" />
          <rect x="40" width="20" height="36" fill="#ce1126" />
          <circle cx="30" cy="18" r="3.5" fill="#8a6d3b" />
        </svg>
      );
    case 'lithuania':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="12" fill="#fdb913" />
          <rect y="12" width="60" height="12" fill="#006a44" />
          <rect y="24" width="60" height="12" fill="#c1272d" />
        </svg>
      );
    case 'belgium':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="20" height="36" fill="#000000" />
          <rect x="20" width="20" height="36" fill="#ffd90c" />
          <rect x="40" width="20" height="36" fill="#f31830" />
        </svg>
      );
    case 'colombia':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="18" fill="#fcd116" />
          <rect y="18" width="60" height="9" fill="#003893" />
          <rect y="27" width="60" height="9" fill="#ce1126" />
        </svg>
      );
    case 'brazil':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="36" fill="#009739" />
          <polygon points="30,5 54,18 30,31 6,18" fill="#fedd00" />
          <circle cx="30" cy="18" r="7" fill="#012169" />
        </svg>
      );
    case 'norway':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="36" fill="#ba0c2f" />
          <rect x="15" width="10" height="36" fill="#ffffff" />
          <rect y="13" width="60" height="10" fill="#ffffff" />
          <rect x="17" width="6" height="36" fill="#00205b" />
          <rect y="15" width="60" height="6" fill="#00205b" />
        </svg>
      );
    case 'argentina':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="12" fill="#74acdf" />
          <rect y="12" width="60" height="12" fill="#ffffff" />
          <rect y="24" width="60" height="12" fill="#74acdf" />
          <circle cx="30" cy="18" r="4" fill="#f6b40e" />
        </svg>
      );
    case 'croatia':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="12" fill="#ff0000" />
          <rect y="12" width="60" height="12" fill="#ffffff" />
          <rect y="24" width="60" height="12" fill="#171796" />
          <rect x="25" y="10" width="10" height="14" fill="#ff0000" />
          <rect x="27" y="12" width="6" height="10" fill="#ffffff" />
        </svg>
      );
    case 'iceland':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="36" fill="#02529c" />
          <rect x="16" width="10" height="36" fill="#ffffff" />
          <rect y="13" width="60" height="10" fill="#ffffff" />
          <rect x="18.5" width="5" height="36" fill="#dc1e35" />
          <rect y="15.5" width="60" height="5" fill="#dc1e35" />
        </svg>
      );
    case 'peru':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="20" height="36" fill="#d91023" />
          <rect x="20" width="20" height="36" fill="#ffffff" />
          <rect x="40" width="20" height="36" fill="#d91023" />
        </svg>
      );
    case 'denmark':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="36" fill="#c60c30" />
          <rect x="16" width="8" height="36" fill="#ffffff" />
          <rect y="14" width="60" height="8" fill="#ffffff" />
        </svg>
      );
    case 'portugal':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="24" height="36" fill="#006600" />
          <rect x="24" width="36" height="36" fill="#ff0000" />
          <circle cx="24" cy="18" r="5" fill="#ffcc00" />
        </svg>
      );
    default:
      return null;
  }
};

export const COUNTRY_FLAG_CONFIG: Record<
  string,
  {emoji: string; code: string; label: string; bg: string; border: string}
> = {
  Morocco: {
    emoji: '🇲🇦',
    code: 'MAR',
    label: 'Morocco',
    bg: 'bg-red-950/90',
    border: 'border-emerald-500/80',
  },
  'Congo DR': {
    emoji: '🇨🇩',
    code: 'COD',
    label: 'Congo DR',
    bg: 'bg-blue-950/90',
    border: 'border-yellow-400/80',
  },
  Nigeria: {
    emoji: '🇳🇬',
    code: 'NGA',
    label: 'Nigeria',
    bg: 'bg-emerald-950/90',
    border: 'border-emerald-500/80',
  },
  England: {
    emoji: '🏴󠁧󠁢󠁥󠁮󠁧󠁿',
    code: 'ENG',
    label: 'England',
    bg: 'bg-red-950/90',
    border: 'border-red-400/80',
  },
  France: {
    emoji: '🇫🇷',
    code: 'FRA',
    label: 'France',
    bg: 'bg-blue-950/90',
    border: 'border-blue-400/80',
  },
  Germany: {
    emoji: '🇩🇪',
    code: 'GER',
    label: 'Germany',
    bg: 'bg-stone-900/90',
    border: 'border-amber-400/80',
  },
  Spain: {
    emoji: '🇪🇸',
    code: 'ESP',
    label: 'Spain',
    bg: 'bg-red-950/90',
    border: 'border-yellow-400/80',
  },
  Italy: {
    emoji: '🇮🇹',
    code: 'ITA',
    label: 'Italy',
    bg: 'bg-emerald-950/90',
    border: 'border-red-400/80',
  },
  Netherlands: {
    emoji: '🇳🇱',
    code: 'NED',
    label: 'Netherlands',
    bg: 'bg-orange-950/90',
    border: 'border-orange-400/80',
  },
  USA: {
    emoji: '🇺🇸',
    code: 'USA',
    label: 'USA',
    bg: 'bg-blue-950/90',
    border: 'border-red-400/80',
  },
  Canada: {
    emoji: '🇨🇦',
    code: 'CAN',
    label: 'Canada',
    bg: 'bg-red-950/90',
    border: 'border-red-400/80',
  },
  Austria: {
    emoji: '🇦🇹',
    code: 'AUT',
    label: 'Austria',
    bg: 'bg-red-950/90',
    border: 'border-red-400/80',
  },
  Togo: {
    emoji: '🇹🇬',
    code: 'TOG',
    label: 'Togo',
    bg: 'bg-emerald-950/90',
    border: 'border-yellow-400/80',
  },
  Japan: {
    emoji: '🇯🇵',
    code: 'JPN',
    label: 'Japan',
    bg: 'bg-stone-900/90',
    border: 'border-red-400/80',
  },
  Mexico: {
    emoji: '🇲🇽',
    code: 'MEX',
    label: 'Mexico',
    bg: 'bg-emerald-950/90',
    border: 'border-red-500/80',
  },
  Lithuania: {
    emoji: '🇱🇹',
    code: 'LTU',
    label: 'Lithuania',
    bg: 'bg-amber-950/90',
    border: 'border-yellow-400/80',
  },
  Belgium: {
    emoji: '🇧🇪',
    code: 'BEL',
    label: 'Belgium',
    bg: 'bg-stone-900/90',
    border: 'border-amber-400/80',
  },
  Colombia: {
    emoji: '🇨🇴',
    code: 'COL',
    label: 'Colombia',
    bg: 'bg-yellow-950/90',
    border: 'border-yellow-400/80',
  },
  Brazil: {
    emoji: '🇧🇷',
    code: 'BRA',
    label: 'Brazil',
    bg: 'bg-emerald-950/90',
    border: 'border-yellow-400/80',
  },
  Croatia: {
    emoji: '🇭🇷',
    code: 'CRO',
    label: 'Croatia',
    bg: 'bg-red-950/90',
    border: 'border-blue-400/80',
  },
  Denmark: {
    emoji: '🇩🇰',
    code: 'DEN',
    label: 'Denmark',
    bg: 'bg-red-950/90',
    border: 'border-white/60',
  },
  Portugal: {
    emoji: '🇵🇹',
    code: 'POR',
    label: 'Portugal',
    bg: 'bg-emerald-950/90',
    border: 'border-red-400/80',
  },
  Norway: {
    emoji: '🇳🇴',
    code: 'NOR',
    label: 'Norway',
    bg: 'bg-red-950/90',
    border: 'border-blue-400/80',
  },
  Argentina: {
    emoji: '🇦🇷',
    code: 'ARG',
    label: 'Argentina',
    bg: 'bg-sky-950/90',
    border: 'border-sky-400/80',
  },
  Iceland: {
    emoji: '🇮🇸',
    code: 'ISL',
    label: 'Iceland',
    bg: 'bg-blue-950/90',
    border: 'border-red-400/80',
  },
  Peru: {
    emoji: '🇵🇪',
    code: 'PER',
    label: 'Peru',
    bg: 'bg-red-950/90',
    border: 'border-white/70',
  },
};

/**
 * Prominent Dual Flag Badge Component
 * Displays local national flag images, with vector fallbacks where assets are missing.
 * If player is locked or committed exclusively to active nation, displays solely that nation.
 */
export function CountryFlagImage({
  country,
  className = '',
}: {
  country: string;
  className?: string;
}) {
  const normalizedCountry = normalizeCountryName(country);
  const imageFile = COUNTRY_FLAG_IMAGE_FILES[normalizedCountry];

  if (imageFile) {
    return (
      <img
        src={`assets/images/flags/${imageFile}`}
        alt={`${normalizedCountry} flag`}
        className={`object-cover ${className}`}
      />
    );
  }

  return (
    <span
      role="img"
      aria-label={`${normalizedCountry} flag`}
      className={`inline-flex items-center justify-center leading-none ${className}`}>
      {COUNTRY_FLAG_CONFIG[normalizedCountry]?.emoji || '🏳️'}
    </span>
  );
}

export function DualFlagBadges({
  dualNations,
  className = '',
  size = 'md',
  isLocked = false,
  primaryNation,
  bare = false,
}: {
  dualNations: string;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  isLocked?: boolean;
  primaryNation?: 'Nigeria' | 'USA' | 'NIGERIA';
  bare?: boolean;
}) {
  const listedNations = dualNations.split('/').map(normalizeCountryName);
  const isUsaContext =
    primaryNation === 'USA' ||
    (!primaryNation && listedNations.includes('USA'));
  const effectivePrimary = isUsaContext ? 'USA' : 'Nigeria';

  // If permanently cap-locked or committed exclusively to primary nation, display ONLY primary nation flag
  const effectiveDualNations = isLocked ? effectivePrimary : dualNations;

  const rawNations = effectiveDualNations
    .split('/')
    .map(normalizeCountryName)
    .filter(Boolean);

  // If only a foreign nation is listed (and not locked), append primary nation for dual-national presentation
  const nations =
    isLocked
      ? [effectivePrimary]
      : rawNations.length === 1 && rawNations[0] !== effectivePrimary
      ? [...rawNations, effectivePrimary]
      : rawNations;

  const badgePadding =
    size === 'sm'
      ? 'px-1 py-0.5 text-[9px] gap-1'
      : size === 'lg'
      ? 'px-2 py-1 text-xs gap-1.5'
      : 'px-1.5 py-0.5 text-[10px] gap-1';

  return (
    <div className={`inline-flex items-center gap-1 shrink-0 ${className}`}>
      {nations.map((nation, idx) => {
        const meta = COUNTRY_FLAG_CONFIG[nation] || {
          emoji: '',
          code: nation.slice(0, 3).toUpperCase(),
          label: nation,
          bg: 'bg-slate-900/90',
          border: 'border-slate-600',
        };
        const flag = renderMiniFlagSvg(nation);
        const titleText =
          isLocked || nation === effectivePrimary
            ? `${effectivePrimary} International`
            : `${nation} Eligible`;

        if (bare) {
          return (
            <span
              key={idx}
              title={titleText}
              className="inline-flex items-center shrink-0">
              {flag || (
                <span role="img" aria-label={`${meta.label} flag`} className="text-[11px] leading-none">
                  {meta.emoji || '🏳️'}
                </span>
              )}
            </span>
          );
        }

        return (
          <span
            key={idx}
            title={titleText}
            className={`inline-flex items-center ${badgePadding} rounded-md border font-black shadow-sm ${meta.bg} ${meta.border} text-white transition-transform hover:scale-105`}>
            {flag || (
              <span role="img" aria-label={`${meta.label} flag`} className="text-base leading-none">
                {meta.emoji || '🏳️'}
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}

/**
 * Visual Player Fatigue & Fitness Bar Component
 * Color Coding:
 *   - Green (80-100%): Fit & Sharp
 *   - Yellow (50-79%): Slightly Fatigued
 *   - Red (<50%): Unfit / Exhausted
 *   - Injury Badge: Displays 🚑 [injuryName] ([weeks] matches)
 */
export function PlayerFitnessBar({
  fitness = 100,
  injuryWeeks = 0,
  injuryName = '',
  className = '',
  variant = 'default',
  inkColor,
  compact = false,
}: {
  fitness?: number;
  injuryWeeks?: number;
  injuryName?: string;
  className?: string;
  variant?: 'default' | 'card';
  inkColor?: string;
  compact?: boolean;
}) {
  if (injuryWeeks > 0) {
    return (
      <div
        className={`fitness-indicator w-full flex items-center justify-center gap-1 bg-red-950 border border-red-500/90 px-1 py-0.5 rounded ${compact ? 'text-[10px]' : 'text-[8px]'} font-black text-red-200 shadow-sm animate-pulse ${className}`}
        title={`Injured: ${injuryName} (${injuryWeeks} match${injuryWeeks > 1 ? 'es' : ''} out)`}>
        <span>🚑</span>
        <span className="truncate">{injuryName || 'Injured'} ({injuryWeeks}m)</span>
      </div>
    );
  }

  const isGreen = fitness >= 80;
  const isYellow = fitness >= 50 && fitness < 80;
  const tier = isGreen ? 'fit' : isYellow ? 'fatigued' : 'exhausted';
  const label = isGreen ? 'Fit & Sharp' : isYellow ? 'Fatigued' : 'Exhausted';

  if (variant === 'card') {
    const barColor = isGreen ? '#1fbf55' : isYellow ? '#f0a500' : '#e53935';
    return (
      <div
        className={`w-full ${className}`}
        title={`Stamina: ${fitness}% (${label})`}
        style={inkColor ? {color: inkColor} : undefined}>
        <div className="w-full flex items-center justify-between text-[10px] font-bold leading-none tracking-wide" style={{fontFamily:'"Chakra Petch", "Rajdhani", sans-serif'}}>
          <span className="opacity-85">STAMINA</span>
          <span className="font-black">{fitness}%</span>
        </div>
        <div className="mt-1 w-full h-[8px] bg-[#14200f] rounded-[4px] p-[1px] border border-black/20">
          <div
            className="h-full rounded-[3px] transition-all duration-300"
            style={{width: `${Math.max(0, fitness)}%`, background: barColor}}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`fitness-indicator fitness-${tier} w-full flex items-center gap-1 mt-0.5 ${className}`}
      data-fitness-tier={tier}
      title={`Stamina: ${fitness}% (${label})`}>
      <div className="flex-1 h-2 bg-black/80 rounded-[3px] overflow-hidden border border-white/10">
        <div
          className="fitness-fill h-full transition-all duration-300"
          style={{width: `${Math.max(6, fitness)}%`}}
        />
      </div>
      <span className="fitness-pct text-[8px] font-mono font-bold shrink-0">
        {fitness}%
      </span>
    </div>
  );
}

/**
 * Player Portrait Component
 * Prioritizes verified real-player FIFACM headshots, falls back to secondary
 * portrait sources (e.g. hs-data), then to a clean athletic silhouette SVG.
 */
export function ImageWithFallback({
  player,
  assets,
  className = '',
  imgClassName = 'w-full h-full object-cover object-top',
  alt,
  allowGeneratedFallback = false,
}: {
  player: {
    id: string;
    name: string;
    assetKey?: string;
  };
  assets: Record<string, HTMLImageElement | null>;
  className?: string;
  imgClassName?: string;
  alt?: string;
  allowGeneratedFallback?: boolean;
}) {
  const photoUrls = getPlayerPhotoUrls(player.name);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const photoUrl = photoUrls.find(url => failedUrl !== url);

  if (photoUrl) {
    return (
      <img
        key={photoUrl}
        src={photoUrl}
        alt={alt || player.name}
        loading="lazy"
        onError={() => setFailedUrl(photoUrl)}
        className={imgClassName}
      />
    );
  }

  // Fall back to a local asset image when no remote portrait is available (or it failed).
  if (player.assetKey) {
    const imgObj = assets[player.assetKey];
    if (imgObj && imgObj.src) {
      return (
        <img
          src={imgObj.src}
          alt={alt || player.name}
          className={imgClassName}
        />
      );
    }
  }

  return (
    <div className={`w-full h-full flex items-end justify-center overflow-hidden ${className}`}>
      <svg
        viewBox="0 0 64 64"
        className="w-[88%] h-[88%] text-black/45"
        fill="currentColor"
        aria-hidden="true">
        <circle cx="32" cy="22" r="12" />
        <path d="M12 58c0-11 9-19 20-19s20 8 20 19v4H12v-4z" />
      </svg>
    </div>
  );
}

function StarRating({
  rating,
  size = 13,
}: {
  rating: number;
  size?: number;
}) {
  return (
    <span
      className="inline-flex items-center gap-[1px]"
      aria-label={`${rating.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => {
        const isFull = rating >= star;
        const isHalf = !isFull && rating >= star - 0.5;
        return (
          <span
            key={star}
            className="relative inline-block shrink-0"
            style={{width: size, height: size}}>
            <Star
              size={size}
              strokeWidth={2.4}
              className="absolute inset-0 text-slate-600/70"
            />
            {isFull && (
              <Star
                size={size}
                fill="currentColor"
                strokeWidth={1.2}
                className="absolute inset-0 text-yellow-400"
              />
            )}
            {isHalf && (
              <span className="absolute inset-0 w-1/2 overflow-hidden">
                <Star
                  size={size}
                  fill="currentColor"
                  strokeWidth={1.2}
                  className="text-yellow-400"
                />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

function PitchChemistryLinks({links}: {links: PitchChemistryLink[]}) {
  return (
    <div className="pointer-events-none absolute inset-0 z-[6]">
      <svg
        className="w-full h-full"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        xmlns="http://www.w3.org/2000/svg">
        {links.map((link) => {
          const color = CHEMISTRY_LINK_COLORS[link.color];
          return (
            <g key={link.id}>
              <line x1={link.x1} y1={link.y1} x2={link.x2} y2={link.y2} stroke="#06170c" strokeWidth="1.5" strokeLinecap="round" />
              <line x1={link.x1} y1={link.y1} x2={link.x2} y2={link.y2} stroke={color} strokeWidth="0.72" strokeLinecap="round" opacity="0.98" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function PitchPositionMarkers({nodes}: {nodes: Array<{id: string; x: number; y: number; label: string}>}) {
  return (
    <div className="pointer-events-none absolute inset-0 z-[12]">
      {nodes.map((node) => (
        <div key={node.id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{left: `${node.x}%`, top: `${node.y}%`}}>
          <div className="min-w-[44px] h-[20px] px-2 rounded-full bg-[#06170c] border border-white/85 shadow-[0_1px_2px_rgba(0,0,0,0.7)] flex items-center justify-center text-white text-[11px] font-bold tracking-[0.02em]" style={{fontFamily:'"Chakra Petch", "Rajdhani", sans-serif'}}>
            {node.label}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Compact FIFACM-style Pitch Card. Colour tier comes from OVR.
 */
export function FifaPitchCard({
  player,
  slot,
  assets,
  currentFederation,
  isSelected,
  onClick,
  onBio,
  compact = false,
}: {
  player: {
    id: string;
    name: string;
    position: string;
    ovr: number;
    potential: number;
    age: number;
    jerseyNumber: number;
    dualNations?: string;
    isCapLocked?: boolean;
    caps?: number;
    isOverage?: boolean;
    isRecruit?: boolean;
    fitness?: number;
    injuryWeeks?: number;
    injuryName?: string;
    assetKey?: string;
  };
  slot: string;
  assets: Record<string, HTMLImageElement | null>;
  currentFederation: 'Nigeria' | 'USA';
  isSelected: boolean;
  onClick: () => void;
  onBio?: () => void;
  compact?: boolean;
}) {
  const theme = getCardTheme(player.ovr);
  const isInjured = Boolean(player.injuryWeeks && player.injuryWeeks > 0);
  const lastName = player.name.split(' ').slice(-1)[0];

  const actualSlot = (player as any).assignedSlot as any;
  const outOfPosition = isPlayerOutOfPosition(player as PlayerData, actualSlot);
  return (
    <button
      data-testid={`pitch-card-${player.id}`}
      onClick={onClick}
      onContextMenu={(event) => {
        if (!onBio) return;
        event.preventDefault();
        event.stopPropagation();
        onBio();
      }}
      style={{
        background: theme.background,
        borderColor: isSelected ? '#ffffff' : isInjured ? '#ef4444' : theme.borderColor,
        color: theme.inkColor,
        boxShadow: isSelected
          ? '0 0 24px rgba(255,255,255,0.9)'
          : isInjured
          ? undefined
          : theme.glow,
        clipPath: 'polygon(0 7%, 15% 5%, 30% 0, 70% 0, 85% 5%, 100% 7%, 100% 94%, 50% 100%, 0 94%)',
        fontFamily: '"Chakra Petch", "Rajdhani", sans-serif',
      }}
      className={`fifa-card relative ${compact ? 'w-[130px] h-[108px]' : 'w-[98px] sm:w-[108px] md:w-[116px] h-[150px] sm:h-[156px]'} flex flex-col items-stretch text-left transition-all active:scale-95 overflow-visible border-0 ${
        isSelected
          ? 'scale-[1.04] ring-4 ring-white z-20'
          : isInjured
          ? 'ring-2 ring-red-500/80'
          : 'hover:-translate-y-0.5'
      }`}>
      <div className="absolute inset-0 pointer-events-none" style={{boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.12)'}} />

      <div className={`relative z-10 ${compact ? 'px-2 pt-0.5' : 'px-2 pt-2'}`}>
        <div className={`flex items-start justify-between ${compact ? 'relative' : ''}`}>
          <div className={`leading-none ${compact ? 'min-w-[32px] pt-[8px]' : 'min-w-[30px]'}`}>
            <div className={`${compact ? 'text-[20px]' : 'text-[26px]'} font-bold leading-none`}>{player.ovr}</div>
            <div className={`inline-flex min-w-[28px] justify-center rounded-[3px] px-1 ${compact ? 'mt-0.5 py-[1px]' : 'mt-1 py-[2px]'} text-[10px] font-bold`} style={{background: 'rgba(0,0,0,0.08)'}}>
              {slot}
            </div>
            <div className={`${compact ? 'mt-0.5' : 'mt-1'} text-[10px] font-bold opacity-90`}>#{player.jerseyNumber}</div>
          </div>

          <div className={compact ? 'absolute left-[40px] top-0 w-[42px] h-[46px] overflow-hidden shrink-0' : 'w-[46px] h-[58px] mt-0.5 overflow-hidden shrink-0'}>
            <ImageWithFallback
              player={player}
              assets={assets}
              imgClassName="w-full h-full object-cover object-top"
            />
          </div>

          <div className={compact ? 'absolute right-0 top-[40px] text-right leading-none min-w-[24px]' : 'text-right leading-none min-w-[24px] pt-[14px]'}>
            <div className={compact ? 'text-[13px] font-bold opacity-65' : 'text-[14px] font-bold opacity-65'}>{player.potential}</div>
            <div className={`${compact ? 'text-[10px]' : 'text-[8px]'} font-bold opacity-65 tracking-wide`}>POT</div>
          </div>
        </div>

        <div className={`${compact ? 'mt-0' : 'mt-1'} flex items-center justify-center gap-1 min-w-0`}>
          <span className={`${compact ? 'text-[11px] leading-[14px]' : 'text-[12px]'} font-bold uppercase tracking-tight truncate`}>{lastName}</span>
          {player.dualNations && (
            <DualFlagBadges
              dualNations={player.dualNations}
              size="sm"
              isLocked={player.isCapLocked}
              primaryNation={currentFederation}
              bare
            />
          )}
        </div>

        <div className={compact ? 'mt-0' : 'mt-2'}>
          <PlayerFitnessBar
            fitness={player.fitness}
            injuryWeeks={player.injuryWeeks}
            injuryName={player.injuryName}
            variant="card"
            inkColor={theme.inkColor}
            compact={compact}
          />
        </div>

        <div className={`${compact ? 'mt-0 h-[12px] flex-nowrap overflow-hidden' : 'mt-1.5 flex-wrap'} flex items-center justify-center gap-1 min-h-[12px]`}>
          {currentFederation === 'USA' && (player.isOverage || player.age > 23) && (
            <span className={`${compact ? 'text-[10px] leading-tight' : 'text-[7px]'} font-black text-[#5a3a00] bg-[#ffd36a] border border-[#d8a93a] px-1 rounded-[2px]`}>24+</span>
          )}
          {!player.isCapLocked && (
            <span className={`${compact ? 'text-[10px] leading-tight' : 'text-[7px]'} font-black text-red-200 bg-red-950/90 border border-red-500/70 px-1 rounded-[2px] flex items-center gap-0.5`}>
              <Unlock size={compact ? 9 : 7} /> {player.caps || 0}/3
            </span>
          )}
          {outOfPosition && (
            <span className={`${compact ? 'text-[10px] leading-tight' : 'text-[7px]'} font-black text-amber-100 bg-amber-900/90 border border-amber-500/70 px-1 rounded-[2px]`}>OOP</span>
          )}
        </div>
      </div>
    </button>
  );
}

/**
 * Full FIFACM-style Squad Card for Bench / Reserves / Standby views
 */
export function FifaRosterCard({
  player,
  roleLabel,
  assets,
  currentFederation,
  isSelected,
  onSelect,
  onBio,
  footer,
  extraBadges,
  compact = false,
}: {
  player: {
    id: string;
    name: string;
    position: string;
    ovr: number;
    potential: number;
    age: number;
    jerseyNumber: number;
    club: string;
    dualNations?: string;
    isCapLocked?: boolean;
    caps?: number;
    isOverage?: boolean;
    fitness?: number;
    injuryWeeks?: number;
    injuryName?: string;
    assetKey?: string;
  };
  roleLabel: string;
  assets: Record<string, HTMLImageElement | null>;
  currentFederation: 'Nigeria' | 'USA';
  isSelected: boolean;
  onSelect: () => void;
  onBio?: () => void;
  footer?: React.ReactNode;
  extraBadges?: React.ReactNode;
  compact?: boolean;
}) {
  const theme = getCardTheme(player.ovr);
  const isInjured = Boolean(player.injuryWeeks && player.injuryWeeks > 0);
  const isGK = player.position === 'GK';

  return (
    <div
      style={{
        background: theme.background,
        borderColor: isSelected ? '#ffffff' : isInjured ? '#ef4444' : theme.borderColor,
        color: theme.inkColor,
        boxShadow: isSelected
          ? '0 0 20px rgba(255,255,255,0.8)'
          : isInjured
          ? undefined
          : theme.glow,
      }}
      className={`fifa-card relative rounded-xl border-2 flex flex-col justify-between overflow-hidden transition-all ${
        isSelected
          ? 'ring-4 ring-white scale-[1.02]'
          : isInjured
          ? 'ring-2 ring-red-500/80'
          : 'hover:-translate-y-0.5 hover:shadow-xl'
      }`}>
      <div
        className={`pointer-events-none absolute inset-y-0 left-[-50%] w-[200%] ${theme.isRare ? 'fifa-card-sheen' : ''}`}
        style={{background: theme.sheen, opacity: theme.isRare ? 0.6 : 0.2}}
      />

      <button
        onClick={onSelect}
        onContextMenu={(event) => {
          if (!onBio) return;
          event.preventDefault();
          event.stopPropagation();
          onBio();
        }}
        className="relative z-10 w-full text-left p-2.5">
        {/* Top Row: OVR + Position + Circular Portrait + Potential + Role Tag */}
        <div className="flex items-center gap-2.5">
          {/* OVR & Position */}
          <div className="flex flex-col items-center leading-none shrink-0 min-w-[30px]">
            <span className="text-xl font-black tracking-tight leading-none">
              {player.ovr}
            </span>
            <span
              className={`${compact ? 'text-[10px]' : 'text-[9px]'} font-black uppercase px-1.5 py-0.5 rounded mt-0.5`}
              style={{background: theme.badgeBg, color: theme.badgeText}}>
              {player.position} {isGK && '🧤'}
            </span>
            <span className={`${compact ? 'text-[10px]' : 'text-[8px]'} font-mono font-bold opacity-75 mt-0.5`}>
              #{player.jerseyNumber}
            </span>
          </div>

          {/* Circular Headshot + Potential lower-right */}
          <div className="relative shrink-0">
            <div
              className="w-14 h-14 rounded-full overflow-hidden border shadow-inner"
              style={{
                background: theme.circleBg,
                borderColor: theme.circleBorder,
              }}>
              <ImageWithFallback
                player={player}
                assets={assets}
                imgClassName="w-full h-full object-cover object-top scale-110"
              />
            </div>
            <span
              className="absolute -bottom-0.5 -right-2 text-[10px] font-black px-1 rounded shadow-sm"
              style={{
                background: theme.badgeBg,
                color: theme.inkColor,
              }}
              title={`Potential: ${player.potential}`}>
              {player.potential}
            </span>
          </div>

          {/* Identity Info */}
          <div className="flex-1 min-w-0 ml-1">
            <div className="flex items-center justify-between gap-1">
              <span
                className={`${compact ? 'text-[10px]' : 'text-[8px]'} font-mono font-black uppercase px-1.5 py-0.5 rounded`}
                style={{background: theme.badgeBg, color: theme.badgeText}}>
                {roleLabel}
              </span>
              {player.dualNations && (
                <DualFlagBadges
                  dualNations={player.dualNations}
                  size="sm"
                  isLocked={player.isCapLocked}
                  primaryNation={currentFederation}
                  bare
                />
              )}
            </div>
            <div className="text-xs font-black uppercase tracking-tight truncate mt-1">
              {player.name}
            </div>
            <div className="text-[10px] font-semibold opacity-80 truncate">
              {player.club} • Age {player.age}
            </div>
          </div>
        </div>

        {/* Hairline Divider */}
        <div
          className="w-full border-t my-1.5"
          style={{borderColor: theme.dividerColor}}
        />

        {/* Fitness Bar */}
        <PlayerFitnessBar
          fitness={player.fitness}
          injuryWeeks={player.injuryWeeks}
          injuryName={player.injuryName}
          variant="card"
          inkColor={theme.inkColor}
          compact={compact}
        />

        {/* Player Status Badges */}
        <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
          {currentFederation === 'USA' && (player.isOverage || player.age > 23) && (
            <span className={`${compact ? 'text-[10px]' : 'text-[8px]'} font-black bg-blue-950 text-yellow-300 border border-yellow-400/90 px-1.5 py-0.5 rounded shadow-sm`}>
              OVERAGE [24+]
            </span>
          )}
          {!player.isCapLocked && (
            <span className={`${compact ? 'text-[10px]' : 'text-[8px]'} font-black text-red-200 bg-red-950/90 border border-red-500/80 px-1.5 py-0.5 rounded flex items-center gap-0.5`}>
              <Unlock size={compact ? 10 : 8} /> {player.caps || 0}/3 Caps
            </span>
          )}
        </div>

        {extraBadges}
      </button>

      {footer && (
        <div className="relative z-10 px-2.5 py-1.5 bg-black/75 border-t border-black/25 flex items-center justify-between gap-1.5 text-white">
          {footer}
        </div>
      )}
    </div>
  );
}

/**
 * Dynamic Positional Competition Text Generator
 * Injects contextually accurate player rivalries per federation and position,
 * completely avoiding hardcoded foreign leaks (e.g. Lookman in USA mode).
 */
export const getPositionalCompetition = (
  fed: 'NIGERIA' | 'USA',
  pos: 'GK' | 'LB' | 'CB' | 'RB' | 'CDM' | 'CM' | 'LW' | 'ST' | 'RW',
) => {
  if (fed === 'USA') {
    switch (pos) {
      case 'RW':
        return {
          speech: `I won't sugarcoat it: on the right wing we have talents like Cole Campbell and Montrell Culbreath, plus senior competition. You won't be handed a walkover, but performance and form dictate starts.`,
          summary: `Be transparent about competition with Cole Campbell & Montrell Culbreath on the right wing.`,
        };
      case 'LW':
        return {
          speech: `I won't sugarcoat it: on the left wing we have Christian Pulisic and Mathis Albert. You'll compete against top-tier quality, but rotation and form will earn your minutes.`,
          summary: `Be transparent about competition with Christian Pulisic & Mathis Albert on the left wing.`,
        };
      case 'ST':
        return {
          speech: `I won't sugarcoat it: at striker we have Justin Ellis and Folarin Balogun. You won't be handed a walkover, but top form earns the starting #9 shirt.`,
          summary: `Be transparent about competition with Justin Ellis & Folarin Balogun up front.`,
        };
      case 'CM':
      case 'CDM':
        return {
          speech: `I won't sugarcoat it: in central midfield we have Weston McKennie, Benjamin Cremaschi, and Rokas Pukstas. You must earn your spot on merit.`,
          summary: `Be transparent about competition with Weston McKennie & Benjamin Cremaschi in midfield.`,
        };
      case 'CB':
        return {
          speech: `I won't sugarcoat it: at center-back we have Neil Pierre and Josh Wynder anchoring the backline. You'll compete directly for starting minutes.`,
          summary: `Be transparent about competition with Neil Pierre & Josh Wynder in central defense.`,
        };
      case 'LB':
        return {
          speech: `I won't sugarcoat it: at left-back we have Peyton Miller and Caleb Wiley. You'll compete on merit for the starting role.`,
          summary: `Be transparent about competition with Peyton Miller & Caleb Wiley on the left flank.`,
        };
      case 'RB':
        return {
          speech: `I won't sugarcoat it: at right-back we have Frankie Westfield and Harbor Miller. You must earn your minutes on the pitch.`,
          summary: `Be transparent about competition with Frankie Westfield & Harbor Miller at fullback.`,
        };
      case 'GK':
        return {
          speech: `I won't sugarcoat it: in goal we have Matt Turner and Chris Brady. You'll battle for the goalkeeper gloves based strictly on training and match form.`,
          summary: `Be transparent about competition with Matt Turner & Chris Brady in goal.`,
        };
      default:
        return {
          speech: `I won't sugarcoat it: our squad has intense competition across all positions. You must earn your spot on merit.`,
          summary: `Be transparent about squad competition. Earn your spot on merit.`,
        };
    }
  } else {
    // Nigeria
    switch (pos) {
      case 'ST':
        return {
          speech: `I won't lie to you—we have Victor Osimhen and Akor Adams up front. You won't be handed a walkover, but in our high-tempo system rotation is vital.`,
          summary: `Be transparent about competition with Victor Osimhen & Akor Adams up front.`,
        };
      case 'LW':
      case 'RW':
        return {
          speech: `I won't lie to you—we have Ademola Lookman and Samuel Chukwueze on the wings. You won't be handed a walkover, but our wide system demands relentless rotation.`,
          summary: `Be transparent about competition with Ademola Lookman & Samuel Chukwueze on the flanks.`,
        };
      case 'CM':
      case 'CDM':
        return {
          speech: `I won't lie to you—we have Alex Iwobi, Wilfred Ndidi, and Raphael Onyedika in midfield. You must earn your shirt on merit.`,
          summary: `Be transparent about competition with Alex Iwobi & Wilfred Ndidi in midfield.`,
        };
      case 'CB':
        return {
          speech: `I won't lie to you—we have Calvin Bassey and Emmanuel Fernandez in central defense. You must earn your spot on merit.`,
          summary: `Be transparent about competition with Calvin Bassey & Emmanuel Fernandez in central defense.`,
        };
      case 'LB':
      case 'RB':
        return {
          speech: `I won't lie to you—we have Ola Aina and Zaidu Sanusi on the flanks. You must earn your starting fullback berth on merit.`,
          summary: `Be transparent about competition with Ola Aina & Zaidu Sanusi at fullback.`,
        };
      case 'GK':
        return {
          speech: `I won't lie to you—we have Stanley Nwabali and Maduka Okoye in goal. You must earn the starting gloves on merit.`,
          summary: `Be transparent about competition with Stanley Nwabali & Maduka Okoye in goal.`,
        };
      default:
        return {
          speech: `I won't lie to you—we have superstars like Osimhen, Lookman, and Bassey. You won't be handed a walkover, but form dictates starts.`,
          summary: `Be transparent about competition with Osimhen & Lookman. Earn your spot on merit.`,
        };
    }
  }
};

/**
 * Normalizes club strings for accurate teammate chemistry matching across
 * European & American leagues.
 */
export function normalizeClubName(clubStr: string): string {
  const c = clubStr.toLowerCase();
  if (c.includes('dortmund')) return 'dortmund';
  if (c.includes('tottenham') || c.includes('spurs')) return 'tottenham';
  if (c.includes('crystal palace') || c.includes('palace')) return 'crystal palace';
  if (c.includes('everton')) return 'everton';
  if (c.includes('brentford')) return 'brentford';
  if (c.includes('chelsea')) return 'chelsea';
  if (c.includes('hull')) return 'hull city';
  if (c.includes('juventus')) return 'juventus';
  if (c.includes('frankfurt')) return 'frankfurt';
  if (c.includes('leverkusen')) return 'leverkusen';
  if (c.includes('freiburg')) return 'freiburg';
  if (c.includes('milan')) return 'milan';
  if (c.includes('porto')) return 'porto';
  if (c.includes('celtic')) return 'celtic';
  if (c.includes('monaco')) return 'monaco';
  if (c.includes('paris')) return 'paris fc';
  if (c.includes('fulham')) return 'fulham';
  if (c.includes('philadelphia')) return 'philadelphia';
  if (c.includes('new england')) return 'new england';
  if (c.includes('red bull')) return 'red bulls';
  if (c.includes('stuttgart')) return 'stuttgart';
  if (c.includes('monterrey')) return 'monterrey';
  if (c.includes('anderlecht')) return 'anderlecht';
  if (c.includes('lask')) return 'lask';
  if (c.includes('antwerp')) return 'antwerp';
  if (c.includes('stoke')) return 'stoke';
  if (c.includes('leicester')) return 'leicester';
  if (c.includes('copenhagen')) return 'copenhagen';
  if (c.includes('oslo') || c.includes('kfum')) return 'oslo';
  if (c.includes('wolves') || c.includes('wolverhampton')) return 'wolves';
  if (c.includes('hoffenheim')) return 'hoffenheim';
  if (c.includes('chicago')) return 'chicago';
  if (c.includes('orlando')) return 'orlando';
  if (c.includes('sounders') || c.includes('seattle')) return 'seattle';
  if (c.includes('galaxy')) return 'la galaxy';
  if (c.includes('roma')) return 'roma';
  if (c.includes('bayern')) return 'bayern';
  return c.replace(/fc|sc|cf|u21|u23|youth|\(.*?\)/gi, '').trim();
}

// 4-3-3 Position Types
export type FormationPosition =
  | 'GK'
  | 'LB'
  | 'CB1'
  | 'CB2'
  | 'CB3'
  | 'RB'
  | 'LWB'
  | 'RWB'
  | 'CDM'
  | 'CM1'
  | 'CM2'
  | 'LM'
  | 'RM'
  | 'LW'
  | 'RW'
  | 'ST'
  | 'ST1'
  | 'ST2';

export type FormationId = '4-3-3' | '4-4-2' | '3-5-2';

export function isPlayerOutOfPosition(player: PlayerData, slot?: FormationPosition | 'BENCH' | 'RESERVE' | 'STANDBY'): boolean {
  const s = slot ?? player.assignedSlot;
  if (!s || s === 'BENCH' || s === 'RESERVE' || s === 'STANDBY') return false;
  const pos = player.position;
  const ok: Record<string, string[]> = {
    GK: ['GK'],
    LB: ['LB','LWB'],
    RB: ['RB','RWB'],
    CB: ['CB1','CB2','CB3'],
    CDM: ['CDM'],
    CM: ['CM1','CM2','CDM'],
    LW: ['LW','LM'],
    RW: ['RW','RM'],
    ST: ['ST','ST1','ST2'],
  };
  const allowed = ok[pos] || [];
  return !allowed.includes(s);
}


export interface FormationConfig {
  id: FormationId;
  label: string;
  slots: FormationPosition[];
  rows: FormationPosition[][];
  coords: Record<string, {x: number; y: number}>;
  pairs: [string, string][];
}

export const FORMATIONS: Record<FormationId, FormationConfig> = {
  '4-3-3': {
    id: '4-3-3',
    label: '4-3-3',
    slots: ['GK','LB','CB1','CB2','RB','CDM','CM1','CM2','LW','ST','RW'],
    rows: [['LW','ST','RW'], ['CM1','CDM','CM2'], ['LB','CB1','CB2','RB'], ['GK']],
    coords: {
      LW: {x: 24, y: 16}, ST: {x: 50, y: 12}, RW: {x: 76, y: 16},
      CM1: {x: 24, y: 39}, CDM: {x: 50, y: 43}, CM2: {x: 76, y: 39},
      LB: {x: 11, y: 67}, CB1: {x: 37, y: 71}, CB2: {x: 63, y: 71}, RB: {x: 89, y: 67},
      GK: {x: 50, y: 91},
    },
    pairs: [
      ['LW','ST'],['ST','RW'],['LW','CM1'],['ST','CDM'],['RW','CM2'],
      ['CM1','CDM'],['CDM','CM2'],['CM1','LB'],['CM1','CB1'],['CDM','CB1'],
      ['CDM','CB2'],['CM2','CB2'],['CM2','RB'],['LB','CB1'],['CB1','CB2'],
      ['CB2','RB'],['CB1','GK'],['CB2','GK'],
    ],
  },
  '4-4-2': {
    id: '4-4-2',
    label: '4-4-2',
    slots: ['GK','LB','CB1','CB2','RB','LM','CM1','CM2','RM','ST1','ST2'],
    rows: [['ST1','ST2'], ['LM','CM1','CM2','RM'], ['LB','CB1','CB2','RB'], ['GK']],
    coords: {
      ST1: {x: 38, y: 14}, ST2: {x: 62, y: 14},
      LM: {x: 14, y: 40}, CM1: {x: 38, y: 42}, CM2: {x: 62, y: 42}, RM: {x: 86, y: 40},
      LB: {x: 11, y: 67}, CB1: {x: 37, y: 71}, CB2: {x: 63, y: 71}, RB: {x: 89, y: 67},
      GK: {x: 50, y: 91},
    },
    pairs: [
      ['ST1','ST2'],['LM','ST1'],['RM','ST2'],['LM','CM1'],['RM','CM2'],
      ['CM1','CM2'],['CM1','ST1'],['CM2','ST2'],['LM','LB'],['RM','RB'],
      ['CM1','CB1'],['CM2','CB2'],['LB','CB1'],['CB1','CB2'],['CB2','RB'],
      ['CB1','GK'],['CB2','GK'],
    ],
  },
  '3-5-2': {
    id: '3-5-2',
    label: '3-5-2',
    slots: ['GK','CB1','CB2','CB3','LWB','CDM','CM1','CM2','RWB','ST1','ST2'],
    rows: [['ST1','ST2'], ['LWB','CM1','CDM','CM2','RWB'], ['CB1','CB2','CB3'], ['GK']],
    coords: {
      ST1: {x: 38, y: 14}, ST2: {x: 62, y: 14},
      LWB: {x: 10, y: 38}, CM1: {x: 33, y: 40}, CDM: {x: 50, y: 46}, CM2: {x: 67, y: 40}, RWB: {x: 90, y: 38},
      CB1: {x: 25, y: 70}, CB2: {x: 50, y: 73}, CB3: {x: 75, y: 70},
      GK: {x: 50, y: 91},
    },
    pairs: [
      ['ST1','ST2'],['LWB','ST1'],['RWB','ST2'],['CM1','ST1'],['CM2','ST2'],
      ['LWB','CM1'],['RWB','CM2'],['CM1','CDM'],['CDM','CM2'],['CM1','CB1'],
      ['CDM','CB2'],['CM2','CB3'],['LWB','CB1'],['RWB','CB3'],['CB1','CB2'],
      ['CB2','CB3'],['CB1','GK'],['CB2','GK'],['CB3','GK'],
    ],
  },
};

export function getFormationSlotLabel(slot: FormationPosition, formation: FormationId): string {
  if (slot === 'CB1' || slot === 'CB2' || slot === 'CB3') return 'CB';
  if (slot === 'CM1' || slot === 'CM2') return 'CM';
  if (formation === '4-4-2') {
    if (slot === 'LM') return 'LM';
    if (slot === 'RM') return 'RM';
    if (slot === 'ST1') return 'ST';
    if (slot === 'ST2') return 'ST';
  }
  if (formation === '3-5-2') {
    if (slot === 'LWB') return 'LWB';
    if (slot === 'RWB') return 'RWB';
    if (slot === 'ST1') return 'ST';
    if (slot === 'ST2') return 'ST';
  }
  return slot;
}

export interface PlayerData {
  id: string;
  name: string;
  position: 'GK' | 'LB' | 'CB' | 'RB' | 'CDM' | 'CM' | 'LW' | 'ST' | 'RW';
  assignedSlot?: FormationPosition | 'BENCH' | 'RESERVE' | 'STANDBY';
  ovr: number;
  potential: number;
  age: number;
  jerseyNumber: number;
  dualNations: string;
  allConnectedCountries?: string[];
  club: string;
  morale: number; // 0 - 100
  isRecruit?: boolean;
  caps: number;
  isCapLocked: boolean;
  birthCountry?: string;
  fitness: number; // 0 - 100 (Green: 80-100, Yellow: 50-79, Red: <50)
  injuryWeeks?: number; // 0 = fit, 1-3 = matches sidelined
  injuryName?: string;
  promisedMinutes?: boolean;
  alternatePositions?: string[];
  unhappyWeeks?: number;
  isNationalityWithdrawn?: boolean;
  assetKey?: string;
  customImage?: string;
  isOverage?: boolean;
  chemistryTraining?: Record<string, number>;
}

// ===========================================================================
// PLAYER MORALE & BIO HELPERS
// ===========================================================================
export type MoraleState = 'happy' | 'content' | 'eager' | 'upset';

export interface MoraleContext {
  squadRating: number;
  targetRating: number;
  isStarter: boolean;
  isBench: boolean;
  teamOverperforming: boolean;
}

export const MORALE_META: Record<
  MoraleState,
  {label: string; description: string; tone: string; barColor: string}
> = {
  happy: {
    label: 'Happy',
    description: 'Thriving with their current role and minutes.',
    tone: 'text-emerald-300 bg-emerald-950/85 border-emerald-500/70',
    barColor: '#34d399',
  },
  content: {
    label: 'Content',
    description: 'Settled and satisfied with the squad situation.',
    tone: 'text-sky-200 bg-sky-950/85 border-sky-500/70',
    barColor: '#38bdf8',
  },
  eager: {
    label: 'Eager',
    description: 'Impatient for a bigger opportunity.',
    tone: 'text-amber-200 bg-amber-950/85 border-amber-500/70',
    barColor: '#fbbf24',
  },
  upset: {
    label: 'Upset',
    description: 'Frustrated with role, minutes, or an unkept promise.',
    tone: 'text-red-200 bg-red-950/85 border-red-500/70',
    barColor: '#f87171',
  },
};

export function getMoraleState(
  player: PlayerData,
  context: MoraleContext,
): MoraleState {
  if (player.isNationalityWithdrawn) return 'upset';

  // Unkept promises and obvious omissions are the strongest upset triggers.
  if (!context.isStarter && player.promisedMinutes) return 'upset';
  if (
    !context.isStarter &&
    player.ovr >= context.squadRating - 0.5 &&
    player.morale < 82
  ) {
    return 'upset';
  }

  // Regular minutes below the squad average, or overachievement in the right role.
  if (
    context.isStarter &&
    player.ovr < context.squadRating - 1.5 &&
    player.morale >= 62
  ) {
    return 'happy';
  }
  if (context.isStarter && context.teamOverperforming && player.morale >= 62) {
    return 'happy';
  }

  // High-potential bench players are waiting eagerly for their chance.
  if (
    context.isBench &&
    !context.isStarter &&
    player.potential > context.squadRating &&
    player.morale >= 50
  ) {
    return 'eager';
  }

  if (player.morale < 48) return 'upset';
  return 'content';
}

export function getMoraleReason(
  player: PlayerData,
  context: MoraleContext,
  state: MoraleState,
): string {
  if (player.isNationalityWithdrawn) {
    return 'Prolonged unhappiness has led them to withdraw interest in representing this nation.';
  }
  if (!context.isStarter && player.promisedMinutes) {
    return 'They were promised regular minutes and that promise has not been kept.';
  }
  if (!context.isStarter && player.ovr >= context.squadRating - 0.5) {
    return 'Their quality is at or above the squad average, so they expect to be playing.';
  }
  if (context.isStarter && player.ovr < context.squadRating - 1.5) {
    return 'Getting regular minutes while rated below the squad average — they value the opportunity.';
  }
  if (context.isStarter && context.teamOverperforming) {
    return 'Playing their role regularly while the team is exceeding expectations.';
  }
  if (state === 'eager') {
    return 'Their potential is higher than the current squad average and they are ready for a chance.';
  }
  if (state === 'upset') {
    return 'Low morale from lost minutes or recent tension in camp.';
  }
  return 'The squad is in a good place and they are content with their role.';
}

const DEFAULT_ALTERNATE_POSITIONS: Record<PlayerData['position'], string[]> = {
  GK: [],
  LB: ['CB', 'RB'],
  CB: ['LB', 'RB'],
  RB: ['LB', 'CB'],
  CDM: ['CM', 'CB'],
  CM: ['CDM'],
  LW: ['RW', 'ST'],
  ST: ['LW', 'RW'],
  RW: ['LW', 'ST'],
};

export function getAlternatePositions(
  player: Pick<PlayerData, 'position' | 'alternatePositions'>,
): string[] {
  if (player.alternatePositions && player.alternatePositions.length > 0) {
    return player.alternatePositions;
  }
  return DEFAULT_ALTERNATE_POSITIONS[player.position] || [];
}

/**
 * Former/secondary eligibilities that remain valid even after a player is
 * cap-locked to Nigeria. DualFlagBadges collapses the display to the locked
 * nation, but the player dossier and chemistry engine still need the full set.
 */
export function formatPositionName(
  position: PlayerData['position'] | string,
): string {
  const names: Record<string, string> = {
    GK: 'Goalkeeper',
    LB: 'Left Back',
    CB: 'Centre Back',
    RB: 'Right Back',
    CDM: 'Defensive Midfielder',
    CM: 'Central Midfielder',
    LW: 'Left Wing',
    ST: 'Striker',
    RW: 'Right Wing',
    CAM: 'Attacking Midfielder',
  };
  return names[position] || position;
}

/** Consistent 1-5 star banding for the Starting XI average. */
export function getSquadStarRating(ovr: number): number {
  if (ovr >= 90) return 5;
  if (ovr >= 85) return 4.5;
  if (ovr >= 80) return 4;
  if (ovr >= 75) return 3.5;
  if (ovr >= 70) return 3;
  if (ovr >= 65) return 2.5;
  if (ovr >= 60) return 2;
  if (ovr >= 55) return 1.5;
  return 1;
}

// Re-export chemistry engine helpers for external/test consumers.
export {
  CHEMISTRY_LINK_COLORS,
  getChemistryLinkColor,
  getConnectedCountries,
  LEGACY_CONNECTED_COUNTRIES,
} from './chemistry';

/** Track prolonged upset streaks for high-rated players. */
export function applyMoraleTracking(
  player: PlayerData,
  context: MoraleContext,
): PlayerData {
  if (player.isNationalityWithdrawn) return player;

  const state = getMoraleState(player, context);
  const isHighRated = player.ovr >= 80;
  const unhappyWeeks =
    state === 'upset' && isHighRated ? (player.unhappyWeeks || 0) + 1 : 0;
  const isNationalityWithdrawn = isHighRated && unhappyWeeks >= 3;

  return {
    ...player,
    unhappyWeeks,
    isNationalityWithdrawn: player.isNationalityWithdrawn || isNationalityWithdrawn,
  };
}

/** Apply one weekly morale shift, then update prolonged-unhappiness tracking. */
export function applyWeeklyMoraleChange(
  player: PlayerData,
  context: MoraleContext,
): PlayerData {
  if (player.isNationalityWithdrawn) return player;

  const state = getMoraleState(player, context);
  let morale = player.morale;
  if (state === 'happy') morale += 5;
  else if (state === 'eager') morale += 2;
  else if (state === 'upset') morale -= 8;
  else if (morale < 70) morale += 2;
  else if (morale > 90) morale -= 1;

  return applyMoraleTracking(
    {...player, morale: Math.max(20, Math.min(100, morale))},
    context,
  );
}

export interface Prospect {
  id: string;
  name: string;
  position: 'GK' | 'LB' | 'CB' | 'RB' | 'CDM' | 'CM' | 'LW' | 'ST' | 'RW';
  alternatePositions?: string[];
  preferredSlot: FormationPosition;
  age: number;
  ovr: number;
  potential: number;
  dualNations: string;
  rivalNation: string;
  club: string;
  assetKey: string;
  customImage?: string;
  venue: 'dinner' | 'pitch';
  preferredJersey: number;
  demands: string;
  personality: string;
  interest: number; // 0 - 100
  status: 'AVAILABLE' | 'STALLED' | 'COMMITTED_RIVAL' | 'SIGNED';
  stalledWeeks: number;
  scouted: boolean;
  tier?: 'standard' | 'elite'; // Elite requires higher commitment / lower starting interest
  scoutStage?: ScoutStage; // Multi-day scouting timeline
  scoutStartedDate?: string;
  ovrDueDate?: string;
  potDueDate?: string;
}

type ScoutStage = 'UNSCOUTED' | 'SCOUTING' | 'OVR_READY' | 'SCOUTED';

function getScoutStage(prospect: Prospect): ScoutStage {
  return prospect.scoutStage ?? (prospect.scouted ? 'SCOUTED' : 'UNSCOUTED');
}

// Higher-rated players are scouted faster. Full dossier is capped at four days,
// with OVR revealed one day before POT.
function getScoutTimings(ovr: number): {ovrDays: number; potDays: number} {
  if (ovr >= 85) return {ovrDays: 1, potDays: 2};
  if (ovr >= 78) return {ovrDays: 2, potDays: 3};
  return {ovrDays: 3, potDays: 4};
}

// Before scouting completes, the bio must not leak the exact rating.
function getScoutBio(prospect: Prospect, stage: ScoutStage): string {
  if (stage === 'SCOUTED') return prospect.personality;
  return prospect.personality
    .replace(/\b\d{2,3}\s*OVR\b/gi, '')
    .replace(/\bworld-class potential\b/gi, 'a high ceiling');
}

interface NegotiationEmail {
  id: string;
  sender: string;
  body: string;
  outgoing: boolean;
  week: number;
  date: string;
}

interface PendingNegotiationReply {
  prospectReaction: string;
  agentReaction: string;
  interestDelta: number;
  patienceDelta: number;
  finalAction?: 'SIGN' | 'STALL' | 'CLOSE';
}

interface NegotiationEmailThread {
  id: string;
  prospectId: string;
  federation: 'NIGERIA' | 'USA';
  subject: string;
  emails: NegotiationEmail[];
  phase: 1 | 2 | 3;
  interest: number;
  patience: number;
  status: 'OPEN' | 'WAITING' | 'CLOSED';
  pendingReply?: PendingNegotiationReply;
  replyDueDate?: string;
  updatedDate: string;
  updatedWeek: number;
}

interface CampInboxEmail {
  id: string;
  federation: 'NIGERIA' | 'USA';
  sender: string;
  subject: string;
  body: string;
  date: string;
  read: boolean;
  dilemma?: OfficeDilemma;
  dilemmaResolved?: boolean;
  resolutionPending?: boolean;
  resolutionDueDate?: string;
  resolution?: {
    choiceTitle: string;
    coachReply: string;
    playerReaction: string;
    consequenceText: string;
  };
}

type GameTab = 'CENTRAL' | 'OFFICE' | 'INBOX' | 'SQUAD' | 'SCOUTING' | 'FRIENDLIES';

interface StandbyPoolDraft {
  startingSquad: PlayerData[];
  benchSquad: PlayerData[];
  standbySquad: PlayerData[];
}

interface DevelopmentHighlight {
  id: string;
  name: string;
  position: PlayerData['position'];
  ovr: number;
}

export interface FriendlyOpponent {
  id: string;
  name: string;
  flag: string;
  baseOvr: number;
  style: string;
  keyStars: string;
  difficulty: 'Normal' | 'Medium' | 'Hard' | 'Legendary';
  description: string;
  eligibleProspectIds: string[];
}

const SEASON_START_DATE = '2026-06-01';
const RECRUITMENT_CUTOFF_DATE = '2026-07-01';
const FIXTURE_DAY_OFFSETS = [0, 3, 7, 10, 14, 17, 21, 24];

function getDateOrdinal(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

function addCalendarDays(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
}

function getCalendarWeek(dateKey: string): number {
  return Math.floor(
    (getDateOrdinal(dateKey) - getDateOrdinal(SEASON_START_DATE)) / 7,
  ) + 1;
}

function formatCalendarDate(dateKey: string, withWeekday = false): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12)).toLocaleDateString(
    'en-US',
    withWeekday
      ? {weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC'}
      : {month: 'short', day: 'numeric', timeZone: 'UTC'},
  );
}

function getFixtureDate(index: number): string {
  const fallbackOffset =
    FIXTURE_DAY_OFFSETS[FIXTURE_DAY_OFFSETS.length - 1] +
    Math.max(0, index - FIXTURE_DAY_OFFSETS.length + 1) * 4;
  return addCalendarDays(
    RECRUITMENT_CUTOFF_DATE,
    FIXTURE_DAY_OFFSETS[index] ?? fallbackOffset,
  );
}

export interface MatchEvent {
  minute: number;
  type: 'GOAL' | 'OPP_GOAL' | 'CHANCE' | 'SAVE' | 'TACKLE' | 'CARD';
  description: string;
  scorer?: string;
  assister?: string;
}

export interface PlayerMatchStat {
  playerId: string;
  name: string;
  position: string;
  ovr: number;
  rating: number; // 6.0 - 10.0
  goals: number;
  assists: number;
  cleanSheet: boolean;
  isMOTM: boolean;
  growth: number; // +0, +1, +2
  newOvr: number;
}

export interface MatchResultData {
  opponent: FriendlyOpponent;
  tactic: string;
  homeGoals: number;
  awayGoals: number;
  timeline: MatchEvent[];
  playerStats: PlayerMatchStat[];
  possession: number;
  shotsHome: number;
  shotsAway: number;
  shotsOnTargetHome: number;
  shotsOnTargetAway: number;
  matchInjuries?: {playerId: string; name: string; type: string; weeks: number}[];
}

export interface DilemmaChoice {
  id: string;
  title: string;
  subtitle: string;
  coachReply: string;
  playerReaction: string;
  tone: 'authoritative' | 'diplomatic' | 'tactical';
  consequenceText: string;
  action: () => void;
}

export interface OfficeDilemma {
  id: string;
  type: 'PLAYING_TIME' | 'BROKEN_PROMISE' | 'EGO_CLASH' | 'TACTICAL';
  title: string;
  playerName: string;
  playerRole: string;
  assetKey: string;
  situation: string;
  speech: string;
  choices: DilemmaChoice[];
}

// Initial Starting XI (4-3-3 System) with Updated Ratings & Potentials
const INITIAL_STARTING_XI: PlayerData[] = [
  {id: 'p_gk', name: 'Stanley Nwabali', position: 'GK', assignedSlot: 'GK', ovr: 69, potential: 74, age: 27, jerseyNumber: 1, dualNations: 'Nigeria', club: 'Chippa United', morale: 85, caps: 15, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'p_lb', name: 'Zaidu Sanusi', position: 'LB', assignedSlot: 'LB', ovr: 70, potential: 73, age: 26, jerseyNumber: 3, dualNations: 'Nigeria', club: 'Porto', morale: 80, caps: 22, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'p_cb1', name: 'Calvin Bassey', position: 'CB', assignedSlot: 'CB1', ovr: 79, potential: 84, age: 24, jerseyNumber: 21, dualNations: 'Nigeria', allConnectedCountries: ['Nigeria', 'England'], club: 'Fulham', morale: 90, caps: 25, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'p_cb2', name: 'Emmanuel Fernandez', position: 'CB', assignedSlot: 'CB2', ovr: 76, potential: 79, age: 23, jerseyNumber: 5, dualNations: 'Nigeria', club: 'Rangers', morale: 82, caps: 4, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'p_rb', name: 'Ola Aina', position: 'RB', assignedSlot: 'RB', ovr: 81, potential: 81, age: 27, jerseyNumber: 2, dualNations: 'Nigeria', allConnectedCountries: ['Nigeria', 'England'], club: 'Nottingham Forest', morale: 88, caps: 40, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'p_cdm', name: 'Wilfred Ndidi', position: 'CDM', assignedSlot: 'CDM', ovr: 77, potential: 77, age: 27, jerseyNumber: 4, dualNations: 'Nigeria', club: 'Beşiktaş', morale: 85, caps: 58, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'p_cm1', name: 'Alex Iwobi', position: 'CM', assignedSlot: 'CM1', ovr: 80, potential: 80, age: 28, jerseyNumber: 10, dualNations: 'Nigeria', allConnectedCountries: ['Nigeria', 'England'], club: 'Fulham', morale: 89, caps: 80, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'p_cm2', name: 'Frank Onyeka', position: 'CM', assignedSlot: 'CM2', ovr: 76, potential: 77, age: 26, jerseyNumber: 8, dualNations: 'Nigeria', club: 'Coventry City', morale: 80, caps: 24, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'p_lw', name: 'Ademola Lookman', position: 'LW', assignedSlot: 'LW', ovr: 84, potential: 85, age: 26, jerseyNumber: 11, dualNations: 'Nigeria', allConnectedCountries: ['Nigeria', 'England'], club: 'Atalanta', morale: 92, caps: 26, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'p_st', name: 'Victor Osimhen', position: 'ST', assignedSlot: 'ST', ovr: 87, potential: 87, age: 25, jerseyNumber: 9, dualNations: 'Nigeria', club: 'Galatasaray', morale: 95, caps: 35, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'p_rw', name: 'Samuel Chukwueze', position: 'RW', assignedSlot: 'RW', ovr: 78, potential: 81, age: 25, jerseyNumber: 7, dualNations: 'Nigeria', club: 'AC Milan', morale: 84, caps: 38, isCapLocked: true, fitness: 100, injuryWeeks: 0},
];

// Initial Bench & Reserves (Strict 26-Man Squad: 11 Starters + 9 Bench + 6 Reserves = 26 Total)
// Includes Mandatory Backup Goalkeeper on the Bench!
const INITIAL_BENCH_PLAYERS: PlayerData[] = [
  // 9 Bench Substitutes (Active Matchday Bench - Must include at least 1 GK!)
  {id: 'sb_okoye', name: 'Maduka Okoye', position: 'GK', assignedSlot: 'BENCH', ovr: 76, potential: 81, age: 24, jerseyNumber: 26, dualNations: 'Nigeria', allConnectedCountries: ['Nigeria', 'Germany'], club: 'Udinese', morale: 85, caps: 16, isCapLocked: true, fitness: 100, injuryWeeks: 0, birthCountry: 'Nigeria'},
  {id: 'b_akor_adams', name: 'Akor Adams', position: 'ST', assignedSlot: 'BENCH', ovr: 77, potential: 79, age: 26, jerseyNumber: 29, dualNations: 'Nigeria', club: 'Venezia FC', morale: 82, caps: 3, isCapLocked: true, isRecruit: false, birthCountry: 'Nigeria', fitness: 100, injuryWeeks: 0},
  {id: 'b_fredrick', name: 'Benjamin Fredrick', position: 'CB', assignedSlot: 'BENCH', ovr: 73, potential: 84, age: 21, jerseyNumber: 27, dualNations: 'Nigeria', club: 'Brentford', morale: 80, caps: 5, isCapLocked: true, isRecruit: false, birthCountry: 'Nigeria', fitness: 100, injuryWeeks: 0},
  {id: 'b_orban', name: 'Bright Orban', position: 'ST', assignedSlot: 'BENCH', ovr: 76, potential: 82, age: 22, jerseyNumber: 28, dualNations: 'Togo / Nigeria', club: 'Hoffenheim', morale: 78, caps: 1, isCapLocked: false, isRecruit: true, birthCountry: 'Togo', fitness: 100, injuryWeeks: 0},
  {id: 'b1', name: 'Terem Moffi', position: 'ST', assignedSlot: 'BENCH', ovr: 78, potential: 81, age: 25, jerseyNumber: 19, dualNations: 'Nigeria', club: 'Nice', morale: 72, caps: 16, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'b2', name: 'Moses Simon', position: 'LW', assignedSlot: 'BENCH', ovr: 77, potential: 77, age: 28, jerseyNumber: 15, dualNations: 'Nigeria', club: 'Nantes', morale: 75, caps: 72, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'b4', name: 'Joe Aribo', position: 'CM', assignedSlot: 'BENCH', ovr: 75, potential: 77, age: 27, jerseyNumber: 18, dualNations: 'Nigeria', allConnectedCountries: ['Nigeria', 'England'], club: 'Southampton', morale: 74, caps: 34, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'b5', name: 'Raphael Onyedika', position: 'CDM', assignedSlot: 'BENCH', ovr: 78, potential: 84, age: 23, jerseyNumber: 16, dualNations: 'Nigeria', club: 'Club Brugge', morale: 82, caps: 9, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'b6', name: 'Bright Osayi-Samuel', position: 'RB', assignedSlot: 'BENCH', ovr: 77, potential: 77, age: 26, jerseyNumber: 12, dualNations: 'Nigeria', allConnectedCountries: ['Nigeria', 'England'], club: 'Fenerbahçe', morale: 79, caps: 18, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'b_arthur_okonkwo', name: 'Arthur Okonkwo', position: 'GK', assignedSlot: 'BENCH', ovr: 70, potential: 76, age: 24, jerseyNumber: 35, dualNations: 'England / Nigeria', allConnectedCountries: ['Nigeria', 'England'], club: 'Wrexham', morale: 82, caps: 3, isCapLocked: true, isRecruit: false, birthCountry: 'England', fitness: 100, injuryWeeks: 0, assetKey: 'avatar_arthur_okonkwo'},
  // 6 Tournament Reserves (Completes 26-Man Squad)
  {id: 'sb_uzoho', name: 'Francis Uzoho', position: 'GK', assignedSlot: 'RESERVE', ovr: 72, potential: 75, age: 25, jerseyNumber: 23, dualNations: 'Nigeria', club: 'Omonia', morale: 74, caps: 35, isCapLocked: true, fitness: 100, injuryWeeks: 0, birthCountry: 'Nigeria'},
  {id: 'b7', name: 'Semi Ajayi', position: 'CB', assignedSlot: 'RESERVE', ovr: 74, potential: 77, age: 30, jerseyNumber: 6, dualNations: 'Nigeria', allConnectedCountries: ['Nigeria', 'England'], club: 'West Brom', morale: 81, caps: 39, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'b8', name: 'Bruno Onyemaechi', position: 'LB', assignedSlot: 'RESERVE', ovr: 75, potential: 77, age: 25, jerseyNumber: 13, dualNations: 'Nigeria', club: 'Boavista', morale: 76, caps: 11, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'r1', name: 'Chidozie Awaziem', position: 'CB', assignedSlot: 'RESERVE', ovr: 73, potential: 75, age: 27, jerseyNumber: 20, dualNations: 'Nigeria', club: 'Cincinnati', morale: 75, caps: 32, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'r2', name: 'Alhassan Yusuf', position: 'CM', assignedSlot: 'RESERVE', ovr: 73, potential: 79, age: 23, jerseyNumber: 24, dualNations: 'Nigeria', club: 'New England', morale: 77, caps: 7, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'r3', name: 'Nathan Tella', position: 'RW', assignedSlot: 'RESERVE', ovr: 78, potential: 82, age: 25, jerseyNumber: 17, dualNations: 'England / Nigeria', allConnectedCountries: ['Nigeria', 'England'], club: 'Leverkusen', morale: 80, caps: 1, isCapLocked: false, isRecruit: true, birthCountry: 'England', fitness: 100, injuryWeeks: 0},
  {id: 'r_akpe_victory', name: 'Victory Akpe', position: 'CB', assignedSlot: 'RESERVE', ovr: 69, potential: 81, age: 20, jerseyNumber: 30, dualNations: 'Nigeria', club: 'FC Basel', morale: 76, caps: 0, isCapLocked: false, fitness: 100, injuryWeeks: 0, assetKey: 'avatar_akpe_victory'},
  {id: 'r_femi_azeez', name: 'Femi Azeez', position: 'RW', alternatePositions: ['LW'], assignedSlot: 'RESERVE', ovr: 75, potential: 80, age: 25, jerseyNumber: 25, dualNations: 'England / Nigeria', allConnectedCountries: ['Nigeria', 'England'], club: 'Brighton & Hove Albion', morale: 82, caps: 1, isCapLocked: false, isRecruit: true, birthCountry: 'England', fitness: 100, injuryWeeks: 0, assetKey: 'avatar_femi_azeez'},
];

// Standby / Unregistered Pool (Stored separately away from active 26 squad)
const INITIAL_STANDBY_PLAYERS: PlayerData[] = [
  {id: 'b3', name: 'Kelechi Iheanacho', position: 'ST', assignedSlot: 'STANDBY', ovr: 74, potential: 76, age: 27, jerseyNumber: 14, dualNations: 'Nigeria', club: 'Sevilla', morale: 68, caps: 55, isCapLocked: true, fitness: 100, injuryWeeks: 0, birthCountry: 'Nigeria'},
  {id: 'r4', name: 'Umar Sadiq', position: 'ST', assignedSlot: 'STANDBY', ovr: 75, potential: 77, age: 27, jerseyNumber: 22, dualNations: 'Nigeria', club: 'Real Sociedad', morale: 70, caps: 11, isCapLocked: true, fitness: 100, injuryWeeks: 0, birthCountry: 'Nigeria'},
  {id: 'sb_abubakar', name: 'Umar Abubakar', position: 'ST', assignedSlot: 'STANDBY', ovr: 70, potential: 80, age: 20, jerseyNumber: 30, dualNations: 'Nigeria', club: 'FC Famalicão', morale: 88, caps: 1, isCapLocked: true, fitness: 100, injuryWeeks: 0, birthCountry: 'Nigeria'},
  {id: 'sb_zadok', name: 'Zadok Yohanna', position: 'RW', assignedSlot: 'STANDBY', ovr: 70, potential: 84, age: 19, jerseyNumber: 31, dualNations: 'Nigeria', allConnectedCountries: ['Nigeria', 'England'], club: 'Brighton & Hove Albion', morale: 90, caps: 1, isCapLocked: true, fitness: 100, injuryWeeks: 0, birthCountry: 'Nigeria'},
];

// Dual-National Prospects Database:
// Generic Reusable Archetypes used as Placeholders:
// avatar_staff: Generic fair-skinned male player avatar
// avatar_emenalo: Generic biracial/black player with tapered dreadlocks
// avatar_ruffin: Generic athletic dark/biracial player avatar
// avatar_koleosho: Generic dynamic winger avatar
// avatar_ojea: Generic hispanic/olive skin avatar
// Any player can have a real PNG dropped into /images/{player_id}.png or /images/{player_name}.png!
const INITIAL_PROSPECTS: Prospect[] = [
  {
    id: 'pr_noah_atubolu',
    name: 'Noah Atubolu',
    position: 'GK',
    preferredSlot: 'GK',
    age: 23,
    ovr: 81,
    potential: 89,
    dualNations: 'Germany / Nigeria',
    rivalNation: 'Germany',
    club: 'SC Freiburg',
    assetKey: 'avatar_emenalo',
    venue: 'pitch',
    preferredJersey: 1,
    demands: 'Demands guaranteed starting #1 goalkeeper spot and clear long-term international faith over the DFB.',
    personality: 'Colossal 81 OVR Bundesliga #1 shot-stopper with electric reaction times, commanding reach, and world-class potential.',
    interest: 18, // Super Hard / Elite Tier
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'elite',
  },
  {
    id: 'pr_nwaneri',
    name: 'Ethan Nwaneri',
    position: 'RW',
    preferredSlot: 'RW',
    age: 19,
    ovr: 80,
    potential: 86,
    dualNations: 'England / Nigeria',
    rivalNation: 'England',
    club: 'Borussia Dortmund',
    assetKey: 'avatar_emenalo',
    venue: 'pitch',
    preferredJersey: 11,
    demands: 'Demands an attacking playmaker role and direct pathway into the senior starting line-up.',
    personality: 'Electric teen phenom with lethal technique and composure under pressure at Borussia Dortmund.',
    interest: 35,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_tyrique_george',
    name: 'Tyrique George',
    position: 'RW',
    preferredSlot: 'RW',
    age: 19,
    ovr: 79,
    potential: 85,
    dualNations: 'England / Nigeria',
    rivalNation: 'England',
    club: 'Everton',
    assetKey: 'avatar_ruffin',
    venue: 'dinner',
    preferredJersey: 7,
    demands: 'Demands prestigious winger role and freedom to cut inside to unleash shots.',
    personality: 'Powerful direct winger at Everton boasting thunderous strikes and relentless pressing.',
    interest: 35,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_nnamdi_collins',
    name: 'Nnamdi Collins',
    position: 'CB',
    preferredSlot: 'CB1',
    age: 22,
    ovr: 79,
    potential: 85,
    dualNations: 'Germany / Nigeria',
    rivalNation: 'Germany',
    club: 'Eintracht Frankfurt',
    assetKey: 'avatar_ruffin',
    venue: 'pitch',
    preferredJersey: 5,
    demands: 'Born Jan 10, 2004 (6 ft 2 in). Demands fast-track pathway to starting center-back role.',
    personality: 'Electrifying 6 ft 2 in Bundesliga defender renowned for recovery pace and elite tactical reading.',
    interest: 42,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_marcandalli',
    name: 'Alessandro Marcandalli',
    position: 'CB',
    preferredSlot: 'CB1',
    age: 23,
    ovr: 72,
    potential: 79,
    dualNations: 'Italy / Nigeria',
    rivalNation: 'Italy',
    club: 'Genoa',
    assetKey: 'avatar_marcandalli',
    venue: 'pitch',
    preferredJersey: 27,
    demands: 'Italian-Nigerian Serie A defender tied to Italy but eligible for Nigeria. Wants a clear defensive pathway and a personal pitch to switch allegiances.',
    personality: 'Towering 23-year-old Genoa center-back with commanding aerial presence and composed Serie A defending, awaiting his senior Nigeria breakthrough.',
    interest: 40,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_tosin_adarabioyo',
    name: 'Tosin Adarabioyo',
    position: 'CB',
    preferredSlot: 'CB2',
    age: 29,
    ovr: 78,
    potential: 81,
    dualNations: 'England / Nigeria',
    rivalNation: 'England',
    club: 'Tottenham Hotspur',
    assetKey: 'avatar_emenalo',
    venue: 'dinner',
    preferredJersey: 4,
    demands: 'Expects leadership role in central defense alongside Bassey to anchor the backline.',
    personality: 'Towering 6 ft 5 in Tottenham defender with calm Premier League distribution and aerial dominance.',
    interest: 42,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_iroegbunam',
    name: 'Tim Iroegbunam',
    position: 'CDM',
    preferredSlot: 'CDM',
    age: 23,
    ovr: 78,
    potential: 84,
    dualNations: 'England / Nigeria',
    rivalNation: 'England',
    club: 'Hull City',
    assetKey: 'avatar_emenalo',
    venue: 'pitch',
    preferredJersey: 4,
    demands: 'Wants to anchor the central midfield alongside Ndidi in a double pivot.',
    personality: 'Aggressive ball-winning midfielder at Hull City with quick transition passing.',
    interest: 40,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_samu_aghehowa',
    name: 'Samu Aghehowa',
    position: 'ST',
    preferredSlot: 'ST',
    age: 22,
    ovr: 77,
    potential: 87,
    dualNations: 'Spain / Nigeria',
    rivalNation: 'Spain',
    club: 'FC Porto',
    assetKey: 'avatar_ruffin',
    venue: 'dinner',
    preferredJersey: 9,
    demands: 'Demands guarantee of immediate starting #9 status and massive media backing over Spain.',
    personality: 'Colossal physical striker with blistering turn of pace, devastating finishing, and elite European pedigree.',
    interest: 20, // Super Hard
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'elite',
  },
  {
    id: 'pr_honest_ahanor',
    name: 'Honest Ahanor',
    position: 'CB',
    preferredSlot: 'CB2',
    age: 18,
    ovr: 77,
    potential: 87,
    dualNations: 'Italy / Nigeria',
    rivalNation: 'Italy',
    club: 'Crystal Palace',
    assetKey: 'avatar_emenalo',
    venue: 'pitch',
    preferredJersey: 5,
    demands: 'Requires a pivotal starting backline role. Heavily monitored by the FIGC for the Azzurri.',
    personality: 'Prodigious left-footed central defender at Crystal Palace with sublime ball progression and immense tactical reading.',
    interest: 20, // Super Hard
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'elite',
  },
  {
    id: 'pr_udogie',
    name: 'Destiny Udogie',
    position: 'LB',
    preferredSlot: 'LB',
    age: 22,
    ovr: 77,
    potential: 88,
    dualNations: 'Italy / Nigeria',
    rivalNation: 'Italy',
    club: 'Tottenham Hotspur',
    assetKey: 'avatar_emenalo',
    venue: 'pitch',
    preferredJersey: 3,
    demands: 'Demands an inverted attacking left-back system with full license to surge forward.',
    personality: 'Dynamic powerhouse fullback with world-class physical and defensive potential.',
    interest: 30,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_chukwuemeka',
    name: 'Carney Chukwuemeka',
    position: 'CM',
    preferredSlot: 'CM2',
    age: 21,
    ovr: 77,
    potential: 83,
    dualNations: 'England / Austria / Nigeria',
    rivalNation: 'England',
    club: 'Borussia Dortmund',
    assetKey: 'avatar_emenalo',
    venue: 'pitch',
    preferredJersey: 8,
    demands: 'TRI-NATIONAL PHENOM! Eligible for Nigeria 🇳🇬, England 🏴, and Austria 🇦🇹 (born in Eisenstadt). The Austrian ÖFB and English FA are knocking on his door with direct call-up guarantees.',
    personality: 'Silky tri-national midfield conductor at Borussia Dortmund with great balance, dribbling range, and vision. Courting intense international interest.',
    interest: 40,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_lesley_ugochukwu',
    name: 'Lesley Ugochukwu',
    position: 'CDM',
    preferredSlot: 'CDM',
    age: 22,
    ovr: 76,
    potential: 84,
    dualNations: 'France / Nigeria',
    rivalNation: 'France',
    club: 'Chelsea',
    assetKey: 'avatar_ruffin',
    venue: 'pitch',
    preferredJersey: 4,
    demands: 'Wants anchor role in midfield to establish Super Eagles engine room dominance.',
    personality: 'Dominant ball-winning midfield powerhouse at Chelsea with clean distribution and immense aerial reach.',
    interest: 38,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_michael_kayode',
    name: 'Michael Kayode',
    position: 'RB',
    preferredSlot: 'RB',
    age: 20,
    ovr: 76,
    potential: 84,
    dualNations: 'Italy / Nigeria',
    rivalNation: 'Italy',
    club: 'Brentford',
    assetKey: 'avatar_koleosho',
    venue: 'pitch',
    preferredJersey: 2,
    demands: 'Desires long-term right-back starting berth and international platform over Italy.',
    personality: 'Explosive fullback at Brentford who scored the winning goal in the European U19 championship.',
    interest: 38,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_jeff_ekhator',
    name: 'Jeff Ekhator',
    position: 'ST',
    preferredSlot: 'ST',
    age: 19,
    ovr: 76,
    potential: 83,
    dualNations: 'Italy / Nigeria',
    rivalNation: 'Italy',
    club: 'Juventus',
    assetKey: 'avatar_ruffin',
    venue: 'dinner',
    preferredJersey: 19,
    demands: 'Demands senior striker minutes and international project priority over Italian Azzurri call-ups.',
    personality: 'Electric 19-year-old Juventus forward with lethal pace, sharp instincts, and dual Italian-Nigerian heritage.',
    interest: 38,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_francis_onyeka',
    name: 'Francis Onyeka',
    position: 'CM',
    preferredSlot: 'CM1',
    age: 19,
    ovr: 75,
    potential: 83,
    dualNations: 'Germany / Nigeria',
    rivalNation: 'Germany',
    club: 'Bayer Leverkusen',
    assetKey: 'avatar_emenalo',
    venue: 'pitch',
    preferredJersey: 10,
    demands: 'Expects creative midfield playmaking license and set-piece responsibilities.',
    personality: 'Silky German-Nigerian attacking midfielder possessing rapid feet and sublime line-breaking passing.',
    interest: 40,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_george_ilenikhena',
    name: 'George Ilenikhena',
    position: 'ST',
    preferredSlot: 'ST',
    age: 19,
    ovr: 74,
    potential: 85,
    dualNations: 'France / Nigeria',
    rivalNation: 'France',
    club: 'AS Monaco',
    assetKey: 'avatar_koleosho',
    venue: 'dinner',
    preferredJersey: 9,
    demands: 'Wants direct striker mentorship and promise of competitive minutes.',
    personality: 'Dynamic young Champions League scorer with devastating penalty-box movement and power.',
    interest: 38,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_prosper_peter',
    name: 'Prosper Peter',
    position: 'ST',
    preferredSlot: 'ST',
    age: 19,
    ovr: 70,
    potential: 87,
    dualNations: 'France / Nigeria',
    rivalNation: 'France',
    club: 'Angers SCO',
    assetKey: 'avatar_ruffin',
    venue: 'dinner',
    preferredJersey: 9,
    demands: 'Demands striking backup role behind Osimhen with guaranteed second-half substitution entries.',
    personality: 'Explosive teenage forward with deadly instincts inside the 18-yard box and immense athletic potential.',
    interest: 40,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_wisdom_mike',
    name: 'Wisdom Mike',
    position: 'LW',
    preferredSlot: 'LW',
    age: 19,
    ovr: 69,
    potential: 86,
    dualNations: 'Germany / Nigeria',
    rivalNation: 'Germany',
    club: 'Club Brugge',
    assetKey: 'avatar_emenalo',
    venue: 'pitch',
    preferredJersey: 11,
    demands: 'Desires mentorship under Lookman and Osimhen plus structured developmental training.',
    personality: 'Rapid German-Nigerian winger with scintillating 1v1 flair and high developmental ceiling.',
    interest: 45,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_david_otorbi',
    name: 'David Otorbi',
    position: 'LW',
    preferredSlot: 'LW',
    age: 19,
    ovr: 68,
    potential: 81,
    dualNations: 'Spain / Nigeria',
    rivalNation: 'Spain',
    club: 'Valencia CF',
    assetKey: 'avatar_ruffin',
    venue: 'dinner',
    preferredJersey: 11,
    demands: 'Demands clear development pathway into senior matchday squad and winger minutes.',
    personality: 'Youngest debutant in Valencia history, endowed with electrifying burst speed and 1v1 dribbling.',
    interest: 45,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_callum_olusesi',
    name: 'Callum Olusesi',
    position: 'CM',
    preferredSlot: 'CM2',
    age: 19,
    ovr: 66,
    potential: 85,
    dualNations: 'England / Nigeria',
    rivalNation: 'England',
    club: 'Tottenham Hotspur',
    assetKey: 'avatar_emenalo',
    venue: 'pitch',
    preferredJersey: 8,
    demands: 'Desires long-term mentorship from Iwobi and promise of progressive international caps.',
    personality: 'Dynamic all-round central midfielder at Tottenham Hotspur with high work-rate and outstanding technical ceiling.',
    interest: 42,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_koleosho',
    name: 'Luca Koleosho',
    position: 'LW',
    preferredSlot: 'LW',
    age: 22,
    ovr: 75,
    potential: 84,
    dualNations: 'Italy / Nigeria / USA',
    rivalNation: 'Italy',
    club: 'Paris FC',
    assetKey: 'avatar_koleosho',
    venue: 'dinner',
    preferredJersey: 11,
    demands: 'TRI-NATIONAL STAR: Eligible for Italy 🇮🇹, Nigeria 🇳🇬, and USA 🇺🇸! Demands starting winger role and World Cup showcase.',
    personality: 'Explosive winger with blistering acceleration and devastating 1v1 dribbling taking on fullbacks.',
    interest: 38,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_emenalo',
    name: 'Landon Emenalo',
    position: 'LB',
    preferredSlot: 'LB',
    age: 18,
    ovr: 70,
    potential: 85,
    dualNations: 'England / USA / Nigeria',
    rivalNation: 'England',
    club: 'Celtic (on loan from Chelsea)',
    assetKey: 'avatar_emenalo',
    venue: 'pitch',
    preferredJersey: 3,
    demands: 'TRI-NATIONAL PHENOM: Eligible for England 🏴, USA 🇺🇸, and Nigeria 🇳🇬! Dynamic modern left-back pursuing regular senior international minutes.',
    personality: 'Silky left-back with exceptional overlapping pace, defensive recovery, and vision. Son of Michael Emenalo.',
    interest: 36,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_adeniran',
    name: 'Samuel Adeniran',
    position: 'ST',
    preferredSlot: 'ST',
    age: 28,
    ovr: 73,
    potential: 77,
    dualNations: 'Nigeria / USA',
    rivalNation: 'USA',
    club: 'LASK',
    assetKey: 'avatar_ruffin',
    venue: 'pitch',
    preferredJersey: 19,
    demands: 'Eligible for Nigeria 🇳🇬 and USA 🇺🇸. Age 28 physical striker with clear international pathway.',
    personality: 'Physical Austrian Bundesliga striker boasting sharp instincts in the box and relentless pressing.',
    interest: 42,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_okoduwa',
    name: 'Wesley Okoduwa',
    position: 'RB',
    preferredSlot: 'RB',
    age: 17,
    ovr: 59,
    potential: 83,
    dualNations: 'England / USA / Nigeria',
    rivalNation: 'England',
    club: 'Wolverhampton Wanderers',
    assetKey: 'avatar_ruffin',
    venue: 'pitch',
    preferredJersey: 2,
    demands: 'TRI-NATIONAL PHENOM: Eligible for England 🏴, USA 🇺🇸, and Nigeria 🇳🇬! Demands pathway to senior caps.',
    personality: 'Fastest young fullback in the Premier League system, son of former Nigeria international Emmanuel Okoduwa.',
    interest: 40,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_jeremiaha_maluze',
    name: 'Jeremiaha Maluze',
    position: 'CB',
    preferredSlot: 'CB1',
    age: 22,
    ovr: 68,
    potential: 77,
    dualNations: 'Germany / Nigeria',
    rivalNation: 'Germany',
    club: 'Eintracht Frankfurt',
    assetKey: 'avatar_maluze',
    venue: 'pitch',
    preferredJersey: 24,
    demands: 'Uncapped German-Nigerian center-back seeking a senior Nigeria call-up and a clear pathway into the defensive rotation.',
    personality: 'Composed 22-year-old Eintracht Frankfurt defender with strong positional awareness, aerial presence, and Bundesliga pedigree.',
    interest: 52,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_ayodele_thomas',
    name: 'Ayodele Thomas',
    position: 'LW',
    alternatePositions: ['RW', 'CAM'],
    preferredSlot: 'LW',
    age: 18,
    ovr: 68,
    potential: 84,
    dualNations: 'Netherlands / Nigeria / Croatia',
    rivalNation: 'Netherlands',
    club: 'NEC Nijmegen',
    assetKey: 'avatar_ayodele_thomas',
    venue: 'pitch',
    preferredJersey: 34,
    demands: 'Yet to be contacted by Nigeria. Wants a manager who will personally reach out, back his development, and unlock a world-class mentality.',
    personality: 'Electric 18-year-old Dutch-Nigerian winger (also eligible for Croatia) with huge untapped potential at NEC Nijmegen, still awaiting his breakout season.',
    interest: 34,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_noah_adedeji_sternberg',
    name: 'Noah Adedeji-Sternberg',
    position: 'LW',
    preferredSlot: 'LW',
    age: 21,
    ovr: 70,
    potential: 84,
    dualNations: 'Belgium / Nigeria / Germany',
    rivalNation: 'Belgium',
    club: 'KRC Genk',
    assetKey: 'avatar_adedeji_sternberg',
    venue: 'pitch',
    preferredJersey: 32,
    demands: 'Tied to Belgium but not cap-locked, and also eligible for Germany. Wants a manager who believes in him and offers a clear senior Nigeria pathway.',
    personality: 'Explosive 21-year-old KRC Genk winger with electric acceleration and direct 1v1 threat, still uncapped and weighing his international future.',
    interest: 38,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_tobi_oluwayemi',
    name: 'Tobi Oluwayemi',
    position: 'GK',
    preferredSlot: 'GK',
    age: 23,
    ovr: 63,
    potential: 75,
    dualNations: 'England / Nigeria',
    rivalNation: 'England',
    club: 'Motherwell',
    assetKey: 'avatar_tobi_oluwayemi',
    venue: 'pitch',
    preferredJersey: 33,
    demands: 'Tied to England but not cap-locked, still eligible for Nigeria. Needs a personal approach to switch his international allegiance.',
    personality: 'Composed 23-year-old English-Nigerian goalkeeper at Motherwell with sharp shot-stopping and growing command of his box.',
    interest: 42,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
];

// Friendly Opponents Pool (Morocco, Congo, England, Spain, Italy, France, Germany, USA)
// Note: Senegal removed per technical mandate.
const FRIENDLY_OPPONENTS: FriendlyOpponent[] = [
  {
    id: 'morocco',
    name: 'Morocco',
    flag: 'Morocco',
    baseOvr: 83,
    style: 'High Press & Technical Control',
    keyStars: 'Hakimi, Brahim Díaz, Bounou',
    difficulty: 'Medium',
    description: 'Disciplined North African powerhouse renowned for resolute defense and fast technical wide overloads.',
    eligibleProspectIds: [],
  },
  {
    id: 'congo',
    name: 'Congo DR',
    flag: 'Congo DR',
    baseOvr: 76,
    style: 'Spirited Underdog & Agile Attackers',
    keyStars: 'Yoane Wissa, Chancel Mbemba, Bakambu',
    difficulty: 'Normal',
    description: 'High-octane energetic team known for aggressive tackling, relentless pressing, and direct penalty-box raids.',
    eligibleProspectIds: [],
  },
  {
    id: 'england',
    name: 'England',
    flag: 'England',
    baseOvr: 88,
    style: 'Disciplined Elite Technical Squad',
    keyStars: 'Jude Bellingham, Harry Kane, Bukayo Saka',
    difficulty: 'Legendary',
    description: 'Tactically structured heavyweight with world-class midfield control. Fields unrecruited Anglo-Nigerian stars!',
    eligibleProspectIds: [
      'pr_nwaneri',
      'pr_chukwuemeka',
      'pr_tyrique_george',
      'pr_iroegbunam',
      'pr_callum_olusesi',
      'pr_tosin_adarabioyo',
      'pr_tobi_oluwayemi',
    ],
  },
  {
    id: 'spain',
    name: 'Spain',
    flag: 'Spain',
    baseOvr: 87,
    style: 'Tiki-Taka & High-Octane Wingers',
    keyStars: 'Lamine Yamal, Rodri, Nico Williams',
    difficulty: 'Legendary',
    description: 'European champions with suffocating ball circulation. Samu Aghehowa & David Otorbi suit up if unrecruited!',
    eligibleProspectIds: ['pr_samu_aghehowa', 'pr_david_otorbi'],
  },
  {
    id: 'italy',
    name: 'Italy',
    flag: 'Italy',
    baseOvr: 86,
    style: 'Catenaccio & Quick Wing Transitions',
    keyStars: 'Nicolò Barella, Alessandro Bastoni, Federico Chiesa',
    difficulty: 'Hard',
    description: 'Four-time world champions with iron-clad defense. Udogie, Kayode, Ahanor, Ekhator & Marcandalli bolster their lineup if not signed!',
    eligibleProspectIds: ['pr_udogie', 'pr_michael_kayode', 'pr_honest_ahanor', 'pr_jeff_ekhator', 'pr_marcandalli'],
  },
  {
    id: 'france',
    name: 'France',
    flag: 'France',
    baseOvr: 88,
    style: 'Electrifying Pace & Physical Firepower',
    keyStars: 'Kylian Mbappé, Aurélien Tchouaméni, Saliba',
    difficulty: 'Legendary',
    description: 'Lethal world-class transitions and raw physical power. Fields Peter, Ugochukwu & Ilenikhena against Nigeria!',
    eligibleProspectIds: ['pr_prosper_peter', 'pr_lesley_ugochukwu', 'pr_george_ilenikhena'],
  },
  {
    id: 'germany',
    name: 'Germany',
    flag: 'Germany',
    baseOvr: 86,
    style: 'Gegenpressing & Vertical Precision',
    keyStars: 'Noah Atubolu (GK), Jamal Musiala, Florian Wirtz, Antonio Rüdiger',
    difficulty: 'Hard',
    description: 'Relentless gegenpress and vertical precision. Fields elite keeper Noah Atubolu in goal, Wisdom Mike, Francis Onyeka, Nnamdi Collins, Jeremiaha Maluze & Noah Adedeji-Sternberg!',
    eligibleProspectIds: ['pr_noah_atubolu', 'pr_wisdom_mike', 'pr_francis_onyeka', 'pr_nnamdi_collins', 'pr_jeremiaha_maluze', 'pr_noah_adedeji_sternberg'],
  },
  {
    id: 'usa',
    name: 'United States',
    flag: 'USA',
    baseOvr: 81,
    style: 'Olympic High-Intensity Press',
    keyStars: 'Christian Pulisic, Cavan Sullivan, Weston McKennie',
    difficulty: 'Medium',
    description: 'Olympic U-23 squad with explosive young stars and dynamic transitions. Fields Koleosho, Emenalo & Okoduwa if unrecruited!',
    eligibleProspectIds: ['pr_koleosho', 'pr_emenalo', 'pr_okoduwa'],
  },
];

// =========================================================================
// USA CAMPAIGN (OLYMPIC U-23 TEAM) DATABASE & CONSTANTS
// Rule: Max 3 Overage Players (Age > 23) in 26-man tournament roster!
// =========================================================================
const INITIAL_STARTING_XI_USA: PlayerData[] = [
  {id: 'us_gk', name: 'Matt Turner', position: 'GK', assignedSlot: 'GK', ovr: 76, potential: 76, age: 31, isOverage: true, jerseyNumber: 1, dualNations: 'USA', club: 'Crystal Palace', morale: 88, caps: 45, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'usb_miller', name: 'Peyton Miller', position: 'LB', assignedSlot: 'LB', ovr: 72, potential: 84, age: 17, jerseyNumber: 12, dualNations: 'USA', club: 'New England Revolution', morale: 86, caps: 2, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'us_cb1', name: 'Neil Pierre', position: 'CB', assignedSlot: 'CB1', ovr: 70, potential: 83, age: 17, jerseyNumber: 4, dualNations: 'USA', club: 'Philadelphia Union', morale: 92, caps: 3, isCapLocked: true, isRecruit: false, fitness: 100, injuryWeeks: 0, assetKey: 'avatar_niel_pierre'},
  {id: 'us_cb2', name: 'Josh Wynder', position: 'CB', assignedSlot: 'CB2', ovr: 71, potential: 80, age: 19, jerseyNumber: 5, dualNations: 'USA', club: 'New England Revolution', morale: 85, caps: 3, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'us_rb', name: 'Frankie Westfield', position: 'RB', assignedSlot: 'RB', ovr: 68, potential: 80, age: 19, jerseyNumber: 2, dualNations: 'USA', club: 'Philadelphia Union', morale: 84, caps: 2, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'us_cdm', name: 'Benjamin Cremaschi', position: 'CDM', assignedSlot: 'CDM', ovr: 71, potential: 81, age: 19, jerseyNumber: 6, dualNations: 'Argentina / USA', club: 'Parma', morale: 88, caps: 4, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'us_cm1', name: 'Weston McKennie', position: 'CM', assignedSlot: 'CM1', ovr: 82, potential: 82, age: 27, isOverage: true, jerseyNumber: 8, dualNations: 'USA', club: 'Juventus', morale: 92, caps: 56, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'us_cm2', name: 'Rokas Pukstas', position: 'CM', assignedSlot: 'CM2', ovr: 74, potential: 82, age: 21, jerseyNumber: 16, dualNations: 'Lithuania / USA', club: 'Hajduk Split', morale: 88, caps: 4, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'us_lw', name: 'Christian Pulisic', position: 'LW', assignedSlot: 'LW', ovr: 83, potential: 85, age: 27, isOverage: true, jerseyNumber: 10, dualNations: 'Croatia / USA', club: 'AC Milan', morale: 95, caps: 73, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'us_st', name: 'Justin Ellis', position: 'ST', assignedSlot: 'ST', ovr: 69, potential: 83, age: 18, jerseyNumber: 9, dualNations: 'USA', club: 'Orlando City', morale: 86, caps: 3, isCapLocked: true, isRecruit: false, fitness: 100, injuryWeeks: 0},
  {id: 'us_rw', name: 'Cavan Sullivan', position: 'RW', assignedSlot: 'RW', ovr: 70, potential: 88, age: 16, jerseyNumber: 7, dualNations: 'Germany / USA', club: 'Philadelphia Union', morale: 94, caps: 3, isCapLocked: true, fitness: 100, injuryWeeks: 0},
];

const INITIAL_BENCH_PLAYERS_USA: PlayerData[] = [
  // 9 Bench Substitutes (Contains Mandatory Backup GK Chris Brady at Chicago Fire - all U-23)
  {id: 'usb_brady', name: 'Chris Brady', position: 'GK', assignedSlot: 'BENCH', ovr: 69, potential: 76, age: 20, jerseyNumber: 25, dualNations: 'USA', club: 'Chicago Fire', morale: 85, caps: 2, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'usb_albert', name: 'Mathis Albert', position: 'LW', assignedSlot: 'BENCH', ovr: 68, potential: 88, age: 16, jerseyNumber: 21, dualNations: 'USA', club: 'Borussia Dortmund', morale: 84, caps: 3, isCapLocked: true, isRecruit: false, fitness: 100, injuryWeeks: 0},
  {id: 'usb_campbell', name: 'Cole Campbell', position: 'RW', assignedSlot: 'BENCH', ovr: 72, potential: 82, age: 19, jerseyNumber: 17, dualNations: 'Iceland / USA', club: 'SV Elversberg', morale: 86, caps: 3, isCapLocked: true, isRecruit: false, fitness: 100, injuryWeeks: 0},
  {id: 'usb_hall', name: 'Julian Hall', position: 'ST', assignedSlot: 'BENCH', ovr: 67, potential: 84, age: 17, jerseyNumber: 11, dualNations: 'USA', club: 'New York Red Bulls', morale: 84, caps: 2, isCapLocked: false, isRecruit: false, fitness: 100, injuryWeeks: 0},
  {id: 'usb_gozo', name: 'Zavier Gozo', position: 'RW', assignedSlot: 'BENCH', ovr: 70, potential: 82, age: 18, jerseyNumber: 13, dualNations: 'USA', club: 'Crystal Palace', morale: 82, caps: 2, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'us_lb', name: 'Caleb Wiley', position: 'LB', assignedSlot: 'BENCH', ovr: 69, potential: 77, age: 20, jerseyNumber: 3, dualNations: 'USA', club: 'Preston North End', morale: 84, caps: 5, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'usb_mehmeti', name: 'Adri Mehmeti', position: 'CM', assignedSlot: 'BENCH', ovr: 67, potential: 86, age: 16, jerseyNumber: 23, dualNations: 'USA', club: 'New York Red Bulls', morale: 82, caps: 1, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'usb_harbor_miller', name: 'Harbor Miller', position: 'RB', assignedSlot: 'BENCH', ovr: 70, potential: 79, age: 19, jerseyNumber: 28, dualNations: 'USA', club: 'LA Galaxy', morale: 86, caps: 2, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'usb_hawkins', name: 'Stuart Hawkins', position: 'CB', assignedSlot: 'BENCH', ovr: 67, potential: 80, age: 19, jerseyNumber: 30, dualNations: 'USA', club: 'Seattle Sounders', morale: 85, caps: 2, isCapLocked: true, fitness: 100, injuryWeeks: 0},

  // 6 Tournament Reserves (Completes 26-Man Squad - all U-23)
  {id: 'usb_kochen', name: 'Diego Kochen', position: 'GK', assignedSlot: 'RESERVE', ovr: 69, potential: 87, age: 18, jerseyNumber: 24, dualNations: 'USA / Spain / Peru', club: 'Lyngby (on loan from Barcelona)', morale: 85, caps: 2, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'usb_pepi', name: 'Ricardo Pepi', position: 'ST', assignedSlot: 'RESERVE', ovr: 77, potential: 82, age: 21, jerseyNumber: 19, dualNations: 'Mexico / USA', club: 'PSV Eindhoven', morale: 84, caps: 30, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'usb_balogun', name: 'Folarin Balogun', position: 'ST', assignedSlot: 'RESERVE', ovr: 80, potential: 84, age: 23, jerseyNumber: 18, dualNations: 'England / Nigeria / USA', club: 'AS Monaco', morale: 85, caps: 17, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'usb_bombino', name: 'Luca Bombino', position: 'LB', assignedSlot: 'RESERVE', ovr: 69, potential: 78, age: 19, jerseyNumber: 35, dualNations: 'USA / Italy', club: 'Stoke City', morale: 78, caps: 0, isCapLocked: false, isRecruit: true, birthCountry: 'Italy', fitness: 100, injuryWeeks: 0},
  {id: 'usb_sanchez', name: 'Cooper Sanchez', position: 'CM', assignedSlot: 'RESERVE', ovr: 64, potential: 81, age: 17, jerseyNumber: 31, dualNations: 'USA / Mexico', club: 'Atlanta United', morale: 75, caps: 0, isCapLocked: false, isRecruit: true, birthCountry: 'Mexico', fitness: 100, injuryWeeks: 0, assetKey: 'avatar_sanchez'},
  {id: 'usb_torres', name: 'Ervin Torres', position: 'CM', assignedSlot: 'RESERVE', ovr: 63, potential: 80, age: 17, jerseyNumber: 32, dualNations: 'USA / Mexico', club: 'Austin FC', morale: 75, caps: 0, isCapLocked: false, isRecruit: true, birthCountry: 'Mexico', fitness: 100, injuryWeeks: 0},
];

const INITIAL_STANDBY_PLAYERS_USA: PlayerData[] = [
  // Standby Cut-List: Contains already recruited Giorgio De Marzi (0 caps, Italy flight risk), overage stars and standby depth (Total Active = exactly 3 overage: Pulisic, McKennie, Turner)
  {id: 'ussb_demarzi', name: 'Giorgio De Marzi', position: 'GK', assignedSlot: 'STANDBY', ovr: 59, potential: 82, age: 19, jerseyNumber: 38, dualNations: 'USA / Italy', club: 'AS Roma', morale: 80, caps: 0, isCapLocked: false, isRecruit: true, birthCountry: 'Italy', fitness: 100, injuryWeeks: 0, assetKey: 'avatar_demarzi'},
  {id: 'ussb_cardoso', name: 'Johnny Cardoso', position: 'CDM', assignedSlot: 'STANDBY', ovr: 81, potential: 84, age: 24, isOverage: true, jerseyNumber: 26, dualNations: 'USA', club: 'Real Betis', morale: 80, caps: 18, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'ussb_tolkin', name: 'John Tolkin', position: 'LB', assignedSlot: 'STANDBY', ovr: 75, potential: 77, age: 24, isOverage: true, jerseyNumber: 14, dualNations: 'USA', club: 'New York Red Bulls', morale: 80, caps: 7, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'ussb_luna', name: 'Diego Luna', position: 'CM', assignedSlot: 'STANDBY', ovr: 75, potential: 79, age: 24, isOverage: true, jerseyNumber: 20, dualNations: 'USA', club: 'Real Salt Lake', morale: 80, caps: 5, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'ussb_busio', name: 'Gianluca Busio', position: 'CM', assignedSlot: 'STANDBY', ovr: 75, potential: 80, age: 24, isOverage: true, jerseyNumber: 22, dualNations: 'Italy / USA', club: 'Venezia', morale: 80, caps: 13, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'ussb_mcglynn', name: 'Jack McGlynn', position: 'CM', assignedSlot: 'STANDBY', ovr: 72, potential: 80, age: 24, isOverage: true, jerseyNumber: 15, dualNations: 'USA', club: 'Stoke City', morale: 78, caps: 3, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'ussb_morris', name: 'Aidan Morris', position: 'CM', assignedSlot: 'STANDBY', ovr: 76, potential: 82, age: 24, isOverage: true, jerseyNumber: 27, dualNations: 'USA', club: 'Middlesbrough', morale: 80, caps: 7, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'ussb_aaronson', name: 'Paxten Aaronson', position: 'CM', assignedSlot: 'STANDBY', ovr: 73, potential: 81, age: 24, isOverage: true, jerseyNumber: 36, dualNations: 'USA', club: 'Colorado Rapids', morale: 78, caps: 2, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'ussb_arobinson', name: 'Antonee Robinson', position: 'LB', assignedSlot: 'STANDBY', ovr: 82, potential: 82, age: 27, isOverage: true, jerseyNumber: 33, dualNations: 'England / USA', club: 'Fulham', morale: 82, caps: 48, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'ussb_adams', name: 'Tyler Adams', position: 'CDM', assignedSlot: 'STANDBY', ovr: 80, potential: 81, age: 25, isOverage: true, jerseyNumber: 44, dualNations: 'USA', club: 'Bournemouth', morale: 80, caps: 42, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'ussb_dest', name: 'Sergiño Dest', position: 'RB', assignedSlot: 'STANDBY', ovr: 79, potential: 80, age: 24, isOverage: true, jerseyNumber: 37, dualNations: 'Netherlands / USA', club: 'PSV Eindhoven', morale: 80, caps: 33, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'ussb_richards', name: 'Chris Richards', position: 'CB', assignedSlot: 'STANDBY', ovr: 78, potential: 82, age: 24, isOverage: true, jerseyNumber: 29, dualNations: 'USA', club: 'Crystal Palace', morale: 80, caps: 23, isCapLocked: true, fitness: 100, injuryWeeks: 0},
  {id: 'ussb_akinmboni', name: 'Matai Akinmboni', position: 'CB', assignedSlot: 'STANDBY', ovr: 59, potential: 80, age: 18, jerseyNumber: 34, dualNations: 'USA / Nigeria', club: 'Dundee United (on loan from Bournemouth)', morale: 65, caps: 0, isCapLocked: false, isRecruit: true, birthCountry: 'Nigeria', fitness: 100, injuryWeeks: 0},
];

// USA Dual-National Prospects Database
// Generic Reusable Archetypes used as Placeholders:
// avatar_staff: Generic fair-skinned male player avatar (Nozawa, Staff, Bentt, West, Skovsgaard)
// avatar_emenalo: Generic biracial/black player with tapered dreadlocks (Culbreath, Emenalo, McFarlane, Fields, Dills)
// avatar_ruffin: Generic athletic dark/biracial player avatar (Adeniran, Chase, Ruffin, Okoduwa)
// avatar_koleosho: Generic dynamic winger avatar (Koleosho)
// avatar_ojea: Generic hispanic / olive skin avatar (Blesa, Ojea)
// Place any PNG in /images/{player_id}.png or /images/{player_name}.png for effortless real portrait drop-in!
const INITIAL_PROSPECTS_USA: Prospect[] = [
  {
    id: 'pr_us_nozawa',
    name: 'Brandon Nozawa',
    position: 'GK',
    preferredSlot: 'GK',
    age: 20,
    ovr: 75,
    potential: 84,
    dualNations: 'USA / Japan',
    rivalNation: 'Japan',
    club: 'Royal Antwerp',
    assetKey: 'avatar_staff',
    venue: 'pitch',
    preferredJersey: 1,
    demands: 'Eligible for USA 🇺🇸 and Japan 🇯🇵 (NOT Belgium). Demands undisputed starting #1 GK spot. Heavily pursued by Japan Samurai Blue. Highly difficult to convince!',
    personality: 'Colossal 75 OVR goalkeeper commanding the box in Belgium with rapid reflexes and distribution. High resistance to switching away from Japan!',
    interest: 16,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'elite',
  },
  {
    id: 'pr_us_demarzi',
    name: 'Giorgio De Marzi',
    position: 'GK',
    preferredSlot: 'GK',
    age: 19,
    ovr: 59,
    potential: 82,
    dualNations: 'USA / Italy',
    rivalNation: 'Italy',
    club: 'AS Roma',
    assetKey: 'avatar_demarzi',
    venue: 'pitch',
    preferredJersey: 1,
    demands: 'Already recruited to USA Olympic squad on Standby! 0 caps played — not locked yet. Retains active country-switch defection eligibility to Italy 🇮🇹 until capped in friendlies!',
    personality: 'Agile 19-year-old AS Roma goalkeeper with lightning reflexes and dual Italian-American heritage. Unlocked defection eligibility to Italy until capped.',
    interest: 85,
    status: 'SIGNED',
    stalledWeeks: 0,
    scouted: true,
    tier: 'standard',
  },
  {
    id: 'pr_us_prescott',
    name: 'Leonard Prescott',
    position: 'GK',
    preferredSlot: 'GK',
    age: 16,
    ovr: 62,
    potential: 88,
    dualNations: 'USA / Germany',
    rivalNation: 'Germany',
    club: 'Bayern Munich',
    assetKey: 'avatar_prescott',
    venue: 'pitch',
    preferredJersey: 1,
    demands: 'VERY HARD ELITE TARGET: 16-year-old phenom goalkeeper at Bayern Munich intensely monitored by the German DFB! Demands exceptional technical project, starting goalkeeper status, or club teammate leverage.',
    personality: 'Sensational 16-year-old Bayern Munich goalkeeper possessing world-class reflexes, commanding aerial reach, and generational upside. Very, very hard to recruit!',
    interest: 14,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'elite',
  },
  {
    id: 'pr_us_koleosho',
    name: 'Luca Koleosho',
    position: 'LW',
    preferredSlot: 'LW',
    age: 22,
    ovr: 75,
    potential: 84,
    dualNations: 'Italy / Nigeria / USA',
    rivalNation: 'Italy',
    club: 'Paris FC',
    assetKey: 'avatar_koleosho',
    venue: 'dinner',
    preferredJersey: 11,
    demands: 'TRI-NATIONAL PHENOM: Eligible for Italy 🇮🇹, Nigeria 🇳🇬, and USA 🇺🇸! Closely integrated with Italian junior squads. Demands undisputed starting winger status.',
    personality: 'Explosive winger with blistering acceleration and premier 1v1 dribbling. Extremely difficult target with immense European interest!',
    interest: 18,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'elite',
  },
  {
    id: 'pr_us_blesa',
    name: 'Jalen Blesa',
    position: 'ST',
    preferredSlot: 'ST',
    age: 25,
    ovr: 73,
    potential: 77,
    dualNations: 'Spain / USA',
    rivalNation: 'Spain',
    club: 'Rio Ave',
    assetKey: 'avatar_lightskin_short',
    venue: 'pitch',
    preferredJersey: 9,
    demands: 'Eligible for Spain 🇪🇸 & USA 🇺🇸. Age 25 (overage player). Demands starting striker competition and clear Olympic role.',
    personality: 'Dynamic center-forward playing in Portugal Primeira Liga with lethal finishing, physical box presence, and smart positioning.',
    interest: 40,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_us_adeniran',
    name: 'Samuel Adeniran',
    position: 'ST',
    preferredSlot: 'ST',
    age: 28,
    ovr: 73,
    potential: 77,
    dualNations: 'Nigeria / USA',
    rivalNation: 'Nigeria',
    club: 'LASK',
    assetKey: 'avatar_ruffin',
    venue: 'pitch',
    preferredJersey: 19,
    demands: 'Eligible for Nigeria 🇳🇬 & USA 🇺🇸. Age 28 (overage player). Wants senior Olympic striking minutes and clear international pathway.',
    personality: 'Powerful striker at LASK in the Austrian Bundesliga with imposing hold-up play, speed, and clinical box finishing.',
    interest: 40,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_us_culbreath',
    name: 'Montrell Culbreath',
    position: 'RW',
    preferredSlot: 'RW',
    age: 19,
    ovr: 72,
    potential: 84,
    dualNations: 'USA / Germany',
    rivalNation: 'Germany',
    club: 'Bayer Leverkusen',
    assetKey: 'avatar_emenalo',
    venue: 'pitch',
    preferredJersey: 8,
    demands: 'Demands developmental attacking right winger role and Olympic assurances over DFB junior squads.',
    personality: 'Dynamic Bundesliga wonderkid winger possessing rapid transition dribbling, direct crossing, and German-American flair.',
    interest: 38,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_us_emenalo',
    name: 'Landon Emenalo',
    position: 'LB',
    preferredSlot: 'LB',
    age: 18,
    ovr: 70,
    potential: 85,
    dualNations: 'USA / England / Nigeria',
    rivalNation: 'England',
    club: 'Celtic (on loan from Chelsea)',
    assetKey: 'avatar_emenalo',
    venue: 'pitch',
    preferredJersey: 3,
    demands: 'TRI-NATIONAL PHENOM: Eligible for USA 🇺🇸, England 🏴, and Nigeria 🇳🇬! Celtic star on loan from Chelsea. Demands starting Olympic left-back competition.',
    personality: 'Dynamic modern left-back with exceptional overlapping pace, defensive agility, and tactical intelligence. Son of Michael Emenalo.',
    interest: 35,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_us_chase',
    name: 'Anrie Chase',
    position: 'CB',
    preferredSlot: 'CB1',
    age: 22,
    ovr: 69,
    potential: 78,
    dualNations: 'USA / Japan',
    rivalNation: 'Japan',
    club: 'VfB Stuttgart',
    assetKey: 'avatar_ruffin',
    venue: 'pitch',
    preferredJersey: 4,
    demands: 'Demands starting Olympic center-back berth and long-term project faith over Japan JFA senior call-up.',
    personality: 'Towering 6 ft 2 in Bundesliga defender with commanding aerial reach and physical dominance.',
    interest: 42,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_us_ojea',
    name: 'Noa Ojea',
    position: 'LW',
    preferredSlot: 'LW',
    age: 18,
    ovr: 62,
    potential: 87,
    dualNations: 'USA / Belgium / Spain',
    rivalNation: 'Spain',
    club: 'RSC Anderlecht',
    assetKey: 'avatar_noa_ojea',
    venue: 'dinner',
    preferredJersey: 11,
    demands: 'ELITE TARGET: Eligible for USA 🇺🇸, Belgium 🇧🇪, and Spain 🇪🇸! Royal Spanish FA and Belgian FA in constant pursuit. Requires airtight tactical blueprint and medal ambition.',
    personality: 'Sensational 18-year-old winger tearing up flanks with breathtaking 1v1 flair, pace, and elite European ceiling. High difficulty recruit!',
    interest: 18,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'elite',
  },
  {
    id: 'pr_us_staff',
    name: 'Alexander Staff',
    position: 'ST',
    preferredSlot: 'ST',
    age: 18,
    ovr: 64,
    potential: 82,
    dualNations: 'USA / Germany',
    rivalNation: 'Germany',
    club: 'Eintracht Frankfurt',
    assetKey: 'avatar_staff',
    venue: 'dinner',
    preferredJersey: 9,
    demands: 'Desires striking backup role with guaranteed Olympic tournament substitution entries.',
    personality: 'Lethal 18-year-old German-American attacking prospect with clinical finishing, versatility across the front line, and physical hold-up play.',
    interest: 44,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_us_ruffin',
    name: 'Paxon Ruffin',
    position: 'RW',
    preferredSlot: 'RW',
    age: 16,
    ovr: 64,
    potential: 85,
    dualNations: 'USA / Mexico',
    rivalNation: 'Mexico',
    club: 'CF Monterrey',
    assetKey: 'avatar_paxon_ruffin',
    venue: 'dinner',
    preferredJersey: 7,
    demands: 'ELITE TARGET: 16-year-old phenom starring for CF Monterrey in Liga MX! Heavily pursued by Mexico FMF with senior promises. Demands major offensive role.',
    personality: 'Rapid 16-year-old Monterrey winger endowed with electrifying 1v1 flair, agility, and world-class potential.',
    interest: 20,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'elite',
  },
  {
    id: 'pr_us_mcfarlane',
    name: 'Christian McFarlane',
    position: 'LB',
    preferredSlot: 'LB',
    age: 19,
    ovr: 63,
    potential: 83,
    dualNations: 'USA / England',
    rivalNation: 'England',
    club: 'Leicester City (on loan from Manchester City)',
    assetKey: 'avatar_emenalo',
    venue: 'pitch',
    preferredJersey: 3,
    demands: 'Pursued by England FA. On loan from Manchester City at Leicester City. Demands Olympic left-back competition and offensive license.',
    personality: 'High-speed, powerful 19-year-old modern fullback bound for Premier League stardom.',
    interest: 41,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_us_bentt',
    name: 'Lukka Bentt',
    position: 'CM',
    preferredSlot: 'CM2',
    age: 19,
    ovr: 62,
    potential: 79,
    dualNations: 'Belgium / USA',
    rivalNation: 'Belgium',
    club: 'Brentford',
    assetKey: 'avatar_bentt',
    venue: 'pitch',
    preferredJersey: 16,
    demands: 'Eligible for Belgium & USA. Plays for Brentford. Needs convincing and a clear development pathway.',
    personality: 'Clever central midfielder with smooth composure under pressure, distribution, and Premier League pedigree.',
    interest: 34,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_us_west',
    name: 'Liam West',
    position: 'RW',
    preferredSlot: 'RW',
    age: 18,
    ovr: 61,
    potential: 78,
    dualNations: 'USA / Norway',
    rivalNation: 'Norway',
    club: 'FC Copenhagen',
    assetKey: 'avatar_lightskin_short',
    venue: 'pitch',
    preferredJersey: 17,
    demands: 'Scandinavian-American right winger at FC Copenhagen. Wants Olympic exposure and senior international pathway over Norway.',
    personality: 'Electric Scandinavian-American right winger endowed with blazing acceleration, pinpoint crossing, and creative 1v1 dribbling.',
    interest: 46,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_us_skovsgaard',
    name: 'Isaiah Skovsgaard',
    position: 'ST',
    preferredSlot: 'ST',
    age: 15,
    ovr: 60,
    potential: 87,
    dualNations: 'USA / Norway',
    rivalNation: 'Norway',
    club: 'KFUM-Kameratene Oslo',
    assetKey: 'avatar_skovsgaard',
    venue: 'dinner',
    preferredJersey: 9,
    demands: 'ELITE TARGET: 15-year-old phenom at KFUM-Kameratene Oslo chased by Norway NFF. Demands long-term senior commitment and protected development.',
    personality: 'Phenomenal teenage scoring sensation with clinical finishing instincts and world-class developmental upside.',
    interest: 20,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'elite',
  },
  {
    id: 'pr_us_okoduwa',
    name: 'Wesley Okoduwa',
    position: 'RB',
    preferredSlot: 'RB',
    age: 17,
    ovr: 59,
    potential: 83,
    dualNations: 'USA / England / Nigeria',
    rivalNation: 'England',
    club: 'Wolverhampton Wanderers',
    assetKey: 'avatar_ruffin',
    venue: 'pitch',
    preferredJersey: 2,
    demands: 'TRI-NATIONAL PHENOM: Eligible for USA 🇺🇸, England 🏴, and Nigeria 🇳🇬! Demands pathway to senior Olympic minutes.',
    personality: 'Electric Premier League debutant fullback endowed with top-tier recovery speed and dynamic overlapping.',
    interest: 40,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_us_fields',
    name: 'Jykese Fields',
    position: 'ST',
    preferredSlot: 'ST',
    age: 19,
    ovr: 58,
    potential: 80,
    dualNations: 'USA / Germany',
    rivalNation: 'Germany',
    club: 'TSG Hoffenheim',
    assetKey: 'avatar_emenalo',
    venue: 'pitch',
    preferredJersey: 18,
    demands: 'Position: ST. Desires central striker minutes and early Olympic international caps.',
    personality: 'Clinical 19-year-old German-American center-forward with sharp penalty-box instincts and physical pressing.',
    interest: 46,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
  {
    id: 'pr_us_dills',
    name: 'Marvin Dills',
    position: 'RW',
    preferredSlot: 'RW',
    age: 19,
    ovr: 57,
    potential: 80,
    dualNations: 'USA / Germany',
    rivalNation: 'Germany',
    club: 'Eintracht Frankfurt',
    assetKey: 'avatar_marvin_dills',
    venue: 'pitch',
    preferredJersey: 21,
    demands: 'Position: RW. Wants attacking right-winger pathway in the Olympic tournament cycle.',
    personality: 'Speedy 19-year-old German-American right-winger developing in the Bundesliga academy system.',
    interest: 46,
    status: 'AVAILABLE',
    stalledWeeks: 0,
    scouted: false,
    tier: 'standard',
  },
];

const FRIENDLY_OPPONENTS_USA: FriendlyOpponent[] = [
  {
    id: 'mexico',
    name: 'Mexico (Olympic U-23)',
    flag: 'Mexico',
    baseOvr: 69.5,
    style: 'High-Intensity Press & Fierce Rivalry',
    keyStars: 'Mateo Chávez, Fidel Ambríz, Bryan González',
    difficulty: 'Normal',
    description: 'Concacaf arch-rivals! Electric El Tri Olympic squad with ferocious physical pressing. Pursuing Paxon Ruffin!',
    eligibleProspectIds: ['pr_us_ruffin'],
  },
  {
    id: 'japan',
    name: 'Japan (Olympic U-23)',
    flag: 'Japan',
    baseOvr: 68.0,
    style: 'Rapid Technical Passing & High Energy',
    keyStars: 'Joel Chima Fujita, Mao Hosoya, Yu Hirakawa',
    difficulty: 'Normal',
    description: 'Samurai Blue Olympic squad fielding high technical speed and discipline. Brandon Nozawa & Anrie Chase feature for Japan if not recruited!',
    eligibleProspectIds: ['pr_us_nozawa', 'pr_us_chase'],
  },
  {
    id: 'nigeria',
    name: 'Nigeria (Olympic U-23)',
    flag: 'Nigeria',
    baseOvr: 69.0,
    style: 'Afro-Beat Explosive Attack',
    keyStars: 'Benjamin Fredrick, Akor Adams, Bright Orban',
    difficulty: 'Normal',
    description: 'African powerhouse with blistering transitions and physical dominance. Pursuing Koleosho, Emenalo, Adeniran & Okoduwa!',
    eligibleProspectIds: ['pr_us_koleosho', 'pr_us_emenalo', 'pr_us_okoduwa', 'pr_us_adeniran'],
  },
  {
    id: 'norway',
    name: 'Norway (Olympic U-23)',
    flag: 'Norway',
    baseOvr: 67.5,
    style: 'Scandinavian Direct Attack & Counter-Press',
    keyStars: 'Sverre Nypan, Antonio Nusa, Oscar Bobb',
    difficulty: 'Normal',
    description: 'Scandinavian talent pool sharing dual-nationals with the USA! Fields Isaiah Skovsgaard and Liam West if unrecruited!',
    eligibleProspectIds: ['pr_us_skovsgaard', 'pr_us_west'],
  },
  {
    id: 'italy',
    name: 'Italy (Olympic U-23)',
    flag: 'Italy',
    baseOvr: 71.0,
    style: 'Catenaccio & Tactical Balance',
    keyStars: 'Cesare Casadei, Cher Ndour, Sebastiano Esposito',
    difficulty: 'Medium',
    description: 'Azzurri defensive discipline and rapid breaks. Luca Koleosho, Giorgio De Marzi and Luca Bombino are heavily pursued by Italy if uncapped!',
    eligibleProspectIds: ['pr_us_koleosho', 'pr_us_demarzi'],
  },
  {
    id: 'germany',
    name: 'Germany (Olympic U-23)',
    flag: 'Germany',
    baseOvr: 73.0,
    style: 'Gegenpressing & Vertical Precision',
    keyStars: 'Brajan Gruda, Paul Wanner, Rocco Reitz',
    difficulty: 'Medium',
    description: 'Tactical titan with unrelenting gegenpressing. Features Prescott, Culbreath, Staff, Fields & Dills if unsigned!',
    eligibleProspectIds: ['pr_us_prescott', 'pr_us_culbreath', 'pr_us_staff', 'pr_us_fields', 'pr_us_dills'],
  },
  {
    id: 'spain',
    name: 'Spain (Olympic U-23)',
    flag: 'Spain',
    baseOvr: 74.0,
    style: 'Tiki-Taka & High-Octane Wingers',
    keyStars: 'Fermín López, Samu Omorodion, Pablo Barrios',
    difficulty: 'Hard',
    description: 'Olympic gold medal contenders! Suffocating ball retention and rapid wide attacks. Pursuing Noa Ojea & Jalen Blesa!',
    eligibleProspectIds: ['pr_us_ojea', 'pr_us_blesa'],
  },
  {
    id: 'england',
    name: 'England (Olympic U-23)',
    flag: 'England',
    baseOvr: 74.0,
    style: 'Disciplined Elite Technical Squad',
    keyStars: 'Harvey Elliott, Rico Lewis, Jobe Bellingham',
    difficulty: 'Hard',
    description: 'Transatlantic clash! World-class technical youth and blistering wingers. Pursuing Landon Emenalo, Christian McFarlane & Wesley Okoduwa!',
    eligibleProspectIds: ['pr_us_emenalo', 'pr_us_mcfarlane', 'pr_us_okoduwa'],
  },
];

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tabContentRef = useRef<HTMLDivElement>(null);
  const stepperRef = useRef<ReturnType<typeof createFixedStepper>>();
  const lastCancelRef = useRef(false);

  // GameSir / Xbox Gamepad Controller Integration State
  const [isGamepadConnected, setIsGamepadConnected] = useState(false);
  const [gamepadName, setGamepadName] = useState('GameSir / Xbox Controller');
  const [showGamepadToast, setShowGamepadToast] = useState(false);
  const toastTimeoutRef = useRef<number | null>(null);
  const prevButtonsRef = useRef<boolean[]>([]);
  const activeDirRef = useRef<'up' | 'down' | 'left' | 'right' | null>(null);
  const dirStartTimeRef = useRef(0);
  const lastRepeatTimeRef = useRef(0);
  const splashAdvanceLockRef = useRef(false);

  // Playground SDK Integration
  const {sdk, isReady} = usePlayground();
  const [exitChat] = useRpc<Record<string, unknown>, void>('ExitChat');

  // Preload discovered assets
  const ASSETS_MANIFEST: Record<string, string> = useMemo(
    () => ({
      coach_avatar: 'assets/images/NG%20Coach%201.png',
      coach_usa: 'assets/images/US%20Coach%201.png',
      coach_ng_1: 'assets/images/NG%20Coach%201.png',
      coach_ng_2: 'assets/images/NG%20Coach%202.png',
      coach_us_1: 'assets/images/US%20Coach%201.png',
      coach_us_2: 'assets/images/US%20Coach%202.png',
      coach_us_3: 'assets/images/US%20Coach%203.png',
      dinner_restaurant_background:
        'assets/images/dinner_restaurant_background.png',
      training_pitch_background:
        'assets/images/training_pitch_background.png',
      player_agent_avatar: 'assets/images/player_agent_avatar.png',
      signing_celebration_cutscene:
        'assets/images/signing_celebration_cutscene.png',
      jersey_kit_icon: 'assets/images/jersey_kit_icon.png',
      prospect_forward: 'assets/images/prospect_forward.png',
      tactical_clipboard_icon: 'assets/images/tactical_clipboard_icon.png',
      prospect_defender: 'assets/images/prospect_defender.png',
      prospect_midfielder: 'assets/images/prospect_midfielder.png',
      office_background: 'assets/images/office_background.png',
      eagle_soccer_logo: 'assets/images/eagle_soccer_logo.png',
      avatar_staff: 'assets/images/avatar_staff.png',
      avatar_ojea: 'assets/images/avatar_ojea.png',
      avatar_sanchez: 'assets/images/avatar_sanchez.png',
      avatar_ruffin: 'assets/images/avatar_ruffin.png',
      avatar_koleosho: 'assets/images/avatar_koleosho.png',
      avatar_emenalo: 'assets/images/avatar_emenalo.png',
      avatar_demarzi: 'assets/images/avatar_demarzi.png',
      avatar_bentt: 'assets/images/avatar_bentt.png',
      avatar_prescott: 'assets/images/avatar_prescott.png',
      avatar_lightskin_short: 'assets/images/avatar_lightskin_short.png',
      avatar_skovsgaard: 'assets/images/avatar_skovsgaard.png',
      avatar_noa_ojea: 'assets/images/avatar_noa_ojea.png',
      avatar_paxon_ruffin: 'assets/images/avatar_paxon_ruffin.png',
      avatar_marvin_dills: 'assets/images/avatar_marvin_dills.png',
      avatar_akpe_victory: 'assets/images/avatar_akpe_victory.png',
      avatar_maluze: 'assets/images/avatar_maluze.png',
      avatar_femi_azeez: 'assets/images/avatar_femi_azeez.png',
      avatar_ayodele_thomas: 'assets/images/avatar_ayodele_thomas.png',
      avatar_adedeji_sternberg: 'assets/images/avatar_adedeji_sternberg.png',
      avatar_arthur_okonkwo: 'assets/images/avatar_arthur_okonkwo.png',
      avatar_tobi_oluwayemi: 'assets/images/avatar_tobi_oluwayemi.png',
      avatar_marcandalli: 'assets/images/avatar_marcandalli.png',
      avatar_niel_pierre: 'assets/images/avatar_niel_pierre.png',
      celebration_usa: 'assets/images/celebration_usa.png',
    }),
    [],
  );

  const MANAGER_PORTRAIT_OPTIONS = useMemo(
    () => [
      {key: 'coach_ng_1', label: 'Portrait 1'},
      {key: 'coach_ng_2', label: 'Portrait 2'},
      {key: 'coach_us_1', label: 'Portrait 3'},
      {key: 'coach_us_2', label: 'Portrait 4'},
      {key: 'coach_us_3', label: 'Portrait 5'},
    ],
    [],
  );

  const {assets, isReady: assetsReady} = useAssets(ASSETS_MANIFEST);
  const isMobile = useIsMobile();

  const canvasWidth = getConfig('baseCanvasWidth') as number;
  const canvasHeight = getConfig('baseCanvasHeight') as number;

  if (!stepperRef.current) {
    const stepMs = getConfig('stepMs');
    const maxSubSteps = getConfig('maxSubSteps');
    stepperRef.current = createFixedStepper(stepMs, maxSubSteps);
  }

  // Primary Game State
  const [gameState, setGameState] = useState<GameState>({
    status: 'START',
    score: 785, // 78.5 * 10
    level: 1, // Current Week
  });

  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  // Shared Architectural Overlays & Audio Controls
  const [isGameMenuOpen, setIsGameMenuOpen] = useState(false);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const [isMusicMuted, setIsMusicMuted] = useState(false);
  const [musicSkipRequest, setMusicSkipRequest] = useState(0);
  const [nowPlaying, setNowPlaying] = useState<{artist: string; title: string} | null>(null);
  const [showNowPlaying, setShowNowPlaying] = useState(false);
  const nowPlayingTimerRef = useRef<number | null>(null);
  const [squadView, setSquadView] = useState<'OVERVIEW' | 'MANAGEMENT' | 'FORMATION' | 'KITS'>('OVERVIEW');
  const [isTrainingOpen, setIsTrainingOpen] = useState(false);
  const [selectedTrainingPlayerId, setSelectedTrainingPlayerId] = useState<string | null>(null);
  const [trainingHint, setTrainingHint] = useState('Tap one player to select him.');
  const [weeklyTraining, setWeeklyTraining] = useState<{
    week: number;
    sessions: Record<string, {ovr: number; morale: number}>;
  }>({week: 1, sessions: {}});
  const [kitQuery, setKitQuery] = useState('');
  const [selectedKitPlayerId, setSelectedKitPlayerId] = useState<string | null>(null);
  const [activeFormation, setActiveFormation] = useState<FormationId>('4-3-3');

  const applyFormation = (nextFormation: FormationId) => {
    if (nextFormation === activeFormation) return;
    const nextSlots = FORMATIONS[nextFormation].slots;
    const slotPriority: Record<string, FormationPosition[]> = {
      GK: ['GK'],
      LB: ['LB','LWB'],
      RB: ['RB','RWB'],
      CB: ['CB1','CB2','CB3'],
      CDM: ['CDM','CM1','CM2'],
      CM: ['CM1','CM2','CDM','LM','RM'],
      LW: ['LW','LM','ST1','ST'],
      RW: ['RW','RM','ST2','ST'],
      ST: ['ST','ST1','ST2','LW','RW'],
    };
    const used = new Set<string>();
    const assignments = new Map<string, FormationPosition>(); // playerId -> slot
    const starters = [...startingSquad];
    const pickForSlot = (slot: FormationPosition) => {
      // 1) player already in this exact slot
      const exact = starters.find(p => p.assignedSlot === slot && !used.has(p.id));
      if (exact) { used.add(exact.id); assignments.set(exact.id, slot); return; }
      // 2) by natural position affinity
      const compatible = starters.filter(p => !used.has(p.id)).sort((a,b) => {
        const score = (p: PlayerData) => {
          const prefs = slotPriority[p.position] || [];
          const idx = prefs.indexOf(slot);
          const exactPos = (slot.startsWith('CB') && p.position==='CB') || (slot==='GK'&&p.position==='GK') ||
            (slot==='LB'&&p.position==='LB') || (slot==='RB'&&p.position==='RB') ||
            (slot==='CDM'&&p.position==='CDM') || ((slot==='CM1'||slot==='CM2')&&p.position==='CM') ||
            (slot==='LW'&&p.position==='LW') || (slot==='RW'&&p.position==='RW') ||
            (slot==='ST'&&p.position==='ST') || ((slot==='ST1'||slot==='ST2')&&p.position==='ST') ||
            (slot==='LM'&&(p.position==='LW'||p.position==='CM')) || (slot==='RM'&&(p.position==='RW'||p.position==='CM')) ||
            (slot==='LWB'&&(p.position==='LB'||p.position==='LW')) || (slot==='RWB'&&(p.position==='RB'||p.position==='RW'));
          return (exactPos ? 100 : 0) + (idx >= 0 ? (20 - idx) : 0) + (p.ovr/100);
        };
        return score(b)-score(a);
      });
      const pick = compatible[0];
      if (pick) { used.add(pick.id); assignments.set(pick.id, slot); }
    };
    nextSlots.forEach(pickForSlot);
    const newStarting: PlayerData[] = [];
    const newBench: PlayerData[] = [...benchSquad];
    starters.forEach(p => {
      const slot = assignments.get(p.id);
      if (slot) newStarting.push({...p, assignedSlot: slot});
      else newBench.push({...p, assignedSlot: 'BENCH'});
    });
    // Keep bench/reserve buckets within expected sizes (9 bench, 6 reserves)
    const benchOnly = newBench.filter(p => p.assignedSlot === 'BENCH');
    const reserveOnly = newBench.filter(p => p.assignedSlot !== 'BENCH');
    const overflowBench = benchOnly.splice(9);
    const overflowReserve = reserveOnly.splice(6);
    const rebalanced = [
      ...benchOnly,
      ...overflowReserve.map(p => ({...p, assignedSlot: 'BENCH' as const})).slice(0, Math.max(0, 9 - benchOnly.length)),
      ...reserveOnly,
      ...overflowBench.map(p => ({...p, assignedSlot: 'RESERVE' as const})),
    ].slice(0, 15).map((p, idx) => ({...p, assignedSlot: (idx < 9 ? 'BENCH' : 'RESERVE') as 'BENCH' | 'RESERVE'}));
    setStartingSquad(newStarting);
    setBenchSquad(rebalanced.length === 15 ? rebalanced : newBench.slice(0,15));
    setActiveFormation(nextFormation);
    setSelectedSquadPlayerId(null);
  };
  const [isSfxMuted, setIsSfxMuted] = useState(false);
  const [hasLeftSplash, setHasLeftSplash] = useState(false);

  // Persistent save system state (versioned localStorage autosaves + manual slots)
  const [saveIndexState, setSaveIndexState] = useState(() => listSaves());
  const [isSaveMenuOpen, setIsSaveMenuOpen] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const saveToastTimerRef = useRef<number | null>(null);
  const showSaveToast = (message: string) => {
    setSaveToast(message);
    if (saveToastTimerRef.current !== null) {
      window.clearTimeout(saveToastTimerRef.current);
    }
    saveToastTimerRef.current = window.setTimeout(() => setSaveToast(null), 2600);
  };
  const refreshSaveIndex = () => setSaveIndexState(listSaves());

  // Active Tab: Central, Office, Inbox, Squad, Scouting, or Friendlies
  const [activeTab, setActiveTab] = useState<GameTab>('CENTRAL');

  // Active Federation Campaign: 'NIGERIA' | 'USA'
  const [currentFederation, setCurrentFederation] = useState<'NIGERIA' | 'USA'>('NIGERIA');
  const [isNationSelectOpen, setIsNationSelectOpen] = useState(false);
  const [nationSelectIndex, setNationSelectIndex] = useState(0);
  const [isStartMenuOpen, setIsStartMenuOpen] = useState(false);
  const [startMenuSelection, setStartMenuSelection] = useState<'CONTINUE' | 'NEW'>('NEW');
  const [isManagerSetupOpen, setIsManagerSetupOpen] = useState(false);
  const [pendingFederation, setPendingFederation] = useState<'NIGERIA' | 'USA' | null>(null);
  const [managerProfiles, setManagerProfiles] = useState<Record<'NIGERIA' | 'USA', {name: string; avatarKey: string}>>({
    NIGERIA: {name: '', avatarKey: 'coach_ng_1'},
    USA: {name: '', avatarKey: 'coach_us_1'},
  });
  const currentManagerName = managerProfiles[currentFederation].name.trim() || (currentFederation === 'USA' ? 'USA Manager' : 'Nigeria Manager');
  const currentManagerAvatarKey = managerProfiles[currentFederation].avatarKey || (currentFederation === 'USA' ? 'coach_us_1' : 'coach_ng_1');

  // Independent Campaign Store to preserve 100% of campaign state when switching
  const campaignsRef = useRef<Record<'NIGERIA' | 'USA', {
    startingSquad: PlayerData[];
    benchSquad: PlayerData[];
    standbySquad: PlayerData[];
    prospects: Prospect[];
    currentWeek: number;
    currentDate: string;
    playedFixtureIds: string[];
    playedFixtureResults: Record<string, string>;
    developmentHighlights: DevelopmentHighlight[];
    squadHarmony: number;
    friendlyWins: number;
    friendlyMatchesPlayed: number;
    meetingHistory: Record<string, { meetings: number; lastWeek: number; lastMatchesPlayed: number }>;
    newsFeed: string[];
    managerName: string;
    managerAvatarKey: string;
    isInitialized: boolean;
  }>>({
    NIGERIA: {
      startingSquad: INITIAL_STARTING_XI,
      benchSquad: INITIAL_BENCH_PLAYERS,
      standbySquad: INITIAL_STANDBY_PLAYERS,
      prospects: INITIAL_PROSPECTS,
      currentWeek: 1,
      currentDate: SEASON_START_DATE,
      playedFixtureIds: [],
      playedFixtureResults: {},
      developmentHighlights: [],
      squadHarmony: 85,
      friendlyWins: 0,
      friendlyMatchesPlayed: 0,
      meetingHistory: {},
      newsFeed: [
        '🇳🇬 NFF confirms Abuja Camp readiness: "The Eagle Scout (2027) era begins!"',
        '🧤 Stanley Nwabali commands the posts with Emmanuel Fernandez in central defense.',
        '⚡ New wonderkids identified across Europe: Noah Atubolu, Samu Aghehowa and Honest Ahanor scouted!',
        '📋 Coach issues 4-3-3 tactical blueprint: Target is 88.0+ world-class squad rating.',
      ],
      managerName: '',
      managerAvatarKey: 'coach_ng_1',
      isInitialized: false,
    },
    USA: {
      startingSquad: INITIAL_STARTING_XI_USA,
      benchSquad: INITIAL_BENCH_PLAYERS_USA,
      standbySquad: INITIAL_STANDBY_PLAYERS_USA,
      prospects: INITIAL_PROSPECTS_USA,
      currentWeek: 1,
      currentDate: SEASON_START_DATE,
      playedFixtureIds: [],
      playedFixtureResults: {},
      developmentHighlights: [],
      squadHarmony: 88,
      friendlyWins: 0,
      friendlyMatchesPlayed: 0,
      meetingHistory: {},
      newsFeed: [
        '🇺🇸 US Soccer confirms Olympic Camp readiness: "Road to Olympic Gold begins!"',
        '⭐ Target: Elevate squad to Olympic Gold Medal caliber (81.0+ OVR)!',
        '🏅 Olympic Rule Compliant: Exactly 3 overage stars (Pulisic, McKennie, Turner) in active 26; other veterans start in Standby.',
        '🧤 Giorgio De Marzi (19, 59/82 GK, AS Roma) recruited on Standby with 0 caps — eligible to defect to Italy 🇮🇹 until capped in friendlies!',
      ],
      managerName: '',
      managerAvatarKey: 'coach_us_1',
      isInitialized: false,
    },
  });

  // Restore saved campaigns into the in-memory campaign switcher on load.
  const hydratedOnceRef = useRef(false);
  if (!hydratedOnceRef.current) {
    hydratedOnceRef.current = true;
    const savedNigeria = saveIndexState.autosaves.NIGERIA;
    const savedUsa = saveIndexState.autosaves.USA;
    if (savedNigeria) {
      campaignsRef.current.NIGERIA = {
        ...campaignsRef.current.NIGERIA,
        startingSquad: savedNigeria.snapshot.startingSquad,
        benchSquad: savedNigeria.snapshot.benchSquad,
        standbySquad: savedNigeria.snapshot.standbySquad,
        prospects: savedNigeria.snapshot.prospects,
        currentWeek: savedNigeria.snapshot.currentWeek,
        currentDate: savedNigeria.snapshot.currentDate,
        playedFixtureIds: savedNigeria.snapshot.playedFixtureIds,
        playedFixtureResults: savedNigeria.snapshot.playedFixtureResults,
        developmentHighlights: savedNigeria.snapshot.developmentHighlights,
        squadHarmony: savedNigeria.snapshot.squadHarmony,
        friendlyWins: savedNigeria.snapshot.friendlyWins,
        friendlyMatchesPlayed: savedNigeria.snapshot.friendlyMatchesPlayed,
        meetingHistory: savedNigeria.snapshot.meetingHistory,
        newsFeed: savedNigeria.snapshot.newsFeed,
        managerName: savedNigeria.snapshot.managerName,
        managerAvatarKey: savedNigeria.snapshot.managerAvatarKey,
        isInitialized: true,
      };
      setManagerProfiles((prev) => ({
        ...prev,
        NIGERIA: {
          name: savedNigeria.snapshot.managerName || prev.NIGERIA.name,
          avatarKey: savedNigeria.snapshot.managerAvatarKey || prev.NIGERIA.avatarKey,
        },
      }));
    }
    if (savedUsa) {
      campaignsRef.current.USA = {
        ...campaignsRef.current.USA,
        startingSquad: savedUsa.snapshot.startingSquad,
        benchSquad: savedUsa.snapshot.benchSquad,
        standbySquad: savedUsa.snapshot.standbySquad,
        prospects: savedUsa.snapshot.prospects,
        currentWeek: savedUsa.snapshot.currentWeek,
        currentDate: savedUsa.snapshot.currentDate,
        playedFixtureIds: savedUsa.snapshot.playedFixtureIds,
        playedFixtureResults: savedUsa.snapshot.playedFixtureResults,
        developmentHighlights: savedUsa.snapshot.developmentHighlights,
        squadHarmony: savedUsa.snapshot.squadHarmony,
        friendlyWins: savedUsa.snapshot.friendlyWins,
        friendlyMatchesPlayed: savedUsa.snapshot.friendlyMatchesPlayed,
        meetingHistory: savedUsa.snapshot.meetingHistory,
        newsFeed: savedUsa.snapshot.newsFeed,
        managerName: savedUsa.snapshot.managerName,
        managerAvatarKey: savedUsa.snapshot.managerAvatarKey,
        isInitialized: true,
      };
      setManagerProfiles((prev) => ({
        ...prev,
        USA: {
          name: savedUsa.snapshot.managerName || prev.USA.name,
          avatarKey: savedUsa.snapshot.managerAvatarKey || prev.USA.avatarKey,
        },
      }));
    }
  }

  // Squad Sub-View Tab: 'BENCH' | 'RESERVES' | 'STANDBY'
  const [squadSubTab, setSquadSubTab] = useState<'BENCH' | 'RESERVES' | 'STANDBY'>('BENCH');

  // Tactical Alert Modal State (e.g. GK Matchday Rule Block)
  const [tacticalAlert, setTacticalAlert] = useState<string | null>(null);

  // Right-click player bio modal (opens from any squad card)
  const [bioPlayer, setBioPlayer] = useState<PlayerData | null>(null);

  // Scouting Sort & Position Filter: Default is Highest OVR Descending ('OVR_DESC')
  const [scoutingSort, setScoutingSort] = useState<
    'POT_DESC' | 'AGE_ASC' | 'APPROACHED'
  >('POT_DESC');
  const [scoutingFilter, setScoutingFilter] = useState<
    'ALL' | 'FWD' | 'MID' | 'DEF' | 'GK'
  >('ALL');

  // Campaign Data State
  const [currentWeek, setCurrentWeek] = useState(1);
  const [currentDate, setCurrentDate] = useState(SEASON_START_DATE);
  const [playedFixtureIds, setPlayedFixtureIds] = useState<string[]>([]);
  const [playedFixtureResults, setPlayedFixtureResults] = useState<
    Record<string, string>
  >({});
  const [developmentHighlights, setDevelopmentHighlights] = useState<
    DevelopmentHighlight[]
  >([]);
  const [isCalendarSimulating, setIsCalendarSimulating] = useState(false);
  const [calendarTick, setCalendarTick] = useState(0);
  const calendarTimerRef = useRef<number | null>(null);
  const calendarAutoSkipRef = useRef(false);
  const calendarKnownEmailIdsRef = useRef<string[]>([]);
  const stepCalendarFnRef = useRef<() => void>(() => {});
  const [startingSquad, setStartingSquad] =
    useState<PlayerData[]>(INITIAL_STARTING_XI);
  const [benchSquad, setBenchSquad] =
    useState<PlayerData[]>(INITIAL_BENCH_PLAYERS);
  const [standbySquad, setStandbySquad] =
    useState<PlayerData[]>(INITIAL_STANDBY_PLAYERS);
  const [prospects, setProspects] =
    useState<Prospect[]>(INITIAL_PROSPECTS);

  const openNegotiationThread = (threadId: string) => {
    const thread = emailThreads.find(
      (item) =>
        item.id === threadId && item.federation === currentFederation,
    );
    if (!thread) return;
    const prospect = prospects.find((item) => item.id === thread.prospectId);
    if (!prospect) return;

    setActiveThreadId(thread.id);
    setSelectedCampEmailId(null);
    setActiveDilemma(null);
    setSelectedEmailPrompt(null);
    setActiveProspect(prospect);
    setNegotiationPhase(thread.phase);
    setProspectInterest(thread.interest);
    setProspectPatience(thread.patience);
    setDialogueLog(
      thread.emails.map((email) => ({
        speaker: email.sender,
        role: email.outgoing ? 'coach' : 'agent',
        text: email.body,
      })),
    );
    setActiveTab('INBOX');
  };

  const openCampEmail = (email: CampInboxEmail) => {
    setActiveThreadId(null);
    setActiveProspect(null);
    setSelectedCampEmailId(email.id);
    setActiveDilemma(
      email.dilemma && !email.dilemmaResolved ? email.dilemma : null,
    );
    setSystemEmails((previous) =>
      previous.map((item) =>
        item.id === email.id ? {...item, read: true} : item,
      ),
    );
    setActiveTab('INBOX');
  };

  const returnToInboxForPendingEmail = () => {
    const pendingThread = pendingEmailThreads[0];
    if (pendingThread) {
      openNegotiationThread(pendingThread.id);
      gameAudio.playErrorBuzz();
      return true;
    }

    const pendingDilemma = pendingDilemmaEmails[0];
    if (pendingDilemma) {
      setActiveThreadId(null);
      setActiveProspect(null);
      setSelectedCampEmailId(pendingDilemma.id);
      setActiveDilemma(pendingDilemma.dilemma || null);
      setSystemEmails((previous) =>
        previous.map((email) =>
          email.id === pendingDilemma.id ? {...email, read: true} : email,
        ),
      );
      setActiveTab('INBOX');
      gameAudio.playErrorBuzz();
      return true;
    }
    return false;
  };

  // Olympic Games U-23 Rule: Max 3 players older than 23 years (isOverage or age > 23) on the active 26-man roster
  const overageCount = useMemo(() => {
    if (currentFederation !== 'USA') return 0;
    const activeSquad = [...startingSquad, ...benchSquad];
    return activeSquad.filter((p) => p.isOverage || p.age > 23).length;
  }, [currentFederation, startingSquad, benchSquad]);

  // Squad Harmony Score (0 - 100)
  const [squadHarmony, setSquadHarmony] = useState<number>(85);

  // Selected player for squad swapping
  const [selectedSquadPlayerId, setSelectedSquadPlayerId] = useState<
    string | null
  >(null);

  // Active negotiation state, presented as persistent inbox threads.
  const [activeProspect, setActiveProspect] = useState<Prospect | null>(null);
  const [negotiationPhase, setNegotiationPhase] = useState<1 | 2 | 3>(1);
  const [negotiationStep, setNegotiationStep] = useState(0);
  const [dialogueLog, setDialogueLog] = useState<
    {speaker: string; text: string; role: 'agent' | 'prospect' | 'coach'}[]
  >([]);
  const [prospectInterest, setProspectInterest] = useState(30);
  const [prospectPatience, setProspectPatience] = useState(100);
  const [emailThreads, setEmailThreads] = useState<NegotiationEmailThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [systemEmails, setSystemEmails] = useState<CampInboxEmail[]>([]);
  const [selectedCampEmailId, setSelectedCampEmailId] = useState<string | null>(null);
  const [selectedEmailPrompt, setSelectedEmailPrompt] = useState<string | null>(
    null,
  );
  const pendingEmailThreads = emailThreads.filter(
    (thread) =>
      thread.federation === currentFederation && thread.status === 'OPEN',
  );
  const pendingDilemmaEmails = systemEmails.filter(
    (email) =>
      email.federation === currentFederation &&
      email.dilemma &&
      !email.dilemmaResolved,
  );
  const pendingConversationCount =
    pendingEmailThreads.length + pendingDilemmaEmails.length;
  const [isStandbyPoolOpen, setIsStandbyPoolOpen] = useState(false);
  const [standbyPoolDraft, setStandbyPoolDraft] =
    useState<StandbyPoolDraft | null>(null);
  const [standbyPoolDirty, setStandbyPoolDirty] = useState(false);
  const [selectedPoolActivePlayerId, setSelectedPoolActivePlayerId] =
    useState<string | null>(null);
  const [selectedPoolStandbyPlayerId, setSelectedPoolStandbyPlayerId] =
    useState<string | null>(null);
  const [hoveredPoolPlayerId, setHoveredPoolPlayerId] =
    useState<string | null>(null);
  const [pendingPoolExitTab, setPendingPoolExitTab] =
    useState<GameTab | null>(null);
  const [friendlyWins, setFriendlyWins] = useState<number>(0);
  const [friendlyMatchesPlayed, setFriendlyMatchesPlayed] = useState<number>(0);
  const [meetingHistory, setMeetingHistory] = useState<
    Record<string, { meetings: number; lastWeek: number; lastMatchesPlayed: number }>
  >({});

  // Celebration Cutscene Modal State
  const [celebrationProspect, setCelebrationProspect] =
    useState<Prospect | null>(null);

  // The selected dilemma email's reply choices.
  const [activeDilemma, setActiveDilemma] = useState<OfficeDilemma | null>(null);
  const [dilemmaResolutionFeedback, setDilemmaResolutionFeedback] = useState<{
    coachReply: string;
    playerReaction: string;
    consequenceText: string;
  } | null>(null);

  // FRIENDLY MATCH SIMULATOR STATE
  const [selectedOpponent, setSelectedOpponent] = useState<FriendlyOpponent>(
    FRIENDLY_OPPONENTS[0],
  );
  const [selectedTactic, setSelectedTactic] = useState<
    'PRESS' | 'BALANCED' | 'COUNTER'
  >('PRESS');

  // Match Simulation Phases: 'SETUP' | 'LIVE_SIM' | 'POST_MATCH'
  const [matchPhase, setMatchPhase] = useState<
    'SETUP' | 'LIVE_SIM' | 'POST_MATCH'
  >('SETUP');
  const [liveMinute, setLiveMinute] = useState(0);
  const [liveHomeGoals, setLiveHomeGoals] = useState(0);
  const [liveAwayGoals, setLiveAwayGoals] = useState(0);
  const [liveEvents, setLiveEvents] = useState<MatchEvent[]>([]);
  const [simSpeed, setSimSpeed] = useState<number>(1); // 1 = 1x, 3 = 3x
  const [fullMatchResult, setFullMatchResult] =
    useState<MatchResultData | null>(null);

  // News Wire Ticker Feed
  const [newsFeed, setNewsFeed] = useState<string[]>([
    '🇳🇬 NFF confirms Abuja Camp readiness: "The Eagle Scout (2027) era begins!"',
    '🧤 Stanley Nwabali commands the posts with Emmanuel Fernandez in central defense.',
    '⚡ New wonderkids identified across Europe: Noah Atubolu, Samu Aghehowa and Honest Ahanor scouted!',
    '📋 Coach issues 4-3-3 tactical blueprint: Target is 88.0+ world-class squad rating.',
  ]);
  const [headlineIndex, setHeadlineIndex] = useState(0);

  useEffect(() => {
    if (newsFeed.length < 2) return;
    const timer = window.setInterval(() => {
      setHeadlineIndex((index) => (index + 2) % newsFeed.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [newsFeed.length]);

  useEffect(() => {
    if (currentDate < RECRUITMENT_CUTOFF_DATE) return;
    if (squadSubTab === 'STANDBY') setSquadSubTab('BENCH');
    setSelectedSquadPlayerId(null);
    const standbyNames = new Set(standbySquad.map((player) => player.name));
    setSystemEmails((previous) =>
      previous.map((email) =>
        email.federation === currentFederation &&
        email.dilemma &&
        !email.dilemmaResolved &&
        standbyNames.has(email.dilemma.playerName)
          ? {
              ...email,
              read: true,
              dilemmaResolved: true,
            }
          : email,
      ),
    );
  }, [currentDate, currentFederation, squadSubTab, standbySquad]);

  const requestStandbyPoolExit = useCallback(
    (nextTab: GameTab = 'OFFICE') => {
      if (standbyPoolDirty) {
        setPendingPoolExitTab(nextTab);
        return;
      }
      setIsStandbyPoolOpen(false);
      setStandbyPoolDraft(null);
      if (nextTab !== activeTab) setActiveTab(nextTab);
    },
    [activeTab, standbyPoolDirty],
  );

  const changeTab = useCallback(
    (nextTab: GameTab) => {
      if (isStandbyPoolOpen) {
        requestStandbyPoolExit(nextTab);
        return;
      }
      setIsTrainingOpen(false);
      setActiveTab(nextTab);
    },
    [isStandbyPoolOpen, requestStandbyPoolExit],
  );

  const openStandbyPool = () => {
    setStandbyPoolDraft({
      startingSquad: [...startingSquad],
      benchSquad: [...benchSquad],
      standbySquad: [...standbySquad],
    });
    setStandbyPoolDirty(false);
    setSelectedPoolActivePlayerId(null);
    setSelectedPoolStandbyPlayerId(null);
    setHoveredPoolPlayerId(null);
    setIsStandbyPoolOpen(true);
  };

  const saveStandbyPoolDraft = (shouldExit = false) => {
    if (!standbyPoolDraft) return;
    if (currentDate >= RECRUITMENT_CUTOFF_DATE && standbyPoolDirty) {
      gameAudio.playErrorBuzz();
      return;
    }
    setStartingSquad(standbyPoolDraft.startingSquad);
    setBenchSquad(standbyPoolDraft.benchSquad);
    setStandbySquad(standbyPoolDraft.standbySquad);
    setStandbyPoolDraft({
      startingSquad: [...standbyPoolDraft.startingSquad],
      benchSquad: [...standbyPoolDraft.benchSquad],
      standbySquad: [...standbyPoolDraft.standbySquad],
    });
    setStandbyPoolDirty(false);
    setSelectedPoolActivePlayerId(null);
    setSelectedPoolStandbyPlayerId(null);
    setHoveredPoolPlayerId(null);
    gameAudio.playConfirmSelect();
    if (shouldExit) {
      const nextTab = pendingPoolExitTab || 'OFFICE';
      setIsStandbyPoolOpen(false);
      setStandbyPoolDraft(null);
      setPendingPoolExitTab(null);
      if (nextTab !== activeTab) setActiveTab(nextTab);
    }
  };

  const discardStandbyPoolDraft = () => {
    const nextTab = pendingPoolExitTab || 'OFFICE';
    setIsStandbyPoolOpen(false);
    setStandbyPoolDraft(null);
    setStandbyPoolDirty(false);
    setPendingPoolExitTab(null);
    setHoveredPoolPlayerId(null);
    if (nextTab !== activeTab) setActiveTab(nextTab);
    gameAudio.playCrispClick();
  };

  const swapSelectedPoolPlayers = () => {
    if (
      !standbyPoolDraft ||
      currentDate >= RECRUITMENT_CUTOFF_DATE ||
      !selectedPoolActivePlayerId ||
      !selectedPoolStandbyPlayerId
    ) {
      return;
    }
    const activePlayer =
      standbyPoolDraft.startingSquad.find(
        (player) => player.id === selectedPoolActivePlayerId,
      ) ||
      standbyPoolDraft.benchSquad.find(
        (player) => player.id === selectedPoolActivePlayerId,
      );
    const standbyPlayer = standbyPoolDraft.standbySquad.find(
      (player) => player.id === selectedPoolStandbyPlayerId,
    );
    if (!activePlayer || !standbyPlayer) return;

    const activeOverage =
      activePlayer.isOverage || activePlayer.age > 23 ? 1 : 0;
    const standbyOverage =
      standbyPlayer.isOverage || standbyPlayer.age > 23 ? 1 : 0;
    const currentDraftOverage = [
      ...standbyPoolDraft.startingSquad,
      ...standbyPoolDraft.benchSquad,
    ].filter((player) => player.isOverage || player.age > 23).length;
    if (
      currentFederation === 'USA' &&
      currentDraftOverage - activeOverage + standbyOverage > 3
    ) {
      gameAudio.playErrorBuzz();
      return;
    }

    const replacement = {
      ...standbyPlayer,
      assignedSlot: activePlayer.assignedSlot || 'BENCH',
      morale: 90,
    };
    const demoted = {
      ...activePlayer,
      assignedSlot: 'STANDBY' as const,
      morale: Math.max(30, activePlayer.morale - 15),
    };
    setStandbyPoolDraft({
      startingSquad: standbyPoolDraft.startingSquad.map((player) =>
        player.id === activePlayer.id ? replacement : player,
      ),
      benchSquad: standbyPoolDraft.benchSquad.map((player) =>
        player.id === activePlayer.id ? replacement : player,
      ),
      standbySquad: standbyPoolDraft.standbySquad
        .filter((player) => player.id !== standbyPlayer.id)
        .concat(demoted),
    });
    setSelectedPoolActivePlayerId(null);
    setSelectedPoolStandbyPlayerId(null);
    setHoveredPoolPlayerId(standbyPlayer.id);
    setStandbyPoolDirty(true);
    gameAudio.playConfirmSelect();
  };

  // Back Key Handler
  useEffect(() => {
    (window as any).canHandleBackKey = gameState.status !== 'START';
  }, [gameState.status]);

  // Dedicated Controller Back / Cancel Handler (Button B / Escape)
  const handleGamepadBack = useCallback(() => {
    if (bioPlayer) {
      setBioPlayer(null);
      gameAudio.playCrispClick();
      return;
    }
    if (isNationSelectOpen) {
      gameAudio.playCrispClick();
      setIsNationSelectOpen(false);
      if (gameStateRef.current.status !== 'PLAYING') {
        setStartMenuSelection(
          campaignsRef.current[currentFederation]?.isInitialized ? 'CONTINUE' : 'NEW',
        );
        setIsStartMenuOpen(true);
      }
      return;
    }
    if (isStandbyPoolOpen) {
      requestStandbyPoolExit('OFFICE');
      gameAudio.playCrispClick();
      return;
    }
    if (tacticalAlert) {
      setTacticalAlert(null);
      setActiveTab('SQUAD');
      gameAudio.playCrispClick();
      return;
    }
    if (celebrationProspect) {
      setCelebrationProspect(null);
      setActiveTab('SQUAD');
      gameAudio.playCrispClick();
      return;
    }
    if (activeTab === 'INBOX') {
      setActiveProspect(null);
      setSelectedCampEmailId(null);
      setActiveDilemma(null);
      setActiveTab('OFFICE');
      gameAudio.playCrispClick();
      return;
    }
    if (activeProspect) {
      setActiveProspect(null);
      gameAudio.playCrispClick();
      return;
    }
    if (isHowToPlayOpen) {
      setIsHowToPlayOpen(false);
      gameAudio.playCrispClick();
      return;
    }
    if (isGameMenuOpen) {
      setIsGameMenuOpen(false);
      gameAudio.playCrispClick();
      return;
    }
    if (activeTab !== 'OFFICE') {
      setActiveTab('OFFICE');
      gameAudio.playCrispClick();
      return;
    }
    setIsGameMenuOpen((prev) => !prev);
    gameAudio.playCrispClick();
  }, [
    bioPlayer,
    tacticalAlert,
    celebrationProspect,
    activeProspect,
    isHowToPlayOpen,
    isGameMenuOpen,
    activeTab,
    isStandbyPoolOpen,
    requestStandbyPoolExit,
  ]);

  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const handleGamepadBackRef = useRef(handleGamepadBack);
  handleGamepadBackRef.current = handleGamepadBack;

  // Fullscreen state and handler (Supports Xbox Start/Menu button 9 and keyboard 'F')
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
    };
  }, []);

  const toggleFullscreen = useCallback(() => {
    try {
      if (!document.fullscreenElement) {
        if (document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen().catch(() => {});
        } else if ((document.documentElement as any).webkitRequestFullscreen) {
          (document.documentElement as any).webkitRequestFullscreen();
        }
      } else {
        if (document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        } else if ((document as any).webkitExitFullscreen) {
          (document as any).webkitExitFullscreen();
        }
      }
    } catch (err) {
      console.warn('[Fullscreen] Toggle failed', err);
    }
  }, []);

  // Helper to retrieve topmost active modal overlay if one is open
  const getTopmostModal = useCallback((): HTMLElement | null => {
    // Only search actual dialogs and modal overlays, never prompt HUDs or floating banners
    const modals = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[role="dialog"], [data-modal="true"]'
      )
    );
    return modals.length > 0 ? modals[modals.length - 1] : null;
  }, []);

  // Retrieves all visible, enabled interactive elements within active scope
  const getFocusableElements = useCallback((): HTMLElement[] => {
    const modal = getTopmostModal();
    const scope: HTMLElement = modal || document.body;

    const elements = Array.from(
      scope.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [role="button"]:not([aria-disabled="true"]), a[href], input:not([disabled]), select:not([disabled]), [tabindex="0"]'
      )
    );

    return elements.filter((el) => {
      if (el.getAttribute('aria-hidden') === 'true') return false;
      // Skip controller prompt overlay aside
      if (el.closest('aside[aria-label="Controller Prompts"]')) return false;
      const style = window.getComputedStyle(el);
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        parseFloat(style.opacity) === 0
      ) {
        return false;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      return true;
    });
  }, [getTopmostModal]);

  // Finds the focusable element closest to the middle of the currently visible viewport
  const getNearestVisibleFocusable = useCallback(
    (elements: HTMLElement[]): HTMLElement => {
      if (elements.length === 0) return document.body;
      const modal = getTopmostModal();
      const container =
        modal?.querySelector<HTMLElement>('.overflow-y-auto') ||
        modal ||
        tabContentRef.current;

      if (!container) return elements[0];
      const containerRect = container.getBoundingClientRect();
      const centerY = containerRect.top + containerRect.height / 2;

      // Prioritize elements currently inside the visible viewport of the container
      const visible = elements.filter((el) => {
        const r = el.getBoundingClientRect();
        return r.bottom >= containerRect.top + 8 && r.top <= containerRect.bottom - 8;
      });

      if (visible.length > 0) {
        let closest = visible[0];
        let minDiff = Infinity;
        for (const el of visible) {
          const r = el.getBoundingClientRect();
          const elCenterY = r.top + r.height / 2;
          const diff = Math.abs(elCenterY - centerY);
          if (diff < minDiff) {
            minDiff = diff;
            closest = el;
          }
        }
        return closest;
      }

      // Fallback: element closest to the top of the container
      let closest = elements[0];
      let minDiff = Infinity;
      for (const el of elements) {
        const r = el.getBoundingClientRect();
        const diff = Math.abs(r.top - containerRect.top);
        if (diff < minDiff) {
          minDiff = diff;
          closest = el;
        }
      }
      return closest;
    },
    [getTopmostModal]
  );

  // Carefully ensures target is visible within its container without jarring snaps
  const ensureTargetVisible = useCallback((target: HTMLElement) => {
    const container =
      target.closest<HTMLElement>('.overflow-y-auto') || tabContentRef.current;
    if (!container) return;

    const cRect = container.getBoundingClientRect();
    const tRect = target.getBoundingClientRect();

    const padding = 24;
    if (tRect.top < cRect.top + padding) {
      const diff = tRect.top - (cRect.top + padding);
      container.scrollBy({ top: diff, behavior: 'smooth' });
    } else if (tRect.bottom > cRect.bottom - padding) {
      const diff = tRect.bottom - (cRect.bottom - padding);
      container.scrollBy({ top: diff, behavior: 'smooth' });
    }
  }, []);

  // True 2D Spatial Vector Focus Navigation (Geometric targeting without bouncing/wrapping)
  const getDirectionalTarget = useCallback(
    (direction: 'up' | 'down' | 'left' | 'right') => {
      const focusables = getFocusableElements();
      if (focusables.length === 0) return null;

      const current = document.activeElement as HTMLElement | null;
      if (!current || !focusables.includes(current) || current === document.body) {
        return getNearestVisibleFocusable(focusables);
      }

      const currRect = current.getBoundingClientRect();
      const currCenter = {
        x: currRect.left + currRect.width / 2,
        y: currRect.top + currRect.height / 2,
      };

      let bestEl: HTMLElement | null = null;
      let bestScore = Infinity;

      // 1. Direct Half-Plane / Directional Cone Search
      for (const candidate of focusables) {
        if (candidate === current) continue;
        const rect = candidate.getBoundingClientRect();
        const candCenter = {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        };

        const dx = candCenter.x - currCenter.x;
        const dy = candCenter.y - currCenter.y;

        let isMatch = false;
        let perpDist = 0;

        if (direction === 'up') {
          if (dy < -4) {
            isMatch = true;
            perpDist = Math.abs(dx);
          }
        } else if (direction === 'down') {
          if (dy > 4) {
            isMatch = true;
            perpDist = Math.abs(dx);
          }
        } else if (direction === 'left') {
          if (dx < -4) {
            isMatch = true;
            perpDist = Math.abs(dy);
          }
        } else if (direction === 'right') {
          if (dx > 4) {
            isMatch = true;
            perpDist = Math.abs(dy);
          }
        }

        if (isMatch) {
          // Weighted metric: hypot + perpendicular penalty * 2.0
          const score = Math.hypot(dx, dy) + perpDist * 2.0;
          if (score < bestScore) {
            bestScore = score;
            bestEl = candidate;
          }
        }
      }

      if (bestEl) return bestEl;

      // DO NOT wrap vertically! When reaching the bottom, stay at the bottom; do not snap back to top.
      return current;
    },
    [getFocusableElements, getNearestVisibleFocusable]
  );

  // Auto-focus primary interactive element when any modal opens (without window scrolling)
  useEffect(() => {
    if (
      bioPlayer ||
      activeDilemma ||
      activeProspect ||
      tacticalAlert ||
      celebrationProspect ||
      isGameMenuOpen ||
      isHowToPlayOpen
    ) {
      const timer = setTimeout(() => {
        const modal = getTopmostModal();
        if (modal) {
          const focusables = Array.from(
            modal.querySelectorAll<HTMLElement>(
              'button:not([disabled]), [role="button"]:not([aria-disabled="true"]), input:not([disabled])'
            )
          );
          if (focusables.length > 0) {
            focusables[0].focus({ preventScroll: true });
          }
        }
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [
    bioPlayer,
    activeDilemma,
    activeProspect,
    tacticalAlert,
    celebrationProspect,
    isGameMenuOpen,
    isHowToPlayOpen,
    getTopmostModal,
  ]);

  // Clean scroll container reset on active tab change
  useEffect(() => {
    if (tabContentRef.current) {
      tabContentRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  // Gamepad Connection Event Listeners
  useEffect(() => {
    const handleConnect = (e: GamepadEvent) => {
      setIsGamepadConnected(true);
      const name = e.gamepad.id || 'GameSir / Xbox Controller';
      setGamepadName(name);
      setShowGamepadToast(true);
      gameAudio.playPowerupChime();
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
      toastTimeoutRef.current = window.setTimeout(() => {
        setShowGamepadToast(false);
      }, 4000);
    };

    const handleDisconnect = () => {
      const gamepads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
      const anyActive = Array.from(gamepads).some((gp) => gp !== null && gp.connected);
      setIsGamepadConnected(anyActive);
      if (!anyActive) {
        setShowGamepadToast(false);
      }
    };

    window.addEventListener('gamepadconnected', handleConnect);
    window.addEventListener('gamepaddisconnected', handleDisconnect);

    // Initial check in case gamepad is already plugged in
    if (typeof navigator !== 'undefined' && navigator.getGamepads) {
      const gps = navigator.getGamepads();
      const firstGp = Array.from(gps).find((gp) => gp !== null && gp.connected);
      if (firstGp) {
        setIsGamepadConnected(true);
        setGamepadName(firstGp.id || 'GameSir / Xbox Controller');
      }
    }

    return () => {
      window.removeEventListener('gamepadconnected', handleConnect);
      window.removeEventListener('gamepaddisconnected', handleDisconnect);
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    };
  }, []);

  // Main Gamepad Polling & Action Execution Loop
  useEffect(() => {
    let animId: number;

    const pollGamepad = (time: number) => {
      if (typeof navigator !== 'undefined' && navigator.getGamepads) {
        const gamepads = navigator.getGamepads();
        const gp = Array.from(gamepads).find((g) => g !== null && g.connected);

        if (gp) {
          if (!isGamepadConnected) {
            setIsGamepadConnected(true);
            setGamepadName(gp.id || 'GameSir / Xbox Controller');
          }

          const buttons = gp.buttons.map((b) => b.pressed || b.value > 0.5);
          const prevButtons = prevButtonsRef.current;

          const isJustPressed = (btnIndex: number) => {
            return buttons[btnIndex] && !prevButtons[btnIndex];
          };

          // 1. Start Screen Bypass: If on Title Splash screen, any button or stick input advances to Career Menu
          if (gameStateRef.current.status === 'START' && !isNationSelectOpen && !isStartMenuOpen) {
            const anyPressed = buttons.some((b) => b) || Math.abs(gp.axes[0] ?? 0) > 0.5 || Math.abs(gp.axes[1] ?? 0) > 0.5;
            if (anyPressed) {
              prevButtonsRef.current = buttons;
              handleSplashAdvance();
              return;
            }
          }

          // 2. Start / Menu Button (Xbox Button Index 9) -> Toggles Fullscreen
          if (isJustPressed(9)) {
            gameAudio.playCrispClick();
            toggleFullscreen();
          }

          // 3. Directional Inputs (D-Pad standard buttons 12-15 + DirectInput Hat axes + Left Stick)
          // Exclusively use Left Stick and D-Pad for spatial focus navigation (Right Stick reserved strictly for scrolling!)
          const dpadUp =
            Boolean(buttons[12]) ||
            Boolean(gp.buttons[12]?.pressed) ||
            Boolean(gp.buttons[12]?.value > 0.4) ||
            (gp.axes[7] !== undefined && gp.axes[7] < -0.5) ||
            (gp.axes[5] !== undefined && gp.axes.length > 5 && gp.axes[5] < -0.5) ||
            (gp.axes[9] !== undefined && Math.abs(gp.axes[9] - -1.0) < 0.15);

          const dpadDown =
            Boolean(buttons[13]) ||
            Boolean(gp.buttons[13]?.pressed) ||
            Boolean(gp.buttons[13]?.value > 0.4) ||
            (gp.axes[7] !== undefined && gp.axes[7] > 0.5) ||
            (gp.axes[5] !== undefined && gp.axes.length > 5 && gp.axes[5] > 0.5) ||
            (gp.axes[9] !== undefined && Math.abs(gp.axes[9] - 0.14) < 0.15);

          const dpadLeft =
            Boolean(buttons[14]) ||
            Boolean(gp.buttons[14]?.pressed) ||
            Boolean(gp.buttons[14]?.value > 0.4) ||
            (gp.axes[6] !== undefined && gp.axes[6] < -0.5) ||
            (gp.axes[4] !== undefined && gp.axes.length > 5 && gp.axes[4] < -0.5) ||
            (gp.axes[9] !== undefined && Math.abs(gp.axes[9] - 0.71) < 0.15);

          const dpadRight =
            Boolean(buttons[15]) ||
            Boolean(gp.buttons[15]?.pressed) ||
            Boolean(gp.buttons[15]?.value > 0.4) ||
            (gp.axes[6] !== undefined && gp.axes[6] > 0.5) ||
            (gp.axes[4] !== undefined && gp.axes.length > 5 && gp.axes[4] > 0.5) ||
            (gp.axes[9] !== undefined && Math.abs(gp.axes[9] - -0.43) < 0.15);

          // Nation select: left/right cycles teams (same layout, render() updates data)
          if (isNationSelectOpen && !isManagerSetupOpen) {
            const navThreshold = 200;
            const now = Date.now();
            if (now - lastNavTime > navThreshold) {
              if (dpadLeft || (gp.axes[0] ?? 0) < -0.6) {
                setNationSelectIndex((prev) => (prev + NATION_SELECT_TEAMS.length - 1) % NATION_SELECT_TEAMS.length);
                gameAudio.playCrispClick();
                lastNavTime = now;
                prevButtonsRef.current = buttons;
                requestAnimationFrame(pollGamepads);
                return;
              }
              if (dpadRight || (gp.axes[0] ?? 0) > 0.6) {
                setNationSelectIndex((prev) => (prev + 1) % NATION_SELECT_TEAMS.length);
                gameAudio.playCrispClick();
                lastNavTime = now;
                prevButtonsRef.current = buttons;
                requestAnimationFrame(pollGamepads);
                return;
              }
            }
          }

          const axisLeftX = gp.axes[0] ?? 0;
          const axisLeftY = gp.axes[1] ?? 0;
          const deadzone = 0.40; // Clean, robust deadzone prevents stick drift

          let dir: 'up' | 'down' | 'left' | 'right' | null = null;
          // Priority to D-Pad for high-precision cursor jumping
          if (dpadUp) dir = 'up';
          else if (dpadDown) dir = 'down';
          else if (dpadLeft) dir = 'left';
          else if (dpadRight) dir = 'right';
          else if (Math.abs(axisLeftX) > deadzone || Math.abs(axisLeftY) > deadzone) {
            // Dominant axis resolution on Left Stick prevents diagonal accidental jumps
            if (Math.abs(axisLeftX) >= Math.abs(axisLeftY)) {
              dir = axisLeftX > 0 ? 'right' : 'left';
            } else {
              dir = axisLeftY > 0 ? 'down' : 'up';
            }
          }

          if (dir) {
            const INITIAL_DELAY = 200; // snappy initial move delay
            const REPEAT_INTERVAL = 150; // smooth repeat throttle

            let shouldTrigger = false;
            if (activeDirRef.current !== dir) {
              activeDirRef.current = dir;
              dirStartTimeRef.current = time;
              lastRepeatTimeRef.current = time;
              shouldTrigger = true;
            } else {
              const heldDuration = time - dirStartTimeRef.current;
              if (
                heldDuration >= INITIAL_DELAY &&
                time - lastRepeatTimeRef.current >= REPEAT_INTERVAL
              ) {
                lastRepeatTimeRef.current = time;
                shouldTrigger = true;
              }
            }

            if (shouldTrigger) {
              const current = document.activeElement as HTMLElement | null;
              const target = getDirectionalTarget(dir);
              if (target && target !== current) {
                gameAudio.playHoverMicroTone();
                target.focus({ preventScroll: true });
                ensureTargetVisible(target);
              }
            }
          } else {
            activeDirRef.current = null;
            dirStartTimeRef.current = 0;
            lastRepeatTimeRef.current = 0;
          }

          // 4. Stable, linear Right Stick manual scrolling (Completely decoupled from focus changes!)
          const scrollAxisY = gp.axes[3] ?? 0; // Right stick Y
          if (Math.abs(scrollAxisY) > 0.18) {
            const scrollDelta = scrollAxisY * 15;
            const modal = getTopmostModal();
            let scrollContainer =
              modal?.querySelector<HTMLElement>('.overflow-y-auto') || modal;
            if (!scrollContainer) {
              scrollContainer = tabContentRef.current;
            }
            if (scrollContainer) {
              scrollContainer.scrollBy({ top: scrollDelta, behavior: 'auto' });
            }
          }

          // 5. Tab Navigation (LB: Index 4, RB: Index 5)
          const TABS: ('CENTRAL' | 'SQUAD' | 'SCOUTING' | 'OFFICE' | 'FRIENDLIES')[] = [
            'CENTRAL',
            'SQUAD',
            'SCOUTING',
            'OFFICE',
            'FRIENDLIES',
          ];
          const currentNavTab =
            activeTabRef.current === 'INBOX' ? 'OFFICE' : activeTabRef.current;
          if (isJustPressed(4)) {
            gameAudio.playCrispClick();
            const currIdx = TABS.indexOf(currentNavTab);
            const nextTab = TABS[(currIdx - 1 + TABS.length) % TABS.length];
            changeTab(nextTab);
          } else if (isJustPressed(5)) {
            gameAudio.playCrispClick();
            const currIdx = TABS.indexOf(currentNavTab);
            const nextTab = TABS[(currIdx + 1) % TABS.length];
            changeTab(nextTab);
          }

          // 6. Button B (Index 1: Back / Return / Cancel / Close modal)
          if (isJustPressed(1)) {
            handleGamepadBackRef.current();
          }

          // 7. Button A (Index 0) & Right Stick Click (R3 / Index 11): Select / Action / Confirm focused item
          if (isJustPressed(0) || isJustPressed(11)) {
            const active = document.activeElement as HTMLElement | null;
            if (active && active !== document.body && typeof active.click === 'function') {
              gameAudio.playCrispClick();
              active.click();
            } else {
              const focusables = getFocusableElements();
              if (focusables.length > 0) {
                const nearest = getNearestVisibleFocusable(focusables);
                gameAudio.playCrispClick();
                nearest.focus({ preventScroll: true });
                nearest.click();
              }
            }
          }

          prevButtonsRef.current = buttons;
        } else if (isGamepadConnected) {
          setIsGamepadConnected(false);
        }
      }

      animId = requestAnimationFrame(pollGamepad);
    };

    animId = requestAnimationFrame(pollGamepad);
    return () => cancelAnimationFrame(animId);
  }, [
    isGamepadConnected,
    changeTab,
    getDirectionalTarget,
    getFocusableElements,
    getNearestVisibleFocusable,
    ensureTargetVisible,
    getTopmostModal,
  ]);

  const inputRef = useInput(canvasRef, true, {
    width: canvasWidth,
    height: canvasHeight,
  });

  // Dynamic Opponent Calculations: Poached vs Active Dual-Nationals
  const getOpponentProfile = useCallback(
    (opp: FriendlyOpponent) => {
      const relevant = prospects.filter((p) =>
        opp.eligibleProspectIds.includes(p.id),
      );
      const poached = relevant.filter((p) => p.status === 'SIGNED');
      const activeForRival = relevant.filter((p) => p.status !== 'SIGNED');
      const penalty = Math.min(8, poached.length * 1.5);
      const minOvrFloor = currentFederation === 'USA' ? 62 : 72;
      const currentOvr = Math.max(minOvrFloor, Math.round((opp.baseOvr - penalty) * 10) / 10);
      return {
        ...opp,
        ovr: currentOvr,
        poached,
        activeForRival,
      };
    },
    [prospects, currentFederation],
  );

  // Sorted and Filtered Dual-Nationals Pool (Default: Highest OVR to Lowest)
  const displayedProspects = useMemo(() => {
    let list = [...prospects];
    if (scoutingFilter !== 'ALL') {
      list = list.filter((p) => {
        if (scoutingFilter === 'FWD') return ['ST', 'LW', 'RW'].includes(p.position);
        if (scoutingFilter === 'MID') return ['CM', 'CDM'].includes(p.position);
        if (scoutingFilter === 'DEF') return ['CB', 'LB', 'RB'].includes(p.position);
        if (scoutingFilter === 'GK') return p.position === 'GK';
        return true;
      });
    }

    list.sort((a, b) => {
      if (scoutingSort === 'POT_DESC') {
        return b.potential - a.potential;
      }
      if (scoutingSort === 'AGE_ASC') {
        return a.age - b.age;
      }
      if (scoutingSort === 'APPROACHED') {
        const aMeetings = meetingHistory[a.id]?.meetings || 0;
        const bMeetings = meetingHistory[b.id]?.meetings || 0;
        if ((aMeetings > 0) !== (bMeetings > 0)) return aMeetings > 0 ? -1 : 1;
        return (
          (meetingHistory[b.id]?.lastWeek || 0) - (meetingHistory[a.id]?.lastWeek || 0) ||
          bMeetings - aMeetings ||
          b.potential - a.potential
        );
      }
      return b.potential - a.potential;
    });

    return list;
  }, [prospects, scoutingSort, scoutingFilter, meetingHistory]);

  // Calculate Starting XI Average Overall Rating
  const squadRating = useMemo(() => {
    if (startingSquad.length === 0) return 78.0;
    const total = startingSquad.reduce((sum, p) => sum + p.ovr, 0);
    return Math.round((total / startingSquad.length) * 10) / 10;
  }, [startingSquad]);

  const chemistryLinks = useMemo(
    () =>
      getPitchChemistryLinks(startingSquad, currentFederation, {
        coords: FORMATIONS[activeFormation]?.coords || FORMATIONS['4-3-3'].coords,
        pairs: FORMATIONS[activeFormation]?.pairs || FORMATIONS['4-3-3'].pairs,
      } as PitchChemistryConfig),
    [startingSquad, currentFederation, activeFormation],
  );
  const chemistryScore = useMemo(
    () => getChemistryScore(chemistryLinks),
    [chemistryLinks],
  );
  // Effective harmony blends dressing-room morale with real on-pitch chemistry,
  // so red links actually drag the meter down instead of being cosmetic.
  const effectiveHarmony = Math.max(
    0,
    Math.min(100, Math.round(squadHarmony * 0.55 + chemistryScore * 0.45)),
  );
  const chemistryCounts = useMemo(
    () => ({
      green: chemistryLinks.filter((link) => link.color === 'green').length,
      yellow: chemistryLinks.filter((link) => link.color === 'yellow').length,
      red: chemistryLinks.filter((link) => link.color === 'red').length,
    }),
    [chemistryLinks],
  );
  const squadStars = getSquadStarRating(squadRating);

  // Keep Team Management pitch scaling in sync with viewport size.
  const [manageViewport, setManageViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1366,
    h: typeof window !== 'undefined' ? window.innerHeight : 768,
  }));
  useEffect(() => {
    const onResize = () => setManageViewport({w: window.innerWidth, h: window.innerHeight});
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Sync Score with Current Squad Rating (e.g. 78.5 rating = 785 points)
  useEffect(() => {
    if (gameState.status === 'PLAYING') {
      const scoreVal = Math.round(squadRating * 10);
      setGameState((prev) => ({
        ...prev,
        score: scoreVal,
        level: currentWeek,
      }));
    }
  }, [squadRating, currentWeek, gameState.status]);

  // Check Win / Loss Conditions
  // USA Olympic campaign goal is calibrated to raise squad rating to Olympic Gold caliber (~81.0 OVR)
  const targetRating = currentFederation === 'USA' ? 81.0 : (getConfig('targetSquadRating') as number);
  const maxWeeks = getConfig('maxWeeks') as number;

  // Team form drives the morale descriptions: ratings above target or a winning
  // streak count as overperforming expectations.
  const teamOverperforming =
    squadRating >= targetRating ||
    (friendlyMatchesPlayed >= 2 && friendlyWins / friendlyMatchesPlayed >= 0.6);

  const makeMoraleContext = (
    isStarter: boolean,
    isBench: boolean,
  ): MoraleContext => ({
    squadRating,
    targetRating,
    isStarter,
    isBench,
    teamOverperforming,
  });

  const bioMoraleContext = bioPlayer
    ? makeMoraleContext(
        startingSquad.some((p) => p.id === bioPlayer.id),
        benchSquad.some((p) => p.id === bioPlayer.id),
      )
    : null;

  useEffect(() => {
    if (gameState.status !== 'PLAYING') return;

    if (squadRating >= targetRating) {
      gameAudio.playVictoryFanfare();
      setGameState((prev) => ({...prev, status: 'VICTORY'}));
    } else if (currentWeek > maxWeeks) {
      gameAudio.playDefeatMotif();
      setGameState((prev) => ({...prev, status: 'GAME_OVER'}));
    }
  }, [squadRating, targetRating, currentWeek, maxWeeks, gameState.status]);

  // Friendly Opponents Pool (Morocco, Senegal, Congo, England, Spain, Italy, France, Germany)
  const activeOpponentsPool = useMemo(() => {
    return currentFederation === 'USA' ? FRIENDLY_OPPONENTS_USA : FRIENDLY_OPPONENTS;
  }, [currentFederation]);

  const campaignFixtures = useMemo(
    () =>
      activeOpponentsPool.map((opponent, index) => ({
        id: opponent.id,
        opponent,
        date: getFixtureDate(index),
      })),
    [activeOpponentsPool],
  );
  const todayFixture = campaignFixtures.find(
    (fixture) =>
      fixture.date === currentDate && !playedFixtureIds.includes(fixture.id),
  );
  const nextFixture = campaignFixtures.find(
    (fixture) =>
      !playedFixtureIds.includes(fixture.id) && fixture.date >= currentDate,
  );
  const campaignSystemEmails = systemEmails.filter(
    (email) => email.federation === currentFederation,
  );
  const unreadSystemEmailCount = campaignSystemEmails.filter(
    (email) => !email.read,
  ).length;

  const deliverDueNegotiationReplies = (date: string) => {
    const dueThreads = emailThreads.filter(
      (thread) =>
        thread.federation === currentFederation &&
        thread.status === 'WAITING' &&
        thread.replyDueDate !== undefined &&
        thread.replyDueDate <= date &&
        thread.pendingReply,
    );
    if (dueThreads.length === 0) return;

    const deliveries = new Map(
      dueThreads.map((thread) => {
        const reply = thread.pendingReply!;
        const interest = Math.max(
          5,
          Math.min(100, thread.interest + reply.interestDelta),
        );
        const patience = Math.max(
          0,
          Math.min(100, thread.patience + reply.patienceDelta),
        );
        const collapsed = patience <= 0;
        const recruitmentExpired =
          reply.finalAction === 'SIGN' && date >= RECRUITMENT_CUTOFF_DATE;
        const prospect = prospects.find(
          (item) => item.id === thread.prospectId,
        );
        const timeId = Date.now();
        const emails: NegotiationEmail[] = [
          {
            id: `${thread.id}_${timeId}_prospect_reply`,
            sender: prospect?.name || 'Player',
            body: recruitmentExpired
              ? 'We are interested, but the recruitment window has now closed. We cannot join this campaign.'
              : reply.prospectReaction,
            outgoing: false,
            week: getCalendarWeek(date),
            date,
          },
          {
            id: `${thread.id}_${timeId}_agent_reply`,
            sender: 'Football Agent',
            body: recruitmentExpired
              ? 'The response arrived after the June recruitment deadline, so the commitment cannot be registered.'
              : reply.agentReaction,
            outgoing: false,
            week: getCalendarWeek(date),
            date,
          },
        ];
        if (collapsed) {
          emails.push({
            id: `${thread.id}_${timeId}_closed`,
            sender: 'Football Agent',
            body: 'We have decided to pause these discussions for now. Our client will keep considering other international options.',
            outgoing: false,
            week: getCalendarWeek(date),
            date,
          });
        }
        return [
          thread.id,
          {
            emails,
            interest: collapsed ? Math.max(10, interest - 10) : interest,
            patience,
            phase: thread.phase === 1 ? 2 : 3,
            status:
              collapsed || reply.finalAction ? 'CLOSED' : 'OPEN',
            prospectId: thread.prospectId,
            collapsed,
            finalAction: reply.finalAction,
          },
        ] as const;
      }),
    );

    setEmailThreads((previous) =>
      previous.map((thread) => {
        const delivery = deliveries.get(thread.id);
        if (!delivery) return thread;
        return {
          ...thread,
          emails: [...thread.emails, ...delivery.emails],
          phase: delivery.phase,
          interest: delivery.interest,
          patience: delivery.patience,
          status: delivery.status,
          pendingReply: undefined,
          replyDueDate: undefined,
          updatedDate: date,
          updatedWeek: getCalendarWeek(date),
        };
      }),
    );

    const deliveredProspects = new Map(
      Array.from(deliveries.values()).map((delivery) => [
        delivery.prospectId,
        delivery,
      ]),
    );
    setProspects((previous) =>
      previous.map((prospect) => {
        const delivery = deliveredProspects.get(prospect.id);
        if (!delivery) return prospect;
        return {
          ...prospect,
          status:
            delivery.collapsed || delivery.finalAction === 'STALL'
              ? 'STALLED'
              : prospect.status,
          stalledWeeks:
            delivery.collapsed || delivery.finalAction === 'STALL'
              ? 2
              : prospect.stalledWeeks,
          interest: delivery.interest,
        };
      }),
    );

    dueThreads.forEach((thread) => {
      const delivery = deliveries.get(thread.id);
      if (!delivery) return;
      if (thread.id === activeThreadId) {
        const incomingEmails = delivery.emails.map((email) => ({
          speaker: email.sender,
          role: 'agent' as const,
          text: email.body,
        }));
        setNegotiationPhase(delivery.phase);
        setProspectInterest(delivery.interest);
        setProspectPatience(delivery.patience);
        setDialogueLog((previous) => [...previous, ...incomingEmails]);
      }
      if (delivery.finalAction === 'SIGN') {
        const prospect = prospects.find(
          (item) => item.id === delivery.prospectId,
        );
        if (prospect) executeContractSigning(prospect, date);
      } else if (delivery.finalAction === 'STALL') {
        const prospect = prospects.find(
          (item) => item.id === delivery.prospectId,
        );
        if (prospect) {
          setNewsFeed((previous) => [
            `⚽ ${prospect.name} wants to see the next friendly before deciding.`,
            ...previous.slice(0, 3),
          ]);
        }
        if (thread.id === activeThreadId) setActiveProspect(null);
      } else if (delivery.finalAction === 'CLOSE') {
        if (thread.id === activeThreadId) setActiveProspect(null);
      }
    });
  };

  const startScouting = (prospect: Prospect) => {
    if (currentDate >= RECRUITMENT_CUTOFF_DATE) return;
    if (getScoutStage(prospect) !== 'UNSCOUTED') return;

    gameAudio.playCrispClick();
    const {ovrDays, potDays} = getScoutTimings(prospect.ovr);
    const ovrDueDate = addCalendarDays(currentDate, ovrDays);
    const potDueDate = addCalendarDays(currentDate, potDays);

    setProspects((previous) =>
      previous.map((item) =>
        item.id === prospect.id
          ? {
              ...item,
              scoutStage: 'SCOUTING' as ScoutStage,
              scouted: false,
              scoutStartedDate: currentDate,
              ovrDueDate,
              potDueDate,
            }
          : item,
      ),
    );
    setSystemEmails((previous) => [
      {
        id: `scout_start_${currentFederation}_${prospect.id}_${currentDate}`,
        federation: currentFederation,
        sender: 'Scouting Network',
        subject: `Scouting assigned: ${prospect.name}`,
        body: `${prospect.name} (${prospect.club}) has been added to the watch list.\n\nInitial file: name, club, age, nationality and background only. The overall rating report is expected on ${formatCalendarDate(ovrDueDate, true)}, followed by the full dossier with potential on ${formatCalendarDate(potDueDate, true)}.`,
        date: currentDate,
        read: false,
      },
      ...previous,
    ]);
    setNewsFeed((previous) => [
      `🔭 Scouting assignment opened on ${prospect.name} (${prospect.club}). Initial report due ${formatCalendarDate(ovrDueDate)}.`,
      ...previous.slice(0, 4),
    ]);
  };

  const deliverScoutingReports = (date: string) => {
    const ovrReady = prospects.filter(
      (prospect) =>
        prospect.scoutStage === 'SCOUTING' &&
        prospect.ovrDueDate &&
        prospect.ovrDueDate <= date,
    );
    const dossierReady = prospects.filter(
      (prospect) =>
        prospect.scoutStage === 'OVR_READY' &&
        prospect.potDueDate &&
        prospect.potDueDate <= date,
    );
    if (ovrReady.length === 0 && dossierReady.length === 0) return;

    setProspects((previous) =>
      previous.map((prospect) => {
        if (
          prospect.scoutStage === 'SCOUTING' &&
          prospect.ovrDueDate &&
          prospect.ovrDueDate <= date
        ) {
          return {...prospect, scoutStage: 'OVR_READY' as ScoutStage};
        }
        if (
          prospect.scoutStage === 'OVR_READY' &&
          prospect.potDueDate &&
          prospect.potDueDate <= date
        ) {
          return {...prospect, scoutStage: 'SCOUTED' as ScoutStage, scouted: true};
        }
        return prospect;
      }),
    );

    const newEmails: CampInboxEmail[] = [
      ...ovrReady.map((prospect) => ({
        id: `scout_ovr_${currentFederation}_${prospect.id}_${date}`,
        federation: currentFederation,
        sender: 'Scouting Network',
        subject: `Overall report: ${prospect.name}`,
        body: `Scouting of ${prospect.name} (${prospect.club}) is complete.\n\nOVERALL: ${prospect.ovr}\n\nPotential analysis is still in progress. The full dossier arrives on ${formatCalendarDate(prospect.potDueDate || date, true)}.`,
        date,
        read: false,
      })),
      ...dossierReady.map((prospect) => ({
        id: `scout_pot_${currentFederation}_${prospect.id}_${date}`,
        federation: currentFederation,
        sender: 'Scouting Network',
        subject: `Full dossier: ${prospect.name}`,
        body: `The full scouting dossier for ${prospect.name} (${prospect.club}) is ready.\n\nOVERALL: ${prospect.ovr}\nPOTENTIAL: ${prospect.potential}\n\nYou can now open contract discussions.`,
        date,
        read: false,
      })),
    ];
    setSystemEmails((previous) => [...newEmails, ...previous]);
    setNewsFeed((previous) => [
      ...ovrReady.map(
        (prospect) =>
          `📋 Overall report in: ${prospect.name} is rated ${prospect.ovr} OVR. Potential analysis continues.`,
      ),
      ...dossierReady.map(
        (prospect) =>
          `🗂️ Full dossier in: ${prospect.name} — ${prospect.ovr} OVR / ${prospect.potential} POT.`,
      ),
      ...previous.slice(0, 5),
    ].slice(0, 6));
  };

  const stopCalendarAutoSkip = () => {
    calendarAutoSkipRef.current = false;
    if (calendarTimerRef.current !== null) {
      window.clearTimeout(calendarTimerRef.current);
      calendarTimerRef.current = null;
    }
    setIsCalendarSimulating(false);
  };

  const stepCalendarDay = () => {
    if (!calendarAutoSkipRef.current) return;
    if (returnToInboxForPendingEmail()) {
      stopCalendarAutoSkip();
      return;
    }
    const fixtureNow = campaignFixtures.find(
      (fixture) =>
        fixture.date === currentDate &&
        !playedFixtureIds.includes(fixture.id),
    );
    if (fixtureNow) {
      stopCalendarAutoSkip();
      setSelectedOpponent(fixtureNow.opponent);
      setActiveTab('FRIENDLIES');
      gameAudio.playConfirmSelect();
      return;
    }

    const nextDate = addCalendarDays(currentDate, 1);
    const scoutingEmailDue = prospects.some(
      (prospect) =>
        (prospect.scoutStage === 'SCOUTING' &&
          prospect.ovrDueDate !== undefined &&
          prospect.ovrDueDate <= nextDate) ||
        (prospect.scoutStage === 'OVR_READY' &&
          prospect.potDueDate !== undefined &&
          prospect.potDueDate <= nextDate),
    );
    const replyEmailDue = emailThreads.some(
      (thread) =>
        thread.federation === currentFederation &&
        thread.status === 'WAITING' &&
        thread.replyDueDate !== undefined &&
        thread.replyDueDate <= nextDate &&
        thread.pendingReply,
    );
    const resolutionDue = systemEmails.some(
      (email) =>
        email.federation === currentFederation &&
        email.resolutionPending &&
        email.resolutionDueDate &&
        email.resolutionDueDate <= nextDate,
    );
    const fixtureOnNextDate = campaignFixtures.some(
      (fixture) =>
        fixture.date === nextDate &&
        !playedFixtureIds.includes(fixture.id),
    );
    const stopOnNextDate =
      scoutingEmailDue || replyEmailDue || resolutionDue || fixtureOnNextDate;

    const nextWeek = getCalendarWeek(nextDate);
    if (nextWeek > currentWeek) {
      const formationConfig = FORMATIONS[activeFormation] || FORMATIONS['4-3-3'];
      const {squad: trainedSquad} = applyChemistryTraining(
        startingSquad,
        formationConfig.pairs,
        1,
        true,
      );
      if (trainedSquad !== startingSquad) {
        setStartingSquad(trainedSquad);
      }
    }

    setCurrentDate(nextDate);
    setCurrentWeek(nextWeek);
    setGameState((previous) => ({
      ...previous,
      level: getCalendarWeek(nextDate),
    }));
    setSelectedOpponent(
      campaignFixtures.find(
        (fixture) =>
          !playedFixtureIds.includes(fixture.id) &&
          fixture.date >= nextDate,
      )?.opponent || activeOpponentsPool[0],
    );
    deliverDueNegotiationReplies(nextDate);
    deliverScoutingReports(nextDate);
    setSystemEmails((previous) =>
      previous.map((email) =>
        email.federation === currentFederation &&
        email.resolutionPending &&
        email.resolutionDueDate &&
        email.resolutionDueDate <= nextDate
          ? {
              ...email,
              date: nextDate,
              read:
                activeTab === 'INBOX' &&
                selectedCampEmailId === email.id,
              resolutionPending: false,
            }
          : email,
      ),
    );
    setCalendarTick((tick) => tick + 1);

    if (stopOnNextDate) {
      stopCalendarAutoSkip();
      if (scoutingEmailDue || replyEmailDue) gameAudio.playPowerupChime();
      return;
    }
    calendarTimerRef.current = window.setTimeout(
      () => stepCalendarFnRef.current(),
      520,
    );
  };
  stepCalendarFnRef.current = stepCalendarDay;

  // Auto-stop fast-forward if an unexpected email arrives mid-skip (dilemma / complaint / defection)
  useEffect(() => {
    const ids = systemEmails
      .filter((email) => email.federation === currentFederation)
      .map((email) => email.id);
    const known = new Set(calendarKnownEmailIdsRef.current);
    const newEmailArrived = ids.some((id) => !known.has(id));
    calendarKnownEmailIdsRef.current = ids;
    if (newEmailArrived && calendarAutoSkipRef.current) {
      stopCalendarAutoSkip();
      gameAudio.playPowerupChime();
    }
  }, [systemEmails, currentFederation]);

  const handleCalendarAdvanceClick = () => {
    if (calendarAutoSkipRef.current) {
      stopCalendarAutoSkip();
      gameAudio.playCrispClick();
      return;
    }
    if (returnToInboxForPendingEmail()) return;
    const fixtureNow = campaignFixtures.find(
      (fixture) =>
        fixture.date === currentDate &&
        !playedFixtureIds.includes(fixture.id),
    );
    if (fixtureNow) {
      gameAudio.playConfirmSelect();
      setSelectedOpponent(fixtureNow.opponent);
      setActiveTab('FRIENDLIES');
      return;
    }
    gameAudio.playCrispClick();
    calendarAutoSkipRef.current = true;
    setIsCalendarSimulating(true);
    stepCalendarFnRef.current();
  };

  // =========================================================================
  // PERSISTENCE: versioned autosaves + 3 manual save slots
  // =========================================================================
  const liveCampaignRef = useRef({
    currentFederation,
    managerProfiles,
    activeFormation,
    selectedTactic,
    startingSquad,
    benchSquad,
    standbySquad,
    prospects,
    currentWeek,
    currentDate,
    playedFixtureIds,
    playedFixtureResults,
    developmentHighlights,
    squadHarmony,
    friendlyWins,
    friendlyMatchesPlayed,
    meetingHistory,
    newsFeed,
    emailThreads,
    systemEmails,
    weeklyTraining,
  });
  liveCampaignRef.current = {
    currentFederation,
    managerProfiles,
    activeFormation,
    selectedTactic,
    startingSquad,
    benchSquad,
    standbySquad,
    prospects,
    currentWeek,
    currentDate,
    playedFixtureIds,
    playedFixtureResults,
    developmentHighlights,
    squadHarmony,
    friendlyWins,
    friendlyMatchesPlayed,
    meetingHistory,
    newsFeed,
    emailThreads,
    systemEmails,
    weeklyTraining,
  };

  const buildCampaignSnapshot = (): CampaignSnapshot => {
    const s = liveCampaignRef.current;
    const profile = s.managerProfiles[s.currentFederation];
    const chemistryTraining: Record<string, number> = {};
    [...s.startingSquad, ...s.benchSquad, ...s.standbySquad].forEach((player) => {
      Object.assign(chemistryTraining, player.chemistryTraining || {});
    });
    return {
      federation: s.currentFederation as FederationCode,
      managerName: profile?.name || '',
      managerAvatarKey: profile?.avatarKey || '',
      activeFormation: s.activeFormation,
      selectedTactic: s.selectedTactic,
      startingSquad: s.startingSquad,
      benchSquad: s.benchSquad,
      standbySquad: s.standbySquad,
      prospects: s.prospects,
      currentWeek: s.currentWeek,
      currentDate: s.currentDate,
      playedFixtureIds: s.playedFixtureIds,
      playedFixtureResults: s.playedFixtureResults,
      developmentHighlights: s.developmentHighlights,
      squadHarmony: s.squadHarmony,
      friendlyWins: s.friendlyWins,
      friendlyMatchesPlayed: s.friendlyMatchesPlayed,
      meetingHistory: s.meetingHistory,
      newsFeed: s.newsFeed,
      emailThreads: s.emailThreads.filter((t) => t.federation === s.currentFederation),
      systemEmails: s.systemEmails.filter((e) => e.federation === s.currentFederation),
      chemistryTraining,
      weeklyTraining: s.weeklyTraining,
    };
  };

  const writeAutosave = (): CampaignSave | null => {
    if (gameStateRef.current.status !== 'PLAYING') return null;
    const slot = autosaveSlotFor(liveCampaignRef.current.currentFederation as FederationCode);
    const saved = saveCampaign(slot, buildCampaignSnapshot(), {setLastPlayed: true});
    if (saved) refreshSaveIndex();
    return saved;
  };

  // Debounced autosave after any meaningful campaign change.
  useEffect(() => {
    if (gameState.status !== 'PLAYING') return;
    const timer = window.setTimeout(() => {
      writeAutosave();
    }, 900);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    gameState.status,
    currentFederation,
    currentDate,
    currentWeek,
    startingSquad,
    benchSquad,
    standbySquad,
    prospects,
    squadHarmony,
    friendlyWins,
    friendlyMatchesPlayed,
    emailThreads,
    systemEmails,
    playedFixtureIds,
    playedFixtureResults,
    developmentHighlights,
    meetingHistory,
    newsFeed,
    activeFormation,
    selectedTactic,
    managerProfiles,
    weeklyTraining,
  ]);

  // Final autosave before tab close / refresh.
  useEffect(() => {
    const onBeforeUnload = () => {
      if (gameStateRef.current.status === 'PLAYING') {
        writeAutosave();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyCampaignSnapshot = (snap: CampaignSnapshot, slotId?: SlotId) => {
    stopCalendarAutoSkip();
    const fed: 'NIGERIA' | 'USA' = snap.federation === 'USA' ? 'USA' : 'NIGERIA';
    const training = snap.chemistryTraining || {};
    const hydrateSquad = (players: any[] = []) =>
      players.map((p) =>
        p.chemistryTraining ? p : {...p, chemistryTraining: {...training}},
      );

    setCurrentFederation(fed);
    setManagerProfiles((prev) => ({
      ...prev,
      [fed]: {
        name: snap.managerName || prev[fed].name,
        avatarKey: snap.managerAvatarKey || prev[fed].avatarKey,
      },
    }));
    setActiveFormation(
      (FORMATIONS[snap.activeFormation as FormationId]
        ? snap.activeFormation
        : '4-3-3') as FormationId,
    );
    setSelectedTactic(snap.selectedTactic || 'PRESS');
    setStartingSquad(hydrateSquad(snap.startingSquad));
    setBenchSquad(hydrateSquad(snap.benchSquad));
    setStandbySquad(hydrateSquad(snap.standbySquad));
    setProspects(snap.prospects || []);
    setCurrentWeek(snap.currentWeek || 1);
    setCurrentDate(snap.currentDate || SEASON_START_DATE);
    setPlayedFixtureIds(snap.playedFixtureIds || []);
    setPlayedFixtureResults(snap.playedFixtureResults || {});
    setDevelopmentHighlights(snap.developmentHighlights || []);
    setSquadHarmony(snap.squadHarmony ?? (fed === 'USA' ? 88 : 85));
    setFriendlyWins(snap.friendlyWins || 0);
    setFriendlyMatchesPlayed(snap.friendlyMatchesPlayed || 0);
    setMeetingHistory(snap.meetingHistory || {});
    setNewsFeed(snap.newsFeed || []);
    setEmailThreads(snap.emailThreads || []);
    setSystemEmails(snap.systemEmails || []);
    const loadedWeek = snap.currentWeek || 1;
    setWeeklyTraining({
      week: loadedWeek,
      sessions: snap.weeklyTraining?.week === loadedWeek ? snap.weeklyTraining.sessions || {} : {},
    });
    setIsTrainingOpen(false);
    setSelectedTrainingPlayerId(null);
    setSelectedOpponent(
      (fed === 'USA' ? FRIENDLY_OPPONENTS_USA : FRIENDLY_OPPONENTS)[0],
    );
    setActiveProspect(null);
    setActiveThreadId(null);
    setSelectedCampEmailId(null);
    setActiveDilemma(null);
    setBioPlayer(null);
    setSelectedSquadPlayerId(null);
    setMatchPhase('SETUP');
    setFullMatchResult(null);
    setActiveTab('CENTRAL');
    setIsStartMenuOpen(false);
    setIsNationSelectOpen(false);
    setIsManagerSetupOpen(false);
    setIsSaveMenuOpen(false);
    setPendingFederation(null);

    const squad = snap.startingSquad || [];
    const score =
      squad.length > 0
        ? Math.round(
            (squad.reduce((sum, p) => sum + (p.ovr || 0), 0) / squad.length) * 10,
          )
        : fed === 'USA'
          ? 715
          : 785;
    setGameState({status: 'PLAYING', score, level: snap.currentWeek || 1});

    campaignsRef.current[fed] = {
      ...campaignsRef.current[fed],
      startingSquad: snap.startingSquad || [],
      benchSquad: snap.benchSquad || [],
      standbySquad: snap.standbySquad || [],
      prospects: snap.prospects || [],
      currentWeek: snap.currentWeek || 1,
      currentDate: snap.currentDate || SEASON_START_DATE,
      playedFixtureIds: snap.playedFixtureIds || [],
      playedFixtureResults: snap.playedFixtureResults || {},
      developmentHighlights: snap.developmentHighlights || [],
      squadHarmony: snap.squadHarmony ?? 85,
      friendlyWins: snap.friendlyWins || 0,
      friendlyMatchesPlayed: snap.friendlyMatchesPlayed || 0,
      meetingHistory: snap.meetingHistory || {},
      newsFeed: snap.newsFeed || [],
      managerName: snap.managerName || '',
      managerAvatarKey: snap.managerAvatarKey || '',
      isInitialized: true,
    };

    if (slotId) setLastPlayed(slotId);
    refreshSaveIndex();
    gameAudio.playConfirmSelect();
    if (sdk) sdk.startGame();
  };

  const saveToManualSlot = (slotId: SlotId) => {
    const saved = saveCampaign(slotId, buildCampaignSnapshot(), {setLastPlayed: true});
    if (saved) {
      refreshSaveIndex();
      showSaveToast(`Saved to ${slotId.replace('_', ' ')}`);
      gameAudio.playPowerupChime();
    } else {
      showSaveToast('Save failed — browser storage unavailable or full.');
      gameAudio.playErrorBuzz();
    }
  };

  const loadFromSlot = (slotId: SlotId) => {
    const save = loadSave(slotId);
    if (!save) {
      showSaveToast('Save slot is empty or incompatible.');
      gameAudio.playErrorBuzz();
      return;
    }
    applyCampaignSnapshot(save.snapshot, slotId);
    showSaveToast(`Loaded ${save.meta.federation === 'USA' ? 'USA' : 'Nigeria'} career`);
  };

  useEffect(
    () => () => {
      calendarAutoSkipRef.current = false;
      if (calendarTimerRef.current !== null)
      if (calendarTimerRef.current !== null) {
        window.clearTimeout(calendarTimerRef.current);
      }
    },
    [],
  );

  // Initializing Game / Restart
  const initGame = useCallback((targetNation?: 'NIGERIA' | 'USA', managerProfileOverride?: {name: string; avatarKey: string}) => {
    const nation = targetNation || currentFederation;
    setCurrentFederation(nation);
    const activeManagerProfile = managerProfileOverride || managerProfiles[nation];
    const managerName = (activeManagerProfile?.name || '').trim() || (nation === 'USA' ? 'USA Manager' : 'Nigeria Manager');
    const managerAvatarKey = activeManagerProfile?.avatarKey || (nation === 'USA' ? 'coach_us_1' : 'coach_ng_1');
    setManagerProfiles((prev) => ({...prev, [nation]: {name: managerName, avatarKey: managerAvatarKey}}));

    if (nation === 'USA') {
      setStartingSquad(INITIAL_STARTING_XI_USA);
      setBenchSquad(INITIAL_BENCH_PLAYERS_USA);
      setStandbySquad(INITIAL_STANDBY_PLAYERS_USA);
      setProspects(INITIAL_PROSPECTS_USA);
      setSelectedOpponent(FRIENDLY_OPPONENTS_USA[0]);
      setNewsFeed([
        '🇺🇸 US Soccer confirms Olympic Camp readiness: "Road to Olympic Gold begins!"',
        '⭐ Cavan Sullivan, Neil Pierre, Peyton Miller, Mathis Albert & Justin Ellis anchor the cap-locked U-23 Olympic core.',
        '🧤 Giorgio De Marzi (19, 59/82 GK, AS Roma) recruited on Standby with 0 caps — active defection risk to Italy 🇮🇹 until capped!',
        '⚡ Liam West (RW, FC Copenhagen) & light-skinned short hair prospect core scouted!',
      ]);
    } else {
      setStartingSquad(INITIAL_STARTING_XI);
      setBenchSquad(INITIAL_BENCH_PLAYERS);
      setStandbySquad(INITIAL_STANDBY_PLAYERS);
      setProspects(INITIAL_PROSPECTS);
      setSelectedOpponent(FRIENDLY_OPPONENTS[0]);
      setNewsFeed([
        '🇳🇬 NFF confirms Abuja Camp readiness: "The Eagle Scout (2027) era begins!"',
        '🧤 Technical Command sets camp in Abuja: All 26 registered Super Eagles report for duty!',
        '⚡ Akor Adams, Benjamin Fredrick and Bright Orban join national camp in fine form!',
        '📋 Target: 88.0+ Squad Rating to conquer the world stage.',
      ]);
    }

    setCurrentWeek(1);
    setCurrentDate(SEASON_START_DATE);
    setPlayedFixtureIds([]);
    setPlayedFixtureResults({});
    setDevelopmentHighlights([]);
    stopCalendarAutoSkip();
    setEmailThreads((previous) =>
      previous.filter((thread) => thread.federation !== nation),
    );
    setSystemEmails((previous) => [
      ...previous.filter((email) => email.federation !== nation),
      {
        id: `${nation}_season_briefing`,
        federation: nation,
        sender: nation === 'USA' ? 'US Soccer Secretariat' : 'NFF Secretariat',
        subject: 'June Camp Briefing',
        body: `Welcome to camp, ${managerName}. The recruitment window runs through June 30. Daily correspondence and scheduled fixtures are managed from Central. Your first fixtures begin July 1.`,
        date: SEASON_START_DATE,
        read: true,
      },
    ]);
    setSquadHarmony(nation === 'USA' ? 88 : 85);
    setActiveTab('CENTRAL');
    setActiveProspect(null);
    setActiveThreadId(null);
    setSelectedCampEmailId(null);
    setNegotiationPhase(1);
    setProspectPatience(100);
    setFriendlyWins(0);
    setFriendlyMatchesPlayed(0);
    setMeetingHistory({});
    setCelebrationProspect(null);
    setActiveDilemma(null);
    setDilemmaResolutionFeedback(null);
    setBioPlayer(null);
    setSelectedSquadPlayerId(null);
    setMatchPhase('SETUP');
    setFullMatchResult(null);
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    setIsNationSelectOpen(false);
    setIsManagerSetupOpen(false);
    setIsStartMenuOpen(false);
    setPendingFederation(null);

    setGameState({
      status: 'PLAYING',
      score: nation === 'USA' ? 715 : 785,
      level: 1,
    });

    gameAudio.playConfirmSelect();
    if (sdk) {
      sdk.startGame();
    }
  }, [currentFederation, sdk]);

  // Seamless Campaign Switcher (Preserves 100% of both Nigeria and USA campaign states)
  const switchCampaign = useCallback(
    (targetFederation: 'NIGERIA' | 'USA') => {
      stopCalendarAutoSkip();
      // 1. Snapshot current active campaign
      campaignsRef.current[currentFederation] = {
        ...campaignsRef.current[currentFederation],
        startingSquad,
        benchSquad,
        standbySquad,
        prospects,
        currentWeek,
        currentDate,
        playedFixtureIds,
        playedFixtureResults,
        developmentHighlights,
        squadHarmony,
        friendlyWins,
        friendlyMatchesPlayed,
        meetingHistory,
        newsFeed,
        managerName: managerProfiles[currentFederation]?.name || '',
        managerAvatarKey: managerProfiles[currentFederation]?.avatarKey || (currentFederation === 'USA' ? 'coach_us_1' : 'coach_ng_1'),
        isInitialized: true,
      };

      // 2. Load target campaign
      const targetData = campaignsRef.current[targetFederation];
      setCurrentFederation(targetFederation);
      setManagerProfiles((prev) => ({
        ...prev,
        [targetFederation]: {
          name: targetData.managerName || prev[targetFederation].name,
          avatarKey: targetData.managerAvatarKey || prev[targetFederation].avatarKey,
        },
      }));
      setStartingSquad(targetData.startingSquad);
      setBenchSquad(targetData.benchSquad);
      setStandbySquad(targetData.standbySquad);
      setProspects(targetData.prospects);
      setCurrentWeek(targetData.currentWeek);
      setCurrentDate(targetData.currentDate);
      setPlayedFixtureIds(targetData.playedFixtureIds);
      setPlayedFixtureResults(targetData.playedFixtureResults);
      setDevelopmentHighlights(targetData.developmentHighlights);
      setSquadHarmony(targetData.squadHarmony);
      setFriendlyWins(targetData.friendlyWins);
      setFriendlyMatchesPlayed(targetData.friendlyMatchesPlayed);
      setMeetingHistory(targetData.meetingHistory);
      setNewsFeed(targetData.newsFeed);

      const targetOpponents =
        targetFederation === 'USA' ? FRIENDLY_OPPONENTS_USA : FRIENDLY_OPPONENTS;
      setSelectedOpponent(targetOpponents[0]);

      setActiveProspect(null);
      setActiveThreadId(null);
      setSelectedCampEmailId(null);
      setActiveDilemma(null);
      setDilemmaResolutionFeedback(null);
      setBioPlayer(null);
      setSelectedSquadPlayerId(null);
      setMatchPhase('SETUP');
      setFullMatchResult(null);
      setIsNationSelectOpen(false);

      const currentScore = Math.round(
        (targetData.startingSquad.reduce((sum, p) => sum + p.ovr, 0) /
          targetData.startingSquad.length) *
          10,
      );

      setGameState({
        status: 'PLAYING',
        score: currentScore,
        level: targetData.currentWeek,
      });

      gameAudio.playConfirmSelect();
      if (sdk) {
        sdk.startGame();
      }
    },
    [
      currentFederation,
      startingSquad,
      benchSquad,
      standbySquad,
      prospects,
      currentWeek,
      currentDate,
      playedFixtureIds,
      playedFixtureResults,
      developmentHighlights,
      squadHarmony,
      friendlyWins,
      friendlyMatchesPlayed,
      meetingHistory,
      newsFeed,
      managerProfiles,
      sdk,
    ],
  );

  const handleSplashAdvance = useCallback(() => {
    if (splashAdvanceLockRef.current) return;
    if (isNationSelectOpen || isStartMenuOpen || isManagerSetupOpen) return;
    if (gameStateRef.current.status !== 'START') return;
    splashAdvanceLockRef.current = true;
    window.setTimeout(() => {
      splashAdvanceLockRef.current = false;
    }, 350);
    setHasLeftSplash(true);
    gameAudio.playConfirmSelect();
    setStartMenuSelection(
      campaignsRef.current[currentFederation]?.isInitialized ? 'CONTINUE' : 'NEW',
    );
    setIsStartMenuOpen(true);
  }, [currentFederation, isNationSelectOpen, isStartMenuOpen, isManagerSetupOpen]);



  const renderNationSelect = useCallback((index: number) => {
    const count = NATION_SELECT_TEAMS.length;
    const safeIndex = ((index % count) + count) % count;
    setNationSelectIndex(safeIndex);
  }, []);

  const openNationSelect = useCallback(() => {
    gameAudio.playCrispClick();
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    setIsStartMenuOpen(false);
    setIsManagerSetupOpen(false);
    setPendingFederation(null);
    setGameState((prev) => ({...prev, status: 'START'}));
    // Spec/example starts at Nigeria.
    setNationSelectIndex(0);
    setIsNationSelectOpen(true);
  }, []);

  const openManagerSetup = useCallback((targetNation: 'NIGERIA' | 'USA') => {
    gameAudio.playConfirmSelect();
    setPendingFederation(targetNation);
    setIsNationSelectOpen(false);
    setIsManagerSetupOpen(true);
  }, []);

  const confirmManagerSetup = useCallback(() => {
    if (!pendingFederation) return;
    const profile = managerProfiles[pendingFederation];
    const trimmedName = profile.name.trim();
    const safeName = trimmedName.length > 0 ? trimmedName : (pendingFederation === 'USA' ? 'USA Manager' : 'Nigeria Manager');
    const nextProfile = {name: safeName, avatarKey: profile.avatarKey};
    setManagerProfiles((prev) => ({...prev, [pendingFederation]: nextProfile}));
    campaignsRef.current[pendingFederation] = {
      ...campaignsRef.current[pendingFederation],
      managerName: nextProfile.name,
      managerAvatarKey: nextProfile.avatarKey,
      isInitialized: true,
    };
    setIsManagerSetupOpen(false);
    setPendingFederation(null);
    initGame(pendingFederation, nextProfile);
  }, [pendingFederation, managerProfiles, initGame]);

  // Autoplay support
  const hasAutoplayed = useRef(false);
  useEffect(() => {
    if (
      !hasAutoplayed.current &&
      new URLSearchParams(window.location.search).has('autoplay')
    ) {
      hasAutoplayed.current = true;
      initGame();
    }
  }, [initGame]);

  // Report lifecycle events to SDK
  usePlaygroundGameLifecycle(gameState, sdk);

  // Keyboard navigation & Esc key handling for shared menu + Any-Key Start & Fullscreen
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Start Screen: Press any key to advance to Career Menu
      if (gameStateRef.current.status === 'START') {
        if (isNationSelectOpen && !isManagerSetupOpen) {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            e.stopPropagation();
            setNationSelectIndex((prev) => (prev + NATION_SELECT_TEAMS.length - 1) % NATION_SELECT_TEAMS.length);
            gameAudio.playCrispClick();
            return;
          }
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            e.stopPropagation();
            setNationSelectIndex((prev) => (prev + 1) % NATION_SELECT_TEAMS.length);
            gameAudio.playCrispClick();
            return;
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            gameAudio.playCrispClick();
            setIsNationSelectOpen(false);
            if (gameStateRef.current.status !== 'PLAYING') {
              setIsStartMenuOpen(true);
            }
            return;
          }
          if (e.key === 'Enter' || e.key === ' ') {
            // Let focused inputs/buttons handle typing and activation naturally; otherwise confirm selected nation.
            const target = e.target as HTMLElement | null;
            const targetTag = target?.tagName;
            const isEditable =
              targetTag === 'INPUT' ||
              targetTag === 'TEXTAREA' ||
              targetTag === 'SELECT' ||
              Boolean(target?.isContentEditable);
            if (targetTag !== 'BUTTON' && !isEditable) {
              e.preventDefault();
              e.stopPropagation();
              const selected = NATION_SELECT_TEAMS[((nationSelectIndex % NATION_SELECT_TEAMS.length) + NATION_SELECT_TEAMS.length) % NATION_SELECT_TEAMS.length];
              if (selected) openManagerSetup(selected.key);
            }
            return;
          }
          return;
        }
        if (!isNationSelectOpen && !isStartMenuOpen && !isManagerSetupOpen) {
          handleSplashAdvance();
        }
        return;
      }

      // Fullscreen shortcut ('F' or 'f' when not typing in text field)
      if (e.key === 'f' || e.key === 'F') {
        const targetTag = (e.target as HTMLElement)?.tagName;
        if (targetTag !== 'INPUT' && targetTag !== 'TEXTAREA') {
          toggleFullscreen();
          return;
        }
      }

      // Nation select overlay while playing: arrows switch team, Esc closes.
      if (isNationSelectOpen && !isManagerSetupOpen && gameStateRef.current.status === 'PLAYING') {
        if (e.key === 'ArrowLeft') {
          e.preventDefault(); e.stopPropagation();
          setNationSelectIndex((prev) => (prev + NATION_SELECT_TEAMS.length - 1) % NATION_SELECT_TEAMS.length);
          gameAudio.playCrispClick();
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault(); e.stopPropagation();
          setNationSelectIndex((prev) => (prev + 1) % NATION_SELECT_TEAMS.length);
          gameAudio.playCrispClick();
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault(); e.stopPropagation();
          gameAudio.playCrispClick();
          setIsNationSelectOpen(false);
          return;
        }
      }

      // Keyboard Arrow Keys 2D Spatial Navigation (matching controller D-Pad)
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && gameStateRef.current.status === 'PLAYING') {
        const targetTag = (e.target as HTMLElement)?.tagName;
        if (targetTag !== 'INPUT' && targetTag !== 'TEXTAREA') {
          e.preventDefault();
          const dir =
            e.key === 'ArrowUp'
              ? 'up'
              : e.key === 'ArrowDown'
              ? 'down'
              : e.key === 'ArrowLeft'
              ? 'left'
              : 'right';
          const target = getDirectionalTarget(dir);
          const current = document.activeElement as HTMLElement | null;
          if (target && target !== current) {
            gameAudio.playHoverMicroTone();
            target.focus({ preventScroll: true });
            ensureTargetVisible(target);
          }
          return;
        }
      }

      if (e.key === 'Escape') {
        handleGamepadBackRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    celebrationProspect,
    activeProspect,
    isHowToPlayOpen,
    initGame,
    toggleFullscreen,
    getDirectionalTarget,
    isNationSelectOpen,
    isStartMenuOpen,
    isManagerSetupOpen,
    handleSplashAdvance,
    nationSelectIndex,
    openManagerSetup,
  ]);

  // Main Canvas Render Loop (renders atmospheric tactical animations & background)
  const draw = (ctx: CanvasRenderingContext2D) => {
    prepareCanvas(ctx, canvasWidth, canvasHeight);

    // Draw manager office backdrop
    drawBackground(
      ctx,
      assets['office_background'],
      canvasWidth,
      canvasHeight,
      currentFederation === 'USA' ? '#081426' : '#062817',
    );

    // Subtle tactical pitch scanline or subtle glowing pitch board
    ctx.save();
    ctx.fillStyle = currentFederation === 'USA' ? 'rgba(30, 58, 138, 0.08)' : 'rgba(0, 135, 81, 0.08)';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    // Vignette
    const gradient = ctx.createRadialGradient(
      canvasWidth / 2,
      canvasHeight / 2,
      200,
      canvasWidth / 2,
      canvasHeight / 2,
      canvasWidth * 0.7,
    );
    gradient.addColorStop(0, 'rgba(0, 0, 0, 0)');
    gradient.addColorStop(1, currentFederation === 'USA' ? 'rgba(2, 6, 23, 0.8)' : 'rgba(0, 20, 10, 0.75)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    ctx.restore();
  };

  const update = (deltaTime: number) => {
    if (gameState.status !== 'PLAYING' || isGameMenuOpen) return;
    void deltaTime;
  };

  const updateRef = useRef(update);
  const drawRef = useRef(draw);
  updateRef.current = update;
  drawRef.current = draw;

  useEffect(() => {
    let raf = 0;
    const loop = (time: number) => {
      // Global Cancel / Pause input
      if (inputRef.current) {
        const cancelPressed = inputRef.current.actions.cancel;
        if (cancelPressed && !lastCancelRef.current) {
          if (gameStateRef.current.status === 'PLAYING') {
            setIsGameMenuOpen((prev) => !prev);
          } else if (gameStateRef.current.status === 'START') {
            void exitChat({});
          }
        }
        lastCancelRef.current = cancelPressed;
      }

      stepperRef.current?.(time, (dt) => updateRef.current(dt));

      const ctx = canvasRef.current?.getContext('2d');
      if (ctx) drawRef.current(ctx);

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [exitChat, inputRef]);

  // EXECUTE NATIONALITY DEFECTION (Before 3 caps)
  const executeDefection = useCallback(
    (player: PlayerData) => {
      gameAudio.playErrorBuzz();
      // Remove from starting and bench squad
      setStartingSquad((prev) => {
        const remaining = prev.filter((p) => p.id !== player.id);
        if (remaining.length < prev.length) {
          // If was in starting XI, promote a bench player
          const replacement =
            benchSquad.find((b) => b.position === player.position) || benchSquad[0];
          if (replacement) {
            setBenchSquad((bPrev) => bPrev.filter((b) => b.id !== replacement.id));
            return [...remaining, {...replacement, assignedSlot: player.assignedSlot}];
          }
        }
        return remaining;
      });

      setBenchSquad((prev) => prev.filter((p) => p.id !== player.id));
      setStandbySquad((prev) => prev.filter((p) => p.id !== player.id));

      // Update prospect status to COMMITTED_RIVAL
      const originalProspectId = player.id.replace('signed_', '');
      setProspects((prev) =>
        prev.map((pr) =>
          pr.id === originalProspectId || pr.name === player.name
            ? {...pr, status: 'COMMITTED_RIVAL'}
            : pr,
        ),
      );

      setSquadHarmony((h) => Math.max(30, h - 15));
      const birth = player.birthCountry || player.dualNations || 'birth country';
      const fedName = currentFederation === 'USA' ? 'USA' : 'Nigeria';
      const defectionAlert = `🚨 FIFA ONE-TIME SWITCH: ${player.name} (${player.caps}/3 Caps) departed ${fedName} camp and defected to ${birth}! Unlocked prospect lost!`;
      setNewsFeed((prev) => [defectionAlert, ...prev.slice(0, 4)]);
    },
    [benchSquad, currentFederation],
  );

  // Filter for conflict hierarchy: Low-rated players (<75 OVR) do NOT complain
  // UNLESS explicitly promised minutes or high defection dual-nationals (<3 caps).
  // For USA Olympic mode: Younger U-23 prospects fighting for Olympic spots are deeply sensitive to playing time & standby cuts!
  const isEligibleConflictCandidate = useCallback((p: PlayerData) => {
    if (currentFederation === 'USA') {
      // In USA Olympic mode, U-23 players fighting for spots have high sensitivity
      if (!p.isOverage && p.age <= 23) return true;
      // Senior overage veterans (age > 23) are seasoned and rarely initiate playing time complaints unless morale is critically low (<40)
      return p.morale < 40;
    }
    if (p.ovr >= 75) return true;
    if (p.promisedMinutes) return true;
    const homeNation = 'Nigeria';
    if (!p.isCapLocked && p.caps < 3 && p.birthCountry && p.birthCountry !== homeNation) return true;
    return false;
  }, [currentFederation]);

  // =========================================================================
  // NARRATIVE OFFICE CONFLICT ENGINE (Dilemma Generation & Resolution)
  // =========================================================================
  const triggerOfficeDilemma = useCallback(
    (forcedType?: 'PLAYING_TIME' | 'BROKEN_PROMISE' | 'EGO_CLASH' | 'TACTICAL' | 'CAP_CRISIS' | 'STANDBY_CUT') => {
      if (pendingDilemmaEmails.length > 0) return;
      // Prioritize standby grievances if top stars or recruits are left outside the 26-man squad!
      // Low-rated Nigerian players (<75) are grateful to be in camp and will not complain.
      const standbyGrievances =
        currentDate < RECRUITMENT_CUTOFF_DATE
          ? standbySquad.filter(
              (p) => isEligibleConflictCandidate(p) && p.morale <= 85,
            )
          : [];

      // Prioritize cap crisis if an unlocked recruit is currently in squad with < 3 caps
      const allPlayers = [...startingSquad, ...benchSquad];
      const unlockedRecruits = allPlayers.filter(
        (p) => p.isRecruit && !p.isCapLocked && p.caps < 3,
      );

      let type =
        forcedType === 'STANDBY_CUT' &&
        currentDate >= RECRUITMENT_CUTOFF_DATE
          ? 'TACTICAL'
          : forcedType;
      if (!type) {
        if (standbyGrievances.length > 0 && Math.random() < 0.5) {
          type = 'STANDBY_CUT';
        } else if (unlockedRecruits.length > 0 && Math.random() < 0.4) {
          type = 'CAP_CRISIS';
        } else {
          type = ['PLAYING_TIME', 'BROKEN_PROMISE', 'EGO_CLASH', 'TACTICAL'][
            Math.floor(Math.random() * 4)
          ] as any;
        }
      }

      const buildTacticalDilemma = (): OfficeDilemma => ({
        id: `dil_tac_${Date.now()}`,
        type: 'TACTICAL',
        title: `Tactical Philosophy Review: Victor Osimhen & Lookman`,
        playerName: 'Victor Osimhen',
        playerRole: 'World-Class Striker (Galatasaray / Napoli)',
        assetKey: 'prospect_forward',
        situation: `Victor Osimhen and Ademola Lookman request an urgent tactical strategy meeting ahead of upcoming clashes against Italy and England.`,
        speech: `\"Coach, our attacking chemistry is ready to explode. If you give Lookman and Chukwueze freedom to press high and feed me direct vertical crosses, nobody in the world can stop our front three!\"`,
        choices: [
          {
            id: 'c1',
            title: 'Unleash All-Out Afro-Attack High Press',
            subtitle: 'Boost Forwards rating (+1 OVR) & Attack threat. High risk, high reward.',
            tone: 'tactical',
            consequenceText: `⚡ Front three energized (+1 OVR)! Attack firepower boosted for friendlies.`,
            coachReply: `\"Let's take the game to the world. We press them from the first whistle and drown them in tempo!\"`,
            playerReaction: `\"That is what I love to hear! We will score goals for fun!\"`,
            action: () => {
              setStartingSquad((prev) =>
                prev.map((p) =>
                  ['ST', 'LW', 'RW'].includes(p.position)
                    ? {...p, ovr: Math.min(p.potential, p.ovr + 1), morale: 100}
                    : p,
                ),
              );
              setNewsFeed((prev) => [
                `⚡ ATTACKING BLUEPRINT: Coach unlocks front three for devastating high-tempo assault!`,
                ...prev.slice(0, 4),
              ]);
            },
          },
          {
            id: 'c2',
            title: 'Prioritize Defensive Solidity First',
            subtitle: 'Keep tactical discipline. Defenders get +1 OVR, prevent opponent breaks.',
            tone: 'authoritative',
            consequenceText: `🛡️ Defense bolstered (+1 OVR to backline). Resilient against counter-attacks.`,
            coachReply: `\"Goals win games, but clean sheets win tournaments. We remain compact at the back before we break.\"`,
            playerReaction: `\"Understood, Gaffer. If the backline is solid, we'll finish the chances we get.\"`,
            action: () => {
              setStartingSquad((prev) =>
                prev.map((p) =>
                  ['CB', 'LB', 'RB', 'CDM'].includes(p.position)
                    ? {...p, ovr: Math.min(p.potential, p.ovr + 1), morale: 90}
                    : p,
                ),
              );
              setNewsFeed((prev) => [
                `🛡️ DEFENSIVE FORTRESS: Nigeria tactical shape reinforced ahead of big matchups.`,
                ...prev.slice(0, 4),
              ]);
            },
          },
        ],
      });

      let dilemma: OfficeDilemma = buildTacticalDilemma();

      if (type === 'STANDBY_CUT' && standbySquad.length > 0) {
        const eligible = standbyGrievances.length > 0 ? standbyGrievances : standbySquad.filter(isEligibleConflictCandidate);
        if (eligible.length === 0) {
          // No eligible standby player with grievance right; fallback to tactical
          type = 'TACTICAL';
          dilemma = buildTacticalDilemma();
        } else {
          const player = eligible[Math.floor(Math.random() * eligible.length)];
          const birth = player.birthCountry || player.dualNations || 'birth country';

        dilemma = {
          id: `dil_standby_${Date.now()}`,
          type: 'BROKEN_PROMISE',
          title: `26-Man Squad Cut-List Outrage: ${player.name} (${player.ovr} OVR)`,
          playerName: player.name,
          playerRole: `Standby Cut-List (${player.club}) • ${player.caps}/3 Caps`,
          assetKey:
            player.assetKey ||
            (player.position === 'ST' || player.position === 'LW' || player.position === 'RW'
              ? 'prospect_forward'
              : player.position === 'CM' || player.position === 'CDM'
              ? 'prospect_midfielder'
              : 'prospect_defender'),
          situation: `${player.name} and his representatives storm into your ${currentFederation === 'USA' ? 'Chicago' : 'Abuja'} office after seeing the official 26-man tournament squad announcement. He was omitted and relegated to the Standby / Cut-List pool! Feathers are seriously ruffled!`,
          speech:
            currentFederation === 'USA'
              ? player.name.includes('Bombino')
                ? `"Coach, I came from Stoke City ready to claim the Olympic left-back spot! I have 0 caps with USA. The Italian FIGC has contacted my agent offering a spot in Italy's Azzurri Olympic setup! If you keep me stranded on Standby, I will file my switch to Italy immediately!"`
                : player.name.includes('De Marzi')
                ? `"Coach, I came from AS Roma ready to fight for an Olympic goalkeeper spot. I have 0 caps with USA. The Italian FIGC is closely monitoring my situation in Rome! If I remain stranded on the Standby cut-list, my agent will execute my FIFA switch to Italy 🇮🇹 immediately!"`
                : !player.isCapLocked && player.caps === 0
                ? `"Coach, this is the Olympic Games—the greatest showcase of our young careers! Leaving me on the Standby cut-list is crushing. I have 0 caps with USA! If I don't get Olympic minutes, my agent is filing my one-time switch to ${birth}!"`
                : player.age <= 23
                ? `"Coach, every young player in America dreams of representing our country at the Olympic Games. Being relegated to Standby breaks my heart and hurts my career. I need to be on that 26-man tournament roster!"`
                : `"Coach, I am a seasoned senior professional at ${player.club}. If I am on Standby, I expect a clear plan for tournament duty."`
              : `"Coach, you promised me a tournament spot! Leaving me off the 26-man roster ruffles my feathers and embarrasses me before the whole football world. At ${player.club} I am a key starter. If I am not registered in the 26, why am I here? ${
                  !player.isCapLocked && player.caps < 3
                    ? `I only have ${player.caps}/3 caps—my agent will file a FIFA one-time switch to ${birth} by tomorrow morning!`
                    : 'My agent is booking my flight out of camp!'
                }"`,
          choices: [
            {
              id: 'c1',
              title: 'Reinstate to 26-Man Tournament Squad',
              subtitle: 'Demote lowest reserve to Standby to make room. Player morale surges to 95. Feathers smoothed.',
              tone: 'tactical',
              consequenceText: `✅ ${player.name} registered into 26-man squad! Lowest reserve moved to Standby. Morale restored to 95!`,
              coachReply: `"You have proven your class and fire. I am registering you into the active 26-man squad immediately. Pack your bags for matchday."`,
              playerReaction: `"That is the respect I deserve, Coach! I will run myself into the ground for ${currentFederation === 'USA' ? 'the United States' : 'Nigeria'}."`,
              action: () => {
                // Promote player from standby to bench/reserve, demoting lowest reserve
                setStandbySquad((prev) => prev.filter((p) => p.id !== player.id));
                setBenchSquad((prev) => {
                  // Find lowest rated player in bench to move to standby
                  const sorted = [...prev].sort((a, b) => a.ovr - b.ovr);
                  const demoted = sorted[0];
                  if (demoted) {
                    const remaining = prev.filter((p) => p.id !== demoted.id);
                    setStandbySquad((sb) => [
                      {...demoted, assignedSlot: 'STANDBY', morale: Math.max(30, demoted.morale - 15)},
                      ...sb,
                    ]);
                    setNewsFeed((n) => [
                      `📋 26-MAN ADJUSTMENT: ${player.name} promoted to 26; ${demoted.name} moved to Standby.`,
                      ...n.slice(0, 4),
                    ]);
                    return [...remaining, {...player, assignedSlot: 'BENCH', morale: 95}];
                  }
                  return [...prev, {...player, assignedSlot: 'BENCH', morale: 95}];
                });
                setSquadHarmony((h) => Math.min(100, h + 5));
              },
            },
            {
              id: 'c2',
              title: 'Offer Official Standby Vice-Leader Bonus',
              subtitle: 'Guarantee top priority injury call-up & leadership honor. Harmony +6, player stays on Standby.',
              tone: 'diplomatic',
              consequenceText: `🤝 Player pacified! ${player.name} accepts priority emergency standby status without defection.`,
              coachReply: `"The tournament is intense. You are our first-choice emergency standby. Keep your boots laced—your country will call on you."`,
              playerReaction: `"I appreciate the honesty and respect, Coach. I'll remain ready on Standby."`,
              action: () => {
                setStandbySquad((prev) =>
                  prev.map((p) => (p.id === player.id ? {...p, morale: Math.min(85, p.morale + 15)} : p)),
                );
                setSquadHarmony((h) => Math.min(100, h + 6));
                setNewsFeed((prev) => [
                  `📜 STANDBY PLEDGE: ${player.name} agrees to remain on tournament standby alert.`,
                  ...prev.slice(0, 4),
                ]);
              },
            },
            {
              id: 'c3',
              title: !player.isCapLocked && player.caps < 3
                ? 'Stand Firm (Triggers Immediate Defection!)'
                : 'Assert Squad Hierarchy (Severe Discontent)',
              subtitle: !player.isCapLocked && player.caps < 3
                ? `⚠️ CRITICAL: Player defects to ${birth} permanently under FIFA Article 9!`
                : 'Player morale drops to 30. Locker room friction increases.',
              tone: 'authoritative',
              consequenceText: !player.isCapLocked && player.caps < 3
                ? `🚨 DEFECTION! ${player.name} defected to ${birth} after being left out of the 26!`
                : `⚠️ ${player.name} is deeply resentful on the cut-list. Morale collapsed.`,
              coachReply: `"Tournament rules allow strictly 26 men. No player is bigger than the national team badge. Accept your role or move aside."`,
              playerReaction: !player.isCapLocked && player.caps < 3
                ? `"Then consider my time with ${currentFederation === 'USA' ? 'USA' : 'Nigeria'} over. My agent is filing the FIFA switch to ${birth} right now."`
                : `"You will regret this when the tournament begins. Don't expect any loyalty from me."`,
              action: () => {
                if (!player.isCapLocked && player.caps < 3) {
                  executeDefection(player);
                } else {
                  setStandbySquad((prev) =>
                    prev.map((p) => (p.id === player.id ? {...p, morale: 30} : p)),
                  );
                  setSquadHarmony((h) => Math.max(35, h - 15));
                }
              },
            },
          ],
        };
        }
      } else

      if (type === 'CAP_CRISIS' && unlockedRecruits.length > 0) {
        const recruit =
          unlockedRecruits[Math.floor(Math.random() * unlockedRecruits.length)];
        const birth = recruit.birthCountry || 'their birth country';
        const homeFed = currentFederation === 'USA' ? 'USA' : 'Nigeria';

        dilemma = {
          id: `dil_cap_${Date.now()}`,
          type: 'PLAYING_TIME',
          title: `FIFA Cap-Lock Threat: ${recruit.name} (${recruit.caps}/3 Caps)`,
          playerName: recruit.name,
          playerRole: `Dual-National (${recruit.club}) • ${recruit.caps}/3 Caps`,
          assetKey:
            recruit.assetKey ||
            (recruit.position === 'ST' || recruit.position === 'LW' || recruit.position === 'RW'
              ? 'prospect_forward'
              : recruit.position === 'CM' || recruit.position === 'CDM'
              ? 'prospect_midfielder'
              : 'prospect_defender'),
          situation: `${recruit.name}'s representatives arrive requesting an emergency meeting. Under FIFA Article 9, until ${recruit.name} earns 3 caps, they can file a one-time switch to represent ${birth}!`,
          speech: `"Coach, we committed to ${homeFed} on the premise of active international minutes. I only have ${recruit.caps}/3 caps! ${birth} FA is offering me a guaranteed senior start this window. If I don't start the next match, my agent is filing the FIFA switch."`,
          choices: [
            {
              id: 'c1',
              title: 'Promote to Starting XI & Expedite 3-Cap Lock',
              subtitle: `Guarantee start in next match. Adds caps toward 3/3 lock. Morale +25, Harmony +5.`,
              tone: 'tactical',
              consequenceText: `🔒 ${recruit.name} promised next start! Agent agrees to stay. On track for 3-cap lock!`,
              coachReply: `"You are a future cornerstone of this country. You start the next match, and we will get you permanently cap-locked to ${homeFed}."`,
              playerReaction: `"Thank you, Coach! That gives me the respect and certainty I needed."`,
              action: () => {
                setStartingSquad((prev) =>
                  prev.map((p) =>
                    p.id === recruit.id ? {...p, morale: 95} : p,
                  ),
                );
                setBenchSquad((prev) =>
                  prev.map((p) =>
                    p.id === recruit.id ? {...p, morale: 95} : p,
                  ),
                );
                setSquadHarmony((h) => Math.min(100, h + 5));
                setNewsFeed((prev) => [
                  `🤝 LOYALTY SECURED: Coach guarantees starting minutes for ${recruit.name} to seal 3-cap lock!`,
                  ...prev.slice(0, 4),
                ]);
              },
            },
            {
              id: 'c2',
              title: 'Negotiate Heritage Bonus & Calm the Agent',
              subtitle: `Offer financial & cultural assurances. Harmony +8, player agrees to wait.`,
              tone: 'diplomatic',
              consequenceText: `🤝 Agent pacified! ${recruit.name} remains committed without immediate lineup reshuffle.`,
              coachReply: `"${homeFed} has given you love that no foreign federation can match. Trust the project and your third cap will come organically."`,
              playerReaction: `"I appreciate the conversation, Coach. I will stay patient for now."`,
              action: () => {
                setSquadHarmony((h) => Math.min(100, h + 8));
                setNewsFeed((prev) => [
                  `📜 TALKS CONCLUDED: ${recruit.name} commits patience to ${homeFed} national camp.`,
                  ...prev.slice(0, 4),
                ]);
              },
            },
            {
              id: 'c3',
              title: 'Refuse Ultimatum (Agent Executes Defection!)',
              subtitle: `⚠️ DANGER: Player files one-time switch to ${birth} and permanently leaves camp!`,
              tone: 'authoritative',
              consequenceText: `🚨 DEFECTION! ${recruit.name} leaves camp and defects to ${birth}! Rival nation strengthened!`,
              coachReply: `"We don't negotiate with ultimatums. If your heart is not with ${homeFed}, submit your FIFA papers today."`,
              playerReaction: `"So be it. My agent is filing the switch to ${birth} right now. Goodbye."`,
              action: () => {
                executeDefection(recruit);
              },
            },
          ],
        };
      } else

      if (type === 'PLAYING_TIME') {
        // A benched player demands minutes (Only players 75+ OVR, or promised minutes, or foreign dual-nationals with defection risk)
        const candidates = benchSquad.filter(
          (p) => isEligibleConflictCandidate(p) && p.morale <= 82,
        );
        if (candidates.length === 0) {
          // Low-rated Nigerian players (<75) are grateful to be in camp and will not complain!
          type = 'TACTICAL';
          dilemma = buildTacticalDilemma();
        } else {
          const player = candidates[Math.floor(Math.random() * candidates.length)];

        dilemma = {
          id: `dil_time_${Date.now()}`,
          type: 'PLAYING_TIME',
          title: `Playing Time Confrontation: ${player.name}`,
          playerName: player.name,
          playerRole: `Benched ${player.position} (${player.club})`,
          assetKey:
            player.position === 'ST' || player.position === 'LW' || player.position === 'RW'
              ? 'prospect_forward'
              : player.position === 'CM' || player.position === 'CDM'
              ? 'prospect_midfielder'
              : 'prospect_defender',
          situation: `${player.name} storms into the manager's office after seeing the team sheet. He closes the door and crosses his arms.`,
          speech:
            currentFederation === 'USA'
              ? `"Coach, the Olympic tournament is right around the corner! I came to this camp to prove I belong in the Olympic starting lineup. At ${player.club} I am playing regularly. If you keep me glued to the bench, my Olympic dream and development are going backwards!"`
              : `"Coach, I came to this camp ready to sweat for Nigeria, not to sit on the bench freezing while we fight for our World Cup tickets. At ${player.club} I am a main guy. Why am I rotting on the sidelines while others get automatic starts?"`,
          choices: [
            {
              id: 'c1',
              title: 'Promote to Starting XI Next Match',
              subtitle: 'Give him his chance. Morale +20, form boost (+1 OVR). Benched starter may lose morale.',
              tone: 'tactical',
              consequenceText: `🔥 ${player.name} gains +1 OVR (Form Boost) and 95 Morale! Team depth is motivated.`,
              coachReply: `"You have the hunger I want to see, ${player.name.split(' ')[0]}. You start the next match. Show Nigeria what you're made of."`,
              playerReaction: `"Say no more, Gaffer! I'll run through brick walls for this badge."`,
              action: () => {
                setBenchSquad((prev) =>
                  prev.map((p) =>
                    p.id === player.id ? {...p, ovr: Math.min(p.potential, p.ovr + 1), morale: 95} : p,
                  ),
                );
                setSquadHarmony((h) => Math.min(100, h + 5));
                setNewsFeed((prev) => [
                  `🗣️ OFFICE DECISION: Coach backs ${player.name} with starting minutes after passionate meeting!`,
                  ...prev.slice(0, 4),
                ]);
              },
            },
            {
              id: 'c2',
              title: 'Demand Patience & Emphasize Team Unity',
              subtitle: 'Maintain tactical structure. Harmony +10, slight player morale dip (-5), no rating loss.',
              tone: 'diplomatic',
              consequenceText: `🤝 Squad Harmony rises to +10%. ${player.name} accepts his role for the greater good.`,
              coachReply: `"The Super Eagles come before any single ego. Your moment will arrive when we need impact off the bench. Stay ready."`,
              playerReaction: `"I respect the honesty, Coach. When you call my name, I'll be lethal."`,
              action: () => {
                setBenchSquad((prev) =>
                  prev.map((p) =>
                    p.id === player.id ? {...p, morale: Math.max(50, p.morale - 5)} : p,
                  ),
                );
                setSquadHarmony((h) => Math.min(100, h + 10));
                setNewsFeed((prev) => [
                  `🛡️ LEADERSHIP: Coach establishes strict discipline in camp; squad unity intact.`,
                  ...prev.slice(0, 4),
                ]);
              },
            },
            {
              id: 'c3',
              title: 'Assert Managerial Authority',
              subtitle: 'Shut down complaints firmly. Player morale drops (-20, risk of transfer/leave request).',
              tone: 'authoritative',
              consequenceText: `⚠️ ${player.name} is visibly disgruntled (-1 OVR dip). Camp tensions rise.`,
              coachReply: `"I pick the XI based on tactics and merit, not entitlement. If you can't accept team decisions, you can book a flight back to Europe."`,
              playerReaction: `"Unbelievable. Don't be surprised if my agent re-evaluates my international commitments."`,
              action: () => {
                setBenchSquad((prev) =>
                  prev.map((p) =>
                    p.id === player.id ? {...p, ovr: Math.max(65, p.ovr - 1), morale: 40} : p,
                  ),
                );
                setSquadHarmony((h) => Math.max(40, h - 15));
                setNewsFeed((prev) => [
                  `⚡ RIFT: Tension boils over as ${player.name} expresses frustration over benched status!`,
                  ...prev.slice(0, 4),
                ]);
              },
            },
          ],
        };
        }
      } else if (type === 'BROKEN_PROMISE') {
        // A recruited dual-national or young star confronting over unmet expectations
        const recruit =
          startingSquad.find((p) => p.isRecruit) ||
          benchSquad.find((p) => p.isRecruit) ||
          startingSquad[0];

        dilemma = {
          id: `dil_prom_${Date.now()}`,
          type: 'BROKEN_PROMISE',
          title: `Pledge Discontent: ${recruit.name}`,
          playerName: recruit.name,
          playerRole: `Recruited Star (${recruit.club})`,
          assetKey: 'prospect_forward',
          situation: `${recruit.name} visits your executive desk accompanied by his advisors, looking concerned about the campaign direction.`,
          speech: `"Coach, during our meetings you told me Nigeria had a world-class project and that I would be given the keys to the attacking system. But our tactical tempo is sluggish and the setup feels rigid. I turned down ${recruit.dualNations} for this."`,
          choices: [
            {
              id: 'c1',
              title: 'Reaffirm Absolute Tactical Freedom',
              subtitle: 'Designate him as core playmaker. Player +2 Potential Growth, Harmony +5%.',
              tone: 'tactical',
              consequenceText: `⭐ ${recruit.name} unlocked! Potential ceiling surges (+2 POT).`,
              coachReply: `"You are the centerpiece of our 4-3-3 revolution. Starting today, we give you unrestricted license to drive our offensive transitions."`,
              playerReaction: `"That is exactly the ambition I signed up for! Let's go dominate."`,
              action: () => {
                setStartingSquad((prev) =>
                  prev.map((p) =>
                    p.id === recruit.id
                      ? {...p, potential: Math.min(96, p.potential + 2), ovr: Math.min(96, p.ovr + 1), morale: 98}
                      : p,
                  ),
                );
                setSquadHarmony((h) => Math.min(100, h + 5));
                setNewsFeed((prev) => [
                  `🌟 TACTICAL REVOLUTION: Coach grants ${recruit.name} full creative freedom in 4-3-3 system!`,
                  ...prev.slice(0, 4),
                ]);
              },
            },
            {
              id: 'c2',
              title: 'Offer Official Vice-Captaincy & Heritage Bonus',
              subtitle: 'Award formal leadership honors. Morale 100%, +1 OVR leadership aura.',
              tone: 'diplomatic',
              consequenceText: `🏅 ${recruit.name} promoted to Vice-Captain! Morale maxed out.`,
              coachReply: `"Wearing the green-white-green isn't just about individual freedom; it's leadership. I am naming you vice-captain. Lead this young core."`,
              playerReaction: `"To carry the armband for Nigeria is the highest honor. I will lead by example."`,
              action: () => {
                setStartingSquad((prev) =>
                  prev.map((p) => (p.id === recruit.id ? {...p, ovr: p.ovr + 1, morale: 100} : p)),
                );
                setSquadHarmony((h) => Math.min(100, h + 10));
                setNewsFeed((prev) => [
                  `🎖️ LEADERSHIP: ${recruit.name} appointed to Super Eagles leadership committee!`,
                  ...prev.slice(0, 4),
                ]);
              },
            },
            {
              id: 'c3',
              title: 'Remind Him That Greatness Takes Patience',
              subtitle: 'Call for mutual commitment. Stable outcome, no major shifts.',
              tone: 'authoritative',
              consequenceText: `🤝 Professional understanding reached without making reckless promises.`,
              coachReply: `"International football is won with patience and grind. Trust the blueprint and the results will vindicate us all."`,
              playerReaction: `"Understood. I will keep my head down and let my football speak on the pitch."`,
              action: () => {
                setSquadHarmony((h) => Math.min(100, h + 2));
              },
            },
          ],
        };
      } else if (type === 'EGO_CLASH') {
        const isUSA = currentFederation === 'USA';
        const leader = startingSquad.find((p) => p.age >= 26) || startingSquad[0];

        if (isUSA) {
          dilemma = {
            id: `dil_ego_${Date.now()}`,
            type: 'EGO_CLASH',
            title: `Olympic Leadership & Youth Hierarchy: ${leader.name}`,
            playerName: leader.name,
            playerRole: `Senior Veteran Leader (${leader.club}) • Age ${leader.age}`,
            assetKey: leader.assetKey || 'coach_usa',
            situation: `${leader.name} drops by your Chicago office to discuss the Olympic selection hierarchy. As an overage star, he understands his role isn't about personal minutes—it's about mentoring the U-23 kids to Olympic Gold.`,
            speech: `"Coach, us older guys have already played in the Premier League, Serie A, and the World Cup. Missing a friendly or rotation doesn't faze us at all. But these young U-23 prospects are under huge pressure fighting for Olympic spots. How do you want us senior players to guide the locker room hierarchy?"`,
            choices: [
              {
                id: 'c1',
                title: 'Empower Veteran Mentorship & Shield U-23 Prospects',
                subtitle: 'Veterans guide young players. All U-23 players gain +12 Morale and +1 OVR focus! Harmony +15%.',
                tone: 'diplomatic',
                consequenceText: `⭐ Olympic Mentorship active! All U-23 players motivated (+12 Morale, +1 OVR focus). Squad Harmony surges!`,
                coachReply: `"Your experience is our greatest weapon. Take Sullivan, Pierre, and the young recruits under your wing."`,
                playerReaction: `"Say no more, Coach. We'll build a winning culture that carries this team all the way to the podium."`,
                action: () => {
                  setStartingSquad((prev) =>
                    prev.map((p) => (p.age <= 23 ? {...p, ovr: Math.min(p.potential, p.ovr + 1), morale: Math.min(100, p.morale + 12)} : p)),
                  );
                  setBenchSquad((prev) =>
                    prev.map((p) => (p.age <= 23 ? {...p, ovr: Math.min(p.potential, p.ovr + 1), morale: Math.min(100, p.morale + 12)} : p)),
                  );
                  setSquadHarmony((h) => Math.min(100, h + 15));
                  setNewsFeed((prev) => [
                    `🇺🇸 OLYMPIC MENTORSHIP: Senior leaders unite camp behind U-23 core! Harmony surges.`,
                    ...prev.slice(0, 4),
                  ]);
                },
              },
              {
                id: 'c2',
                title: 'Demand Elite Match Intensity from Starters',
                subtitle: 'Hold everyone to senior standards. Starting XI gains +1 OVR match sharpness.',
                tone: 'authoritative',
                consequenceText: `🔥 High standard set! Starting XI sharpened (+1 OVR).`,
                coachReply: `"We're here to win gold, not just participate. Set the highest possible standard every training session."`,
                playerReaction: `"Understood, Gaffer. We'll push the tempo from the opening whistle."`,
                action: () => {
                  setStartingSquad((prev) =>
                    prev.map((p) => ({...p, ovr: Math.min(p.potential, p.ovr + 1), morale: 95})),
                  );
                  setSquadHarmony((h) => Math.min(100, h + 10));
                  setNewsFeed((prev) => [
                    `⚡ INTENSITY BOOST: Coach and senior leaders raise training standards ahead of friendlies!`,
                    ...prev.slice(0, 4),
                  ]);
                },
              },
            ],
          };
        } else {
          dilemma = {
            id: `dil_ego_${Date.now()}`,
            type: 'EGO_CLASH',
            title: `Locker Room Friction: Veteran Leadership Clash`,
            playerName: leader.name,
            playerRole: `Senior Leader (${leader.club})`,
            assetKey: 'coach_avatar',
            situation: `Reports of tension between the veteran leaders and newly arrived European wonderkids have reached your office. ${leader.name} requests a private talk.`,
            speech: `"Boss, some of these new dual-national recruits are walking around camp like they own African football before playing a single qualifier in humid conditions. The core players who fought in AFCON deserve respect. Who are you backing?"`,
            choices: [
              {
                id: 'c1',
                title: 'Back the Senior AFCON Veterans',
                subtitle: 'Solidify locker room spine. Veterans gain +1 OVR, harmony surges, new recruits must earn stripes.',
                tone: 'authoritative',
                consequenceText: `🛡️ Defensive discipline fortified! Veterans gain +1 OVR. Squad Harmony +15%.`,
                coachReply: `"The veterans are the heartbeat of this nation. No recruit walks into my starting XI without earning the respect of those who bled for the shirt first."`,
                playerReaction: `"Respect, Coach. That's the leadership that wins championships."`,
                action: () => {
                  setStartingSquad((prev) =>
                    prev.map((p) => (p.age >= 25 ? {...p, ovr: Math.min(94, p.ovr + 1), morale: 95} : p)),
                  );
                  setSquadHarmony((h) => Math.min(100, h + 15));
                  setNewsFeed((prev) => [
                    `🇳🇬 VETERAN AUTHORITY: Coach solidifies camp discipline, backing AFCON stalwarts!`,
                    ...prev.slice(0, 4),
                  ]);
                },
              },
              {
                id: 'c2',
                title: 'Host a Traditional Camp Braai & Mentorship Pairing',
                subtitle: 'Unite the squad. Pair veterans with youngsters (Both gain development boosts!).',
                tone: 'diplomatic',
                consequenceText: `🔥 Perfect Harmony! Mentorship bonds accelerate squad growth (+1 OVR all round).`,
                coachReply: `"We don't do division in this camp. The veterans will mentor the wonderkids, and the youngsters will bring the European modern tactical sharpness. Tonight we feast together as one Super Eagles family."`,
                playerReaction: `"That Afro-spirit is what made the 1996 Golden Generation legendary. Let's do it, Coach."`,
                action: () => {
                  setStartingSquad((prev) =>
                    prev.map((p) => ({...p, ovr: Math.min(p.potential, p.ovr + 1), morale: 95})),
                  );
                  setSquadHarmony(98);
                  setNewsFeed((prev) => [
                    `🍗 UNITY DINNER: Super Eagles host viral bonding gala; squad chemistry at all-time high!`,
                    ...prev.slice(0, 4),
                  ]);
                },
              },
            ],
          };
        }
      } else {
        // Tactical clash
        dilemma = buildTacticalDilemma();
      }

      gameAudio.playHoverMicroTone();
      setSystemEmails((previous) => [
        {
          id: dilemma.id,
          federation: currentFederation,
          sender: dilemma.playerName,
          subject: dilemma.title,
          body: `${dilemma.situation}\n\n${dilemma.speech}`,
          date: currentDate,
          read: false,
          dilemma,
          dilemmaResolved: false,
        },
        ...previous.filter((email) => email.id !== dilemma.id),
      ]);
    },
    [
      benchSquad,
      currentDate,
      currentFederation,
      isEligibleConflictCandidate,
      pendingDilemmaEmails.length,
      startingSquad,
      standbySquad,
    ],
  );

  // EXECUTE DILEMMA CHOICE
  const handleSelectDilemmaChoice = (choice: DilemmaChoice) => {
    if (!activeDilemma || !selectedCampEmailId) return;
    const email = systemEmails.find(
      (item) =>
        item.id === selectedCampEmailId &&
        item.federation === currentFederation &&
        item.dilemma &&
        !item.dilemmaResolved,
    );
    if (!email) return;
    gameAudio.playConfirmSelect();
    choice.action();
    setSystemEmails((previous) =>
      previous.map((item) =>
        item.id === email.id
          ? {
              ...item,
              dilemmaResolved: true,
              resolutionPending: true,
              resolutionDueDate: addCalendarDays(currentDate, 1),
              resolution: {
                choiceTitle: choice.title,
                coachReply: choice.coachReply,
                playerReaction: choice.playerReaction,
                consequenceText: choice.consequenceText,
              },
            }
          : item,
      ),
    );
    setActiveDilemma(null);
  };

  // STALL & DEFER LOGIC (Advances calendar by 1 week & triggers rival commit risk / OVR form)
  const handleStallProspect = (prospect: Prospect) => {
    if (returnToInboxForPendingEmail()) return;
    gameAudio.playCrispClick();
    const advancedWeeks = 1;
    const newWeek = currentWeek + advancedWeeks;
    setCurrentWeek(newWeek);

    const rivalRisk = (getConfig('rivalCommitRiskRate') as number) / 100;
    const roll = Math.random();

    let newStatus = prospect.status;
    let ovrGain = 0;
    let newsUpdate = '';

    if (roll < rivalRisk) {
      newStatus = 'COMMITTED_RIVAL';
      newsUpdate = `🚨 BREAKING: ${prospect.name} accepts senior call-up for ${prospect.rivalNation}! Nigeria recruitment permanently closed.`;
      gameAudio.playErrorBuzz();
    } else {
      ovrGain = Math.random() < 0.6 ? 1 : 2;
      newStatus = 'STALLED';
      newsUpdate = `⚽ RECONVENING: ${prospect.name} scores on club duty (+${ovrGain} OVR form)! Now rated ${
        prospect.ovr + ovrGain
      }. Talks pushed by 1 week.`;
      gameAudio.playPowerupChime();
    }

    setProspects((prev) =>
      prev.map((p) => {
        if (p.id === prospect.id) {
          return {
            ...p,
            status: newStatus,
            ovr: p.ovr + ovrGain,
            stalledWeeks: p.stalledWeeks + 1,
            interest: Math.max(10, p.interest - 5),
          };
        }
        return p;
      }),
    );

    setNewsFeed((prev) => [newsUpdate, ...prev.slice(0, 4)]);
    setActiveProspect(null);

    // Fitness recovery & injury healing when advancing a week (80+ OVR recover faster)
    const healAndRecover = (player: PlayerData): PlayerData => {
      const nextInjWeeks = Math.max(0, (player.injuryWeeks || 0) - 1);
      const recoveryBoost = player.ovr >= 80 ? 30 : 22;
      return {
        ...player,
        fitness: Math.min(100, player.fitness + recoveryBoost),
        injuryWeeks: nextInjWeeks,
        injuryName: nextInjWeeks === 0 ? undefined : player.injuryName,
      };
    };

    const previouslyWithdrawnIds = new Set(
      [...startingSquad, ...benchSquad, ...standbySquad]
        .filter((p) => p.isNationalityWithdrawn)
        .map((p) => p.id),
    );

    const nextStarting = startingSquad.map((p) =>
      applyWeeklyMoraleChange(healAndRecover(p), makeMoraleContext(true, false)),
    );
    const nextBench = benchSquad.map((p) =>
      applyWeeklyMoraleChange(healAndRecover(p), makeMoraleContext(false, true)),
    );

    // Morale decay for players left on the Standby cut-list
    const nextStandby = standbySquad.map((p) => {
      const healed = healAndRecover(p);
      // Olympic selection hierarchy: Senior overage stars (age > 23) are seasoned veterans unphased by missing friendlies (-2)
      // Young U-23 prospects fighting for Olympic spots lose significantly more morale (-14)
      const moraleDecay =
        currentFederation === 'USA'
          ? p.isOverage || p.age > 23
            ? 2
            : 14
          : 8;
      return applyMoraleTracking(
        {...healed, morale: Math.max(25, healed.morale - moraleDecay)},
        makeMoraleContext(false, false),
      );
    });

    setStartingSquad(nextStarting);
    setBenchSquad(nextBench);
    setStandbySquad(nextStandby);

    const newlyWithdrawn = [...nextStarting, ...nextBench, ...nextStandby].filter(
      (p) => p.isNationalityWithdrawn && !previouslyWithdrawnIds.has(p.id),
    );
    if (newlyWithdrawn.length > 0) {
      setNewsFeed((prev) => [
        `🚫 NATIONAL TEAM WITHDRAWAL: ${newlyWithdrawn
          .map((p) => p.name)
          .join(', ')} has grown unhappy for too long and is now unselectable.`,
        ...prev.slice(0, 5),
      ]);
    }

    // Defection risk check for Standby players (<3 caps)
    const standbyAtRisk = standbySquad.find(
      (p) => !p.isCapLocked && p.caps < 3,
    );
    if (standbyAtRisk && Math.random() < 0.35) {
      setTimeout(() => {
        executeDefection(standbyAtRisk);
      }, 700);
    } else if (Math.random() < 0.25) {
      // Some calendar advances surface a player concern.
      setTimeout(() => triggerOfficeDilemma(), 600);
    }

    // Out-of-position complaints: higher-rated players (above XI avg) dislike being played out of position.
    const squadAvg = nextStarting.length ? nextStarting.reduce((s,p)=>s+p.ovr,0)/nextStarting.length : 0;
    const oopComplainer = nextStarting.find((p) => p.age >= 21 && p.ovr > squadAvg + 0.5 && isPlayerOutOfPosition(p, p.assignedSlot) && !p.isNationalityWithdrawn);
    if (oopComplainer && Math.random() < 0.45) {
      const slotLabel = getFormationSlotLabel((oopComplainer.assignedSlot as FormationPosition) || ('CM1' as FormationPosition), activeFormation);
      setSystemEmails((prev) => [{
        id: `oop_${Date.now()}_${oopComplainer.id}`,
        federation: (currentFederation || 'NIGERIA') as 'NIGERIA' | 'USA',
        sender: oopComplainer.name,
        subject: `Concern about my role (${slotLabel})`,
        body: `Coach, I respect the plan, but playing me at ${slotLabel} is hurting my rhythm. I'm one of the stronger players in this squad and I need to be used in my natural role to perform for ${currentFederation === 'USA' ? 'the USMNT' : 'Nigeria'}. Please fix this.`,
        date: nextDate,
        read: false,
      }, ...prev].slice(0, 40));
      // morale hit (young players don't care)
      const applyHit = (p: PlayerData) => p.id === oopComplainer.id ? {...p, morale: Math.max(20, p.morale - 8)} : p;
      setStartingSquad((prev) => prev.map(applyHit));
      setNewsFeed((prev) => [`📩 ${oopComplainer.name} is unhappy playing out of position at ${slotLabel}.`, ...prev.slice(0,5)]);
    }
  };

  // TACTICAL PROFILE DATA FOR TAILORED HOMEWORK
  const getProspectTacticalProfile = useCallback((prospect: Prospect) => {
    switch (prospect.id) {
      case 'pr_noah_atubolu':
        return {
          role: 'Bundesliga Starting Sweeper-Keeper',
          filmAnalysis: 'Commanding 6\'3 Freiburg keeper with elite reflex stops and sweeping distribution.',
          tacticalPitch: 'Start over Nwabali with full defensive command and sweeper-keeper distribution.',
          preferredRole: 'Undisputed #1 Starting Goalkeeper',
        };
      case 'pr_honest_ahanor':
        return {
          role: 'Elite Left-Footed Progressive CB',
          filmAnalysis: 'Prodigious 18-year-old Crystal Palace ball-carrier with razor-sharp line-breaking passes.',
          tacticalPitch: 'Pairing left-footed ball progression with Calvin Bassey for an impenetrable backline.',
          preferredRole: 'Starting Left Center-Back Anchor',
        };
      case 'pr_samu_aghehowa':
        return {
          role: 'World-Class Direct Box Striker',
          filmAnalysis: 'Colossal 6\'4 physical powerhouse at FC Porto with explosive turns of pace.',
          tacticalPitch: 'Leading vertical transitions in a devastating dual-striker dynamic alongside Osimhen.',
          preferredRole: 'Key Starting Striker / Dual Threat',
        };
      case 'pr_nwaneri':
        return {
          role: 'Borussia Dortmund Wonderkid Playmaker',
          filmAnalysis: 'Sublime technical dribbling in right-wing half-spaces and composed finishing at Dortmund.',
          tacticalPitch: 'Unrestricted creative freedom as an inverted right-winger and secondary playmaker.',
          preferredRole: 'Inverted Playmaker / Flank Maestro',
        };
      case 'pr_nnamdi_collins':
        return {
          role: 'Bundesliga Recovery Pace Defender',
          filmAnalysis: '6\'2 Frankfurt center-back boasting 35 km/h recovery speed and elite 1v1 slide tackles.',
          tacticalPitch: 'Anchor of our high-press defensive line to eliminate counter-attack threats.',
          preferredRole: 'High-Line Center-Back Cornerstone',
        };
      case 'pr_tyrique_george':
        return {
          role: 'Explosive Direct Winger (Everton)',
          filmAnalysis: 'Devastating bursts into the box with thunderous long-range shooting for Everton.',
          tacticalPitch: 'Direct wide isolation role to attack fullbacks 1v1 and create high-volume shooting lanes.',
          preferredRole: 'First-Choice Attacking Winger',
        };
      case 'pr_marcandalli':
        return {
          role: 'Towering Serie A Center-Back (Genoa)',
          filmAnalysis: 'Dominant aerial duels, disciplined positioning, and calm build-up play from the back.',
          tacticalPitch: 'Commanding central defender to anchor the back line and win set-piece battles.',
          preferredRole: 'Aerial Backline Anchor',
        };
      case 'pr_tosin_adarabioyo':
        return {
          role: '6\'5 Tottenham Tower',
          filmAnalysis: 'Calm distribution under press and total aerial dominance at Tottenham.',
          tacticalPitch: 'Deep distributor to bypass opposition mid-blocks with laser diagonals.',
          preferredRole: 'Starting Central Defender',
        };
      case 'pr_iroegbunam':
        return {
          role: 'Hull City Engine Room Destroyer',
          filmAnalysis: 'Tenacious ball-winner at Hull City with rapid transition carrying.',
          tacticalPitch: 'Forming an impenetrable double pivot alongside Wilfred Ndidi.',
          preferredRole: 'Central Defensive Midfield Engine',
        };
      case 'pr_udogie':
        return {
          role: 'World-Class Inverted Left-Back',
          filmAnalysis: 'Relentless physical surge into half-spaces and recovery tackling at Tottenham.',
          tacticalPitch: 'Inverted fullback system with freedom to join midfield attacks.',
          preferredRole: 'Starting Dynamic Left-Back',
        };
      case 'pr_chukwuemeka':
        return {
          role: 'Silky Dortmund Midfield Conductor',
          filmAnalysis: 'Gliding dribbler who breaks lines with deceptive body feints at Borussia Dortmund.',
          tacticalPitch: 'Advanced #8 creative engine with licence to ghost into the penalty box.',
          preferredRole: 'Core Central Playmaker',
        };
      case 'pr_lesley_ugochukwu':
        return {
          role: 'Chelsea Physical Midfield Powerhouse',
          filmAnalysis: 'Formidable aerial presence and clean ball distribution at Chelsea.',
          tacticalPitch: 'Midfield anchor maintaining defensive balance when fullbacks surge forward.',
          preferredRole: 'Shielding Midfielder',
        };
      case 'pr_michael_kayode':
        return {
          role: 'Explosive Brentford Fullback',
          filmAnalysis: 'Blistering overlapping pace and resilient 1v1 defense for Brentford.',
          tacticalPitch: 'Locking down the right flank while providing relentless overlapping crosses.',
          preferredRole: 'Starting Right-Back',
        };
      case 'pr_jeff_ekhator':
        return {
          role: 'Electric Juventus Young Striker',
          filmAnalysis: 'Fearless pressing and instinctive near-post runs at Juventus.',
          tacticalPitch: 'Dynamic striking weapon providing explosive impact in high-intensity phases.',
          preferredRole: 'Key Striking Weapon',
        };
      case 'pr_francis_onyeka':
        return {
          role: 'Leverkusen Academy Creative Gem',
          filmAnalysis: 'Exceptional first touch and line-breaking vision.',
          tacticalPitch: 'Playmaking conductor orchestrating central buildup.',
          preferredRole: 'Creative Midfield Gem',
        };
      case 'pr_george_ilenikhena':
        return {
          role: 'Champions League Phenomenon',
          filmAnalysis: 'Cold-blooded penalty box composure and explosive physical frame.',
          tacticalPitch: 'Striker succession plan with structured developmental starts.',
          preferredRole: 'Emerging Striking Star',
        };
      case 'pr_prosper_peter':
        return {
          role: 'Explosive Ligue 1 Prospect',
          filmAnalysis: 'Raw acceleration and aggressive penalty box movement.',
          tacticalPitch: 'Direct striking option to stretch tired opposition lines.',
          preferredRole: 'High-Ceiling Striker',
        };
      case 'pr_wisdom_mike':
        return {
          role: 'Rapid 1v1 Belgian League Winger',
          filmAnalysis: 'Scintillating take-on ability and high-pressing work rate.',
          tacticalPitch: 'High-tempo winger option to create wide overloads.',
          preferredRole: 'Dynamic Winger',
        };
      case 'pr_david_otorbi':
        return {
          role: 'La Liga History-Making Winger',
          filmAnalysis: 'Valencia\'s youngest debutant with blazing acceleration.',
          tacticalPitch: 'High-ceiling wide threat with structured international pathway.',
          preferredRole: 'Explosive Flank Prospect',
        };
      case 'pr_callum_olusesi':
        return {
          role: 'Tottenham Hotspur Midfield Prodigy',
          filmAnalysis: 'Dynamic all-round central midfielder at Tottenham Hotspur with high work-rate and outstanding technical ceiling.',
          tacticalPitch: 'Midfield conductor grooming alongside Iwobi with progressive caps pathway.',
          preferredRole: 'Tottenham Midfield Talent',
        };
      case 'pr_us_demarzi':
        return {
          role: 'AS Roma Goalkeeper (Standby Recruit • 0 Caps)',
          filmAnalysis: 'Agile 19-year-old Italian-American goalkeeper at AS Roma with razor-sharp reaction saves, solid command of the box, and reliable distribution.',
          tacticalPitch: 'Recruited to squad on Standby with 0 caps. Active country-switch defection eligibility to Italy 🇮🇹 until capped in friendlies!',
          preferredRole: 'Emerging Olympic Goalkeeper',
        };
      case 'pr_us_prescott':
        return {
          role: 'Bayern Munich Wonderkid Goalkeeper (GK)',
          filmAnalysis: 'Electric 16-year-old shot-stopper at Bayern Munich possessing razor-sharp reflexes, composed distribution, and commanding box presence.',
          tacticalPitch: 'Start between the posts as our #1 goalkeeper with complete defensive command in our 4-3-3 system.',
          preferredRole: 'Generational Goalkeeper',
        };
      case 'pr_us_nozawa':
        return {
          role: 'Elite Belgian Pro League Shot-Stopper (GK)',
          filmAnalysis: 'Commanding 20-year-old goalkeeper at Royal Antwerp with electric reaction times, reach, and sweeping distributions.',
          tacticalPitch: 'Start as our undisputed #1 goalkeeper to anchor the Olympic defensive spine and build out from the back.',
          preferredRole: 'Undisputed Starting #1 Goalkeeper',
        };
      case 'pr_us_koleosho':
      case 'pr_koleosho':
        return {
          role: 'Paris FC Devastating 1v1 Winger',
          filmAnalysis: 'Blistering acceleration and top-flight dribbling prowess taking on fullbacks for Paris FC.',
          tacticalPitch: 'Direct attacking winger stretching opponent defensive lines and creating wide overloads.',
          preferredRole: 'High-Impact Attacking Winger',
        };
      case 'pr_us_emenalo':
      case 'pr_emenalo':
        return {
          role: 'Dynamic Celtic Left-Back on Loan from Chelsea',
          filmAnalysis: 'Electric overlapping burst, physical 1v1 defensive recovery, and precision crosses for Celtic.',
          tacticalPitch: 'First-choice attacking left-back system with full license to surge forward and deliver crosses.',
          preferredRole: 'Starting Modern Left-Back',
        };
      case 'pr_us_bombino':
        return {
          role: 'Resolute Championship Left-Back (Stoke City)',
          filmAnalysis: 'Tenacious Italian-American left-back boasting solid defensive discipline and clean transitional passing at Stoke City.',
          tacticalPitch: 'Left-back defensive anchor providing backline security against elite wide counter-attacks.',
          preferredRole: 'Starting Left-Back Option',
        };
      case 'pr_us_blesa':
        return {
          role: 'Primeira Liga Physical Box Striker (Rio Ave)',
          filmAnalysis: 'Devastating penalty-box composure and powerful aerial hold-up play in Portugal Primeira Liga.',
          tacticalPitch: 'Focal target striker bringing clinical conversion and physical hold-up to unleash wing runners.',
          preferredRole: 'Clinical Center-Forward',
        };
      case 'pr_us_adeniran':
      case 'pr_adeniran':
        return {
          role: 'Austrian Bundesliga Firepower Striker (LASK)',
          filmAnalysis: 'Imposing 6\'2 striker with rapid bursts into the box and thunderous finishing at LASK in Austria.',
          tacticalPitch: 'Leading high-intensity central pressing and providing direct vertical focal point in the 4-3-3.',
          preferredRole: 'Target Center-Forward',
        };
      case 'pr_us_bentt':
        return {
          role: 'Brentford Senior Squad Central Playmaker',
          filmAnalysis: 'Silky midfield conductor with great composure in tight corridors and progressive line-breaking passing.',
          tacticalPitch: 'Central midfield conductor orchestrating tempo between our double pivot and front three.',
          preferredRole: 'Creative Central Midfielder',
        };
      case 'pr_us_culbreath':
        return {
          role: 'Leverkusen Dynamic Right Winger (RW)',
          filmAnalysis: 'Silky line-breaking passes, rapid acceleration, and dangerous crosses cutting in from the right flank.',
          tacticalPitch: 'Creative attacking right-winger operating high and wide in the 4-3-3 front three.',
          preferredRole: 'Dynamic Right Winger',
        };
      case 'pr_us_chase':
        return {
          role: 'Towering Bundesliga Central Defender',
          filmAnalysis: '6\'2 VfB Stuttgart center-back boasting commanding aerial reach and physical presence.',
          tacticalPitch: 'Anchor our Olympic defensive spine and dominate opposing set-pieces.',
          preferredRole: 'Commanding Center-Back Anchor',
        };
      case 'pr_us_ojea':
        return {
          role: 'Anderlecht / Spain / Belgium Elite Attacking Winger',
          filmAnalysis: 'World-class 1v1 dribbler with lightning lateral burst, low center of gravity, and deadly cut-backs.',
          tacticalPitch: 'Marquee left-winger isolation role with total creative freedom to terrorize opposing fullbacks.',
          preferredRole: 'Elite Attacking Winger',
        };
      case 'pr_us_skovsgaard':
        return {
          role: '15-Year-Old Phenomenal Scandinavian Striker',
          filmAnalysis: 'Generational penalty box instincts, lethal finishing with both feet, and rapid acceleration at KFUM-Kameratene Oslo.',
          tacticalPitch: 'Protected wonderkid pathway with guaranteed senior Olympic tournament exposure.',
          preferredRole: 'Generational Striking Phenomenon',
        };
      case 'pr_us_staff':
        return {
          role: 'Clinical German-American Striker',
          filmAnalysis: 'Intelligent penalty box runs and physical hold-up play in Frankfurt academy.',
          tacticalPitch: 'Target-man presence stretching defensive lines and clinical conversion.',
          preferredRole: 'Box Finisher',
        };
      case 'pr_us_ruffin':
        return {
          role: 'CF Monterrey First-Team Explosive Winger',
          filmAnalysis: 'Rapid 1v1 bursts, vicious acceleration, and curling strikes cutting inside from the right flank for Monterrey.',
          tacticalPitch: 'Direct attacking winger isolating fullbacks and driving into the penalty area.',
          preferredRole: 'Dynamic Right Winger',
        };
      case 'pr_us_mcfarlane':
        return {
          role: 'High-Speed Modern Left-Back (Leicester / Man City)',
          filmAnalysis: 'Explosive pace, aggressive physical tackling, and precision crossing on the overlap for Leicester on loan from Man City.',
          tacticalPitch: 'Dynamic left flank engine providing defensive solidity and attacking overloads.',
          preferredRole: 'Starting Olympic Left-Back',
        };
      case 'pr_us_west':
        return {
          role: 'FC Copenhagen Dynamic Right Winger (RW)',
          filmAnalysis: 'Scandinavian-American winger at FC Copenhagen with sharp acceleration, direct crossing, and intelligent wide positioning.',
          tacticalPitch: 'Attacking right-winger role providing width and precision service into the box.',
          preferredRole: 'Dynamic Right Winger',
        };
      case 'pr_us_fields':
        return {
          role: 'Hoffenheim Clinical Striker (ST)',
          filmAnalysis: 'Clinical 19-year-old German-American center-forward with great physicality and sharp penalty-box instincts at Hoffenheim.',
          tacticalPitch: 'Direct central striking focal point to stretch tired opposition lines and convert half-chances.',
          preferredRole: 'Impact Center-Forward',
        };
      case 'pr_us_dills':
        return {
          role: 'Eintracht Frankfurt Rapid Right-Winger (RW)',
          filmAnalysis: 'Speedy 19-year-old German-American right-winger endowed with sharp acceleration and direct crossing for Frankfurt.',
          tacticalPitch: 'Wide right-winger providing high crossing volume and relentless flank pressing.',
          preferredRole: 'Dynamic Right Winger',
        };
      default:
        return {
          role: 'Dynamic All-Round Midfielder',
          filmAnalysis: 'Mature ball retention and progressive passing range.',
          tacticalPitch:
            currentFederation === 'USA'
              ? 'Midfield apprentice grooming in our Olympic central setup.'
              : 'Midfield apprentice grooming under Alex Iwobi.',
          preferredRole: 'Future Midfield Engine',
        };
    }
  }, []);

  // START NEGOTIATION WITH A PROSPECT
  const startNegotiation = (prospect: Prospect) => {
    if (currentDate >= RECRUITMENT_CUTOFF_DATE) {
      gameAudio.playErrorBuzz();
      setNewsFeed((previous) => [
        `📅 The recruitment window closed on June 30. ${prospect.name} can no longer be recruited this campaign.`,
        ...previous.slice(0, 3),
      ]);
      setActiveTab('OFFICE');
      return;
    }
    gameAudio.playConfirmSelect();
    const existingThread = emailThreads.find(
      (thread) =>
        thread.prospectId === prospect.id &&
        thread.federation === currentFederation &&
        thread.status !== 'CLOSED',
    );
    if (existingThread) {
      openNegotiationThread(existingThread.id);
      return;
    }

    setActiveProspect(prospect);
    setNegotiationPhase(1);
    setNegotiationStep(0);
    setProspectInterest(prospect.interest);
    setProspectPatience(prospect.tier === 'elite' ? 80 : 100);

    const prevMeetings = meetingHistory[prospect.id]?.meetings || 0;
    const lastWeek = meetingHistory[prospect.id]?.lastWeek || 0;
    const lastMatches = meetingHistory[prospect.id]?.lastMatchesPlayed || 0;

    const isRapidRepeat =
      prevMeetings > 0 &&
      currentWeek === lastWeek &&
      friendlyMatchesPlayed === lastMatches;

    const isElite = prospect.tier === 'elite';
    const fedName = currentFederation === 'USA' ? 'USA' : 'Nigeria';
    let biddingWarIntro = '';

    if (isRapidRepeat) {
      biddingWarIntro = `\"Coach, you just spoke with us earlier this week! Unless ${fedName} has shown new results on the pitch or you have an updated proposal, repeating yourself won't change our minds.\"`;
    } else if (prospect.id === 'pr_chukwuemeka') {
      biddingWarIntro = `\"Coach, what are you willing to offer me? I have other federations knocking on my door. The Austrian ÖFB wants me for EURO qualifiers, and England FA is actively pushing my senior debut!\"`;
    } else if (prospect.id === 'pr_marcandalli') {
      biddingWarIntro = `\"Coach, the Italian federation has been tracking me closely at Genoa. What are you willing to put on the table for Nigeria?\"`;
    } else if (prospect.id === 'pr_us_nozawa') {
      biddingWarIntro = `\"Coach, I'm honored, but Japan Samurai Blue have already scouted me as their future senior #1. It will take a truly exceptional project and guaranteed starting role for me to even consider switching.\"`;
    } else if (prospect.id === 'pr_us_koleosho' || prospect.id === 'pr_koleosho') {
      biddingWarIntro = `\"Coach, Italy Azzurri and other federations are in touch with my agent almost weekly. If you want me to commit, your tactical pitch must be airtight.\"`;
    } else if (prospect.id === 'pr_us_ojea') {
      biddingWarIntro = `\"Coach, the Spanish RFEF and Belgian FA have both prepared developmental pathways for me. Convince me why the American Olympic project stands above European powerhouses.\"`;
    } else if (prospect.id === 'pr_us_prescott') {
      biddingWarIntro = `\"Coach, Bayern Munich and the German DFB have mapped out an elite long-term pathway for me. Germany doesn't let top talent go easily. Convincing me to choose Team USA requires an extraordinary project and proven pedigree!\"`;
    } else if (prospect.id === 'pr_us_demarzi') {
      biddingWarIntro = `\"Coach, developing in Rome under the Italian goalkeeper tradition has been a tremendous honor. The FIGC keeps tabs on my academy performances. How does US Soccer plan to support my development?\"`;
    } else if (prospect.id === 'pr_us_ruffin') {
      biddingWarIntro = `\"Coach, I'm playing first-team minutes with Monterrey and Mexico FMF is offering me a direct senior call-up. What can USA offer that matches that?\"`;
    } else if (isElite) {
      biddingWarIntro = `\"Coach, my agent and I are listening, but let's be real: I have direct senior interest from ${prospect.rivalNation}. If ${fedName} wants me, you need to present an airtight tactical plan matching my exact playstyle.\"`;
    } else {
      biddingWarIntro = `\"Coach, what are you willing to offer me? I have other federations knocking on my door from ${prospect.rivalNation}. Convince me why ${fedName}'s project is the right choice.\"`;
    }

    const agentIntro = `Welcome, Coach. ${prospect.name}'s camp has received aggressive interest from ${prospect.dualNations}. We are weighing several international projects. Have you prepared concrete tactical homework for my client?`;
    const threadId = `${prospect.id}_${currentDate}_${Date.now()}`;
    const emails: NegotiationEmail[] = [
      {
        id: `${threadId}_agent`,
        sender: 'Football Agent',
        body: agentIntro,
        outgoing: false,
        week: currentWeek,
        date: currentDate,
      },
      {
        id: `${threadId}_prospect`,
        sender: prospect.name,
        body: biddingWarIntro.replace(/^"|"$/g, ''),
        outgoing: false,
        week: currentWeek,
        date: currentDate,
      },
    ];

    setDialogueLog([
      {
        speaker: 'Football Agent',
        role: 'agent',
        text: agentIntro,
      },
      {
        speaker: prospect.name,
        role: 'prospect',
        text: emails[1].body,
      },
    ]);
    setEmailThreads((prev) => [
      {
        id: threadId,
        prospectId: prospect.id,
        federation: currentFederation,
        subject: `International commitment: ${prospect.name}`,
        emails,
        phase: 1,
        interest: prospect.interest,
        patience: prospect.tier === 'elite' ? 80 : 100,
        status: 'OPEN',
        updatedDate: currentDate,
        updatedWeek: currentWeek,
      },
      ...prev,
    ]);
    setActiveThreadId(threadId);
    setSelectedEmailPrompt(null);
    setActiveTab('INBOX');
  };

  // EXECUTE CONTRACT SIGNING
  const executeContractSigning = (
    prospect: Prospect,
    executionDate = currentDate,
  ) => {
    if (executionDate >= RECRUITMENT_CUTOFF_DATE) {
      gameAudio.playErrorBuzz();
      setNewsFeed((previous) => [
        `📅 ${prospect.name} could not be signed because the recruitment window closed on June 30.`,
        ...previous.slice(0, 3),
      ]);
      setActiveProspect(null);
      return;
    }
    gameAudio.playLevelUpStinger();
    if (activeThreadId) {
      setEmailThreads((prev) =>
        prev.map((thread) =>
          thread.id === activeThreadId
            ? {
                ...thread,
                status: 'CLOSED',
                updatedDate: executionDate,
                updatedWeek: getCalendarWeek(executionDate),
              }
            : thread,
        ),
      );
    }
    const signedProspect = {...prospect, status: 'SIGNED' as const};

    setProspects((prev) =>
      prev.map((p) => (p.id === prospect.id ? signedProspect : p)),
    );

    const newPlayer: PlayerData = {
      id: `signed_${signedProspect.id}`,
      name: signedProspect.name,
      position: signedProspect.position,
      alternatePositions: signedProspect.alternatePositions,
      assignedSlot: signedProspect.preferredSlot,
      ovr: signedProspect.ovr,
      potential: signedProspect.potential,
      age: signedProspect.age,
      jerseyNumber: signedProspect.preferredJersey,
      dualNations: signedProspect.dualNations,
      allConnectedCountries: getConnectedCountries(signedProspect),
      club: signedProspect.club,
      morale: 95,
      isRecruit: true,
      caps: 0,
      isCapLocked: false,
      birthCountry: signedProspect.rivalNation,
      fitness: 100,
      injuryWeeks: 0,
      promisedMinutes: true,
      assetKey: signedProspect.assetKey,
      isOverage: signedProspect.age > 23,
    };

    setStandbySquad((previous) => [
      {...newPlayer, assignedSlot: 'STANDBY'},
      ...previous,
    ]);

    const celebrationNews = `🌟 HISTORIC SIGNING: ${signedProspect.name} commits to ${currentFederation === 'USA' ? 'the United States' : 'Nigeria'} (0/3 Caps)! Needs 3 international appearances to achieve permanent FIFA Cap-Lock!`;
    setNewsFeed((prev) => [celebrationNews, ...prev.slice(0, 4)]);

    // Update meeting history
    setMeetingHistory((prev) => ({
      ...prev,
      [prospect.id]: {
        meetings: (prev[prospect.id]?.meetings || 0) + 1,
        lastWeek: currentWeek,
        lastMatchesPlayed: friendlyMatchesPlayed,
      },
    }));

    setActiveProspect(null);
    setCelebrationProspect(signedProspect);

    if (Math.random() < 0.25) {
      setTimeout(() => triggerOfficeDilemma('PLAYING_TIME'), 1000);
    }
  };

  // MULTI-STAGE NEGOTIATION CHOICE HANDLER
  const handleSelectNegotiationChoice = (choice: {
    category: string;
    coachSpeech: string;
    prospectReaction: string;
    agentReaction: string;
    interestDelta: number;
    patienceDelta: number;
    action?: () => void;
  }) => {
    if (!activeProspect) return;

    if (choice.action) {
      choice.action();
      return;
    }

    const nextInterest = Math.max(
      5,
      Math.min(100, prospectInterest + choice.interestDelta),
    );
    const nextPatience = Math.max(
      0,
      Math.min(100, prospectPatience + choice.patienceDelta),
    );

    setProspectInterest(nextInterest);
    setProspectPatience(nextPatience);

    // Play appropriate sound effect
    if (choice.patienceDelta < 0) {
      gameAudio.playErrorBuzz();
    } else if (choice.interestDelta >= 18) {
      gameAudio.playCoinPickup();
    } else {
      gameAudio.playConfirmSelect();
    }

    setDialogueLog((prev) => [
      ...prev,
      {speaker: currentManagerName, role: 'coach', text: choice.coachSpeech},
      {speaker: activeProspect.name, role: 'prospect', text: choice.prospectReaction},
      {speaker: 'Football Agent', role: 'agent', text: choice.agentReaction},
    ]);

    // Check if patience collapsed
    if (nextPatience <= 0) {
      setTimeout(() => {
        gameAudio.playErrorBuzz();
        setDialogueLog((prev) => [
          ...prev,
          {
            speaker: 'Football Agent',
            role: 'agent',
            text: `Coach, this conversation is going in circles and your empty promises are wasting our time. My client is keeping his options open with ${activeProspect.rivalNation}. Negotiations are terminated for this window.`,
          },
          {
            speaker: activeProspect.name,
            role: 'prospect',
            text: `I think we are done here. Good luck with your team, Coach.`,
          },
        ]);
        setProspects((prev) =>
          prev.map((p) =>
            p.id === activeProspect.id
              ? {...p, status: 'STALLED', stalledWeeks: 2, interest: Math.max(10, nextInterest - 10)}
              : p,
          ),
        );
        setNewsFeed((prev) => [
          `❌ NEGOTIATIONS COLLAPSED: Talks with ${activeProspect.name} broke down! Agent cited lack of tactical seriousness.`,
          ...prev.slice(0, 4),
        ]);
        setTimeout(() => {
          setActiveProspect(null);
        }, 2200);
      }, 600);
      return;
    }

    // Advance to next conversational phase
    if (negotiationPhase === 1) {
      setNegotiationPhase(2);
    } else if (negotiationPhase === 2) {
      setNegotiationPhase(3);
    }
  };

  const handleSendNegotiationEmail = (choice: {
    category: string;
    coachSpeech: string;
    prospectReaction: string;
    agentReaction: string;
    interestDelta: number;
    patienceDelta: number;
  }) => {
    if (!activeProspect || !activeThreadId) return;
    const thread = emailThreads.find(
      (item) =>
        item.id === activeThreadId &&
        item.federation === currentFederation,
    );
    if (!thread || thread.status !== 'OPEN') return;

    gameAudio.playConfirmSelect();
    const outgoingEmail: NegotiationEmail = {
      id: `${thread.id}_${Date.now()}_coach`,
      sender: currentManagerName,
      body: choice.coachSpeech,
      outgoing: true,
      week: currentWeek,
      date: currentDate,
    };

    setEmailThreads((prev) =>
      prev.map((item) =>
        item.id === thread.id
          ? {
              ...item,
              emails: [...item.emails, outgoingEmail],
              status: 'WAITING',
              pendingReply: {
                prospectReaction: choice.prospectReaction,
                agentReaction: choice.agentReaction,
                interestDelta: choice.interestDelta,
                patienceDelta: choice.patienceDelta,
              },
              replyDueDate: addCalendarDays(currentDate, 1),
              updatedDate: currentDate,
              updatedWeek: currentWeek,
            }
          : item,
      ),
    );
  };

  // Right-click bio access from any squad card.
  const openPlayerBio = useCallback((player: PlayerData) => {
    gameAudio.playCrispClick();
    setBioPlayer(player);
  }, []);

  // SWAPPING ROSTER POSITIONS (Across 11 Starters, 15 Bench/Reserves, and Standby Cut-List)
  const handlePlayerSlotClick = (clickedPlayer: PlayerData) => {
    gameAudio.playCrispClick();

    if (
      currentDate >= RECRUITMENT_CUTOFF_DATE &&
      (standbySquad.some((player) => player.id === clickedPlayer.id) ||
        (selectedSquadPlayerId !== null &&
          standbySquad.some(
            (player) => player.id === selectedSquadPlayerId,
          )))
    ) {
      gameAudio.playErrorBuzz();
      setSelectedSquadPlayerId(null);
      return;
    }

    if (clickedPlayer.isNationalityWithdrawn) {
      gameAudio.playErrorBuzz();
      setBioPlayer(clickedPlayer);
      return;
    }
    if (!selectedSquadPlayerId) {
      setSelectedSquadPlayerId(clickedPlayer.id);
      return;
    }

    if (selectedSquadPlayerId === clickedPlayer.id) {
      setSelectedSquadPlayerId(null);
      return;
    }

    const allSquad = [...startingSquad, ...benchSquad, ...standbySquad];
    const p1 = allSquad.find((p) => p.id === selectedSquadPlayerId);
    const p2 = clickedPlayer;

    if (!p1 || !p2) {
      setSelectedSquadPlayerId(null);
      return;
    }

    if (p1.isNationalityWithdrawn) {
      gameAudio.playErrorBuzz();
      setBioPlayer(p1);
      setSelectedSquadPlayerId(null);
      return;
    }

    const isP1Standby = standbySquad.some((p) => p.id === p1.id);
    const isP2Standby = standbySquad.some((p) => p.id === p2.id);

    // INJURY RESTRICTION: Injured players cannot be placed into the Starting XI!
    const isTargetingStart =
      startingSquad.some((p) => p.id === p1.id) ||
      startingSquad.some((p) => p.id === p2.id);
    if (isTargetingStart) {
      if (p1.injuryWeeks && p1.injuryWeeks > 0 && !startingSquad.some((p) => p.id === p1.id)) {
        gameAudio.playErrorBuzz();
        setNewsFeed((prev) => [
          `🚑 MEDICAL RESTRICTION: ${p1.name} cannot start! Sidelined with ${p1.injuryName || 'injury'} for ${p1.injuryWeeks} match(es). Rotate squad!`,
          ...prev.slice(0, 4),
        ]);
        setSelectedSquadPlayerId(null);
        return;
      }
      if (p2.injuryWeeks && p2.injuryWeeks > 0 && !startingSquad.some((p) => p.id === p2.id)) {
        gameAudio.playErrorBuzz();
        setNewsFeed((prev) => [
          `🚑 MEDICAL RESTRICTION: ${p2.name} cannot start! Sidelined with ${p2.injuryName || 'injury'} for ${p2.injuryWeeks} match(es). Rotate squad!`,
          ...prev.slice(0, 4),
        ]);
        setSelectedSquadPlayerId(null);
        return;
      }
    }

    // Case A: Swapping between Active 26 Squad and Standby Pool
    if (isP1Standby !== isP2Standby) {
      const activePlayer = isP1Standby ? p2 : p1;
      const standbyPlayer = isP1Standby ? p1 : p2;

      // activePlayer is demoted to Standby; standbyPlayer takes activePlayer's slot!
      const targetSlot = activePlayer.assignedSlot || 'BENCH';

      if (startingSquad.some((p) => p.id === activePlayer.id)) {
        setStartingSquad((prev) =>
          prev.map((p) =>
            p.id === activePlayer.id
              ? {...standbyPlayer, assignedSlot: targetSlot, morale: 90}
              : p,
          ),
        );
      } else {
        setBenchSquad((prev) =>
          prev.map((p) =>
            p.id === activePlayer.id
              ? {...standbyPlayer, assignedSlot: targetSlot, morale: 90}
              : p,
          ),
        );
      }

      const demoteMoraleDrop =
        currentFederation === 'USA'
          ? (activePlayer.isOverage || activePlayer.age > 23)
            ? 5 // Senior veterans are unphased
            : 20 // U-23 prospects fighting for Olympic spots are hit hard
          : 15;

      setStandbySquad((prev) =>
        prev
          .filter((p) => p.id !== standbyPlayer.id)
          .concat({
            ...activePlayer,
            assignedSlot: 'STANDBY',
            morale: Math.max(30, activePlayer.morale - demoteMoraleDrop),
          }),
      );

      // Warning when omitting high reputation or unlocked prospect
      const feathersRuffled = activePlayer.ovr >= 76 || activePlayer.isRecruit;
      const defectionAlert = !activePlayer.isCapLocked && activePlayer.caps < 3;

      setNewsFeed((prev) => [
        `⚠️ 26-MAN ADJUSTMENT: ${standbyPlayer.name} promoted to 26; ${activePlayer.name} moved to Standby Cut-List!${
          feathersRuffled ? ' Feathers ruffled (-15 Morale)!' : ''
        }${defectionAlert ? ' 🚨 Acute defection risk (<3 Caps)!' : ''}`,
        ...prev.slice(0, 4),
      ]);

      if (feathersRuffled || defectionAlert) {
        gameAudio.playErrorBuzz();
      } else {
        gameAudio.playConfirmSelect();
      }

      setSelectedSquadPlayerId(null);
      return;
    }

    // Case B: Swapping within Standby pool (no-op, just clear selection)
    if (isP1Standby && isP2Standby) {
      setSelectedSquadPlayerId(null);
      return;
    }

    // Case C: Standard swapping between Starting XI, Bench, and Reserves
    const slot1 = p1.assignedSlot;
    const slot2 = p2.assignedSlot;

    const isP1Starting = startingSquad.some((p) => p.id === p1.id);
    const isP2Starting = startingSquad.some((p) => p.id === p2.id);

    if (isP1Starting !== isP2Starting) {
      const startingPlayer = isP1Starting ? p1 : p2;
      const subPlayer = isP1Starting ? p2 : p1;
      const targetSubSlot = subPlayer.assignedSlot || 'BENCH';

      const updatedStarting = startingSquad
        .filter((p) => p.id !== startingPlayer.id)
        .concat({...subPlayer, assignedSlot: startingPlayer.assignedSlot});

      const updatedBench = benchSquad
        .filter((p) => p.id !== subPlayer.id)
        .concat({...startingPlayer, assignedSlot: targetSubSlot});

      setStartingSquad(updatedStarting);
      setBenchSquad(updatedBench);
    } else if (isP1Starting && isP2Starting) {
      setStartingSquad((prev) =>
        prev.map((p) => {
          if (p.id === p1.id) return {...p, assignedSlot: slot2};
          if (p.id === p2.id) return {...p, assignedSlot: slot1};
          return p;
        }),
      );
    } else {
      setBenchSquad((prev) =>
        prev.map((p) => {
          if (p.id === p1.id) return {...p, assignedSlot: slot2};
          if (p.id === p2.id) return {...p, assignedSlot: slot1};
          return p;
        }),
      );
    }

    gameAudio.playConfirmSelect();
    setSelectedSquadPlayerId(null);
  };

  // Quick Action: Move player between Bench and Reserves
  const handleToggleBenchReserve = (player: PlayerData) => {
    gameAudio.playCrispClick();
    if (player.isNationalityWithdrawn) {
      gameAudio.playErrorBuzz();
      setBioPlayer(player);
      return;
    }
    const currentSlot = player.assignedSlot;
    const newSlot: 'BENCH' | 'RESERVE' = currentSlot === 'BENCH' ? 'RESERVE' : 'BENCH';

    // Check capacity constraints: Bench max 9, Reserves max 6
    const benchCount = benchSquad.filter((p) => p.assignedSlot === 'BENCH').length;
    const reserveCount = benchSquad.filter((p) => p.assignedSlot === 'RESERVE').length;

    if (newSlot === 'BENCH' && benchCount >= 9) {
      // Find lowest rated player on bench to swap to reserve
      const benchPlayers = benchSquad.filter((p) => p.assignedSlot === 'BENCH').sort((a, b) => a.ovr - b.ovr);
      const swapCandidate = benchPlayers[0];
      if (swapCandidate) {
        setBenchSquad((prev) =>
          prev.map((p) => {
            if (p.id === player.id) return {...p, assignedSlot: 'BENCH'};
            if (p.id === swapCandidate.id) return {...p, assignedSlot: 'RESERVE'};
            return p;
          }),
        );
        gameAudio.playConfirmSelect();
        return;
      }
    }

    if (newSlot === 'RESERVE' && reserveCount >= 6) {
      // Find player on reserves to swap to bench
      const reservePlayers = benchSquad.filter((p) => p.assignedSlot === 'RESERVE').sort((a, b) => b.ovr - a.ovr);
      const swapCandidate = reservePlayers[0];
      if (swapCandidate) {
        setBenchSquad((prev) =>
          prev.map((p) => {
            if (p.id === player.id) return {...p, assignedSlot: 'RESERVE'};
            if (p.id === swapCandidate.id) return {...p, assignedSlot: 'BENCH'};
            return p;
          }),
        );
        gameAudio.playConfirmSelect();
        return;
      }
    }

    setBenchSquad((prev) =>
      prev.map((p) => (p.id === player.id ? {...p, assignedSlot: newSlot} : p)),
    );
    gameAudio.playConfirmSelect();
  };

  // Dedicated Actions for 26-Man Squad Management
  const handleDemoteToStandby = (player: PlayerData) => {
    if (currentDate >= RECRUITMENT_CUTOFF_DATE) {
      gameAudio.playErrorBuzz();
      return;
    }
    gameAudio.playCrispClick();
    if (player.isNationalityWithdrawn) {
      gameAudio.playErrorBuzz();
      setBioPlayer(player);
      return;
    }
    const totalActive = startingSquad.length + benchSquad.length;
    if (totalActive <= 11) {
      // Cannot cut below starting 11
      gameAudio.playErrorBuzz();
      return;
    }

    setBenchSquad((prev) => prev.filter((p) => p.id !== player.id));
    setStartingSquad((prev) => prev.filter((p) => p.id !== player.id));

    const demoteMoraleDrop =
      currentFederation === 'USA'
        ? (player.isOverage || player.age > 23)
          ? 5 // Senior veterans are unphased
          : 22 // U-23 prospects fighting for Olympic spots are hit hard
        : 15;

    setStandbySquad((prev) => [
      {
        ...player,
        assignedSlot: 'STANDBY',
        morale: Math.max(25, player.morale - demoteMoraleDrop),
      },
      ...prev,
    ]);

    const feathersRuffled = player.ovr >= 76 || player.isRecruit;
    const defectionAlert = !player.isCapLocked && player.caps < 3;

    setNewsFeed((prev) => [
      `⚠️ 26-MAN CUT: ${player.name} moved to Standby Cut-List!${
        feathersRuffled ? ' Feathers ruffled (-15 Morale)!' : ''
      }${defectionAlert ? ' 🚨 Defection risk surged (<3 Caps)!' : ''}`,
      ...prev.slice(0, 4),
    ]);

    if (feathersRuffled || defectionAlert) {
      gameAudio.playErrorBuzz();
    } else {
      gameAudio.playConfirmSelect();
    }
  };

  const handlePromoteFromStandby = (player: PlayerData) => {
    if (currentDate >= RECRUITMENT_CUTOFF_DATE) {
      gameAudio.playErrorBuzz();
      return;
    }
    gameAudio.playConfirmSelect();
    if (player.isNationalityWithdrawn) {
      gameAudio.playErrorBuzz();
      setBioPlayer(player);
      return;
    }
    const totalActive = startingSquad.length + benchSquad.length;

    if (totalActive < 26) {
      // Room in 26-man squad! Add directly
      setStandbySquad((prev) => prev.filter((p) => p.id !== player.id));
      setBenchSquad((prev) => [
        ...prev,
        {...player, assignedSlot: 'RESERVE', morale: 90},
      ]);
      setNewsFeed((prev) => [
        `✅ 26-MAN SQUAD PROMOTION: ${player.name} registered into tournament roster!`,
        ...prev.slice(0, 4),
      ]);
      return;
    }

    // Squad is at 26/26: Swap with lowest-rated reserve to maintain strict 26-man limit!
    const sortedBench = [...benchSquad].sort((a, b) => a.ovr - b.ovr);
    const demoted = sortedBench[0];

    if (!demoted) return;

    setStandbySquad((prev) =>
      prev
        .filter((p) => p.id !== player.id)
        .concat({
          ...demoted,
          assignedSlot: 'STANDBY',
          morale: Math.max(30, demoted.morale - 15),
        }),
    );

    setBenchSquad((prev) =>
      prev.map((p) =>
        p.id === demoted.id
          ? {...player, assignedSlot: demoted.assignedSlot || 'RESERVE', morale: 90}
          : p,
      ),
    );

    setNewsFeed((prev) => [
      `📋 26-MAN ADJUSTMENT: ${player.name} promoted to tournament squad; ${demoted.name} moved to Standby Cut-List (26/26 limit maintained).`,
      ...prev.slice(0, 4),
    ]);
  };

  // =========================================================================
  // FRIENDLY MATCH SIMULATION ENGINE & DYNAMIC PLAYER DEVELOPMENT
  // =========================================================================
  const generateMatchSimulation = useCallback(
    (opponent: FriendlyOpponent, tactic: 'PRESS' | 'BALANCED' | 'COUNTER') => {
      const oppProfile = getOpponentProfile(opponent);

      // Calculate effective team ratings with tactic modifier & harmony bonus
      let tacticBonusAtk = 0;
      let tacticBonusDef = 0;
      if (tactic === 'PRESS') {
        tacticBonusAtk = 2.5;
        tacticBonusDef = -1.5;
      } else if (tactic === 'COUNTER') {
        tacticBonusAtk = 1.0;
        tacticBonusDef = 1.5;
      } else {
        tacticBonusAtk = 1.0;
        tacticBonusDef = 0.5;
      }

      const harmonyBonus = (effectiveHarmony - 75) * 0.05;
      const effectiveNigeriaOvr = squadRating + tacticBonusAtk + harmonyBonus;
      const effectiveOpponentOvr = oppProfile.ovr;
      const ovrDiff = effectiveNigeriaOvr - effectiveOpponentOvr;

      // Determine score probabilities
      let expectedHome = Math.max(
        0,
        Math.min(5, 1.4 + ovrDiff * 0.18 + (Math.random() * 0.8 - 0.4)),
      );
      let expectedAway = Math.max(
        0,
        Math.min(5, 1.2 - ovrDiff * 0.16 + (Math.random() * 0.8 - 0.4)),
      );

      const homeGoals = Math.round(expectedHome);
      const awayGoals = Math.round(expectedAway);

      // Generate Timeline Events
      const events: MatchEvent[] = [];
      const minutePool = [8, 17, 26, 38, 44, 52, 63, 71, 79, 88, 92];

      const attackers = startingSquad.filter((p) =>
        ['ST', 'LW', 'RW'].includes(p.position),
      );
      const midfielders = startingSquad.filter((p) =>
        ['CM', 'CDM'].includes(p.position),
      );
      const defenders = startingSquad.filter((p) =>
        ['CB', 'LB', 'RB'].includes(p.position),
      );
      const gk = startingSquad.find((p) => p.position === 'GK') || startingSquad[0];

      // Occasional Injuries System (Calculated on Starters based on fatigue)
      const matchInjuries: {playerId: string; name: string; type: string; weeks: number}[] = [];
      for (const p of startingSquad) {
        if (matchInjuries.length >= 2) break;
        let injuryRisk = 0.025; // Base low risk (Green: 80-100%)
        if (p.fitness < 50) {
          injuryRisk = 0.35; // High risk (Red: <50%)
        } else if (p.fitness < 80) {
          injuryRisk = 0.12; // Moderate risk (Yellow: 50-79%)
        }

        if (Math.random() < injuryRisk) {
          const randRoll = Math.random();
          const weeks = randRoll < 0.5 ? 1 : randRoll < 0.8 ? 2 : 3;
          const type =
            weeks === 1
              ? 'Knock (1 match)'
              : weeks === 2
              ? 'Hamstring strain (2 matches)'
              : 'Ankle sprain (3 matches)';
          matchInjuries.push({playerId: p.id, name: p.name, type, weeks});
          events.push({
            minute: Math.floor(Math.random() * 45 + 30),
            type: 'CARD',
            description: `🚑 INJURY: ${p.name} pulls up clutching his leg! Sidelined with ${type}.`,
          });
        }
      }

      // Home goals events
      for (let i = 0; i < homeGoals; i++) {
        const minute = minutePool[i * 2 + 1] || 15 + i * 25;
        const scorerPool = attackers.length > 0 ? attackers : startingSquad;
        const scorer = scorerPool[Math.floor(Math.random() * scorerPool.length)];
        const assistCandidates = startingSquad.filter((p) => p.id !== scorer.id);
        const assister =
          Math.random() < 0.8
            ? assistCandidates[Math.floor(Math.random() * assistCandidates.length)]
            : undefined;

        events.push({
          minute,
          type: 'GOAL',
          description: `⚽ GOAL ${currentFederation === 'USA' ? 'USA' : 'NIGERIA'}! ${scorer.name} strikes with authority!${
            assister ? ` Assisted by ${assister.name}.` : ''
          }`,
          scorer: scorer.name,
          assister: assister ? assister.name : undefined,
        });
      }

      // Away goals events: If unrecruited dual-nationals are suiting up for the rival, they can score against Nigeria!
      const oppStarArray = opponent.keyStars.split(', ');
      const rivalDualNames = oppProfile.activeForRival.map((d) => d.name);

      for (let j = 0; j < awayGoals; j++) {
        const minute = minutePool[j * 2] || 20 + j * 30;
        const isDualScorer = rivalDualNames.length > 0 && Math.random() < 0.55;
        const oppScorer = isDualScorer
          ? rivalDualNames[Math.floor(Math.random() * rivalDualNames.length)]
          : oppStarArray[j % oppStarArray.length] || 'Opponent Forward';

        events.push({
          minute,
          type: 'OPP_GOAL',
          description: isDualScorer
            ? `🚨 GOAL ${opponent.name}! ${oppScorer} (unrecruited dual-national suiting up against ${currentFederation === 'USA' ? 'USA' : 'Nigeria'}) fires past ${gk.name}!`
            : `🚨 GOAL ${opponent.name}! ${oppScorer} breaks through the defense to beat ${gk.name}!`,
          scorer: oppScorer,
        });
      }

      // Opponent Goalkeeper Spotlight: If Germany and Noah Atubolu is unrecruited, he starts in goal for Germany!
      const isAtuboluGermanyGK =
        opponent.id === 'germany' &&
        oppProfile.activeForRival.some((p) => p.id === 'pr_noah_atubolu');

      if (isAtuboluGermanyGK) {
        events.push({
          minute: 41,
          type: 'SAVE',
          description: `🧤 WORLD-CLASS SAVE: Noah Atubolu (starting in goal for Germany) leaps across the woodwork to tip a vicious curling strike over the crossbar!`,
        });
      }

      // Add match moments for Nigeria (Strictly using actual players on pitch)
      if (gk) {
        events.push({
          minute: 34,
          type: 'SAVE',
          description: `🧤 SPECTACULAR SAVE: ${gk.name} dives acrobatically to tip a fierce blast away!`,
        });
      }
      if (defenders.length > 0) {
        const def = defenders[Math.floor(Math.random() * defenders.length)];
        events.push({
          minute: 68,
          type: 'TACKLE',
          description: `🛡️ CRUNCHING TACKLE: ${def.name} wins a decisive tackle inside the 18-yard box!`,
        });
      }
      if (midfielders.length > 0) {
        const mid = midfielders[Math.floor(Math.random() * midfielders.length)];
        events.push({
          minute: 55,
          type: 'CHANCE',
          description: `⚡ THREAT: ${mid.name} dictates play from deep and unleashes a curling rocket!`,
        });
      }

      // Sort events by minute
      events.sort((a, b) => a.minute - b.minute);

      const matchResult =
        homeGoals > awayGoals
          ? 'WIN'
          : homeGoals === awayGoals
          ? 'DRAW'
          : 'LOSS';

      const possession = Math.round(
        50 +
          ovrDiff * 1.5 +
          (tactic === 'PRESS' ? 4 : tactic === 'COUNTER' ? -4 : 0) +
          (Math.random() * 6 - 3),
      );
      const shotsHome = Math.max(5, homeGoals * 3 + Math.floor(Math.random() * 5));
      const shotsAway = Math.max(4, awayGoals * 3 + Math.floor(Math.random() * 4));
      const shotsOnTargetHome = Math.max(homeGoals, Math.floor(shotsHome * 0.55));
      const shotsOnTargetAway = Math.max(awayGoals, Math.floor(shotsAway * 0.5));

      // Calculate Player Match Ratings & Development XP
      let bestRating = 0;
      let motmId = '';

      const playerStats: PlayerMatchStat[] = startingSquad.map((player) => {
        let baseRating =
          6.5 +
          (matchResult === 'WIN' ? 0.7 : matchResult === 'DRAW' ? 0.2 : -0.3) +
          (player.ovr >= 82 ? 0.4 : 0) +
          (Math.random() * 0.8 - 0.4);

        const goalsScored = events.filter(
          (e) => e.type === 'GOAL' && e.scorer === player.name,
        ).length;
        const assistsMade = events.filter(
          (e) => e.type === 'GOAL' && e.assister === player.name,
        ).length;

        baseRating += goalsScored * 1.1;
        baseRating += assistsMade * 0.6;

        const isCleanSheet =
          awayGoals === 0 && ['GK', 'LB', 'CB', 'RB'].includes(player.position);
        if (isCleanSheet) baseRating += 0.8;
        if (awayGoals >= 3 && ['GK', 'LB', 'CB', 'RB'].includes(player.position)) {
          baseRating -= 0.5;
        }

        const finalRating = Math.max(
          6.0,
          Math.min(10.0, Math.round(baseRating * 10) / 10),
        );

        if (finalRating > bestRating) {
          bestRating = finalRating;
          motmId = player.id;
        }

        // Development Calculation:
        let growth = 0;
        const roomToGrow = player.potential - player.ovr;

        if (roomToGrow > 0) {
          const ageBonus =
            player.age <= 19 ? 0.65 : player.age <= 22 ? 0.5 : player.age <= 25 ? 0.3 : 0.15;
          const perfFactor =
            finalRating >= 8.5
              ? 0.7
              : finalRating >= 7.8
              ? 0.5
              : finalRating >= 7.0
              ? 0.3
              : 0.1;

          const talentBonus = Math.min(1.0, roomToGrow / 10);
          const devChance = (ageBonus + perfFactor + talentBonus) * 0.65;

          if (Math.random() < devChance) {
            if (
              (player.age <= 20 || finalRating >= 8.8) &&
              roomToGrow >= 2 &&
              Math.random() < 0.45
            ) {
              growth = 2;
            } else {
              growth = 1;
            }
          }
        }

        return {
          playerId: player.id,
          name: player.name,
          position: player.position,
          ovr: player.ovr,
          rating: finalRating,
          goals: goalsScored,
          assists: assistsMade,
          cleanSheet: isCleanSheet,
          isMOTM: false,
          growth,
          newOvr: Math.min(player.potential, player.ovr + growth),
        };
      });

      const updatedStats = playerStats.map((p) => ({
        ...p,
        isMOTM: p.playerId === motmId,
      }));

      return {
        opponent,
        tactic:
          tactic === 'PRESS'
            ? currentFederation === 'USA'
              ? 'American High Press'
              : 'Afro-Beat High Press'
            : tactic === 'COUNTER'
            ? currentFederation === 'USA'
              ? 'Direct Vertical Counter'
              : 'Direct Counter-Strike'
            : currentFederation === 'USA'
            ? 'Balanced Tactical Control'
            : 'Balanced Afro Rhythm',
        homeGoals,
        awayGoals,
        timeline: events,
        playerStats: updatedStats,
        possession,
        shotsHome,
        shotsAway,
        shotsOnTargetHome,
        shotsOnTargetAway,
        matchInjuries,
      };
    },
    [squadRating, startingSquad, effectiveHarmony],
  );

  // START LIVE MATCH SIMULATION
  const handleStartFriendlySimulation = (instant = false) => {
    if (returnToInboxForPendingEmail()) return;
    if (!todayFixture) {
      gameAudio.playErrorBuzz();
      setActiveTab('CENTRAL');
      return;
    }
    setSelectedOpponent(todayFixture.opponent);

    // 0. OLYMPIC REGULATION: Max 3 overage players allowed in USA active 26 roster
    if (currentFederation === 'USA' && overageCount > 3) {
      gameAudio.playErrorBuzz();
      setTacticalAlert(
        `Olympic Roster Alert: The Olympic Men's Soccer Tournament strictly permits a maximum of 3 overage players (Age 24+). Your active 26-man tournament roster currently contains ${overageCount} overage players. Please rotate ${overageCount - 3} overage star(s) into Standby or adjust the lineup before kickoff!`,
      );
      setActiveTab('SQUAD');
      return;
    }

    // 1. RULE CHECK: Mandatory Goalkeeper in Starting XI
    const startingGK = startingSquad.find((p) => p.position === 'GK');
    if (!startingGK) {
      gameAudio.playErrorBuzz();
      setTacticalAlert('Match Rule: You must have a Goalkeeper (GK) in your Starting XI!');
      return;
    }

    // 2. MATCHDAY RULE: Mandatory Goalkeeper on the Active Bench!
    const benchGK = benchSquad.find(
      (p) => p.assignedSlot === 'BENCH' && p.position === 'GK',
    );
    if (!benchGK) {
      gameAudio.playErrorBuzz();
      setTacticalAlert('Match Rule: You must have at least one Goalkeeper on the bench!');
      return;
    }

    // 3. Check if any player in the Starting XI is currently sidelined by injury
    const injuredStarters = startingSquad.filter(
      (p) => p.injuryWeeks && p.injuryWeeks > 0,
    );
    if (injuredStarters.length > 0) {
      gameAudio.playErrorBuzz();
      setTacticalAlert(
        `Medical Clearance Denied: ${injuredStarters
          .map((p) => `${p.name} (${p.injuryName || 'Injured'})`)
          .join(', ')} cannot play! Rotate them out of the Starting XI before kickoff.`,
      );
      setActiveTab('SQUAD');
      return;
    }

    // 4. National-team withdrawal: persistently unhappy high-rated players are unselectable
    const withdrawnStarters = startingSquad.filter(
      (p) => p.isNationalityWithdrawn,
    );
    if (withdrawnStarters.length > 0) {
      gameAudio.playErrorBuzz();
      setTacticalAlert(
        `Selection Denied: ${withdrawnStarters
          .map((p) => p.name)
          .join(', ')} has withdrawn interest in representing this national team after prolonged unhappiness. Remove them from the Starting XI before kickoff.`,
      );
      setActiveTab('SQUAD');
      return;
    }

    gameAudio.playConfirmSelect();
    const result = generateMatchSimulation(todayFixture.opponent, selectedTactic);
    setFullMatchResult(result);

    if (instant) {
      setMatchPhase('POST_MATCH');
      setLiveMinute(90);
      setLiveHomeGoals(result.homeGoals);
      setLiveAwayGoals(result.awayGoals);
      setLiveEvents(result.timeline);

      if (result.homeGoals > result.awayGoals) {
        gameAudio.playVictoryFanfare();
      } else {
        gameAudio.playPowerupChime();
      }
    } else {
      setMatchPhase('LIVE_SIM');
      setLiveMinute(0);
      setLiveHomeGoals(0);
      setLiveAwayGoals(0);
      setLiveEvents([]);
      setSimSpeed(1);
    }
  };

  // LIVE SIMULATION CLOCK TICKER
  useEffect(() => {
    if (matchPhase !== 'LIVE_SIM' || !fullMatchResult) return;

    const intervalMs = simSpeed === 3 ? 120 : 350;
    const timer = setInterval(() => {
      setLiveMinute((prevMinute) => {
        const nextMinute = prevMinute + 3;
        if (nextMinute >= 90) {
          clearInterval(timer);
          setLiveMinute(90);
          setLiveHomeGoals(fullMatchResult.homeGoals);
          setLiveAwayGoals(fullMatchResult.awayGoals);
          setLiveEvents(fullMatchResult.timeline);
          setTimeout(() => {
            setMatchPhase('POST_MATCH');
            if (fullMatchResult.homeGoals > fullMatchResult.awayGoals) {
              gameAudio.playVictoryFanfare();
            } else {
              gameAudio.playPowerupChime();
            }
          }, 800);
          return 90;
        }

        const currentEvents = fullMatchResult.timeline.filter(
          (e) => e.minute <= nextMinute,
        );
        const homeCount = currentEvents.filter((e) => e.type === 'GOAL').length;
        const awayCount = currentEvents.filter((e) => e.type === 'OPP_GOAL').length;

        setLiveHomeGoals(homeCount);
        setLiveAwayGoals(awayCount);
        setLiveEvents(currentEvents);

        return nextMinute;
      });
    }, intervalMs);

    return () => clearInterval(timer);
  }, [matchPhase, fullMatchResult, simSpeed]);

  // APPLY DEVELOPMENT PROGRESS, FATIGUE, INJURIES & 3-CAPS LOCKING PERMANENTLY TO SQUAD
  const handleApplyMatchDevelopment = () => {
    if (!fullMatchResult) return;
    gameAudio.playLevelUpStinger();

    const newlyCapLocked: string[] = [];
    const matchInjuries = fullMatchResult.matchInjuries || [];
    const previouslyWithdrawnIds = new Set(
      [...startingSquad, ...benchSquad, ...standbySquad]
        .filter((p) => p.isNationalityWithdrawn)
        .map((p) => p.id),
    );

    // All starters gain +1 international cap, stamina depletion, possible injuries and OVR growth!
    const updatedStarting = startingSquad.map((player) => {
      const stat = fullMatchResult.playerStats.find((s) => s.playerId === player.id);
      const nextCaps = (player.caps || 0) + 1;
      const willBeLocked = player.isCapLocked || nextCaps >= 3;

      if (!player.isCapLocked && willBeLocked) {
        newlyCapLocked.push(player.name);
      }

      const nextOvr = stat && stat.growth > 0 ? stat.newOvr : player.ovr;

      // Fatigue depletion for 90 minutes of international football:
      // GOALKEEPER ENGINE: Goalkeeper physical exertion in soccer matches is drastically lower than outfield running.
      // GK match fatigue drain is reduced by ~85%: A goalkeeper loses only ~1-2% stamina per match and easily stays
      // in the GREEN fitness tier (>= 80%) for 10+ consecutive fixtures!
      let staminaDrop: number;
      if (player.position === 'GK') {
        staminaDrop = Math.floor(Math.random() * 2 + 1); // 1 - 2% drain per match (10+ games in green!)
      } else if (player.ovr >= 85) {
        staminaDrop = Math.floor(Math.random() * 3 + 10); // 10 - 12% drain (leaves at 88 - 90%)
      } else if (player.ovr >= 80) {
        staminaDrop = Math.floor(Math.random() * 3 + 12); // 12 - 14% drain (leaves at 86 - 88%)
      } else if (player.ovr >= 76) {
        staminaDrop = Math.floor(Math.random() * 4 + 18); // 18 - 21% drain (leaves around 79 - 82%)
      } else if (player.ovr >= 72) {
        staminaDrop = Math.floor(Math.random() * 4 + 23); // 23 - 26% drain (leaves around 74 - 77%)
      } else {
        staminaDrop = Math.floor(Math.random() * 5 + 27); // 27 - 31% drain (leaves around 69 - 73%)
      }

      let nextFitness = Math.max(15, player.fitness - staminaDrop);
      // Hard guarantee for Goalkeepers: staying in green fitness tier (>= 80%) easily for 10+ back-to-back games
      if (player.position === 'GK' && player.fitness >= 85) {
        nextFitness = Math.max(82, player.fitness - staminaDrop);
      } else if (player.ovr >= 80 && player.fitness >= 100) {
        nextFitness = Math.max(86, nextFitness); // Guaranteed solidly in GREEN fitness tier (>= 80%)
      } else if (player.ovr >= 80) {
        nextFitness = Math.max(20, nextFitness);
      }

      // Check if player sustained an injury in this match
      const sustainedInjury = matchInjuries.find((inj) => inj.playerId === player.id);

      return applyWeeklyMoraleChange(
        {
          ...player,
          ovr: nextOvr,
          caps: nextCaps,
          isCapLocked: willBeLocked,
          dualNations: willBeLocked
            ? currentFederation === 'USA'
              ? 'USA'
              : 'Nigeria'
            : player.dualNations,
          fitness: nextFitness,
          injuryWeeks: sustainedInjury ? sustainedInjury.weeks : 0,
          injuryName: sustainedInjury ? sustainedInjury.type : undefined,
        },
        makeMoraleContext(true, false),
      );
    });

    // Build chemistry through starting-XI links played together in this fixture
    const formationConfig = FORMATIONS[activeFormation] || FORMATIONS['4-3-3'];
    const {squad: bondedStarting, upgraded} = applyChemistryTraining(
      updatedStarting,
      formationConfig.pairs,
      1,
    );
    setStartingSquad(bondedStarting);
    if (upgraded.length > 0) {
      const featured = upgraded.find((pair) => pair.level === 1) || upgraded[0];
      setNewsFeed((prev) => [
        `🤝 CHEMISTRY: ${featured.a.name} & ${featured.b.name} build a stronger on-pitch bond (Stage ${featured.level}/3).`,
        ...prev.slice(0, 5),
      ]);
    }

    // Bench squad rested: recover fitness scaled by player quality (80+ OVR recover +30%)
    const updatedBench = benchSquad.map((player) => {
      const nextInjuryWeeks = Math.max(0, (player.injuryWeeks || 0) - 1);
      const recoveryBoost = player.ovr >= 80 ? 30 : 25;
      return applyWeeklyMoraleChange(
        {
          ...player,
          fitness: Math.min(100, player.fitness + recoveryBoost),
          injuryWeeks: nextInjuryWeeks,
          injuryName: nextInjuryWeeks === 0 ? undefined : player.injuryName,
        },
        makeMoraleContext(false, true),
      );
    });
    setBenchSquad(updatedBench);

    // Standby squad rested: recover fitness by +30% and decrement injury counters
    const updatedStandby = standbySquad.map((player) => {
      const nextInjuryWeeks = Math.max(0, (player.injuryWeeks || 0) - 1);
      const standbyDecay =
        currentFederation === 'USA'
          ? player.age > 23
            ? 2 // Seasoned overage veterans are unphased
            : 12 // Young U-23 prospects fighting for tournament spots lose more morale
          : 6;
      return applyMoraleTracking(
        {
          ...player,
          morale: Math.max(25, player.morale - standbyDecay),
          fitness: Math.min(100, player.fitness + 30),
          injuryWeeks: nextInjuryWeeks,
          injuryName: nextInjuryWeeks === 0 ? undefined : player.injuryName,
        },
        makeMoraleContext(false, false),
      );
    });
    setStandbySquad(updatedStandby);

    const isWin = fullMatchResult.homeGoals > fullMatchResult.awayGoals;
    if (isWin) {
      setFriendlyWins((w) => w + 1);
    }
    setFriendlyMatchesPlayed((m) => m + 1);

    const developedPlayers = fullMatchResult.playerStats.filter((s) => s.growth > 0);
    const development = developedPlayers.flatMap((stat) => {
      const player = [...updatedStarting, ...updatedBench, ...updatedStandby].find(
        (candidate) => candidate.id === stat.playerId,
      );
      return player
        ? [{id: player.id, name: player.name, position: player.position, ovr: stat.newOvr}]
        : [];
    });
    setDevelopmentHighlights(development);

    const completedFixtureId = todayFixture?.id || fullMatchResult.opponent.id;
    const nextPlayedFixtureIds = playedFixtureIds.includes(completedFixtureId)
      ? playedFixtureIds
      : [...playedFixtureIds, completedFixtureId];
    setPlayedFixtureIds(nextPlayedFixtureIds);
    setPlayedFixtureResults((previous) => ({
      ...previous,
      [completedFixtureId]: `${fullMatchResult.homeGoals}–${fullMatchResult.awayGoals}`,
    }));

    const fedLabel = currentFederation === 'USA' ? 'USA' : 'Nigeria';
    const fedTeamName = currentFederation === 'USA' ? 'Team USA' : 'Super Eagles';
    const summaryNews = `🏟️ FRIENDLY RESULT: ${fedLabel} ${fullMatchResult.homeGoals} - ${
      fullMatchResult.awayGoals
    } ${fullMatchResult.opponent.name}! ${
      isWin
        ? `🏆 CREDIBILITY SURGE: ${fedTeamName} triumph against ${fullMatchResult.opponent.name}! Elite dual-nationals take note of our rising international pedigree! `
        : ''
    }${
      newlyCapLocked.length > 0
        ? `🔒 3-CAP LOCK: ${newlyCapLocked.join(', ')} officially CAP-LOCKED to ${fedLabel} forever! `
        : ''
    }${
      developedPlayers.length > 0
        ? `🔥 ${developedPlayers
            .map((p) => `${p.name} (+${p.growth} OVR)`)
            .join(', ')} gained development ratings!`
        : 'Solid international tactical experience banked.'
    }${
      matchInjuries.length > 0
        ? ` 🚑 INJURIES: ${matchInjuries
            .map((inj) => `${inj.name} (${inj.type})`)
            .join(', ')}.`
        : ''
    }`;
    setNewsFeed((prev) => [summaryNews, ...prev.slice(0, 4)]);
    setSystemEmails((previous) => [
      {
        id: `${currentFederation}_${completedFixtureId}_${currentDate}`,
        federation: currentFederation,
        sender: 'Technical Analyst',
        subject: `Match Report: ${fullMatchResult.opponent.name}`,
        body: `${fedTeamName} ${fullMatchResult.homeGoals}–${fullMatchResult.awayGoals} ${fullMatchResult.opponent.name}. ${
          development.length
            ? `Improved players: ${development.map((player) => `${player.name} (${player.position}, ${player.ovr} OVR)`).join(', ')}.`
            : 'No player OVR increases were recorded.'
        }`,
        date: currentDate,
        read: false,
      },
      ...previous,
    ]);

    const nextDate = addCalendarDays(currentDate, 1);
    setCurrentDate(nextDate);
    setCurrentWeek(getCalendarWeek(nextDate));
    setGameState((previous) => ({
      ...previous,
      level: getCalendarWeek(nextDate),
    }));
    setSelectedOpponent(
      campaignFixtures.find(
        (fixture) =>
          !nextPlayedFixtureIds.includes(fixture.id) &&
          fixture.date >= nextDate,
      )?.opponent || activeOpponentsPool[0],
    );
    deliverDueNegotiationReplies(nextDate);
    deliverScoutingReports(nextDate);

    const newlyWithdrawnPlayers = [
      ...updatedStarting,
      ...updatedBench,
      ...updatedStandby,
    ].filter(
      (p) => p.isNationalityWithdrawn && !previouslyWithdrawnIds.has(p.id),
    );
    if (newlyWithdrawnPlayers.length > 0) {
      setNewsFeed((prev) => [
        `🚫 NATIONAL TEAM WITHDRAWAL: ${newlyWithdrawnPlayers
          .map((p) => p.name)
          .join(', ')} has ended their international interest after prolonged unhappiness and is now unselectable.`,
        ...prev.slice(0, 5),
      ]);
    }

    // Reset match state
    setMatchPhase('SETUP');
    setFullMatchResult(null);
    setActiveTab('CENTRAL');

    // Defection check for standby players without 3 caps
    const standbyAtRisk = standbySquad.find(
      (p) => !p.isCapLocked && p.caps < 3 && p.birthCountry && p.birthCountry !== 'Nigeria',
    );
    if (standbyAtRisk && Math.random() < 0.3) {
      setTimeout(() => {
        executeDefection(standbyAtRisk);
      }, 900);
    } else if (Math.random() < 0.25) {
      // Some match results surface a player concern.
      setTimeout(() => triggerOfficeDilemma(), 800);
    }
  };

  // Assigned prestigious jersey numbers status
  const prestigeNumbers = [7, 9, 10, 11];
  const prestigeOwnerMap = useMemo(() => {
    const map: Record<number, string> = {};
    startingSquad.forEach((p) => {
      if (prestigeNumbers.includes(p.jerseyNumber)) {
        map[p.jerseyNumber] = p.name;
      }
    });
    return map;
  }, [startingSquad]);

  return (
    <div className="game-shell fixed inset-0 overflow-hidden touch-none flex flex-col items-center justify-between text-white font-sans select-none">
      {/* Custom Gamepad Focus, Rock-Solid Scrollbar & Visual Feedback Styles */}
      <style>{`
        :focus, :focus-visible, button:focus, [role="button"]:focus, a:focus, input:focus, select:focus, [tabindex="0"]:focus {
          outline: 3px solid #facc15 !important;
          outline-offset: 2px !important;
          box-shadow: 0 0 18px rgba(250, 204, 21, 0.9) !important;
          transform: scale(1.02);
          transition: outline 0.12s ease, box-shadow 0.12s ease;
          position: relative;
          z-index: 30;
        }
        * {
          scrollbar-width: thin;
          scrollbar-color: rgba(240, 106, 112, 0.58) rgba(20, 22, 27, 0.5);
        }
        ::-webkit-scrollbar {
          width: 6px;
          height: 6px;
        }
        ::-webkit-scrollbar-track {
          background: rgba(0, 0, 0, 0.35);
          border-radius: 4px;
        }
        ::-webkit-scrollbar-thumb {
          background: rgba(240, 106, 112, 0.58);
          border-radius: 4px;
        }
        ::-webkit-scrollbar-thumb:hover {
          background: rgba(255, 230, 109, 0.8);
        }
        .overflow-y-auto {
          overscroll-behavior-y: contain;
          -webkit-overflow-scrolling: touch;
        }
      `}</style>

      {/* Background Audio */}
      <BackgroundMusic
        playlist={BACKGROUND_MUSIC_PLAYLIST}
        isPlaying={gameState.status === 'PLAYING' || (gameState.status === 'START' && hasLeftSplash)}
        isMuted={isMusicMuted}
        skipRequest={musicSkipRequest}
        onTrackChange={(trackUrl) => {
          // Only show once a song actually begins (onPlaying) and not on the splash screen.
          if (gameState.status === 'START' && !hasLeftSplash) return;
          const meta = getTrackMeta(trackUrl);
          setNowPlaying(meta);
          setShowNowPlaying(true);
          if (nowPlayingTimerRef.current) window.clearTimeout(nowPlayingTimerRef.current);
          nowPlayingTimerRef.current = window.setTimeout(() => setShowNowPlaying(false), 2500);
        }}
      />
      {nowPlaying && showNowPlaying && (
        <div className="fixed bottom-4 right-4 z-[80] max-w-[320px] rounded-xl border border-white/15 bg-slate-950/90 backdrop-blur-md px-4 py-3 shadow-2xl">
          <div className="text-[9px] font-black uppercase tracking-[0.18em] text-emerald-300 mb-1">Now Playing</div>
          <div className="text-sm font-black text-white leading-tight">{nowPlaying.title}</div>
          <div className="text-[11px] text-slate-300 mt-0.5">{nowPlaying.artist}</div>
        </div>
      )}

      {/* Asset Preloader Shield */}
      {!assetsReady && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-emerald-950 text-emerald-200">
          <Sparkles className="animate-spin text-emerald-400 mb-4" size={40} />
          <div className="text-xl font-bold tracking-wider">
            Loading Eagle Dynasty Roster Assets...
          </div>
        </div>
      )}

      {/* Floating match HUD (hidden on the dedicated Team Management page) */}
      {!(activeTab === 'SQUAD' && squadView === 'MANAGEMENT') && (
      <header className="game-hud absolute inset-x-0 top-0 z-30 flex w-full flex-wrap items-center justify-between gap-3 px-4 py-2">
        {/* Left: Campaign */}
        <div className="flex items-center gap-3">
          <div
            aria-label={`${currentFederation === 'USA' ? 'Team USA' : 'Nigeria'} squad rating`}
            className="campaign-badge flex min-w-[205px] items-center gap-2.5 border px-3 py-1.5 pr-8 shadow-lg"
            style={{clipPath: 'polygon(0 0, 100% 0, 84% 100%, 0 100%)'}}>
            <CountryFlagImage
              country={currentFederation === 'USA' ? 'USA' : 'Nigeria'}
              className="campaign-flag h-8 w-11 shrink-0 rounded-sm"
            />
            <div className="min-w-0 flex-1 text-left">
              <div className="text-[9px] font-black tracking-widest text-yellow-300 uppercase">
                {currentFederation === 'USA' ? 'Olympic U-23' : 'Super Eagles'}
              </div>
              <div className="text-[9px] text-white/70 font-bold uppercase tracking-wide">
                {currentFederation === 'USA' ? 'Team USA' : 'Nigeria'}
              </div>
            </div>
            <div className="flex flex-col items-center shrink-0">
              <span className="text-[8px] uppercase tracking-wider text-white/70 font-bold">XI</span>
              <span className="text-3xl leading-none font-black font-mono text-yellow-300">
                {Math.round(squadRating)}
              </span>
            </div>
          </div>
        </div>

        {/* Center-Right: Campaign Date */}
        <div className="flex items-center gap-3">
          <div className="campaign-date flex items-center gap-2 rounded-full px-3 py-1.5 text-white/90">
            <Calendar size={16} className="text-yellow-300/90" />
            <span className="text-[13px] sm:text-sm font-semibold tracking-wide">{formatCalendarDate(currentDate, true)}</span>
          </div>
        </div>

        {/* Far-Right: Game menu and controller status */}
        <div className="flex items-center gap-2">
          {isGamepadConnected && (
            <div
              title={gamepadName}
              className={`flex items-center gap-1.5 ${currentFederation === 'USA' ? 'bg-blue-950/90 border-blue-500/80 text-blue-200' : 'bg-emerald-900/90 border-emerald-500/80 text-emerald-200'} border px-2 py-1 rounded-lg text-[10px] font-bold shadow animate-pulse`}>
              <Gamepad size={14} className="text-yellow-400" />
              <span className="hidden sm:inline">Pad Active</span>
            </div>
          )}
          <button
            onClick={() => {
              gameAudio.playCrispClick();
              setIsGameMenuOpen(true);
            }}
            data-testid="menu-toggle-btn"
            className="game-menu-toggle flex min-h-[48px] items-center justify-center gap-1.5 border px-3 py-1.5 text-xs font-bold shadow transition-all active:scale-95">
            <MenuIcon size={18} />
            <span className="hidden xs:inline">Settings</span>
          </button>
        </div>
      </header>
      )}

      {/* Main Gameplay Screen Body (Canvas Background + Tabbed Dashboard) */}
      <div className={`relative flex w-full min-h-0 flex-1 flex-col items-center justify-center overflow-hidden ${activeTab === 'SQUAD' && squadView === 'MANAGEMENT' ? 'pt-0' : 'pt-24 sm:pt-[68px]'}`}>
        {/* Underneath Game Canvas for Background */}
        <canvas
          ref={canvasRef}
          width={canvasWidth}
          height={canvasHeight}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none opacity-0"
        />

        {/* Floating Tab Navigation Bar (hidden on the dedicated Team Management page) */}
        {!(activeTab === 'SQUAD' && squadView === 'MANAGEMENT') && (
        <div className="game-tabs w-full max-w-[52rem] px-2 md:px-3 py-2 z-20 flex items-center justify-center gap-0 shrink-0">
          <button
            onClick={() => {
              gameAudio.playCrispClick();
              changeTab('CENTRAL');
            }}
            className={`game-tab ${activeTab === 'CENTRAL' ? 'is-active' : ''} order-1 flex-1 min-h-[48px] py-2 px-2 font-bold text-xs md:text-sm flex items-center justify-center gap-1.5 border rounded-none -ml-px first:ml-0`}>
            <Compass size={16} />
            <span>Central</span>
          </button>
          <button
            onClick={() => {
              gameAudio.playCrispClick();
              changeTab('SQUAD');
            }}
            className={`game-tab ${activeTab === 'SQUAD' ? 'is-active' : ''} order-2 flex-1 min-h-[48px] py-2 px-2 font-bold text-xs md:text-sm flex items-center justify-center gap-1.5 border rounded-none -ml-px`}>
            <Users size={16} />
            <span>Squad</span>
          </button>
          <button
            onClick={() => {
              gameAudio.playCrispClick();
              changeTab('SCOUTING');
            }}
            className={`game-tab ${activeTab === 'SCOUTING' ? 'is-active' : ''} order-3 flex-1 min-h-[48px] py-2 px-2 font-bold text-xs md:text-sm flex items-center justify-center gap-1.5 border rounded-none -ml-px`}>
            <Sparkles size={16} />
            <span className="hidden sm:inline">Scouting</span>
            <span className="sm:hidden">Scout</span>
          </button>
          <button
            data-testid="tab-office-btn"
            onClick={() => {
              gameAudio.playCrispClick();
              changeTab('OFFICE');
            }}
            className={`game-tab ${activeTab === 'OFFICE' || activeTab === 'INBOX' ? 'is-active' : ''} order-4 relative flex-1 min-h-[48px] py-2 px-2 font-bold text-xs md:text-sm flex items-center justify-center gap-1.5 border rounded-none -ml-px`}>
            <Briefcase size={16} />
            <span>Office</span>
            {pendingConversationCount + unreadSystemEmailCount - pendingDilemmaEmails.filter((email) => !email.read).length > 0 && (
              <span className="min-w-4 h-4 px-1 rounded-full bg-yellow-400 text-black text-[9px] font-black flex items-center justify-center">
                {pendingConversationCount + unreadSystemEmailCount - pendingDilemmaEmails.filter((email) => !email.read).length}
              </span>
            )}
          </button>
          <button
            onClick={() => {
              gameAudio.playCrispClick();
              changeTab('FRIENDLIES');
            }}
            className={`game-tab ${activeTab === 'FRIENDLIES' ? 'is-active' : ''} order-5 flex-1 min-h-[48px] py-2 px-2 font-bold text-xs md:text-sm flex items-center justify-center gap-1.5 border rounded-none -ml-px`}>
            <Activity size={16} />
            <span>Matches</span>
          </button>
        </div>
        )}

        {/* Tab Content Display Area */}
        <div
          ref={tabContentRef}
          className={`flex-1 w-full min-h-0 px-2 md:px-4 z-10 overflow-y-auto overscroll-contain touch-auto ${
            activeTab === 'SQUAD' && squadView === 'MANAGEMENT'
              ? 'max-w-[1600px] pb-1'
              : activeTab === 'OFFICE' || activeTab === 'FRIENDLIES'
              ? 'max-w-6xl pb-6 md:pb-8'
              : 'max-w-6xl pb-14'
          } ${activeTab === 'CENTRAL' || activeTab === 'SCOUTING' ? 'no-scrollbar' : ''}`}
          style={{ overscrollBehavior: 'contain' }}>
          {/* TAB 1: CENTRAL */}
          {activeTab === 'CENTRAL' && isTrainingOpen && (() => {
            const eligiblePlayers = [...startingSquad, ...benchSquad].filter(
              (p) => (p.injuryWeeks || 0) === 0,
            );
            const sessions = weeklyTraining.week === currentWeek ? weeklyTraining.sessions : {};
            const availablePlayers = eligiblePlayers.filter((p) => !sessions[p.id]);
            const trainedPlayers = eligiblePlayers.filter((p) => sessions[p.id]);
            const selectedPlayer = availablePlayers.find((p) => p.id === selectedTrainingPlayerId) || null;
            const fedTitle = currentFederation === 'USA' ? 'USA' : 'NIGERIA';

            const startTraining = (player: PlayerData) => {
              if (sessions[player.id]) return;
              const prevOvr = player.ovr;
              const prevMorale = player.morale ?? 80;
              const nextOvr = Math.min(player.potential, prevOvr + 1);
              const nextMorale = Math.min(100, prevMorale + 6);
              const apply = (list: PlayerData[]) =>
                list.map((p) =>
                  p.id === player.id ? {...p, ovr: nextOvr, morale: nextMorale} : p,
                );
              setStartingSquad(apply);
              setBenchSquad(apply);
              setWeeklyTraining({
                week: currentWeek,
                sessions: {...sessions, [player.id]: {ovr: prevOvr, morale: prevMorale}},
              });
              setSelectedTrainingPlayerId(null);
              setTrainingHint(
                nextOvr > prevOvr
                  ? `${player.name}: 1v1 session complete — OVR ${prevOvr} → ${nextOvr}, morale +6.`
                  : `${player.name}: 1v1 session complete — already at ${player.potential} POT, morale +6.`,
              );
              gameAudio.playCrispClick();
            };

            const recallTraining = (player: PlayerData) => {
              const prev = sessions[player.id];
              if (!prev) return;
              const apply = (list: PlayerData[]) =>
                list.map((p) =>
                  p.id === player.id ? {...p, ovr: prev.ovr, morale: prev.morale} : p,
                );
              setStartingSquad(apply);
              setBenchSquad(apply);
              const nextSessions = {...sessions};
              delete nextSessions[player.id];
              setWeeklyTraining({week: currentWeek, sessions: nextSessions});
              setTrainingHint(`${player.name} recalled from training — 1v1 session undone.`);
              gameAudio.playCrispClick();
            };

            const renderPlayerCard = (player: PlayerData) => {
              const theme = getCardTheme(player.ovr);
              const isSelected = selectedTrainingPlayerId === player.id;
              return (
                <button
                  key={player.id}
                  data-testid={`training-card-${player.id}`}
                  aria-pressed={isSelected}
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setSelectedTrainingPlayerId(isSelected ? null : player.id);
                    setTrainingHint(
                      isSelected
                        ? 'Tap one player to select him.'
                        : `${player.name} selected — tap the card again to deselect.`,
                    );
                  }}
                  className={`fifa-card w-full text-left rounded-[10px] border-2 overflow-hidden transition-all ${isSelected ? '' : 'hover:brightness-105'}`}
                  style={{
                    background: theme.background,
                    borderColor: isSelected ? '#ffffff' : theme.borderColor,
                    color: theme.inkColor,
                    boxShadow: isSelected ? '0 0 0 3px #22c55e' : undefined,
                    fontFamily: '"Chakra Petch", "Rajdhani", sans-serif',
                  }}>
                  <div className="grid grid-cols-[40px_56px_1fr] gap-2 items-center px-2.5 py-2">
                    <div className="text-center font-black text-[22px] leading-[1.1]">
                      {player.ovr}
                      <span className="block text-[10px] font-bold bg-black/10 rounded-[3px] leading-tight">
                        {player.position}
                      </span>
                    </div>
                    <div className="relative w-[56px] h-[56px]">
                      <div className="w-full h-full rounded-full border-2 border-white/60 bg-black/10 overflow-hidden">
                        <ImageWithFallback
                          player={player}
                          assets={assets}
                          imgClassName="w-full h-full object-cover object-top"
                        />
                      </div>
                      <b className="absolute right-[-6px] bottom-[-2px] text-[10px] font-black rounded-[8px] px-1.5 bg-[#e9ddb0] border border-black/20">
                        {player.potential}
                      </b>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center justify-end gap-1 min-h-[14px]">
                        {player.dualNations && (
                          <DualFlagBadges
                            dualNations={player.dualNations}
                            size="sm"
                            isLocked={player.isCapLocked}
                            primaryNation={currentFederation}
                            bare
                          />
                        )}
                      </div>
                      <div className="text-[15px] font-black uppercase leading-tight truncate">
                        {player.name}
                      </div>
                      <div className="text-[10px] font-bold opacity-70 uppercase truncate">
                        {player.club} · #{player.jerseyNumber} · Age {player.age}
                      </div>
                    </div>
                  </div>
                  <div className="mx-2.5 mb-2 border-t border-black/15 pt-1">
                    <div className="flex items-center justify-between text-[10px] font-bold">
                      <span>STAMINA</span>
                      <span>{player.fitness ?? 100}%</span>
                    </div>
                    <div className="mt-0.5 h-[7px] bg-[#14200f] rounded-[4px] p-[1px]">
                      <div
                        className="h-full rounded-[3px] bg-[#22c55e]"
                        style={{width: `${player.fitness ?? 100}%`}}
                      />
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[10px] font-bold opacity-75">
                      <span>MORALE {player.morale ?? 80}%</span>
                      <span>{sessions[player.id] ? '1V1 DONE' : 'READY FOR 1V1'}</span>
                    </div>
                  </div>
                </button>
              );
            };

            return (
              <div
                data-testid="training-view"
                className="max-w-[440px] mx-auto p-4 border shadow-xl"
                style={{backgroundColor: 'var(--glass-dark)', borderColor: 'rgba(255, 255, 255, 0.16)', fontFamily: '"Rajdhani", sans-serif'}}>
                <button
                  data-testid="training-back-btn"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsTrainingOpen(false);
                  }}
                  className="w-full min-h-[36px] mb-3 px-3 py-1.5 rounded-lg text-[11px] font-black border text-white"
                  style={{backgroundColor: 'var(--glass-dark)', borderColor: 'rgba(255, 255, 255, 0.35)'}}>
                  ← Back to Central
                </button>
                <h1 className="text-[18px] font-bold tracking-[0.16em] mb-2" style={{color: '#f07078'}}>
                  {fedTitle} TRAINING LIST
                </h1>
                <div className="flex items-center justify-between py-1.5 border-b border-white/15 text-[14px] font-bold">
                  <span>Sent to training</span>
                  <span data-testid="training-count" className="font-mono">{trainedPlayers.length}</span>
                </div>
                <button
                  data-testid="training-send-btn"
                  disabled={!selectedPlayer}
                  onClick={() => selectedPlayer && startTraining(selectedPlayer)}
                  className="w-full my-2.5 px-3 py-2 text-sm font-bold uppercase border rounded-[2px] text-white transition-opacity"
                  style={{backgroundColor: '#bb2f38', borderColor: '#f07078', opacity: selectedPlayer ? 1 : 0.4}}>
                  {selectedPlayer ? `Send ${selectedPlayer.name} to training` : 'Send to training'}
                </button>
                <p data-testid="training-hint" role="status" className="text-[13px] font-bold mb-2.5" style={{color: 'var(--yellow-pop)'}}>
                  {trainingHint}
                </p>
                <div className="space-y-2">
                  {availablePlayers.map(renderPlayerCard)}
                  {availablePlayers.length === 0 && (
                    <div className="text-[12px] text-slate-300 italic py-2">No fit players available for training.</div>
                  )}
                </div>
                <h2 className="text-[14px] font-bold tracking-[0.12em] mt-4 mb-1" style={{color: '#f07078'}}>
                  IN TRAINING
                </h2>
                <div>
                  {trainedPlayers.map((player) => (
                    <div
                      key={player.id}
                      className="flex items-center justify-between gap-2 py-1.5 border-b border-white/15 text-[14px] font-bold">
                      <span className="truncate">{player.name}</span>
                      <button
                        data-testid={`training-recall-${player.id}`}
                        onClick={() => recallTraining(player)}
                        className="px-2 py-1 text-[12px] font-bold uppercase border rounded-[2px] text-white shrink-0"
                        style={{backgroundColor: '#bb2f38', borderColor: '#f07078'}}>
                        Recall
                      </button>
                    </div>
                  ))}
                  {trainedPlayers.length === 0 && (
                    <div className="flex items-center justify-between py-1.5 border-b border-white/15 text-[14px] font-bold">
                      <span>No one yet</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {activeTab === 'CENTRAL' && !isTrainingOpen && (
            <div className="flex flex-col gap-4 py-2">
              <div className="grid grid-cols-1 xl:grid-cols-[1.4fr_0.9fr] gap-3">
                <section className={`${currentFederation === 'USA' ? 'bg-[#0a192f]/90 border-blue-800/80' : 'bg-emerald-950/85 border-emerald-800/80'} border rounded-2xl p-4 shadow-xl`}>
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                    <div className="flex items-center gap-2">
                      <Calendar size={18} className="text-yellow-300" />
                      <div>
                        <h2 className="text-sm font-black uppercase tracking-wide text-white">Campaign Calendar</h2>
                        <p className="text-[10px] text-slate-400">Today: {formatCalendarDate(currentDate, true)} • Auto-skips until an email arrives — press Stop anytime</p>
                      </div>
                    </div>
                    <button
                      data-testid="calendar-advance-btn"
                      onClick={handleCalendarAdvanceClick}
                      className={`min-h-[48px] min-w-36 rounded-xl border px-4 py-2 text-xs font-black uppercase tracking-wide shadow-lg transition-all ${
                        isCalendarSimulating
                          ? 'border-red-200 bg-red-400 text-slate-950 hover:bg-red-300'
                          : 'border-yellow-200 bg-yellow-400 text-slate-950 hover:bg-yellow-300'
                      }`}>
                      {isCalendarSimulating ? 'Stop' : todayFixture ? 'Play Match' : 'Advance ▸▸'}
                    </button>
                  </div>
                  <div className="overflow-hidden">
                    <div
                      key={calendarTick}
                      className="grid grid-cols-9 gap-1.5 es-calendar-strip"
                      style={{
                        width: '128.5714%',
                        transform: 'translateX(-11.1111%)',
                      }}>
                    {Array.from({length: 9}, (_, index) => {
                      const date = addCalendarDays(currentDate, index - 2);
                      const fixture = campaignFixtures.find(
                        (item) => item.date === date,
                      );
                      const isToday = date === currentDate;
                      const isPlayed = fixture
                        ? playedFixtureIds.includes(fixture.id)
                        : false;
                      const fixtureScore = fixture
                        ? playedFixtureResults[fixture.id]
                        : undefined;
                      return (
                        <div
                          key={date}
                          className={`min-h-[88px] rounded-lg border p-1.5 text-center transition-all duration-500 ${isToday ? currentFederation === 'USA' ? 'border-yellow-300 bg-blue-700/80 ring-2 ring-yellow-300/50' : 'border-yellow-300 bg-emerald-700/80 ring-2 ring-yellow-300/50' : 'border-white/10 bg-black/30'}`}>
                          <div className="text-[8px] uppercase tracking-wide text-slate-400">
                            {formatCalendarDate(date, true).split(' ')[0]}
                          </div>
                          <div className={`text-lg font-black leading-tight ${isToday ? 'text-white' : 'text-slate-200'}`}>
                            {Number(date.slice(-2))}
                          </div>
                          {isToday && <div className="text-[8px] font-black uppercase text-yellow-200">Today</div>}
                          {fixture && (
                            <div className="mt-1 flex flex-col items-center gap-0.5">
                              <CountryFlagImage
                                country={fixture.opponent.flag}
                                className="h-3 w-5 rounded-sm border border-white/30"
                              />
                              <span className={`w-full truncate text-[8px] font-bold ${isPlayed ? 'text-slate-500 line-through' : 'text-amber-200'}`}>
                                {fixture.opponent.name}
                              </span>
                              {isPlayed && fixtureScore && (
                                <span className="text-[8px] font-black text-yellow-300">FT {fixtureScore}</span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-300">
                    <span>
                      {currentDate < RECRUITMENT_CUTOFF_DATE
                        ? 'Recruitment closes June 30.'
                        : todayFixture
                          ? `Match day: ${todayFixture.opponent.name}`
                          : nextFixture
                            ? `Next match: ${formatCalendarDate(nextFixture.date)} vs ${nextFixture.opponent.name}`
                            : 'All scheduled fixtures have been played.'}
                    </span>
                    <button
                      onClick={() => {
                        gameAudio.playCrispClick();
                        setActiveTab('FRIENDLIES');
                      }}
                      className="font-black uppercase tracking-wide text-yellow-300 hover:text-yellow-100">
                      Fixture details <ChevronRight size={12} className="inline" />
                    </button>
                  </div>
                </section>

                <section className={`${currentFederation === 'USA' ? 'bg-[#0a192f]/90 border-blue-800/80' : 'bg-emerald-950/85 border-emerald-800/80'} border rounded-2xl p-4 shadow-xl overflow-hidden`}>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <Newspaper size={17} className="text-yellow-300" />
                      <h2 className="text-sm font-black uppercase tracking-wide text-white">News</h2>
                    </div>
                    <span className="text-[9px] font-bold uppercase tracking-widest text-slate-500">Camp wire</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {Array.from(
                      {length: Math.min(2, newsFeed.length)},
                      (_, offset) => newsFeed[(headlineIndex + offset) % newsFeed.length],
                    ).map((story, index) => {
                      const normalizedStory = story.toLowerCase();
                      const graphicKey = normalizedStory.includes('tactic') || normalizedStory.includes('4-3-3')
                        ? 'tactical_clipboard_icon'
                        : normalizedStory.includes('signing') || normalizedStory.includes('commits')
                          ? 'signing_celebration_cutscene'
                          : normalizedStory.includes('nigeria') || normalizedStory.includes('nff') || normalizedStory.includes('super eagles') || normalizedStory.includes('camp')
                            ? 'jersey_kit_icon'
                            : null;
                      const graphic = graphicKey ? assets[graphicKey] : null;
                      return (
                        <article key={`${headlineIndex}_${index}`} className="relative min-h-[116px] overflow-hidden rounded-xl border border-white/10 bg-black/35 p-2.5">
                          {graphic && (
                            <img
                              src={graphic.src}
                              alt=""
                              className="absolute right-1 top-1 h-16 w-16 object-contain opacity-25"
                            />
                          )}
                          <div className="relative z-10 text-[10px] font-bold leading-relaxed text-slate-100 line-clamp-4">
                            {story}
                          </div>
                          <div className="relative z-10 mt-2 text-[8px] font-black uppercase tracking-widest text-yellow-300">
                            {index === 0 ? 'Latest' : 'Around camp'}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                  {newsFeed.length > 2 && (
                    <div className="mt-2 flex justify-center gap-1">
                      {Array.from({length: Math.ceil(newsFeed.length / 2)}, (_, index) => (
                        <span
                          key={index}
                          className={`h-1 rounded-full transition-all ${Math.floor(headlineIndex / 2) === index ? 'w-5 bg-yellow-300' : 'w-2 bg-white/25'}`}
                        />
                      ))}
                    </div>
                  )}
                </section>
              </div>

              {/* Executive Header Card */}
              <div className={`${currentFederation === 'USA' ? 'bg-gradient-to-r from-[#0a192f]/95 to-slate-900/90 border-blue-700/60' : 'bg-gradient-to-r from-emerald-950/90 to-slate-900/90 border-emerald-700/60'} border rounded-2xl p-4 md:p-6 shadow-2xl flex flex-col md:flex-row items-center gap-4`}>
                <div className={`relative w-20 h-20 md:w-28 md:h-28 rounded-2xl overflow-hidden border-2 ${currentFederation === 'USA' ? 'border-blue-400 bg-blue-950' : 'border-emerald-400 bg-emerald-900'} shrink-0 shadow-md`}>
                  {assets[currentManagerAvatarKey] || assets[currentFederation === 'USA' ? 'coach_usa' : 'coach_avatar'] ? (
                    <img
                      src={(assets[currentManagerAvatarKey] || assets[currentFederation === 'USA' ? 'coach_usa' : 'coach_avatar'])!.src}
                      alt={currentManagerName}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : null}
                </div>
                <div className="flex-1 text-center md:text-left">
                  <div className="flex items-center justify-center md:justify-start gap-2">
                    <span className="text-[10px] px-2 py-0.5 rounded font-black tracking-wider uppercase bg-black/25 border border-yellow-400/40 text-yellow-300">
                      Head Coach
                    </span>
                    <span className={`text-xs ${currentFederation === 'USA' ? 'text-blue-300' : 'text-emerald-300'} font-mono`}>
                      {currentFederation === 'USA' ? 'Chicago Olympic Headquarters' : 'Abuja Executive Suite'}
                    </span>
                  </div>
                  <h2 className="text-xl md:text-2xl font-black text-white mt-1">
                    {currentManagerName}
                  </h2>
                  <p className={`text-xs md:text-sm ${currentFederation === 'USA' ? 'text-blue-200/80' : 'text-emerald-200/80'} mt-1 max-w-xl`}>
                    {currentFederation === 'USA'
                      ? `Lead the USA Olympic U-23 squad, recruit before July, and prepare for the scheduled international fixtures.`
                      : `Lead the Super Eagles, recruit dual nationals before July, and prepare for the scheduled international fixtures.`}
                  </p>
                </div>
                <div className="flex flex-col gap-2 shrink-0 w-full md:w-auto">
                  <button
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setActiveTab('FRIENDLIES');
                    }}
                    className="min-h-[48px] px-4 py-2 bg-yellow-400 hover:bg-yellow-300 border-yellow-200 text-black font-black text-xs md:text-sm rounded-xl border shadow flex items-center justify-center gap-2 active:scale-95 transition-all">
                    <Activity size={16} />
                    {todayFixture ? 'Open Match Day' : 'View Fixture Schedule'}
                  </button>
                </div>
              </div>

              {/* Status Grid: Squad Harmony & Office Management */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {/* Squad Harmony Meter */}
                <div className={`${currentFederation === 'USA' ? 'bg-[#0a192f]/80 border-blue-900/80' : 'bg-emerald-950/80 border-emerald-800/80'} border rounded-2xl p-4 shadow-xl flex flex-col justify-between`}>
                  <div className={`flex items-center justify-between border-b ${currentFederation === 'USA' ? 'border-blue-900/60' : 'border-emerald-800/60'} pb-2 mb-2`}>
                    <div className="flex items-center gap-2">
                      <Flame size={16} className="text-yellow-400" />
                      <span className="text-xs font-black tracking-wide text-white uppercase">
                        Squad Harmony & Morale
                      </span>
                    </div>
                    <span className="text-xs font-black text-yellow-300 font-mono">
                      {effectiveHarmony}%
                    </span>
                  </div>
                  <div className="my-2 h-3 w-full overflow-hidden rounded-full border border-white/15 bg-black/60">
                    <div
                      className={`harmony-meter-fill h-full transition-all duration-500 ${
                        effectiveHarmony >= 80
                          ? 'is-good'
                          : effectiveHarmony >= 60
                            ? 'is-warning'
                            : 'is-low'
                      }`}
                      style={{width: `${effectiveHarmony}%`}}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono font-bold">
                    <span className="text-green-400">● {chemistryCounts.green} Green</span>
                    <span className="text-yellow-300">● {chemistryCounts.yellow} Yellow</span>
                    <span className="text-red-400">● {chemistryCounts.red} Red</span>
                    <span className="ml-auto text-white/60">On-pitch chemistry {chemistryScore}%</span>
                  </div>
                  <p className={`text-[10px] ${currentFederation === 'USA' ? 'text-blue-200/80' : 'text-emerald-200/80'} mt-1.5 leading-snug`}>
                    Green = both committed + shared nation. Yellow = heritage or growing bond. Red = uncapped/new link — earn 3 caps and play together to build it. Dressing-room morale: {squadHarmony}%.
                  </p>
                </div>

                {/* Mid-Week 1v1 Training */}
                <div className="bg-[var(--glass-dark)] border rounded-2xl p-4 shadow-xl flex flex-col justify-between md:col-span-2" style={{borderColor: 'rgba(255, 255, 255, 0.16)'}}>
                  <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2 mb-3">
                    <div className="flex items-center gap-2">
                      <Dumbbell size={16} className="text-[#f07078]" />
                      <span className="text-xs font-black tracking-wide text-white uppercase">
                        Mid-Week Training
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-yellow-300">
                      1v1 sessions • OVR & morale
                    </span>
                  </div>
                  <button
                    data-testid="training-open-btn"
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setSelectedTrainingPlayerId(null);
                      setTrainingHint('Tap one player to select him.');
                      setIsTrainingOpen(true);
                    }}
                    className="w-full min-h-[48px] px-4 py-2 text-sm font-black uppercase tracking-[0.14em] text-white border rounded-lg shadow flex items-center justify-center gap-2 active:scale-95 transition-all"
                    style={{backgroundColor: '#bb2f38', borderColor: '#f07078', fontFamily: '"Rajdhani", sans-serif'}}>
                    <Dumbbell size={16} />
                    Training
                  </button>
                  <div className="mt-2 text-[10px] font-mono text-slate-300 text-center">
                    Train fit starters, bench & reserves one at a time.
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <section className={`${currentFederation === 'USA' ? 'bg-[#0a192f]/85 border-blue-900/80' : 'bg-emerald-950/85 border-emerald-800/80'} border rounded-2xl p-4 shadow-xl`}>
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setSelectedCampEmailId(null);
                      setActiveDilemma(null);
                      setActiveThreadId(null);
                      setActiveProspect(null);
                      setActiveTab('INBOX');
                    }}
                    className="w-full text-left">
                    <div className={`flex items-center justify-between gap-3 border-b ${currentFederation === 'USA' ? 'border-blue-900/60' : 'border-emerald-800/60'} pb-2 mb-3`}>
                      <div className="flex items-center gap-2">
                        <InboxIcon size={16} className="text-yellow-300" />
                        <div>
                          <span className="text-xs font-black tracking-wide text-white uppercase">Inbox</span>
                          <span className="block text-[9px] text-slate-400 font-semibold tracking-wide">International Intelligence &amp; Camp Wire</span>
                        </div>
                      </div>
                      <span className={`text-[10px] font-black uppercase tracking-wide ${currentFederation === 'USA' ? 'text-blue-300' : 'text-emerald-300'}`}>
                        Open <ChevronRight size={13} className="inline" />
                      </span>
                    </div>
                  </button>
                  <div className="space-y-2">
                    {emailThreads
                      .filter((thread) => thread.federation === currentFederation)
                      .slice(0, 2)
                      .map((thread) => {
                        const prospect = prospects.find(
                          (item) => item.id === thread.prospectId,
                        );
                        const latestEmail = thread.emails[thread.emails.length - 1];
                        return (
                          <button
                            key={thread.id}
                            onClick={() => openNegotiationThread(thread.id)}
                            className="w-full rounded-lg border border-white/10 bg-black/35 px-3 py-2 text-left hover:bg-black/50">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-[11px] font-black text-white">{prospect?.name || thread.subject}</span>
                              <span className={`shrink-0 text-[8px] font-black uppercase ${thread.status === 'OPEN' ? 'text-yellow-300' : thread.status === 'WAITING' ? 'text-cyan-300' : 'text-slate-500'}`}>
                                {thread.status === 'OPEN' ? 'Reply needed' : thread.status === 'WAITING' ? `Reply ${formatCalendarDate(thread.replyDueDate || currentDate)}` : 'Archived'}
                              </span>
                            </div>
                            <div className="mt-1 line-clamp-1 text-[10px] text-slate-300">{latestEmail?.body}</div>
                          </button>
                        );
                      })}
                    {emailThreads.filter((thread) => thread.federation === currentFederation).length === 0 && (
                      <p className="rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-[10px] text-slate-400">No player conversations yet. Open Scouting to contact a prospect.</p>
                    )}
                    {campaignSystemEmails.slice(0, 1).map((email) => (
                      <button
                        key={email.id}
                        onClick={() => openCampEmail(email)}
                        className="w-full rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-left hover:bg-black/40">
                        <div className="text-[10px] font-black text-slate-200">{email.subject}</div>
                        <div className="mt-1 line-clamp-1 text-[9px] text-slate-400">{email.body}</div>
                      </button>
                    ))}
                  </div>
                </section>

                <section className={`${currentFederation === 'USA' ? 'bg-[#0a192f]/85 border-blue-900/80' : 'bg-emerald-950/85 border-emerald-800/80'} border rounded-2xl p-4 shadow-xl`}>
                  <div className="flex items-center gap-2 border-b border-white/10 pb-2 mb-3">
                    <TrendingUp size={16} className="text-yellow-300" />
                    <h2 className="text-xs font-black uppercase tracking-wide text-white">Player Development</h2>
                  </div>
                  {developmentHighlights.length > 0 ? (
                    <div className="space-y-1.5">
                      {developmentHighlights.map((player) => (
                        <div key={player.id} className="flex items-center justify-between rounded-lg bg-black/30 px-3 py-2">
                          <span className="truncate text-[11px] font-bold text-white">{player.name}</span>
                          <span className="ml-3 shrink-0 text-[10px] font-black text-yellow-300">{player.position} · {player.ovr} OVR</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[10px] leading-relaxed text-slate-400">Players who gain OVR in a match will appear here with their position and new rating.</p>
                  )}
                </section>
              </div>

              <section className={`${currentFederation === 'USA' ? 'bg-[#0a192f]/85 border-blue-900/80' : 'bg-emerald-950/85 border-emerald-800/80'} border rounded-2xl p-4 shadow-xl`}>
                <div className="flex items-center gap-2 border-b border-white/10 pb-2 mb-3">
                  <Shield size={16} className="text-yellow-300" />
                  <h2 className="text-xs font-black uppercase tracking-wide text-white">Federation Expectation</h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px] leading-relaxed text-slate-300">
                  <div className="rounded-lg bg-black/30 p-3"><strong className="text-white">Campaign objective:</strong> Build the {currentFederation === 'USA' ? 'Olympic U-23' : 'Super Eagles'} squad to {targetRating}+ OVR and meet the federation’s tournament standard.</div>
                  <div className="rounded-lg bg-black/30 p-3"><strong className="text-white">Recruitment:</strong> Scout and recruit dual nationals through June. Recruitment closes on July 1; players may still leave afterward.</div>
                  <div className="rounded-lg bg-black/30 p-3"><strong className="text-white">Correspondence:</strong> Choose a prepared email reply. The other side responds after one calendar day, and open emails must be addressed before advancing or playing.</div>
                  <div className="rounded-lg bg-black/30 p-3"><strong className="text-white">Fixtures:</strong> Play every scheduled opponent from July. Match days are three or four days apart; use the Calendar to advance between them.</div>
                  <div className="rounded-lg bg-black/30 p-3"><strong className="text-white">Roster:</strong> Keep the active tournament group to 26 players. Additional signings go to Standby; the USA campaign also limits the active roster to three overage players.</div>
                  <div className="rounded-lg bg-black/30 p-3"><strong className="text-white">Squad care:</strong> Selection, promises, morale, fitness, and player development affect readiness. Persistently unhappy players can withdraw from international duty.</div>
                  <div className="rounded-lg bg-black/30 p-3"><strong className="text-white">Development:</strong> Strong match performances can raise player OVR; recent improvements are recorded in Central.</div>
                  <div className="rounded-lg bg-black/30 p-3"><strong className="text-white">Match readiness:</strong> Select a goalkeeper in the Starting XI and at least one goalkeeper on the active bench.</div>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'OFFICE' && (() => {
            const isPoolLocked = currentDate >= RECRUITMENT_CUTOFF_DATE;
            const draftPlayers = standbyPoolDraft
              ? [
                  ...standbyPoolDraft.startingSquad,
                  ...standbyPoolDraft.benchSquad,
                ]
              : [];
            const draftAverageOvr = draftPlayers.length
              ? draftPlayers.reduce((sum, player) => sum + player.ovr, 0) /
                draftPlayers.length
              : squadRating;
            const positionCounts = [
              {label: 'GK', count: draftPlayers.filter((player) => player.position === 'GK').length},
              {label: 'DEF', count: draftPlayers.filter((player) => ['LB', 'CB', 'RB'].includes(player.position)).length},
              {label: 'MID', count: draftPlayers.filter((player) => ['CDM', 'CM'].includes(player.position)).length},
              {label: 'ATT', count: draftPlayers.filter((player) => ['LW', 'ST', 'RW'].includes(player.position)).length},
              {label: 'TOTAL', count: draftPlayers.length},
            ];
            const availablePoolPlayers = standbyPoolDraft
              ? [...draftPlayers, ...standbyPoolDraft.standbySquad]
              : [];
            const poolPreviewId =
              hoveredPoolPlayerId ||
              selectedPoolActivePlayerId ||
              selectedPoolStandbyPlayerId;
            const poolPreviewPlayer = poolPreviewId
              ? availablePoolPlayers.find((player) => player.id === poolPreviewId)
              : undefined;
            const renderPoolPlayer = (
              player: PlayerData,
              selected: boolean,
              onSelect: () => void,
            ) => (
              <button
                key={player.id}
                type="button"
                onClick={() => {
                  if (!isPoolLocked) onSelect();
                }}
                onMouseEnter={() => setHoveredPoolPlayerId(player.id)}
                onMouseLeave={() => setHoveredPoolPlayerId(null)}
                onFocus={() => setHoveredPoolPlayerId(player.id)}
                onBlur={() => setHoveredPoolPlayerId(null)}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setHoveredPoolPlayerId(player.id);
                  setBioPlayer(player);
                }}
                aria-label={`${player.position}, number ${player.jerseyNumber}, ${player.name}, rating ${player.ovr}. Right-click for player details.`}
                aria-disabled={isPoolLocked}
                className={`pool-player-row ${selected ? 'is-selected' : ''} ${isPoolLocked ? 'is-locked' : ''}`}>
                <span>{player.position}</span>
                <span>{player.jerseyNumber}</span>
                <span className="truncate">{player.name}</span>
                <span>{player.ovr}</span>
              </button>
            );

            return (
              <div className="flex flex-col gap-4 py-2">
                {!isStandbyPoolOpen && (
                  <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${currentFederation === 'USA' ? 'border-blue-800/80 bg-[#0a192f]/90' : 'border-emerald-800/80 bg-emerald-950/85'}`}>
                    <div>
                      <div className="text-[9px] font-black uppercase tracking-[0.2em] text-yellow-300">Technical command</div>
                      <h2 className="mt-1 text-xl font-black text-white">Office</h2>
                      <p className="mt-1 text-xs text-slate-300">Player correspondence, federation expectations, and the national standby pool.</p>
                    </div>
                    <div className="text-right">
                      <div className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Campaign date</div>
                      <div className="font-mono text-sm font-black text-white">{formatCalendarDate(currentDate, true)}</div>
                    </div>
                  </div>
                )}

                {isStandbyPoolOpen && standbyPoolDraft ? (
                  <section className="national-pool-shell rounded-2xl border shadow-xl">
                    <div className="national-pool-titlebar flex items-center justify-center px-3 py-2 text-base font-bold">
                      National Squads
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/30 px-3 py-2">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-slate-300">
                        <span>
                          {isPoolLocked
                            ? 'Registration closed July 1 · View only'
                            : 'Select one squad player and one pool player to make a swap'}
                        </span>
                        <span className={`font-black uppercase ${standbyPoolDirty ? 'text-amber-300' : isPoolLocked ? 'text-slate-400' : 'text-red-300'}`}>
                          {standbyPoolDirty ? 'Unsaved changes' : isPoolLocked ? 'Locked' : 'Registration open'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => {
                            setStandbyPoolDraft({
                              startingSquad: [...startingSquad],
                              benchSquad: [...benchSquad],
                              standbySquad: [...standbySquad],
                            });
                            setStandbyPoolDirty(false);
                            setSelectedPoolActivePlayerId(null);
                            setSelectedPoolStandbyPlayerId(null);
                            setHoveredPoolPlayerId(null);
                          }}
                          disabled={!standbyPoolDirty || isPoolLocked}
                          className="min-h-[36px] rounded border border-white/20 px-3 text-[10px] font-black text-slate-200 disabled:opacity-40">
                          Discard
                        </button>
                        <button
                          onClick={() => saveStandbyPoolDraft()}
                          disabled={!standbyPoolDirty || isPoolLocked}
                          className="min-h-[36px] rounded bg-yellow-400 px-3 text-[10px] font-black text-black disabled:opacity-40">
                          Save Changes
                        </button>
                        <button
                          onClick={() => requestStandbyPoolExit('OFFICE')}
                          className="min-h-[36px] rounded border border-white/20 bg-black/30 px-3 text-[10px] font-black text-white hover:bg-white/10">
                          Back to Office
                        </button>
                      </div>
                    </div>

                    <div className="national-pool-layout">
                      <aside className="pool-player-preview">
                        {poolPreviewPlayer ? (
                          <>
                            <div className="pool-player-image">
                              <ImageWithFallback
                                player={poolPreviewPlayer}
                                assets={assets}
                                allowGeneratedFallback
                                imgClassName="h-full w-full object-cover object-top"
                              />
                            </div>
                            <div className="pool-player-identity">
                              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-600">
                                {formatPositionName(poolPreviewPlayer.position)} · Age {poolPreviewPlayer.age}
                              </div>
                              <h3 className="mt-1 truncate text-base font-bold leading-tight">
                                {poolPreviewPlayer.name}
                              </h3>
                              <div className="pool-overall mt-1 font-mono text-3xl font-black leading-none">
                                {poolPreviewPlayer.ovr}
                                <span className="ml-1 text-xs font-bold">OVR</span>
                              </div>
                              <div className="mt-1 truncate text-[10px] text-slate-600">
                                {poolPreviewPlayer.club}
                              </div>
                            </div>
                          </>
                        ) : (
                          <div className="pool-player-empty">
                            Hover or select a roster row to preview that player here.
                          </div>
                        )}
                      </aside>

                      <div className="pool-team-workspace">
                        <div className="national-pool-summary p-3 sm:p-4">
                          <div className="flex items-center justify-center gap-2">
                            <CountryFlagImage
                              country={currentFederation === 'USA' ? 'USA' : 'Nigeria'}
                              className="h-6 w-9 rounded-sm object-cover shadow"
                            />
                            <span className="text-sm font-bold uppercase tracking-wide">
                              {currentFederation === 'USA' ? 'United States' : 'Nigeria'}
                            </span>
                            <StarRating
                              rating={getSquadStarRating(draftAverageOvr)}
                              size={20}
                            />
                            <span className="pool-overall font-mono text-sm font-black">
                              {draftAverageOvr.toFixed(1)}
                            </span>
                          </div>
                          <div className="pool-position-counts mt-3">
                            {positionCounts.map(({label, count}) => (
                              <div key={label}>
                                <span className="count-label">{label}</span>
                                <span className="count-value">{count}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="national-pool-lists">
                          <div className="min-w-0">
                            <div className="national-pool-column-title flex items-center justify-between px-3 py-1.5 text-xs font-bold">
                              <span>National Squad</span>
                              <span>{draftPlayers.length}</span>
                            </div>
                            <div className="pool-roster-list">
                              {draftPlayers.map((player) =>
                                renderPoolPlayer(
                                  player,
                                  selectedPoolActivePlayerId === player.id,
                                  () => setSelectedPoolActivePlayerId((selected) => selected === player.id ? null : player.id),
                                ),
                              )}
                            </div>
                          </div>
                          <div className="min-w-0">
                            <div className="national-pool-column-title flex items-center justify-between px-3 py-1.5 text-xs font-bold">
                              <span>National Pool</span>
                              <span>{standbyPoolDraft.standbySquad.length}</span>
                            </div>
                            <div className="pool-roster-list">
                              {standbyPoolDraft.standbySquad.map((player) =>
                                renderPoolPlayer(
                                  player,
                                  selectedPoolStandbyPlayerId === player.id,
                                  () => setSelectedPoolStandbyPlayerId((selected) => selected === player.id ? null : player.id),
                                ),
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 bg-black/45 px-3 py-2">
                      <p className="text-[9px] text-slate-400">
                        Hover a row to preview. Right-click any player for a detailed bio.
                      </p>
                      <button
                        onClick={swapSelectedPoolPlayers}
                        disabled={!selectedPoolActivePlayerId || !selectedPoolStandbyPlayerId || isPoolLocked}
                        className="min-h-[36px] rounded bg-yellow-400 px-4 text-[10px] font-black text-black disabled:cursor-not-allowed disabled:opacity-40">
                        Swap Players
                      </button>
                    </div>
                  </section>
                ) : (
                  <>
                    <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                      <section className={`rounded-2xl border p-4 shadow-xl ${currentFederation === 'USA' ? 'border-blue-900/80 bg-[#0a192f]/85' : 'border-emerald-800/80 bg-emerald-950/85'}`}>
                        <button
                          onClick={() => {
                            gameAudio.playCrispClick();
                            setSelectedCampEmailId(null);
                            setActiveDilemma(null);
                            setActiveThreadId(null);
                            setActiveProspect(null);
                            setActiveTab('INBOX');
                          }}
                          className="mb-3 flex w-full items-center justify-between gap-3 border-b border-white/10 pb-3 text-left">
                          <span className="flex items-center gap-2">
                            <InboxIcon size={17} className="text-yellow-300" />
                            <span>
                              <span className="block text-xs font-black uppercase tracking-wide text-white">Inbox</span>
                              <span className="block text-[9px] text-slate-400">International Intelligence &amp; Camp Wire</span>
                            </span>
                          </span>
                          <span className="text-[10px] font-black uppercase text-yellow-300">Open <ChevronRight size={12} className="inline" /></span>
                        </button>
                        <div className="space-y-2">
                          {emailThreads
                            .filter((thread) => thread.federation === currentFederation)
                            .slice(0, 2)
                            .map((thread) => {
                              const player = prospects.find((item) => item.id === thread.prospectId);
                              const latest = thread.emails[thread.emails.length - 1];
                              return (
                                <button
                                  key={thread.id}
                                  onClick={() => openNegotiationThread(thread.id)}
                                  className="w-full rounded-lg border border-white/10 bg-black/30 p-2.5 text-left hover:bg-black/50">
                                  <div className="flex justify-between gap-2">
                                    <span className="truncate text-[10px] font-black text-white">{player?.name || thread.subject}</span>
                                    <span className="shrink-0 text-[8px] font-black uppercase text-yellow-300">{thread.status === 'OPEN' ? 'Reply needed' : thread.status === 'WAITING' ? `Reply ${formatCalendarDate(thread.replyDueDate || currentDate)}` : 'Archived'}</span>
                                  </div>
                                  <div className="mt-1 truncate text-[9px] text-slate-400">{thread.subject} · {latest?.body}</div>
                                </button>
                              );
                            })}
                          {campaignSystemEmails.slice(0, 2).map((email) => (
                            <button
                              key={email.id}
                              onClick={() => openCampEmail(email)}
                              className="w-full rounded-lg border border-white/10 bg-black/30 p-2.5 text-left hover:bg-black/50">
                              <div className="flex justify-between gap-2">
                                <span className="truncate text-[10px] font-black text-white">{email.subject}</span>
                                <span className={`shrink-0 text-[8px] font-black uppercase ${email.dilemma && !email.dilemmaResolved ? 'text-amber-300' : 'text-slate-500'}`}>
                                  {email.dilemma && !email.dilemmaResolved
                                    ? 'Reply needed'
                                    : email.resolutionPending
                                      ? `Response ${formatCalendarDate(email.resolutionDueDate || email.date)}`
                                      : email.dilemma && email.resolution && !email.read
                                        ? 'New response'
                                      : formatCalendarDate(email.date)}
                                </span>
                              </div>
                              <div className="mt-1 truncate text-[9px] text-slate-400">{email.body}</div>
                            </button>
                          ))}
                          {emailThreads.filter((thread) => thread.federation === currentFederation).length === 0 && campaignSystemEmails.length === 0 && (
                            <p className="rounded-lg bg-black/25 p-3 text-[10px] text-slate-400">No messages yet. New player conversations and camp updates appear here.</p>
                          )}
                        </div>
                      </section>

                      <section className={`rounded-2xl border p-4 shadow-xl ${currentFederation === 'USA' ? 'border-blue-900/80 bg-[#0a192f]/85' : 'border-emerald-800/80 bg-emerald-950/85'}`}>
                        <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-3">
                          <div className="flex items-center gap-2">
                            <Shield size={17} className="text-yellow-300" />
                            <h3 className="text-xs font-black uppercase tracking-wide text-white">Federation Expectation</h3>
                          </div>
                          <button
                            onClick={() => changeTab('CENTRAL')}
                            className="text-[9px] font-black uppercase text-yellow-300 hover:text-yellow-100">
                            Central details <ChevronRight size={12} className="inline" />
                          </button>
                        </div>
                        <div className="space-y-2 text-[10px] leading-relaxed text-slate-300">
                          <div className="rounded-lg bg-black/30 p-3"><strong className="text-white">Objective:</strong> Reach {targetRating}+ squad OVR with the {currentFederation === 'USA' ? 'Olympic U-23' : 'Super Eagles'} group.</div>
                          <div className="rounded-lg bg-black/30 p-3"><strong className="text-white">Recruitment:</strong> Dual nationals must be signed before July 1. New signings enter Standby.</div>
                          <div className="rounded-lg bg-black/30 p-3"><strong className="text-white">Competition:</strong> Address open player emails, register the tournament squad, and play scheduled fixtures from July.</div>
                        </div>
                      </section>
                    </div>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <section className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${currentFederation === 'USA' ? 'border-blue-800/80 bg-[#0a192f]/85' : 'border-emerald-800/80 bg-emerald-950/85'}`}>
                        <div>
                          <h3 className="text-xs font-black uppercase tracking-wide text-white">Standby Pool</h3>
                          <p className="mt-1 text-[10px] text-slate-400">
                            {isPoolLocked ? `${standbySquad.length} players · view only after July 1` : `${standbySquad.length} players · swap before July 1`}
                          </p>
                        </div>
                        <button
                          onClick={openStandbyPool}
                          className="min-h-[42px] rounded-lg border border-amber-400/70 bg-amber-500/15 px-4 text-xs font-black text-amber-200 hover:bg-amber-500/25">
                          Open Standby Pool
                        </button>
                      </section>
                      <section className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${currentFederation === 'USA' ? 'border-blue-800/80 bg-[#0a192f]/85' : 'border-emerald-800/80 bg-emerald-950/85'}`}>
                        <div>
                          <h3 className="text-xs font-black uppercase tracking-wide text-white">Switch Jobs</h3>
                          <p className="mt-1 text-[10px] text-slate-400">Choose another national-team campaign.</p>
                        </div>
                        <button
                          onClick={() => {
                            gameAudio.playCrispClick();
                            setIsNationSelectOpen(true);
                          }}
                          className="min-h-[42px] rounded-lg border border-white/15 bg-black/30 px-4 text-xs font-black text-white hover:bg-white/10">
                          Switch Jobs <ChevronRight size={13} className="inline" />
                        </button>
                      </section>
                    </div>
                  </>
                )}

                {pendingPoolExitTab !== null && isStandbyPoolOpen && (
                  <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4">
                    <div role="dialog" aria-modal="true" className="w-full max-w-md rounded-2xl border border-amber-400/70 bg-slate-950 p-5 shadow-2xl">
                      <h3 className="text-base font-black text-white">Save squad changes?</h3>
                      <p className="mt-2 text-xs leading-relaxed text-slate-300">You have unsaved Standby Pool swaps. Save them before leaving, discard them, or keep editing.</p>
                      <div className="mt-4 grid grid-cols-3 gap-2">
                        <button onClick={() => saveStandbyPoolDraft(true)} className="min-h-[42px] rounded-lg bg-emerald-500 px-2 text-[10px] font-black text-black">Save</button>
                        <button onClick={discardStandbyPoolDraft} className="min-h-[42px] rounded-lg border border-red-500/70 bg-red-950/60 px-2 text-[10px] font-black text-red-100">Discard</button>
                        <button onClick={() => setPendingPoolExitTab(null)} className="min-h-[42px] rounded-lg border border-white/15 bg-black/30 px-2 text-[10px] font-black text-white">Cancel</button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {activeTab === 'INBOX' && (() => {
            const campaignThreads = emailThreads.filter(
              (item) => item.federation === currentFederation,
            );
            const thread = campaignThreads.find(
              (item) => item.id === activeThreadId,
            );
            const selectedCampEmail = campaignSystemEmails.find(
              (item) => item.id === selectedCampEmailId,
            );
            const threadProspect = thread
              ? prospects.find((item) => item.id === thread.prospectId)
              : null;
            const isElite = threadProspect?.tier === 'elite';
            const threadScoutStage = threadProspect
              ? getScoutStage(threadProspect)
              : 'SCOUTED';
            const threadOvrKnown =
              threadScoutStage !== 'UNSCOUTED' &&
              threadScoutStage !== 'SCOUTING';
            const tacticalProfile = threadProspect
              ? getProspectTacticalProfile(threadProspect)
              : null;
            const clubTeammate = threadProspect
              ? [...startingSquad, ...benchSquad].find((player) => {
                  const sameClub =
                    normalizeClubName(player.club) ===
                    normalizeClubName(threadProspect.club);
                  return (
                    player.name.toLowerCase() !==
                      threadProspect.name.toLowerCase() &&
                    sameClub
                  );
                })
              : null;
            const signingThreshold = isElite
              ? clubTeammate
                ? 65
                : 78
              : clubTeammate
                ? 52
                : 65;
            const isSigningReady = Boolean(
              threadProspect &&
                ((isElite && !clubTeammate
                  ? prospectInterest >= signingThreshold &&
                    (friendlyWins >= 1 ||
                      squadRating >= (currentFederation === 'USA' ? 76 : 81))
                  : prospectInterest >= signingThreshold) &&
                  prospectPatience >= (isElite ? 15 : clubTeammate ? 15 : 25)),
            );
            const replyPrompts = threadProspect && tacticalProfile
              ? negotiationPhase === 1
                ? [
                    {
                      id: 'tactical-fit',
                      title: `Show the ${tacticalProfile.role} plan`,
                      preview: tacticalProfile.tacticalPitch,
                      category: 'TACTICAL_FIT',
                      coachSpeech: `I've watched your recent matches at ${threadProspect.club}. ${tacticalProfile.filmAnalysis} Our setup is designed for this: ${tacticalProfile.tacticalPitch}`,
                      prospectReaction: `Coach, that's exactly how I play at ${threadProspect.club}. You know my strengths and have a clear role for me.`,
                      agentReaction: `A detailed tactical plan gives us confidence that this is a serious project.`,
                      interestDelta: isElite ? 14 : 18,
                      patienceDelta: 10,
                    },
                    {
                      id: 'national-project',
                      title: 'Make the case for the national project',
                      preview:
                        currentFederation === 'USA'
                          ? 'Talk about representing the USA on the Olympic stage.'
                          : 'Talk about representing Nigeria and connecting with family heritage.',
                      category: 'HERITAGE',
                      coachSpeech:
                        currentFederation === 'USA'
                          ? 'Representing the United States at the Olympic Games is a chance to compete for something bigger than club football. We want you to help lead this generation.'
                          : 'Wearing green-white-green is about more than football. You can represent your family and inspire millions of supporters.',
                      prospectReaction:
                        currentFederation === 'USA'
                          ? 'The Olympic stage is special, and I want to understand the role you see for me.'
                          : 'That connection matters to me. Tell me more about the future you are building.',
                      agentReaction:
                        'We appreciate the personal approach. A clear plan for the player still matters.',
                      interestDelta: 12,
                      patienceDelta: 8,
                    },
                  ]
                : negotiationPhase === 2
                  ? [
                      {
                        id: 'role-commitment',
                        title: `Offer the ${tacticalProfile.preferredRole}`,
                        preview: `Explain how ${threadProspect.name} fits into the squad and their pathway to minutes.`,
                        category: 'ROLE_COMMITMENT',
                        coachSpeech: `I see you as our ${tacticalProfile.preferredRole}. I won't ask you to join without a meaningful pathway into the team.`,
                        prospectReaction: `That role is close to what I want. I need to know the opportunity will be genuine.`,
                        agentReaction: 'A defined role gives us something concrete to discuss with the family.',
                        interestDelta: isElite ? 18 : 20,
                        patienceDelta: 8,
                      },
                      {
                        id: 'development-pathway',
                        title: 'Lay out a development pathway',
                        preview: 'Focus on coaching, international exposure, and long-term growth.',
                        category: 'DEVELOPMENT_PATHWAY',
                        coachSpeech: `We will support your development with a clear plan, strong coaching, and international matches that prepare you for the next level.`,
                        prospectReaction: `I like the long-term thinking. I want a place where I can keep improving.`,
                        agentReaction: 'That is a thoughtful pathway, and it helps us weigh the opportunity properly.',
                        interestDelta: 14,
                        patienceDelta: 14,
                      },
                      ...(clubTeammate
                        ? [
                            {
                              id: 'teammate-endorsement',
                              title: `Share ${clubTeammate.name}'s endorsement`,
                              preview: `Use their shared experience at ${threadProspect.club}.`,
                              category: 'CLUB_TEAMMATE_LEVERAGE',
                              coachSpeech: `Your club teammate ${clubTeammate.name} is already in our camp and has spoken warmly about this project. You would have a familiar face here.`,
                              prospectReaction: `${clubTeammate.name} has told me about the camp. That makes joining feel much more natural.`,
                              agentReaction: 'A trusted teammate’s recommendation makes a real difference.',
                              interestDelta: isElite ? 22 : 26,
                              patienceDelta: 20,
                            },
                          ]
                        : []),
                    ]
                  : []
              : [];

            const appendFinalEmail = (
              coachText: string,
              replyText: string,
              finalAction: 'SIGN' | 'STALL' | 'CLOSE',
            ) => {
              if (!thread) return;
              const timeId = Date.now();
              setEmailThreads((prev) =>
                prev.map((item) =>
                  item.id === thread.id
                    ? {
                        ...item,
                        status: 'WAITING',
                        pendingReply: {
                          prospectReaction: replyText,
                          agentReaction: 'We will confirm our decision after reviewing this proposal with the player.',
                          interestDelta: finalAction === 'STALL' ? 6 : 0,
                          patienceDelta: 0,
                          finalAction,
                        },
                        replyDueDate: addCalendarDays(currentDate, 1),
                        updatedDate: currentDate,
                        updatedWeek: currentWeek,
                        emails: [
                          ...item.emails,
                          {
                            id: `${item.id}_${timeId}_coach`,
                            sender: currentManagerName,
                            body: coachText,
                            outgoing: true,
                            week: currentWeek,
                            date: currentDate,
                          },
                        ],
                      }
                    : item,
                ),
              );
            };

            return (
              <div className="flex flex-col gap-3 py-2 min-h-full">
                <div className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border ${currentFederation === 'USA' ? 'bg-[#0a192f]/95 border-blue-700/70' : 'bg-emerald-950/95 border-emerald-700/70'}`}>
                  <div className="flex items-center gap-3 min-w-0">
                    <InboxIcon size={20} className={currentFederation === 'USA' ? 'text-blue-300' : 'text-emerald-300'} />
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase tracking-[0.18em] text-slate-400 font-black">
                        Office <ChevronRight size={11} className="inline" /> Inbox
                      </div>
                      <h2 className="text-lg font-black text-white leading-tight">International Intelligence &amp; Camp Wire</h2>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[10px] uppercase tracking-wide text-slate-400">Needs attention</div>
                    <div className="text-xl font-black text-yellow-300 font-mono">{pendingConversationCount + unreadSystemEmailCount - pendingDilemmaEmails.filter((email) => !email.read).length}</div>
                  </div>
                </div>

                {pendingConversationCount > 0 && (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/60 bg-amber-950/70 px-4 py-2.5 text-xs text-amber-100">
                    <span><strong className="text-amber-300">Action required.</strong> Answer open player emails before advancing the date or starting a match.</span>
                    <Mail size={16} className="shrink-0 text-amber-300" />
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-[minmax(230px,0.82fr)_minmax(0,1.5fr)] gap-3 flex-1 min-h-[480px]">
                  <section className={`flex flex-col min-h-0 overflow-hidden rounded-xl border ${currentFederation === 'USA' ? 'bg-[#101a2d]/95 border-blue-900/80' : 'bg-slate-900/95 border-emerald-900/80'}`}>
                    <div className={`px-4 py-3 border-b ${currentFederation === 'USA' ? 'border-blue-900/70' : 'border-emerald-900/70'}`}>
                      <div className="flex items-center gap-2 text-sm font-black text-white">
                        <Mail size={16} className="text-yellow-300" /> Camp mail &amp; player conversations
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1">Select a message to read or continue a negotiation.</div>
                    </div>
                    <div className="flex-1 overflow-y-auto">
                      {campaignThreads.length === 0 && campaignSystemEmails.length === 0 ? (
                        <div className="p-5 text-xs text-slate-400 leading-relaxed">
                          Your inbox is quiet. Start a conversation from Scouting to receive an agent’s proposal here.
                          <button
                            onClick={() => setActiveTab('SCOUTING')}
                            className={`mt-3 min-h-[40px] w-full rounded-lg border px-3 text-xs font-black ${currentFederation === 'USA' ? 'border-blue-700 bg-blue-950 text-blue-200' : 'border-emerald-700 bg-emerald-950 text-emerald-200'}`}>
                            Open scouting
                          </button>
                        </div>
                      ) : (
                        <>
                        {campaignSystemEmails.map((email) => (
                          <button
                            key={email.id}
                            onClick={() => openCampEmail(email)}
                            className={`w-full text-left px-3 py-3 border-b ${currentFederation === 'USA' ? 'border-blue-950/80' : 'border-emerald-950/80'} transition-colors ${selectedCampEmailId === email.id ? 'bg-yellow-400 text-slate-950' : 'bg-black/15 text-slate-200 hover:bg-white/10'}`}>
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-xs font-black">{email.sender}</span>
                              <span className={`shrink-0 text-[9px] font-mono ${selectedCampEmailId === email.id ? 'text-slate-700' : 'text-slate-400'}`}>{formatCalendarDate(email.date)}</span>
                            </div>
                            <div className="mt-1 truncate text-[11px] font-bold">{email.subject}</div>
                            <div className={`mt-1 line-clamp-2 text-[10px] leading-relaxed ${selectedCampEmailId === email.id ? 'text-slate-700' : 'text-slate-400'}`}>{email.body}</div>
                            {email.dilemma && (
                              <div className={`mt-2 text-[9px] font-black uppercase tracking-wide ${email.dilemmaResolved ? 'text-emerald-300' : 'text-amber-300'}`}>
                                {email.dilemmaResolved
                                  ? email.resolutionPending
                                    ? `Response due ${formatCalendarDate(email.resolutionDueDate || email.date)}`
                                    : email.resolution && !email.read
                                      ? 'New response'
                                    : email.resolution
                                      ? 'Reply sent'
                                      : 'Closed'
                                  : 'Reply required'}
                              </div>
                            )}
                            {!email.read && <div className="mt-2 text-[9px] font-black uppercase tracking-wide text-yellow-300">Unread</div>}
                          </button>
                        ))}
                        {campaignThreads.map((item) => {
                          const itemProspect = prospects.find(
                            (candidate) => candidate.id === item.prospectId,
                          );
                          const latestEmail = item.emails[item.emails.length - 1];
                          const isSelected = item.id === activeThreadId;
                          return (
                            <button
                              key={item.id}
                              onClick={() => openNegotiationThread(item.id)}
                              className={`w-full text-left px-3 py-3 border-b ${currentFederation === 'USA' ? 'border-blue-950/80' : 'border-emerald-950/80'} transition-colors ${isSelected ? 'bg-yellow-400 text-slate-950' : 'bg-black/15 text-slate-200 hover:bg-white/10'}`}>
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-xs font-black">
                                  {itemProspect?.name || item.subject}
                                </span>
                                <span className={`shrink-0 text-[9px] font-mono ${isSelected ? 'text-slate-700' : 'text-slate-400'}`}>
                                  {formatCalendarDate(item.updatedDate)}
                                </span>
                              </div>
                              <div className={`mt-1 truncate text-[11px] font-bold ${isSelected ? 'text-slate-800' : 'text-slate-300'}`}>
                                {item.subject}
                              </div>
                              <div className={`mt-1 line-clamp-2 text-[10px] leading-relaxed ${isSelected ? 'text-slate-700' : 'text-slate-400'}`}>
                                {latestEmail?.body}
                              </div>
                              <div className="mt-2 flex items-center gap-1.5">
                                <span className={`h-1.5 w-1.5 rounded-full ${item.status === 'OPEN' ? 'bg-yellow-400' : item.status === 'WAITING' ? 'bg-cyan-300' : 'bg-slate-500'}`} />
                                <span className={`text-[9px] font-black uppercase tracking-wide ${isSelected ? 'text-slate-800' : item.status === 'OPEN' ? 'text-yellow-300' : item.status === 'WAITING' ? 'text-cyan-300' : 'text-slate-500'}`}>
                                  {item.status === 'OPEN' ? 'Reply required' : item.status === 'WAITING' ? `Reply due ${formatCalendarDate(item.replyDueDate || item.updatedDate)}` : 'Conversation archived'}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                        </>
                      )}
                    </div>
                  </section>

                  <section className={`flex flex-col min-h-0 overflow-hidden rounded-xl border ${currentFederation === 'USA' ? 'bg-[#101a2d]/90 border-blue-900/80' : 'bg-slate-900/90 border-emerald-900/80'}`}>
                    {selectedCampEmail && !thread ? (
                      <article className="flex-1 p-5">
                        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
                          <div>
                            <div className="text-[9px] font-black uppercase tracking-widest text-yellow-300">{selectedCampEmail.sender}</div>
                            <h3 className="mt-1 text-lg font-black text-white">{selectedCampEmail.subject}</h3>
                          </div>
                          <span className="shrink-0 text-[10px] text-slate-400">{formatCalendarDate(selectedCampEmail.date, true)}</span>
                        </div>
                        <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-slate-200">{selectedCampEmail.body}</p>
                        {selectedCampEmail.dilemma && !selectedCampEmail.dilemmaResolved && activeDilemma?.id === selectedCampEmail.dilemma.id && (
                          <div className="mt-5 border-t border-white/10 pt-4">
                            <div className="mb-3 text-xs font-black uppercase tracking-wide text-amber-300">Choose a prepared reply</div>
                            <div className="grid gap-2">
                              {activeDilemma.choices.map((choice) => (
                                <button
                                  key={choice.id}
                                  onClick={() => handleSelectDilemmaChoice(choice)}
                                  className="rounded-lg border border-emerald-700/80 bg-emerald-950/70 p-3 text-left transition hover:border-yellow-400 hover:bg-emerald-900">
                                  <span className="block text-xs font-black text-white">{choice.title}</span>
                                  <span className="mt-1 block text-[10px] leading-relaxed text-emerald-200">{choice.subtitle}</span>
                                  <span className="mt-2 block text-[9px] font-bold uppercase tracking-wide text-yellow-300">Tone: {choice.tone}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                        {selectedCampEmail.dilemma && selectedCampEmail.dilemmaResolved && selectedCampEmail.resolution && (
                          <div className="mt-5 space-y-3 border-t border-white/10 pt-4">
                            <div className="rounded-lg border border-emerald-600/70 bg-emerald-950/60 p-3">
                              <div className="text-[9px] font-black uppercase tracking-wide text-emerald-300">Your reply · {selectedCampEmail.resolution.choiceTitle}</div>
                              <p className="mt-2 text-xs leading-relaxed text-white">{selectedCampEmail.resolution.coachReply}</p>
                            </div>
                            {selectedCampEmail.resolutionPending ? (
                              <div className="rounded-lg border border-cyan-700/70 bg-cyan-950/40 p-3 text-xs text-cyan-100">
                                Your reply was sent. Expect {selectedCampEmail.sender}&apos;s response on {formatCalendarDate(selectedCampEmail.resolutionDueDate || addCalendarDays(selectedCampEmail.date, 1), true)}.
                              </div>
                            ) : (
                              <div className="rounded-lg border border-blue-700/70 bg-blue-950/50 p-3">
                                <div className="text-[9px] font-black uppercase tracking-wide text-blue-300">Player response · {selectedCampEmail.sender}</div>
                                <p className="mt-2 text-xs leading-relaxed text-slate-100">{selectedCampEmail.resolution.playerReaction}</p>
                              </div>
                            )}
                            <div className="rounded-lg bg-black/40 p-3 text-[10px] font-bold leading-relaxed text-yellow-200">{selectedCampEmail.resolution.consequenceText}</div>
                          </div>
                        )}
                        {selectedCampEmail.dilemma && !selectedCampEmail.dilemmaResolved && !activeDilemma && (
                          <div className="mt-5 rounded-lg border border-amber-600/50 bg-amber-950/40 p-3 text-xs text-amber-100">
                            This conversation is closed because the player is no longer eligible to raise a squad issue.
                          </div>
                        )}
                      </article>
                    ) : thread && threadProspect ? (
                      <>
                        <div className={`flex items-start gap-3 p-4 border-b ${currentFederation === 'USA' ? 'border-blue-900/70' : 'border-emerald-900/70'}`}>
                          <div className={`w-16 h-16 shrink-0 overflow-hidden rounded-lg border ${currentFederation === 'USA' ? 'border-blue-500/70 bg-blue-950' : 'border-emerald-500/70 bg-emerald-950'}`}>
                            <ImageWithFallback
                              player={threadProspect}
                              assets={assets}
                              allowGeneratedFallback
                              imgClassName="w-full h-full object-cover object-top"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <h3 className="text-base font-black text-white">{threadProspect.name}</h3>
                              <DualFlagBadges
                                dualNations={threadProspect.dualNations}
                                primaryNation={currentFederation === 'USA' ? 'USA' : 'Nigeria'}
                              />
                            </div>
                            <div className="mt-1 text-[10px] text-slate-300">
                              Age {threadProspect.age} <span className="text-slate-500">•</span> {threadProspect.position} <span className="text-slate-500">•</span> {threadProspect.club}
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-3 text-[10px] font-mono">
                              <span className="text-yellow-300">Interest {thread.interest}%</span>
                              <span className={thread.patience < 35 ? 'text-red-300' : 'text-cyan-300'}>Patience {thread.patience}%</span>
                              <span className={thread.status === 'OPEN' ? 'text-amber-300' : thread.status === 'WAITING' ? 'text-cyan-300' : 'text-slate-400'}>
                                {thread.status === 'OPEN' ? 'Awaiting your reply' : thread.status === 'WAITING' ? `Reply due ${formatCalendarDate(thread.replyDueDate || thread.updatedDate)}` : 'Conversation closed'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-start justify-between gap-4 px-4 py-3 bg-white/[0.04] border-b border-white/10">
                          <div className="min-w-0 text-[10px] leading-relaxed">
                            <div><span className="text-slate-500">Date:</span> <span className="text-slate-200">{formatCalendarDate(thread.updatedDate, true)}</span></div>
                            <div><span className="text-slate-500">From:</span> <span className="text-slate-200">{thread.emails[thread.emails.length - 1]?.sender}</span></div>
                            <div><span className="text-slate-500">To:</span> <span className="text-slate-200">{currentManagerName}</span></div>
                            <div className="truncate"><span className="text-slate-500">Subject:</span> <span className="text-white font-bold">{thread.subject}</span></div>
                          </div>
                          <div className={`shrink-0 text-3xl font-black font-mono ${threadOvrKnown ? (currentFederation === 'USA' ? 'text-blue-300' : 'text-emerald-300') : 'text-slate-500'}`}>
                            {threadOvrKnown ? Math.round(threadProspect.ovr) : '—'}
                            <div className="text-[8px] uppercase tracking-wide text-slate-500 text-center">OVR</div>
                          </div>
                        </div>

                        <div className="flex-1 min-h-[160px] max-h-[34vh] overflow-y-auto bg-slate-100/[0.94] text-slate-800 px-4 py-3 space-y-3">
                          {thread.emails.map((email) => (
                            <article key={email.id} className={`max-w-[95%] ${email.outgoing ? 'ml-auto' : 'mr-auto'}`}>
                              <div className={`mb-1 flex items-center justify-between gap-3 text-[9px] font-bold uppercase tracking-wide ${email.outgoing ? 'text-emerald-800' : 'text-slate-500'}`}>
                                <span>{email.outgoing ? currentManagerName : email.sender}</span>
                                <span>{formatCalendarDate(email.date)}</span>
                              </div>
                              <div className={`rounded-lg px-3 py-2 text-xs leading-relaxed whitespace-pre-line shadow-sm ${email.outgoing ? 'bg-emerald-100 border border-emerald-200' : 'bg-white border border-slate-200'}`}>
                                {email.body}
                              </div>
                            </article>
                          ))}
                        </div>

                        {thread.status === 'WAITING' && (
                          <div className="border-t border-cyan-900/50 bg-cyan-950/40 px-4 py-3 text-xs text-cyan-100">
                            Your message is sent. Expect a response on {formatCalendarDate(thread.replyDueDate || addCalendarDays(currentDate, 1), true)}; advance the calendar to receive it.
                          </div>
                        )}

                        {thread.status === 'OPEN' && negotiationPhase < 3 && (
                          <div className={`p-3 border-t ${currentFederation === 'USA' ? 'border-blue-900/70' : 'border-emerald-900/70'}`}>
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <div className="text-[10px] font-black uppercase tracking-wide text-white">
                                Choose a reply <span className="text-slate-500">• Round {negotiationPhase} of 3</span>
                              </div>
                              <span className="text-[9px] font-mono text-slate-400">Select a draft, then send</span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto">
                              {replyPrompts.map((prompt) => (
                                <button
                                  key={prompt.id}
                                  onClick={() => setSelectedEmailPrompt(prompt.id)}
                                  className={`p-2.5 rounded-lg border text-left transition-colors ${selectedEmailPrompt === prompt.id ? currentFederation === 'USA' ? 'bg-blue-900/80 border-blue-300' : 'bg-emerald-800/80 border-yellow-300' : 'bg-black/25 border-white/10 hover:bg-white/10'}`}>
                                  <div className="text-[11px] font-black text-white">{prompt.title}</div>
                                  <div className="mt-1 text-[9px] leading-relaxed text-slate-300">{prompt.preview}</div>
                                </button>
                              ))}
                            </div>
                            <button
                              disabled={!selectedEmailPrompt}
                              onClick={() => {
                                const prompt = replyPrompts.find(
                                  (item) => item.id === selectedEmailPrompt,
                                );
                                if (prompt) {
                                  handleSendNegotiationEmail(prompt);
                                  setSelectedEmailPrompt(null);
                                }
                              }}
                              className={`mt-2 min-h-[42px] w-full rounded-lg px-3 text-xs font-black flex items-center justify-center gap-2 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${currentFederation === 'USA' ? 'bg-blue-600 hover:bg-blue-500 text-white' : 'bg-emerald-600 hover:bg-emerald-500 text-white'}`}>
                              <Send size={14} /> Send reply
                            </button>
                          </div>
                        )}

                        {thread.status === 'OPEN' && negotiationPhase === 3 && (
                          <div className={`p-3 border-t ${currentFederation === 'USA' ? 'border-blue-900/70' : 'border-emerald-900/70'}`}>
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <div className="text-[10px] font-black uppercase tracking-wide text-white">Final email • Confirm the decision</div>
                              <span className="text-[9px] font-mono text-yellow-300">Interest threshold {signingThreshold}%</span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <button
                                onClick={() => {
                                  if (isSigningReady) {
                                    appendFinalEmail(
                                      `We are ready to make this official. Commit to ${currentFederation === 'USA' ? 'Team USA' : 'Nigeria'} and the role we discussed.`,
                                      `I’m ready. Let’s make it official.`,
                                      'SIGN',
                                    );
                                  } else {
                                    const resistance = isElite
                                      ? `We need to see results against strong opposition before I commit. Win a friendly and we can talk again.`
                                      : `We’re close, but my family and I aren’t ready to commit today. Let’s revisit after the next match.`;
                                    appendFinalEmail(
                                      `We would like you to commit to ${currentFederation === 'USA' ? 'Team USA' : 'Nigeria'} today.`,
                                      resistance,
                                      'STALL',
                                    );
                                  }
                                }}
                                className={`min-h-[44px] rounded-lg border px-3 text-left text-xs font-black ${isSigningReady ? currentFederation === 'USA' ? 'bg-blue-600 border-blue-300 text-white' : 'bg-emerald-600 border-yellow-300 text-white' : 'bg-black/30 border-white/15 text-white hover:bg-white/10'}`}>
                                {isSigningReady ? 'Confirm commitment' : 'Ask for commitment'}
                                <span className="block mt-1 text-[9px] font-normal opacity-80">
                                  {isSigningReady ? 'All requirements met — sign now.' : 'They may defer until after a friendly.'}
                                </span>
                              </button>
                              {prospectInterest >= 55 && (
                                <button
                                  onClick={() => {
                                    appendFinalEmail(
                                      `Join our next camp on a probationary call-up. We can build trust before you make a permanent commitment.`,
                                      `That feels like a fair next step. I’m ready to join camp.`,
                                      'SIGN',
                                    );
                                  }}
                                  className="min-h-[44px] rounded-lg border border-teal-500/60 bg-teal-950/60 px-3 text-left text-xs font-black text-teal-100 hover:bg-teal-900/70">
                                  Offer a probationary call-up
                                  <span className="block mt-1 text-[9px] font-normal opacity-80">Join camp without an immediate cap lock.</span>
                                </button>
                              )}
                              <button
                                onClick={() => {
                                  appendFinalEmail(
                                    `Thank you for considering the project. We’ll leave the door open and stay in touch.`,
                                    `Thank you, Coach. We’ll keep the conversation open for another time.`,
                                    'CLOSE',
                                  );
                                }}
                                className="min-h-[44px] rounded-lg border border-slate-600 bg-black/30 px-3 text-left text-xs font-black text-slate-200 hover:bg-white/10">
                                Keep the door open
                                <span className="block mt-1 text-[9px] font-normal opacity-70">Close this thread without pressuring the player.</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                        <Mail size={34} className="text-slate-500" />
                        <h3 className="mt-3 text-base font-black text-white">Select a conversation</h3>
                        <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-400">
                          Agent messages and player replies will appear here. Answer open emails to keep your campaign moving.
                        </p>
                      </div>
                    )}
                  </section>
                </div>
              </div>
            );
          })()}

          {/* TAB 2: SQUAD */}
          {activeTab === 'SQUAD' && (() => {
            const isUSA = currentFederation === 'USA';
            const panelBg = isUSA ? 'bg-[#0a192f]/90 border-blue-800/80' : 'bg-emerald-950/85 border-emerald-800/80';
            const tileBase = `relative rounded-xl border p-4 text-left transition-all overflow-hidden`;
            const tileOff = isUSA ? 'bg-[#081a2f]/80 border-red-900/40 hover:bg-[#102845] hover:border-red-400/50' : 'bg-emerald-950/60 border-emerald-900/50 hover:bg-emerald-900/60';
            const formationOptions: FormationId[] = ['4-3-3','4-4-2','3-5-2'];
            const blueprintOptions = [
              {id:'PRESS' as const, label: isUSA ? 'American High Press' : 'Afro-Beat High Press', desc: isUSA ? 'Squeeze high up the pitch and win the ball back fast.' : 'Squeeze opponents high and win the ball back fast.'},
              {id:'BALANCED' as const, label: isUSA ? 'Balanced Rhythm' : 'Balanced Afro Rhythm', desc:'A steady shape that builds patiently and keeps lines compact.'},
              {id:'COUNTER' as const, label: isUSA ? 'Direct Counter Strike' : 'Direct Counter-Strike', desc:'Sit deeper, absorb pressure, and break quickly into space.'},
            ];
            const currentBlueprint = blueprintOptions.find(b=>b.id===selectedTactic) || blueprintOptions[1];
            const cycleFormation = (dir:number) => { const idx = formationOptions.indexOf(activeFormation); applyFormation(formationOptions[(idx + dir + formationOptions.length) % formationOptions.length]); };
            const cycleBlueprint = (dir:number) => { const idx = blueprintOptions.findIndex(b=>b.id===selectedTactic); setSelectedTactic(blueprintOptions[(idx + dir + blueprintOptions.length) % blueprintOptions.length].id); };
            const setView = (v:'OVERVIEW'|'MANAGEMENT'|'FORMATION'|'KITS') => { gameAudio.playCrispClick(); setSquadView(v); setSelectedSquadPlayerId(null); };

            // Team Management dedicated full-page pitch geometry (natural design units).
            const MANAGE_W = 900;
            const MANAGE_H = 660;
            const MANAGE_SIDE_W = 280;
            const MANAGE_ROW_Y = [23, 47.5, 72, 96.5];
            const innerContentW = Math.min(1580, manageViewport.w - 24);
            const isWide = manageViewport.w >= 1280;
            const availW = isWide ? innerContentW - MANAGE_SIDE_W - 12 : innerContentW;
            const availH = Math.max(420, manageViewport.h - 60);
            const manageScale = Math.min(availW / MANAGE_W, availH / MANAGE_H, 1.5);

            const Pitch = ({mode}:{mode:'preview'|'manage'|'formation'}) => {
              const formation = FORMATIONS[activeFormation];
              const chemNodes = (formation.slots as FormationPosition[]).flatMap((slot) => {
                const coord = formation.coords[slot];
                if (!coord) return [];
                return [{id: slot, x: coord.x, y: coord.y, label: getFormationSlotLabel(slot, activeFormation)}];
              });

              // Team Management only: one uniformly scaled pitch (title + field + bottom bar)
              // with compact cards, clear markers below every card and links at marker centres.
              if (mode === 'manage') {
                const manageRowY = (slot: string) => {
                  const idx = formation.rows.findIndex((row) => row.includes(slot as FormationPosition));
                  return MANAGE_ROW_Y[Math.max(0, idx)];
                };
                const manageNodes = chemNodes.map((node) => ({...node, y: manageRowY(node.id)}));
                const manageLinks = chemistryLinks.map((link) => {
                  const [a, b] = link.id.split('-');
                  return {...link, y1: manageRowY(a), y2: manageRowY(b)};
                });
                const scale = manageScale;
                return (
                  <div data-testid="manage-pitch" style={{width: `${MANAGE_W * scale}px`, height: `${MANAGE_H * scale}px`}} className="relative mx-auto">
                    <div
                      className={`absolute top-0 left-0 flex flex-col rounded-2xl border-2 ${isUSA ? 'border-blue-500/70' : 'border-emerald-500/70'} overflow-hidden shadow-2xl`}
                      style={{
                        width: `${MANAGE_W}px`,
                        height: `${MANAGE_H}px`,
                        transform: `scale(${scale})`,
                        transformOrigin: 'top left',
                        background: 'repeating-linear-gradient(180deg, #1b5e20 0px, #1b5e20 44px, #164e1b 44px, #164e1b 88px)',
                      }}>
                      <div className="h-[44px] px-4 pt-3 flex items-start justify-between gap-3">
                        <div className="leading-none">
                          <div className={`text-[10px] font-black uppercase tracking-[0.22em] ${isUSA ? 'text-blue-300/90' : 'text-emerald-200/90'}`}>{isUSA ? 'USA Olympic U-23' : 'Super Eagles'}</div>
                        </div>
                        {selectedSquadPlayerId && <span className="text-[11px] font-black bg-yellow-400 text-black px-2 py-1 rounded animate-pulse">Player selected (tap another to swap)</span>}
                      </div>
                      <div className="relative mx-auto w-full h-[590px]">
                        <div className="absolute inset-0 pointer-events-none" style={{background:'radial-gradient(ellipse at center, transparent 45%, rgba(2, 6, 23, 0.55) 100%)'}} />
                        <div className="absolute inset-[1.5%] pointer-events-none opacity-30 z-[1]">
                          <svg className="w-full h-full" preserveAspectRatio="none" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
                            <g fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="0.45">
                              <path d="M3 3H97V97H3Z M3 50H97 M24 3V15H76V3 M24 97V85H76V97" />
                              <circle cx="50" cy="50" r="9.5" />
                              <rect x="36" y="3" width="28" height="6" />
                              <rect x="36" y="91" width="28" height="6" />
                            </g>
                            <circle cx="50" cy="50" r="0.8" fill="#fff" fillOpacity="0.45" />
                          </svg>
                        </div>
                        <PitchChemistryLinks links={manageLinks} />
                        <PitchPositionMarkers nodes={manageNodes} />
                        {(formation.slots as FormationPosition[]).map((slot) => {
                          const coord = formation.coords[slot];
                          if (!coord) return null;
                          const p = startingSquad.find((x) => x.assignedSlot === slot);
                          const slotLabel = getFormationSlotLabel(slot, activeFormation);
                          // Marker centre is at rowY; marker is 20px tall. Card bottom sits 18px above
                          // the centre, leaving an 8px clear gap above the marker and below the card.
                          const cardStyle: React.CSSProperties = {left: `${coord.x}%`, top: `${manageRowY(slot)}%`, transform: 'translate(-50%, calc(-100% - 18px))'};
                          if (!p) {
                            return <div key={slot} className="absolute z-[20] w-[130px] h-[108px] rounded-xl border border-dashed border-white/20 bg-black/10" style={cardStyle} />;
                          }
                          return (
                            <div key={p.id} className="absolute z-[20]" style={cardStyle}>
                              <FifaPitchCard player={p} slot={slotLabel} assets={assets} currentFederation={currentFederation} isSelected={selectedSquadPlayerId === p.id} onClick={() => handlePlayerSlotClick(p)} onBio={() => openPlayerBio(p)} compact />
                            </div>
                          );
                        })}
                      </div>
                      <div data-testid="manage-bottom-bar" className="relative z-10 h-[26px] px-4 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-4 text-[12px] font-bold pointer-events-auto" style={{fontFamily:'"Chakra Petch", "Rajdhani", sans-serif'}}>
                          {(['green', 'yellow', 'red'] as ChemistryLinkColor[]).map((color) => (
                            <span key={color} title={CHEMISTRY_LINK_LABELS[color]} className="flex items-center gap-1.5 text-white/95">
                              <span className="inline-block w-5 h-[4px] rounded-full" style={{background: CHEMISTRY_LINK_COLORS[color]}} />
                              {color === 'green' ? 'Strong' : color === 'yellow' ? 'Developing' : 'No bond'}
                            </span>
                          ))}
                        </div>
                        <div className="text-[12px] text-slate-200/90 font-mono font-bold">{squadRating.toFixed(0)} OVR • {startingSquad.length + benchSquad.length}/26 registered{(startingSquad.length + benchSquad.length) > 26 ? ` (${(startingSquad.length + benchSquad.length) - 26} over limit)` : ''}</div>
                      </div>
                    </div>
                  </div>
                );
              }
              return (
              <div className={`relative w-full rounded-2xl border-2 ${isUSA ? 'border-blue-500/70' : 'border-emerald-500/70'} overflow-hidden shadow-2xl`} style={{background:'repeating-linear-gradient(180deg, #1b5e20 0px, #1b5e20 44px, #164e1b 44px, #164e1b 88px)'}}>
                <div className="px-3 sm:px-4 pt-3 sm:pt-4">
                  <div className="flex items-start justify-between gap-3 mb-2 px-0.5">
                    <div className="leading-none">
                      <div className={`text-[22px] sm:text-[30px] font-black tracking-[0.06em] uppercase ${isUSA ? 'text-blue-100' : 'text-[#ff9aa0]'}`} style={{fontFamily:'"Chakra Petch", "Rajdhani", sans-serif'}}>Team Management</div>
                      <div className={`mt-1 text-[11px] sm:text-[12px] font-black uppercase tracking-[0.22em] ${isUSA ? 'text-blue-300/90' : 'text-emerald-200/90'}`}>{isUSA ? 'USA Olympic U-23' : 'Super Eagles'}</div>
                    </div>
                    {mode === 'manage' && selectedSquadPlayerId && <span className="text-[11px] font-black bg-yellow-400 text-black px-2 py-1 rounded animate-pulse">Player selected (tap another to swap)</span>}
                  </div>
                </div>
                <div className="relative mx-auto w-full max-w-[760px] aspect-[100/120] min-h-[580px] sm:min-h-[660px]">
                  <div className="absolute inset-0 pointer-events-none" style={{background:'radial-gradient(ellipse at center, transparent 45%, rgba(2, 6, 23, 0.55) 100%)'}} />
                  <div className="absolute inset-[1.5%] pointer-events-none opacity-30 z-[1]">
                    <svg className="w-full h-full" preserveAspectRatio="none" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
                      <g fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="0.45">
                        <path d="M3 3H97V97H3Z M3 50H97 M24 3V15H76V3 M24 97V85H76V97" />
                        <circle cx="50" cy="50" r="9.5" />
                        <rect x="36" y="3" width="28" height="6" />
                        <rect x="36" y="91" width="28" height="6" />
                      </g>
                      <circle cx="50" cy="50" r="0.8" fill="#fff" fillOpacity="0.45" />
                    </svg>
                  </div>
                  <PitchChemistryLinks links={chemistryLinks} />
                  <PitchPositionMarkers nodes={chemNodes} />
                  {(formation.slots as FormationPosition[]).map((slot) => {
                    const coord = formation.coords[slot];
                    if (!coord) return null;
                    const p = startingSquad.find((x) => x.assignedSlot === slot);
                    const slotLabel = getFormationSlotLabel(slot, activeFormation);
                    const cardStyle: React.CSSProperties = {left: `${coord.x}%`, top: `${coord.y}%`, transform: 'translate(-50%, calc(-100% - 12px))'};
                    if (!p) {
                      return <div key={slot} className="absolute z-[20] w-[92px] sm:w-[106px] md:w-[116px] h-[132px] rounded-xl border border-dashed border-white/20 bg-black/10" style={cardStyle} />;
                    }
                    if (mode !== 'manage') {
                      const isGK = p.position === 'GK';
                      return (
                        <button key={p.id} data-testid={`pitch-card-${p.id}`} onClick={() => openPlayerBio(p)} className="absolute z-[20] w-[92px] sm:w-[104px] md:w-[112px] text-center select-none active:scale-95 transition-transform" style={cardStyle}>
                          <div className={`mx-auto w-[58px] h-[54px] flex items-center justify-center text-white font-black text-2xl shadow-lg ${isGK ? 'bg-gradient-to-b from-orange-400 to-orange-600' : (isUSA ? 'bg-gradient-to-b from-blue-500 to-blue-800' : 'bg-gradient-to-b from-red-500 to-red-800')}`} style={{clipPath:'polygon(30% 0, 40% 7%, 60% 7%, 70% 0, 100% 22%, 88% 40%, 78% 32%, 78% 100%, 22% 100%, 22% 32%, 12% 40%, 0 22%)'}}>
                            {p.jerseyNumber}
                          </div>
                          <div className="mt-[-6px] mx-auto w-full rounded-sm bg-[#0f1a12]/90 border border-black/50 shadow-md overflow-hidden" style={{fontFamily:'"Chakra Petch", "Rajdhani", sans-serif'}}>
                            <div className="flex items-center justify-between px-1.5 py-1 text-[10px] font-bold text-white/90 bg-black/35 border-b border-white/10">
                              <span className="tracking-wide">{slotLabel}</span>
                              <span className={`${(p.fitness ?? 100) < 70 ? 'text-red-300' : 'text-emerald-200'}`}>{p.fitness ?? 100}%</span>
                            </div>
                            <div className="px-1 py-1.5 text-[11px] font-bold text-slate-100 truncate tracking-wide">{p.name.split(' ').slice(-1)[0].toUpperCase()}</div>
                          </div>
                        </button>
                      );
                    }
                    return (
                      <div key={p.id} className="absolute z-[20]" style={cardStyle}>
                        <FifaPitchCard player={p} slot={slotLabel} assets={assets} currentFederation={currentFederation} isSelected={selectedSquadPlayerId === p.id} onClick={() => handlePlayerSlotClick(p)} onBio={() => openPlayerBio(p)} />
                      </div>
                    );
                  })}
                </div>
                <div className="relative z-10 flex items-end justify-between gap-3 px-3 sm:px-4 pb-3 sm:pb-4 mt-1 flex-wrap">
                  <div className="flex items-center gap-4 text-[12px] sm:text-[13px] font-bold pointer-events-auto" style={{fontFamily:'"Chakra Petch", "Rajdhani", sans-serif'}}>
                    {(['green', 'yellow', 'red'] as ChemistryLinkColor[]).map((color) => (
                      <span
                        key={color}
                        title={CHEMISTRY_LINK_LABELS[color]}
                        className="flex items-center gap-1.5 text-white/95">
                        <span className="inline-block w-5 h-[4px] rounded-full" style={{background: CHEMISTRY_LINK_COLORS[color]}} />
                        {color === 'green' ? 'Strong' : color === 'yellow' ? 'Developing' : 'No bond'}
                      </span>
                    ))}
                  </div>
                  <div className="text-[12px] sm:text-[13px] text-slate-200/90 font-mono font-bold">{squadRating.toFixed(0)} OVR ? {startingSquad.length + benchSquad.length}/26 registered{(startingSquad.length + benchSquad.length) > 26 ? ` (${(startingSquad.length + benchSquad.length) - 26} over limit)` : ''}</div>
                </div>
              </div>
            );
            };

            const allRegistered = [...startingSquad, ...benchSquad].sort((a,b)=> (a.jerseyNumber||99)-(b.jerseyNumber||99) || a.name.localeCompare(b.name));
            const selectedKitPlayer = allRegistered.find(p => p.id === (selectedKitPlayerId || '')) || allRegistered[0] || null;
            const kitFiltered = allRegistered.filter(p => p.name.toLowerCase().includes(kitQuery.toLowerCase().trim()));
            const numberOwner = (n:number) => allRegistered.find(p => p.jerseyNumber === n);
            const assignKitNumber = (playerId: string, n:number) => {
              const num = Math.max(1, Math.min(99, Math.round(n)));
              const owner = allRegistered.find(p => p.jerseyNumber === num);
              const apply = (list: PlayerData[]) => list.map(x => {
                if (x.id === playerId) return {...x, jerseyNumber: num};
                if (owner && x.id === owner.id && owner.id !== playerId) {
                  const current = allRegistered.find(p=>p.id===playerId)?.jerseyNumber || num;
                  return {...x, jerseyNumber: current};
                }
                return x;
              });
              setStartingSquad(prev => apply(prev)); setBenchSquad(prev => apply(prev)); setSelectedKitPlayerId(playerId);
            };

            return (
            <div className={`flex flex-col ${squadView === 'MANAGEMENT' ? 'gap-1 py-1' : 'gap-4 py-2'}`}>
              {squadView === 'MANAGEMENT' && (
                <div className="flex items-center justify-between gap-3 min-h-[36px]">
                  <div className="flex items-center gap-3">
                    <button onClick={() => setView('OVERVIEW')} className="self-start min-h-[36px] px-3 py-1.5 rounded-lg text-[11px] font-black border text-white bg-[var(--glass-dark)] border-[rgba(255,255,255,0.16)] hover:bg-[rgba(20,22,27,0.98)] shadow-sm">← Back to Squad Preview</button>
                  </div>
                  <span className="text-[12px] font-black font-mono text-yellow-300">{startingSquad.length + benchSquad.length}/26 registered</span>
                </div>
              )}
              {squadView !== 'MANAGEMENT' && (
              <div className={`flex flex-col sm:flex-row items-stretch sm:items-center justify-between ${isUSA ? 'bg-gradient-to-r from-blue-950 via-slate-900 to-black border-2 border-blue-500/80' : 'bg-gradient-to-r from-emerald-950 via-slate-900 to-black border-2 border-emerald-500/80'} p-3.5 rounded-2xl gap-3 shadow-xl`}>
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl ${isUSA ? 'bg-blue-600/30 border-blue-400 text-blue-400' : 'bg-emerald-600/30 border-emerald-400 text-emerald-400'} border flex items-center justify-center shrink-0`}><Users size={22} /></div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-xs font-black uppercase tracking-wider ${isUSA ? 'text-blue-300' : 'text-emerald-300'}`}>{isUSA ? 'USA Olympic U-23 Squad' : 'Super Eagles Squad'}</span>
                      <span className={`text-xs font-black px-2 py-0.5 rounded font-mono shadow ${startingSquad.length + benchSquad.length === 26 ? (isUSA ? 'bg-blue-500 text-white' : 'bg-emerald-500 text-black') : 'bg-yellow-400 text-black'}`}>{startingSquad.length + benchSquad.length} / 26 Registered</span>
                    </div>
                    <div className="text-[11px] text-slate-300 mt-0.5">Preview the team here. Open a section to make changes.</div>
                  </div>
                </div>
                <div className="flex items-center gap-4 self-end sm:self-center">
                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 block font-mono uppercase tracking-wide">Starting XI Rating</span>
                    <div className="flex items-center justify-end gap-2 mt-0.5"><StarRating rating={squadStars} size={14} /><span className="text-2xl font-black text-yellow-400 font-mono leading-none">{squadRating.toFixed(0)}</span></div>
                  </div>
                </div>
              </div>
              )}

              {squadView !== 'OVERVIEW' && squadView !== 'MANAGEMENT' && (<button onClick={() => setView('OVERVIEW')} className="self-start min-h-[36px] px-3 py-1.5 rounded-lg text-[11px] font-black border bg-[#5e6268] text-white border-white/20 hover:bg-[#6f747b] shadow-sm">← Back to Squad Preview</button>)}

              {squadView === 'OVERVIEW' && (
                <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)] gap-3 items-stretch">
                  <div className="min-w-0"><Pitch mode="preview" /></div>
                  <div className="grid grid-cols-1 gap-3 content-start">
                    <button onClick={() => setView('MANAGEMENT')} className={`${tileBase} ${tileOff}`}>
                      <div className={`text-2xl font-black leading-none ${isUSA ? 'text-red-100' : 'text-slate-100'}`}>TEAM SQUAD</div>
                      <div className="text-[11px] text-slate-300 mt-2 max-w-[70%]">Open to manage lineup, bench, reserves, and swaps.</div>
                      <div className={`absolute right-4 top-4 text-[10px] font-black px-2 py-1 rounded ${isUSA?'bg-red-950/50 text-red-100 border border-red-400/50':'bg-emerald-950/70 text-emerald-200 border border-emerald-700/60'}`}>{startingSquad.length + benchSquad.length}/26</div>
                    </button>
                    <button onClick={() => setView('FORMATION')} className={`${tileBase} ${tileOff}`}>
                      <div className={`text-2xl font-black leading-none ${isUSA ? 'text-red-100' : 'text-slate-100'}`}>FORMATIONS</div>
                      <div className="text-[11px] text-slate-300 mt-2">Open to change formation and tactical blueprint.</div>
                      <div className="text-[10px] text-slate-400 mt-3 font-mono">Current: {activeFormation} • {currentBlueprint.label.replace('American ','').replace('Afro-Beat ','')}</div>
                    </button>
                    <button onClick={() => setView('KITS')} className={`${tileBase} ${tileOff}`}>
                      <div className={`text-2xl font-black leading-none ${isUSA ? 'text-red-100' : 'text-slate-100'}`}>KIT NUMBERS</div>
                      <div className="text-[11px] text-slate-300 mt-2">Open to assign player kit numbers.</div>
                    </button>
                  </div>
                </div>
              )}

              {squadView === 'MANAGEMENT' && (
                <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_280px] gap-3 items-start">
                  <div className="min-w-0"><Pitch mode="manage" /></div>
                  <div className={`${panelBg} border rounded-2xl p-3 shadow-xl flex flex-col overflow-hidden`} style={{height: `${MANAGE_H * manageScale}px`}}>
                    <div className="shrink-0">
                      <div className={`text-[12px] font-black uppercase tracking-[0.18em] mb-2 ${isUSA ? 'text-blue-300' : 'text-emerald-300'}`}>Team Management</div>
                      <div className="space-y-1.5 text-[11px] text-slate-200">
                        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5"><span>Formation</span><span className="font-black">{activeFormation}</span></div>
                        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5"><span>Blueprint</span><span className="font-black text-right">{currentBlueprint.label.replace('American ','').replace('Afro-Beat ','')}</span></div>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <button onClick={() => setSelectedSquadPlayerId(null)} className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-black border ${isUSA?'bg-blue-950/50 text-blue-200 border-blue-800':'bg-emerald-950/50 text-emerald-200 border-emerald-800'}`}>Clear Selection</button>
                        <span className="text-[10px] text-yellow-300 font-mono">{selectedSquadPlayerId ? 'Player selected' : 'Tap to swap'}</span>
                      </div>
                      <div className={`mt-3 flex flex-col gap-1.5 border-b ${isUSA ? 'border-blue-900' : 'border-emerald-800'} pb-3`}>
                        <button onClick={() => { gameAudio.playCrispClick(); setSquadSubTab('BENCH'); }} className={`min-h-[32px] px-2.5 py-1 rounded-xl text-[11px] font-black flex items-center gap-1.5 transition-all ${squadSubTab === 'BENCH' ? (isUSA ? 'bg-[#d86b72] text-white shadow-md ring-2 ring-red-200' : 'bg-emerald-500 text-black shadow-md ring-2 ring-emerald-300') : (isUSA ? 'bg-black/50 text-red-100 border border-red-900/60 hover:bg-red-950/50' : 'bg-black/50 text-emerald-300 border border-emerald-800 hover:bg-emerald-900/60')}`}><Shield size={13} /><span>Active Bench ({benchSquad.filter((p) => p.assignedSlot === 'BENCH').length}/9)</span></button>
                        <button onClick={() => { gameAudio.playCrispClick(); setSquadSubTab('RESERVES'); }} className={`min-h-[32px] px-2.5 py-1 rounded-xl text-[11px] font-black flex items-center gap-1.5 transition-all ${squadSubTab === 'RESERVES' ? (isUSA ? 'bg-indigo-600 text-white shadow-md ring-2 ring-indigo-300' : 'bg-teal-500 text-black shadow-md ring-2 ring-teal-300') : (isUSA ? 'bg-black/50 text-indigo-300 border border-indigo-900/80 hover:bg-indigo-900/60' : 'bg-black/50 text-teal-300 border border-teal-800/80 hover:bg-teal-900/60')}`}><Users size={13} /><span>Reserves ({benchSquad.filter((p) => p.assignedSlot === 'RESERVE').length}/6)</span></button>
                        {currentDate < RECRUITMENT_CUTOFF_DATE && <button onClick={() => { gameAudio.playCrispClick(); setSquadSubTab('STANDBY'); }} className={`min-h-[32px] px-2.5 py-1 rounded-xl text-[11px] font-black flex items-center gap-1.5 transition-all ${squadSubTab === 'STANDBY' ? 'bg-red-600 text-white shadow-md ring-2 ring-red-400' : 'bg-black/50 text-red-300 border border-red-900/80 hover:bg-red-950/60'}`}><AlertTriangle size={13} /><span>Standby Pool ({standbySquad.length})</span></button>}
                        <span className="text-[10px] text-yellow-300 font-mono">Pitch ↔ bench swaps work here.</span>
                      </div>
                    </div>
                    <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-0.5 pt-2 space-y-2">
                      {squadSubTab !== 'STANDBY' && benchSquad.filter((p) => p.assignedSlot === (squadSubTab === 'BENCH' ? 'BENCH' : 'RESERVE')).map((p) => (
                        <FifaRosterCard key={p.id} player={p} roleLabel={squadSubTab === 'BENCH' ? 'BENCH' : 'RESERVE'} assets={assets} currentFederation={currentFederation} isSelected={selectedSquadPlayerId === p.id} onSelect={() => handlePlayerSlotClick(p)} onBio={() => openPlayerBio(p)} compact footer={<>
                          <button onClick={() => handleToggleBenchReserve(p)} className="px-2 py-1 bg-teal-950 hover:bg-teal-900 text-teal-200 border border-teal-800 rounded text-[10px] font-bold active:scale-95 transition-all">{p.assignedSlot === 'BENCH' ? 'To Reserves' : 'To Bench'}</button>
                          {currentDate < RECRUITMENT_CUTOFF_DATE && <button onClick={() => handleMoveToStandby(p)} className="px-2 py-1 bg-red-950/60 hover:bg-red-900/70 text-red-200 border border-red-800/60 rounded text-[10px] font-bold active:scale-95 transition-all">To Standby</button>}
                        </>} />
                      ))}
                      {currentDate < RECRUITMENT_CUTOFF_DATE && squadSubTab === 'STANDBY' && (
                        <>
                          {standbySquad.map((p) => (
                            <FifaRosterCard key={p.id} player={p} roleLabel="STANDBY" assets={assets} currentFederation={currentFederation} isSelected={selectedSquadPlayerId === p.id} onSelect={() => openPlayerBio(p)} onBio={() => openPlayerBio(p)} compact footer={<>
                              <button onClick={() => handlePromoteStandby(p, 'BENCH')} className="px-2 py-1 bg-emerald-950 hover:bg-emerald-900 text-emerald-200 border border-emerald-800 rounded text-[10px] font-bold active:scale-95 transition-all">To Bench</button>
                              <button onClick={() => handlePromoteStandby(p, 'RESERVE')} className="px-2 py-1 bg-teal-950 hover:bg-teal-900 text-teal-200 border border-teal-800 rounded text-[10px] font-bold active:scale-95 transition-all">To Reserves</button>
                            </>} />
                          ))}
                          {standbySquad.length === 0 && <div className="text-[11px] text-slate-400 italic py-4">No players in standby pool.</div>}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {squadView === 'FORMATION' && (
                <div className="grid grid-cols-1 xl:grid-cols-[minmax(280px,0.62fr)_minmax(0,1.38fr)] gap-3 items-stretch">
                  <div className={`rounded-2xl border p-4 ${panelBg} shadow-xl`}>
                    <div className={`text-[11px] font-black uppercase tracking-[0.18em] mb-4 ${isUSA ? 'text-blue-300' : 'text-emerald-300'}`}>Tactic Preview</div>
                    <div className="space-y-0">
                      <div className={`flex items-center justify-between gap-3 py-3 border-b ${isUSA?'border-blue-900/70':'border-emerald-900/70'}`}>
                        <span className="text-sm text-slate-200 font-medium">Formation</span>
                        <div className="flex items-center gap-2">
                          <button onClick={() => { gameAudio.playCrispClick(); cycleFormation(-1); }} className={`w-8 h-8 rounded-full border text-sm font-black ${isUSA?'border-blue-700 text-blue-100 hover:bg-blue-900/60':'border-emerald-700 text-emerald-100 hover:bg-emerald-900/60'}`}>◀</button>
                          <span className="min-w-[72px] text-center text-sm font-black text-white">{activeFormation}</span>
                          <button onClick={() => { gameAudio.playCrispClick(); cycleFormation(1); }} className={`w-8 h-8 rounded-full border text-sm font-black ${isUSA?'border-blue-700 text-blue-100 hover:bg-blue-900/60':'border-emerald-700 text-emerald-100 hover:bg-emerald-900/60'}`}>▶</button>
                        </div>
                      </div>
                      <div className={`flex items-center justify-between gap-3 py-3 border-b ${isUSA?'border-blue-900/70':'border-emerald-900/70'}`}>
                        <span className="text-sm text-slate-200 font-medium">Tactical Blueprint</span>
                        <div className="flex items-center gap-2">
                          <button onClick={() => { gameAudio.playCrispClick(); cycleBlueprint(-1); }} className={`w-8 h-8 rounded-full border text-sm font-black ${isUSA?'border-blue-700 text-blue-100 hover:bg-blue-900/60':'border-emerald-700 text-emerald-100 hover:bg-emerald-900/60'}`}>◀</button>
                          <span className="min-w-[140px] text-center text-sm font-black text-white leading-tight">{currentBlueprint.label.replace('American ','').replace('Afro-Beat ','')}</span>
                          <button onClick={() => { gameAudio.playCrispClick(); cycleBlueprint(1); }} className={`w-8 h-8 rounded-full border text-sm font-black ${isUSA?'border-blue-700 text-blue-100 hover:bg-blue-900/60':'border-emerald-700 text-emerald-100 hover:bg-emerald-900/60'}`}>▶</button>
                        </div>
                      </div>
                    </div>
                    <p className="mt-4 text-xs text-slate-300 leading-relaxed">{currentBlueprint.desc}</p>
                    <div className="mt-5 flex gap-2 flex-wrap">{formationOptions.map(fid => (<button key={fid} onClick={() => { gameAudio.playCrispClick(); applyFormation(fid); }} className={`px-3 py-1.5 rounded-lg text-[11px] font-black border ${activeFormation===fid ? (isUSA?'bg-blue-600 text-white border-blue-300':'bg-emerald-600 text-black border-emerald-300') : 'bg-black/30 text-slate-300 border-white/10 hover:bg-white/10'}`}>{fid}</button>))}</div>
                    <div className="mt-6 flex gap-2">
                      <button onClick={() => setView('OVERVIEW')} className={`min-h-[36px] px-4 py-2 rounded-lg text-xs font-black ${isUSA?'bg-[#d86b72] text-white':'bg-emerald-600 text-black'}`}>Confirm</button>
                      <button onClick={() => setView('OVERVIEW')} className="min-h-[36px] px-4 py-2 rounded-lg text-xs font-black bg-black/30 text-slate-200 border border-white/10">Back</button>
                    </div>
                  </div>
                  <div className="min-w-0"><Pitch mode="formation" /></div>
                </div>
              )}

              {squadView === 'KITS' && selectedKitPlayer && (
                <div className="grid grid-cols-1 xl:grid-cols-[minmax(280px,0.72fr)_minmax(0,1.28fr)] gap-3 items-stretch">
                  <div className={`rounded-2xl border p-4 ${panelBg} shadow-xl flex flex-col min-h-[520px]`}>
                    <div className="flex items-center justify-between gap-2 mb-3"><h3 className={`text-xs font-black tracking-wider uppercase ${isUSA ? 'text-blue-300' : 'text-emerald-300'}`}>Squad List</h3><span className="text-[10px] text-slate-400 font-mono">{allRegistered.length} players</span></div>
                    <input value={kitQuery} onChange={(e)=>setKitQuery(e.target.value)} placeholder="Search players" className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white placeholder:text-slate-500 mb-3" />
                    <div className="overflow-auto pr-1 space-y-1">
                      {kitFiltered.map((p) => (
                        <button key={p.id} onClick={() => setSelectedKitPlayerId(p.id)} className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg border text-left transition-all ${selectedKitPlayer.id===p.id ? (isUSA?'bg-blue-900/60 border-blue-400/60':'bg-emerald-900/60 border-emerald-400/60') : 'bg-black/20 border-white/5 hover:bg-white/5'}`}>
                          <span className={`w-10 h-8 flex items-center justify-center rounded font-black text-sm ${isUSA?'bg-blue-950 text-blue-100':'bg-emerald-950 text-emerald-100'}`}>{p.jerseyNumber}</span>
                          <span className="flex-1 min-w-0"><div className="text-sm font-bold text-white truncate">{p.name}</div><div className="text-[10px] text-slate-400">{p.position} • {p.assignedSlot || 'SQUAD'}</div></span>
                        </button>
                      ))}
                      {kitFiltered.length === 0 && <div className="text-xs text-slate-400 italic py-4">No players match.</div>}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-3 content-start">
                    <div className={`rounded-2xl border p-4 ${panelBg} shadow-xl grid grid-cols-1 md:grid-cols-[260px_1fr] gap-4 items-center`}>
                      <div className="flex justify-center"><div className="relative w-[180px] h-[180px]"><div className={`absolute inset-0 ${selectedKitPlayer.position==='GK' ? 'bg-gradient-to-b from-orange-400 to-orange-700' : (isUSA?'bg-gradient-to-b from-blue-500 to-blue-800':'bg-gradient-to-b from-red-500 to-red-800')}`} style={{clipPath:'polygon(30% 0, 40% 6%, 60% 6%, 70% 0, 100% 22%, 88% 40%, 78% 32%, 78% 100%, 22% 100%, 22% 32%, 12% 40%, 0 22%)'}} /><div className="absolute left-[22%] right-[22%] top-[16%] text-center text-[14px] font-bold tracking-[0.12em] text-white/90 truncate">{selectedKitPlayer.name.split(' ').slice(-1)[0].toUpperCase()}</div><div className="absolute left-[20%] right-[20%] top-[28%] text-center text-[72px] leading-none font-black text-white drop-shadow">{selectedKitPlayer.jerseyNumber}</div></div></div>
                      <div>
                        <div className="text-2xl font-black text-white">{selectedKitPlayer.name}</div>
                        <div className="text-sm text-slate-300 mt-1">{selectedKitPlayer.position} • {selectedKitPlayer.club}</div>
                        <div className="mt-4 text-sm text-slate-300">Kit number <span className={`text-3xl font-black ml-2 ${isUSA?'text-blue-300':'text-yellow-300'}`}>{selectedKitPlayer.jerseyNumber}</span></div>
                        <div className="mt-3 flex items-center gap-2"><input type="number" min={1} max={99} value={selectedKitPlayer.jerseyNumber} onChange={(e)=>assignKitNumber(selectedKitPlayer.id, Number(e.target.value||1))} className="w-20 rounded-md border border-white/15 bg-slate-950/70 px-2 py-2 text-sm font-black text-white text-center" /><span className="text-[11px] text-slate-400">Type a number or pick below. Taken numbers swap.</span></div>
                      </div>
                    </div>
                    <div className={`rounded-2xl border p-4 ${panelBg} shadow-xl`}>
                      <div className="flex items-center justify-between gap-2 mb-3"><h3 className={`text-xs font-black tracking-wider uppercase ${isUSA ? 'text-blue-300' : 'text-emerald-300'}`}>Choose a Number</h3><div className="text-[10px] text-slate-400">Current highlighted • taken numbers swap</div></div>
                      <div className="grid grid-cols-10 gap-1.5">
                        {Array.from({length:99}, (_,i)=>i+1).map((n) => {
                          const owner = numberOwner(n);
                          const isMine = selectedKitPlayer.jerseyNumber === n;
                          const isTaken = !!owner && !isMine;
                          return (<button key={n} onClick={() => assignKitNumber(selectedKitPlayer.id, n)} title={owner ? (isMine ? 'Current number' : `Taken by ${owner.name} (click to swap)`) : `Assign ${n}`} className={`h-9 rounded text-xs font-black border transition-all ${isMine ? (isUSA?'bg-[#d86b72] text-white border-red-200':'bg-yellow-400 text-black border-yellow-200') : isTaken ? 'bg-black/20 text-slate-500 border-white/10 hover:bg-amber-900/30 hover:text-amber-200' : 'bg-white/5 text-slate-200 border-white/10 hover:bg-white/15'}`}>{n}</button>);
                        })}
                      </div>
                      <div className="mt-4 flex gap-2"><button onClick={() => setView('OVERVIEW')} className={`min-h-[36px] px-4 py-2 rounded-lg text-xs font-black ${isUSA?'bg-[#d86b72] text-white':'bg-emerald-600 text-black'}`}>Done</button><button onClick={() => setView('OVERVIEW')} className="min-h-[36px] px-4 py-2 rounded-lg text-xs font-black bg-black/30 text-slate-200 border border-white/10">Back</button></div>
                    </div>
                  </div>
                </div>
              )}
            </div>
            );
          })()}

          {/* TAB 3: SCOUTING DOSSIERS (Dual Nationals) */}
          {activeTab === 'SCOUTING' && (
            <div className="flex flex-col gap-3 py-2">
              {currentDate >= RECRUITMENT_CUTOFF_DATE && (
                <div className="rounded-xl border border-red-500/60 bg-red-950/70 px-4 py-3 text-xs font-bold text-red-100">
                  The recruitment window closed on June 30. Players may still leave, but no new dual nationals can be signed.
                </div>
              )}
              {/* Header Banner */}
              <div className={`flex flex-wrap items-center justify-between ${currentFederation === 'USA' ? 'bg-[#0a192f]/95 border-blue-600/70 shadow-blue-950/50' : 'bg-emerald-950/90 border-emerald-700/60'} border px-4 py-2.5 rounded-xl gap-2 shadow-md`}>
                <div className="flex items-center gap-2">
                  <Sparkles size={16} className={currentFederation === 'USA' ? 'text-blue-400' : 'text-yellow-400'} />
                  <span className="text-xs font-bold text-white">
                    {currentFederation === 'USA' ? 'USA Olympic Dual-National Scouting Database' : 'Dual-National Scouting Database'} (Sorted by Current OVR)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] font-mono ${currentFederation === 'USA' ? 'bg-blue-950/90 text-blue-200 border-blue-500/80' : 'bg-emerald-900/80 text-emerald-300 border-emerald-600'} border px-2 py-0.5 rounded-md`}>
                    {prospects.filter((p) => p.status === 'SIGNED').length}/
                    {prospects.length} Recruited
                  </span>
                </div>
              </div>

              {/* Sorting & Filter Controls Bar */}
              <div className={`flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 ${currentFederation === 'USA' ? 'bg-[#061224]/90 border-blue-900/90' : 'bg-black/60 border-emerald-800/80'} border p-2.5 rounded-xl`}>
                {/* Sort Option Buttons */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className={`text-[10px] font-black uppercase ${currentFederation === 'USA' ? 'text-blue-400' : 'text-emerald-400'} tracking-wider mr-1`}>
                    Sort:
                  </span>
                  <button
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setScoutingSort('POT_DESC');
                    }}
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-black transition-all flex items-center gap-1 ${
                      scoutingSort === 'POT_DESC'
                        ? currentFederation === 'USA' ? 'bg-blue-500 text-white shadow-md ring-1 ring-white' : 'bg-yellow-400 text-black shadow-md ring-1 ring-white'
                        : currentFederation === 'USA' ? 'bg-[#0a192f] text-blue-200 border border-blue-800 hover:bg-blue-900' : 'bg-emerald-950/90 text-emerald-200 border border-emerald-800 hover:bg-emerald-900'
                    }`}>
                    <Zap size={12} /> Potential
                  </button>
                  <button
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setScoutingSort('AGE_ASC');
                    }}
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-black transition-all flex items-center gap-1 ${
                      scoutingSort === 'AGE_ASC'
                        ? currentFederation === 'USA' ? 'bg-blue-500 text-white shadow-md ring-1 ring-white' : 'bg-yellow-400 text-black shadow-md ring-1 ring-white'
                        : currentFederation === 'USA' ? 'bg-[#0a192f] text-blue-200 border border-blue-800 hover:bg-blue-900' : 'bg-emerald-950/90 text-emerald-200 border border-emerald-800 hover:bg-emerald-900'
                    }`}>
                    <Star size={12} /> Youngest
                  </button>
                  <button
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setScoutingSort('APPROACHED');
                    }}
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-black transition-all flex items-center gap-1 ${
                      scoutingSort === 'APPROACHED'
                        ? currentFederation === 'USA' ? 'bg-blue-500 text-white shadow-md ring-1 ring-white' : 'bg-yellow-400 text-black shadow-md ring-1 ring-white'
                        : currentFederation === 'USA' ? 'bg-[#0a192f] text-blue-200 border border-blue-800 hover:bg-blue-900' : 'bg-emerald-950/90 text-emerald-200 border border-emerald-800 hover:bg-emerald-900'
                    }`}>
                    <CheckCircle size={12} /> Approached
                  </button>
                </div>

                {/* Position Filter Tabs */}
                <div className="flex items-center gap-1 self-start sm:self-auto">
                  {(['ALL', 'FWD', 'MID', 'DEF', 'GK'] as const).map((pos) => (
                    <button
                      key={pos}
                      onClick={() => {
                        gameAudio.playCrispClick();
                        setScoutingFilter(pos);
                      }}
                      className={`min-h-[30px] px-2.5 py-0.5 rounded-md text-[11px] font-bold border transition-all ${
                        scoutingFilter === pos
                          ? currentFederation === 'USA' ? 'bg-blue-600 text-white border-blue-300' : 'bg-emerald-600 text-white border-emerald-300'
                          : currentFederation === 'USA' ? 'bg-black/50 text-blue-300 border-blue-950 hover:bg-blue-950' : 'bg-black/40 text-emerald-300 border-emerald-900 hover:bg-emerald-950'
                      }`}>
                      {pos === 'ALL'
                        ? 'All'
                        : pos === 'FWD'
                        ? 'Attackers'
                        : pos === 'MID'
                        ? 'Midfield'
                        : pos === 'DEF'
                        ? 'Defenders'
                        : 'Keepers'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Scouting Network Banner with Club Teammate Chemistry Intelligence */}
              <div className={`flex flex-col sm:flex-row items-start sm:items-center justify-between p-3 rounded-xl border text-xs gap-2 ${currentFederation === 'USA' ? 'bg-[#061224]/85 border-blue-800/80 text-blue-200' : 'bg-emerald-950/75 border-emerald-800/80 text-emerald-200'}`}>
                <div className="flex items-start gap-2.5">
                  <Sparkles size={16} className="text-yellow-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-white flex items-center gap-1.5">
                      <span>Scouting Network &amp; Club Teammate Leverage</span>
                      <span className="text-[9px] bg-yellow-400 text-black px-1.5 py-0.2 rounded font-black uppercase">Active Feature</span>
                    </span>
                    <div className="text-[11px] opacity-90 mt-0.5 leading-relaxed">
                      Recruits sharing clubs with players already in your squad (e.g. Borussia Dortmund, Tottenham, Crystal Palace, Brentford, Everton, Juventus) unlock exclusive <strong className="text-yellow-300">Club Teammate Chemistry</strong> negotiation leverage to bypass skepticism and secure swift commitments!
                    </div>
                  </div>
                </div>
              </div>

              {/* Prospect Cards Grid (Sorted by Highest OVR First) */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {displayedProspects.map((prospect) => {
                  const isAvailable = prospect.status === 'AVAILABLE';
                  const isStalled = prospect.status === 'STALLED';
                  const isSigned = prospect.status === 'SIGNED';
                  const isRival = prospect.status === 'COMMITTED_RIVAL';
                  const isElite = prospect.tier === 'elite';
                  const scoutStage: ScoutStage =
                    isSigned || isRival ? 'SCOUTED' : getScoutStage(prospect);
                  const ovrKnown = scoutStage !== 'UNSCOUTED' && scoutStage !== 'SCOUTING';
                  const potKnown = scoutStage === 'SCOUTED';

                  return (
                    <div
                      key={prospect.id}
                      className={`rounded-2xl p-4 border flex flex-col justify-between transition-all ${
                        isSigned
                          ? currentFederation === 'USA' ? 'bg-blue-950/50 border-blue-400 shadow-md' : 'bg-emerald-900/40 border-emerald-500 shadow-md'
                          : isRival
                          ? 'bg-red-950/40 border-red-800/80 opacity-60'
                          : isStalled
                          ? 'bg-amber-950/40 border-amber-600/80 shadow-md'
                          : isElite
                          ? currentFederation === 'USA'
                            ? 'bg-gradient-to-b from-[#0e2a5a]/90 to-[#07152b]/95 border-yellow-400/90 shadow-xl shadow-blue-950/60'
                            : 'bg-gradient-to-b from-yellow-950/60 to-emerald-950/90 border-yellow-400/90 shadow-xl'
                          : currentFederation === 'USA'
                          ? 'bg-gradient-to-b from-[#0b1d3a]/90 to-[#061224]/95 border-blue-700/80 hover:border-blue-400 shadow-xl'
                          : 'bg-emerald-950/80 border-emerald-800/80 hover:border-emerald-500 shadow-xl'
                      }`}>
                      <div>
                        {/* Top Badge Row */}
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`text-[10px] font-black ${currentFederation === 'USA' ? 'bg-blue-600 text-white' : 'bg-emerald-600 text-white'} px-2 py-0.5 rounded`}>
                              {prospect.position}
                            </span>
                            <span className={`text-[10px] ${currentFederation === 'USA' ? 'text-blue-300' : 'text-emerald-300'} font-mono`}>
                              Age {prospect.age}
                            </span>
                            {isElite && potKnown && (
                              <span className="text-[9px] font-black bg-yellow-400 text-black px-1.5 py-0.5 rounded uppercase">
                                ⭐ Elite Target
                              </span>
                            )}
                          </div>
                          <span
                            className={`text-[10px] font-black px-2 py-0.5 rounded uppercase ${
                              scoutStage === 'UNSCOUTED'
                                ? 'bg-slate-700 text-white'
                                : scoutStage === 'SCOUTING'
                                ? 'bg-cyan-700 text-white'
                                : scoutStage === 'OVR_READY'
                                ? 'bg-yellow-500 text-black'
                                : isSigned
                                ? currentFederation === 'USA' ? 'bg-blue-500 text-white' : 'bg-emerald-500 text-black'
                                : isRival
                                ? 'bg-red-600 text-white'
                                : isStalled
                                ? 'bg-amber-500 text-black'
                                : 'bg-blue-600 text-white'
                            }`}>
                            {scoutStage === 'UNSCOUTED'
                              ? 'Unscouted'
                              : scoutStage === 'SCOUTING'
                              ? 'Scouting'
                              : scoutStage === 'OVR_READY'
                              ? 'OVR in'
                              : prospect.status}
                          </span>
                        </div>

                        {/* Player Header with Prominent Dual Flags Next to Name */}
                        <div className="flex items-center gap-3 my-2">
                          {!isSigned && (
                            <div className={`w-12 h-12 rounded-xl overflow-hidden border ${currentFederation === 'USA' ? 'border-blue-400 bg-blue-950' : 'border-emerald-400 bg-emerald-900'} shrink-0 shadow relative`}>
                              <ImageWithFallback
                                player={prospect}
                                assets={assets}
                                imgClassName="w-full h-full object-cover"
                              />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                              <h3 className="text-sm font-black text-white truncate">
                                {prospect.name}
                              </h3>
                              {(() => {
                                const playerInstance =
                                  startingSquad.find((p) => p.name === prospect.name) ||
                                  benchSquad.find((p) => p.name === prospect.name) ||
                                  standbySquad.find((p) => p.name === prospect.name);
                                const isLocked = isSigned && (playerInstance?.isCapLocked ?? false);
                                return (
                                  <DualFlagBadges
                                    dualNations={prospect.dualNations}
                                    isLocked={isLocked}
                                    primaryNation={currentFederation}
                                  />
                                );
                              })()}
                            </div>
                            <div className={`text-[11px] ${currentFederation === 'USA' ? 'text-blue-300/90' : 'text-emerald-300/90'} truncate`}>
                              {prospect.club}
                            </div>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className={`text-xs font-black ${ovrKnown ? 'text-yellow-400' : 'text-slate-500'}`}>
                                OVR {ovrKnown ? prospect.ovr : '—'}
                              </span>
                              <span className={`text-[10px] font-mono ${potKnown ? (currentFederation === 'USA' ? 'text-blue-400' : 'text-emerald-400') : 'text-slate-500'}`}>
                                POT {potKnown ? prospect.potential : '—'}
                              </span>
                              {scoutStage === 'SCOUTING' && (
                                <span className="text-[9px] font-mono text-cyan-300">
                                  OVR {formatCalendarDate(prospect.ovrDueDate || currentDate)}
                                </span>
                              )}
                              {scoutStage === 'OVR_READY' && (
                                <span className="text-[9px] font-mono text-yellow-300">
                                  POT {formatCalendarDate(prospect.potDueDate || currentDate)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Initial bio or full scouting notes */}
                        <div className={`border rounded-lg p-2 my-2 text-[11px] leading-snug ${currentFederation === 'USA' ? 'bg-black/50 border-blue-900/60 text-blue-200/90' : 'bg-black/40 border-emerald-800/50 text-emerald-200/80'}`}>
                          <div className={`text-[9px] font-black uppercase tracking-wide mb-1 ${potKnown ? 'text-yellow-300' : 'text-cyan-300'}`}>
                            {potKnown ? 'Demands & Stance' : 'Initial bio'}
                          </div>
                          {potKnown ? prospect.demands : getScoutBio(prospect, scoutStage)}
                        </div>
                      </div>

                      {/* Action Button */}
                      <div className="mt-3">
                        {isSigned && (() => {
                          const playerInstance =
                            startingSquad.find((p) => p.name === prospect.name) ||
                            benchSquad.find((p) => p.name === prospect.name) ||
                            standbySquad.find((p) => p.name === prospect.name);
                          const isLocked = playerInstance?.isCapLocked ?? false;
                          const caps = playerInstance?.caps ?? 0;

                          return (
                            <div className="flex flex-col items-center justify-center gap-1 text-xs font-black py-1.5">
                              <div className={`flex items-center gap-1.5 ${currentFederation === 'USA' ? 'text-blue-300' : 'text-emerald-400'}`}>
                                <CheckCircle size={15} /> Signed to {currentFederation === 'USA' ? 'Team USA' : 'Super Eagles'}
                              </div>
                              {isLocked ? (
                                <span className={`text-[10px] font-black ${currentFederation === 'USA' ? 'text-blue-200 bg-blue-950/90 border-blue-400' : 'text-emerald-300 bg-emerald-950/80 border-emerald-500/80'} border px-2.5 py-0.5 rounded-full flex items-center gap-1`}>
                                  <CountryFlagImage
                                    country={currentFederation === 'USA' ? 'USA' : 'Nigeria'}
                                    className="w-3.5 h-2 rounded-sm"
                                  />
                                  {currentFederation === 'USA' ? 'Fully Committed American' : 'Fully Committed Nigerian'}
                                </span>
                              ) : (
                                <span className="text-[10px] font-black text-amber-300 bg-red-950/80 border border-red-500 px-2 py-0.5 rounded-full flex items-center gap-1 animate-pulse">
                                  <Unlock size={10} /> Switch Eligible ({caps}/3 Caps)
                                </span>
                              )}
                            </div>
                          );
                        })()}
                        {isRival && (
                          <div className="text-xs font-bold text-red-400 text-center py-2">
                            Committed to {prospect.rivalNation}
                          </div>
                        )}
                        {(isAvailable || isStalled) && currentDate < RECRUITMENT_CUTOFF_DATE && (
                          <div className="flex gap-2">
                            {scoutStage === 'UNSCOUTED' && (
                              <button
                                onClick={() => startScouting(prospect)}
                                className="flex-1 min-h-[48px] py-2 px-3 bg-gradient-to-r from-cyan-700 to-blue-700 hover:from-cyan-600 hover:to-blue-600 text-white font-black text-xs rounded-xl shadow flex items-center justify-center gap-1.5 active:scale-95 transition-all">
                                <Search size={14} />
                                Start Scouting
                              </button>
                            )}
                            {(scoutStage === 'SCOUTING' || scoutStage === 'OVR_READY') && (
                              <button
                                disabled
                                className="flex-1 min-h-[48px] py-2 px-3 bg-slate-800/80 border border-cyan-700/60 text-cyan-200 font-black text-[11px] rounded-xl flex items-center justify-center gap-1.5">
                                <Clock size={14} />
                                {scoutStage === 'SCOUTING'
                                  ? `Scouting · OVR ${formatCalendarDate(prospect.ovrDueDate || currentDate)}`
                                  : `POT due ${formatCalendarDate(prospect.potDueDate || currentDate)}`}
                              </button>
                            )}
                            <button
                              onClick={() => startNegotiation(prospect)}
                              className={`flex-1 min-h-[48px] py-2 px-3 ${
                                scoutStage === 'SCOUTED'
                                  ? currentFederation === 'USA'
                                    ? 'bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-500 hover:from-blue-500 hover:to-indigo-400'
                                    : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500'
                                  : 'bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500'
                              } text-white font-black text-xs rounded-xl shadow flex items-center justify-center gap-1.5 active:scale-95 transition-all`}>
                              <Mail size={14} />
                              {!potKnown
                                ? 'Email Agent'
                                : emailThreads.some((thread) => thread.prospectId === prospect.id && thread.federation === currentFederation && thread.status !== 'CLOSED')
                                  ? 'Continue Email'
                                  : isStalled
                                    ? 'Resume Email'
                                    : isElite
                                      ? 'Email Agent'
                                      : 'Start Email'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 4: FRIENDLY MATCH SIMULATOR & PLAYER DEVELOPMENT */}
          {activeTab === 'FRIENDLIES' && (
            <div className="flex flex-col gap-4 py-2">
              {/* Setup Phase */}
              {matchPhase === 'SETUP' && (
                <div className="flex flex-col gap-4">
                  {!todayFixture && (
                    <div className="rounded-xl border border-slate-600/70 bg-slate-900/80 px-4 py-3 text-xs text-slate-200">
                      No match is scheduled for today. Return to Central and advance the calendar to the next fixture.
                    </div>
                  )}
                  {pendingConversationCount > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/60 bg-amber-950/70 px-4 py-3 text-xs text-amber-100">
                      <span>
                        <strong className="text-amber-300">Office needs attention.</strong>{' '}
                        Address {pendingConversationCount} open player email{pendingConversationCount === 1 ? '' : 's'} before playing or advancing the date.
                      </span>
                      <button
                        onClick={() => {
                          returnToInboxForPendingEmail();
                          gameAudio.playCrispClick();
                        }}
                        className="min-h-[40px] rounded-lg border border-amber-400/70 bg-amber-500 px-3 font-black text-slate-950">
                        Open email
                      </button>
                    </div>
                  )}
                  {/* Header Banner */}
                  <div className={`${currentFederation === 'USA' ? 'bg-gradient-to-r from-blue-950/95 via-slate-900 to-[#0a192f] border-blue-500/80' : 'bg-gradient-to-r from-amber-950/80 to-emerald-950/90 border-amber-600/60'} border rounded-2xl p-4 shadow-xl flex flex-wrap items-center justify-between gap-3`}>
                    <div>
                      <div className="flex items-center gap-2">
                        <Activity size={18} className={currentFederation === 'USA' ? 'text-blue-400' : 'text-amber-400'} />
                        <h2 className="text-lg md:text-xl font-black text-white">
                          {currentFederation === 'USA' ? 'Olympic U-23 Match Schedule' : 'International Match Schedule'}
                        </h2>
                      </div>
                      <p className={`text-xs ${currentFederation === 'USA' ? 'text-blue-200/90' : 'text-amber-200/90'} mt-1 max-w-xl`}>
                        {currentFederation === 'USA'
                          ? 'Play each scheduled Olympic U-23 opponent. Fixtures are locked to the campaign calendar.'
                          : 'Play each scheduled international opponent. Fixtures are locked to the campaign calendar.'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className={`flex items-center gap-1.5 text-xs font-bold ${currentFederation === 'USA' ? 'text-blue-200 bg-blue-950/90 border-blue-600' : 'text-emerald-300 bg-emerald-900/60 border-emerald-700'} px-3 py-1 rounded-lg border shadow`}>
                        <span>{currentFederation === 'USA' ? 'USA' : 'Nigeria'} Rating</span>
                        <StarRating rating={squadStars} size={10} />
                        <span className="font-mono">{Math.round(squadRating)}</span>
                      </div>
                    </div>
                  </div>

                  <section className={`rounded-xl border p-3 ${currentFederation === 'USA' ? 'border-blue-700/70 bg-blue-950/50' : 'border-emerald-700/70 bg-emerald-950/50'}`}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Calendar size={17} className="text-yellow-300" />
                        <div>
                          <div className="text-xs font-black uppercase tracking-wide text-white">
                            {todayFixture ? `Match day • ${todayFixture.opponent.name}` : 'No fixture today'}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {todayFixture
                              ? `${formatCalendarDate(currentDate, true)} • opponent locked by the campaign schedule`
                              : nextFixture
                                ? `Advance from Central for ${formatCalendarDate(nextFixture.date)} vs ${nextFixture.opponent.name}`
                                : 'Every scheduled fixture has been completed.'}
                          </div>
                        </div>
                      </div>
                      {todayFixture && <CountryFlagImage country={todayFixture.opponent.flag} className="h-7 w-10 rounded border border-white/20" />}
                    </div>
                    <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                      {campaignFixtures.map((fixture) => {
                        const played = playedFixtureIds.includes(fixture.id);
                        return (
                          <div key={fixture.id} className={`min-w-28 rounded-lg border px-2 py-2 ${played ? 'border-white/10 bg-black/20 opacity-50' : fixture.id === todayFixture?.id ? 'border-yellow-300 bg-yellow-400/10' : 'border-white/10 bg-black/30'}`}>
                            <div className="flex items-center gap-1.5">
                              <CountryFlagImage country={fixture.opponent.flag} className="h-3 w-5 rounded-sm border border-white/20" />
                              <span className="truncate text-[9px] font-black text-white">{fixture.opponent.name}</span>
                            </div>
                            <div className="mt-1 text-[8px] font-mono text-slate-400">
                              {formatCalendarDate(fixture.date)}
                              {played ? ` · FT ${playedFixtureResults[fixture.id] || 'Played'}` : ''}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  {/* Opponent selection is now locked to the campaign calendar. */}
                  {false && (<div>
                    <h3 className={`text-xs font-black tracking-wider ${currentFederation === 'USA' ? 'text-blue-300' : 'text-emerald-300'} uppercase mb-2`}>
                      1. Select National Team Opponent (Dynamic Strength & Poaching Impact)
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {activeOpponentsPool.map((opp) => {
                        const isSelected = selectedOpponent.id === opp.id;
                        const profile = getOpponentProfile(opp);
                        const hasPoached = profile.poached.length > 0;
                        const hasRivalDuals = profile.activeForRival.length > 0;

                        return (
                          <button
                            key={opp.id}
                            onClick={() => {
                              gameAudio.playCrispClick();
                              setSelectedOpponent(opp);
                            }}
                            className={`min-h-[48px] p-3 rounded-2xl border text-left transition-all flex flex-col justify-between ${
                              isSelected
                                ? currentFederation === 'USA' ? 'bg-[#102a5c] border-blue-400 shadow-xl ring-2 ring-blue-400/50' : 'bg-amber-950/90 border-amber-400 shadow-xl ring-2 ring-amber-400/40'
                                : currentFederation === 'USA' ? 'bg-[#0a192f]/85 border-blue-900/80 hover:border-blue-500' : 'bg-emerald-950/80 border-emerald-800/80 hover:border-emerald-600'
                            }`}>
                            <div>
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <CountryFlagImage
                                    country={opp.flag}
                                    className="w-8 h-5 rounded-sm border border-white/20 shrink-0"
                                  />
                                  <span className="text-sm font-black text-white">
                                    {opp.name}
                                  </span>
                                </div>
                                <span
                                  className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                                    opp.difficulty === 'Legendary'
                                      ? 'bg-red-600 text-white'
                                      : opp.difficulty === 'Hard'
                                      ? 'bg-amber-600 text-white'
                                      : opp.difficulty === 'Medium'
                                      ? 'bg-blue-600 text-white'
                                      : 'bg-emerald-600 text-white'
                                  }`}>
                                  {opp.difficulty}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 mt-1">
                                <StarRating rating={getSquadStarRating(profile.ovr)} size={12} />
                                {hasPoached && (
                                  <span className="text-[10px] font-mono text-emerald-400 font-bold">
                                    Key players poached
                                  </span>
                                )}
                              </div>
                              <div className={`text-[10px] ${currentFederation === 'USA' ? 'text-blue-300' : 'text-emerald-300'} font-semibold mt-0.5`}>
                                {opp.style}
                              </div>

                              {/* Poached vs Suiting Up Dynamic Chips */}
                              {hasPoached && (
                                <div className={`text-[9px] ${currentFederation === 'USA' ? 'text-blue-200 bg-blue-950/80 border-blue-700/60' : 'text-emerald-300 bg-emerald-950/70 border-emerald-700/60'} p-1.5 rounded-lg border mt-1.5 leading-tight`}>
                                  <span className="font-bold text-white block mb-1">
                                    🟢 Poached by {currentFederation === 'USA' ? 'USA' : 'Nigeria'} (-OVR):
                                  </span>
                                  <div className="flex flex-wrap gap-1">
                                    {profile.poached.map((p) => {
                                      const playerInst = [...startingSquad, ...benchSquad].find((x) => x.name === p.name);
                                      const isLocked = playerInst?.isCapLocked ?? false;
                                      return (
                                        <span
                                          key={p.id}
                                          className={`inline-flex items-center gap-1 bg-black/60 px-1.5 py-0.5 rounded border ${currentFederation === 'USA' ? 'border-blue-800' : 'border-emerald-800'} text-[9px] text-white`}>
                                          <span>{p.name}</span>
                                          <DualFlagBadges dualNations={p.dualNations} size="sm" isLocked={isLocked} primaryNation={currentFederation} />
                                        </span>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              {hasRivalDuals && (
                                <div className="text-[9px] text-amber-200 bg-red-950/60 p-1.5 rounded-lg border border-red-700/50 mt-1.5 leading-tight">
                                  <span className="font-bold text-red-300 block mb-1">
                                    ⚔️ Suiting Up vs {currentFederation === 'USA' ? 'USA' : 'Nigeria'}:
                                  </span>
                                  <div className="flex flex-wrap gap-1">
                                    {profile.activeForRival.map((p) => (
                                      <span
                                        key={p.id}
                                        className="inline-flex items-center gap-1 bg-black/60 px-1.5 py-0.5 rounded border border-red-800 text-[9px] text-white">
                                        <span>{p.name}</span>
                                        <DualFlagBadges dualNations={p.dualNations} size="sm" primaryNation={currentFederation} />
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {!hasPoached && !hasRivalDuals && (
                                <div className="text-[10px] text-slate-300/80 mt-1">
                                  Stars: {opp.keyStars}
                                </div>
                              )}
                            </div>
                            <div className={`mt-2 text-[9px] text-slate-400 border-t ${currentFederation === 'USA' ? 'border-blue-900/60' : 'border-emerald-900/60'} pt-1.5 truncate`}>
                              {opp.description}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>)}

                  {/* Tactical Approach Selection */}
                  <div>
                    <h3 className={`text-xs font-black tracking-wider ${currentFederation === 'USA' ? 'text-blue-300' : 'text-emerald-300'} uppercase mb-2`}>
                      2. Choose Tactical Blueprint
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                      {[
                        {
                          id: 'PRESS' as const,
                          label: currentFederation === 'USA' ? 'American High Press' : 'Afro-Beat High Press',
                          boost: '+2.5 Attack / -1.5 Defense',
                          desc: currentFederation === 'USA' ? 'Aggressive front three pressing to pin Olympic rivals in their defensive third.' : 'Aggressive front three pressing to pin opponents in their half.',
                        },
                        {
                          id: 'BALANCED' as const,
                          label: currentFederation === 'USA' ? 'Balanced Tactical Control' : 'Balanced Afro Rhythm',
                          boost: '+1.0 Attack / +0.5 Defense',
                          desc: 'Fluid midfield circulation with patient buildup and structure.',
                        },
                        {
                          id: 'COUNTER' as const,
                          label: currentFederation === 'USA' ? 'Direct Vertical Counter' : 'Direct Counter-Strike',
                          boost: '+1.0 Attack / +1.5 Defense',
                          desc: currentFederation === 'USA' ? 'Deep defensive shape with rapid vertical transitions to Pulisic and Sullivan.' : 'Deep defensive shape with rapid vertical balls to Osimhen and Lookman.',
                        },
                      ].map((tac) => {
                        const isSelected = selectedTactic === tac.id;
                        return (
                          <button
                            key={tac.id}
                            onClick={() => {
                              gameAudio.playCrispClick();
                              setSelectedTactic(tac.id);
                            }}
                            className={`min-h-[48px] p-3 rounded-xl border text-left transition-all ${
                              isSelected
                                ? currentFederation === 'USA' ? 'bg-blue-600 text-white border-blue-300 shadow-md ring-1 ring-blue-300' : 'bg-emerald-700 text-white border-yellow-300 shadow-md'
                                : currentFederation === 'USA' ? 'bg-black/50 text-blue-200 border-blue-900 hover:bg-blue-950' : 'bg-black/50 text-emerald-200 border-emerald-800 hover:bg-emerald-900/40'
                            }`}>
                            <div className="font-black text-xs">{tac.label}</div>
                            <div className="text-[10px] text-yellow-300 font-mono mt-0.5">
                              {tac.boost}
                            </div>
                            <div className="text-[9px] opacity-80 mt-1">
                              {tac.desc}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Match Preview & Action Bar */}
                  <div className={`bg-black/60 border ${currentFederation === 'USA' ? 'border-blue-700/60' : 'border-emerald-700/60'} rounded-2xl p-4 flex flex-col md:flex-row items-center justify-between gap-4`}>
                    <div className="flex items-center gap-4 text-center md:text-left">
                      <div className="flex items-center gap-2">
                        <CountryFlagImage
                          country={currentFederation === 'USA' ? 'USA' : 'Nigeria'}
                          className="w-10 h-6 rounded-sm border border-white/20"
                        />
                        <div>
                          <div className="text-sm font-black text-white">
                            {currentFederation === 'USA' ? 'USA' : 'Nigeria'}
                          </div>
                          <div className="flex items-center gap-1 text-xs text-yellow-400 font-mono">
                            <StarRating rating={squadStars} size={9} />
                            <span>Rating {Math.round(squadRating)}</span>
                          </div>
                        </div>
                      </div>
                      <div className={`text-sm font-black ${currentFederation === 'USA' ? 'text-blue-400' : 'text-emerald-400'} px-2`}>
                        VS
                      </div>
                      <div className="flex items-center gap-2">
                        <CountryFlagImage
                          country={selectedOpponent.flag}
                          className="w-10 h-6 rounded-sm border border-white/20"
                        />
                        <div>
                          <div className="text-sm font-black text-white">
                            {selectedOpponent.name}
                          </div>
                          <StarRating
                            rating={getSquadStarRating(getOpponentProfile(selectedOpponent).ovr)}
                            size={11}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex gap-2 w-full md:w-auto">
                      <button
                        disabled={!todayFixture || pendingConversationCount > 0}
                        onClick={() => handleStartFriendlySimulation(false)}
                        className={`flex-1 md:flex-none min-h-[48px] px-6 py-2.5 ${currentFederation === 'USA' ? 'bg-gradient-to-r from-blue-600 via-indigo-600 to-red-600 hover:from-blue-500 hover:to-red-500 text-white' : 'bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-black'} font-black text-xs md:text-sm rounded-xl shadow-lg flex items-center justify-center gap-2 active:scale-95 transition-all disabled:cursor-not-allowed disabled:opacity-40`}>
                        <Play size={16} />
                        Simulate Match (Live)
                      </button>
                      <button
                        data-testid="quick-sim-btn"
                        disabled={!todayFixture || pendingConversationCount > 0}
                        onClick={() => handleStartFriendlySimulation(true)}
                        className={`min-h-[48px] px-4 py-2.5 ${currentFederation === 'USA' ? 'bg-blue-900 hover:bg-blue-800 text-white border-blue-600' : 'bg-emerald-800 hover:bg-emerald-700 text-white border-emerald-600'} font-bold text-xs md:text-sm rounded-xl border shadow flex items-center justify-center gap-1.5 active:scale-95 transition-all disabled:cursor-not-allowed disabled:opacity-40`}>
                        <Zap size={16} />
                        Quick Sim
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* LIVE SIMULATION VIEW */}
              {matchPhase === 'LIVE_SIM' && fullMatchResult && (
                <div className="bg-gradient-to-b from-emerald-950 via-slate-900 to-black border-2 border-amber-500/80 rounded-3xl p-4 md:p-6 shadow-2xl flex flex-col gap-4">
                  {/* Scoreboard */}
                  <div className="flex items-center justify-between bg-black/80 border border-emerald-700/60 rounded-2xl p-4">
                    <div className="flex items-center gap-3">
                      <CountryFlagImage
                        country={currentFederation === 'USA' ? 'USA' : 'Nigeria'}
                        className="w-10 h-6 rounded-sm border border-white/20"
                      />
                      <div>
                        <div className="text-base font-black text-white">{currentFederation === 'USA' ? 'USA' : 'Nigeria'}</div>
                        <div className="text-[10px] text-emerald-400 font-mono">
                          {currentFederation === 'USA' ? 'USMNT' : 'Super Eagles'}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-center">
                      <div className="text-2xl md:text-4xl font-black text-yellow-400 tracking-widest font-mono">
                        {liveHomeGoals} - {liveAwayGoals}
                      </div>
                      <div className="flex items-center gap-1.5 mt-1 bg-emerald-900/80 px-2.5 py-0.5 rounded-full border border-emerald-600 text-xs font-mono font-bold text-emerald-200">
                        <Clock size={12} className="animate-spin text-amber-400" />
                        <span>{liveMinute}' / 90'</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 text-right">
                      <div>
                        <div className="text-base font-black text-white">
                          {selectedOpponent.name}
                        </div>
                        <div className="text-[10px] text-slate-300 font-mono">
                          {selectedOpponent.style}
                        </div>
                      </div>
                      <CountryFlagImage
                        country={selectedOpponent.flag}
                        className="w-10 h-6 rounded-sm border border-white/20"
                      />
                    </div>
                  </div>

                  {/* Interactive Pitch Radar Simulation */}
                  <div className="relative w-full h-32 md:h-40 bg-emerald-900/90 rounded-2xl border border-emerald-600/60 overflow-hidden flex items-center justify-between px-6">
                    {/* Pitch markings */}
                    <div className="absolute inset-0 pointer-events-none opacity-20">
                      <svg className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
                        <line x1="50%" y1="0%" x2="50%" y2="100%" stroke="#fff" strokeWidth="2" />
                        <circle cx="50%" cy="50%" r="35" fill="none" stroke="#fff" strokeWidth="2" />
                      </svg>
                    </div>

                    {/* Animated attacking momentum ball */}
                    <div
                      className="absolute top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-white shadow-lg shadow-yellow-400 border-2 border-emerald-800 transition-all duration-300 flex items-center justify-center text-[8px]"
                      style={{
                        left: `${Math.max(
                          10,
                          Math.min(90, 50 + Math.sin(liveMinute * 0.4) * 35),
                        )}%`,
                      }}>
                      ⚽
                    </div>

                    <div className="z-10 flex flex-col items-center">
                      <span className={`text-xs font-black ${currentFederation === 'USA' ? 'text-blue-300' : 'text-emerald-300'}`}>
                        {currentFederation === 'USA' ? 'USA Box' : 'Nigeria Box'}
                      </span>
                      <span className="text-[10px] opacity-75 font-semibold">
                        {startingSquad.find((p) => p.position === 'GK')?.name || 'Goalkeeper'}
                      </span>
                    </div>
                    <div className="z-10 flex flex-col items-center">
                      <span className="text-xs font-black text-yellow-300">Midfield Engine</span>
                      <span className="text-[10px] opacity-75 font-semibold">
                        {startingSquad
                          .filter((p) => ['CM', 'CDM'].includes(p.position))
                          .map((p) => p.name.split(' ').slice(-1)[0])
                          .join(' • ') || 'Midfield'}
                      </span>
                    </div>
                    <div className="z-10 flex flex-col items-center">
                      <span className="text-xs font-black text-emerald-300">{selectedOpponent.name} Box</span>
                      <span className="text-[10px] opacity-75 font-semibold">
                        {startingSquad
                          .filter((p) => ['ST', 'LW', 'RW'].includes(p.position))
                          .map((p) => p.name.split(' ').slice(-1)[0])
                          .join(' • ') || 'Attackers'}
                      </span>
                    </div>
                  </div>

                  {/* Live Commentary Feed */}
                  <div
                    className="bg-black/60 border border-emerald-900/80 rounded-xl p-3 flex flex-col gap-2 max-h-48 overflow-y-auto overscroll-contain"
                    style={{ overscrollBehavior: 'contain' }}>
                    <div className="text-[11px] font-black text-emerald-400 uppercase tracking-wider flex items-center gap-1.5 border-b border-emerald-900 pb-1">
                      <Activity size={14} /> Live Match Commentary
                    </div>
                    {liveEvents.length === 0 ? (
                      <div className="text-xs text-slate-400 italic py-2">
                        Kick-off! Both teams settling into tactical formations...
                      </div>
                    ) : (
                      liveEvents.map((ev, i) => (
                        <div
                          key={i}
                          className={`text-xs p-1.5 rounded-lg flex items-start gap-2 ${
                            ev.type === 'GOAL'
                              ? 'bg-emerald-900/70 border border-emerald-500 font-bold text-yellow-200'
                              : ev.type === 'OPP_GOAL'
                              ? 'bg-red-950/70 border border-red-700 font-bold text-red-200'
                              : 'bg-black/40 text-slate-200'
                          }`}>
                          <span className="font-mono text-emerald-400 font-bold">
                            {ev.minute}'
                          </span>
                          <span>{ev.description}</span>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Simulation Controls */}
                  <div className="flex items-center justify-between pt-2">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          gameAudio.playCrispClick();
                          setSimSpeed(1);
                        }}
                        className={`min-h-[48px] px-3 py-1 rounded-lg text-xs font-bold border transition-all ${
                          simSpeed === 1
                            ? 'bg-emerald-600 text-white border-white'
                            : 'bg-emerald-950 text-emerald-300 border-emerald-800'
                        }`}>
                        1x Speed
                      </button>
                      <button
                        onClick={() => {
                          gameAudio.playCrispClick();
                          setSimSpeed(3);
                        }}
                        className={`min-h-[48px] px-3 py-1 rounded-lg text-xs font-bold border transition-all ${
                          simSpeed === 3
                            ? 'bg-emerald-600 text-white border-white'
                            : 'bg-emerald-950 text-emerald-300 border-emerald-800'
                        }`}>
                        3x Speed
                      </button>
                    </div>

                    <button
                      onClick={() => {
                        gameAudio.playConfirmSelect();
                        setLiveMinute(90);
                        setLiveHomeGoals(fullMatchResult.homeGoals);
                        setLiveAwayGoals(fullMatchResult.awayGoals);
                        setLiveEvents(fullMatchResult.timeline);
                        setMatchPhase('POST_MATCH');
                        if (fullMatchResult.homeGoals > fullMatchResult.awayGoals) {
                          gameAudio.playVictoryFanfare();
                        } else {
                          gameAudio.playPowerupChime();
                        }
                      }}
                      className="min-h-[48px] px-4 py-2 bg-yellow-500 hover:bg-yellow-400 text-black font-black text-xs rounded-xl shadow active:scale-95 transition-all flex items-center gap-1.5">
                      <Zap size={14} />
                      Skip to Full Time
                    </button>
                  </div>
                </div>
              )}

              {/* POST-MATCH REPORT & DYNAMIC PLAYER DEVELOPMENT VIEW */}
              {matchPhase === 'POST_MATCH' && fullMatchResult && (
                <div className="bg-gradient-to-b from-emerald-950 via-slate-900 to-black border-2 border-yellow-400 rounded-3xl p-4 md:p-6 shadow-2xl flex flex-col gap-5">
                  {/* Result Header */}
                  <div className="flex flex-col items-center text-center">
                    <div
                      className={`text-xs font-black px-3 py-1 rounded-full uppercase tracking-wider mb-2 ${
                        fullMatchResult.homeGoals > fullMatchResult.awayGoals
                          ? 'bg-emerald-500 text-black'
                          : fullMatchResult.homeGoals === fullMatchResult.awayGoals
                          ? 'bg-yellow-500 text-black'
                          : 'bg-red-600 text-white'
                      }`}>
                      {fullMatchResult.homeGoals > fullMatchResult.awayGoals
                        ? `${currentFederation === 'USA' ? 'USMNT' : 'Super Eagles'} Victory!`
                        : fullMatchResult.homeGoals === fullMatchResult.awayGoals
                        ? 'Hard-Fought Draw'
                        : 'Defeat to Quality Opponent'}
                    </div>

                    <div className="flex items-center gap-6 my-1">
                      <div className="flex items-center gap-2">
                        <CountryFlagImage
                          country={currentFederation === 'USA' ? 'USA' : 'Nigeria'}
                          className="w-10 h-6 rounded-sm border border-white/20"
                        />
                        <span className="text-xl md:text-2xl font-black">{currentFederation === 'USA' ? 'USA' : 'Nigeria'}</span>
                      </div>
                      <div className="text-3xl md:text-5xl font-black text-yellow-400 font-mono tracking-widest">
                        {fullMatchResult.homeGoals} - {fullMatchResult.awayGoals}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xl md:text-2xl font-black">
                          {fullMatchResult.opponent.name}
                        </span>
                        <CountryFlagImage
                          country={fullMatchResult.opponent.flag}
                          className="w-10 h-6 rounded-sm border border-white/20"
                        />
                      </div>
                    </div>

                    <p className="text-xs text-emerald-300 font-mono">
                      Tactical Approach: {fullMatchResult.tactic}
                    </p>
                  </div>

                  {/* Team Statistics Bar */}
                  <div className="bg-black/60 border border-emerald-800/80 rounded-2xl p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                    <div>
                      <span className="text-slate-400 block text-[10px]">Possession</span>
                      <span className="font-extrabold text-white font-mono">
                        {fullMatchResult.possession}% - {100 - fullMatchResult.possession}%
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Total Shots</span>
                      <span className="font-extrabold text-white font-mono">
                        {fullMatchResult.shotsHome} - {fullMatchResult.shotsAway}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Shots On Target</span>
                      <span className="font-extrabold text-white font-mono">
                        {fullMatchResult.shotsOnTargetHome} - {fullMatchResult.shotsOnTargetAway}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Fouls Committed</span>
                      <span className="font-extrabold text-white font-mono">
                        {Math.floor(Math.random() * 5 + 6)} - {Math.floor(Math.random() * 5 + 7)}
                      </span>
                    </div>
                  </div>

                  {/* Match Casualty & Injury Bulletin */}
                  {fullMatchResult.matchInjuries && fullMatchResult.matchInjuries.length > 0 && (
                    <div className="bg-red-950/80 border-2 border-red-500 rounded-2xl p-4 shadow-xl">
                      <div className="flex items-center gap-2 border-b border-red-800 pb-2 mb-2 text-xs font-black text-red-200 uppercase tracking-wider">
                        <AlertTriangle size={16} className="text-red-400" />
                        <span>Medical Casualty Report (Fatigue Factor)</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {fullMatchResult.matchInjuries.map((inj, idx) => (
                          <div
                            key={idx}
                            className="bg-black/60 border border-red-700/60 p-2.5 rounded-xl flex items-center justify-between">
                            <div>
                              <div className="text-xs font-black text-white">{inj.name}</div>
                              <div className="text-[10px] text-red-300">{inj.type}</div>
                            </div>
                            <span className="text-xs font-mono font-bold text-red-400 bg-red-950 px-2 py-0.5 rounded border border-red-800">
                              {inj.weeks} match{inj.weeks > 1 ? 'es' : ''} out
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Dynamic Player Development Report */}
                  <div className="bg-emerald-950/80 border-2 border-emerald-500 rounded-2xl p-4 shadow-xl">
                    <div className="flex items-center justify-between border-b border-emerald-700/60 pb-2 mb-3">
                      <div className="flex items-center gap-2">
                        <Sparkles size={16} className="text-yellow-400" />
                        <span className="text-sm font-black text-white uppercase tracking-wider">
                          Player Development & XP Upgrades
                        </span>
                      </div>
                      <span className="text-xs text-yellow-300 font-bold">
                        Formula: P = min(96, O + B_age + B_talent)
                      </span>
                    </div>

                    {fullMatchResult.playerStats.filter((p) => p.growth > 0).length === 0 ? (
                      <div className="text-xs text-slate-300 italic p-2 text-center">
                        All participating players gained match fitness, but no permanent +1 OVR upgrades occurred this match. Challenge stronger opponents with high match ratings!
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                        {fullMatchResult.playerStats
                          .filter((p) => p.growth > 0)
                          .map((p) => (
                            <div
                              key={p.playerId}
                              className="bg-black/60 border border-emerald-400 rounded-xl p-2.5 flex items-center justify-between shadow-md">
                              <div>
                                <div className="text-xs font-black text-white">
                                  {p.name}
                                </div>
                                <div className="text-[10px] text-emerald-300">
                                  {p.position} • Rating {p.rating.toFixed(1)}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-mono line-through opacity-70">
                                  {p.ovr}
                                </span>
                                <ChevronRight size={12} className="text-yellow-400" />
                                <span className="text-sm font-black text-yellow-300 bg-emerald-700 px-2 py-0.5 rounded shadow">
                                  {p.newOvr} OVR
                                </span>
                                <span className="text-[10px] font-black text-emerald-300">
                                  (+{p.growth})
                                </span>
                              </div>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>

                  {/* Individual Player Match Ratings (6.0 - 10.0 scale) */}
                  <div>
                    <h3 className="text-xs font-black text-emerald-300 uppercase tracking-wider mb-2">
                      Starting XI Performance Ratings (6.0 - 10.0 Scale)
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                      {fullMatchResult.playerStats.map((p) => (
                        <div
                          key={p.playerId}
                          className="bg-black/50 border border-emerald-800/80 rounded-xl p-2 flex flex-col justify-between">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-emerald-400">
                              {p.position}
                            </span>
                            <span
                              className={`text-xs font-black px-1.5 py-0.5 rounded font-mono ${
                                p.rating >= 8.5
                                  ? 'bg-yellow-400 text-black'
                                  : p.rating >= 7.5
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-700 text-white'
                              }`}>
                              {p.rating.toFixed(1)}
                            </span>
                          </div>
                          <div className="text-xs font-black text-white truncate mt-1">
                            {p.name}
                          </div>
                          <div className="flex flex-wrap gap-1 mt-1 text-[9px]">
                            {p.goals > 0 && (
                              <span className="bg-emerald-900 text-emerald-300 px-1 rounded">
                                {p.goals} Goal{p.goals > 1 ? 's' : ''}
                              </span>
                            )}
                            {p.assists > 0 && (
                              <span className="bg-blue-900 text-blue-300 px-1 rounded">
                                {p.assists} Assist{p.assists > 1 ? 's' : ''}
                              </span>
                            )}
                            {p.cleanSheet && (
                              <span className="bg-teal-900 text-teal-300 px-1 rounded">
                                Clean Sheet
                              </span>
                            )}
                            {p.isMOTM && (
                              <span className="bg-yellow-500 text-black font-black px-1 rounded">
                                ⭐ MOTM
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Apply Development Button */}
                  <div className="pt-2">
                    <button
                      onClick={handleApplyMatchDevelopment}
                      className="w-full min-h-[48px] py-3.5 bg-gradient-to-r from-emerald-500 via-teal-400 to-yellow-400 hover:from-emerald-400 hover:to-yellow-300 text-black font-black text-sm md:text-base rounded-2xl shadow-xl flex items-center justify-center gap-2 active:scale-95 transition-all">
                      <CheckCircle size={20} />
                      Apply Development Boosts & Advance to Next Week
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* RIGHT-CLICK PLAYER BIO MODAL */}
      {/* ===================================================================== */}
      {bioPlayer &&
        bioMoraleContext &&
        (() => {
          const theme = getCardTheme(bioPlayer.ovr);
          const moraleState = getMoraleState(bioPlayer, bioMoraleContext);
          const moraleMeta = MORALE_META[moraleState];
          const moraleReason = getMoraleReason(
            bioPlayer,
            bioMoraleContext,
            moraleState,
          );
          const alternatePositions = getAlternatePositions(bioPlayer);
          const connectedCountries = getConnectedCountries(bioPlayer);

          return (
            <div className="absolute inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 md:p-6 overflow-y-auto">
              <div
                role="dialog"
                data-modal="true"
                aria-modal="true"
                data-testid="player-bio-modal"
                aria-label={`${bioPlayer.name} player bio`}
                className="relative w-full max-w-2xl rounded-2xl border-2 shadow-2xl overflow-hidden"
                style={{
                  background: theme.background,
                  borderColor: theme.borderColor,
                  color: theme.inkColor,
                }}>
                <div
                  className="pointer-events-none absolute inset-y-0 left-[-50%] w-[200%]"
                  style={{
                    background: theme.sheen,
                    opacity: theme.isRare ? 0.55 : 0.18,
                  }}
                />

                <div className="relative z-10 flex items-start justify-between gap-3 bg-black/70 text-white px-4 py-3 border-b border-white/15">
                  <div>
                    <div className="text-[10px] font-black uppercase tracking-[0.2em] text-yellow-300">
                      Player Bio · {formatPositionName(bioPlayer.position)}
                    </div>
                    <div className="text-lg md:text-xl font-black leading-tight">
                      {bioPlayer.name}
                    </div>
                    <div className="text-[11px] text-slate-300 font-medium">
                      Right-click a pool row or squad card for the full player profile
                    </div>
                  </div>
                  <button
                    autoFocus
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setBioPlayer(null);
                    }}
                    className="min-h-[44px] min-w-[44px] rounded-xl bg-black/50 hover:bg-black/80 text-white border border-white/25 flex items-center justify-center transition-colors"
                    aria-label="Close player bio">
                    <X size={20} />
                  </button>
                </div>

                <div className="relative z-10 p-4 md:p-5 bg-black/35 text-white">
                  <div className="flex flex-col sm:flex-row gap-4">
                    <div
                      className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden border-2 shrink-0 shadow-xl"
                      style={{
                        background: theme.circleBg,
                        borderColor: theme.borderColor,
                      }}>
                      <ImageWithFallback
                        player={bioPlayer}
                        assets={assets}
                        imgClassName="w-full h-full object-cover object-top"
                      />
                    </div>

                    <div className="flex-1 min-w-0 grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {[
                        ['Full Name', bioPlayer.name],
                        ['Position', formatPositionName(bioPlayer.position)],
                        ['Age', `${bioPlayer.age}`],
                        ['Club', bioPlayer.club],
                        ['Squad Role', bioPlayer.assignedSlot || '—'],
                        ['Jersey', `#${bioPlayer.jerseyNumber}`],
                        [
                          'Other Positions',
                          alternatePositions.length
                            ? alternatePositions.join(', ')
                            : 'None listed',
                          alternatePositions.length
                            ? alternatePositions.map(formatPositionName).join(', ')
                            : 'None listed',
                        ],
                        ['Caps', `${bioPlayer.caps}${bioPlayer.isCapLocked ? ' · Locked' : ''}`],
                        [
                          'Connected Countries',
                          connectedCountries.length
                            ? connectedCountries.join(' / ')
                            : bioPlayer.dualNations || '—',
                        ],
                      ].map(([label, value, title]) => (
                        <div
                          key={label}
                          className="rounded-xl bg-black/55 border border-white/15 px-2.5 py-2 min-w-0">
                          <div className="text-[9px] font-black uppercase tracking-wide text-yellow-300/90">
                            {label}
                          </div>
                          <div className="text-[11px] sm:text-xs font-bold truncate" title={title || value}>
                            {value}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-2 flex-wrap">
                    <DualFlagBadges
                      dualNations={connectedCountries.join(' / ') || bioPlayer.dualNations}
                      size="md"
                      isLocked={false}
                      primaryNation={currentFederation}
                    />
                    {bioPlayer.promisedMinutes && (
                      <span className="text-[10px] font-black text-amber-200 bg-amber-950/80 border border-amber-500/70 px-2 py-0.5 rounded-full">
                        Minutes Promise Made
                      </span>
                    )}
                    {bioPlayer.isNationalityWithdrawn && (
                      <span className="text-[10px] font-black text-red-200 bg-red-950/80 border border-red-500/70 px-2 py-0.5 rounded-full">
                        National Team Withdrawn · Unselectable
                      </span>
                    )}
                  </div>
                  {connectedCountries.length > 1 && (
                    <div className="text-[10px] text-slate-300 mt-1.5 font-medium">
                      Former and current eligibilities stay listed here even after a
                      player is cap-locked.
                    </div>
                  )}

                  <div
                    className={`morale-status morale-status-${moraleState} mt-3 rounded-xl border px-3 py-2.5 ${moraleMeta.tone}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {moraleState === 'happy' && <Sparkles size={15} />}
                        {moraleState === 'content' && <Award size={15} />}
                        {moraleState === 'eager' && <Zap size={15} />}
                        {moraleState === 'upset' && <AlertTriangle size={15} />}
                        <span className="text-xs font-black uppercase tracking-wide">
                          Morale: {moraleMeta.label}
                        </span>
                      </div>
                      <span className="text-xs font-black font-mono">
                        {bioPlayer.morale}%
                      </span>
                    </div>
                    <div className="h-2 mt-2 rounded-full overflow-hidden bg-black/60 border border-white/10">
                      <div
                        className="h-full transition-all"
                        style={{
                          width: `${Math.max(4, bioPlayer.morale)}%`,
                          background: moraleMeta.barColor,
                        }}
                      />
                    </div>
                    <div className="text-[11px] mt-1.5 font-medium leading-snug opacity-90">
                      {moraleReason}
                    </div>
                    {bioPlayer.unhappyWeeks && !bioPlayer.isNationalityWithdrawn ? (
                      <div className="text-[10px] mt-1 font-bold text-red-300">
                        Upset streak: {bioPlayer.unhappyWeeks}/3 weeks before national-team withdrawal risk.
                      </div>
                    ) : null}
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-3">
                    <div className="text-[10px] text-slate-300">
                      OVR {bioPlayer.ovr} · POT {bioPlayer.potential} · Fitness{' '}
                      {bioPlayer.fitness}%
                      {bioPlayer.injuryWeeks
                        ? ` · Out ${bioPlayer.injuryWeeks} week(s)`
                        : ''}
                    </div>
                    <button
                      onClick={() => {
                        gameAudio.playCrispClick();
                        setBioPlayer(null);
                      }}
                      className="min-h-[40px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black shadow-lg active:scale-95 transition-all">
                      Close Bio
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

      {/* Dilemma choices are handled in the email reader. */}
      {false && activeDilemma && (
        <div
          role="dialog"
          data-modal="true"
          aria-modal="true"
          className="absolute inset-0 z-50 bg-black/95 flex flex-col items-center justify-between p-3 md:p-6 overflow-y-auto overscroll-contain touch-auto"
          style={{ overscrollBehavior: 'contain' }}>
          {/* Office Background */}
          <div className="absolute inset-0 pointer-events-none opacity-40">
            {assets['office_background'] && (
              <img
                src={assets['office_background'].src}
                alt="Executive Office"
                className="w-full h-full object-cover"
              />
            )}
          </div>

          {/* Header Bar */}
          <div className="relative z-10 w-full max-w-4xl flex items-center justify-between bg-emerald-950/95 border border-amber-500/80 px-4 py-2.5 rounded-2xl shadow-2xl">
            <div className="flex items-center gap-2">
              <span className="text-xs font-black bg-red-600 text-white px-2 py-0.5 rounded uppercase flex items-center gap-1">
                <AlertTriangle size={12} />
                Locker Room Conflict
              </span>
              <span className="text-sm font-black text-white">
                {activeDilemma.title}
              </span>
            </div>
            <button
              onClick={() => {
                gameAudio.playCrispClick();
                setActiveDilemma(null);
                setDilemmaResolutionFeedback(null);
              }}
              className="min-h-[48px] min-w-[48px] p-2 text-white hover:text-yellow-400 transition-colors flex items-center justify-center">
              <X size={20} />
            </button>
          </div>

          {/* Interactive Character Bust & Office Dialogue Stage */}
          <div className="relative z-10 w-full max-w-4xl flex items-end justify-around gap-4 my-auto px-4 py-2">
            {/* Coach Desk Bust */}
            <div className="flex flex-col items-center w-28 md:w-44">
              <div className={`w-24 h-32 md:w-36 md:h-48 rounded-2xl overflow-hidden border-2 ${currentFederation === 'USA' ? 'border-blue-400 bg-blue-950' : 'border-emerald-400 bg-emerald-950'} shadow-2xl`}>
                {(assets[currentManagerAvatarKey] || assets[currentFederation === 'USA' ? 'coach_usa' : 'coach_avatar']) ? (
                  <img
                    src={(assets[currentManagerAvatarKey] || assets[currentFederation === 'USA' ? 'coach_usa' : 'coach_avatar'])!.src}
                    alt={currentManagerName}
                    className="w-full h-full object-cover object-top"
                  />
                ) : null}
              </div>
              <div className={`text-[11px] font-black text-white mt-1.5 text-center bg-black/80 px-2 py-0.5 rounded-full border ${currentFederation === 'USA' ? 'border-blue-500' : 'border-emerald-600'}`}>
                {currentManagerName}
              </div>
            </div>

            {/* Confronting Player / Personality Bust */}
            <div className="flex flex-col items-center w-36 md:w-56 scale-105">
              <div className="w-32 h-44 md:w-48 md:h-60 rounded-2xl overflow-hidden border-2 border-amber-400 bg-emerald-950 shadow-2xl ring-4 ring-red-500/30">
                <ImageWithFallback
                  player={{
                    id: activeDilemma.playerName.toLowerCase().replace(/[^a-z0-9]/g, '_'),
                    name: activeDilemma.playerName,
                    assetKey: activeDilemma.assetKey,
                  }}
                  assets={assets}
                  imgClassName="w-full h-full object-cover"
                />
              </div>
              {(() => {
                const matchedPlayer = [...startingSquad, ...benchSquad].find(
                  (x) => x.name === activeDilemma.playerName,
                );
                return (
                  <div className="text-xs font-black text-yellow-300 mt-2 text-center bg-black/90 px-3 py-1 rounded-full border border-yellow-500 shadow flex items-center gap-1.5 flex-wrap justify-center">
                    <span>{activeDilemma.playerName}</span>
                    {matchedPlayer?.dualNations && (
                      <DualFlagBadges
                        dualNations={matchedPlayer.dualNations}
                        size="sm"
                        isLocked={matchedPlayer.isCapLocked}
                      />
                    )}
                    <span className="text-[10px] text-emerald-300 font-mono">
                      ({activeDilemma.playerRole})
                    </span>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Dialogue & Dilemma Choice Interactive Panel */}
          <div className="relative z-10 w-full max-w-4xl bg-gradient-to-t from-black/95 to-slate-950/95 border-2 border-amber-500/80 rounded-2xl p-4 md:p-6 shadow-2xl flex flex-col gap-3">
            {/* Situation Context */}
            <div className="text-xs text-amber-200/90 font-medium italic border-b border-emerald-800/80 pb-2">
              {activeDilemma.situation}
            </div>

            {/* Player Speech Bubble */}
            <div className="bg-black/70 border border-emerald-700/60 rounded-xl p-3 text-xs md:text-sm text-yellow-100 font-medium leading-relaxed">
              <span className="font-black text-amber-400 block mb-0.5">
                {activeDilemma.playerName} (Confronting):
              </span>
              {activeDilemma.speech}
            </div>

            {/* Feedback resolution result (if chosen) */}
            {dilemmaResolutionFeedback ? (
              <div className="bg-emerald-950/90 border-2 border-emerald-400 rounded-xl p-4 flex flex-col gap-2">
                <div className="text-xs font-black text-emerald-300 uppercase tracking-wide flex items-center gap-1.5">
                  <CheckCircle size={16} /> Decision Implemented:
                </div>
                <div className="text-xs md:text-sm text-white">
                  <strong>Coach:</strong> "{dilemmaResolutionFeedback.coachReply}"
                </div>
                <div className="text-xs md:text-sm text-yellow-300">
                  <strong>{activeDilemma.playerName}:</strong> "{dilemmaResolutionFeedback.playerReaction}"
                </div>
                <div className="text-xs font-bold text-emerald-200 bg-emerald-900/60 p-2 rounded-lg border border-emerald-600 mt-1">
                  {dilemmaResolutionFeedback.consequenceText}
                </div>

                <button
                  onClick={() => {
                    gameAudio.playConfirmSelect();
                    setActiveDilemma(null);
                    setDilemmaResolutionFeedback(null);
                  }}
                  autoFocus
                  className="mt-2 min-h-[48px] py-2.5 px-6 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs md:text-sm rounded-xl shadow-lg transition-all flex items-center justify-center gap-1.5">
                  <CheckCircle size={16} />
                  Return to Office Command
                </button>
              </div>
            ) : (
              /* Choices Grid */
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
                {activeDilemma.choices.map((choice) => (
                  <button
                    key={choice.id}
                    onClick={() => handleSelectDilemmaChoice(choice)}
                    className="min-h-[48px] p-3 rounded-xl border text-left transition-all flex flex-col justify-between active:scale-95 bg-emerald-950/80 hover:bg-emerald-900 border-emerald-600/80 hover:border-yellow-400 shadow-md">
                    <div>
                      <div className="text-xs font-black text-white flex items-center justify-between">
                        <span>{choice.title}</span>
                        <ChevronRight size={14} className="text-yellow-400 shrink-0" />
                      </div>
                      <div className="text-[10px] text-emerald-300/90 mt-1 leading-snug">
                        {choice.subtitle}
                      </div>
                    </div>
                    <div className="mt-2 text-[9px] font-mono font-bold text-yellow-300 bg-black/40 px-2 py-0.5 rounded border border-emerald-800">
                      Tone: {choice.tone.toUpperCase()}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Legacy meeting view is retained as a fallback while negotiations use inbox threads. */}
      {activeProspect && false && (() => {
        const profile = getProspectTacticalProfile(activeProspect);
        const isElite = activeProspect.tier === 'elite';
        const kitOwner = prestigeOwnerMap[activeProspect.preferredJersey];
        const isKitConflicted = Boolean(kitOwner && kitOwner !== activeProspect.name);

        // Detect shared club teammates in current squad (both Nigeria & USA)
        const normProspectClub = normalizeClubName(activeProspect.club);
        const allCampSquad = [...startingSquad, ...benchSquad];
        const clubTeammates = allCampSquad.filter((member) => {
          if (member.id === activeProspect.id || member.name.toLowerCase() === activeProspect.name.toLowerCase()) {
            return false;
          }
          const normMemberClub = normalizeClubName(member.club);
          return (
            normMemberClub === normProspectClub ||
            (normMemberClub && normProspectClub && (normMemberClub.includes(normProspectClub) || normProspectClub.includes(normMemberClub)))
          );
        });
        const hasClubTeammate = clubTeammates.length > 0;

        // Required threshold for Phase 3 signing - Club Teammate significantly eases negotiations & bypasses high skepticism!
        const isSigningReady =
          isElite
            ? (hasClubTeammate
                ? prospectInterest >= 65 && prospectPatience >= 15
                : prospectInterest >= 78 && (friendlyWins >= 1 || squadRating >= (currentFederation === 'USA' ? 76.0 : 81.0)))
            : (hasClubTeammate
                ? prospectInterest >= 52 && prospectPatience >= 15
                : prospectInterest >= 65 && prospectPatience >= 25);

        return (
          <div
            role="dialog"
            data-modal="true"
            aria-modal="true"
            className="absolute inset-0 z-40 bg-black/95 flex flex-col items-center justify-between p-3 md:p-6 overflow-y-auto overscroll-contain touch-auto"
            style={{ overscrollBehavior: 'contain' }}>
            {/* Venue Background Art */}
            <div className="absolute inset-0 pointer-events-none opacity-40">
              {activeProspect.venue === 'dinner' &&
                assets['dinner_restaurant_background'] && (
                  <img
                    src={assets['dinner_restaurant_background'].src}
                    alt="VIP Dinner Negotiation"
                    className="w-full h-full object-cover"
                  />
                )}
              {activeProspect.venue === 'pitch' &&
                assets['training_pitch_background'] && (
                  <img
                    src={assets['training_pitch_background'].src}
                    alt="Pitch Training Trial"
                    className="w-full h-full object-cover"
                  />
                )}
            </div>

            {/* Header Bar with Stepper */}
            <div className={`relative z-10 w-full max-w-4xl flex flex-col gap-2 ${currentFederation === 'USA' ? 'bg-[#0a192f]/98 border-blue-600/80 shadow-blue-950/60' : 'bg-emerald-950/95 border-emerald-700/80'} border px-4 py-3 rounded-2xl shadow-xl`}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`text-xs font-black ${currentFederation === 'USA' ? 'bg-blue-600 text-white' : 'bg-yellow-400 text-black'} px-2 py-0.5 rounded uppercase`}>
                    {activeProspect.venue === 'dinner'
                      ? 'VIP Dinner Meeting'
                      : 'Pitch Training Trial'}
                  </span>
                  <span className="text-sm font-black text-white">
                    {activeProspect.name}
                  </span>
                  <DualFlagBadges dualNations={activeProspect.dualNations} primaryNation={currentFederation} />
                  <span className={`text-xs ${currentFederation === 'USA' ? 'text-blue-300' : 'text-emerald-300'} font-mono`}>({activeProspect.club})</span>
                  {isElite && (
                    <span className="text-[10px] font-black bg-red-600 text-white px-2 py-0.5 rounded flex items-center gap-1">
                      ⭐ Elite Resistance
                    </span>
                  )}
                </div>
                <button
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setActiveProspect(null);
                  }}
                  className="min-h-[44px] min-w-[44px] p-2 text-white hover:text-yellow-400 transition-colors flex items-center justify-center">
                  <X size={20} />
                </button>
              </div>

              {/* 3-Stage Progress Indicator */}
              <div className={`flex items-center justify-between gap-2 pt-1 border-t ${currentFederation === 'USA' ? 'border-blue-900/80' : 'border-emerald-800/80'}`}>
                <div className="flex items-center gap-2 text-xs font-bold text-white flex-1">
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-mono text-[10px] font-black ${
                      negotiationPhase === 1
                        ? currentFederation === 'USA' ? 'bg-blue-500 text-white' : 'bg-yellow-400 text-black'
                        : currentFederation === 'USA' ? 'bg-blue-800 text-white' : 'bg-emerald-700 text-white'
                    }`}>
                    Round 1/3
                  </span>
                  <span className={negotiationPhase === 1 ? (currentFederation === 'USA' ? 'text-blue-300 font-bold' : 'text-yellow-300') : 'opacity-70'}>
                    The Pitch &amp; Tactical Fit
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs font-bold text-white flex-1 justify-center">
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-mono text-[10px] font-black ${
                      negotiationPhase === 2
                        ? currentFederation === 'USA' ? 'bg-blue-500 text-white' : 'bg-yellow-400 text-black'
                        : negotiationPhase > 2
                        ? currentFederation === 'USA' ? 'bg-blue-800 text-white' : 'bg-emerald-700 text-white'
                        : 'bg-black/60 text-slate-400'
                    }`}>
                    Round 2/3
                  </span>
                  <span className={negotiationPhase === 2 ? (currentFederation === 'USA' ? 'text-blue-300 font-bold' : 'text-yellow-300') : 'opacity-70'}>
                    Demands &amp; Roster Stakes
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs font-bold text-white flex-1 justify-end">
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-mono text-[10px] font-black ${
                      negotiationPhase === 3
                        ? currentFederation === 'USA' ? 'bg-blue-500 text-white' : 'bg-yellow-400 text-black'
                        : 'bg-black/60 text-slate-400'
                    }`}>
                    Round 3/3
                  </span>
                  <span className={negotiationPhase === 3 ? (currentFederation === 'USA' ? 'text-blue-300 font-bold' : 'text-yellow-300') : 'opacity-70'}>
                    The Verdict
                  </span>
                </div>
              </div>
            </div>

            {/* Interactive Character Portraits Row */}
            <div className="relative z-10 w-full max-w-4xl flex items-end justify-between gap-2 my-auto px-4 py-1">
              {/* Coach Portrait */}
              <div className="flex flex-col items-center w-28 md:w-44">
                <div className={`w-24 h-32 md:w-36 md:h-48 rounded-2xl overflow-hidden border-2 ${currentFederation === 'USA' ? 'border-blue-400 bg-blue-950' : 'border-emerald-400 bg-emerald-950'} shadow-2xl`}>
                  {(assets[currentManagerAvatarKey] || assets[currentFederation === 'USA' ? 'coach_usa' : 'coach_avatar']) ? (
                    <img
                      src={(assets[currentManagerAvatarKey] || assets[currentFederation === 'USA' ? 'coach_usa' : 'coach_avatar'])!.src}
                      alt={currentManagerName}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : null}
                </div>
                <div className={`text-[11px] font-black text-white mt-1 text-center bg-black/70 px-2 py-0.5 rounded-full border ${currentFederation === 'USA' ? 'border-blue-500' : 'border-emerald-600'}`}>
                  {currentManagerName}
                </div>
              </div>

              {/* Prospect Center Portrait */}
              <div className="flex flex-col items-center w-36 md:w-56 scale-105">
                <div className="w-32 h-44 md:w-48 md:h-60 rounded-2xl overflow-hidden border-2 border-yellow-400 bg-emerald-950 shadow-2xl ring-4 ring-yellow-400/20">
                  <ImageWithFallback
                    player={activeProspect}
                    assets={assets}
                    imgClassName="w-full h-full object-cover"
                  />
                </div>
                <div className="text-xs font-black text-yellow-300 mt-1.5 text-center bg-black/80 px-3 py-1 rounded-full border border-yellow-500 shadow flex items-center gap-1.5 flex-wrap justify-center">
                  <span>{activeProspect.name}</span>
                  <DualFlagBadges dualNations={activeProspect.dualNations} />
                  <span>({activeProspect.ovr} OVR)</span>
                </div>
              </div>

              {/* Agent Portrait */}
              <div className="flex flex-col items-center w-28 md:w-44">
                <div className="w-24 h-32 md:w-36 md:h-48 rounded-2xl overflow-hidden border-2 border-blue-400 bg-emerald-950 shadow-2xl">
                  {assets['player_agent_avatar'] && (
                    <img
                      src={assets['player_agent_avatar'].src}
                      alt="Agent"
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <div className="text-[11px] font-black text-white mt-1 text-center bg-black/70 px-2 py-0.5 rounded-full border border-blue-600">
                  Football Agent
                </div>
              </div>
            </div>

            {/* Dialogue & Decision Panel */}
            <div className={`relative z-10 w-full max-w-4xl ${currentFederation === 'USA' ? 'bg-gradient-to-t from-[#040c1a] to-[#0a192f] border-2 border-blue-600/80 shadow-blue-950/60' : 'bg-gradient-to-t from-black/95 to-slate-950/95 border-2 border-emerald-600/80'} rounded-2xl p-4 md:p-5 shadow-2xl flex flex-col gap-3`}>
              {/* Dual Meters: Interest & Patience + Credibility Tracker */}
              <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${currentFederation === 'USA' ? 'bg-black/60 border-blue-800/80' : 'bg-black/50 border-emerald-800/80'} p-2.5 rounded-xl border`}>
                {/* Interest Meter */}
                <div>
                  <div className={`flex items-center justify-between text-xs font-black ${currentFederation === 'USA' ? 'text-blue-300' : 'text-emerald-300'} mb-1`}>
                    <span>Agreement Interest: {prospectInterest}%</span>
                    <span className="text-[10px] text-yellow-400 font-mono">
                      {isElite ? 'Need >= 78% (Elite)' : 'Need >= 65%'}
                    </span>
                  </div>
                  <div className={`h-2.5 bg-black/80 rounded-full overflow-hidden border ${currentFederation === 'USA' ? 'border-blue-800' : 'border-emerald-800'}`}>
                    <div
                      className={`h-full transition-all duration-500 ${
                        prospectInterest >= 75
                          ? currentFederation === 'USA' ? 'bg-gradient-to-r from-blue-500 via-sky-400 to-red-400' : 'bg-gradient-to-r from-yellow-400 to-emerald-400'
                          : currentFederation === 'USA' ? 'bg-blue-500' : 'bg-emerald-500'
                      }`}
                      style={{width: `${prospectInterest}%`}}
                    />
                  </div>
                </div>

                {/* Patience Meter (Anti-Spam / Anti-Flattery Guard) */}
                <div>
                  <div className="flex items-center justify-between text-xs font-black mb-1">
                    <span className={prospectPatience < 35 ? 'text-red-400 animate-pulse' : 'text-cyan-300'}>
                      Patience &amp; Respect: {prospectPatience}%
                    </span>
                    <span className="text-[10px] font-mono text-slate-300">
                      {prospectPatience < 35
                        ? '⚠️ Critical Breakdown Risk!'
                        : 'Engaged & Listening'}
                    </span>
                  </div>
                  <div className={`h-2.5 bg-black/80 rounded-full overflow-hidden border ${currentFederation === 'USA' ? 'border-blue-800' : 'border-emerald-800'}`}>
                    <div
                      className={`h-full transition-all duration-500 ${
                        prospectPatience >= 60
                          ? 'bg-cyan-400'
                          : prospectPatience >= 35
                          ? 'bg-amber-400'
                          : 'bg-red-500'
                      }`}
                      style={{width: `${prospectPatience}%`}}
                    />
                  </div>
                </div>
              </div>

              {/* Manager Credibility Notice for Elite Prospects */}
              {isElite && (
                <div className={`flex items-center justify-between ${currentFederation === 'USA' ? 'bg-blue-950/80 border-yellow-500/60' : 'bg-emerald-950/80 border-yellow-500/60'} border px-3 py-1.5 rounded-xl text-xs`}>
                  <div className="flex items-center gap-1.5 text-yellow-300 font-bold">
                    <Trophy size={14} className="text-yellow-400 shrink-0" />
                    <span>Manager Track Record:</span>
                    <span className="text-white font-mono">
                      {friendlyWins} Win(s) vs Global Contenders
                    </span>
                  </div>
                  <span className={`text-[10px] ${currentFederation === 'USA' ? 'text-blue-300' : 'text-emerald-300'}`}>
                    {friendlyWins >= 1 || squadRating >= (currentFederation === 'USA' ? 76.0 : 81.0)
                      ? '✅ High Credibility: Elite prospect open to signing'
                      : '⚠️ Elite Skeptic: Demands friendly victory to seal deal'}
                  </span>
                </div>
              )}

              {/* Recent Dialogue Transcript */}
              <div className={`border rounded-xl p-3 max-h-32 overflow-y-auto flex flex-col gap-1.5 text-xs md:text-sm ${currentFederation === 'USA' ? 'bg-black/70 border-blue-900/80' : 'bg-black/60 border-emerald-900/80'}`}>
                {dialogueLog.slice(-3).map((item, idx) => (
                  <div key={idx} className="leading-snug">
                    <span
                      className={`font-black mr-2 ${
                        item.role === 'coach'
                          ? currentFederation === 'USA' ? 'text-blue-400' : 'text-emerald-400'
                          : item.role === 'prospect'
                          ? 'text-yellow-400'
                          : 'text-sky-400'
                      }`}>
                      {item.speaker}:
                    </span>
                    <span className="text-white/90">{item.text}</span>
                  </div>
                ))}
              </div>

              {/* PHASE 1 CHOICES: THE PITCH & IDENTITY */}
              {negotiationPhase === 1 && (
                <div className="flex flex-col gap-2">
                  <div className={`text-[11px] font-black uppercase ${currentFederation === 'USA' ? 'text-blue-300' : 'text-yellow-400'} tracking-wider flex items-center justify-between`}>
                    <span>Select Your Strategic Pitch (Choose carefully — no mindless button spam!):</span>
                    {hasClubTeammate && (
                      <span className="text-yellow-300 text-[10px] font-bold bg-amber-950/80 border border-yellow-400/80 px-2 py-0.5 rounded-full flex items-center gap-1 animate-pulse">
                        <Sparkles size={11} className="text-yellow-400" />
                        Teammate Chemistry Active!
                      </span>
                    )}
                  </div>

                  {/* SPECIAL MECHANIC: Club Teammate Leverage */}
                  {hasClubTeammate && (
                    <button
                      onClick={() =>
                        handleSelectNegotiationChoice({
                          category: 'CLUB_TEAMMATE_LEVERAGE',
                          coachSpeech: `Your club teammate ${clubTeammates[0].name} at ${activeProspect.club} is already in our camp and can't stop raving about this project! He told me you two have unbelievable on-pitch chemistry together.`,
                          prospectReaction: `Wait, ${clubTeammates[0].name} said that? He actually told me how electric the camp atmosphere is! Having my club teammate here makes transitioning into the national team feel completely natural. Count me in!`,
                          agentReaction: `Direct peer endorsement from ${clubTeammates[0].name} at ${activeProspect.club} completely dissolves our reservations. Club teammate chemistry is invaluable for player adaptation and trust.`,
                          interestDelta: isElite ? 22 : 26,
                          patienceDelta: 20,
                        })
                      }
                      className="min-h-[48px] p-3 rounded-xl border-2 text-left bg-gradient-to-r from-amber-900/90 via-emerald-950/90 to-amber-950/90 hover:from-amber-800 hover:to-emerald-900 border-yellow-400 shadow-xl shadow-yellow-500/20 transition-all flex flex-col justify-between active:scale-95 animate-pulse">
                      <div>
                        <div className="text-xs font-black text-yellow-300 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <Sparkles size={14} className="text-yellow-400" />
                            ⭐ Club Teammate Leverage: {clubTeammates[0].name} ({activeProspect.club})
                          </span>
                          <span className="text-[10px] text-emerald-300 font-mono font-bold bg-black/60 px-2 py-0.5 rounded border border-emerald-500">
                            +{isElite ? 22 : 26}% INT • +20% PAT (Bypasses Skepticism!)
                          </span>
                        </div>
                        <div className="text-[11px] text-white/95 mt-1 leading-snug font-medium">
                          "Your club teammate {clubTeammates[0].name} is already in our camp and can't stop raving about this project!"
                        </div>
                      </div>
                      <div className="text-[9px] text-yellow-200 font-mono mt-1 flex items-center gap-1">
                        <span>🤝 Shared Locker Room Chemistry ({activeProspect.club}) • Eases Negotiations &amp; Bypasses Skepticism</span>
                      </div>
                    </button>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {/* Choice 1: Specific Tactical Homework */}
                    <button
                      onClick={() =>
                        handleSelectNegotiationChoice({
                          category: 'TACTICAL_FIT',
                          coachSpeech: `I've watched your recent matches at ${activeProspect.club}. ${profile.filmAnalysis} Our 4-3-3 setup is designed specifically for this: ${profile.tacticalPitch}`,
                          prospectReaction: `Coach, that's exactly how I play at ${activeProspect.club}. You actually know my strengths instead of spouting generalities!`,
                          agentReaction: `Airtight tactical preparation. We appreciate a head coach who has clearly done his analytical homework on my client.`,
                          interestDelta: isElite ? 14 : 18,
                          patienceDelta: 10,
                        })
                      }
                      className={`min-h-[48px] p-3 rounded-xl border text-left ${currentFederation === 'USA' ? 'bg-[#0b1b38]/90 hover:bg-[#122e5d] border-blue-500/80 hover:border-blue-300' : 'bg-emerald-950/80 hover:bg-emerald-900 border-emerald-500/80 hover:border-yellow-400'} transition-all flex flex-col justify-between active:scale-95`}>
                      <div>
                        <div className="text-xs font-black text-white flex items-center justify-between">
                          <span>Tactical Homework: {profile.role}</span>
                          <span className="text-[10px] text-emerald-400 font-mono font-bold">
                            +{isElite ? 14 : 18}% INT • +10% PAT
                          </span>
                        </div>
                        <div className="text-[11px] text-emerald-200/90 mt-1 leading-snug">
                          {profile.tacticalPitch}
                        </div>
                      </div>
                      <div className="text-[9px] text-yellow-300 font-mono mt-1">
                        Tailored Position Fit • High Credibility
                      </div>
                    </button>

                    {/* Choice 2: Cultural Heritage */}
                    <button
                      onClick={() =>
                        handleSelectNegotiationChoice({
                          category: 'HERITAGE',
                          coachSpeech: currentFederation === 'USA'
                            ? `Playing for the United States at the Olympic Games represents something bigger than any club. Wearing the Red, White & Blue with Olympic Gold on the line makes you an American icon.`
                            : `In Europe, you play for a club salary. In Nigeria, when you score in green-white-green, 200 million people chant your name forever. You become immortal.`,
                          prospectReaction: currentFederation === 'USA'
                            ? `Standing on the Olympic podium representing the USA is something every American athlete grows up visualizing.`
                            : `Hearing that gives me chills. My family always dreamed of seeing me represent our ancestral homeland.`,
                          agentReaction: currentFederation === 'USA'
                            ? `The American media market and brand sponsorship opportunities surrounding Olympic gold are astronomically high.`
                            : `The commercial endorsements and cultural presence across Africa are unmatched. We respect this profound emotional bond.`,
                          interestDelta: isElite ? 10 : 14,
                          patienceDelta: 5,
                        })
                      }
                      className={`min-h-[48px] p-3 rounded-xl border text-left ${currentFederation === 'USA' ? 'bg-[#0b1b38]/90 hover:bg-[#122e5d] border-blue-500/80 hover:border-blue-300' : 'bg-emerald-950/80 hover:bg-emerald-900 border-emerald-500/80 hover:border-yellow-400'} transition-all flex flex-col justify-between active:scale-95`}>
                      <div>
                        <div className="text-xs font-black text-white flex items-center justify-between">
                          <span>{currentFederation === 'USA' ? 'American Calling & Olympic Pride' : 'Cultural Calling & 200M Fans'}</span>
                          <span className={`text-[10px] ${currentFederation === 'USA' ? 'text-blue-400' : 'text-emerald-400'} font-mono font-bold`}>
                            +{isElite ? 10 : 14}% INT • +5% PAT
                          </span>
                        </div>
                        <div className={`text-[11px] ${currentFederation === 'USA' ? 'text-blue-200/90' : 'text-emerald-200/90'} mt-1 leading-snug`}>
                          {currentFederation === 'USA' ? 'Appeal to American identity, Olympic glory, and generational sporting legacy.' : 'Appeal to heritage, national pride, and becoming a continental hero.'}
                        </div>
                      </div>
                      <div className={`text-[9px] ${currentFederation === 'USA' ? 'text-blue-300' : 'text-emerald-300'} font-mono mt-1`}>
                        National Prestige Resonance
                      </div>
                    </button>

                    {/* Choice 3: Tournament Showcase */}
                    <button
                      onClick={() =>
                        handleSelectNegotiationChoice({
                          category: 'GLOBAL_STAGE',
                          coachSpeech: currentFederation === 'USA'
                            ? `We are assembling a squad to bring home Olympic Gold. You won't be on the fringes—you'll be our headline attacker in the tournament.`
                            : `We are assembling a squad to conquer the 2026 World Cup. With Nigeria, you won't be on the fringes—you'll be our global headline act.`,
                          prospectReaction: `A guaranteed starting platform at the tournament is what every ambitious young player dreams of.`,
                          agentReaction: `A headline international tournament role dramatically enhances global transfer valuation.`,
                          interestDelta: isElite ? 9 : 13,
                          patienceDelta: 0,
                        })
                      }
                      className={`min-h-[48px] p-3 rounded-xl border text-left ${currentFederation === 'USA' ? 'bg-[#0b1b38]/90 hover:bg-[#122e5d] border-blue-500/80 hover:border-blue-300' : 'bg-emerald-950/80 hover:bg-emerald-900 border-emerald-500/80 hover:border-yellow-400'} transition-all flex flex-col justify-between active:scale-95`}>
                      <div>
                        <div className="text-xs font-black text-white flex items-center justify-between">
                          <span>{currentFederation === 'USA' ? 'Olympic Gold Showcase Headline' : '2026 World Cup Talisman Showcase'}</span>
                          <span className={`text-[10px] ${currentFederation === 'USA' ? 'text-blue-400' : 'text-emerald-400'} font-mono font-bold`}>
                            +{isElite ? 9 : 13}% INT • 0% PAT
                          </span>
                        </div>
                        <div className={`text-[11px] ${currentFederation === 'USA' ? 'text-blue-200/90' : 'text-emerald-200/90'} mt-1 leading-snug`}>
                          Offer immediate marquee status on the international tournament stage.
                        </div>
                      </div>
                      <div className="text-[9px] text-amber-300 font-mono mt-1">
                        Global Stature Proposition
                      </div>
                    </button>

                    {/* Choice 4: National Platform & Global Visibility */}
                    <button
                      onClick={() =>
                        handleSelectNegotiationChoice({
                          category: 'GLOBAL_VISIBILITY',
                          coachSpeech:
                            currentFederation === 'USA'
                              ? `The American Olympic project offers unparalleled global visibility and prime-time broadcast reach. Club scouts and technical directors across Europe and MLS monitor every single match, elevating your international profile and transfer value.`
                              : `Playing for the Super Eagles puts you directly in the prime-time international spotlight before hundreds of millions of fans. Elite European clubs closely scout every window, providing an unmatched platform to elevate your club stature.`,
                          prospectReaction: `Having that kind of international showcase and media platform is huge for where I want to take my career.`,
                          agentReaction: `Prime-time international exposure and global broadcast reach directly translate to market valuation and marquee club interest. We appreciate this strategic angle.`,
                          interestDelta: isElite ? 11 : 15,
                          patienceDelta: 5,
                        })
                      }
                      className={`min-h-[48px] p-3 rounded-xl border text-left ${currentFederation === 'USA' ? 'bg-[#0b1b38]/90 hover:bg-[#122e5d] border-blue-500/80 hover:border-blue-300' : 'bg-emerald-950/80 hover:bg-emerald-900 border-emerald-500/80 hover:border-yellow-400'} transition-all flex flex-col justify-between active:scale-95`}>
                      <div>
                        <div className="text-xs font-black text-white flex items-center justify-between">
                          <span>National Platform &amp; Global Visibility</span>
                          <span className={`text-[10px] ${currentFederation === 'USA' ? 'text-blue-400' : 'text-emerald-400'} font-mono font-bold`}>
                            +{isElite ? 11 : 15}% INT • +5% PAT
                          </span>
                        </div>
                        <div className={`text-[11px] ${currentFederation === 'USA' ? 'text-blue-200/90' : 'text-emerald-200/90'} mt-1 leading-snug`}>
                          Guarantee prime-time international broadcast exposure and scout visibility.
                        </div>
                      </div>
                      <div className="text-[9px] text-cyan-300 font-mono mt-1">
                        Commercial &amp; Platform Leverage
                      </div>
                    </button>
                  </div>
                </div>
              )}

              {/* PHASE 2 CHOICES: THE STAKES & DEMANDS */}
              {negotiationPhase === 2 && (
                <div className="flex flex-col gap-2">
                  <div className={`text-[11px] font-black uppercase ${currentFederation === 'USA' ? 'text-blue-300' : 'text-yellow-400'} tracking-wider flex items-center justify-between`}>
                    <span>Address Specific Demands (Round 2 of 3):</span>
                    {hasClubTeammate && (
                      <span className="text-yellow-300 text-[10px] font-bold bg-amber-950/80 border border-yellow-400/80 px-2 py-0.5 rounded-full flex items-center gap-1">
                        <Sparkles size={11} className="text-yellow-400" />
                        Teammate: {clubTeammates[0].name}
                      </span>
                    )}
                  </div>

                  {hasClubTeammate && (
                    <button
                      onClick={() =>
                        handleSelectNegotiationChoice({
                          category: 'CLUB_TEAMMATE_LEVERAGE',
                          coachSpeech: `We are building our core around club chemistry. Having both you and ${clubTeammates[0].name} from ${activeProspect.club} in camp gives us instant tactical synergy.`,
                          prospectReaction: `Playing internationally alongside ${clubTeammates[0].name} would be fantastic. That completely removes my doubts about adapting to the squad.`,
                          agentReaction: `Leveraging existing club partnerships is top-tier management. My client is fully convinced of the project fit.`,
                          interestDelta: isElite ? 20 : 25,
                          patienceDelta: 15,
                        })
                      }
                      className="min-h-[48px] p-3 rounded-xl border-2 text-left bg-gradient-to-r from-amber-950 via-slate-900 to-emerald-950 hover:from-amber-900 hover:to-emerald-900 border-yellow-400 shadow-lg transition-all flex flex-col justify-between active:scale-95">
                      <div>
                        <div className="text-xs font-black text-yellow-300 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <Sparkles size={14} className="text-yellow-400" />
                            ⭐ Club Partner Chemistry: {clubTeammates[0].name} ({activeProspect.club})
                          </span>
                          <span className="text-[10px] text-emerald-300 font-mono font-bold bg-black/60 px-2 py-0.5 rounded border border-emerald-500">
                            +{isElite ? 20 : 25}% INT • +15% PAT
                          </span>
                        </div>
                        <div className="text-[11px] text-white/95 mt-1 leading-snug font-medium">
                          Build immediate national team chemistry around {activeProspect.club} teammates!
                        </div>
                      </div>
                      <div className="text-[9px] text-yellow-200 font-mono mt-1">
                        🤝 Seamless Club Adaptation • High Trust Boost
                      </div>
                    </button>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {/* Choice 1: Honest Squad Hierarchy */}
                    {(() => {
                      const comp = getPositionalCompetition(currentFederation, activeProspect.position);
                      return (
                        <button
                          onClick={() =>
                            handleSelectNegotiationChoice({
                              category: 'HONEST_ROSTER',
                              coachSpeech: comp.speech,
                              prospectReaction: `I respect a manager who tells the truth. I don't want false promises or handouts—I'll earn my starting shirt on the pitch.`,
                              agentReaction: `Honesty is rare in modern football. We respect that you refuse to make cheap false promises.`,
                              interestDelta: isElite ? 12 : 16,
                              patienceDelta: 15,
                            })
                          }
                          className={`min-h-[48px] p-3 rounded-xl border text-left ${currentFederation === 'USA' ? 'bg-[#0b1b38]/90 hover:bg-[#122e5d] border-blue-500/80 hover:border-blue-300' : 'bg-emerald-950/80 hover:bg-emerald-900 border-emerald-500/80 hover:border-yellow-400'} transition-all flex flex-col justify-between active:scale-95`}>
                          <div>
                            <div className="text-xs font-black text-white flex items-center justify-between">
                              <span>Honest Squad Hierarchy &amp; Merit</span>
                              <span className="text-[10px] text-emerald-400 font-mono font-bold">
                                +{isElite ? 12 : 16}% INT • +15% PAT
                              </span>
                            </div>
                            <div className={`text-[11px] ${currentFederation === 'USA' ? 'text-blue-200/90' : 'text-emerald-200/90'} mt-1 leading-snug`}>
                              {comp.summary}
                            </div>
                          </div>
                          <div className="text-[9px] text-yellow-300 font-mono mt-1">
                            High Integrity • Boosts Player Respect
                          </div>
                        </button>
                      );
                    })()}

                    {/* Choice 2: Offer Kit Number */}
                    {isKitConflicted ? (
                      <button
                        onClick={() =>
                          handleSelectNegotiationChoice({
                            category: 'CONFLICT_KIT',
                            coachSpeech: `I will strip National Kit #${activeProspect.preferredJersey} away from ${kitOwner} and hand it directly to you!`,
                            prospectReaction: `Wait... #${activeProspect.preferredJersey} belongs to ${kitOwner}! You would destabilize your own dressing room for me? That sounds chaotic!`,
                            agentReaction: `That creates an instant toxic ego clash, Coach. My client will not enter a locker room under hostile conditions.`,
                            interestDelta: -8,
                            patienceDelta: -25,
                          })
                        }
                        className="min-h-[48px] p-3 rounded-xl border text-left bg-red-950/60 hover:bg-red-900/80 border-red-700/80 hover:border-red-400 transition-all flex flex-col justify-between active:scale-95">
                        <div>
                          <div className="text-xs font-black text-red-200 flex items-center justify-between">
                            <span>⚠️ Strip Kit #{activeProspect.preferredJersey} from {kitOwner}!</span>
                            <span className="text-[10px] text-red-400 font-mono font-bold">
                              -8% INT • -25% PAT ⚠️
                            </span>
                          </div>
                          <div className="text-[11px] text-red-300/80 mt-1 leading-snug">
                            Confiscating #{activeProspect.preferredJersey} from {kitOwner} causes toxic dressing room backlash!
                          </div>
                        </div>
                        <div className="text-[9px] text-red-400 font-mono mt-1">
                          Locker Room Friction Risk
                        </div>
                      </button>
                    ) : (
                      <button
                        onClick={() =>
                          handleSelectNegotiationChoice({
                            category: 'KIT_AWARD',
                            coachSpeech: `We have reserved the prestigious National Kit #${activeProspect.preferredJersey} exclusively for you to lead this generation.`,
                            prospectReaction: `Wearing #${activeProspect.preferredJersey} is a dream! I am ready to carry that historic weight.`,
                            agentReaction: `A clear mark of genuine prestige from the technical staff. We deeply appreciate this gesture.`,
                            interestDelta: isElite ? 15 : 20,
                            patienceDelta: 5,
                          })
                        }
                        className={`min-h-[48px] p-3 rounded-xl border text-left ${currentFederation === 'USA' ? 'bg-[#0b1b38]/90 hover:bg-[#122e5d] border-blue-500/80 hover:border-blue-300' : 'bg-emerald-950/80 hover:bg-emerald-900 border-emerald-500/80 hover:border-yellow-400'} transition-all flex flex-col justify-between active:scale-95`}>
                        <div>
                          <div className="text-xs font-black text-white flex items-center justify-between">
                            <span>Award Prestige Kit #{activeProspect.preferredJersey}</span>
                            <span className={`text-[10px] ${currentFederation === 'USA' ? 'text-blue-400' : 'text-emerald-400'} font-mono font-bold`}>
                              +{isElite ? 15 : 20}% INT • +5% PAT
                            </span>
                          </div>
                          <div className={`text-[11px] ${currentFederation === 'USA' ? 'text-blue-200/90' : 'text-emerald-200/90'} mt-1 leading-snug`}>
                            Kit #{activeProspect.preferredJersey} is vacant and ready to bestow.
                          </div>
                        </div>
                        <div className={`text-[9px] ${currentFederation === 'USA' ? 'text-blue-300' : 'text-yellow-300'} font-mono mt-1`}>
                          Prestige Lever • Unlocks High Appeal
                        </div>
                      </button>
                    )}

                    {/* Choice 3: Guaranteed 26-Man Tournament Role */}
                    <button
                      onClick={() =>
                        handleSelectNegotiationChoice({
                          category: 'ROSTER_GUARANTEE',
                          coachSpeech: `I give you my formal word: you are locked into our 26-man tournament roster as ${activeProspect.preferredSlot}, never placed on the standby cut-list.`,
                          prospectReaction: `Knowing I won't be relegated to standby gives my family and me the peace of mind we need.`,
                          agentReaction: `Guaranteed 26-man tournament registration is non-negotiable for my client. We accept this clause.`,
                          interestDelta: isElite ? 12 : 17,
                          patienceDelta: 0,
                        })
                      }
                      className={`min-h-[48px] p-3 rounded-xl border text-left ${currentFederation === 'USA' ? 'bg-[#0b1b38]/90 hover:bg-[#122e5d] border-blue-500/80 hover:border-blue-300' : 'bg-emerald-950/80 hover:bg-emerald-900 border-emerald-500/80 hover:border-yellow-400'} transition-all flex flex-col justify-between active:scale-95`}>
                      <div>
                        <div className="text-xs font-black text-white flex items-center justify-between">
                          <span>Contractual 26-Man Roster Guarantee</span>
                          <span className={`text-[10px] ${currentFederation === 'USA' ? 'text-blue-400' : 'text-emerald-400'} font-mono font-bold`}>
                            +{isElite ? 12 : 17}% INT • 0% PAT
                          </span>
                        </div>
                        <div className={`text-[11px] ${currentFederation === 'USA' ? 'text-blue-200/90' : 'text-emerald-200/90'} mt-1 leading-snug`}>
                          Guarantee active tournament spot as {activeProspect.preferredSlot}, protecting against standby cuts.
                        </div>
                      </div>
                      <div className={`text-[9px] ${currentFederation === 'USA' ? 'text-blue-300' : 'text-emerald-300'} font-mono mt-1`}>
                        Contractual Certainty
                      </div>
                    </button>

                    {/* Choice 4: VIP Travel & Sports Science Logistics */}
                    <button
                      onClick={() =>
                        handleSelectNegotiationChoice({
                          category: 'LOGISTICS_VIP',
                          coachSpeech: `We provide private executive charter flights, 5-star camp accommodations, and premier recovery physios so your club form never suffers.`,
                          agentReaction: `That completely removes our primary concern about travel fatigue. My client's club will be fully satisfied.`,
                          prospectReaction: `Professional logistics make a massive difference over a grueling season. Thank you, Coach.`,
                          interestDelta: 14,
                          patienceDelta: 10,
                        })
                      }
                      className={`min-h-[48px] p-3 rounded-xl border text-left ${currentFederation === 'USA' ? 'bg-[#0b1b38]/90 hover:bg-[#122e5d] border-blue-500/80 hover:border-blue-300' : 'bg-emerald-950/80 hover:bg-emerald-900 border-emerald-500/80 hover:border-yellow-400'} transition-all flex flex-col justify-between active:scale-95`}>
                      <div>
                        <div className="text-xs font-black text-white flex items-center justify-between">
                          <span>VIP Logistics &amp; Sports Science</span>
                          <span className={`text-[10px] ${currentFederation === 'USA' ? 'text-blue-400' : 'text-emerald-400'} font-mono font-bold`}>
                            +14% INT • +10% PAT
                          </span>
                        </div>
                        <div className={`text-[11px] ${currentFederation === 'USA' ? 'text-blue-200/90' : 'text-emerald-200/90'} mt-1 leading-snug`}>
                          Charter travel, 5-star recovery, and European-standard sports science.
                        </div>
                      </div>
                      <div className="text-[9px] text-blue-300 font-mono mt-1">
                        Agent Conciliation • Removes Fatigue Fears
                      </div>
                    </button>
                  </div>
                </div>
              )}

              {/* PHASE 3 CHOICES: THE CLOSING PROPOSITION */}
              {negotiationPhase === 3 && (
                <div className="flex flex-col gap-2.5">
                  <div className={`text-[11px] font-black uppercase ${currentFederation === 'USA' ? 'text-blue-300' : 'text-yellow-400'} tracking-wider`}>
                    The Closing Proposition (Round 3 of 3 - Final Verdict):
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {/* Closing Choice 1: Push for Formal National Commitment */}
                    <button
                      onClick={() => {
                        if (isSigningReady) {
                          executeContractSigning(activeProspect);
                        } else {
                          // Realistic Resistance!
                          gameAudio.playErrorBuzz();
                          let resistanceMsg = '';
                          if (isElite) {
                            resistanceMsg = currentFederation === 'USA'
                              ? `\"Coach, you've made a passionate pitch, but ${activeProspect.rivalNation} FA is on the phone daily. USA has Olympic ambition, but I need to see what this squad can do against top sides first. Win some matches against big rivals in friendlies, and then we'll sign on the dotted line.\"`
                              : `\"Coach, you've made a passionate pitch, but ${activeProspect.rivalNation} FA is on the phone daily. Nigeria has potential, but I need to see what this squad can do against top sides first. Win some matches against big rivals in friendlies, and then we'll sign on the dotted line.\"`;
                          } else {
                            resistanceMsg = `\"We're close, Coach, but my family and I aren't quite ready to commit today. Let's let the dust settle and revisit after next week.\"`;
                          }

                          setDialogueLog((prev) => [
                            ...prev,
                            {
                              speaker: currentManagerName,
                              role: 'coach',
                              text: `Sign your commitment papers today, ${activeProspect.name}! Represent ${currentFederation === 'USA' ? 'the United States' : 'Nigeria'}.`,
                            },
                            {
                              speaker: activeProspect.name,
                              role: 'prospect',
                              text: resistanceMsg,
                            },
                            {
                              speaker: 'Football Agent',
                              role: 'agent',
                              text: `My client is keeping his options open. Prove your squad's quality in upcoming fixtures, and our door will remain wide open.`,
                            },
                          ]);

                          // Bank interest (+6%), set to STALLED
                          setProspects((prev) =>
                            prev.map((p) =>
                              p.id === activeProspect.id
                                ? {
                                    ...p,
                                    status: 'STALLED',
                                    interest: Math.min(95, prospectInterest + 6),
                                  }
                                : p,
                            ),
                          );

                          setNewsFeed((prev) => [
                            `⚽ ELITE RESISTANCE: ${activeProspect.name} delays decision to watch ${currentFederation === 'USA' ? 'USA' : 'Nigeria'}'s friendly results! Manager must prove team quality on the pitch.`,
                            ...prev.slice(0, 4),
                          ]);

                          setTimeout(() => {
                            setActiveProspect(null);
                          }, 2600);
                        }
                      }}
                      className={`min-h-[48px] p-3 rounded-xl border text-left transition-all flex flex-col justify-between active:scale-95 ${
                        isSigningReady
                          ? currentFederation === 'USA'
                            ? 'bg-gradient-to-r from-blue-600 via-indigo-600 to-red-600 text-white border-blue-300 shadow-xl animate-pulse font-black'
                            : 'bg-gradient-to-r from-yellow-500 via-emerald-500 to-green-400 text-black border-yellow-300 shadow-xl animate-pulse font-black'
                          : currentFederation === 'USA'
                          ? 'bg-[#0b1b38]/90 border-blue-600/70 text-white hover:bg-[#122e5d]'
                          : 'bg-emerald-950/80 border-emerald-600/70 text-white hover:bg-emerald-900'
                      }`}>
                      <div>
                        <div className="text-xs font-black flex items-center justify-between">
                          <span>Push for Formal National Commitment</span>
                          <span className="text-[10px] font-mono font-bold">
                            {isSigningReady ? '✅ READY TO SIGN!' : '⚠️ Resistance Risk'}
                          </span>
                        </div>
                        <div className="text-[11px] opacity-90 mt-1 leading-snug">
                          {isSigningReady
                            ? `All conditions met! Prospect commits permanently to ${currentFederation === 'USA' ? 'the United States' : 'Nigeria'}.`
                            : isElite
                            ? `Elite target (${activeProspect.rivalNation} leverage). Demands friendly win or 78%+ interest to sign.`
                            : `Requires >= 65% interest and >= 25% patience to close deal.`}
                        </div>
                      </div>
                      <div className={`text-[9px] font-mono mt-1 ${currentFederation === 'USA' ? 'text-blue-300' : 'text-yellow-300'}`}>
                        {isSigningReady
                          ? 'Put Pen to Paper'
                          : 'If Unmet: Banks +6% Interest & Defers to Friendlies'}
                      </div>
                    </button>

                    {/* Closing Choice 2: Mutual Strategic Stall */}
                    <button
                      onClick={() => handleStallProspect(activeProspect)}
                      className="min-h-[48px] p-3 rounded-xl border text-left bg-amber-950/80 hover:bg-amber-900 border-amber-600/70 text-white transition-all flex flex-col justify-between active:scale-95">
                      <div>
                        <div className="text-xs font-black text-amber-200 flex items-center justify-between">
                          <span>Mutual Strategic Stall (Watch Next Friendly)</span>
                          <span className="text-[10px] text-amber-300 font-mono font-bold">
                            +5% INT Banked • Advances 1 Wk
                          </span>
                        </div>
                        <div className="text-[11px] text-amber-200/90 mt-1 leading-snug">
                          Pause talks respectfully. Invite player to watch upcoming {currentFederation === 'USA' ? 'Olympic' : 'Super Eagles'} friendly match.
                        </div>
                      </div>
                      <div className="text-[9px] text-amber-300 font-mono mt-1">
                        Buys Time • Preserves Harmony
                      </div>
                    </button>

                    {/* Closing Choice 3: Conditional Camp Call-Up */}
                    {prospectInterest >= 55 ? (
                      <button
                        onClick={() => {
                          gameAudio.playConfirmSelect();
                          executeContractSigning(activeProspect);
                        }}
                        className={`min-h-[48px] p-3 rounded-xl border text-left ${currentFederation === 'USA' ? 'bg-[#0b1b38]/90 hover:bg-[#122e5d] border-blue-500/80' : 'bg-teal-950/80 hover:bg-teal-900 border-teal-500/80'} text-white transition-all flex flex-col justify-between active:scale-95`}>
                        <div>
                          <div className={`text-xs font-black ${currentFederation === 'USA' ? 'text-blue-200' : 'text-teal-200'} flex items-center justify-between`}>
                            <span>Probationary Camp Call-Up (Test-Drive)</span>
                            <span className={`text-[10px] ${currentFederation === 'USA' ? 'text-blue-300' : 'text-teal-300'} font-mono font-bold`}>
                              Unlocked 0/3 Caps • In Squad
                            </span>
                          </div>
                          <div className={`text-[11px] ${currentFederation === 'USA' ? 'text-blue-200/90' : 'text-teal-200/90'} mt-1 leading-snug`}>
                            Join senior camp without immediate FIFA lock. Test-drive the team dynamic.
                          </div>
                        </div>
                        <div className={`text-[9px] ${currentFederation === 'USA' ? 'text-blue-300' : 'text-teal-300'} font-mono mt-1`}>
                          Pragmatic Compromise Pathway
                        </div>
                      </button>
                    ) : null}

                    {/* Closing Choice 4: Step Back Respectfully */}
                    <button
                      onClick={() => {
                        gameAudio.playCrispClick();
                        setProspects((prev) =>
                          prev.map((p) =>
                            p.id === activeProspect.id
                              ? {...p, interest: Math.max(p.interest, prospectInterest)}
                              : p,
                          ),
                        );
                        setActiveProspect(null);
                      }}
                      className="min-h-[48px] p-3 rounded-xl border text-left bg-black/60 hover:bg-black/90 border-slate-700 text-slate-300 hover:text-white transition-all flex flex-col justify-between active:scale-95">
                      <div>
                        <div className="text-xs font-black flex items-center justify-between">
                          <span>Step Back Respectfully (Keep Door Open)</span>
                          <span className="text-[10px] text-emerald-400 font-mono font-bold">
                            100% Patience Preserved
                          </span>
                        </div>
                        <div className="text-[11px] opacity-80 mt-1 leading-snug">
                          Conclude meeting gracefully without pressure. Revisit in future scouting cycles.
                        </div>
                      </div>
                      <div className="text-[9px] text-slate-400 font-mono mt-1">
                        Professional Exit • Zero Relationship Damage
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* TACTICAL ALERT / MATCHDAY RULE BLOCK MODAL (e.g. Goalkeeper on Bench Rule) */}
      {tacticalAlert && (
        <MenuOverlay tone="danger" zIndex={80}>
          <div
            role="dialog"
            data-modal="true"
            aria-modal="true"
            className="w-full max-w-md bg-gradient-to-b from-red-950 via-slate-900 to-black border-2 border-red-500 rounded-3xl p-6 shadow-2xl text-center flex flex-col items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-red-900/40 border-2 border-red-500 flex items-center justify-center text-red-400 shadow-lg">
              <AlertTriangle size={32} />
            </div>
            <h3 className="text-xl md:text-2xl font-black text-white tracking-wide">
              TACTICAL REGULATION BLOCKED
            </h3>
            <p className="text-xs md:text-sm text-red-200 leading-relaxed font-semibold bg-black/60 p-3 rounded-xl border border-red-800/80">
              {tacticalAlert}
            </p>
            <div className="text-[11px] text-slate-300">
              Under international tournament match regulations, your active 9-player matchday bench must contain at least one designated backup Goalkeeper (GK) to guard against mid-game injuries!
            </div>
            <button
              onClick={() => {
                gameAudio.playConfirmSelect();
                setTacticalAlert(null);
                setActiveTab('SQUAD');
                setSquadSubTab('BENCH');
              }}
              autoFocus
              className="w-full min-h-[48px] bg-gradient-to-r from-yellow-400 to-amber-500 hover:from-yellow-300 hover:to-amber-400 text-black font-black text-sm rounded-xl shadow-lg transition-all flex items-center justify-center gap-2">
              <Users size={16} />
              Open Squad &amp; Assign Backup GK to Bench
            </button>
          </div>
        </MenuOverlay>
      )}

      {/* SIGNING CELEBRATION CUTSCENE MODAL */}
      {celebrationProspect && (
        <div
          role="dialog"
          data-modal="true"
          aria-modal="true"
          className="absolute inset-0 z-50 bg-black/95 flex flex-col items-center justify-center p-4">
          <div
            className={`w-full max-w-lg ${
              currentFederation === 'USA'
                ? 'bg-gradient-to-b from-[#091b38] via-[#051124] to-[#020712] border-2 border-blue-400 shadow-[0_0_50px_rgba(37,99,235,0.4)]'
                : 'bg-gradient-to-b from-emerald-950 to-slate-950 border-2 border-yellow-400 shadow-2xl'
            } rounded-3xl p-6 flex flex-col items-center text-center`}>
            {/* Cutscene Image: USA athletic gear vector for USA mode; Nigerian green tracksuit for Nigeria mode */}
            <div
              className={`w-full h-48 md:h-64 rounded-2xl overflow-hidden border-2 ${
                currentFederation === 'USA'
                  ? 'border-blue-400 bg-blue-950 shadow-xl'
                  : 'border-emerald-400 bg-emerald-900 shadow-xl'
              } mb-4 relative`}>
              {currentFederation === 'USA' && assets['celebration_usa'] ? (
                <img
                  src={assets['celebration_usa'].src}
                  alt="Team USA Commitment Celebration"
                  className="w-full h-full object-cover"
                />
              ) : assets['signing_celebration_cutscene'] ? (
                <img
                  src={assets['signing_celebration_cutscene'].src}
                  alt="Signing Dap Celebration"
                  className="w-full h-full object-cover"
                />
              ) : null}
            </div>

            <div
              className={`inline-block ${
                currentFederation === 'USA'
                  ? 'bg-gradient-to-r from-blue-600 via-indigo-600 to-red-600 text-white shadow-md'
                  : 'bg-yellow-400 text-black'
              } text-xs font-black px-4 py-1 rounded-full uppercase tracking-wider mb-2`}>
              National Commitment Confirmed!
            </div>
            <div className="flex items-center justify-center gap-2 flex-wrap mb-1">
              <h2 className="text-2xl md:text-3xl font-black text-white">
                {celebrationProspect.name}
              </h2>
              <DualFlagBadges
                dualNations={celebrationProspect.dualNations}
                size="lg"
                primaryNation={currentFederation}
              />
            </div>
            <div
              className={`text-sm font-black ${
                currentFederation === 'USA' ? 'text-blue-300' : 'text-yellow-300'
              } mb-2`}>
              {currentFederation === 'USA'
                ? 'Officially Commits to Team USA Olympic Squad!'
                : 'Officially Commits to Nigeria!'}
            </div>
            <p
              className={`text-xs md:text-sm ${
                currentFederation === 'USA' ? 'text-blue-200' : 'text-emerald-200'
              } mt-1 max-w-md`}>
              {currentFederation === 'USA'
                ? `The dual-national superstar has signed his commitment papers! Slotted into the Team USA 4-3-3 Starting XI as ${celebrationProspect.preferredSlot} (OVR ${celebrationProspect.ovr}).`
                : `The dual-national superstar has put pen to paper! Slotted into the 4-3-3 Starting XI as ${celebrationProspect.preferredSlot} (OVR ${celebrationProspect.ovr}).`}
            </p>

            <div
              className={`flex items-center gap-3 bg-black/60 border ${
                currentFederation === 'USA' ? 'border-blue-500/60' : 'border-emerald-600/60'
              } rounded-xl px-4 py-2 mt-4`}>
              <Sparkles
                className={currentFederation === 'USA' ? 'text-blue-400' : 'text-yellow-400'}
                size={18}
              />
              <span
                className={`text-sm font-black ${
                  currentFederation === 'USA' ? 'text-blue-200' : 'text-yellow-300'
                }`}>
                Starting XI Rating
              </span>
              <StarRating rating={squadStars} size={12} />
              <span className="text-lg font-black text-white font-mono">
                {Math.round(squadRating)}
              </span>
            </div>

            <button
              onClick={() => {
                gameAudio.playConfirmSelect();
                setCelebrationProspect(null);
                setActiveTab('SQUAD');
              }}
              autoFocus
              className={`mt-6 min-h-[48px] px-8 py-3 ${
                currentFederation === 'USA'
                  ? 'bg-gradient-to-r from-blue-600 via-indigo-600 to-red-600 hover:from-blue-500 hover:to-red-500 text-white shadow-[0_0_25px_rgba(59,130,246,0.6)]'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-lg'
              } active:scale-95 font-black text-base rounded-full transition-all flex items-center gap-2`}>
              <CheckCircle size={18} />
              {currentFederation === 'USA' ? 'Inspect Team USA 4-3-3 Pitch' : 'Inspect Tactical 4-3-3 Pitch'}
            </button>
          </div>
        </div>
      )}

      {/* CINEMATIC SPLASH SCREEN (new design) */}
      {gameState.status === 'START' && !isNationSelectOpen && !isStartMenuOpen && !isManagerSetupOpen && (
        <div
          role="button"
          tabIndex={0}
          data-testid="start-game-btn"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            handleSplashAdvance();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              handleSplashAdvance();
            }
          }}
          className="fixed inset-0 z-50 cursor-pointer select-none overflow-hidden bg-[#02050c] text-white"
        >
          <style>{`
            .es-splash-stage { width: 100vw; height: 100vh; position: relative; overflow: hidden; background: #060b17; }
            .es-splash-ui { --u: min(calc(100vw / 1920), calc(100vh / 1080)); position: absolute; inset: 0; }
            .es-splash-layer { position: absolute; inset: 0; }
            .es-splash-photo { position:absolute; inset:0; width:100%; height:100%; background: url("./splash_photo.jpg") center 58% / cover no-repeat; filter: saturate(.3) contrast(1.15) brightness(.5); transform: scale(1.03); }
            .es-splash-tint { background: linear-gradient(100deg, rgba(92,10,30,.94) 0%, rgba(62,8,26,.88) 40%, rgba(12,26,66,.82) 62%, rgba(5,12,36,.94) 100%); }
            .es-splash-shard { clip-path: polygon(0 0, 59% 0, 43.5% 100%, 0 100%); background: linear-gradient(135deg, rgba(170,34,58,.5) 0%, rgba(86,12,32,.18) 70%); }
            .es-splash-edge { clip-path: polygon(59% 0, 59.5% 0, 44% 100%, 43.5% 100%); background: linear-gradient(180deg, rgba(255,255,255,.28), rgba(255,255,255,.04)); }
            .es-splash-glow { background: radial-gradient(ellipse 34% 52% at 24% 34%, rgba(255,110,110,.28), transparent 70%), radial-gradient(ellipse 30% 40% at 78% 40%, rgba(40,90,220,.22), transparent 70%); }
            .es-splash-grain { opacity: .09; mix-blend-mode: overlay; background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>"); }
            .es-splash-vignette { background: radial-gradient(ellipse 80% 80% at 50% 45%, transparent 50%, rgba(0,0,0,.6) 100%); }
            .es-splash-coach { position: absolute; left: min(calc(var(--u) * -90), -2vw); bottom: 0; height: min(calc(var(--u) * 900), 92vh); width: auto; filter: drop-shadow(calc(var(--u) * 10) 0 calc(var(--u) * 30) rgba(0,0,0,.55)); animation: esSplashSlide .9s cubic-bezier(.2,.8,.25,1) both; pointer-events: none; }
            .es-splash-coachfade { position: absolute; left: 0; width: 56%; bottom: 0; height: calc(var(--u) * 150); background: linear-gradient(180deg, transparent, rgba(44,6,20,.75)); pointer-events: none; }
            .es-splash-copy { position: absolute; left: min(calc(var(--u) * 1120), 54vw); top: 0; bottom: 0; right: max(calc(var(--u) * 60), 3vw); overflow: visible; }
            .es-splash-lockup { position: absolute; top: min(calc(var(--u) * 150), 10vh); left: 0; display: flex; flex-direction: column; align-items: center; gap: calc(var(--u) * 30); max-width: 100%; }
            .es-splash-logo { display: block; width: min(calc(var(--u) * 260), 16vw); height: auto; filter: drop-shadow(0 calc(var(--u) * 10) calc(var(--u) * 24) rgba(0,0,0,.5)); animation: esSplashRise .8s .15s cubic-bezier(.2,.8,.25,1) both; }
            .es-splash-title { display: flex; align-items: center; gap: min(calc(var(--u) * 20), 1.1vw); font-family: "Barlow Condensed", "Arial Narrow", Impact, sans-serif; font-weight: 800; text-transform: uppercase; white-space: nowrap; animation: esSplashRise .8s .3s cubic-bezier(.2,.8,.25,1) both; margin: 0; flex: 0 0 auto; overflow: visible; }
            .es-splash-words { font-size: min(calc(var(--u) * 150), 7.8vw); line-height: .86; letter-spacing: .005em; text-shadow: 0 calc(var(--u) * 6) calc(var(--u) * 24) rgba(0,0,0,.45); flex: 0 0 auto; }
            .es-splash-num { font-size: min(calc(var(--u) * 268), 14vw); line-height: .88; letter-spacing: -.01em; background: linear-gradient(180deg, #f1d089 0%, #cf9b4c 55%, #a8742f 100%); -webkit-background-clip: text; background-clip: text; color: transparent; filter: drop-shadow(0 calc(var(--u) * 6) calc(var(--u) * 18) rgba(0,0,0,.45)); padding: 0.06em 0.12em 0.06em 0; display: inline-block; flex: 0 0 auto; overflow: visible; }
            .es-splash-press { position: absolute; top: min(calc(var(--u) * 800), 74vh); left: calc(var(--u) * 6); display: flex; align-items: center; gap: calc(var(--u) * 16); background: none; border: 0; color: #fff; font: 600 min(calc(var(--u) * 30), 2vw) "Barlow", sans-serif; letter-spacing: .14em; cursor: pointer; padding: calc(var(--u) * 8) 0; animation: esSplashBlink 1.8s ease-in-out infinite 1.4s; }
            .es-splash-press i { font-style: normal; width: min(calc(var(--u) * 46), 3vw); aspect-ratio: 1; border-radius: 50%; border: calc(var(--u) * 3) solid #fff; display: grid; place-items: center; font-size: min(calc(var(--u) * 26), 1.7vw); font-weight: 600; letter-spacing: 0; flex: 0 0 auto; }
            .es-splash-press:focus-visible { outline: calc(var(--u) * 3) solid #f1d089; outline-offset: calc(var(--u) * 8); }
            .es-splash-legal { position: absolute; left: 0; bottom: calc(var(--u) * 56); width: min(calc(var(--u) * 620), 38vw); font-size: min(calc(var(--u) * 16), 1.1vw); line-height: 1.45; color: rgba(255,255,255,.55); font-family: "Barlow", sans-serif; }
            .es-splash-legal p:first-child { font-size: min(calc(var(--u) * 22), 1.4vw); color: rgba(255,255,255,.8); margin-bottom: calc(var(--u) * 8); }
            .es-splash-mark { position: absolute; right: 0; bottom: calc(var(--u) * 48); font: 800 min(calc(var(--u) * 64), 4vw) "Barlow Condensed", "Arial Narrow", Impact, sans-serif; color: #e0b160; line-height: 1; }
            @keyframes esSplashSlide { from { opacity: 0; transform: translateX(calc(var(--u) * -60)); } to { opacity: 1; transform: none; } }
            @keyframes esSplashRise { from { opacity: 0; transform: translateY(calc(var(--u) * 24)); } to { opacity: 1; transform: none; } }
            @keyframes esSplashBlink { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }
            @media (prefers-reduced-motion: reduce) { .es-splash-coach, .es-splash-logo, .es-splash-title, .es-splash-press { animation: none; } }
          `}</style>
          <div className="w-full h-full grid place-items-center overflow-hidden bg-[#02050c]">
            <div className="es-splash-stage">
              <div className="es-splash-ui">
                <div className="es-splash-layer es-splash-photo"></div>
                <div className="es-splash-layer es-splash-tint"></div>
                <div className="es-splash-layer es-splash-shard"></div>
                <div className="es-splash-layer es-splash-edge"></div>
                <div className="es-splash-layer es-splash-glow"></div>
                <div className="es-splash-layer es-splash-grain"></div>
                <div className="es-splash-layer es-splash-vignette"></div>

                <img className="es-splash-coach" alt="" src="./splash_coach_new.png" />
                <div className="es-splash-coachfade"></div>

                <div className="es-splash-copy">
                  <div className="es-splash-lockup">
                    <img className="es-splash-logo" alt="Eagle Scout" src="./splash_logo.png" />
                    <h1 className="es-splash-title" aria-label="Eagle Scout 27">
                      <span className="es-splash-words">Eagle<br />Scout</span>
                      <span className="es-splash-num">27</span>
                    </h1>
                  </div>

                  <button
                    className="es-splash-press"
                    type="button"
                    aria-label="Press A to begin"
                    onClick={(e) => { e.stopPropagation(); handleSplashAdvance(); }}
                  >
                    <i>A</i>
                    <span>Press A to Begin</span>
                  </button>

                  <div className="es-splash-legal">
                    <p>&copy; 2026 Eagle Scout Interactive</p>
                    <p>All autosaves, morale swings, and sudden agent phone calls are part of the career mode experience.</p>
                  </div>

                  <div className="es-splash-mark">27</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

{/* START / CAREER MENU (inspired by reference layout) */}
      {gameState.status === 'START' && isStartMenuOpen && !isManagerSetupOpen && (
        <div
          className="fixed inset-0 z-50 overflow-hidden text-white select-none"
          style={{fontFamily: '"Rajdhani", "Arial Narrow", Impact, sans-serif'}}>
          <div
            className="absolute inset-0"
            style={{
              backgroundImage: 'url("./seatimg.jpg")',
              backgroundSize: 'cover',
              backgroundPosition: 'center 42%',
              filter: 'saturate(0.45) brightness(0.42) contrast(1.08)',
              transform: 'scale(1.02)',
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, rgba(25,0,4,0.28) 0%, rgba(45,0,7,0.48) 35%, rgba(35,0,5,0.72) 100%)',
              mixBlendMode: 'multiply',
            }}
          />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_22%_45%,rgba(120,20,28,0.10)_0%,rgba(10,0,2,0.45)_72%)]" />

          <button
            onClick={() => { gameAudio.playCrispClick(); setIsGameMenuOpen(true); }}
            className="absolute top-4 right-4 z-20 flex min-h-[44px] items-center justify-center gap-2 border border-white/20 bg-black/20 px-3 py-2 text-xs font-bold tracking-[0.08em] text-white/90 shadow transition-all hover:bg-white/10 active:scale-95"
            style={{fontFamily: 'inherit'}}
            aria-label="Settings">
            <MenuIcon size={16} />
            <span>Settings</span>
          </button>

          <div className="relative z-10 h-full w-full flex items-center justify-center p-4 md:p-8">
            <div className="w-full max-w-[1180px]">
              <div className="grid grid-cols-1 md:grid-cols-[minmax(260px,0.95fr)_minmax(320px,1.15fr)] border border-[#d5aeb2]/70 shadow-[0_20px_60px_rgba(0,0,0,0.45)] bg-[#3f0a12]/28 backdrop-blur-[1px]">
                {/* Left menu */}
                <div className="border-b md:border-b-0 md:border-r border-[#d5aeb2]/70 bg-[linear-gradient(180deg,rgba(88,12,20,0.18)_0%,rgba(45,5,9,0.12)_100%)] min-h-[420px] md:min-h-[560px] flex flex-col">
                  <div className="px-6 md:px-8 pt-6 md:pt-8 pb-4">
                    <div className="text-[clamp(2rem,4.2vw,4.1rem)] leading-[0.92] font-bold tracking-[0.01em] text-white/95 uppercase">
                      <div>Eagle Scout 27</div>
                      <div className="text-yellow-400">Career</div>
                    </div>
                  </div>

                  <div className="mt-2 border-t border-[#d5aeb2]/45">
                    {(() => {
                      const resumeSave: CampaignSave | null = saveIndexState.lastPlayed
                        ? [...saveIndexState.manual, ...Object.values(saveIndexState.autosaves)].find(
                            (save) => save?.meta.slotId === saveIndexState.lastPlayed,
                          ) || null
                        : null;
                      const hasContinue = Boolean(resumeSave) || Boolean(campaignsRef.current[currentFederation]?.isInitialized);
                      const items: Array<{
                        key: 'CONTINUE' | 'NEW';
                        label: string;
                        disabled?: boolean;
                        onClick: () => void;
                      }> = [
                        {
                          key: 'CONTINUE',
                          label: 'Continue Career',
                          disabled: !hasContinue,
                          onClick: () => {
                            if (!hasContinue) return;
                            setIsStartMenuOpen(false);
                            if (resumeSave) {
                              loadFromSlot(resumeSave.meta.slotId);
                            } else if (saveIndexState.autosaves[currentFederation]) {
                              loadFromSlot(autosaveSlotFor(currentFederation));
                            } else {
                              switchCampaign(currentFederation);
                            }
                          },
                        },
                        {
                          key: 'NEW',
                          label: 'New Career',
                          onClick: () => {
                            gameAudio.playConfirmSelect();
                            setIsStartMenuOpen(false);
                            setIsNationSelectOpen(true);
                          },
                        },
                      ];

                      return items.map((item) => {
                        const selected = startMenuSelection === item.key;
                        return (
                          <button
                            key={item.key}
                            data-testid={item.key === 'CONTINUE' ? 'career-continue-btn' : 'career-new-btn'}
                            disabled={item.disabled}
                            onMouseEnter={() => {
                              if (!item.disabled) setStartMenuSelection(item.key);
                            }}
                            onFocus={() => {
                              if (!item.disabled) setStartMenuSelection(item.key);
                            }}
                            onClick={item.onClick}
                            className={`w-full text-left px-6 md:px-8 py-4 md:py-5 border-b border-[#d5aeb2]/45 transition-colors ${
                              selected
                                ? 'bg-yellow-400 text-[#2a0b10]'
                                : item.disabled
                                  ? 'text-white/35 bg-transparent'
                                  : 'text-white/92 hover:bg-white/5'
                            }`}>
                            <span className="text-[clamp(1.5rem,2.6vw,2.35rem)] leading-none font-medium tracking-[0.01em]">
                              {item.label}
                            </span>
                            {item.key === 'CONTINUE' && !hasContinue && (
                              <span className="block mt-1 text-[11px] md:text-xs font-sans tracking-[0.03em] uppercase text-white/35">
                                No saved career yet
                              </span>
                            )}
                          </button>
                        );
                      });
                    })()}
                  </div>

                  <div className="mt-auto px-6 md:px-8 py-4 text-[10px] md:text-xs text-white/55 font-sans tracking-[0.04em]">
                    Select a nation after choosing New Career.
                  </div>
                </div>

                {/* Right preview panel */}
                <div className="relative min-h-[300px] md:min-h-[560px] bg-[linear-gradient(180deg,rgba(120,16,24,0.18)_0%,rgba(44,4,8,0.28)_100%)] overflow-hidden">
                  <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_70%_35%,rgba(255,120,120,0.12)_0%,rgba(0,0,0,0.0)_45%,rgba(0,0,0,0.18)_100%)]" />
                  <div className="absolute inset-x-0 top-0 h-20 bg-[linear-gradient(180deg,rgba(45,0,6,0.25)_0%,rgba(45,0,6,0.0)_100%)]" />
                  <div className="relative h-full flex flex-col items-center justify-center px-6 py-10 text-center">
                    <div className="mb-5 flex items-end justify-center gap-4 opacity-95">
                      <CountryFlagImage country="Nigeria" className="w-20 h-12 md:w-24 md:h-14 border border-white/35 shadow-lg" />
                      <div className="text-white/45 text-2xl font-sans font-light pb-2">/</div>
                      <CountryFlagImage country="USA" className="w-20 h-12 md:w-24 md:h-14 border border-white/35 shadow-lg" />
                    </div>
                    <div className="text-[clamp(2rem,4.8vw,4rem)] leading-[0.9] font-bold uppercase text-white/95 drop-shadow-[0_4px_16px_rgba(0,0,0,0.35)]">
                      International
                      <br />
                      Career
                    </div>
                    <div className="mt-4 max-w-md text-[12px] md:text-sm font-sans text-white/72 leading-relaxed tracking-[0.01em]">
                      {startMenuSelection === 'CONTINUE' && (saveIndexState.lastPlayed || campaignsRef.current[currentFederation]?.isInitialized)
                        ? `Continue your ${saveIndexState.slots[saveIndexState.lastPlayed as SlotId]?.federation === 'USA' || (!saveIndexState.lastPlayed && currentFederation === 'USA') ? 'USA Olympic' : 'Nigeria'} campaign where you left off.`
                        : 'Start a new save and choose Nigeria or USA on the next screen.'}
                    </div>
                    {(() => {
                      const resumeSave: CampaignSave | null = saveIndexState.lastPlayed
                        ? [...saveIndexState.manual, ...Object.values(saveIndexState.autosaves)].find(
                            (save) => save?.meta.slotId === saveIndexState.lastPlayed,
                          ) || null
                        : null;
                      if (!resumeSave) return null;
                      const meta = resumeSave.meta;
                      return (
                        <div
                          data-testid="resume-save-card"
                          className="mt-6 w-full max-w-md rounded-xl border border-yellow-400/50 bg-black/45 px-4 py-3 text-left font-sans shadow-lg">
                          <div className="flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-[0.14em] text-yellow-300">
                            <span>Last Played Career</span>
                            <span>{formatSavedTime(meta.savedAt)}</span>
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-base font-bold text-white">
                            <CountryFlagImage country={meta.federation === 'USA' ? 'USA' : 'Nigeria'} className="w-7 h-[18px]" />
                            <span className="truncate">{meta.managerName || (meta.federation === 'USA' ? 'USA Manager' : 'Nigeria Manager')}</span>
                            <span className="ml-auto text-xs font-mono text-yellow-300">{meta.squadRating.toFixed(1)} OVR</span>
                          </div>
                          <div className="mt-1 text-[11px] text-white/65 flex flex-wrap gap-x-3 gap-y-0.5">
                            <span>Week {meta.currentWeek}</span>
                            <span>{meta.currentDate}</span>
                            <span>Record {meta.friendlyWins}-{meta.friendlyMatchesPlayed - meta.friendlyWins}</span>
                            <span>Harmony {meta.harmony}%</span>
                          </div>
                          <button
                            data-testid="resume-save-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              setIsStartMenuOpen(false);
                              loadFromSlot(meta.slotId);
                            }}
                            className="mt-3 w-full min-h-[38px] rounded-lg bg-yellow-400 text-[#2a0b10] text-xs font-black uppercase tracking-[0.1em] hover:bg-yellow-300 transition-colors">
                            Resume Save
                          </button>
                        </div>
                      );
                    })()}
                    <div className="mt-8 flex items-center gap-4 text-white/55">
                      <div className="h-px w-16 bg-white/25" />
                      <div className="text-[11px] font-sans uppercase tracking-[0.24em]">Eagle Scout 27</div>
                      <div className="h-px w-16 bg-white/25" />
                    </div>
                  </div>
                  <img
                    src="./splash_coach.png"
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute right-[-2%] bottom-0 h-[88%] w-auto object-contain object-bottom opacity-[0.16] grayscale contrast-125"
                  />
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-4 px-1 text-[10px] md:text-xs font-sans text-white/60 tracking-[0.04em]">
                <div>2026 Joshua Reports Inc.</div>
                <button
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsStartMenuOpen(false);
                  }}
                  className="px-3 py-2 border border-white/20 bg-black/20 hover:bg-white/10 text-white/80 uppercase tracking-[0.12em]">
                  Back
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MANAGER SETUP (after choosing nation on New Career) */}
      {isManagerSetupOpen && pendingFederation && (
        <div
          role="dialog"
          data-modal="true"
          aria-modal="true"
          className="fixed inset-0 z-50 overflow-y-auto bg-[#120003] text-white p-4 sm:p-6 md:p-10 select-none">
          {/* Stadium background + red overlay (same visual language as splash) */}
          <div className="absolute inset-0 pointer-events-none">
            <img
              src="./seatimg.jpg"
              alt=""
              aria-hidden="true"
              className="absolute inset-0 h-full w-full object-cover object-[center_42%] saturate-[0.9] brightness-[0.56] contrast-[1.08]"
            />
            <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(58,5,10,0.24)_0%,rgba(92,10,18,0.42)_18%,rgba(138,16,28,0.62)_42%,rgba(168,18,34,0.76)_68%,rgba(186,18,36,0.84)_100%)]" />
            <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(32,2,5,0.18)_0%,rgba(32,2,5,0.10)_30%,rgba(18,1,3,0.34)_72%,rgba(10,0,2,0.62)_100%)]" />
            <div className="absolute inset-0 opacity-[0.12] mix-blend-soft-light bg-[repeating-linear-gradient(135deg,rgba(255,235,235,0.14)_0px,rgba(255,235,235,0.14)_2px,rgba(0,0,0,0)_2px,rgba(0,0,0,0)_12px)]" />
            <div className="absolute inset-0 opacity-[0.08] mix-blend-overlay bg-[radial-gradient(circle_at_20%_30%,rgba(255,255,255,0.35)_0,rgba(255,255,255,0)_18%),radial-gradient(circle_at_70%_25%,rgba(255,255,255,0.18)_0,rgba(255,255,255,0)_16%),radial-gradient(circle_at_55%_70%,rgba(0,0,0,0.25)_0,rgba(0,0,0,0)_35%)]" />
          </div>
          <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_18%_18%,rgba(255,120,120,0.12)_0%,rgba(0,0,0,0)_42%)]" />
          <div className="relative z-10 max-w-6xl mx-auto min-h-full flex flex-col">
            <div className="flex items-start justify-between gap-4 mb-6 md:mb-8">
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/20 border border-white/20 text-yellow-300 text-[11px] font-mono font-bold tracking-[0.22em] uppercase mb-3 shadow-sm">
                  <Trophy size={13} className="text-yellow-400" />
                  <span>National Team Career</span>
                </div>
                <div className="text-[11px] sm:text-xs font-black tracking-[0.32em] text-white/65 uppercase mb-2">Step 2 of 2</div>
                <h2 className="text-4xl sm:text-5xl md:text-6xl font-black uppercase tracking-[0.03em] text-white drop-shadow-xl" style={{fontFamily: '"Rajdhani", "Arial Narrow", Impact, sans-serif'}}>
                  Manager Details
                </h2>
                <p className="mt-3 text-sm sm:text-base text-[#f0d7d9] font-medium tracking-wide max-w-2xl">
                  Choose your manager portrait and name. This is how you’ll be known in the office and in every message.
                </p>
              </div>
              <button
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsManagerSetupOpen(false);
                  setPendingFederation(null);
                  setIsNationSelectOpen(true);
                }}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-slate-200 border border-white/10">
                Back
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)] gap-6 md:gap-8 items-start">
              {/* Portrait selection */}
              <div className="rounded-2xl border border-[#d5aeb2]/35 bg-black/20 p-4 md:p-6">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-yellow-300/90">Select Portrait</div>
                    <div className="text-sm text-white/60 mt-1">All portraits are available for both nations.</div>
                  </div>
                  <CountryFlagImage country={pendingFederation === 'USA' ? 'USA' : 'Nigeria'} className="w-10 h-6 rounded-sm border border-white/20" />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3 md:gap-4">
                  {MANAGER_PORTRAIT_OPTIONS.map((option) => {
                    const selected = managerProfiles[pendingFederation].avatarKey === option.key;
                    const portraitSrc = assets[option.key]?.src;
                    return (
                      <button
                        key={option.key}
                        onClick={() => {
                          gameAudio.playCrispClick();
                          setManagerProfiles((prev) => ({
                            ...prev,
                            [pendingFederation]: {...prev[pendingFederation], avatarKey: option.key},
                          }));
                        }}
                        className={`group relative rounded-xl border overflow-hidden text-left transition-all ${
                          selected
                            ? 'border-yellow-400 ring-2 ring-yellow-400/40 shadow-[0_0_0_1px_rgba(250,204,21,0.25)]'
                            : 'border-white/15 hover:border-white/40 bg-black/20'
                        }`}>
                        <div className="aspect-[3/4] bg-[linear-gradient(180deg,rgba(90,16,24,0.45)_0%,rgba(15,3,5,0.9)_100%)]">
                          {portraitSrc ? (
                            <img src={portraitSrc} alt={option.label} className="w-full h-full object-cover object-top" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-white/40 text-xs">No image</div>
                          )}
                        </div>
                        <div className={`px-2.5 py-2 text-[11px] font-bold uppercase tracking-[0.08em] ${selected ? 'bg-yellow-400 text-[#2a0b10]' : 'bg-black/35 text-white/75 group-hover:text-white'}`}>
                          {selected ? 'Selected' : option.label}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Name + preview */}
              <div className="rounded-2xl border border-[#d5aeb2]/35 bg-black/20 p-4 md:p-6">
                <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-yellow-300/90">Manager Name</div>
                <p className="text-sm text-white/60 mt-1 mb-3">First and last name both work — e.g. Coach Okafor. Or enter your surname and add a title.</p>
                <div className="flex flex-wrap items-center gap-1.5 mb-3">
                  <span className="text-[10px] font-mono uppercase tracking-[0.15em] text-white/45 mr-1">Quick title:</span>
                  {(['Coach', 'Mr.'] as const).map((title) => (
                    <button
                      key={title}
                      type="button"
                      onClick={() => {
                        gameAudio.playCrispClick();
                        setManagerProfiles((prev) => {
                          const current = prev[pendingFederation].name.trim().replace(/^(Coach|Mr\.)\s*/i, '').trim();
                          return {
                            ...prev,
                            [pendingFederation]: {
                              ...prev[pendingFederation],
                              name: `${title} ${current}`.trim().slice(0, 28),
                            },
                          };
                        });
                      }}
                      className="min-h-[28px] px-2.5 py-0.5 rounded-lg text-[11px] font-bold border border-white/20 bg-black/35 text-yellow-200 hover:bg-yellow-400/20 hover:border-yellow-300/60 transition-all">
                      {title}
                    </button>
                  ))}
                </div>
                <label className="block">
                  <span className="sr-only">Manager name</span>
                  <input
                    data-testid="manager-name-input"
                    value={managerProfiles[pendingFederation].name}
                    onChange={(e) => {
                      const value = e.target.value.slice(0, 28);
                      setManagerProfiles((prev) => ({
                        ...prev,
                        [pendingFederation]: {...prev[pendingFederation], name: value},
                      }));
                    }}
                    placeholder={pendingFederation === 'USA' ? 'e.g. Coach Taylor' : 'e.g. Coach Okafor'}
                    maxLength={28}
                    className="w-full min-h-[52px] px-4 py-3 rounded-xl bg-black/35 border border-white/20 text-white placeholder:text-white/30 outline-none focus:border-yellow-400 focus:ring-2 focus:ring-yellow-400/20"
                  />
                </label>
                <div className="mt-2 text-[11px] text-white/40 font-mono">{managerProfiles[pendingFederation].name.length}/28</div>

                <div className="mt-6 rounded-xl border border-white/10 bg-[linear-gradient(180deg,rgba(90,16,24,0.20)_0%,rgba(0,0,0,0.20)_100%)] p-4">
                  <div className="text-[11px] font-mono uppercase tracking-[0.18em] text-white/50 mb-3">Preview</div>
                  <div className="flex items-center gap-4">
                    <div className="w-20 h-28 rounded-xl overflow-hidden border border-yellow-400/60 bg-black/30 shrink-0">
                      {assets[managerProfiles[pendingFederation].avatarKey]?.src ? (
                        <img
                          src={assets[managerProfiles[pendingFederation].avatarKey]!.src}
                          alt="Selected manager portrait"
                          className="w-full h-full object-cover object-top"
                        />
                      ) : null}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs text-[#f2a6b5] font-bold uppercase tracking-[0.14em]">Head Coach</div>
                      <div className="mt-1 text-2xl font-black text-white leading-tight break-words" style={{fontFamily: '"Rajdhani", "Arial Narrow", Impact, sans-serif'}}>
                        {managerProfiles[pendingFederation].name.trim() || (pendingFederation === 'USA' ? 'USA Manager' : 'Nigeria Manager')}
                      </div>
                      <div className="mt-2 text-xs text-white/55">
                        {pendingFederation === 'USA' ? 'United States Olympic U-23 Team' : 'Nigeria Super Eagles'}
                      </div>
                    </div>
                  </div>
                </div>

                <button
                  data-testid="manager-confirm-btn"
                  onClick={confirmManagerSetup}
                  className={`mt-6 w-full min-h-[54px] px-5 py-3 rounded-xl font-black text-base uppercase tracking-[0.04em] transition-all active:scale-[0.99] ${
                    pendingFederation === 'USA'
                      ? 'bg-gradient-to-r from-blue-600 via-indigo-600 to-red-600 hover:from-blue-500 hover:to-red-500 text-white border border-blue-300 shadow-[0_0_25px_rgba(59,130,246,0.35)]'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-black border border-emerald-300 shadow-[0_0_25px_rgba(16,185,129,0.25)]'
                  }`}>
                  Confirm & Start Career
                </button>
                <p className="mt-3 text-[11px] text-white/45 leading-relaxed">
                  You can use any portrait for either nation. Your selected name will be used in office messages and emails.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* NATIONAL TEAM SELECTION (single-team render, arrow switch) */}
            {isNationSelectOpen && (() => {
        const selectedTeam = NATION_SELECT_TEAMS[((nationSelectIndex % NATION_SELECT_TEAMS.length) + NATION_SELECT_TEAMS.length) % NATION_SELECT_TEAMS.length];
        const isNigeria = selectedTeam.key === 'NIGERIA';
        const accentText = isNigeria ? 'text-emerald-300' : 'text-blue-300';
        const topLine = isNigeria ? 'from-emerald-500 via-yellow-400 to-emerald-500' : 'from-blue-500 via-yellow-400 to-red-500';
        const buttonClass = isNigeria
          ? 'bg-emerald-700 hover:bg-emerald-600 border-emerald-300/60'
          : 'bg-blue-700 hover:bg-blue-600 border-blue-300/60';
        const panelGlow = isNigeria
          ? 'bg-[radial-gradient(circle_at_50%_16%,rgba(0,135,81,0.16)_0%,transparent_55%)]'
          : 'bg-[radial-gradient(circle_at_50%_16%,rgba(37,99,235,0.14)_0%,transparent_55%)]';
        return (
        <div
          role="dialog"
          data-modal="true"
          aria-modal="true"
          className="fixed inset-0 z-50 overflow-y-auto bg-[#120003] text-white p-4 sm:p-6 md:p-8 select-none">
          {/* Stadium background + red overlay (same treatment) */}
          <div className="absolute inset-0 pointer-events-none">
            <img
              src="./seatimg.jpg"
              alt=""
              aria-hidden="true"
              className="absolute inset-0 h-full w-full object-cover object-[center_42%] saturate-[0.9] brightness-[0.56] contrast-[1.08]"
            />
            <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(58,5,10,0.24)_0%,rgba(92,10,18,0.42)_18%,rgba(138,16,28,0.62)_42%,rgba(168,18,34,0.76)_68%,rgba(186,18,36,0.84)_100%)]" />
            <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(32,2,5,0.18)_0%,rgba(32,2,5,0.10)_30%,rgba(18,1,3,0.34)_72%,rgba(10,0,2,0.62)_100%)]" />
            <div className="absolute inset-0 opacity-[0.12] mix-blend-soft-light bg-[repeating-linear-gradient(135deg,rgba(255,235,235,0.14)_0px,rgba(255,235,235,0.14)_2px,rgba(0,0,0,0)_2px,rgba(0,0,0,0)_12px)]" />
            <div className="absolute inset-0 opacity-[0.08] mix-blend-overlay bg-[radial-gradient(circle_at_20%_30%,rgba(255,255,255,0.35)_0,rgba(255,255,255,0)_18%),radial-gradient(circle_at_70%_25%,rgba(255,255,255,0.18)_0,rgba(255,255,255,0)_16%),radial-gradient(circle_at_55%_70%,rgba(0,0,0,0.25)_0,rgba(0,0,0,0)_35%)]" />
          </div>
          <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_25%_40%,rgba(0,135,81,0.10)_0%,transparent_45%),radial-gradient(ellipse_at_75%_45%,rgba(37,99,235,0.08)_0%,transparent_45%)]" />

          <div className="relative z-10 min-h-full w-full max-w-[680px] mx-auto flex flex-col items-center justify-center py-4 sm:py-6">
            {/* Category panel */}
            <div className="w-full border border-white/20 bg-[linear-gradient(180deg,rgba(116,29,54,0.96),rgba(82,18,39,0.96))] shadow-[0_10px_28px_rgba(0,0,0,0.35)]">
              <div className="px-4 py-3 sm:py-3.5 text-center">
                <div className="text-[18px] sm:text-[24px] leading-none font-black tracking-[0.24em] text-white uppercase" style={{fontFamily: '"Rajdhani", "Arial Narrow", Impact, sans-serif'}}>
                  National Teams
                </div>
              </div>
            </div>

            {/* Team panel */}
            <div className="relative w-full overflow-hidden border-x border-b border-white/20 bg-[linear-gradient(160deg,rgba(30,34,36,0.97),rgba(14,17,19,0.97))] shadow-[0_18px_50px_rgba(0,0,0,0.42)]">
              <div className="absolute inset-0 pointer-events-none opacity-[0.10]" style={{backgroundImage:'linear-gradient(60deg, transparent 48%, rgba(255,255,255,0.55) 49%, rgba(255,255,255,0.55) 50%, transparent 51%), linear-gradient(-60deg, transparent 48%, rgba(255,255,255,0.55) 49%, rgba(255,255,255,0.55) 50%, transparent 51%)', backgroundSize:'34px 30px'}} />
              <div className={`absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r ${topLine}`} />
              <div className={`absolute inset-0 pointer-events-none ${panelGlow}`} />

              <div className="relative z-10 px-4 sm:px-8 py-5 sm:py-6">
                <div className="text-center">
                  <div className="text-[34px] sm:text-[46px] leading-none font-black tracking-[0.04em] text-white uppercase drop-shadow-[0_2px_8px_rgba(0,0,0,0.55)]" style={{fontFamily: '"Rajdhani", "Arial Narrow", Impact, sans-serif'}}>
                    {selectedTeam.name}
                  </div>
                  <div className={`mt-2 text-[10px] sm:text-[11px] font-black tracking-[0.24em] uppercase ${accentText}`}>
                    {selectedTeam.kicker}
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-[56px_1fr_56px] sm:grid-cols-[72px_1fr_72px] items-center gap-2">
                  <button
                    aria-label="Previous national team"
                    onClick={() => {
                      gameAudio.playCrispClick();
                      renderNationSelect(nationSelectIndex - 1);
                    }}
                    className="group justify-self-center h-12 w-12 flex items-center justify-center hover:bg-white/[0.06] transition-colors rounded-sm">
                    <span className="block w-0 h-0 border-y-[14px] border-y-transparent border-r-[17px] border-r-[#f0e9eb] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] group-hover:brightness-125" />
                  </button>

                  <div className="flex justify-center">
                    <div className="p-1.5 sm:p-2 border border-white/15 bg-black/15 shadow-[0_10px_24px_rgba(0,0,0,0.35)]">
                      <CountryFlagImage
                        country={isNigeria ? 'Nigeria' : 'USA'}
                        className="w-[168px] sm:w-[220px] h-[104px] sm:h-[136px] object-cover rounded-[2px] border-[3px] border-white/88 shadow-[0_4px_12px_rgba(0,0,0,0.48)]"
                      />
                    </div>
                  </div>

                  <button
                    aria-label="Next national team"
                    onClick={() => {
                      gameAudio.playCrispClick();
                      renderNationSelect(nationSelectIndex + 1);
                    }}
                    className="group justify-self-center h-12 w-12 flex items-center justify-center hover:bg-white/[0.06] transition-colors rounded-sm">
                    <span className="block w-0 h-0 border-y-[14px] border-y-transparent border-l-[17px] border-l-[#f0e9eb] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] group-hover:brightness-125" />
                  </button>
                </div>

                <div className="mt-2 flex items-center justify-center gap-1.5 text-[28px] sm:text-[32px] leading-none drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]" aria-label={`${selectedTeam.stars} out of five stars`}>
                  {[0,1,2,3,4].map((i) => {
                    const fill = Math.max(0, Math.min(1, selectedTeam.stars - i));
                    const pct = `${fill * 100}%`;
                    return (
                      <span key={i} className="relative inline-block">
                        <span className="text-[#53636a]">★</span>
                        {fill > 0 && (
                          <span className="absolute inset-0 overflow-hidden text-yellow-400" style={{width: pct}}>★</span>
                        )}
                      </span>
                    );
                  })}
                </div>

                <div className="mt-4 mx-auto w-full max-w-[340px] grid grid-cols-3 border border-white/15 bg-black/10">
                  <div className="text-center border-r border-white/15">
                    <div className="bg-[#7a1f33]/92 px-2 py-1.5 text-[11px] sm:text-xs font-black tracking-[0.14em] text-white">ATT</div>
                    <div className="px-2 py-2.5 text-[24px] sm:text-[28px] leading-none font-bold text-white/95 bg-white/[0.06]">{selectedTeam.attack}</div>
                  </div>
                  <div className="text-center border-r border-white/15">
                    <div className="bg-[#7a1f33]/92 px-2 py-1.5 text-[11px] sm:text-xs font-black tracking-[0.14em] text-white">MID</div>
                    <div className="px-2 py-2.5 text-[24px] sm:text-[28px] leading-none font-bold text-white/95 bg-white/[0.06]">{selectedTeam.midfield}</div>
                  </div>
                  <div className="text-center">
                    <div className="bg-[#7a1f33]/92 px-2 py-1.5 text-[11px] sm:text-xs font-black tracking-[0.14em] text-white">DEF</div>
                    <div className="px-2 py-2.5 text-[24px] sm:text-[28px] leading-none font-bold text-white/95 bg-white/[0.06]">{selectedTeam.defense}</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Competition panel */}
            <div className={`w-full border-x border-b border-white/18 shadow-[0_10px_28px_rgba(0,0,0,0.30)] ${selectedTeam.competitionDisabled ? 'bg-[rgba(38,41,42,0.88)] border-white/10' : 'bg-[rgba(25,29,31,0.95)]'}`}>
              <div className="min-h-[126px] px-4 sm:px-6 py-4 flex items-center justify-between gap-4 sm:gap-6">
                <div className={`min-w-0 flex-1 text-center ${selectedTeam.competitionDisabled ? 'opacity-65' : ''}`}>
                  <div className="text-[11px] sm:text-[12px] font-black tracking-[0.22em] text-[#d7d9da] uppercase">Competition</div>
                  <div className="mt-2 text-[20px] sm:text-[28px] font-black tracking-[0.04em] text-white uppercase leading-tight" style={{fontFamily: '"Rajdhani", "Arial Narrow", Impact, sans-serif'}}>
                    {selectedTeam.competition}
                  </div>
                  <div className="mt-1.5 text-[10px] sm:text-[11px] tracking-[0.16em] text-[#b0b7b8] uppercase">{selectedTeam.note}</div>
                </div>
                <div className="shrink-0 w-[132px] sm:w-[180px] flex items-center justify-center">
                  <img
                    src={selectedTeam.logo}
                    alt={selectedTeam.logoAlt}
                    className={`max-h-[86px] sm:max-h-[96px] w-auto object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)] ${selectedTeam.competitionDisabled ? 'opacity-75 grayscale-[0.15]' : ''}`}
                    draggable={false}
                  />
                </div>
              </div>
            </div>

            {/* Action / hint */}
            <div className="w-full mt-4 flex flex-col items-center gap-3">
              <button
                data-testid="nation-select-cta"
                onClick={() => openManagerSetup(selectedTeam.key)}
                autoFocus
                className={`w-full sm:w-auto min-w-[280px] min-h-[54px] py-3.5 px-8 rounded-none ${buttonClass} text-white font-black text-base sm:text-lg tracking-[0.08em] uppercase border shadow-[0_8px_20px_rgba(0,0,0,0.28)] flex items-center justify-center gap-3 transition-all active:scale-[0.99]`}>
                <span>{selectedTeam.cta}</span>
                <CountryFlagImage country={isNigeria ? 'Nigeria' : 'USA'} className="w-5 h-3.5 rounded-[2px] border border-white/30" />
              </button>
              <div className="text-[10px] sm:text-[11px] font-mono tracking-[0.08em] text-white/70 text-center">
                Left/Right or arrows: switch nation · Enter/A: select · B/Esc: back
              </div>
              {gameState.status === 'PLAYING' && (
                <button
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsNationSelectOpen(false);
                  }}
                  className="px-5 py-2 rounded-xl bg-black/20 hover:bg-white/10 text-xs font-bold text-slate-200 hover:text-white transition-all flex items-center gap-1.5 border border-white/10">
                  <X size={14} /> Return to Current Campaign
                </button>
              )}
            </div>
          </div>
        </div>
        );
      })()}

      {/* GAME MENU OVERLAY */}
      {isGameMenuOpen && (
        <MenuOverlay tone="neutral" zIndex={60}>
          <div
            role="dialog"
            data-modal="true"
            aria-modal="true"
            className="w-full max-w-md flex flex-col items-center bg-emerald-950 border-2 border-emerald-500 rounded-2xl p-6 m-4 shadow-2xl text-center">
            <h2 className="text-2xl md:text-3xl font-black text-yellow-400 mb-6 tracking-wide">
              GAME MENU
            </h2>

            <div className="w-full flex flex-col gap-3">
              {/* Resume */}
              <button
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsGameMenuOpen(false);
                }}
                autoFocus
                className="w-full min-h-[48px] bg-white text-black font-bold text-base rounded-xl hover:bg-yellow-400 transition-all flex items-center justify-center gap-2">
                <Play size={18} /> Resume
              </button>

              <button
                onClick={() => {
                  gameAudio.playCrispClick();
                  toggleFullscreen();
                }}
                data-testid="fullscreen-toggle-btn"
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                className="menu-fullscreen-toggle w-full min-h-[48px] rounded-xl border px-3 text-sm font-bold transition-all flex items-center justify-center gap-2">
                {isFullscreen ? (
                  <svg viewBox="0 0 24 24" className="w-4 h-4 fill-none stroke-current stroke-2" aria-hidden="true">
                    <path d="M4 14h6v6m10-10h-6V4m0 6 7-7M4 20l7-7" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" className="w-4 h-4 fill-none stroke-current stroke-2" aria-hidden="true">
                    <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                  </svg>
                )}
                {isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              </button>

              {/* Audio Controls */}
              <div className="grid grid-cols-2 gap-2 my-1">
                <button
                  onClick={() => {
                    const newMuted = gameAudio.toggleMute();
                    setIsSfxMuted(newMuted);
                  }}
                  className={`min-h-[48px] py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 border transition-all ${
                    isSfxMuted
                      ? 'bg-red-950 text-red-300 border-red-800'
                      : 'bg-emerald-900 text-emerald-200 border-emerald-700'
                  }`}>
                  {isSfxMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                  SFX: {isSfxMuted ? 'Off' : 'On'}
                </button>
                <button
                  onClick={() => {
                    setIsMusicMuted((prev) => !prev);
                  }}
                  className={`min-h-[48px] py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 border transition-all ${
                    isMusicMuted
                      ? 'bg-red-950 text-red-300 border-red-800'
                      : 'bg-emerald-900 text-emerald-200 border-emerald-700'
                  }`}>
                  {isMusicMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                  Music: {isMusicMuted ? 'Off' : 'On'}
                </button>
              </div>
              <button
                onClick={() => {
                  gameAudio.playCrispClick();
                  setMusicSkipRequest((request) => request + 1);
                }}
                className="w-full min-h-[48px] py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 border border-emerald-700 bg-emerald-900 text-emerald-200 hover:bg-emerald-800 transition-all">
                <SkipForward size={16} /> Skip Song
              </button>

              {/* Save / Load Career */}
              <button
                data-testid="save-load-btn"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsGameMenuOpen(false);
                  setIsSaveMenuOpen(true);
                }}
                className="w-full min-h-[48px] bg-emerald-900/80 hover:bg-emerald-800 text-white font-bold text-sm rounded-xl border border-emerald-700/80 transition-all flex items-center justify-center gap-2">
                <FileText size={18} /> Save / Load Career
              </button>

              {/* How To Play */}
              <button
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsHowToPlayOpen(true);
                }}
                className="w-full min-h-[48px] bg-emerald-900/80 hover:bg-emerald-800 text-white font-bold text-sm rounded-xl border border-emerald-700/80 transition-all flex items-center justify-center gap-2">
                <HelpCircle size={18} /> Quick Guide
              </button>

              {/* Restart Campaign */}
              <button
                onClick={openNationSelect}
                className="w-full min-h-[48px] bg-emerald-900/80 hover:bg-emerald-800 text-white font-bold text-sm rounded-xl border border-emerald-700/80 transition-all flex items-center justify-center gap-2">
                <RotateCw size={18} /> Restart Campaign
              </button>

              {/* Quit to Start */}
              <button
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsGameMenuOpen(false);
                  setGameState((prev) => ({...prev, status: 'START'}));
                }}
                className="w-full min-h-[48px] bg-red-950 hover:bg-red-900 text-red-200 font-bold text-sm rounded-xl border border-red-800 transition-all flex items-center justify-center gap-2">
                <X size={18} /> Quit to Title
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* SAVE / LOAD CAREER MODAL */}
      {isSaveMenuOpen && (
        <MenuOverlay tone="neutral" zIndex={65}>
          <div
            role="dialog"
            data-modal="true"
            aria-modal="true"
            data-testid="save-load-modal"
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto flex flex-col bg-emerald-950 border-2 border-emerald-500 rounded-2xl p-5 m-4 shadow-2xl text-left">
            <div className="flex items-center justify-between border-b border-emerald-700/70 pb-3 mb-4">
              <div>
                <h2 className="text-xl md:text-2xl font-black text-yellow-400 tracking-wide">
                  Save / Load Career
                </h2>
                <p className="text-[11px] text-emerald-200/70 mt-0.5">
                  Autosaves run automatically for Nigeria and USA. Manual slots let you keep separate storylines.
                </p>
              </div>
              <button
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsSaveMenuOpen(false);
                }}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-emerald-300 hover:text-white">
                <X size={20} />
              </button>
            </div>

            <div className="text-[10px] font-black uppercase tracking-[0.14em] text-emerald-300/80 mb-2">
              Autosaves (one per federation)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-5">
              {(['NIGERIA', 'USA'] as FederationCode[]).map((fed) => {
                const slotId = autosaveSlotFor(fed);
                const meta = saveIndexState.slots[slotId];
                return (
                  <div
                    key={slotId}
                    className={`rounded-xl border p-3 ${meta ? 'border-emerald-600/70 bg-black/30' : 'border-white/10 bg-black/20'}`}>
                    <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-white">
                      <CountryFlagImage country={fed === 'USA' ? 'USA' : 'Nigeria'} className="w-6 h-4" />
                      <span>{fed === 'USA' ? 'USA' : 'Nigeria'} Autosave</span>
                    </div>
                    <div className="mt-1 text-[11px] text-emerald-200/75">
                      {meta
                        ? `${meta.managerName || 'Manager'} · Week ${meta.currentWeek} · ${meta.currentDate} · ${meta.squadRating.toFixed(1)} OVR`
                        : 'No autosave yet'}
                    </div>
                    {meta && (
                      <div className="text-[10px] text-white/45 mt-0.5">Saved {formatSavedTime(meta.savedAt)}</div>
                    )}
                    <button
                      data-testid={`load-${slotId}`}
                      disabled={!meta}
                      onClick={() => loadFromSlot(slotId)}
                      className="mt-2 w-full min-h-[34px] rounded-lg text-[11px] font-black uppercase tracking-wider bg-emerald-800/80 hover:bg-emerald-700 disabled:opacity-35 disabled:cursor-not-allowed text-white">
                      Load Autosave
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="text-[10px] font-black uppercase tracking-[0.14em] text-emerald-300/80 mb-2">
              Manual Slots
            </div>
            <div className="flex flex-col gap-2">
              {MANUAL_SLOT_IDS.map((slotId) => {
                const meta = saveIndexState.slots[slotId];
                return (
                  <div
                    key={slotId}
                    data-testid={`slot-${slotId}`}
                    className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center gap-2 ${meta ? 'border-yellow-500/50 bg-black/30' : 'border-white/10 bg-black/20'}`}>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-black uppercase tracking-wider text-yellow-300">
                        {slotId.replace('_', ' ')}
                      </div>
                      <div className="text-[11px] text-emerald-100/80 truncate">
                        {meta
                          ? `${meta.federation === 'USA' ? '🇺🇸 USA' : '🇳🇬 Nigeria'} · ${meta.managerName || 'Manager'} · Week ${meta.currentWeek} · ${meta.currentDate} · ${meta.squadRating.toFixed(1)} OVR · ${meta.friendlyWins}-${meta.friendlyMatchesPlayed - meta.friendlyWins}`
                          : 'Empty slot'}
                      </div>
                      {meta && (
                        <div className="text-[10px] text-white/45">Saved {formatSavedTime(meta.savedAt)}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        data-testid={`save-${slotId}`}
                        onClick={() => saveToManualSlot(slotId)}
                        className="min-h-[34px] px-3 rounded-lg text-[11px] font-black uppercase tracking-wider bg-yellow-400 text-[#260a0e] hover:bg-yellow-300">
                        Save
                      </button>
                      <button
                        data-testid={`load-${slotId}`}
                        disabled={!meta}
                        onClick={() => loadFromSlot(slotId)}
                        className="min-h-[34px] px-3 rounded-lg text-[11px] font-black uppercase tracking-wider bg-emerald-800/80 hover:bg-emerald-700 disabled:opacity-35 disabled:cursor-not-allowed text-white">
                        Load
                      </button>
                      <button
                        disabled={!meta}
                        onClick={() => {
                          deleteSave(slotId);
                          refreshSaveIndex();
                          showSaveToast(`Deleted ${slotId.replace('_', ' ')}`);
                        }}
                        aria-label={`Delete ${slotId.replace('_', ' ')}`}
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[11px] font-black bg-red-950 hover:bg-red-900 border border-red-800 text-red-200 disabled:opacity-35 disabled:cursor-not-allowed">
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </MenuOverlay>
      )}

      {saveToast && (
        <div
          data-testid="save-toast"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[80] rounded-full border border-yellow-400/60 bg-black/90 px-5 py-2 text-xs font-black uppercase tracking-wider text-yellow-300 shadow-xl pointer-events-none">
          {saveToast}
        </div>
      )}

      {/* HOW TO PLAY MODAL */}
      {isHowToPlayOpen && (
        <MenuOverlay tone="neutral" zIndex={70}>
          <div
            role="dialog"
            data-modal="true"
            aria-modal="true"
            className="w-full max-w-lg bg-slate-900 border-2 border-emerald-400 rounded-3xl p-6 shadow-2xl text-left flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-slate-700 pb-3">
              <div className="flex items-center gap-2">
                <HelpCircle className="text-yellow-400" size={22} />
                <h3 className="text-xl font-black text-white">Quick Guide</h3>
              </div>
              <button
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsHowToPlayOpen(false);
                }}
                className="min-h-[48px] min-w-[48px] flex items-center justify-center text-slate-400 hover:text-white">
                <X size={20} />
              </button>
            </div>

            <div
              className="space-y-3 text-xs md:text-sm text-slate-200 leading-relaxed overflow-y-auto max-h-[60vh] pr-2 overscroll-contain"
              style={{ overscrollBehavior: 'contain' }}>
              <p>
                Use the Calendar in Central to advance one day at a time. The seven-day strip previews upcoming fixtures, and the calendar stops on match days.
              </p>
              <p>
                Contact prospects through Scouting before July. Read their messages in Inbox and choose a prepared reply; responses arrive after the next calendar day.
              </p>
              <p>
                Open emails that need a reply before advancing the date or starting a match. On match days, open Matches to review the lineup and play the scheduled opponent.
              </p>
              <p>
                Review Federation Expectation in Central for campaign-specific objectives, roster rules, and management guidance.
              </p>
            </div>

            <button
              onClick={() => {
                gameAudio.playCrispClick();
                setIsHowToPlayOpen(false);
              }}
              autoFocus
              className="w-full min-h-[48px] bg-emerald-500 hover:bg-emerald-400 text-black font-black text-base rounded-xl transition-all">
              Got It
            </button>
          </div>
        </MenuOverlay>
      )}

      {/* GAME OVER SCREEN */}
      {gameState.status === 'GAME_OVER' && (
        <Overlay
          title="CAMPAIGN EXHAUSTED"
          description={`Final Starting XI Rating: ${squadRating.toFixed(
            1,
          )} / ${targetRating.toFixed(1)} Target.`}
          actionLabel="TRY AGAIN"
          onAction={openNationSelect}
          icon={<RotateCw size={24} />}
          tone="danger"
        />
      )}

      {/* VICTORY SCREEN */}
      {gameState.status === 'VICTORY' && (
        <Overlay
          title={currentFederation === 'USA' ? 'USA OLYMPIC GOLD ASSEMBLED!' : 'NIGERIAN DYNASTY ASSEMBLED!'}
          description={
            currentFederation === 'USA'
              ? `Olympic Gold Target ${targetRating.toFixed(1)} Squad OVR Achieved! Team USA claims Olympic Gold in soccer!`
              : `Target ${targetRating.toFixed(1)} Squad OVR Achieved! Nigeria is crowned world #1 football powerhouse!`
          }
          actionLabel={currentFederation === 'USA' ? 'START NEW OLYMPIC RUN' : 'START NEW DYNASTY'}
          onAction={openNationSelect}
          icon={<Trophy size={24} />}
          tone="victory"
        />
      )}

      {/* GAMEPAD CONNECTION TOAST NOTIFICATION */}
      {showGamepadToast && (
        <div
          role="status"
          className="fixed top-14 left-1/2 -translate-x-1/2 z-50 bg-gradient-to-r from-emerald-950 via-slate-900 to-black border-2 border-emerald-400 text-white px-4 py-2.5 rounded-2xl shadow-2xl flex items-center gap-3 animate-bounce backdrop-blur-md">
          <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-400 flex items-center justify-center text-yellow-400 shrink-0">
            <Gamepad size={18} />
          </div>
          <div>
            <div className="text-xs font-black text-white flex items-center gap-1.5">
              <span>🎮 GameSir / Xbox Controller Connected</span>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            </div>
            <div className="text-[10px] text-emerald-300 font-mono truncate max-w-xs">
              {gamepadName}
            </div>
          </div>
        </div>
      )}

      {/* GAMEPAD ON-SCREEN QUICK PROMPT HINTS HUD */}
      {isGamepadConnected && (
        <aside
          aria-label="Controller Prompts"
          className="fixed bottom-2.5 left-1/2 -translate-x-1/2 z-40 bg-black/90 border border-emerald-500/80 px-4 py-1.5 rounded-full shadow-2xl backdrop-blur-md flex items-center gap-3 text-[11px] font-bold text-white select-none pointer-events-none">
          <div className="flex items-center gap-1.5 text-emerald-400 font-extrabold pr-1.5 border-r border-emerald-800">
            <Gamepad size={14} className="text-yellow-400" />
            <span className="hidden sm:inline">GameSir/Xbox</span>
          </div>
          <div className="flex items-center gap-1">
            <span className="w-4 h-4 rounded-full bg-emerald-500 text-black flex items-center justify-center text-[10px] font-black shadow">A</span>
            <span className="text-[10px] font-mono text-emerald-300">/ R3</span>
            <span className="hidden xs:inline">Select</span>
          </div>
          <div className="flex items-center gap-1">
            <span className="w-4 h-4 rounded-full bg-red-500 text-white flex items-center justify-center text-[10px] font-black shadow">B</span>
            <span className="hidden xs:inline">Back</span>
          </div>
          <div className="flex items-center gap-1">
            <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600 text-yellow-300 font-mono text-[9px] font-black">START</span>
            <span>Full</span>
          </div>
          <div className="flex items-center gap-1">
            <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600 text-yellow-300 font-mono text-[9px] font-black">LB/RB</span>
            <span className="hidden xs:inline">Tabs</span>
          </div>
          <div className="hidden sm:flex items-center gap-1">
            <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600 text-emerald-300 font-mono text-[9px] font-black">D-Pad / LS</span>
            <span>Navigate</span>
          </div>
        </aside>
      )}
    </div>
  );
}
