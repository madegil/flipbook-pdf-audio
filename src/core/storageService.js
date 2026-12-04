// Dual Storage Service: Supabase (Cloud) + IndexedDB/localStorage (Instant Local Fallback)
import { DEFAULT_SUPABASE_CONFIG } from '../config/supabaseConfig.js?v=6.1';

const LS_CFG_KEY = 'fb_supabase_cfg_v1';
const LS_LOGS_KEY = 'fb_local_logs_v1';
const IDB_NAME = 'flipbook_library_db_v1';
const IDB_STORE = 'books';

const memoryBooks = new Map();

function openIDB() {
  return new Promise((resolve, reject) => {
    try {
      if (typeof indexedDB === 'undefined') return reject(new Error('No IDB'));
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } catch (err) {
      reject(err);
    }
  });
}

async function idbGetAll() {
  try {
    const db = await openIDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch (_) {
    return Array.from(memoryBooks.values());
  }
}

async function idbPut(item) {
  memoryBooks.set(item.id, item);
  try {
    const db = await openIDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(item);
      tx.oncomplete = () => resolve(item);
      tx.onerror = () => reject(tx.error);
    });
  } catch (_) {
    return item;
  }
}

async function idbDelete(id) {
  memoryBooks.delete(id);
  try {
    const db = await openIDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (_) {}
}

export class StorageService {
  constructor() {
    this.client = null;
    this.mode = 'local'; // 'supabase' | 'local'
    this.config = this._loadConfig();
    this._initClient();
  }

  _loadConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem(LS_CFG_KEY) || 'null');
      if (saved && saved.url && saved.anonKey) return saved;
    } catch (_) {}
    return { ...DEFAULT_SUPABASE_CONFIG };
  }

  _initClient() {
    if (this.config.url && this.config.anonKey && window.supabase && window.supabase.createClient) {
      try {
        this.client = window.supabase.createClient(this.config.url.trim(), this.config.anonKey.trim());
        this.mode = 'supabase';
        return;
      } catch (_) {}
    }
    this.client = null;
    this.mode = 'local';
  }

  async configureSupabase(url, anonKey) {
    this.config = { url: (url || '').trim(), anonKey: (anonKey || '').trim() };
    try { localStorage.setItem(LS_CFG_KEY, JSON.stringify(this.config)); } catch (_) {}
    this._initClient();
    if (this.mode === 'supabase') {
      const { error } = await this.client.from('flipbooks').select('id').limit(1);
      if (error) {
        this.mode = 'local';
        this.client = null;
        throw new Error(error.message || 'No se pudo conectar con las tablas de Supabase.');
      }
    }
    return this.mode;
  }

  disconnectSupabase() {
    this.config = { url: '', anonKey: '' };
    try { localStorage.removeItem(LS_CFG_KEY); } catch (_) {}
    this.client = null;
    this.mode = 'local';
  }

  async listBooks() {
    if (this.mode === 'supabase' && this.client) {
      const { data, error } = await this.client
        .from('flipbooks')
        .select('*')
        .order('created_at', { ascending: false });
      if (!error && Array.isArray(data)) {
        return data.map((row) => ({
          id: row.id,
          title: row.title,
          status: row.status || 'published',
          pageCount: row.page_count || 0,
          totalWords: row.total_words || 0,
          coverThumb: row.cover_thumb || '',
          pages: row.pages_json || [],
          createdAt: row.created_at
        }));
      }
    }
    try {
      const localBooks = await idbGetAll();
      return localBooks.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } catch (_) {
      return [];
    }
  }

  async saveBook(book) {
    const record = {
      id: book.id || (crypto.randomUUID ? crypto.randomUUID() : `bk_${Date.now()}`),
      title: book.title,
      status: book.status || 'published',
      pageCount: book.pages.length,
      totalWords: book.pages.reduce((s, p) => s + (p.wordCount || 0), 0),
      coverThumb: book.pages[0]?.thumbUrl || book.coverThumb || '',
      pages: book.pages.map((p) => ({
        pageNumber: p.pageNumber,
        width: p.width,
        height: p.height,
        imageDataUrl: p.imageDataUrl,
        thumbUrl: p.thumbUrl,
        text: p.text,
        wordBoxes: p.wordBoxes || [],
        wordCount: p.wordCount
      })),
      createdAt: book.createdAt || new Date().toISOString()
    };

    if (this.mode === 'supabase' && this.client) {
      const payload = {
        id: record.id,
        title: record.title,
        status: record.status,
        page_count: record.pageCount,
        total_words: record.totalWords,
        cover_thumb: record.coverThumb,
        pages_json: record.pages,
        updated_at: new Date().toISOString()
      };
      const { error } = await this.client.from('flipbooks').upsert(payload);
      if (error) throw new Error(error.message);
      return record;
    }

    await idbPut(record);
    return record;
  }

  async deleteBook(id) {
    if (this.mode === 'supabase' && this.client) {
      const { error } = await this.client.from('flipbooks').delete().eq('id', id);
      if (error) throw new Error(error.message);
      return;
    }
    await idbDelete(id);
  }

  async logEvent({ eventType, role = 'user', bookId = '', bookTitle = '', pageNumber = null, details = '' }) {
    const entry = {
      id: crypto.randomUUID ? crypto.randomUUID() : `lg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      eventType,
      role,
      bookId,
      bookTitle,
      pageNumber,
      details,
      createdAt: new Date().toISOString()
    };

    if (this.mode === 'supabase' && this.client) {
      try {
        await this.client.from('activity_logs').insert({
          event_type: entry.eventType,
          role: entry.role,
          book_id: entry.bookId,
          book_title: entry.bookTitle,
          page_number: entry.pageNumber,
          details: entry.details
        });
        return entry;
      } catch (_) {}
    }

    try {
      const logs = JSON.parse(localStorage.getItem(LS_LOGS_KEY) || '[]');
      logs.unshift(entry);
      localStorage.setItem(LS_LOGS_KEY, JSON.stringify(logs.slice(0, 500)));
    } catch (_) {}
    return entry;
  }

  async listLogs() {
    if (this.mode === 'supabase' && this.client) {
      const { data, error } = await this.client
        .from('activity_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(300);
      if (!error && Array.isArray(data)) {
        return data.map((r) => ({
          id: r.id,
          eventType: r.event_type,
          role: r.role,
          bookId: r.book_id,
          bookTitle: r.book_title,
          pageNumber: r.page_number,
          details: r.details,
          createdAt: r.created_at
        }));
      }
    }
    try {
      return JSON.parse(localStorage.getItem(LS_LOGS_KEY) || '[]');
    } catch (_) {
      return [];
    }
  }

  async clearLogs() {
    if (this.mode === 'supabase' && this.client) {
      await this.client.from('activity_logs').delete().neq('id', '00000000-0000-0000-0000-000000000000');
      return;
    }
    try { localStorage.removeItem(LS_LOGS_KEY); } catch (_) {}
  }
}
