import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { speak, stopSpeaking, colorizeBreakdown, buildChapterSessionDeck, recordWordExposure, recordLearningRecall, getWordState, previewLearningOutcome, isWordKnownState } from '../../utils';

export default function PatternRecognition({ cards, chapterId = 'ch02', onComplete, onBack, onOpenBlueprint }) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [reactionTime, setReactionTime] = useState(null);
  const [startTime, setStartTime] = useState(Date.now());
  const [initialDeck] = useState(() => buildChapterSessionDeck(cards, null, 20));
  const [cards20, setCards20] = useState(initialDeck.sessionCards);
  const isPracticeMode = initialDeck.isPracticeMode;
  const requeueCountsRef = useRef({});
  const [results, setResults] = useState([]);
  const [sessionXP, setSessionXP] = useState(0);

  const totalCards = cards20.length;
  const card = cards20[currentIdx];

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
    };

    const targetChId = chapterId || 'ch02';
    const progress = JSON.parse(localStorage.getItem('progress') || '{}');
    if (!progress[targetChId]) progress[targetChId] = { cards: {} };
    progress[targetChId].cards[wordId] = {
      level,
      reactionTime: safeTime,
      timestamp: Date.now(),
      xpGained,
      reviewCount: (progress[targetChId].cards[wordId]?.reviewCount || 0) + 1,
    };
    localStorage.setItem('progress', JSON.stringify(progress));

    const updatedResults = [...results, result];
    setResults(updatedResults);

    let activeDeck = cards20;
    const retriesSoFar = requeueCountsRef.current[wordId] || 0;
    if (
      level === 'miss' &&
      !isPracticeMode &&
      !isWordKnownState(recallRes.state) &&
      retriesSoFar < 2 &&
      cards20.length < 36
    ) {
      requeueCountsRef.current[wordId] = retriesSoFar + 1;
      activeDeck = [...cards20];
      const insertAt = Math.min(activeDeck.length, currentIdx + 4);
      activeDeck.splice(insertAt, 0, card);
      setCards20(activeDeck);
    }

    const nextTotalCards = activeDeck.length;

    if (currentIdx + 1 >= nextTotalCards) {
      const accuracyCalc = updatedResults.length > 0
        ? Math.round((updatedResults.filter(r => r.level !== 'miss').length / updatedResults.length) * 100)
        : 0;
      const speedCalc = updatedResults.length > 0
        ? Math.round(updatedResults.reduce((sum, r) => sum + (r.reactionTime || 0), 0) / updatedResults.length)
        : 0;
      const bestSpeedCalc = updatedResults.length > 0
        ? Math.min(...updatedResults.map(r => r.reactionTime || Infinity))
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
  }, [card, chapterId, reactionTime, results, currentIdx, cards20, isPracticeMode, onComplete, sessionXP]);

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
  const colorized = revealed && card?.breakdown ? colorizeBreakdown(card.breakdown) : [];

  return (
    <div className="flex flex-col min-h-[100dvh] bg-pitch">
      <div className="h-1 bg-accent transition-all" style={{ width: `${progressPercent}%` }} />

      <div className="flex items-center justify-between gap-2 p-3 sm:p-4">
        <button
          onClick={handleBack}
          className="px-3 py-2 bg-accent text-pitch font-bold rounded-lg text-sm hover:bg-opacity-90"
        >
          ← Back
        </button>

        <div className="text-xs sm:text-sm text-gray-400 font-medium">
          Card {currentIdx + 1} / {totalCards}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => speak(card.korean, 0.95)}
            className="px-3 py-2 bg-card border border-accent/40 text-text font-semibold rounded-lg text-xs sm:text-sm hover:border-accent"
            title="Listen (R)"
          >
            🔊 Audio
          </button>
          {onOpenBlueprint && (
            <button
              onClick={onOpenBlueprint}
              className="px-3 py-2 bg-card border border-accent/40 text-text font-semibold rounded-lg text-xs sm:text-sm hover:border-accent"
              title="Blueprint (B)"
            >
              📖 Guide
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-between gap-6 px-4 sm:px-6 pb-6 pt-2">
        <div className="flex-1 flex flex-col items-center justify-center w-full max-w-3xl gap-5 sm:gap-6">
          {!revealed ? (
            <button
              type="button"
              onClick={handleReveal}
              className="w-full py-12 px-4 rounded-2xl bg-card/40 border border-accent/20 active:scale-[0.99] transition-transform cursor-pointer"
            >
              <div className="text-4xl sm:text-5xl md:text-6xl font-bold text-accent text-center font-ko break-words">
                {card.korean}
              </div>
            </button>
          ) : (
            <div className="text-4xl sm:text-5xl md:text-6xl font-bold text-accent text-center font-ko break-words">
              {card.korean}
            </div>
          )}

          {revealed && (
            <div className="space-y-4 sm:space-y-5 w-full">
              <div className="bg-card border-2 border-accent/30 rounded-xl p-4 sm:p-6">
                <p className="text-gray-400 text-sm mb-2">English</p>
                <p className="text-xl sm:text-2xl text-text">{card.english}</p>
              </div>

              {colorized.length > 0 && (
                <div className="bg-card border-2 border-accent/30 rounded-xl p-4 sm:p-6">
                  <p className="text-gray-400 text-sm mb-3">Morphological Breakdown</p>
                  <div className="flex flex-wrap gap-3 justify-center">
                    {colorized.map((item, idx) => (
                      <div key={idx} className="text-center">
                        <div className={`text-xl sm:text-2xl font-bold font-ko ${item.color}`}>
                          {item.chunk}
                        </div>
                        <p className="text-xs text-gray-500">{item.meaning}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="text-right text-sm text-gray-500">
                <span className={reactionTime > 4500 ? 'text-red-400' : 'text-accent'}>
                  {reactionTime}ms
                </span>
              </div>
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
