import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Volume2, BookOpen, ArrowLeft } from 'lucide-react';
import {
  speak,
  stopSpeaking,
  buildChapterSessionDeck,
  recordWordExposure,
  recordLearningRecall,
  getWordState,
  previewLearningOutcome,
  isWordKnownState,
} from '../../utils';
import { getPosInfo, cleanDefinition, getWordMorphology } from '../../utils/morphology';
import WordIllustration from '../WordIllustration';

export default function HangulSpeedBlitz({ cards, chapterId = 'ch01', onComplete, onBack, onOpenBlueprint }) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [reactionTime, setReactionTime] = useState(null);
  const [startTime, setStartTime] = useState(Date.now());
  const [initialDeck] = useState(() => buildChapterSessionDeck(cards, null, 20));
  const [sessionCards, setSessionCards] = useState(initialDeck.sessionCards);
  const isPracticeMode = initialDeck.isPracticeMode;
  const requeueCountsRef = useRef({});
  const [results, setResults] = useState([]);
  const [sessionXP, setSessionXP] = useState(0);

  const totalCards = sessionCards.length;
  const card = sessionCards[currentIdx];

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
    const time = Date.now() - startTime;
    setReactionTime(time);
    setRevealed(true);
    if (card.id) {
      const exposure = recordWordExposure(card.id);
      if (exposure.delta > 0) {
        setSessionXP((prev) => prev + exposure.delta);
      }
    }
    speak(card.korean, 0.95);
  }, [revealed, card, startTime]);

  const handleFeedback = useCallback((level) => {
    if (!card) return;
    stopSpeaking();
    const wordId = card.id;

    const recallRes = recordLearningRecall(wordId, level);
    const xpGained = recallRes.delta;
    const nextSessionXP = sessionXP + xpGained;
    if (xpGained > 0) {
      setSessionXP(nextSessionXP);
    }

    const safeTime = reactionTime ?? 0;
    const result = {
      cardId: wordId,
      korean: card.korean,
      reactionTime: safeTime,
      level,
      xpGained,
      promotedToLot: recallRes.promotedToLot,
      ms_per_syllable: Math.round(safeTime / Math.max(card.korean.length, 1)),
    };

    const targetChId = chapterId || 'ch01';
    const progress = JSON.parse(localStorage.getItem('progress') || '{}');
    if (!progress[targetChId]) progress[targetChId] = { cards: {} };
    progress[targetChId].cards[wordId] = {
      level,
      reactionTime: safeTime,
      xpGained,
      timestamp: Date.now(),
      reviewCount: (progress[targetChId].cards[wordId]?.reviewCount || 0) + 1,
    };
    localStorage.setItem('progress', JSON.stringify(progress));

    const updatedResults = [...results, result];
    setResults(updatedResults);

    let activeDeck = sessionCards;
    const retriesSoFar = requeueCountsRef.current[wordId] || 0;
    if (
      level === 'miss' &&
      !isPracticeMode &&
      !isWordKnownState(recallRes.state) &&
      retriesSoFar < 2 &&
      sessionCards.length < 36
    ) {
      requeueCountsRef.current[wordId] = retriesSoFar + 1;
      activeDeck = [...sessionCards];
      const insertAt = Math.min(activeDeck.length, currentIdx + 4);
      activeDeck.splice(insertAt, 0, card);
      setSessionCards(activeDeck);
    }

    const nextTotalCards = activeDeck.length;

    if (currentIdx + 1 >= nextTotalCards) {
      const accuracyCalc = updatedResults.length > 0
        ? Math.round((updatedResults.filter(r => r.level !== 'miss').length / updatedResults.length) * 100)
        : 0;
      const speedCalc = updatedResults.length > 0
        ? Math.round(updatedResults.reduce((sum, r) => sum + (r.ms_per_syllable || 0), 0) / updatedResults.length)
        : 0;
      const bestSpeedCalc = updatedResults.length > 0
        ? Math.min(...updatedResults.map(r => r.ms_per_syllable || Infinity))
        : 0;

      onComplete({
        totalCards: nextTotalCards,
        accuracy: accuracyCalc,
        avgSpeed: speedCalc || 0,
        personalBest: bestSpeedCalc === Infinity ? 0 : bestSpeedCalc,
        currentStreak: updatedResults.filter(r => r.level !== 'miss').length,
        xpEarned: nextSessionXP,
        promotedCount: updatedResults.filter(r => r.promotedToLot === 'learned_words').length,
      });
    } else {
      setCurrentIdx(currentIdx + 1);
      setRevealed(false);
      setReactionTime(null);
      setStartTime(Date.now());
    }
  }, [card, reactionTime, results, currentIdx, sessionCards, isPracticeMode, onComplete, sessionXP]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.code === 'Space' || e.key === 'Enter') && !revealed) {
        e.preventDefault();
        handleReveal();
      } else if (e.key === '1' && revealed) {
        e.preventDefault();
        handleFeedback('miss');
      } else if (e.key === '2' && revealed) {
        e.preventDefault();
        handleFeedback('hard');
      } else if (e.key === '3' && revealed) {
        e.preventDefault();
        handleFeedback('ok');
      } else if (e.key === '4' && revealed) {
        e.preventDefault();
        handleFeedback('easy');
      } else if ((e.key === 'r' || e.key === 'R') && card) {
        speak(card.korean, 0.95);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [revealed, card, handleReveal, handleFeedback]);

  const cardState = useMemo(() => (card?.id ? getWordState(card.id) : null), [card, revealed]);
  const isAlreadyKnown = isWordKnownState(cardState);
  const potPreviews = useMemo(() => {
    if (!cardState || isAlreadyKnown) return null;
    return {
      miss: previewLearningOutcome(cardState, 'miss'),
      hard: previewLearningOutcome(cardState, 'hard'),
      ok: previewLearningOutcome(cardState, 'ok'),
      easy: previewLearningOutcome(cardState, 'easy'),
    };
  }, [cardState, isAlreadyKnown]);

  if (!card) return null;

  const progressPercent = Math.round(((currentIdx + 1) / totalCards) * 100);
  const meaningText = cleanDefinition(card.english) || card.romanization || '';

  return (
    <div className="flex flex-col min-h-[100dvh] bg-pitch">
      <div className="h-1 bg-accent transition-all" style={{ width: `${progressPercent}%` }} />

      <div className="flex items-center justify-between gap-2 p-3 sm:p-4 max-w-4xl w-full mx-auto">
        <button
          onClick={handleBack}
          className="min-h-[44px] px-3 bg-card border border-gray-800 hover:border-accent text-text font-semibold rounded-xl text-sm flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4 text-accent" />
          <span>Back</span>
        </button>

        <div className="text-xs sm:text-sm text-gray-400 font-medium tabular-nums">
          Word {currentIdx + 1} / {totalCards}
          {isPracticeMode ? ' · Practice (In Lots)' : ''}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => speak(card.korean, 0.95)}
            className="min-h-[44px] px-3 bg-card border border-gray-800 text-text font-semibold rounded-xl text-xs sm:text-sm hover:border-accent flex items-center gap-1.5"
            title="Listen (R)"
          >
            <Volume2 className="w-4 h-4 text-accent" />
            <span>Audio</span>
          </button>
          {onOpenBlueprint && (
            <button
              onClick={onOpenBlueprint}
              className="min-h-[44px] px-3 bg-card border border-gray-800 text-text font-semibold rounded-xl text-xs sm:text-sm hover:border-accent flex items-center gap-1.5"
              title="Guide (B)"
            >
              <BookOpen className="w-4 h-4 text-accent" />
              <span className="hidden sm:inline">Guide</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-between gap-6 px-4 sm:px-6 pb-6 pt-2">
        <div className="flex-1 flex flex-col items-center justify-center w-full max-w-2xl gap-5">
          {!revealed && (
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
              <p className="text-xs text-gray-500 pt-1">
                Tap to reveal meaning
              </p>
            </button>
          )}

          {revealed && (
            <div className="w-full bg-card border border-gray-800 rounded-2xl p-5 sm:p-7 space-y-5">
              <div className="flex items-center gap-4">
                <WordIllustration card={card} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className={`text-xs font-medium mb-1 ${posInfo.color}`}>
                    {posInfo.label} · {posInfo.kr}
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

              {morphology.length > 1 && (
                <div className="pt-4 border-t border-gray-800/80">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
                    Stammwort & Endings
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {morphology.map((part, idx) => (
                      <React.Fragment key={idx}>
                        {idx > 0 && <span className="text-gray-600 font-bold">+</span>}
                        <span className={`px-2.5 py-1.5 rounded-lg border text-sm font-semibold ${part.chipClass}`}>
                          <span className="font-ko mr-1.5">{part.chunk}</span>
                          <span className="text-[11px] opacity-80">{part.shortLabel}</span>
                        </span>
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              )}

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

        {/* Bottom Thumb-Zone Controls */}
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
                  onClick={() => handleFeedback('miss')}
                  className="min-h-[54px] py-2.5 px-2 bg-red-600/90 hover:bg-red-600 text-white rounded-xl active:scale-[0.97] transition-transform flex flex-col items-center justify-center"
                >
                  <span className="text-xs sm:text-sm font-bold">1 · Forgot</span>
                  <span className="text-[11px] opacity-90 tabular-nums">
                    {isAlreadyKnown ? 'Practice' : (potPreviews?.miss.label || 'Reset 0/5')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleFeedback('hard')}
                  className="min-h-[54px] py-2.5 px-2 bg-orange-600/90 hover:bg-orange-600 text-white rounded-xl active:scale-[0.97] transition-transform flex flex-col items-center justify-center"
                >
                  <span className="text-xs sm:text-sm font-bold">2 · Hard</span>
                  <span className="text-[11px] opacity-90 tabular-nums">
                    {isAlreadyKnown ? 'Practice' : `+1 (${potPreviews?.hard.label})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleFeedback('ok')}
                  className="min-h-[54px] py-2.5 px-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl active:scale-[0.97] transition-transform flex flex-col items-center justify-center"
                >
                  <span className="text-xs sm:text-sm font-bold">3 · Good</span>
                  <span className="text-[11px] opacity-90 tabular-nums">
                    {isAlreadyKnown ? 'Practice' : `+2 (${potPreviews?.ok.label})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleFeedback('easy')}
                  className="min-h-[54px] py-2.5 px-2 bg-sky-600 hover:bg-sky-500 text-white rounded-xl active:scale-[0.97] transition-transform flex flex-col items-center justify-center"
                >
                  <span className="text-xs sm:text-sm font-bold">4 · Easy</span>
                  <span className="text-[11px] opacity-90 tabular-nums">
                    {isAlreadyKnown ? 'Practice' : `+3 (${potPreviews?.easy.label})`}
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
