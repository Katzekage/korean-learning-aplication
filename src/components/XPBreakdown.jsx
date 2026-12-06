import React, { useState, useMemo, useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';
import {
  loadWordStates,
  isWordKnownState,
  calculateXPLevel,
  formatRemainingLock,
  FOUNDATION_XP_TIERS,
  MAX_WORD_XP,
  REQUIRED_RECALL_STREAK,
  XP_TIERS,
} from '../utils';
import { ALL_FOUNDATION_ITEMS, FOUNDATIONS_CHAPTERS } from '../data/foundationsData';

const PAGE_SIZE = 80;

function getWordStage(st, isFoundation = false) {
  const xp = st?.xp || 0;
  const lot = st?.lot || 'learning';
  const intervalDays = st?.intervalDays || 0;

  if (lot === 'ascendant') return 'ascendant';
  if (lot === 'month_lot') return 'legendary';
  if (lot === 'learned_words' && intervalDays >= 7) return 'purple';
  if (isWordKnownState(st)) return 'short_term';
  if (isFoundation) {
    if (xp >= FOUNDATION_XP_TIERS.STUDIED || xp > 0) return 'pot';
    return 'new';
  }
  if (xp >= XP_TIERS.FIRST_RECALL) return 'pot';
  if (xp > 0) return 'exposed';
  return 'new';
}

export default function XPBreakdown({ chapters, onBack }) {
  const [sortBy, setSortBy] = useState('xp');
  const [filterChapter, setFilterChapter] = useState('all');
  const [filterStage, setFilterStage] = useState('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [sortBy, filterChapter, filterStage]);

  useEffect(() => {
    const onUpdate = () => setRefreshTick((t) => t + 1);
    window.addEventListener('vocab-progress-updated', onUpdate);
    window.addEventListener('storage', onUpdate);
    return () => {
      window.removeEventListener('vocab-progress-updated', onUpdate);
      window.removeEventListener('storage', onUpdate);
    };
  }, []);

  const { chapterItems, items: xpData, overall, stageCounts } = useMemo(() => {
    const states = loadWordStates();
    const now = Date.now();
    const allItems = [];
    let overallXP = 0;

    ALL_FOUNDATION_ITEMS.forEach((item) => {
      const st = states[item.id];
      const xp = st?.xp || 0;
      const lot = st?.lot || 'learning';
      const isKnown = isWordKnownState(st);
      const intervalDays = st?.intervalDays || 0;
      const streak = st?.streak || 0;
      const unlockAt = st?.unlockAt || 0;
      const stage = getWordStage(st, true);

      overallXP += xp;

      allItems.push({
        id: item.id,
        korean: item.korean,
        english: item.title ? `${item.title} — ${item.english}` : item.english || item.romanization || '',
        xp,
        lot,
        isKnown,
        intervalDays,
        streak,
        unlockAt,
        isDue: isKnown && lot !== 'ascendant' && now >= unlockAt,
        stage,
        isFoundation: true,
        foundationId: item.chapterId,
        chapter: item.chapterNumber - 10, // sorts Foundations before Ch 1..185
        chapterLabel: item.chapterShortLabel ? `Foundation · ${item.chapterShortLabel}` : item.chapterCode,
      });
    });

    chapters.forEach((chapter) => {
      if (chapter.cards) {
        chapter.cards.forEach((card) => {
          const st = states[card.id];
          const xp = st?.xp || 0;
          const lot = st?.lot || 'learning';
          const isKnown = isWordKnownState(st);
          const intervalDays = st?.intervalDays || 0;
          const streak = st?.streak || 0;
          const unlockAt = st?.unlockAt || 0;
          const stage = getWordStage(st, false);

          overallXP += xp;

          allItems.push({
            id: card.id,
            korean: card.korean,
            english: card.english || card.romanization || '',
            xp,
            lot,
            isKnown,
            intervalDays,
            streak,
            unlockAt,
            isDue: isKnown && lot !== 'ascendant' && now >= unlockAt,
            stage,
            isFoundation: false,
            foundationId: null,
            chapter: chapter.chapter,
            chapterLabel: `Ch ${chapter.chapter}`,
          });
        });
      }
    });

    let byChapter = allItems;
    if (filterChapter === 'foundations') {
      byChapter = allItems.filter((item) => item.isFoundation);
    } else if (filterChapter.startsWith('pre')) {
      byChapter = allItems.filter((item) => item.foundationId === filterChapter);
    } else if (filterChapter !== 'all') {
      const targetNum = parseInt(filterChapter, 10);
      byChapter = allItems.filter((item) => !item.isFoundation && item.chapter === targetNum);
    }

    const counts = {
      all: byChapter.length,
      pot: 0,
      exposed: 0,
      short_term: 0,
      purple: 0,
      legendary: 0,
      ascendant: 0,
      new: 0,
    };
    for (const item of byChapter) {
      counts[item.stage] = (counts[item.stage] || 0) + 1;
    }

    const filtered =
      filterStage === 'all'
        ? [...byChapter]
        : byChapter.filter((item) => item.stage === filterStage);

    if (sortBy === 'xp') {
      filtered.sort((a, b) => b.xp - a.xp || b.intervalDays - a.intervalDays || a.chapter - b.chapter);
    } else if (sortBy === 'srs') {
      filtered.sort((a, b) => b.intervalDays - a.intervalDays || b.xp - a.xp || b.streak - a.streak);
    } else if (sortBy === 'korean') {
      filtered.sort((a, b) => a.korean.localeCompare(b.korean));
    } else if (sortBy === 'chapter') {
      filtered.sort((a, b) => a.chapter - b.chapter);
    }

    const maxPossibleXP = allItems.length * MAX_WORD_XP;
    const currentLevelInfo = calculateXPLevel(overallXP);
    const maxLevelInfo = calculateXPLevel(maxPossibleXP);

    return {
      chapterItems: byChapter,
      items: filtered,
      stageCounts: counts,
      overall: {
        totalWords: allItems.length,
        totalXP: overallXP,
        maxPossibleXP,
        currentLevel: currentLevelInfo.level,
        maxLevel: maxLevelInfo.level,
        percentXP: maxPossibleXP > 0 ? Math.min(100, (overallXP / maxPossibleXP) * 100) : 0,
      },
    };
  }, [chapters, sortBy, filterChapter, filterStage, refreshTick]);

  const visibleItems = useMemo(
    () => xpData.slice(0, visibleCount),
    [xpData, visibleCount]
  );

  const chapterXP = useMemo(
    () => chapterItems.reduce((sum, item) => sum + item.xp, 0),
    [chapterItems]
  );
  const chapterKnown = useMemo(
    () => chapterItems.filter((item) => item.isKnown).length,
    [chapterItems]
  );
  const chapterPot = stageCounts.pot + stageCounts.exposed;
  const chapterMaxXP = chapterItems.length * MAX_WORD_XP;
  const isFiltered = filterChapter !== 'all';
  const filterDisplayName =
    filterChapter === 'foundations'
      ? 'Foundations XP'
      : filterChapter.startsWith('pre')
        ? `${FOUNDATIONS_CHAPTERS.find((c) => c.id === filterChapter)?.code || 'Foundations'} XP`
        : `Ch ${filterChapter} XP`;
  const now = Date.now();

  const STAGE_TABS = [
    { id: 'all', label: 'All', count: stageCounts.all },
    { id: 'pot', label: `Pot / Studied (${XP_TIERS.FIRST_RECALL} XP)`, count: stageCounts.pot },
    { id: 'short_term', label: '1–6d Known', count: stageCounts.short_term },
    { id: 'purple', label: '7d+ Purple', count: stageCounts.purple },
    { id: 'legendary', label: `30d+ Gold (${XP_TIERS.GOLD_LOT})`, count: stageCounts.legendary },
    { id: 'ascendant', label: `Ascendant (${XP_TIERS.ASCENDANT})`, count: stageCounts.ascendant },
    { id: 'exposed', label: `Exposed (${XP_TIERS.EXPOSURE})`, count: stageCounts.exposed },
  ];

  return (
    <div className="min-h-[100dvh] flex flex-col bg-pitch text-text">
      <header className="border-b border-gray-800/80 bg-pitch md:sticky md:top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-gray-950 border border-gray-800 hover:border-accent text-gray-200 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
            <h1 className="text-lg sm:text-xl font-bold text-accent truncate">XP Log</h1>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 space-y-4">
        {/* Top Metrics aligned to Exponential SRS + Foundations */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="bg-gray-950 border border-gray-800/90 rounded-xl p-3.5">
            <div className="text-xs text-gray-400">XP Level</div>
            <div className="flex items-baseline gap-1.5 mt-0.5 tabular-nums">
              <span className="text-xl sm:text-2xl font-bold text-accent">
                Lv {overall.currentLevel}
              </span>
              <span className="text-xs text-gray-400">
                / Max Lv {overall.maxLevel}
              </span>
            </div>
          </div>

          <div className="bg-gray-950 border border-gray-800/90 rounded-xl p-3.5">
            <div className="text-xs text-gray-400">
              {isFiltered ? filterDisplayName : 'Total XP'}
            </div>
            <div className="mt-0.5 tabular-nums">
              <div className="text-xl sm:text-2xl font-bold text-text leading-tight">
                {chapterXP.toLocaleString()}
              </div>
              <div className="text-[11px] text-gray-400">
                / {(isFiltered ? chapterMaxXP : overall.maxPossibleXP).toLocaleString()} max XP
              </div>
            </div>
          </div>

          <div className="bg-gray-950 border border-gray-800/90 rounded-xl p-3.5">
            <div className="text-xs text-gray-400">Known (1d+ SRS)</div>
            <div className="flex items-baseline gap-1.5 mt-0.5 tabular-nums">
              <span className="text-xl sm:text-2xl font-bold text-emerald-400">
                {chapterKnown.toLocaleString()}
              </span>
              <span className="text-xs text-gray-400">
                / {chapterItems.length.toLocaleString()}
              </span>
            </div>
            <div className="text-[11px] text-blue-400 tabular-nums mt-0.5">
              {chapterPot.toLocaleString()} in Pot / Studied
            </div>
          </div>

          <div className="bg-gray-950 border border-gray-800/90 rounded-xl p-3.5">
            <div className="text-xs text-gray-400">SRS Milestones</div>
            <div className="mt-1 grid grid-cols-3 gap-1 text-center tabular-nums">
              <div className="rounded-lg px-1 py-1 border lot-purple">
                <div className="text-sm font-extrabold lot-purple-text leading-tight">{stageCounts.purple}</div>
                <div className="text-[10px] text-gray-400">7d+</div>
              </div>
              <div className="rounded-lg px-1 py-1 border lot-legendary">
                <div className="text-sm font-extrabold lot-legendary-text leading-tight">{stageCounts.legendary}</div>
                <div className="text-[10px] text-gray-400">30d+</div>
              </div>
              <div className="rounded-lg px-1 py-1 border relic-ascendant">
                <div className="text-sm font-extrabold relic-ascendant-text leading-tight">{stageCounts.ascendant}</div>
                <div className="text-[10px] relic-ascendant-sub opacity-85">Master</div>
              </div>
            </div>
          </div>
        </div>

        {/* Overall XP & Max Level Summary Bar */}
        <div className="bg-gray-950 border border-gray-800/90 rounded-xl px-4 py-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
            <span className="text-gray-400">
              All {overall.totalWords.toLocaleString()} items (Vocab + Foundations) × {MAX_WORD_XP} XP max ={' '}
              <strong className="text-text">{overall.maxPossibleXP.toLocaleString()} total XP</strong>{' '}
              <span className="text-accent font-semibold">(Max Lv {overall.maxLevel})</span>
            </span>
            <span className="text-gray-300 font-semibold">
              {overall.totalXP.toLocaleString()} / {overall.maxPossibleXP.toLocaleString()} XP (
              {overall.percentXP < 1 && overall.totalXP > 0
                ? overall.percentXP.toFixed(2)
                : Math.round(overall.percentXP)}
              %)
            </span>
          </div>
          <div className="w-full h-2 bg-gray-900 rounded-full overflow-hidden border border-gray-800">
            <div
              className="h-full bg-accent rounded-full transition-all duration-300"
              style={{
                width: `${overall.totalXP > 0 ? Math.max(0.5, overall.percentXP) : 0}%`,
              }}
            />
          </div>
        </div>

        {/* Stage Filter Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {STAGE_TABS.map((tab) => {
            const active = filterStage === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterStage(tab.id)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 tabular-nums transition-colors ${
                  active
                    ? 'bg-accent text-pitch border-accent'
                    : 'bg-gray-950 border-gray-800 text-gray-300 hover:border-gray-600'
                }`}
              >
                {tab.label} · {tab.count.toLocaleString()}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="text-xs text-gray-400 block mb-1.5">Sort By</label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="w-full bg-gray-950 border border-gray-800 rounded-xl px-3.5 py-2.5 text-sm text-text focus:outline-none focus:border-accent"
            >
              <option value="xp">XP (High to Low)</option>
              <option value="srs">Review Interval (Longest First)</option>
              <option value="korean">Korean A-Z</option>
              <option value="chapter">Order (Foundations → Ch 185)</option>
            </select>
          </div>
          <div>
            <label className="text-xs text-gray-400 block mb-1.5">Chapter / Foundations</label>
            <select
              value={filterChapter}
              onChange={(e) => setFilterChapter(e.target.value)}
              className="w-full bg-gray-950 border border-gray-800 rounded-xl px-3.5 py-2.5 text-sm text-text focus:outline-none focus:border-accent"
            >
              <option value="all">All Chapters + Foundations</option>
              <option value="foundations">All Foundations</option>
              {FOUNDATIONS_CHAPTERS.map((fc) => (
                <option key={fc.id} value={fc.id}>
                  {fc.code} · {fc.title}
                </option>
              ))}
              {chapters.map((ch) => (
                <option key={ch.chapter} value={String(ch.chapter)}>
                  Chapter {ch.chapter}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="bg-gray-950/60 border border-gray-800/90 rounded-xl divide-y divide-gray-800/70 overflow-hidden">
          {visibleItems.map((item, idx) => {
            const xpClass =
              item.stage === 'ascendant'
                ? 'relic-ascendant-text'
                : item.stage === 'legendary'
                ? 'lot-legendary-text'
                : item.stage === 'purple'
                ? 'lot-purple-text'
                : item.isKnown
                ? 'text-accent'
                : item.xp > 0
                ? 'text-gray-200'
                : 'text-gray-600';

            return (
              <div
                key={`${item.id}-${item.chapterLabel}-${idx}`}
                className="cv-row flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-gray-900/50 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-sm sm:text-base font-bold font-ko text-accent">{item.korean}</span>
                    <span
                      className={`text-[11px] tabular-nums ${
                        item.isFoundation ? 'text-sky-400 font-semibold' : 'text-gray-500'
                      }`}
                    >
                      {item.chapterLabel}
                    </span>
                    {item.stage === 'ascendant' ? (
                      <span className="text-[11px] relic-ascendant-text font-semibold">
                        Ascendant · {item.isFoundation ? '21d+' : '60d+'}
                      </span>
                    ) : item.stage === 'legendary' ? (
                      <span className="text-[11px] lot-legendary-text font-semibold tabular-nums">
                        30d+ Legendary · {item.intervalDays}d
                      </span>
                    ) : item.stage === 'purple' ? (
                      <span className="text-[11px] lot-purple-text font-semibold tabular-nums">
                        7d+ Purple · {item.intervalDays}d
                      </span>
                    ) : item.stage === 'short_term' ? (
                      <span className="text-[11px] text-emerald-400 font-semibold tabular-nums">
                        Known · {item.intervalDays || 1}d
                      </span>
                    ) : item.stage === 'pot' ? (
                      <span className="text-[11px] text-blue-400 tabular-nums">
                        {item.isFoundation
                          ? 'Studied'
                          : `Day-1 Pot · ${item.streak}/${REQUIRED_RECALL_STREAK}`}
                      </span>
                    ) : item.stage === 'exposed' ? (
                      <span className="text-[11px] text-gray-400">Exposed</span>
                    ) : null}

                    {item.isKnown && item.stage !== 'ascendant' && (
                      <span className="text-[11px] text-gray-500 tabular-nums">
                        {item.isDue ? 'Due now' : `Next in ${formatRemainingLock(item.unlockAt, now)}`}
                      </span>
                    )}
                  </div>
                  <div className="text-xs sm:text-sm text-gray-300 truncate">{item.english}</div>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <span className={`text-sm font-bold ${xpClass}`}>
                    {item.xp} XP
                  </span>
                </div>
              </div>
            );
          })}

          {xpData.length === 0 && (
            <div className="py-12 text-center text-sm text-gray-500">
              No items match this filter
            </div>
          )}
        </div>

        {visibleCount < xpData.length && (
          <div className="flex justify-center pt-1 pb-4">
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-gray-950 border border-gray-800 hover:border-accent text-sm font-semibold text-gray-200 tabular-nums transition-colors"
            >
              Show more ({(xpData.length - visibleCount).toLocaleString()} remaining)
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
