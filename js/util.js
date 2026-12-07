// 작은 수학 도구 모음

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, x) => (b === a ? (x >= b ? 1 : 0) : (x - a) / (b - a));
/** a..b 구간을 0..1 로, 구간 밖은 잘라 낸다 */
export const range = (x, a, b) => sat(invLerp(a, b, x));
export const smooth = (t) => t * t * (3 - 2 * t);
export const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);
export const sstep = (a, b, x) => smooth(range(x, a, b));
export const ssteper = (a, b, x) => smoother(range(x, a, b));
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInCubic = (t) => t * t * t;
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutQuint = (t) => 1 - Math.pow(1 - t, 5);
export const easeOutBack = (t, s = 1.4) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
export const easeInQuart = (t) => t * t * t * t;
export const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
/** 0→1→0 종 모양 */
export const bell = (x, a, b, c, d) => Math.min(range(x, a, b), 1 - range(x, c, d));
export const damp = (cur, target, lambda, dt) => lerp(cur, target, 1 - Math.exp(-lambda * dt));

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** sRGB hex → 선형 RGB 배열 */
export function lin(hex) {
  const r = ((hex >> 16) & 255) / 255, g = ((hex >> 8) & 255) / 255, b = (hex & 255) / 255;
  const f = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return [f(r), f(g), f(b)];
}
export function mulA(a, s) { return a.map((v) => v * s); }
export function lerpA(a, b, t, out = []) {
  for (let i = 0; i < a.length; i++) out[i] = a[i] + (b[i] - a[i]) * t;
  return out;
}

/**
 * 단조 3차 보간(Fritsch–Carlson). 키 사이에서 넘치지 않아 카메라가 튀지 않는다.
 * xs 는 오름차순, ys 는 같은 길이의 스칼라 배열.
 */
export class Curve {
  constructor(xs, ys) {
    const n = xs.length;
    this.xs = xs; this.ys = ys;
    const d = new Array(n - 1), m = new Array(n);
    for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / Math.max(1e-6, xs[i + 1] - xs[i]);
    m[0] = d[0] ?? 0; m[n - 1] = d[n - 2] ?? 0;
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (Math.abs(d[i]) < 1e-9) { m[i] = 0; m[i + 1] = 0; continue; }
      const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
      if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
    }
    this.m = m;
  }
  at(x) {
    const { xs, ys, m } = this, n = xs.length;
    if (n === 1 || x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= x) lo = mid; else hi = mid; }
    const h = xs[hi] - xs[lo], t = (x - xs[lo]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[lo] + (t3 - 2 * t2 + t) * h * m[lo] + (-2 * t3 + 3 * t2) * ys[hi] + (t3 - t2) * h * m[hi];
  }
}

/** 여러 채널을 한꺼번에 다루는 키프레임 트랙 */
export class Track {
  /** keys: [{t, v:[...]}] */
  constructor(keys) {
    keys = keys.slice().sort((a, b) => a.t - b.t);
    const xs = keys.map((k) => k.t), dim = keys[0].v.length;
    this.dim = dim;
    this.curves = [];
    for (let c = 0; c < dim; c++) this.curves.push(new Curve(xs, keys.map((k) => k.v[c])));
  }
  at(t, out = []) { for (let c = 0; c < this.dim; c++) out[c] = this.curves[c].at(t); return out; }
}

/** 선형 키프레임(환경 값처럼 넘쳐도 되는 것) */
export function sampleLinear(keys, t, out = []) {
  if (t <= keys[0].t) return copyA(keys[0].v, out);
  const last = keys[keys.length - 1];
  if (t >= last.t) return copyA(last.v, out);
  let i = 0;
  while (keys[i + 1].t < t) i++;
  const a = keys[i], b = keys[i + 1];
  return lerpA(a.v, b.v, smooth((t - a.t) / (b.t - a.t)), out);
}
function copyA(a, out) { for (let i = 0; i < a.length; i++) out[i] = a[i]; return out; }
