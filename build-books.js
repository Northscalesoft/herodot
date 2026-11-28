// Herodot web — içerik derleme betiği.
// Kaynak: ~/workspace/herodot-prototip/icerik/*.json (tek doğruluk kaynağı).
// Çıktı: data/books.json — uygulamanın okuduğu tek dosya.
// Yeni kitap eklenince: JSON'u icerik/ klasörüne koy, `node build-books.js` çalıştır.
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'herodot-prototip', 'icerik');
const OUT = path.join(__dirname, 'data', 'books.json');

const files = fs.readdirSync(SRC).filter(f => f.endsWith('.json')).sort();
const books = files.map(f => {
  const d = JSON.parse(fs.readFileSync(path.join(SRC, f), 'utf8'));
  return {
    slug: d.slug,
    category: d.category,
    original_language: d.original_language,
    cover: 'covers/' + d.slug + '.jpg',
    titles: d.titles,
    descriptions: d.descriptions,
    chapters: d.chapters.map(c => ({ number: c.number, title: c.title, text: c.text })),
  };
});

fs.writeFileSync(OUT, JSON.stringify(books, null, 2), 'utf8');
const totalCh = books.reduce((n, b) => n + b.chapters.length, 0);
console.log(`OK: ${books.length} kitap, ${totalCh} chapter -> data/books.json`);
for (const b of books) {
  console.log(`  - ${b.slug} (${b.category}, ${b.chapters.length} ch, diller: ${Object.keys(b.titles).join(',')})`);
}
