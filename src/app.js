// Main Controller: White-Label User Reader + Admin Dashboard + Supabase Registry
import { buildSampleBook, parsePDFFile, hydratePageImages, countWords } from './core/pdfEngine.js?v=6.1';
import { FlipCanvasEngine } from './core/flipCanvas.js?v=6.1';
import { AudioStudioEngine } from './core/audioEngine.js?v=6.1';
import { StorageService } from './core/storageService.js?v=6.1';

if (window.pdfjsLib) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}

const THEMES = ['dark', 'paper', 'aurora'];
const storage = new StorageService();

const state = {
  role: 'user', // 'user' | 'admin'
  books: [],
  activeBookId: null,
  themeIndex: 0,
  manualViewOverride: false,
  thumbsOpen: window.innerWidth >= 1024,
  textOpen: window.innerWidth >= 1120,
  activeWord: null,
  logs: [],
  logFilter: 'ALL'
};

const el = {
  roleUserBtn: document.getElementById('roleUserBtn'),
  roleAdminBtn: document.getElementById('roleAdminBtn'),
  docSelector: document.getElementById('docSelector'),
  syncPill: document.getElementById('syncPill'),
  syncLabel: document.getElementById('syncLabel'),
  readerToolbar: document.getElementById('readerToolbar'),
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

  userView: document.getElementById('userView'),
  adminView: document.getElementById('adminView'),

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
  audioDock: document.getElementById('audioDock'),
  toggleAudioOptsBtn: document.getElementById('toggleAudioOptsBtn'),
  testAudioMobileBtn: document.getElementById('testAudioMobileBtn'),
  audioStatus: document.getElementById('audioStatus'),
  textDrawer: document.getElementById('textDrawer'),
  detectedStats: document.getElementById('detectedStats'),
  textCards: document.getElementById('textCards'),
  copyTextBtn: document.getElementById('copyTextBtn'),
  downloadTextBtn: document.getElementById('downloadTextBtn'),
  closeDrawerBtn: document.getElementById('closeDrawerBtn'),

  // Admin elements
  adminPdfInput: document.getElementById('adminPdfInput'),
  adminUploadZone: document.getElementById('adminUploadZone'),
  openVoiceModalBtn: document.getElementById('openVoiceModalBtn'),
  openSupabaseModalBtn: document.getElementById('openSupabaseModalBtn'),
  voiceConfigModal: document.getElementById('voiceConfigModal'),
  voiceDetectionBanner: document.getElementById('voiceDetectionBanner'),
  closeVoiceModalBtn: document.getElementById('closeVoiceModalBtn'),
  voiceProviderSelect: document.getElementById('voiceProviderSelect'),
  elevenConfigFields: document.getElementById('elevenConfigFields'),
  clipchampConfigFields: document.getElementById('clipchampConfigFields'),
  elevenApiKeyInput: document.getElementById('elevenApiKeyInput'),
  loadElevenVoicesBtn: document.getElementById('loadElevenVoicesBtn'),
  azureKeyInput: document.getElementById('azureKeyInput'),
  azureRegionInput: document.getElementById('azureRegionInput'),
  saveVoiceConfigBtn: document.getElementById('saveVoiceConfigBtn'),
  kpiBooks: document.getElementById('kpiBooks'),
  kpiPages: document.getElementById('kpiPages'),
  kpiReads: document.getElementById('kpiReads'),
  kpiAudio: document.getElementById('kpiAudio'),
  adminBookList: document.getElementById('adminBookList'),
  logFilterSelect: document.getElementById('logFilterSelect'),
  exportLogsCsvBtn: document.getElementById('exportLogsCsvBtn'),
  clearLogsBtn: document.getElementById('clearLogsBtn'),
  adminLogBody: document.getElementById('adminLogBody'),

  // Supabase Modal
  supabaseModal: document.getElementById('supabaseModal'),
  closeSupabaseModalBtn: document.getElementById('closeSupabaseModalBtn'),
  sbUrlInput: document.getElementById('sbUrlInput'),
  sbKeyInput: document.getElementById('sbKeyInput'),
  saveSupabaseBtn: document.getElementById('saveSupabaseBtn'),
  disconnectSupabaseBtn: document.getElementById('disconnectSupabaseBtn'),
  copySqlBtn: document.getElementById('copySqlBtn'),
  sqlSchemaPre: document.getElementById('sqlSchemaPre'),

  // Edit Text Modal (Admin)
  editBookModal: document.getElementById('editBookModal'),
  editBookTitleInput: document.getElementById('editBookTitleInput'),
  editBookPagesContainer: document.getElementById('editBookPagesContainer'),
  saveEditBookBtn: document.getElementById('saveEditBookBtn'),
  closeEditBookModalBtn: document.getElementById('closeEditBookModalBtn'),

  toast: document.getElementById('toast')
};

function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.add('is-visible');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.toast.classList.remove('is-visible'), 3000);
}

function getActiveBook() {
  return state.books.find((b) => b.id === state.activeBookId) || null;
}

function getPublishedBooks() {
  return state.books.filter((b) => b.status === 'published');
}

async function recordEvent(eventType, details = '', pageNumber = null, bookOverride = null) {
  const bk = bookOverride || getActiveBook();
  await storage.logEvent({
    eventType,
    role: state.role,
    bookId: bk?.id || '',
    bookTitle: bk?.title || 'Sin documento',
    pageNumber,
    details
  });
  if (state.role === 'admin') {
    await refreshAdminLogs();
  }
}

const audio = new AudioStudioEngine(el.waveCanvas, {
  onStateChange(speaking, pageNum) {
    flipEngine.setSpeakingPage(speaking ? pageNum : null);
    el.playPauseIcon.setAttribute('data-lucide', speaking ? 'pause' : 'play');
    el.playPauseLabel.textContent = speaking ? 'Pausar' : 'Escuchar';
    el.audioStatus.textContent = speaking ? `Leyendo página ${pageNum}...` : 'Listo para narrar';
    if (window.lucide) window.lucide.createIcons();
    renderTextCards();
    if (speaking && pageNum) {
      recordEvent('AUDIO_PLAY', `Narración (${audio.getProviderLabel()}, ${audio.rate}x)`, pageNum);
    }
  },
  onWordBoundary(wordInfo) {
    state.activeWord = wordInfo;
    flipEngine.setActiveWord(wordInfo);
    updateActiveWordInDrawer();
  },
  onComplete() {
    if (el.autoFlipOnEnd.checked && flipEngine.canNext()) {
      flipEngine.flipNext(true);
    }
  },
  onError(msg) { showToast(msg); }
});

const flipEngine = new FlipCanvasEngine(el.flipbookCanvas, {
  onFlipStart() { audio.playFlipSFX(); },
  onPageChange(idx, fromAuto) {
    syncReaderUI();
    const bk = getActiveBook();
    if (bk) {
      recordEvent('PAGE_VIEW', fromAuto ? 'Avance automático' : 'Cambio de página', idx + 1);
    }
    if (fromAuto || el.autoPlayOnFlip.checked) speakVisible();
  }
});

function speakVisible() {
  const bk = getActiveBook();
  if (!bk) return;
  const pages = flipEngine.getVisibleIndices().map((i) => bk.pages[i]).filter(Boolean);
  audio.speakPages(pages);
}

function updateSyncBadge() {
  const isCloud = storage.mode === 'supabase';
  el.syncPill.classList.toggle('is-cloud', isCloud);
  el.syncLabel.textContent = isCloud ? 'Supabase conectado' : 'Modo Local';
}

function switchRole(role) {
  state.role = role;
  audio.stop();
  el.roleUserBtn.classList.toggle('is-active', role === 'user');
  el.roleAdminBtn.classList.toggle('is-active', role === 'admin');
  el.userView.classList.toggle('is-active', role === 'user');
  el.adminView.classList.toggle('is-active', role === 'admin');
  el.readerToolbar.style.display = role === 'user' ? 'flex' : 'none';
  el.docSelector.style.display = role === 'user' ? 'inline-block' : 'none';

  if (role === 'admin') {
    renderAdminDashboard();
  } else {
    populateDocSelector();
    const pub = getPublishedBooks();
    if (pub.length && (!getActiveBook() || getActiveBook().status !== 'published')) {
      selectBook(pub[0].id, false);
    }
    requestAnimationFrame(() => flipEngine.resize());
  }
}

function populateDocSelector() {
  const pub = getPublishedBooks();
  el.docSelector.innerHTML = '';
  if (!pub.length) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Sin documentos publicados';
    el.docSelector.appendChild(opt);
    return;
  }
  pub.forEach((b) => {
    const opt = document.createElement('option');
    opt.value = b.id;
    opt.textContent = b.title;
    el.docSelector.appendChild(opt);
  });
  if (state.activeBookId && pub.some((b) => b.id === state.activeBookId)) {
    el.docSelector.value = state.activeBookId;
  }
}

async function selectBook(bookId, logOpen = true) {
  const book = state.books.find((b) => b.id === bookId);
  if (!book) return;
  audio.stop();
  book.pages = await hydratePageImages(book.pages);
  state.activeBookId = book.id;
  el.docSelector.value = book.id;
  flipEngine.setPages(book.pages);
  renderThumbnails();
  syncReaderUI();
  if (logOpen) {
    await recordEvent('BOOK_OPEN', `Abierto (${book.pageCount} págs.)`, 1, book);
  }
}

function syncReaderUI() {
  const bk = getActiveBook();
  const total = bk ? bk.pages.length : 0;
  el.totalPagesLabel.textContent = `/ ${total}`;
  el.pageJumpInput.max = String(Math.max(1, total));
  el.pageJumpInput.value = String(total ? flipEngine.currentIndex + 1 : 0);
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
  const bk = getActiveBook();
  if (!bk) return;
  bk.pages.forEach((p, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'thumb-item';
    btn.title = `Ir a página ${p.pageNumber}`;
    btn.innerHTML = `<img src="${p.thumbUrl || p.imageDataUrl}" alt="Pág. ${p.pageNumber}" /><span class="thumb-num">${p.pageNumber}</span>`;
    btn.addEventListener('click', () => {
      audio.unlock();
      flipEngine.jumpToIndex(idx);
    });
    el.thumbRail.appendChild(btn);
  });
}


function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderHighlightedTextInto(container, text, pageNumber) {
  const aw = state.activeWord;
  if (!aw || aw.pageNumber !== pageNumber || !text) {
    container.textContent = text;
    return;
  }
  const s = Math.max(0, Math.min(text.length, aw.charIndex));
  const e = Math.max(s, Math.min(text.length, s + (aw.charLength || 1)));
  container.innerHTML =
    escapeHtml(text.slice(0, s)) +
    `<mark class="word-highlight">${escapeHtml(text.slice(s, e))}</mark>` +
    escapeHtml(text.slice(e));
}

function updateActiveWordInDrawer() {
  const bk = getActiveBook();
  if (!bk) return;
  el.textCards.querySelectorAll('.readonly-text').forEach((node) => {
    const pNum = parseInt(node.dataset.pageNum, 10);
    const pg = bk.pages.find((p) => p.pageNumber === pNum);
    if (pg) {
      renderHighlightedTextInto(node, pg.text || 'Sin texto detectado en esta página.', pNum);
      const mark = node.querySelector('mark.word-highlight');
      if (mark && state.textOpen) {
        mark.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  });
}

function renderTextCards() {
  const bk = getActiveBook();
  el.textCards.innerHTML = '';
  if (!bk) {
    el.detectedStats.textContent = 'Sin documento';
    return;
  }
  const visible = flipEngine.getVisibleIndices();
  const words = visible.reduce((s, i) => s + (bk.pages[i]?.wordCount || 0), 0);
  el.detectedStats.textContent = `${visible.map((i) => `Pág. ${bk.pages[i].pageNumber}`).join(' y ')} · ${words} palabras`;

  visible.forEach((idx) => {
    const p = bk.pages[idx];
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

    // User view is read-only; Admin edits text from the Admin dashboard
    const body = document.createElement('div');
    body.className = 'readonly-text';
    body.dataset.pageNum = String(p.pageNumber);
    renderHighlightedTextInto(body, p.text || 'Sin texto detectado en esta página.', p.pageNumber);

    card.appendChild(head);
    card.appendChild(body);
    el.textCards.appendChild(card);
  });

  if (window.lucide) window.lucide.createIcons();
}

// ADMIN DASHBOARD
async function renderAdminDashboard() {
  updateSyncBadge();
  await refreshAdminLogs();

  const totalBooks = state.books.length;
  const totalPages = state.books.reduce((s, b) => s + (b.pageCount || b.pages.length || 0), 0);
  const readsCount = state.logs.filter((l) => l.eventType === 'BOOK_OPEN' || l.eventType === 'PAGE_VIEW').length;
  const audioCount = state.logs.filter((l) => l.eventType === 'AUDIO_PLAY').length;

  el.kpiBooks.textContent = String(totalBooks);
  el.kpiPages.textContent = String(totalPages);
  el.kpiReads.textContent = String(readsCount);
  el.kpiAudio.textContent = String(audioCount);

  el.adminBookList.innerHTML = '';
  if (!state.books.length) {
    el.adminBookList.innerHTML = '<p style="font-size:13px;color:var(--text-muted);margin:0;">Aún no hay PDFs cargados. Sube el primero arriba.</p>';
  } else {
    state.books.forEach((bk) => {
      const row = document.createElement('div');
      row.className = 'book-row';
      const isPub = bk.status === 'published';

      row.innerHTML = `
        <img src="${bk.coverThumb || bk.pages[0]?.thumbUrl || ''}" alt="${bk.title}" />
        <div class="book-row-meta">
          <div class="book-row-title">${bk.title}</div>
          <div class="book-row-sub">
            <span class="status-badge ${isPub ? 'is-published' : 'is-draft'}">${isPub ? 'Publicado' : 'Borrador'}</span>
            · ${bk.pageCount || bk.pages.length} págs. · ${bk.totalWords || 0} palabras
          </div>
        </div>
      `;

      const actions = document.createElement('div');
      actions.className = 'book-row-actions';

      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'btn btn-icon';
      openBtn.title = 'Abrir en lector';
      openBtn.innerHTML = '<i data-lucide="eye" style="width:15px;height:15px;"></i>';
      openBtn.addEventListener('click', async () => {
        if (bk.status !== 'published') {
          bk.status = 'published';
          await storage.saveBook(bk);
        }
        await selectBook(bk.id, true);
        switchRole('user');
      });

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-icon';
      editBtn.title = 'Editar título y texto por página';
      editBtn.innerHTML = '<i data-lucide="pencil" style="width:15px;height:15px;"></i>';
      editBtn.addEventListener('click', () => openEditBookModal(bk));

      const togglePubBtn = document.createElement('button');
      togglePubBtn.type = 'button';
      togglePubBtn.className = 'btn btn-icon';
      togglePubBtn.title = isPub ? 'Pasar a borrador' : 'Publicar para usuarios';
      togglePubBtn.innerHTML = `<i data-lucide="${isPub ? 'eye-off' : 'globe'}" style="width:15px;height:15px;"></i>`;
      togglePubBtn.addEventListener('click', async () => {
        bk.status = isPub ? 'draft' : 'published';
        await storage.saveBook(bk);
        await recordEvent('ADMIN_STATUS', `Estado cambiado a ${bk.status}`, null, bk);
        renderAdminDashboard();
        showToast(bk.status === 'published' ? 'Documento publicado.' : 'Movido a borrador.');
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-icon btn-danger';
      delBtn.title = 'Eliminar documento';
      delBtn.innerHTML = '<i data-lucide="trash-2" style="width:15px;height:15px;"></i>';
      delBtn.addEventListener('click', async () => {
        await storage.deleteBook(bk.id);
        state.books = state.books.filter((x) => x.id !== bk.id);
        await recordEvent('ADMIN_DELETE', 'Documento eliminado', null, bk);
        if (state.activeBookId === bk.id) state.activeBookId = state.books[0]?.id || null;
        renderAdminDashboard();
        showToast('Documento eliminado.');
      });

      actions.append(openBtn, editBtn, togglePubBtn, delBtn);
      row.appendChild(actions);
      el.adminBookList.appendChild(row);
    });
  }

  if (window.lucide) window.lucide.createIcons();
}

async function refreshAdminLogs() {
  state.logs = await storage.listLogs();
  renderLogsTable();
}

function renderLogsTable() {
  const filtered = state.logFilter === 'ALL'
    ? state.logs
    : state.logs.filter((l) => l.eventType === state.logFilter);

  el.adminLogBody.innerHTML = '';
  if (!filtered.length) {
    el.adminLogBody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:18px;">No hay registros para este filtro.</td></tr>';
    return;
  }

  filtered.slice(0, 120).forEach((l) => {
    const tr = document.createElement('tr');
    const dt = new Date(l.createdAt);
    const timeStr = Number.isNaN(dt.getTime()) ? '' : dt.toLocaleString('es-CO', {
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
    tr.innerHTML = `
      <td style="color:var(--text-muted);">${timeStr}</td>
      <td><span class="event-chip">${l.eventType}</span></td>
      <td style="max-width:170px;overflow:hidden;text-overflow:ellipsis;">${l.bookTitle || '-'}</td>
      <td>${l.pageNumber ?? '-'}</td>
      <td style="color:var(--text-muted);">${l.details || '-'}</td>
    `;
    el.adminLogBody.appendChild(tr);
  });
}

// Admin Edit Book Modal
let editingBookRef = null;
function openEditBookModal(book) {
  editingBookRef = book;
  el.editBookTitleInput.value = book.title;
  el.editBookPagesContainer.innerHTML = '';

  book.pages.forEach((p) => {
    const wrap = document.createElement('div');
    wrap.className = 'text-card';
    wrap.innerHTML = `<div class="text-card-head"><span class="text-card-title">Página ${p.pageNumber}</span></div>`;
    const ta = document.createElement('textarea');
    ta.value = p.text || '';
    ta.dataset.pageNum = String(p.pageNumber);
    wrap.appendChild(ta);
    el.editBookPagesContainer.appendChild(wrap);
  });

  el.editBookModal.classList.add('is-open');
}

el.saveEditBookBtn.addEventListener('click', async () => {
  if (!editingBookRef) return;
  editingBookRef.title = el.editBookTitleInput.value.trim() || editingBookRef.title;
  el.editBookPagesContainer.querySelectorAll('textarea').forEach((ta) => {
    const num = parseInt(ta.dataset.pageNum, 10);
    const pg = editingBookRef.pages.find((p) => p.pageNumber === num);
    if (pg) {
      pg.text = ta.value;
      pg.wordCount = countWords(pg.text);
    }
  });
  editingBookRef.totalWords = editingBookRef.pages.reduce((s, p) => s + (p.wordCount || 0), 0);
  await storage.saveBook(editingBookRef);
  await recordEvent('ADMIN_EDIT', 'Título y textos actualizados', null, editingBookRef);
  el.editBookModal.classList.remove('is-open');
  renderAdminDashboard();
  showToast('Cambios guardados.');
});

el.closeEditBookModalBtn.addEventListener('click', () => el.editBookModal.classList.remove('is-open'));

// Admin PDF Upload
async function handleAdminPDFUpload(file) {
  if (!file) return;
  el.progressBanner.classList.add('is-visible');
  el.progressFill.style.width = '0%';
  el.progressPercent.textContent = '0%';
  el.progressLabel.textContent = `Procesando "${file.name}"...`;

  try {
    const pages = await parsePDFFile(file, (i, total) => {
      const pct = Math.round((i / total) * 100);
      el.progressLabel.textContent = `Extrayendo texto y páginas (${i}/${total})...`;
      el.progressPercent.textContent = `${pct}%`;
      el.progressFill.style.width = `${pct}%`;
    });

    const newBook = {
      title: file.name.replace(/\.pdf$/i, ''),
      status: 'published',
      pages
    };
    const saved = await storage.saveBook(newBook);
    saved.pages = await hydratePageImages(saved.pages);
    state.books.unshift(saved);
    await recordEvent('ADMIN_UPLOAD', `PDF subido (${saved.pageCount} págs., ${saved.totalWords} palabras)`, null, saved);

    el.progressBanner.classList.remove('is-visible');
    renderAdminDashboard();
    showToast(`"${saved.title}" publicado correctamente.`);
  } catch (err) {
    el.progressBanner.classList.remove('is-visible');
    showToast(`Error al procesar PDF: ${err.message || 'archivo inválido'}`);
  }
}

el.adminPdfInput.addEventListener('change', (e) => {
  const f = e.target.files?.[0];
  if (f) handleAdminPDFUpload(f);
  e.target.value = '';
});

el.adminUploadZone.addEventListener('click', () => el.adminPdfInput.click());
el.adminUploadZone.addEventListener('dragover', (e) => e.preventDefault());
el.adminUploadZone.addEventListener('drop', (e) => {
  e.preventDefault();
  const f = e.dataTransfer?.files?.[0];
  if (f && (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))) {
    handleAdminPDFUpload(f);
  } else if (f) {
    showToast('Suelta un archivo PDF válido.');
  }
});

// Supabase Modal Events
el.openSupabaseModalBtn.addEventListener('click', () => {
  el.sbUrlInput.value = storage.config.url || '';
  el.sbKeyInput.value = storage.config.anonKey || '';
  el.supabaseModal.classList.add('is-open');
});
el.closeSupabaseModalBtn.addEventListener('click', () => el.supabaseModal.classList.remove('is-open'));

el.saveSupabaseBtn.addEventListener('click', async () => {
  try {
    const mode = await storage.configureSupabase(el.sbUrlInput.value, el.sbKeyInput.value);
    updateSyncBadge();
    if (mode === 'supabase') {
      state.books = await storage.listBooks();
      renderAdminDashboard();
      showToast('Supabase conectado y sincronizado.');
      el.supabaseModal.classList.remove('is-open');
    } else {
      showToast('Ingresa URL y Anon Key válidas.');
    }
  } catch (err) {
    showToast(`Error Supabase: ${err.message}`);
  }
});

el.disconnectSupabaseBtn.addEventListener('click', async () => {
  storage.disconnectSupabase();
  updateSyncBadge();
  state.books = await storage.listBooks();
  renderAdminDashboard();
  showToast('Desconectado. Usando almacenamiento local.');
});

el.copySqlBtn.addEventListener('click', async () => {
  const sql = el.sqlSchemaPre.textContent;
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(sql);
    showToast('Script SQL copiado.');
  } catch (_) {}
});

// Logs Filter & Export
el.logFilterSelect.addEventListener('change', (e) => {
  state.logFilter = e.target.value;
  renderLogsTable();
});

el.exportLogsCsvBtn.addEventListener('click', () => {
  const headers = ['Fecha', 'Evento', 'Rol', 'Documento', 'Pagina', 'Detalle'];
  const rows = state.logs.map((l) => [
    l.createdAt, l.eventType, l.role, l.bookTitle || '', l.pageNumber ?? '', l.details || ''
  ].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `registro-actividad-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('Registro exportado en CSV.');
});

el.clearLogsBtn.addEventListener('click', async () => {
  await storage.clearLogs();
  await renderAdminDashboard();
  showToast('Registro de actividad limpiado.');
});

// Topbar & Reader Controls
el.roleUserBtn.addEventListener('click', () => switchRole('user'));
el.roleAdminBtn.addEventListener('click', () => switchRole('admin'));

el.docSelector.addEventListener('change', (e) => {
  if (e.target.value) selectBook(e.target.value, true);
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
  syncReaderUI();
});

el.zoomInBtn.addEventListener('click', () => { flipEngine.setZoom(flipEngine.zoom + 0.15); syncReaderUI(); });
el.zoomOutBtn.addEventListener('click', () => { flipEngine.setZoom(flipEngine.zoom - 0.15); syncReaderUI(); });

el.themeBtn.addEventListener('click', () => {
  state.themeIndex = (state.themeIndex + 1) % THEMES.length;
  const theme = THEMES[state.themeIndex];
  document.documentElement.setAttribute('data-theme', theme);
  try { localStorage.setItem('fb_theme', theme); } catch (_) {}
  showToast(`Tema: ${theme === 'dark' ? 'Oscuro' : theme === 'paper' ? 'Papel Cálido' : 'Aurora'}`);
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
});

el.playPauseBtn.addEventListener('click', () => {
  audio.unlock();
  if (audio.isSpeaking) audio.stop();
  else speakVisible();
});

el.stopAudioBtn.addEventListener('click', () => audio.stop());
if (el.toggleAudioOptsBtn && el.audioDock) {
  el.toggleAudioOptsBtn.addEventListener('click', () => {
    const expanded = el.audioDock.classList.toggle('is-expanded');
    el.toggleAudioOptsBtn.classList.toggle('btn-active', expanded);
    el.toggleAudioOptsBtn.setAttribute('aria-expanded', String(expanded));
    requestAnimationFrame(() => flipEngine.resize());
  });
}

if (el.testAudioMobileBtn) {
  el.testAudioMobileBtn.addEventListener('click', () => el.testAudioBtn.click());
}


el.testAudioBtn.addEventListener('click', () => {
  audio.unlock();
  audio.playTestChime();
  audio.speakPages([{ pageNumber: 0, text: 'Prueba de narración por voz funcionando correctamente.' }]);
  showToast('Reproduciendo prueba de voz...');
});

el.pageJumpInput.addEventListener('change', (e) => {
  const n = parseInt(e.target.value, 10);
  if (!Number.isNaN(n)) flipEngine.jumpToIndex(n - 1);
});

el.voiceSelect.addEventListener('change', (e) => {
  audio.selectedVoiceId = e.target.value;
  audio.saveProviderConfig({ selectedVoiceId: e.target.value });
  if (audio.isSpeaking) speakVisible();
});

el.speedPills.querySelectorAll('.speed-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.rate = parseFloat(btn.dataset.rate);
    el.speedPills.querySelectorAll('.speed-pill').forEach((b) => b.classList.toggle('is-active', b === btn));
    if (audio.isSpeaking) speakVisible();
  });
});

el.copyTextBtn.addEventListener('click', async () => {
  const bk = getActiveBook();
  if (!bk) return;
  const text = flipEngine.getVisibleIndices().map((i) => `--- Página ${bk.pages[i].pageNumber} ---\n${bk.pages[i].text}`).join('\n\n');
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
    showToast('Texto copiado.');
  } catch (_) {}
});

el.downloadTextBtn.addEventListener('click', () => {
  const bk = getActiveBook();
  if (!bk) return;
  const full = bk.pages.map((p) => `=== Página ${p.pageNumber} ===\n${p.text || '[Sin texto]'}`).join('\n\n');
  const blob = new Blob([full], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${bk.title || 'documento'}-texto.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  recordEvent('TEXT_EXPORT', 'Exportación a TXT');
  showToast('Texto descargado.');
});

window.addEventListener('keydown', (e) => {
  if (state.role !== 'user' || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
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
  if (state.role !== 'user') return;
  if (!state.manualViewOverride) {
    const shouldTwo = window.innerWidth >= 860;
    if (flipEngine.twoPageMode !== shouldTwo) {
      flipEngine.setTwoPageMode(shouldTwo);
      syncReaderUI();
    }
  }
  flipEngine.resize();
});
ro.observe(el.flipbookCanvas.parentElement);

function syncVoiceProviderModalFields() {
  const prov = el.voiceProviderSelect.value;
  el.elevenConfigFields.style.display = prov === 'elevenlabs' ? 'flex' : 'none';
  el.clipchampConfigFields.style.display = prov === 'clipchamp' ? 'flex' : 'none';
  if (el.voiceDetectionBanner) {
    const info = audio.getClipchampDetectionInfo();
    el.voiceDetectionBanner.textContent = info.detail;
    el.voiceDetectionBanner.style.borderColor = info.status === 'ready'
      ? 'rgba(16, 185, 129, 0.45)'
      : 'rgba(245, 158, 11, 0.45)';
  }
}

if (el.openVoiceModalBtn) {
  el.openVoiceModalBtn.addEventListener('click', () => {
    el.voiceProviderSelect.value = audio.providerConfig.provider || 'clipchamp';
    el.elevenApiKeyInput.value = audio.providerConfig.elevenApiKey || '';
    el.azureKeyInput.value = audio.providerConfig.azureKey || '';
    el.azureRegionInput.value = audio.providerConfig.azureRegion || 'eastus';
    syncVoiceProviderModalFields();
    el.voiceConfigModal.classList.add('is-open');
  });
}

if (el.closeVoiceModalBtn) {
  el.closeVoiceModalBtn.addEventListener('click', () => el.voiceConfigModal.classList.remove('is-open'));
}

if (el.voiceProviderSelect) {
  el.voiceProviderSelect.addEventListener('change', syncVoiceProviderModalFields);
}

if (el.loadElevenVoicesBtn) {
  el.loadElevenVoicesBtn.addEventListener('click', async () => {
    try {
      const list = await audio.fetchElevenLabsVoices(el.elevenApiKeyInput.value);
      showToast(`${list.length} voces cargadas desde ElevenLabs.`);
      populateVoices();
    } catch (err) {
      showToast(`No se pudieron cargar voces: ${err.message}`);
    }
  });
}

if (el.saveVoiceConfigBtn) {
  el.saveVoiceConfigBtn.addEventListener('click', async () => {
    const provider = el.voiceProviderSelect.value;
    const elevenApiKey = el.elevenApiKeyInput.value.trim();
    const azureKey = el.azureKeyInput.value.trim();
    const azureRegion = el.azureRegionInput.value.trim() || 'eastus';
    audio.saveProviderConfig({ provider, elevenApiKey, azureKey, azureRegion });
    if (provider === 'elevenlabs' && elevenApiKey) {
      try { await audio.fetchElevenLabsVoices(elevenApiKey); } catch (_) {}
    }
    populateVoices();
    el.voiceConfigModal.classList.remove('is-open');
    showToast(`Motor de voz activo: ${audio.getProviderLabel()}`);
  });
}

function populateVoices() {
  audio.loadBrowserVoices();
  const voices = audio.getAvailableVoices();
  el.voiceSelect.innerHTML = '';
  voices.forEach((v) => {
    const opt = document.createElement('option');
    opt.value = v.id;
    opt.textContent = v.name;
    el.voiceSelect.appendChild(opt);
  });
  if (voices.length) {
    if (!voices.some((v) => v.id === audio.selectedVoiceId)) {
      audio.selectedVoiceId = voices[0].id;
    }
    el.voiceSelect.value = audio.selectedVoiceId;
  }
  el.audioStatus.textContent = audio.getProviderLabel();
}

async function init() {
  try {
    const savedTheme = localStorage.getItem('fb_theme');
    if (savedTheme && THEMES.includes(savedTheme)) {
      state.themeIndex = THEMES.indexOf(savedTheme);
      document.documentElement.setAttribute('data-theme', savedTheme);
    }
  } catch (_) {}

  updateSyncBadge();
  flipEngine.setTwoPageMode(window.innerWidth >= 860);
  el.thumbRail.classList.toggle('is-collapsed', !state.thumbsOpen);
  el.toggleThumbsBtn.classList.toggle('btn-active', state.thumbsOpen);
  setTextDrawer(state.textOpen);

  populateVoices();
  if ('speechSynthesis' in window) {
    window.speechSynthesis.onvoiceschanged = populateVoices;
    // Edge and Chrome often populate neural voices asynchronously after initial load
    setTimeout(populateVoices, 250);
    setTimeout(populateVoices, 900);
    setTimeout(populateVoices, 1800);
  }

  state.books = await storage.listBooks();
  const existingDemoIdx = state.books.findIndex((b) => b.id === 'demo-guide-001');
  if (!state.books.length) {
    const demo = buildSampleBook();
    await storage.saveBook(demo);
    state.books = [demo];
  } else if (
    existingDemoIdx !== -1 &&
    (!state.books[existingDemoIdx].pages?.[0]?.wordBoxes?.length)
  ) {
    // Auto-upgrade legacy cached demo book so word-by-word highlighting works immediately
    const freshDemo = buildSampleBook();
    await storage.saveBook(freshDemo);
    state.books[existingDemoIdx] = freshDemo;
  }

  populateDocSelector();
  const firstPub = getPublishedBooks()[0];
  if (firstPub) await selectBook(firstPub.id, true);

  if (window.lucide) window.lucide.createIcons();
}

init();
