import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Clock, Sparkles, Award, Zap, Info, Layers } from 'lucide-react';
import {
  getLotSummary,
  calculateClassProgress,
  calculateXPLevel,
  getClassCurve,
  loadActivityData,
  formatRemainingLock,
  DEFAULT_FOUNDATIONS_COUNT,
  DEFAULT_TOTAL_CURRICULUM_ITEMS,
  FOUNDATION_XP_TIERS,
  XP_TIERS,
} from '../utils';

const TIER_GUIDE = [
  {
    stage: 'Foundations Fast-Track',
    detail: `Study (${FOUNDATION_XP_TIERS.STUDIED} XP) → Pass Check / 1d (${FOUNDATION_XP_TIERS.LEARNED} XP) → 3d (${FOUNDATION_XP_TIERS.SRS_3D} XP) → 7d Purple (${FOUNDATION_XP_TIERS.PURPLE_LOT} XP) → 21d+ Ascendant (${FOUNDATION_XP_TIERS.ASCENDANT} XP)`,
    xp: `${FOUNDATION_XP_TIERS.STUDIED}–${FOUNDATION_XP_TIERS.ASCENDANT} XP`,
    delta: 'Separate Review Queue',
  },
  {
    stage: '1. Vocab Exposure',
    detail: 'Read a dictionary card or reveal a flashcard',
    xp: `${XP_TIERS.EXPOSURE} XP`,
    delta: `+${XP_TIERS.EXPOSURE} XP`,
  },
  {
    stage: '2. Day-1 Learning Pot',
    detail: '1 Forgot (reset), 2 Hard (+1, 5 reps), 3 Good (+2, 3 reps), 4 Easy (+3, 2 reps → 3d)',
    xp: `${XP_TIERS.FIRST_RECALL} XP`,
    delta: `+${XP_TIERS.FIRST_RECALL - XP_TIERS.EXPOSURE} XP`,
  },
  {
    stage: '3. Known Word · 1d / 2d / 4d',
    detail: `Graduates to CEFR Class (1d: ${XP_TIERS.LEARNED} XP → 2–3d: ${XP_TIERS.SRS_2D} XP → 4–6d: ${XP_TIERS.SRS_4D} XP)`,
    xp: `${XP_TIERS.LEARNED}–${XP_TIERS.SRS_4D} XP`,
    delta: `+${XP_TIERS.LEARNED - XP_TIERS.FIRST_RECALL} to +${XP_TIERS.SRS_4D - XP_TIERS.SRS_2D} XP`,
  },
  {
    stage: '4. 7d+ Purple Milestone · 7d / 16d',
    detail: `7–15d spacing (${XP_TIERS.PURPLE_LOT} XP) → 16–29d spacing (${XP_TIERS.SRS_16D} XP)`,
    xp: `${XP_TIERS.PURPLE_LOT}–${XP_TIERS.SRS_16D} XP`,
    delta: `+${XP_TIERS.PURPLE_LOT - XP_TIERS.SRS_4D} / +${XP_TIERS.SRS_16D - XP_TIERS.PURPLE_LOT} XP`,
  },
  {
    stage: '5. 30d+ Legendary Milestone',
    detail: 'Reached once vocab review spacing reaches 30–59 days',
    xp: `${XP_TIERS.GOLD_LOT} XP`,
    delta: `+${XP_TIERS.GOLD_LOT - XP_TIERS.SRS_16D} XP`,
  },
  {
    stage: '6. Red Ascendant',
    detail: 'Long-term mastery unlocked at 60d+ (Vocab) or 21d+ (Foundations)',
    xp: `${XP_TIERS.ASCENDANT} XP`,
    delta: `+${XP_TIERS.ASCENDANT - XP_TIERS.GOLD_LOT} XP`,
  },
];

export default function VocabStats({
  onReviewLot,
  onReviewFoundations,
  totalVocabWords = DEFAULT_TOTAL_CURRICULUM_ITEMS,
}) {
  const effectiveTotalWords = totalVocabWords > 0 ? totalVocabWords : DEFAULT_TOTAL_CURRICULUM_ITEMS;
  const lastSigRef = useRef('');

  const getStorageSignature = () => {
    try {
      const minuteBucket = Math.floor(Date.now() / 60000);
      return `${localStorage.getItem('wordStates') || ''}::${localStorage.getItem('activityData') || ''}::${minuteBucket}`;
    } catch {
      return '';
    }
  };

  const readSnapshot = useCallback(() => {
    const now = Date.now();
    const lots = getLotSummary(now);
    const classProg = calculateClassProgress(lots.knownWordsCount, effectiveTotalWords);
    const xpLevel = calculateXPLevel(lots.totalXP);
    const activity = loadActivityData();
    lastSigRef.current = getStorageSignature();
    return {
      now,
      lots,
      classProg,
      xpLevel,
      weeklyXP: activity.weeklyXP || 0,
    };
  }, [effectiveTotalWords]);

  const [snapshot, setSnapshot] = useState(() => readSnapshot());

  useEffect(() => {
    const refreshDirect = () => setSnapshot(readSnapshot());
    const refreshIfChanged = () => {
      const sig = getStorageSignature();
      if (sig && sig === lastSigRef.current) return;
      setSnapshot(readSnapshot());
    };
    refreshIfChanged();
    const timerId = window.setInterval(refreshIfChanged, 30000);
    window.addEventListener('vocab-progress-updated', refreshDirect);
    window.addEventListener('focus', refreshIfChanged);
    window.addEventListener('storage', refreshDirect);
    return () => {
      window.clearInterval(timerId);
      window.removeEventListener('vocab-progress-updated', refreshDirect);
      window.removeEventListener('focus', refreshIfChanged);
      window.removeEventListener('storage', refreshDirect);
    };
  }, [readSnapshot]);

  const { now, lots, classProg, xpLevel, weeklyXP } = snapshot;
  const curve = getClassCurve(effectiveTotalWords);

  return (
    <div className="space-y-3.5">
      {/* Separated Class (Known Items) & Level (XP) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Known Items -> Class */}
        <div className="p-4 rounded-xl bg-gray-950 border border-gray-800/90 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-gray-400 flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5" style={{ color: classProg.color }} />
                <span>Class · Known Items</span>
              </div>
              <div className="flex items-baseline gap-2.5 mt-1">
                <span className="text-3xl font-extrabold tabular-nums" style={{ color: classProg.color }}>
                  {classProg.currentClass}
                </span>
                <span className="text-xs font-medium text-gray-400">
                  {classProg.currentName} · {classProg.chapters}
                </span>
              </div>
            </div>

            <div className="text-right">
              <div className="text-lg font-bold tabular-nums" style={{ color: classProg.color }}>
                {classProg.knownWords.toLocaleString()}
              </div>
              <div className="text-[11px] text-gray-400 tabular-nums">
                / {classProg.totalVocabWords.toLocaleString()} known
              </div>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs text-gray-400 mb-1.5 tabular-nums">
              <span>
                {classProg.isMaxed
                  ? 'C2 Mastery Reached'
                  : `${classProg.wordsToNextTier.toLocaleString()} known items to ${classProg.nextClass}`}
              </span>
              <span className="font-semibold text-text">{classProg.percentToNext}%</span>
            </div>
            <div className="w-full h-2.5 bg-gray-900 rounded-full overflow-hidden border border-gray-800">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${classProg.percentToNext}%`,
                  backgroundColor: classProg.color,
                }}
              />
            </div>
          </div>
        </div>

        {/* Pure XP -> Level */}
        <div className="p-4 rounded-xl bg-gray-950 border border-gray-800/90 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-gray-400 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-accent" />
                <span>Level · Mastery XP</span>
              </div>
              <div className="flex items-baseline gap-2.5 mt-1">
                <span className="text-3xl font-extrabold text-accent tabular-nums">
                  Lv {xpLevel.level}
                </span>
                <span className="text-xs font-medium text-gray-400 tabular-nums">
                  {xpLevel.totalXP.toLocaleString()} XP total
                  {weeklyXP > 0 ? ` · +${weeklyXP.toLocaleString()} wk` : ''}
                </span>
              </div>
            </div>

            <div className="text-right">
              <div className="text-sm font-bold text-text tabular-nums">
                +{xpLevel.xpRemaining.toLocaleString()} XP
              </div>
              <div className="text-[11px] text-gray-400 tabular-nums">
                to Lv {xpLevel.level + 1}
              </div>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs text-gray-400 mb-1.5 tabular-nums">
              <span>
                {xpLevel.xpInLevel.toLocaleString()} / {xpLevel.xpNeededForNext.toLocaleString()} XP
              </span>
              <span className="font-semibold text-accent">{xpLevel.percentToNext}%</span>
            </div>
            <div className="w-full h-2.5 bg-gray-900 rounded-full overflow-hidden border border-gray-800">
              <div
                className="h-full rounded-full bg-accent transition-all duration-300"
                style={{ width: `${xpLevel.percentToNext}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Separated Primary Review Queues (Vocab SRS + Foundations Review) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Vocab SRS Review Due */}
        <div className="p-3.5 sm:p-4 rounded-xl bg-gray-950 border border-gray-800/90 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-text flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-accent shrink-0" />
              <span>Review Due · Vocab</span>
            </div>
            <div className="text-xs sm:text-sm text-gray-400 tabular-nums mt-0.5">
              <strong className={lots.srsDueCount > 0 ? 'text-accent' : 'text-gray-200'}>
                {lots.srsDueCount} ready
              </strong>{' '}
              / <strong className="text-gray-200">{lots.srsTotalCount}</strong> active
              {lots.learningCount > 0 && (
                <span className="text-gray-500"> · {lots.learningCount} in Pot</span>
              )}
            </div>
            <div className="text-[11px] text-gray-500 tabular-nums mt-0.5">
              {lots.srsDueCount === 0 && lots.srsNextUnlockAt
                ? `Next in ${formatRemainingLock(lots.srsNextUnlockAt, now)}`
                : `${lots.shortTermCount} in 1–6d · 1d→2d→4d→8d...`}
            </div>
          </div>
          {onReviewLot && (
            <button
              type="button"
              onClick={() => onReviewLot('srs_due')}
              disabled={lots.srsDueCount === 0}
              className={`min-h-[42px] px-4 rounded-xl font-bold text-xs sm:text-sm whitespace-nowrap transition-colors shrink-0 ${
                lots.srsDueCount > 0
                  ? 'bg-accent text-pitch hover:bg-opacity-90'
                  : 'bg-gray-900 border border-gray-800 text-gray-500 cursor-not-allowed'
              }`}
            >
              Review ({lots.srsDueCount})
            </button>
          )}
        </div>

        {/* Dedicated Foundations Review Due */}
        <div className="p-3.5 sm:p-4 rounded-xl bg-gray-950 border border-gray-800/90 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-text flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Foundations Review</span>
            </div>
            <div className="text-xs sm:text-sm text-gray-400 tabular-nums mt-0.5">
              <strong className={lots.foundationDueCount > 0 ? 'text-sky-400' : 'text-gray-200'}>
                {lots.foundationDueCount} ready
              </strong>{' '}
              · <strong className="text-gray-200">{lots.foundationKnownCount}</strong>/{DEFAULT_FOUNDATIONS_COUNT} known
            </div>
            <div className="text-[11px] text-gray-500 tabular-nums mt-0.5">
              {lots.foundationDueCount === 0 && lots.foundationNextUnlockAt
                ? `Next in ${formatRemainingLock(lots.foundationNextUnlockAt, now)}`
                : 'Grammar, Hangul & Numbers · 1d → 3d → 7d → 21d'}
            </div>
          </div>
          {onReviewFoundations && (
            <button
              type="button"
              onClick={onReviewFoundations}
              disabled={lots.foundationDueCount === 0}
              className={`min-h-[42px] px-4 rounded-xl font-bold text-xs sm:text-sm whitespace-nowrap transition-colors shrink-0 ${
                lots.foundationDueCount > 0
                  ? 'bg-sky-400 text-pitch hover:bg-sky-300'
                  : 'bg-gray-900 border border-gray-800 text-gray-500 cursor-not-allowed'
              }`}
            >
              Review ({lots.foundationDueCount})
            </button>
          )}
        </div>
      </div>

      {/* Ultra-slim Milestone Strip (Mobile-friendly) */}
      <div className="grid grid-cols-3 gap-2">
        <div className="px-2.5 py-2 rounded-lg border lot-purple flex items-center justify-between gap-1.5 min-w-0 tabular-nums">
          <span className="text-[11px] font-bold lot-purple-text truncate">7d+ Purple</span>
          <strong className="text-sm font-extrabold lot-purple-text shrink-0">{lots.purpleCount}</strong>
        </div>

        <div className="px-2.5 py-2 rounded-lg border lot-legendary flex items-center justify-between gap-1.5 min-w-0 tabular-nums">
          <span className="text-[11px] font-bold lot-legendary-text truncate">30d+ Gold</span>
          <strong className="text-sm font-extrabold lot-legendary-text shrink-0">{lots.legendaryCount}</strong>
        </div>

        <div className="px-2.5 py-2 rounded-lg border relic-ascendant flex items-center justify-between gap-1.5 min-w-0 overflow-hidden tabular-nums">
          <span className="text-[11px] font-bold relic-ascendant-text inline-flex items-center gap-1 truncate">
            <Sparkles className="w-3 h-3 shrink-0" />
            <span className="truncate">Ascendant</span>
          </span>
          <strong className="text-sm font-extrabold relic-ascendant-text shrink-0">{lots.ascendantCount}</strong>
        </div>
      </div>

      {/* CEFR Class Milestones (Known Items %) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
        {curve.tiers.map((tier) => {
          const isCurrent = classProg.currentClass === tier.level;
          return (
            <div
              key={tier.level}
              className={`flex items-center justify-between px-3 py-2 rounded-lg border transition-colors ${
                isCurrent ? 'bg-gray-950' : 'bg-gray-950/70 border-gray-800/80'
              }`}
              style={
                isCurrent
                  ? { borderColor: tier.color, backgroundColor: `${tier.color}18` }
                  : undefined
              }
            >
              <span className="font-bold" style={{ color: tier.color }}>
                {tier.level}
              </span>
              <span className={`tabular-nums text-[11px] ${isCurrent ? 'text-text font-semibold' : 'text-gray-400'}`}>
                {tier.wordsRequired.toLocaleString()}+
              </span>
            </div>
          );
        })}
      </div>

      {/* Word Mastery & XP Tiers Info Section */}
      <section className="p-4 sm:p-5 rounded-xl bg-gray-950 border border-gray-800/90 space-y-3.5">
        <div className="flex items-center gap-2 text-sm font-bold text-text">
          <Info className="w-4 h-4 text-accent shrink-0" />
          <h3>How Mastery, Foundations & XP Tiers Work</h3>
        </div>
        <p className="text-xs sm:text-sm text-gray-400 leading-relaxed">
          All XP is <strong className="text-gray-200">non-stacking</strong>—advancing to a higher milestone only adds the XP difference to your <strong className="text-accent">Level</strong>, and both <strong className="text-gray-200">Vocab</strong> &amp; <strong className="text-sky-400">Foundations</strong> count toward Known Items and CEFR Class. Vocab uses the Day-1 Pot + Exponential Queue (<code className="text-gray-300">1d→2d→4d→8d→16d→32d→60d+</code>), while Foundations use an interactive Concept Check queue (<code className="text-gray-300">1d→3d→7d→21d+</code>).
        </p>

        <div className="divide-y divide-gray-800/80 border border-gray-800/80 rounded-lg overflow-hidden">
          {TIER_GUIDE.map((row) => (
            <div
              key={row.stage}
              className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-pitch/60 text-xs"
            >
              <div className="min-w-0">
                <div className="font-semibold text-text">{row.stage}</div>
                <div className="text-gray-400 text-[11px] mt-0.5">{row.detail}</div>
              </div>
              <div className="text-right shrink-0 tabular-nums">
                <div className="font-bold text-accent">{row.xp}</div>
                <div className="text-[11px] text-gray-500">{row.delta}</div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
