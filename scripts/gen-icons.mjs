import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assetsDir = path.join(root, 'electron', 'assets');
const buildDir = path.join(root, 'build');
fs.mkdirSync(assetsDir, { recursive: true });
fs.mkdirSync(buildDir, { recursive: true });

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (d) => (d <= 0 ? 1 : 0);
const hex = (h) => {
  const s = h.replace('#', '');
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
};
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function roundedRectSdf(x, y, cx, cy, hw, hh, r) {
  const qx = Math.abs(x - cx) - (hw - r);
  const qy = Math.abs(y - cy) - (hh - r);
  return Math.sqrt(Math.max(qx, 0) ** 2 + Math.max(qy, 0) ** 2) + Math.min(Math.max(qx, qy), 0) - r;
}

function createCanvas(size) {
  return new Float64Array(size * size * 4);
}

function blendPixel(buf, size, x, y, color, alpha) {
  if (alpha <= 0 || x < 0 || y < 0 || x >= size || y >= size) return;
  const i = (y * size + x) * 4;
  const a = clamp(alpha, 0, 1);
  const dstA = buf[i + 3];
  const outA = a + dstA * (1 - a);
  if (outA <= 0) return;
  for (let c = 0; c < 3; c += 1) {
    buf[i + c] = (color[c] * a + buf[i + c] * dstA * (1 - a)) / outA;
  }
  buf[i + 3] = outA;
}

function downToRgba(buf, size) {
  const out = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i += 1) {
    out[i * 4] = Math.round(clamp(buf[i * 4], 0, 255));
    out[i * 4 + 1] = Math.round(clamp(buf[i * 4 + 1], 0, 255));
    out[i * 4 + 2] = Math.round(clamp(buf[i * 4 + 2], 0, 255));
    out[i * 4 + 3] = Math.round(clamp(buf[i * 4 + 3], 0, 255) * 255);
  }
  return out;
}

function render(size, drawAt) {
  const SS = 4;
  const big = size * SS;
  const buf = createCanvas(big);
  const topLeft = hex('#2a4437');
  const bottomRight = hex('#14211b');
  const tomato = hex('#e2553c');
  const paper = hex('#f6f1e7');
  const leaf = hex('#7da58d');

  for (let py = 0; py < big; py += 1) {
    for (let px = 0; px < big; px += 1) {
      const u = (px + 0.5) / big;
      const v = (py + 0.5) / big;
      drawAt({ u, v }, (color, alpha) => blendPixel(buf, big, px, py, color, alpha), { topLeft, bottomRight, tomato, paper, leaf });
    }
  }

  const small = Buffer.alloc(size * size * 4);
  const inv = 1 / (SS * SS);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy += 1) {
        for (let sx = 0; sx < SS; sx += 1) {
          const i = ((y * SS + sy) * big + (x * SS + sx)) * 4;
          const pa = buf[i + 3];
          r += buf[i] * pa;
          g += buf[i + 1] * pa;
          b += buf[i + 2] * pa;
          a += pa;
        }
      }
      const o = (y * size + x) * 4;
      if (a > 0) {
        small[o] = Math.round(clamp(r / a, 0, 255));
        small[o + 1] = Math.round(clamp(g / a, 0, 255));
        small[o + 2] = Math.round(clamp(b / a, 0, 255));
        small[o + 3] = Math.round(clamp(a * inv, 0, 1) * 255);
      }
    }
  }
  return small;
}

function drawAppIcon({ u, v }, put, { topLeft, bottomRight, tomato, paper, leaf }) {
  const bgD = roundedRectSdf(u, v, 0.5, 0.5, 0.48, 0.48, 0.225);
  if (bgD < 0.02) {
    const t = clamp((u + v) / 2, 0, 1);
    let bg = mix(topLeft, bottomRight, t);
    const glow = Math.max(0, 1 - Math.hypot(u - 0.8, v - 0.22) / 0.42);
    bg = mix(bg, hex('#6b3226'), t * glow * 0.38);
    put(bg, smooth(bgD) * 0.99);
    const border = Math.abs(bgD + 0.008) - 0.004;
    put(paper, smooth(border) * 0.12);
  }

  const dx = u - 0.5;
  const dy = v - 0.5;
  const dist = Math.hypot(dx, dy);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI + 450;
  const deg = angle % 360;
  const ringD = Math.abs(dist - 0.3) - 0.036;
  put(paper, smooth(ringD) * 0.16);
  if (deg <= 252) {
    put(tomato, smooth(ringD) * (deg > 249 ? 0.85 : 1));
  } else {
    put(paper, smooth(ringD) * 0.1);
  }

  const innerD = dist - 0.176;
  put(paper, smooth(innerD));
  const dotD = dist - 0.074;
  put(tomato, smooth(dotD));

  const lx0 = u - 0.7;
  const ly0 = v - 0.7;
  const th = (-38 * Math.PI) / 180;
  const lx = lx0 * Math.cos(th) + ly0 * Math.sin(th);
  const ly = -lx0 * Math.sin(th) + ly0 * Math.cos(th);
  const a = 0.088;
  const b = 0.045;
  const ellipse = (Math.hypot(lx / a, ly / b) - 1) * Math.min(a, b);
  put(leaf, smooth(ellipse));
  const veinD = Math.abs(ly) - 0.006;
  const veinMask = Math.max(Math.abs(lx) - a * 0.72, veinD);
  put(hex('#335b49'), smooth(veinMask) * 0.55);
}

function makeTrayDrawer(active) {
  return ({ u, v }, put) => {
    const color = active ? hex('#ff6b52') : hex('#5d9479');
    const leaf = active ? hex('#9cc7ad') : hex('#8eb39e');
    const dx = u - 0.5;
    const dy = v - 0.5;
    const dist = Math.hypot(dx, dy);
    const ringD = Math.abs(dist - 0.31) - (active ? 0.075 : 0.068);
    put(color, smooth(ringD));
    const dotD = dist - (active ? 0.095 : 0.085);
    put(color, smooth(dotD));
    const lx0 = u - 0.7;
    const ly0 = v - 0.72;
    const th = (-38 * Math.PI) / 180;
    const lx = lx0 * Math.cos(th) + ly0 * Math.sin(th);
    const ly = -lx0 * Math.sin(th) + ly0 * Math.cos(th);
    const a = 0.15;
    const b = 0.075;
    const ellipse = (Math.hypot(lx / a, ly / b) - 1) * Math.min(a, b);
    put(leaf, smooth(ellipse));
  };
}

function crcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
}
const CRC_TABLE = crcTable();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + images.length * 16;
  for (const img of images) {
    const entry = Buffer.alloc(16);
    entry[0] = img.size >= 256 ? 0 : img.size;
    entry[1] = img.size >= 256 ? 0 : img.size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(img.png.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += img.png.length;
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)]);
}

const icoSizes = [16, 24, 32, 48, 64, 128, 256];
const icoImages = icoSizes.map((size) => ({ size, png: encodePng(size, size, render(size, drawAppIcon)) }));
const icoBuf = encodeIco(icoImages);
fs.writeFileSync(path.join(buildDir, 'icon.ico'), icoBuf);
fs.writeFileSync(path.join(assetsDir, 'icon.ico'), icoBuf);
fs.writeFileSync(path.join(assetsDir, 'icon.png'), encodePng(256, 256, render(256, drawAppIcon)));
fs.writeFileSync(path.join(assetsDir, 'tray-idle.png'), encodePng(32, 32, render(32, makeTrayDrawer(false))));
fs.writeFileSync(path.join(assetsDir, 'tray-active.png'), encodePng(32, 32, render(32, makeTrayDrawer(true))));

console.log('Icons generated:', fs.readdirSync(assetsDir).join(', '));
