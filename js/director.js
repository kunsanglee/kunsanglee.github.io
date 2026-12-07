// 시간(장면 번호 + 장면 안 진행)과 글의 등장·퇴장.
// 대목마다 멈춘다. 넘기면 다음 대목으로 저절로 옮겨 가고, 머무는 동안에는 그 대목의 그림이 천천히 흘러간다.
import { range, smooth, sat, lerp, easeOutCubic } from './util.js';

const fmt = new Intl.NumberFormat('ko-KR');
/** 좁은 화면에서 그림이 놓이는 자리의 윗선(머리 줄 아래, px)과 세로 구도를 잡은 화면 높이 */
export const ROOM_TOP = 54, ROOM_REF = 844;
/** 머무는 동안 그림이 흘러가는 빠르기: 장면 길이 1(화면 높이 하나)에 몇 초 */
const DRIFT_SEC = 5.5;
/** 가려지는 글 안에 자판 초점이 남아 있으면 푼다(보이지 않는 단추나 링크가 키를 받지 않게) */
const dropFocus = (box) => { const a = document.activeElement; if (a && a !== document.body && box.contains(a)) a.blur(); };

export class Director {
  constructor(root) {
    this.root = root;
    this.scenes = [...root.querySelectorAll('.scene')].map((el, i) => {
      const stage = el.querySelector('.stage');
      const beats = [...el.querySelectorAll('[data-at]')].map((b) => {
        const v = b.dataset.at.trim().split(/\s+/).map(Number);
        return {
          el: b, a: v[0], b: v[1], c: v.length > 2 ? v[2] : 9, d: v.length > 3 ? v[3] : 9,
          kids: b.classList.contains('beat') ? [...b.children] : [], o: -1, cs: [],
          anchor: b.dataset.anchor || null,
        };
      });
      const tags = [...el.querySelectorAll('[data-anchor]')].map((t) => ({ el: t, name: t.dataset.anchor, x: NaN, y: NaN }));
      const counts = [...el.querySelectorAll('[data-count]')].map((c) => {
        const at = (c.dataset.countAt || '0 1').split(/\s+/).map(Number);
        return { el: c, to: Number(c.dataset.count), a: at[0], b: at[1], last: -1 };
      });
      return { el, i, id: el.id, len: parseFloat(el.dataset.len || '3'), chapter: el.dataset.chapter || '', stage, beats, tags, counts, on: false };
    });
    this.index = Object.fromEntries(this.scenes.map((s) => [s.id, s.i]));
    this.N = this.scenes.length;
    this.stops = this.buildStops();
    this.si = 0;              // 지금 머무는(또는 가고 있는) 대목
    this.move = null;         // 대목 사이를 옮겨 가는 중
    this.drift = null;        // 대목 안에서 천천히 흘러가는 중
    this.cut = null;          // 먼 장면으로 건너뛰는 중
    this.T = 0; this.v = 0; this.vel = 0;
    this.vh = window.innerHeight;
    this.colorKey = '';
    this.onChapter = null;
    this.onDip = null;        // 건너뛸 때 화면을 잠깐 가린다
  }

  /**
   * 멈추는 자리. 글 대목 하나에 하나씩이고, 글이 다 나온 때(T0)부터 사라지기 직전(T1)까지가 그 대목이다.
   * data-rest="처음 끝 [초]" 로 고쳐 잡을 수 있고, "|" 로 나누면 한 대목 안에서 두 번 멈춘다.
   */
  buildStops() {
    const stops = [];
    for (const s of this.scenes) for (const b of s.beats) {
      const cl = b.el.classList;
      if (!cl.contains('beat') || cl.contains('hint') || b.el.hasAttribute('data-nostop')) continue;
      const c = Math.min(b.c, 1);
      const rests = (b.el.dataset.rest || '').split('|').map((x) => x.trim().split(/\s+/).map(Number)).filter((v) => v.length >= 2 && v.every(Number.isFinite));
      if (!rests.length) rests.push([b.b, Math.max(b.b, c - Math.min(0.006, (c - b.b) * 0.1))]);
      rests.forEach((r, k) => {
        const T0 = s.i + r[0], T1 = s.i + Math.max(r[0], r[1]);
        const sec = r[2] ?? Math.min(8, Math.max(1.5, (T1 - T0) * s.len * DRIFT_SEC));
        stops.push({ scene: s.i, el: b.el, k, T0, T1, sec, skip: null });
      });
    }
    return stops.sort((a, b) => a.T0 - b.T0);
  }
  /** 두 시간 사이에 놓인 이야기의 길이(화면 높이 몇 개만큼인지). 옮겨 가는 데 걸리는 시간을 여기서 잡는다 */
  span(a, b) {
    if (a > b) [a, b] = [b, a];
    let n = 0;
    for (let i = Math.max(0, Math.floor(a)); i <= Math.min(this.N - 1, Math.floor(b)); i++) n += this.scenes[i].len * Math.max(0, Math.min(b, i + 1) - Math.max(a, i));
    return n;
  }
  /** 시간 T 가 속한 대목 */
  stopAt(T) { let j = 0; this.stops.forEach((s, i) => { if (s.T0 <= T + 1e-4) j = i; }); return j; }
  firstStopOf(i) { return Math.max(0, this.stops.findIndex((s) => s.scene === i)); }
  /** 옮겨 가는 동안에는 넘기는 입력을 받지 않는다 */
  get busy() { return !!(this.move || this.cut); }

  buildNav(nav) {
    this.nav = nav;
    nav.innerHTML = '';
    this.navLinks = this.scenes.map((s) => {
      const a = document.createElement('a');
      a.href = '#' + s.id;
      const sp = document.createElement('span'); a.appendChild(sp);
      a.addEventListener('click', (e) => { e.preventDefault(); this.jump(this.firstStopOf(s.i)); if (e.detail) a.blur(); });
      nav.appendChild(a);
      return a;
    });
    this.relabel();
    nav.hidden = false;
  }
  /** 말을 바꾼 뒤: 장 이름을 다시 읽고, 글 높이와 이름표 너비를 다시 잰다 */
  relabel() {
    this.scenes.forEach((s, k) => {
      s.chapter = s.el.dataset.chapter || '';
      const a = this.navLinks && this.navLinks[k];
      if (a) { a.setAttribute('aria-label', s.chapter); a.firstChild.textContent = s.chapter; }
      for (const t of s.tags) { t.x = NaN; t.y = NaN; }
    });
    this.roomSig = null;
    if (this.sh != null) this.measureBeats();
  }

  measure() {
    this.vh = Math.max(window.innerHeight, document.documentElement.clientHeight);
    this.vw = document.documentElement.clientWidth;
    this.measureBeats();
  }

  /**
   * 좁은 화면에서는 글이 아래에 놓인다. 글이 높이 올라오는 대목에서 그림이 물러날 수 있게,
   * 대목마다 글 윗선에서 화면 바닥까지의 높이(need)를 재 둔다. 가운데 놓이는 글은 그림과 맞물려 있어 0 으로 둔다.
   * 글이 화면 높이의 6할을 넘는 대목(작은 전화기에서 긴 영어 글)은 그 대목의 글자만 조금 줄여(--fs, 0.88 까지) 그림 자리를 남긴다.
   */
  measureBeats() {
    const sh = this.scenes[0].stage.offsetHeight;
    const narrow = (this.mqNarrow || (this.mqNarrow = matchMedia('(max-width: 860px), (max-aspect-ratio: 4/5)'))).matches;
    // 한국어가 아닌 말은 글 높이가 구도를 잡을 때(한국어, 390×844)와 다르다. 그때의 높이(data-n0)를 기준으로 삼아 차이만큼 그림을 물린다
    const other = document.documentElement.lang !== 'ko';
    const list = [];
    if (narrow) for (const s of this.scenes) for (const b of s.beats) {
      const cl = b.el.classList;
      if (!cl.contains('beat') || cl.contains('hint') || cl.contains('tl')) continue;
      list.push({ s, b, flat: cl.contains('cc') });
    }
    const read = () => { for (const it of list) it.need = it.flat ? 0 : Math.max(0, sh - it.b.el.offsetTop); };
    const sign = () => { let g = sh + '|' + this.vw + '|' + other; for (const it of list) g += '|' + it.need; return g; };
    read();
    if (sign() === this.roomSig) return;
    // 무언가 바뀌었다(화면 크기, 말, 늦게 온 글꼴): 글자 크기 맞춤을 처음부터 다시 한다
    let had = false;
    for (const s of this.scenes) for (const b of s.beats) if (b.fs) { b.fs = 0; b.el.style.removeProperty('--fs'); had = true; }
    if (had) read();
    const lim = sh * 0.6;
    let fit = false;
    for (const it of list) if (it.need > lim) {
      const fs = Math.max(0.88, Math.round(Math.sqrt(lim / it.need) * 100) / 100);
      if (fs < 1) { it.b.fs = fs; it.b.el.style.setProperty('--fs', fs); fit = true; }
    }
    if (fit) read();
    this.roomSig = sign(); this.sh = sh;
    const keys = list.map((it) => ({ a: it.s.i + it.b.b, b: it.s.i + Math.min(it.b.c, 1), need: it.need, n0: other && it.need ? +it.b.el.dataset.n0 || 0 : 0 }));
    keys.sort((x, y) => x.a - y.a);
    for (let i = 0; i < keys.length - 1; i++) keys[i].b = Math.min(keys[i].b, keys[i + 1].a - 0.02);
    this.roomKeys = keys;
  }

  /**
   * 지금 대목의 글 위로 남는 자리에 맞춘 그림 크기(1 = 그대로). H 는 캔버스 높이.
   * 세로 화면의 구도는 390×844 에서 글과 겹치지 않게 잡았다. 그때 머리 줄 아래부터 글 윗선까지였던 자리를
   * 지금 화면의 같은 자리에 맞춰 넣는다(World.update 가 같은 기준으로 그림을 옮긴다).
   */
  room(H, P) {
    const ks = this.roomKeys; if (!ks || !ks.length) return 1;
    const y0 = ROOM_TOP, Hr = ROOM_REF;
    const kOf = (need, key) => {
      if (!need) return 1;
      const free = this.sh - need - y0;
      let k;
      if (!P) k = free / (H * 0.78 - y0);
      else {
        const Tr = Hr - (key.n0 || need * Math.min(1, this.vw / 390));
        k = H < Hr ? (free * Hr) / (H * (Tr - y0)) : free / ((H * Tr) / Hr - y0);
      }
      return Math.min(1, Math.max(0.5, k));
    };
    return this.beatMix(kOf);
  }

  /** roomKeys 에서 지금 시간의 값을 고른다: 글이 다 나와 있는 동안은 그 글의 값, 글이 바뀌는 사이는 두 값 사이 */
  beatMix(fn) {
    const ks = this.roomKeys, T = this.T;
    let i = 0;
    while (i < ks.length - 1 && T >= ks[i + 1].a) i++;
    const v0 = fn(ks[i].need, ks[i]);
    if (i === ks.length - 1 || T <= ks[i].b) return v0;
    return lerp(v0, fn(ks[i + 1].need, ks[i + 1]), smooth(sat((T - ks[i].b) / (ks[i + 1].a - ks[i].b))));
  }

  /* ── 대목 넘기기 ── */

  /** 한 대목 앞으로(1) 또는 뒤로(-1). 옮겨 가는 중이거나 더 갈 곳이 없으면 false */
  step(dir) {
    if (this.busy) return false;
    let j = this.si + dir;
    while (this.stops[j] && this.stops[j].skip && this.stops[j].skip()) j += dir;
    if (!this.stops[j]) return false;
    this.travel(j, dir);
    return true;
  }
  /**
   * 대목 j 로 옮겨 간다. 앞으로 갈 때는 글이 다 나온 자리에 닿은 뒤 그 대목을 천천히 흘러가고,
   * 뒤로 갈 때는 앞 대목이 끝나 있던 자리로 돌아간다.
   */
  travel(j, dir) {
    const st = this.stops[j], to = dir < 0 ? st.T1 : st.T0;
    const d = to - this.T, sgn = d < 0 ? -1 : 1, dist = Math.abs(d);
    const dur = Math.min(1.5, Math.max(1.0, 0.86 + this.span(this.T, to) * 0.42));   // 가까운 대목은 1초, 장을 넘어가는 먼 길은 1.5초
    let v0 = this.v * sgn > 0 ? this.v : 0;                                          // 가던 쪽으로 가는 빠르기만 잇는다
    let v1 = dir > 0 && sgn > 0 && st.T1 > st.T0 ? (2 * (st.T1 - st.T0)) / st.sec : 0;  // 닿은 뒤 흘러갈 빠르기로 닿는다
    const n = Math.hypot(v0, v1) / Math.max(dist / dur, 1e-6);
    if (n > 2.6) { v0 *= 2.6 / n; v1 *= 2.6 / n; }                                   // 지나쳤다가 돌아오지 않게
    this.move = { from: this.T, to, v0, v1, t: 0, dur, drift: dir > 0 };
    this.drift = null; this.si = j;
  }
  startDrift() {
    const st = this.stops[this.si], left = st.T1 - this.T;
    this.drift = left > 1e-4 ? { from: this.T, to: st.T1, t: 0, dur: Math.max(1.2, st.sec * (left / Math.max(1e-6, st.T1 - st.T0))) } : null;
  }
  /** 장 표시를 눌렀을 때: 가까우면 옮겨 가고, 멀면 화면을 잠깐 가렸다가 그 자리에서 다시 연다 */
  jump(j) {
    j = Math.max(0, Math.min(this.stops.length - 1, j));
    if (this.busy) return false;
    const st = this.stops[j];
    if (Math.abs(st.T0 - this.T) < 1e-3) return false;
    if (this.span(this.T, st.T0) <= 2.2) { this.travel(j, 1); return true; }
    this.move = this.drift = null;
    this.cut = { j, t: 0, done: false };
    this.onDip?.(true);
    return true;
  }
  /** 바로 그 시간으로(처음 들어올 때와 확인용) */
  setT(T, drift = false) {
    this.T = Math.max(0, Math.min(this.N - 1e-4, T));
    this.move = this.drift = this.cut = null; this.v = this.vel = 0;
    this.si = this.stopAt(this.T);
    if (drift) this.startDrift();
  }

  /** 장면 i 안에서의 진행. 범위를 넘으면 음수나 1보다 큰 값도 돌려준다. */
  p(i) { return this.T - i; }

  tick(dt) {
    const prev = this.T;
    let jumped = false;
    if (this.cut) {
      const c = this.cut; c.t += dt;
      if (!c.done && c.t >= 0.3) { c.done = jumped = true; this.T = this.stops[c.j].T0; this.si = c.j; this.onDip?.(false); }
      if (c.t >= 0.4) { this.cut = null; this.startDrift(); }
    } else if (this.move) {
      const m = this.move; m.t = Math.min(m.dur, m.t + dt);
      const u = m.t / m.dur, u2 = u * u, u3 = u2 * u;
      this.T = (2 * u3 - 3 * u2 + 1) * m.from + (u3 - 2 * u2 + u) * m.dur * m.v0 + (-2 * u3 + 3 * u2) * m.to + (u3 - u2) * m.dur * m.v1;
      if (m.t >= m.dur) { this.T = m.to; this.move = null; if (m.drift) this.startDrift(); }
    } else if (this.drift) {
      const d = this.drift; d.t = Math.min(d.dur, d.t + dt);
      const u = 1 - d.t / d.dur;
      this.T = d.from + (d.to - d.from) * (1 - u * u);
      if (d.t >= d.dur) this.drift = null;
    }
    this.v = jumped || this.cut ? 0 : (this.T - prev) / Math.max(dt, 1e-3);
    this.vel = lerp(this.vel, this.v, 0.2);
  }

  /** 글과 이름표를 지금 시간에 맞춘다 */
  apply(anchors) {
    const T = this.T;
    if ((this.fc = (this.fc || 0) + 1) % 45 === 0) this.measureBeats();   // 글꼴이 늦게 오거나 주소 줄이 접혀 글 높이가 바뀌는 때를 따라간다
    const cur = Math.min(this.N - 1, Math.floor(T));
    for (const s of this.scenes) {
      const on = s.i === cur;
      if (on !== s.on) {
        s.on = on; s.stage.classList.toggle('on', on);
        if (!on) dropFocus(s.stage);
        if (on) this.navLinks?.forEach((a, k) => { a.classList.toggle('on', k === s.i); a.classList.toggle('done', k < s.i); });
        if (on) document.documentElement.dataset.scene = s.id;   // 장면마다 다른 꾸밈(위쪽 단추 뒤 바탕)에 쓴다
        if (on && this.onChapter) this.onChapter(s);
      }
      if (!on) continue;
      const p = T - s.i;
      if (this.roomKeys && this.roomKeys.length) {
        // 좁은 화면: 글 뒤를 받치는 바탕을 글 윗선까지만 올린다(글이 없으면 내린다)
        const tt = Math.round(this.beatMix((need) => (need ? (need / this.sh) * 100 : -14)) * 2) / 2;
        if (tt !== s.tt) { s.tt = tt; s.stage.style.setProperty('--tt', tt + '%'); }
      }
      for (const b of s.beats) {
        const k = b.b > b.a ? range(p, b.a, b.b) : (p >= b.a ? 1 : 0);
        const x = b.d > b.c ? range(p, b.c, b.d) : (p >= b.c ? 1 : 0);
        const o = (k > 0 ? 1 : 0) * (1 - smooth(x));
        const oq = Math.round(o * 200) / 200;
        if (oq !== b.o) {
          b.o = oq; b.el.style.setProperty('--o', oq);
          const hide = oq <= 0;
          if (hide !== b.hidden) { b.hidden = hide; b.el.style.visibility = hide ? 'hidden' : ''; if (hide) dropFocus(b.el); }
        }
        const n = b.kids.length;
        for (let j = 0; j < n; j++) {
          const c = Math.round(easeOutCubic(sat(k * (1 + 0.4 * (n - 1)) - 0.4 * j)) * 100) / 100;
          if (c !== b.cs[j]) { b.cs[j] = c; b.kids[j].style.setProperty('--c', c); }
        }
      }
      for (const c of s.counts) {
        const v = Math.round(c.to * easeOutCubic(range(p, c.a, c.b)));
        if (v !== c.last) { c.last = v; c.el.textContent = fmt.format(v); }
      }
      if (anchors) for (const t of s.tags) {
        const a = anchors[t.name];
        if (!a || !a.on) { if (t.x === t.x) { t.x = NaN; t.el.style.setProperty('--x', '-999px'); } continue; }
        if (t.x !== t.x) { const cl = t.el.classList; t.hw = t.el.offsetWidth / 2; t.r = cl.contains('re') || (this.vw <= 860 && cl.contains('r')); }   // r: 좁은 화면에서, re: 어디서나 오른쪽 끝을 맞추는 이름표
        const wl = t.r ? t.hw * 2 : t.hw, wr = t.r ? 0 : t.hw;               // 화면 밖으로 잘리지 않게
        const x0 = wl + 10, x1 = Math.max(x0, this.vw - wr - (this.vw <= 860 ? 24 : 54));      // 오른쪽은 장 표시를 가리지 않게 더 띄운다
        const x = Math.round(Math.min(Math.max(a.x, x0), x1) * 2) / 2, y = Math.round(a.y * 2) / 2;
        if (x !== t.x || y !== t.y) { t.x = x; t.y = y; t.el.style.setProperty('--x', x + 'px'); t.el.style.setProperty('--y', y + 'px'); }
      }
    }
  }

  /** 글로 읽기로 돌아갈 때: 장면이 가려 둔 글과 세던 숫자를 본문 그대로 되돌린다 */
  rest() {
    this.move = this.drift = this.cut = null; this.v = this.vel = 0;
    for (const s of this.scenes) {
      s.on = false; s.stage.classList.remove('on');
      for (const b of s.beats) { b.o = -1; b.hidden = undefined; b.el.style.visibility = ''; }
      for (const c of s.counts) { c.last = -1; c.el.textContent = fmt.format(c.to); }
      for (const t of s.tags) { t.x = NaN; t.y = NaN; }
    }
  }

  /** 밤에는 밝은 글자, 낮에는 먹빛 글자 */
  colors(dark, red) {
    const d = Math.round(sat(dark) * 40) / 40;
    const key = d + '|' + red;
    if (key === this.colorKey) return;
    this.colorKey = key;
    const t = smooth(sat((d - 0.3) / 0.4));
    const mix = (a, b) => Math.round(lerp(a, b, t));
    const st = document.documentElement.style;
    st.setProperty('--fg', `rgb(${mix(23, 240)},${mix(24, 232)},${mix(28, 216)})`);
    st.setProperty('--halo', `rgba(${mix(243, 5)},${mix(239, 7)},${mix(230, 12)},${lerp(0.9, 0.82, t).toFixed(2)})`);
    st.setProperty('--scrim', `rgba(${mix(243, 5)},${mix(239, 7)},${mix(230, 12)},${lerp(0.9, 0.86, t).toFixed(2)})`);
    st.setProperty('--red', t > 0.5 ? '#ee5a3c' : '#c8371f');
  }
}
