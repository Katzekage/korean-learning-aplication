import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Check, ArrowLeft, Search, Volume2 } from 'lucide-react';
import { loadWordStates, setWordKnownDirect, isWordKnownState, speak, XP_TIERS } from '../utils';
import { ALL_FOUNDATION_ITEMS } from '../data/foundationsData';

const PAGE_SIZE = 80;

export default function VocabularyLibrary({ chapters, onBack, user, onSyncProgress }) {
  const [allWords, setAllWords] = useState([]);
  const [filterStatus, setFilterStatus] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [syncState, setSyncState] = useState('');
  const syncTimerRef = useRef(null);
  const dirtyRef = useRef(false);

  useEffect(() => {
    const states = loadWordStates();

    const foundationWords = ALL_FOUNDATION_ITEMS.map((item) => {
      const st = states[item.id];
      const xp = st?.xp || 0;
      const lot = st?.lot || 'learning';
      const isKnown = isWordKnownState(st);
      let status = 'new';
      if (lot === 'ascendant') status = 'ascendant';
      else if (lot === 'month_lot') status = 'month_lot';
      else if (lot === 'learned_words' || xp >= 20) status = 'learned_words';
      else if (xp >= 5) status = 'learning';
      else if (xp > 0) status = 'exposed';

      return {
        id: item.id,
        korean: item.korean,
        english: item.title ? `${item.title} — ${item.english}` : item.english || item.romanization || '',
        chapter: item.chapterNumber - 10,
        chapterLabel: item.chapterShortLabel ? `Foundation · ${item.chapterShortLabel}` : item.chapterCode,
        chapterTitle: item.chapterTitle,
        isFoundation: true,
        xp,
        lot,
        isKnown,
        status,
      };
    });

    const chapterWords = (chapters || []).flatMap(ch =>
      (ch.cards || []).map(card => {
        const st = states[card.id];
        const xp = st?.xp || 0;
        const lot = st?.lot || 'learning';
        const isKnown = isWordKnownState(st);
        let status = 'new';
        if (lot === 'ascendant') status = 'ascendant';
        else if (lot === 'month_lot') status = 'month_lot';
        else if (lot === 'learned_words' || xp >= 20) status = 'learned_words';
        else if (xp >= 5) status = 'learning';
        else if (xp > 0) status = 'exposed';

        return {
          id: card.id,
          korean: card.korean,
          english: card.english || card.romanization || '',
          chapter: ch.chapter,
          chapterLabel: `Ch ${ch.chapter}`,
          chapterTitle: ch.title,
          isFoundation: false,
          xp,
          lot,
          isKnown,
          status,
        };
      })
    );

    setAllWords([...foundationWords, ...chapterWords]);
  }, [chapters]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [filterStatus, searchTerm]);

  useEffect(() => {
    return () => {
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
      }
      if (dirtyRef.current && user && onSyncProgress) {
        onSyncProgress({ force: true });
      }
    };
  }, [user, onSyncProgress]);

  const scheduleCloudSync = () => {
    if (!user || !onSyncProgress) return;
    dirtyRef.current = true;
    setSyncState('Pending sync...');
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = setTimeout(async () => {
      try {
        setSyncState('Syncing...');
        await onSyncProgress({ force: true });
        dirtyRef.current = false;
        setSyncState('Synced');
        setTimeout(() => setSyncState(''), 2000);
      } catch {
        setSyncState('Sync failed');
      }
    }, 1500);
  };

  const handleToggleKnown = (wordId) => {
    const states = loadWordStates();
    const wasKnown = isWordKnownState(states[wordId]);
    const res = setWordKnownDirect(wordId, !wasKnown);
    const updatedState = res.state;

    setAllWords(prev =>
      prev.map(w => {
        if (w.id !== wordId) return w;
        const isKnown = isWordKnownState(updatedState);
        return {
          ...w,
          xp: updatedState.xp,
          lot: updatedState.lot,
          isKnown,
          status: isKnown ? updatedState.lot : 'new',
        };
      })
    );

    scheduleCloudSync();
  };

  const handleBackClick = async () => {
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    if (dirtyRef.current && user && onSyncProgress) {
      dirtyRef.current = false;
      try {
        await onSyncProgress({ force: true });
      } catch {
        // Error surfaced in sync handler
      }
    }
    onBack();
  };

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return allWords.filter(w => {
      if (filterStatus === 'known' && !w.isKnown) return false;
      if (filterStatus === 'ascendant' && w.status !== 'ascendant') return false;
      if (filterStatus === 'month_lot' && w.status !== 'month_lot') return false;
      if (filterStatus === 'learned_words' && w.status !== 'learned_words') return false;
      if (filterStatus === 'learning' && w.status !== 'learning') return false;
      if (filterStatus === 'exposed' && w.status !== 'exposed') return false;
      if (filterStatus === 'new' && w.status !== 'new') return false;
      if (!q) return true;
      return w.korean.includes(searchTerm.trim()) || w.english.toLowerCase().includes(q);
    });
  }, [allWords, filterStatus, searchTerm]);

  const visibleWords = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount]
  );

  const stats = useMemo(() => ({
    total: allWords.length,
    known: allWords.filter(w => w.isKnown).length,
    ascendant: allWords.filter(w => w.status === 'ascendant').length,
    monthLot: allWords.filter(w => w.status === 'month_lot').length,
    learnedLot: allWords.filter(w => w.status === 'learned_words').length,
    learning: allWords.filter(w => w.status === 'learning' || w.status === 'exposed').length,
    newCount: allWords.filter(w => w.status === 'new').length,
  }), [allWords]);

  return (
    <div className="min-h-[100dvh] flex flex-col bg-pitch text-text">
      {/* Header */}
      <header className="border-b border-gray-800/80 bg-pitch md:sticky md:top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={handleBackClick}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-gray-950 border border-gray-800 hover:border-accent text-gray-200 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
            <h1 className="text-lg sm:text-xl font-bold text-accent truncate">Vocabulary</h1>
          </div>
          {syncState && (
            <span className="text-xs text-gray-400 shrink-0">{syncState}</span>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 space-y-4">
        {/* Summary Strip */}
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs bg-gray-950 border border-gray-800/90 rounded-xl px-3.5 py-2.5 tabular-nums">
          <span className="text-gray-400">Total <strong className="text-text">{stats.total.toLocaleString()}</strong></span>
          <span className="text-gray-400">Known <strong className="text-accent">{stats.known.toLocaleString()}</strong></span>
          <span className="text-gray-400">1–29d Known <strong className="text-gray-200">{stats.learnedLot}</strong></span>
          <span className="text-gray-400">30d+ Legendary <strong className="text-amber-300">{stats.monthLot}</strong></span>
          <span className="text-gray-400">Ascendant <strong className="text-red-400">{stats.ascendant}</strong></span>
          <span className="text-gray-400">Studying <strong className="text-gray-200">{stats.learning}</strong></span>
          <span className="text-gray-400">New <strong className="text-gray-500">{stats.newCount.toLocaleString()}</strong></span>
        </div>

        {/* Search & Filter Controls */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search Korean or English..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 bg-gray-950 border border-gray-800 rounded-xl text-text text-sm placeholder-gray-500 focus:outline-none focus:border-accent"
            />
          </div>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            aria-label="Filter vocabulary status"
            className="px-3.5 py-2.5 bg-gray-950 border border-gray-800 rounded-xl text-text text-sm focus:outline-none focus:border-accent"
          >
            <option value="all">All Words</option>
            <option value="known">All Known ({XP_TIERS.LEARNED}+ XP)</option>
            <option value="learned_words">Known · 1–29d ({XP_TIERS.LEARNED}–{XP_TIERS.SRS_16D} XP)</option>
            <option value="month_lot">30d+ Legendary ({XP_TIERS.GOLD_LOT} XP)</option>
            <option value="ascendant">Ascendant · 60d+ ({XP_TIERS.ASCENDANT} XP)</option>
            <option value="learning">Day-1 Pot ({XP_TIERS.FIRST_RECALL} XP)</option>
            <option value="exposed">Exposed ({XP_TIERS.EXPOSURE} XP)</option>
            <option value="new">New (0 XP)</option>
          </select>
        </div>

        {/* Paginated Word List */}
        <div className="border border-gray-800/90 rounded-xl bg-gray-950/60 divide-y divide-gray-800/70 overflow-hidden">
          {visibleWords.map((word, idx) => (
            <div
              key={`${word.id}-${word.chapter}-${idx}`}
              className="cv-row flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-gray-900/50 transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => speak(word.korean, 0.95)}
                    className="inline-flex items-center gap-1.5 text-base font-bold font-ko text-accent hover:underline text-left"
                    title="Listen"
                  >
                    <span>{word.korean}</span>
                    <Volume2 className="w-3.5 h-3.5 opacity-60 shrink-0" />
                  </button>
                  <span
                    className={`text-[11px] tabular-nums ${
                      word.isFoundation ? 'text-sky-400 font-semibold' : 'text-gray-500'
                    }`}
                  >
                    {word.chapterLabel} · {word.xp} XP
                  </span>
                </div>
                <div className="text-xs sm:text-sm text-gray-300 truncate mt-0.5">
                  {word.english}
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleToggleKnown(word.id)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 border transition-colors ${
                  word.isKnown
                    ? 'bg-accent/15 text-accent border-accent/50 hover:bg-accent/25'
                    : 'bg-gray-900 text-gray-300 border-gray-800 hover:border-accent hover:text-accent'
                }`}
                title={word.isKnown ? 'In Known pool (click to unmark)' : 'Mark word as known (enters SRS queue)'}
              >
                {word.isKnown && <Check className="w-3.5 h-3.5" />}
                <span>{word.isKnown ? 'Known' : 'Mark Known'}</span>
              </button>
            </div>
          ))}

          {filtered.length === 0 && (
            <div className="py-12 text-center text-sm text-gray-500">
              No words match your search.
            </div>
          )}
        </div>

        {visibleCount < filtered.length && (
          <div className="flex justify-center pt-1 pb-4">
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-gray-950 border border-gray-800 hover:border-accent text-sm font-semibold text-gray-200 tabular-nums transition-colors"
            >
              Show more ({(filtered.length - visibleCount).toLocaleString()} remaining)
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
