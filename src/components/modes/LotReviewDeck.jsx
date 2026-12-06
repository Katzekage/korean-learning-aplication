import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { ArrowLeft, Volume2, Clock, RotateCcw, Check, Zap, AlertCircle } from 'lucide-react';
import {
  speak,
  stopSpeaking,
  getLotSummary,
  loadWordStates,
  getWordState,
  previewSRSOutcome,
  reviewLotWord,
  formatRemainingLock,
} from '../../utils';
import { getPosInfo, cleanDefinition, getWordMorphology } from '../../utils/morphology';
import WordIllustration from '../WordIllustration';

export default function LotReviewDeck({
  lotType = 'srs_due',
  chapters = [],
  onComplete,
  onBack,
}) {
  const isLegacyMonth = lotType === 'month_lot';
  const isLegacyLearned = lotType === 'learned_words';
  const lotTitle = isLegacyMonth
    ? '30d+ Legendary Review'
    : isLegacyLearned
      ? '7d+ Purple Review'
      : 'Exponential SRS Review';

  // Evaluate ready words lazily on mount (zero background timers), ordered most-overdue first
  const [sessionData] = useState(() => {
    const now = Date.now();
    const summary = getLotSummary(now);
    const states = loadWordStates();
    const orderedIds = isLegacyMonth
      ? summary.monthActiveIds
      : isLegacyLearned
        ? summary.learnedActiveIds
        : summary.srsDueIds;

    const totalInLot = isLegacyMonth
      ? summary.monthTotal
      : isLegacyLearned
        ? summary.learnedTotal
        : summary.srsTotalCount;

    const nextUnlockAt = isLegacyMonth
      ? summary.monthNextUnlockAt
      : isLegacyLearned
        ? summary.learnedNextUnlockAt
        : summary.srsNextUnlockAt;

    const cardById = new Map();
    for (const ch of chapters) {
      for (const card of ch.cards || []) {
        if (card?.id && !cardById.has(card.id)) {
          cardById.set(card.id, card);
        }
      }
    }

    const readyCards = [];
    for (const id of orderedIds) {
      const found = cardById.get(id);
      if (found) {
        readyCards.push(found);
      }
      if (readyCards.length >= 30) break;
    }

    return {
      readyCards,
      initialStates: states,
      totalInLot,
      activeCount: orderedIds.length,
      nextUnlockAt,
    };
  });

  const [currentIdx, setCurrentIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [results, setResults] = useState([]);
  const [sessionXP, setSessionXP] = useState(0);
  const [startTime, setStartTime] = useState(Date.now());
  const [reactionTime, setReactionTime] = useState(null);

  const cards = sessionData.readyCards;
  const totalCards = cards.length;
  const card = cards[currentIdx] || null;

  const currentWordState = useMemo(
    () => (card?.id ? getWordState(card.id) : null),
    [card]
  );

  const buttonPreviews = useMemo(() => {
    if (!currentWordState) return null;
    return {
      miss: previewSRSOutcome(currentWordState, 'miss'),
      hard: previewSRSOutcome(currentWordState, 'hard'),
      ok: previewSRSOutcome(currentWordState, 'ok'),
      easy: previewSRSOutcome(currentWordState, 'easy'),
    };
  }, [currentWordState]);

  const morphology = useMemo(() => getWordMorphology(card), [card]);
  const posInfo = useMemo(() => getPosInfo(card?.pos), [card?.pos]);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  const handleBack = useCallback(() => {
    stopSpeaking();
    onBack();
  }, [onBack]);

  const handleReveal = useCallback(() => {
    if (revealed || !card) return;
    setReactionTime(Date.now() - startTime);
    setRevealed(true);
    if (card.korean) {
      speak(card.korean, 0.95);
    }
  }, [revealed, card, startTime]);

  const handleReviewDecision = useCallback(
    (quality) => {
      if (!card) return;
      stopSpeaking();

      const res = reviewLotWord(card.id, quality);
      const nextSessionXP = sessionXP + (res.delta || 0);
      if (res.delta > 0) {
        setSessionXP(nextSessionXP);
      }

      const isPass = quality !== 'miss' && !res.locked;
      const entry = {
        cardId: card.id,
        korean: card.korean,
        quality,
        success: isPass,
        xpGained: res.delta || 0,
        promoted: res.promoted,
        reactionTime: reactionTime ?? 0,
      };
      const updatedResults = [...results, entry];
      setResults(updatedResults);

      if (currentIdx + 1 >= totalCards) {
        const successCount = updatedResults.filter((r) => r.success).length;
        const accuracy =
          updatedResults.length > 0
            ? Math.round((successCount / updatedResults.length) * 100)
            : 0;
        const avgSpeed =
          updatedResults.length > 0
            ? Math.round(
                updatedResults.reduce((sum, r) => sum + (r.reactionTime || 0), 0) /
                  updatedResults.length
              )
            : 0;
        const bestSpeed =
          updatedResults.length > 0
            ? Math.min(...updatedResults.map((r) => r.reactionTime || Infinity))
            : 0;

        onComplete({
          mode: lotType,
          totalCards,
          accuracy,
          avgSpeed,
          personalBest: bestSpeed === Infinity ? 0 : bestSpeed,
          currentStreak: successCount,
          xpEarned: nextSessionXP,
          promotedCount: updatedResults.filter((r) => r.promoted).length,
          resetCount: updatedResults.filter((r) => !r.success).length,
        });
      } else {
        setCurrentIdx((idx) => idx + 1);
        setRevealed(false);
        setReactionTime(null);
        setStartTime(Date.now());
      }
    },
    [card, sessionXP, reactionTime, results, currentIdx, totalCards, onComplete, lotType]
  );

  useEffect(() => {
    const onKeyDown = (e) => {
      if (!card) return;
      if ((e.code === 'Space' || e.key === 'Enter') && !revealed) {
        e.preventDefault();
        handleReveal();
      } else if (e.key === '1' && revealed) {
        e.preventDefault();
        handleReviewDecision('miss');
      } else if (e.key === '2' && revealed) {
        e.preventDefault();
        handleReviewDecision('hard');
      } else if (e.key === '3' && revealed) {
        e.preventDefault();
        handleReviewDecision('ok');
      } else if (e.key === '4' && revealed) {
        e.preventDefault();
        handleReviewDecision('easy');
      } else if ((e.key === 'r' || e.key === 'R') && card.korean) {
        speak(card.korean, 0.95);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [card, revealed, handleReveal, handleReviewDecision]);

  if (totalCards === 0 || !card) {
    return (
      <div className="min-h-[100dvh] bg-pitch text-text flex flex-col items-center justify-center p-6 text-center gap-5">
        <Clock className="w-10 h-10 text-accent" />
        <div className="space-y-2 max-w-md">
          <h2 className="text-2xl font-bold text-text">{lotTitle}</h2>
          <p className="text-sm text-gray-400 tabular-nums">
            {sessionData.totalInLot} scheduled / 0 ready right now
          </p>
          {sessionData.nextUnlockAt ? (
            <p className="text-sm text-accent font-medium tabular-nums">
              Next word unlocks in {formatRemainingLock(sessionData.nextUnlockAt)}
            </p>
          ) : (
            <p className="text-sm text-gray-400">
              Graduate words from your Day-1 Pot in any chapter to schedule exponential reviews (`1d → 2d → 4d → 8d...`).
            </p>
          )}
        </div>
        <button
          onClick={handleBack}
          className="min-h-[44px] px-6 bg-accent text-pitch font-bold rounded-xl hover:bg-opacity-90"
        >
          Back to Home
        </button>
      </div>
    );
  }

  const progressPercent = Math.round(((currentIdx + 1) / totalCards) * 100);
  const meaningText = cleanDefinition(card.english) || card.romanization || '';
  const intervalBadge = currentWordState?.intervalDays
    ? `${currentWordState.intervalDays}d interval`
    : '1d interval';

  return (
    <div className="flex flex-col min-h-[100dvh] bg-pitch text-text">
      <div
        className="h-1 bg-accent transition-all"
        style={{ width: `${progressPercent}%` }}
      />

      <div className="flex items-center justify-between gap-2 p-3 sm:p-4 max-w-4xl w-full mx-auto">
        <button
          onClick={handleBack}
          className="min-h-[44px] px-3 bg-card border border-gray-800 hover:border-accent text-text font-semibold rounded-xl text-sm flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4 text-accent" />
          <span>Back</span>
        </button>

        <div className="text-center min-w-0">
          <div className="text-xs sm:text-sm font-bold text-text truncate">
            {lotTitle}
          </div>
          <div className="text-[11px] text-gray-400 tabular-nums">
            {currentIdx + 1} / {totalCards} ready · +{sessionXP.toLocaleString()} XP
          </div>
        </div>

        <button
          onClick={() => card.korean && speak(card.korean, 0.95)}
          className="min-h-[44px] px-3 bg-card border border-gray-800 text-text font-semibold rounded-xl text-xs sm:text-sm hover:border-accent flex items-center gap-1.5"
          title="Listen (R)"
        >
          <Volume2 className="w-4 h-4 text-accent" />
          <span>Audio</span>
        </button>
      </div>

      <div className="flex-1 flex flex-col items-center justify-between gap-6 px-4 sm:px-6 pb-6 pt-2">
        <div className="flex-1 flex flex-col items-center justify-center w-full max-w-2xl gap-5">
          {!revealed ? (
            <button
              type="button"
              onClick={handleReveal}
              className="w-full py-12 px-4 rounded-2xl bg-card/60 border border-gray-800 hover:border-accent/40 active:scale-[0.99] transition-all cursor-pointer space-y-2"
            >
              <p className={`text-xs font-medium ${posInfo.color}`}>
                {posInfo.label} · {posInfo.kr}
              </p>
              <div className="text-5xl sm:text-6xl md:text-7xl font-bold text-accent text-center font-ko break-keep">
                {card.korean}
              </div>
              <p className="text-xs text-gray-400 pt-1 tabular-nums">
                Current: {intervalBadge} · {currentWordState?.xp || 20} XP
              </p>
            </button>
          ) : (
            <div className="w-full bg-card border border-gray-800 rounded-2xl p-5 sm:p-7 space-y-5">
              <div className="flex items-center gap-4">
                <WordIllustration card={card} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className={`text-xs font-medium ${posInfo.color}`}>
                      {posInfo.label} · {posInfo.kr}
                    </span>
                    <span className="text-[11px] text-gray-400 tabular-nums">
                      {intervalBadge} · {currentWordState?.xp || 20} XP
                    </span>
                  </div>
                  <div className="text-4xl sm:text-5xl font-bold font-ko break-keep">
                    {morphology.map((part, idx) => (
                      <span key={idx} className={part.inlineClass}>
                        {part.chunk}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-gray-800/80">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">
                  Meaning
                </p>
                <p className="text-2xl sm:text-3xl text-text font-bold leading-snug">
                  {meaningText || '—'}
                </p>
                {card.romanization && cleanDefinition(card.english) && (
                  <p className="text-sm text-gray-400 mt-1">{card.romanization}</p>
                )}
              </div>

              {card.example_sentence && (
                <div className="pt-4 border-t border-gray-800/80">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">
                    Example
                  </p>
                  <p className="text-base font-ko text-gray-300 break-keep">
                    {card.example_sentence}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="w-full max-w-2xl pt-2">
          {!revealed ? (
            <div className="space-y-2 max-w-md mx-auto">
              <button
                onClick={handleReveal}
                className="w-full py-4 px-6 bg-accent text-pitch font-bold text-lg rounded-xl hover:bg-opacity-90 active:scale-[0.98] transition-transform"
              >
                Reveal Answer
              </button>
              <p className="text-gray-500 text-xs text-center hidden sm:block">
                Tap card or press <kbd className="bg-card px-2 py-0.5 rounded">Space</kbd> / <kbd className="bg-card px-2 py-0.5 rounded">Enter</kbd>
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5">
                <button
                  type="button"
                  onClick={() => handleReviewDecision('miss')}
                  className="min-h-[54px] py-2.5 px-3 bg-red-600/90 hover:bg-red-600 text-white rounded-xl active:scale-[0.97] transition-transform flex flex-col items-center justify-center"
                >
                  <span className="text-xs sm:text-sm font-bold inline-flex items-center gap-1">
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>1 · Forgot</span>
                  </span>
                  <span className="text-[11px] opacity-90 tabular-nums">
                    {buttonPreviews?.miss.intervalLabel || '1d'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleReviewDecision('hard')}
                  className="min-h-[54px] py-2.5 px-3 bg-orange-600/90 hover:bg-orange-600 text-white rounded-xl active:scale-[0.97] transition-transform flex flex-col items-center justify-center"
                >
                  <span className="text-xs sm:text-sm font-bold inline-flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>2 · Hard</span>
                  </span>
                  <span className="text-[11px] opacity-90 tabular-nums">
                    {buttonPreviews?.hard.intervalLabel}
                    {buttonPreviews?.hard.xpDelta > 0 ? ` (+${buttonPreviews.hard.xpDelta} XP)` : ''}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleReviewDecision('ok')}
                  className="min-h-[54px] py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl active:scale-[0.97] transition-transform flex flex-col items-center justify-center"
                >
                  <span className="text-xs sm:text-sm font-bold inline-flex items-center gap-1">
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>3 · Good</span>
                  </span>
                  <span className="text-[11px] opacity-90 tabular-nums">
                    {buttonPreviews?.ok.intervalLabel}
                    {buttonPreviews?.ok.xpDelta > 0 ? ` (+${buttonPreviews.ok.xpDelta} XP)` : ''}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleReviewDecision('easy')}
                  className="min-h-[54px] py-2.5 px-3 bg-sky-600 hover:bg-sky-500 text-white rounded-xl active:scale-[0.97] transition-transform flex flex-col items-center justify-center"
                >
                  <span className="text-xs sm:text-sm font-bold inline-flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5 shrink-0" />
                    <span>4 · Easy</span>
                  </span>
                  <span className="text-[11px] opacity-90 tabular-nums">
                    {buttonPreviews?.easy.intervalLabel}
                    {buttonPreviews?.easy.xpDelta > 0 ? ` (+${buttonPreviews.easy.xpDelta} XP)` : ''}
                  </span>
                </button>
              </div>
              <p className="text-gray-500 text-xs text-center hidden sm:block">
                Keys: <kbd className="bg-card px-1.5 py-0.5 rounded">1</kbd> Forgot ·{' '}
                <kbd className="bg-card px-1.5 py-0.5 rounded">2</kbd> Hard ·{' '}
                <kbd className="bg-card px-1.5 py-0.5 rounded">3</kbd> Good ·{' '}
                <kbd className="bg-card px-1.5 py-0.5 rounded">4</kbd> Easy ·{' '}
                <kbd className="bg-card px-1.5 py-0.5 rounded">R</kbd> Audio
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
