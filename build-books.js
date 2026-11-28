// Herodot web — içerik derleme betiği.
// Kaynak: ~/workspace/herodot-prototip/icerik/*.json (tek doğruluk kaynağı).
// Çıktı: data/books.json — uygulamanın okuduğu tek dosya.
// Yeni kitap eklenince: JSON'u icerik/ klasörüne koy, `node build-books.js` çalıştır.
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'herodot-prototip', 'icerik');
const OUT = path.join(__dirname, 'data', 'books.json');

const files = fs.readdirSync(SRC).filter(f => f.endsWith('.json')).sort();
const AUDIO_DIR = path.join(__dirname, 'audio');
function audioFor(slug, lang, num) {
  const rel = `audio/${slug}/${lang}/chapter-${num}.mp3`;
  return fs.existsSync(path.join(AUDIO_DIR, slug, lang, `chapter-${num}.mp3`)) ? rel : null;
}
const books = files.map(f => {
  const d = JSON.parse(fs.readFileSync(path.join(SRC, f), 'utf8'));
  return {
    slug: d.slug,
    category: d.category,
    original_language: d.original_language,
    cover: 'covers/' + d.slug + '.jpg',
    titles: d.titles,
    descriptions: d.descriptions,
    chapters: d.chapters.map(c => {
      const ch = { number: c.number, title: c.title, text: c.text };
      const audio = {};
      for (const lang of Object.keys(c.text)) {
        const a = audioFor(d.slug, lang, c.number);
        if (a) audio[lang] = a;
      }
      if (Object.keys(audio).length) ch.audio = audio;
      return ch;
    }),
  };
});

fs.writeFileSync(OUT, JSON.stringify(books, null, 2), 'utf8');
const totalCh = books.reduce((n, b) => n + b.chapters.length, 0);
console.log(`OK: ${books.length} kitap, ${totalCh} chapter -> data/books.json`);
for (const b of books) {
  console.log(`  - ${b.slug} (${b.category}, ${b.chapters.length} ch, diller: ${Object.keys(b.titles).join(',')})`);
}
