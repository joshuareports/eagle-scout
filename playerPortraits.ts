/**
 * Verified EA FC / FIFACM player IDs for real player portrait headshots
 * and traditional FIFA / EA FC card tier theming (Gold >= 75, Silver 65-74, Bronze < 65).
 */

export const PLAYER_FIFACM_IDS: Record<string, number> = {
  'Ademola Lookman': 230899,
  'Adri Mehmeti': 77455,
  'Aidan Morris': 255145,
  'Akor Adams': 266256,
  'Alex Iwobi': 213655,
  'Alexander Staff': 82822,
  'Alhassan Yusuf': 244895,
  'Anrie Chase': 70752,
  'Antonee Robinson': 229348,
  'Benjamin Cremaschi': 272687,
  'Benjamin Fredrick': 70781,
  'Brandon Nozawa': 255039,
  'Bright Orban': 273564,
  'Bright Osayi-Samuel': 227884,
  'Bruno Onyemaechi': 271461,
  'Caleb Wiley': 266605,
  'Callum Olusesi': 75770,
  'Calvin Bassey': 241436,
  'Carney Chukwuemeka': 259356,
  'Cavan Sullivan': 73865,
  'Chidozie Awaziem': 232693,
  'Chris Brady': 260982,
  'Chris Richards': 250954,
  'Christian McFarlane': 264744,
  'Christian Pulisic': 227796,
  'Cole Campbell': 73057,
  'Cooper Sanchez': 79846,
  'David Otorbi': 279868,
  'Destiny Udogie': 259583,
  'Diego Kochen': 277908,
  'Diego Luna': 270517,
  'Emmanuel Fernandez': 263304,
  'Ervin Torres': 79847,
  'Ethan Nwaneri': 271807,
  'Fikayo Tomori': 232756,
  'Folarin Balogun': 247463,
  'Francis Onyeka': 70037,
  'Francis Uzoho': 239120,
  'Frank Onyeka': 239529,
  'Frankie Westfield': 77483,
  'George Ilenikhena': 273546,
  'Gianluca Busio': 242332,
  'Harbor Miller': 77486,
  'Honest Ahanor': 74483,
  'Jack McGlynn': 260479,
  'Jalen Blesa': 71232,
  'Jeff Ekhator': 74485,
  'Joe Aribo': 231044,
  'John Tolkin': 251834,
  'Johnny Cardoso': 259516,
  'Josh Wynder': 79687,
  'Julian Hall': 278174,
  'Justin Ellis': 79892,
  'Jykese Fields': 82451,
  'Kelechi Iheanacho': 225719,
  'Lesley Ugochukwu': 257084,
  'Liam West': 79165,
  'Luca Bombino': 75236,
  'Luca Koleosho': 266041,
  'Maduka Okoye': 257288,
  'Matai Akinmboni': 271756,
  'Mathis Albert': 80873,
  'Matt Turner': 233267,
  'Michael Kayode': 277869,
  'Montrell Culbreath': 81844,
  'Moses Simon': 216820,
  'Nathan Tella': 237328,
  'Nnamdi Collins': 256500,
  'Noah Atubolu': 262659,
  'Ola Aina': 224656,
  'Paxten Aaronson': 260523,
  'Peyton Miller': 73673,
  'Prosper Peter': 78295,
  'Raphael Onyedika': 262880,
  'Ricardo Pepi': 251223,
  'Rokas Pukstas': 272346,
  'Samu Aghehowa': 277581,
  'Samuel Adeniran': 263702,
  'Samuel Chukwueze': 246172,
  'Semi Ajayi': 207952,
  'Sergiño Dest': 251804,
  'Stuart Hawkins': 278151,
  'Terem Moffi': 255000,
  'Tim Iroegbunam': 266609,
  'Tosin Adarabioyo': 222104,
  'Tyler Adams': 232999,
  'Tyrique George': 71998,
  'Umar Abubakar': 80154,
  'Umar Sadiq': 231627,
  'Victor Osimhen': 232293,
  'Weston McKennie': 238744,
  'Wilfred Ndidi': 226790,
  'Wisdom Mike': 77126,
  'Zadok Yohanna': 80314,
  'Zaidu Sanusi': 251528,
  'Zavier Gozo': 278875,
};

/**
 * Secondary portrait source (hs-data) for players missing a verified FIFACM ID.
 * These are used as fallbacks when the primary source is unavailable.
 */
export const PLAYER_FALLBACK_PHOTO_URLS: Record<string, string> = {
  'Landon Emenalo': 'https://s.hs-data.com/gfx/person/cropped/250x250/947684.png?fallback=male',
  'Wesley Okoduwa': 'https://s.hs-data.com/gfx/person/cropped/250x250/951883.png?fallback=male',
};

export function getPlayerPhotoUrl(name: string): string | null {
  const id = PLAYER_FIFACM_IDS[name];
  return id ? `https://cdn.fifacm.com/content/media/imgs/fc27/players/p${id}.png?v=32` : null;
}

/**
 * Ordered photo sources for a player: primary (FIFACM) then any known fallback.
 * This lets the UI retry with the next source when an image fails to load.
 */
export function getPlayerPhotoUrls(name: string): string[] {
  const urls: string[] = [];
  const primary = getPlayerPhotoUrl(name);
  if (primary) urls.push(primary);
  const fallback = PLAYER_FALLBACK_PHOTO_URLS[name];
  if (fallback && !urls.includes(fallback)) urls.push(fallback);
  return urls;
}

export type CardTier = 'gold' | 'silver' | 'bronze';

export function getCardTier(ovr: number): CardTier {
  if (ovr >= 75) return 'gold';
  if (ovr >= 65) return 'silver';
  return 'bronze';
}

export interface CardTheme {
  tier: CardTier;
  tierLabel: string;
  background: string;
  borderColor: string;
  inkColor: string;
  mutedInkColor: string;
  dividerColor: string;
  circleBg: string;
  circleBorder: string;
  badgeBg: string;
  badgeText: string;
}

export function getCardTheme(ovr: number): CardTheme {
  const tier = getCardTier(ovr);
  if (tier === 'gold') {
    return {
      tier: 'gold',
      tierLabel: 'GOLD',
      background:
        'linear-gradient(155deg, #f9e69b 0%, #e4c465 44%, #c79a35 100%)',
      borderColor: 'rgba(253, 236, 166, 0.95)',
      inkColor: '#251a04',
      mutedInkColor: '#694e14',
      dividerColor: 'rgba(58, 42, 7, 0.22)',
      circleBg: 'radial-gradient(circle at 50% 42%, rgba(255,248,220,0.45) 0%, rgba(120,86,12,0.16) 100%)',
      circleBorder: 'rgba(84, 60, 10, 0.28)',
      badgeBg: 'rgba(37, 26, 4, 0.14)',
      badgeText: '#251a04',
    };
  }
  if (tier === 'silver') {
    return {
      tier: 'silver',
      tierLabel: 'SILVER',
      background:
        'linear-gradient(155deg, #f3f6fa 0%, #cdd6e3 46%, #94a3b8 100%)',
      borderColor: 'rgba(241, 245, 249, 0.95)',
      inkColor: '#0f172a',
      mutedInkColor: '#475569',
      dividerColor: 'rgba(15, 23, 42, 0.20)',
      circleBg: 'radial-gradient(circle at 50% 42%, rgba(255,255,255,0.55) 0%, rgba(51,65,85,0.18) 100%)',
      circleBorder: 'rgba(51, 65, 85, 0.28)',
      badgeBg: 'rgba(15, 23, 42, 0.12)',
      badgeText: '#0f172a',
    };
  }
  return {
    tier: 'bronze',
    tierLabel: 'BRONZE',
    background:
      'linear-gradient(155deg, #ebb88f 0%, #bf7f50 46%, #8e532b 100%)',
    borderColor: 'rgba(242, 198, 162, 0.9)',
    inkColor: '#221005',
    mutedInkColor: '#5c2f13',
    dividerColor: 'rgba(34, 16, 5, 0.22)',
    circleBg: 'radial-gradient(circle at 50% 42%, rgba(255,232,214,0.42) 0%, rgba(68,31,10,0.20) 100%)',
    circleBorder: 'rgba(68, 31, 10, 0.30)',
    badgeBg: 'rgba(34, 16, 5, 0.14)',
    badgeText: '#221005',
  };
}
