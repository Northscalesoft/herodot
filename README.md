# Herodot — Web uygulaması (PWA prototip)

Çok dilli kısa sesli kitap uygulaması — önce web olarak. Native iOS kabuğu (`herodot-app` reposu) duruyor, ona dokunulmadı.

## Çalıştır (yerel önizleme)

```bash
cd ~/workspace/herodot-web
python3 -m http.server 8130
# → http://localhost:8130/
```

iPhone'da denemek için: aynı Wi-Fi'da telefonun Safari'sinden `http://<bilgisayar-IP>:8130/` aç → Paylaş → **Ana Ekrana Ekle**. Uygulama tam ekran açılır, çevrimdışı çalışır.

## Yapı

| Dosya | Ne |
|---|---|
| `index.html` | Tek sayfa kabuk (kitaplık / detay / oynatıcı) + PWA meta etiketleri |
| `app.js` | Yönlendirme, dil katmanları, oynatıcı (Web Speech API), ilerleme |
| `styles.css` | Sade sıcak tema, 390/768/1280 responsive |
| `manifest.webmanifest` | PWA bildirimi (isim, renk, ikonlar) |
| `sw.js` | Service worker — kabuk + içerik cache'lenir, çevrimdışı açılır |
| `data/books.json` | 10 kitap, 52 chapter (derlenmiş, elle düzenleme) |
| `build-books.js` | `../herodot-prototip/icerik/*.json` → `data/books.json` derler |
| `icons/` | Uygulama ikonları (192/512/180, `make-icons.js` ile üretilir) |

## Kurallar (SSOT'tan)

- **İki dil katmanı:** Arayüz dili Türkçe (v1) ≠ içerik/dinleme dili. Kitaplık çipleri dinleme dilini seçer; başlıklar o dildeki **gerçek** başlıkla gösterilir (çeviri uydurulmaz, kitap o dilde yoksa orijinal başlık + dil rozeti).
- **Oynatıcı dili:** Kitap detayında / oynatıcıda seçilir, **sadece o kitabı** etkiler; dil değişince aynı chapter'dan devam eder.
- **Format:** Chapter'lar 2-3 dk (kelime sayısından tahmin, ~150 kelime/dk), kitap 5-6 chapter, otomatik devam açık.
- **İlerleme:** `localStorage`'da kitap başına (chapter + karakter konumu); "Kaldığın yerden devam" satırı kitaplığa düşer.
- **Ses:** Web Speech API (`speechSynthesis`) — cihaz sesleri, sunucu yok. Cümle cümle zincirlenir (iOS uzun utterance takılmasına karşı). Hız: 0.75x / 1x / 1.25x / 1.5x. Cihazda o dilin sesi yoksa oynatma yerine **"ses yakında"** notu + metin okunabilir kalır.
- **Kapak:** Görsel yok — tür rengine göre sade kart + gerçek başlık (uydurma görsel konmadı).
- **Yok:** Üyelik, ödeme, hesap, Supabase bağlantısı. İçerik yerel JSON'dan okunur.

## İçerik durumu

10 kitap, hepsi TR + EN + ES (başlık, açıklama, chapter metni üç dilde). **Kurmancî içerik henüz yok** — o yüzden Kurmancî dil seçeneği arayüzde görünmez; ses-yok mantığı koda genel kural olarak yazıldı (bir dilin metni olup sesi yoksa "ses yakında" gösterilir).

Koleksiyon satırları içerikten türetildi: Çocuk Hikâyeleri (6), Masallar (2), 15 Dakikada Bitenler (10 — hepsi ≤15 dk), Tüm Kitaplar (10).

## Yeni kitap eklemek

1. JSON'u `~/workspace/herodot-prototip/icerik/` klasörüne koy (aynı şema: `slug, category, original_language, titles{tr,en,es}, descriptions{tr,en,es}, chapters[{number, title{...}, text{...}}]`).
2. `node build-books.js` çalıştır.
3. Sayfayı yenile (service worker yeni `books.json`'u alır).

## Bilinen eksikler / sınırlar

- Ses cihaz sesine bağlı: iPhone'da TR/EN/ES sesleri var; masaüstü Linux'ta ses yok → "ses yakında" notu gösterilir (bu beklenen davranış, hata değil).
- `speechSynthesis` sesi cihazdan cihaza değişir (ton/aksan farkı) — gerçek anlatıcı sesi değil, prototip sesi.
- Süreler tahminidir (kelime sayısından); gerçek ses süresi farklı olabilir.
- iOS'ta "Ana Ekrana Ekle" ile kurulum gerçek cihazda test edilmedi (bu VM'de iPhone yok).
- Arayüz dili sadece Türkçe (v1) — çok dilli arayüz için `STR` nesnesi merkezde, çeviri eklenebilir.
- Yayın yapılmadı (GitHub Pages yok) — onay ayrıca alınacak.
