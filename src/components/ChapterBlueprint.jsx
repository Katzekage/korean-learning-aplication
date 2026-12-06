import React, { useEffect } from 'react';

export default function ChapterBlueprint({ chapter, onStart, onClose }) {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        onStart();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onStart]);

  return (
    <div className="fixed inset-0 bg-pitch/95 backdrop-blur-sm z-50 flex items-center justify-center p-4 sm:p-6">
      <div className="bg-card border-2 border-accent rounded-xl p-5 sm:p-8 max-w-2xl w-full max-h-[90dvh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 mb-2">
          <h1 className="text-2xl sm:text-4xl font-bold text-accent">Chapter {chapter.chapter}</h1>
          {onClose && (
            <button
              onClick={onClose}
              className="px-3 py-1.5 bg-gray-900 border border-gray-700 text-gray-300 hover:text-white hover:border-accent rounded-lg text-sm font-semibold shrink-0"
              aria-label="Close blueprint"
            >
              Close
            </button>
          )}
        </div>
        <h2 className="text-lg sm:text-2xl text-text mb-5 sm:mb-6">{chapter.title}</h2>

        <div className="space-y-3 sm:space-y-4 mb-6 sm:mb-8">
          {chapter.blueprint.map((point, idx) => (
            <div key={idx} className="flex gap-3 sm:gap-4">
              <div className="text-accent font-bold text-base sm:text-xl">{idx + 1}.</div>
              <p className="text-sm sm:text-lg text-gray-300 flex-1 leading-relaxed">{point}</p>
            </div>
          ))}
        </div>

        <button
          onClick={onStart}
          className="w-full px-6 py-4 bg-accent text-pitch font-bold text-base sm:text-lg rounded-xl hover:bg-opacity-90 active:scale-[0.99] transition-all"
        >
          Start Vocab Practice
        </button>

        <p className="text-center text-xs sm:text-sm text-gray-500 mt-3">
          Tap Start or press Space / Enter • Press B anytime to toggle
        </p>
      </div>
    </div>
  );
}
