import React, { useState, useEffect, useCallback } from 'react';
import { speak, stopSpeaking, loadWordStates, isWordKnownState } from '../../utils';

export default function ProgressiveDifficulty({ chapters, onComplete, onBack }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [sentences, setSentences] = useState([]);
  const [loading, setLoading] = useState(true);
  const [revealed, setRevealed] = useState(false);

  const sentence = sentences[currentIndex];

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  const handleBack = useCallback(() => {
    stopSpeaking();
    onBack();
  }, [onBack]);

  const handleNext = useCallback(() => {
    stopSpeaking();
    setRevealed(false);

    if (currentIndex < sentences.length - 1) {
      setCurrentIndex(currentIndex + 1);
    } else {
      onComplete({
        mode: 'progressive_difficulty',
        totalCards: sentences.length,
        totalTime: 0,
        accuracy: 0,
        avgSpeed: 0,
      });
    }
  }, [currentIndex, sentences.length, onComplete]);

  useEffect(() => {
    const states = loadWordStates();
    const learnedWords = new Set();

    Object.entries(states).forEach(([wordId, st]) => {
      if (isWordKnownState(st)) {
        learnedWords.add(wordId);
      }
    });

    const progressiveSentences = [];
    chapters.forEach(ch => {
      (ch.cards || []).forEach(card => {
        if (card.example_sentence) {
          progressiveSentences.push({
            korean: card.example_sentence,
            english: card.english,
            difficulty: learnedWords.has(card.id) ? 'learned' : 'new',
            newWords: [card.korean],
          });
        }
      });
    });

    const sorted = progressiveSentences
      .filter(s => s.difficulty === 'learned')
      .slice(0, 10)
      .concat(progressiveSentences.filter(s => s.difficulty === 'new').slice(0, 10));

    setSentences(sorted);
    setLoading(false);
  }, [chapters]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.key === ' ' || e.key === 'Enter') && !revealed) {
        e.preventDefault();
        setRevealed(true);
      } else if (e.key === 'Escape') {
        handleBack();
      } else if (revealed && (e.key === '1' || e.key === '2' || e.key === '3')) {
        handleNext();
      } else if ((e.key === 'r' || e.key === 'R') && sentence?.korean) {
        speak(sentence.korean, 0.95);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [revealed, sentence, handleNext, handleBack]);

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-pitch text-text flex items-center justify-center">
        <p className="text-gray-400">Loading progressive sentences...</p>
      </div>
    );
  }

  if (sentences.length === 0 || !sentence) {
    return (
      <div className="min-h-[100dvh] bg-pitch text-text flex flex-col items-center justify-center gap-4 p-4">
        <p className="text-gray-400">No sentences available</p>
        <button onClick={handleBack} className="px-4 py-2 bg-accent text-pitch font-bold rounded">
          Back
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-pitch text-text flex flex-col justify-between p-4">
      <div className="flex items-center justify-between gap-2">
        <button
          onClick={handleBack}
          className="px-3 py-2 bg-accent text-pitch font-bold rounded-lg text-sm hover:bg-opacity-90"
        >
          ← Back
        </button>
        <div className="text-xs sm:text-sm text-gray-400">
          Sentence {currentIndex + 1} / {sentences.length}
          {sentence.difficulty === 'learned' ? ' (Learned)' : ' (New)'}
        </div>
        <button
          onClick={() => speak(sentence.korean, 0.95)}
          className="px-3 py-2 bg-card border border-accent/40 text-text font-semibold rounded-lg text-xs sm:text-sm hover:border-accent"
        >
          🔊 Audio
        </button>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center text-center max-w-2xl w-full mx-auto py-6">
        <div
          onClick={() => !revealed && setRevealed(true)}
          className={`text-3xl sm:text-5xl font-bold text-accent mb-6 font-ko break-words ${!revealed ? 'cursor-pointer' : ''}`}
        >
          {sentence.korean}
        </div>

        {revealed && (
          <div className="bg-card border-2 border-accent/30 rounded-xl p-5 w-full">
            <span className="text-gray-400 text-sm block mb-1">Meaning</span>
            <p className="text-lg sm:text-xl text-text">{sentence.english}</p>
          </div>
        )}
      </div>

      <div className="w-full max-w-md mx-auto pb-2">
        {!revealed ? (
          <button
            onClick={() => setRevealed(true)}
            className="w-full py-4 px-6 bg-accent text-pitch font-bold text-lg rounded-xl hover:bg-opacity-90 active:scale-[0.98] transition-transform"
          >
            Reveal Meaning
          </button>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <button
              onClick={handleNext}
              className="py-3.5 px-2 bg-green-600 text-white font-bold text-sm sm:text-base rounded-xl hover:bg-green-700 active:scale-[0.97]"
            >
              1 · Got it
            </button>
            <button
              onClick={handleNext}
              className="py-3.5 px-2 bg-yellow-600 text-white font-bold text-sm sm:text-base rounded-xl hover:bg-yellow-700 active:scale-[0.97]"
            >
              2 · Ok
            </button>
            <button
              onClick={handleNext}
              className="py-3.5 px-2 bg-red-600 text-white font-bold text-sm sm:text-base rounded-xl hover:bg-red-700 active:scale-[0.97]"
            >
              3 · Missed
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
