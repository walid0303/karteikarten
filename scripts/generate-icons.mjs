/**
 * Erzeugt die App-Icons (PNG) ohne externe Abhängigkeiten:
 * zwei gestapelte, abgerundete Karteikarten auf Petrol-Hintergrund.
 * Aufruf: npm run icons
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT = path.resolve('public/icons');
fs.mkdirSync(OUT, { recursive: true });

const BG_TOP = [20, 128, 118];
const BG_BOTTOM = [12, 92, 86];
const CARD_BACK = [167, 222, 214];
const CARD_FRONT = [255, 255, 255];
const LINE = [15, 118, 110];

// Signierter Abstand zu einem abgerundeten Rechteck (gedreht um angle)
function sdRoundRect(px, py, cx, cy, hw, hh, r, angle) {
  const c = Math.cos(-angle), s = Math.sin(-angle);
  const dx = px - cx, dy = py - cy;
  const x = Math.abs(dx * c - dy * s), y = Math.abs(dx * s + dy * c);
  const qx = x - (hw - r), qy = y - (hh - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
const cov = (d, aa) => Math.min(1, Math.max(0, 0.5 - d / aa));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function render(size, { rounded, padding }) {
  const px = Buffer.alloc(size * size * 4);
  const aa = 1;
  const S = size;
  const scale = 1 - padding * 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S, v = (y + 0.5) / S;
      let col = mix(BG_TOP, BG_BOTTOM, v);
      let alpha = 1;
      if (rounded) alpha = cov(sdRoundRect(x + 0.5, y + 0.5, S / 2, S / 2, S / 2, S / 2, S * 0.225, 0), aa);
      // Koordinaten im Motivbereich (für maskable Icons mit Rand)
      const mu = 0.5 + (u - 0.5) / scale, mv = 0.5 + (v - 0.5) / scale;
      const m = (d) => cov(d * S * scale, aa);
      const back = sdRoundRect(mu, mv, 0.56, 0.44, 0.27, 0.19, 0.05, -0.18);
      col = mix(col, CARD_BACK, m(back));
      const front = sdRoundRect(mu, mv, 0.47, 0.57, 0.29, 0.2, 0.05, 0.06);
      // weicher Schatten unter der vorderen Karte
      const shadow = sdRoundRect(mu, mv, 0.475, 0.59, 0.29, 0.2, 0.05, 0.06);
      col = mix(col, [0, 0, 0], 0.18 * Math.min(1, Math.max(0, 0.5 - shadow * 40)) * (1 - m(front)));
      col = mix(col, CARD_FRONT, m(front));
      // zwei Textzeilen auf der vorderen Karte
      const l1 = sdRoundRect(mu, mv, 0.47, 0.53, 0.17, 0.022, 0.022, 0.06);
      const l2 = sdRoundRect(mu, mv, 0.45, 0.62, 0.11, 0.022, 0.022, 0.06);
      col = mix(col, LINE, Math.max(m(l1), m(l2) * 0.55));
      const i = (y * S + x) * 4;
      px[i] = Math.round(col[0]); px[i + 1] = Math.round(col[1]); px[i + 2] = Math.round(col[2]);
      px[i + 3] = Math.round(alpha * 255);
    }
  }
  return encodePng(S, S, px);
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const icons = [
  ['icon-192.png', 192, { rounded: true, padding: 0 }],
  ['icon-512.png', 512, { rounded: true, padding: 0 }],
  ['icon-512-maskable.png', 512, { rounded: false, padding: 0.1 }],
  // iOS rundet selbst ab → vollflächig
  ['apple-touch-icon.png', 180, { rounded: false, padding: 0 }],
];
for (const [name, size, opts] of icons) {
  fs.writeFileSync(path.join(OUT, name), render(size, opts));
  console.log('✓', name);
}

fs.writeFileSync(
  path.join(OUT, 'favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#148076"/><stop offset="1" stop-color="#0c5c56"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(#g)"/><rect x="19" y="16" width="34" height="24" rx="3" fill="#a7ded6" transform="rotate(-10 36 28)"/><rect x="11" y="24" width="37" height="26" rx="3" fill="#fff" transform="rotate(3.5 30 37)"/><rect x="19" y="32" width="22" height="3" rx="1.5" fill="#0f766e" transform="rotate(3.5 30 37)"/><rect x="19" y="39" width="14" height="3" rx="1.5" fill="#0f766e" opacity=".55" transform="rotate(3.5 30 37)"/></svg>`,
);
console.log('✓ favicon.svg');
