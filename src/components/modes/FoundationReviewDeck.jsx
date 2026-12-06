import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowLeft,
  Volume2,
  Clock,
  RotateCcw,
  Check,
  Zap,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Eye,
} from 'lucide-react';
import {
  speak,
  stopSpeaking,
  getLotSummary,
  getWordState,
  previewFoundationSRSOutcome,
  reviewFoundationItem,
  formatRemainingLock,
} from '../../utils';
import { FOUNDATION_BY_ID, FOUNDATIONS_COUNT } from '../../data/foundationsData';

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

export default function FoundationReviewDeck({ onComplete, onBack }) {
  const [sessionData] = useState(() => {
    const now = Date.now();
    const summary = getLotSummary(now);
    const dueIds = summary.foundationDueIds || [];
    const readyItems = [];

    for (const id of dueIds) {
      const found = FOUNDATION_BY_ID.get(id);
      if (found) {
        readyItems.push(found);
      }
      if (readyItems.length >= 30) break;
    }

    return {
      readyItems,
      totalActive: summary.foundationTotalCount || 0,
      knownCount: summary.foundationKnownCount || 0,
      nextUnlockAt: summary.foundationNextUnlockAt || null,
    };
  });

  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState(null);
  const [revealed, setRevealed] = useState(false);
  const [results, setResults] = useState([]);
  const [sessionXP, setSessionXP] = useState(0);

  const items = sessionData.readyItems;
  const totalCards = items.length;
  const item = items[currentIdx] || null;

  const currentState = useMemo(
    () => (item?.id ? getWordState(item.id) : null),
    [item]
  );

  const buttonPreviews = useMemo(() => {
    if (!currentState || !item?.id) return null;
    return {
      miss: previewFoundationSRSOutcome(currentState, 'miss', item.id),
      hard: previewFoundationSRSOutcome(currentState, 'hard', item.id),
      ok: previewFoundationSRSOutcome(currentState, 'ok', item.id),
      easy: previewFoundationSRSOutcome(currentState, 'easy', item.id),
    };
  }, [currentState, item?.id]);

  const shuffledOptions = useMemo(() => {
    if (!item?.quiz) return [];
    return buildShuffledOptions(item.quiz, currentIdx);
  }, [item, currentIdx]);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  const handleBack = useCallback(() => {
    stopSpeaking();
    onBack();
  }, [onBack]);

  const handleSelectOption = (idx) => {
    if (revealed || selectedOption !== null) return;
    setSelectedOption(idx);
    setRevealed(true);
    if (item?.audioText || item?.korean) {
      speak(item.audioText || item.korean, 0.9);
    }
  };

  const handleRevealDirect = useCallback(() => {
    if (revealed || !item) return;
    setRevealed(true);
    if (item.audioText || item.korean) {
      speak(item.audioText || item.korean, 0.9);
    }
  }, [revealed, item]);

  const handleDecision = useCallback(
    (quality) => {
      if (!item) return;
      stopSpeaking();

      const res = reviewFoundationItem(item.id, quality);
      const nextSessionXP = sessionXP + (res.delta || 0);
      if (res.delta > 0) {
        setSessionXP(nextSessionXP);
      }

      const isPass = quality !== 'miss' && !res.locked;
      const entry = {
        id: item.id,
        quality,
        success: isPass,
        xpGained: res.delta || 0,
        promoted: res.promoted,
      };
      const updatedResults = [...results, entry];
      setResults(updatedResults);

      if (currentIdx + 1 >= totalCards) {
        const successCount = updatedResults.filter((r) => r.success).length;
        const accuracy =
          updatedResults.length > 0
            ? Math.round((successCount / updatedResults.length) * 100)
            : 0;
        onComplete?.({
          mode: 'foundation_review',
          totalCards,
          accuracy,
          currentStreak: successCount,
          xpEarned: nextSessionXP,
          promotedCount: updatedResults.filter((r) => r.promoted).length,
          resetCount: updatedResults.filter((r) => !r.success).length,
        });
      } else {
        setCurrentIdx((idx) => idx + 1);
        setSelectedOption(null);
        setRevealed(false);
      }
    },
    [item, sessionXP, results, currentIdx, totalCards, onComplete]
  );

  useEffect(() => {
    const onKeyDown = (e) => {
      if (!item) return;
      if (!revealed && (e.code === 'Space' || e.key === 'Enter')) {
        e.preventDefault();
        handleRevealDirect();
      } else if (revealed && e.key === '1') {
        e.preventDefault();
        handleDecision('miss');
      } else if (revealed && e.key === '2') {
        e.preventDefault();
        handleDecision('hard');
      } else if (revealed && e.key === '3') {
        e.preventDefault();
        handleDecision('ok');
      } else if (revealed && e.key === '4') {
        e.preventDefault();
        handleDecision('easy');
      } else if ((e.key === 'r' || e.key === 'R') && (item.audioText || item.korean)) {
        speak(item.audioText || item.korean, 0.9);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, revealed, handleRevealDirect, handleDecision]);

  if (totalCards === 0 || !item) {
    return (
      <div className="min-h-[100dvh] bg-pitch text-text flex flex-col items-center justify-center p-6 text-center gap-5">
        <Clock className="w-10 h-10 text-sky-400" />
        <div className="space-y-2 max-w-md">
          <h2 className="text-2xl font-bold text-text">Foundations Review</h2>
          <p className="text-sm text-gray-400 tabular-nums">
            {sessionData.totalActive} scheduled · {sessionData.knownCount}/{FOUNDATIONS_COUNT} known · 0 due right now
          </p>
          {sessionData.nextUnlockAt ? (
            <p className="text-sm text-sky-400 font-medium tabular-nums">
              Next check unlocks in {formatRemainingLock(sessionData.nextUnlockAt)}
            </p>
          ) : (
            <p className="text-sm text-gray-400">
              Complete any Foundation quiz to schedule interactive concept checks (1d → 3d → 7d → 21d Ascendant).
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={handleBack}
          className="min-h-[44px] px-6 bg-accent text-pitch font-bold rounded-xl hover:bg-opacity-90"
        >
          Back to Home
        </button>
      </div>
    );
  }

  const progressPercent = Math.round(((currentIdx + 1) / totalCards) * 100);
  const intervalBadge = currentState?.intervalDays ? `${currentState.intervalDays}d interval` : '1d interval';
  const pickedWrong = selectedOption !== null && !shuffledOptions[selectedOption]?.isCorrect;

  return (
    <div className="flex flex-col min-h-[100dvh] bg-pitch text-text">
      <div className="h-1 bg-sky-400 transition-all" style={{ width: `${progressPercent}%` }} />

      {/* Header */}
      <div className="flex items-center justify-between gap-2 p-3 sm:p-4 max-w-4xl w-full mx-auto">
        <button
          type="button"
          onClick={handleBack}
          className="min-h-[44px] px-3 bg-card border border-gray-800 hover:border-accent text-text font-semibold rounded-xl text-sm flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4 text-accent" />
          <span>Back</span>
        </button>

        <div className="text-center min-w-0">
          <div className="text-xs sm:text-sm font-bold text-sky-400 truncate">
            Foundations Review · {item.chapterShortLabel || item.chapterTitle || item.code}
          </div>
          <div className="text-[11px] text-gray-400 tabular-nums">
            {currentIdx + 1} / {totalCards} ready · +{sessionXP.toLocaleString()} XP
          </div>
        </div>

        <button
          type="button"
          onClick={() => speak(item.audioText || item.korean, 0.9)}
          className="min-h-[44px] px-3 bg-card border border-gray-800 text-text font-semibold rounded-xl text-xs sm:text-sm hover:border-accent flex items-center gap-1.5"
          title="Listen (R)"
        >
          <Volume2 className="w-4 h-4 text-accent" />
          <span>Audio</span>
        </button>
      </div>

      {/* Review Body */}
      <div className="flex-1 flex flex-col items-center justify-between gap-5 px-4 sm:px-6 pb-6 pt-2">
        <div className="w-full max-w-2xl bg-card border border-gray-800 rounded-2xl p-5 sm:p-7 space-y-5 my-auto">
          <div className="flex items-center justify-between gap-2 text-xs text-gray-400">
            <span className="font-medium text-sky-300">
              {item.chapterShortLabel || item.code} · {item.category}
            </span>
            <span className="tabular-nums">
              {intervalBadge} · {currentState?.xp || 20} XP
            </span>
          </div>

          <h2 className="text-lg sm:text-2xl font-bold text-text leading-snug">
            {item.quiz?.prompt}
          </h2>

          {/* Interactive Multiple-Choice Check */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {shuffledOptions.map((opt, idx) => {
              const isPicked = selectedOption === idx;
              let btnStyle =
                'bg-gray-950 border-gray-800 text-text hover:border-sky-400/70';
              if (revealed) {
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
                  key={`${item.id}_rev_${idx}`}
                  type="button"
                  disabled={revealed}
                  onClick={() => handleSelectOption(idx)}
                  className={`min-h-[52px] px-4 py-3 rounded-xl border text-left text-sm sm:text-base font-semibold font-ko flex items-center justify-between gap-2 transition-colors ${btnStyle}`}
                >
                  <span className="break-keep">{opt.text}</span>
                  {revealed && opt.isCorrect && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                  {revealed && isPicked && !opt.isCorrect && (
                    <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          {revealed && (
            <div className="pt-4 border-t border-gray-800/80 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="text-xl sm:text-2xl font-bold font-ko text-accent break-keep">
                  {item.korean}
                </div>
                <div className="text-xs sm:text-sm font-semibold text-gray-300">
                  {item.title}
                </div>
              </div>
              <p className="text-xs sm:text-sm text-gray-300 leading-relaxed">
                {item.quiz?.explanation || item.ruleSummary}
              </p>
              {Array.isArray(item.examples) && item.examples.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {item.examples.map((ex, idx) => (
                    <button
                      key={`${item.id}_ex_${idx}`}
                      type="button"
                      onClick={() => speak(ex.ko, 0.9)}
                      className="px-3 py-1.5 rounded-lg bg-gray-950 border border-gray-800 hover:border-accent text-xs inline-flex items-center gap-1.5"
                    >
                      <span className="font-bold font-ko text-accent">{ex.ko}</span>
                      <span className="text-gray-400">{ex.en}</span>
                      <Volume2 className="w-3 h-3 text-gray-500" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="w-full max-w-2xl">
          {!revealed ? (
            <div className="max-w-md mx-auto text-center space-y-2">
              <button
                type="button"
                onClick={handleRevealDirect}
                className="w-full min-h-[48px] py-3 px-5 bg-gray-950 border border-gray-800 hover:border-accent text-gray-200 font-semibold text-sm rounded-xl inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Eye className="w-4 h-4 text-accent" />
                <span>Reveal Rule Without Guessing</span>
              </button>
              <p className="text-gray-500 text-xs hidden sm:block">
                Answer above or press <kbd className="bg-card px-2 py-0.5 rounded">Space</kbd> to reveal
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {pickedWrong && (
                <p className="text-xs text-red-300 text-center">
                  Missed check — tap <strong>1 · Forgot</strong> to reset spacing to 1d.
                </p>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5">
                <button
                  type="button"
                  onClick={() => handleDecision('miss')}
                  className={`min-h-[54px] py-2.5 px-3 bg-red-600/90 hover:bg-red-600 text-white rounded-xl active:scale-[0.97] transition-transform flex flex-col items-center justify-center ${
                    pickedWrong ? 'ring-2 ring-red-300' : ''
                  }`}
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
                  onClick={() => handleDecision('hard')}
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
                  onClick={() => handleDecision('ok')}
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
                  onClick={() => handleDecision('easy')}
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
