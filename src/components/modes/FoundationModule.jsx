import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Table2,
  Volume2,
  XCircle,
} from 'lucide-react';
import {
  speak,
  stopSpeaking,
  loadWordStates,
  isWordKnownState,
  recordFoundationStudy,
  recordFoundationMastered,
  FOUNDATION_XP_TIERS,
} from '../../utils';

function buildShuffledOptions(quiz) {
  const rawOptions = Array.isArray(quiz?.options) ? quiz.options : [];
  const correctIdx = typeof quiz?.answerIndex === 'number' ? quiz.answerIndex : 0;
  const tagged = rawOptions.map((text, idx) => ({
    text,
    isCorrect: idx === correctIdx,
  }));
  for (let i = tagged.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [tagged[i], tagged[j]] = [tagged[j], tagged[i]];
  }
  return tagged;
}

export default function FoundationModule({
  chapter,
  initialTab = 'study',
  onComplete,
  onBack,
}) {
  const items = useMemo(() => chapter?.items || [], [chapter]);
  const overviewTables = useMemo(() => chapter?.overviewTables || [], [chapter]);

  const [activeTab, setActiveTab] = useState(initialTab === 'quiz' ? 'quiz' : 'study');
  const [studyIdx, setStudyIdx] = useState(0);
  const [showOverviewTables, setShowOverviewTables] = useState(true);
  const [wordStates, setWordStates] = useState(() => loadWordStates());
  const [sessionXPEarned, setSessionXPEarned] = useState(0);
  const studyCardRef = useRef(null);

  // Quiz scope & state
  const [quizScope, setQuizScope] = useState('all'); // 'all' | 'unmastered' | `group:${name}`
  const [quizIdx, setQuizIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState(null);
  const [quizResults, setQuizResults] = useState([]);
  const [optionSeed, setOptionSeed] = useState(0);

  const groupedItems = useMemo(() => {
    const groups = [];
    const byName = new Map();
    items.forEach((item, index) => {
      const groupName = item.group || item.category || 'Core Concepts';
      let bucket = byName.get(groupName);
      if (!bucket) {
        bucket = { name: groupName, entries: [] };
        byName.set(groupName, bucket);
        groups.push(bucket);
      }
      bucket.entries.push({ item, index });
    });
    return groups;
  }, [items]);

  const itemIndexById = useMemo(() => {
    const map = new Map();
    items.forEach((item, idx) => map.set(item.id, idx));
    return map;
  }, [items]);

  const quizItems = useMemo(() => {
    if (quizScope === 'unmastered') {
      const filtered = items.filter((item) => !isWordKnownState(wordStates[item.id]));
      return filtered.length > 0 ? filtered : items;
    }
    if (quizScope.startsWith('group:')) {
      const targetGroup = quizScope.slice(6);
      const filtered = items.filter(
        (item) => (item.group || item.category || 'Core Concepts') === targetGroup
      );
      return filtered.length > 0 ? filtered : items;
    }
    return items;
  }, [items, quizScope, wordStates]);

  useEffect(() => {
    setActiveTab(initialTab === 'quiz' ? 'quiz' : 'study');
    setStudyIdx(0);
    setShowOverviewTables(true);
    setQuizScope('all');
    setQuizIdx(0);
    setSelectedOption(null);
    setQuizResults([]);
    setSessionXPEarned(0);
    setOptionSeed((s) => s + 1);
  }, [chapter?.id, initialTab]);

  useEffect(() => {
    const refresh = () => setWordStates(loadWordStates());
    window.addEventListener('vocab-progress-updated', refresh);
    return () => {
      window.removeEventListener('vocab-progress-updated', refresh);
      stopSpeaking();
    };
  }, []);

  const currentStudyItem = items[studyIdx] || null;
  const currentQuizItem = quizItems[quizIdx] || null;

  // Record +5 XP study exposure when inspecting a concept card in Study mode
  useEffect(() => {
    if (activeTab !== 'study' || !currentStudyItem?.id) return;
    const res = recordFoundationStudy(currentStudyItem.id);
    if (res.delta > 0) {
      setSessionXPEarned((prev) => prev + res.delta);
    }
  }, [activeTab, currentStudyItem?.id]);

  const shuffledQuizOptions = useMemo(() => {
    if (!currentQuizItem?.quiz) return [];
    return buildShuffledOptions(currentQuizItem.quiz, optionSeed);
  }, [currentQuizItem, optionSeed]);

  const handleBack = useCallback(() => {
    stopSpeaking();
    onBack();
  }, [onBack]);

  const startQuizWithScope = useCallback((scope = 'all') => {
    stopSpeaking();
    setQuizScope(scope);
    setQuizIdx(0);
    setSelectedOption(null);
    setQuizResults([]);
    setOptionSeed((s) => s + 1);
    setActiveTab('quiz');
  }, []);

  const handleSwitchTab = (nextTab) => {
    stopSpeaking();
    if (nextTab === 'quiz') {
      startQuizWithScope(quizScope);
      return;
    }
    setActiveTab('study');
  };

  const handleSelectStudyCard = (idx, scrollToCard = false) => {
    stopSpeaking();
    setStudyIdx(idx);
    if (scrollToCard && studyCardRef.current) {
      studyCardRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const handleTableCellClick = (cell) => {
    if (cell?.audio) {
      speak(cell.audio, 0.9);
    }
    if (cell?.itemId && itemIndexById.has(cell.itemId)) {
      const targetIdx = itemIndexById.get(cell.itemId);
      setStudyIdx(targetIdx);
    }
  };

  const handleQuizChoice = (optIdx) => {
    if (selectedOption !== null || !currentQuizItem) return;
    const chosen = shuffledQuizOptions[optIdx];
    if (!chosen) return;

    setSelectedOption(optIdx);
    const res = recordFoundationMastered(currentQuizItem.id, chosen.isCorrect);
    if (res.delta > 0) {
      setSessionXPEarned((prev) => prev + res.delta);
    }

    setQuizResults((prev) => [
      ...prev,
      {
        id: currentQuizItem.id,
        passed: chosen.isCorrect,
        xpDelta: res.delta || 0,
        promoted: Boolean(res.promoted),
      },
    ]);
  };

  const handleNextQuiz = () => {
    stopSpeaking();
    if (quizIdx + 1 >= quizItems.length) {
      const passedCount = quizResults.filter((r) => r.passed).length;
      const promotedCount = quizResults.filter((r) => r.promoted).length;
      const accuracy = quizItems.length > 0 ? Math.round((passedCount / quizItems.length) * 100) : 0;
      onComplete?.({
        mode: 'foundation',
        chapterId: chapter?.id,
        totalCards: quizItems.length,
        accuracy,
        currentStreak: passedCount,
        xpEarned: sessionXPEarned,
        promotedCount,
      });
      return;
    }
    setQuizIdx((prev) => prev + 1);
    setSelectedOption(null);
  };

  if (!chapter || items.length === 0) {
    return (
      <div className="min-h-[100dvh] bg-pitch text-text flex flex-col items-center justify-center p-6 gap-4">
        <p className="text-gray-400">Foundation lesson not found.</p>
        <button
          type="button"
          onClick={handleBack}
          className="px-5 py-2.5 bg-accent text-pitch font-bold rounded-xl"
        >
          Back to Home
        </button>
      </div>
    );
  }

  const knownInChapter = items.filter((item) => isWordKnownState(wordStates[item.id])).length;
  const unmasteredCount = Math.max(0, items.length - knownInChapter);
  const activeStudyState = currentStudyItem ? wordStates[currentStudyItem.id] : null;
  const activeStudyKnown = isWordKnownState(activeStudyState);
  const progressPercent =
    activeTab === 'quiz'
      ? Math.round(((quizIdx + (selectedOption !== null ? 1 : 0)) / Math.max(quizItems.length, 1)) * 100)
      : Math.round(((studyIdx + 1) / items.length) * 100);

  return (
    <div className="min-h-[100dvh] flex flex-col bg-pitch text-text">
      <div className="h-1 bg-accent transition-all" style={{ width: `${progressPercent}%` }} />

      {/* Top Bar */}
      <header className="border-b border-gray-800/80 bg-pitch md:sticky md:top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={handleBack}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-card border border-gray-800 hover:border-accent text-text text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <ArrowLeft className="w-4 h-4 text-accent" />
              <span>Back</span>
            </button>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-accent truncate">
                {chapter.code} · {chapter.title}
              </div>
              <div className="text-[11px] text-gray-400 tabular-nums">
                {knownInChapter}/{items.length} known · +{sessionXPEarned} XP this session
              </div>
            </div>
          </div>

          <div className="flex items-center p-1 bg-gray-950 border border-gray-800 rounded-xl text-xs font-semibold shrink-0">
            <button
              type="button"
              onClick={() => handleSwitchTab('study')}
              className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                activeTab === 'study' ? 'bg-accent text-pitch' : 'text-gray-400 hover:text-text'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Tables &amp; Study</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchTab('quiz')}
              className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                activeTab === 'quiz' ? 'bg-accent text-pitch' : 'text-gray-400 hover:text-text'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Quiz ({quizItems.length})</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 flex flex-col gap-5">
        {activeTab === 'study' && currentStudyItem ? (
          <>
            {/* Interactive Comparison Reference Tables */}
            {overviewTables.length > 0 && (
              <section className="border border-gray-800/90 rounded-2xl bg-gray-950/60 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowOverviewTables((prev) => !prev)}
                  className="w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left border-b border-gray-800/70 hover:bg-gray-900/40 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Table2 className="w-4 h-4 text-sky-400 shrink-0" />
                    <span className="text-xs sm:text-sm font-bold text-text truncate">
                      Quick Comparison Tables
                    </span>
                    <span className="text-[11px] text-gray-400 hidden sm:inline">
                      · Tap any Korean cell to hear audio &amp; inspect its rule
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-gray-400 inline-flex items-center gap-1 shrink-0">
                    <span>{showOverviewTables ? 'Hide' : 'Show'}</span>
                    {showOverviewTables ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </span>
                </button>

                {showOverviewTables && (
                  <div className="divide-y divide-gray-800/80">
                    {overviewTables.map((tbl, tIdx) => (
                      <div key={`tbl_${tIdx}`} className="p-4 sm:p-5 space-y-2.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h3 className="text-sm font-bold text-text">{tbl.title}</h3>
                          {tbl.subtitle && (
                            <span className="text-[11px] text-gray-400">{tbl.subtitle}</span>
                          )}
                        </div>
                        <div className="overflow-x-auto border border-gray-800/80 rounded-xl">
                          <table className="w-full text-left border-collapse text-xs sm:text-sm">
                            <thead>
                              <tr className="bg-gray-900/80 border-b border-gray-800 text-[11px] text-gray-400">
                                {tbl.columns.map((col, cIdx) => (
                                  <th key={`col_${cIdx}`} className="px-3 py-2 font-semibold whitespace-nowrap">
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-800/70">
                              {tbl.rows.map((row, rIdx) => (
                                <tr key={`row_${rIdx}`} className="hover:bg-gray-900/35 transition-colors">
                                  {row.map((cellObj, cIdx) => {
                                    const cell = typeof cellObj === 'string' ? { text: cellObj } : cellObj;
                                    const isActiveTarget = cell.itemId && cell.itemId === currentStudyItem.id;
                                    const clickable = Boolean(cell.audio || cell.itemId);
                                    return (
                                      <td
                                        key={`cell_${rIdx}_${cIdx}`}
                                        className={`px-3 py-2 align-top ${
                                          cIdx === 0 ? 'font-semibold text-gray-200 whitespace-nowrap' : ''
                                        } ${isActiveTarget ? 'bg-accent/10' : ''}`}
                                      >
                                        {clickable ? (
                                          <button
                                            type="button"
                                            onClick={() => handleTableCellClick(cell)}
                                            className={`text-left rounded-md px-1.5 py-0.5 -mx-1.5 transition-colors inline-flex flex-col items-start gap-0.5 ${
                                              isActiveTarget
                                                ? 'text-accent font-bold'
                                                : cell.audio
                                                  ? 'text-accent/95 font-bold font-ko hover:bg-gray-800/80'
                                                  : 'text-gray-200 hover:bg-gray-800/80'
                                            }`}
                                          >
                                            <span className="inline-flex items-center gap-1 break-keep">
                                              <span>{cell.text}</span>
                                              {cell.audio && (
                                                <Volume2 className="w-3 h-3 opacity-60 shrink-0" />
                                              )}
                                            </span>
                                            {cell.sub && (
                                              <span className="text-[11px] font-normal text-gray-400">
                                                {cell.sub}
                                              </span>
                                            )}
                                          </button>
                                        ) : (
                                          <div className={cell.muted ? 'text-gray-600' : 'text-gray-300'}>
                                            <div className="break-keep">{cell.text}</div>
                                            {cell.sub && (
                                              <div className="text-[11px] text-gray-400">{cell.sub}</div>
                                            )}
                                          </div>
                                        )}
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Two-Zone Workspace: Organized Topic Table (Left on Desktop) + Focused Study Card (Right / Sticky) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Focused Study Card (Appears first on mobile, right column on desktop) */}
              <div
                ref={studyCardRef}
                className="order-1 lg:order-2 lg:col-span-7 lg:sticky lg:top-[76px] space-y-4"
              >
                <div className="bg-card border border-gray-800 rounded-2xl p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 text-xs text-gray-400">
                        <span>{currentStudyItem.group || currentStudyItem.category}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold tabular-nums ${
                            activeStudyKnown ? 'text-emerald-400' : 'text-sky-400'
                          }`}
                        >
                          {activeStudyKnown
                            ? `Known · ${activeStudyState?.xp || 20} XP`
                            : `Studied · ${activeStudyState?.xp || FOUNDATION_XP_TIERS.STUDIED} XP`}
                        </span>
                      </div>
                      <div className="text-3xl sm:text-4xl font-bold font-ko text-accent pt-1 break-keep">
                        {currentStudyItem.korean}
                      </div>
                      <div className="text-base sm:text-lg font-bold text-text">
                        {currentStudyItem.title}
                      </div>
                      {currentStudyItem.romanization && (
                        <div className="text-xs sm:text-sm text-gray-400">
                          Pronunciation:{' '}
                          <span className="text-gray-200">{currentStudyItem.romanization}</span>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => speak(currentStudyItem.audioText || currentStudyItem.korean, 0.9)}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-gray-950 border border-gray-800 hover:border-accent text-text text-sm font-semibold inline-flex items-center gap-2 shrink-0"
                    >
                      <Volume2 className="w-4 h-4 text-accent" />
                      <span>Listen</span>
                    </button>
                  </div>

                  {/* Core Meaning & Rule */}
                  <div className="pt-4 border-t border-gray-800/80 space-y-2">
                    <div className="text-sm sm:text-base font-semibold text-gray-100">
                      {currentStudyItem.english}
                    </div>
                    <p className="text-xs sm:text-sm text-gray-300 leading-relaxed">
                      {currentStudyItem.ruleSummary}
                    </p>
                  </div>

                  {/* Per-Card Mini Comparison Table (when present) */}
                  {currentStudyItem.comparisonTable && (
                    <div className="space-y-2">
                      {currentStudyItem.comparisonTable.title && (
                        <div className="text-xs font-semibold text-gray-400">
                          {currentStudyItem.comparisonTable.title}
                        </div>
                      )}
                      <div className="overflow-x-auto border border-gray-800/80 rounded-xl">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-gray-950 border-b border-gray-800 text-gray-400">
                              {currentStudyItem.comparisonTable.columns.map((col, cIdx) => (
                                <th key={`mini_c_${cIdx}`} className="px-3 py-2 font-semibold">
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-800/70 bg-gray-950/50">
                            {currentStudyItem.comparisonTable.rows.map((row, rIdx) => (
                              <tr key={`mini_r_${rIdx}`}>
                                {row.map((val, cIdx) => (
                                  <td
                                    key={`mini_v_${rIdx}_${cIdx}`}
                                    className={`px-3 py-2 ${
                                      cIdx === 0 ? 'font-semibold text-gray-200' : 'text-gray-300'
                                    }`}
                                  >
                                    {val}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Examples */}
                  {Array.isArray(currentStudyItem.examples) && currentStudyItem.examples.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-gray-400">
                        Examples (Tap to Listen)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {currentStudyItem.examples.map((ex, idx) => (
                          <button
                            key={`${currentStudyItem.id}_ex_${idx}`}
                            type="button"
                            onClick={() => speak(ex.ko, 0.9)}
                            className="p-3 rounded-xl bg-gray-950 border border-gray-800 hover:border-accent/60 text-left flex items-center justify-between gap-3 transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-sm sm:text-base font-bold font-ko text-accent break-keep">
                                {ex.ko}
                              </div>
                              <div className="text-xs text-gray-300 mt-0.5">{ex.en}</div>
                            </div>
                            <Volume2 className="w-4 h-4 text-gray-400 shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Study Card Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={studyIdx === 0}
                      onClick={() => handleSelectStudyCard(Math.max(0, studyIdx - 1))}
                      className="min-h-[42px] px-4 rounded-xl bg-card border border-gray-800 hover:border-accent text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1.5"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span>Prev</span>
                    </button>
                    <span className="text-xs text-gray-400 tabular-nums px-1">
                      {studyIdx + 1} / {items.length}
                    </span>
                    <button
                      type="button"
                      disabled={studyIdx >= items.length - 1}
                      onClick={() => handleSelectStudyCard(Math.min(items.length - 1, studyIdx + 1))}
                      className="min-h-[42px] px-4 rounded-xl bg-card border border-gray-800 hover:border-accent text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1.5"
                    >
                      <span>Next</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {unmasteredCount > 0 && unmasteredCount < items.length && (
                      <button
                        type="button"
                        onClick={() => startQuizWithScope('unmastered')}
                        className="min-h-[42px] px-4 rounded-xl bg-gray-950 border border-sky-500/50 text-sky-300 hover:bg-sky-500/15 font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5"
                      >
                        <span>Quiz Remaining ({unmasteredCount})</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => startQuizWithScope('all')}
                      className="min-h-[42px] px-5 rounded-xl bg-accent text-pitch font-bold text-sm hover:bg-opacity-90 inline-flex items-center gap-2"
                    >
                      <span>Quiz All ({items.length})</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Organized Grouped Curriculum Table (Left column on desktop) */}
              <div className="order-2 lg:order-1 lg:col-span-5 space-y-3">
                {groupedItems.map((group) => {
                  const groupKnown = group.entries.filter((e) =>
                    isWordKnownState(wordStates[e.item.id])
                  ).length;
                  return (
                    <section
                      key={group.name}
                      className="border border-gray-800/90 rounded-2xl bg-gray-950/60 overflow-hidden"
                    >
                      <div className="px-3.5 py-2.5 bg-gray-900/70 border-b border-gray-800 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-xs sm:text-sm font-bold text-text truncate">
                            {group.name}
                          </h3>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] text-gray-400 tabular-nums">
                            {groupKnown}/{group.entries.length} known
                          </span>
                          {groupedItems.length > 1 && (
                            <button
                              type="button"
                              onClick={() => startQuizWithScope(`group:${group.name}`)}
                              className="px-2 py-1 rounded-md bg-gray-950 border border-gray-700 hover:border-accent text-[11px] font-semibold text-gray-200 hover:text-accent transition-colors"
                            >
                              Quiz
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="divide-y divide-gray-800/60">
                        {group.entries.map(({ item, index }) => {
                          const st = wordStates[item.id];
                          const isKnown = isWordKnownState(st);
                          const isStudied = (st?.xp || 0) >= FOUNDATION_XP_TIERS.STUDIED;
                          const isSelected = index === studyIdx;
                          return (
                            <div
                              key={item.id}
                              className={`flex items-center gap-2 px-3.5 py-2.5 transition-colors ${
                                isSelected
                                  ? 'bg-accent/12'
                                  : 'hover:bg-gray-900/45'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => handleSelectStudyCard(index, true)}
                                className="flex-1 min-w-0 text-left flex items-center justify-between gap-3"
                              >
                                <div className="min-w-0">
                                  <div
                                    className={`text-sm font-bold font-ko truncate ${
                                      isSelected ? 'text-accent' : 'text-gray-100'
                                    }`}
                                  >
                                    {item.korean}
                                  </div>
                                  <div className="text-[11px] text-gray-400 truncate">
                                    {item.title}
                                  </div>
                                </div>

                                <span
                                  className={`text-[11px] font-semibold tabular-nums shrink-0 inline-flex items-center gap-1 ${
                                    isKnown
                                      ? 'text-emerald-400'
                                      : isStudied
                                        ? 'text-sky-400'
                                        : 'text-gray-500'
                                  }`}
                                >
                                  {isKnown ? (
                                    <>
                                      <Check className="w-3 h-3" />
                                      <span>Known</span>
                                    </>
                                  ) : isStudied ? (
                                    <span>Studied</span>
                                  ) : (
                                    <span>New</span>
                                  )}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() => speak(item.audioText || item.korean, 0.9)}
                                className="p-1.5 rounded-lg text-gray-400 hover:text-accent hover:bg-gray-800/70 shrink-0 transition-colors"
                                aria-label={`Listen to ${item.korean}`}
                                title="Listen"
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>
          </>
        ) : currentQuizItem ? (
          <div className="flex-1 flex flex-col justify-between gap-5 max-w-3xl w-full mx-auto">
            {/* Scope Filter Bar in Quiz */}
            {groupedItems.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => startQuizWithScope('all')}
                  className={`px-3 py-1.5 rounded-lg border font-semibold transition-colors ${
                    quizScope === 'all'
                      ? 'bg-accent text-pitch border-accent'
                      : 'bg-gray-950 border-gray-800 text-gray-300 hover:border-gray-600'
                  }`}
                >
                  All ({items.length})
                </button>
                {unmasteredCount > 0 && unmasteredCount < items.length && (
                  <button
                    type="button"
                    onClick={() => startQuizWithScope('unmastered')}
                    className={`px-3 py-1.5 rounded-lg border font-semibold transition-colors ${
                      quizScope === 'unmastered'
                        ? 'bg-sky-400 text-pitch border-sky-400'
                        : 'bg-gray-950 border-gray-800 text-gray-300 hover:border-gray-600'
                    }`}
                  >
                    Remaining ({unmasteredCount})
                  </button>
                )}
                {groupedItems.map((g) => (
                  <button
                    key={`qscope_${g.name}`}
                    type="button"
                    onClick={() => startQuizWithScope(`group:${g.name}`)}
                    className={`px-3 py-1.5 rounded-lg border font-semibold transition-colors ${
                      quizScope === `group:${g.name}`
                        ? 'bg-accent text-pitch border-accent'
                        : 'bg-gray-950 border-gray-800 text-gray-400 hover:text-gray-200 hover:border-gray-600'
                    }`}
                  >
                    {g.name} ({g.entries.length})
                  </button>
                ))}
              </div>
            )}

            <div className="bg-card border border-gray-800 rounded-2xl p-5 sm:p-7 space-y-5">
              <div className="flex items-center justify-between gap-2 text-xs text-gray-400">
                <span>
                  {currentQuizItem.group || currentQuizItem.category} · Check {quizIdx + 1} of {quizItems.length}
                </span>
                {currentQuizItem.audioText && (
                  <button
                    type="button"
                    onClick={() => speak(currentQuizItem.audioText, 0.9)}
                    className="px-2.5 py-1 rounded-lg bg-gray-950 border border-gray-800 hover:border-accent text-gray-200 inline-flex items-center gap-1"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-accent" />
                    <span>Audio</span>
                  </button>
                )}
              </div>

              <div className="space-y-2">
                <h2 className="text-lg sm:text-2xl font-bold text-text leading-snug">
                  {currentQuizItem.quiz?.prompt}
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {shuffledQuizOptions.map((opt, idx) => {
                  const answered = selectedOption !== null;
                  const isPicked = selectedOption === idx;
                  let btnStyle =
                    'bg-gray-950 border-gray-800 text-text hover:border-accent/60';
                  if (answered) {
                    if (opt.isCorrect) {
                      btnStyle = 'bg-emerald-950/60 border-emerald-500 text-emerald-200';
                    } else if (isPicked) {
                      btnStyle = 'bg-red-950/60 border-red-500 text-red-200';
                    } else {
                      btnStyle = 'bg-gray-950/50 border-gray-800/60 text-gray-500';
                    }
                  }

                  return (
                    <button
                      key={`${currentQuizItem.id}_opt_${idx}`}
                      type="button"
                      disabled={answered}
                      onClick={() => handleQuizChoice(idx)}
                      className={`min-h-[54px] px-4 py-3 rounded-xl border text-left text-sm sm:text-base font-semibold font-ko flex items-center justify-between gap-2 transition-colors ${btnStyle}`}
                    >
                      <span className="break-keep">{opt.text}</span>
                      {answered && opt.isCorrect && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      )}
                      {answered && isPicked && !opt.isCorrect && (
                        <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {selectedOption !== null && (
                <div className="p-4 rounded-xl bg-gray-950 border border-gray-800 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-accent font-ko">
                      {currentQuizItem.korean} · {currentQuizItem.title}
                    </span>
                    <span className="text-xs font-semibold text-emerald-400">
                      {shuffledQuizOptions[selectedOption]?.isCorrect
                        ? 'Marked Known (+20 XP max) · 1d Foundations Review scheduled'
                        : 'Studied (+5 XP max) · You can retry this quiz anytime'}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-gray-300 leading-relaxed">
                    {currentQuizItem.quiz?.explanation || currentQuizItem.ruleSummary}
                  </p>
                </div>
              )}
            </div>

            {selectedOption !== null && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleNextQuiz}
                  className="min-h-[48px] px-6 bg-accent text-pitch font-bold text-sm sm:text-base rounded-xl hover:bg-opacity-90 inline-flex items-center gap-2"
                >
                  <span>
                    {quizIdx + 1 >= quizItems.length ? 'Finish Lesson' : 'Next Check'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        ) : null}
      </main>
    </div>
  );
}
