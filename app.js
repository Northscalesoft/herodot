// Herodot web (PWA prototip) — tek sayfa uygulama.
// İçerik: data/books.json (build-books.js ile derlenir, yerel JSON).
// Ses: Web Speech API (speechSynthesis) — cihaz sesleri, sunucu yok.
// Üyelik / ödeme / Supabase yok. Arayüz dili Türkçe (v1); içerik dili ayrı katman.

'use strict';

/* ---------- Sabitler ---------- */
const LANGS = {
  tr: { label: 'Türkçe', flag: '🇹🇷', tts: 'tr-TR' },
  en: { label: 'English', flag: '🇬🇧', tts: 'en-US' },
  es: { label: 'Español', flag: '🇪🇸', tts: 'es-ES' },
};
const LANG_ORDER = ['tr', 'en', 'es'];
const WPM = 150; // dakika başına kelime — süre tahmini
const RATES = [0.75, 1, 1.25, 1.5];

const CATEGORY_LABEL = { cocuk: 'Çocuk', masal: 'Masal', romance: 'Aşk', gerilim: 'Gerilim' };

const STR = {
  listenLangNote: 'Başlıklar ve açıklamalar dinleme dilinde gösterilir.',
  continueReading: 'Kaldığın yerden devam',
  childrenStories: 'Çocuk Hikâyeleri',
  fairyTales: 'Masallar',
  under15: '15 Dakikada Bitenler',
  allBooks: 'Tüm Kitaplar',
  chapters: (n) => `${n} bölüm`,
  minApprox: (m) => `yakl. ${m} dk`,
  back: '← Kitaplık',
  listenLang: 'Dinleme dili',
  play: 'Dinle',
  noVoice: 'Bu dilde cihaz sesi bulunamadı — ses yakında. Metni okuyabilirsin.',
  finished: 'Kitap bitti — keyifli dinlemeler!',
  nowListening: 'Şimdi dinliyorsun',
  chaptersTitle: 'Bölümler',
  loadError: 'Kitaplar yüklenemedi. İnternete bağlı olduğundan emin olup sayfayı yenile.',
  uiLangNote: 'Arayüz dili: Türkçe',
};

/* ---------- Yerel durum ---------- */
const store = {
  get(k, fallback) { try { const v = localStorage.getItem('herodot.' + k); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; } },
  set(k, v) { try { localStorage.setItem('herodot.' + k, JSON.stringify(v)); } catch (e) {} },
};

let BOOKS = [];
let listenLang = store.get('listenLang', 'tr');
if (!LANGS[listenLang]) listenLang = 'tr';

// İlerleme: { slug: { lang, chapter, charIndex, finished, updatedAt } }
let progress = store.get('progress', {});

/* ---------- Yardımcılar ---------- */
const $ = (s, el) => (el || document).querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const words = (t) => (t || '').split(/\s+/).filter(Boolean).length;
const chapterMinutes = (ch, lang) => Math.max(1, Math.round(words(ch.text[lang] || ch.text.tr) / WPM));
const bookMinutes = (b, lang) => b.chapters.reduce((n, c) => n + chapterMinutes(c, lang), 0);
const bookBySlug = (slug) => BOOKS.find((b) => b.slug === slug);

// Başlık kuralı (SSOT): başlık, dinlenen versiyonun dilindeki GERÇEK başlık.
// Kitap o dilde yoksa orijinal dildeki başlık + dil rozeti.
function titleFor(b, lang) {
  if (b.titles[lang]) return { title: b.titles[lang], fallback: false };
  return { title: b.titles[b.original_language], fallback: true };
}
function descFor(b, lang) {
  return b.descriptions[lang] || b.descriptions[b.original_language] || '';
}
function langsOf(b) { return LANG_ORDER.filter((l) => b.titles[l]); }
function playerLangOf(b) {
  const saved = store.get('playerLang.' + b.slug, null);
  if (saved && b.titles[saved]) return saved;
  return b.titles[listenLang] ? listenLang : b.original_language;
}
function saveProgress(slug, patch) {
  progress[slug] = Object.assign({}, progress[slug], patch, { updatedAt: Date.now() });
  store.set('progress', progress);
}

/* ---------- Ses motoru (Web Speech API) ---------- */
const synth = window.speechSynthesis;
let voices = [];
function loadVoices() {
  voices = synth ? synth.getVoices() : [];
  // Sesler geç yüklenir (özellikle iOS) — gelince "ses yok" notunu düzelt.
  if (typeof renderPlayer === 'function' && BOOKS.length) renderPlayer();
}
if (synth) { loadVoices(); synth.onvoiceschanged = loadVoices; }

/* Ses seçimi: o dildeki EN İYİ ses.
   Öncelik: kayıtlı tercih (localStorage) > adı Siri/Enhanced/Premium/Natural içeren
   > tam dil eşleşmesi > ilk ses. iOS'ta Türkçe Siri sesi (Yelda vb.) varsa o seçilir. */
function voiceScore(v) {
  const n = (v.name || '').toLowerCase();
  let s = 0;
  if (n.includes('siri')) s += 100;
  if (n.includes('enhanced') || n.includes('premium')) s += 80;
  if (n.includes('natural')) s += 60;
  if (n.includes('neural')) s += 40;
  return s;
}
function voicesFor(lang) {
  const list = voices.filter((v) => (v.lang || '').toLowerCase().startsWith(lang));
  const want = LANGS[lang].tts.toLowerCase();
  const exact = list.filter((v) => (v.lang || '').toLowerCase() === want);
  const pool = exact.length ? exact : list;
  return pool.slice().sort((a, b) => voiceScore(b) - voiceScore(a) || String(a.name || '').localeCompare(String(b.name || '')));
}
function voiceFor(lang) {
  const saved = store.get('voice.' + lang, null);
  const list = voicesFor(lang);
  if (saved) { const hit = list.find((v) => v.voiceURI === saved); if (hit) return hit; }
  return list[0] || null;
}
function shortVoiceName(v) {
  const n = (v.name || '').split('(')[0].trim();
  return n.length > 14 ? n.slice(0, 14) + '…' : n;
}
function bookHasAudio(b, lang) { return b.chapters.some((c) => c.audio && c.audio[lang]); }
function splitSentences(text) {
  // Uzun metni cümlelere böl — iOS Safari uzun utterance'larda takılır, cümle cümle zincirlemek daha sağlam.
  return text.split(/(?<=[.!?…])\s+/).map((s) => s.trim()).filter(Boolean);
}

const player = {
  book: null, lang: 'tr', chapterIdx: 0,
  sentences: [], sentIdx: 0, charInSent: 0,
  playing: false, rate: store.get('rate', 1),
  currentUtterance: null, intentionalStop: false, gen: 0,
  audioEl: null, _audioBound: false, _lastAudioSave: 0,

  /* MP3 varsa cihaz sesi yerine MP3 çalınır (HTML audio); yoksa Web Speech. */
  audioUrl() {
    const ch = this.chapter;
    return ch && ch.audio ? (ch.audio[this.lang] || null) : null;
  },
  isAudio() { return !!this.audioUrl(); },
  _initAudio() {
    if (this.audioEl) return;
    const a = new Audio();
    a.preload = 'auto';
    this.audioEl = a;
    const self = this;
    a.addEventListener('loadedmetadata', () => renderPlayer());
    a.addEventListener('timeupdate', () => {
      if (!self.book || !self.isAudio()) return;
      const fill = document.getElementById('sheet-progress-fill');
      if (fill && a.duration) fill.style.width = Math.min(100, (a.currentTime / a.duration) * 100) + '%';
      const now = Date.now();
      if (now - self._lastAudioSave > 5000) {
        self._lastAudioSave = now;
        saveProgress(self.book.slug, { chapter: self.chapterIdx, audioSec: a.currentTime });
      }
    });
    a.addEventListener('ended', () => { if (self.playing) self.nextChapter(); });
    a.addEventListener('error', () => { if (self.isAudio()) { self.playing = false; renderPlayer(); } });
  },
  setupAudio(resumeSec) {
    const url = this.audioUrl();
    if (!url) { if (this.audioEl) { this.audioEl.removeAttribute('src'); this.audioEl.load(); } return; }
    this._initAudio();
    if (this.audioEl.dataset.src !== url) { this.audioEl.src = url; this.audioEl.dataset.src = url; }
    this.audioEl.playbackRate = this.rate;
    const sec = typeof resumeSec === 'number' ? resumeSec : 0;
    const apply = () => {
      try {
        const d = this.audioEl.duration;
        this.audioEl.currentTime = d ? Math.min(sec, Math.max(0, d - 0.5)) : sec;
      } catch (e) {}
    };
    if (this.audioEl.readyState >= 1) apply();
    else this.audioEl.addEventListener('loadedmetadata', apply, { once: true });
  },
  seekByFraction(frac) {
    if (!this.book) return;
    if (this.isAudio() && this.audioEl && this.audioEl.duration) {
      this.audioEl.currentTime = Math.max(0, Math.min(0.999, frac)) * this.audioEl.duration;
      saveProgress(this.book.slug, { chapter: this.chapterIdx, audioSec: this.audioEl.currentTime });
      renderPlayer();
    } else {
      this.restartChapter();
    }
  },

  get chapter() { return this.book ? this.book.chapters[this.chapterIdx] : null; },
  get text() {
    const ch = this.chapter; if (!ch) return '';
    return ch.text[this.lang] || ch.text[this.book.original_language] || '';
  },
  get charIndex() {
    let n = 0;
    for (let i = 0; i < this.sentIdx; i++) n += this.sentences[i].length + 1;
    return n + this.charInSent;
  },
  get totalChars() { return this.text.length; },
  // Bölüm içi konum (0-100) — ilerleme çubuğu bunu gösterir.
  // MP3'te gerçek konum; cihaz sesinde karakter konumu.
  get chapterProgressPct() {
    if (!this.book) return 0;
    if (this.isAudio() && this.audioEl && this.audioEl.duration) {
      return Math.min(100, Math.round((this.audioEl.currentTime / this.audioEl.duration) * 100));
    }
    if (!this.totalChars) return 0;
    return Math.min(100, Math.round((this.charIndex / this.totalChars) * 100));
  },
  // Bölüm başına dön (Web Speech'te gerçek ileri sarma yok — gösterge dürüst tutulur).
  // MP3'te bölüm başına döner.
  restartChapter() {
    if (!this.book) return;
    const wasPlaying = this.playing;
    if (this.isAudio()) {
      if (this.audioEl) this.audioEl.currentTime = 0;
      saveProgress(this.book.slug, { chapter: this.chapterIdx, audioSec: 0 });
      if (wasPlaying) this.play();
      renderPlayer();
      return;
    }
    this.stop();
    this.sentIdx = 0; this.charInSent = 0;
    saveProgress(this.book.slug, { chapter: this.chapterIdx, charIndex: 0, finished: false });
    if (wasPlaying) { this.intentionalStop = false; this.playing = true; this.speakCurrent(); }
    renderPlayer();
  },

  load(book, lang, chapterIdx, charIndex) {
    this.stop();
    this.book = book; this.lang = lang; this.chapterIdx = chapterIdx;
    const p = progress[book.slug];
    const resumeSec = p && p.chapter === chapterIdx && typeof p.audioSec === 'number' ? p.audioSec : 0;
    this.sentences = splitSentences(this.text);
    this.seek(charIndex || 0);
    saveProgress(book.slug, { lang, chapter: chapterIdx, charIndex: charIndex || 0, audioSec: resumeSec, finished: false });
    this.setupAudio(resumeSec);
  },
  seek(charIndex) {
    let acc = 0;
    this.sentIdx = 0; this.charInSent = 0;
    for (let i = 0; i < this.sentences.length; i++) {
      const len = this.sentences[i].length + 1;
      if (acc + len > charIndex) { this.sentIdx = i; this.charInSent = charIndex - acc; break; }
      acc += len;
      this.sentIdx = i + 1;
    }
  },
  speakCurrent() {
    if (!synth || !this.book || this.isAudio()) return;
    if (this.sentIdx >= this.sentences.length) { this.nextChapter(); return; }
    const voice = voiceFor(this.lang);
    if (!voice) { this.playing = false; renderPlayer(); return; }
    const u = new SpeechSynthesisUtterance(this.sentences[this.sentIdx].slice(this.charInSent));
    u.lang = LANGS[this.lang].tts;
    u.voice = voice;
    u.rate = this.rate;
    this.currentUtterance = u;
    const self = this;
    const gen = this.gen; // iptal edilen utterance'ın onend'i sonradan ateşlenirse yoksay
    u.onboundary = (e) => { if (gen === self.gen && typeof e.charIndex === 'number') self.charInSent = e.charIndex; };
    u.onend = () => {
      if (gen !== self.gen || self.intentionalStop) return;
      self.sentIdx++; self.charInSent = 0;
      if (self.sentIdx < self.sentences.length) { self.speakCurrent(); }
      else { self.nextChapter(); }
      saveProgress(self.book.slug, { chapter: self.chapterIdx, charIndex: self.charIndex });
      renderPlayer();
    };
    u.onerror = (e) => { if (gen === self.gen && !self.intentionalStop && e.error !== 'canceled' && e.error !== 'interrupted') self.playing = false; renderPlayer(); };
    synth.speak(u);
  },
  play() {
    if (!this.book) return;
    if (this.isAudio()) {
      this._initAudio();
      this.audioEl.playbackRate = this.rate;
      this.intentionalStop = false;
      this.playing = true;
      const pr = this.audioEl.play();
      if (pr && pr.catch) pr.catch(() => { this.playing = false; renderPlayer(); });
      renderPlayer();
      return;
    }
    if (!voiceFor(this.lang)) { this.playing = false; renderPlayer(); return; }
    if (synth.paused) { synth.resume(); this.playing = true; renderPlayer(); return; }
    if (synth.speaking) { this.playing = true; renderPlayer(); return; }
    this.intentionalStop = false;
    this.playing = true;
    this.speakCurrent();
    renderPlayer();
  },
  pause() {
    this.intentionalStop = false;
    if (this.isAudio() && this.audioEl) {
      this.audioEl.pause();
      this.playing = false;
      if (this.book) saveProgress(this.book.slug, { chapter: this.chapterIdx, audioSec: this.audioEl.currentTime });
      renderPlayer();
      return;
    }
    if (!synth) return;
    if (synth.speaking && !synth.paused) synth.pause();
    this.playing = false;
    if (this.book) saveProgress(this.book.slug, { chapter: this.chapterIdx, charIndex: this.charIndex });
    renderPlayer();
  },
  toggle() { (this.playing ? this.pause() : this.play()); },
  stop() {
    this.gen++;
    this.intentionalStop = true;
    if (synth) synth.cancel();
    if (this.audioEl) this.audioEl.pause();
    this.playing = false;
    this.currentUtterance = null;
  },
  restartFromCurrent() {
    const ci = this.charIndex;
    this.stop(); this.intentionalStop = false;
    this.seek(ci);
    this.playing = true;
    this.speakCurrent();
    renderPlayer();
  },
  setRate(r) {
    this.rate = r; store.set('rate', r);
    if (this.isAudio() && this.audioEl) { this.audioEl.playbackRate = r; renderPlayer(); return; }
    if (this.playing) this.restartFromCurrent();
    else renderPlayer();
  },
  setLang(lang) {
    if (!this.book || !this.book.titles[lang]) return;
    const wasPlaying = this.playing;
    this.stop();
    this.lang = lang;
    store.set('playerLang.' + this.book.slug, lang);
    this.sentences = splitSentences(this.text);
    this.sentIdx = 0; this.charInSent = 0; // SSOT: dil değişince aynı chapter'dan devam
    saveProgress(this.book.slug, { lang, chapter: this.chapterIdx, charIndex: 0, audioSec: 0 });
    this.setupAudio(0);
    if (wasPlaying) { this.intentionalStop = false; if (this.isAudio()) this.play(); else { this.playing = true; this.speakCurrent(); } }
    renderPlayer(); renderView();
  },
  goChapter(idx) {
    if (!this.book || idx < 0 || idx >= this.book.chapters.length) return;
    const wasPlaying = this.playing;
    this.stop();
    this.chapterIdx = idx;
    this.sentences = splitSentences(this.text);
    this.sentIdx = 0; this.charInSent = 0;
    saveProgress(this.book.slug, { chapter: idx, charIndex: 0, audioSec: 0, finished: false });
    this.setupAudio(0);
    if (wasPlaying) { this.intentionalStop = false; if (this.isAudio()) this.play(); else { this.playing = true; this.speakCurrent(); } }
    renderPlayer(); renderView();
  },
  nextChapter() {
    if (!this.book) return;
    if (this.chapterIdx + 1 < this.book.chapters.length) { this.goChapter(this.chapterIdx + 1); }
    else {
      this.stop();
      saveProgress(this.book.slug, { chapter: this.chapterIdx, charIndex: this.totalChars, finished: true });
      renderPlayer(); renderView();
    }
  },
  prevChapter() { this.goChapter(this.chapterIdx - 1); },
};

/* ---------- Dil seçici: tek buton + bottom sheet / menü ---------- */
function langButtonHtml(selected, ctx) {
  const l = LANGS[selected];
  return `<button type="button" class="lang-btn" data-lang-btn="${ctx}" aria-haspopup="dialog">
    <span class="flag" aria-hidden="true">${l.flag}</span><span>${esc(l.label)}</span><span class="chev" aria-hidden="true">▾</span>
  </button>`;
}

function countBooks(lang) { return BOOKS.filter((b) => b.titles[lang]).length; }

let langSheetCtx = null; // { mode: 'library' | 'detail' | 'player', slug? }
function openLangSheet(ctx, triggerEl) {
  langSheetCtx = ctx;
  const overlay = $('#lang-overlay');
  const sheet = $('#lang-sheet');
  const rowsEl = $('#lang-sheet-rows');
  let rows = [];
  if (ctx.mode === 'player') {
    const b = player.book; if (!b) return;
    $('#lang-sheet-title').textContent = STR.listenLang;
    rows = langsOf(b).map((l) => ({ lang: l, sub: `${b.chapters.length} bölüm`, selected: l === player.lang }));
  } else if (ctx.mode === 'detail') {
    const b = bookBySlug(ctx.slug); if (!b) return;
    $('#lang-sheet-title').textContent = STR.listenLang;
    rows = langsOf(b).map((l) => ({ lang: l, sub: `${b.chapters.length} bölüm`, selected: l === playerLangOf(b) }));
  } else {
    $('#lang-sheet-title').textContent = STR.listenLang;
    rows = LANG_ORDER.map((l) => ({ lang: l, sub: `${countBooks(l)} kitap`, selected: l === listenLang }));
  }
  rowsEl.innerHTML = rows.map((r) => `<button type="button" class="lang-row" data-lang-row="${r.lang}">
    <span class="flag" aria-hidden="true">${LANGS[r.lang].flag}</span>
    <span class="lang-name">${esc(LANGS[r.lang].label)}</span>
    <span class="lang-count">${esc(r.sub)}</span>
    <span class="lang-check" aria-hidden="true">${r.selected ? '✓' : ''}</span>
  </button>`).join('');
  rowsEl.querySelectorAll('[data-lang-row]').forEach((btn) =>
    btn.addEventListener('click', () => pickLang(btn.dataset.langRow)));
  overlay.classList.remove('hidden');
  // Masaüstünde menü: tetikleyicinin altına konumlandır
  if (window.innerWidth > 700 && triggerEl) {
    const r = triggerEl.getBoundingClientRect();
    sheet.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 296)) + 'px';
    sheet.style.top = (r.bottom + 8) + 'px';
  } else {
    sheet.style.left = ''; sheet.style.top = '';
  }
}
function closeLangSheet() { $('#lang-overlay').classList.add('hidden'); langSheetCtx = null; }
function pickLang(lang) {
  const ctx = langSheetCtx;
  closeLangSheet();
  if (!ctx) return;
  if (ctx.mode === 'library') {
    listenLang = lang; store.set('listenLang', lang); renderView();
  } else if (ctx.mode === 'detail') {
    const b = bookBySlug(ctx.slug); if (!b) return;
    if (player.book && player.book.slug === ctx.slug) player.setLang(lang);
    else { store.set('playerLang.' + ctx.slug, lang); renderView(); }
  } else if (ctx.mode === 'player') {
    player.setLang(lang);
  }
}

/* Ses seçici: o dilde telefonda bulunan sesler (dil seçiciyle aynı bottom sheet deseni).
   Seçim localStorage'da saklanır (voice.<dil> = voiceURI); cihaz sesiyle çalarken
   yeni sesle kaldığı yerden devam eder. MP3 çalarken tercih sadece saklanır. */
function openVoiceSheet(triggerEl) {
  if (!player.book) return;
  const overlay = $('#voice-overlay');
  const sheet = $('#voice-sheet');
  const rowsEl = $('#voice-sheet-rows');
  const lang = player.lang;
  const list = voicesFor(lang);
  const current = voiceFor(lang);
  $('#voice-sheet-title').textContent = 'Ses · ' + LANGS[lang].label;
  if (!list.length) {
    rowsEl.innerHTML = `<p class="empty" style="padding:8px 10px">${esc(STR.noVoice)}</p>`;
  } else {
    rowsEl.innerHTML = list.map((v) => `<button type="button" class="lang-row voice-row" data-voice-row="${esc(v.voiceURI)}">
      <span class="lang-name">${esc(v.name)}</span>
      <span class="lang-count">${esc(v.lang || '')}</span>
      <span class="lang-check" aria-hidden="true">${current && v.voiceURI === current.voiceURI ? '✓' : ''}</span>
    </button>`).join('');
    rowsEl.querySelectorAll('[data-voice-row]').forEach((btn) =>
      btn.addEventListener('click', () => pickVoice(btn.dataset.voiceRow)));
  }
  overlay.classList.remove('hidden');
  if (window.innerWidth > 700 && triggerEl) {
    const r = triggerEl.getBoundingClientRect();
    sheet.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 296)) + 'px';
    sheet.style.top = (r.bottom + 8) + 'px';
  } else {
    sheet.style.left = ''; sheet.style.top = '';
  }
}
function closeVoiceSheet() { $('#voice-overlay').classList.add('hidden'); }
function pickVoice(voiceURI) {
  closeVoiceSheet();
  if (!player.book) return;
  store.set('voice.' + player.lang, voiceURI);
  if (!player.isAudio() && player.playing) player.restartFromCurrent();
  else renderPlayer();
}

/* Chapter satırı: play butonu YOK — satıra dokununca o chapter çalar.
   Çalan chapter yeşil başlık + animasyonlu ses çubukları; biten chapter soluk. */
function chapterRowHtml(b, ch, i, plang, state) {
  const ct = ch.title[plang] || ch.title[b.original_language];
  const cls = ['chapter'];
  if (state === 'current') cls.push('is-current');
  if (state === 'done') cls.push('is-done');
  const eq = state === 'current-playing'
    ? '<span class="eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>' : '';
  return `<button type="button" class="${cls.join(' ')}" data-chapter="${i}" aria-current="${state === 'current' || state === 'current-playing'}">
    <span class="chapter-num">${i + 1}</span>
    <span class="chapter-body">
      <span class="chapter-title">${esc(ct)}</span>
      <span class="chapter-dur">${STR.minApprox(chapterMinutes(ch, plang))}</span>
    </span>
    ${eq}
  </button>`;
}

function bookCard(b) {
  const t = titleFor(b, listenLang);
  const p = progress[b.slug];
  const pct = p && !p.finished ? Math.round(((p.chapter || 0) / b.chapters.length) * 100) : 0;
  return `<a class="card" href="#/kitap/${esc(b.slug)}">
    <span class="card-cover">
      <img src="${esc(b.cover || '')}" alt="" loading="lazy">
      <span class="card-cover-shade" aria-hidden="true"></span>
      <span class="card-cat">${esc(CATEGORY_LABEL[b.category] || b.category)}</span>
      <span class="card-title">${esc(t.title)}${t.fallback ? ' · ' + esc(LANGS[b.original_language].label) : ''}</span>
    </span>
    <span class="card-meta">${STR.chapters(b.chapters.length)} · ${STR.minApprox(bookMinutes(b, listenLang))} · <span class="langs">${langsOf(b).map((l) => esc(LANGS[l].label)).join(' · ')}</span></span>
    ${p && !p.finished ? `<span class="progress-line"><span class="progress-fill" style="width:${pct}%"></span></span>` : ''}
  </a>`;
}

function renderLibrary() {
  const kids = BOOKS.filter((b) => b.category === 'cocuk');
  const tales = BOOKS.filter((b) => b.category === 'masal');
  const under15 = BOOKS.filter((b) => bookMinutes(b, listenLang) <= 15);
  const continued = BOOKS.filter((b) => progress[b.slug] && !progress[b.slug].finished);

  let html = `<section class="section">
    ${langButtonHtml(listenLang, 'library')}
    <p class="lang-note">${esc(STR.listenLangNote)} ${esc(STR.uiLangNote)}.</p>
  </section>`;

  if (continued.length) {
    html += `<section class="section"><h2>${esc(STR.continueReading)}</h2>
      <div class="row">${continued.map(bookCard).join('')}</div></section>`;
  }
  if (kids.length) {
    html += `<section class="section"><h2>${esc(STR.childrenStories)}</h2>
      <p class="lead">${kids.length} kitap · uyku öncesi dinlemelik</p>
      <div class="row">${kids.map(bookCard).join('')}</div></section>`;
  }
  if (tales.length) {
    html += `<section class="section"><h2>${esc(STR.fairyTales)}</h2>
      <div class="row">${tales.map(bookCard).join('')}</div></section>`;
  }
  if (under15.length) {
    html += `<section class="section"><h2>${esc(STR.under15)}</h2>
      <p class="lead">Hepsi tek oturuşta biter</p>
      <div class="row">${under15.map(bookCard).join('')}</div></section>`;
  }
  html += `<section class="section"><h2>${esc(STR.allBooks)}</h2>
    <div class="grid">${BOOKS.map(bookCard).join('')}</div></section>`;
  return html;
}

function renderDetail(slug) {
  const b = bookBySlug(slug);
  if (!b) return `<p class="empty">Kitap bulunamadı.</p><p><a class="back" href="#/">${esc(STR.back)}</a></p>`;
  const plang = playerLangOf(b);
  const t = titleFor(b, plang);
  const isCurrent = player.book && player.book.slug === slug;
  const p = progress[slug];

  const chaptersHtml = b.chapters.map((ch, i) => {
    let state = '';
    if (isCurrent && player.chapterIdx === i) state = player.playing ? 'current-playing' : 'current';
    else if (p && (p.finished || i < (p.chapter || 0))) state = 'done';
    return chapterRowHtml(b, ch, i, plang, state);
  }).join('');

  return `<a class="back" href="#/">${esc(STR.back)}</a>
  <div class="detail">
    <div class="detail-cover">
      <img src="${esc(b.cover || '')}" alt="">
      <span class="card-cover-shade" aria-hidden="true"></span>
      <span class="card-cat">${esc(CATEGORY_LABEL[b.category] || b.category)}</span>
      <span class="card-title">${esc(t.title)}${t.fallback ? ' · ' + esc(LANGS[b.original_language].label) : ''}</span>
    </div>
    <div>
      <h1>${esc(t.title)}</h1>
      <p class="desc">${esc(descFor(b, plang))}</p>
      <p class="meta">${STR.chapters(b.chapters.length)} · ${STR.minApprox(bookMinutes(b, plang))} · ${langsOf(b).map((l) => esc(LANGS[l].label)).join(' · ')}</p>
      <p class="lang-label">${esc(STR.listenLang)}</p>
      ${langButtonHtml(plang, 'detail')}
      ${!voiceFor(plang) && !bookHasAudio(b, plang) ? `<p class="voice-note">${esc(STR.noVoice)}</p>` : ''}
      <h2 style="font-size:17px;margin:18px 0 10px">${esc(STR.chaptersTitle)}</h2>
      ${chaptersHtml}
    </div>
  </div>`;
}

function renderView() {
  const view = $('#view');
  const hash = location.hash || '#/';
  const m = hash.match(/^#\/kitap\/([\w-]+)/);
  view.innerHTML = m ? renderDetail(m[1]) : renderLibrary();
  bindView();
}

/* ---------- Oynatıcı görünümü ---------- */
function renderPlayer() {
  const mini = $('#mini-player');
  const sheet = $('#player-sheet');
  if (!player.book) { mini.classList.add('hidden'); return; }
  const b = player.book;
  const t = titleFor(b, player.lang);
  const ch = player.chapter;
  const chTitle = ch ? (ch.title[player.lang] || ch.title[b.original_language]) : '';

  mini.classList.remove('hidden');
  $('#mini-cover').src = b.cover || '';
  $('#mini-title').textContent = t.title;
  $('#mini-chapter').textContent = ch ? `${player.chapterIdx + 1}. ${chTitle}` : '';
  $('#mini-play').textContent = player.playing ? '⏸' : '▶';

  $('#sheet-cover-img').src = b.cover || '';
  $('#sheet-cover-title').textContent = t.title;
  $('#sheet-meta').textContent = `${CATEGORY_LABEL[b.category] || b.category} · ${STR.chapters(b.chapters.length)} · ${STR.minApprox(bookMinutes(b, player.lang))}`;
  $('#sheet-chapter-title').textContent = ch ? `${player.chapterIdx + 1}. ${chTitle}` : '';
  $('#sheet-text').textContent = player.text;
  $('#sheet-progress-fill').style.width = player.chapterProgressPct + '%';
  $('#ctl-play').textContent = player.playing ? '⏸' : '▶';

  const langBox = $('#sheet-lang');
  langBox.innerHTML = langButtonHtml(player.lang, 'player');
  langBox.querySelector('[data-lang-btn]').addEventListener('click', (e) => openLangSheet({ mode: 'player' }, e.currentTarget));

  // Ses seçici: o dilde telefonda bulunan sesler (tercih localStorage'da saklanır).
  const voiceBox = $('#sheet-voice');
  const curVoice = voiceFor(player.lang);
  voiceBox.innerHTML = `<button type="button" class="lang-btn voice-btn" data-voice-btn aria-haspopup="dialog">🔊 <span class="voice-name">${esc(curVoice ? shortVoiceName(curVoice) : 'Ses')}</span><span class="chev" aria-hidden="true">▾</span></button>`;
  voiceBox.querySelector('[data-voice-btn]').addEventListener('click', (e) => openVoiceSheet(e.currentTarget));

  const note = $('#sheet-voice-note');
  if (!player.isAudio() && !voiceFor(player.lang)) { note.textContent = STR.noVoice; note.classList.remove('hidden'); }
  else note.classList.add('hidden');

  $('#sheet-progress').setAttribute('aria-label', player.isAudio() ? 'İleri sar' : 'Bölüm başına dön');

  const speedBox = $('#sheet-speed');
  speedBox.innerHTML = RATES.map((r) =>
    `<button type="button" class="speed-btn" data-rate="${r}" aria-pressed="${r === player.rate}">${r}x</button>`).join('');
  speedBox.querySelectorAll('[data-rate]').forEach((btn) =>
    btn.addEventListener('click', () => player.setRate(parseFloat(btn.dataset.rate))));

  const chList = $('#sheet-chapters');
  chList.innerHTML = `<h3>${esc(STR.chaptersTitle)}</h3>` + b.chapters.map((c, i) => {
    let state = '';
    if (player.chapterIdx === i) state = player.playing ? 'current-playing' : 'current';
    else if (i < player.chapterIdx) state = 'done';
    return chapterRowHtml(b, c, i, player.lang, state);
  }).join('');
  chList.querySelectorAll('[data-chapter]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.chapter, 10);
      if (idx === player.chapterIdx) player.toggle();
      else { player.goChapter(idx); if (!player.playing) player.play(); }
    }));
}

/* ---------- Olaylar ---------- */
function bindView() {
  // Kitaplık dil butonu: bottom sheet / menü açar (genel dinleme dili)
  document.querySelectorAll('#view [data-lang-btn="library"]').forEach((btn) =>
    btn.addEventListener('click', () => openLangSheet({ mode: 'library' }, btn)));
  // Detay dil butonu: SADECE o kitabın oynatıcı dili (SSOT kuralı)
  document.querySelectorAll('#view [data-lang-btn="detail"]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const slug = (location.hash.match(/^#\/kitap\/([\w-]+)/) || [])[1];
      if (slug) openLangSheet({ mode: 'detail', slug }, btn);
    }));
  // Chapter satırları (detay)
  document.querySelectorAll('#view [data-chapter]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const slug = (location.hash.match(/^#\/kitap\/([\w-]+)/) || [])[1];
      const b = bookBySlug(slug); if (!b) return;
      const idx = parseInt(btn.dataset.chapter, 10);
      const lang = playerLangOf(b);
      if (player.book && player.book.slug === slug && player.chapterIdx === idx) { player.toggle(); }
      else {
        player.load(b, lang, idx, 0);
        player.play();
      }
      openSheet();
      renderView();
    }));
}

function openSheet() { $('#player-sheet').classList.remove('hidden'); document.body.style.overflow = 'hidden'; }
function closeSheet() { $('#player-sheet').classList.add('hidden'); document.body.style.overflow = ''; }

function bindChrome() {
  $('#mini-play').addEventListener('click', (e) => { e.stopPropagation(); player.toggle(); });
  $('#mini-next').addEventListener('click', (e) => { e.stopPropagation(); player.nextChapter(); });
  $('#mini-info').addEventListener('click', openSheet);
  $('#sheet-close').addEventListener('click', closeSheet);
  $('#ctl-play').addEventListener('click', () => player.toggle());
  $('#ctl-prev').addEventListener('click', () => player.prevChapter());
  $('#ctl-next').addEventListener('click', () => player.nextChapter());
  // İlerleme çubuğu: MP3'te dokunulan konuma atlar (gerçek seek);
  // cihaz sesinde bölüm başına döner (seek yok — dürüst gösterge).
  $('#sheet-progress').addEventListener('click', (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    player.seekByFraction((e.clientX - r.left) / r.width);
  });
  window.addEventListener('hashchange', () => { renderView(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeLangSheet(); closeVoiceSheet(); closeSheet(); } });
  $('#lang-overlay').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeLangSheet(); });
  $('#voice-overlay').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeVoiceSheet(); });
}

/* ---------- Başlat ---------- */
fetch('data/books.json')
  .then((r) => { if (!r.ok) throw new Error('books.json ' + r.status); return r.json(); })
  .then((data) => {
    BOOKS = data;
    renderView();
    renderPlayer();
    bindChrome();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  })
  .catch(() => {
    $('#view').innerHTML = `<p class="empty">${esc(STR.loadError)}</p>`;
  });
