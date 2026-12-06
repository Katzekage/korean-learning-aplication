const POS_MAP = {
  동: { label: 'Verb', kr: '동사', color: 'text-emerald-300', border: 'border-emerald-500/40' },
  형: { label: 'Adjective', kr: '형용사', color: 'text-amber-300', border: 'border-amber-500/40' },
  adjective: { label: 'Adjective', kr: '형용사', color: 'text-amber-300', border: 'border-amber-500/40' },
  보: { label: 'Auxiliary Verb', kr: '보조동사', color: 'text-emerald-300', border: 'border-emerald-500/40' },
  명: { label: 'Noun', kr: '명사', color: 'text-sky-300', border: 'border-sky-500/40' },
  noun: { label: 'Noun', kr: '명사', color: 'text-sky-300', border: 'border-sky-500/40' },
  의: { label: 'Bound Noun', kr: '의존명사', color: 'text-sky-300', border: 'border-sky-500/40' },
  고: { label: 'Proper Noun', kr: '고유명사', color: 'text-sky-300', border: 'border-sky-500/40' },
  Name: { label: 'Name', kr: '이름', color: 'text-sky-300', border: 'border-sky-500/40' },
  대: { label: 'Pronoun', kr: '대명사', color: 'text-cyan-300', border: 'border-cyan-500/40' },
  부: { label: 'Adverb', kr: '부사', color: 'text-violet-300', border: 'border-violet-500/40' },
  관: { label: 'Determiner', kr: '관형사', color: 'text-cyan-300', border: 'border-cyan-500/40' },
  수: { label: 'Numeral', kr: '수사', color: 'text-amber-300', border: 'border-amber-500/40' },
  감: { label: 'Interjection', kr: '감탄사', color: 'text-pink-300', border: 'border-pink-500/40' },
  불: { label: 'Irregular / Particle', kr: '불규칙', color: 'text-gray-300', border: 'border-gray-600' },
  expression: { label: 'Expression', kr: '표현', color: 'text-accent', border: 'border-accent/40' },
};

const ROLE_META = {
  stem: {
    roleLabel: 'Word Stem (Stammwort)',
    shortLabel: 'Stem',
    inlineClass: 'text-emerald-300 underline decoration-emerald-400/70 decoration-2 underline-offset-8',
    chipClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  },
  verb_stem: {
    roleLabel: 'Word Stem (Stammwort)',
    shortLabel: 'Stem',
    inlineClass: 'text-emerald-300 underline decoration-emerald-400/70 decoration-2 underline-offset-8',
    chipClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  },
  root: {
    roleLabel: 'Root Meaning (Stamm)',
    shortLabel: 'Root',
    inlineClass: 'text-sky-200 underline decoration-sky-400/60 decoration-2 underline-offset-8',
    chipClass: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
  },
  verb_ending: {
    roleLabel: 'Verb / Adj Ending (-다)',
    shortLabel: 'Ending',
    inlineClass: 'text-amber-300 bg-amber-500/20 px-1.5 py-0.5 rounded-lg mx-0.5',
    chipClass: 'bg-amber-500/20 text-amber-300 border-amber-500/50',
  },
  tense_ending: {
    roleLabel: 'Tense Ending',
    shortLabel: 'Ending',
    inlineClass: 'text-amber-300 bg-amber-500/20 px-1.5 py-0.5 rounded-lg mx-0.5',
    chipClass: 'bg-amber-500/20 text-amber-300 border-amber-500/50',
  },
  subject_particle: {
    roleLabel: 'Subject Particle',
    shortLabel: 'Particle',
    inlineClass: 'text-cyan-300 bg-cyan-500/15 px-1.5 py-0.5 rounded-lg mx-0.5',
    chipClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
  },
  object_particle: {
    roleLabel: 'Object Particle',
    shortLabel: 'Particle',
    inlineClass: 'text-cyan-300 bg-cyan-500/15 px-1.5 py-0.5 rounded-lg mx-0.5',
    chipClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
  },
  topic_particle: {
    roleLabel: 'Topic Particle',
    shortLabel: 'Particle',
    inlineClass: 'text-cyan-300 bg-cyan-500/15 px-1.5 py-0.5 rounded-lg mx-0.5',
    chipClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
  },
  location_particle: {
    roleLabel: 'Location Particle',
    shortLabel: 'Particle',
    inlineClass: 'text-violet-300 bg-violet-500/15 px-1.5 py-0.5 rounded-lg mx-0.5',
    chipClass: 'bg-violet-500/15 text-violet-300 border-violet-500/40',
  },
  hanja: {
    roleLabel: 'Hanja Root',
    shortLabel: 'Hanja',
    inlineClass: 'text-yellow-300',
    chipClass: 'bg-yellow-500/15 text-yellow-300 border-yellow-500/40',
  },
  word: {
    roleLabel: 'Base Word (Stammwort)',
    shortLabel: 'Word',
    inlineClass: 'text-text',
    chipClass: 'bg-gray-800/80 text-gray-200 border-gray-700',
  },
};

export function getPosInfo(pos) {
  return POS_MAP[pos] || { label: 'Vocabulary', kr: '단어', color: 'text-gray-300', border: 'border-gray-700' };
}

export function cleanDefinition(text) {
  if (!text || typeof text !== 'string') return '';
  return text.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

export function getWordMorphology(card) {
  const korean = (card?.korean || '').trim();
  const pos = card?.pos || '';
  const isVerbOrAdj = ['동', '형', '보', 'adjective'].includes(pos);

  const rawBreakdown = Array.isArray(card?.breakdown)
    ? card.breakdown.filter((b) => b && typeof b.chunk === 'string' && b.chunk.trim() !== '')
    : [];

  let parts = [];

  // Prefer explicit meaningful multi-part breakdown when it matches the word
  const joinedRaw = rawBreakdown.map((b) => b.chunk).join('');
  if (rawBreakdown.length >= 2 && joinedRaw === korean) {
    parts = rawBreakdown.map((b) => ({
      chunk: b.chunk,
      type: b.type || 'word',
    }));
  } else if (isVerbOrAdj && korean.endsWith('다') && korean.length >= 2) {
    parts = [
      { chunk: korean.slice(0, -1), type: 'stem' },
      { chunk: '다', type: 'verb_ending' },
    ];
  } else if (rawBreakdown.length > 0 && joinedRaw === korean) {
    parts = rawBreakdown.map((b) => ({
      chunk: b.chunk,
      type: b.type || 'word',
    }));
  } else if (korean) {
    parts = [{ chunk: korean, type: 'word' }];
  }

  // Enrich compound -하다 verbs/adjectives (e.g. 공부 + 하 + 다)
  if (
    isVerbOrAdj &&
    parts.length === 2 &&
    parts[0].type === 'stem' &&
    parts[1].chunk === '다' &&
    parts[0].chunk.endsWith('하') &&
    parts[0].chunk.length >= 2
  ) {
    const nounRoot = parts[0].chunk.slice(0, -1);
    parts = [
      { chunk: nounRoot, type: 'root' },
      { chunk: '하', type: 'stem' },
      { chunk: '다', type: 'verb_ending' },
    ];
  }

  return parts.map((p) => {
    const meta = ROLE_META[p.type] || ROLE_META.word;
    return {
      ...p,
      ...meta,
    };
  });
}
