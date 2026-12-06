import { FOUNDATIONS_CHAPTERS, FOUNDATIONS_COUNT } from './data/foundationsData';

export const KOREAN_VOICES = [
  { id: 'SunHi', label: 'SunHi · Edge Neural Female (Free)' },
  { id: 'InJoon', label: 'InJoon · Edge Neural Male (Free)' },
  { id: 'TikTokKR', label: 'TikTok Neural · Female (Free)' },
  { id: 'TikTokMale', label: 'TikTok Neural · Male (Free)' },
  { id: 'Kore', label: 'Gemini Kore (Quota Permitting)' },
  { id: 'browser', label: 'Device Voice' },
];

export function getPreferredVoice() {
  try {
    const saved = localStorage.getItem('koreanVoice');
    if (saved && KOREAN_VOICES.some((v) => v.id === saved)) {
      return saved;
    }
    if (saved && ['GoogleKR', 'Zephyr', 'Puck', 'Charon', 'Fenrir'].includes(saved)) {
      return 'SunHi';
    }
  } catch {
    // ignore storage errors
  }
  return 'SunHi';
}

export function setPreferredVoice(voiceId) {
  const valid = KOREAN_VOICES.some((v) => v.id === voiceId) ? voiceId : 'SunHi';
  try {
    localStorage.setItem('koreanVoice', valid);
  } catch {
    // ignore storage errors
  }
  return valid;
}

const MAX_CLIENT_AUDIO_CACHE = 250;
const ttsBlobUrlCache = new Map();
let activeAudio = null;
let activeUtterance = null;
let browserSpeakTimer = null;
let activeSpeechAbort = null;
let speechRequestCounter = 0;
let clientTtsCooldownUntil = 0;

const EXPECTED_SPEECH_ERRORS = new Set([
  'interrupted',
  'canceled',
  'not-allowed',
  'audio-busy',
  'synthesis-unavailable',
  'synthesis-failed',
  'language-unavailable',
  'voice-unavailable',
]);

async function isPlayableAudioBlob(blob) {
  try {
    if (!blob || blob.size <= 44) return false;
    const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
    if (header.length < 12) return false;
    // RIFF....WAVE
    if (
      header[0] === 0x52 &&
      header[1] === 0x49 &&
      header[2] === 0x46 &&
      header[3] === 0x46 &&
      header[8] === 0x57 &&
      header[9] === 0x41 &&
      header[10] === 0x56 &&
      header[11] === 0x45
    ) {
      return true;
    }
    // ID3 (MP3) or MP3 frame sync or OggS
    if (header[0] === 0x49 && header[1] === 0x44 && header[2] === 0x33) return true;
    if (header[0] === 0xff && (header[1] & 0xe0) === 0xe0) return true;
    if (header[0] === 0x4f && header[1] === 0x67 && header[2] === 0x67 && header[3] === 0x53) return true;
    return false;
  } catch {
    return false;
  }
}

function normalizeAudioBlob(blob) {
  if (!blob) return null;
  if (blob.type && blob.type.toLowerCase().startsWith('audio/')) {
    return blob;
  }
  return new Blob([blob], { type: 'audio/wav' });
}

function setClientAudioCache(key, objectUrl) {
  if (ttsBlobUrlCache.has(key)) {
    ttsBlobUrlCache.delete(key);
  } else if (ttsBlobUrlCache.size >= MAX_CLIENT_AUDIO_CACHE) {
    const oldestKey = ttsBlobUrlCache.keys().next().value;
    if (oldestKey !== undefined) {
      const oldUrl = ttsBlobUrlCache.get(oldestKey);
      if (oldUrl) URL.revokeObjectURL(oldUrl);
      ttsBlobUrlCache.delete(oldestKey);
    }
  }
  ttsBlobUrlCache.set(key, objectUrl);
}

let cachedKoreanVoices = [];

function refreshKoreanSpeechVoices() {
  if (typeof window === 'undefined' || !window.speechSynthesis) return [];
  const voices = window.speechSynthesis.getVoices() || [];
  cachedKoreanVoices = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith('ko'));
  return cachedKoreanVoices;
}

if (typeof window !== 'undefined' && window.speechSynthesis) {
  refreshKoreanSpeechVoices();
  window.speechSynthesis.addEventListener?.('voiceschanged', refreshKoreanSpeechVoices);
}

function pickBestKoreanSpeechVoice() {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null;
  const koreanVoices = refreshKoreanSpeechVoices();
  if (koreanVoices.length === 0) return null;

  const preferredPatterns = [
    /google/i,
    /sunhi/i,
    /injoon/i,
    /yuna/i,
    /sora/i,
    /natural/i,
    /online/i,
  ];
  for (const pattern of preferredPatterns) {
    const match = koreanVoices.find((v) => pattern.test(v.name || ''));
    if (match) return match;
  }
  return koreanVoices[0];
}

function clearBrowserSpeechState() {
  if (browserSpeakTimer !== null) {
    window.clearTimeout(browserSpeakTimer);
    browserSpeakTimer = null;
  }
  if (activeUtterance) {
    activeUtterance.onend = null;
    activeUtterance.onerror = null;
    activeUtterance = null;
  }
}

function speakWithBrowserVoice(text, rate = 0.95, reqId = speechRequestCounter) {
  try {
    if (
      typeof window === 'undefined' ||
      !window.speechSynthesis ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      return;
    }

    const synth = window.speechSynthesis;
    const wasBusy = Boolean(synth.speaking || synth.pending);
    clearBrowserSpeechState();
    if (wasBusy) {
      synth.cancel();
    }

    const startUtterance = () => {
      browserSpeakTimer = null;
      if (reqId !== speechRequestCounter) return;
      try {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'ko-KR';
        utterance.rate = Math.min(Math.max(Number(rate) || 0.95, 0.5), 2);
        const bestVoice = pickBestKoreanSpeechVoice();
        if (bestVoice) {
          utterance.voice = bestVoice;
        }

        utterance.onend = () => {
          if (activeUtterance === utterance) {
            activeUtterance = null;
          }
        };

        utterance.onerror = (event) => {
          if (activeUtterance === utterance) {
            activeUtterance = null;
          }
          const code = event && typeof event.error === 'string' ? event.error : '';
          if (reqId !== speechRequestCounter || EXPECTED_SPEECH_ERRORS.has(code)) {
            return;
          }
          console.warn('Browser speech synthesis unavailable:', code || 'unknown');
        };

        activeUtterance = utterance;
        synth.speak(utterance);
      } catch (innerErr) {
        activeUtterance = null;
        console.warn('Browser speech synthesis skipped:', innerErr);
      }
    };

    if (wasBusy) {
      // Defer slightly so Chromium's synchronous cancel() doesn't drop the new utterance
      browserSpeakTimer = window.setTimeout(startUtterance, 40);
    } else {
      startUtterance();
    }
  } catch (err) {
    console.warn('speakWithBrowserVoice() skipped:', err);
  }
}

export function stopSpeaking() {
  speechRequestCounter += 1;
  if (activeSpeechAbort) {
    activeSpeechAbort.abort();
    activeSpeechAbort = null;
  }
  if (activeAudio) {
    try {
      activeAudio.onended = null;
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // ignore audio pause errors
    }
    activeAudio = null;
  }
  try {
    clearBrowserSpeechState();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
    }
  } catch {
    // ignore
  }
}

function playCachedUrl(url, rate, reqId, fallbackText, revokeAfterPlay = false) {
  if (reqId !== speechRequestCounter) {
    if (revokeAfterPlay) URL.revokeObjectURL(url);
    return;
  }
  const audio = new Audio(url);
  const numericRate = Number(rate);
  audio.playbackRate =
    !Number.isFinite(numericRate) || (numericRate >= 0.92 && numericRate <= 1.03)
      ? 1.0
      : Math.min(Math.max(numericRate, 0.7), 1.35);
  audio.onended = () => {
    if (activeAudio === audio) {
      activeAudio = null;
    }
    if (revokeAfterPlay) {
      URL.revokeObjectURL(url);
    }
  };
  activeAudio = audio;
  audio.play().catch((err) => {
    if (activeAudio === audio) {
      activeAudio = null;
    }
    if (revokeAfterPlay) {
      URL.revokeObjectURL(url);
    }
    if (reqId !== speechRequestCounter) return;
    const errName = err instanceof Error ? err.name : '';
    if (errName === 'AbortError' || errName === 'NotAllowedError') {
      // Autoplay blocked before user gesture or aborted intentionally; do not trigger speechSynthesis fallback
      return;
    }
    speakWithBrowserVoice(fallbackText, rate, reqId);
  });
}

const BROWSER_TTS_CACHE_NAME = 'korean-tts-v1';
let browserTtsCachePromise = null;

function getBrowserTtsCache() {
  if (typeof window === 'undefined' || !('caches' in window)) return null;
  if (!browserTtsCachePromise) {
    browserTtsCachePromise = window.caches.open(BROWSER_TTS_CACHE_NAME).catch(() => {
      browserTtsCachePromise = null;
      return null;
    });
  }
  return browserTtsCachePromise;
}

function hashCacheKey(str) {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < str.length; i += 1) {
    const c = str.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}_${str.length}`;
}

function getBrowserCacheUrl(cacheKey) {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/_tts_cache/${hashCacheKey(cacheKey)}.wav`;
}

async function readBrowserPersistentCache(cacheKey) {
  try {
    const cache = await getBrowserTtsCache();
    if (!cache) return null;
    const url = getBrowserCacheUrl(cacheKey);
    const match = await cache.match(url);
    if (!match) return null;
    const rawBlob = await match.blob();
    if (!(await isPlayableAudioBlob(rawBlob))) {
      await cache.delete(url).catch(() => undefined);
      return null;
    }
    return normalizeAudioBlob(rawBlob);
  } catch {
    return null;
  }
}

async function writeBrowserPersistentCache(cacheKey, audioBlob) {
  try {
    const cache = await getBrowserTtsCache();
    if (!cache) return;
    await cache.put(
      getBrowserCacheUrl(cacheKey),
      new Response(audioBlob, {
        headers: { 'Content-Type': audioBlob.type || 'audio/wav' },
      })
    );
  } catch {
    // Ignore quota or private-mode cache errors
  }
}

export async function speak(text, rate = 0.95) {
  const cleanText = typeof text === 'string' ? text.trim() : '';
  if (!cleanText) return;

  stopSpeaking();
  const reqId = speechRequestCounter;
  const voiceName = getPreferredVoice();

  if (voiceName === 'browser') {
    speakWithBrowserVoice(cleanText, rate, reqId);
    return;
  }

  const cacheKey = `${voiceName}|${cleanText}`;
  const cachedUrl = ttsBlobUrlCache.get(cacheKey);
  if (cachedUrl) {
    // Refresh LRU order
    ttsBlobUrlCache.delete(cacheKey);
    ttsBlobUrlCache.set(cacheKey, cachedUrl);
    playCachedUrl(cachedUrl, rate, reqId, cleanText);
    return;
  }

  // Check persistent browser Cache Storage across page reloads
  const persistedBlob = await readBrowserPersistentCache(cacheKey);
  if (reqId !== speechRequestCounter) return;
  if (persistedBlob) {
    const objectUrl = URL.createObjectURL(persistedBlob);
    setClientAudioCache(cacheKey, objectUrl);
    playCachedUrl(objectUrl, rate, reqId, cleanText);
    return;
  }

  if (Date.now() < clientTtsCooldownUntil) {
    speakWithBrowserVoice(cleanText, rate, reqId);
    return;
  }

  const controller = new AbortController();
  activeSpeechAbort = controller;

  try {
    const response = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: cleanText, voiceName }),
      signal: controller.signal,
    });

    if (reqId !== speechRequestCounter) return;

    if (!response.ok) {
      if (response.status === 429) {
        clientTtsCooldownUntil = Date.now() + 25000;
      } else if (response.status === 503) {
        clientTtsCooldownUntil = Date.now() + 10000;
      }
      speakWithBrowserVoice(cleanText, rate, reqId);
      return;
    }

    const rawBlob = await response.blob();
    if (reqId !== speechRequestCounter) return;

    if (!(await isPlayableAudioBlob(rawBlob))) {
      speakWithBrowserVoice(cleanText, rate, reqId);
      return;
    }

    const isFallback = response.headers.get('X-TTS-Fallback') === '1';
    const audioBlob = normalizeAudioBlob(rawBlob);
    const objectUrl = URL.createObjectURL(audioBlob);
    if (!isFallback) {
      void writeBrowserPersistentCache(cacheKey, audioBlob);
      setClientAudioCache(cacheKey, objectUrl);
      playCachedUrl(objectUrl, rate, reqId, cleanText, false);
    } else {
      playCachedUrl(objectUrl, rate, reqId, cleanText, true);
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return;
    }
    if (reqId === speechRequestCounter) {
      speakWithBrowserVoice(cleanText, rate, reqId);
    }
  } finally {
    if (activeSpeechAbort === controller) {
      activeSpeechAbort = null;
    }
  }
}

export function colorizeBreakdown(breakdown) {
  const colorMap = {
    topic_particle: 'text-amber-400',
    subject_particle: 'text-cyan-400',
    object_particle: 'text-cyan-400',
    location_particle: 'text-violet-400',
    verb_stem: 'text-emerald-400',
    tense_ending: 'text-emerald-400',
    noun: 'text-text',
    verb: 'text-text',
    copula: 'text-text',
    syllable: 'text-text',
    hanja: 'text-yellow-600',
  };

  return breakdown.map((item, idx) => ({
    ...item,
    color: colorMap[item.type] || 'text-text',
  }));
}

export function saveProgress(chapterId, cardId, result) {
  const progress = JSON.parse(localStorage.getItem('progress') || '{}');
  if (!progress[chapterId]) {
    progress[chapterId] = { cards: {}, stats: {} };
  }
  progress[chapterId].cards[cardId] = {
    ...result,
    timestamp: Date.now(),
  };
  localStorage.setItem('progress', JSON.stringify(progress));
}

export function loadProgress(chapterId) {
  const progress = JSON.parse(localStorage.getItem('progress') || '{}');
  return progress[chapterId] || null;
}

export function getAllWords() {
  const progress = JSON.parse(localStorage.getItem('progress') || '{}');
  return progress;
}

// ===== NON-STACKING WORD XP, ADAPTIVE DAY-1 POT & EXPONENTIAL SRS =====

export const XP_TIERS = {
  NEW: 0,
  EXPOSURE: 2,
  FIRST_RECALL: 5,
  LEARNED: 20,      // 1d SRS
  SRS_2D: 35,       // 2d–3d SRS
  SRS_4D: 60,       // 4d–6d SRS
  PURPLE_LOT: 100,  // 7d–15d Purple Milestone
  SRS_16D: 175,     // 16d–29d Purple Milestone
  GOLD_LOT: 250,    // 30d–59d Legendary Milestone
  MONTH_LOT: 250,   // alias for backwards compatibility
  ASCENDANT: 500,   // 60d+ Red Ascendant
};

export const FOUNDATION_ASCENDANT_INTERVAL_DAYS = 21;

export const FOUNDATION_XP_TIERS = {
  NEW: 0,
  STUDIED: 5,       // Card studied / audio practiced
  LEARNED: 20,      // Quiz passed -> 1d Foundation SRS
  SRS_3D: 75,       // 3d–6d Foundation SRS
  PURPLE_LOT: 150,  // 7d–20d Foundation Purple
  ASCENDANT: 500,   // 21d+ Foundation Ascendant
};

export const REQUIRED_RECALL_STREAK = 5;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const SEVEN_DAYS_MS = 7 * DAY_MS;
export const THIRTY_DAYS_MS = 30 * DAY_MS;
export const SIXTY_DAYS_MS = 60 * DAY_MS;
export const ASCENDANT_INTERVAL_DAYS = 60;
export const DEFAULT_SRS_EASE = 2.0;
export const MIN_SRS_EASE = 1.3;
export const MAX_SRS_EASE = 2.8;
export const MAX_WORD_XP = 500;
export const MAX_VOCAB_WORDS = 5752;
export const DEFAULT_TOTAL_VOCAB_WORDS = 5494;
export const DEFAULT_FOUNDATIONS_COUNT = FOUNDATIONS_COUNT;
export const DEFAULT_TOTAL_CURRICULUM_ITEMS = DEFAULT_TOTAL_VOCAB_WORDS + DEFAULT_FOUNDATIONS_COUNT;
export const TOTAL_XP_MAX = MAX_VOCAB_WORDS * MAX_WORD_XP; // 2,876,000

const WORD_STATES_KEY = 'wordStates';

export function isFoundationId(id) {
  return typeof id === 'string' && id.startsWith('fnd_');
}

function dispatchProgressUpdated() {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('vocab-progress-updated'));
  }
}

function clampEase(val) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return DEFAULT_SRS_EASE;
  return Math.min(MAX_SRS_EASE, Math.max(MIN_SRS_EASE, Number(val.toFixed(2))));
}

export function isKnownLot(lot) {
  return lot === 'learned_words' || lot === 'month_lot' || lot === 'ascendant';
}

export function isWordKnownState(state) {
  if (!state) return false;
  return isKnownLot(state.lot) || (state.xp || 0) >= XP_TIERS.LEARNED;
}

export function normalizeWordState(raw, fallbackNow = Date.now(), itemId = '') {
  if (!raw || typeof raw !== 'object') {
    return {
      xp: 0,
      maxClaimedXP: 0,
      streak: 0,
      lot: 'learning',
      unlockAt: 0,
      intervalDays: 0,
      ease: DEFAULT_SRS_EASE,
      reps: 0,
      status: 'new',
      updatedAt: 0,
    };
  }

  let xp = typeof raw.xp === 'number' ? Math.min(Math.max(Math.round(raw.xp), 0), MAX_WORD_XP) : 0;
  let lot = ['learning', 'learned_words', 'month_lot', 'ascendant'].includes(raw.lot)
    ? raw.lot
    : 'learning';
  let streak = typeof raw.streak === 'number' ? Math.max(0, Math.round(raw.streak)) : 0;
  let unlockAt = typeof raw.unlockAt === 'number' && raw.unlockAt > 0 ? Math.round(raw.unlockAt) : 0;
  let intervalDays = typeof raw.intervalDays === 'number' && raw.intervalDays > 0
    ? Math.max(1, Math.round(raw.intervalDays))
    : 0;
  const ease = clampEase(raw.ease);
  let reps = typeof raw.reps === 'number' && raw.reps >= 0 ? Math.round(raw.reps) : 0;
  let status = typeof raw.status === 'string' ? raw.status : 'new';
  const maxClaimedXP = Math.min(
    Math.max(typeof raw.maxClaimedXP === 'number' ? Math.round(raw.maxClaimedXP) : 0, xp),
    MAX_WORD_XP
  );
  const updatedAt = typeof raw.updatedAt === 'number' ? Math.round(raw.updatedAt) : fallbackNow;

  // Foundation items follow a practical 1d -> 3d -> 7d -> 21d Ascendant mastery curve
  if (isFoundationId(itemId)) {
    if (xp >= FOUNDATION_XP_TIERS.ASCENDANT || lot === 'ascendant' || intervalDays >= FOUNDATION_ASCENDANT_INTERVAL_DAYS) {
      xp = FOUNDATION_XP_TIERS.ASCENDANT;
      lot = 'ascendant';
      status = 'ascendant';
      unlockAt = 0;
      intervalDays = Math.max(intervalDays, FOUNDATION_ASCENDANT_INTERVAL_DAYS);
      streak = Math.max(streak, REQUIRED_RECALL_STREAK);
      reps = Math.max(reps, 1);
    } else if (xp >= FOUNDATION_XP_TIERS.LEARNED || lot === 'learned_words' || lot === 'month_lot' || intervalDays >= 1) {
      if (intervalDays === 0) {
        if (xp >= FOUNDATION_XP_TIERS.PURPLE_LOT) intervalDays = 7;
        else if (xp >= FOUNDATION_XP_TIERS.SRS_3D) intervalDays = 3;
        else intervalDays = 1;
      }

      let minTierXP = FOUNDATION_XP_TIERS.LEARNED;
      if (intervalDays >= 7) minTierXP = FOUNDATION_XP_TIERS.PURPLE_LOT;
      else if (intervalDays >= 3) minTierXP = FOUNDATION_XP_TIERS.SRS_3D;

      xp = Math.max(xp, minTierXP);
      lot = 'learned_words';
      status = intervalDays >= 7 || xp >= FOUNDATION_XP_TIERS.PURPLE_LOT ? 'purple' : 'learned';
      streak = Math.max(streak, REQUIRED_RECALL_STREAK);
      reps = Math.max(reps, 1);
    } else if (xp > 0) {
      xp = Math.max(xp, FOUNDATION_XP_TIERS.STUDIED);
      lot = 'learning';
      status = 'learning';
      unlockAt = 0;
      intervalDays = 0;
    } else {
      lot = 'learning';
      status = 'new';
      unlockAt = 0;
      intervalDays = 0;
    }

    return {
      xp,
      maxClaimedXP,
      streak,
      lot,
      unlockAt,
      intervalDays,
      ease,
      reps,
      status,
      updatedAt,
    };
  }

  // Enforce tier-lot-interval consistency for regular vocabulary
  if (xp >= XP_TIERS.ASCENDANT || lot === 'ascendant' || intervalDays >= ASCENDANT_INTERVAL_DAYS) {
    xp = XP_TIERS.ASCENDANT;
    lot = 'ascendant';
    status = 'ascendant';
    unlockAt = 0;
    intervalDays = Math.max(intervalDays, ASCENDANT_INTERVAL_DAYS);
    streak = Math.max(streak, REQUIRED_RECALL_STREAK);
    reps = Math.max(reps, 1);
  } else if (xp >= XP_TIERS.GOLD_LOT || lot === 'month_lot' || intervalDays >= 30) {
    intervalDays = Math.max(intervalDays, 30);
    xp = Math.max(xp, XP_TIERS.GOLD_LOT);
    lot = 'month_lot';
    status = 'monthly';
    streak = Math.max(streak, REQUIRED_RECALL_STREAK);
    reps = Math.max(reps, 1);
  } else if (xp >= XP_TIERS.LEARNED || lot === 'learned_words' || intervalDays >= 1) {
    // Preserve existing interval if migrating or recovering from a lapse
    if (intervalDays === 0) {
      if (xp >= XP_TIERS.SRS_16D) intervalDays = 16;
      else if (xp >= XP_TIERS.PURPLE_LOT) intervalDays = 7;
      else if (xp >= XP_TIERS.SRS_4D) intervalDays = 4;
      else if (xp >= XP_TIERS.SRS_2D) intervalDays = 2;
      else intervalDays = 1;
    }

    let minTierXP = XP_TIERS.LEARNED;
    if (intervalDays >= 16) minTierXP = XP_TIERS.SRS_16D;
    else if (intervalDays >= 7) minTierXP = XP_TIERS.PURPLE_LOT;
    else if (intervalDays >= 4) minTierXP = XP_TIERS.SRS_4D;
    else if (intervalDays >= 2) minTierXP = XP_TIERS.SRS_2D;

    xp = Math.max(xp, minTierXP);
    status = intervalDays >= 7 || xp >= XP_TIERS.PURPLE_LOT ? 'purple' : 'learned';
    lot = 'learned_words';
    streak = Math.max(streak, REQUIRED_RECALL_STREAK);
  } else if (xp >= XP_TIERS.FIRST_RECALL) {
    xp = XP_TIERS.FIRST_RECALL;
    lot = 'learning';
    status = 'learning';
    unlockAt = 0;
    intervalDays = 0;
  } else if (xp > 0) {
    xp = XP_TIERS.EXPOSURE;
    lot = 'learning';
    status = 'exposed';
    unlockAt = 0;
    intervalDays = 0;
  } else {
    lot = 'learning';
    status = 'new';
    unlockAt = 0;
    intervalDays = 0;
  }

  return {
    xp,
    maxClaimedXP,
    streak,
    lot,
    unlockAt,
    intervalDays,
    ease,
    reps,
    status,
    updatedAt,
  };
}

function buildStateFromLegacyXP(xpValue, now = Date.now(), itemId = '') {
  const xp = typeof xpValue === 'number' ? Math.min(Math.max(Math.round(xpValue), 0), MAX_WORD_XP) : 0;
  if (isFoundationId(itemId)) {
    if (xp >= FOUNDATION_XP_TIERS.ASCENDANT) {
      return normalizeWordState({ xp: FOUNDATION_XP_TIERS.ASCENDANT, lot: 'ascendant', intervalDays: FOUNDATION_ASCENDANT_INTERVAL_DAYS, streak: REQUIRED_RECALL_STREAK, updatedAt: now }, now, itemId);
    }
    if (xp >= FOUNDATION_XP_TIERS.PURPLE_LOT) {
      return normalizeWordState({ xp: FOUNDATION_XP_TIERS.PURPLE_LOT, lot: 'learned_words', intervalDays: 7, streak: REQUIRED_RECALL_STREAK, unlockAt: now + SEVEN_DAYS_MS, updatedAt: now }, now, itemId);
    }
    if (xp >= FOUNDATION_XP_TIERS.SRS_3D) {
      return normalizeWordState({ xp: FOUNDATION_XP_TIERS.SRS_3D, lot: 'learned_words', intervalDays: 3, streak: REQUIRED_RECALL_STREAK, unlockAt: now + 3 * DAY_MS, updatedAt: now }, now, itemId);
    }
    if (xp >= FOUNDATION_XP_TIERS.LEARNED) {
      return normalizeWordState({ xp: FOUNDATION_XP_TIERS.LEARNED, lot: 'learned_words', intervalDays: 1, streak: REQUIRED_RECALL_STREAK, unlockAt: now + DAY_MS, updatedAt: now }, now, itemId);
    }
    if (xp > 0) {
      return normalizeWordState({ xp: FOUNDATION_XP_TIERS.STUDIED, lot: 'learning', streak: 1, updatedAt: now }, now, itemId);
    }
    return normalizeWordState(null, now, itemId);
  }
  if (xp >= XP_TIERS.ASCENDANT) {
    return normalizeWordState({ xp: XP_TIERS.ASCENDANT, lot: 'ascendant', intervalDays: ASCENDANT_INTERVAL_DAYS, streak: REQUIRED_RECALL_STREAK, updatedAt: now }, now);
  }
  if (xp >= XP_TIERS.GOLD_LOT) {
    return normalizeWordState({ xp: XP_TIERS.GOLD_LOT, lot: 'month_lot', intervalDays: 30, streak: REQUIRED_RECALL_STREAK, unlockAt: now + THIRTY_DAYS_MS, updatedAt: now }, now);
  }
  if (xp >= XP_TIERS.PURPLE_LOT) {
    return normalizeWordState({ xp: XP_TIERS.PURPLE_LOT, lot: 'learned_words', intervalDays: 7, streak: REQUIRED_RECALL_STREAK, unlockAt: now + SEVEN_DAYS_MS, updatedAt: now }, now);
  }
  if (xp >= XP_TIERS.LEARNED) {
    return normalizeWordState({ xp: XP_TIERS.LEARNED, lot: 'learned_words', intervalDays: 1, streak: REQUIRED_RECALL_STREAK, unlockAt: now + DAY_MS, updatedAt: now }, now);
  }
  if (xp >= XP_TIERS.FIRST_RECALL) {
    return normalizeWordState({ xp: XP_TIERS.FIRST_RECALL, lot: 'learning', streak: 1, updatedAt: now }, now);
  }
  if (xp > 0) {
    return normalizeWordState({ xp: XP_TIERS.EXPOSURE, lot: 'learning', streak: 0, updatedAt: now }, now);
  }
  return normalizeWordState(null, now);
}

let cachedWordStatesRaw = null;
let cachedWordStatesMap = null;

export function loadWordStates() {
  const raw = localStorage.getItem(WORD_STATES_KEY) || '';
  if (cachedWordStatesMap !== null && cachedWordStatesRaw === raw) {
    return { ...cachedWordStatesMap };
  }

  const now = Date.now();
  let states = {};
  try {
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [id, entry] of Object.entries(parsed)) {
          if (entry && typeof entry === 'object') {
            states[id] = normalizeWordState(entry, now, id);
          }
        }
      }
    }
  } catch {
    states = {};
  }

  // Backfill any legacy entries from vocabXP or masteredWords that aren't in wordStates yet
  let backfilled = false;
  try {
    const legacyXP = JSON.parse(localStorage.getItem('vocabXP') || '{}');
    if (legacyXP && typeof legacyXP === 'object') {
      for (const [id, xp] of Object.entries(legacyXP)) {
        if (!states[id] && typeof xp === 'number' && xp > 0) {
          states[id] = buildStateFromLegacyXP(xp, now, id);
          backfilled = true;
        }
      }
    }
  } catch {
    // ignore corrupt legacy vocabXP
  }

  try {
    const legacyMastered = JSON.parse(localStorage.getItem('masteredWords') || '[]');
    if (Array.isArray(legacyMastered)) {
      for (const id of legacyMastered) {
        if (typeof id === 'string' && (!states[id] || states[id].xp < XP_TIERS.LEARNED)) {
          states[id] = buildStateFromLegacyXP(XP_TIERS.LEARNED, now, id);
          backfilled = true;
        }
      }
    }
  } catch {
    // ignore corrupt legacy masteredWords
  }

  if (backfilled) {
    persistWordStatesInternal(states, false);
  } else {
    cachedWordStatesRaw = raw;
    cachedWordStatesMap = states;
  }

  return { ...states };
}

function isFastNormalizedState(s) {
  return (
    s &&
    typeof s === 'object' &&
    typeof s.xp === 'number' &&
    typeof s.lot === 'string' &&
    typeof s.status === 'string' &&
    typeof s.intervalDays === 'number' &&
    typeof s.ease === 'number'
  );
}

function persistWordStatesInternal(states, emitEvent = true) {
  const vocabXP = {};
  const mastered = [];
  const normalizedMap = {};

  for (const [wordId, rawState] of Object.entries(states || {})) {
    const s = isFastNormalizedState(rawState) ? rawState : normalizeWordState(rawState, Date.now(), wordId);
    normalizedMap[wordId] = s;
    if (s.xp > 0) {
      vocabXP[wordId] = s.xp;
    }
    if (isWordKnownState(s)) {
      mastered.push(wordId);
    }
  }

  const serialized = JSON.stringify(normalizedMap);
  localStorage.setItem(WORD_STATES_KEY, serialized);
  localStorage.setItem('vocabXP', JSON.stringify(vocabXP));
  localStorage.setItem('masteredWords', JSON.stringify(mastered));
  cachedWordStatesRaw = serialized;
  cachedWordStatesMap = normalizedMap;

  if (emitEvent) {
    dispatchProgressUpdated();
  }
}

export function saveWordStates(states) {
  persistWordStatesInternal(states, true);
}

export function getWordState(wordId, statesMap = null) {
  if (!wordId) return normalizeWordState(null);
  const states = statesMap || loadWordStates();
  const entry = states[wordId];
  if (!entry) return normalizeWordState(null, Date.now(), wordId);
  return isFastNormalizedState(entry) ? entry : normalizeWordState(entry, Date.now(), wordId);
}

export function isWordInLot(wordId, statesMap = null) {
  if (!wordId) return false;
  const s = getWordState(wordId, statesMap);
  return isKnownLot(s.lot);
}

/**
 * 1. First Exposure (Read / Initial View / Card Reveal):
 * Awards 2 XP once (0 -> 2). Repeating awards 0 XP.
 */
export function recordWordExposure(wordId, now = Date.now()) {
  if (!wordId) return { delta: 0, xp: 0, state: normalizeWordState(null) };
  const states = loadWordStates();
  const prev = getWordState(wordId, states);

  if (prev.xp >= XP_TIERS.EXPOSURE || isKnownLot(prev.lot)) {
    return { delta: 0, xp: prev.xp, state: prev };
  }

  const prevXP = prev.xp || 0;
  const targetXP = XP_TIERS.EXPOSURE;
  const delta = Math.max(0, targetXP - prevXP);
  const weeklyDelta = Math.max(0, targetXP - Math.max(prevXP, prev.maxClaimedXP || 0));

  const nextState = normalizeWordState(
    {
      ...prev,
      xp: targetXP,
      maxClaimedXP: Math.max(prev.maxClaimedXP || 0, targetXP),
      lot: 'learning',
      status: 'exposed',
      unlockAt: 0,
      updatedAt: now,
    },
    now,
    wordId
  );

  states[wordId] = nextState;
  persistWordStatesInternal(states, false);
  recordDailyActivity({ emitEvent: false });
  if (weeklyDelta > 0) {
    addWeeklyXPDelta(weeklyDelta, { emitEvent: false });
  }
  dispatchProgressUpdated();

  return { delta, xp: nextState.xp, state: nextState };
}

/**
 * Computes what happens for each of the 4 ratings inside the Day-1 Pot:
 * - 'miss' (1 · Forgot): resets pot streak to 0
 * - 'hard' (2 · Hard):   +1 point (needs all 5 reps -> 1d with 1.75x ease)
 * - 'ok'   (3 · Good):   +2 points (3 hits to graduate -> 1d with 2.0x ease)
 * - 'easy' / 'instant' (4 · Easy): +3 points (2 hits to graduate -> 3d with 2.3x ease, skips 1d & 2d!)
 */
export function previewLearningOutcome(prevRaw, quality) {
  const prev = normalizeWordState(prevRaw);
  const normalizedQuality = quality === 'instant' ? 'easy' : quality;

  if (normalizedQuality === 'miss') {
    return {
      nextStreak: 0,
      graduated: false,
      startIntervalDays: 0,
      startEase: clampEase(prev.ease - 0.1),
      label: 'Reset 0/5',
    };
  }

  let stepPoints = 2;
  let startIntervalDays = 1;
  let startEase = DEFAULT_SRS_EASE;

  if (normalizedQuality === 'hard') {
    stepPoints = 1;
    startIntervalDays = 1;
    startEase = 1.75;
  } else if (normalizedQuality === 'easy') {
    stepPoints = 3;
    startIntervalDays = 3;
    startEase = 2.3;
  }

  const nextStreak = Math.min(REQUIRED_RECALL_STREAK, (prev.streak || 0) + stepPoints);
  const graduated = nextStreak >= REQUIRED_RECALL_STREAK;

  return {
    nextStreak,
    graduated,
    startIntervalDays: graduated ? startIntervalDays : 0,
    startEase,
    label: graduated ? `Known · ${startIntervalDays}d` : `${nextStreak}/${REQUIRED_RECALL_STREAK}`,
  };
}

/**
 * 2. Active Day-1 Pot Recall ('miss' | 'hard' | 'ok' | 'easy' | 'instant'):
 * - Words already graduated into SRS lots earn 0 XP here.
 * - Hard = +1 (5 reps), Good = +2 (3 reps), Easy = +3 (2 reps, skips straight to 3d).
 */
export function recordLearningRecall(wordId, quality, now = Date.now()) {
  if (!wordId) {
    return { delta: 0, xp: 0, state: normalizeWordState(null), promotedToLot: null };
  }

  const states = loadWordStates();
  const prev = getWordState(wordId, states);

  // Words already graduated to SRS lots cannot be farmed in active learning mode
  if (isKnownLot(prev.lot) || prev.xp >= XP_TIERS.LEARNED) {
    return { delta: 0, xp: prev.xp, state: prev, promotedToLot: null };
  }

  const outcome = previewLearningOutcome(prev, quality);

  if (quality === 'miss') {
    const nextState = normalizeWordState(
      {
        ...prev,
        streak: 0,
        lot: 'learning',
        ease: outcome.startEase,
        status: prev.xp >= XP_TIERS.EXPOSURE ? 'exposed' : 'new',
        unlockAt: 0,
        intervalDays: 0,
        updatedAt: now,
      },
      now
    );
    states[wordId] = nextState;
    persistWordStatesInternal(states, false);
    recordDailyActivity({ emitEvent: false });
    dispatchProgressUpdated();
    return { delta: 0, xp: nextState.xp, state: nextState, promotedToLot: null };
  }

  const prevXP = prev.xp || 0;
  const graduatedXP = outcome.startIntervalDays >= 2 ? XP_TIERS.SRS_2D : XP_TIERS.LEARNED;
  const targetXP = outcome.graduated
    ? Math.max(prevXP, graduatedXP)
    : Math.max(prevXP, XP_TIERS.FIRST_RECALL);

  const delta = Math.max(0, targetXP - prevXP);
  const weeklyDelta = Math.max(0, targetXP - Math.max(prevXP, prev.maxClaimedXP || 0));

  const nextState = normalizeWordState(
    {
      xp: targetXP,
      maxClaimedXP: Math.max(prev.maxClaimedXP || 0, targetXP),
      streak: outcome.nextStreak,
      lot: outcome.graduated ? 'learned_words' : 'learning',
      unlockAt: outcome.graduated ? now + outcome.startIntervalDays * DAY_MS : 0,
      intervalDays: outcome.graduated ? outcome.startIntervalDays : 0,
      ease: outcome.startEase,
      reps: outcome.graduated ? 1 : 0,
      status: outcome.graduated ? 'learned' : 'learning',
      updatedAt: now,
    },
    now
  );

  states[wordId] = nextState;
  persistWordStatesInternal(states, false);
  recordDailyActivity({ emitEvent: false });
  if (weeklyDelta > 0) {
    addWeeklyXPDelta(weeklyDelta, { emitEvent: false });
  }
  dispatchProgressUpdated();

  return {
    delta,
    xp: nextState.xp,
    state: nextState,
    promotedToLot: outcome.graduated ? 'learned_words' : null,
  };
}

/**
 * Manual toggle in Dictionary Cards / Vocab Library:
 * Marking Known places the word directly into SRS (1-day first check, 20 XP tier).
 * Unmarking resets active state while preserving maxClaimedXP so weeklyXP can never be farmed.
 */
export function setWordKnownDirect(wordId, shouldBeKnown, now = Date.now()) {
  if (!wordId) return { delta: 0, xp: 0, state: normalizeWordState(null) };
  const states = loadWordStates();
  const prev = getWordState(wordId, states);

  if (shouldBeKnown) {
    if (isWordKnownState(prev)) {
      return { delta: 0, xp: prev.xp, state: prev };
    }
    const prevXP = prev.xp || 0;
    const targetXP = XP_TIERS.LEARNED;
    const delta = Math.max(0, targetXP - prevXP);
    const weeklyDelta = Math.max(0, targetXP - Math.max(prevXP, prev.maxClaimedXP || 0));

    const nextState = normalizeWordState(
      {
        xp: targetXP,
        maxClaimedXP: Math.max(prev.maxClaimedXP || 0, targetXP),
        streak: Math.max(prev.streak || 0, REQUIRED_RECALL_STREAK),
        lot: 'learned_words',
        unlockAt: now + DAY_MS,
        intervalDays: 1,
        ease: DEFAULT_SRS_EASE,
        reps: 1,
        status: 'learned',
        updatedAt: now,
      },
      now,
      wordId
    );

    states[wordId] = nextState;
    persistWordStatesInternal(states, false);
    recordDailyActivity({ emitEvent: false });
    if (weeklyDelta > 0) {
      addWeeklyXPDelta(weeklyDelta, { emitEvent: false });
    }
    dispatchProgressUpdated();
    return { delta, xp: nextState.xp, state: nextState };
  }

  const nextState = {
    xp: 0,
    maxClaimedXP: prev.maxClaimedXP || prev.xp || 0,
    streak: 0,
    lot: 'learning',
    unlockAt: 0,
    intervalDays: 0,
    ease: DEFAULT_SRS_EASE,
    reps: 0,
    status: 'new',
    updatedAt: now,
  };
  states[wordId] = nextState;
  persistWordStatesInternal(states, true);
  return { delta: 0, xp: 0, state: nextState };
}

/**
 * Foundations Study Exposure:
 * Studying a Hangul letter or grammar card awards 5 XP once (0 -> 5).
 */
export function recordFoundationStudy(itemId, now = Date.now()) {
  if (!itemId || !isFoundationId(itemId)) {
    return { delta: 0, xp: 0, state: normalizeWordState(null) };
  }
  const states = loadWordStates();
  const prev = getWordState(itemId, states);

  if (prev.xp >= FOUNDATION_XP_TIERS.STUDIED || isWordKnownState(prev)) {
    return { delta: 0, xp: prev.xp, state: prev };
  }

  const prevXP = prev.xp || 0;
  const targetXP = FOUNDATION_XP_TIERS.STUDIED;
  const delta = Math.max(0, targetXP - prevXP);
  const weeklyDelta = Math.max(0, targetXP - Math.max(prevXP, prev.maxClaimedXP || 0));

  const nextState = normalizeWordState(
    {
      ...prev,
      xp: targetXP,
      maxClaimedXP: Math.max(prev.maxClaimedXP || 0, targetXP),
      streak: Math.max(prev.streak || 0, 1),
      lot: 'learning',
      status: 'learning',
      unlockAt: 0,
      intervalDays: 0,
      updatedAt: now,
    },
    now,
    itemId
  );

  states[itemId] = nextState;
  persistWordStatesInternal(states, false);
  recordDailyActivity({ emitEvent: false });
  if (weeklyDelta > 0) {
    addWeeklyXPDelta(weeklyDelta, { emitEvent: false });
  }
  dispatchProgressUpdated();

  return { delta, xp: nextState.xp, state: nextState };
}

/**
 * Foundations Check Completion:
 * Passing the interactive check graduates the Hangul/Grammar item directly into
 * the dedicated Foundations Review queue (20 XP, 1-day spacing, counts as Known).
 */
export function recordFoundationMastered(itemId, passed = true, now = Date.now()) {
  if (!itemId || !isFoundationId(itemId)) {
    return { delta: 0, xp: 0, state: normalizeWordState(null), promoted: false };
  }

  if (!passed) {
    const studied = recordFoundationStudy(itemId, now);
    return { ...studied, promoted: false };
  }

  const states = loadWordStates();
  const prev = getWordState(itemId, states);

  if (isWordKnownState(prev)) {
    return { delta: 0, xp: prev.xp, state: prev, promoted: false };
  }

  const prevXP = prev.xp || 0;
  const targetXP = FOUNDATION_XP_TIERS.LEARNED;
  const delta = Math.max(0, targetXP - prevXP);
  const weeklyDelta = Math.max(0, targetXP - Math.max(prevXP, prev.maxClaimedXP || 0));

  const nextState = normalizeWordState(
    {
      ...prev,
      xp: targetXP,
      maxClaimedXP: Math.max(prev.maxClaimedXP || 0, targetXP),
      streak: REQUIRED_RECALL_STREAK,
      lot: 'learned_words',
      unlockAt: now + DAY_MS,
      intervalDays: 1,
      ease: DEFAULT_SRS_EASE,
      reps: 1,
      status: 'learned',
      updatedAt: now,
    },
    now,
    itemId
  );

  states[itemId] = nextState;
  persistWordStatesInternal(states, false);
  recordDailyActivity({ emitEvent: false });
  if (weeklyDelta > 0) {
    addWeeklyXPDelta(weeklyDelta, { emitEvent: false });
  }
  dispatchProgressUpdated();

  return { delta, xp: nextState.xp, state: nextState, promoted: true };
}

/**
 * Preview Foundations fast-track SRS outcome:
 * 1d (20 XP) -> 3d (75 XP) -> 7d Purple (150 XP) -> 21d+ Ascendant (500 XP).
 */
export function previewFoundationSRSOutcome(prevRaw, qualityInput, itemId = 'fnd_preview') {
  const prev = normalizeWordState(prevRaw, Date.now(), itemId);
  let quality = qualityInput;
  if (quality === false) quality = 'miss';
  else if (quality === true) quality = 'ok';
  else if (quality === 'instant') quality = 'easy';

  const currentInterval = Math.max(1, prev.intervalDays || 1);
  const currentEase = clampEase(prev.ease);
  const prevXP = prev.xp || FOUNDATION_XP_TIERS.LEARNED;

  let nextIntervalDays = currentInterval;
  let nextEase = currentEase;

  if (quality === 'miss') {
    nextIntervalDays = 1;
    nextEase = clampEase(currentEase - 0.2);
  } else if (quality === 'hard') {
    if (currentInterval < 2) nextIntervalDays = 2;
    else if (currentInterval < 4) nextIntervalDays = 4;
    else if (currentInterval < 7) nextIntervalDays = 7;
    else if (currentInterval < 14) nextIntervalDays = 14;
    else nextIntervalDays = FOUNDATION_ASCENDANT_INTERVAL_DAYS;
    nextEase = clampEase(currentEase - 0.1);
  } else if (quality === 'easy') {
    if (currentInterval < 7) nextIntervalDays = 7;
    else nextIntervalDays = FOUNDATION_ASCENDANT_INTERVAL_DAYS;
    nextEase = clampEase(currentEase + 0.15);
  } else {
    // 'ok' (Good): crisp 1d -> 3d -> 7d -> 21d+ Ascendant path
    if (currentInterval < 3) nextIntervalDays = 3;
    else if (currentInterval < 7) nextIntervalDays = 7;
    else nextIntervalDays = FOUNDATION_ASCENDANT_INTERVAL_DAYS;
  }

  let nextLot = 'learned_words';
  let nextStatus = 'learned';
  let milestoneXP = FOUNDATION_XP_TIERS.LEARNED;

  if (nextIntervalDays >= FOUNDATION_ASCENDANT_INTERVAL_DAYS) {
    nextLot = 'ascendant';
    nextStatus = 'ascendant';
    milestoneXP = FOUNDATION_XP_TIERS.ASCENDANT;
  } else if (nextIntervalDays >= 7) {
    nextLot = 'learned_words';
    nextStatus = 'purple';
    milestoneXP = FOUNDATION_XP_TIERS.PURPLE_LOT;
  } else if (nextIntervalDays >= 3) {
    nextLot = 'learned_words';
    nextStatus = 'learned';
    milestoneXP = FOUNDATION_XP_TIERS.SRS_3D;
  }

  const targetXP = quality === 'miss' ? prevXP : Math.max(prevXP, milestoneXP);
  const xpDelta = Math.max(0, targetXP - prevXP);

  return {
    quality,
    nextIntervalDays,
    nextEase,
    nextLot,
    nextStatus,
    targetXP,
    xpDelta,
    isAscendant: nextLot === 'ascendant',
    intervalLabel: nextLot === 'ascendant' ? 'Ascendant' : `${nextIntervalDays}d`,
  };
}

/**
 * Review a due Foundation item (1d -> 3d -> 7d -> 21d Ascendant).
 */
export function reviewFoundationItem(itemId, qualityInput, now = Date.now()) {
  if (!itemId || !isFoundationId(itemId)) {
    return { delta: 0, locked: false, promoted: false, nextLot: 'learning', xp: 0, state: normalizeWordState(null) };
  }

  const states = loadWordStates();
  const prev = getWordState(itemId, states);

  if (prev.lot !== 'learned_words' && prev.lot !== 'month_lot') {
    return { delta: 0, locked: false, promoted: false, nextLot: prev.lot, xp: prev.xp, state: prev };
  }

  if (now < (prev.unlockAt || 0)) {
    return { delta: 0, locked: true, promoted: false, nextLot: prev.lot, xp: prev.xp, state: prev };
  }

  const outcome = previewFoundationSRSOutcome(prev, qualityInput, itemId);
  const prevXP = prev.xp || 0;
  const weeklyDelta = Math.max(0, outcome.targetXP - Math.max(prevXP, prev.maxClaimedXP || 0));

  const nextUnlockAt = outcome.nextLot === 'ascendant'
    ? 0
    : now + outcome.nextIntervalDays * DAY_MS;

  const nextState = normalizeWordState(
    {
      ...prev,
      xp: outcome.targetXP,
      maxClaimedXP: Math.max(prev.maxClaimedXP || 0, outcome.targetXP),
      lot: outcome.nextLot,
      status: outcome.nextStatus,
      unlockAt: nextUnlockAt,
      intervalDays: outcome.nextIntervalDays,
      ease: outcome.nextEase,
      reps: outcome.quality === 'miss' ? prev.reps : (prev.reps || 0) + 1,
      updatedAt: now,
    },
    now,
    itemId
  );

  states[itemId] = nextState;
  persistWordStatesInternal(states, false);
  recordDailyActivity({ emitEvent: false });
  if (weeklyDelta > 0) {
    addWeeklyXPDelta(weeklyDelta, { emitEvent: false });
  }
  dispatchProgressUpdated();

  return {
    delta: outcome.xpDelta,
    locked: false,
    promoted: outcome.nextLot !== prev.lot || outcome.xpDelta > 0,
    nextLot: outcome.nextLot,
    nextIntervalDays: outcome.nextIntervalDays,
    xp: nextState.xp,
    state: nextState,
  };
}

/**
 * Preview exponential interval + XP tier outcome for an active SRS word.
 * Supports 4 ratings: 'miss' | 'hard' | 'ok' | 'easy' (and legacy booleans).
 * - Good: 1d -> 2d -> 4d -> 8d -> 16d -> 32d -> 60d+ Ascendant
 * - Hard: tight steps (1d -> 1d -> 2d -> 3d -> 4d -> 5d -> 7d...)
 * - Easy: skips ahead fast (1d -> 4d -> 13d -> 45d -> 60d+ Ascendant)
 * - Miss: drops interval back to 1d, reduces ease, 0 XP
 */
export function previewSRSOutcome(prevRaw, qualityInput, wordId = '') {
  if (isFoundationId(wordId)) {
    return previewFoundationSRSOutcome(prevRaw, qualityInput, wordId);
  }
  const prev = normalizeWordState(prevRaw, Date.now(), wordId);
  let quality = qualityInput;
  if (quality === false) quality = 'miss';
  else if (quality === true) quality = 'ok';
  else if (quality === 'instant') quality = 'easy';

  const currentInterval = Math.max(1, prev.intervalDays || 1);
  const currentEase = clampEase(prev.ease);
  const prevXP = prev.xp || XP_TIERS.LEARNED;

  let nextIntervalDays = currentInterval;
  let nextEase = currentEase;

  if (quality === 'miss') {
    nextIntervalDays = 1;
    nextEase = clampEase(currentEase - 0.2);
  } else if (quality === 'hard') {
    nextIntervalDays = currentInterval <= 1 ? 1 : Math.max(currentInterval + 1, Math.round(currentInterval * 1.25));
    nextEase = clampEase(currentEase - 0.15);
  } else if (quality === 'easy') {
    nextIntervalDays = Math.max(currentInterval + 3, Math.round(currentInterval * currentEase * 1.5));
    nextEase = clampEase(currentEase + 0.15);
  } else {
    // 'ok' (Good) — exact exponential ~2x curve: 1d -> 2d -> 4d -> 8d -> 16d -> 32d -> 64d
    nextIntervalDays = Math.max(currentInterval + 1, Math.round(currentInterval * currentEase));
  }

  let nextLot = 'learned_words';
  let nextStatus = 'learned';
  let milestoneXP = XP_TIERS.LEARNED;

  if (nextIntervalDays >= ASCENDANT_INTERVAL_DAYS) {
    nextLot = 'ascendant';
    nextStatus = 'ascendant';
    milestoneXP = XP_TIERS.ASCENDANT;
  } else if (nextIntervalDays >= 30) {
    nextLot = 'month_lot';
    nextStatus = 'monthly';
    milestoneXP = XP_TIERS.GOLD_LOT;
  } else if (nextIntervalDays >= 16) {
    nextLot = 'learned_words';
    nextStatus = 'purple';
    milestoneXP = XP_TIERS.SRS_16D;
  } else if (nextIntervalDays >= 7) {
    nextLot = 'learned_words';
    nextStatus = 'purple';
    milestoneXP = XP_TIERS.PURPLE_LOT;
  } else if (nextIntervalDays >= 4) {
    nextLot = 'learned_words';
    nextStatus = 'learned';
    milestoneXP = XP_TIERS.SRS_4D;
  } else if (nextIntervalDays >= 2) {
    nextLot = 'learned_words';
    nextStatus = 'learned';
    milestoneXP = XP_TIERS.SRS_2D;
  }

  const targetXP = quality === 'miss' ? prevXP : Math.max(prevXP, milestoneXP);
  const xpDelta = Math.max(0, targetXP - prevXP);

  return {
    quality,
    nextIntervalDays,
    nextEase,
    nextLot,
    nextStatus,
    targetXP,
    xpDelta,
    isAscendant: nextLot === 'ascendant',
    intervalLabel: nextLot === 'ascendant' ? 'Ascendant' : `${nextIntervalDays}d`,
  };
}

/**
 * 3. Lazy Exponential SRS Review:
 * Evaluates unlockAt lazily on query/action. Zero background timers.
 * - Locked (now < unlockAt) => 0 XP, no change.
 * - Uses 4-button FSRS/SM-2 adaptive interval calculation.
 */
export function reviewLotWord(wordId, qualityInput, now = Date.now()) {
  if (!wordId) {
    return { delta: 0, locked: false, promoted: false, nextLot: 'learning', xp: 0, state: normalizeWordState(null) };
  }
  if (isFoundationId(wordId)) {
    return reviewFoundationItem(wordId, qualityInput, now);
  }

  const states = loadWordStates();
  const prev = getWordState(wordId, states);

  if (prev.lot !== 'learned_words' && prev.lot !== 'month_lot') {
    return { delta: 0, locked: false, promoted: false, nextLot: prev.lot, xp: prev.xp, state: prev };
  }

  if (now < (prev.unlockAt || 0)) {
    return { delta: 0, locked: true, promoted: false, nextLot: prev.lot, xp: prev.xp, state: prev };
  }

  const outcome = previewSRSOutcome(prev, qualityInput, wordId);
  const prevXP = prev.xp || 0;
  const weeklyDelta = Math.max(0, outcome.targetXP - Math.max(prevXP, prev.maxClaimedXP || 0));

  const nextUnlockAt = outcome.nextLot === 'ascendant'
    ? 0
    : now + outcome.nextIntervalDays * DAY_MS;

  const nextState = normalizeWordState(
    {
      ...prev,
      xp: outcome.targetXP,
      maxClaimedXP: Math.max(prev.maxClaimedXP || 0, outcome.targetXP),
      lot: outcome.nextLot,
      status: outcome.nextStatus,
      unlockAt: nextUnlockAt,
      intervalDays: outcome.nextIntervalDays,
      ease: outcome.nextEase,
      reps: outcome.quality === 'miss' ? prev.reps : (prev.reps || 0) + 1,
      updatedAt: now,
    },
    now,
    wordId
  );

  states[wordId] = nextState;
  persistWordStatesInternal(states, false);
  recordDailyActivity({ emitEvent: false });
  if (weeklyDelta > 0) {
    addWeeklyXPDelta(weeklyDelta, { emitEvent: false });
  }
  dispatchProgressUpdated();

  return {
    delta: outcome.xpDelta,
    locked: false,
    promoted: outcome.nextLot !== prev.lot || outcome.xpDelta > 0,
    nextLot: outcome.nextLot,
    nextIntervalDays: outcome.nextIntervalDays,
    xp: nextState.xp,
    state: nextState,
  };
}

/**
 * Lazy read-time evaluation of separated Vocab SRS + Foundations Review queues
 * plus combined Known Words, Total XP, and Purple / Legendary / Ascendant milestones.
 */
export function getLotSummary(now = Date.now(), statesInput = null) {
  const states = statesInput || loadWordStates();

  let shortTermCount = 0; // Vocab 1–6d Known words
  let purpleCount = 0; // Combined 7d+ Purple tier
  let purpleActive = 0;
  let legendaryCount = 0; // 30–59d Legendary Gold tier
  let legendaryActive = 0;

  let learnedTotal = 0;
  let learnedActive = 0;
  let learnedNextUnlockAt = null;
  const learnedActiveIds = [];

  let monthTotal = 0;
  let monthActive = 0;
  let monthNextUnlockAt = null;
  const monthActiveIds = [];

  let srsTotalCount = 0;
  let srsNextUnlockAt = null;
  const srsDueItems = [];

  let foundationTotalCount = 0;
  let foundationNextUnlockAt = null;
  const foundationDueItems = [];
  let foundationAscendantCount = 0;
  let foundationStudyingCount = 0;

  let vocabAscendantCount = 0;
  let learningCount = 0;
  let totalXP = 0;

  for (const [wordId, raw] of Object.entries(states)) {
    const isFoundation = isFoundationId(wordId);
    const s = normalizeWordState(raw, now, wordId);
    totalXP += s.xp;

    if (isFoundation) {
      if (s.lot === 'learned_words' || s.lot === 'month_lot') {
        foundationTotalCount += 1;
        const unlockAt = s.unlockAt || 0;
        const isDue = now >= unlockAt;
        if (s.intervalDays >= 7) {
          purpleCount += 1;
          if (isDue) purpleActive += 1;
        }
        if (isDue) {
          foundationDueItems.push({ wordId, unlockAt, intervalDays: s.intervalDays });
        } else if (foundationNextUnlockAt === null || unlockAt < foundationNextUnlockAt) {
          foundationNextUnlockAt = unlockAt;
        }
      } else if (s.lot === 'ascendant') {
        foundationAscendantCount += 1;
      } else if (s.xp > 0) {
        foundationStudyingCount += 1;
      }
      continue;
    }

    if (s.lot === 'learned_words' || s.lot === 'month_lot') {
      srsTotalCount += 1;
      const unlockAt = s.unlockAt || 0;
      const isDue = now >= unlockAt;

      if (s.lot === 'month_lot') {
        monthTotal += 1;
        legendaryCount += 1;
        if (isDue) {
          monthActive += 1;
          legendaryActive += 1;
          monthActiveIds.push(wordId);
        } else if (monthNextUnlockAt === null || unlockAt < monthNextUnlockAt) {
          monthNextUnlockAt = unlockAt;
        }
      } else {
        learnedTotal += 1;
        if (s.intervalDays >= 7) {
          purpleCount += 1;
          if (isDue) purpleActive += 1;
        } else {
          shortTermCount += 1;
        }
        if (isDue) {
          learnedActive += 1;
          learnedActiveIds.push(wordId);
        } else if (learnedNextUnlockAt === null || unlockAt < learnedNextUnlockAt) {
          learnedNextUnlockAt = unlockAt;
        }
      }

      if (isDue) {
        srsDueItems.push({ wordId, unlockAt, intervalDays: s.intervalDays });
      } else if (srsNextUnlockAt === null || unlockAt < srsNextUnlockAt) {
        srsNextUnlockAt = unlockAt;
      }
    } else if (s.lot === 'ascendant') {
      vocabAscendantCount += 1;
    } else if (s.xp > 0) {
      learningCount += 1;
    }
  }

  // Prioritize most-overdue / shortest-interval items first
  const byUrgency = (a, b) => {
    if (a.unlockAt !== b.unlockAt) return a.unlockAt - b.unlockAt;
    return a.intervalDays - b.intervalDays;
  };
  srsDueItems.sort(byUrgency);
  foundationDueItems.sort(byUrgency);

  const srsDueIds = srsDueItems.map((item) => item.wordId);
  const srsDueCount = srsDueIds.length;
  const foundationDueIds = foundationDueItems.map((item) => item.wordId);
  const foundationDueCount = foundationDueIds.length;
  const foundationKnownCount = foundationTotalCount + foundationAscendantCount;
  const vocabKnownCount = srsTotalCount + vocabAscendantCount;
  const ascendantCount = vocabAscendantCount + foundationAscendantCount;
  const knownWordsCount = vocabKnownCount + foundationKnownCount;

  return {
    srsDueCount,
    srsTotalCount,
    srsNextUnlockAt,
    srsDueIds,
    foundationDueCount,
    foundationTotalCount,
    foundationNextUnlockAt,
    foundationDueIds,
    foundationKnownCount,
    foundationAscendantCount,
    foundationStudyingCount,
    vocabKnownCount,
    vocabAscendantCount,
    shortTermCount,
    purpleCount,
    purpleActive,
    legendaryCount,
    legendaryActive,
    learnedTotal,
    learnedActive,
    learnedNextUnlockAt,
    learnedActiveIds,
    monthTotal,
    monthActive,
    monthNextUnlockAt,
    monthActiveIds,
    ascendantCount,
    learningCount,
    knownWordsCount,
    totalXP,
  };
}

export function formatRemainingLock(unlockAt, now = Date.now()) {
  if (!unlockAt || unlockAt <= now) return 'Ready now';
  const diffMs = unlockAt - now;
  const totalMinutes = Math.ceil(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function shuffleArray(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Builds a randomized 20-card chapter session deck:
 * - Prioritizes words already started in the Day-1 Pot (streak > 0 or exposed) so they graduate cleanly.
 * - Fills the rest with randomly sampled unlearned words from the chapter.
 * - Shuffles the resulting 20-card session so card order is never predictable.
 */
export function buildChapterSessionDeck(cards = [], statesMap = null, maxSize = 20) {
  const states = statesMap || loadWordStates();
  const valid = (cards || []).filter((c) => c && c.id);
  const activeOnly = valid.filter((c) => !isWordInLot(c.id, states));

  if (activeOnly.length === 0) {
    return {
      sessionCards: shuffleArray(valid).slice(0, maxSize),
      isPracticeMode: true,
    };
  }

  const startedPot = [];
  const freshWords = [];
  for (const card of activeOnly) {
    const st = states[card.id];
    if (st && ((st.streak || 0) > 0 || (st.xp || 0) > 0)) {
      startedPot.push(card);
    } else {
      freshWords.push(card);
    }
  }

  const chosen = [...shuffleArray(startedPot), ...shuffleArray(freshWords)].slice(0, maxSize);
  return {
    sessionCards: shuffleArray(chosen),
    isPracticeMode: false,
  };
}

let curriculumChaptersRef = [];

export function setCurriculumChaptersRef(chapters) {
  if (Array.isArray(chapters) && chapters.length > 0) {
    curriculumChaptersRef = chapters;
  }
}

export function getCurriculumChaptersRef() {
  return curriculumChaptersRef;
}

/**
 * Evaluates mastery tier of a single Foundation module or Vocab chapter:
 * - 'ascendant': 100% items at Ascendant (21d+ Foundation / 60d+ Vocab)
 * - 'legendary': 100% items at 30d+ Gold (or Ascendant)
 * - 'purple': 100% items at 7d+ Purple (or above)
 * - 'completed': 100% items Known (1d+ SRS)
 * - 'learning': partially started
 * - 'new': untouched
 */
export function getUnitMasteryTier(items = [], wordStatesInput = null) {
  const states = wordStatesInput || loadWordStates();
  let total = 0;
  let known = 0;
  let started = 0;
  let purpleOrAbove = 0;
  let legendaryOrAbove = 0;
  let ascendantCount = 0;

  for (const item of items || []) {
    const id = item?.id;
    if (!id) continue;
    total += 1;
    const s = getWordState(id, states);
    if ((s.xp || 0) > 0) started += 1;
    if (isWordKnownState(s)) {
      known += 1;
      if (s.lot === 'ascendant') {
        ascendantCount += 1;
        legendaryOrAbove += 1;
        purpleOrAbove += 1;
      } else if (s.lot === 'month_lot') {
        legendaryOrAbove += 1;
        purpleOrAbove += 1;
      } else if ((s.intervalDays || 0) >= 7) {
        purpleOrAbove += 1;
      }
    }
  }

  const allKnown = total > 0 && known === total;
  const percent = total > 0 ? Math.round((known / total) * 100) : 0;

  let tier = 'new';
  if (total > 0 && ascendantCount === total) tier = 'ascendant';
  else if (total > 0 && legendaryOrAbove === total) tier = 'legendary';
  else if (total > 0 && purpleOrAbove === total) tier = 'purple';
  else if (allKnown) tier = 'completed';
  else if (started > 0 || known > 0) tier = 'learning';

  return {
    total,
    known,
    started,
    ascendantCount,
    allKnown,
    percent,
    tier,
  };
}

/**
 * Computes completed chapters, full-ascendant chapters, and current active chapter
 * across Foundations modules and Ch 1..185 Vocab chapters.
 */
export function computeChapterProgressSummary(
  chaptersInput = null,
  foundationsInput = null,
  wordStatesInput = null
) {
  const chaptersList =
    Array.isArray(chaptersInput) && chaptersInput.length > 0
      ? chaptersInput
      : curriculumChaptersRef;
  const foundationsList =
    Array.isArray(foundationsInput) && foundationsInput.length > 0
      ? foundationsInput
      : FOUNDATIONS_CHAPTERS;
  const states = wordStatesInput || loadWordStates();

  let completedFoundationChapters = 0;
  let completedVocabChapters = 0;
  let ascendantChapters = 0;
  let goldChapters = 0;
  let purpleChapters = 0;

  const orderedUnits = [];

  for (const fc of foundationsList) {
    const stats = getUnitMasteryTier(fc?.items || [], states);
    if (stats.allKnown) completedFoundationChapters += 1;
    if (stats.tier === 'ascendant') ascendantChapters += 1;
    else if (stats.tier === 'legendary') goldChapters += 1;
    else if (stats.tier === 'purple') purpleChapters += 1;
    orderedUnits.push({
      label: fc.shortLabel ? `Foundation · ${fc.shortLabel}` : 'Foundation',
      kind: 'foundation',
      ...stats,
    });
  }

  for (const ch of chaptersList) {
    const stats = getUnitMasteryTier(ch?.cards || [], states);
    if (stats.allKnown) completedVocabChapters += 1;
    if (stats.tier === 'ascendant') ascendantChapters += 1;
    else if (stats.tier === 'legendary') goldChapters += 1;
    else if (stats.tier === 'purple') purpleChapters += 1;
    orderedUnits.push({
      label: `Ch ${ch.chapter}`,
      kind: 'vocab',
      ...stats,
    });
  }

  const totalFoundationChapters = foundationsList.length;
  const totalVocabChapters = chaptersList.length > 0 ? chaptersList.length : 185;
  const completedChapters = completedFoundationChapters + completedVocabChapters;
  const totalChapters = totalFoundationChapters + totalVocabChapters;

  let currentChapter = 'Foundations';
  if (orderedUnits.length > 0) {
    const activeVocab = orderedUnits.filter((u) => u.kind === 'vocab' && u.started > 0 && !u.allKnown);
    const activeAny = orderedUnits.filter((u) => u.started > 0 && !u.allKnown);

    if (activeVocab.length > 0) {
      const target = activeVocab[activeVocab.length - 1];
      currentChapter = `${target.label} (${target.known}/${target.total})`;
    } else if (activeAny.length > 0) {
      const target = activeAny[activeAny.length - 1];
      currentChapter = `${target.label} (${target.known}/${target.total})`;
    } else {
      let lastCompletedIdx = -1;
      for (let i = orderedUnits.length - 1; i >= 0; i -= 1) {
        if (orderedUnits[i].allKnown) {
          lastCompletedIdx = i;
          break;
        }
      }
      if (lastCompletedIdx >= 0) {
        if (completedChapters >= totalChapters && chaptersList.length > 0) {
          currentChapter = `All ${totalChapters} Done`;
        } else {
          const nextUnit =
            orderedUnits.slice(lastCompletedIdx + 1).find((u) => !u.allKnown) ||
            orderedUnits.find((u) => !u.allKnown);
          currentChapter = nextUnit ? nextUnit.label : `All ${totalChapters} Done`;
        }
      } else {
        currentChapter = 'Foundations';
      }
    }
  }

  return {
    completedFoundationChapters,
    totalFoundationChapters,
    completedVocabChapters,
    totalVocabChapters,
    completedChapters,
    totalChapters,
    ascendantChapters,
    goldChapters,
    purpleChapters,
    currentChapter: currentChapter.slice(0, 40),
  };
}

// ===== SEPARATED CLASS (KNOWN WORDS) & LEVEL (XP) CALCULATORS =====

export const CEFR_COLORS = {
  A0: '#94a3b8',
  A1: '#6366f1',
  A2: '#3b82f6',
  B1: '#10b981',
  B2: '#f59e0b',
  C1: '#ef4444',
  C2: '#8b5cf6',
};

export function getClassCurve(totalVocabWords = DEFAULT_TOTAL_CURRICULUM_ITEMS) {
  const maxWordsTotal = Math.max(totalVocabWords || DEFAULT_TOTAL_CURRICULUM_ITEMS, 1);
  const defs = [
    { level: 'A0', name: 'Starter', percentageMin: 0, percentageMax: 10, chapters: 'Foundations + Ch 1–18', color: CEFR_COLORS.A0 },
    { level: 'A1', name: 'Beginner', percentageMin: 10, percentageMax: 20, chapters: 'Ch 19–37', color: CEFR_COLORS.A1 },
    { level: 'A2', name: 'Elementary', percentageMin: 20, percentageMax: 35, chapters: 'Ch 38–64', color: CEFR_COLORS.A2 },
    { level: 'B1', name: 'Intermediate', percentageMin: 35, percentageMax: 50, chapters: 'Ch 65–92', color: CEFR_COLORS.B1 },
    { level: 'B2', name: 'Upper Intermediate', percentageMin: 50, percentageMax: 70, chapters: 'Ch 93–130', color: CEFR_COLORS.B2 },
    { level: 'C1', name: 'Advanced', percentageMin: 70, percentageMax: 85, chapters: 'Ch 131–157', color: CEFR_COLORS.C1 },
    { level: 'C2', name: 'Mastery', percentageMin: 85, percentageMax: 100, chapters: 'Ch 158–185', color: CEFR_COLORS.C2 },
  ];

  return {
    maxWordsTotal,
    totalChapters: 185 + FOUNDATIONS_CHAPTERS.length,
    tiers: defs.map((d) => ({
      ...d,
      wordsRequired: Math.round((d.percentageMin / 100) * maxWordsTotal),
      wordsMax: Math.round((d.percentageMax / 100) * maxWordsTotal),
    })),
  };
}

/**
 * Computes CEFR Class strictly from Known Items (Vocab + Foundations),
 * completely decoupled from XP perfection multipliers (150 XP / 500 XP).
 */
export function calculateClassProgress(knownWordsCount, totalVocabWords = DEFAULT_TOTAL_CURRICULUM_ITEMS) {
  const safeKnown = Math.max(0, Math.round(knownWordsCount || 0));
  const curve = getClassCurve(totalVocabWords);

  let currentTier = curve.tiers[0];
  let nextTier = curve.tiers[1];

  for (let i = 0; i < curve.tiers.length; i += 1) {
    const tier = curve.tiers[i];
    if (safeKnown >= tier.wordsRequired && (safeKnown < tier.wordsMax || i === curve.tiers.length - 1)) {
      currentTier = tier;
      nextTier = curve.tiers[i + 1] || tier;
      break;
    }
  }

  const wordsInCurrentTier = Math.max(0, safeKnown - currentTier.wordsRequired);
  const tierSize = Math.max(1, currentTier.wordsMax - currentTier.wordsRequired);
  const wordsToNextTier = Math.max(0, currentTier.wordsMax - safeKnown);
  const percentToNext = safeKnown >= curve.tiers[curve.tiers.length - 1].wordsMax
    ? 100
    : Math.min(100, Math.round((wordsInCurrentTier / tierSize) * 100));
  const overallPercent = Math.min(100, Math.round((safeKnown / curve.maxWordsTotal) * 100));

  return {
    currentClass: currentTier.level,
    currentName: currentTier.name,
    nextClass: nextTier.level,
    nextName: nextTier.name,
    knownWords: safeKnown,
    totalVocabWords: curve.maxWordsTotal,
    wordsInCurrentTier,
    wordsForCurrentTier: tierSize,
    wordsToNextTier,
    nextThresholdWords: currentTier.wordsMax,
    percentToNext,
    overallPercent,
    chapters: currentTier.chapters,
    color: currentTier.color,
    isMaxed: safeKnown >= curve.tiers[curve.tiers.length - 1].wordsMax,
  };
}

/**
 * Pure XP Level progression (independent of CEFR Class).
 * Curve: cumulative XP to reach Level L = 25 * (L - 1) * L
 * (Lv 1: 0, Lv 2: 50, Lv 3: 150, Lv 5: 500, Lv 10: 2,250, Lv 20: 9,500, ...)
 */
export function calculateXPLevel(totalXP) {
  const safeXP = Math.max(0, Math.round(totalXP || 0));
  const level = Math.max(1, Math.floor((1 + Math.sqrt(1 + (4 * safeXP) / 25)) / 2));
  const currentLevelMinXP = 25 * (level - 1) * level;
  const nextLevelMinXP = 25 * level * (level + 1);
  const xpInLevel = Math.max(0, safeXP - currentLevelMinXP);
  const xpNeededForNext = Math.max(50, nextLevelMinXP - currentLevelMinXP);
  const xpRemaining = Math.max(0, nextLevelMinXP - safeXP);
  const percentToNext = Math.min(100, Math.round((xpInLevel / xpNeededForNext) * 100));

  return {
    level,
    totalXP: safeXP,
    currentLevelMinXP,
    nextLevelMinXP,
    xpInLevel,
    xpNeededForNext,
    xpRemaining,
    percentToNext,
  };
}

// Legacy compatibility helpers (mapped to clean definitions)
export function calculateXP(level) {
  if (level === 'miss') return 0;
  if (level === 'ok') return 3;
  if (level === 'instant') return 5;
  return 0;
}

export function capWordXP(currentXP, newXP) {
  return Math.min((currentXP || 0) + (newXP || 0), MAX_WORD_XP);
}

export function calculateVocabLevel(vocabXPData) {
  if (!vocabXPData || Object.keys(vocabXPData).length === 0) {
    return { level: 0, totalWords: 0, masteredWords: 0, percentage: 0 };
  }
  const totalWords = Object.keys(vocabXPData).length;
  const masteredWords = Object.values(vocabXPData).filter((xp) => xp >= XP_TIERS.LEARNED).length;
  const percentage = Math.round((masteredWords / totalWords) * 100);
  return {
    level: Math.floor(percentage),
    totalWords,
    masteredWords,
    percentage,
  };
}

export function getLanguageLevel(percentage) {
  if (percentage < 10) return 'A0';
  if (percentage < 20) return 'A1';
  if (percentage < 35) return 'A2';
  if (percentage < 50) return 'B1';
  if (percentage < 70) return 'B2';
  if (percentage < 85) return 'C1';
  return 'C2';
}

export function getLevelCurve() {
  const classCurve = getClassCurve(MAX_VOCAB_WORDS);
  return {
    maxWordsTotal: MAX_VOCAB_WORDS,
    maxXPPossible: TOTAL_XP_MAX,
    totalChapters: classCurve.totalChapters,
    tiers: classCurve.tiers,
  };
}

export function getTotalCurrentXP(vocabXPData) {
  if (!vocabXPData || Object.keys(vocabXPData).length === 0) {
    return 0;
  }
  return Object.values(vocabXPData).reduce((sum, xp) => sum + (typeof xp === 'number' ? xp : 0), 0);
}

export function calculateLevelProgress(totalXP, knownWordsOverride = null, totalVocabWords = DEFAULT_TOTAL_CURRICULUM_ITEMS) {
  const summary = getLotSummary();
  const knownCount = typeof knownWordsOverride === 'number' ? knownWordsOverride : summary.knownWordsCount;
  const cls = calculateClassProgress(knownCount, totalVocabWords);
  const xpLvl = calculateXPLevel(totalXP);

  return {
    currentLevel: cls.currentClass,
    currentName: cls.currentName,
    nextLevel: cls.nextClass,
    nextName: cls.nextName,
    totalXP: xpLvl.totalXP,
    xpLevel: xpLvl.level,
    xpInLevel: xpLvl.xpInLevel,
    xpNeededForNext: xpLvl.xpNeededForNext,
    xpRemaining: xpLvl.xpRemaining,
    xpPercentToNext: xpLvl.percentToNext,
    knownWords: cls.knownWords,
    wordsInCurrentTier: cls.wordsInCurrentTier,
    wordsToNextTier: cls.wordsToNextTier,
    wordsForCurrentTier: cls.wordsForCurrentTier,
    percentToNext: cls.percentToNext,
    chapters: cls.chapters,
    color: cls.color,
    isMaxed: cls.isMaxed,
  };
}

export function getLevelColor(level) {
  if (level < 20) return '#6366f1';
  if (level < 35) return '#3b82f6';
  if (level < 50) return '#10b981';
  if (level < 70) return '#f59e0b';
  if (level < 85) return '#ef4444';
  return '#8b5cf6';
}

export function loadVocabXP() {
  const states = loadWordStates();
  const vocabXP = {};
  for (const [id, s] of Object.entries(states)) {
    if (s.xp > 0) {
      vocabXP[id] = s.xp;
    }
  }
  return vocabXP;
}

export function saveVocabXP(vocabXPData) {
  const now = Date.now();
  const current = loadWordStates();
  const nextStates = {};
  for (const [id, xp] of Object.entries(vocabXPData || {})) {
    if (typeof xp === 'number' && xp > 0) {
      if (current[id] && current[id].xp === xp) {
        nextStates[id] = current[id];
      } else {
        nextStates[id] = buildStateFromLegacyXP(xp, now, id);
      }
    }
  }
  persistWordStatesInternal(nextStates, true);
}

export function getWordXP(wordId) {
  return getWordState(wordId).xp;
}

export function updateWordXP(wordId, xpToAdd) {
  const states = loadWordStates();
  const prev = getWordState(wordId, states);
  const currentXP = prev.xp || 0;
  const nextXP = capWordXP(currentXP, xpToAdd);
  const delta = Math.max(0, nextXP - currentXP);

  states[wordId] = buildStateFromLegacyXP(nextXP, Date.now(), wordId);
  states[wordId].maxClaimedXP = Math.max(prev.maxClaimedXP || 0, nextXP);
  persistWordStatesInternal(states, true);
  recordDailyActivity();
  if (delta > 0) {
    addWeeklyXPDelta(delta);
  }
  return nextXP;
}

export function getInstantCount(wordId) {
  return getWordState(wordId).streak || 0;
}

export function updateInstantCount(wordId) {
  const states = loadWordStates();
  const s = getWordState(wordId, states);
  s.streak = (s.streak || 0) + 1;
  states[wordId] = s;
  persistWordStatesInternal(states, false);
  return s.streak;
}

export function resetInstantCount(wordId) {
  const states = loadWordStates();
  const s = getWordState(wordId, states);
  s.streak = 0;
  states[wordId] = s;
  persistWordStatesInternal(states, false);
}

export function checkForInstantBonus(wordId) {
  return getInstantCount(wordId) >= REQUIRED_RECALL_STREAK ? XP_TIERS.LEARNED : null;
}

export function recordMastered(wordId) {
  setWordKnownDirect(wordId, true);
}

// ===== DAILY STREAK & WEEKLY XP SYSTEM =====

export function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getYesterdayLocalDateKey(date = new Date()) {
  const d = new Date(date.getTime());
  d.setDate(d.getDate() - 1);
  return getLocalDateKey(d);
}

export function getCurrentWeekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diffToMonday);
  return d.toISOString().slice(0, 10);
}

function seedStreakFromHistory() {
  try {
    const history = JSON.parse(localStorage.getItem('sprintHistory') || '[]');
    if (!Array.isArray(history) || history.length === 0) {
      return { dailyStreak: 0, lastActiveDate: '' };
    }
    const dateSet = new Set();
    for (const item of history) {
      if (item && typeof item.timestamp === 'number') {
        dateSet.add(getLocalDateKey(new Date(item.timestamp)));
      }
    }
    if (dateSet.size === 0) return { dailyStreak: 0, lastActiveDate: '' };

    const today = getLocalDateKey();
    const yesterday = getYesterdayLocalDateKey();
    const anchor = dateSet.has(today) ? today : dateSet.has(yesterday) ? yesterday : null;
    if (!anchor) {
      const sorted = Array.from(dateSet).sort();
      return { dailyStreak: 0, lastActiveDate: sorted[sorted.length - 1] || '' };
    }

    let count = 0;
    const cursor = new Date(`${anchor}T12:00:00`);
    while (dateSet.has(getLocalDateKey(cursor))) {
      count += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return { dailyStreak: count, lastActiveDate: anchor };
  } catch {
    return { dailyStreak: 0, lastActiveDate: '' };
  }
}

export function loadActivityData() {
  const currentWeekKey = getCurrentWeekKey();
  try {
    const raw = localStorage.getItem('activityData');
    if (!raw) {
      const seeded = seedStreakFromHistory();
      return {
        dailyStreak: seeded.dailyStreak,
        lastActiveDate: seeded.lastActiveDate,
        weeklyXP: 0,
        weekKey: currentWeekKey,
      };
    }
    const parsed = JSON.parse(raw);
    const sameWeek = parsed.weekKey === currentWeekKey;
    return {
      dailyStreak: typeof parsed.dailyStreak === 'number' ? Math.max(0, Math.round(parsed.dailyStreak)) : 0,
      lastActiveDate: typeof parsed.lastActiveDate === 'string' ? parsed.lastActiveDate : '',
      weeklyXP: sameWeek && typeof parsed.weeklyXP === 'number' ? Math.max(0, Math.round(parsed.weeklyXP)) : 0,
      weekKey: currentWeekKey,
    };
  } catch {
    return {
      dailyStreak: 0,
      lastActiveDate: '',
      weeklyXP: 0,
      weekKey: currentWeekKey,
    };
  }
}

export function saveActivityData(activity, { emitEvent = true } = {}) {
  const currentWeekKey = getCurrentWeekKey();
  const normalized = {
    dailyStreak: Math.min(Math.max(Math.round(activity?.dailyStreak || 0), 0), 36500),
    lastActiveDate: typeof activity?.lastActiveDate === 'string' ? activity.lastActiveDate.slice(0, 10) : '',
    weeklyXP: activity?.weekKey === currentWeekKey
      ? Math.min(Math.max(Math.round(activity?.weeklyXP || 0), 0), TOTAL_XP_MAX)
      : 0,
    weekKey: currentWeekKey,
  };
  const serialized = JSON.stringify(normalized);
  if (localStorage.getItem('activityData') !== serialized) {
    localStorage.setItem('activityData', serialized);
    if (emitEvent) {
      dispatchProgressUpdated();
    }
  }
  return normalized;
}

export function getEffectiveStreak(activity = loadActivityData()) {
  const today = getLocalDateKey();
  const yesterday = getYesterdayLocalDateKey();
  const lastDate = activity?.lastActiveDate || '';
  const storedStreak = typeof activity?.dailyStreak === 'number' ? Math.max(0, Math.round(activity.dailyStreak)) : 0;

  if (lastDate === today) {
    return { streak: Math.max(storedStreak, 1), activeToday: true, lastActiveDate: lastDate };
  }
  if (lastDate === yesterday) {
    return { streak: storedStreak, activeToday: false, lastActiveDate: lastDate };
  }
  return { streak: 0, activeToday: false, lastActiveDate: lastDate };
}

export function recordDailyActivity({ emitEvent = true } = {}) {
  const data = loadActivityData();
  const today = getLocalDateKey();
  const yesterday = getYesterdayLocalDateKey();

  if (data.lastActiveDate === today && (data.dailyStreak || 0) >= 1) {
    return data;
  }

  if (data.lastActiveDate === today) {
    data.dailyStreak = Math.max(data.dailyStreak || 1, 1);
  } else if (data.lastActiveDate === yesterday) {
    data.dailyStreak = (data.dailyStreak || 0) + 1;
    data.lastActiveDate = today;
  } else {
    data.dailyStreak = 1;
    data.lastActiveDate = today;
  }

  return saveActivityData(data, { emitEvent });
}

export function addWeeklyXPDelta(delta, { emitEvent = true } = {}) {
  const rounded = Math.round(delta || 0);
  if (rounded <= 0) return loadActivityData();
  const data = loadActivityData();
  const nextWeekly = Math.min(Math.max((data.weeklyXP || 0) + rounded, 0), TOTAL_XP_MAX);
  data.weeklyXP = nextWeekly;
  return saveActivityData(data, { emitEvent });
}

// ===== APP APPEARANCE THEMES =====

export const APP_THEMES = [
  { id: 'dark', label: 'Dark', swatchBg: '#050505', swatchAccent: '#00ff99', swatchBorder: '#27272a' },
  { id: 'light', label: 'White', swatchBg: '#f8fafc', swatchAccent: '#059669', swatchBorder: '#cbd5e1' },
  { id: 'paper', label: 'Paper', swatchBg: '#f5efe6', swatchAccent: '#0f766e', swatchBorder: '#d6c8b4' },
  { id: 'midnight', label: 'Midnight', swatchBg: '#070c18', swatchAccent: '#38bdf8', swatchBorder: '#24324d' },
  { id: 'crimson', label: 'Crimson', swatchBg: '#0a0507', swatchAccent: '#fb7185', swatchBorder: '#4c2334' },
];

export function getPreferredTheme() {
  try {
    const saved = localStorage.getItem('appTheme');
    if (saved && APP_THEMES.some((t) => t.id === saved)) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'dark';
}

export function applyTheme(themeId) {
  const valid = APP_THEMES.some((t) => t.id === themeId) ? themeId : 'dark';
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', valid);
  }
  return valid;
}

export function setPreferredTheme(themeId) {
  const valid = applyTheme(themeId);
  try {
    localStorage.setItem('appTheme', valid);
  } catch {
    // ignore storage errors
  }
  return valid;
}
