// Basit PNG ikon üretici (bağımlılık yok, Node zlib ile).
// Spotify havası: koyu #121212 zemin + yeşil #1DB954 yuvarlak kare + siyah "H".
// 512 / 192 / 180 (Apple touch) üretir.
const fs = require('fs');
const zlib = require('zlib');

function crc32(buf) {
  let table = crc32.table;
  if (!table) {
    table = crc32.table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function makePNG(size, out) {
  // zemin: #121212 (18,18,18); kare: #1DB954 (29,185,84); H: #000000
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const m = Math.round(size * 0.14);            // yeşil karenin dış boşluğu
  const r = Math.round(size * 0.22);            // kare köşe yarıçapı
  const sq = size - 2 * m;                      // kare kenarı
  const bar = Math.round(size * 0.14);          // H dikey çubuk kalınlığı
  const cross = Math.round(size * 0.14);        // H yatay çubuk kalınlığı
  const x0 = Math.round(size * 0.24), x1 = size - x0;
  const y0 = Math.round(size * 0.24), y1 = size - y0;
  const ym = Math.round(size / 2 - cross / 2);
  function inRoundedSquare(x, y) {
    if (x < m || x >= m + sq || y < m || y >= m + sq) return false;
    // Köşe daireleri: köşe merkezleri
    const cx = x < m + r ? m + r : (x >= m + sq - r ? m + sq - r : x);
    const cy = y < m + r ? m + r : (y >= m + sq - r ? m + sq - r : y);
    const dx = x - cx, dy = y - cy;
    return dx * dx + dy * dy <= r * r;
  }
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filtre: none
    for (let x = 0; x < size; x++) {
      const o = y * (size * 4 + 1) + 1 + x * 4;
      const inH = (x >= x0 && x < x0 + bar && y >= y0 && y < y1) ||
                  (x >= x1 - bar && x < x1 && y >= y0 && y < y1) ||
                  (y >= ym && y < ym + cross && x >= x0 && x < x1);
      let rgb;
      if (inH) rgb = [0, 0, 0];
      else if (inRoundedSquare(x, y)) rgb = [29, 185, 84];
      else rgb = [18, 18, 18];
      raw[o] = rgb[0]; raw[o + 1] = rgb[1]; raw[o + 2] = rgb[2]; raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(out, png);
  console.log('OK:', out, size + 'x' + size);
}
makePNG(512, __dirname + '/icons/icon-512.png');
makePNG(192, __dirname + '/icons/icon-192.png');
makePNG(180, __dirname + '/icons/apple-touch-icon.png');
