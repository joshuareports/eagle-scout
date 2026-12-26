/**
 * Retro-FIFA-inspired squad chemistry engine.
 *
 * Core idea: a link is earned, not automatic from a passport list.
 * - GREEN: both players are committed to your federation (cap-locked or 3+ caps)
 *          and share a connected nation, OR a developing bond has matured to 3
 *          after both players are committed.
 * - YELLOW: a shared heritage/second nation with at least one uncommitted player,
 *           or a bond built through training/matches together (level 1+).
 * - RED: no committed bond yet (e.g. an uncapped tri-national beside a
 *        cap-locked core with only the primary nation in common), or no shared
 *        country at all.
 *
 * Bond level (0-3) is stored per player pair in `chemistryTraining` and grows
 * when the two players share a starting-XI link in a match or weekly camp
 * training. 3 caps triggers cap-lock, which unlocks full green chemistry.
 */

export const COUNTRY_NAME_ALIASES: Record<string, string> = {
  ng: 'Nigeria',
  nga: 'Nigeria',
  eng: 'England',
  gb: 'England',
  gbr: 'England',
  fr: 'France',
  fra: 'France',
  de: 'Germany',
  deu: 'Germany',
  ger: 'Germany',
  es: 'Spain',
  esp: 'Spain',
  it: 'Italy',
  ita: 'Italy',
  us: 'USA',
  usa: 'USA',
  'united states': 'USA',
  'united states of america': 'USA',
  ma: 'Morocco',
  mar: 'Morocco',
  cd: 'Congo DR',
  cod: 'Congo DR',
  'dr congo': 'Congo DR',
  'congo dr': 'Congo DR',
  'democratic republic of the congo': 'Congo DR',
};

export function normalizeCountryName(country: string): string {
  const trimmedCountry = country.trim();
  return COUNTRY_NAME_ALIASES[trimmedCountry.toLowerCase()] || trimmedCountry;
}

/**
 * Former/secondary eligibilities that remain valid even after a player is
 * cap-locked to Nigeria. DualFlagBadges collapses the display to the locked
 * nation, but the player dossier and chemistry engine still need the full set.
 */
export const LEGACY_CONNECTED_COUNTRIES: Record<string, string[]> = {
  'Alex Iwobi': ['Nigeria', 'England'],
  'Calvin Bassey': ['Nigeria', 'England'],
  'Ola Aina': ['Nigeria', 'England'],
  'Ademola Lookman': ['Nigeria', 'England'],
  'Joe Aribo': ['Nigeria', 'England'],
  'Bright Osayi-Samuel': ['Nigeria', 'England'],
  'Bright Osayi Samuel': ['Nigeria', 'England'],
  'Semi Ajayi': ['Nigeria', 'England'],
  'Nathan Tella': ['Nigeria', 'England'],
  'Zadok Yohanna': ['Nigeria', 'England'],
  'Maduka Okoye': ['Nigeria', 'Germany'],
};

export interface ChemistryPlayer {
  id: string;
  name: string;
  dualNations: string;
  birthCountry?: string;
  allConnectedCountries?: string[];
  caps?: number;
  isCapLocked?: boolean;
  fitness?: number;
  injuryWeeks?: number;
  chemistryTraining?: Record<string, number>;
}

export type ChemistryLinkColor = 'green' | 'yellow' | 'red';

export const CHEMISTRY_LINK_COLORS: Record<ChemistryLinkColor, string> = {
  green: '#22c55e',
  yellow: '#facc15',
  red: '#ef4444',
};

export const CHEMISTRY_LINK_LABELS: Record<ChemistryLinkColor, string> = {
  green: 'Strong link — both committed, shared nation',
  yellow: 'Developing link — shared heritage or training bond',
  red: 'No bond yet — earn caps and play together',
};

export function getConnectedCountries(
  player: Pick<
    ChemistryPlayer,
    'name' | 'dualNations' | 'birthCountry' | 'allConnectedCountries'
  >,
): string[] {
  const countries: string[] = [];
  const add = (country?: string) => {
    const value = country ? normalizeCountryName(country) : undefined;
    if (
      value &&
      !countries.some((item) => item.toLowerCase() === value.toLowerCase())
    ) {
      countries.push(value);
    }
  };

  player.allConnectedCountries?.forEach(add);
  (player.dualNations || '').split('/').forEach(add);
  LEGACY_CONNECTED_COUNTRIES[player.name]?.forEach(add);
  add(player.birthCountry);

  return countries.length > 0 ? countries : [player.dualNations || 'Nigeria'];
}

/** A player is committed once cap-locked or after 3 senior international caps. */
export function isCommittedToFederation(
  player: ChemistryPlayer | null | undefined,
  primaryNation: string = 'Nigeria',
): boolean {
  if (!player) return false;
  if (player.isCapLocked) return true;
  const primaryKey = primaryNation.toLowerCase();
  const connectsToPrimary = getConnectedCountries(player).some(
    (country) => country.toLowerCase() === primaryKey,
  );
  return connectsToPrimary && (player.caps || 0) >= 3;
}

/** Stable, order-independent key for a pair of players. */
export function getChemistryPairKey(idA: string, idB: string): string {
  return idA < idB ? `${idA}|${idB}` : `${idB}|${idA}`;
}

export function getBondLevel(
  a: ChemistryPlayer | null | undefined,
  b: ChemistryPlayer | null | undefined,
): number {
  if (!a || !b) return 0;
  const key = getChemistryPairKey(a.id, b.id);
  return Math.max(
    0,
    Math.min(3, a.chemistryTraining?.[key] ?? b.chemistryTraining?.[key] ?? 0),
  );
}

export function getChemistryLinkColor(
  a: ChemistryPlayer | null | undefined,
  b: ChemistryPlayer | null | undefined,
  primaryNation: string = 'Nigeria',
): ChemistryLinkColor | null {
  if (!a || !b || a.id === b.id) return null;

  const primaryKey = primaryNation.toLowerCase();
  const aCountries = getConnectedCountries(a).map((c) => c.toLowerCase());
  const bCountries = getConnectedCountries(b).map((c) => c.toLowerCase());
  const aSet = new Set(aCountries);
  const bSet = new Set(bCountries);

  const shared = aCountries.filter((country) => bSet.has(country));
  const sharesPrimary = shared.includes(primaryKey);
  const sharesHeritage = shared.some((country) => country !== primaryKey);
  const bothCommitted =
    isCommittedToFederation(a, primaryNation) &&
    isCommittedToFederation(b, primaryNation);
  const bond = getBondLevel(a, b);

  // Full chemistry: both players committed and a genuine shared football nation.
  if (bothCommitted && shared.length > 0) return 'green';

  // A mature bond can still turn a developing link green once both are committed.
  if (bothCommitted && bond >= 3) return 'green';

  // Shared heritage / secondary nation gives a partial link even before commitment.
  if (sharesHeritage) return 'yellow';

  // Earned time together on the pitch / in camp upgrades a red link.
  if (bond >= 1) return 'yellow';

  // Uncapped recruit + capped core sharing only the primary nation = no bond yet.
  // (This is why Emenalo starts red next to Ndidi despite both listing Nigeria.)
  if (sharesPrimary) return 'red';

  return 'red';
}

export interface PitchChemistryConfig {
  coords: Record<string, {x: number; y: number}>;
  pairs: [string, string][];
}

export interface PitchChemistryLink {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: ChemistryLinkColor;
  pairKey?: string;
  bond?: number;
}

export function getPitchChemistryLinks<T extends ChemistryPlayer>(
  startingSquad: T[],
  currentFederation: string,
  config: PitchChemistryConfig,
): PitchChemistryLink[] {
  const bySlot = new Map(
    startingSquad
      .filter((player): player is T & {assignedSlot: string} =>
        Boolean((player as {assignedSlot?: string}).assignedSlot),
      )
      .map((player) => [player.assignedSlot, player]),
  );

  return config.pairs.flatMap(([slotA, slotB]) => {
    const a = bySlot.get(slotA);
    const b = bySlot.get(slotB);
    const color = getChemistryLinkColor(a, b, currentFederation);
    const start = config.coords[slotA];
    const end = config.coords[slotB];
    if (!color || !start || !end) return [];

    return [
      {
        id: `${slotA}-${slotB}`,
        x1: start.x,
        y1: start.y,
        x2: end.x,
        y2: end.y,
        color,
        pairKey: a && b ? getChemistryPairKey(a.id, b.id) : undefined,
        bond: getBondLevel(a, b),
      },
    ];
  });
}

/** Chemistry score (0-100) derived strictly from the actual pitch links. */
export function getChemistryScore(links: Pick<PitchChemistryLink, 'color'>[]): number {
  if (links.length === 0) return 0;
  const points = links.reduce(
    (sum, link) =>
      sum +
      (link.color === 'green' ? 1 : link.color === 'yellow' ? 0.55 : 0.1),
    0,
  );
  return Math.round((points / links.length) * 100);
}

/**
 * Increase the bond level for every linked pair in `pairs` that is present in
 * `squad`. Returns the updated squad and the pairs whose level increased.
 */
export function applyChemistryTraining<T extends ChemistryPlayer>(
  squad: T[],
  pairs: [string, string][],
  amount = 1,
  requireFit = false,
): {squad: T[]; upgraded: Array<{a: T; b: T; level: number}>} {
  const bySlot = new Map(
    squad
      .filter((player) => (player as T & {assignedSlot?: string}).assignedSlot)
      .map((player) => [
        (player as T & {assignedSlot: string}).assignedSlot,
        player,
      ]),
  );
  const increments = new Map<string, number>();
  const upgraded: Array<{a: T; b: T; level: number}> = [];

  for (const [slotA, slotB] of pairs) {
    const a = bySlot.get(slotA);
    const b = bySlot.get(slotB);
    if (!a || !b) continue;
    if (
      requireFit &&
      ((a.injuryWeeks || 0) > 0 ||
        (b.injuryWeeks || 0) > 0 ||
        (a.fitness ?? 100) < 70 ||
        (b.fitness ?? 100) < 70)
    ) {
      continue;
    }
    const key = getChemistryPairKey(a.id, b.id);
    const nextLevel = Math.min(3, Math.max(getBondLevel(a, b), increments.get(key) ?? 0) + amount);
    if (nextLevel > getBondLevel(a, b)) {
      increments.set(key, nextLevel);
      upgraded.push({a, b, level: nextLevel});
    }
  }

  if (increments.size === 0) return {squad, upgraded};

  // Apply the new bond level symmetrically to both players in the pair.
  const updated = squad.map((player) => {
    let training = player.chemistryTraining;
    for (const [key, level] of increments) {
      const [idA, idB] = key.split('|');
      if (player.id === idA || player.id === idB) {
        if (!training) training = {};
        if ((training[key] ?? 0) < level) {
          training = {...training, [key]: level};
        }
      }
    }
    return training && training !== player.chemistryTraining
      ? {...player, chemistryTraining: training}
      : player;
  });

  return {squad: updated, upgraded};
}
