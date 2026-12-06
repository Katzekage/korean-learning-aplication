import React, { useState, useEffect } from 'react';
import { X, UserPlus, UserMinus, Check, Flame, UserCog, BookOpen, Calendar, Sparkles, Layers } from 'lucide-react';
import AvatarBadge from './AvatarBadge';
import { FOUNDATIONS_CHAPTERS } from '../data/foundationsData';
import { calculateXPLevel, CEFR_COLORS } from '../utils';
import { formatAccountAge, formatLastSeen, isUserOnline } from '../services/AccountService';

export default function UserProfileModal({
  isOpen,
  onClose,
  targetUser,
  currentUser,
  isFriend,
  onAddFriend,
  onRemoveFriend,
  onOpenOwnProfile,
}) {
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!isOpen) return undefined;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, [isOpen]);

  if (!isOpen || !targetUser) return null;

  const targetUid = targetUser.uid || targetUser.id;
  const isMe = Boolean(currentUser?.uid && targetUid === currentUser.uid);
  const online = isMe || isUserOnline(targetUser, now);
  const presenceLabel = isMe ? 'Online' : formatLastSeen(targetUser, now);
  const cefrClass = targetUser.cefrLevel || 'A0';
  const classColor = CEFR_COLORS[cefrClass] || CEFR_COLORS.A0;
  const xpLevel = targetUser.xpLevel ?? calculateXPLevel(targetUser.totalXP || 0).level;
  const streak = targetUser.effectiveStreak || 0;
  const weeklyXP = targetUser.effectiveWeeklyXP ?? 0;
  const knownWords = targetUser.masteredWords || 0;
  const studyingWords = Math.max(0, (targetUser.learnedWords || 0) - knownWords);
  const purpleWords = targetUser.purpleWords || 0;
  const legendaryWords = targetUser.legendaryWords || 0;
  const ascendantWords = targetUser.ascendantWords || 0;
  const completedChapters = targetUser.completedChapters ?? 0;
  const ascendantChapters = targetUser.ascendantChapters ?? 0;
  const currentChapter = targetUser.currentChapter || '—';
  const accountAge = formatAccountAge(targetUser.createdAt);

  const handleToggleFriend = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg('');
    try {
      if (isFriend) {
        await onRemoveFriend?.(targetUid);
      } else {
        await onAddFriend?.(targetUser);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Could not update friend.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-pitch/90 backdrop-blur-sm z-[60] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-card border border-gray-800 rounded-2xl max-w-sm w-full overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-gray-800/80 flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-text">Learner Profile</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-text hover:bg-gray-900 transition-colors"
            aria-label="Close learner profile"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Identity */}
          <div className="flex flex-col items-center text-center gap-2.5">
            <AvatarBadge
              photoUrl={targetUser.photoUrl}
              displayName={targetUser.displayName}
              size="lg"
              className="border-accent/60"
              presenceStatus={online ? 'online' : 'offline'}
            />
            <div className="min-w-0 max-w-full">
              <div className="text-lg font-bold text-text truncate inline-flex items-center justify-center gap-1.5 max-w-full">
                <span className="truncate">{targetUser.displayName || 'Learner'}</span>
                {isMe && <span className="text-accent text-xs shrink-0">(You)</span>}
              </div>
              {targetUser.username && (
                <div className="text-xs font-mono text-gray-400 mt-0.5 truncate">
                  @{targetUser.username}
                </div>
              )}
              <div className="mt-1 inline-flex items-center justify-center gap-1.5 text-xs font-medium">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    online
                      ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]'
                      : 'bg-gray-500'
                  }`}
                />
                <span className={online ? 'text-emerald-400' : 'text-gray-400'}>
                  {presenceLabel}
                </span>
              </div>
            </div>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="px-3.5 py-2.5 rounded-xl bg-gray-950/70 border border-gray-800/80 text-center">
              <div className="text-[11px] text-gray-400">CEFR Class</div>
              <div className="text-lg font-extrabold tabular-nums mt-0.5" style={{ color: classColor }}>
                Class {cefrClass}
              </div>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-gray-950/70 border border-gray-800/80 text-center">
              <div className="text-[11px] text-gray-400">Mastery Level</div>
              <div className="text-lg font-extrabold text-accent tabular-nums mt-0.5">
                Lv {xpLevel}
              </div>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-gray-950/70 border border-gray-800/80 text-center">
              <div className="text-[11px] text-gray-400 inline-flex items-center justify-center gap-1">
                <BookOpen className="w-3 h-3 text-emerald-400" />
                <span>Known Items</span>
              </div>
              <div className="text-base font-extrabold text-emerald-400 tabular-nums mt-0.5">
                {knownWords.toLocaleString()}
              </div>
              <div className="text-[10px] text-gray-500 tabular-nums">
                {studyingWords > 0
                  ? `Vocab & Foundations · +${studyingWords.toLocaleString()} Pot`
                  : '1d+ SRS · Vocab & Foundations'}
              </div>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-gray-950/70 border border-gray-800/80 text-center">
              <div className="text-[11px] text-gray-400 inline-flex items-center justify-center gap-1">
                <Calendar className="w-3 h-3 text-blue-400" />
                <span>Member For</span>
              </div>
              <div className="text-base font-extrabold text-text tabular-nums mt-0.5">
                {accountAge ? accountAge.durationLabel : '—'}
              </div>
              <div className="text-[10px] text-gray-500 truncate">
                {accountAge ? `Since ${accountAge.dateLabel}` : 'Join date unknown'}
              </div>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-gray-950/70 border border-gray-800/80 text-center">
              <div className="text-[11px] text-gray-400">Daily Streak</div>
              <div className="text-base font-bold text-amber-400 tabular-nums mt-0.5 inline-flex items-center justify-center gap-1">
                <Flame className="w-4 h-4" />
                <span>{streak}d</span>
              </div>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-gray-950/70 border border-gray-800/80 text-center">
              <div className="text-[11px] text-gray-400">This Week</div>
              <div className="text-base font-bold text-accent tabular-nums mt-0.5">
                +{weeklyXP.toLocaleString()} XP
              </div>
            </div>
          </div>

          {/* Chapter Progress */}
          <div className="px-3.5 py-2.5 rounded-xl bg-gray-950/70 border border-gray-800/80 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] text-gray-400 inline-flex items-center gap-1">
                <Layers className="w-3 h-3 text-accent shrink-0" />
                <span>Current Chapter</span>
              </div>
              <div className="text-sm font-bold text-text truncate tabular-nums mt-0.5">
                {currentChapter}
              </div>
            </div>
            <div className="text-right shrink-0 tabular-nums">
              <div className="text-xs font-bold chapter-completed-text">
                {completedChapters} / {185 + FOUNDATIONS_CHAPTERS.length} done
              </div>
              <div className="text-[10px] text-gray-500">
                {ascendantChapters > 0 ? (
                  <span className="relic-ascendant-text font-semibold inline-flex items-center gap-0.5">
                    <Sparkles className="w-2.5 h-2.5" />
                    {ascendantChapters} ascendant ch
                  </span>
                ) : (
                  'Foundations + Ch 1–185'
                )}
              </div>
            </div>
          </div>

          {/* Exponential SRS Milestones */}
          <div className="grid grid-cols-3 gap-2">
            <div className="px-2.5 py-2 rounded-xl border lot-purple min-w-0">
              <div className="text-[11px] font-bold lot-purple-text truncate">
                7d+ Purple
              </div>
              <div className="flex items-baseline gap-1 mt-0.5 tabular-nums">
                <strong className="text-sm font-extrabold lot-purple-text">
                  {purpleWords.toLocaleString()}
                </strong>
                <span className="text-[10px] text-gray-400 truncate">7–29d</span>
              </div>
            </div>

            <div className="px-2.5 py-2 rounded-xl border lot-legendary min-w-0">
              <div className="text-[11px] font-bold lot-legendary-text truncate">
                30d+ Gold
              </div>
              <div className="flex items-baseline gap-1 mt-0.5 tabular-nums">
                <strong className="text-sm font-extrabold lot-legendary-text">
                  {legendaryWords.toLocaleString()}
                </strong>
                <span className="text-[10px] text-gray-400 truncate">30–59d</span>
              </div>
            </div>

            <div className="px-2.5 py-2 rounded-xl border relic-ascendant min-w-0 overflow-hidden">
              <div className="text-[11px] font-bold relic-ascendant-text flex items-center gap-1 truncate">
                <Sparkles className="w-3 h-3 shrink-0 drop-shadow-[0_0_4px_rgba(239,68,68,0.5)]" />
                <span className="truncate">Ascendant</span>
              </div>
              <div className="flex items-baseline gap-1 mt-0.5 tabular-nums">
                <strong className="text-sm font-extrabold relic-ascendant-text">
                  {ascendantWords.toLocaleString()}
                </strong>
                <span className="text-[10px] relic-ascendant-sub opacity-80 truncate">21d+/60d+</span>
              </div>
            </div>
          </div>

          {errorMsg && (
            <p className="text-xs text-red-400 bg-red-950/40 border border-red-800/60 rounded-xl px-3 py-2">
              {errorMsg}
            </p>
          )}

          {/* Action */}
          {isMe ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenOwnProfile?.();
              }}
              className="w-full py-3 px-4 rounded-xl bg-gray-900 border border-gray-700 hover:border-accent text-text font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
            >
              <UserCog className="w-4 h-4 text-accent" />
              <span>Edit Your Profile</span>
            </button>
          ) : isFriend ? (
            <div className="space-y-2">
              <div className="w-full py-2 px-3 rounded-xl bg-accent/10 border border-accent/30 text-accent font-semibold text-xs inline-flex items-center justify-center gap-1.5">
                <Check className="w-4 h-4" />
                <span>In your Friend List</span>
              </div>
              <button
                type="button"
                onClick={handleToggleFriend}
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-xl bg-gray-950 border border-gray-800 hover:border-red-500/60 text-gray-300 hover:text-red-300 font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
              >
                <UserMinus className="w-4 h-4" />
                <span>{busy ? 'Removing...' : 'Remove Friend'}</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleToggleFriend}
              disabled={busy}
              className="w-full py-3 px-4 rounded-xl bg-accent text-pitch font-bold text-sm hover:bg-opacity-90 active:scale-[0.98] transition-transform inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <UserPlus className="w-4 h-4" />
              <span>{busy ? 'Adding...' : 'Add Friend'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
