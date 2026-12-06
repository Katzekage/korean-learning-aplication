import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Volume2,
  Check,
  LayoutGrid,
  BookOpen,
} from 'lucide-react';
import {
  speak,
  stopSpeaking,
  loadWordStates,
  recordWordExposure,
  setWordKnownDirect,
  isWordKnownState,
  REQUIRED_RECALL_STREAK,
} from '../../utils';
import { getPosInfo, cleanDefinition, getWordMorphology } from '../../utils/morphology';
import WordIllustration from '../WordIllustration';

export default function ChapterReading({
  chapter,
  chapters = [],
  onBack,
  onSelectChapter,
  user,
  onSyncProgress,
}) {
  const cards = useMemo(
    () => (Array.isArray(chapter?.cards) ? chapter.cards : []),
    [chapter]
  );

  const [currentIdx, setCurrentIdx] = useState(0);
  const [viewMode, setViewMode] = useState('card'); // 'card' | 'list'
  const [wordStates, setWordStates] = useState(() => loadWordStates());

  useEffect(() => {
    setCurrentIdx(0);
    setViewMode('card');
    stopSpeaking();
    return () => {
      stopSpeaking();
    };
  }, [chapter?.id]);

  const currentCard = cards[currentIdx] || null;
  const morphology = useMemo(() => getWordMorphology(currentCard), [currentCard]);
  const posInfo = useMemo(() => getPosInfo(currentCard?.pos), [currentCard?.pos]);

  // First exposure (2 XP non-stacking) when reading a dictionary card
  useEffect(() => {
    if (viewMode !== 'card' || !currentCard?.id) return;
    const res = recordWordExposure(currentCard.id);
    if (res.delta > 0) {
      setWordStates(loadWordStates());
    }
  }, [viewMode, currentCard?.id]);

  const chapterIndex = useMemo(() => {
    if (!chapters.length || !chapter?.id) return -1;
    return chapters.findIndex((c) => c.id === chapter.id);
  }, [chapters, chapter?.id]);

  const prevChapter = chapterIndex > 0 ? chapters[chapterIndex - 1] : null;
  const nextChapter =
    chapterIndex >= 0 && chapterIndex < chapters.length - 1
      ? chapters[chapterIndex + 1]
      : null;

  const currentWordState = currentCard?.id ? wordStates[currentCard.id] : null;
  const isCardKnown = isWordKnownState(currentWordState);

  const knownCountInChapter = useMemo(() => {
    return cards.filter((c) => c?.id && isWordKnownState(wordStates[c.id])).length;
  }, [cards, wordStates]);

  const handleBack = useCallback(() => {
    stopSpeaking();
    onBack();
  }, [onBack]);

  const handleToggleKnown = useCallback(
    (card) => {
      if (!card?.id) return;
      const wordId = card.id;
      const latestStates = loadWordStates();
      const wasKnown = isWordKnownState(latestStates[wordId]);
      setWordKnownDirect(wordId, !wasKnown);
      setWordStates(loadWordStates());

      if (user && onSyncProgress) {
        Promise.resolve(onSyncProgress()).catch(() => {});
      }
    },
    [user, onSyncProgress]
  );

  const handlePrevWord = useCallback(() => {
    stopSpeaking();
    setCurrentIdx((idx) => Math.max(0, idx - 1));
  }, []);

  const handleNextWord = useCallback(() => {
    stopSpeaking();
    setCurrentIdx((idx) => Math.min(cards.length - 1, idx + 1));
  }, [cards.length]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
        return;
      }
      if (e.key === 'ArrowLeft' && viewMode === 'card') {
        handlePrevWord();
      } else if (e.key === 'ArrowRight' && viewMode === 'card') {
        handleNextWord();
      } else if ((e.key === 'r' || e.key === 'R') && currentCard?.korean) {
        speak(currentCard.korean, 0.95);
      } else if ((e.key === 'k' || e.key === 'K') && currentCard && viewMode === 'card') {
        handleToggleKnown(currentCard);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewMode, currentCard, handlePrevWord, handleNextWord, handleToggleKnown]);

  if (cards.length === 0 || !currentCard) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-pitch text-text p-6 gap-4 text-center">
        <p className="text-base text-gray-300">No words found in this chapter.</p>
        <button
          onClick={handleBack}
          className="min-h-[44px] px-5 bg-accent text-pitch font-bold rounded-xl hover:bg-opacity-90"
        >
          Back to Chapters
        </button>
      </div>
    );
  }

  const meaningText = cleanDefinition(currentCard.english) || currentCard.romanization || '';
  const hanjaList = Array.isArray(currentCard.hanja)
    ? currentCard.hanja.filter(Boolean)
    : [];
  const rawBreakdown = Array.isArray(currentCard.breakdown) ? currentCard.breakdown : [];

  return (
    <div className="min-h-screen bg-pitch text-text flex flex-col">
      {/* Slim Sticky Header */}
      <header className="sticky top-0 z-30 bg-pitch border-b border-gray-800/90">
        <div className="max-w-4xl mx-auto px-3 sm:px-6 py-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={handleBack}
              className="min-h-[44px] px-2.5 sm:px-3 rounded-xl bg-card border border-gray-800 hover:border-accent text-text font-semibold text-sm flex items-center gap-1.5 shrink-0"
              aria-label="Back to chapters"
            >
              <ArrowLeft className="w-4 h-4 text-accent" />
              <span className="hidden sm:inline">Back</span>
            </button>

            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-text truncate">
                Ch {chapter.chapter} · {chapter.title}
              </h1>
              <p className="text-[11px] text-gray-400 tabular-nums">
                {knownCountInChapter} / {cards.length} known
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center p-1 bg-card border border-gray-800 rounded-xl">
              <button
                onClick={() => setViewMode('card')}
                className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  viewMode === 'card'
                    ? 'bg-accent text-pitch'
                    : 'text-gray-400 hover:text-text'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Card</span>
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  viewMode === 'list'
                    ? 'bg-accent text-pitch'
                    : 'text-gray-400 hover:text-text'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>All</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-5 sm:py-8 flex flex-col gap-6">
        {viewMode === 'card' ? (
          <>
            {/* Dictionary Card */}
            <article className="bg-card border border-gray-800 rounded-2xl p-5 sm:p-7 space-y-6">
              {/* Top Row: Illustration + Headword + Audio */}
              <div className="flex flex-col sm:flex-row gap-5 sm:gap-6 items-stretch sm:items-center">
                <WordIllustration card={currentCard} size="md" />

                <div className="flex-1 min-w-0 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium mb-2">
                      <span className={posInfo.color}>
                        {posInfo.label} · {posInfo.kr}
                      </span>
                      {typeof currentCard.rank === 'number' && (
                        <>
                          <span className="text-gray-600" aria-hidden="true">·</span>
                          <span className="text-gray-400 tabular-nums">
                            #{currentCard.rank}
                          </span>
                        </>
                      )}
                      {currentWordState?.xp > 0 && (
                        <>
                          <span className="text-gray-600" aria-hidden="true">·</span>
                          <span
                            className={`font-semibold tabular-nums ${
                              currentWordState.lot === 'ascendant'
                                ? 'text-red-400'
                                : currentWordState.lot === 'month_lot'
                                ? 'text-amber-400'
                                : (currentWordState.intervalDays || 0) >= 7
                                ? 'text-purple-400'
                                : isCardKnown
                                ? 'text-emerald-400'
                                : 'text-blue-400'
                            }`}
                          >
                            {currentWordState.xp} XP ·{' '}
                            {currentWordState.lot === 'ascendant'
                              ? 'Ascendant'
                              : currentWordState.lot === 'month_lot'
                              ? '30d+ Legendary'
                              : (currentWordState.intervalDays || 0) >= 7
                              ? `7d+ Purple · ${currentWordState.intervalDays}d`
                              : isCardKnown
                              ? `Known · ${currentWordState.intervalDays || 1}d`
                              : currentWordState.xp >= 5
                              ? `${currentWordState.streak || 1}/${REQUIRED_RECALL_STREAK} recalls`
                              : 'Exposed'}
                          </span>
                        </>
                      )}
                    </div>

                    {/* Inline Morphology-Highlighted Headword */}
                    <h2 className="text-4xl sm:text-5xl font-bold font-ko leading-tight tracking-tight break-keep">
                      {morphology.map((part, idx) => (
                        <span key={idx} className={part.inlineClass}>
                          {part.chunk}
                        </span>
                      ))}
                    </h2>

                    {currentCard.romanization && cleanDefinition(currentCard.english) && (
                      <p className="text-sm text-gray-400 mt-1.5">
                        {currentCard.romanization}
                      </p>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => speak(currentCard.korean, 0.95)}
                      className="min-h-[44px] px-4 rounded-xl bg-accent text-pitch font-bold text-sm flex items-center gap-2 hover:bg-opacity-90 active:scale-[0.98] transition-transform"
                      title="Listen (R)"
                    >
                      <Volume2 className="w-4 h-4" />
                      <span>Listen</span>
                    </button>

                    <button
                      onClick={() => speak(currentCard.korean, 0.78)}
                      className="min-h-[44px] px-3 rounded-xl bg-pitch border border-gray-800 hover:border-accent text-gray-200 text-xs font-semibold tabular-nums"
                      title="Play slowly"
                    >
                      0.8x Slow
                    </button>

                    <button
                      onClick={() => handleToggleKnown(currentCard)}
                      className={`min-h-[44px] px-3.5 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors ml-auto ${
                        isCardKnown
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-pitch border-gray-800 hover:border-accent text-gray-300'
                      }`}
                      title="Mark word as known (K)"
                    >
                      <Check className="w-4 h-4" />
                      <span>{isCardKnown ? 'Known' : 'Mark Known'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Meaning */}
              <section className="pt-5 border-t border-gray-800/80">
                <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
                  Meaning
                </h3>
                <p className="text-xl sm:text-2xl font-semibold text-text leading-snug">
                  {meaningText || '—'}
                </p>
              </section>

              {/* Word Structure / Stammwort & Endings */}
              <section className="pt-5 border-t border-gray-800/80">
                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                  <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                    Word Structure · Stammwort & Endings
                  </h3>
                  <span className="text-[11px] text-gray-500">
                    Tap a part to hear it
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {morphology.map((part, idx) => {
                    const customGloss =
                      rawBreakdown.length === morphology.length &&
                      rawBreakdown[idx]?.meaning &&
                      cleanDefinition(rawBreakdown[idx].meaning) !== cleanDefinition(currentCard.korean)
                        ? cleanDefinition(rawBreakdown[idx].meaning)
                        : null;

                    return (
                      <React.Fragment key={idx}>
                        {idx > 0 && (
                          <span className="text-gray-600 font-bold text-base select-none" aria-hidden="true">
                            +
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => speak(part.chunk, 0.9)}
                          className={`px-3.5 py-2.5 rounded-xl border text-left transition-transform active:scale-[0.98] hover:brightness-110 ${part.chipClass}`}
                        >
                          <div className="text-lg sm:text-xl font-bold font-ko leading-tight">
                            {part.chunk}
                          </div>
                          <div className="text-[11px] opacity-90 mt-0.5 font-medium">
                            {part.roleLabel}
                          </div>
                          {customGloss && (
                            <div className="text-[11px] text-gray-300 mt-0.5">
                              {customGloss}
                            </div>
                          )}
                        </button>
                      </React.Fragment>
                    );
                  })}
                </div>
              </section>

              {/* Hanja Roots */}
              {hanjaList.length > 0 && (
                <section className="pt-5 border-t border-gray-800/80 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">
                      Hanja Root
                    </h3>
                    <p className="text-sm text-gray-300">
                      Sino-Korean origin characters
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {hanjaList.map((char, i) => (
                      <span
                        key={i}
                        className="px-3 py-1.5 rounded-xl bg-pitch border border-gray-800 text-lg font-bold text-yellow-300"
                      >
                        {char}
                      </span>
                    ))}
                  </div>
                </section>
              )}

              {/* Example Sentence */}
              {currentCard.example_sentence && (
                <section className="pt-5 border-t border-gray-800/80">
                  <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
                    Example Context
                  </h3>
                  <button
                    type="button"
                    onClick={() => speak(currentCard.example_sentence, 0.95)}
                    className="w-full text-left p-4 rounded-xl bg-pitch border border-gray-800 hover:border-accent/60 flex items-center gap-3 transition-colors"
                  >
                    <span className="w-9 h-9 rounded-lg bg-card border border-gray-800 flex items-center justify-center shrink-0 text-accent">
                      <Volume2 className="w-4 h-4" />
                    </span>
                    <span className="text-base sm:text-lg font-ko text-text leading-relaxed break-keep">
                      {currentCard.example_sentence}
                    </span>
                  </button>
                </section>
              )}
            </article>

            {/* Word Stepper Navigation */}
            <div className="flex items-center justify-between gap-3">
              <button
                onClick={handlePrevWord}
                disabled={currentIdx === 0}
                className="min-h-[44px] px-4 rounded-xl bg-card border border-gray-800 text-sm font-semibold text-text hover:border-accent disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1.5"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Prev Word</span>
              </button>

              <span className="text-xs sm:text-sm text-gray-400 tabular-nums font-medium">
                {currentIdx + 1} of {cards.length}
              </span>

              <button
                onClick={handleNextWord}
                disabled={currentIdx >= cards.length - 1}
                className="min-h-[44px] px-4 rounded-xl bg-accent text-pitch text-sm font-bold hover:bg-opacity-90 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1.5"
              >
                <span>Next Word</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </>
        ) : (
          /* All Words Dictionary Grid View */
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs sm:text-sm text-gray-400">
                Tap any word to open its full dictionary card
              </p>
              <span className="text-xs text-gray-400 tabular-nums">
                {cards.length} words
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {cards.map((card, idx) => {
                const parts = getWordMorphology(card);
                const info = getPosInfo(card.pos);
                const known = isWordKnownState(wordStates[card.id]);
                const gloss = cleanDefinition(card.english) || card.romanization || '';

                return (
                  <button
                    key={`${card.id || 'card'}-${idx}`}
                    type="button"
                    onClick={() => {
                      setCurrentIdx(idx);
                      setViewMode('card');
                      speak(card.korean, 0.95);
                    }}
                    className={`text-left p-3.5 rounded-xl bg-card border transition-colors flex items-center gap-3 ${
                      idx === currentIdx
                        ? 'border-accent/60'
                        : 'border-gray-800 hover:border-gray-700'
                    }`}
                  >
                    <WordIllustration card={card} size="sm" />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-lg font-bold font-ko truncate">
                          {parts.map((p, pIdx) => (
                            <span
                              key={pIdx}
                              className={
                                p.type === 'verb_ending' || p.type === 'tense_ending'
                                  ? 'text-amber-300'
                                  : p.type === 'stem' || p.type === 'verb_stem'
                                  ? 'text-emerald-300'
                                  : 'text-text'
                              }
                            >
                              {p.chunk}
                            </span>
                          ))}
                        </span>
                        {known && (
                          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-gray-300 truncate mt-0.5">
                        {gloss}
                      </p>
                      <p className={`text-[11px] mt-0.5 ${info.color}`}>
                        {info.label}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </main>

      {/* Chapter Switcher Footer */}
      {chapters.length > 1 && onSelectChapter && (
        <footer className="border-t border-gray-800/90 bg-pitch">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
            <button
              onClick={() => prevChapter && onSelectChapter(prevChapter.id)}
              disabled={!prevChapter}
              className="min-h-[44px] px-3.5 rounded-xl bg-card border border-gray-800 text-xs sm:text-sm font-semibold text-text hover:border-accent disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1.5"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>{prevChapter ? `Ch ${prevChapter.chapter}` : 'First'}</span>
            </button>

            <span className="text-xs text-gray-400 tabular-nums">
              Chapter {chapter.chapter} / {chapters.length}
            </span>

            <button
              onClick={() => nextChapter && onSelectChapter(nextChapter.id)}
              disabled={!nextChapter}
              className="min-h-[44px] px-3.5 rounded-xl bg-card border border-gray-800 text-xs sm:text-sm font-semibold text-text hover:border-accent disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1.5"
            >
              <span>{nextChapter ? `Ch ${nextChapter.chapter}` : 'Last'}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}
