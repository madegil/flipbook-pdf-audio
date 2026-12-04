// VoxFolio v3 — Reliable Chunked Speech Engine + Live Waveform Visualizer + SFX
export class AudioStudioEngine {
  constructor(waveCanvas, callbacks = {}) {
    this.waveCanvas = waveCanvas;
    this.waveCtx = waveCanvas ? waveCanvas.getContext('2d') : null;
    this.callbacks = callbacks;

    this.voices = [];
    this.selectedVoiceURI = '';
    this.rate = 1.0;
    this.soundFxEnabled = true;
    this.isSpeaking = false;
    this.speakingPageNumber = null;
    this.chunkQueue = [];
    this.audioCtx = null;
    this._timer = null;
    this._wavePhase = 0;

    this._animateWave = this._animateWave.bind(this);
    requestAnimationFrame(this._animateWave);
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

  loadVoices() {
    if (!('speechSynthesis' in window)) return [];
    const raw = window.speechSynthesis.getVoices() || [];
    this.voices = [...raw].sort((a, b) => {
      const aEs = a.lang.toLowerCase().startsWith('es') ? 0 : 1;
      const bEs = b.lang.toLowerCase().startsWith('es') ? 0 : 1;
      if (aEs !== bEs) return aEs - bEs;
      return a.name.localeCompare(b.name);
    });
    if (!this.selectedVoiceURI && this.voices.length) {
      this.selectedVoiceURI = this.voices[0].voiceURI;
    }
    return this.voices;
  }

  playFlipSFX() {
    if (!this.soundFxEnabled) return;
    try {
      this.unlock();
      const ctx = this.audioCtx;
      if (!ctx) return;
      const dur = 0.17;
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / data.length) * Math.PI) * 0.18;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(800, ctx.currentTime);
      filter.frequency.exponentialRampToValueAtTime(2300, ctx.currentTime + dur);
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

  _splitChunks(text) {
    const clean = (text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    const sentences = clean.match(/[^.!?;\n]+[.!?;\n]*/g) || [clean];
    const out = [];
    let acc = '';
    sentences.forEach((s) => {
      const piece = s.trim();
      if (!piece) return;
      if ((acc + ' ' + piece).trim().length <= 155) {
        acc = (acc + ' ' + piece).trim();
      } else {
        if (acc) out.push(acc);
        if (piece.length <= 155) {
          acc = piece;
        } else {
          let sub = '';
          piece.split(' ').forEach((w) => {
            if ((sub + ' ' + w).trim().length <= 155) sub = (sub + ' ' + w).trim();
            else {
              if (sub) out.push(sub);
              sub = w;
            }
          });
          acc = sub;
        }
      }
    });
    if (acc) out.push(acc);
    return out;
  }

  stop() {
    clearTimeout(this._timer);
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    this.chunkQueue = [];
    this.isSpeaking = false;
    this.speakingPageNumber = null;
    if (this.callbacks.onStateChange) this.callbacks.onStateChange(false, null);
  }

  speakPages(pages) {
    if (!('speechSynthesis' in window)) {
      if (this.callbacks.onError) this.callbacks.onError('Tu navegador no soporta síntesis de voz.');
      return;
    }
    this.unlock();
    clearTimeout(this._timer);
    window.speechSynthesis.cancel();
    if (!this.voices.length) this.loadVoices();

    const queue = [];
    pages.forEach((p) => {
      this._splitChunks(p.text).forEach((c) => queue.push({ pageNumber: p.pageNumber, text: c }));
    });

    if (!queue.length) {
      this.stop();
      if (this.callbacks.onError) this.callbacks.onError('No hay texto detectado en esta página para narrar.');
      return;
    }

    this.chunkQueue = queue;
    this.isSpeaking = true;
    this._timer = setTimeout(() => {
      if (this.isSpeaking) this._nextChunk();
    }, 65);
  }

  _nextChunk() {
    if (!this.isSpeaking) return;
    if (!this.chunkQueue.length) {
      this.isSpeaking = false;
      this.speakingPageNumber = null;
      if (this.callbacks.onStateChange) this.callbacks.onStateChange(false, null);
      if (this.callbacks.onComplete) this.callbacks.onComplete();
      return;
    }

    const item = this.chunkQueue.shift();
    if (this.speakingPageNumber !== item.pageNumber) {
      this.speakingPageNumber = item.pageNumber;
      if (this.callbacks.onStateChange) this.callbacks.onStateChange(true, item.pageNumber);
    }

    const u = new SpeechSynthesisUtterance(item.text);
    const chosen = this.voices.find((v) => v.voiceURI === this.selectedVoiceURI);
    if (chosen) {
      u.voice = chosen;
      u.lang = chosen.lang;
    } else {
      u.lang = 'es-ES';
    }
    u.rate = this.rate;
    u.volume = 1.0;

    u.onend = () => { if (this.isSpeaking) this._nextChunk(); };
    u.onerror = (ev) => {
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
