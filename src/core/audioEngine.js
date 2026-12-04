// Multi-Provider Neural Audio Engine: Clipchamp (Microsoft Neural) + ElevenLabs + Word-by-Word Sync
const VOICE_CFG_KEY = 'fb_voice_provider_v6';

export const CLIPCHAMP_VOICES = [
  { id: 'es-CO-SalomeNeural', name: 'Salomé (Colombia · Clipchamp)', lang: 'es-CO', match: ['salome', 'salomé'] },
  { id: 'es-CO-GonzaloNeural', name: 'Gonzalo (Colombia · Clipchamp)', lang: 'es-CO', match: ['gonzalo'] },
  { id: 'es-MX-DaliaNeural', name: 'Dalia (México · Clipchamp)', lang: 'es-MX', match: ['dalia'] },
  { id: 'es-MX-JorgeNeural', name: 'Jorge (México · Clipchamp)', lang: 'es-MX', match: ['jorge'] },
  { id: 'es-ES-ElviraNeural', name: 'Elvira (España · Clipchamp)', lang: 'es-ES', match: ['elvira'] },
  { id: 'es-ES-AlvaroNeural', name: 'Álvaro (España · Clipchamp)', lang: 'es-ES', match: ['alvaro', 'álvaro'] },
  { id: 'es-AR-ElenaNeural', name: 'Elena (Argentina · Clipchamp)', lang: 'es-AR', match: ['elena'] },
  { id: 'es-US-PalomaNeural', name: 'Paloma (EE. UU. · Clipchamp)', lang: 'es-US', match: ['paloma'] },
  { id: 'en-US-JennyNeural', name: 'Jenny (English · Clipchamp)', lang: 'en-US', match: ['jenny'] },
  { id: 'en-US-GuyNeural', name: 'Guy (English · Clipchamp)', lang: 'en-US', match: ['guy'] }
];

export const ELEVENLABS_PRESETS = [
  { id: '21m00Tcm4TlvDq8ikWAM', name: 'Rachel (ElevenLabs · Natural)', lang: 'multilingual' },
  { id: 'pNInz6obpgDQGcFmaJgB', name: 'Adam (ElevenLabs · Narrador)', lang: 'multilingual' },
  { id: 'EXAVITQu4vr4xnSDxMaL', name: 'Bella (ElevenLabs · Cálida)', lang: 'multilingual' },
  { id: 'ErXwobaYiN019PkySvjV', name: 'Antoni (ElevenLabs · Editorial)', lang: 'multilingual' },
  { id: 'MF3mGyEYCl7XYWbV9V6O', name: 'Elli (ElevenLabs · Clara)', lang: 'multilingual' },
  { id: 'TxGEqnHWrfWFTfGW9XjX', name: 'Josh (ElevenLabs · Profunda)', lang: 'multilingual' },
  { id: 'AZnzlk1XvdvUeBnXmlld', name: 'Domi (ElevenLabs · Expresiva)', lang: 'multilingual' }
];

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export class AudioStudioEngine {
  constructor(waveCanvas, callbacks = {}) {
    this.waveCanvas = waveCanvas;
    this.waveCtx = waveCanvas ? waveCanvas.getContext('2d') : null;
    this.callbacks = callbacks;

    this.providerConfig = this._loadConfig();
    this.browserVoices = [];
    this.elevenVoices = [...ELEVENLABS_PRESETS];
    this.selectedVoiceId = this.providerConfig.selectedVoiceId || CLIPCHAMP_VOICES[0].id;

    this.rate = 1.0;
    this.soundFxEnabled = true;
    this.isSpeaking = false;
    this.speakingPageNumber = null;
    this.pageQueue = [];
    this.chunkQueue = [];
    this.audioCtx = null;
    this._activeAudio = null;
    this._activeUrl = null;
    this._timer = null;
    this._wordInterval = null;
    this._syncRaf = null;
    this._wavePhase = 0;

    this._animateWave = this._animateWave.bind(this);
    requestAnimationFrame(this._animateWave);
  }

  _loadConfig() {
    try {
      const raw = localStorage.getItem(VOICE_CFG_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return {
      provider: 'clipchamp', // 'clipchamp' | 'elevenlabs'
      elevenApiKey: '',
      azureKey: '',
      azureRegion: 'eastus',
      selectedVoiceId: CLIPCHAMP_VOICES[0].id
    };
  }

  saveProviderConfig(cfg) {
    this.providerConfig = { ...this.providerConfig, ...cfg };
    try {
      localStorage.setItem(VOICE_CFG_KEY, JSON.stringify(this.providerConfig));
    } catch (_) {}
    const list = this.getAvailableVoices();
    if (list.length && !list.some((v) => v.id === this.selectedVoiceId)) {
      this.selectedVoiceId = list[0].id;
    }
  }

  getNativeMicrosoftNeuralVoices() {
    if (!this.browserVoices.length) this.loadBrowserVoices();
    return this.browserVoices.filter((bv) =>
      /microsoft/i.test(bv.name) && /online|natural|neural/i.test(bv.name)
    );
  }

  getClipchampDetectionInfo() {
    if (this.providerConfig.provider === 'elevenlabs') {
      if (this.providerConfig.elevenApiKey) {
        return {
          status: 'ready',
          shortLabel: 'ElevenLabs API activa',
          detail: 'Conectado con tu API Key de ElevenLabs (Multilingual v2 + sincronización exacta por milisegundo).'
        };
      }
      return {
        status: 'warn',
        shortLabel: 'ElevenLabs (falta API Key)',
        detail: 'Agrega tu ElevenLabs API Key abajo para usar las voces de ElevenLabs; sin clave se usará la voz del navegador.'
      };
    }

    if (this.providerConfig.azureKey && this.providerConfig.azureRegion) {
      return {
        status: 'ready',
        shortLabel: 'Clipchamp Neural (Azure API)',
        detail: `Conectado a Azure Speech (${this.providerConfig.azureRegion}). Voces neuronales de Clipchamp activas en cualquier navegador.`
      };
    }

    const msNatural = this.getNativeMicrosoftNeuralVoices();
    if (msNatural.length > 0) {
      return {
        status: 'ready',
        shortLabel: `Clipchamp nativo (${msNatural.length} voces)`,
        detail: `Se detectaron ${msNatural.length} voces Microsoft Online (Natural) de Clipchamp directamente en este navegador (gratis, sin API Key).`
      };
    }

    return {
      status: 'warn',
      shortLabel: 'Voz del navegador (sin Clipchamp nativo)',
      detail: 'Este navegador (ej. Chrome/Safari) no incluye las voces nativas de Clipchamp. Para oír voces reales de Clipchamp gratis abre el sitio en Microsoft Edge, o configura una clave gratuita de Azure Speech / ElevenLabs aquí.'
    };
  }

  getProviderLabel() {
    return this.getClipchampDetectionInfo().shortLabel;
  }

  async fetchElevenLabsVoices(apiKey) {
    const key = (apiKey || this.providerConfig.elevenApiKey || '').trim();
    if (!key) return this.elevenVoices;
    const res = await fetch('https://api.elevenlabs.io/v1/voices', {
      headers: { 'xi-api-key': key }
    });
    if (!res.ok) throw new Error(`ElevenLabs HTTP ${res.status}`);
    const data = await res.json();
    if (Array.isArray(data.voices) && data.voices.length) {
      this.elevenVoices = data.voices.map((v) => ({
        id: v.voice_id,
        name: `${v.name} (ElevenLabs)`,
        lang: 'multilingual'
      }));
    }
    return this.elevenVoices;
  }

  loadBrowserVoices() {
    if (!('speechSynthesis' in window)) return [];
    const raw = window.speechSynthesis.getVoices() || [];
    this.browserVoices = [...raw].sort((a, b) => {
      const aNat = /natural|neural|online/i.test(a.name) ? 0 : 1;
      const bNat = /natural|neural|online/i.test(b.name) ? 0 : 1;
      if (aNat !== bNat) return aNat - bNat;
      const aEs = a.lang.toLowerCase().startsWith('es') ? 0 : 1;
      const bEs = b.lang.toLowerCase().startsWith('es') ? 0 : 1;
      if (aEs !== bEs) return aEs - bEs;
      return a.name.localeCompare(b.name);
    });
    return this.browserVoices;
  }

  getAvailableVoices() {
    if (this.providerConfig.provider === 'elevenlabs') {
      return this.elevenVoices;
    }
    // If browser natively exposes Microsoft Online (Natural) voices (Edge), surface them first + presets
    if (!this.providerConfig.azureKey) {
      const msNatural = this.getNativeMicrosoftNeuralVoices();
      if (msNatural.length > 0) {
        const esFirst = [...msNatural].sort((a, b) => {
          const aEs = a.lang.toLowerCase().startsWith('es') ? 0 : 1;
          const bEs = b.lang.toLowerCase().startsWith('es') ? 0 : 1;
          return aEs - bEs || a.name.localeCompare(b.name);
        });
        return esFirst.map((bv) => ({
          id: `native::${bv.name}`,
          name: bv.name.replace(/^Microsoft\s+/i, '').replace(/\s*Online\s*\(Natural\)/i, ' (Clipchamp)'),
          lang: bv.lang,
          nativeName: bv.name
        }));
      }
    }
    return CLIPCHAMP_VOICES;
  }

  unlock() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        if (!this.audioCtx) this.audioCtx = new AC();
        if (this.audioCtx.state === 'suspended') this.audioCtx.resume();
      }
    } catch (_) {}
  }

  playFlipSFX() {
    if (!this.soundFxEnabled) return;
    try {
      this.unlock();
      const ctx = this.audioCtx;
      if (!ctx) return;
      const dur = 0.19;
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / data.length) * Math.PI) * 0.16;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(750, ctx.currentTime);
      filter.frequency.exponentialRampToValueAtTime(2400, ctx.currentTime + dur);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.32, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start();
    } catch (_) {}
  }

  playTestChime() {
    try {
      this.unlock();
      const ctx = this.audioCtx;
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(659.25, ctx.currentTime + 0.15);
      g.gain.setValueAtTime(0.09, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.26);
    } catch (_) {}
  }

  _clearTimers() {
    clearTimeout(this._timer);
    clearInterval(this._wordInterval);
    if (this._syncRaf) {
      cancelAnimationFrame(this._syncRaf);
      this._syncRaf = null;
    }
    if (this._activeAudio) {
      try {
        this._activeAudio.pause();
        this._activeAudio.src = '';
      } catch (_) {}
      this._activeAudio = null;
    }
    if (this._activeUrl) {
      URL.revokeObjectURL(this._activeUrl);
      this._activeUrl = null;
    }
  }

  stop() {
    this._clearTimers();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    this.pageQueue = [];
    this.chunkQueue = [];
    this.isSpeaking = false;
    this.speakingPageNumber = null;
    if (this.callbacks.onWordBoundary) this.callbacks.onWordBoundary(null);
    if (this.callbacks.onStateChange) this.callbacks.onStateChange(false, null);
  }

  _emitWord(pageNumber, charIndex, charLength) {
    if (this.callbacks.onWordBoundary) {
      this.callbacks.onWordBoundary({ pageNumber, charIndex, charLength });
    }
  }

  speakPages(pages) {
    this.unlock();
    this._clearTimers();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();

    const validPages = (pages || []).filter((p) => (p.text || '').trim().length > 0);
    if (!validPages.length) {
      this.stop();
      if (this.callbacks.onError) this.callbacks.onError('No hay texto detectado en esta página para narrar.');
      return;
    }

    this.isSpeaking = true;
    this.pageQueue = [...validPages];

    const prov = this.providerConfig.provider;
    if (prov === 'elevenlabs' && this.providerConfig.elevenApiKey) {
      this._speakNextPageElevenLabs();
      return;
    }
    if (prov === 'clipchamp' && this.providerConfig.azureKey && this.providerConfig.azureRegion) {
      this._speakNextPageAzure();
      return;
    }

    // Free instant mode: Browser speechSynthesis prioritizing Microsoft Natural (Clipchamp) voices
    this._speakPagesBrowser(validPages);
  }

  // --- PROVIDER 1: ELEVENLABS API WITH EXACT CHARACTER TIMESTAMPS ---
  async _speakNextPageElevenLabs() {
    if (!this.isSpeaking) return;
    if (!this.pageQueue.length) {
      this._finishAll();
      return;
    }

    const page = this.pageQueue.shift();
    this.speakingPageNumber = page.pageNumber;
    if (this.callbacks.onStateChange) this.callbacks.onStateChange(true, page.pageNumber);

    const voiceId = this.selectedVoiceId || ELEVENLABS_PRESETS[0].id;
    const key = this.providerConfig.elevenApiKey.trim();

    try {
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps`, {
        method: 'POST',
        headers: {
          'xi-api-key': key,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          text: page.text,
          model_id: 'eleven_multilingual_v2',
          voice_settings: { stability: 0.5, similarity_boost: 0.78 }
        })
      });

      if (!res.ok) throw new Error(`ElevenLabs (${res.status})`);
      const data = await res.json();
      if (!this.isSpeaking) return;

      const audioBytes = Uint8Array.from(atob(data.audio_base64), (c) => c.charCodeAt(0));
      const blob = new Blob([audioBytes], { type: 'audio/mpeg' });
      const url = URL.createObjectURL(blob);
      this._activeUrl = url;

      const audioEl = new Audio(url);
      audioEl.playbackRate = this.rate;
      this._activeAudio = audioEl;

      const align = data.alignment || data.normalized_alignment;
      const starts = align?.character_start_times_seconds || [];
      const ends = align?.character_end_times_seconds || [];

      const track = () => {
        if (!this.isSpeaking || this._activeAudio !== audioEl) return;
        const t = audioEl.currentTime;
        if (starts.length) {
          let ci = 0;
          for (let i = 0; i < starts.length; i++) {
            if (t >= starts[i]) ci = i;
            else break;
          }
          // Expand ci to full word span
          const span = this._wordSpanAt(page.text, ci);
          this._emitWord(page.pageNumber, span.start, span.len);
        } else if (audioEl.duration > 0) {
          const frac = Math.min(0.999, t / audioEl.duration);
          const span = this._wordSpanAt(page.text, Math.floor(frac * page.text.length));
          this._emitWord(page.pageNumber, span.start, span.len);
        }
        this._syncRaf = requestAnimationFrame(track);
      };

      audioEl.onended = () => {
        if (this.isSpeaking) this._speakNextPageElevenLabs();
      };
      audioEl.onerror = () => {
        if (this.isSpeaking) this._speakNextPageElevenLabs();
      };

      await audioEl.play();
      this._syncRaf = requestAnimationFrame(track);
    } catch (err) {
      if (this.callbacks.onError) {
        this.callbacks.onError(`ElevenLabs falló (${err.message}). Usando voz del navegador.`);
      }
      this._speakPagesBrowser([page, ...this.pageQueue]);
    }
  }

  // --- PROVIDER 2: CLIPCHAMP / MICROSOFT AZURE NEURAL TTS ---
  async _speakNextPageAzure() {
    if (!this.isSpeaking) return;
    if (!this.pageQueue.length) {
      this._finishAll();
      return;
    }

    const page = this.pageQueue.shift();
    this.speakingPageNumber = page.pageNumber;
    if (this.callbacks.onStateChange) this.callbacks.onStateChange(true, page.pageNumber);

    const voiceObj = CLIPCHAMP_VOICES.find((v) => v.id === this.selectedVoiceId) || CLIPCHAMP_VOICES[0];
    const region = this.providerConfig.azureRegion.trim();
    const key = this.providerConfig.azureKey.trim();
    const pctRate = Math.round((this.rate - 1) * 100);
    const rateAttr = `${pctRate >= 0 ? '+' : ''}${pctRate}%`;

    const ssml = `<speak version='1.0' xml:lang='${voiceObj.lang}'><voice name='${voiceObj.id}'><prosody rate='${rateAttr}'>${escapeXml(page.text)}</prosody></voice></speak>`;

    try {
      const res = await fetch(`https://${encodeURIComponent(region)}.tts.speech.microsoft.com/cognitiveservices/v1`, {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': key,
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': 'audio-24khz-96kbitrate-mono-mp3'
        },
        body: ssml
      });
      if (!res.ok) throw new Error(`Azure TTS (${res.status})`);
      const blob = await res.blob();
      if (!this.isSpeaking) return;

      const url = URL.createObjectURL(blob);
      this._activeUrl = url;
      const audioEl = new Audio(url);
      this._activeAudio = audioEl;

      const track = () => {
        if (!this.isSpeaking || this._activeAudio !== audioEl) return;
        if (audioEl.duration > 0) {
          const frac = Math.min(0.999, audioEl.currentTime / audioEl.duration);
          const span = this._wordSpanAt(page.text, Math.floor(frac * page.text.length));
          this._emitWord(page.pageNumber, span.start, span.len);
        }
        this._syncRaf = requestAnimationFrame(track);
      };

      audioEl.onended = () => {
        if (this.isSpeaking) this._speakNextPageAzure();
      };
      audioEl.onerror = () => {
        if (this.isSpeaking) this._speakNextPageAzure();
      };

      await audioEl.play();
      this._syncRaf = requestAnimationFrame(track);
    } catch (err) {
      if (this.callbacks.onError) {
        this.callbacks.onError(`Clipchamp Azure falló (${err.message}). Usando voz del navegador.`);
      }
      this._speakPagesBrowser([page, ...this.pageQueue]);
    }
  }

  // --- PROVIDER 3 (DEFAULT FREE): BROWSER SPEECH SYNTHESIS WITH MICROSOFT NATURAL MATCHING ---
  _splitIndexedChunks(text) {
    const out = [];
    const regex = /[^.!?\n]+[.!?\n]*/g;
    let m;
    while ((m = regex.exec(text)) !== null) {
      const raw = m[0];
      const leadSpace = raw.length - raw.trimStart().length;
      const clean = raw.trim();
      if (!clean) continue;
      const baseStart = m.index + leadSpace;

      if (clean.length <= 165) {
        out.push({ text: clean, baseOffset: baseStart });
      } else {
        // Break long sentences cleanly while preserving exact baseOffset
        let cursor = 0;
        while (cursor < clean.length) {
          let end = Math.min(clean.length, cursor + 165);
          if (end < clean.length) {
            const lastSp = clean.lastIndexOf(' ', end);
            if (lastSp > cursor + 40) end = lastSp;
          }
          const sub = clean.slice(cursor, end).trim();
          if (sub) {
            const subLead = clean.slice(cursor, end).length - clean.slice(cursor, end).trimStart().length;
            out.push({ text: sub, baseOffset: baseStart + cursor + subLead });
          }
          cursor = end;
          while (cursor < clean.length && clean[cursor] === ' ') cursor++;
        }
      }
    }
    return out;
  }

  _matchBrowserVoice() {
    if (!this.browserVoices.length) this.loadBrowserVoices();
    if (String(this.selectedVoiceId || '').startsWith('native::')) {
      const targetName = this.selectedVoiceId.slice('native::'.length);
      const exactNative = this.browserVoices.find((bv) => bv.name === targetName);
      if (exactNative) return exactNative;
    }
    const target = CLIPCHAMP_VOICES.find((v) => v.id === this.selectedVoiceId);
    if (target && this.browserVoices.length) {
      // 1. Exact Microsoft Natural/Neural voice match (works natively in Microsoft Edge!)
      const exact = this.browserVoices.find((bv) =>
        target.match.some((kw) => bv.name.toLowerCase().includes(kw))
      );
      if (exact) return exact;

      // 2. Same locale natural voice
      const sameLocale = this.browserVoices.find((bv) =>
        bv.lang.toLowerCase() === target.lang.toLowerCase()
      );
      if (sameLocale) return sameLocale;

      // 3. Same language prefix (e.g. 'es')
      const langPrefix = target.lang.slice(0, 2).toLowerCase();
      const sameLang = this.browserVoices.find((bv) =>
        bv.lang.toLowerCase().startsWith(langPrefix)
      );
      if (sameLang) return sameLang;
    }
    return this.browserVoices[0] || null;
  }

  _speakPagesBrowser(pages) {
    if (!('speechSynthesis' in window)) {
      if (this.callbacks.onError) this.callbacks.onError('Tu navegador no soporta síntesis de voz.');
      this.stop();
      return;
    }

    const queue = [];
    pages.forEach((p) => {
      this._splitIndexedChunks(p.text || '').forEach((c) => {
        queue.push({ pageNumber: p.pageNumber, text: c.text, baseOffset: c.baseOffset });
      });
    });

    if (!queue.length) {
      this.stop();
      return;
    }

    this.chunkQueue = queue;
    this._timer = setTimeout(() => {
      if (this.isSpeaking) this._nextBrowserChunk();
    }, 60);
  }

  _nextBrowserChunk() {
    clearInterval(this._wordInterval);
    if (!this.isSpeaking) return;
    if (!this.chunkQueue.length) {
      this._finishAll();
      return;
    }

    const item = this.chunkQueue.shift();
    if (this.speakingPageNumber !== item.pageNumber) {
      this.speakingPageNumber = item.pageNumber;
      if (this.callbacks.onStateChange) this.callbacks.onStateChange(true, item.pageNumber);
    }

    const u = new SpeechSynthesisUtterance(item.text);
    const chosen = this._matchBrowserVoice();
    if (chosen) {
      u.voice = chosen;
      u.lang = chosen.lang;
    } else {
      u.lang = 'es-ES';
    }
    u.rate = this.rate;
    u.volume = 1.0;

    // Native word boundary sync + smooth fallback timer for mobile browsers that omit onboundary
    let gotNativeBoundary = false;
    const words = [];
    const wRe = /\S+/g;
    let wm;
    while ((wm = wRe.exec(item.text)) !== null) {
      words.push({ start: item.baseOffset + wm.index, len: wm[0].length });
    }
    let fallbackIdx = 0;

    if (words.length) {
      this._emitWord(item.pageNumber, words[0].start, words[0].len);
      const msPerWord = Math.max(140, Math.round((60000 / (155 * this.rate))));
      this._wordInterval = setInterval(() => {
        if (gotNativeBoundary || !this.isSpeaking) return;
        fallbackIdx = Math.min(words.length - 1, fallbackIdx + 1);
        this._emitWord(item.pageNumber, words[fallbackIdx].start, words[fallbackIdx].len);
      }, msPerWord);
    }

    u.onboundary = (ev) => {
      if (!this.isSpeaking) return;
      if (ev.name === 'word' || typeof ev.charIndex === 'number') {
        gotNativeBoundary = true;
        const span = this._wordSpanAt(item.text, ev.charIndex);
        this._emitWord(item.pageNumber, item.baseOffset + span.start, span.len);
      }
    };

    u.onend = () => {
      clearInterval(this._wordInterval);
      if (this.isSpeaking) this._nextBrowserChunk();
    };

    u.onerror = (ev) => {
      clearInterval(this._wordInterval);
      if (ev && ev.error === 'interrupted') return;
      this.stop();
      if (this.callbacks.onError) {
        this.callbacks.onError('El navegador bloqueó el audio automático. Pulsa Escuchar o Probar voz.');
      }
    };

    try {
      window.speechSynthesis.resume();
      window.speechSynthesis.speak(u);
    } catch (_) {
      this.stop();
    }
  }

  _wordSpanAt(text, idx) {
    const safeIdx = Math.max(0, Math.min(text.length - 1, idx || 0));
    let start = safeIdx;
    while (start > 0 && !/\s/.test(text[start - 1])) start--;
    let end = safeIdx;
    while (end < text.length && !/\s/.test(text[end])) end++;
    return { start, len: Math.max(1, end - start) };
  }

  _finishAll() {
    this._clearTimers();
    this.isSpeaking = false;
    this.speakingPageNumber = null;
    if (this.callbacks.onWordBoundary) this.callbacks.onWordBoundary(null);
    if (this.callbacks.onStateChange) this.callbacks.onStateChange(false, null);
    if (this.callbacks.onComplete) this.callbacks.onComplete();
  }

  _animateWave() {
    if (this.waveCtx && this.waveCanvas) {
      const ctx = this.waveCtx;
      const w = this.waveCanvas.width;
      const h = this.waveCanvas.height;
      ctx.clearRect(0, 0, w, h);

      const bars = 12;
      const gap = 3;
      const barW = (w - gap * (bars + 1)) / bars;
      this._wavePhase += this.isSpeaking ? 0.16 : 0.03;

      for (let i = 0; i < bars; i++) {
        const amp = this.isSpeaking
          ? 0.25 + 0.7 * Math.abs(Math.sin(this._wavePhase + i * 0.65))
          : 0.14 + 0.08 * Math.sin(this._wavePhase + i * 0.5);
        const bh = Math.max(4, amp * (h - 8));
        const bx = gap + i * (barW + gap);
        const by = (h - bh) / 2;

        ctx.fillStyle = this.isSpeaking ? '#f59e0b' : 'rgba(148, 163, 184, 0.35)';
        ctx.beginPath();
        ctx.roundRect(bx, by, barW, bh, 3);
        ctx.fill();
      }
    }
    requestAnimationFrame(this._animateWave);
  }
}
