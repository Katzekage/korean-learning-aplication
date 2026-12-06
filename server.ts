import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { EdgeTTS } from 'node-edge-tts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_GEMINI_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
const EDGE_VOICE_MAP: Record<string, string> = {
  SunHi: 'ko-KR-SunHiNeural',
  InJoon: 'ko-KR-InJoonNeural',
};
const TIKTOK_VOICE_MAP: Record<string, string> = {
  TikTokKR: 'kr_003',
  TikTokMale: 'kr_002',
};
const ALLOWED_VOICES = new Set([
  ...ALLOWED_GEMINI_VOICES,
  ...Object.keys(EDGE_VOICE_MAP),
  ...Object.keys(TIKTOK_VOICE_MAP),
  'GoogleKR',
]);
const MAX_TEXT_LENGTH = 800;
const MAX_RAM_CACHE_ENTRIES = 500;
const TTS_CACHE_DIR = path.resolve(__dirname, '.tts-cache');

try {
  fs.mkdirSync(TTS_CACHE_DIR, { recursive: true });
} catch (err) {
  console.warn('Could not create disk TTS cache directory, falling back to RAM cache:', err);
}

interface CachedAudio {
  buffer: Buffer;
  contentType: 'audio/wav' | 'audio/mpeg';
  ext: 'wav' | 'mp3';
}

const ttsRamCache = new Map<string, CachedAudio>();
const inFlightRequests = new Map<string, Promise<CachedAudio>>();
const UPSTREAM_MIN_GAP_MS = 320;
const EDGE_MIN_GAP_MS = 360;
const RATE_LIMIT_COOLDOWN_MS = 60000;
const EDGE_COOLDOWN_MS = 45000;
let ttsRateLimitUntil = 0;
let edgeRateLimitUntil = 0;
let lastUpstreamCallAt = 0;
let lastEdgeCallAt = 0;
let upstreamQueue: Promise<void> = Promise.resolve();
let edgeQueue: Promise<void> = Promise.resolve();

const ttsAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

function isValidWavBuffer(buf: Buffer | null | undefined): boolean {
  return Boolean(
    buf &&
      buf.length > 44 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WAVE'
  );
}

function isValidMp3Buffer(buf: Buffer | null | undefined): boolean {
  if (!buf || buf.length <= 64) return false;
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return true; // ID3
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return true; // MPEG frame sync
  return false;
}

function wrapPcmAsWav(pcm: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function isRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { status?: unknown; code?: unknown; message?: unknown };
  if (record.status === 429 || record.code === 429) return true;
  const msg = typeof record.message === 'string' ? record.message : '';
  return /\b429\b|RESOURCE_EXHAUSTED|rate limit|quota/i.test(msg);
}

function runWithUpstreamSpacing<T>(task: () => Promise<T>): Promise<T> {
  const run = upstreamQueue.then(async () => {
    const waitMs = Math.max(0, lastUpstreamCallAt + UPSTREAM_MIN_GAP_MS - Date.now());
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    lastUpstreamCallAt = Date.now();
    return task();
  });
  upstreamQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function setRamCachedAudio(key: string, entry: CachedAudio) {
  if (ttsRamCache.has(key)) {
    ttsRamCache.delete(key);
  } else if (ttsRamCache.size >= MAX_RAM_CACHE_ENTRIES) {
    const oldestKey = ttsRamCache.keys().next().value;
    if (oldestKey !== undefined) {
      ttsRamCache.delete(oldestKey);
    }
  }
  ttsRamCache.set(key, entry);
}

function getCacheFilePath(cacheKey: string, ext: 'wav' | 'mp3') {
  const hash = crypto.createHash('sha256').update(cacheKey).digest('hex');
  return path.join(TTS_CACHE_DIR, `${hash}.${ext}`);
}

async function readDiskCache(cacheKey: string, ext: 'wav' | 'mp3'): Promise<CachedAudio | null> {
  const filePath = getCacheFilePath(cacheKey, ext);
  try {
    const data = await fsp.readFile(filePath);
    const valid = ext === 'wav' ? isValidWavBuffer(data) : isValidMp3Buffer(data);
    if (valid) {
      return {
        buffer: data,
        contentType: ext === 'wav' ? 'audio/wav' : 'audio/mpeg',
        ext,
      };
    }
    await fsp.unlink(filePath).catch(() => undefined);
    return null;
  } catch {
    return null;
  }
}

async function writeDiskCache(cacheKey: string, entry: CachedAudio): Promise<void> {
  try {
    const filePath = getCacheFilePath(cacheKey, entry.ext);
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    await fsp.writeFile(tmpPath, entry.buffer);
    await fsp.rename(tmpPath, filePath);
  } catch (err) {
    console.warn('Failed to persist TTS file to disk:', err);
  }
}

function runWithEdgeSpacing<T>(task: () => Promise<T>): Promise<T> {
  const run = edgeQueue.then(async () => {
    const waitMs = Math.max(0, lastEdgeCallAt + EDGE_MIN_GAP_MS - Date.now());
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    lastEdgeCallAt = Date.now();
    return task();
  });
  edgeQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function stripId3v2Header(buf: Buffer): Buffer {
  if (buf.length > 10 && buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    const size =
      ((buf[6] & 0x7f) << 21) |
      ((buf[7] & 0x7f) << 14) |
      ((buf[8] & 0x7f) << 7) |
      (buf[9] & 0x7f);
    const offset = 10 + size;
    if (offset < buf.length) {
      return buf.subarray(offset);
    }
  }
  return buf;
}

function splitTextIntoChunks(text: string, maxLen = 180): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  if (normalized.length <= maxLen) return [normalized];

  const chunks: string[] = [];
  let remaining = normalized;
  while (remaining.length > maxLen) {
    const windowSlice = remaining.slice(0, maxLen + 1);
    let splitAt = -1;
    for (const sep of ['. ', '! ', '? ', '。', ', ', '·', ' ']) {
      const idx = windowSlice.lastIndexOf(sep);
      if (idx >= Math.floor(maxLen * 0.45)) {
        splitAt = idx + (sep === ' ' ? 0 : sep.trimEnd().length);
        break;
      }
    }
    if (splitAt <= 0) {
      splitAt = maxLen;
    }
    const piece = remaining.slice(0, splitAt).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function generateEdgeTts(rawText: string, edgeVoice: string, cacheKey: string): Promise<CachedAudio> {
  if (Date.now() < edgeRateLimitUntil) {
    throw new Error('EDGE_RATE_LIMITED');
  }

  return runWithEdgeSpacing(async () => {
    if (Date.now() < edgeRateLimitUntil) {
      throw new Error('EDGE_RATE_LIMITED');
    }

    try {
      const tts = new EdgeTTS({
        voice: edgeVoice,
        lang: 'ko-KR',
        outputFormat: 'audio-24khz-96kbitrate-mono-mp3',
        timeout: 9000,
      });
      const parts: Buffer[] = [];
      for await (const chunk of tts.streamAudio(rawText)) {
        if (Buffer.isBuffer(chunk)) {
          parts.push(chunk);
        }
      }
      const mp3Buffer = Buffer.concat(parts);
      if (!isValidMp3Buffer(mp3Buffer)) {
        throw new Error('EDGE_EMPTY_MP3');
      }

      const entry: CachedAudio = {
        buffer: mp3Buffer,
        contentType: 'audio/mpeg',
        ext: 'mp3',
      };
      setRamCachedAudio(cacheKey, entry);
      await writeDiskCache(cacheKey, entry);
      return entry;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/429|rate|too many/i.test(msg)) {
        edgeRateLimitUntil = Date.now() + EDGE_COOLDOWN_MS;
        console.warn('Edge TTS rate-limited (429); cooling down for 45s and using TikTok Neural fallback.');
      }
      throw err;
    }
  });
}

async function getOrGenerateEdgeTts(
  rawText: string,
  edgeVoice: string
): Promise<{ entry: CachedAudio; cacheState: 'ram' | 'disk' | 'miss' }> {
  const cacheKey = `edge|${edgeVoice}|${rawText}`;
  const ramHit = ttsRamCache.get(cacheKey);
  if (ramHit && isValidMp3Buffer(ramHit.buffer)) {
    setRamCachedAudio(cacheKey, ramHit);
    return { entry: ramHit, cacheState: 'ram' };
  }

  const diskHit = await readDiskCache(cacheKey, 'mp3');
  if (diskHit) {
    setRamCachedAudio(cacheKey, diskHit);
    return { entry: diskHit, cacheState: 'disk' };
  }

  let pending = inFlightRequests.get(cacheKey);
  if (!pending) {
    pending = generateEdgeTts(rawText, edgeVoice, cacheKey).finally(() => {
      inFlightRequests.delete(cacheKey);
    });
    inFlightRequests.set(cacheKey, pending);
  }
  const entry = await pending;
  return { entry, cacheState: 'miss' };
}

async function fetchSingleTikTokChunk(chunk: string, tkVoice: string): Promise<Buffer> {
  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch('https://tiktok-tts.weilnet.workers.dev/api/generation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: chunk, voice: tkVoice }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) {
        throw new Error(`TIKTOK_TTS_HTTP_${response.status}`);
      }
      const payload = (await response.json()) as { data?: string; error?: string };
      if (!payload?.data) {
        throw new Error(payload?.error || 'TIKTOK_TTS_EMPTY');
      }
      const partBuffer = Buffer.from(payload.data, 'base64');
      if (!isValidMp3Buffer(partBuffer)) {
        throw new Error('TIKTOK_TTS_INVALID_MP3');
      }
      return partBuffer;
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw lastErr || new Error('TIKTOK_TTS_FAILED');
}

async function generateTikTokTts(rawText: string, tkVoice: string, cacheKey: string): Promise<CachedAudio> {
  const chunks = splitTextIntoChunks(rawText, 180);
  if (chunks.length === 0) {
    throw new Error('TTS_EMPTY_RESPONSE');
  }

  const mp3Parts: Buffer[] = [];
  for (let i = 0; i < chunks.length; i += 1) {
    const part = await fetchSingleTikTokChunk(chunks[i], tkVoice);
    mp3Parts.push(i === 0 ? part : stripId3v2Header(part));
  }

  const entry: CachedAudio = {
    buffer: Buffer.concat(mp3Parts),
    contentType: 'audio/mpeg',
    ext: 'mp3',
  };
  setRamCachedAudio(cacheKey, entry);
  await writeDiskCache(cacheKey, entry);
  return entry;
}

async function getOrGenerateTikTokTts(
  rawText: string,
  tkVoice: string
): Promise<{ entry: CachedAudio; cacheState: 'ram' | 'disk' | 'miss' }> {
  const cacheKey = `tiktok|${tkVoice}|${rawText}`;
  const ramHit = ttsRamCache.get(cacheKey);
  if (ramHit && isValidMp3Buffer(ramHit.buffer)) {
    setRamCachedAudio(cacheKey, ramHit);
    return { entry: ramHit, cacheState: 'ram' };
  }

  const diskHit = await readDiskCache(cacheKey, 'mp3');
  if (diskHit) {
    setRamCachedAudio(cacheKey, diskHit);
    return { entry: diskHit, cacheState: 'disk' };
  }

  let pending = inFlightRequests.get(cacheKey);
  if (!pending) {
    pending = generateTikTokTts(rawText, tkVoice, cacheKey).finally(() => {
      inFlightRequests.delete(cacheKey);
    });
    inFlightRequests.set(cacheKey, pending);
  }
  const entry = await pending;
  return { entry, cacheState: 'miss' };
}

async function generateGoogleFreeTts(rawText: string, cacheKey: string): Promise<CachedAudio> {
  const chunks = splitTextIntoChunks(rawText, 180);
  if (chunks.length === 0) {
    throw new Error('TTS_EMPTY_RESPONSE');
  }

  const mp3Parts: Buffer[] = [];
  for (const chunk of chunks) {
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=ko&client=tw-ob&q=${encodeURIComponent(chunk)}`;
    const response = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Referer: 'https://translate.google.com/',
      },
    });
    if (!response.ok) {
      throw new Error(`GOOGLE_TTS_HTTP_${response.status}`);
    }
    const partBuffer = Buffer.from(await response.arrayBuffer());
    if (!isValidMp3Buffer(partBuffer)) {
      throw new Error('GOOGLE_TTS_INVALID_MP3');
    }
    mp3Parts.push(partBuffer);
  }

  const entry: CachedAudio = {
    buffer: Buffer.concat(mp3Parts),
    contentType: 'audio/mpeg',
    ext: 'mp3',
  };
  setRamCachedAudio(cacheKey, entry);
  await writeDiskCache(cacheKey, entry);
  return entry;
}

async function getOrGenerateGoogleFreeTts(rawText: string): Promise<{ entry: CachedAudio; cacheState: 'ram' | 'disk' | 'miss' }> {
  const cacheKey = `google_free|${rawText}`;
  const ramHit = ttsRamCache.get(cacheKey);
  if (ramHit && isValidMp3Buffer(ramHit.buffer)) {
    setRamCachedAudio(cacheKey, ramHit);
    return { entry: ramHit, cacheState: 'ram' };
  }

  const diskHit = await readDiskCache(cacheKey, 'mp3');
  if (diskHit) {
    setRamCachedAudio(cacheKey, diskHit);
    return { entry: diskHit, cacheState: 'disk' };
  }

  let pending = inFlightRequests.get(cacheKey);
  if (!pending) {
    pending = generateGoogleFreeTts(rawText, cacheKey).finally(() => {
      inFlightRequests.delete(cacheKey);
    });
    inFlightRequests.set(cacheKey, pending);
  }
  const entry = await pending;
  return { entry, cacheState: 'miss' };
}

async function generateAndPersistGeminiTts(rawText: string, voiceName: string, cacheKey: string): Promise<CachedAudio> {
  if (!ttsAi) {
    throw new Error('TTS_NOT_CONFIGURED');
  }
  if (Date.now() < ttsRateLimitUntil) {
    throw new Error('TTS_RATE_LIMITED');
  }

  return runWithUpstreamSpacing(async () => {
    if (Date.now() < ttsRateLimitUntil) {
      throw new Error('TTS_RATE_LIMITED');
    }

    let response;
    try {
      response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: rawText,
                speechMetadata: {
                  style: 'Natural native Korean speaker, standard Seoul pronunciation, clear articulation for language learners',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });
    } catch (err) {
      if (isRateLimitError(err)) {
        ttsRateLimitUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
        console.warn('Gemini TTS rate-limited (429); using free Korean TTS fallback for 60s.');
        throw new Error('TTS_RATE_LIMITED');
      }
      throw err;
    }

    const inlinePart = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    const base64Audio = inlinePart?.data;
    const mimeType = inlinePart?.mimeType || '';
    if (!base64Audio) {
      throw new Error('TTS_EMPTY_RESPONSE');
    }

    let wavBuffer: Buffer = Buffer.from(base64Audio, 'base64');
    if (!isValidWavBuffer(wavBuffer)) {
      if (wavBuffer.length > 0 && /pcm|l16/i.test(mimeType)) {
        wavBuffer = wrapPcmAsWav(wavBuffer);
      } else {
        throw new Error('TTS_EMPTY_RESPONSE');
      }
    }

    const entry: CachedAudio = {
      buffer: wavBuffer,
      contentType: 'audio/wav',
      ext: 'wav',
    };
    setRamCachedAudio(cacheKey, entry);
    await writeDiskCache(cacheKey, entry);
    return entry;
  });
}

function sendAudioResponse(
  res: express.Response,
  entry: CachedAudio,
  cacheState: 'ram' | 'disk' | 'miss',
  provider: 'gemini' | 'edge-neural' | 'tiktok-neural' | 'google-free',
  isFallback: boolean
) {
  res.setHeader('Content-Type', entry.contentType);
  res.setHeader('Cache-Control', isFallback ? 'no-store' : 'public, max-age=31536000, immutable');
  res.setHeader('X-TTS-Cache', cacheState);
  res.setHeader('X-TTS-Provider', provider);
  if (isFallback) {
    res.setHeader('X-TTS-Fallback', '1');
  }
  res.send(entry.buffer);
}

async function serveBestNeuralFallback(
  res: express.Response,
  rawText: string,
  { preferMale = false, isFallback = true }: { preferMale?: boolean; isFallback?: boolean } = {}
) {
  const edgeVoice = preferMale ? 'ko-KR-InJoonNeural' : 'ko-KR-SunHiNeural';
  const tkVoice = preferMale ? 'kr_002' : 'kr_003';

  // Prefer Edge Neural first (cached or live), then TikTok Neural, then Google Translate
  const edgeCacheKey = `edge|${edgeVoice}|${rawText}`;
  if (ttsRamCache.has(edgeCacheKey) || (await readDiskCache(edgeCacheKey, 'mp3')) || Date.now() >= edgeRateLimitUntil) {
    try {
      const { entry, cacheState } = await getOrGenerateEdgeTts(rawText, edgeVoice);
      sendAudioResponse(res, entry, cacheState, 'edge-neural', isFallback);
      return;
    } catch {
      // fall through to TikTok Neural
    }
  }

  try {
    const { entry, cacheState } = await getOrGenerateTikTokTts(rawText, tkVoice);
    sendAudioResponse(res, entry, cacheState, 'tiktok-neural', true);
    return;
  } catch {
    const { entry, cacheState } = await getOrGenerateGoogleFreeTts(rawText);
    sendAudioResponse(res, entry, cacheState, 'google-free', true);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '32kb' }));

  app.post('/api/tts', async (req, res) => {
    try {
      const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const rawVoice = typeof req.body?.voiceName === 'string' ? req.body.voiceName.trim() : 'SunHi';
      const voiceName = ALLOWED_VOICES.has(rawVoice) ? rawVoice : 'SunHi';

      if (!rawText || rawText.length > MAX_TEXT_LENGTH) {
        res.status(400).json({ error: `Text must be 1 to ${MAX_TEXT_LENGTH} characters.` });
        return;
      }

      if (voiceName in EDGE_VOICE_MAP) {
        const preferMale = voiceName === 'InJoon';
        await serveBestNeuralFallback(res, rawText, { preferMale, isFallback: false });
        return;
      }

      if (voiceName in TIKTOK_VOICE_MAP) {
        const tkVoice = TIKTOK_VOICE_MAP[voiceName];
        try {
          const { entry, cacheState } = await getOrGenerateTikTokTts(rawText, tkVoice);
          sendAudioResponse(res, entry, cacheState, 'tiktok-neural', false);
          return;
        } catch {
          await serveBestNeuralFallback(res, rawText, {
            preferMale: voiceName === 'TikTokMale',
            isFallback: true,
          });
          return;
        }
      }

      if (voiceName === 'GoogleKR') {
        const { entry, cacheState } = await getOrGenerateGoogleFreeTts(rawText);
        sendAudioResponse(res, entry, cacheState, 'google-free', false);
        return;
      }

      const geminiCacheKey = `gemini|${voiceName}|${rawText}`;

      // 1. Fast RAM cache (Gemini)
      const ramHit = ttsRamCache.get(geminiCacheKey);
      if (ramHit && isValidWavBuffer(ramHit.buffer)) {
        setRamCachedAudio(geminiCacheKey, ramHit);
        sendAudioResponse(res, ramHit, 'ram', 'gemini', false);
        return;
      }

      // 2. Persistent disk cache (Gemini)
      const diskHit = await readDiskCache(geminiCacheKey, 'wav');
      if (diskHit) {
        setRamCachedAudio(geminiCacheKey, diskHit);
        sendAudioResponse(res, diskHit, 'disk', 'gemini', false);
        return;
      }

      // 3. Try Gemini if configured & not in rate-limit cooldown; otherwise fall back to Edge/TikTok Neural
      if (ttsAi && Date.now() >= ttsRateLimitUntil) {
        try {
          let pending = inFlightRequests.get(geminiCacheKey);
          if (!pending) {
            pending = generateAndPersistGeminiTts(rawText, voiceName, geminiCacheKey).finally(() => {
              inFlightRequests.delete(geminiCacheKey);
            });
            inFlightRequests.set(geminiCacheKey, pending);
          }
          const entry = await pending;
          sendAudioResponse(res, entry, 'miss', 'gemini', false);
          return;
        } catch (geminiErr) {
          const msg = geminiErr instanceof Error ? geminiErr.message : String(geminiErr);
          if (msg !== 'TTS_RATE_LIMITED' && msg !== 'TTS_NOT_CONFIGURED') {
            console.warn('Gemini TTS failed, falling back to free neural TTS:', msg);
          }
        }
      }

      await serveBestNeuralFallback(res, rawText, { preferMale: false, isFallback: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'TTS generation failed';
      console.warn('TTS error:', message);
      res.status(502).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
