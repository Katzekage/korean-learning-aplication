import { signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import {
  calculateClassProgress,
  calculateXPLevel,
  computeChapterProgressSummary,
  DEFAULT_TOTAL_CURRICULUM_ITEMS,
  FOUNDATION_XP_TIERS,
  getCurriculumChaptersRef,
  getCurrentWeekKey,
  getEffectiveStreak,
  getLocalDateKey,
  getLotSummary,
  getTotalCurrentXP,
  getYesterdayLocalDateKey,
  isFoundationId,
  loadActivityData,
  loadVocabXP,
  loadWordStates,
  MAX_WORD_XP,
  normalizeWordState,
  saveActivityData,
  saveWordStates,
  TOTAL_XP_MAX as UTILS_TOTAL_XP_MAX,
  XP_TIERS,
} from '../utils';

export const DISPLAY_NAME_MAX = 40;
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const USERNAME_REGEX = /^[a-z0-9_]{3,20}$/;
export const NAME_CHANGE_COOLDOWN_DAYS = 30;
export const NAME_CHANGE_COOLDOWN_MS = NAME_CHANGE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
export const STARTER_COOLDOWN_DATE = new Date('2020-01-01T00:00:00.000Z');
export const PHOTO_URL_MAX = 500;
export const TOTAL_XP_MAX = UTILS_TOTAL_XP_MAX; // 2876000
export const MASTERED_WORDS_MAX = 5752;
export const CHAPTERS_MAX = 200;
export const CURRENT_CHAPTER_MAX = 40;
export const DAILY_STREAK_MAX = 36500;
export const VALID_CEFR_LEVELS = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
export const CEFR_RANK_ORDER = {
  A0: 0,
  A1: 1,
  A2: 2,
  B1: 3,
  B2: 4,
  C1: 5,
  C2: 6,
};

export function compareLeaderboardEntries(a, b) {
  const classA = CEFR_RANK_ORDER[a?.cefrLevel] ?? 0;
  const classB = CEFR_RANK_ORDER[b?.cefrLevel] ?? 0;
  if (classB !== classA) return classB - classA;

  const levelA = a?.xpLevel ?? calculateXPLevel(a?.totalXP || 0).level;
  const levelB = b?.xpLevel ?? calculateXPLevel(b?.totalXP || 0).level;
  if (levelB !== levelA) return levelB - levelA;

  if ((b?.totalXP || 0) !== (a?.totalXP || 0)) {
    return (b?.totalXP || 0) - (a?.totalXP || 0);
  }
  if ((b?.masteredWords || 0) !== (a?.masteredWords || 0)) {
    return (b?.masteredWords || 0) - (a?.masteredWords || 0);
  }
  return (b?.effectiveStreak || 0) - (a?.effectiveStreak || 0);
}

export function compareClassLeaderboardEntries(a, b) {
  const classA = CEFR_RANK_ORDER[a?.cefrLevel] ?? 0;
  const classB = CEFR_RANK_ORDER[b?.cefrLevel] ?? 0;
  if (classB !== classA) return classB - classA;

  if ((b?.masteredWords || 0) !== (a?.masteredWords || 0)) {
    return (b?.masteredWords || 0) - (a?.masteredWords || 0);
  }
  if ((b?.totalXP || 0) !== (a?.totalXP || 0)) {
    return (b?.totalXP || 0) - (a?.totalXP || 0);
  }
  return (b?.effectiveStreak || 0) - (a?.effectiveStreak || 0);
}

export function compareXPLeaderboardEntries(a, b) {
  const levelA = a?.xpLevel ?? calculateXPLevel(a?.totalXP || 0).level;
  const levelB = b?.xpLevel ?? calculateXPLevel(b?.totalXP || 0).level;
  if (levelB !== levelA) return levelB - levelA;

  if ((b?.totalXP || 0) !== (a?.totalXP || 0)) {
    return (b?.totalXP || 0) - (a?.totalXP || 0);
  }
  if ((b?.masteredWords || 0) !== (a?.masteredWords || 0)) {
    return (b?.masteredWords || 0) - (a?.masteredWords || 0);
  }
  return (b?.effectiveStreak || 0) - (a?.effectiveStreak || 0);
}

export const PRESENCE_ONLINE_TTL_MS = 3 * 60 * 1000;
export const PRESENCE_HEARTBEAT_MS = 90 * 1000;

export function isUserOnline(entry, now = Date.now()) {
  if (!entry || entry.isOnline !== true) return false;
  const lastSeenMs = getTimestampMs(entry.lastSeenAt || entry.updatedAt);
  if (!lastSeenMs) return false;
  return now - lastSeenMs <= PRESENCE_ONLINE_TTL_MS;
}

export function formatLastSeen(entry, now = Date.now()) {
  if (isUserOnline(entry, now)) return 'Online';
  const lastSeenMs = getTimestampMs(entry?.lastSeenAt || entry?.updatedAt);
  if (!lastSeenMs) return 'Offline';
  const diffMins = Math.floor(Math.max(0, now - lastSeenMs) / 60000);
  if (diffMins < 1) return 'Offline · just now';
  if (diffMins < 60) return `Last seen ${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `Last seen ${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `Last seen ${diffDays}d ago`;
  return 'Offline';
}

export function compareFriendEntries(a, b, now = Date.now()) {
  const onlineA = isUserOnline(a, now) ? 1 : 0;
  const onlineB = isUserOnline(b, now) ? 1 : 0;
  if (onlineB !== onlineA) return onlineB - onlineA;
  return compareLeaderboardEntries(a, b);
}

export const AVATAR_PRESETS = [
  { id: 'preset:tiger', label: 'Tiger', bg: '#f59e0b', glyph: '🐯' },
  { id: 'preset:hibiscus', label: 'Mugunghwa', bg: '#ec4899', glyph: '🌺' },
  { id: 'preset:hanok', label: 'Hanok', bg: '#10b981', glyph: '🏯' },
  { id: 'preset:bolt', label: 'Speed', bg: '#00ff99', glyph: '⚡' },
  { id: 'preset:moon', label: 'Moon', bg: '#6366f1', glyph: '🌙' },
  { id: 'preset:scroll', label: 'Scholar', bg: '#3b82f6', glyph: '📜' },
];

export function sanitizeDisplayName(name, fallback = 'Korean Learner') {
  const cleaned = typeof name === 'string' ? name.trim().slice(0, DISPLAY_NAME_MAX) : '';
  if (cleaned.length >= 1) return cleaned;
  const fb = typeof fallback === 'string' ? fallback.trim().slice(0, DISPLAY_NAME_MAX) : '';
  return fb.length >= 1 ? fb : 'Korean Learner';
}

export function normalizeUsernameInput(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function isValidUsernameFormat(name) {
  return typeof name === 'string' && USERNAME_REGEX.test(name);
}

export function buildCandidateUsername(seed, uid, suffixIndex = 0) {
  const baseRaw = typeof seed === 'string' ? seed.toLowerCase().replace(/[^a-z0-9_]/g, '_') : 'learner';
  const collapsed = baseRaw.replace(/_+/g, '_').replace(/^_+|_+$/g, '') || 'learner';
  const uidTail = (uid || 'user').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4) || '1001';
  const suffix = suffixIndex === 0 ? '' : `_${uidTail.slice(0, 3)}${suffixIndex > 1 ? suffixIndex : ''}`;
  const maxBaseLen = Math.max(3, USERNAME_MAX - suffix.length);
  let base = collapsed.slice(0, maxBaseLen).replace(/_+$/g, '');
  if (base.length < 3) {
    base = `${base || 'user'}_${uidTail}`.slice(0, USERNAME_MAX);
  }
  const combined = `${base}${suffix}`.slice(0, USERNAME_MAX);
  return USERNAME_REGEX.test(combined) ? combined : `user_${uidTail}_${suffixIndex}`.slice(0, USERNAME_MAX);
}

export function getTimestampMs(val) {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (val instanceof Date) return val.getTime();
  if (typeof val?.toMillis === 'function') return val.toMillis();
  if (typeof val?.seconds === 'number') return val.seconds * 1000;
  return 0;
}

export function getCooldownStatus(updatedAtVal, now = Date.now()) {
  const ms = getTimestampMs(updatedAtVal);
  // Treat unset or pre-user-edit starter epoch (2020-01-01) as immediately editable
  if (!ms || ms <= Date.UTC(2020, 0, 2)) {
    return { canChange: true, remainingMs: 0, nextChangeAt: null };
  }
  const unlockAt = ms + NAME_CHANGE_COOLDOWN_MS;
  if (now >= unlockAt) {
    return { canChange: true, remainingMs: 0, nextChangeAt: null };
  }
  return {
    canChange: false,
    remainingMs: unlockAt - now,
    nextChangeAt: new Date(unlockAt),
  };
}

export function formatCooldownRemaining(remainingMs) {
  if (!remainingMs || remainingMs <= 0) return 'Ready';
  const totalMinutes = Math.ceil(remainingMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function formatAccountAge(createdAtVal, now = Date.now()) {
  const ms = getTimestampMs(createdAtVal);
  if (!ms || ms <= 0) return null;

  const diffMs = Math.max(0, now - ms);
  const totalHours = Math.floor(diffMs / 3600000);
  const totalDays = Math.floor(totalHours / 24);

  let durationLabel;
  if (totalDays >= 365) {
    const years = Math.floor(totalDays / 365);
    const months = Math.floor((totalDays % 365) / 30);
    durationLabel = months > 0 ? `${years}y ${months}mo` : `${years}y`;
  } else if (totalDays >= 30) {
    const months = Math.floor(totalDays / 30);
    const days = totalDays % 30;
    durationLabel = days > 0 ? `${months}mo ${days}d` : `${months}mo`;
  } else if (totalDays >= 1) {
    durationLabel = totalDays === 1 ? '1 day' : `${totalDays} days`;
  } else if (totalHours >= 1) {
    durationLabel = totalHours === 1 ? '1 hour' : `${totalHours} hours`;
  } else {
    durationLabel = 'Today';
  }

  const dateLabel = new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return { durationLabel, dateLabel, createdAtMs: ms };
}

export function isValidPhotoUrlValue(url) {
  if (typeof url !== 'string' || url.length > PHOTO_URL_MAX) return false;
  if (url === '') return true;
  if (/^https:\/\/.+/i.test(url)) return true;
  if (/^preset:[a-z0-9_-]+$/.test(url)) return true;
  return false;
}

export function sanitizePhotoUrl(url, fallback = 'preset:tiger') {
  const trimmed = typeof url === 'string' ? url.trim() : '';
  if (trimmed === '') return '';
  if (trimmed.length <= PHOTO_URL_MAX && isValidPhotoUrlValue(trimmed)) {
    return trimmed;
  }
  return isValidPhotoUrlValue(fallback) ? fallback : 'preset:tiger';
}

function sanitizeDateKey(val) {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim().slice(0, 10);
  return /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(trimmed) ? trimmed : '';
}

function sanitizeWeekKey(val) {
  if (typeof val === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(val.trim())) {
    return val.trim();
  }
  return getCurrentWeekKey();
}

export function computeDisplayStreak(dailyStreak, lastActiveDate) {
  const today = getLocalDateKey();
  const yesterday = getYesterdayLocalDateKey();
  const cleanDate = sanitizeDateKey(lastActiveDate);
  const count = typeof dailyStreak === 'number' ? Math.min(Math.max(Math.round(dailyStreak), 0), DAILY_STREAK_MAX) : 0;
  if (cleanDate === today) return Math.max(count, 1);
  if (cleanDate === yesterday) return count;
  return 0;
}

function readLocalJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function clampChapterSummaryFields(summary) {
  return {
    completedChapters: Math.min(Math.max(Math.round(summary?.completedChapters || 0), 0), CHAPTERS_MAX),
    ascendantChapters: Math.min(Math.max(Math.round(summary?.ascendantChapters || 0), 0), CHAPTERS_MAX),
    currentChapter:
      typeof summary?.currentChapter === 'string' && summary.currentChapter.trim()
        ? summary.currentChapter.trim().slice(0, CURRENT_CHAPTER_MAX)
        : 'Foundations',
  };
}

export function computeStatsFromLocal() {
  const states = loadWordStates();
  const lotSummary = getLotSummary(Date.now(), states);
  const chapterSummary = clampChapterSummaryFields(computeChapterProgressSummary(null, null, states));
  const sprintHistory = readLocalJson('sprintHistory', []);
  const activity = loadActivityData();
  const effectiveStreak = getEffectiveStreak(activity);

  const totalXP = Math.min(Math.max(Math.round(lotSummary.totalXP), 0), TOTAL_XP_MAX);
  const masteredWords = Math.min(lotSummary.knownWordsCount, MASTERED_WORDS_MAX);
  const classProgress = calculateClassProgress(masteredWords, DEFAULT_TOTAL_CURRICULUM_ITEMS);
  const cefrLevel = VALID_CEFR_LEVELS.includes(classProgress.currentClass) ? classProgress.currentClass : 'A0';
  const learnedWords = Math.min(
    Object.values(states).filter((s) => (s?.xp || 0) > 0).length,
    MASTERED_WORDS_MAX
  );
  const totalSprints = Array.isArray(sprintHistory) ? Math.min(sprintHistory.length, 100000) : 0;

  return {
    totalXP,
    cefrLevel,
    masteredWords,
    learnedWords,
    purpleWords: Math.min(lotSummary.purpleCount, MASTERED_WORDS_MAX),
    legendaryWords: Math.min(lotSummary.legendaryCount, MASTERED_WORDS_MAX),
    ascendantWords: Math.min(lotSummary.ascendantCount, MASTERED_WORDS_MAX),
    completedChapters: chapterSummary.completedChapters,
    ascendantChapters: chapterSummary.ascendantChapters,
    currentChapter: chapterSummary.currentChapter,
    totalSprints,
    dailyStreak: effectiveStreak.streak,
    activeToday: effectiveStreak.activeToday,
    lastActiveDate: sanitizeDateKey(effectiveStreak.streak > 0 ? effectiveStreak.lastActiveDate : ''),
    weeklyXP: Math.min(Math.max(Math.round(activity.weeklyXP || 0), 0), TOTAL_XP_MAX),
    weekKey: sanitizeWeekKey(activity.weekKey),
  };
}

export function computeStatsFromVocabXP(vocabXPMap, wordStatesMap = null) {
  if (wordStatesMap && Object.keys(wordStatesMap).length > 0) {
    const lotSummary = getLotSummary(Date.now(), wordStatesMap);
    const chapterSummary = clampChapterSummaryFields(computeChapterProgressSummary(null, null, wordStatesMap));
    const totalXP = Math.min(Math.max(Math.round(lotSummary.totalXP), 0), TOTAL_XP_MAX);
    const masteredWords = Math.min(lotSummary.knownWordsCount, MASTERED_WORDS_MAX);
    const classProgress = calculateClassProgress(masteredWords, DEFAULT_TOTAL_CURRICULUM_ITEMS);
    const cefrLevel = VALID_CEFR_LEVELS.includes(classProgress.currentClass) ? classProgress.currentClass : 'A0';
    const learnedWords = Math.min(
      Object.values(wordStatesMap).filter((s) => (s?.xp || 0) > 0).length,
      MASTERED_WORDS_MAX
    );
    return {
      totalXP,
      cefrLevel,
      masteredWords,
      learnedWords,
      purpleWords: Math.min(lotSummary.purpleCount, MASTERED_WORDS_MAX),
      legendaryWords: Math.min(lotSummary.legendaryCount, MASTERED_WORDS_MAX),
      ascendantWords: Math.min(lotSummary.ascendantCount, MASTERED_WORDS_MAX),
      completedChapters: chapterSummary.completedChapters,
      ascendantChapters: chapterSummary.ascendantChapters,
      currentChapter: chapterSummary.currentChapter,
    };
  }

  const rawTotal = getTotalCurrentXP(vocabXPMap);
  const totalXP = Math.min(Math.max(Math.round(rawTotal), 0), TOTAL_XP_MAX);
  let rawMastered = 0;
  let rawLearned = 0;
  let rawPurple = 0;
  let rawLegendary = 0;
  let rawAscendant = 0;

  for (const [id, xp] of Object.entries(vocabXPMap || {})) {
    if (xp > 0) rawLearned += 1;
    if (xp >= XP_TIERS.LEARNED) rawMastered += 1;
    if (xp >= XP_TIERS.ASCENDANT) {
      rawAscendant += 1;
    } else if (isFoundationId(id)) {
      if (xp >= FOUNDATION_XP_TIERS.PURPLE_LOT) rawPurple += 1;
    } else if (xp >= XP_TIERS.GOLD_LOT) {
      rawLegendary += 1;
    } else if (xp >= XP_TIERS.PURPLE_LOT) {
      rawPurple += 1;
    }
  }

  const masteredWords = Math.min(rawMastered, MASTERED_WORDS_MAX);
  const classProgress = calculateClassProgress(masteredWords, DEFAULT_TOTAL_CURRICULUM_ITEMS);
  const cefrLevel = VALID_CEFR_LEVELS.includes(classProgress.currentClass) ? classProgress.currentClass : 'A0';
  const learnedWords = Math.min(rawLearned, MASTERED_WORDS_MAX);
  const ascendantWords = Math.min(rawAscendant, MASTERED_WORDS_MAX);
  const legendaryWords = Math.min(rawLegendary, MASTERED_WORDS_MAX);
  const purpleWords = Math.min(rawPurple, MASTERED_WORDS_MAX);
  const chapterSummary = clampChapterSummaryFields(computeChapterProgressSummary(null, null, {}));
  return {
    totalXP,
    cefrLevel,
    masteredWords,
    learnedWords,
    purpleWords,
    legendaryWords,
    ascendantWords,
    completedChapters: chapterSummary.completedChapters,
    ascendantChapters: chapterSummary.ascendantChapters,
    currentChapter: chapterSummary.currentChapter,
  };
}

function mergeActivityStates(localActivity, cloudUser, cloudLeaderboard) {
  const currentWeekKey = getCurrentWeekKey();
  const candidates = [localActivity, cloudUser, cloudLeaderboard].filter(Boolean);

  let weeklyXP = 0;
  for (const src of candidates) {
    if (src.weekKey === currentWeekKey && typeof src.weeklyXP === 'number') {
      weeklyXP = Math.max(weeklyXP, Math.round(src.weeklyXP));
    }
  }
  weeklyXP = Math.min(Math.max(weeklyXP, 0), TOTAL_XP_MAX);

  let bestStreak = 0;
  let bestDate = '';
  for (const src of candidates) {
    const cleanDate = sanitizeDateKey(src.lastActiveDate);
    const eff = computeDisplayStreak(src.dailyStreak, cleanDate);
    if (eff > 0) {
      if (cleanDate > bestDate || (cleanDate === bestDate && eff > bestStreak)) {
        bestDate = cleanDate;
        bestStreak = eff;
      }
    }
  }

  return saveActivityData({
    dailyStreak: bestStreak,
    lastActiveDate: bestDate,
    weeklyXP,
    weekKey: currentWeekKey,
  });
}

function mergeIntMaps(localMap, cloudMap, maxCap) {
  const merged = {};
  const allKeys = new Set([
    ...Object.keys(localMap || {}),
    ...Object.keys(cloudMap || {}),
  ]);
  let changedLocal = false;
  let changedCloud = false;

  for (const key of allKeys) {
    const localVal = typeof localMap?.[key] === 'number' ? Math.min(Math.max(Math.round(localMap[key]), 0), maxCap) : 0;
    const cloudVal = typeof cloudMap?.[key] === 'number' ? Math.min(Math.max(Math.round(cloudMap[key]), 0), maxCap) : 0;
    const best = Math.max(localVal, cloudVal);
    if (best > 0 || key in (localMap || {}) || key in (cloudMap || {})) {
      merged[key] = best;
    }
    if (best > localVal) changedLocal = true;
    if (best > cloudVal) changedCloud = true;
  }

  return { merged, changedLocal, changedCloud };
}

function mergeWordStates(localStates, cloudStates, mergedVocabXP) {
  const merged = {};
  const allKeys = new Set([
    ...Object.keys(localStates || {}),
    ...Object.keys(cloudStates || {}),
    ...Object.keys(mergedVocabXP || {}),
  ]);
  let changedLocal = false;
  let changedCloud = false;
  const now = Date.now();

  for (const wordId of allKeys) {
    const lRaw = localStates?.[wordId];
    const cRaw = cloudStates?.[wordId];
    const xpFromMap = mergedVocabXP?.[wordId] || 0;

    if (lRaw && !cRaw) {
      merged[wordId] = normalizeWordState({ ...lRaw, xp: Math.max(lRaw.xp || 0, xpFromMap) }, now, wordId);
      changedCloud = true;
    } else if (cRaw && !lRaw) {
      merged[wordId] = normalizeWordState({ ...cRaw, xp: Math.max(cRaw.xp || 0, xpFromMap) }, now, wordId);
      changedLocal = true;
    } else if (lRaw && cRaw) {
      const l = normalizeWordState(lRaw, now, wordId);
      const c = normalizeWordState(cRaw, now, wordId);
      let chosen = l;
      if (c.xp > l.xp) {
        chosen = c;
        changedLocal = true;
      } else if (l.xp > c.xp) {
        chosen = l;
        changedCloud = true;
      } else if ((c.updatedAt || 0) > (l.updatedAt || 0)) {
        chosen = c;
        changedLocal = true;
      } else if ((l.updatedAt || 0) > (c.updatedAt || 0)) {
        chosen = l;
        changedCloud = true;
      }
      chosen.maxClaimedXP = Math.max(l.maxClaimedXP || 0, c.maxClaimedXP || 0, chosen.xp || 0);
      merged[wordId] = chosen;
    } else if (xpFromMap > 0) {
      merged[wordId] = normalizeWordState({ xp: xpFromMap, updatedAt: now }, now, wordId);
      changedLocal = true;
      changedCloud = true;
    }
  }

  return { merged, changedLocal, changedCloud };
}

function mergeChapterProgress(localProg, cloudProg) {
  const merged = {};
  const allChapters = new Set([
    ...Object.keys(localProg || {}),
    ...Object.keys(cloudProg || {}),
  ]);
  let changedLocal = false;
  let changedCloud = false;

  for (const chId of allChapters) {
    const localCards = localProg?.[chId]?.cards || {};
    const cloudCards = cloudProg?.[chId]?.cards || {};
    const allCardIds = new Set([...Object.keys(localCards), ...Object.keys(cloudCards)]);
    const mergedCards = {};

    for (const cardId of allCardIds) {
      const l = localCards[cardId];
      const c = cloudCards[cardId];
      if (l && !c) {
        mergedCards[cardId] = l;
        changedCloud = true;
      } else if (c && !l) {
        mergedCards[cardId] = c;
        changedLocal = true;
      } else if (l && c) {
        const lTime = l.timestamp || 0;
        const cTime = c.timestamp || 0;
        if (cTime > lTime) {
          mergedCards[cardId] = c;
          changedLocal = true;
        } else {
          mergedCards[cardId] = l;
          if (lTime > cTime) changedCloud = true;
        }
      }
    }

    merged[chId] = { cards: mergedCards };
  }

  return { merged, changedLocal, changedCloud };
}

function mergeSprintHistory(localArr, cloudArr) {
  const listA = Array.isArray(localArr) ? localArr : [];
  const listB = Array.isArray(cloudArr) ? cloudArr : [];
  const map = new Map();

  for (const item of [...listA, ...listB]) {
    if (!item || typeof item !== 'object') continue;
    const key = `${item.timestamp || 0}_${item.chapterId || 'mix'}_${item.totalCards || 0}`;
    if (!map.has(key)) {
      map.set(key, item);
    }
  }

  const merged = Array.from(map.values())
    .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0))
    .slice(-200);

  const changedLocal = merged.length !== listA.length;
  const changedCloud = merged.length !== listB.length;
  return { merged, changedLocal, changedCloud };
}

function syncMasteredWordsLocalStorage(vocabXPMap) {
  const mastered = Object.entries(vocabXPMap || {})
    .filter(([, xp]) => xp >= 20)
    .map(([wordId]) => wordId);
  localStorage.setItem('masteredWords', JSON.stringify(mastered));
}

async function findAvailableStarterUsername(seed, uid) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = buildCandidateUsername(seed, uid, attempt);
    const snap = await getDoc(doc(db, 'usernames', candidate));
    if (!snap.exists() || snap.data()?.uid === uid) {
      return { username: candidate, alreadyOwned: snap.exists() && snap.data()?.uid === uid };
    }
  }
  const fallback = `user_${uid.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12)}`.slice(0, USERNAME_MAX);
  return { username: fallback, alreadyOwned: false };
}

export async function signInWithGoogle() {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser() {
  await signOut(auth);
}

export async function checkUsernameAvailability(rawUsername, currentUid) {
  const clean = normalizeUsernameInput(rawUsername);
  if (!isValidUsernameFormat(clean)) {
    return { valid: false, available: false, clean, reason: 'Use 3–20 lowercase letters, numbers, or _' };
  }
  try {
    const snap = await getDoc(doc(db, 'usernames', clean));
    if (!snap.exists() || snap.data()?.uid === currentUid) {
      return { valid: true, available: true, clean };
    }
    return { valid: true, available: false, clean, reason: `@${clean} is already taken` };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `usernames/${clean}`);
    return { valid: false, available: false, clean };
  }
}

export async function ensureAndSyncUserProfile(user) {
  if (!user?.uid) return null;
  const uid = user.uid;
  const userDocRef = doc(db, 'users', uid);
  const leaderboardDocRef = doc(db, 'leaderboard', uid);
  const vocabDocRef = doc(db, 'users', uid, 'progress', 'vocab');
  const chaptersDocRef = doc(db, 'users', uid, 'progress', 'chapters');
  const sprintsDocRef = doc(db, 'users', uid, 'progress', 'sprints');

  let existingUser = null;
  try {
    const userSnap = await getDoc(userDocRef);
    if (userSnap.exists()) existingUser = userSnap.data();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  let existingLeaderboard = null;
  try {
    const lbSnap = await getDoc(leaderboardDocRef);
    if (lbSnap.exists()) existingLeaderboard = lbSnap.data();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `leaderboard/${uid}`);
  }

  let cloudVocabData = {};
  let vocabDocExists = false;
  let cloudChaptersData = {};
  let chaptersDocExists = false;
  let cloudSprintsData = [];
  let sprintsDocExists = false;

  if (existingUser) {
    try {
      const [vocabSnap, chaptersSnap, sprintsSnap] = await Promise.all([
        getDoc(vocabDocRef),
        getDoc(chaptersDocRef),
        getDoc(sprintsDocRef),
      ]);
      if (vocabSnap.exists()) {
        vocabDocExists = true;
        cloudVocabData = vocabSnap.data() || {};
      }
      if (chaptersSnap.exists()) {
        chaptersDocExists = true;
        cloudChaptersData = chaptersSnap.data()?.progress || {};
      }
      if (sprintsSnap.exists()) {
        sprintsDocExists = true;
        cloudSprintsData = sprintsSnap.data()?.sprintHistory || [];
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${uid}/progress`);
    }
  }

  const localWordStates = loadWordStates();
  const localVocabXP = loadVocabXP();

  const vocabMerge = mergeIntMaps(localVocabXP, cloudVocabData.vocabXP || {}, MAX_WORD_XP);
  const statesMerge = mergeWordStates(localWordStates, cloudVocabData.wordStates || {}, vocabMerge.merged);
  const instantMerge = mergeIntMaps(readLocalJson('instantCount', {}), cloudVocabData.instantCount || {}, 1000);
  const chaptersMerge = mergeChapterProgress(readLocalJson('progress', {}), cloudChaptersData);
  const sprintsMerge = mergeSprintHistory(readLocalJson('sprintHistory', []), cloudSprintsData);

  if (vocabMerge.changedLocal || statesMerge.changedLocal) {
    saveWordStates(statesMerge.merged);
  } else {
    syncMasteredWordsLocalStorage(vocabMerge.merged);
  }

  if (instantMerge.changedLocal) {
    localStorage.setItem('instantCount', JSON.stringify(instantMerge.merged));
  }
  if (chaptersMerge.changedLocal) {
    localStorage.setItem('progress', JSON.stringify(chaptersMerge.merged));
  }
  if (sprintsMerge.changedLocal) {
    localStorage.setItem('sprintHistory', JSON.stringify(sprintsMerge.merged));
  }

  const mergedActivity = mergeActivityStates(loadActivityData(), existingUser, existingLeaderboard);
  const { dailyStreak, lastActiveDate, weeklyXP, weekKey } = mergedActivity;

  const computedStats = computeStatsFromVocabXP(vocabMerge.merged, statesMerge.merged);
  const {
    totalXP,
    cefrLevel,
    masteredWords,
    learnedWords,
    purpleWords,
    legendaryWords,
    ascendantWords,
  } = computedStats;
  const chaptersReady = getCurriculumChaptersRef().length > 0;
  const completedChapters = chaptersReady
    ? computedStats.completedChapters
    : (existingUser?.completedChapters ?? existingLeaderboard?.completedChapters ?? computedStats.completedChapters);
  const ascendantChapters = chaptersReady
    ? computedStats.ascendantChapters
    : (existingUser?.ascendantChapters ?? existingLeaderboard?.ascendantChapters ?? computedStats.ascendantChapters);
  const currentChapter = chaptersReady
    ? computedStats.currentChapter
    : (existingUser?.currentChapter || existingLeaderboard?.currentChapter || computedStats.currentChapter);
  const totalSprints = Math.min(sprintsMerge.merged.length, 100000);

  const emailPrefix = user.email ? user.email.split('@')[0] : 'Korean Learner';
  const displayName = sanitizeDisplayName(
    existingUser?.displayName || existingLeaderboard?.displayName || user.displayName,
    emailPrefix
  );
  const photoUrl = sanitizePhotoUrl(
    existingUser?.photoUrl ?? existingLeaderboard?.photoUrl ?? user.photoURL ?? 'preset:tiger',
    'preset:tiger'
  );
  const email = (user.email || `${uid}@users.local`).slice(0, 200);

  // Resolve or claim starter unique username
  const starterEpochTs = Timestamp.fromDate(STARTER_COOLDOWN_DATE);
  let username = existingUser?.username || existingLeaderboard?.username || '';
  let claimNewUsername = false;

  if (!isValidUsernameFormat(username)) {
    const candidate = await findAvailableStarterUsername(emailPrefix || displayName, uid);
    username = candidate.username;
    claimNewUsername = !candidate.alreadyOwned;
  } else {
    // Ensure reservation doc exists for migrated accounts
    const unameSnap = await getDoc(doc(db, 'usernames', username));
    if (!unameSnap.exists()) {
      claimNewUsername = true;
    }
  }

  const displayNameUpdatedAt = existingUser?.displayNameUpdatedAt || starterEpochTs;
  const usernameUpdatedAt = existingUser?.usernameUpdatedAt || starterEpochTs;

  const needsUserUpdate =
    !existingUser ||
    !existingLeaderboard ||
    claimNewUsername ||
    !existingUser.username ||
    !existingUser.displayNameUpdatedAt ||
    !existingUser.usernameUpdatedAt ||
    !existingLeaderboard.username ||
    existingUser.totalXP !== totalXP ||
    existingUser.cefrLevel !== cefrLevel ||
    existingUser.masteredWords !== masteredWords ||
    existingUser.learnedWords !== learnedWords ||
    existingUser.purpleWords !== purpleWords ||
    existingUser.legendaryWords !== legendaryWords ||
    existingUser.ascendantWords !== ascendantWords ||
    existingUser.completedChapters !== completedChapters ||
    existingUser.ascendantChapters !== ascendantChapters ||
    existingUser.currentChapter !== currentChapter ||
    existingUser.totalSprints !== totalSprints ||
    existingUser.dailyStreak !== dailyStreak ||
    existingUser.lastActiveDate !== lastActiveDate ||
    existingUser.weeklyXP !== weeklyXP ||
    existingUser.weekKey !== weekKey ||
    existingUser.displayName !== displayName ||
    existingUser.photoUrl !== photoUrl ||
    existingLeaderboard.totalXP !== totalXP ||
    existingLeaderboard.cefrLevel !== cefrLevel ||
    existingLeaderboard.masteredWords !== masteredWords ||
    existingLeaderboard.learnedWords !== learnedWords ||
    existingLeaderboard.purpleWords !== purpleWords ||
    existingLeaderboard.legendaryWords !== legendaryWords ||
    existingLeaderboard.ascendantWords !== ascendantWords ||
    existingLeaderboard.completedChapters !== completedChapters ||
    existingLeaderboard.ascendantChapters !== ascendantChapters ||
    existingLeaderboard.currentChapter !== currentChapter ||
    existingLeaderboard.dailyStreak !== dailyStreak ||
    existingLeaderboard.lastActiveDate !== lastActiveDate ||
    existingLeaderboard.weeklyXP !== weeklyXP ||
    existingLeaderboard.weekKey !== weekKey ||
    existingLeaderboard.displayName !== displayName ||
    existingLeaderboard.photoUrl !== photoUrl;

  if (needsUserUpdate) {
    try {
      const batch = writeBatch(db);
      if (claimNewUsername) {
        batch.set(doc(db, 'usernames', username), {
          uid,
          createdAt: serverTimestamp(),
        });
      }

      if (!existingUser) {
        batch.set(userDocRef, {
          uid,
          email,
          displayName,
          username,
          displayNameUpdatedAt,
          usernameUpdatedAt,
          photoUrl,
          totalXP,
          cefrLevel,
          masteredWords,
          learnedWords,
          purpleWords,
          legendaryWords,
          ascendantWords,
          completedChapters,
          ascendantChapters,
          currentChapter,
          totalSprints,
          dailyStreak,
          lastActiveDate,
          weeklyXP,
          weekKey,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(userDocRef, {
          displayName,
          username,
          displayNameUpdatedAt,
          usernameUpdatedAt,
          photoUrl,
          totalXP,
          cefrLevel,
          masteredWords,
          learnedWords,
          purpleWords,
          legendaryWords,
          ascendantWords,
          completedChapters,
          ascendantChapters,
          currentChapter,
          totalSprints,
          dailyStreak,
          lastActiveDate,
          weeklyXP,
          weekKey,
          updatedAt: serverTimestamp(),
        });
      }

      if (!existingLeaderboard) {
        batch.set(leaderboardDocRef, {
          uid,
          displayName,
          username,
          photoUrl,
          totalXP,
          cefrLevel,
          masteredWords,
          learnedWords,
          purpleWords,
          legendaryWords,
          ascendantWords,
          completedChapters,
          ascendantChapters,
          currentChapter,
          dailyStreak,
          lastActiveDate,
          weeklyXP,
          weekKey,
          isOnline: true,
          lastSeenAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(leaderboardDocRef, {
          displayName,
          username,
          photoUrl,
          totalXP,
          cefrLevel,
          masteredWords,
          learnedWords,
          purpleWords,
          legendaryWords,
          ascendantWords,
          completedChapters,
          ascendantChapters,
          currentChapter,
          dailyStreak,
          lastActiveDate,
          weeklyXP,
          weekKey,
          isOnline: true,
          lastSeenAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }
  }

  if (
    (Object.keys(statesMerge.merged).length > 0 || Object.keys(vocabMerge.merged).length > 0 || Object.keys(instantMerge.merged).length > 0) &&
    (!vocabDocExists || vocabMerge.changedCloud || statesMerge.changedCloud || instantMerge.changedCloud)
  ) {
    const syncedVocab = {};
    for (const [k, st] of Object.entries(statesMerge.merged)) {
      if (st?.xp > 0) syncedVocab[k] = st.xp;
    }
    const boundedVocab = Object.fromEntries(Object.entries(syncedVocab).slice(0, 6000));
    const boundedStates = Object.fromEntries(Object.entries(statesMerge.merged).slice(0, 6000));
    const boundedInstant = Object.fromEntries(Object.entries(instantMerge.merged).slice(0, 6000));
    try {
      await setDoc(vocabDocRef, {
        uid,
        vocabXP: boundedVocab,
        instantCount: boundedInstant,
        wordStates: boundedStates,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/progress/vocab`);
    }
  }

  if (Object.keys(chaptersMerge.merged).length > 0 && (!chaptersDocExists || chaptersMerge.changedCloud)) {
    const boundedProgress = Object.fromEntries(Object.entries(chaptersMerge.merged).slice(0, 250));
    try {
      await setDoc(chaptersDocRef, {
        uid,
        progress: boundedProgress,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/progress/chapters`);
    }
  }

  if (sprintsMerge.merged.length > 0 && (!sprintsDocExists || sprintsMerge.changedCloud)) {
    try {
      await setDoc(sprintsDocRef, {
        uid,
        sprintHistory: sprintsMerge.merged.slice(-200),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/progress/sprints`);
    }
  }

  return {
    uid,
    email,
    displayName,
    username,
    displayNameUpdatedAt,
    usernameUpdatedAt,
    createdAt: existingUser?.createdAt || existingLeaderboard?.createdAt || Timestamp.fromMillis(Date.now()),
    photoUrl,
    totalXP,
    cefrLevel,
    masteredWords,
    learnedWords,
    purpleWords,
    legendaryWords,
    ascendantWords,
    completedChapters,
    ascendantChapters,
    currentChapter,
    totalSprints,
    dailyStreak,
    lastActiveDate,
    weeklyXP,
    weekKey,
  };
}

export async function updateUserProfile(user, { displayName, username, photoUrl }) {
  if (!user?.uid) throw new Error('Must be signed in to update profile');
  const uid = user.uid;
  const emailPrefix = user.email ? user.email.split('@')[0] : 'Korean Learner';
  const cleanName = sanitizeDisplayName(displayName, emailPrefix);
  const cleanUsername = normalizeUsernameInput(username);
  if (!isValidUsernameFormat(cleanUsername)) {
    throw new Error('Username must be 3–20 lowercase letters, numbers, or underscores.');
  }
  const cleanPhoto = sanitizePhotoUrl(photoUrl, 'preset:tiger');
  const email = (user.email || `${uid}@users.local`).slice(0, 200);
  const {
    totalXP,
    cefrLevel,
    masteredWords,
    learnedWords,
    purpleWords,
    legendaryWords,
    ascendantWords,
    completedChapters,
    ascendantChapters,
    currentChapter,
    totalSprints,
    dailyStreak,
    lastActiveDate,
    weeklyXP,
    weekKey,
  } = computeStatsFromLocal();

  const userDocRef = doc(db, 'users', uid);
  const leaderboardDocRef = doc(db, 'leaderboard', uid);
  const starterEpochTs = Timestamp.fromDate(STARTER_COOLDOWN_DATE);
  const nowClientMs = Date.now();
  let resultMeta = {
    displayNameChanged: false,
    usernameChanged: false,
    existingDisplayNameUpdatedAt: starterEpochTs,
    existingUsernameUpdatedAt: starterEpochTs,
    existingCreatedAt: null,
  };

  try {
    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userDocRef);
      const lbSnap = await tx.get(leaderboardDocRef);
      const existingData = userSnap.exists() ? userSnap.data() : null;
      const oldUsername = existingData?.username || lbSnap.data()?.username || '';

      const newUsernameRef = doc(db, 'usernames', cleanUsername);
      const newUsernameSnap = await tx.get(newUsernameRef);
      const oldUsernameRef =
        oldUsername && oldUsername !== cleanUsername && isValidUsernameFormat(oldUsername)
          ? doc(db, 'usernames', oldUsername)
          : null;
      const oldUsernameSnap = oldUsernameRef ? await tx.get(oldUsernameRef) : null;

      if (newUsernameSnap.exists() && newUsernameSnap.data()?.uid !== uid) {
        throw new Error(`Username @${cleanUsername} is already taken.`);
      }

      const displayNameChanged = !existingData || existingData.displayName !== cleanName;
      const usernameChanged = !existingData || existingData.username !== cleanUsername;

      if (existingData && displayNameChanged) {
        const cd = getCooldownStatus(existingData.displayNameUpdatedAt, nowClientMs);
        if (!cd.canChange) {
          throw new Error(`Display name can be changed again in ${formatCooldownRemaining(cd.remainingMs)}.`);
        }
      }
      if (existingData && usernameChanged) {
        const cd = getCooldownStatus(existingData.usernameUpdatedAt, nowClientMs);
        if (!cd.canChange) {
          throw new Error(`Username can be changed again in ${formatCooldownRemaining(cd.remainingMs)}.`);
        }
      }

      const nextDisplayNameUpdatedAt = displayNameChanged
        ? serverTimestamp()
        : (existingData?.displayNameUpdatedAt || starterEpochTs);
      const nextUsernameUpdatedAt = usernameChanged
        ? serverTimestamp()
        : (existingData?.usernameUpdatedAt || starterEpochTs);

      resultMeta = {
        displayNameChanged,
        usernameChanged,
        existingDisplayNameUpdatedAt: existingData?.displayNameUpdatedAt || starterEpochTs,
        existingUsernameUpdatedAt: existingData?.usernameUpdatedAt || starterEpochTs,
        existingCreatedAt: existingData?.createdAt || lbSnap.data()?.createdAt || null,
      };

      if (oldUsernameRef && oldUsernameSnap?.exists() && oldUsernameSnap.data()?.uid === uid) {
        tx.delete(oldUsernameRef);
      }
      if (!newUsernameSnap.exists()) {
        tx.set(newUsernameRef, {
          uid,
          createdAt: serverTimestamp(),
        });
      }

      if (userSnap.exists()) {
        tx.update(userDocRef, {
          displayName: cleanName,
          username: cleanUsername,
          displayNameUpdatedAt: nextDisplayNameUpdatedAt,
          usernameUpdatedAt: nextUsernameUpdatedAt,
          photoUrl: cleanPhoto,
          totalXP,
          cefrLevel,
          masteredWords,
          learnedWords,
          purpleWords,
          legendaryWords,
          ascendantWords,
          completedChapters,
          ascendantChapters,
          currentChapter,
          totalSprints,
          dailyStreak,
          lastActiveDate,
          weeklyXP,
          weekKey,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(userDocRef, {
          uid,
          email,
          displayName: cleanName,
          username: cleanUsername,
          displayNameUpdatedAt: nextDisplayNameUpdatedAt,
          usernameUpdatedAt: nextUsernameUpdatedAt,
          photoUrl: cleanPhoto,
          totalXP,
          cefrLevel,
          masteredWords,
          learnedWords,
          purpleWords,
          legendaryWords,
          ascendantWords,
          completedChapters,
          ascendantChapters,
          currentChapter,
          totalSprints,
          dailyStreak,
          lastActiveDate,
          weeklyXP,
          weekKey,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (lbSnap.exists()) {
        tx.update(leaderboardDocRef, {
          displayName: cleanName,
          username: cleanUsername,
          photoUrl: cleanPhoto,
          totalXP,
          cefrLevel,
          masteredWords,
          learnedWords,
          purpleWords,
          legendaryWords,
          ascendantWords,
          completedChapters,
          ascendantChapters,
          currentChapter,
          dailyStreak,
          lastActiveDate,
          weeklyXP,
          weekKey,
          isOnline: true,
          lastSeenAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(leaderboardDocRef, {
          uid,
          displayName: cleanName,
          username: cleanUsername,
          photoUrl: cleanPhoto,
          totalXP,
          cefrLevel,
          masteredWords,
          learnedWords,
          purpleWords,
          legendaryWords,
          ascendantWords,
          completedChapters,
          ascendantChapters,
          currentChapter,
          dailyStreak,
          lastActiveDate,
          weeklyXP,
          weekKey,
          isOnline: true,
          lastSeenAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('already taken') ||
        error.message.includes('changed again in') ||
        error.message.includes('Username must be'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }

  const nowTs = Timestamp.fromMillis(Date.now());
  return {
    uid,
    email: user.email || '',
    displayName: cleanName,
    username: cleanUsername,
    displayNameUpdatedAt: resultMeta.displayNameChanged ? nowTs : resultMeta.existingDisplayNameUpdatedAt,
    usernameUpdatedAt: resultMeta.usernameChanged ? nowTs : resultMeta.existingUsernameUpdatedAt,
    createdAt: resultMeta.existingCreatedAt || nowTs,
    photoUrl: cleanPhoto,
    totalXP,
    cefrLevel,
    masteredWords,
    learnedWords,
    purpleWords,
    legendaryWords,
    ascendantWords,
    completedChapters,
    ascendantChapters,
    currentChapter,
    totalSprints,
    dailyStreak,
    lastActiveDate,
    weeklyXP,
    weekKey,
  };
}

export async function syncAllProgressToCloud(user, currentProfile, options = {}) {
  if (!user?.uid) return null;
  const uid = user.uid;
  const { force = false } = options;

  const localWordStates = loadWordStates();
  const localVocabXP = loadVocabXP();
  const localInstant = readLocalJson('instantCount', {});
  const localChapters = readLocalJson('progress', {});
  const localSprints = readLocalJson('sprintHistory', []);

  const computedStats = computeStatsFromLocal();
  const {
    totalXP,
    cefrLevel,
    masteredWords,
    learnedWords,
    purpleWords,
    legendaryWords,
    ascendantWords,
    totalSprints,
    dailyStreak,
    lastActiveDate,
    weeklyXP,
    weekKey,
  } = computedStats;
  const chaptersReady = getCurriculumChaptersRef().length > 0;
  const completedChapters = chaptersReady
    ? computedStats.completedChapters
    : (currentProfile?.completedChapters ?? computedStats.completedChapters);
  const ascendantChapters = chaptersReady
    ? computedStats.ascendantChapters
    : (currentProfile?.ascendantChapters ?? computedStats.ascendantChapters);
  const currentChapter = chaptersReady
    ? computedStats.currentChapter
    : (currentProfile?.currentChapter || computedStats.currentChapter);

  if (
    !force &&
    currentProfile &&
    currentProfile.username &&
    currentProfile.totalXP === totalXP &&
    currentProfile.cefrLevel === cefrLevel &&
    currentProfile.masteredWords === masteredWords &&
    currentProfile.learnedWords === learnedWords &&
    currentProfile.purpleWords === purpleWords &&
    currentProfile.legendaryWords === legendaryWords &&
    currentProfile.ascendantWords === ascendantWords &&
    currentProfile.completedChapters === completedChapters &&
    currentProfile.ascendantChapters === ascendantChapters &&
    currentProfile.currentChapter === currentChapter &&
    currentProfile.totalSprints === totalSprints &&
    currentProfile.dailyStreak === dailyStreak &&
    currentProfile.lastActiveDate === lastActiveDate &&
    currentProfile.weeklyXP === weeklyXP &&
    currentProfile.weekKey === weekKey
  ) {
    return currentProfile;
  }

  const userDocRef = doc(db, 'users', uid);
  const leaderboardDocRef = doc(db, 'leaderboard', uid);
  const vocabDocRef = doc(db, 'users', uid, 'progress', 'vocab');
  const chaptersDocRef = doc(db, 'users', uid, 'progress', 'chapters');
  const sprintsDocRef = doc(db, 'users', uid, 'progress', 'sprints');

  const email = (user.email || `${uid}@users.local`).slice(0, 200);
  const emailPrefix = user.email ? user.email.split('@')[0] : 'Korean Learner';
  const starterEpochTs = Timestamp.fromDate(STARTER_COOLDOWN_DATE);
  let displayName = sanitizeDisplayName(currentProfile?.displayName || user.displayName, emailPrefix);
  let photoUrl = sanitizePhotoUrl(currentProfile?.photoUrl ?? user.photoURL ?? 'preset:tiger', 'preset:tiger');
  let username = currentProfile?.username || '';
  let displayNameUpdatedAt = currentProfile?.displayNameUpdatedAt || starterEpochTs;
  let usernameUpdatedAt = currentProfile?.usernameUpdatedAt || starterEpochTs;
  let createdAt = currentProfile?.createdAt || null;

  try {
    const [userSnap, lbSnap] = await Promise.all([getDoc(userDocRef), getDoc(leaderboardDocRef)]);
    const existingData = userSnap.exists() ? (userSnap.data() || {}) : null;
    if (existingData) {
      if (existingData.displayName) {
        displayName = sanitizeDisplayName(existingData.displayName, emailPrefix);
      }
      if (existingData.photoUrl !== undefined && currentProfile?.photoUrl === undefined) {
        photoUrl = sanitizePhotoUrl(existingData.photoUrl, 'preset:tiger');
      }
      if (isValidUsernameFormat(existingData.username)) {
        username = existingData.username;
      }
      if (existingData.displayNameUpdatedAt) {
        displayNameUpdatedAt = existingData.displayNameUpdatedAt;
      }
      if (existingData.usernameUpdatedAt) {
        usernameUpdatedAt = existingData.usernameUpdatedAt;
      }
      if (existingData.createdAt) {
        createdAt = existingData.createdAt;
      }
    }
    if (!createdAt && lbSnap.exists() && lbSnap.data()?.createdAt) {
      createdAt = lbSnap.data().createdAt;
    }

    let claimNewUsername = false;
    if (!isValidUsernameFormat(username)) {
      const candidate = await findAvailableStarterUsername(emailPrefix || displayName, uid);
      username = candidate.username;
      claimNewUsername = !candidate.alreadyOwned;
    } else {
      const unameSnap = await getDoc(doc(db, 'usernames', username));
      if (!unameSnap.exists()) {
        claimNewUsername = true;
      }
    }

    const batch = writeBatch(db);
    if (claimNewUsername) {
      batch.set(doc(db, 'usernames', username), {
        uid,
        createdAt: serverTimestamp(),
      });
    }

    if (userSnap.exists()) {
      batch.update(userDocRef, {
        displayName,
        username,
        displayNameUpdatedAt,
        usernameUpdatedAt,
        photoUrl,
        totalXP,
        cefrLevel,
        masteredWords,
        learnedWords,
        purpleWords,
        legendaryWords,
        ascendantWords,
        completedChapters,
        ascendantChapters,
        currentChapter,
        totalSprints,
        dailyStreak,
        lastActiveDate,
        weeklyXP,
        weekKey,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(userDocRef, {
        uid,
        email,
        displayName,
        username,
        displayNameUpdatedAt,
        usernameUpdatedAt,
        photoUrl,
        totalXP,
        cefrLevel,
        masteredWords,
        learnedWords,
        purpleWords,
        legendaryWords,
        ascendantWords,
        completedChapters,
        ascendantChapters,
        currentChapter,
        totalSprints,
        dailyStreak,
        lastActiveDate,
        weeklyXP,
        weekKey,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (lbSnap.exists()) {
      batch.update(leaderboardDocRef, {
        displayName,
        username,
        photoUrl,
        totalXP,
        cefrLevel,
        masteredWords,
        learnedWords,
        purpleWords,
        legendaryWords,
        ascendantWords,
        completedChapters,
        ascendantChapters,
        currentChapter,
        dailyStreak,
        lastActiveDate,
        weeklyXP,
        weekKey,
        isOnline: true,
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(leaderboardDocRef, {
        uid,
        displayName,
        username,
        photoUrl,
        totalXP,
        cefrLevel,
        masteredWords,
        learnedWords,
        purpleWords,
        legendaryWords,
        ascendantWords,
        completedChapters,
        ascendantChapters,
        currentChapter,
        dailyStreak,
        lastActiveDate,
        weeklyXP,
        weekKey,
        isOnline: true,
        lastSeenAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }

  const boundedVocab = Object.fromEntries(Object.entries(localVocabXP || {}).slice(0, 6000));
  const boundedStates = Object.fromEntries(Object.entries(localWordStates || {}).slice(0, 6000));
  const boundedInstant = Object.fromEntries(Object.entries(localInstant || {}).slice(0, 6000));
  try {
    await setDoc(vocabDocRef, {
      uid,
      vocabXP: boundedVocab,
      instantCount: boundedInstant,
      wordStates: boundedStates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/progress/vocab`);
  }

  if (Object.keys(localChapters || {}).length > 0) {
    const boundedChapters = Object.fromEntries(Object.entries(localChapters).slice(0, 250));
    try {
      await setDoc(chaptersDocRef, {
        uid,
        progress: boundedChapters,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/progress/chapters`);
    }
  }

  if (Array.isArray(localSprints) && localSprints.length > 0) {
    try {
      await setDoc(sprintsDocRef, {
        uid,
        sprintHistory: localSprints.slice(-200),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/progress/sprints`);
    }
  }

  return {
    uid,
    email: user.email || '',
    displayName,
    username,
    displayNameUpdatedAt,
    usernameUpdatedAt,
    createdAt: createdAt || Timestamp.fromMillis(Date.now()),
    photoUrl,
    totalXP,
    cefrLevel,
    masteredWords,
    learnedWords,
    purpleWords,
    legendaryWords,
    ascendantWords,
    completedChapters,
    ascendantChapters,
    currentChapter,
    totalSprints,
    dailyStreak,
    lastActiveDate,
    weeklyXP,
    weekKey,
  };
}

export const syncProgressAfterSprint = syncAllProgressToCloud;

function enrichPublicEntry(docId, data, currentWeekKey = getCurrentWeekKey()) {
  if (!data) return null;
  const effectiveWeeklyXP = data.weekKey === currentWeekKey ? (data.weeklyXP || 0) : 0;
  const effectiveStreak = computeDisplayStreak(data.dailyStreak, data.lastActiveDate);
  const xpLevel = calculateXPLevel(data.totalXP || 0).level;
  return {
    id: docId,
    uid: data.uid || docId,
    ...data,
    xpLevel,
    effectiveWeeklyXP,
    effectiveStreak,
  };
}

export async function fetchLeaderboard(mode = 'class') {
  if (!auth.currentUser) return [];
  const currentWeekKey = getCurrentWeekKey();

  const q = query(
    collection(db, 'leaderboard'),
    where('totalXP', '>=', 0),
    orderBy('totalXP', 'desc'),
    limit(50)
  );

  try {
    const snapshot = await getDocs(q);
    const list = snapshot.docs.map((docSnap) =>
      enrichPublicEntry(docSnap.id, docSnap.data(), currentWeekKey)
    );

    if (mode === 'weekly') {
      list.sort((a, b) => {
        if (b.effectiveWeeklyXP !== a.effectiveWeeklyXP) {
          return b.effectiveWeeklyXP - a.effectiveWeeklyXP;
        }
        return compareLeaderboardEntries(a, b);
      });
    } else if (mode === 'xp') {
      list.sort(compareXPLeaderboardEntries);
    } else {
      list.sort(compareClassLeaderboardEntries);
    }

    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'leaderboard');
    return [];
  }
}

export async function fetchUserProfileByUid(targetUid) {
  if (!auth.currentUser || !targetUid) return null;
  try {
    const snap = await getDoc(doc(db, 'leaderboard', targetUid));
    if (!snap.exists()) return null;
    return enrichPublicEntry(snap.id, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `leaderboard/${targetUid}`);
    return null;
  }
}

export async function findUserByUsername(rawUsername) {
  if (!auth.currentUser) return null;
  const clean = normalizeUsernameInput(rawUsername);
  if (!isValidUsernameFormat(clean)) {
    throw new Error('Enter a valid username (3–20 lowercase letters, numbers, or _).');
  }
  try {
    const claimSnap = await getDoc(doc(db, 'usernames', clean));
    if (!claimSnap.exists()) return null;
    const targetUid = claimSnap.data()?.uid;
    if (!targetUid) return null;
    return await fetchUserProfileByUid(targetUid);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `usernames/${clean}`);
    return null;
  }
}

export async function fetchFriends(uid) {
  if (!auth.currentUser || !uid) return [];
  try {
    const q = query(
      collection(db, 'users', uid, 'friends'),
      where('uid', '==', uid),
      limit(200)
    );
    const snapshot = await getDocs(q);
    const links = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    const currentWeekKey = getCurrentWeekKey();

    const resolved = await Promise.all(
      links.map(async (link) => {
        const friendUid = link.friendUid || link.id;
        try {
          const lbSnap = await getDoc(doc(db, 'leaderboard', friendUid));
          if (lbSnap.exists()) {
            return {
              ...enrichPublicEntry(lbSnap.id, lbSnap.data(), currentWeekKey),
              addedAt: link.addedAt || null,
            };
          }
        } catch {
          // Fall back to link metadata if public profile unavailable
        }
        return {
          id: friendUid,
          uid: friendUid,
          displayName: link.username || 'Learner',
          username: link.username || '',
          photoUrl: 'preset:tiger',
          cefrLevel: 'A0',
          totalXP: 0,
          xpLevel: 1,
          effectiveWeeklyXP: 0,
          effectiveStreak: 0,
          addedAt: link.addedAt || null,
        };
      })
    );

    resolved.sort((a, b) => compareFriendEntries(a, b));
    return resolved;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/friends`);
    return [];
  }
}

export async function updateUserPresence(uid, online) {
  const currentUser = auth.currentUser;
  if (!uid || !currentUser || currentUser.uid !== uid || !currentUser.emailVerified) {
    return;
  }
  try {
    await updateDoc(doc(db, 'leaderboard', uid), {
      isOnline: Boolean(online),
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore transient offline, pagehide, or missing doc errors during presence updates
  }
}

export function subscribeToUserProfile(targetUid, onUpdate) {
  if (!auth.currentUser || !targetUid || typeof onUpdate !== 'function') {
    return () => {};
  }
  const ref = doc(db, 'leaderboard', targetUid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      onUpdate(enrichPublicEntry(snap.id, snap.data(), getCurrentWeekKey()));
    },
    (error) => {
      if (auth.currentUser) {
        console.warn('Profile presence listener error:', error?.message || error);
      }
    }
  );
}

export function subscribeToFriendsPresence(friendUids, onEntryUpdate) {
  if (!auth.currentUser || !Array.isArray(friendUids) || typeof onEntryUpdate !== 'function') {
    return () => {};
  }
  const uniqueUids = Array.from(new Set(friendUids.filter(Boolean))).slice(0, 30);
  if (uniqueUids.length === 0) return () => {};

  const unsubs = uniqueUids.map((friendUid) =>
    onSnapshot(
      doc(db, 'leaderboard', friendUid),
      (snap) => {
        if (!snap.exists()) return;
        onEntryUpdate(friendUid, enrichPublicEntry(snap.id, snap.data(), getCurrentWeekKey()));
      },
      (error) => {
        if (auth.currentUser) {
          console.warn('Friend presence listener error:', error?.message || error);
        }
      }
    )
  );

  return () => {
    unsubs.forEach((unsub) => unsub());
  };
}

export async function addFriendByProfile(currentUser, targetEntry) {
  if (!currentUser?.uid) throw new Error('Must be signed in to add friends.');
  const friendUid = targetEntry?.uid || targetEntry?.id;
  if (!friendUid) throw new Error('Invalid user profile.');
  if (friendUid === currentUser.uid) throw new Error('You cannot add yourself as a friend.');

  const rawHandle = normalizeUsernameInput(targetEntry.username || '');
  const safeUsername = isValidUsernameFormat(rawHandle)
    ? rawHandle
    : buildCandidateUsername('friend', friendUid, 1);

  const friendDocRef = doc(db, 'users', currentUser.uid, 'friends', friendUid);
  try {
    await setDoc(friendDocRef, {
      uid: currentUser.uid,
      friendUid,
      username: safeUsername,
      addedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${currentUser.uid}/friends/${friendUid}`);
  }

  return {
    ...targetEntry,
    uid: friendUid,
    id: friendUid,
  };
}

export async function removeFriend(currentUid, friendUid) {
  if (!currentUid || !friendUid) return;
  try {
    await deleteDoc(doc(db, 'users', currentUid, 'friends', friendUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${currentUid}/friends/${friendUid}`);
  }
}
