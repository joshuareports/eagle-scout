// Per-player skin and hair colours used by the 3D training models, the
// fallback card avatars, and the session roster. Values are tuned for the
// pitch lighting so deep brown, light brown, tan, and fair skin read clearly.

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
  'Zaidu Sanusi': [SKIN.deep, HAIR.black],
  'Calvin Bassey': [SKIN.dark, HAIR.black],
  'Emmanuel Fernandez': [SKIN.lightBrown, HAIR.black],
  'Ola Aina': [SKIN.dark, HAIR.black],
  'Wilfred Ndidi': [SKIN.dark, HAIR.black],
  'Alex Iwobi': [SKIN.brown, HAIR.black],
  'Frank Onyeka': [SKIN.dark, HAIR.black],
  'Ademola Lookman': [SKIN.warmBrown, HAIR.black],
  'Victor Osimhen': [SKIN.brown, HAIR.black],
  'Samuel Chukwueze': [SKIN.dark, HAIR.black],
  'Maduka Okoye': [SKIN.lightBrown, HAIR.darkBrown],
  'Akor Adams': [SKIN.dark, HAIR.black],
  'Benjamin Fredrick': [SKIN.brown, HAIR.black],
  'Bright Orban': [SKIN.dark, HAIR.black],
  'Terem Moffi': [SKIN.dark, HAIR.black],
  'Moses Simon': [SKIN.brown, HAIR.black],
  'Joe Aribo': [SKIN.dark, HAIR.black],
  'Raphael Onyedika': [SKIN.dark, HAIR.black],
  'Bright Osayi-Samuel': [SKIN.dark, HAIR.black],
  'Arthur Okonkwo': [SKIN.lightBrown, HAIR.darkBrown],
  'Francis Uzoho': [SKIN.dark, HAIR.black],
  'Semi Ajayi': [SKIN.dark, HAIR.black],
  'Bruno Onyemaechi': [SKIN.dark, HAIR.black],
  'Chidozie Awaziem': [SKIN.brown, HAIR.black],
  'Alhassan Yusuf': [SKIN.dark, HAIR.black],
  'Nathan Tella': [SKIN.lightBrown, HAIR.black],
  'Victory Akpe': [SKIN.dark, HAIR.black],
  'Femi Azeez': [SKIN.caramel, HAIR.black],

  // ---- Nigeria recruit pool ----
  'Noah Atubolu': [SKIN.medium, HAIR.darkBrown],
  'Ethan Nwaneri': [SKIN.lightBrown, HAIR.black],
  'Tyrique George': [SKIN.brown, HAIR.black],
  'Nnamdi Collins': [SKIN.dark, HAIR.black],
  'Alessandro Marcandalli': [SKIN.fair, HAIR.brown],
  'Tosin Adarabioyo': [SKIN.dark, HAIR.black],
  'Tim Iroegbunam': [SKIN.brown, HAIR.black],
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
  'Callum Olusesi': [SKIN.lightBrown, HAIR.darkBrown],
  'Luca Koleosho': [SKIN.medium, HAIR.darkBrown],
  'Landon Emenalo': [SKIN.lightBrown, HAIR.darkBrown],
  'Samuel Adeniran': [SKIN.dark, HAIR.black],
  'Wesley Okoduwa': [SKIN.dark, HAIR.black],
  'Jeremiaha Maluze': [SKIN.brown, HAIR.black],
  'Ayodele Thomas': [SKIN.dark, HAIR.black],
  'Noah Adedeji-Sternberg': [SKIN.lightBrown, HAIR.darkBrown],
  'Tobi Oluwayemi': [SKIN.brown, HAIR.black],

  // ---- USA senior squad ----
  'Matt Turner': [SKIN.fair, HAIR.brown],
  'Peyton Miller': [SKIN.light, HAIR.darkBlonde],
  'Neil Pierre': [SKIN.dark, HAIR.black],
  'Josh Wynder': [SKIN.brown, HAIR.black],
  'Frankie Westfield': [SKIN.brown, HAIR.black],
  'Benjamin Cremaschi': [SKIN.light, HAIR.darkBrown],
  'Weston McKennie': [SKIN.lightBrown, HAIR.black],
  'Rokas Pukstas': [SKIN.fair, HAIR.lightBrown],
  'Christian Pulisic': [SKIN.light, HAIR.brown],
  'Justin Ellis': [SKIN.brown, HAIR.black],
  'Cavan Sullivan': [SKIN.fair, HAIR.dirtyBlonde],
  'Chris Brady': [SKIN.light, HAIR.brown],
  'Mathis Albert': [SKIN.fair, HAIR.dirtyBlonde],
  'Cole Campbell': [SKIN.lightBrown, HAIR.black],
  'Julian Hall': [SKIN.brown, HAIR.black],
  'Zavier Gozo': [SKIN.brown, HAIR.black],
  'Caleb Wiley': [SKIN.brown, HAIR.black],
  'Adri Mehmeti': [SKIN.light, HAIR.brown],
  'Harbor Miller': [SKIN.fair, HAIR.dirtyBlonde],
  'Stuart Hawkins': [SKIN.light, HAIR.lightBrown],
  'Diego Kochen': [SKIN.tan, HAIR.darkBrown],
  'Ricardo Pepi': [SKIN.caramel, HAIR.darkBrown],
  'Folarin Balogun': [SKIN.lightBrown, HAIR.black],
  'Luca Bombino': [SKIN.light, HAIR.brown],
  'Cooper Sanchez': [SKIN.light, HAIR.brown],
  'Ervin Torres': [SKIN.tan, HAIR.darkBrown],
  'Giorgio De Marzi': [SKIN.fair, HAIR.darkBrown],
  'Johnny Cardoso': [SKIN.tan, HAIR.darkBrown],
  'John Tolkin': [SKIN.light, HAIR.brown],
  'Diego Luna': [SKIN.tan, HAIR.darkBrown],
  'Gianluca Busio': [SKIN.light, HAIR.brown],
  'Jack McGlynn': [SKIN.light, HAIR.lightBrown],
  'Aidan Morris': [SKIN.fair, HAIR.lightBrown],
  'Paxten Aaronson': [SKIN.fair, HAIR.chestnut],
  'Antonee Robinson': [SKIN.lightBrown, HAIR.black],
  'Tyler Adams': [SKIN.lightBrown, HAIR.black],
  'Sergiño Dest': [SKIN.medium, HAIR.black],
  'Chris Richards': [SKIN.dark, HAIR.black],
  'Matai Akinmboni': [SKIN.dark, HAIR.black],

  // ---- USA recruit pool ----
  'Brandon Nozawa': [SKIN.light, HAIR.black],
  'Leonard Prescott': [SKIN.fair, HAIR.lightBrown],
  'Jalen Blesa': [SKIN.tan, HAIR.darkBrown],
  'Montrell Culbreath': [SKIN.brown, HAIR.black],
  'Anrie Chase': [SKIN.brown, HAIR.black],
  'Noa Ojea': [SKIN.tan, HAIR.darkBrown],
  'Alexander Staff': [SKIN.light, HAIR.brown],
  'Paxon Ruffin': [SKIN.brown, HAIR.black],
  'Christian McFarlane': [SKIN.brown, HAIR.black],
  'Lukka Bentt': [SKIN.fair, HAIR.lightBrown],
  'Liam West': [SKIN.light, HAIR.darkBlonde],
  'Isaiah Skovsgaard': [SKIN.fair, HAIR.blonde],
  'Jykese Fields': [SKIN.dark, HAIR.black],
  'Marvin Dills': [SKIN.brown, HAIR.black],
};

const FALLBACK_NIGERIA: readonly Appearance[] = [
  [SKIN.dark, HAIR.black],
  [SKIN.brown, HAIR.black],
  [SKIN.deep, HAIR.black],
  [SKIN.warmBrown, HAIR.black],
  [SKIN.lightBrown, HAIR.darkBrown],
  [SKIN.medium, HAIR.black],
];

const FALLBACK_USA: readonly Appearance[] = [
  [SKIN.light, HAIR.brown],
  [SKIN.fair, HAIR.lightBrown],
  [SKIN.tan, HAIR.darkBrown],
  [SKIN.lightBrown, HAIR.black],
  [SKIN.brown, HAIR.black],
  [SKIN.fair, HAIR.dirtyBlonde],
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
