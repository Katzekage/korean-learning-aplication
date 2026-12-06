import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  List,
  BookOpen,
  Volume2,
  Square,
  Check,
  X,
} from 'lucide-react';
import {
  speak,
  stopSpeaking,
  loadWordStates,
  getWordState,
  isWordKnownState,
  recordWordExposure,
  setWordKnownDirect,
} from '../../utils';
import { cleanDefinition, getPosInfo } from '../../utils/morphology';

const TEXT_SIZES = {
  sm: { ko: 'text-base sm:text-lg leading-[1.9]', en: 'text-sm sm:text-base leading-relaxed' },
  md: { ko: 'text-lg sm:text-xl leading-[2.0]', en: 'text-base sm:text-lg leading-relaxed' },
  lg: { ko: 'text-xl sm:text-2xl leading-[2.1]', en: 'text-lg sm:text-xl leading-relaxed' },
};

const SPEEDS = [
  { value: 0.8, label: '0.8x' },
  { value: 0.95, label: '1.0x' },
  { value: 1.15, label: '1.2x' },
];

// Module-level cache so opening/switching stories is instantaneous after first fetch
let cachedReadings = null;
let cachedReadingsPromise = null;

function fetchReadingsOnce() {
  if (cachedReadings) return Promise.resolve(cachedReadings);
  if (!cachedReadingsPromise) {
    cachedReadingsPromise = fetch('/data/chapter_readings.json')
      .then((res) => {
        if (!res.ok) throw new Error('Could not load chapter stories.');
        return res.json();
      })
      .then((data) => {
        const list = Array.isArray(data?.readings) ? data.readings : [];
        cachedReadings = list;
        return list;
      })
      .catch((err) => {
        cachedReadingsPromise = null;
        throw err;
      });
  }
  return cachedReadingsPromise;
}

function splitSentences(text) {
  if (!text) return [];
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const NOUN_PARTICLE_REGEX =
  /^(님|님께|님께서|님은|님이|님을|님의|님과|님도|님만|께서|께|이|가|은|는|을|를|의|에|에서|에게|한테|로|으로|와|과|랑|이랑|도|만|부터|까지|처럼|같이|보다|마다|이나|나|이야|야|이요|요|에요|예요|이에요|입니다|이었다|였다|이었어요|였어요|이라|라|라고|이라고|들|들이|들을|들의|들에게|들은|들도|씩|쯤|뿐|마저|조차)*$/;

const VERB_ENDING_REGEX =
  /^(다|고|지|지만|았지만|었지만|였지만|게|서|어서|아서|여서|면|으면|니까|으니까|니|으니|어요|아요|여요|예요|에요|았어요|었어요|였어요|았습니다|었습니다|였습니다|습니다|ㅂ니다|는다|ㄴ다|는|은|ㄴ|을|ㄹ|던|기|기에|기로|기만|려면|려고|러|며|면서|으면서|자|네|네요|군|군요|죠|요|거나|도록|도|만|야|이야|나|나요|까요|을까|을까요|ㄹ까|ㄹ까요|잖아|잖아요|는데|은데|ㄴ데|세|세요|셔|셨|셨어요|셨다|셔서|시|시고|신|실|라|라고|다고|자고|냐고|다가|어도|아도|여도|어야|아야|여야|는지|은지|ㄴ지|해|해요|했|했다|했어요|해서|하여|할|한|함|합|합니다|돼|돼요|됐|됐다|됐어요|될|된|되는|와|와요|왔|왔다|왔어요|와서|올|온|오는|봐|봐요|봤|봤다|봤어요|봐서|볼|본|보는|줘|줘요|줬|줬다|줬어요|줘서|줄|준|주는)*$/;

function isVerbOrAdjCard(card) {
  if (!card) return false;
  if (['동', '형', '보', 'adjective'].includes(card.pos)) return true;
  return (card.korean || '').trim().endsWith('다') && (card.korean || '').trim().length >= 2;
}

function addOpenSyllableContractions(base, stems) {
  if (!base) return;
  const lastChar = base.charCodeAt(base.length - 1);
  if (lastChar < 0xac00 || lastChar > 0xd7a3) return;
  const offset = lastChar - 0xac00;
  const jong = offset % 28;
  if (jong !== 0) return; // only open syllables fuse

  const prefix = base.slice(0, -1);
  const jung = Math.floor(offset / 28) % 21;

  // Fused -ㄴ, -ㄹ, -ㅆ (past) batchim on open vowel stems (e.g. 태어나 -> 태어난/태어났, 자 -> 잔/잤)
  stems.add(`${prefix}${String.fromCharCode(lastChar + 4)}`); // ㄴ
  stems.add(`${prefix}${String.fromCharCode(lastChar + 8)}`); // ㄹ
  stems.add(`${prefix}${String.fromCharCode(lastChar + 20)}`); // ㅆ

  // ㅣ (jung === 20) -> ㅕ / ㅕㅆ contraction (e.g. 가지 -> 가져/가졌, 드리 -> 드려/드렸, 가르치 -> 가르쳐/가르쳤)
  if (jung === 20) {
    const yeoChar = lastChar - 20 * 28 + 6 * 28; // jung 6 = ㅕ
    stems.add(`${prefix}${String.fromCharCode(yeoChar)}`);
    stems.add(`${prefix}${String.fromCharCode(yeoChar + 20)}`);
    // Honorific -시- -> -셔-/-셨-
    if (base.endsWith('시')) {
      stems.add(`${prefix}셔`);
      stems.add(`${prefix}셨`);
    }
  }
}

function buildCardMatcher(card, chapterNum = 1) {
  const ko = (card?.korean || '').trim();
  const isPredicate = isVerbOrAdjCard(card);
  const exactForms = new Set([ko]);
  const stems = new Set();

  if (ko === '나') {
    exactForms.add('내');
    exactForms.add('내가');
    exactForms.add('내게');
  } else if (ko === '우리') {
    exactForms.add('우리들');
  }

  if (isPredicate && ko.endsWith('다') && ko.length >= 2) {
    const base = ko.slice(0, -1);
    stems.add(base);
    addOpenSyllableContractions(base, stems);

    if (ko === '하다') {
      // Exclude bare "한" from 하다 so standalone "한" (one / a single) is never hijacked
      ['해', '해요', '했다', '했어요', '해서', '하고', '하면', '하지만', '해야', '할', '하는', '합니다', '하지', '하여'].forEach((f) =>
        exactForms.add(f)
      );
      stems.add('했');
      stems.add('합');
      stems.add('해');
    } else if (ko.endsWith('하다') && ko.length >= 3) {
      const prefix = ko.slice(0, -2);
      stems.add(`${prefix}하`);
      stems.add(`${prefix}해`);
      stems.add(`${prefix}했`);
      stems.add(`${prefix}할`);
      stems.add(`${prefix}한`);
      stems.add(`${prefix}합`);
    }

    if (base === '되' || base.endsWith('되')) {
      const p = base.slice(0, -1);
      stems.add(`${p}돼`);
      stems.add(`${p}됐`);
      stems.add(`${p}될`);
      stems.add(`${p}된`);
    }
    if (base === '가' || base.endsWith('가')) {
      const p = base.slice(0, -1);
      ['가요', '갔다', '갔어요', '가서', '가고', '가면', '가는', '갈', '간', '가게'].forEach((f) => exactForms.add(`${p}${f}`));
      stems.add(`${p}갔`);
      stems.add(`${p}갈`);
      stems.add(`${p}간`);
    }
    if (base === '오' || base.endsWith('오')) {
      const p = base.slice(0, -1);
      ['와', '와요', '왔', '왔다', '왔어요', '와서', '올', '온', '오는'].forEach((f) => exactForms.add(`${p}${f}`));
      stems.add(`${p}와`);
      stems.add(`${p}왔`);
      stems.add(`${p}올`);
      stems.add(`${p}온`);
    }
    if (base === '보' || base.endsWith('보')) {
      const p = base.slice(0, -1);
      ['봐', '봐요', '봤', '봤다', '봤어요', '봐서', '보았', '보았다', '보았어요', '볼', '본', '보는'].forEach((f) =>
        exactForms.add(`${p}${f}`)
      );
      stems.add(`${p}봐`);
      stems.add(`${p}봤`);
      stems.add(`${p}보았`);
      stems.add(`${p}볼`);
      stems.add(`${p}본`);
    }
    if (base === '주' || base.endsWith('주')) {
      const p = base.slice(0, -1);
      ['줘', '줘요', '줬', '줬다', '줬어요', '줘서', '주었', '주었다', '주었어요', '줄', '준', '주는'].forEach((f) =>
        exactForms.add(`${p}${f}`)
      );
      stems.add(`${p}줘`);
      stems.add(`${p}줬`);
      stems.add(`${p}주었`);
      stems.add(`${p}줄`);
      stems.add(`${p}준`);
    }
    if (base === '이') {
      ['예요', '이에요', '입니다', '였다', '였어요', '이었다', '이었어요', '인', '이라'].forEach((f) => exactForms.add(f));
    }
    if (base.endsWith('르') && base.length >= 2) {
      const head = base.slice(0, -1);
      stems.add(`${head}라`);
      stems.add(`${head}러`);
      stems.add(`${head}랐`);
      stems.add(`${head}렀`);
      // ㄹ-doubling irregular stems (빠르다 -> 빨라/빨랐)
      const prevChar = head.charCodeAt(head.length - 1);
      if (prevChar >= 0xac00 && prevChar <= 0xd7a3 && (prevChar - 0xac00) % 28 === 0) {
        const doubled = head.slice(0, -1) + String.fromCharCode(prevChar + 8);
        stems.add(`${doubled}라`);
        stems.add(`${doubled}러`);
        stems.add(`${doubled}랐`);
        stems.add(`${doubled}렀`);
      }
    }
    if (base.endsWith('프') && base.length >= 2) {
      const head = base.slice(0, -1);
      stems.add(`${head}파`);
      stems.add(`${head}팠`);
      stems.add(`${head}픈`);
    }
    if (base.endsWith('쁘') && base.length >= 2) {
      const head = base.slice(0, -1);
      stems.add(`${head}빠`);
      stems.add(`${head}빴`);
      stems.add(`${head}쁜`);
    }
    if (base.endsWith('걷')) {
      const p = base.slice(0, -1);
      stems.add(`${p}걸어`);
      stems.add(`${p}걸었`);
    }
    if (base.endsWith('듣')) {
      const p = base.slice(0, -1);
      stems.add(`${p}들어`);
      stems.add(`${p}들었`);
    }
    if (base.endsWith('울')) {
      const p = base.slice(0, -1);
      stems.add(`${p}우`);
      stems.add(`${p}울어`);
      stems.add(`${p}울었`);
      stems.add(`${p}운`);
    }
    if (base.endsWith('살')) {
      const p = base.slice(0, -1);
      stems.add(`${p}사`);
      stems.add(`${p}살아`);
      stems.add(`${p}살았`);
      stems.add(`${p}산`);
    }
    if (base.endsWith('알')) {
      const p = base.slice(0, -1);
      stems.add(`${p}아`);
      stems.add(`${p}알아`);
      stems.add(`${p}알았`);
      stems.add(`${p}안`);
    }
    if (base.endsWith('만들')) {
      const p = base.slice(0, -2);
      stems.add(`${p}만들어`);
      stems.add(`${p}만들었`);
      stems.add(`${p}만든`);
    }
    if (base.endsWith('쓰')) {
      const p = base.slice(0, -1);
      stems.add(`${p}써`);
      stems.add(`${p}썼`);
      stems.add(`${p}쓴`);
    }
    if (base.endsWith('크')) {
      const p = base.slice(0, -1);
      stems.add(`${p}커`);
      stems.add(`${p}컸`);
      stems.add(`${p}큰`);
    }
    // General ㅂ irregular (e.g. 고맙다 -> 고마워, 가깝다 -> 가까워/가까운, 돕다 -> 도와/도우시/도우셨)
    const lastCode = base.charCodeAt(base.length - 1);
    if (lastCode >= 0xac00 && lastCode <= 0xd7a3 && (lastCode - 0xac00) % 28 === 17) {
      const openStem = base.slice(0, -1) + String.fromCharCode(lastCode - 17);
      stems.add(`${openStem}워`);
      stems.add(`${openStem}웠`);
      stems.add(`${openStem}운`);
      stems.add(`${openStem}와`);
      stems.add(`${openStem}우`);
      stems.add(`${openStem}우시`);
      stems.add(`${openStem}우셔`);
      stems.add(`${openStem}우셨`);
    }
  }

  return {
    card,
    ko,
    chapterNum,
    isPredicate,
    exactForms,
    stems: Array.from(stems).filter(Boolean).sort((a, b) => b.length - a.length),
  };
}

function findMatchedCardForToken(rawToken, matchers) {
  const clean = rawToken.replace(/[.,!?;:"'()[\]{}~…·“”‘’]/g, '').trim();
  if (!clean) return null;

  // Pass 1: Strict exact dictionary word match (prevents "한" matching "하다", etc.)
  for (const m of matchers) {
    if (clean === m.ko) {
      return m.card;
    }
  }

  // Pass 2: Exact conjugated form match
  for (const m of matchers) {
    if (m.exactForms.has(clean)) {
      return m.card;
    }
  }

  // Pass 3: Valid stem + grammatical suffix/particle match (longest base word first)
  for (const m of matchers) {
    if (!m.isPredicate) {
      if (clean.length > m.ko.length && clean.startsWith(m.ko)) {
        const tail = clean.slice(m.ko.length);
        if (NOUN_PARTICLE_REGEX.test(tail)) {
          return m.card;
        }
      }
    } else {
      for (const stem of m.stems) {
        if (clean === stem) {
          // Only match bare 1-char stem when it's not colliding with short particles/words
          if (stem.length >= 2) return m.card;
          continue;
        }
        if (clean.startsWith(stem)) {
          const tail = clean.slice(stem.length);
          if (VERB_ENDING_REGEX.test(tail)) {
            return m.card;
          }
        }
      }
    }
  }

  return null;
}

function getWordBadgeInfo(state) {
  if (!state || (state.xp || 0) === 0) {
    return {
      label: 'New',
      chipClass: 'border-gray-800 bg-gray-900/90 text-gray-200 hover:border-accent/60',
      underlineClass: 'border-b-2 border-accent/60 text-text hover:bg-accent/15',
    };
  }
  if (state.lot === 'ascendant') {
    return {
      label: 'Ascendant',
      chipClass: 'border-red-500/40 bg-red-950/30 relic-ascendant-text hover:border-red-400',
      underlineClass: 'border-b-2 border-red-400/70 relic-ascendant-text hover:bg-red-500/15',
    };
  }
  if (isWordKnownState(state)) {
    return {
      label: `Known · ${state.intervalDays || 1}d`,
      chipClass: 'border-emerald-500/35 bg-emerald-950/25 text-emerald-300 hover:border-emerald-400',
      underlineClass: 'border-b-2 border-emerald-400/60 text-emerald-300 hover:bg-emerald-500/15',
    };
  }
  if ((state.streak || 0) > 0) {
    return {
      label: `Pot ${state.streak}/5`,
      chipClass: 'border-amber-500/40 bg-amber-950/25 text-amber-300 hover:border-amber-400',
      underlineClass: 'border-b-2 border-amber-400/70 text-amber-300 hover:bg-amber-500/15',
    };
  }
  return {
    label: 'Seen',
    chipClass: 'border-sky-500/35 bg-sky-950/25 text-sky-300 hover:border-sky-400',
    underlineClass: 'border-b-2 border-sky-400/60 text-sky-300 hover:bg-sky-500/15',
  };
}

export default function ChapterTexts({ chapter, chapters = [], onBack }) {
  const [readings, setReadings] = useState(() => cachedReadings || []);
  const [loading, setLoading] = useState(() => !cachedReadings);
  const [errorMsg, setErrorMsg] = useState('');
  const [activeChapterNum, setActiveChapterNum] = useState(chapter?.chapter || 1);

  const [viewMode, setViewMode] = useState('lines'); // 'lines' | 'passage'
  const [showEnglish, setShowEnglish] = useState(true);
  const [textSize, setTextSize] = useState('md');
  const [speechRate, setSpeechRate] = useState(0.95);
  const [activeLineIdx, setActiveLineIdx] = useState(null);
  const [playingAll, setPlayingAll] = useState(false);

  const [wordStates, setWordStates] = useState(() => loadWordStates());
  const [selectedWord, setSelectedWord] = useState(null);

  useEffect(() => {
    setActiveChapterNum(chapter?.chapter || 1);
    setActiveLineIdx(null);
    setSelectedWord(null);
    stopSpeaking();
    setPlayingAll(false);
  }, [chapter?.chapter]);

  useEffect(() => {
    const syncStates = () => setWordStates(loadWordStates());
    window.addEventListener('vocab-progress-updated', syncStates);
    return () => window.removeEventListener('vocab-progress-updated', syncStates);
  }, []);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  useEffect(() => {
    if (cachedReadings) {
      setReadings(cachedReadings);
      setLoading(false);
      return undefined;
    }
    let mounted = true;
    fetchReadingsOnce()
      .then((list) => {
        if (!mounted) return;
        setReadings(list);
        setLoading(false);
      })
      .catch((err) => {
        if (!mounted) return;
        setErrorMsg(err?.message || 'Could not load chapter stories.');
        setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const currentChapterObj = useMemo(() => {
    const found = chapters.find((c) => c.chapter === activeChapterNum);
    if (found) return found;
    if (chapter && chapter.chapter === activeChapterNum) return chapter;
    return chapters[0] || chapter || null;
  }, [chapters, activeChapterNum, chapter]);

  const currentReading = useMemo(() => {
    return readings.find((r) => r.chapter === activeChapterNum) || null;
  }, [readings, activeChapterNum]);

  const currentText = useMemo(() => {
    return currentReading?.texts?.[0] || null;
  }, [currentReading]);

  const totalChapters = readings.length || chapters.length || 185;
  const chapterCards = useMemo(() => currentChapterObj?.cards || [], [currentChapterObj]);

  const sentenceLines = useMemo(() => {
    if (!currentText) return [];
    if (Array.isArray(currentText.lines) && currentText.lines.length > 0) {
      return currentText.lines;
    }
    const koList =
      Array.isArray(currentText.phrases) && currentText.phrases.length > 0
        ? currentText.phrases
        : splitSentences(currentText.korean);
    const enList = splitSentences(currentText.english);
    return koList.map((ko, idx) => ({
      ko,
      en: enList[idx] || '',
    }));
  }, [currentText]);

  // Build cumulative matchers from Chapters 1..activeChapterNum (prioritizing current chapter, then longest word)
  const cumulativeMatchers = useMemo(() => {
    const entries = [];
    const unlockedChapters = (chapters || [])
      .filter((ch) => (ch?.chapter || 0) <= activeChapterNum)
      .sort((a, b) => (b.chapter || 0) - (a.chapter || 0));

    if (unlockedChapters.length > 0) {
      for (const ch of unlockedChapters) {
        const chNum = ch.chapter || activeChapterNum;
        for (const card of ch.cards || []) {
          if (card?.korean) {
            entries.push(buildCardMatcher({ ...card, _chapterNum: chNum }, chNum));
          }
        }
      }
    } else {
      for (const card of chapterCards) {
        if (card?.korean) {
          entries.push(buildCardMatcher({ ...card, _chapterNum: activeChapterNum }, activeChapterNum));
        }
      }
    }

    return entries.sort((a, b) => {
      if (b.ko.length !== a.ko.length) return b.ko.length - a.ko.length;
      const aIsCurrent = a.chapterNum === activeChapterNum ? 1 : 0;
      const bIsCurrent = b.chapterNum === activeChapterNum ? 1 : 0;
      if (bIsCurrent !== aIsCurrent) return bIsCurrent - aIsCurrent;
      return b.chapterNum - a.chapterNum;
    });
  }, [chapters, activeChapterNum, chapterCards]);

  // Pre-tokenize and pre-match every sentence once per chapter (zero runtime matching lag on clicks!)
  const { tokenizedLines, storyVocabularyCards } = useMemo(() => {
    const byId = new Map();
    const usedSet = new Set(currentText?.usedWords || []);

    for (const card of chapterCards) {
      if (usedSet.has(card.korean) && !byId.has(card.id)) {
        byId.set(card.id, { ...card, _chapterNum: activeChapterNum });
      }
    }

    const parsedLines = sentenceLines.map((line) => {
      const segments = (line.ko || '').split(/(\s+)/);
      const tokens = segments.map((seg) => {
        if (!seg || /^\s+$/.test(seg)) {
          return { text: seg, matched: null };
        }
        const matched = findMatchedCardForToken(seg, cumulativeMatchers);
        if (matched && !byId.has(matched.id)) {
          byId.set(matched.id, matched);
        }
        return { text: seg, matched };
      });
      return { ...line, tokens };
    });

    const sortedVocab = Array.from(byId.values()).sort((a, b) => {
      const aCur = a._chapterNum === activeChapterNum ? 0 : 1;
      const bCur = b._chapterNum === activeChapterNum ? 0 : 1;
      if (aCur !== bCur) return aCur - bCur;
      return (a._chapterNum || 0) - (b._chapterNum || 0);
    });

    return {
      tokenizedLines: parsedLines,
      storyVocabularyCards: sortedVocab,
    };
  }, [currentText, chapterCards, sentenceLines, cumulativeMatchers, activeChapterNum]);

  const handleInspectWord = useCallback((card) => {
    if (!card) return;
    setSelectedWord(card);
    if (card.id) {
      const res = recordWordExposure(card.id);
      if (res.delta === 0) {
        // No storage event emitted; UI state already accurate
      }
    }
    if (card.korean) {
      speak(card.korean, speechRate);
    }
  }, [speechRate]);

  const handleToggleSelectedKnown = useCallback(() => {
    if (!selectedWord?.id) return;
    const st = getWordState(selectedWord.id, wordStates);
    const shouldBeKnown = !isWordKnownState(st);
    setWordKnownDirect(selectedWord.id, shouldBeKnown);
  }, [selectedWord, wordStates]);

  const handlePlayLine = useCallback((text, lineIdx = null) => {
    if (!text) return;
    setPlayingAll(false);
    setActiveLineIdx(lineIdx);
    speak(text, speechRate);
  }, [speechRate]);

  const handleSpeakFull = () => {
    const fullKorean = currentText?.korean || sentenceLines.map((l) => l.ko).join(' ');
    if (!fullKorean) return;
    if (playingAll) {
      stopSpeaking();
      setPlayingAll(false);
      return;
    }
    setActiveLineIdx(null);
    setPlayingAll(true);
    speak(fullKorean, speechRate);
  };

  const handleBack = () => {
    stopSpeaking();
    onBack();
  };

  const handlePrevious = () => {
    stopSpeaking();
    setPlayingAll(false);
    setActiveLineIdx(null);
    setSelectedWord(null);
    if (activeChapterNum > 1) {
      setActiveChapterNum((n) => Math.max(1, n - 1));
    }
  };

  const handleNext = () => {
    stopSpeaking();
    setPlayingAll(false);
    setActiveLineIdx(null);
    setSelectedWord(null);
    if (activeChapterNum < totalChapters) {
      setActiveChapterNum((n) => Math.min(totalChapters, n + 1));
    }
  };

  const renderTokenizedLine = (tokens) => {
    return tokens.map((item, idx) => {
      if (!item.matched) {
        return <React.Fragment key={idx}>{item.text}</React.Fragment>;
      }
      const matched = item.matched;
      const st = wordStates[matched.id];
      const badge = getWordBadgeInfo(st);
      const isSelected = selectedWord?.id === matched.id;
      return (
        <span
          key={idx}
          tabIndex={0}
          onClick={(e) => {
            e.stopPropagation();
            handleInspectWord(matched);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              handleInspectWord(matched);
            }
          }}
          className={`inline font-ko px-0.5 rounded transition-colors cursor-pointer ${badge.underlineClass} ${
            isSelected ? 'bg-accent/25 ring-1 ring-accent/60' : ''
          }`}
          title={`${matched.korean}: ${cleanDefinition(matched.english) || matched.english}`}
        >
          {item.text}
        </span>
      );
    });
  };

  const sizeStyles = TEXT_SIZES[textSize] || TEXT_SIZES.md;
  const chapterTitle = currentChapterObj?.title || currentReading?.title || `Chapter ${activeChapterNum}`;

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-pitch text-text p-6 gap-4">
        <div className="w-8 h-8 rounded-full border-2 border-accent border-t-transparent animate-spin" />
        <p className="text-sm text-gray-400">Loading chapter reading...</p>
      </div>
    );
  }

  if (errorMsg || !currentText) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-pitch text-text p-6 gap-4 text-center">
        <p className="text-base font-semibold text-red-400 max-w-md">
          {errorMsg || 'Reading content is not available for this chapter.'}
        </p>
        <button
          onClick={handleBack}
          className="px-5 py-2.5 bg-accent text-pitch font-bold rounded-xl"
        >
          Back to Chapters
        </button>
      </div>
    );
  }

  const selectedState = selectedWord?.id ? getWordState(selectedWord.id, wordStates) : null;
  const selectedIsKnown = isWordKnownState(selectedState);
  const selectedBadge = getWordBadgeInfo(selectedState);
  const selectedPos = getPosInfo(selectedWord?.pos);

  return (
    <div className="min-h-screen bg-pitch text-text flex flex-col">
      {/* Sticky Top Bar */}
      <header className="sticky top-0 z-30 bg-pitch border-b border-gray-800/90">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 py-1.5 flex items-center justify-between gap-2">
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
                Ch {activeChapterNum} · {chapterTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => setShowEnglish((v) => !v)}
              className={`min-h-[40px] px-2.5 sm:px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                showEnglish
                  ? 'bg-card border-accent/40 text-accent'
                  : 'bg-gray-900 border-gray-800 text-gray-400 hover:text-text'
              }`}
              title={showEnglish ? 'Hide English translation' : 'Show English translation'}
            >
              {showEnglish ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{showEnglish ? 'EN On' : 'EN Off'}</span>
            </button>

            <button
              onClick={handleSpeakFull}
              className={`min-h-[40px] px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                playingAll
                  ? 'bg-red-500/20 border border-red-400 text-red-300'
                  : 'bg-accent text-pitch hover:bg-opacity-90'
              }`}
            >
              {playingAll ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4" />
                  <span>Listen</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Reader Canvas */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-5">
        {/* Story Heading & Reader Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-gray-800/80">
          <div>
            <div className="text-xs text-gray-400 tabular-nums mb-1 flex flex-wrap items-center gap-1.5">
              <span>Chapter {activeChapterNum}</span>
              <span aria-hidden="true">·</span>
              <span>{sentenceLines.length} sentences</span>
              <span aria-hidden="true">·</span>
              <span className="text-accent font-semibold">
                {storyVocabularyCards.length} learned words matched
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-text">
              {currentText?.titleKo ? (
                <>
                  <span className="font-ko text-accent mr-2">{currentText.titleKo}</span>
                  <span className="text-base sm:text-lg text-gray-300 font-semibold">· {currentText.title}</span>
                </>
              ) : (
                currentText?.title || chapterTitle
              )}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center p-1 bg-card border border-gray-800 rounded-xl">
              <button
                onClick={() => setViewMode('lines')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  viewMode === 'lines' ? 'bg-accent text-pitch' : 'text-gray-400 hover:text-text'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>Lines</span>
              </button>
              <button
                onClick={() => setViewMode('passage')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  viewMode === 'passage' ? 'bg-accent text-pitch' : 'text-gray-400 hover:text-text'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Passage</span>
              </button>
            </div>

            <div className="flex items-center p-1 bg-card border border-gray-800 rounded-xl" role="group" aria-label="Text size">
              {[
                { id: 'sm', label: 'A-' },
                { id: 'md', label: 'A' },
                { id: 'lg', label: 'A+' },
              ].map((s) => (
                <button
                  key={s.id}
                  onClick={() => setTextSize(s.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    textSize === s.id ? 'bg-gray-800 text-accent' : 'text-gray-400 hover:text-text'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="flex items-center p-1 bg-card border border-gray-800 rounded-xl" role="group" aria-label="Audio speed">
              {SPEEDS.map((sp) => (
                <button
                  key={sp.value}
                  onClick={() => setSpeechRate(sp.value)}
                  className={`px-2 py-1.5 rounded-lg text-xs font-bold tabular-nums transition-colors ${
                    speechRate === sp.value ? 'bg-gray-800 text-accent' : 'text-gray-400 hover:text-text'
                  }`}
                >
                  {sp.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Selected Word Quick Inspector */}
        {selectedWord && (
          <div className="p-4 rounded-xl bg-gray-950 border border-accent/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xl font-bold font-ko text-accent">{selectedWord.korean}</span>
                <span className={`text-xs font-semibold ${selectedPos.color}`}>
                  {selectedPos.label}
                </span>
                {selectedWord._chapterNum && (
                  <span className="text-[11px] px-2 py-0.5 rounded-md border border-gray-800 bg-gray-900/70 text-gray-400 font-medium tabular-nums">
                    Ch {selectedWord._chapterNum}
                  </span>
                )}
                <span className="text-[11px] px-2 py-0.5 rounded-md border border-gray-800 bg-gray-900 text-gray-300 font-medium">
                  {selectedBadge.label}
                </span>
              </div>
              <p className="text-sm text-text font-medium">
                {cleanDefinition(selectedWord.english) || selectedWord.english}
                {selectedWord.romanization && (
                  <span className="text-xs text-gray-400 ml-2">({selectedWord.romanization})</span>
                )}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => speak(selectedWord.korean, speechRate)}
                className="min-h-[36px] px-3 rounded-lg bg-card border border-gray-800 hover:border-accent text-xs font-semibold text-text inline-flex items-center gap-1.5"
              >
                <Volume2 className="w-3.5 h-3.5 text-accent" />
                <span>Audio</span>
              </button>
              <button
                type="button"
                onClick={handleToggleSelectedKnown}
                className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  selectedIsKnown
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                    : 'bg-accent text-pitch border-accent hover:bg-opacity-90'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                <span>{selectedIsKnown ? 'Known' : 'Mark Known'}</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedWord(null)}
                className="p-2 rounded-lg text-gray-400 hover:text-text"
                aria-label="Close word card"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* View 1: Line-by-Line Bilingual Reader */}
        {viewMode === 'lines' ? (
          <div className="bg-card border border-gray-800 rounded-2xl divide-y divide-gray-800/80 overflow-hidden">
            {tokenizedLines.map((line, idx) => {
              const isActive = activeLineIdx === idx;
              return (
                <div
                  key={idx}
                  onClick={() => handlePlayLine(line.ko, idx)}
                  className={`w-full text-left px-4 sm:px-6 py-4 sm:py-5 flex items-start gap-3 sm:gap-4 transition-colors cursor-pointer ${
                    isActive ? 'bg-accent/10' : 'hover:bg-gray-900/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePlayLine(line.ko, idx);
                    }}
                    className={`mt-1 w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border transition-colors ${
                      isActive
                        ? 'bg-accent text-pitch border-accent'
                        : 'bg-gray-950 text-accent border-gray-800 hover:border-accent'
                    }`}
                    aria-label={`Play sentence ${idx + 1}`}
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className={`${sizeStyles.ko} font-medium text-text break-keep`}>
                      {renderTokenizedLine(line.tokens)}
                    </p>
                    {showEnglish && line.en && (
                      <p className={`${sizeStyles.en} text-gray-400`}>
                        {line.en}
                      </p>
                    )}
                  </div>

                  <span className="text-xs text-gray-600 tabular-nums pt-1.5 shrink-0">
                    {idx + 1}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          /* View 2: Full Passage Reader */
          <div
            className={`grid gap-6 ${
              showEnglish ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1 max-w-3xl'
            }`}
          >
            <section className="bg-card border border-gray-800 rounded-2xl p-5 sm:p-7">
              <div className="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-gray-800/80">
                <span className="text-xs font-semibold text-gray-400">
                  Korean Story · Tap highlighted words
                </span>
              </div>
              <p className={`${sizeStyles.ko} text-text break-keep space-x-1`}>
                {tokenizedLines.map((line, idx) => (
                  <span key={idx} className="inline">
                    {renderTokenizedLine(line.tokens)}{' '}
                  </span>
                ))}
              </p>
            </section>

            {showEnglish && (
              <section className="bg-card border border-gray-800 rounded-2xl p-5 sm:p-7">
                <div className="mb-4 pb-3 border-b border-gray-800/80">
                  <span className="text-xs font-semibold text-gray-400">
                    English Translation
                  </span>
                </div>
                <p className={`${sizeStyles.en} text-gray-300`}>
                  {sentenceLines.map((l) => l.en).join(' ')}
                </p>
              </section>
            )}
          </div>
        )}

        {/* Chapter Words Featured in Story */}
        {storyVocabularyCards.length > 0 && (
          <section className="pt-1 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-gray-400">
                {activeChapterNum === 1
                  ? 'Chapter 1 Words Used Here (tap to inspect & hear)'
                  : `Vocabulary Used Here · Chapters 1–${activeChapterNum} (tap to inspect & hear)`}
              </h3>
            </div>
            <div className="flex flex-wrap gap-2">
              {storyVocabularyCards.map((card) => {
                const badge = getWordBadgeInfo(wordStates[card.id]);
                const isSelected = selectedWord?.id === card.id;
                const isEarlier = card._chapterNum && card._chapterNum !== activeChapterNum;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => handleInspectWord(card)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors flex items-center gap-2 ${
                      isSelected ? 'border-accent bg-accent/15 text-accent' : badge.chipClass
                    }`}
                  >
                    <span className="font-ko font-bold text-sm">{card.korean}</span>
                    {isEarlier && (
                      <span className="text-[10px] opacity-60 tabular-nums">
                        Ch{card._chapterNum}
                      </span>
                    )}
                    <span className="text-[11px] opacity-80 truncate max-w-[140px]">
                      {cleanDefinition(card.english) || card.english}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </main>

      {/* Story Navigation */}
      <footer className="border-t border-gray-800/90 bg-pitch">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
          <button
            onClick={handlePrevious}
            disabled={activeChapterNum <= 1}
            className="min-h-[44px] px-4 rounded-xl bg-card border border-gray-800 text-sm font-semibold text-text hover:border-accent disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1.5"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Prev Chapter</span>
          </button>

          <span className="text-xs text-gray-400 tabular-nums">
            Ch {activeChapterNum} / {totalChapters}
          </span>

          <button
            onClick={handleNext}
            disabled={activeChapterNum >= totalChapters}
            className="min-h-[44px] px-4 rounded-xl bg-accent text-pitch text-sm font-bold hover:bg-opacity-90 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1.5"
          >
            <span>Next Chapter</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </footer>
    </div>
  );
}
