// Per-player skin and hair colours used by the 3D training models, the
// fallback card avatars, and the session roster.
//
// Confirmation sources (in priority order):
//   1. The player's own portrait used by their card (FIFACM/EA FC headshot or
//      the local avatar_*.png portrait committed under assets/images).
//   2. For players without a portrait, conservative natural hair/skin values
//      rather than guessing a light/bleached colour.
// Colours are tuned for the pitch lighting so deep brown, brown, light brown,
// tan, and fair skin read clearly and no player gets mismatched hair.

const SKIN = {
  deep: '#4a2c1c',
  dark: '#5a3722',
  brown: '#6b4226',
  warmBrown: '#7a4c2c',
  medium: '#8f5c38',
  lightBrown: '#a8734d',
  caramel: '#b98059',
  tan: '#c89066',
  light: '#d9a47f',
  fair: '#e3b391',
  pale: '#ecc2a5',
} as const;

const HAIR = {
  black: '#181414',
  softBlack: '#201917',
  darkBrown: '#2f2018',
  brown: '#4a3020',
  chestnut: '#5a3824',
  lightBrown: '#6f4a2e',
  dirtyBlonde: '#8c6a3f',
  darkBlonde: '#a17d4a',
  blonde: '#b99658',
} as const;

type Appearance = readonly [skinTone: string, hairColor: string];

// Real-squad and recruit-pool appearances keyed by the exact player names used
// by the Nigeria and USA career squads.
const PLAYER_APPEARANCE: Record<string, Appearance> = {
  // ---- Nigeria senior squad ----
  'Stanley Nwabali': [SKIN.dark, HAIR.black],
  'Zaidu Sanusi': [SKIN.dark, HAIR.black],
  'Calvin Bassey': [SKIN.dark, HAIR.black],
  'Emmanuel Fernandez': [SKIN.dark, HAIR.black],
  'Ola Aina': [SKIN.dark, HAIR.black],
  'Wilfred Ndidi': [SKIN.dark, HAIR.black],
  'Alex Iwobi': [SKIN.brown, HAIR.black],
  'Frank Onyeka': [SKIN.dark, HAIR.black],
  'Ademola Lookman': [SKIN.brown, HAIR.black],
  // Osimhen's current card portrait has his short bleached-blond hair.
  'Victor Osimhen': [SKIN.brown, HAIR.dirtyBlonde],
  'Samuel Chukwueze': [SKIN.dark, HAIR.black],
  'Maduka Okoye': [SKIN.lightBrown, HAIR.black],
  'Akor Adams': [SKIN.dark, HAIR.black],
  'Benjamin Fredrick': [SKIN.brown, HAIR.black],
  'Bright Orban': [SKIN.dark, HAIR.black],
  'Terem Moffi': [SKIN.warmBrown, HAIR.black],
  'Moses Simon': [SKIN.dark, HAIR.black],
  'Joe Aribo': [SKIN.dark, HAIR.black],
  'Raphael Onyedika': [SKIN.dark, HAIR.black],
  'Bright Osayi-Samuel': [SKIN.dark, HAIR.black],
  'Arthur Okonkwo': [SKIN.brown, HAIR.black],
  'Francis Uzoho': [SKIN.dark, HAIR.black],
  'Semi Ajayi': [SKIN.dark, HAIR.black],
  'Bruno Onyemaechi': [SKIN.dark, HAIR.black],
  'Chidozie Awaziem': [SKIN.brown, HAIR.black],
  'Alhassan Yusuf': [SKIN.dark, HAIR.black],
  'Nathan Tella': [SKIN.lightBrown, HAIR.black],
  'Victory Akpe': [SKIN.dark, HAIR.black],
  'Femi Azeez': [SKIN.lightBrown, HAIR.black],

  // ---- Nigeria recruit pool ----
  'Noah Atubolu': [SKIN.lightBrown, HAIR.black],
  'Ethan Nwaneri': [SKIN.lightBrown, HAIR.black],
  'Tyrique George': [SKIN.dark, HAIR.black],
  'Nnamdi Collins': [SKIN.lightBrown, HAIR.black],
  'Alessandro Marcandalli': [SKIN.fair, HAIR.darkBrown],
  'Tosin Adarabioyo': [SKIN.dark, HAIR.black],
  'Tim Iroegbunam': [SKIN.dark, HAIR.black],
  'Samu Aghehowa': [SKIN.brown, HAIR.black],
  'Honest Ahanor': [SKIN.dark, HAIR.black],
  'Destiny Udogie': [SKIN.dark, HAIR.black],
  'Carney Chukwuemeka': [SKIN.lightBrown, HAIR.black],
  'Lesley Ugochukwu': [SKIN.dark, HAIR.black],
  'Michael Kayode': [SKIN.dark, HAIR.black],
  'Jeff Ekhator': [SKIN.dark, HAIR.black],
  'Francis Onyeka': [SKIN.brown, HAIR.black],
  'George Ilenikhena': [SKIN.dark, HAIR.black],
  'Prosper Peter': [SKIN.dark, HAIR.black],
  'Wisdom Mike': [SKIN.dark, HAIR.black],
  'David Otorbi': [SKIN.dark, HAIR.black],
  'Callum Olusesi': [SKIN.lightBrown, HAIR.black],
  'Luca Koleosho': [SKIN.lightBrown, HAIR.softBlack],
  'Landon Emenalo': [SKIN.lightBrown, HAIR.softBlack],
  'Samuel Adeniran': [SKIN.dark, HAIR.black],
  'Wesley Okoduwa': [SKIN.dark, HAIR.black],
  'Jeremiaha Maluze': [SKIN.brown, HAIR.black],
  'Ayodele Thomas': [SKIN.brown, HAIR.black],
  'Noah Adedeji-Sternberg': [SKIN.brown, HAIR.darkBrown],
  'Tobi Oluwayemi': [SKIN.lightBrown, HAIR.black],

  // ---- USA senior squad ----
  'Matt Turner': [SKIN.fair, HAIR.brown],
  // Light-skinned mixed player with short black hair.
  'Peyton Miller': [SKIN.lightBrown, HAIR.black],
  'Neil Pierre': [SKIN.dark, HAIR.dirtyBlonde],
  'Josh Wynder': [SKIN.lightBrown, HAIR.black],
  'Frankie Westfield': [SKIN.fair, HAIR.brown],
  'Benjamin Cremaschi': [SKIN.light, HAIR.lightBrown],
  'Weston McKennie': [SKIN.lightBrown, HAIR.black],
  'Rokas Pukstas': [SKIN.fair, HAIR.lightBrown],
  'Christian Pulisic': [SKIN.fair, HAIR.brown],
  'Justin Ellis': [SKIN.light, HAIR.darkBrown],
  'Cavan Sullivan': [SKIN.fair, HAIR.brown],
  'Chris Brady': [SKIN.fair, HAIR.brown],
  'Mathis Albert': [SKIN.fair, HAIR.darkBrown],
  'Cole Campbell': [SKIN.fair, HAIR.dirtyBlonde],
  'Julian Hall': [SKIN.lightBrown, HAIR.black],
  'Zavier Gozo': [SKIN.lightBrown, HAIR.black],
  'Caleb Wiley': [SKIN.brown, HAIR.black],
  'Adri Mehmeti': [SKIN.light, HAIR.lightBrown],
  'Harbor Miller': [SKIN.fair, HAIR.dirtyBlonde],
  'Stuart Hawkins': [SKIN.fair, HAIR.darkBrown],
  'Diego Kochen': [SKIN.light, HAIR.brown],
  'Ricardo Pepi': [SKIN.light, HAIR.black],
  'Folarin Balogun': [SKIN.lightBrown, HAIR.black],
  'Luca Bombino': [SKIN.light, HAIR.brown],
  'Cooper Sanchez': [SKIN.light, HAIR.brown],
  'Ervin Torres': [SKIN.tan, HAIR.darkBrown],
  'Giorgio De Marzi': [SKIN.fair, HAIR.darkBrown],
  'Johnny Cardoso': [SKIN.light, HAIR.black],
  'John Tolkin': [SKIN.fair, HAIR.dirtyBlonde],
  'Diego Luna': [SKIN.tan, HAIR.darkBrown],
  'Gianluca Busio': [SKIN.light, HAIR.brown],
  'Jack McGlynn': [SKIN.fair, HAIR.brown],
  'Aidan Morris': [SKIN.fair, HAIR.lightBrown],
  'Paxten Aaronson': [SKIN.fair, HAIR.brown],
  // Same light-brown skin tone as Peyton Miller (mixed, neither dark nor fair).
  'Antonee Robinson': [SKIN.lightBrown, HAIR.dirtyBlonde],
  'Tyler Adams': [SKIN.lightBrown, HAIR.black],
  'Sergiño Dest': [SKIN.lightBrown, HAIR.black],
  'Chris Richards': [SKIN.dark, HAIR.black],
  'Matai Akinmboni': [SKIN.dark, HAIR.black],

  // ---- USA recruit pool ----
  'Brandon Nozawa': [SKIN.light, HAIR.black],
  'Leonard Prescott': [SKIN.lightBrown, HAIR.black],
  'Jalen Blesa': [SKIN.lightBrown, HAIR.black],
  'Montrell Culbreath': [SKIN.lightBrown, HAIR.dirtyBlonde],
  'Anrie Chase': [SKIN.lightBrown, HAIR.black],
  'Noa Ojea': [SKIN.fair, HAIR.dirtyBlonde],
  'Alexander Staff': [SKIN.light, HAIR.lightBrown],
  'Paxon Ruffin': [SKIN.light, HAIR.dirtyBlonde],
  'Christian McFarlane': [SKIN.lightBrown, HAIR.black],
  'Lukka Bentt': [SKIN.lightBrown, HAIR.black],
  'Liam West': [SKIN.lightBrown, HAIR.black],
  'Isaiah Skovsgaard': [SKIN.brown, HAIR.black],
  'Jykese Fields': [SKIN.lightBrown, HAIR.black],
  'Marvin Dills': [SKIN.lightBrown, HAIR.softBlack],
};

const FALLBACK_NIGERIA: readonly Appearance[] = [
  [SKIN.dark, HAIR.black],
  [SKIN.brown, HAIR.black],
  [SKIN.deep, HAIR.black],
  [SKIN.warmBrown, HAIR.black],
  [SKIN.lightBrown, HAIR.black],
  [SKIN.medium, HAIR.black],
];

const FALLBACK_USA: readonly Appearance[] = [
  [SKIN.light, HAIR.brown],
  [SKIN.fair, HAIR.lightBrown],
  [SKIN.tan, HAIR.darkBrown],
  [SKIN.lightBrown, HAIR.black],
  [SKIN.brown, HAIR.black],
  [SKIN.fair, HAIR.brown],
  [SKIN.dark, HAIR.black],
  [SKIN.caramel, HAIR.brown],
];

function hashName(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

export function getTrainingPlayerAppearance(
  name: string,
  federation: 'nigeria' | 'usa',
  seed = name,
): {skinTone: string; hairColor: string} {
  const explicit = PLAYER_APPEARANCE[name];
  if (explicit) {
    return {skinTone: explicit[0], hairColor: explicit[1]};
  }
  const palette = federation === 'usa' ? FALLBACK_USA : FALLBACK_NIGERIA;
  const [skinTone, hairColor] = palette[hashName(`${name}:${seed}`) % palette.length];
  return {skinTone, hairColor};
}
