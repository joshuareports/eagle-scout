/**
 * Versioned local save system for Eagle Scout 27.
 *
 * - One autosave per federation (NIGERIA / USA), overwritten as you play.
 * - Three manual slots you can save, load, or delete from the Settings menu.
 * - A lightweight index tracks last-played save for the career menu resume card.
 *
 * All localStorage access is wrapped so private browsing / quota errors never
 * crash the game.
 */

export const SAVE_SCHEMA_VERSION = 1;

export type FederationCode = 'NIGERIA' | 'USA';
export type SlotId = 'AUTOSAVE_NIGERIA' | 'AUTOSAVE_USA' | 'SLOT_1' | 'SLOT_2' | 'SLOT_3';

export interface CampaignSnapshot {
  federation: FederationCode;
  managerName: string;
  managerAvatarKey: string;
  activeFormation: string;
  selectedTactic: 'PRESS' | 'BALANCED' | 'COUNTER';
  startingSquad: any[];
  benchSquad: any[];
  standbySquad: any[];
  prospects: any[];
  currentWeek: number;
  currentDate: string;
  playedFixtureIds: string[];
  playedFixtureResults: Record<string, string>;
  developmentHighlights: any[];
  squadHarmony: number;
  friendlyWins: number;
  friendlyMatchesPlayed: number;
  meetingHistory: Record<string, any>;
  newsFeed: string[];
  emailThreads: any[];
  systemEmails: any[];
  chemistryTraining: Record<string, number>;
  weeklyTraining?: {
    week: number;
    sessions: Record<string, {ovr: number; morale: number; fitness?: number; ratingDelta?: number}>;
  };
}

export interface SaveMeta {
  slotId: SlotId;
  federation: FederationCode;
  managerName: string;
  savedAt: number;
  currentDate: string;
  currentWeek: number;
  squadRating: number;
  friendlyWins: number;
  friendlyMatchesPlayed: number;
  harmony: number;
  version: number;
}

export interface CampaignSave {
  meta: SaveMeta;
  snapshot: CampaignSnapshot;
}

interface SaveIndex {
  version: number;
  lastPlayed: SlotId | null;
  slots: Partial<Record<SlotId, SaveMeta>>;
}

const STORAGE_PREFIX = 'eagle_scout_27';
const INDEX_KEY = `${STORAGE_PREFIX}_index`;
const SLOT_KEY = (slotId: SlotId) => `${STORAGE_PREFIX}_save_${slotId}`;

export const MANUAL_SLOT_IDS: SlotId[] = ['SLOT_1', 'SLOT_2', 'SLOT_3'];
export const AUTOSAVE_SLOT_IDS: SlotId[] = ['AUTOSAVE_NIGERIA', 'AUTOSAVE_USA'];

export function autosaveSlotFor(federation: FederationCode): SlotId {
  return federation === 'USA' ? 'AUTOSAVE_USA' : 'AUTOSAVE_NIGERIA';
}

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function getSaveIndex(): SaveIndex {
  const index = readJson<SaveIndex>(INDEX_KEY);
  if (!index || index.version !== SAVE_SCHEMA_VERSION) {
    return {version: SAVE_SCHEMA_VERSION, lastPlayed: null, slots: {}};
  }
  return index;
}

function writeSaveIndex(index: SaveIndex): void {
  writeJson(INDEX_KEY, index);
}

export function loadSave(slotId: SlotId): CampaignSave | null {
  const save = readJson<CampaignSave>(SLOT_KEY(slotId));
  if (!save || save.meta?.version !== SAVE_SCHEMA_VERSION || !save.snapshot) {
    return null;
  }
  return save;
}

export function listSaves(): {
  lastPlayed: SlotId | null;
  slots: Partial<Record<SlotId, SaveMeta>>;
  manual: CampaignSave[];
  autosaves: Partial<Record<FederationCode, CampaignSave>>;
} {
  const index = getSaveIndex();
  const manual = MANUAL_SLOT_IDS.map(loadSave).filter(
    (save): save is CampaignSave => save !== null,
  );
  const autosaves: Partial<Record<FederationCode, CampaignSave>> = {};
  const nigeria = loadSave('AUTOSAVE_NIGERIA');
  const usa = loadSave('AUTOSAVE_USA');
  if (nigeria) autosaves.NIGERIA = nigeria;
  if (usa) autosaves.USA = usa;

  // Reconcile index with actual stored saves (handles corrupt/removed slots).
  const slots: Partial<Record<SlotId, SaveMeta>> = {};
  for (const save of [...manual, ...Object.values(autosaves)]) {
    slots[save.meta.slotId] = save.meta;
  }
  const lastPlayed =
    index.lastPlayed && slots[index.lastPlayed] ? index.lastPlayed : null;

  return {lastPlayed, slots, manual, autosaves};
}

export function saveCampaign(
  slotId: SlotId,
  snapshot: CampaignSnapshot,
  options: {setLastPlayed?: boolean} = {},
): CampaignSave | null {
  const rating =
    snapshot.startingSquad.length > 0
      ? Math.round(
          (snapshot.startingSquad.reduce((sum, p) => sum + (p.ovr || 0), 0) /
            snapshot.startingSquad.length) *
            10,
        ) / 10
      : 78;

  const meta: SaveMeta = {
    slotId,
    federation: snapshot.federation,
    managerName: snapshot.managerName,
    savedAt: Date.now(),
    currentDate: snapshot.currentDate,
    currentWeek: snapshot.currentWeek,
    squadRating: rating,
    friendlyWins: snapshot.friendlyWins,
    friendlyMatchesPlayed: snapshot.friendlyMatchesPlayed,
    harmony: snapshot.squadHarmony,
    version: SAVE_SCHEMA_VERSION,
  };

  const save: CampaignSave = {meta, snapshot};
  if (!writeJson(SLOT_KEY(slotId), save)) return null;

  const index = getSaveIndex();
  index.slots[slotId] = meta;
  if (options.setLastPlayed !== false) {
    index.lastPlayed = slotId;
  }
  writeSaveIndex(index);
  return save;
}

export function deleteSave(slotId: SlotId): void {
  try {
    window.localStorage.removeItem(SLOT_KEY(slotId));
  } catch {
    // ignore
  }
  const index = getSaveIndex();
  delete index.slots[slotId];
  if (index.lastPlayed === slotId) {
    index.lastPlayed = null;
  }
  writeSaveIndex(index);
}

export function setLastPlayed(slotId: SlotId): void {
  const index = getSaveIndex();
  index.lastPlayed = slotId;
  writeSaveIndex(index);
}

export function formatSavedTime(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return 'Just now';
  }
}
