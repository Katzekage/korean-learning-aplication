import React, { useState, useMemo, useEffect } from 'react';
import {
  ArrowLeft,
  Search,
  Volume2,
  BookOpen,
  Languages,
  GraduationCap,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { speak, stopSpeaking } from '../utils';
import { cleanDefinition } from '../utils/morphology';
import {
  HANJA_READING_FALLBACK,
  HANJA_GLOSSES,
  HANGUL_CONSONANTS,
  HANGUL_VOWELS,
  BATCHIM_SEVEN_SOUNDS,
  DOUBLE_BATCHIM_RULES,
  PHONOLOGY_RULES,
  TOPIK_GRAMMAR_CATEGORIES,
  TOPIK_LEVEL_FILTERS,
  TOPIK_GRAMMAR_ENTRIES,
} from '../data/topikReferenceData';

const SUFFIX_STRIP_REGEX = /(하다|되다|스럽다|롭다|다|적|히|님|쪽)$/;
const HANJA_PAGE_SIZE = 60;

export default function HanjaDictionary({ chapters = [], onBack }) {
  const [tab, setTab] = useState('hanja'); // 'hanja' | 'hangul' | 'endings'
  const [search, setSearch] = useState('');

  // Hanja state
  const [hanjaSort, setHanjaSort] = useState('freq'); // 'freq' | 'alpha'
  const [hanjaFilter, setHanjaFilter] = useState('all'); // 'all' | 'core'
  const [hanjaVisibleCount, setHanjaVisibleCount] = useState(HANJA_PAGE_SIZE);
  const [expandedHanja, setExpandedHanja] = useState({});

  // Hangul section jump/filter
  const [hangulSection, setHangulSection] = useState('all'); // 'all' | 'consonants' | 'vowels' | 'batchim' | 'rules'

  // Grammar filters
  const [grammarCategory, setGrammarCategory] = useState('All');
  const [grammarLevel, setGrammarLevel] = useState('All');

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  const handleBack = () => {
    stopSpeaking();
    onBack();
  };

  // Extract all Hanja roots from card.hanja across all 185 chapters
  const hanjaEntries = useMemo(() => {
    if (!Array.isArray(chapters) || chapters.length === 0) return [];

    const map = new Map();

    chapters.forEach((ch) => {
      (ch.cards || []).forEach((card) => {
        if (!Array.isArray(card.hanja) || card.hanja.length === 0) return;

        const kr = (card.korean || '').trim().replace(/\s+/g, '');
        const stem = kr.replace(SUFFIX_STRIP_REGEX, '');
        const alignedTarget =
          card.hanja.length === kr.length
            ? kr
            : card.hanja.length === stem.length
            ? stem
            : null;

        const english = cleanDefinition(card.english);

        card.hanja.forEach((char, idx) => {
          if (!char) return;
          if (!map.has(char)) {
            map.set(char, {
              hanja: char,
              readingCounts: {},
              examplesByWord: new Map(),
              singleWordGloss: null,
            });
          }
          const entry = map.get(char);

          if (alignedTarget && alignedTarget[idx]) {
            const syl = alignedTarget[idx];
            entry.readingCounts[syl] = (entry.readingCounts[syl] || 0) + 1;
          }

          if (kr && kr.length === 1 && card.hanja.length === 1 && english && !entry.singleWordGloss) {
            entry.singleWordGloss = english;
          }

          if (kr && !entry.examplesByWord.has(kr)) {
            entry.examplesByWord.set(kr, {
              korean: card.korean,
              english,
              chapter: ch.chapter,
              hanjaFull: card.hanja.join(''),
            });
          }
        });
      });
    });

    return Array.from(map.values()).map((entry) => {
      const readings = Object.entries(entry.readingCounts)
        .sort((a, b) => b[1] - a[1])
        .map(([syl]) => syl);

      if (readings.length === 0 && HANJA_READING_FALLBACK[entry.hanja]) {
        readings.push(HANJA_READING_FALLBACK[entry.hanja]);
      }

      const meaning = HANJA_GLOSSES[entry.hanja] || entry.singleWordGloss || '';
      const examples = Array.from(entry.examplesByWord.values());

      return {
        hanja: entry.hanja,
        readings,
        primaryReading: readings[0] || '',
        meaning,
        examples,
        count: examples.length,
      };
    });
  }, [chapters]);

  const filteredHanja = useMemo(() => {
    const q = search.trim().toLowerCase();

    const list = hanjaEntries.filter((h) => {
      if (hanjaFilter === 'core' && !h.meaning) return false;
      if (!q) return true;

      if (h.hanja.includes(q)) return true;
      if (h.readings.some((r) => r.includes(q))) return true;
      if (h.meaning && h.meaning.toLowerCase().includes(q)) return true;
      return h.examples.some(
        (ex) =>
          (ex.korean && ex.korean.includes(q)) ||
          (ex.english && ex.english.toLowerCase().includes(q))
      );
    });

    return list.sort((a, b) => {
      if (hanjaSort === 'alpha') {
        const cmp = (a.primaryReading || 'ㅎ').localeCompare(b.primaryReading || 'ㅎ', 'ko');
        return cmp !== 0 ? cmp : b.count - a.count;
      }
      return b.count - a.count || a.hanja.localeCompare(b.hanja);
    });
  }, [hanjaEntries, search, hanjaFilter, hanjaSort]);

  const visibleHanja = filteredHanja.slice(0, hanjaVisibleCount);

  const filteredGrammar = useMemo(() => {
    const q = search.trim().toLowerCase();
    return TOPIK_GRAMMAR_ENTRIES.filter((item) => {
      if (grammarCategory !== 'All' && item.category !== grammarCategory) return false;
      if (grammarLevel !== 'All' && item.level !== grammarLevel) return false;
      if (!q) return true;
      return (
        item.pattern.toLowerCase().includes(q) ||
        item.meaning.toLowerCase().includes(q) ||
        item.attach.toLowerCase().includes(q) ||
        item.exampleKo.includes(q) ||
        item.exampleEn.toLowerCase().includes(q)
      );
    });
  }, [search, grammarCategory, grammarLevel]);

  const switchTab = (nextTab) => {
    setTab(nextTab);
    setSearch('');
    setHanjaVisibleCount(HANJA_PAGE_SIZE);
  };

  return (
    <div className="min-h-screen bg-pitch text-text flex flex-col">
      {/* Slim Sticky Header */}
      <header className="sticky top-0 z-30 bg-pitch border-b border-gray-800/90">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={handleBack}
              className="min-h-[44px] px-3 rounded-xl bg-card border border-gray-800 hover:border-accent text-text font-semibold text-sm flex items-center gap-1.5 shrink-0"
              aria-label="Back to home"
            >
              <ArrowLeft className="w-4 h-4 text-accent" />
              <span className="hidden sm:inline">Back</span>
            </button>

            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-text truncate">
                TOPIK I & II Reference & Hanja
              </h1>
              <p className="text-[11px] text-gray-400 truncate tabular-nums">
                {hanjaEntries.length} Hanja roots · 40 Hangul letters · {TOPIK_GRAMMAR_ENTRIES.length} TOPIK I & II rules
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Primary Mode Tabs */}
        <div className="flex flex-wrap gap-1.5 p-1 bg-card border border-gray-800 rounded-xl w-fit max-w-full">
          <button
            onClick={() => switchTab('hanja')}
            className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              tab === 'hanja'
                ? 'bg-accent text-pitch'
                : 'text-gray-400 hover:text-text'
            }`}
          >
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>Hanja Dictionary ({hanjaEntries.length})</span>
          </button>

          <button
            onClick={() => switchTab('hangul')}
            className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              tab === 'hangul'
                ? 'bg-accent text-pitch'
                : 'text-gray-400 hover:text-text'
            }`}
          >
            <Languages className="w-4 h-4 shrink-0" />
            <span>Hangul & Sound Rules</span>
          </button>

          <button
            onClick={() => switchTab('endings')}
            className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              tab === 'endings'
                ? 'bg-accent text-pitch'
                : 'text-gray-400 hover:text-text'
            }`}
          >
            <GraduationCap className="w-4 h-4 shrink-0" />
            <span>TOPIK I & II Grammar</span>
          </button>
        </div>

        {/* ==================== TAB 1: HANJA DICTIONARY ==================== */}
        {tab === 'hanja' && (
          <section className="space-y-4">
            {/* Search & Controls */}
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search Hanja (學), Hangul reading (학), root meaning, or word..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setHanjaVisibleCount(HANJA_PAGE_SIZE);
                  }}
                  className="w-full min-h-[44px] pl-10 pr-4 bg-card border border-gray-800 rounded-xl text-sm text-text placeholder-gray-500 focus:outline-none focus:border-accent"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <div className="flex items-center p-1 bg-card border border-gray-800 rounded-xl">
                  <button
                    onClick={() => setHanjaSort('freq')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      hanjaSort === 'freq' ? 'bg-gray-800 text-accent' : 'text-gray-400 hover:text-text'
                    }`}
                  >
                    Most Common
                  </button>
                  <button
                    onClick={() => setHanjaSort('alpha')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      hanjaSort === 'alpha' ? 'bg-gray-800 text-accent' : 'text-gray-400 hover:text-text'
                    }`}
                  >
                    가나다 Order
                  </button>
                </div>

                <div className="flex items-center p-1 bg-card border border-gray-800 rounded-xl">
                  <button
                    onClick={() => {
                      setHanjaFilter('all');
                      setHanjaVisibleCount(HANJA_PAGE_SIZE);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      hanjaFilter === 'all' ? 'bg-gray-800 text-accent' : 'text-gray-400 hover:text-text'
                    }`}
                  >
                    All Roots
                  </button>
                  <button
                    onClick={() => {
                      setHanjaFilter('core');
                      setHanjaVisibleCount(HANJA_PAGE_SIZE);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      hanjaFilter === 'core' ? 'bg-gray-800 text-accent' : 'text-gray-400 hover:text-text'
                    }`}
                  >
                    With Gloss
                  </button>
                </div>
              </div>
            </div>

            <div className="text-xs text-gray-400 tabular-nums">
              Showing {visibleHanja.length} of {filteredHanja.length} Hanja roots · Tap any word to hear pronunciation
            </div>

            {filteredHanja.length === 0 ? (
              <div className="bg-card border border-gray-800 rounded-2xl p-8 text-center text-gray-400 text-sm">
                No Hanja roots match "{search}".
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                  {visibleHanja.map((h) => {
                    const isExpanded = Boolean(expandedHanja[h.hanja]);
                    const shownExamples = isExpanded ? h.examples : h.examples.slice(0, 4);

                    return (
                      <article
                        key={h.hanja}
                        className="bg-card border border-gray-800 rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5"
                      >
                        {/* Hanja Head */}
                        <div className="flex items-start gap-4">
                          <button
                            type="button"
                            onClick={() => h.primaryReading && speak(h.primaryReading, 0.9)}
                            className="w-16 h-16 rounded-xl bg-pitch border border-gray-800 hover:border-accent flex flex-col items-center justify-center shrink-0 transition-colors"
                            title={h.primaryReading ? `Hear reading "${h.primaryReading}"` : h.hanja}
                          >
                            <span className="text-3xl font-bold text-yellow-300 leading-none">
                              {h.hanja}
                            </span>
                            {h.primaryReading && (
                              <span className="text-xs font-bold text-accent mt-1 font-ko">
                                {h.readings.join(' · ')}
                              </span>
                            )}
                          </button>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-text">
                                {h.meaning || `Reading: ${h.readings.join(', ') || '—'}`}
                              </span>
                              <span className="text-xs text-gray-400 tabular-nums shrink-0">
                                {h.count} {h.count === 1 ? 'word' : 'words'}
                              </span>
                            </div>
                            {h.meaning && h.readings.length > 0 && (
                              <p className="text-xs text-gray-400 mt-1">
                                Korean reading (음): <span className="text-text font-semibold font-ko">{h.readings.join(', ')}</span>
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Curriculum Example Words */}
                        <div className="pt-3 border-t border-gray-800/80 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {shownExamples.map((ex, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => speak(ex.korean, 0.95)}
                              className="text-left px-3 py-2 rounded-xl bg-pitch/80 border border-gray-800/80 hover:border-accent/60 flex items-center gap-2 transition-colors min-w-0"
                            >
                              <Volume2 className="w-3.5 h-3.5 text-accent shrink-0" />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-baseline gap-1.5">
                                  <span className="text-sm font-bold text-text font-ko truncate">
                                    {ex.korean}
                                  </span>
                                  <span className="text-[11px] text-gray-500 tabular-nums shrink-0">
                                    Ch {ex.chapter}
                                  </span>
                                </div>
                                <p className="text-xs text-gray-400 truncate">
                                  {ex.english}
                                </p>
                              </div>
                            </button>
                          ))}
                        </div>

                        {h.examples.length > 4 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedHanja((prev) => ({
                                ...prev,
                                [h.hanja]: !prev[h.hanja],
                              }))
                            }
                            className="text-xs font-semibold text-accent hover:underline flex items-center gap-1 self-start"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="w-3.5 h-3.5" />
                                <span>Show fewer words</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown className="w-3.5 h-3.5" />
                                <span>Show all {h.examples.length} words</span>
                              </>
                            )}
                          </button>
                        )}
                      </article>
                    );
                  })}
                </div>

                {hanjaVisibleCount < filteredHanja.length && (
                  <div className="flex justify-center pt-2">
                    <button
                      onClick={() => setHanjaVisibleCount((c) => c + HANJA_PAGE_SIZE)}
                      className="min-h-[44px] px-6 rounded-xl bg-card border border-gray-800 hover:border-accent text-sm font-semibold text-accent"
                    >
                      Load {Math.min(HANJA_PAGE_SIZE, filteredHanja.length - hanjaVisibleCount)} more Hanja roots
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* ==================== TAB 2: HANGUL & PHONOLOGY ==================== */}
        {tab === 'hangul' && (
          <section className="space-y-6">
            {/* Section Filter */}
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all', label: 'All Sections' },
                { id: 'consonants', label: '19 Consonants (자음)' },
                { id: 'vowels', label: '21 Vowels (모음)' },
                { id: 'batchim', label: 'Batchim & Double Final (받침)' },
                { id: 'rules', label: 'Sound Change Rules (음운 변동)' },
              ].map((sec) => (
                <button
                  key={sec.id}
                  onClick={() => setHangulSection(sec.id)}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
                    hangulSection === sec.id
                      ? 'bg-accent text-pitch border-accent'
                      : 'bg-card border-gray-800 text-gray-300 hover:border-accent/60'
                  }`}
                >
                  {sec.label}
                </button>
              ))}
            </div>

            {/* 1. Consonants */}
            {(hangulSection === 'all' || hangulSection === 'consonants') && (
              <div className="space-y-3">
                <div>
                  <h2 className="text-lg font-bold text-text">
                    19 Consonants (자음)
                  </h2>
                  <p className="text-xs text-gray-400">
                    10 basic, 4 aspirated, and 5 tense double consonants · Tap any letter to hear its Korean name
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {HANGUL_CONSONANTS.map((c) => {
                    const letterName = c.name.split(' ')[0];
                    return (
                      <button
                        key={c.korean}
                        type="button"
                        onClick={() => speak(letterName, 0.9)}
                        className="text-left bg-card border border-gray-800 hover:border-accent/60 rounded-xl p-3.5 flex items-start gap-3 transition-colors"
                      >
                        <div className="w-12 h-12 rounded-xl bg-pitch border border-gray-800 flex items-center justify-center shrink-0">
                          <span className="text-2xl font-bold text-accent font-ko">
                            {c.korean}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-text">
                              {c.romanized}
                            </span>
                            <span className="text-[11px] text-gray-400">
                              {c.group} · {c.name}
                            </span>
                          </div>
                          <p className="text-xs text-gray-300 leading-snug">
                            {c.english}
                          </p>
                          <p className="text-[11px] text-gray-400">
                            Start: {c.initial} · End (받침): {c.final}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 2. Vowels */}
            {(hangulSection === 'all' || hangulSection === 'vowels') && (
              <div className="space-y-3">
                <div>
                  <h2 className="text-lg font-bold text-text">
                    21 Vowels (모음)
                  </h2>
                  <p className="text-xs text-gray-400">
                    10 basic vowels and 11 compound vowels/diphthongs · Tap any vowel to hear pronunciation
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {HANGUL_VOWELS.map((v) => {
                    const soundSyllable = v.name.split(' ')[0];
                    return (
                      <button
                        key={v.korean}
                        type="button"
                        onClick={() => speak(soundSyllable, 0.9)}
                        className="text-left bg-card border border-gray-800 hover:border-accent/60 rounded-xl p-3.5 flex items-start gap-3 transition-colors"
                      >
                        <div className="w-12 h-12 rounded-xl bg-pitch border border-gray-800 flex items-center justify-center shrink-0">
                          <span className="text-2xl font-bold text-accent font-ko">
                            {v.korean}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-text">
                              {v.romanized}
                            </span>
                            <span className="text-[11px] text-gray-400">
                              {v.group} · {v.name}
                            </span>
                          </div>
                          <p className="text-xs text-gray-300 leading-snug">
                            {v.english}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 3. Batchim & Double Batchim */}
            {(hangulSection === 'all' || hangulSection === 'batchim') && (
              <div className="space-y-5">
                <div className="space-y-3">
                  <div>
                    <h2 className="text-lg font-bold text-text">
                      7 Final Consonant Sounds (받침 7대표음)
                    </h2>
                    <p className="text-xs text-gray-400">
                      Every single consonant at the end of a syllable reduces to one of these 7 sounds before silence or another consonant
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {BATCHIM_SEVEN_SOUNDS.map((b) => (
                      <div
                        key={b.sound}
                        className="bg-card border border-gray-800 rounded-xl p-4 space-y-1.5"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-base font-bold text-accent font-ko">
                            {b.sound}
                          </span>
                          <span className="text-xs font-semibold text-gray-300 font-ko">
                            {b.letters}
                          </span>
                        </div>
                        <p className="text-xs text-gray-300">{b.note}</p>
                        <p className="text-xs text-gray-400 font-ko">{b.example}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <h2 className="text-lg font-bold text-text">
                      11 Double Batchim (겹받침)
                    </h2>
                    <p className="text-xs text-gray-400">
                      Two-consonant clusters at the bottom of a syllable — key for TOPIK II listening & spelling
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {DOUBLE_BATCHIM_RULES.map((db) => {
                      const firstSampleWord = db.example.split(' ')[0];
                      return (
                        <button
                          key={db.cluster}
                          type="button"
                          onClick={() => speak(firstSampleWord, 0.9)}
                          className="text-left bg-card border border-gray-800 hover:border-accent/60 rounded-xl p-3.5 flex items-start gap-3 transition-colors"
                        >
                          <div className="w-11 h-11 rounded-xl bg-pitch border border-gray-800 flex items-center justify-center shrink-0">
                            <span className="text-xl font-bold text-amber-300 font-ko">
                              {db.cluster}
                            </span>
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-text">
                                Pronounce: {db.pronounced}
                              </span>
                              <Volume2 className="w-3.5 h-3.5 text-accent shrink-0" />
                            </div>
                            <p className="text-xs text-accent font-ko">{db.example}</p>
                            <p className="text-[11px] text-gray-400 leading-snug">{db.note}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* 4. TOPIK II Sound Change Rules */}
            {(hangulSection === 'all' || hangulSection === 'rules') && (
              <div className="space-y-3">
                <div>
                  <h2 className="text-lg font-bold text-text">
                    Sound Change Rules (음운 변동)
                  </h2>
                  <p className="text-xs text-gray-400">
                    Why Korean spelling differs from spoken pronunciation in TOPIK I & II Listening & Reading
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {PHONOLOGY_RULES.map((r) => {
                    const firstPhrase = r.examples.split('→')[0].trim();
                    return (
                      <article
                        key={r.name}
                        className="bg-card border border-gray-800 rounded-2xl p-4 sm:p-5 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm sm:text-base font-bold text-accent">
                            {r.name}
                          </h3>
                          <button
                            type="button"
                            onClick={() => speak(firstPhrase, 0.9)}
                            className="p-2 rounded-lg bg-pitch border border-gray-800 hover:border-accent text-accent shrink-0"
                            title={`Hear ${firstPhrase}`}
                          >
                            <Volume2 className="w-4 h-4" />
                          </button>
                        </div>
                        <p className="text-xs sm:text-sm text-gray-200 leading-relaxed">
                          {r.rule}
                        </p>
                        <p className="text-xs text-gray-400 font-ko pt-1 border-t border-gray-800/80">
                          {r.examples}
                        </p>
                      </article>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}

        {/* ==================== TAB 3: TOPIK II WORD ENDINGS & GRAMMAR ==================== */}
        {tab === 'endings' && (
          <section className="space-y-4">
            {/* Search & Level Filter */}
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search pattern (-(으)며, 탓에), rule, meaning, or example..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full min-h-[44px] pl-10 pr-4 bg-card border border-gray-800 rounded-xl text-sm text-text placeholder-gray-500 focus:outline-none focus:border-accent"
                />
              </div>

              <div className="flex flex-wrap items-center p-1 bg-card border border-gray-800 rounded-xl w-fit">
                {TOPIK_LEVEL_FILTERS.map((lvl) => (
                  <button
                    key={lvl}
                    onClick={() => setGrammarLevel(lvl)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      grammarLevel === lvl
                        ? 'bg-gray-800 text-accent'
                        : 'text-gray-400 hover:text-text'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            {/* Category Filter */}
            <div className="flex flex-wrap gap-1.5">
              {TOPIK_GRAMMAR_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setGrammarCategory(cat)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
                    grammarCategory === cat
                      ? 'bg-accent text-pitch border-accent'
                      : 'bg-card border-gray-800 text-gray-300 hover:border-accent/60'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="text-xs text-gray-400 tabular-nums">
              {filteredGrammar.length} of {TOPIK_GRAMMAR_ENTRIES.length} TOPIK I & II patterns · Tap any example sentence to hear Korean audio
            </div>

            {filteredGrammar.length === 0 ? (
              <div className="bg-card border border-gray-800 rounded-2xl p-8 text-center text-gray-400 text-sm">
                No grammar patterns match your current filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                {filteredGrammar.map((item, idx) => (
                  <article
                    key={`${item.pattern}-${idx}`}
                    className="bg-card border border-gray-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3.5"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-lg sm:text-xl font-bold text-accent font-ko">
                          {item.pattern}
                        </h3>
                        <span className="text-xs text-gray-400 font-medium">
                          {item.category} · {item.level}
                        </span>
                      </div>

                      <p className="text-xs text-emerald-300/90 font-medium">
                        Stem rule: <span className="text-gray-300 font-normal">{item.attach}</span>
                      </p>

                      <p className="text-sm text-text leading-relaxed">
                        {item.meaning}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => speak(item.exampleKo, 0.95)}
                      className="text-left p-3 rounded-xl bg-pitch border border-gray-800 hover:border-accent/60 flex items-start gap-2.5 transition-colors"
                    >
                      <Volume2 className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-sm font-medium text-text font-ko break-keep">
                          {item.exampleKo}
                        </p>
                        <p className="text-xs text-gray-400">
                          {item.exampleEn}
                        </p>
                      </div>
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
