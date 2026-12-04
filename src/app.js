// VoxFolio v3 — Main Controller
import { buildDemoPages, parsePDFFile, countWords } from './core/pdfEngine.js';
import { FlipCanvasEngine } from './core/flipCanvas.js';
import { AudioStudioEngine } from './core/audioEngine.js';

if (window.pdfjsLib) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}

const THEMES = ['dark', 'paper', 'aurora'];

const state = {
  title: 'Libro de demostración',
  pages: [],
  themeIndex: 0,
  manualViewOverride: false,
  thumbsOpen: window.innerWidth >= 1024,
  textOpen: window.innerWidth >= 1120
};

const el = {
  bookTitleBadge: document.getElementById('bookTitleBadge'),
  pdfUploadInput: document.getElementById('pdfUploadInput'),
  toggleThumbsBtn: document.getElementById('toggleThumbsBtn'),
  toggleViewBtn: document.getElementById('toggleViewBtn'),
  viewModeLabel: document.getElementById('viewModeLabel'),
  zoomOutBtn: document.getElementById('zoomOutBtn'),
  zoomInBtn: document.getElementById('zoomInBtn'),
  zoomLabel: document.getElementById('zoomLabel'),
  themeBtn: document.getElementById('themeBtn'),
  toggleTextBtn: document.getElementById('toggleTextBtn'),
  toggleSfxBtn: document.getElementById('toggleSfxBtn'),
  sfxIcon: document.getElementById('sfxIcon'),
  progressBanner: document.getElementById('progressBanner'),
  progressLabel: document.getElementById('progressLabel'),
  progressPercent: document.getElementById('progressPercent'),
  progressFill: document.getElementById('progressFill'),
  thumbRail: document.getElementById('thumbRail'),
  flipbookCanvas: document.getElementById('flipbookCanvas'),
  prevBtn: document.getElementById('prevBtn'),
  nextBtn: document.getElementById('nextBtn'),
  playPauseBtn: document.getElementById('playPauseBtn'),
  playPauseIcon: document.getElementById('playPauseIcon'),
  playPauseLabel: document.getElementById('playPauseLabel'),
  stopAudioBtn: document.getElementById('stopAudioBtn'),
  testAudioBtn: document.getElementById('testAudioBtn'),
  waveCanvas: document.getElementById('waveCanvas'),
  pageJumpInput: document.getElementById('pageJumpInput'),
  totalPagesLabel: document.getElementById('totalPagesLabel'),
  voiceSelect: document.getElementById('voiceSelect'),
  speedPills: document.getElementById('speedPills'),
  autoPlayOnFlip: document.getElementById('autoPlayOnFlip'),
  autoFlipOnEnd: document.getElementById('autoFlipOnEnd'),
  audioStatus: document.getElementById('audioStatus'),
  textDrawer: document.getElementById('textDrawer'),
  detectedStats: document.getElementById('detectedStats'),
  textCards: document.getElementById('textCards'),
  copyTextBtn: document.getElementById('copyTextBtn'),
  downloadTextBtn: document.getElementById('downloadTextBtn'),
  closeDrawerBtn: document.getElementById('closeDrawerBtn'),
  dropOverlay: document.getElementById('dropOverlay'),
  toast: document.getElementById('toast')
};

function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.add('is-visible');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.toast.classList.remove('is-visible'), 3000);
}

const audio = new AudioStudioEngine(el.waveCanvas, {
  onStateChange(speaking, pageNum) {
    flipEngine.setSpeakingPage(speaking ? pageNum : null);
    el.playPauseIcon.setAttribute('data-lucide', speaking ? 'pause' : 'play');
    el.playPauseLabel.textContent = speaking ? 'Pausar' : 'Escuchar';
    el.audioStatus.textContent = speaking ? `Leyendo página ${pageNum}...` : 'Listo para narrar';
    if (window.lucide) window.lucide.createIcons();
    renderTextCards();
  },
  onComplete() {
    if (el.autoFlipOnEnd.checked && flipEngine.canNext()) {
      flipEngine.flipNext(true);
    }
  },
  onError(msg) {
    showToast(msg);
  }
});

const flipEngine = new FlipCanvasEngine(el.flipbookCanvas, {
  onFlipStart() {
    audio.playFlipSFX();
  },
  onPageChange(idx, fromAuto) {
    syncUI();
    if (fromAuto || el.autoPlayOnFlip.checked) {
      speakVisible();
    }
  }
});

function speakVisible() {
  const pages = flipEngine.getVisibleIndices().map((i) => state.pages[i]).filter(Boolean);
  audio.speakPages(pages);
}

function syncUI() {
  const total = state.pages.length;
  el.bookTitleBadge.textContent = `${state.title} · ${total} ${total === 1 ? 'página' : 'páginas'}`;
  el.totalPagesLabel.textContent = `/ ${total}`;
  el.pageJumpInput.max = String(total);
  el.pageJumpInput.value = String(flipEngine.currentIndex + 1);
  el.prevBtn.disabled = !flipEngine.canPrev();
  el.nextBtn.disabled = !flipEngine.canNext();
  el.zoomLabel.textContent = `${Math.round(flipEngine.zoom * 100)}%`;
  el.viewModeLabel.textContent = flipEngine.twoPageMode ? '2 Páginas' : '1 Página';

  const visible = new Set(flipEngine.getVisibleIndices());
  el.thumbRail.querySelectorAll('.thumb-item').forEach((btn, i) => {
    btn.classList.toggle('is-active', visible.has(i));
  });

  renderTextCards();
}

function renderThumbnails() {
  el.thumbRail.innerHTML = '';
  state.pages.forEach((p, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'thumb-item';
    btn.title = `Ir a página ${p.pageNumber}`;
    btn.innerHTML = `<img src="${p.thumbUrl}" alt="Pág. ${p.pageNumber}" /><span class="thumb-num">${p.pageNumber}</span>`;
    btn.addEventListener('click', () => {
      audio.unlock();
      flipEngine.jumpToIndex(idx);
    });
    el.thumbRail.appendChild(btn);
  });
}

function renderTextCards() {
  const visible = flipEngine.getVisibleIndices();
  el.textCards.innerHTML = '';
  const words = visible.reduce((s, i) => s + (state.pages[i]?.wordCount || 0), 0);
  el.detectedStats.textContent = `${visible.map((i) => `Pág. ${state.pages[i].pageNumber}`).join(' y ')} · ${words} palabras`;

  visible.forEach((idx) => {
    const p = state.pages[idx];
    const card = document.createElement('div');
    const speaking = audio.isSpeaking && audio.speakingPageNumber === p.pageNumber;
    card.className = `text-card ${speaking ? 'is-speaking' : ''}`;

    const head = document.createElement('div');
    head.className = 'text-card-head';
    head.innerHTML = `<span class="text-card-title">Página ${p.pageNumber}</span>`;

    const readBtn = document.createElement('button');
    readBtn.type = 'button';
    readBtn.className = 'btn';
    readBtn.style.padding = '4px 9px';
    readBtn.style.fontSize = '11px';
    readBtn.innerHTML = '<i data-lucide="volume-2" style="width:13px;height:13px;"></i><span>Leer</span>';
    readBtn.addEventListener('click', () => {
      audio.unlock();
      audio.speakPages([p]);
    });
    head.appendChild(readBtn);

    const ta = document.createElement('textarea');
    ta.value = p.text || '';
    ta.placeholder = 'Sin texto seleccionable en esta hoja. Puedes escribir notas aquí para narrarlas.';
    ta.addEventListener('input', (e) => {
      p.text = e.target.value;
      p.wordCount = countWords(p.text);
    });

    card.appendChild(head);
    card.appendChild(ta);
    el.textCards.appendChild(card);
  });

  if (window.lucide) window.lucide.createIcons();
}

function populateVoices() {
  const voices = audio.loadVoices();
  if (!voices.length) return;
  const prev = el.voiceSelect.value || audio.selectedVoiceURI;
  el.voiceSelect.innerHTML = '';
  voices.forEach((v) => {
    const opt = document.createElement('option');
    opt.value = v.voiceURI;
    opt.textContent = `${v.name} (${v.lang})`;
    el.voiceSelect.appendChild(opt);
  });
  if (prev && voices.some((v) => v.voiceURI === prev)) {
    el.voiceSelect.value = prev;
    audio.selectedVoiceURI = prev;
  } else {
    el.voiceSelect.value = voices[0].voiceURI;
    audio.selectedVoiceURI = voices[0].voiceURI;
  }
  el.audioStatus.textContent = `${voices.length} voces listas`;
}

async function loadPDF(file) {
  if (!file) return;
  audio.stop();
  el.progressBanner.classList.add('is-visible');
  el.progressFill.style.width = '0%';
  el.progressPercent.textContent = '0%';
  el.progressLabel.textContent = `Analizando "${file.name}"...`;

  try {
    const pages = await parsePDFFile(file, (i, total) => {
      const pct = Math.round((i / total) * 100);
      el.progressLabel.textContent = `Renderizando y detectando texto · Página ${i} de ${total}`;
      el.progressPercent.textContent = `${pct}%`;
      el.progressFill.style.width = `${pct}%`;
    });

    state.title = file.name.replace(/\.pdf$/i, '');
    state.pages = pages;
    flipEngine.setPages(pages);
    renderThumbnails();
    syncUI();
    el.progressBanner.classList.remove('is-visible');

    const withText = pages.filter((p) => p.wordCount > 0).length;
    showToast(`PDF listo: ${pages.length} páginas (${withText} con texto detectado).`);
    if (el.autoPlayOnFlip.checked) speakVisible();
  } catch (_) {
    el.progressBanner.classList.remove('is-visible');
    showToast('No se pudo leer este PDF. Verifica que no esté dañado o protegido.');
  }
}

el.pdfUploadInput.addEventListener('change', (e) => {
  audio.unlock();
  const f = e.target.files?.[0];
  if (f) loadPDF(f);
  e.target.value = '';
});

el.prevBtn.addEventListener('click', () => { audio.unlock(); flipEngine.flipPrev(); });
el.nextBtn.addEventListener('click', () => { audio.unlock(); flipEngine.flipNext(false); });

el.toggleThumbsBtn.addEventListener('click', () => {
  state.thumbsOpen = !state.thumbsOpen;
  el.thumbRail.classList.toggle('is-collapsed', !state.thumbsOpen);
  el.toggleThumbsBtn.classList.toggle('btn-active', state.thumbsOpen);
  setTimeout(() => flipEngine.resize(), 260);
});

el.toggleViewBtn.addEventListener('click', () => {
  state.manualViewOverride = true;
  flipEngine.setTwoPageMode(!flipEngine.twoPageMode);
  syncUI();
});

el.zoomInBtn.addEventListener('click', () => {
  flipEngine.setZoom(flipEngine.zoom + 0.15);
  syncUI();
});
el.zoomOutBtn.addEventListener('click', () => {
  flipEngine.setZoom(flipEngine.zoom - 0.15);
  syncUI();
});

el.themeBtn.addEventListener('click', () => {
  state.themeIndex = (state.themeIndex + 1) % THEMES.length;
  const theme = THEMES[state.themeIndex];
  document.documentElement.setAttribute('data-theme', theme);
  try { localStorage.setItem('voxfolio_theme', theme); } catch (_) {}
  showToast(`Tema: ${theme === 'dark' ? 'Studio Oscuro' : theme === 'paper' ? 'Papel Cálido' : 'Aurora Nocturna'}`);
});

function setTextDrawer(open) {
  state.textOpen = open;
  el.textDrawer.classList.toggle('is-closed', !open);
  el.toggleTextBtn.classList.toggle('btn-active', open);
  requestAnimationFrame(() => flipEngine.resize());
}

el.toggleTextBtn.addEventListener('click', () => setTextDrawer(!state.textOpen));
el.closeDrawerBtn.addEventListener('click', () => setTextDrawer(false));

el.toggleSfxBtn.addEventListener('click', () => {
  audio.unlock();
  audio.soundFxEnabled = !audio.soundFxEnabled;
  el.sfxIcon.setAttribute('data-lucide', audio.soundFxEnabled ? 'volume-2' : 'volume-x');
  if (window.lucide) window.lucide.createIcons();
  showToast(audio.soundFxEnabled ? 'Sonido de papel activado' : 'Sonido de papel silenciado');
});

el.playPauseBtn.addEventListener('click', () => {
  audio.unlock();
  if (audio.isSpeaking) audio.stop();
  else speakVisible();
});

el.stopAudioBtn.addEventListener('click', () => audio.stop());

el.testAudioBtn.addEventListener('click', () => {
  audio.unlock();
  audio.playTestChime();
  audio.speakPages([{ pageNumber: 0, text: 'Audio de VoxFolio funcionando correctamente.' }]);
  showToast('Probando salida de voz...');
});

el.pageJumpInput.addEventListener('change', (e) => {
  const n = parseInt(e.target.value, 10);
  if (!Number.isNaN(n)) flipEngine.jumpToIndex(n - 1);
});

el.voiceSelect.addEventListener('change', (e) => {
  audio.selectedVoiceURI = e.target.value;
  try { localStorage.setItem('voxfolio_voice', audio.selectedVoiceURI); } catch (_) {}
  if (audio.isSpeaking) speakVisible();
});

el.speedPills.querySelectorAll('.speed-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    const r = parseFloat(btn.dataset.rate);
    audio.rate = r;
    el.speedPills.querySelectorAll('.speed-pill').forEach((b) => b.classList.toggle('is-active', b === btn));
    if (audio.isSpeaking) speakVisible();
  });
});

el.copyTextBtn.addEventListener('click', async () => {
  const text = flipEngine
    .getVisibleIndices()
    .map((i) => `--- Página ${state.pages[i].pageNumber} ---\n${state.pages[i].text}`)
    .join('\n\n');
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
    else {
      const t = document.createElement('textarea');
      t.value = text;
      document.body.appendChild(t);
      t.select();
      document.execCommand('copy');
      t.remove();
    }
    showToast('Texto copiado al portapapeles.');
  } catch (_) {
    showToast('No se pudo copiar.');
  }
});

el.downloadTextBtn.addEventListener('click', () => {
  const full = state.pages.map((p) => `=== Página ${p.pageNumber} ===\n${p.text || '[Sin texto]'}`).join('\n\n');
  const blob = new Blob([full], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${state.title || 'libro'}-texto.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('Archivo .txt descargado.');
});

let dragCount = 0;
window.addEventListener('dragenter', (e) => { e.preventDefault(); dragCount++; el.dropOverlay.classList.add('is-visible'); });
window.addEventListener('dragleave', (e) => { e.preventDefault(); dragCount--; if (dragCount <= 0) { dragCount = 0; el.dropOverlay.classList.remove('is-visible'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragCount = 0;
  el.dropOverlay.classList.remove('is-visible');
  const f = e.dataTransfer?.files?.[0];
  if (f && (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))) loadPDF(f);
  else if (f) showToast('Por favor suelta un archivo PDF.');
});

window.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
  if (e.key === 'ArrowRight') { audio.unlock(); flipEngine.flipNext(false); }
  else if (e.key === 'ArrowLeft') { audio.unlock(); flipEngine.flipPrev(); }
  else if (e.key === ' ') {
    e.preventDefault();
    audio.unlock();
    if (audio.isSpeaking) audio.stop();
    else speakVisible();
  }
});

const ro = new ResizeObserver(() => {
  if (!state.manualViewOverride) {
    const shouldTwo = window.innerWidth >= 860;
    if (flipEngine.twoPageMode !== shouldTwo) {
      flipEngine.setTwoPageMode(shouldTwo);
      syncUI();
    }
  }
  flipEngine.resize();
});
ro.observe(el.flipbookCanvas.parentElement);

function init() {
  try {
    const savedTheme = localStorage.getItem('voxfolio_theme');
    if (savedTheme && THEMES.includes(savedTheme)) {
      state.themeIndex = THEMES.indexOf(savedTheme);
      document.documentElement.setAttribute('data-theme', savedTheme);
    }
    const savedVoice = localStorage.getItem('voxfolio_voice');
    if (savedVoice) audio.selectedVoiceURI = savedVoice;
  } catch (_) {}

  flipEngine.setTwoPageMode(window.innerWidth >= 860);
  el.thumbRail.classList.toggle('is-collapsed', !state.thumbsOpen);
  el.toggleThumbsBtn.classList.toggle('btn-active', state.thumbsOpen);
  setTextDrawer(state.textOpen);

  populateVoices();
  if ('speechSynthesis' in window) window.speechSynthesis.onvoiceschanged = populateVoices;

  state.pages = buildDemoPages();
  flipEngine.setPages(state.pages);
  renderThumbnails();
  syncUI();
  if (window.lucide) window.lucide.createIcons();
}

init();
