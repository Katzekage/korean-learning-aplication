import React, { useState, useEffect, useCallback } from 'react';

export default function ReadingSpeed({ cards, onComplete, onBack }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [timer, setTimer] = useState(null);
  const [reading, setReading] = useState(false);
  const [results, setResults] = useState([]);

  const card = cards[currentIndex];

  const handleStart = useCallback(() => {
    setTimer(0);
    setReading(true);
  }, []);

  const handleComplete = useCallback(() => {
    const timeSeconds = Math.max((timer || 0) / 1000, 0.1);
    const wordCount = card.korean.split(' ').length;
    const wordsPerMinute = Math.round((wordCount / timeSeconds) * 60);

    const newResults = [
      ...results,
      {
        korean: card.korean,
        timeMs: timer || 0,
        wpm: wordsPerMinute,
      },
    ];

    setResults(newResults);
    setReading(false);
    setTimer(null);

    if (currentIndex < cards.length - 1) {
      setCurrentIndex(currentIndex + 1);
    } else {
      const avgWpm = Math.round(
        newResults.reduce((sum, r) => sum + r.wpm, 0) / newResults.length
      );
      onComplete({
        mode: 'reading_speed',
        totalCards: cards.length,
        totalTime: newResults.reduce((sum, r) => sum + r.timeMs, 0),
        avgWpm,
        results: newResults,
      });
    }
  }, [timer, card.korean, results, currentIndex, cards.length, onComplete]);

  useEffect(() => {
    if (!reading || timer === null) return;

    const interval = setInterval(() => {
      setTimer(t => t + 10);
    }, 10);

    return () => clearInterval(interval);
  }, [reading, timer]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (!reading && timer === null) {
          handleStart();
        } else if (reading) {
          handleComplete();
        }
      } else if (e.key === 'Escape') {
        onBack();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [reading, timer, handleStart, handleComplete, onBack]);

  if (!card) return null;

  return (
    <div className="min-h-[100dvh] bg-pitch text-text flex flex-col justify-between p-4">
      <div className="flex items-center justify-between gap-2">
        <button
          onClick={onBack}
          className="px-3 py-2 bg-accent text-pitch font-bold rounded-lg text-sm hover:bg-opacity-90"
        >
          ← Back
        </button>
        <div className="text-sm text-gray-400">
          Card {currentIndex + 1} / {cards.length}
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center text-center px-2">
        {reading && (
          <div className="text-sm font-mono text-gray-400 mb-4">
            Reading... {((timer || 0) / 1000).toFixed(2)}s
          </div>
        )}
        <div className="text-4xl sm:text-6xl font-bold text-accent font-ko break-words">
          {card.korean}
        </div>
      </div>

      <div className="w-full max-w-md mx-auto pb-2">
        {!reading && timer === null ? (
          <button
            onClick={handleStart}
            className="w-full py-4 px-6 bg-accent text-pitch font-bold text-lg rounded-xl hover:bg-opacity-90 active:scale-[0.98] transition-transform"
          >
            Start Reading
          </button>
        ) : (
          <button
            onClick={handleComplete}
            className="w-full py-4 px-6 bg-accent text-pitch font-bold text-lg rounded-xl hover:bg-opacity-90 active:scale-[0.98] transition-transform"
          >
            Done Reading
          </button>
        )}
      </div>
    </div>
  );
}
