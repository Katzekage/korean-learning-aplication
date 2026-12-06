import React, { useMemo } from 'react';
import {
  getLotSummary,
  calculateClassProgress,
  calculateXPLevel,
  DEFAULT_TOTAL_CURRICULUM_ITEMS,
} from '../utils';

export default function PostSprintStats({ stats, onBack }) {
  const { lots, classProg, xpLevel } = useMemo(() => {
    const lotSummary = getLotSummary();
    return {
      lots: lotSummary,
      classProg: calculateClassProgress(lotSummary.knownWordsCount, DEFAULT_TOTAL_CURRICULUM_ITEMS),
      xpLevel: calculateXPLevel(lotSummary.totalXP),
    };
  }, []);

  const safeStats = stats || {};
  let titleText = 'Session Complete!';
  if (safeStats.mode === 'srs_due') {
    titleText = 'SRS Review Complete!';
  } else if (safeStats.mode === 'foundation') {
    titleText = 'Foundations Lesson Complete!';
  } else if (safeStats.mode === 'foundation_review') {
    titleText = 'Foundations Review Complete!';
  } else if (safeStats.mode === 'month_lot') {
    titleText = '30-Day Lot Complete!';
  } else if (safeStats.mode === 'learned_words') {
    titleText = '7-Day Lot Complete!';
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-[100dvh] gap-6 sm:gap-8 px-4 sm:px-6 py-8 bg-pitch text-text">
      <div className="text-center space-y-1">
        <h1 className="text-3xl sm:text-5xl font-bold text-accent">{titleText}</h1>
        {typeof safeStats.xpEarned === 'number' && (
          <p className="text-sm sm:text-base font-semibold text-emerald-300 tabular-nums">
            +{safeStats.xpEarned.toLocaleString()} XP earned
            {safeStats.promotedCount > 0 && ` · ${safeStats.promotedCount} promoted`}
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-5 w-full max-w-3xl">
        <div className="bg-card border border-gray-800 rounded-xl p-5 text-center">
          <p className="text-gray-400 text-xs mb-1">Accuracy</p>
          <p className="text-3xl font-bold text-accent tabular-nums">{safeStats.accuracy ?? 0}%</p>
        </div>

        <div className="bg-card border border-gray-800 rounded-xl p-5 text-center">
          <p className="text-gray-400 text-xs mb-1">XP Gained</p>
          <p className="text-3xl font-bold text-emerald-400 tabular-nums">+{safeStats.xpEarned ?? 0}</p>
        </div>

        <div className="bg-card border border-gray-800 rounded-xl p-5 text-center">
          <p className="text-gray-400 text-xs mb-1">Known Items</p>
          <p className="text-3xl font-bold text-text tabular-nums">{lots.knownWordsCount.toLocaleString()}</p>
        </div>

        <div className="bg-card border border-gray-800 rounded-xl p-5 text-center">
          <p className="text-gray-400 text-xs mb-1">Streak Hits</p>
          <p className="text-3xl font-bold text-amber-400 tabular-nums">{safeStats.currentStreak ?? 0}</p>
        </div>
      </div>

      {/* Separated Class (Known Words) & XP Level */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full max-w-3xl">
        <div className="bg-card border border-gray-800 rounded-xl p-5 space-y-3">
          <div className="flex justify-between items-baseline">
            <div>
              <div className="text-xs text-gray-400 uppercase font-semibold">Class (Known Words)</div>
              <div className="text-3xl font-extrabold mt-0.5" style={{ color: classProg.color }}>
                {classProg.currentClass}
              </div>
              <div className="text-xs text-gray-400">{classProg.currentName}</div>
            </div>
            <div className="text-right tabular-nums">
              <div className="text-lg font-bold text-emerald-400">{classProg.knownWords} known</div>
              <div className="text-xs text-gray-400">
                {classProg.isMaxed
                  ? 'Max Class'
                  : `${classProg.wordsToNextTier} more to ${classProg.nextClass}`}
              </div>
            </div>
          </div>

          <div className="w-full h-3 bg-gray-900 rounded-full overflow-hidden border border-gray-800">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${classProg.percentToNext}%`, backgroundColor: classProg.color }}
            />
          </div>
        </div>

        <div className="bg-card border border-gray-800 rounded-xl p-5 space-y-3">
          <div className="flex justify-between items-baseline">
            <div>
              <div className="text-xs text-gray-400 uppercase font-semibold">XP Level</div>
              <div className="text-3xl font-extrabold text-accent mt-0.5 tabular-nums">
                Lv {xpLevel.level}
              </div>
              <div className="text-xs text-gray-400 tabular-nums">{xpLevel.totalXP.toLocaleString()} XP total</div>
            </div>
            <div className="text-right tabular-nums">
              <div className="text-lg font-bold text-text">{xpLevel.percentToNext}%</div>
              <div className="text-xs text-gray-400">
                {xpLevel.xpRemaining.toLocaleString()} XP to Lv {xpLevel.level + 1}
              </div>
            </div>
          </div>

          <div className="w-full h-3 bg-gray-900 rounded-full overflow-hidden border border-gray-800">
            <div
              className="h-full rounded-full bg-accent transition-all duration-500"
              style={{ width: `${xpLevel.percentToNext}%` }}
            />
          </div>
        </div>
      </div>

      <button
        onClick={onBack}
        className="min-h-[48px] px-8 py-3.5 bg-accent text-pitch font-bold text-base rounded-xl hover:bg-opacity-90 transition-all"
      >
        Back to Home
      </button>
    </div>
  );
}
