// tslint:disable
/* eslint-disable */
import React, {useState} from 'react';
import {renderMiniFlagSvg} from '../flagAssets';
import {TOKENS} from './constants';
import {
  getCardTierForOverall,
  getPositionGroup,
  type FlagCode,
  type PositionGroup,
  type RosterPlayer,
  type TeamId,
} from './types';

export type TrainingFilterTab = 'All' | PositionGroup;

export const FILTER_TABS: readonly TrainingFilterTab[] = [
  'All',
  'GK',
  'Defenders',
  'Midfielders',
  'Forwards',
];

export const POSITION_GROUPS: readonly PositionGroup[] = [
  'GK',
  'Defenders',
  'Midfielders',
  'Forwards',
];

const GROUP_HEADINGS: Record<PositionGroup, string> = {
  GK: 'GK',
  Defenders: 'DEFENDERS',
  Midfielders: 'MIDFIELDERS',
  Forwards: 'FORWARDS',
};

/** Exact vector flag renderer matching the UI spec. */
export function FlagIcon({
  code,
  width = 14,
  height = 10,
}: {
  code: FlagCode;
  width?: number;
  height?: number;
}) {
  const lower = String(code).trim().toLowerCase();
  if (lower === 'nigeria') {
    return (
      <svg
        width={width}
        height={height}
        viewBox="0 0 42 28"
        aria-label="Nigeria"
        style={{display: 'block', flexShrink: 0, borderRadius: 1}}>
        <rect x="0" y="0" width="14" height="28" fill="#008751" />
        <rect x="14" y="0" width="14" height="28" fill="#ffffff" />
        <rect x="28" y="0" width="14" height="28" fill="#008751" />
      </svg>
    );
  }
  if (lower === 'england') {
    return (
      <svg
        width={width}
        height={height}
        viewBox="0 0 42 28"
        aria-label="England"
        style={{display: 'block', flexShrink: 0, borderRadius: 1}}>
        <rect x="0" y="0" width="42" height="28" fill="#ffffff" />
        {/* Proportional 2px red cross on small card flags */}
        <rect x="18" y="0" width="6" height="28" fill="#ce1124" />
        <rect x="0" y="11" width="42" height="6" fill="#ce1124" />
      </svg>
    );
  }
  if (lower === 'usa' || lower === 'united states') {
    // USA: 7 red & white stripes, blue top-left box 45% wide x 54% tall
    const stripeH = 28 / 7;
    return (
      <svg
        width={width}
        height={height}
        viewBox="0 0 42 28"
        aria-label="USA"
        style={{display: 'block', flexShrink: 0, borderRadius: 1}}>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <rect
            key={i}
            x="0"
            y={i * stripeH}
            width="42"
            height={stripeH + 0.2}
            fill={i % 2 === 0 ? '#b22234' : '#ffffff'}
          />
        ))}
        <rect x="0" y="0" width={42 * 0.45} height={28 * 0.54} fill="#3c3b6e" />
      </svg>
    );
  }
  // Real player dual-nationality flags reuse the main game's flag renderer.
  const fallback = renderMiniFlagSvg(code);
  if (!fallback) return null;
  return (
    <span
      aria-label={code}
      style={{display: 'block', width, height, flexShrink: 0, lineHeight: 0}}>
      {fallback}
    </span>
  );
}

/** Little directional triangle showing rating increase (green up) or decrease (red down). */
export function RatingTriangle({delta}: {delta: number}) {
  if (!delta) return null;
  const isUp = delta > 0;
  return (
    <svg
      width={10}
      height={10}
      viewBox="0 0 10 10"
      aria-label={isUp ? `Rating increased by ${delta}` : `Rating decreased by ${Math.abs(delta)}`}
      style={{display: 'block', flexShrink: 0}}>
      <title>{isUp ? `OVR +${delta}` : `OVR ${delta}`}</title>
      {isUp ? (
        <polygon
          points="5,1.2 9.2,8.5 0.8,8.5"
          fill="#15803d"
          stroke="rgba(5, 46, 22, 0.55)"
          strokeWidth="0.6"
        />
      ) : (
        <polygon
          points="5,8.8 9.2,1.5 0.8,1.5"
          fill={TOKENS.red}
          stroke="rgba(69, 10, 10, 0.55)"
          strokeWidth="0.6"
        />
      )}
    </svg>
  );
}

/** Shared reusable Player Card component matching exact dimensions, gradients, and layout. */
export function PlayerCard({
  player,
  overall,
  stamina,
  ratingDelta = 0,
  selected,
  focused,
  onClick,
  buttonRef,
  disabled = false,
}: {
  key?: React.Key;
  player: RosterPlayer;
  overall: number;
  stamina: number;
  ratingDelta?: number;
  selected: boolean;
  focused: boolean;
  onClick: () => void;
  buttonRef?: (el: HTMLButtonElement | null) => void;
  disabled?: boolean;
}) {
  const tier = getCardTierForOverall(overall);
  const bg =
    tier === 'gold'
      ? TOKENS.goldBg
      : tier === 'cream'
        ? TOKENS.creamBg
        : TOKENS.silverBg;
  const borderColor = selected
    ? '#ffffff'
    : tier === 'silver'
      ? TOKENS.silverBorder
      : TOKENS.goldBorder;
  const isTired = stamina < 100;
  const candidateUrls = player.photoUrls?.length
    ? player.photoUrls
    : player.photoUrl
      ? [player.photoUrl]
      : [];
  const [portraitIdx, setPortraitIdx] = useState(0);
  const currentPortraitUrl = candidateUrls[portraitIdx];

  return (
    <button
      ref={buttonRef}
      type="button"
      data-testid={`training-card-${player.id}`}
      onClick={onClick}
      aria-pressed={selected}
      className="tl-focusable text-left w-full transition-shadow cursor-pointer"
      style={{
        fontFamily: TOKENS.font,
        fontWeight: 700,
        background: bg,
        color: TOKENS.cardText,
        borderRadius: '10px',
        border: `2px solid ${borderColor}`,
        boxShadow: selected
          ? `0 0 0 3px ${TOKENS.green}`
          : focused
            ? `0 0 0 3px ${TOKENS.yellow}`
            : 'none',
        opacity: disabled ? 0.6 : isTired ? 0.85 : 1,
        padding: 0,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}>
      {/* Top Section: 10px padding, 8px gap, columns 44px | 56px | 1fr */}
      <div
        style={{
          padding: '10px',
          display: 'grid',
          gridTemplateColumns: '44px 56px minmax(0, 1fr)',
          gap: '8px',
          alignItems: 'center',
          width: '100%',
        }}>
        {/* Column 1: Overall rating (22px) + optional change triangle + Position chip (11px) */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '2px',
          }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '2px',
            }}>
            <span
              style={{
                fontSize: '22px',
                lineHeight: 1,
                fontWeight: 700,
                color: TOKENS.cardText,
              }}>
              {overall}
            </span>
            <RatingTriangle delta={ratingDelta} />
          </div>
          <span
            style={{
              fontSize: '11px',
              lineHeight: 1.2,
              fontWeight: 700,
              padding: '1px 5px',
              borderRadius: '3px',
              backgroundColor: 'rgba(0, 0, 0, 0.13)',
              color: TOKENS.cardText,
              textTransform: 'uppercase',
            }}>
            {player.position}
          </span>
        </div>

        {/* Column 2: 56px circular portrait with faded silhouette + overlapping bottom-right potential pill */}
        <div style={{position: 'relative', width: '56px', height: '56px', flexShrink: 0}}>
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '9999px',
              border: '2px solid rgba(255, 255, 255, 0.6)',
              backgroundColor: 'rgba(255, 255, 255, 0.28)',
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'center',
            }}>
            {currentPortraitUrl ? (
              <img
                key={currentPortraitUrl}
                src={currentPortraitUrl}
                alt={player.name}
                loading="lazy"
                onError={() => setPortraitIdx((idx) => idx + 1)}
                style={{width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center top', display: 'block'}}
              />
            ) : (
              <svg
                viewBox="0 0 56 56"
                width="52"
                height="52"
                aria-hidden="true"
                style={{display: 'block', opacity: 0.55}}>
                <circle cx="28" cy="21" r="10.5" fill={player.skinTone} />
                <path
                  d="M17.5 19.5 C17.5 11.5, 38.5 11.5, 38.5 19.5 C36.5 16.5, 19.5 16.5, 17.5 19.5 Z"
                  fill={player.hairColor || '#181414'}
                />
                <path
                  d="M10 54 C10 38, 18 33, 28 33 C38 33, 46 38, 46 54 Z"
                  fill={TOKENS.cardText}
                />
              </svg>
            )}
          </div>
          <span
            title={`Potential ${player.potential}`}
            style={{
              position: 'absolute',
              right: '-2px',
              bottom: '-2px',
              backgroundColor: TOKENS.potBg,
              color: TOKENS.cardText,
              fontSize: '11px',
              fontWeight: 700,
              lineHeight: 1.15,
              padding: '1px 5px',
              borderRadius: '9999px',
              border: '1px solid rgba(43, 34, 8, 0.25)',
            }}>
            {player.potential}
          </span>
        </div>

        {/* Column 3: Flags top-right (14x10px), NAME (15px uppercase), CLUB (11px uppercase, 70% opacity) */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            minWidth: 0,
            gap: '1px',
          }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              alignItems: 'center',
              gap: '3px',
              minHeight: '10px',
            }}>
            {player.flags.map((fc, i) => (
              <FlagIcon key={`${fc}-${i}`} code={fc} width={14} height={10} />
            ))}
          </div>
          <div
            style={{
              fontSize: '15px',
              fontWeight: 700,
              lineHeight: 1.15,
              textTransform: 'uppercase',
              color: TOKENS.cardText,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}>
            {player.name}
          </div>
          <div
            style={{
              fontSize: '11px',
              fontWeight: 700,
              lineHeight: 1.15,
              textTransform: 'uppercase',
              color: TOKENS.cardText,
              opacity: 0.7,
              minHeight: '13px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}>
            {player.club || '\u00A0'}
          </div>
        </div>
      </div>

      {/* Bottom Section: 10px side & bottom margin, thin divider, STAMINA row + 7px bar */}
      <div
        style={{
          margin: '0 10px 10px 10px',
          paddingTop: '6px',
          borderTop: '1px solid rgba(43, 34, 8, 0.16)',
          display: 'flex',
          flexDirection: 'column',
          gap: '3px',
        }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '11px',
            fontWeight: 700,
            lineHeight: 1.1,
            color: TOKENS.cardText,
            textTransform: 'uppercase',
          }}>
          <span>STAMINA</span>
          <span>{Math.round(stamina)}%</span>
        </div>
        <div
          style={{
            height: '7px',
            width: '100%',
            backgroundColor: TOKENS.staminaTrack,
            padding: '1px',
            borderRadius: '2px',
          }}>
          <div
            style={{
              height: '100%',
              width: `${Math.max(0, Math.min(100, stamina))}%`,
              backgroundColor: isTired ? '#facc15' : TOKENS.green,
              borderRadius: '1px',
              transition: 'width 200ms ease',
            }}
          />
        </div>
      </div>
    </button>
  );
}

/** Screen 2: Scrollable Real-Squad Training List (max-width 1100px). */
export function TrainingListScreen({
  teamId,
  squad,
  playerOveralls,
  playerStamina,
  playerRatingDeltas,
  selectedPlayerId,
  sentIds,
  filterTab,
  notice,
  gamepadActive,
  focusedTargetId,
  onChangeTeam,
  onSelectFilterTab,
  onSelectCard,
  onSendSelected,
  onRestSquad,
  onLaunchTraining,
  onRecall,
  cardRefMap,
  uiRefMap,
  stickyBarRef,
  scrollContainerRef,
}: {
  teamId: TeamId;
  squad: RosterPlayer[];
  playerOveralls: Record<string, number>;
  playerStamina: Record<string, number>;
  playerRatingDeltas: Record<string, number>;
  selectedPlayerId: string | null;
  sentIds: string[];
  filterTab: TrainingFilterTab;
  notice: string;
  gamepadActive: boolean;
  focusedTargetId: string | null;
  onChangeTeam: () => void;
  onSelectFilterTab: (tab: TrainingFilterTab) => void;
  onSelectCard: (player: RosterPlayer) => void;
  onSendSelected: () => void;
  onRestSquad: () => void;
  onLaunchTraining: (player: RosterPlayer) => void;
  onRecall?: (playerId: string) => void;
  cardRefMap: React.MutableRefObject<Record<string, HTMLButtonElement | null>>;
  uiRefMap: React.MutableRefObject<Record<string, HTMLButtonElement | null>>;
  stickyBarRef: React.MutableRefObject<HTMLDivElement | null>;
  scrollContainerRef: React.MutableRefObject<HTMLDivElement | null>;
}) {
  const sentSet = new Set(sentIds);
  const availablePlayers = squad.filter((p) => !sentSet.has(p.id));
  const inTrainingPlayers = squad.filter((p) => sentSet.has(p.id));
  const selectedPlayer = selectedPlayerId
    ? squad.find((p) => p.id === selectedPlayerId) ?? null
    : null;
  const selectedStamina = selectedPlayer
    ? playerStamina[selectedPlayer.id] ?? 100
    : 100;
  const selectedIsTired = selectedPlayer !== null && selectedStamina < 100;
  const selectedAlreadySent = selectedPlayer !== null && sentSet.has(selectedPlayer.id);
  const canSend =
    selectedPlayer !== null && !selectedIsTired && !selectedAlreadySent;
  const anyTired = squad.some((p) => (playerStamina[p.id] ?? 100) < 100);

  const visibleGroups =
    filterTab === 'All' ? POSITION_GROUPS : ([filterTab] as readonly PositionGroup[]);

  const hintText = !selectedPlayer
    ? gamepadActive
      ? 'Use D-Pad/LS to move across tabs & cards · A Select · LB/RB Filter · Y/Start Send'
      : 'Tap a player card to select them for individual training.'
    : selectedIsTired
      ? `${selectedPlayer.name} is tired (${selectedStamina}%) — rest the squad before training.`
      : selectedAlreadySent
        ? `${selectedPlayer.name} is already in training below.`
        : `Ready: ${selectedPlayer.name} (${selectedPlayer.position} · OVR ${playerOveralls[selectedPlayer.id] ?? selectedPlayer.baseOverall}) — press Send to Training.`;

  const isFocused = (id: string) => gamepadActive && focusedTargetId === id;

  return (
    <div
      ref={scrollContainerRef}
      data-testid="training-view"
      data-overlay-container="true"
      data-playground-modal="true"
      className="fixed inset-0 z-40 overflow-y-auto"
      style={{
        backgroundColor: TOKENS.page,
        fontFamily: TOKENS.font,
        fontWeight: 700,
        color: '#ffffff',
      }}>
      <div
        style={{
          width: '100%',
          maxWidth: '1100px',
          margin: '0 auto',
          padding: '14px',
        }}>
        <div
          style={{
            backgroundColor: TOKENS.panel,
            border: `1px solid ${TOKENS.panelBorder}`,
            padding: '14px',
          }}>
          {/* a) Back / Change team button */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              flexWrap: 'wrap',
              marginBottom: '12px',
            }}>
            <button
              ref={(el) => {
                uiRefMap.current.changeTeam = el;
              }}
              type="button"
              data-testid="training-back-btn"
              onClick={onChangeTeam}
              className="tl-focusable cursor-pointer"
              style={{
                backgroundColor: TOKENS.panel,
                border: '1px solid rgba(255, 255, 255, 0.4)',
                borderRadius: '2px',
                padding: '7px 12px',
                fontSize: '13px',
                fontWeight: 700,
                color: '#ffffff',
                textTransform: 'uppercase',
                outline: isFocused('changeTeam') ? `3px solid ${TOKENS.yellow}` : 'none',
                outlineOffset: '2px',
              }}>
              &larr; Back to Central
            </button>
            {anyTired && (
              <button
                ref={(el) => {
                  uiRefMap.current.restSquad = el;
                }}
                type="button"
                data-testid="training-rest-squad"
                onClick={onRestSquad}
                className="tl-focusable cursor-pointer"
                style={{
                  backgroundColor: TOKENS.yellow,
                  border: `1px solid ${TOKENS.goldBorder}`,
                  borderRadius: '2px',
                  padding: '7px 12px',
                  fontSize: '13px',
                  fontWeight: 700,
                  color: '#222222',
                  textTransform: 'uppercase',
                  outline: isFocused('restSquad') ? `3px solid ${TOKENS.yellow}` : 'none',
                  outlineOffset: '2px',
                }}>
                Rest Squad (100%)
              </button>
            )}
          </div>

          {/* b) Heading */}
          <h1
            style={{
              fontSize: '18px',
              color: TOKENS.pink,
              letterSpacing: '0.16em',
              textTransform: 'uppercase',
              margin: '0 0 8px 0',
              fontWeight: 700,
            }}>
            {teamId === 'usa' ? 'USA' : 'NIGERIA'} TRAINING LIST
          </h1>

          {/* c) Row: "Sent to training" left, count right, 14px, thin divider */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '14px',
              fontWeight: 700,
              paddingBottom: '8px',
              borderBottom: `1px solid ${TOKENS.panelBorder}`,
            }}>
            <span>Sent to training</span>
            <span data-testid="training-count" style={{color: TOKENS.yellow}}>{inTrainingPlayers.length}</span>
          </div>

          {/* d) Sticky bar while scrolling: Send button, Filter Tabs, Hint */}
          <div
            ref={stickyBarRef}
            style={{
              position: 'sticky',
              top: 0,
              zIndex: 20,
              backgroundColor: TOKENS.panel,
              paddingTop: '10px',
              paddingBottom: '10px',
              borderBottom: `1px solid ${TOKENS.panelBorder}`,
            }}>
            <button
              ref={(el) => {
                uiRefMap.current.send = el;
              }}
              type="button"
              data-testid="training-send-btn"
              disabled={!canSend}
              onClick={onSendSelected}
              className="tl-focusable w-full"
              style={{
                backgroundColor: TOKENS.red,
                border: `1px solid ${TOKENS.pink}`,
                borderRadius: '2px',
                padding: '9px 12px',
                marginBottom: '10px',
                fontSize: '15px',
                fontWeight: 700,
                letterSpacing: '0.08em',
                color: '#ffffff',
                textTransform: 'uppercase',
                opacity: canSend ? 1 : 0.4,
                cursor: canSend ? 'pointer' : 'not-allowed',
                outline: isFocused('send') ? `3px solid ${TOKENS.yellow}` : 'none',
                outlineOffset: '2px',
              }}>
              {selectedPlayer && !selectedAlreadySent
                ? selectedIsTired
                  ? `${selectedPlayer.name} — Tired (${selectedStamina}%)`
                  : `Send ${selectedPlayer.name} to Training`
                : 'Send to Training'}
            </button>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '6px',
                marginBottom: '8px',
              }}>
              {FILTER_TABS.map((tab) => {
                const active = filterTab === tab;
                const tabId = `tab:${tab}`;
                const focused = isFocused(tabId);
                return (
                  <button
                    key={tab}
                    ref={(el) => {
                      uiRefMap.current[tabId] = el;
                    }}
                    type="button"
                    data-testid={`training-filter-${tab}`}
                    onClick={() => onSelectFilterTab(tab)}
                    className="tl-focusable cursor-pointer"
                    style={{
                      backgroundColor: active ? TOKENS.yellow : 'rgba(255,255,255,0.08)',
                      color: active ? '#222222' : '#ffffff',
                      border: active
                        ? `1px solid ${TOKENS.yellow}`
                        : '1px solid rgba(255,255,255,0.2)',
                      borderRadius: '2px',
                      padding: '7px 12px',
                      fontSize: '13px',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      outline: focused ? `3px solid ${TOKENS.yellow}` : 'none',
                      outlineOffset: '2px',
                    }}>
                    {tab}
                  </button>
                );
              })}
            </div>

            <div
              data-testid="training-hint"
              role="status"
              style={{
                fontSize: '13px',
                color: notice ? TOKENS.pink : TOKENS.yellow,
                fontWeight: 700,
              }}>
              {notice || hintText}
            </div>
          </div>

          {/* e) Player groups (scroll freely; cards min 280px wide, 1 col on phone) */}
          <div>
            {visibleGroups.map((group) => {
              const playersInGroup = availablePlayers.filter(
                (p) => getPositionGroup(p.position) === group,
              );
              return (
                <section key={group}>
                  <h2
                    style={{
                      fontSize: '14px',
                      color: TOKENS.pink,
                      letterSpacing: '0.12em',
                      textTransform: 'uppercase',
                      marginTop: '16px',
                      marginBottom: '4px',
                      fontWeight: 700,
                    }}>
                    {GROUP_HEADINGS[group]} ({playersInGroup.length})
                  </h2>
                  {playersInGroup.length === 0 ? (
                    <div
                      style={{
                        fontSize: '13px',
                        color: 'rgba(255,255,255,0.55)',
                        padding: '8px 0',
                      }}>
                      All players in this group are in training.
                    </div>
                  ) : (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))',
                        gap: '8px',
                      }}>
                      {playersInGroup.map((p) => (
                        <PlayerCard
                          key={p.id}
                          buttonRef={(el) => {
                            cardRefMap.current[p.id] = el;
                          }}
                          player={p}
                          overall={playerOveralls[p.id] ?? p.baseOverall}
                          stamina={playerStamina[p.id] ?? 100}
                          ratingDelta={playerRatingDeltas[p.id] ?? 0}
                          selected={selectedPlayerId === p.id}
                          focused={isFocused(`card:${p.id}`)}
                          onClick={() => onSelectCard(p)}
                        />
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          {/* f) "IN TRAINING" heading and list below */}
          <section
            data-testid="training-in-training"
            style={{
              marginTop: '22px',
              paddingTop: '12px',
              borderTop: `1px solid ${TOKENS.panelBorder}`,
            }}>
            <h2
              style={{
                fontSize: '14px',
                color: TOKENS.pink,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                marginTop: 0,
                marginBottom: '6px',
                fontWeight: 700,
              }}>
              IN TRAINING ({inTrainingPlayers.length})
            </h2>
            {inTrainingPlayers.length === 0 ? (
              <div
                style={{
                  fontSize: '13px',
                  color: 'rgba(255,255,255,0.55)',
                  padding: '6px 0',
                }}>
                No players sent to training yet.
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))',
                  gap: '8px',
                }}>
                {inTrainingPlayers.map((p) => {
                  const st = playerStamina[p.id] ?? 100;
                  return (
                    <div key={p.id} style={{display: 'flex', flexDirection: 'column', gap: '4px'}}>
                      <PlayerCard
                        buttonRef={(el) => {
                          cardRefMap.current[p.id] = el;
                        }}
                        player={p}
                        overall={playerOveralls[p.id] ?? p.baseOverall}
                        stamina={st}
                        ratingDelta={playerRatingDeltas[p.id] ?? 0}
                        selected={false}
                        focused={isFocused(`card:${p.id}`)}
                        onClick={() => onLaunchTraining(p)}
                      />
                      {onRecall && (
                        <button
                          type="button"
                          data-testid={`training-recall-${p.id}`}
                          onClick={() => onRecall(p.id)}
                          style={{
                            backgroundColor: TOKENS.red,
                            border: `1px solid ${TOKENS.pink}`,
                            borderRadius: '2px',
                            padding: '4px 8px',
                            fontSize: '11px',
                            fontWeight: 700,
                            color: '#ffffff',
                            textTransform: 'uppercase',
                            cursor: 'pointer',
                          }}>
                          Recall session
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
