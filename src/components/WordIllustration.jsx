import React, { useMemo } from 'react';

const THEME_PATTERNS = [
  { id: 'fire', regex: /\b(fire|flame|burn|hot|heat|warm|light|candle|campfire)\b|불|뜨겁|따뜻/, palette: ['#f97316', '#facc15', '#7c2d12'], caption: 'Heat & Flame' },
  { id: 'water', regex: /\b(water|ocean|sea|river|lake|rain|drink|swim|wave|ice|snow)\b|물|바다|강|비|마시/, palette: ['#38bdf8', '#0284c7', '#0c4a6e'], caption: 'Water & Flow' },
  { id: 'sun', regex: /\b(sun|morning|day|noon|sky|bright|shine|dawn|weather)\b|해|아침|낮|하늘|날씨/, palette: ['#fbbf24', '#f59e0b', '#78350f'], caption: 'Daylight' },
  { id: 'night', regex: /\b(moon|night|evening|star|sleep|dream|dark|bed)\b|달|밤|저녁|별|꿈|자다/, palette: ['#818cf8', '#4f46e5', '#1e1b4b'], caption: 'Night & Rest' },
  { id: 'book', regex: /\b(book|read|study|school|learn|student|teacher|class|write|pen|paper|exam|library|language|word)\b|책|학교|공부|읽|쓰다|글|학생/, palette: ['#34d399', '#059669', '#064e3b'], caption: 'Study & Reading' },
  { id: 'food', regex: /\b(food|eat|meal|rice|coffee|tea|cafe|bread|fruit|apple|cook|kitchen|dinner|lunch|breakfast|delicious|hungry)\b|밥|음식|먹|커피|차|카페|맛있/, palette: ['#fb923c', '#ea580c', '#431407'], caption: 'Food & Drink' },
  { id: 'home', regex: /\b(house|home|room|building|door|window|wall|city|town|village|place|office|hospital|store|shop)\b|집|방|건물|문|창|도시|곳|회사/, palette: ['#2dd4bf', '#0d9488', '#134e4a'], caption: 'Space & Place' },
  { id: 'nature', regex: /\b(tree|forest|flower|mountain|hill|wind|earth|ground|park|garden|animal|bird|dog|cat)\b|나무|꽃|산|바람|땅|공원|동물/, palette: ['#4ade80', '#16a34a', '#14532d'], caption: 'Nature' },
  { id: 'person', regex: /\b(person|people|human|friend|family|mother|mom|father|dad|child|kid|man|woman|brother|sister|name)\b|사람|친구|가족|엄마|아빠|아이|남자|여자/, palette: ['#60a5fa', '#2563eb', '#1e3a8a'], caption: 'People' },
  { id: 'heart', regex: /\b(love|like|heart|happy|joy|feel|emotion|smile|laugh|sad|cry|hope|peace)\b|사랑|좋아|마음|행복|기쁘|웃|슬프/, palette: ['#f472b6', '#db2777', '#500724'], caption: 'Feeling & Heart' },
  { id: 'speak', regex: /\b(speak|talk|say|tell|ask|answer|voice|sound|listen|hear|call|sing|music|story)\b|말|이야기|묻|답|소리|듣|노래/, palette: ['#a78bfa', '#7c3aed', '#2e1065'], caption: 'Speech & Sound' },
  { id: 'see', regex: /\b(see|look|watch|eye|view|show|find|appear|picture|photo|movie)\b|보다|눈|사진|영화/, palette: ['#22d3ee', '#0891b2', '#164e63'], caption: 'Sight & Vision' },
  { id: 'move', regex: /\b(go|come|walk|run|move|travel|way|road|street|car|bus|train|drive|arrive|leave|enter|exit|up|down)\b|가다|오다|걷|뛰|길|차|버스/, palette: ['#00ff99', '#10b981', '#064e3b'], caption: 'Motion & Direction' },
  { id: 'time', regex: /\b(time|clock|hour|minute|second|today|tomorrow|yesterday|week|month|year|now|soon|always|early|late|age)\b|시간|오늘|내일|어제|년|월|일|시/, palette: ['#facc15', '#ca8a04', '#422006'], caption: 'Time' },
  { id: 'money', regex: /\b(money|work|job|buy|sell|pay|price|rich|bank|market)\b|돈|일|사다|팔다|가격/, palette: ['#fbbf24', '#10b981', '#064e3b'], caption: 'Work & Value' },
  { id: 'thought', regex: /\b(think|know|understand|idea|mind|memory|reason|believe|decide|plan)\b|생각|알다|이해|결정/, palette: ['#c084fc', '#9333ea', '#3b0764'], caption: 'Thought & Mind' },
  { id: 'negate', regex: /\b(not|absent|never|without|no|lack|zero|empty)\b|없다|않다|아니다/, palette: ['#f87171', '#dc2626', '#450a0a'], caption: 'Negation / Absence' },
];

function detectTheme(card) {
  const haystack = `${card?.english || ''} ${card?.korean || ''}`.toLowerCase();
  for (const theme of THEME_PATTERNS) {
    if (theme.regex.test(haystack)) {
      return theme;
    }
  }
  const pos = card?.pos || '';
  if (['동', '보'].includes(pos)) {
    return { id: 'action', palette: ['#00ff99', '#059669', '#064e3b'], caption: 'Action Concept' };
  }
  if (['형', 'adjective'].includes(pos)) {
    return { id: 'state', palette: ['#fbbf24', '#d97706', '#451a03'], caption: 'Descriptive State' };
  }
  return { id: 'object', palette: ['#38bdf8', '#6366f1', '#1e1b4b'], caption: 'Core Concept' };
}

function renderSceneArtwork(themeId, [c1, c2]) {
  switch (themeId) {
    case 'fire':
      return (
        <>
          <circle cx="80" cy="70" r="34" fill={c1} opacity="0.16" />
          <path d="M80 26 C92 46 106 58 102 78 C99 92 90 98 80 98 C70 98 61 92 58 78 C55 62 66 49 71 42 C72 52 77 54 78 48 C79 38 78 31 80 26 Z" fill={c1} />
          <path d="M80 54 C87 65 92 73 89 84 C87 91 84 95 80 95 C76 95 72 91 71 84 C69 75 75 65 80 54 Z" fill={c2} />
          <rect x="52" y="100" width="56" height="6" rx="3" fill="#9a3412" />
        </>
      );
    case 'water':
      return (
        <>
          <path d="M80 24 C80 24 104 54 104 71 C104 85 93 96 80 96 C67 96 56 85 56 71 C56 54 80 24 80 24 Z" fill={c1} opacity="0.9" />
          <path d="M67 70 C67 78 72 84 78 86" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.7" />
          <path d="M26 102 Q44 95 62 102 T98 102 T134 102" stroke={c2} strokeWidth="3" fill="none" strokeLinecap="round" />
        </>
      );
    case 'sun':
      return (
        <>
          <circle cx="80" cy="56" r="22" fill={c1} />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <line
              key={deg}
              x1="80"
              y1="24"
              x2="80"
              y2="16"
              stroke={c2}
              strokeWidth="3"
              strokeLinecap="round"
              transform={`rotate(${deg} 80 56)`}
            />
          ))}
          <path d="M20 98 L56 74 L84 92 L112 70 L140 98 Z" fill="#1e293b" />
        </>
      );
    case 'night':
      return (
        <>
          <path d="M90 32 A26 26 0 1 0 112 72 A21 21 0 1 1 90 32 Z" fill={c1} />
          <circle cx="46" cy="40" r="2.5" fill="#e0e7ff" />
          <circle cx="118" cy="36" r="2" fill="#e0e7ff" />
          <circle cx="56" cy="72" r="1.8" fill="#c7d2fe" />
          <path d="M22 102 Q80 86 138 102" stroke={c2} strokeWidth="2.5" fill="none" opacity="0.6" />
        </>
      );
    case 'book':
      return (
        <>
          <path d="M32 36 Q56 30 80 42 L80 96 Q56 86 32 92 Z" fill="#1e293b" stroke={c1} strokeWidth="2.5" />
          <path d="M128 36 Q104 30 80 42 L80 96 Q104 86 128 92 Z" fill="#0f172a" stroke={c1} strokeWidth="2.5" />
          <line x1="44" y1="52" x2="68" y2="54" stroke={c2} strokeWidth="2.5" strokeLinecap="round" />
          <line x1="44" y1="64" x2="68" y2="66" stroke="#64748b" strokeWidth="2" strokeLinecap="round" />
          <line x1="92" y1="54" x2="116" y2="52" stroke={c2} strokeWidth="2.5" strokeLinecap="round" />
          <line x1="92" y1="66" x2="116" y2="64" stroke="#64748b" strokeWidth="2" strokeLinecap="round" />
          <polygon points="98,37 108,36 108,60 103,55 98,60" fill={c1} />
        </>
      );
    case 'food':
      return (
        <>
          <path d="M44 64 L116 64 C114 86 99 98 80 98 C61 98 46 86 44 64 Z" fill={c1} />
          <rect x="64" y="98" width="32" height="6" rx="3" fill={c2} />
          <path d="M62 52 Q58 42 64 34" stroke="#fde68a" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          <path d="M80 50 Q76 40 82 30" stroke="#fde68a" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          <path d="M98 52 Q94 42 100 34" stroke="#fde68a" strokeWidth="2.5" strokeLinecap="round" fill="none" />
        </>
      );
    case 'home':
      return (
        <>
          <path d="M28 58 Q80 26 132 58 L122 64 Q80 38 38 64 Z" fill={c1} />
          <rect x="46" y="60" width="68" height="40" rx="2" fill="#1e293b" stroke={c2} strokeWidth="2" />
          <rect x="70" y="72" width="20" height="28" rx="2" fill={c1} opacity="0.85" />
          <rect x="53" y="70" width="11" height="11" rx="1.5" fill="#fde68a" opacity="0.8" />
          <rect x="96" y="70" width="11" height="11" rx="1.5" fill="#fde68a" opacity="0.8" />
        </>
      );
    case 'nature':
      return (
        <>
          <path d="M22 98 L62 44 L94 98 Z" fill={c2} opacity="0.7" />
          <path d="M62 98 L100 36 L138 98 Z" fill={c1} opacity="0.85" />
          <circle cx="48" cy="40" r="10" fill="#fde047" opacity="0.85" />
        </>
      );
    case 'person':
      return (
        <>
          <circle cx="64" cy="46" r="12" fill={c1} />
          <path d="M42 94 C42 74 52 64 64 64 C76 64 86 74 86 94 Z" fill={c1} />
          <circle cx="100" cy="52" r="10" fill={c2} opacity="0.9" />
          <path d="M84 94 C84 78 91 69 100 69 C110 69 118 78 118 94 Z" fill={c2} opacity="0.9" />
        </>
      );
    case 'heart':
      return (
        <>
          <circle cx="80" cy="64" r="36" fill={c1} opacity="0.14" />
          <path d="M80 94 C80 94 44 72 44 50 C44 38 54 30 65 30 C72 30 78 35 80 41 C82 35 88 30 95 30 C106 30 116 38 116 50 C116 72 80 94 80 94 Z" fill={c1} />
        </>
      );
    case 'speak':
      return (
        <>
          <rect x="34" y="34" width="60" height="38" rx="12" fill={c1} />
          <polygon points="48,72 42,84 62,72" fill={c1} />
          <rect x="72" y="56" width="54" height="32" rx="10" fill={c2} opacity="0.9" />
          <line x1="48" y1="49" x2="78" y2="49" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
          <line x1="48" y1="58" x2="68" y2="58" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
        </>
      );
    case 'see':
      return (
        <>
          <path d="M26 62 Q80 24 134 62 Q80 100 26 62 Z" fill="none" stroke={c1} strokeWidth="3.5" />
          <circle cx="80" cy="62" r="16" fill={c2} />
          <circle cx="80" cy="62" r="7" fill="#050505" />
          <circle cx="85" cy="57" r="3" fill="#ffffff" />
        </>
      );
    case 'move':
      return (
        <>
          <path d="M30 84 Q76 80 106 46" stroke={c1} strokeWidth="4" strokeLinecap="round" fill="none" />
          <polygon points="118,36 96,42 110,56" fill={c1} />
          <circle cx="34" cy="84" r="6" fill={c2} />
          <line x1="26" y1="98" x2="134" y2="98" stroke="#334155" strokeWidth="2" strokeDasharray="6 6" />
        </>
      );
    case 'time':
      return (
        <>
          <circle cx="80" cy="62" r="32" fill="#0f172a" stroke={c1} strokeWidth="3.5" />
          <line x1="80" y1="62" x2="80" y2="42" stroke={c1} strokeWidth="3.5" strokeLinecap="round" />
          <line x1="80" y1="62" x2="96" y2="68" stroke={c2} strokeWidth="3" strokeLinecap="round" />
          <circle cx="80" cy="62" r="3.5" fill="#ffffff" />
        </>
      );
    case 'money':
      return (
        <>
          <circle cx="68" cy="66" r="22" fill={c2} stroke={c1} strokeWidth="3" />
          <circle cx="94" cy="56" r="22" fill="#0f172a" stroke={c1} strokeWidth="3" />
          <text x="94" y="63" textAnchor="middle" fill={c1} fontSize="22" fontWeight="bold">₩</text>
        </>
      );
    case 'thought':
      return (
        <>
          <circle cx="80" cy="52" r="22" fill={c1} opacity="0.25" stroke={c1} strokeWidth="3" />
          <rect x="70" y="76" width="20" height="8" rx="3" fill={c2} />
          <rect x="73" y="88" width="14" height="5" rx="2.5" fill={c2} />
          <path d="M72 52 L80 42 L88 52 L80 62 Z" fill={c1} />
        </>
      );
    case 'negate':
      return (
        <>
          <circle cx="80" cy="62" r="28" fill="none" stroke={c1} strokeWidth="4" />
          <line x1="60" y1="82" x2="100" y2="42" stroke={c1} strokeWidth="4" strokeLinecap="round" />
        </>
      );
    case 'action':
      return (
        <>
          <circle cx="64" cy="64" r="20" fill="none" stroke={c1} strokeWidth="3" strokeDasharray="8 5" />
          <path d="M64 64 L112 48" stroke={c1} strokeWidth="3.5" strokeLinecap="round" />
          <polygon points="122,45 104,42 109,57" fill={c1} />
          <circle cx="64" cy="64" r="7" fill={c2} />
        </>
      );
    case 'state':
      return (
        <>
          <polygon points="80,26 90,48 114,51 96,67 101,91 80,79 59,91 64,67 46,51 70,48" fill={c1} opacity="0.88" />
        </>
      );
    default:
      return (
        <>
          <polygon points="80,28 112,46 112,82 80,100 48,82 48,46" fill={c2} opacity="0.3" stroke={c1} strokeWidth="2.5" />
          <polygon points="80,28 112,46 80,64 48,46" fill={c1} opacity="0.55" />
          <line x1="80" y1="64" x2="80" y2="100" stroke={c1} strokeWidth="2.5" />
        </>
      );
  }
}

export default function WordIllustration({ card, size = 'md' }) {
  const theme = useMemo(() => detectTheme(card), [card]);
  const [c1, , bg] = theme.palette;

  const containerSize =
    size === 'sm'
      ? 'w-14 h-14 rounded-xl'
      : 'w-full sm:w-44 h-36 sm:h-40 rounded-2xl';

  return (
    <div
      className={`${containerSize} relative overflow-hidden border border-gray-800 flex flex-col items-center justify-center shrink-0 select-none`}
      style={{
        background: `radial-gradient(circle at 50% 35%, ${c1}26 0%, ${bg}55 48%, #090b0f 100%)`,
      }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 160 120"
        className={size === 'sm' ? 'w-12 h-10' : 'w-36 h-28'}
      >
        {renderSceneArtwork(theme.id, theme.palette)}
      </svg>
      {size !== 'sm' && (
        <span className="text-[11px] font-medium text-gray-400 tracking-wide pb-1.5">
          {theme.caption}
        </span>
      )}
    </div>
  );
}
