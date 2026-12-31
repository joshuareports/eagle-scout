// tslint:disable
/* eslint-disable */
import {
  Award,
  Gamepad,
  Home,
  Info,
  Play,
  RotateCw,
  SkipForward,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Game, type GameCommand} from './Game';
import {THEME, TOKENS, getConfig} from './constants';
import {FlagIcon} from './TrainingList';
import {
  createInitialInputSnapshot,
  pollStandardGamepad,
  type InputSnapshot,
} from './input';
import {
  FloatingStick,
  HoldButton,
  TapButton,
  createTouchState,
  useTouchMode,
  useTouchReset,
} from './TouchControls';
import {
  RatingTriangle,
  TrainingListScreen,
  type TrainingFilterTab,
} from './TrainingList';
import {
  DRILL_ORDER,
  DRILL_STATIONS,
  TEAM_PROFILES,
  computeSessionAssessment,
  getAllowedDrillsForPosition,
  getDrillLockLabel,
  getPositionGroup,
  isDrillAllowedForPosition,
  type DrillId,
  type DrillSummary,
  type LiveHudSnapshot,
  type MedalTier,
  type RosterPlayer,
  type SessionAssessment,
  type TeamId,
} from './types';
import {formatTime} from './utils';
import BackgroundMusic from './utils/BackgroundMusic';
import {
  type GameState,
  MenuOverlay,
  Overlay,
  gameAudio,
  useIsMobile,
} from './utils/helper';

export interface TrainingCampProps {
  teamId: TeamId;
  roster: RosterPlayer[];
  playerOveralls: Record<string, number>;
  playerStamina: Record<string, number>;
  playerRatingDeltas: Record<string, number>;
  sentIds: string[];
  onCompleteSession: (assessment: SessionAssessment) => void;
  onRecall: (playerId: string) => void;
  onRestSquad: () => void;
  onClose: () => void;
  musicMuted?: boolean;
  onToggleMusicMute?: () => void;
  onSkipSong?: () => void;
}

interface CustomWindow extends Window {
  canHandleBackKey?: boolean;
}

const TOTAL_LEVELS = 6;

const EMPTY_SCORES = (): Record<DrillId, number> => ({
  dribble: 0,
  passing: 0,
  shooting: 0,
  longPass: 0,
  heading: 0,
  gkSave: 0,
});

const EMPTY_MEDALS = (): Record<DrillId, MedalTier> => ({
  dribble: 'NONE',
  passing: 'NONE',
  shooting: 'NONE',
  longPass: 'NONE',
  heading: 'NONE',
  gkSave: 'NONE',
});

const INITIAL_HUD: LiveHudSnapshot = {
  activeMode: 'free',
  drillTimer: 0,
  drillProgress: 0,
  drillTarget: 0,
  drillScore: 0,
  combo: 0,
  conesClipped: 0,
  shotTouches: 0,
  shotPassStatus: 'waiting',
  shotPassPace: 'soft',
  shotPassIsAerial: false,
  shootYardage: 24,
  shootPanelsHit: 0,
  shootRunupActive: false,
  shootTargetLocked: false,
  shootAimHeight: 'top',
  volleyBuffered: false,
  longPassPhase: 'waiting',
  longPassTooClose: false,
  longPassDistanceM: 22,
  longPassMinDistM: 16,
  passingPhase: 'ready',
  headingPhase: 'waiting',
  headingCrossPace: 'fast',
  headerReady: false,
  gkPhase: 'rest',
  gkSaves: 0,
  gkConceded: 0,
  gkActiveCannon: -1,
  trapSurface: 'NONE',
  dribbleState: 'NONE',
  nearbyStation: null,
  coachMessage: 'Approach any glowing training station on the pitch to begin!',
  coachTone: 'neutral',
  kickCharge: 0,
  isChargingShot: false,
  shotStyle: 'none',
  isSprinting: false,
  isControlledSprint: false,
  lastActionLabel: '',
  gamepadConnected: false,
  drillBestScores: EMPTY_SCORES(),
  drillMedals: EMPTY_MEDALS(),
  lastResult: null,
};

function medalColor(tier: MedalTier): string {
  if (tier === 'GOLD') return TOKENS.yellow;
  if (tier === 'SILVER') return THEME.silver;
  if (tier === 'BRONZE') return THEME.bronze;
  return '#64748b';
}

const GUIDE_TABS: readonly ('controller' | 'keyboard' | 'drills')[] = [
  'controller',
  'keyboard',
  'drills',
];

const FOCUS_RING =
  'ring-2 ring-[#ffe36e] ring-offset-2 ring-offset-[#1b202b] scale-[1.01]';

// Pause menu flat focus index map (9 items across strictly 4 rows):
// Row 1 (full-width): 0 = Resume
// Row 2 (2-col):      1 = Select Drill,  2 = Conclude Training
// Row 3 (2-col):      3 = Switch Player, 4 = Controls & Guide
// Row 4 (4-col):      5 = SFX,           6 = Music,            7 = Skip Song, 8 = Assist
function movePauseFocus(idx: number, dir: 'up' | 'down' | 'left' | 'right'): number {
  switch (idx) {
    case 0:
      return dir === 'down' ? 1 : 0;
    case 1:
      if (dir === 'up') return 0;
      if (dir === 'right') return 2;
      if (dir === 'down') return 3;
      return 1;
    case 2:
      if (dir === 'up') return 0;
      if (dir === 'left') return 1;
      if (dir === 'down') return 4;
      return 2;
    case 3:
      if (dir === 'up') return 1;
      if (dir === 'right') return 4;
      if (dir === 'down') return 5;
      return 3;
    case 4:
      if (dir === 'up') return 2;
      if (dir === 'left') return 3;
      if (dir === 'down') return 8;
      return 4;
    case 5:
      if (dir === 'up') return 3;
      if (dir === 'right') return 6;
      return 5;
    case 6:
      if (dir === 'up') return 3;
      if (dir === 'left') return 5;
      if (dir === 'right') return 7;
      return 6;
    case 7:
      if (dir === 'up') return 4;
      if (dir === 'left') return 6;
      if (dir === 'right') return 8;
      return 7;
    case 8:
      if (dir === 'up') return 4;
      if (dir === 'left') return 7;
      return 8;
    default:
      return 0;
  }
}

export default function TrainingCamp({
  teamId,
  roster,
  playerOveralls: initialOveralls,
  playerStamina: initialStamina,
  playerRatingDeltas: initialRatingDeltas,
  sentIds,
  onCompleteSession,
  onRecall,
  onRestSquad,
  onClose,
  musicMuted: externalMusicMuted,
  onToggleMusicMute,
  onSkipSong,
}: TrainingCampProps) {
  const isMobile = useIsMobile();
  const trainingRootRef = useRef<HTMLDivElement>(null);
  const sharedInputRef = useRef<InputSnapshot>(createInitialInputSnapshot());
  const touchRef = useRef(createTouchState());
  const showTouchControls = useTouchMode(touchRef);

  const findPlayerById = useCallback(
    (id: string): RosterPlayer =>
      roster.find((p) => p.id === id) ?? roster[0],
    [roster],
  );

  const startLevel = 1;
  const startScore = 0;
  const persistenceEnabled = false;
  const autoStartPending = false;

  const levelStartScoreRef = useRef(startScore);
  const prevLevelRef = useRef(startLevel);
  const runWonRef = useRef(false);

  const [gameState, setGameState] = useState<GameState>({
    status: 'START',
    score: startScore,
    level: startLevel,
  });

  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  const [gameKey, setGameKey] = useState(0);
  const [selectedTeam] = useState<TeamId>(teamId);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>(
    roster[0]?.id ?? '',
  );
  const [cardSelectedId, setCardSelectedId] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<TrainingFilterTab>('All');
  const [sentToTrainingIds, setSentToTrainingIds] = useState<string[]>(sentIds);
  const [playerOveralls, setPlayerOveralls] = useState<Record<string, number>>(
    () => ({...initialOveralls}),
  );
  const [playerStamina, setPlayerStamina] = useState<Record<string, number>>(
    () => ({...initialStamina}),
  );
  const [playerRatingDeltas, setPlayerRatingDeltas] = useState<Record<string, number>>(
    () => ({...initialRatingDeltas}),
  );

  // Players who have completed a session this week (canonical list comes from the parent's
  // persisted weeklyTraining snapshot). They must recall before training again.
  const [completedIds, setCompletedIds] = useState<string[]>(sentIds);

  // Sync parent updates (e.g. Recall session, Rest Squad, save load) into local view state.
  // Compare the key so unrelated parent re-renders with a fresh array don't wipe an in-progress send.
  const sentIdsKey = sentIds.join('|');
  useEffect(() => {
    setCompletedIds([...sentIds]);
    setSentToTrainingIds((prev) => (prev.join('|') === sentIdsKey ? prev : [...sentIds]));
  }, [sentIdsKey]);

  useEffect(() => {
    setPlayerOveralls((prev) => ({...prev, ...initialOveralls}));
  }, [initialOveralls]);

  useEffect(() => {
    setPlayerStamina((prev) => ({...prev, ...initialStamina}));
  }, [initialStamina]);

  useEffect(() => {
    setPlayerRatingDeltas({...initialRatingDeltas});
  }, [initialRatingDeltas]);
  const [playerMedals, setPlayerMedals] = useState<
    Record<string, Record<DrillId, MedalTier>>
  >({});
  const [playerBestScores, setPlayerBestScores] = useState<
    Record<string, Record<DrillId, number>>
  >({});

  const [rosterNotice, setRosterNotice] = useState<string>('');
  const [sessionAssessment, setSessionAssessment] = useState<SessionAssessment | null>(null);
  const [isGameMenuOpen, setIsGameMenuOpen] = useState(false);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const [isDrillPickerOpen, setIsDrillPickerOpen] = useState(false);
  const [guideTab, setGuideTab] = useState<'controller' | 'keyboard' | 'drills'>('controller');
  const [sfxMuted, setSfxMuted] = useState(false);
  const [localMusicMuted, setLocalMusicMuted] = useState(false);
  const musicMuted = externalMusicMuted ?? localMusicMuted;
  const [assistOn, setAssistOn] = useState(false);
  const [hud, setHud] = useState<LiveHudSnapshot>(INITIAL_HUD);
  const [resultBanner, setResultBanner] = useState<DrillSummary | null>(null);
  const [command, setCommand] = useState<GameCommand | null>(null);
  const [gpConnected, setGpConnected] = useState(false);

  // True only while live gameplay is accepting pass/shoot input (no menu overlay open).
  const gameplayLive =
    gameState.status === 'PLAYING' &&
    !isGameMenuOpen &&
    !isHowToPlayOpen &&
    !isDrillPickerOpen;
  const gameplayLiveRef = useRef(gameplayLive);
  gameplayLiveRef.current = gameplayLive;
  const lastGamepadAPressRef = useRef(0);

  // Gamepad UI Focus states
  const [rosterFocusId, setRosterFocusId] = useState<string>('tab:All');
  const [pauseFocus, setPauseFocus] = useState<number>(0); // 0..8
  const [drillFocus, setDrillFocus] = useState<number>(0); // 0..4 drills, 5=Free Roam/Close
  const [resultFocus, setResultFocus] = useState<number>(1); // 0=Retry, 1=Next Drill
  const [victoryFocus, setVictoryFocus] = useState<number>(0); // 0=Training List

  const commandNonceRef = useRef(0);
  const resultTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const concludedRunKeyRef = useRef<number>(-1);
  const cardRefMap = useRef<Record<string, HTMLButtonElement | null>>({});
  const uiRefMap = useRef<Record<string, HTMLButtonElement | null>>({});
  const stickyBarRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const rosterFocusIdRef = useRef<string>('tab:All');
  const scrollToPlayerIdRef = useRef<string | null>(null);
  const guideScrollRef = useRef<HTMLDivElement>(null);

  const setRosterFocusBoth = useCallback((id: string) => {
    rosterFocusIdRef.current = id;
    setRosterFocusId(id);
  }, []);

  const getRosterEl = useCallback((id: string): HTMLButtonElement | null => {
    if (id.startsWith('card:')) {
      return cardRefMap.current[id.slice(5)] ?? null;
    }
    return uiRefMap.current[id] ?? null;
  }, []);

  const scrollRosterTargetIntoView = useCallback(
    (id: string, center = false) => {
      const container = scrollContainerRef.current;
      if (!container) return;
      if (!id.startsWith('card:')) {
        container.scrollTo({top: 0, behavior: 'smooth'});
        return;
      }
      const el = getRosterEl(id);
      if (!el) return;
      const cRect = container.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      const stickyH = (stickyBarRef.current?.offsetHeight ?? 118) + 28;
      if (center) {
        const delta = eRect.top - cRect.top - (cRect.height - eRect.height) / 2;
        container.scrollTo({top: Math.max(0, container.scrollTop + delta), behavior: 'smooth'});
        return;
      }
      if (eRect.top < cRect.top + stickyH) {
        const topTarget = container.scrollTop + (eRect.top - cRect.top) - stickyH;
        container.scrollTo({top: Math.max(0, topTarget), behavior: 'smooth'});
      } else if (eRect.bottom > cRect.bottom - 18) {
        const botTarget = container.scrollTop + (eRect.bottom - cRect.bottom) + 18;
        container.scrollTo({top: botTarget, behavior: 'smooth'});
      }
    },
    [getRosterEl],
  );

  const activePlayer = findPlayerById(selectedPlayerId);
  const activeOverall = playerOveralls[activePlayer.id] ?? activePlayer.baseOverall;
  const activeStamina = playerStamina[activePlayer.id] ?? 100;
  const activeMedals = playerMedals[activePlayer.id] ?? EMPTY_MEDALS();
  const activeBestScores = playerBestScores[activePlayer.id] ?? EMPTY_SCORES();
  const allowedDrills = getAllowedDrillsForPosition(activePlayer.position);

  // Keep refs fresh so session conclusion never uses stale closures
  const playerOverallsRef = useRef(playerOveralls);
  playerOverallsRef.current = playerOveralls;
  const playerBestScoresRef = useRef(playerBestScores);
  playerBestScoresRef.current = playerBestScores;
  const playerMedalsRef = useRef(playerMedals);
  playerMedalsRef.current = playerMedals;
  const playerStaminaRef = useRef(playerStamina);
  playerStaminaRef.current = playerStamina;
  const selectedPlayerIdRef = useRef(selectedPlayerId);
  selectedPlayerIdRef.current = selectedPlayerId;
  const sentIdsRef = useRef(sentToTrainingIds);
  sentIdsRef.current = sentToTrainingIds;
  const cardSelectedIdRef = useRef(cardSelectedId);
  cardSelectedIdRef.current = cardSelectedId;
  const filterTabRef = useRef(filterTab);
  filterTabRef.current = filterTab;
  const gameKeyRef = useRef(gameKey);
  gameKeyRef.current = gameKey;

  const showRosterNotice = useCallback((msg: string) => {
    setRosterNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setRosterNotice(''), 3200);
  }, []);

  // Keep DOM focus off HUD/overlay buttons during live play so gamepad A (pass)
  // or keyboard Space cannot trigger a stale button's click and open the menu.
  const blurTrainingControls = useCallback(() => {
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active !== document.body &&
      trainingRootRef.current?.contains(active) &&
      active.matches('button, [role="button"], a, input, select, textarea')
    ) {
      active.blur();
    }
  }, []);

  useEffect(() => {
    if (gameplayLive) blurTrainingControls();
  }, [gameplayLive, blurTrainingControls]);

  // When the overlay mounts, clear any focused hub button underneath it so
  // Space/Enter cannot activate the hidden control during a training session.
  useEffect(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body) {
      active.blur();
    }
  }, []);

  const handleTrainingMouseDown = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('button')) event.preventDefault();
    },
    [],
  );

  const handleTrainingClickCapture = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (event.detail !== 0) return;
      const target = event.target as HTMLElement | null;
      const btn = target?.closest('button');
      if (!btn) return;
      const gp = pollStandardGamepad();
      const gamepadAClick =
        gp.pass || performance.now() - lastGamepadAPressRef.current < 350;
      // Gamepad A / keyboard activation must never trigger a DOM button. The
      // controller loop owns those actions for gameplay, menus, and overlays.
      if (gamepadAClick) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      // During live play, also block native keyboard clicks on any focused HUD
      // button (Space = shoot, Enter = confirm); gameplay input owns them.
      if (gameplayLiveRef.current && document.activeElement === btn) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    [],
  );

  const handleTrainingClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (!gameplayLiveRef.current) return;
      const target = event.target as HTMLElement | null;
      const btn = target?.closest('button');
      if (btn && document.activeElement === btn) btn.blur();
    },
    [],
  );

  // Reset touch state safely on status / menu / mode changes
  useTouchReset(touchRef, gameState.status, showTouchControls, isGameMenuOpen);

  // Inject Rajdhani (600/700), Inter fonts, and spec focus-visible outline once
  useEffect(() => {
    const id = 'eagle-scout-fonts';
    if (!document.getElementById(id)) {
      const link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href =
        'https://fonts.googleapis.com/css2?family=Rajdhani:wght@600;700&family=Inter:wght@400;500;600;700&display=swap';
      document.head.appendChild(link);
    }
    const styleId = 'eagle-scout-card-fx';
    if (!document.getElementById(styleId)) {
      const style = document.createElement('style');
      style.id = styleId;
      style.textContent = `
        .tl-focusable:focus-visible {
          outline: 3px solid #ffe36e !important;
          outline-offset: 2px !important;
        }
      `;
      document.head.appendChild(style);
    }
  }, []);

  // Auto-scroll focused card/control (keeping it strictly below the sticky bar!) into view
  useEffect(() => {
    if (gameState.status === 'START') {
      if (scrollToPlayerIdRef.current) {
        const targetId = scrollToPlayerIdRef.current;
        scrollToPlayerIdRef.current = null;
        const focusKey = `card:${targetId}`;
        setRosterFocusBoth(focusKey);
        window.requestAnimationFrame(() => {
          scrollRosterTargetIntoView(focusKey, true);
        });
        return;
      }
      window.requestAnimationFrame(() => {
        scrollRosterTargetIntoView(rosterFocusIdRef.current, false);
      });
    }
  }, [gameState.status, rosterFocusId, setRosterFocusBoth, scrollRosterTargetIntoView]);

  useEffect(() => {
    if (gameState.level !== prevLevelRef.current) {
      prevLevelRef.current = gameState.level;
      levelStartScoreRef.current = gameStateRef.current.score;
    }
  }, [gameState.level]);

  // Tally all drills, calculate final OVR assessment (+0/+1/max +2), and drop stamina (60-79% yellow)
  // STRICTLY once when the full training session concludes!
  const finalizeTrainingSession = useCallback(() => {
    if (concludedRunKeyRef.current === gameKeyRef.current) return;
    concludedRunKeyRef.current = gameKeyRef.current;

    const pid = selectedPlayerIdRef.current;
    const p = findPlayerById(pid);
    const allowed = getAllowedDrillsForPosition(p.position);
    const pScores = playerBestScoresRef.current[pid] ?? EMPTY_SCORES();
    const pMedals = playerMedalsRef.current[pid] ?? EMPTY_MEDALS();
    const prevOvr = playerOverallsRef.current[pid] ?? p.baseOverall;

    const assessment = computeSessionAssessment(
      pid,
      allowed,
      pScores,
      pMedals,
      prevOvr,
      p.potential,
    );

    if (assessment.ratingDelta !== 0) {
      setPlayerOveralls((prev) => ({...prev, [pid]: assessment.newOverall}));
    }
    setPlayerRatingDeltas((prev) => ({...prev, [pid]: assessment.ratingDelta}));
    setPlayerStamina((prev) => ({...prev, [pid]: assessment.newStamina}));
    setSessionAssessment(assessment);
    setVictoryFocus(0);
    onCompleteSession(assessment);
  }, [onCompleteSession]);

  useEffect(() => {
    if (gameState.status === 'VICTORY') {
      runWonRef.current = true;
      finalizeTrainingSession();
      gameAudio.playVictoryFanfare();
    } else if (gameState.status === 'GAME_OVER') {
      gameAudio.playDefeatMotif();
    }
  }, [gameState.status, finalizeTrainingSession]);

  useEffect(() => {
    const canHandleBackKey = ['PLAYING', 'PAUSED'].includes(gameState.status);
    (window as unknown as Record<string, unknown>).canHandleBackKey = canHandleBackKey;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'PLAYGROUND_CAN_HANDLE_BACK_KEY',
          value: canHandleBackKey,
        },
        '*',
      );
    }
  }, [gameState.status]);

  useEffect(() => {
    return () => {
      if (resultTimerRef.current) window.clearTimeout(resultTimerRef.current);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const issueCommand = useCallback(
    (type: GameCommand['type'], drillId?: DrillId) => {
      commandNonceRef.current += 1;
      setCommand({type, drillId, nonce: commandNonceRef.current});
    },
    [],
  );

  // --- Game Init / Run Control ---
  const startRun = useCallback(
    (level: number, score: number) => {
      levelStartScoreRef.current = score;
      prevLevelRef.current = level;
      runWonRef.current = false;
      blurTrainingControls();
      Object.assign(sharedInputRef.current, createInitialInputSnapshot());
      setIsGameMenuOpen(false);
      setIsHowToPlayOpen(false);
      setIsDrillPickerOpen(false);
      setResultBanner(null);
      setSessionAssessment(null);
      setHud(INITIAL_HUD);
      setGameState((prev) => ({
        ...prev,
        status: 'PLAYING',
        level,
        score,
      }));
      setGameKey((prev) => prev + 1);
      gameAudio.playConfirmSelect();
    },
    [blurTrainingControls],
  );

  const initGame = useCallback(() => {
    startRun(1, 0);
  }, [startRun]);

  const handleOpenTeamRoster = useCallback(() => {
    setFilterTab('All');
    setCardSelectedId(null);
    setRosterFocusBoth('tab:All');
    setRosterNotice('');
    gameAudio.playConfirmSelect();
  }, [setRosterFocusBoth]);

  const handleSelectFilterTab = useCallback(
    (tab: TrainingFilterTab) => {
      setFilterTab(tab);
      setCardSelectedId(null); // Spec: tap tab -> show that group, clear selection
      setRosterFocusBoth(`tab:${tab}`);
      gameAudio.playCrispClick();
    },
    [setRosterFocusBoth],
  );

  const handleSelectCard = useCallback(
    (player: RosterPlayer) => {
      setCardSelectedId((prev) => (prev === player.id ? null : player.id));
      setSelectedPlayerId(player.id);
      setRosterFocusBoth(`card:${player.id}`);
      setRosterNotice('');
      gameAudio.playCrispClick();
    },
    [setRosterFocusBoth],
  );

  const handleTrainPlayer = useCallback(
    (player: RosterPlayer) => {
      if (completedIds.includes(player.id)) {
        gameAudio.playErrorBuzz();
        showRosterNotice(
          `${player.name} already completed training this week — recall the session to train again.`,
        );
        return;
      }
      const stam = playerStaminaRef.current[player.id] ?? 100;
      if (stam < 100) {
        gameAudio.playErrorBuzz();
        showRosterNotice(`${player.name} is tired (${stam}%) and cannot do individual training.`);
        return;
      }
      setSelectedPlayerId(player.id);
      setCardSelectedId(null);
      setSentToTrainingIds((prev) =>
        prev.includes(player.id) ? prev : [...prev, player.id],
      );
      // Fresh session tally for this training run
      setPlayerRatingDeltas((prev) => ({...prev, [player.id]: 0}));
      setPlayerMedals((prev) => ({...prev, [player.id]: EMPTY_MEDALS()}));
      setPlayerBestScores((prev) => ({...prev, [player.id]: EMPTY_SCORES()}));
      setRosterNotice('');
      startRun(1, 0);
    },
    [completedIds, showRosterNotice, startRun],
  );

  const handleRecallPlayer = useCallback(
    (playerId: string) => {
      const p = roster.find((x) => x.id === playerId);
      setSentToTrainingIds((prev) => prev.filter((id) => id !== playerId));
      setCardSelectedId(null);
      onRecall(playerId);
      gameAudio.playConfirmSelect();
      showRosterNotice(`${p?.name ?? 'Player'} recalled — training session reset.`);
    },
    [onRecall, roster, showRosterNotice],
  );

  const handleSendSelected = useCallback(() => {
    const cid = cardSelectedIdRef.current;
    if (!cid) {
      gameAudio.playErrorBuzz();
      showRosterNotice('Select a player card first.');
      return;
    }
    const p = findPlayerById(cid);
    if (sentIdsRef.current.includes(cid)) {
      gameAudio.playErrorBuzz();
      showRosterNotice(`${p.name} is already in training.`);
      return;
    }
    handleTrainPlayer(p);
  }, [handleTrainPlayer, showRosterNotice]);

  const handleRestSquad = useCallback(() => {
    const full: Record<string, number> = {};
    for (const p of roster) full[p.id] = 100;
    setPlayerStamina(full);
    onRestSquad();
    setCardSelectedId(null);
    if (rosterFocusIdRef.current === 'restSquad') {
      setRosterFocusBoth('tab:All');
    }
    setRosterNotice('Squad rested — all players back at 100% fitness!');
    gameAudio.playConfirmSelect();
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setRosterNotice(''), 2800);
  }, [roster, onRestSquad, setRosterFocusBoth]);

  const handleToggleMenu = useCallback(() => {
    blurTrainingControls();
    if (isHowToPlayOpen) {
      setIsHowToPlayOpen(false);
      return;
    }
    if (isDrillPickerOpen) {
      setIsDrillPickerOpen(false);
      gameAudio.playCrispClick();
      return;
    }
    setIsGameMenuOpen((open) => {
      if (!open) setPauseFocus(0);
      return !open;
    });
    gameAudio.playCrispClick();
  }, [blurTrainingControls, isHowToPlayOpen, isDrillPickerOpen]);

  const handleOpenDrillPicker = useCallback(() => {
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    setResultBanner(null);
    const allowed = getAllowedDrillsForPosition(activePlayer.position);
    const firstUnfinished =
      allowed.find((d) => (hud.drillMedals[d] ?? 'NONE') === 'NONE') ?? allowed[0];
    setDrillFocus(Math.max(0, DRILL_ORDER.indexOf(firstUnfinished)));
    setIsDrillPickerOpen(true);
    gameAudio.playCrispClick();
  }, [activePlayer.position, hud.drillMedals]);

  const handleConcludeNow = useCallback(() => {
    blurTrainingControls();
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    setIsDrillPickerOpen(false);
    setResultBanner(null);
    const pid = selectedPlayerIdRef.current;
    const p = findPlayerById(pid);
    const allowed = getAllowedDrillsForPosition(p.position);
    const pScores = playerBestScoresRef.current[pid] ?? EMPTY_SCORES();
    const total = allowed.reduce((acc, d) => acc + (pScores[d] ?? 0), 0);
    setGameState((prev) => ({
      ...prev,
      status: 'VICTORY',
      score: total,
      level: allowed.length,
    }));
  }, [blurTrainingControls]);

  const handleSwitchPlayer = useCallback(() => {
    const justCompletedSession = gameStateRef.current.status === 'VICTORY';
    blurTrainingControls();
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    setIsDrillPickerOpen(false);
    setResultBanner(null);
    setSessionAssessment(null);
    if (justCompletedSession) {
      scrollToPlayerIdRef.current = selectedPlayerId;
    }
    setRosterFocusBoth(`card:${selectedPlayerId}`);
    setGameState((prev) => ({...prev, status: 'START'}));
    gameAudio.playCrispClick();
  }, [blurTrainingControls, selectedPlayerId, setRosterFocusBoth]);

  const handleQuitToMenu = useCallback(() => {
    blurTrainingControls();
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    setIsDrillPickerOpen(false);
    setResultBanner(null);
    setSessionAssessment(null);
    setGameState((prev) => ({...prev, status: 'START'}));
    onClose();
  }, [blurTrainingControls, onClose]);

  const handleDrillComplete = useCallback(
    (summary: DrillSummary) => {
      // Save this drill's score & medal to the active session tally.
      // IMPORTANT: OVR does NOT increase here — only when the full session concludes!
      const pid = selectedPlayerId;
      const tierRank: Record<MedalTier, number> = {NONE: 0, BRONZE: 1, SILVER: 2, GOLD: 3};
      setPlayerMedals((prev) => {
        const cur = prev[pid] ?? EMPTY_MEDALS();
        if (tierRank[summary.medal] <= tierRank[cur[summary.drillId]]) return prev;
        return {...prev, [pid]: {...cur, [summary.drillId]: summary.medal}};
      });
      setPlayerBestScores((prev) => {
        const cur = prev[pid] ?? EMPTY_SCORES();
        if (summary.score <= cur[summary.drillId]) return prev;
        return {...prev, [pid]: {...cur, [summary.drillId]: summary.score}};
      });

      setResultBanner(summary);
      setResultFocus(summary.passed ? 1 : 0);
      if (resultTimerRef.current) window.clearTimeout(resultTimerRef.current);
      resultTimerRef.current = window.setTimeout(() => {
        setResultBanner(null);
      }, 9500);
    },
    [selectedPlayerId],
  );

  const handleToggleSfx = useCallback(() => {
    const next = gameAudio.toggleMute();
    setSfxMuted(next);
  }, []);

  const handleToggleMusic = useCallback(() => {
    if (onToggleMusicMute) {
      onToggleMusicMute();
    } else {
      setLocalMusicMuted((m) => !m);
    }
    gameAudio.playCrispClick();
  }, [onToggleMusicMute]);

  const handleSkipSong = useCallback(() => {
    onSkipSong?.();
    gameAudio.playCrispClick();
  }, [onSkipSong]);

  const handleToggleAssist = useCallback(() => {
    setAssistOn((a) => !a);
    gameAudio.playCrispClick();
  }, []);

  const handleStartSelectedDrill = useCallback(
    (drillId: DrillId) => {
      if (!isDrillAllowedForPosition(drillId, activePlayer.position)) {
        gameAudio.playErrorBuzz();
        return;
      }
      setIsDrillPickerOpen(false);
      setIsGameMenuOpen(false);
      setIsHowToPlayOpen(false);
      setResultBanner(null);
      issueCommand('startDrill', drillId);
    },
    [activePlayer.position, issueCommand],
  );

  const nextUnfinishedDrill =
    allowedDrills.find((d) => (hud.drillMedals[d] ?? 'NONE') === 'NONE') ??
    allowedDrills[0];

  // --- CENTRALIZED UNIVERSAL GAMEPAD & ESCAPE MENU NAVIGATION LOOP ---
  const uiRef = useRef({
    status: gameState.status,
    isGameMenuOpen,
    isHowToPlayOpen,
    isDrillPickerOpen,
    resultBanner,
    selectedTeam,
    selectedPlayerId,
    activePlayer,
    guideTab,
    pauseFocus,
    drillFocus,
    resultFocus,
    victoryFocus,
    roster,
    nextUnfinishedDrill,
    hudActiveMode: hud.activeMode,
    gpConnected,
    initGame,
    handleOpenTeamRoster,
    handleSelectFilterTab,
    handleTrainPlayer,
    handleSendSelected,
    handleRestSquad,
    handleToggleMenu,
    handleOpenDrillPicker,
    handleConcludeNow,
    handleSwitchPlayer,
    handleQuitToMenu,
    handleToggleSfx,
    handleToggleMusic,
    handleSkipSong,
    handleToggleAssist,
    handleStartSelectedDrill,
    getRosterEl,
    setRosterFocusBoth,
    scrollRosterTargetIntoView,
    issueCommand,
  });
  uiRef.current = {
    status: gameState.status,
    isGameMenuOpen,
    isHowToPlayOpen,
    isDrillPickerOpen,
    resultBanner,
    selectedTeam,
    selectedPlayerId,
    activePlayer,
    guideTab,
    pauseFocus,
    drillFocus,
    resultFocus,
    victoryFocus,
    roster,
    nextUnfinishedDrill,
    hudActiveMode: hud.activeMode,
    gpConnected,
    initGame,
    handleOpenTeamRoster,
    handleSelectFilterTab,
    handleTrainPlayer,
    handleSendSelected,
    handleRestSquad,
    handleToggleMenu,
    handleOpenDrillPicker,
    handleConcludeNow,
    handleSwitchPlayer,
    handleQuitToMenu,
    handleToggleSfx,
    handleToggleMusic,
    handleSkipSong,
    handleToggleAssist,
    handleStartSelectedDrill,
    getRosterEl,
    setRosterFocusBoth,
    scrollRosterTargetIntoView,
    issueCommand,
  };

  useEffect(() => {
    let raf = 0;
    let prev = pollStandardGamepad();
    let prevEsc = false;
    let holdDir: 'up' | 'down' | 'left' | 'right' | null = null;
    let holdTimer = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      const gp = pollStandardGamepad();
      const u = uiRef.current;

      if (gp.connected !== u.gpConnected) {
        setGpConnected(gp.connected);
      }

      const escNow = Boolean(sharedInputRef.current.actions.cancel);
      const escPressed = escNow && !prevEsc;
      prevEsc = escNow;
      if (escPressed) {
        if (u.isHowToPlayOpen) {
          setIsHowToPlayOpen(false);
          gameAudio.playCrispClick();
        } else if (u.isDrillPickerOpen) {
          setIsDrillPickerOpen(false);
          gameAudio.playCrispClick();
        } else if (u.isGameMenuOpen) {
          setIsGameMenuOpen(false);
          gameAudio.playCrispClick();
        } else if (u.status === 'START') {
          u.handleQuitToMenu();
        }
      }

      const aPressed = gp.pass && !prev.pass;
      if (gp.pass) lastGamepadAPressRef.current = performance.now();
      const bPressed = gp.shot && !prev.shot;
      const xPressed = gp.lob && !prev.lob;
      const yPressed = gp.interact && !prev.interact;
      const lbPressed = gp.lb && !prev.lb;
      const rbPressed = gp.rb && !prev.rb;
      const startPressed = gp.pause && !prev.pause;

      const curDir: 'up' | 'down' | 'left' | 'right' | null = gp.navUp
        ? 'up'
        : gp.navDown
          ? 'down'
          : gp.navLeft
            ? 'left'
            : gp.navRight
              ? 'right'
              : null;
      let navEvent: 'up' | 'down' | 'left' | 'right' | null = null;
      if (curDir) {
        if (curDir !== holdDir) {
          holdDir = curDir;
          holdTimer = 0.36;
          navEvent = curDir;
        } else {
          holdTimer -= dt;
          if (holdTimer <= 0) {
            holdTimer = 0.14;
            navEvent = curDir;
          }
        }
      } else {
        holdDir = null;
        holdTimer = 0;
      }

      // 1. Controls & Guide Overlay (topmost z-50)
      if (u.isHowToPlayOpen) {
        const idx = GUIDE_TABS.indexOf(u.guideTab);
        if (lbPressed || navEvent === 'left') {
          setGuideTab(GUIDE_TABS[(idx + GUIDE_TABS.length - 1) % GUIDE_TABS.length]);
          gameAudio.playCrispClick();
        } else if (rbPressed || navEvent === 'right') {
          setGuideTab(GUIDE_TABS[(idx + 1) % GUIDE_TABS.length]);
          gameAudio.playCrispClick();
        } else if (navEvent === 'down' && guideScrollRef.current) {
          guideScrollRef.current.scrollTop += 64;
        } else if (navEvent === 'up' && guideScrollRef.current) {
          guideScrollRef.current.scrollTop -= 64;
        } else if (aPressed || bPressed || startPressed) {
          setIsHowToPlayOpen(false);
          gameAudio.playCrispClick();
        }
      }
      // 2. Select Training Session (Drill Picker) Overlay (clean 2x3 grid for 6 drills)
      else if (u.isDrillPickerOpen) {
        const count = DRILL_ORDER.length;
        if (navEvent) {
          setDrillFocus((f) => {
            if (f === count) return navEvent === 'up' ? count - 2 : count;
            if (navEvent === 'left') return f % 2 === 1 ? f - 1 : f;
            if (navEvent === 'right') return f % 2 === 0 && f + 1 < count ? f + 1 : f;
            if (navEvent === 'up') return f >= 2 ? f - 2 : f;
            if (navEvent === 'down') {
              if (f + 2 < count) return f + 2;
              return count;
            }
            return f;
          });
          gameAudio.playCrispClick();
        } else if (bPressed || yPressed || startPressed) {
          setIsDrillPickerOpen(false);
          gameAudio.playCrispClick();
        } else if (aPressed) {
          if (u.drillFocus < count) {
            u.handleStartSelectedDrill(DRILL_ORDER[u.drillFocus]);
          } else {
            setIsDrillPickerOpen(false);
            if (u.hudActiveMode !== 'free') u.issueCommand('exitDrill');
            gameAudio.playCrispClick();
          }
        }
      }
      // 3. Game Menu (Pause) Overlay
      else if (u.isGameMenuOpen) {
        if (startPressed || bPressed) {
          setIsGameMenuOpen(false);
          gameAudio.playCrispClick();
        } else if (navEvent) {
          setPauseFocus((f) => movePauseFocus(f, navEvent!));
          gameAudio.playCrispClick();
        } else if (aPressed) {
          switch (u.pauseFocus) {
            case 0:
              setIsGameMenuOpen(false);
              gameAudio.playCrispClick();
              break;
            case 1:
              u.handleOpenDrillPicker();
              break;
            case 2:
              u.handleConcludeNow();
              break;
            case 3:
              u.handleSwitchPlayer();
              break;
            case 4:
              setIsHowToPlayOpen(true);
              gameAudio.playCrispClick();
              break;
            case 5:
              u.handleToggleSfx();
              break;
            case 6:
              u.handleToggleMusic();
              break;
            case 7:
              u.handleSkipSong();
              break;
            case 8:
              u.handleToggleAssist();
              break;
          }
        }
      }
      // 4. START: Scrollable Training List for the chosen nation's real squad
      else if (u.status === 'START') {
        {
          // Full spatial gamepad navigation across EVERY control on the Training List:
          // Back to Central / Rest Squad -> Send to Training (when enabled) ->
          // Filter Tabs (All, GK, Defenders, Midfielders, Forwards) ->
          // Grouped player cards (GK, Defenders, Midfielders, Forwards) -> IN TRAINING cards!
          const squad = u.roster;
          const sentSet = new Set(sentIdsRef.current);
          const tab = filterTabRef.current;
          const tabs: TrainingFilterTab[] = ['All', 'GK', 'Defenders', 'Midfielders', 'Forwards'];
          const anyTired = squad.some((p) => (playerStaminaRef.current[p.id] ?? 100) < 100);
          const selId = cardSelectedIdRef.current;
          const canSend =
            selId !== null &&
            !sentSet.has(selId) &&
            (playerStaminaRef.current[selId] ?? 100) >= 100;

          const buildVisualRows = (): string[][] => {
            const rows: string[][] = [];
            rows.push(anyTired ? ['changeTeam', 'restSquad'] : ['changeTeam']);
            if (canSend) rows.push(['send']);
            rows.push(tabs.map((t) => `tab:${t}`));

            const groupCardRows = (players: RosterPlayer[]) => {
              if (players.length === 0) return;
              const items = players.map((p) => {
                const el = u.getRosterEl(`card:${p.id}`);
                const rect = el?.getBoundingClientRect();
                return {
                  id: `card:${p.id}`,
                  top: rect ? rect.top : 0,
                  left: rect ? rect.left : 0,
                };
              });
              const subRows: typeof items[] = [];
              for (const item of items) {
                const lastRow = subRows[subRows.length - 1];
                if (lastRow && Math.abs(item.top - lastRow[0].top) <= 18) {
                  lastRow.push(item);
                } else {
                  subRows.push([item]);
                }
              }
              for (const sr of subRows) {
                sr.sort((a, b) => a.left - b.left);
                rows.push(sr.map((it) => it.id));
              }
            };

            const groups: TrainingFilterTab[] =
              tab === 'All' ? ['GK', 'Defenders', 'Midfielders', 'Forwards'] : [tab];
            for (const g of groups) {
              groupCardRows(
                squad.filter((p) => !sentSet.has(p.id) && getPositionGroup(p.position) === g),
              );
            }
            groupCardRows(squad.filter((p) => sentSet.has(p.id)));
            return rows;
          };

          if (lbPressed || rbPressed) {
            const cur = tabs.indexOf(tab);
            const nextIdx = rbPressed
              ? (cur + 1) % tabs.length
              : (cur + tabs.length - 1) % tabs.length;
            u.handleSelectFilterTab(tabs[nextIdx]);
          } else if (navEvent) {
            const rows = buildVisualRows();
            let curR = -1;
            let curC = -1;
            const curId = rosterFocusIdRef.current;
            for (let r = 0; r < rows.length; r++) {
              const c = rows[r].indexOf(curId);
              if (c !== -1) {
                curR = r;
                curC = c;
                break;
              }
            }
            if (curR === -1) {
              const fallback = rows[0]?.[0] ?? 'tab:All';
              u.setRosterFocusBoth(fallback);
              gameAudio.playCrispClick();
            } else {
              let nextId: string | null = null;
              if (navEvent === 'left' && curC > 0) {
                nextId = rows[curR][curC - 1];
              } else if (navEvent === 'right' && curC < rows[curR].length - 1) {
                nextId = rows[curR][curC + 1];
              } else if (navEvent === 'up' || navEvent === 'down') {
                const targetR = navEvent === 'up' ? curR - 1 : curR + 1;
                if (targetR >= 0 && targetR < rows.length) {
                  const targetRow = rows[targetR];
                  if (targetRow.length === 1) {
                    nextId = targetRow[0];
                  } else {
                    const curEl = u.getRosterEl(curId);
                    const curRect = curEl?.getBoundingClientRect();
                    const curCenterX = curRect
                      ? curRect.left + curRect.width / 2
                      : 0;
                    let bestIdx = 0;
                    let bestDist = Infinity;
                    for (let i = 0; i < targetRow.length; i++) {
                      const tEl = u.getRosterEl(targetRow[i]);
                      const tRect = tEl?.getBoundingClientRect();
                      const tCenterX = tRect
                        ? tRect.left + tRect.width / 2
                        : 0;
                      const d = Math.abs(tCenterX - curCenterX);
                      if (d < bestDist) {
                        bestDist = d;
                        bestIdx = i;
                      }
                    }
                    nextId = targetRow[bestIdx];
                  }
                }
              }
              if (nextId && nextId !== curId) {
                u.setRosterFocusBoth(nextId);
                u.scrollRosterTargetIntoView(nextId, false);
                gameAudio.playCrispClick();
              }
            }
          } else if (bPressed) {
            setCardSelectedId(null);
            u.handleQuitToMenu();
            gameAudio.playCrispClick();
          } else if (yPressed || startPressed) {
            u.handleSendSelected();
          } else if (aPressed) {
            const curId = rosterFocusIdRef.current;
            if (curId === 'changeTeam') {
              setCardSelectedId(null);
              u.handleQuitToMenu();
              gameAudio.playCrispClick();
            } else if (curId === 'restSquad') {
              u.handleRestSquad();
            } else if (curId === 'send') {
              u.handleSendSelected();
            } else if (curId.startsWith('tab:')) {
              u.handleSelectFilterTab(curId.slice(4) as TrainingFilterTab);
            } else if (curId.startsWith('card:')) {
              const pid = curId.slice(5);
              const p = squad.find((item) => item.id === pid);
              if (p) {
                if (sentSet.has(pid)) {
                  u.handleTrainPlayer(p);
                } else if (cardSelectedIdRef.current === pid) {
                  u.handleTrainPlayer(p);
                } else {
                  setCardSelectedId(pid);
                  setSelectedPlayerId(pid);
                  setRosterNotice('');
                  gameAudio.playCrispClick();
                }
              }
            }
          }
        }
      }
      // 5. Camp Concluded / Assessment Overlay
      else if (u.status === 'VICTORY') {
        if (aPressed || bPressed || startPressed) {
          u.handleSwitchPlayer();
        }
      }
      // 6. Game Over Overlay
      else if (u.status === 'GAME_OVER') {
        if (aPressed || startPressed) u.initGame();
        else if (bPressed) u.handleQuitToMenu();
      }
      // 7. Active Playing State
      else if (u.status === 'PLAYING') {
        if (startPressed) {
          u.handleToggleMenu();
        } else if (u.resultBanner) {
          if (navEvent === 'left') {
            setResultFocus(0);
            gameAudio.playCrispClick();
          } else if (navEvent === 'right') {
            setResultFocus(1);
            gameAudio.playCrispClick();
          } else if (xPressed) {
            const id = u.resultBanner.drillId;
            setResultBanner(null);
            u.issueCommand('startDrill', id);
          } else if (yPressed) {
            setResultBanner(null);
            u.issueCommand('startDrill', u.nextUnfinishedDrill);
          } else if (bPressed) {
            setResultBanner(null);
            gameAudio.playCrispClick();
          } else if (aPressed) {
            const id = u.resultFocus === 0 ? u.resultBanner.drillId : u.nextUnfinishedDrill;
            setResultBanner(null);
            u.issueCommand('startDrill', id);
          }
        }
      }

      prev = gp;
      raf = window.requestAnimationFrame(step);
    };

    raf = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(raf);
  }, []);

  const profile = TEAM_PROFILES[selectedTeam];
  const isMusicPlaying =
    ['PLAYING', 'PAUSED', 'LEVEL_COMPLETE'].includes(gameState.status) &&
    !isGameMenuOpen;

  const completedCount = allowedDrills.filter(
    (d) => (hud.drillMedals[d] ?? 'NONE') !== 'NONE',
  ).length;
  const gamepadActive = gpConnected || hud.gamepadConnected;
  const interactHint = gamepadActive ? 'Y' : 'E';
  const currentSquad = roster;

  return (
    <div
      ref={trainingRootRef}
      onMouseDown={handleTrainingMouseDown}
      onClickCapture={handleTrainingClickCapture}
      onClick={handleTrainingClick}
      className="fixed inset-0 z-50 overflow-hidden touch-none flex flex-col text-white select-none"
      style={{backgroundColor: TOKENS.page, fontFamily: THEME.bodyFont}}>
      <BackgroundMusic
        url={getConfig('backgroundMusicUrl')}
        isPlaying={isMusicPlaying}
        isMuted={musicMuted}
        volume={getConfig('defaultMusicVolume')}
      />

      {/* COMPACT TOP HUD HEADER (<= 56px landscape / max 2 rows portrait, 0 overflow at 360px) */}
      {gameState.status === 'PLAYING' && (
        <header
          className="w-full max-w-full overflow-x-hidden flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1 px-2 sm:px-3 py-1.5 z-20 shrink-0 border-b border-white/10"
          style={{backgroundColor: 'rgba(27, 32, 43, 0.88)', fontFamily: TOKENS.font}}>
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <div
              className="px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-bold tracking-wide whitespace-nowrap border border-white/20"
              style={{
                backgroundColor: profile.kitPrimary,
                color: selectedTeam === 'usa' ? '#172e63' : '#ffffff',
              }}>
              {activePlayer.name.split(' ')[1] ?? activePlayer.name}{' '}
              <span className="opacity-85">· {activePlayer.position}</span>
            </div>
            <div
              className="px-1.5 py-0.5 rounded-full text-[11px] sm:text-xs font-bold whitespace-nowrap"
              style={{backgroundColor: TOKENS.yellow, color: TOKENS.cardText}}>
              OVR {activeOverall}
              <span className="max-[420px]:hidden opacity-75">/{activePlayer.potential}</span>
            </div>
            <div
              className="px-1.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap"
              style={{
                backgroundColor: activeStamina >= 100 ? TOKENS.green : '#eab308',
                color: TOKENS.cardText,
              }}>
              {activeStamina}%
            </div>
            <div className="px-1.5 py-0.5 rounded-full bg-white/10 text-[11px] sm:text-xs font-semibold whitespace-nowrap">
              <span className="max-[400px]:hidden text-slate-300 mr-1">SCORE</span>
              <span style={{color: TOKENS.yellow}} className="font-bold">
                {gameState.score}
              </span>
            </div>
            <div className="px-1.5 py-0.5 rounded-full bg-white/10 text-[11px] sm:text-xs font-semibold whitespace-nowrap">
              <span className="text-[#22c55e] font-bold">
                {completedCount}/{allowedDrills.length}
              </span>
            </div>
            {gamepadActive && (
              <div className="px-1.5 py-0.5 rounded-full bg-sky-500/25 border border-sky-400/50 text-[10px] font-bold text-sky-200 whitespace-nowrap flex items-center gap-1">
                <Gamepad size={11} />
                <span className="max-[430px]:hidden">PAD</span>
              </div>
            )}
            {hud.activeMode !== 'free' && (
              <div className="flex flex-wrap items-center gap-1 min-w-0">
                <div
                  className="px-1.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap text-slate-950"
                  style={{backgroundColor: DRILL_STATIONS[hud.activeMode].accentColor}}>
                  {DRILL_STATIONS[hud.activeMode].shortLabel}{' '}
                  {hud.drillProgress}/{hud.drillTarget}
                </div>
                <div
                  className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${
                    hud.drillTimer < 10 ? 'bg-[#bb2f38] text-white' : 'bg-slate-800/90 text-white'
                  }`}>
                  {formatTime(hud.drillTimer)}
                </div>
                {hud.activeMode === 'dribble' && (
                  <div
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                      hud.conesClipped > 0
                        ? 'bg-[#bb2f38] text-white'
                        : 'bg-[#22c55e]/85 text-[#14351f]'
                    }`}>
                    {hud.conesClipped > 0 ? `Cones: ${hud.conesClipped}` : 'Clean'}
                  </div>
                )}
                {hud.activeMode === 'passing' && hud.passingPhase !== 'ready' && (
                  <div
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                      hud.passingPhase === 'retrieve'
                        ? 'bg-[#ffe36e] text-[#2b2208]'
                        : hud.passingPhase === 'returnSpot'
                          ? 'bg-sky-500 text-slate-950'
                          : 'bg-slate-700 text-slate-100'
                    }`}>
                    {hud.passingPhase === 'retrieve'
                      ? 'Chase Ball'
                      : hud.passingPhase === 'returnSpot'
                        ? 'Return to Spot'
                        : 'Pass Away'}
                  </div>
                )}
                {hud.activeMode === 'shooting' && (
                  <>
                    <div className="px-1.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap bg-sky-600/90 text-white">
                      {hud.shootYardage} Yds
                    </div>
                    <div className="px-1.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap bg-[#25489c] border border-white/30 text-white">
                      Targets {hud.shootPanelsHit}/4
                    </div>
                    {hud.shootTargetLocked && (
                      <div className="px-1.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap bg-[#22c55e] text-[#14351f]">
                        LOCKED
                      </div>
                    )}
                  </>
                )}
                {hud.activeMode === 'longPass' && (
                  <>
                    <div className="px-1.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap bg-slate-800/90 text-[#ffe36e]">
                      {hud.longPassDistanceM}m
                    </div>
                    <div
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                        hud.longPassTooClose
                          ? 'bg-[#bb2f38] text-white'
                          : hud.longPassPhase === 'return'
                            ? 'bg-[#22c55e] text-[#14351f]'
                            : 'bg-sky-600/90 text-white'
                      }`}>
                      {hud.longPassTooClose
                        ? `Too Close (<${hud.longPassMinDistM}m)`
                        : hud.longPassPhase === 'return'
                          ? 'Return Pass'
                          : hud.longPassPhase === 'incoming'
                            ? 'Receive Ball'
                            : 'Coach Backing Up'}
                    </div>
                  </>
                )}
                {hud.activeMode === 'heading' && (
                  <div
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                      hud.headingPhase === 'incoming'
                        ? 'bg-purple-600 text-white'
                        : 'bg-slate-700 text-slate-100'
                    }`}>
                    {hud.headingPhase === 'incoming'
                      ? hud.headingCrossPace === 'fast'
                        ? 'Fast Cross'
                        : 'High Cross'
                      : hud.headingPhase === 'flight'
                        ? 'Shot Away!'
                        : 'Corner Ready'}
                  </div>
                )}
                {hud.activeMode === 'gkSave' && (
                  <>
                    <div className="px-1.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap bg-[#22c55e] text-[#14351f]">
                      Saves {hud.gkSaves}
                    </div>
                    <div className="px-1.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap bg-[#bb2f38] text-white">
                      In {hud.gkConceded}
                    </div>
                    <div
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                        hud.gkPhase === 'cannonPrep'
                          ? 'bg-[#ffe36e] text-[#2b2208]'
                          : hud.gkPhase === 'coachWindup'
                            ? 'bg-sky-500 text-slate-950'
                            : 'bg-slate-700 text-slate-100'
                      }`}>
                      {hud.gkPhase === 'cannonPrep'
                        ? 'CANNON!'
                        : hud.gkPhase === 'coachWindup'
                          ? 'COACH!'
                          : hud.gkPhase === 'rest'
                            ? 'REST'
                            : 'SAVE!'}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleToggleMenu}
            data-testid="menu-button"
            className="shrink-0 min-h-[34px] px-3 py-1 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-bold tracking-wide transition-colors flex items-center gap-1.5">
            <span>{gamepadActive ? 'Menu [Start]' : 'Menu'}</span>
          </button>
        </header>
      )}

      {/* MAIN 3D VIEWPORT */}
      <div className="flex-1 w-full min-h-0 relative bg-slate-900 overflow-hidden">
        {gameState.status !== 'START' && <Game
          key={gameKey}
          gameState={gameState}
          setGameState={setGameState}
          gameStateRef={gameStateRef}
          externalInputRef={sharedInputRef}
          touchRef={touchRef}
          teamId={selectedTeam}
          activePlayer={activePlayer}
          currentOverall={activeOverall}
          initialMedals={activeMedals}
          initialBestScores={activeBestScores}
          isGameMenuOpen={isGameMenuOpen}
          isHowToPlayOpen={isHowToPlayOpen}
          isDrillPickerOpen={isDrillPickerOpen}
          isResultBannerOpen={Boolean(resultBanner)}
          assistOn={assistOn}
          command={command}
          onHudUpdate={setHud}
          onDrillComplete={handleDrillComplete}
          onOpenDrillPicker={handleOpenDrillPicker}
          onRequestMenuToggle={handleToggleMenu}
          exitChat={async () => {}}
        />}

        {/* Slim Coach Feedback Banner & Station Proximity / Quick Select Prompt */}
        {gameState.status === 'PLAYING' &&
          !isGameMenuOpen &&
          !isHowToPlayOpen &&
          !isDrillPickerOpen && (
            <div className="absolute top-2 inset-x-0 px-3 flex flex-col items-center gap-1.5 pointer-events-none z-20">
              <div
                className={`max-w-md px-3 py-1 rounded-full backdrop-blur-sm border text-[11px] sm:text-xs font-medium text-center shadow-md ${
                  hud.coachTone === 'positive'
                    ? 'bg-[#14351f]/88 border-[#22c55e]/70 text-emerald-100'
                    : hud.coachTone === 'warn'
                      ? 'bg-[#3b151a]/90 border-[#f07078]/70 text-rose-100'
                      : 'bg-[#1b202b]/82 border-white/20 text-slate-100'
                }`}>
                <span
                  className="font-bold uppercase tracking-wide mr-1.5"
                  style={{color: TOKENS.yellow}}>
                  {profile.coachName}:
                </span>
                {hud.coachMessage}
              </div>

              {hud.activeMode === 'free' && !resultBanner && (
                hud.nearbyStation ? (
                  <button
                    type="button"
                    onClick={() => issueCommand('startDrill', hud.nearbyStation!)}
                    className="pointer-events-auto px-3.5 py-1.5 rounded-full text-xs font-bold tracking-wide shadow-lg transition-colors flex items-center gap-1.5"
                    style={{
                      backgroundColor: TOKENS.yellow,
                      color: TOKENS.cardText,
                      fontFamily: TOKENS.font,
                    }}>
                    <Play size={14} />
                    <span>
                      Start {DRILL_STATIONS[hud.nearbyStation].label}
                      {!showTouchControls && ` [${interactHint}]`}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleOpenDrillPicker}
                    className="pointer-events-auto px-3 py-1 rounded-full bg-[#1b202b]/90 hover:bg-slate-800 border border-white/25 text-[#ffe36e] text-xs font-bold tracking-wide shadow-md transition-colors flex items-center gap-1.5"
                    style={{fontFamily: TOKENS.font}}>
                    <Play size={12} />
                    <span>
                      Select Drill{!showTouchControls && ` [${interactHint}]`}
                    </span>
                  </button>
                )
              )}

              {hud.activeMode !== 'free' && (
                <div className="pointer-events-auto flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => issueCommand('restartDrill', hud.activeMode as DrillId)}
                    className="px-2.5 py-0.5 rounded-full bg-[#1b202b]/85 hover:bg-slate-800 border border-white/25 text-white text-[10px] font-bold">
                    Restart Drill
                  </button>
                  <button
                    type="button"
                    onClick={() => issueCommand('exitDrill')}
                    className="px-2.5 py-0.5 rounded-full bg-[#1b202b]/85 hover:bg-slate-800 border border-white/25 text-slate-200 text-[10px] font-bold">
                    Free Roam
                  </button>
                </div>
              )}

              {/* Compact Drill Result Banner (NO premature OVR change — tallied when session concludes!) */}
              {resultBanner && (
                <div
                  className="pointer-events-auto mt-1 w-full max-w-sm rounded-xl border border-white/25 shadow-2xl p-3 flex flex-col gap-2"
                  style={{backgroundColor: TOKENS.panel, fontFamily: TOKENS.font}}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-bold uppercase tracking-wide text-white">
                      {resultBanner.label}
                    </div>
                    <div
                      className="px-2 py-0.5 rounded-full text-[11px] font-bold text-[#2b2208]"
                      style={{backgroundColor: medalColor(resultBanner.medal)}}>
                      {resultBanner.medal === 'NONE' ? 'TRY AGAIN' : resultBanner.medal}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-200">
                    <span>
                      Score:{' '}
                      <strong style={{color: TOKENS.yellow}}>{resultBanner.score}</strong>
                    </span>
                    <span>
                      {resultBanner.drillId === 'gkSave' ? 'Saves:' : 'Hits:'}{' '}
                      <strong>
                        {resultBanner.progress}/{resultBanner.target}
                      </strong>
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-300 bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-center">
                    {completedCount}/{allowedDrills.length} drills recorded · OVR is assessed when training concludes
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setResultBanner(null);
                        issueCommand('startDrill', resultBanner.drillId);
                      }}
                      className={`flex-1 min-h-[36px] rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-all ${
                        gamepadActive && resultFocus === 0 ? FOCUS_RING : ''
                      }`}>
                      Retry{gamepadActive && ' [X]'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setResultBanner(null);
                        issueCommand('startDrill', nextUnfinishedDrill);
                      }}
                      className={`flex-1 min-h-[36px] rounded-lg text-[#14351f] text-xs font-bold transition-all ${
                        gamepadActive && resultFocus === 1 ? FOCUS_RING : ''
                      }`}
                      style={{backgroundColor: TOKENS.green}}>
                      Next Drill{gamepadActive && ' [Y]'}
                    </button>
                  </div>
                  {gamepadActive && (
                    <div className="text-[10px] text-slate-400 text-center">
                      A Select · B Free Roam
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

        {/* Shot Charge Bar & Action Technique Toast (Clear of mobile touch corners) */}
        {gameState.status === 'PLAYING' &&
          !isGameMenuOpen &&
          !isHowToPlayOpen &&
          !isDrillPickerOpen && (
            <div
              className="absolute left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 pointer-events-none z-20"
              style={{
                bottom: showTouchControls
                  ? 'calc(185px + env(safe-area-inset-bottom, 0px))'
                  : '38px',
              }}>
              {hud.lastActionLabel && !hud.isChargingShot && (
                <div
                  className={`px-2.5 py-0.5 rounded-full border text-[10px] font-black tracking-wider shadow-md ${
                    hud.lastActionLabel.startsWith('-')
                      ? 'bg-[#3b151a]/92 border-[#f07078] text-[#f07078]'
                      : 'bg-[#1b202b]/88 border-[#ffe36e]/65 text-[#ffe36e]'
                  }`}>
                  {hud.lastActionLabel}
                </div>
              )}
              {hud.volleyBuffered && !hud.isChargingShot && (
                <div className="px-3 py-0.5 rounded-full border border-[#ffe36e] bg-[#1b202b]/92 text-[#ffe36e] text-[10px] font-black tracking-wider shadow-lg">
                  VOLLEY BUFFERED
                </div>
              )}
              {hud.headerReady && !hud.isChargingShot && hud.trapSurface !== 'HEADER' && (
                <div className="px-3 py-0.5 rounded-full border border-fuchsia-300 bg-purple-900/90 text-fuchsia-100 text-[10px] font-black tracking-wider shadow-lg">
                  {gamepadActive
                    ? 'HEAD IT · B Shoot / A Pass / X Clear'
                    : 'HEAD IT · Space Shoot / J Pass / L Clear'}
                </div>
              )}
              {hud.trapSurface !== 'NONE' && !hud.isChargingShot && (
                <div
                  className={`px-2.5 py-0.5 rounded-full border text-[10px] font-black tracking-wider shadow-md ${
                    hud.trapSurface === 'HEADER'
                      ? 'bg-fuchsia-900/90 border-fuchsia-300 text-fuchsia-100'
                      : hud.trapSurface === 'SPRINT'
                        ? 'bg-orange-950/90 border-orange-400 text-orange-200'
                        : hud.trapSurface === 'CHEST'
                          ? 'bg-sky-950/90 border-sky-400 text-sky-200'
                          : hud.trapSurface === 'THIGH'
                            ? 'bg-violet-950/90 border-violet-400 text-violet-200'
                            : 'bg-emerald-950/90 border-emerald-400 text-emerald-200'
                  }`}>
                  {hud.trapSurface === 'HEADER'
                    ? 'AERIAL HEADER'
                    : hud.trapSurface === 'CHEST'
                      ? 'CHEST TRAP'
                      : hud.trapSurface === 'THIGH'
                        ? 'THIGH CUSHION'
                        : hud.trapSurface === 'FOOT'
                          ? 'FOOT TRAP'
                          : 'SPRINT TOUCH'}
                </div>
              )}
              {hud.dribbleState !== 'NONE' && !hud.isChargingShot && hud.trapSurface === 'NONE' && (
                <div
                  className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold tracking-wider ${
                    hud.dribbleState === 'CUT'
                      ? 'bg-amber-950/85 border-[#ffe36e]/60 text-[#ffe36e]'
                      : hud.dribbleState === 'CLOSE CONTROL'
                        ? 'bg-violet-950/85 border-violet-400/60 text-violet-200'
                        : hud.dribbleState === 'SPRINT KNOCK-ON'
                          ? 'bg-[#14351f]/90 border-[#22c55e]/70 text-emerald-200'
                          : 'bg-sky-950/80 border-sky-400/50 text-sky-200'
                  }`}>
                  {hud.dribbleState === 'CLOSE CONTROL'
                    ? 'CLOSE · SOLE ROLL'
                    : hud.dribbleState === 'CONTROL SPRINT'
                      ? 'CONTROL · INSTEP'
                      : hud.dribbleState === 'SPRINT KNOCK-ON'
                        ? 'KNOCK-ON · LACES'
                        : 'SHARP CUT · CHOP'}
                </div>
              )}
              {hud.isChargingShot && hud.activeMode !== 'shooting' && (
                <div className="w-40 sm:w-48 rounded-full bg-[#1b202b]/92 border border-white/30 p-1 shadow-xl">
                  <div className="flex items-center justify-between px-1.5 mb-0.5 text-[9px] font-black tracking-wider text-white">
                    <span>
                      {hud.shotStyle === 'drivenPass'
                        ? 'DRIVEN PASS'
                        : hud.shotStyle === 'pass'
                          ? 'PASS'
                          : hud.shotStyle === 'lob'
                            ? 'LOB'
                            : hud.shotStyle === 'finesse'
                              ? 'FINESSE'
                              : hud.shotStyle === 'chip'
                                ? 'CHIP'
                                : hud.kickCharge >= 0.65
                                  ? 'HIGH SHOT'
                                  : hud.kickCharge >= 0.38
                                    ? 'MID SHOT'
                                    : 'LOW SHOT'}
                    </span>
                    <span>{Math.round(hud.kickCharge * 100)}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-none"
                      style={{
                        width: `${Math.round(hud.kickCharge * 100)}%`,
                        background:
                          hud.shotStyle === 'drivenPass'
                            ? `linear-gradient(90deg,${TOKENS.yellow},#f59e0b)`
                            : hud.shotStyle === 'pass'
                              ? `linear-gradient(90deg,${TOKENS.green},#38bdf8)`
                              : hud.shotStyle === 'lob'
                                ? 'linear-gradient(90deg,#38bdf8,#a78bfa)'
                                : hud.shotStyle === 'finesse'
                                  ? `linear-gradient(90deg,#38bdf8,${TOKENS.yellow})`
                                  : hud.shotStyle === 'chip'
                                    ? 'linear-gradient(90deg,#a78bfa,#38bdf8)'
                                    : hud.kickCharge > 0.88
                                      ? `linear-gradient(90deg,${TOKENS.yellow},${TOKENS.red})`
                                      : `linear-gradient(90deg,${TOKENS.green},${TOKENS.yellow})`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

        {/* Dedicated Bottom-Left Responsive Shot-Power Bar during Free-Kick Shooting drill */}
        {gameState.status === 'PLAYING' &&
          hud.activeMode === 'shooting' &&
          !isGameMenuOpen &&
          !isHowToPlayOpen &&
          !isDrillPickerOpen && (
            <div
              className="absolute left-3 pointer-events-none z-20"
              style={{
                bottom: showTouchControls
                  ? 'calc(210px + env(safe-area-inset-bottom, 0px))'
                  : '14px',
              }}>
              <div
                className={`w-48 sm:w-56 rounded-md bg-[#1b202b]/92 border px-2.5 py-1.5 shadow-xl ${
                  hud.shootTargetLocked ? 'border-[#22c55e]' : 'border-white/25'
                }`}
                style={{fontFamily: TOKENS.font}}>
                <div className="flex items-center justify-between text-[11px] font-bold tracking-wider text-white mb-1">
                  <span style={{color: hud.shootTargetLocked ? TOKENS.green : '#ffffff'}}>
                    {hud.isChargingShot
                      ? hud.shootAimHeight === 'top'
                        ? hud.shotStyle === 'finesse'
                          ? 'TOP CURL'
                          : 'TOP CORNER'
                        : hud.shootAimHeight === 'low'
                          ? hud.shotStyle === 'finesse'
                            ? 'LOW CURL'
                            : 'BOTTOM CORNER'
                          : hud.shotStyle === 'finesse'
                            ? 'FINESSE CURL'
                            : hud.shotStyle === 'chip'
                              ? 'CHIP LOFT'
                              : 'MID SHOT'
                      : hud.shootTargetLocked
                        ? `LOCKED · ${hud.shootAimHeight.toUpperCase()}`
                        : `${hud.shootYardage} YDS · ${hud.shootAimHeight.toUpperCase()}`}
                  </span>
                  <span style={{color: hud.isChargingShot ? TOKENS.yellow : '#94a3b8'}}>
                    {Math.round(hud.kickCharge * 100)}%
                  </span>
                </div>
                <div className="relative w-full h-3 rounded-sm bg-slate-800/95 overflow-hidden border border-white/15">
                  <div
                    className="h-full transition-none"
                    style={{
                      width: `${Math.round(hud.kickCharge * 100)}%`,
                      background: hud.shootTargetLocked
                        ? 'linear-gradient(90deg, #22c55e, #86efac)'
                        : hud.shotStyle === 'finesse'
                          ? 'linear-gradient(90deg, #38bdf8, #ffe36e)'
                          : hud.shotStyle === 'chip'
                            ? 'linear-gradient(90deg, #a78bfa, #38bdf8)'
                            : hud.kickCharge >= 0.65
                              ? 'linear-gradient(90deg, #22c55e, #facc15, #38bdf8)'
                              : 'linear-gradient(90deg, #22c55e, #38bdf8)',
                    }}
                  />
                  {/* Bottom target sweet spot end tick (40%) & Top target sweet spot start tick (65%) */}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-white/80 pointer-events-none"
                    style={{left: '40%'}}
                  />
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-[#ffe36e] pointer-events-none"
                    style={{left: '65%'}}
                  />
                </div>
                <div className="flex items-center justify-between text-[9px] font-bold text-slate-300 mt-0.5">
                  <span>{gamepadActive ? 'LS↓ / TAP: LOW' : 'S / TAP: LOW'}</span>
                  <span>{gamepadActive ? 'LS↑ / 65%+: TOP' : 'W / 65%+: TOP'}</span>
                </div>
              </div>
            </div>
          )}

        {/* Desktop Subtle Key / Controller Hint */}
        {gameState.status === 'PLAYING' &&
          !showTouchControls &&
          !isMobile &&
          !isGameMenuOpen &&
          !isHowToPlayOpen &&
          !isDrillPickerOpen && (
            <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#1b202b]/75 border border-white/15 text-[10px] sm:text-[11px] text-slate-200 pointer-events-none z-10 whitespace-nowrap">
              {hud.activeMode === 'gkSave'
                ? gamepadActive
                  ? 'LS / D-Pad Shift · B / A / X Dive & Parry · Start Menu'
                  : 'A/D or Arrows Shift · Space / J / L Dive & Parry · Esc Menu'
                : hud.activeMode === 'shooting'
                  ? gamepadActive
                    ? 'LS Aim (↑Top ↓Low) · Hold B Power (0.9s) · RB+B Curl · Start Menu'
                    : 'WASD Aim (W Top S Low) · Hold Space Power (0.9s) · C+Space Curl · Esc Menu'
                  : hud.activeMode === 'passing'
                    ? gamepadActive
                      ? 'LS Move · RS Cam (Click Reset) · Hold A Pass · RB+A Driven · X Lob · View Reset Ball'
                      : 'WASD Move · Hold J Pass · C+J Driven · L Lob · R Reset to Spot'
                    : gamepadActive
                      ? 'LS Move · RS Cam (Click Reset) · RT Sprint · RB Close · A Pass · X Lob · B Shoot · Y Drills'
                      : 'WASD Move · Shift Sprint · C Control · J Pass (C+J Driven) · L Lob · Space Shoot · E Drills'}
            </div>
          )}
      </div>

      {/* MOBILE TWO-THUMB TOUCH CONTROLS (DOM sibling outside Game/.canvas-wrapper!) */}
      {showTouchControls &&
        gameState.status === 'PLAYING' &&
        !isGameMenuOpen &&
        !isHowToPlayOpen &&
        !isDrillPickerOpen && (
          <div className="absolute inset-0 z-30 pointer-events-none">
            <FloatingStick
              touch={touchRef}
              radius={getConfig('stickRadiusPx')}
              axis="xy"
              className="left-8 w-[calc(50%-40px)] max-w-[200px] h-[45%] max-h-[190px] min-h-[120px]"
              style={{bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))'}}
            />
            <div
              className="absolute right-8 flex flex-wrap justify-end items-end gap-3 max-w-[calc(50%-40px)]"
              style={{bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))'}}>
              <TapButton
                touch={touchRef}
                name={hud.activeMode === 'free' && hud.nearbyStation ? 'interact' : 'pass'}
                className={`w-14 h-14 sm:w-16 sm:h-16 rounded-full border-2 text-[11px] font-black shrink-0 shadow-lg ${
                  hud.activeMode === 'free' && hud.nearbyStation
                    ? 'border-[#ffe36e] bg-[#ffe36e]/90 text-[#2b2208]'
                    : 'border-sky-200 bg-sky-600/80 text-white'
                }`}>
                {hud.activeMode === 'free' && hud.nearbyStation ? 'DRILL' : 'PASS'}
              </TapButton>
              <TapButton
                touch={touchRef}
                name="kick"
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-full border-2 border-emerald-200 bg-[#22c55e]/85 text-[#14351f] text-[11px] font-black shrink-0 shadow-lg">
                {hud.activeMode === 'gkSave' ? 'DIVE' : 'SHOOT'}
              </TapButton>
              <HoldButton
                touch={touchRef}
                name="sprint"
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-full border-2 border-[#ffe36e] bg-[#bb2f38]/85 text-white text-xs font-black shrink-0 shadow-lg">
                SPRINT
              </HoldButton>
            </div>
          </div>
        )}

      {/* SCROLLABLE TRAINING LIST FOR THE SELECTED NATION'S REAL SQUAD */}
      {gameState.status === 'START' && !autoStartPending && !isHowToPlayOpen && (
        <TrainingListScreen
          teamId={selectedTeam}
          squad={currentSquad}
          playerOveralls={playerOveralls}
          playerStamina={playerStamina}
          playerRatingDeltas={playerRatingDeltas}
          selectedPlayerId={cardSelectedId}
          sentIds={sentToTrainingIds}
          filterTab={filterTab}
          notice={rosterNotice}
          gamepadActive={gamepadActive}
          focusedTargetId={rosterFocusId}
          onChangeTeam={() => {
            setCardSelectedId(null);
            onClose();
          }}
          onSelectFilterTab={handleSelectFilterTab}
          onSelectCard={handleSelectCard}
          onSendSelected={handleSendSelected}
          onRestSquad={handleRestSquad}
          onLaunchTraining={handleTrainPlayer}
          onRecall={handleRecallPlayer}
          cardRefMap={cardRefMap}
          uiRefMap={uiRefMap}
          stickyBarRef={stickyBarRef}
          scrollContainerRef={scrollContainerRef}
        />
      )}

      {/* SELECT TRAINING SESSION (DRILL PICKER) OVERLAY — Role-locked drills blurred out! */}
      {isDrillPickerOpen && !isHowToPlayOpen && (
        <MenuOverlay
          tone="neutral"
          zIndex={45}
          backdropClassName="bg-[#14351f]/78 backdrop-blur-[2px]">
          <div
            className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center border-2 border-[#ecd67f]/55 rounded-2xl p-4 [@media(max-height:450px)]:p-3 gap-2.5 shadow-2xl"
            style={{backgroundColor: TOKENS.panel, fontFamily: TOKENS.font}}>
            <div className="w-full flex items-center justify-between gap-2">
              <div>
                <h2
                  className="text-2xl sm:text-3xl font-bold leading-tight"
                  style={{color: TOKENS.yellow}}>
                  Select Practice Session
                </h2>
                <div className="text-[11px] font-semibold text-slate-300">
                  {activePlayer.name} ({activePlayer.position} · OVR {activeOverall})
                </div>
              </div>
              {gamepadActive && (
                <span className="px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/40 text-sky-200 text-[10px] font-bold">
                  A Start · B Back
                </span>
              )}
            </div>

            <div className="w-full grid grid-cols-2 gap-2">
              {DRILL_ORDER.map((id, idx) => {
                const meta = DRILL_STATIONS[id];
                const best = hud.drillBestScores[id];
                const medal = hud.drillMedals[id];
                const lockLabel = getDrillLockLabel(id, activePlayer.position);
                const locked = Boolean(lockLabel);
                const focused = gamepadActive && drillFocus === idx;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleStartSelectedDrill(id)}
                    className={`relative rounded-xl p-2.5 [@media(max-height:450px)]:p-2 border-2 text-left bg-slate-900 transition-all overflow-hidden ${
                      locked
                        ? 'border-[#bb2f38]/55 cursor-not-allowed'
                        : hud.activeMode === id
                          ? 'border-[#22c55e] hover:bg-slate-800'
                          : 'border-white/15 hover:bg-slate-800'
                    } ${focused ? FOCUS_RING : ''}`}>
                    <div
                      className={`flex flex-col gap-1 ${
                        locked ? 'blur-[2.5px] opacity-40 select-none' : ''
                      }`}>
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{backgroundColor: meta.accentColor}}
                        />
                        <span
                          className="text-[11px] font-bold flex items-center gap-0.5"
                          style={{color: medalColor(medal)}}>
                          <Award size={11} />
                          {best > 0 ? best : 'NEW'}
                        </span>
                      </div>
                      <div className="text-base sm:text-lg font-bold leading-tight text-white">
                        {meta.shortLabel}
                      </div>
                      <div className="text-[10px] text-slate-300 leading-tight line-clamp-2 [@media(max-height:450px)]:hidden">
                        {meta.description}
                      </div>
                    </div>
                    {locked && (
                      <div className="absolute inset-0 flex items-center justify-center bg-[#1b202b]/45">
                        <span
                          className="px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wider text-white border border-[#f07078]/70 shadow"
                          style={{backgroundColor: TOKENS.red}}>
                          {lockLabel}
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setIsDrillPickerOpen(false);
                if (hud.activeMode !== 'free') issueCommand('exitDrill');
                gameAudio.playCrispClick();
              }}
              className={`w-full min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/20 text-white font-bold text-sm transition-all ${
                gamepadActive && drillFocus === DRILL_ORDER.length ? FOCUS_RING : ''
              }`}>
              {hud.activeMode !== 'free' ? 'Return to Free Roam' : 'Close'}
            </button>
          </div>
        </MenuOverlay>
      )}

      {/* GAME MENU (PAUSE) OVERLAY — Strict <= 4 rows, ONLY Resume full-width */}
      {isGameMenuOpen && !isHowToPlayOpen && !isDrillPickerOpen && (
        <MenuOverlay
          tone="neutral"
          zIndex={40}
          backdropClassName="bg-black/80 backdrop-blur-[2px]">
          <div
            className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center border-2 border-[#ecd67f]/45 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-2.5 [@media(max-height:450px)]:gap-1.5 shadow-2xl"
            style={{backgroundColor: TOKENS.panel, fontFamily: TOKENS.font}}>
            <h2
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl font-bold leading-tight"
              style={{color: TOKENS.yellow}}>
              Game Menu
            </h2>

            {/* Row 1: ONLY Resume is full-width */}
            <button
              type="button"
              onClick={handleToggleMenu}
              autoFocus
              className={`w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl font-bold text-base sm:text-lg [@media(max-height:450px)]:text-sm transition-all flex items-center justify-center gap-2 ${
                gamepadActive && pauseFocus === 0 ? FOCUS_RING : ''
              }`}
              style={{backgroundColor: TOKENS.green, color: TOKENS.page}}>
              <Play size={18} />
              Resume
            </button>

            {/* Rows 2 & 3: 2-column grid */}
            <div className="w-full grid grid-cols-2 gap-2 [@media(max-height:450px)]:gap-1.5">
              <button
                type="button"
                onClick={handleOpenDrillPicker}
                className={`min-h-[46px] px-3 py-2 rounded-xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 ${
                  gamepadActive && pauseFocus === 1 ? FOCUS_RING : ''
                }`}
                style={{backgroundColor: TOKENS.yellow, color: TOKENS.cardText}}>
                <Play size={16} />
                Select Drill
              </button>
              <button
                type="button"
                onClick={handleConcludeNow}
                data-testid="training-conclude-btn"
                className={`min-h-[46px] px-3 py-2 rounded-xl text-white font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 ${
                  gamepadActive && pauseFocus === 2 ? FOCUS_RING : ''
                }`}
                style={{backgroundColor: TOKENS.red}}>
                <Trophy size={16} />
                Conclude Training
              </button>
              <button
                type="button"
                onClick={handleSwitchPlayer}
                className={`min-h-[46px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-[#ecd67f]/40 text-white font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 ${
                  gamepadActive && pauseFocus === 3 ? FOCUS_RING : ''
                }`}>
                <Home size={16} />
                Switch Player
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsHowToPlayOpen(true);
                  gameAudio.playCrispClick();
                }}
                className={`min-h-[46px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/20 text-white font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 ${
                  gamepadActive && pauseFocus === 4 ? FOCUS_RING : ''
                }`}>
                <Info size={16} />
                Controls &amp; Guide
              </button>
            </div>

            {/* Row 4: Compact 4-column toggles (SFX / Music / Skip Song / Assist) */}
            <div className="w-full grid grid-cols-2 min-[420px]:grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={handleToggleSfx}
                data-testid="training-sfx-btn"
                className={`min-h-[44px] px-2 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/20 text-white font-bold text-[10px] sm:text-[11px] transition-all flex items-center justify-center gap-1 ${
                  gamepadActive && pauseFocus === 5 ? FOCUS_RING : ''
                }`}>
                {sfxMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                <span>SFX {sfxMuted ? 'Off' : 'On'}</span>
              </button>
              <button
                type="button"
                onClick={handleToggleMusic}
                data-testid="training-music-btn"
                className={`min-h-[44px] px-2 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/20 text-white font-bold text-[10px] sm:text-[11px] transition-all flex items-center justify-center gap-1 ${
                  gamepadActive && pauseFocus === 6 ? FOCUS_RING : ''
                }`}>
                {musicMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                <span>Music {musicMuted ? 'Off' : 'On'}</span>
              </button>
              <button
                type="button"
                onClick={handleSkipSong}
                data-testid="training-skip-song-btn"
                className={`min-h-[44px] px-2 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/20 text-white font-bold text-[10px] sm:text-[11px] transition-all flex items-center justify-center gap-1 ${
                  gamepadActive && pauseFocus === 7 ? FOCUS_RING : ''
                }`}>
                <SkipForward size={14} />
                <span>Skip Song</span>
              </button>
              <button
                type="button"
                onClick={handleToggleAssist}
                data-testid="training-assist-btn"
                className={`min-h-[44px] px-2 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/20 text-white font-bold text-[10px] sm:text-[11px] transition-all flex items-center justify-center gap-1 ${
                  gamepadActive && pauseFocus === 8 ? FOCUS_RING : ''
                }`}>
                <Zap size={14} />
                <span>Assist {assistOn ? 'On' : 'Off'}</span>
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* CONTROLS & GUIDE OVERLAY (Tabbed: Controller / Keyboard / Drills) */}
      {isHowToPlayOpen && (
        <MenuOverlay
          tone="neutral"
          zIndex={50}
          backdropClassName="bg-black/90">
          <div
            ref={guideScrollRef}
            className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col border-2 border-[#22c55e]/60 rounded-2xl p-4 [@media(max-height:450px)]:p-3 gap-2.5 shadow-2xl"
            style={{backgroundColor: TOKENS.panel, fontFamily: TOKENS.font}}>
            <div className="flex items-center justify-between gap-2">
              <h2
                className="text-2xl font-bold"
                style={{color: TOKENS.green}}>
                Controls &amp; Guide
              </h2>
              {gamepadActive && (
                <span className="px-2 py-0.5 rounded-full bg-sky-500/25 border border-sky-400/50 text-sky-200 text-[10px] font-bold flex items-center gap-1">
                  <Gamepad size={12} /> LB / RB Tabs
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5 bg-slate-900 p-1 rounded-xl border border-white/10">
              {([
                ['controller', 'Controller'],
                ['keyboard', 'Keyboard'],
                ['drills', 'Drills'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setGuideTab(key);
                    gameAudio.playCrispClick();
                  }}
                  className={`py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    guideTab === key
                      ? 'bg-[#22c55e] text-[#14351f]'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}>
                  {label}
                </button>
              ))}
            </div>

            {guideTab === 'controller' && (
              <div className="flex flex-col gap-1.5 text-xs text-slate-200">
                <div className="rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 flex justify-between gap-2">
                  <span className="text-slate-300">Move Player / Navigate Menus</span>
                  <strong className="text-white">LS / D-Pad</strong>
                </div>
                <div className="rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 flex justify-between gap-2">
                  <span className="text-slate-300">Orbit Camera (Free &amp; Passing)</span>
                  <strong className="text-sky-300">RS (Click Reset)</strong>
                </div>
                <div className="rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 flex justify-between gap-2">
                  <span className="text-slate-300">Full Sprint (Knock-On)</span>
                  <strong className="text-[#ffe36e]">Hold RT</strong>
                </div>
                <div className="rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 flex justify-between gap-2">
                  <span className="text-slate-300">Controlled Sprint</span>
                  <strong className="text-sky-300">Hold RB</strong>
                </div>
                <div className="rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 flex justify-between gap-2">
                  <span className="text-slate-300">Close Control / Sole Roll</span>
                  <strong className="text-violet-300">Hold LB</strong>
                </div>
                <div className="rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 flex justify-between gap-2">
                  <span className="text-slate-300">Ground Pass / Confirm</span>
                  <strong className="text-[#22c55e]">Hold &amp; Release A</strong>
                </div>
                <div className="rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 flex justify-between gap-2">
                  <span className="text-slate-300">Driven Ground Pass</span>
                  <strong className="text-[#ffe36e]">Hold RB + A</strong>
                </div>
                <div className="rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 flex justify-between gap-2">
                  <span className="text-slate-300">Lob Pass / Cross</span>
                  <strong className="text-sky-300">Hold &amp; Release X</strong>
                </div>
                <div className="rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 flex justify-between gap-2">
                  <span className="text-slate-300">Shot / Volley / Header</span>
                  <strong className="text-[#f07078]">Hold &amp; Release B</strong>
                </div>
                <div className="rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 flex justify-between gap-2">
                  <span className="text-slate-300">Finesse / Chip Shot</span>
                  <strong className="text-[#ffe36e]">RB+B / LB+B</strong>
                </div>
                <div className="rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 flex justify-between gap-2">
                  <span className="text-slate-300">Drills / Reset / Menu</span>
                  <strong className="text-white">Y / View / Start</strong>
                </div>
              </div>
            )}

            {guideTab === 'keyboard' && (
              <div className="flex flex-col gap-1.5 text-xs text-slate-200">
                <div className="rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 flex justify-between gap-2">
                  <span className="text-slate-300">Move Player</span>
                  <strong className="text-white">WASD / Arrow Keys</strong>
                </div>
                <div className="rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 flex justify-between gap-2">
                  <span className="text-slate-300">Sprint / Control / Close</span>
                  <strong className="text-[#ffe36e]">Shift / C / Q</strong>
                </div>
                <div className="rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 flex justify-between gap-2">
                  <span className="text-slate-300">Ground / Driven Pass</span>
                  <strong className="text-[#22c55e]">Hold J / C + J</strong>
                </div>
                <div className="rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 flex justify-between gap-2">
                  <span className="text-slate-300">Lob Pass / Cross</span>
                  <strong className="text-sky-300">Hold L or X</strong>
                </div>
                <div className="rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 flex justify-between gap-2">
                  <span className="text-slate-300">Shot / Finesse / Chip</span>
                  <strong className="text-[#f07078]">Space / C+Space / Q+Space</strong>
                </div>
                <div className="rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1.5 flex justify-between gap-2">
                  <span className="text-slate-300">Start Drill / Reset / Menu</span>
                  <strong className="text-white">E / R / Esc</strong>
                </div>
              </div>
            )}

            {guideTab === 'drills' && (
              <div className="flex flex-col gap-2 text-xs text-slate-200">
                <div className="rounded-lg bg-slate-900 border border-white/10 p-2.5">
                  <strong style={{color: TOKENS.yellow}}>Rating &amp; Stamina Rules:</strong> OVR is
                  only tallied once you conclude training across all drills (+0 poor/maxed, +1 solid,
                  max +2 if far from potential). After training, stamina drops from green (100%) to
                  yellow (60–79%) and tired players cannot train individually until rested.
                </div>
                <div className="rounded-lg bg-slate-900 border border-white/10 p-2.5">
                  <strong style={{color: TOKENS.pink}}>Position Locks:</strong> CBs have Shooting
                  locked. GKs train Passing, Long Passing &amp; GK Shot Stopper only. Only
                  Goalkeepers can enter GK Shot Stopper.
                </div>
                <div className="rounded-lg bg-slate-900 border border-white/10 p-2.5">
                  <strong className="text-white">Drills:</strong> Cone Dribble, Target Passing,
                  Free-Kick Shooting (22–28 yds out past a 5-man wheeled wall; 30° curved run-up into
                  4 destructible blue corner targets with RB+B curl and high-power B topspin dip),
                  Long Passing (coach retreats farther each round from 22m to 55m — stay behind
                  the rising range line), Aerial Heading (south goal corner crosses), and GK Shot
                  Stopper (60s rapid coach + 3-launcher dive barrage).
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setIsHowToPlayOpen(false);
                gameAudio.playCrispClick();
              }}
              autoFocus
              className={`w-full min-h-[44px] rounded-xl font-bold text-sm transition-all ${
                gamepadActive ? FOCUS_RING : ''
              }`}
              style={{backgroundColor: TOKENS.yellow, color: TOKENS.cardText}}>
              Back{gamepadActive && ' [A / B]'}
            </button>
          </div>
        </MenuOverlay>
      )}

      {/* GAME OVER OVERLAY */}
      {gameState.status === 'GAME_OVER' && (
        <Overlay
          title="SESSION OVER"
          description={`Camp Score: ${gameState.score}`}
          actionLabel="TRY AGAIN"
          onAction={initGame}
          icon={<RotateCw size={22} />}
          tone="danger"
        />
      )}

      {/* TRAINING CONCLUDED / FINAL TALLY, OVR ASSESSMENT & STAMINA REPORT */}
      {gameState.status === 'VICTORY' && (
        <MenuOverlay
          tone="victory"
          zIndex={40}
          backdropClassName="bg-[#14351f]/88 backdrop-blur-[2px]">
          <div
            className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center border-2 border-[#ffe36e]/75 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-2.5 shadow-2xl"
            style={{backgroundColor: TOKENS.panel, fontFamily: TOKENS.font}}>
            <Trophy size={32} style={{color: TOKENS.yellow}} className="[@media(max-height:450px)]:hidden" />
            <h1
              className="text-2xl sm:text-3xl font-bold leading-tight text-center"
              style={{color: TOKENS.yellow}}>
              TRAINING CONCLUDED
            </h1>
            <div className="text-xs sm:text-sm font-bold text-white text-center">
              {activePlayer.name} ({activePlayer.position}) · Camp Total:{' '}
              <span style={{color: TOKENS.yellow}}>
                {sessionAssessment?.totalScore ?? gameState.score}
              </span>
            </div>

            {/* Tallied Drill Scores */}
            <div className="w-full grid grid-cols-2 gap-1.5">
              {allowedDrills.map((id) => (
                <div
                  key={id}
                  className="rounded-lg bg-slate-900 border border-white/15 px-2.5 py-1.5 flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-200">{DRILL_STATIONS[id].shortLabel}</span>
                  <span
                    className="flex items-center gap-1 font-bold"
                    style={{color: medalColor(activeMedals[id])}}>
                    <Award size={12} />
                    {activeBestScores[id]}
                  </span>
                </div>
              ))}
            </div>

            {/* Final Rating Assessment + Stamina Drop Strip */}
            {sessionAssessment && (
              <div data-testid="training-assessment" className="w-full flex flex-col gap-1.5">
                <div
                  className="rounded-xl px-3 py-2 flex items-center justify-between border text-sm font-bold"
                  style={{
                    backgroundColor:
                      sessionAssessment.ratingDelta >= 2
                        ? 'rgba(34, 197, 94, 0.2)'
                        : sessionAssessment.ratingDelta === 1
                          ? 'rgba(255, 227, 110, 0.16)'
                          : 'rgba(187, 47, 56, 0.22)',
                    borderColor:
                      sessionAssessment.ratingDelta >= 2
                        ? TOKENS.green
                        : sessionAssessment.ratingDelta === 1
                          ? TOKENS.yellow
                          : TOKENS.pink,
                  }}>
                  <div className="leading-tight">
                    <div className="text-white">
                      OVR {sessionAssessment.previousOverall} {'->'}{' '}
                      <span
                        style={{
                          color:
                            sessionAssessment.ratingDelta > 0
                              ? TOKENS.green
                              : TOKENS.pink,
                        }}>
                        {sessionAssessment.newOverall}
                      </span>
                      <span className="text-[11px] text-slate-300 ml-1.5">
                        / {activePlayer.potential} POT
                      </span>
                    </div>
                    <div className="text-[11px] font-semibold text-slate-300">
                      {sessionAssessment.ratingReason}
                    </div>
                  </div>
                  <div
                    className="text-base font-bold shrink-0 flex items-center gap-1"
                    style={{
                      color:
                        sessionAssessment.ratingDelta >= 2
                          ? TOKENS.green
                          : sessionAssessment.ratingDelta === 1
                            ? TOKENS.yellow
                            : TOKENS.pink,
                    }}>
                    <RatingTriangle delta={sessionAssessment.ratingDelta} />
                    <span>
                      {sessionAssessment.ratingDelta > 0
                        ? `+${sessionAssessment.ratingDelta}`
                        : `${sessionAssessment.ratingDelta}`}
                    </span>
                  </div>
                </div>

                {/* Morale & Post-Session Stamina Readout */}
                <div className="rounded-xl bg-slate-900 border border-[#ffe36e]/45 px-3 py-1.5 flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-emerald-300">Morale Boost: +6</span>
                    <span style={{color: TOKENS.yellow}}>Stamina: {sessionAssessment.newStamina}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${sessionAssessment.newStamina}%`,
                        backgroundColor: '#facc15',
                      }}
                    />
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              data-testid="training-back-to-list-btn"
              onClick={handleSwitchPlayer}
              autoFocus
              className={`w-full min-h-[48px] px-4 rounded-xl font-bold text-base transition-all flex items-center justify-center gap-2 ${
                gamepadActive && victoryFocus === 0 ? FOCUS_RING : ''
              }`}
              style={{backgroundColor: TOKENS.green, color: TOKENS.page}}>
              <Home size={18} />
              Back to Training List
            </button>
          </div>
        </MenuOverlay>
      )}
    </div>
  );
}
