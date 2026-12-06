import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Trophy, Crown, X, UserCog, RefreshCw } from 'lucide-react';
import AvatarBadge from './AvatarBadge';
import { fetchLeaderboard, isUserOnline } from '../services/AccountService';
import { calculateXPLevel, CEFR_COLORS } from '../utils';

const LEVEL_COLORS = CEFR_COLORS;

function PodiumSlot({ entry, rank, heightClass, isCurrentUser, boardMode, onSelectUser }) {
  const medalStyles = {
    1: {
      border: 'border-amber-400',
      pedestalBg: 'bg-gradient-to-b from-amber-500/30 to-amber-900/20 border-amber-400/60',
      rankColor: 'text-amber-300',
    },
    2: {
      border: 'border-slate-300',
      pedestalBg: 'bg-gradient-to-b from-slate-400/25 to-slate-800/20 border-slate-400/50',
      rankColor: 'text-slate-200',
    },
    3: {
      border: 'border-orange-500',
      pedestalBg: 'bg-gradient-to-b from-orange-500/25 to-orange-950/20 border-orange-500/50',
      rankColor: 'text-orange-300',
    },
  }[rank];

  const levelColor = LEVEL_COLORS[entry?.cefrLevel] || '#64748b';
  const xpLevel = entry?.xpLevel ?? calculateXPLevel(entry?.totalXP || 0).level;
  const totalXP = entry?.totalXP || 0;
  const cefrClass = entry?.cefrLevel || 'A0';
  const knownWords = entry?.masteredWords || 0;

  return (
    <div className="flex flex-col items-center min-w-0 flex-1">
      {entry ? (
        <div className="flex flex-col items-center mb-2.5 w-full min-w-0 px-1">
          {rank === 1 && (
            <Crown className="w-5 h-5 text-amber-400 mb-1" aria-hidden="true" />
          )}
          <button
            type="button"
            onClick={() => onSelectUser?.(entry)}
            className="flex flex-col items-center w-full min-w-0 group focus:outline-none"
            title={`View ${entry.displayName}'s profile`}
          >
            <AvatarBadge
              photoUrl={entry.photoUrl}
              displayName={entry.displayName}
              size={rank === 1 ? 'lg' : 'md'}
              className={`${medalStyles.border} group-hover:scale-105 transition-transform`}
              presenceStatus={isCurrentUser || isUserOnline(entry) ? 'online' : null}
            />
            <div className="mt-1.5 text-xs sm:text-sm font-bold text-text group-hover:text-accent group-hover:underline truncate max-w-full text-center transition-colors">
              {entry.displayName}
              {isCurrentUser ? ' (You)' : ''}
            </div>
          </button>

          <div className="text-[11px] sm:text-xs font-bold tabular-nums text-center mt-0.5 flex flex-wrap items-center justify-center gap-x-1">
            {boardMode === 'xp' ? (
              <>
                <span className="text-accent">Lv {xpLevel}</span>
                <span className="text-gray-500">·</span>
                <span className="text-gray-200">{totalXP.toLocaleString()} XP</span>
              </>
            ) : (
              <>
                <span style={{ color: levelColor }}>Class {cefrClass}</span>
                <span className="text-gray-500">·</span>
                <span className="text-emerald-400">{knownWords.toLocaleString()} words</span>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center mb-2 opacity-40">
          <div className="w-12 h-12 rounded-full border-2 border-dashed border-gray-700 flex items-center justify-center text-gray-600 text-sm font-bold">
            ?
          </div>
          <div className="mt-1.5 text-xs text-gray-600">Open Spot</div>
        </div>
      )}

      {/* Pedestal Step */}
      <div
        className={`w-full ${heightClass} rounded-t-xl border-t-2 border-x ${medalStyles.pedestalBg} flex flex-col items-center justify-center`}
      >
        <span className={`text-lg sm:text-2xl font-extrabold tabular-nums ${medalStyles.rankColor}`}>
          #{rank}
        </span>
      </div>
    </div>
  );
}

export default function LeaderboardModal({
  isOpen,
  onClose,
  user,
  authLoading,
  onSignIn,
  onOpenAccount,
  onSelectUser,
}) {
  const [boardMode, setBoardMode] = useState('class');
  const [cachedBoards, setCachedBoards] = useState({ class: null, xp: null });
  const [loading, setLoading] = useState(false);
  const cachedBoardsRef = useRef({ class: null, xp: null });
  const requestIdRef = useRef(0);
  const uid = user?.uid || null;

  const loadBoard = useCallback(async (mode, forceRefresh = false) => {
    if (!uid) return;
    if (!forceRefresh && cachedBoardsRef.current[mode] !== null) {
      return;
    }
    const reqId = ++requestIdRef.current;
    setLoading(true);
    try {
      const list = await fetchLeaderboard(mode);
      if (requestIdRef.current === reqId) {
        cachedBoardsRef.current = { ...cachedBoardsRef.current, [mode]: list };
        setCachedBoards(cachedBoardsRef.current);
      }
    } catch {
      // Error surfaced via handleFirestoreError
    } finally {
      if (requestIdRef.current === reqId) {
        setLoading(false);
      }
    }
  }, [uid]);

  useEffect(() => {
    if (!isOpen) {
      if (cachedBoardsRef.current.class !== null || cachedBoardsRef.current.xp !== null) {
        cachedBoardsRef.current = { class: null, xp: null };
        setCachedBoards({ class: null, xp: null });
      }
      return;
    }
    if (!uid) return;
    loadBoard(boardMode, false);
  }, [isOpen, uid, boardMode, loadBoard]);

  if (!isOpen) return null;

  const entries = cachedBoards[boardMode] || [];
  const top1 = entries[0] || null;
  const top2 = entries[1] || null;
  const top3 = entries[2] || null;
  const restEntries = entries.slice(3);
  const myIndex = user ? entries.findIndex((e) => e.uid === user.uid) : -1;

  return (
    <div
      className="fixed inset-0 bg-pitch/90 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-card border-2 border-accent/50 rounded-2xl p-5 sm:p-6 max-w-xl w-full max-h-[90dvh] overflow-y-auto flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-6 h-6 text-amber-400 shrink-0" />
            <div>
              <h2 className="text-xl font-bold text-accent">Leaderboard</h2>
              <p className="text-xs text-gray-400">
                {boardMode === 'xp'
                  ? 'Ranked by Mastery Level & Total XP · Tap any name to view profile'
                  : 'Ranked by CEFR Class & Words Known · Tap any name to view profile'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {user && (
              <>
                <button
                  onClick={() => loadBoard(boardMode, true)}
                  disabled={loading}
                  className="p-2 rounded-lg bg-gray-900 border border-gray-800 text-gray-400 hover:text-accent hover:border-accent disabled:opacity-50"
                  aria-label="Refresh leaderboard"
                  title="Refresh"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-accent' : ''}`} />
                </button>
                <button
                  onClick={() => {
                    onClose();
                    onOpenAccount();
                  }}
                  className="px-3 py-2 rounded-lg bg-gray-900 border border-gray-700 text-xs font-semibold text-gray-200 hover:border-accent flex items-center gap-1.5"
                >
                  <UserCog className="w-4 h-4 text-accent" />
                  Profile
                </button>
              </>
            )}
            <button
              onClick={onClose}
              className="p-2 rounded-lg bg-gray-900 border border-gray-800 text-gray-400 hover:text-white hover:border-accent"
              aria-label="Close leaderboard"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Class & Words / Level & XP Toggle */}
        {user && (
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-gray-950 border border-gray-800 rounded-xl">
            <button
              onClick={() => setBoardMode('class')}
              className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-bold transition-colors ${
                boardMode === 'class'
                  ? 'bg-accent text-pitch'
                  : 'text-gray-400 hover:text-text'
              }`}
            >
              Class &amp; Words
            </button>
            <button
              onClick={() => setBoardMode('xp')}
              className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-bold transition-colors ${
                boardMode === 'xp'
                  ? 'bg-accent text-pitch'
                  : 'text-gray-400 hover:text-text'
              }`}
            >
              Level &amp; XP
            </button>
          </div>
        )}

        {!user ? (
          <div className="py-6 text-center space-y-5">
            {/* Preview Pedestal Silhouette */}
            <div className="flex items-end justify-center gap-3 max-w-xs mx-auto pt-4 opacity-60">
              <div className="flex-1 h-16 rounded-t-xl border border-slate-600 bg-slate-800/40 flex items-center justify-center font-bold text-slate-400">
                #2
              </div>
              <div className="flex-1 h-24 rounded-t-xl border border-amber-500/60 bg-amber-500/20 flex flex-col items-center justify-center font-bold text-amber-300">
                <Crown className="w-4 h-4 mb-1" />
                #1
              </div>
              <div className="flex-1 h-12 rounded-t-xl border border-orange-600/60 bg-orange-900/30 flex items-center justify-center font-bold text-orange-300">
                #3
              </div>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-lg font-bold text-text">Claim Your Spot on the Podium</h3>
              <p className="text-sm text-gray-400 max-w-sm mx-auto">
                Sign in with your account to track your daily streak, compete by CEFR Class (A0–C2) and XP Level, and add study friends.
              </p>
            </div>

            <button
              onClick={onSignIn}
              disabled={authLoading}
              className="w-full max-w-xs mx-auto py-3.5 px-5 bg-accent text-pitch font-bold text-base rounded-xl hover:bg-opacity-90 active:scale-[0.98] transition-transform disabled:opacity-60"
            >
              {authLoading ? 'Signing in...' : 'Sign in with Google'}
            </button>
          </div>
        ) : loading && entries.length === 0 ? (
          <div className="py-12 text-center text-sm text-gray-400">
            Loading leaderboard...
          </div>
        ) : entries.length === 0 ? (
          <div className="py-10 text-center text-sm text-gray-400">
            {boardMode === 'xp'
              ? 'No XP recorded yet—study cards to earn XP and climb the ranks!'
              : 'No rankings yet—learn words to advance your Class!'}
          </div>
        ) : (
          <>
            {/* 3-Step Pedestal (2nd - 1st - 3rd) */}
            <div className="bg-gray-950 border border-gray-800 rounded-2xl pt-5 px-3 sm:px-5 pb-0 overflow-hidden">
              <div className="flex items-end justify-center gap-2 sm:gap-4">
                <PodiumSlot
                  entry={top2}
                  rank={2}
                  heightClass="h-16 sm:h-20"
                  isCurrentUser={top2?.uid === user.uid}
                  boardMode={boardMode}
                  onSelectUser={onSelectUser}
                />
                <PodiumSlot
                  entry={top1}
                  rank={1}
                  heightClass="h-24 sm:h-28"
                  isCurrentUser={top1?.uid === user.uid}
                  boardMode={boardMode}
                  onSelectUser={onSelectUser}
                />
                <PodiumSlot
                  entry={top3}
                  rank={3}
                  heightClass="h-12 sm:h-16"
                  isCurrentUser={top3?.uid === user.uid}
                  boardMode={boardMode}
                  onSelectUser={onSelectUser}
                />
              </div>
            </div>

            {/* Your current rank summary */}
            {myIndex >= 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-accent/10 border border-accent/30 rounded-xl text-xs sm:text-sm">
                <span className="text-gray-200 font-medium">
                  Your Rank: <strong className="text-accent tabular-nums">#{myIndex + 1}</strong>
                </span>
                <span className="text-gray-200 font-semibold tabular-nums flex items-center gap-1.5">
                  {boardMode === 'xp' ? (
                    <>
                      <span className="text-accent">
                        Lv {entries[myIndex].xpLevel ?? calculateXPLevel(entries[myIndex].totalXP || 0).level}
                      </span>
                      <span className="text-gray-500">·</span>
                      <span className="text-gray-200">
                        {(entries[myIndex].totalXP || 0).toLocaleString()} XP
                      </span>
                    </>
                  ) : (
                    <>
                      <span style={{ color: LEVEL_COLORS[entries[myIndex].cefrLevel] || '#64748b' }}>
                        Class {entries[myIndex].cefrLevel || 'A0'}
                      </span>
                      <span className="text-gray-500">·</span>
                      <span className="text-emerald-400">
                        {(entries[myIndex].masteredWords || 0).toLocaleString()} words
                      </span>
                    </>
                  )}
                </span>
              </div>
            )}

            {/* Remaining Ranked Rows (#4+) */}
            {restEntries.length > 0 && (
              <div className="border border-gray-800 rounded-xl divide-y divide-gray-800/80 bg-gray-950/60 overflow-hidden">
                {restEntries.map((entry, idx) => {
                  const rank = idx + 4;
                  const isMe = entry.uid === user.uid;
                  const levelColor = LEVEL_COLORS[entry.cefrLevel] || '#64748b';
                  const rowXpLevel = entry.xpLevel ?? calculateXPLevel(entry.totalXP || 0).level;
                  const rowTotalXP = entry.totalXP || 0;
                  const rowKnownWords = entry.masteredWords || 0;
                  return (
                    <button
                      key={entry.uid}
                      type="button"
                      onClick={() => onSelectUser?.(entry)}
                      className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-gray-900/70 transition-colors ${
                        isMe ? 'bg-accent/10' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-6 text-xs font-bold text-gray-500 tabular-nums text-center shrink-0">
                          #{rank}
                        </span>
                        <AvatarBadge
                          photoUrl={entry.photoUrl}
                          displayName={entry.displayName}
                          size="sm"
                          presenceStatus={isMe || isUserOnline(entry) ? 'online' : null}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-text hover:text-accent truncate">
                            {entry.displayName}
                            {isMe && <span className="text-accent ml-1.5 text-xs">(You)</span>}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 text-xs sm:text-sm font-bold tabular-nums">
                        {boardMode === 'xp' ? (
                          <>
                            <span className="text-accent">Lv {rowXpLevel}</span>
                            <span className="text-gray-600">·</span>
                            <span className="text-gray-200">{rowTotalXP.toLocaleString()} XP</span>
                          </>
                        ) : (
                          <>
                            <span style={{ color: levelColor }}>Class {entry.cefrLevel || 'A0'}</span>
                            <span className="text-gray-600">·</span>
                            <span className="text-emerald-400">{rowKnownWords.toLocaleString()} words</span>
                          </>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
