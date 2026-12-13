// Mobile & Background/APK-resilient TTS audio playback helper with MediaSession support

const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

export interface TtsPlaybackSnapshot {
  isPlaying: boolean;
  isPaused: boolean;
  label: string;
  canPauseResume: boolean;
}

type PlaybackListener = (snapshot: TtsPlaybackSnapshot) => void;

let sharedAudioEl: HTMLAudioElement | null = null;
let sharedAudioCtx: AudioContext | null = null;
let activeBufferSource: AudioBufferSourceNode | null = null;
let activeStreamAbort: AbortController | null = null;
let activeStreamNodes: AudioBufferSourceNode[] = [];
let activeStreamEndTimer: number | null = null;
let activeObjectUrl: string | null = null;
let playbackToken = 0;
let speechWatchdogTimer: number | null = null;
let speechPollTimer: number | null = null;
let currentSnapshot: TtsPlaybackSnapshot = {
  isPlaying: false,
  isPaused: false,
  label: '',
  canPauseResume: false,
};
let activeOnEnded: (() => void) | null = null;
const listeners = new Set<PlaybackListener>();

function emitSnapshot(next: TtsPlaybackSnapshot): void {
  currentSnapshot = next;
  listeners.forEach((fn) => {
    try {
      fn(next);
    } catch {
      // ignore listener errors
    }
  });
}

export function subscribeTtsPlayback(listener: PlaybackListener): () => void {
  listeners.add(listener);
  listener(currentSnapshot);
  return () => {
    listeners.delete(listener);
  };
}

export function getTtsPlaybackSnapshot(): TtsPlaybackSnapshot {
  return currentSnapshot;
}

export function getPlaybackToken(): number {
  return playbackToken;
}

export function isPlaybackTokenValid(token: number): boolean {
  return token === playbackToken;
}

export function resolveBcp47Locale(language: string): string {
  const l = (language || '').toLowerCase();
  if (l.includes('brasil')) return 'pt-BR';
  if (l.includes('português') || l.includes('portugues') || l.includes('angola') || l.includes('portugal')) {
    return 'pt-PT';
  }
  if (l.includes('english') || l.includes('inglês') || l.includes('ingles')) return 'en-US';
  if (l.includes('français') || l.includes('francês') || l.includes('frances')) return 'fr-FR';
  if (l.includes('español') || l.includes('espanhol') || l.includes('spanish')) return 'es-ES';
  if (l.includes('deutsch') || l.includes('alemão')) return 'de-DE';
  if (l.includes('italiano')) return 'it-IT';
  if (l.includes('arabic') || l.includes('العربية') || l.includes('árabe')) return 'ar-SA';
  if (l.includes('mandarin') || l.includes('中文') || l.includes('chinês')) return 'zh-CN';
  if (l.includes('cantonese') || l.includes('廣東話')) return 'zh-HK';
  if (l.includes('hindi') || l.includes('हिन्दी')) return 'hi-IN';
  if (l.includes('japanese') || l.includes('日本語') || l.includes('japonês')) return 'ja-JP';
  if (l.includes('korean') || l.includes('한국어') || l.includes('coreano')) return 'ko-KR';
  if (l.includes('russian') || l.includes('русский') || l.includes('russo')) return 'ru-RU';
  if (l.includes('türkçe') || l.includes('turco')) return 'tr-TR';
  if (l.includes('kiswahili') || l.includes('swahili')) return 'sw-KE';
  if (l.includes('nederlands') || l.includes('holandês')) return 'nl-NL';
  if (l.includes('polski') || l.includes('polaco')) return 'pl-PL';
  if (l.includes('tiếng việt') || l.includes('vietnamita')) return 'vi-VN';
  if (l.includes('thai') || l.includes('ไทย')) return 'th-TH';
  if (l.includes('indonesia')) return 'id-ID';
  return 'pt-PT';
}

function clearSpeechTimers(): void {
  if (typeof window === 'undefined') return;
  if (speechWatchdogTimer !== null) {
    window.clearTimeout(speechWatchdogTimer);
    speechWatchdogTimer = null;
  }
  if (speechPollTimer !== null) {
    window.clearInterval(speechPollTimer);
    speechPollTimer = null;
  }
  if (activeStreamEndTimer !== null) {
    window.clearTimeout(activeStreamEndTimer);
    activeStreamEndTimer = null;
  }
}

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctx();
  }
  return sharedAudioCtx;
}

function getOrCreateAudioElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio();
    sharedAudioEl.preload = 'auto';
    sharedAudioEl.setAttribute('playsinline', 'true');
  }
  return sharedAudioEl;
}

function updateMediaSessionMetadata(titleText: string, state: 'playing' | 'paused' | 'none'): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    const ms = navigator.mediaSession;
    ms.playbackState = state;
    if (state === 'none') {
      return;
    }
    if (typeof MediaMetadata !== 'undefined') {
      ms.metadata = new MediaMetadata({
        title: titleText.slice(0, 80) || 'SHIGA BOT · Resposta de Voz',
        artist: 'SHIGARAK SHOP',
        album: 'Assistente Oficial Free Fire',
        artwork: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
        ],
      });
    }
    ms.setActionHandler('play', () => {
      if (sharedAudioEl && sharedAudioEl.src && sharedAudioEl.paused) {
        void sharedAudioEl.play().catch(() => {});
        ms.playbackState = 'playing';
        emitSnapshot({ ...currentSnapshot, isPlaying: true, isPaused: false });
      }
    });
    ms.setActionHandler('pause', () => {
      if (sharedAudioEl && !sharedAudioEl.paused) {
        sharedAudioEl.pause();
        ms.playbackState = 'paused';
        emitSnapshot({ ...currentSnapshot, isPlaying: true, isPaused: true });
      }
    });
    ms.setActionHandler('stop', () => {
      const cb = activeOnEnded;
      stopAllTtsPlayback();
      cb?.();
    });
  } catch {
    // ignore MediaSession errors on unsupported browsers
  }
}

export function togglePauseResumeTts(): void {
  if (!sharedAudioEl || !sharedAudioEl.src || !currentSnapshot.canPauseResume) return;
  if (sharedAudioEl.paused) {
    void sharedAudioEl.play().catch(() => {});
    updateMediaSessionMetadata(currentSnapshot.label, 'playing');
    emitSnapshot({ ...currentSnapshot, isPlaying: true, isPaused: false });
  } else {
    sharedAudioEl.pause();
    updateMediaSessionMetadata(currentSnapshot.label, 'paused');
    emitSnapshot({ ...currentSnapshot, isPlaying: true, isPaused: true });
  }
}

/**
 * Call synchronously inside user tap/submit handlers BEFORE async fetch
 * so Android Chrome, iOS Safari & APK WebViews preserve playback permission across awaits
 * and keep background audio alive.
 */
export function unlockAudioPlayback(): void {
  try {
    const ctx = getOrCreateAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const buffer = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      src.start(0);
    }
  } catch {
    // ignore Web Audio unlock restrictions
  }

  try {
    const el = getOrCreateAudioElement();
    if (el && el.paused && !activeObjectUrl) {
      // Unmuted 1-sample silent WAV preserves permanent element gesture activation across awaits
      el.muted = false;
      el.volume = 1;
      el.src = SILENT_WAV_DATA_URI;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.then === 'function') {
        void playPromise
          .then(() => {
            if (!activeObjectUrl && el.src.startsWith('data:audio/wav')) {
              el.pause();
              el.currentTime = 0;
            }
          })
          .catch(() => {});
      }
    }
  } catch {
    // ignore element prime failure
  }
}

export function stopAllTtsPlayback(): number {
  playbackToken += 1;
  activeOnEnded = null;
  clearSpeechTimers();

  if (activeStreamAbort) {
    try {
      activeStreamAbort.abort();
    } catch {
      // ignore
    }
    activeStreamAbort = null;
  }

  if (activeStreamNodes.length > 0) {
    for (const node of activeStreamNodes) {
      try {
        node.onended = null;
        node.stop();
        node.disconnect();
      } catch {
        // ignore
      }
    }
    activeStreamNodes = [];
  }

  if (activeBufferSource) {
    try {
      activeBufferSource.onended = null;
      activeBufferSource.stop();
      activeBufferSource.disconnect();
    } catch {
      // ignore
    }
    activeBufferSource = null;
  }

  if (sharedAudioEl) {
    try {
      sharedAudioEl.onended = null;
      sharedAudioEl.onerror = null;
      sharedAudioEl.pause();
      if (sharedAudioEl.readyState > 0) {
        sharedAudioEl.currentTime = 0;
      }
    } catch {
      // ignore
    }
  }

  if (activeObjectUrl) {
    try {
      URL.revokeObjectURL(activeObjectUrl);
    } catch {
      // ignore
    }
    activeObjectUrl = null;
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }

  updateMediaSessionMetadata('', 'none');
  emitSnapshot({ isPlaying: false, isPaused: false, label: '', canPauseResume: false });
  return playbackToken;
}

function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const clean = base64.includes(',') ? base64.split(',')[1] : base64;
  const binary = atob(clean.replace(/\s+/g, ''));
  const len = binary.length;
  const buffer = new ArrayBuffer(len);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function playTtsAudioBase64(params: {
  base64: string;
  mimeType?: string;
  language: string;
  fallbackText: string;
  label?: string;
  token?: number;
  preferBackgroundMedia?: boolean;
  onEnded: () => void;
}): Promise<boolean> {
  const myToken = params.token ?? playbackToken;
  if (!isPlaybackTokenValid(myToken)) return false;

  const displayLabel = (params.label || params.fallbackText || 'SHIGA BOT').slice(0, 72);
  let finished = false;
  const finishOnce = () => {
    if (finished) return;
    finished = true;
    activeOnEnded = null;
    if (isPlaybackTokenValid(myToken)) {
      updateMediaSessionMetadata('', 'none');
      emitSnapshot({ isPlaying: false, isPaused: false, label: '', canPauseResume: false });
      params.onEnded();
    }
  };
  activeOnEnded = finishOnce;

  const mime = params.mimeType || 'audio/wav';
  const bytes = base64ToUint8Array(params.base64);

  // Strategy 1 (preferred for Android / APK / iOS background & lock-screen audio):
  // HTMLAudioElement + MediaSession API keeps audio playing even when user leaves/minimizes app
  const el = getOrCreateAudioElement();
  if (el && params.preferBackgroundMedia !== false) {
    try {
      if (activeObjectUrl) {
        URL.revokeObjectURL(activeObjectUrl);
        activeObjectUrl = null;
      }
      const blob = new Blob([bytes], { type: mime });
      const blobUrl = URL.createObjectURL(blob);
      activeObjectUrl = blobUrl;

      el.muted = false;
      el.volume = 1;
      el.src = blobUrl;

      await new Promise<void>((resolve, reject) => {
        let started = false;
        const startTimeout = window.setTimeout(() => {
          if (!started) reject(new Error('Audio element play timeout'));
        }, 2000);

        el.onended = () => {
          window.clearTimeout(startTimeout);
          if (activeObjectUrl === blobUrl) {
            URL.revokeObjectURL(blobUrl);
            activeObjectUrl = null;
          }
          finishOnce();
        };
        el.onerror = () => {
          window.clearTimeout(startTimeout);
          if (!started) reject(new Error('Audio element error'));
          else finishOnce();
        };

        const p = el.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            window.clearTimeout(startTimeout);
            if (!isPlaybackTokenValid(myToken)) {
              try {
                el.pause();
                el.removeAttribute('src');
                el.load();
              } catch {
                // ignore
              }
              reject(new Error('Stale playback'));
              return;
            }
            started = true;
            updateMediaSessionMetadata(displayLabel, 'playing');
            emitSnapshot({
              isPlaying: true,
              isPaused: false,
              label: displayLabel,
              canPauseResume: true,
            });
            resolve();
          }).catch((err) => {
            window.clearTimeout(startTimeout);
            reject(err);
          });
        } else {
          window.clearTimeout(startTimeout);
          started = true;
          updateMediaSessionMetadata(displayLabel, 'playing');
          emitSnapshot({
            isPlaying: true,
            isPaused: false,
            label: displayLabel,
            canPauseResume: true,
          });
          resolve();
        }
      });
      return true;
    } catch {
      if (activeObjectUrl) {
        URL.revokeObjectURL(activeObjectUrl);
        activeObjectUrl = null;
      }
      if (!isPlaybackTokenValid(myToken)) return false;
    }
  }

  // Strategy 2: Web Audio API decodeAudioData (in case HTMLAudioElement autoplay was denied)
  const ctx = getOrCreateAudioContext();
  if (ctx) {
    try {
      if (ctx.state === 'suspended') {
        await Promise.race([
          ctx.resume(),
          new Promise<never>((_, reject) =>
            window.setTimeout(() => reject(new Error('AudioContext resume timeout')), 800)
          ),
        ]);
      }
      if (!isPlaybackTokenValid(myToken)) return false;

      const arrayBuf: ArrayBuffer = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength
      );
      const audioBuf = await ctx.decodeAudioData(arrayBuf);
      if (!isPlaybackTokenValid(myToken)) return false;

      if (activeBufferSource) {
        try {
          activeBufferSource.onended = null;
          activeBufferSource.stop();
          activeBufferSource.disconnect();
        } catch {
          // ignore
        }
        activeBufferSource = null;
      }

      const src = ctx.createBufferSource();
      src.buffer = audioBuf;
      src.connect(ctx.destination);
      src.onended = () => {
        if (activeBufferSource === src) activeBufferSource = null;
        finishOnce();
      };
      activeBufferSource = src;
      updateMediaSessionMetadata(displayLabel, 'playing');
      emitSnapshot({
        isPlaying: true,
        isPaused: false,
        label: displayLabel,
        canPauseResume: false,
      });
      src.start(0);
      return true;
    } catch {
      if (!isPlaybackTokenValid(myToken)) return false;
    }
  }

  return speakWithBrowserSynthesis(params.fallbackText, params.language, finishOnce, myToken);
}

/**
 * Streams raw 24kHz 16-bit signed LE PCM audio directly from `/api/.../tts/stream`
 * so voice playback begins on the very first chunk (~250ms) with zero lag.
 * If the server serves a cached WAV JSON payload, delegates automatically to `playTtsAudioBase64`.
 */
export async function playStreamingTtsPcm(params: {
  url: string;
  token?: string | null;
  body: Record<string, unknown>;
  language: string;
  fallbackText: string;
  label?: string;
  playbackToken?: number;
  preferBackgroundMedia?: boolean;
  onEnded: () => void;
}): Promise<boolean> {
  const myToken = params.playbackToken ?? playbackToken;
  if (!isPlaybackTokenValid(myToken)) return false;

  const displayLabel = (params.label || params.fallbackText || 'SHIGA BOT').slice(0, 72);
  let finished = false;
  const finishOnce = () => {
    if (finished) return;
    finished = true;
    activeOnEnded = null;
    if (activeStreamEndTimer !== null) {
      window.clearTimeout(activeStreamEndTimer);
      activeStreamEndTimer = null;
    }
    if (isPlaybackTokenValid(myToken)) {
      updateMediaSessionMetadata('', 'none');
      emitSnapshot({ isPlaying: false, isPaused: false, label: '', canPauseResume: false });
      params.onEnded();
    }
  };
  activeOnEnded = finishOnce;

  const controller = new AbortController();
  activeStreamAbort = controller;
  const connectTimeout = window.setTimeout(() => controller.abort(), 5200);

  try {
    const res = await fetch(params.url, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(params.token ? { Authorization: `Bearer ${params.token}` } : {}),
      },
      body: JSON.stringify(params.body),
    });
    window.clearTimeout(connectTimeout);

    if (!isPlaybackTokenValid(myToken)) return false;
    if (!res.ok) return false;

    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('application/json')) {
      const data = await res.json();
      if (!isPlaybackTokenValid(myToken)) return false;
      if (data?.fallbackBrowserSynthesis) {
        return false;
      }
      if (data?.audioBase64) {
        return await playTtsAudioBase64({
          base64: data.audioBase64,
          mimeType: data.mimeType || 'audio/wav',
          language: params.language,
          fallbackText: params.fallbackText,
          label: displayLabel,
          token: myToken,
          preferBackgroundMedia: params.preferBackgroundMedia,
          onEnded: params.onEnded,
        });
      }
      return false;
    }

    const reader = res.body?.getReader();
    const ctx = getOrCreateAudioContext();
    if (!reader || !ctx) {
      return false;
    }

    if (ctx.state === 'suspended') {
      await Promise.race([
        ctx.resume(),
        new Promise<void>((resolve) => window.setTimeout(resolve, 400)),
      ]);
    }
    if (!isPlaybackTokenValid(myToken)) {
      void reader.cancel().catch(() => {});
      return false;
    }

    const SAMPLE_RATE = 24000;
    // Buffer incoming network fragments into >= 400ms (19,200 bytes) frames to eliminate micro-chunk clicks & stuttering
    const MIN_BATCH_BYTES = 19200;
    let nextStartTime = ctx.currentTime + 0.14;
    let pendingPcm = new Uint8Array(0);
    let anyAudioScheduled = false;

    const flushPcmBatch = (forceAll: boolean) => {
      const available = pendingPcm.byteLength;
      if (available < 2) return;
      if (!forceAll && available < MIN_BATCH_BYTES) return;

      const usableBytes = available - (available % 2);
      if (usableBytes <= 0) return;

      const slice = pendingPcm.subarray(0, usableBytes);
      const leftover = pendingPcm.subarray(usableBytes);
      pendingPcm = leftover.byteLength > 0 ? new Uint8Array(leftover) : new Uint8Array(0);

      const sampleCount = usableBytes / 2;
      const float32 = new Float32Array(sampleCount);
      for (let i = 0; i < sampleCount; i += 1) {
        const lo = slice[i * 2];
        const hi = slice[i * 2 + 1];
        let val = (hi << 8) | lo;
        if (val >= 0x8000) val -= 0x10000;
        float32[i] = val / 32768;
      }

      const audioBuf = ctx.createBuffer(1, sampleCount, SAMPLE_RATE);
      audioBuf.getChannelData(0).set(float32);
      const src = ctx.createBufferSource();
      src.buffer = audioBuf;
      src.connect(ctx.destination);

      if (nextStartTime < ctx.currentTime + 0.015) {
        nextStartTime = ctx.currentTime + 0.04;
      }
      src.start(nextStartTime);
      nextStartTime += audioBuf.duration;
      anyAudioScheduled = true;
      activeStreamNodes.push(src);
    };

    updateMediaSessionMetadata(displayLabel, 'playing');
    emitSnapshot({
      isPlaying: true,
      isPaused: false,
      label: displayLabel,
      canPauseResume: false,
    });

    while (true) {
      const { value, done } = await reader.read();
      if (!isPlaybackTokenValid(myToken)) {
        void reader.cancel().catch(() => {});
        return false;
      }
      if (done) {
        flushPcmBatch(true);
        break;
      }
      if (!value || value.byteLength === 0) continue;

      const merged = new Uint8Array(pendingPcm.byteLength + value.byteLength);
      merged.set(pendingPcm, 0);
      merged.set(value, pendingPcm.byteLength);
      pendingPcm = merged;
      flushPcmBatch(false);
    }

    if (!isPlaybackTokenValid(myToken)) return false;
    if (!anyAudioScheduled) {
      return false;
    }

    const remainingMs = Math.max(80, Math.ceil((nextStartTime - ctx.currentTime) * 1000) + 120);
    activeStreamEndTimer = window.setTimeout(() => {
      activeStreamNodes = [];
      finishOnce();
    }, remainingMs);
    return true;
  } catch {
    window.clearTimeout(connectTimeout);
    return false;
  } finally {
    if (activeStreamAbort === controller) {
      activeStreamAbort = null;
    }
  }
}

let cachedVoices: SpeechSynthesisVoice[] = [];
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  try {
    const refreshVoices = () => {
      cachedVoices = window.speechSynthesis.getVoices() || [];
    };
    refreshVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
  } catch {
    // ignore
  }
}

function splitSpeechIntoNaturalPhrases(text: string): string[] {
  const clean = text.replace(/\s+/g, ' ').trim().slice(0, 520);
  if (!clean) return [];
  const rawSentences = clean.match(/[^.!?]+[.!?]*/g) || [clean];
  const phrases: string[] = [];
  for (const s of rawSentences) {
    const part = s.trim();
    if (!part) continue;
    if (part.length <= 135) {
      phrases.push(part);
    } else {
      // Split long sentences cleanly on commas/clauses so mobile TTS never chokes or stutters
      const subParts = part.split(/([,;:]\s+)/);
      let current = '';
      for (const seg of subParts) {
        if ((current + seg).length > 135 && current.trim()) {
          phrases.push(current.trim());
          current = seg;
        } else {
          current += seg;
        }
      }
      if (current.trim()) phrases.push(current.trim());
    }
  }
  return phrases.length > 0 ? phrases : [clean];
}

export function speakWithBrowserSynthesis(
  text: string,
  language: string,
  onEnded: () => void,
  token?: number
): boolean {
  const myToken = token ?? playbackToken;
  let finished = false;
  const finishOnce = () => {
    if (finished) return;
    finished = true;
    activeOnEnded = null;
    clearSpeechTimers();
    if (isPlaybackTokenValid(myToken)) {
      emitSnapshot({ isPlaying: false, isPaused: false, label: '', canPauseResume: false });
      onEnded();
    }
  };
  activeOnEnded = finishOnce;

  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const synth = window.speechSynthesis;
      const wasActive = synth.speaking || synth.pending;
      clearSpeechTimers();
      if (wasActive) {
        synth.cancel();
      }
      if (synth.paused) {
        try {
          synth.resume();
        } catch {
          // ignore
        }
      }

      const phrases = splitSpeechIntoNaturalPhrases(text);
      if (phrases.length === 0) {
        finishOnce();
        return false;
      }

      const locale = resolveBcp47Locale(language);
      const langPrefix = locale.split('-')[0].toLowerCase();
      let selectedVoice: SpeechSynthesisVoice | undefined;
      try {
        const voices = cachedVoices.length > 0 ? cachedVoices : synth.getVoices();
        if (voices.length > 0) cachedVoices = voices;
        selectedVoice =
          voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase() && v.localService) ||
          voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase()) ||
          voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix) && v.localService) ||
          voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));
      } catch {
        // ignore voice lookup errors
      }

      let currentIdx = 0;
      let transitioning = false;

      const speakNextPhrase = () => {
        if (!isPlaybackTokenValid(myToken) || finished) return;
        if (currentIdx >= phrases.length) {
          finishOnce();
          return;
        }
        const phraseText = phrases[currentIdx];
        currentIdx += 1;

        const utter = new SpeechSynthesisUtterance(phraseText);
        utter.lang = locale;
        utter.rate = 1.0;
        utter.pitch = 1.0;
        if (selectedVoice) utter.voice = selectedVoice;

        transitioning = false;
        utter.onend = () => {
          if (!isPlaybackTokenValid(myToken) || finished) return;
          if (currentIdx >= phrases.length) {
            finishOnce();
          } else {
            transitioning = true;
            speakNextPhrase();
          }
        };
        utter.onerror = () => {
          if (!isPlaybackTokenValid(myToken) || finished) return;
          if (currentIdx < phrases.length) {
            transitioning = true;
            speakNextPhrase();
          } else {
            finishOnce();
          }
        };

        try {
          if (synth.paused) synth.resume();
          synth.speak(utter);
        } catch {
          finishOnce();
        }
      };

      const startQueue = () => {
        if (!isPlaybackTokenValid(myToken) || finished) return;

        const totalChars = phrases.reduce((acc, p) => acc + p.length, 0);
        const maxWaitMs = Math.max(5500, Math.min(32000, totalChars * 115));
        speechWatchdogTimer = window.setTimeout(() => finishOnce(), maxWaitMs);

        let sawSpeaking = false;
        let idleChecks = 0;
        speechPollTimer = window.setInterval(() => {
          if (!isPlaybackTokenValid(myToken)) {
            clearSpeechTimers();
            return;
          }
          if (synth.paused) {
            try {
              synth.resume();
            } catch {
              // ignore
            }
          }
          if (synth.speaking || transitioning) {
            sawSpeaking = true;
            idleChecks = 0;
          } else if (sawSpeaking && !synth.pending && currentIdx >= phrases.length) {
            finishOnce();
          } else if (!synth.pending) {
            idleChecks += 1;
            if (idleChecks >= 10) {
              finishOnce();
            }
          }
        }, 500);

        emitSnapshot({
          isPlaying: true,
          isPaused: false,
          label: phrases[0].slice(0, 72),
          canPauseResume: false,
        });
        speakNextPhrase();
      };

      if (wasActive) {
        window.setTimeout(startQueue, 55);
      } else {
        startQueue();
      }
      return true;
    }
  } catch {
    // ignore synthesis error
  }
  finishOnce();
  return false;
}
