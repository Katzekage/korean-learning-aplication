import React, { useState, useEffect, useMemo, useDeferredValue, useRef, memo } from 'react';
import { BookOpen, Trophy, User, Users, Volume2, Search, Check, ArrowRight, Flame, Layers, HelpCircle, Sparkles } from 'lucide-react';
import VocabStats from './VocabStats';
import AvatarBadge from './AvatarBadge';
import {
  getPreferredVoice,
  KOREAN_VOICES,
  setPreferredVoice,
  speak,
  loadWordStates,
  getUnitMasteryTier,
  loadActivityData,
  getEffectiveStreak,
  DEFAULT_TOTAL_CURRICULUM_ITEMS,
} from '../utils';
import { FOUNDATIONS_COUNT } from '../data/foundationsData';

export default function HomeScreen({
  chapters,
  foundationsChapters = [],
  homeTab = 'dashboard',
  onHomeTabChange,
  user,
  profile,
  onOpenLeaderboard,
  onOpenFriends,
  onOpenAccount,
  friendsCount = 0,
  onlineFriendsCount = 0,
  onSelectFoundation,
  onReviewFoundations,
  onChapterSelect,
  onChapterReadingSelect,
  onChapterTexts,
  onVocabLibrary,
  onHanja,
  onXPBreakdown,
  onReviewLot,
}) {
  const [selectedVoice, setSelectedVoice] = useState(() => getPreferredVoice());
  const [wordStates, setWordStates] = useState(() => loadWordStates());
  const [streakInfo, setStreakInfo] = useState(() => getEffectiveStreak(loadActivityData()));
  const [chapterQuery, setChapterQuery] = useState('');
  const deferredQuery = useDeferredValue(chapterQuery);
  const [chapterFilter, setChapterFilter] = useState('all'); // 'all' | 'remaining' | 'completed'
  const [renderLimit, setRenderLimit] = useState(48);
  const lastStorageSigRef = useRef({
    wordStates: localStorage.getItem('wordStates') || '',
    activityData: localStorage.getItem('activityData') || '',
  });

  useEffect(() => {
    const refreshStates = () => {
      const nextWs = localStorage.getItem('wordStates') || '';
      const nextAct = localStorage.getItem('activityData') || '';
      if (
        nextWs === lastStorageSigRef.current.wordStates &&
        nextAct === lastStorageSigRef.current.activityData
      ) {
        return;
      }
      lastStorageSigRef.current = { wordStates: nextWs, activityData: nextAct };
      setWordStates(loadWordStates());
      setStreakInfo(getEffectiveStreak(loadActivityData()));
    };
    window.addEventListener('vocab-progress-updated', refreshStates);
    window.addEventListener('focus', refreshStates);
    window.addEventListener('storage', refreshStates);
    return () => {
      window.removeEventListener('vocab-progress-updated', refreshStates);
      window.removeEventListener('focus', refreshStates);
      window.removeEventListener('storage', refreshStates);
    };
  }, []);

  const totalVocabWords = useMemo(
    () => chapters.reduce((sum, ch) => sum + ((ch.cards && ch.cards.length) || 0), 0),
    [chapters]
  );

  const foundationsItemCount = useMemo(
    () =>
      foundationsChapters.length > 0
        ? foundationsChapters.reduce((sum, ch) => sum + ((ch.items && ch.items.length) || 0), 0)
        : FOUNDATIONS_COUNT,
    [foundationsChapters]
  );

  const totalCurriculumItems =
    totalVocabWords > 0
      ? totalVocabWords + foundationsItemCount
      : DEFAULT_TOTAL_CURRICULUM_ITEMS;

  const foundationSummaries = useMemo(() => {
    return foundationsChapters.map((fc) => {
      const stats = getUnitMasteryTier(fc.items || [], wordStates);
      return {
        fc,
        ...stats,
      };
    });
  }, [foundationsChapters, wordStates]);

  const filteredFoundations = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return foundationSummaries.filter(({ fc, allKnown }) => {
      if (chapterFilter === 'remaining' && allKnown) return false;
      if (chapterFilter === 'completed' && !allKnown) return false;
      if (!q) return true;
      return (
        (fc.code || '').toLowerCase().includes(q) ||
        (fc.shortLabel || '').toLowerCase().includes(q) ||
        (fc.title || '').toLowerCase().includes(q) ||
        (fc.subtitle || '').toLowerCase().includes(q) ||
        'foundation'.includes(q) ||
        'foundations'.includes(q) ||
        'hangul'.includes(q) ||
        'grammar'.includes(q)
      );
    });
  }, [foundationSummaries, chapterFilter, deferredQuery]);

  const chapterSummaries = useMemo(() => {
    return chapters.map((chapter) => {
      const stats = getUnitMasteryTier(chapter.cards || [], wordStates);
      return {
        chapter,
        ...stats,
      };
    });
  }, [chapters, wordStates]);

  const completedFoundationCount = useMemo(
    () => foundationSummaries.filter((item) => item.allKnown).length,
    [foundationSummaries]
  );

  const completedChapterCount = useMemo(
    () => chapterSummaries.filter((item) => item.allKnown).length,
    [chapterSummaries]
  );

  const ascendantChapterCount = useMemo(
    () =>
      foundationSummaries.filter((item) => item.tier === 'ascendant').length +
      chapterSummaries.filter((item) => item.tier === 'ascendant').length,
    [foundationSummaries, chapterSummaries]
  );

  const filteredChapters = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return chapterSummaries.filter(({ chapter, allKnown }) => {
      if (chapterFilter === 'remaining' && allKnown) return false;
      if (chapterFilter === 'completed' && !allKnown) return false;
      if (!q) return true;
      const chNum = `ch ${chapter.chapter}`;
      return (
        String(chapter.chapter).includes(q) ||
        chNum.includes(q) ||
        (chapter.title || '').toLowerCase().includes(q)
      );
    });
  }, [chapterSummaries, chapterFilter, deferredQuery]);

  // Progressively expand remaining chapter cards on the next frame so switching tabs never freezes
  useEffect(() => {
    if (homeTab !== 'chapters') {
      setRenderLimit(48);
      return undefined;
    }
    if (renderLimit >= filteredChapters.length) return undefined;
    const raf = requestAnimationFrame(() => {
      setRenderLimit((prev) => Math.min(filteredChapters.length, prev + 64));
    });
    return () => cancelAnimationFrame(raf);
  }, [homeTab, renderLimit, filteredChapters.length]);

  const handleVoiceChange = (e) => {
    const nextVoice = setPreferredVoice(e.target.value);
    setSelectedVoice(nextVoice);
    speak('안녕하세요', 0.95);
  };

  const activeTab = homeTab === 'chapters' ? 'chapters' : 'dashboard';

  return (
    <div className="w-full min-h-[100dvh] flex flex-col bg-pitch text-text overflow-x-hidden">
      {/* Top Bar (sticky on desktop; scrolls naturally on small mobile screens to keep viewport open) */}
      <header className="border-b border-gray-800/80 bg-pitch md:sticky md:top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 sm:gap-6">
          {/* Brand */}
          <div className="min-w-0 shrink-0">
            <h1 className="text-xl sm:text-2xl font-bold text-accent tracking-tight whitespace-nowrap">
              한글 속도 학습
            </h1>
          </div>

          {/* Primary Navigation */}
          <nav className="order-3 md:order-2 w-full md:w-auto flex items-center gap-1 sm:gap-2 overflow-x-auto pb-0.5 md:pb-0">
            <button
              type="button"
              onClick={() => onHomeTabChange?.('dashboard')}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'dashboard'
                  ? 'bg-accent text-pitch'
                  : 'text-gray-400 hover:text-text'
              }`}
            >
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => onHomeTabChange?.('chapters')}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'chapters'
                  ? 'bg-accent text-pitch'
                  : 'text-gray-400 hover:text-text'
              }`}
            >
              Chapters ({chapters.length})
            </button>
            <span className="text-gray-800 mx-0.5 hidden sm:inline" aria-hidden="true">|</span>
            <button
              type="button"
              onClick={onVocabLibrary}
              className="px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium text-gray-400 hover:text-accent whitespace-nowrap shrink-0 transition-colors"
            >
              Vocab
            </button>
            <button
              type="button"
              onClick={onXPBreakdown}
              className="px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium text-gray-400 hover:text-accent whitespace-nowrap shrink-0 transition-colors"
            >
              XP Log
            </button>
            <button
              type="button"
              onClick={onHanja}
              className="px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium text-gray-400 hover:text-accent whitespace-nowrap shrink-0 transition-colors"
            >
              TOPIK & Hanja
            </button>
          </nav>

          {/* Right Utilities: Ranks, Friends, Streak & Account */}
          <div className="order-2 md:order-3 flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenLeaderboard}
              className="min-h-[38px] px-2.5 sm:px-3 py-1.5 bg-gray-950 border border-gray-800 hover:border-accent text-gray-200 font-semibold text-xs sm:text-sm rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
              aria-label="Open Leaderboard"
              title="Leaderboard"
            >
              <Trophy className="w-4 h-4 text-accent shrink-0" />
              <span>Ranks</span>
            </button>

            <button
              type="button"
              onClick={onOpenFriends}
              className="min-h-[38px] px-2.5 sm:px-3 py-1.5 bg-gray-950 border border-gray-800 hover:border-accent text-gray-200 font-semibold text-xs sm:text-sm rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
              aria-label="Open Friends"
              title="Friends"
            >
              <Users className="w-4 h-4 text-accent shrink-0" />
              <span className="hidden sm:inline">Friends</span>
              {user && friendsCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-accent tabular-nums">
                  {onlineFriendsCount > 0 && (
                    <span
                      className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_5px_rgba(52,211,153,0.75)]"
                      title={`${onlineFriendsCount} online`}
                    />
                  )}
                  <span>{friendsCount}</span>
                </span>
              )}
            </button>

            <div
              className="min-h-[38px] px-2.5 py-1.5 bg-gray-950 border border-gray-800 rounded-lg flex items-center gap-1 text-xs sm:text-sm font-bold tabular-nums select-none"
              title={
                streakInfo.activeToday
                  ? `${streakInfo.streak}-day streak (active today)`
                  : streakInfo.streak > 0
                    ? `${streakInfo.streak}-day streak (study today to keep)`
                    : '0-day streak (study today to start)'
              }
              aria-label={`${streakInfo.streak} day streak`}
            >
              <Flame
                className={`w-4 h-4 shrink-0 ${
                  streakInfo.activeToday
                    ? 'text-accent'
                    : streakInfo.streak > 0
                      ? 'text-amber-400'
                      : 'text-gray-600'
                }`}
              />
              <span className={streakInfo.streak > 0 ? 'text-text' : 'text-gray-500'}>
                {streakInfo.streak}
              </span>
            </div>

            <button
              type="button"
              onClick={onOpenAccount}
              className="min-h-[38px] px-2.5 sm:px-3 py-1.5 bg-gray-950 border border-gray-800 hover:border-accent text-text font-semibold text-xs sm:text-sm rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap"
              aria-label={user ? 'Open Profile' : 'Sign In'}
            >
              {user ? (
                <>
                  <AvatarBadge
                    photoUrl={profile?.photoUrl ?? user.photoURL}
                    displayName={profile?.displayName || user.displayName}
                    size="xs"
                  />
                  <span className="max-w-[84px] sm:max-w-[120px] truncate">
                    {profile?.displayName || user.displayName || 'Profile'}
                  </span>
                </>
              ) : (
                <>
                  <User className="w-4 h-4 text-accent shrink-0" />
                  <span>Sign In</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-6">
        {activeTab === 'dashboard' ? (
          <div className="space-y-5">
            <VocabStats
              onReviewLot={onReviewLot}
              onReviewFoundations={onReviewFoundations}
              totalVocabWords={totalCurriculumItems}
            />

            {/* Bottom Utility Strip: Quick jump to Chapters & Korean Voice */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() => onHomeTabChange?.('chapters')}
                className="min-h-[42px] px-4 py-2.5 rounded-xl bg-accent text-pitch font-bold text-sm inline-flex items-center justify-center gap-2 hover:bg-opacity-90 transition-colors whitespace-nowrap"
              >
                <span>Open Chapters ({chapters.length})</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <label className="min-h-[42px] flex items-center gap-2 px-3.5 py-2 bg-gray-950 border border-gray-800 hover:border-accent/60 text-text text-xs sm:text-sm rounded-xl">
                <Volume2 className="w-4 h-4 text-accent shrink-0" />
                <span className="text-gray-400">Korean Voice:</span>
                <select
                  value={selectedVoice}
                  onChange={handleVoiceChange}
                  aria-label="Korean speaking voice"
                  className="bg-transparent text-text font-semibold text-xs sm:text-sm focus:outline-none cursor-pointer flex-1"
                >
                  {KOREAN_VOICES.map((v) => (
                    <option key={v.id} value={v.id} className="bg-gray-950 text-text">
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Chapters Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={chapterQuery}
                  onChange={(e) => setChapterQuery(e.target.value)}
                  placeholder="Search chapters or topics..."
                  className="w-full pl-9 pr-3 py-2 bg-gray-950 border border-gray-800 rounded-xl text-sm text-text placeholder-gray-500 focus:outline-none focus:border-accent"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center p-1 bg-gray-950 border border-gray-800 rounded-xl text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setChapterFilter('all')}
                    className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                      chapterFilter === 'all' ? 'bg-accent text-pitch' : 'text-gray-400 hover:text-text'
                    }`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setChapterFilter('remaining')}
                    className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                      chapterFilter === 'remaining' ? 'bg-accent text-pitch' : 'text-gray-400 hover:text-text'
                    }`}
                  >
                    Active
                  </button>
                  <button
                    type="button"
                    onClick={() => setChapterFilter('completed')}
                    className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                      chapterFilter === 'completed' ? 'bg-accent text-pitch' : 'text-gray-400 hover:text-text'
                    }`}
                  >
                    Completed
                  </button>
                </div>

                <span className="text-xs text-gray-400 tabular-nums whitespace-nowrap inline-flex items-center gap-2">
                  <span>{completedFoundationCount + completedChapterCount} / {foundationsChapters.length + chapters.length} done</span>
                  {ascendantChapterCount > 0 && (
                    <span className="relic-ascendant-text font-semibold inline-flex items-center gap-0.5">
                      <Sparkles className="w-3 h-3" />
                      {ascendantChapterCount} ascendant
                    </span>
                  )}
                </span>
              </div>
            </div>

            {/* Foundations Section (Learn Alongside Early Chapters) */}
            {filteredFoundations.length > 0 && (
              <section className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-sky-400">
                    <Layers className="w-4 h-4 shrink-0" />
                    <span>Foundations</span>
                  </div>
                  <span className="text-[11px] text-gray-400">
                    Hangul, grammar, pronouns, verbs &amp; numbers — learn alongside Chapters
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
                  {filteredFoundations.map(({ fc, total, known, allKnown, percent, tier }) => {
                    const tierMeta = getChapterTierTheme(tier, true);
                    return (
                      <div
                        key={fc.id}
                        className={`min-w-0 rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 transition-all ${tierMeta.cardClass}`}
                      >
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className={`font-bold inline-flex items-center gap-1 ${tierMeta.labelClass}`}>
                              {tier === 'ascendant' && <Sparkles className="w-3 h-3 shrink-0" />}
                              <span>{fc.code}</span>
                            </span>
                            <span className={`tabular-nums text-[11px] inline-flex items-center gap-1 ${tierMeta.countClass}`}>
                              {allKnown && (
                                tier === 'ascendant'
                                  ? <Sparkles className="w-3 h-3 shrink-0" />
                                  : <Check className="w-3 h-3 shrink-0" />
                              )}
                              <span>{tierMeta.badge ? `${tierMeta.badge} · ` : ''}{known}/{total}</span>
                            </span>
                          </div>
                          <div className="text-sm font-bold text-gray-200 truncate" title={fc.title}>
                            {fc.title}
                          </div>
                          <div className="text-[11px] text-gray-400 line-clamp-1" title={fc.subtitle}>
                            {fc.subtitle}
                          </div>
                          <div className="w-full h-1 rounded-full overflow-hidden bg-gray-900">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${tierMeta.barClass}`}
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectFoundation?.(fc.id, 'study')}
                            className={`flex-1 min-h-[34px] px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors inline-flex items-center justify-center gap-1.5 ${tierMeta.primaryBtnClass}`}
                          >
                            <BookOpen className="w-3.5 h-3.5 shrink-0" />
                            <span>Study</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectFoundation?.(fc.id, 'quiz')}
                            className={`flex-1 min-h-[34px] px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors inline-flex items-center justify-center gap-1.5 ${tierMeta.secondaryBtnClass}`}
                          >
                            <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>Quiz ({total})</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Chapters Grid */}
            {filteredChapters.length === 0 && filteredFoundations.length === 0 ? (
              <div className="py-16 text-center text-sm text-gray-500 border border-gray-800/80 rounded-xl bg-gray-950/50">
                No chapters match your filter.
              </div>
            ) : filteredChapters.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5">
                {filteredChapters.slice(0, renderLimit).map(({ chapter, total, known, allKnown, percent, tier }) => (
                  <ChapterCard
                    key={chapter.id}
                    chapter={chapter}
                    total={total}
                    known={known}
                    allKnown={allKnown}
                    percent={percent}
                    tier={tier}
                    onChapterSelect={onChapterSelect}
                    onChapterReadingSelect={onChapterReadingSelect}
                    onChapterTexts={onChapterTexts}
                  />
                ))}
              </div>
            ) : null}
          </div>
        )}
      </main>
    </div>
  );
}

function getChapterTierTheme(tier, isFoundation = false) {
  switch (tier) {
    case 'ascendant':
      return {
        cardClass: 'relic-ascendant hover:brightness-110',
        labelClass: 'relic-ascendant-text',
        countClass: 'relic-ascendant-text font-semibold',
        barClass: 'bg-red-500',
        badge: 'Ascendant',
        primaryBtnClass: 'bg-red-500/20 border-red-400/50 relic-ascendant-text hover:bg-red-500 hover:text-white',
        secondaryBtnClass: 'bg-gray-900/75 border-red-500/30 text-gray-200 hover:border-red-400/60 hover:text-text',
      };
    case 'legendary':
      return {
        cardClass: 'lot-legendary hover:brightness-110',
        labelClass: 'lot-legendary-text',
        countClass: 'lot-legendary-text font-semibold',
        barClass: 'bg-amber-400',
        badge: '30d+',
        primaryBtnClass: 'bg-amber-500/20 border-amber-400/50 lot-legendary-text hover:bg-amber-400 hover:text-pitch',
        secondaryBtnClass: 'bg-gray-900/75 border-amber-500/30 text-gray-200 hover:border-amber-400/60 hover:text-text',
      };
    case 'purple':
      return {
        cardClass: 'lot-purple hover:brightness-110',
        labelClass: 'lot-purple-text',
        countClass: 'lot-purple-text font-semibold',
        barClass: 'bg-purple-400',
        badge: '7d+',
        primaryBtnClass: 'bg-purple-500/20 border-purple-400/50 lot-purple-text hover:bg-purple-400 hover:text-white',
        secondaryBtnClass: 'bg-gray-900/75 border-purple-500/30 text-gray-200 hover:border-purple-400/60 hover:text-text',
      };
    case 'completed':
      return {
        cardClass: 'chapter-completed hover:brightness-110',
        labelClass: 'chapter-completed-text',
        countClass: 'chapter-completed-text font-semibold',
        barClass: 'bg-emerald-400',
        badge: '',
        primaryBtnClass: 'bg-emerald-500/20 border-emerald-400/50 chapter-completed-text hover:bg-emerald-400 hover:text-pitch',
        secondaryBtnClass: 'bg-gray-900/75 border-emerald-500/30 text-gray-200 hover:border-emerald-400/60 hover:text-text',
      };
    default:
      if (isFoundation) {
        return {
          cardClass: 'bg-gray-950 border-sky-900/60 hover:border-sky-400/60',
          labelClass: 'text-sky-400',
          countClass: 'text-gray-400',
          barClass: 'bg-sky-400',
          badge: '',
          primaryBtnClass: 'bg-sky-500/15 border-sky-500/45 text-sky-300 hover:bg-sky-400 hover:text-pitch',
          secondaryBtnClass: 'bg-gray-900 border-gray-800 text-gray-200 hover:border-sky-400/60 hover:text-sky-300',
        };
      }
      return {
        cardClass: 'bg-gray-950 border-gray-800/90 hover:border-accent/50',
        labelClass: 'text-accent',
        countClass: 'text-gray-400',
        barClass: 'bg-accent',
        badge: '',
        primaryBtnClass: 'bg-accent/15 border-accent/45 text-accent hover:bg-accent hover:text-pitch',
        secondaryBtnClass: 'bg-gray-900 border-gray-800 text-gray-300 hover:border-accent/45 hover:text-text',
      };
  }
}

const ChapterCard = memo(function ChapterCard({
  chapter,
  total,
  known,
  allKnown,
  percent,
  tier,
  onChapterSelect,
  onChapterReadingSelect,
  onChapterTexts,
}) {
  const tierMeta = getChapterTierTheme(tier, false);
  return (
    <div
      className={`cv-auto min-w-0 rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition-all ${tierMeta.cardClass}`}
    >
      <div className="min-w-0 space-y-1.5">
        <div className="flex items-center justify-between gap-1 text-xs">
          <span className={`font-bold tabular-nums inline-flex items-center gap-1 ${tierMeta.labelClass}`}>
            {tier === 'ascendant' && <Sparkles className="w-3 h-3 shrink-0" />}
            <span>Ch {chapter.chapter}</span>
          </span>
          <span className={`tabular-nums text-[11px] inline-flex items-center gap-1 ${tierMeta.countClass}`}>
            {allKnown && (
              tier === 'ascendant'
                ? <Sparkles className="w-3 h-3 shrink-0" />
                : <Check className="w-3 h-3 shrink-0" />
            )}
            <span>{tierMeta.badge ? `${tierMeta.badge} ` : ''}{known}/{total}</span>
          </span>
        </div>
        <div
          className="text-xs font-medium leading-snug truncate text-gray-200"
          title={chapter.title}
        >
          {chapter.title}
        </div>
        <div className="w-full h-1 rounded-full overflow-hidden bg-gray-900">
          <div
            className={`h-full rounded-full transition-all duration-300 ${tierMeta.barClass}`}
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => onChapterSelect(chapter.id)}
          className={`w-full min-h-[34px] px-2 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap flex items-center justify-center gap-1.5 ${tierMeta.primaryBtnClass}`}
          title="Vocabulary flashcards"
        >
          <BookOpen className="w-3.5 h-3.5 shrink-0" />
          <span>Vocab</span>
        </button>
        <div className="flex gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => onChapterReadingSelect(chapter.id)}
            className={`flex-1 min-w-0 min-h-[32px] px-1.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${tierMeta.secondaryBtnClass}`}
            title="Word & stem breakdown with audio"
          >
            Words
          </button>
          <button
            type="button"
            onClick={() => onChapterTexts(chapter.id)}
            className={`flex-1 min-w-0 min-h-[32px] px-1.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${tierMeta.secondaryBtnClass}`}
            title="Reading passage with translation & audio"
          >
            Story
          </button>
        </div>
      </div>
    </div>
  );
});
