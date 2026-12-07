// 캔버스로 그려 만드는 텍스처: 한지 섬유, 먹 글씨, 인주 도장, 거리장(SDF)
import * as THREE from 'three';
import { mulberry32, clamp } from './util.js';

export const SERIF = '"Noto Serif KR", "AppleMyungjo", "Nanum Myeongjo", "Batang", serif';
export const SANS = '"Pretendard Variable", Pretendard, -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';

/** 캔버스에 쓸 글자를 미리 받아 둔다(구글 폰트는 글자 묶음별로 나뉘어 있다). */
export async function ensureFonts(text, timeout = 3500) {
  if (!document.fonts || !document.fonts.load) return false;
  const jobs = [300, 400, 600, 900].map((w) => document.fonts.load(`${w} 48px "Noto Serif KR"`, text));
  jobs.push(document.fonts.load('600 24px "Pretendard Variable"', text));
  // 하나를 받지 못해도 나머지는 끝까지 기다린다(받지 못한 글꼴은 다시 기다려도 오지 않는다). 제때 끝나지 않았을 때만 false 를 돌려준다
  let done = false;
  await Promise.race([
    Promise.all(jobs.map((j) => j.catch(() => null))).then(() => { done = true; }),
    new Promise((r) => setTimeout(r, timeout)),
  ]);
  return done;
}

function mkCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff';
  ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  return ctx;
}

/**
 * 한 장의 '그림'. 먹(ink)·인주(red)·나타나는 순서(time) 세 겹을 따로 그린 뒤
 * RGBA 텍스처 하나로 합친다. R=먹, G=인주, B=순서(0..1), A=여분.
 */
export class Art {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.ink = mkCanvas(w, h);
    this.red = mkCanvas(w, h);
    this.time = mkCanvas(w, h);
    this.aux = null;
  }
  auxLayer() { if (!this.aux) this.aux = mkCanvas(this.w, this.h); return this.aux; }
  /** 모든 겹을 지운다(말을 바꿔 다시 그릴 때) */
  clear() {
    for (const c of [this.ink, this.red, this.time, this.aux]) {
      if (!c) continue;
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      c.fillStyle = '#000'; c.fillRect(0, 0, this.w, this.h);
      c.restore();
      c.fillStyle = '#fff'; c.strokeStyle = '#fff';
    }
  }
  /** 겹들을 RGBA 한 장으로 합친다(위아래를 뒤집어 텍스처 방향에 맞춘다) */
  pixels(out = new Uint8Array(this.w * this.h * 4)) {
    const { w, h } = this;
    const a = this.ink.getImageData(0, 0, w, h).data;
    const b = this.red.getImageData(0, 0, w, h).data;
    const c = this.time.getImageData(0, 0, w, h).data;
    const d = this.aux ? this.aux.getImageData(0, 0, w, h).data : null;
    for (let y = 0; y < h; y++) {
      const src = (h - 1 - y) * w * 4, dst = y * w * 4;
      for (let x = 0; x < w; x++) {
        const s = src + x * 4, o = dst + x * 4;
        out[o] = a[s]; out[o + 1] = b[s]; out[o + 2] = c[s]; out[o + 3] = d ? d[s] : 255;
      }
    }
    return out;
  }
  toTexture(renderer, { mips = true } = {}) {
    const { w, h } = this;
    const tex = new THREE.DataTexture(this.pixels(), w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.colorSpace = THREE.NoColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    tex.generateMipmaps = mips;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    if (renderer) tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    tex.needsUpdate = true;
    return tex;
  }
  /** 이미 만든 텍스처에 다시 그린 그림을 올린다 */
  refill(tex) { this.pixels(tex.image.data); tex.needsUpdate = true; return tex; }
}

/** 가로쓰기. 자간을 직접 준다. 반환: 그린 폭 */
export function textH(ctx, str, x, y, { size = 64, weight = 600, family = SERIF, spacing = 0, align = 'center', alpha = 1 } = {}) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.globalAlpha = alpha;
  const chars = [...str];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((s, v) => s + v, 0) + spacing * size * (chars.length - 1);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cx, y);
    cx += widths[i] + spacing * size;
  }
  ctx.restore();
  return total;
}
export function measureH(ctx, str, { size = 64, weight = 600, family = SERIF, spacing = 0 } = {}) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${family}`;
  const chars = [...str];
  const total = chars.reduce((s, ch) => s + ctx.measureText(ch).width, 0) + spacing * size * (chars.length - 1);
  ctx.restore();
  return total;
}

/** 가로 한 줄을 통째로 쓴다(글자 사이는 글꼴의 커닝을 따른다. 라틴 글자 제목에 쓴다). x 는 줄의 왼쪽 끝, y 는 줄의 가운데. 반환: 그린 폭 */
export function textLine(ctx, str, x, y, { size = 64, weight = 600, family = SERIF } = {}) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.fillText(str, x, y);
  const w = ctx.measureText(str).width;
  ctx.restore();
  return w;
}

/**
 * 세로쓰기. 한 글자를 한 칸에 놓는다. 빈칸은 반 칸.
 * 반환: 각 글자의 {ch, x, y}
 */
export function textV(ctx, str, x, y0, { size = 64, weight = 600, family = SERIF, pitch = 1.16, space = 0.5, alpha = 1 } = {}) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  ctx.globalAlpha = alpha;
  const cells = [];
  let y = y0 + size * pitch * 0.5;
  for (const ch of [...str]) {
    if (ch === ' ') { y += size * pitch * space; continue; }
    ctx.fillText(ch, x, y);
    cells.push({ ch, x, y });
    y += size * pitch;
  }
  ctx.restore();
  return cells;
}
export function lengthV(str, { size = 64, pitch = 1.16, space = 0.5 } = {}) {
  let n = 0;
  for (const ch of [...str]) n += ch === ' ' ? space : 1;
  return n * size * pitch;
}

/** 여러 줄 가로쓰기(낱말 단위로 끊는다) */
export function wrapH(ctx, str, maxW, opt) {
  const words = str.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (measureH(ctx, t, opt) > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

/* ───────────── 한지 섬유 ───────────── */
/**
 * 이어 붙여도 티 나지 않는 한지 결.
 * R=섬유 높이, G=얼룩(큰 구름), B/A=높이의 기울기(x,y) — 빛을 비스듬히 받을 때 쓴다.
 */
export function makeFiberTexture(renderer, size = 1024, seed = 7) {
  const rnd = mulberry32(seed);
  const fib = mkCanvas(size, size);
  const mot = mkCanvas(size, size);
  const wrapDraw = (ctx, fn, x, y, r) => {
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
      const X = x + ox * size, Y = y + oy * size;
      if (X < -r || X > size + r || Y < -r || Y > size + r) continue;
      fn(X, Y);
    }
  };
  // 얼룩: 크고 흐린 점을 겹친다
  mot.fillStyle = '#808080'; mot.fillRect(0, 0, size, size);
  for (let i = 0; i < 520; i++) {
    const x = rnd() * size, y = rnd() * size, r = 30 + rnd() * 170, up = rnd() > 0.5;
    wrapDraw(mot, (X, Y) => {
      const g = mot.createRadialGradient(X, Y, 0, X, Y, r);
      const a = 0.05 + rnd() * 0.07;
      g.addColorStop(0, up ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`);
      g.addColorStop(1, up ? 'rgba(255,255,255,0)' : 'rgba(0,0,0,0)');
      mot.fillStyle = g; mot.fillRect(X - r, Y - r, r * 2, r * 2);
    }, x, y, r);
  }
  // 섬유: 가늘고 긴 닥 섬유
  fib.fillStyle = '#000'; fib.fillRect(0, 0, size, size);
  fib.lineCap = 'round';
  const fiber = (len, width, alpha) => {
    const x = rnd() * size, y = rnd() * size, a = rnd() * Math.PI * 2;
    const bend = (rnd() - 0.5) * len * 0.7;
    const dx = Math.cos(a) * len, dy = Math.sin(a) * len;
    const mx = dx / 2 - Math.sin(a) * bend, my = dy / 2 + Math.cos(a) * bend;
    wrapDraw(fib, (X, Y) => {
      fib.beginPath(); fib.moveTo(X, Y); fib.quadraticCurveTo(X + mx, Y + my, X + dx, Y + dy);
      fib.lineWidth = width; fib.strokeStyle = `rgba(255,255,255,${alpha})`; fib.stroke();
    }, x, y, len);
  };
  for (let i = 0; i < 5200; i++) fiber(18 + rnd() * 70, 0.6 + rnd() * 0.7, 0.07 + rnd() * 0.16);
  for (let i = 0; i < 1500; i++) fiber(60 + rnd() * 190, 0.7 + rnd() * 1.0, 0.12 + rnd() * 0.3);
  for (let i = 0; i < 130; i++) fiber(160 + rnd() * 330, 1.2 + rnd() * 1.5, 0.35 + rnd() * 0.45);
  // 티끌
  for (let i = 0; i < 900; i++) {
    const x = rnd() * size, y = rnd() * size, r = 0.4 + rnd() * 1.3;
    fib.beginPath(); fib.arc(x, y, r, 0, 6.283); fib.fillStyle = `rgba(255,255,255,${0.1 + rnd() * 0.3})`; fib.fill();
  }
  const F = fib.getImageData(0, 0, size, size).data;
  const M = mot.getImageData(0, 0, size, size).data;
  const out = new Uint8Array(size * size * 4);
  const H = (x, y) => F[(((y + size) % size) * size + ((x + size) % size)) * 4];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = (y * size + x) * 4;
    const h = H(x, y);
    const dx = (H(x + 1, y) - H(x - 1, y)) * 0.5, dy = (H(x, y + 1) - H(x, y - 1)) * 0.5;
    out[o] = h;
    out[o + 1] = M[o];
    out[o + 2] = clamp(128 + dx * 1.6, 0, 255);
    out[o + 3] = clamp(128 + dy * 1.6, 0, 255);
  }
  const tex = new THREE.DataTexture(out, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.needsUpdate = true;
  return tex;
}

/* ───────────── 거리장 ───────────── */
const INF = 1e20;
function edt1d(f, d, v, z, n) {
  v[0] = 0; z[0] = -INF; z[1] = INF;
  let k = 0;
  for (let q = 1; q < n; q++) {
    let s;
    do {
      const r = v[k];
      s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2;
    } while (s <= z[k] && --k > -1);
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k];
    d[q] = (q - r) * (q - r) + f[r];
  }
}
function edt(grid, w, h) {
  const n = Math.max(w, h);
  const f = new Float64Array(n), d = new Float64Array(n), z = new Float64Array(n + 1), v = new Int32Array(n);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
    edt1d(f, d, v, z, h);
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = grid[y * w + x];
    edt1d(f, d, v, z, w);
    for (let x = 0; x < w; x++) grid[y * w + x] = Math.sqrt(d[x]);
  }
}
/**
 * 흑백 캔버스(흰색=안쪽) → 부호 있는 거리장 텍스처(R16F).
 * 값 = 0.5 + 거리/(2*spread), 안쪽이 0.5보다 크다.
 */
export function sdfTexture(ctx, spread = 48) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  const img = ctx.getImageData(0, 0, w, h).data;
  const outer = new Float64Array(w * h), inner = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = img[i * 4] / 255;
    outer[i] = a >= 1 ? 0 : a <= 0 ? INF : Math.pow(Math.max(0, 0.5 - a), 2);
    inner[i] = a >= 1 ? INF : a <= 0 ? 0 : Math.pow(Math.max(0, a - 0.5), 2);
  }
  edt(outer, w, h); edt(inner, w, h);
  const data = new Uint16Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (h - 1 - y) * w + x;
    const d = inner[s] - outer[s];
    data[y * w + x] = THREE.DataUtils.toHalfFloat(clamp(0.5 + d / (2 * spread), 0, 1));
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.HalfFloatType);
  tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/* ───────────── 인주 도장 ───────────── */
/**
 * 네모 도장 자국을 red 겹에 그린다. 음각(바탕이 붉고 글자가 비어 있음)이 기본.
 */
export function stampOn(art, text, cx, cy, w, h, { size, weight = 900, relief = false, seed = 3, border = 0.07, spacing = 0.04, rough = 1 } = {}) {
  const ctx = art.red;
  const rnd = mulberry32(seed);
  const tmp = mkCanvas(Math.ceil(w), Math.ceil(h));
  const tw = tmp.canvas.width, th = tmp.canvas.height;
  const r = Math.min(tw, th) * 0.06;
  const rr = (c, x, y, ww, hh, rad) => { c.beginPath(); c.roundRect(x, y, ww, hh, rad); };
  size = size || th * 0.56;
  if (relief) {
    // 양각: 테두리와 글자가 붉다
    const b = Math.min(tw, th) * border;
    tmp.fillStyle = '#fff'; rr(tmp, 0, 0, tw, th, r); tmp.fill();
    tmp.fillStyle = '#000'; rr(tmp, b, b, tw - b * 2, th - b * 2, r * 0.5); tmp.fill();
    tmp.fillStyle = '#fff';
    textH(tmp, text, tw / 2, th / 2 + size * 0.03, { size, weight, spacing });
  } else {
    tmp.fillStyle = '#fff'; rr(tmp, 0, 0, tw, th, r); tmp.fill();
    tmp.fillStyle = '#000';
    textH(tmp, text, tw / 2, th / 2 + size * 0.03, { size, weight, spacing });
  }
  // 인주가 덜 묻은 자리, 가장자리 닳음
  const img = tmp.getImageData(0, 0, tw, th);
  const D = img.data;
  const n2 = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const hsh = (a, b) => { let t = Math.imul(a * 374761393 + b * 668265263 + seed * 1442695041, 1274126177); t ^= t >>> 13; t = Math.imul(t, 1274126177); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return (hsh(xi, yi) * (1 - u) + hsh(xi + 1, yi) * u) * (1 - v) + (hsh(xi, yi + 1) * (1 - u) + hsh(xi + 1, yi + 1) * u) * v;
  };
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
    const o = (y * tw + x) * 4;
    if (!D[o]) continue;
    const big = n2(x / (tw * 0.16), y / (tw * 0.16));
    const mid = n2(x / 9, y / 9);
    const fine = n2(x / 2.2, y / 2.2);
    let k = 0.86 + 0.14 * big;
    k *= 1 - rough * 0.5 * Math.max(0, mid * 0.6 + fine * 0.7 - 0.86) * 4;
    const ex = Math.min(x, tw - 1 - x) / tw, ey = Math.min(y, th - 1 - y) / th;
    const edge = Math.min(ex * (tw / th), ey) * 30;
    if (edge < 1) k *= 0.55 + 0.45 * edge + (fine - 0.5) * 0.5 * rough;
    D[o] = D[o + 1] = D[o + 2] = clamp(D[o] * k, 0, 255);
  }
  // 몇 군데 찍히다 만 얼룩
  tmp.putImageData(img, 0, 0);
  tmp.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 26 * rough; i++) {
    const x = rnd() * tw, y = rnd() * th, rad = 1 + rnd() * rnd() * tw * 0.018;
    tmp.beginPath(); tmp.arc(x, y, rad, 0, 6.283); tmp.fillStyle = `rgba(0,0,0,${0.3 + rnd() * 0.6})`; tmp.fill();
  }
  tmp.globalCompositeOperation = 'source-over';
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(tmp.canvas, cx - w / 2, cy - h / 2, w, h);
  ctx.restore();
}

/** 원고지 칸(얇은 붉은 줄)을 red 겹에 그린다 */
export function gridOn(art, x0, y0, cols, rows, cell, { gap = 0, line = 2, alpha = 0.8, outer = true } = {}) {
  const ctx = art.red;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineWidth = line; ctx.strokeStyle = '#fff';
  for (let c = 0; c < cols; c++) {
    const x = x0 + c * (cell + gap);
    for (let r = 0; r < rows; r++) ctx.strokeRect(x + line / 2, y0 + r * cell + line / 2, cell - line, cell - line);
  }
  if (outer) {
    ctx.lineWidth = line * 1.6;
    ctx.strokeRect(x0 - line * 2, y0 - line * 2, cols * (cell + gap) - gap + line * 4, rows * cell + line * 4);
  }
  ctx.restore();
}

/** 글줄처럼 보이는 먹 줄(읽을 수 없는 본문). 초안처럼 내용이 중요하지 않은 종이에 쓴다. */
export function scribble(ctx, x, y, w, lines, lh, seed = 1, { alpha = 0.8, thick = 0.24 } = {}) {
  const rnd = mulberry32(seed);
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < lines; i++) {
    let cx = x; const yy = y + i * lh;
    const end = x + w * (i === lines - 1 ? 0.35 + rnd() * 0.35 : 0.82 + rnd() * 0.18);
    while (cx < end) {
      const seg = lh * (0.5 + rnd() * 1.9);
      const x2 = Math.min(end, cx + seg);
      ctx.beginPath(); ctx.moveTo(cx, yy + (rnd() - 0.5) * lh * 0.08); ctx.lineTo(x2, yy + (rnd() - 0.5) * lh * 0.08);
      ctx.lineWidth = lh * thick * (0.75 + rnd() * 0.5);
      ctx.strokeStyle = `rgba(255,255,255,${alpha * (0.55 + rnd() * 0.45)})`;
      ctx.stroke();
      cx = x2 + lh * (0.28 + rnd() * 0.3);
    }
  }
  ctx.restore();
}

/** 쪽지에 얹는 손글씨 결(읽을 수 없는 줄글) 16가지를 한 장에 모은다 */
export function makeScribbleAtlas(renderer, seed = 91) {
  const CW = 256, CH = 368, N = 4;
  const ctx = mkCanvas(CW * N, CH * N);
  const rnd = mulberry32(seed);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (let cy = 0; cy < N; cy++) for (let cx = 0; cx < N; cx++) {
    const ox = cx * CW, oy = cy * CH;
    const mx = 34, top = 50, lh = 23 + rnd() * 5;
    const lines = 7 + Math.floor(rnd() * 5);
    for (let l = 0; l < lines; l++) {
      const y = oy + top + l * lh;
      if (y > oy + CH - 46) break;
      let x = ox + mx;
      const end = ox + CW - mx - (l === lines - 1 ? 40 + rnd() * 90 : rnd() * 30);
      while (x < end - 10) {
        const wlen = 10 + rnd() * 34;
        const x1 = Math.min(end, x + wlen);
        ctx.beginPath(); ctx.moveTo(x, y + (rnd() - 0.5) * 4);
        let xx = x;
        while (xx < x1) { xx += 1.8 + rnd() * 2.6; ctx.lineTo(Math.min(xx, x1), y + (rnd() - 0.5) * lh * 0.52); }
        ctx.lineWidth = 1.5 + rnd() * 0.9;
        ctx.strokeStyle = `rgba(255,255,255,${0.62 + rnd() * 0.38})`;
        ctx.stroke();
        x = x1 + 5 + rnd() * 7;
      }
    }
  }
  const img = ctx.getImageData(0, 0, CW * N, CH * N).data;
  const w = CW * N, h = CH * N, out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = img[((h - 1 - y) * w + x) * 4];
  const tex = new THREE.DataTexture(out, w, h, THREE.RedFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}
