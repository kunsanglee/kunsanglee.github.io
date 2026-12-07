// 시작점. 기본은 글로 읽기이고, WebGL2 가 되고 움직임을 줄이라는 설정이 없을 때만 장면 모드로 올린다.
import { Director } from './director.js';
import { initialLang, applyLang, rememberLang, CANVAS } from './i18n.js';

const html = document.documentElement;
const qs = new URLSearchParams(location.search);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
if (qs.has('still') || qs.has('debug')) {
  // 확인용: 오류를 모아 둔다
  window.__errs = [];
  const push = (m) => { if (window.__errs.length < 40) window.__errs.push(String(m).slice(0, 1800)); };
  window.addEventListener('error', (e) => push(e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno));
  window.addEventListener('unhandledrejection', (e) => push('rejection: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));
  const ce = console.error.bind(console); console.error = (...a) => { push(a.map((x) => (x && x.stack) || x).join(' ')); ce(...a); };
  const cw = console.warn.bind(console); console.warn = (...a) => { push('warn: ' + a.join(' ')); cw(...a); };
}
const btnMode = document.getElementById('btn-mode');
const btnSound = document.getElementById('btn-sound');
const btnLang = document.getElementById('btn-lang');
const canvas = document.getElementById('gl');
const xpOn = () => html.classList.contains('xp');

function hasWebGL2() {
  if (qs.has('nowebgl')) return false;
  try { const c = document.createElement('canvas'); return !!c.getContext('webgl2', { failIfMajorPerformanceCaveat: false }); } catch { return false; }
}

// 캔버스에 직접 쓰는 글자(두 말 모두. 폰트 조각을 미리 받는다)
const CANVAS_TEXT = Object.values(CANVAS).map((c) => [c.title, c.mostly, c.always].flat(3).join(' ')).join(' ');

const canXp = hasWebGL2();
const app = { director: null, world: null, gfx: null, audio: null, running: false, raf: 0, last: 0, time: 0, booted: false, booting: null };
window.__xp = app;

/* ── 말: 한국어 / 영어 ── */
let lang = initialLang();
let ui = applyLang(lang);
function labels() {
  const on = !!(app.audio && app.audio.on);
  btnMode.textContent = xpOn() ? ui.read : ui.scene;
  btnSound.textContent = on ? ui.soundOff : ui.soundOn;
  if (ui.soundOn === ui.soundOff) btnSound.setAttribute('aria-pressed', on ? 'true' : 'false');   // 이름이 그대로인 말에서는 눌린 상태로 알린다
  else btnSound.removeAttribute('aria-pressed');
  btnLang.textContent = ui.langBtn; btnLang.setAttribute('aria-label', ui.langLabel); btnLang.lang = ui.langOf;
}
function setLang(next) {
  if (next === lang) return;
  lang = next; ui = applyLang(lang); rememberLang(lang);
  labels();
  if (!app.booted) return;
  app.world.setLang(lang, ui);            // 캔버스에 그린 글자
  app.director.relabel();                 // 장 이름, 글 높이, 이름표 너비
  if (xpOn()) { app.w = 0; size(); }
}
labels();
btnLang.hidden = false;
btnLang.addEventListener('click', (e) => { setLang(lang === 'en' ? 'ko' : 'en'); if (e.detail) btnLang.blur(); });

async function boot() {
  if (app.booting) return app.booting;
  app.booting = (async () => {
    const [THREE, { Gfx }, { World }, art, night, roles, gate, doors, memory, first] = await Promise.all([
      import('three'), import('./gfx.js'), import('./world.js'), import('./art.js'),
      import('./scenes/night.js'), import('./scenes/roles.js'), import('./scenes/gate.js'), import('./scenes/doors.js'), import('./scenes/memory.js'), import('./scenes/first.js'),
    ]);
    const fontsOk = await art.ensureFonts(CANVAS_TEXT);
    const gfx = new Gfx(canvas);
    const director = new Director(document.getElementById('story'));
    const tex = { fiber: art.makeFiberTexture(gfx.renderer, 1024, 7), scrib: art.makeScribbleAtlas(gfx.renderer) };
    const world = new World(gfx, director, tex);
    world.still = qs.has('still');
    world.lang = lang; world.ui = ui;      // 받는 동안 말을 바꿨어도 지금 말로 그린다(여기까지 온 뒤에 읽는다)
    night.setupNight(world);
    roles.setupRoles(world);
    gate.setupGate(world);
    doors.setupDoors(world);
    memory.setupMemory(world);
    first.setupFirst(world);
    director.buildNav(document.querySelector('.chapters'));
    director.onDip = (on) => {
      html.classList.toggle('dip', on);
      if (!on) { html.classList.add('undip'); clearTimeout(app.undip); app.undip = setTimeout(() => html.classList.remove('undip'), 700); }
    };
    Object.assign(app, { gfx, director, world, THREE });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); giveUp(); });
    app.booted = true;
    // 글꼴이 제때 오지 않아 캔버스 글자를 다른 글꼴로 그렸으면, 글꼴이 다 온 뒤에 다시 그린다
    if (!fontsOk) art.ensureFonts(CANVAS_TEXT, 60000).then((ok) => { if (ok && !app.dead) world.setLang(lang, ui); });
  })();
  return app.booting;
}

/** 처음 보는 장면에서 끊기지 않게 셰이더와 텍스처를 미리 올려 둔다 */
function warm() {
  if (app.warmed) return; app.warmed = true;
  const { gfx } = app, r = gfx.renderer;
  try {
    r.setRenderTarget(gfx.rtMain);
    r.compile(gfx.scene, gfx.camera);
    gfx.scene.traverse((o) => {
      const u = o.material && o.material.uniforms; if (!u) return;
      for (const k in u) { const v = u[k] && u[k].value; if (v && v.isTexture && v.image) r.initTexture(v); }
    });
  } catch (err) { console.warn(err); }
  r.setRenderTarget(null);
}

function size() {
  const { gfx, world, director } = app;
  const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
  if (app.w === w && Math.abs((app.h || 0) - h) < 2) return;
  app.w = w; app.h = h;
  const narrow = w <= 860;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  const budget = narrow ? 3.2e6 : 5.2e6;
  if (w * h * dpr * dpr > budget) dpr = Math.sqrt(budget / (w * h));
  gfx.setSize(w, h, dpr);
  director.measure();
  world.layout(w, h);
}

function frame(now) {
  if (!app.running) return;
  app.raf = requestAnimationFrame(frame);
  try { step(now); app.fail = 0; } catch (err) {
    console.error(err);
    if (++app.fail > 2) giveUp();   // 장면을 그리지 못하면 글로 읽기로 돌아간다
  }
}
function step(now) {
  const raw = (now - app.last) / 1000; app.last = now;
  let dt = raw > 0 ? Math.min(0.05, raw) : 0.016;      // 다시 돌기 시작한 첫 프레임은 시각이 앞설 수 있다
  const { director, world, gfx } = app;
  if (!world.still) app.time += dt; else { app.time = 12.3; }
  director.tick(dt);
  world.update(dt, app.time);
  director.apply(world.anchors);
  director.colors(world.env.dark);
  hudTick(now);
  app.audio?.update(director, world, dt);
  gfx.render(world.env);
  // 느린 기기에서는 해상도를 조금 낮춘다
  app.acc = (app.acc || 0) * 0.95 + dt * 0.05; app.frames = (app.frames || 0) + 1;
  // (초당 30장으로 묶인 화면은 느린 것이 아니므로 한 장에 40ms 를 넘길 때만 낮춘다)
  if (app.frames > 90 && app.acc > 0.04 && gfx.scale > 0.6 && !world.still) { gfx.scale *= 0.85; app.frames = 0; app.w = 0; size(); }
}
function run() { if (app.running) return; app.running = true; app.last = performance.now(); app.raf = requestAnimationFrame(frame); }
function stop() { app.running = false; cancelAnimationFrame(app.raf); }

async function enter(id) {
  const keep = id ?? currentSceneId();
  app.keep = keep;      // 장면을 다 받기 전에 글로 돌아가면 읽던 이 자리로 되돌린다
  html.classList.add('xp');
  window.scrollTo(0, 0);
  labels(); btnMode.hidden = false;      // 장면을 받는 동안에도 글로 돌아갈 수 있게 단추를 먼저 보인다
  // 너무 오래 걸리면 글부터 읽게 한다. 다 받은 뒤에 단추로 다시 들어올 수 있다
  const slow = app.booted ? 0 : setTimeout(() => { if (!app.booted && xpOn()) leave(); }, 12000);
  try {
    try { await boot(); } finally { clearTimeout(slow); }
    if (!xpOn()) return;   // 받는 동안 글로 읽기로 돌아갔으면 그대로 둔다
    app.w = 0; size();
    warm();
    const d = app.director;
    const t0 = app.entered ? NaN : parseFloat(qs.get('t'));   // 주소의 t 는 처음 들어올 때만 따른다(확인용. 그 자리에 그대로 선다)
    app.entered = true;
    if (Number.isFinite(t0)) d.setT(t0);
    else if (keep && d.index[keep] > 0) d.setT(d.stops[d.firstStopOf(d.index[keep])].T0, true);   // 읽던 장의 첫 대목에서 시작한다
    else d.setT(0, true);
    hud.until = 0; hud.near = false;
    app.fail = 0;
    run();
  } catch (err) {
    console.error(err);
    giveUp();
    return;
  }
  app.audio?.resume();
  requestAnimationFrame(() => requestAnimationFrame(() => html.classList.add('ready')));
  labels(); btnMode.hidden = false;
  btnSound.hidden = false;
}
function leave() {
  // 보던 장면의 글로 돌아간다. 장면에 아직 들어서지 못했으면(받는 중이었으면) 들어오기 전에 읽던 자리로
  const id = app.director && app.entered ? app.director.scenes[Math.min(app.director.N - 1, Math.floor(app.director.T))].id : (app.keep ?? null);
  stop();
  app.audio?.suspend();
  html.classList.remove('xp', 'ready', 'dip', 'undip');
  delete html.dataset.scene; delete html.dataset.hud; hud.state = '';
  for (const k of ['--fg', '--halo', '--scrim', '--red']) html.style.removeProperty(k);   // 밤 장면의 글자색이 읽기 화면에 남지 않게
  if (app.director) { app.director.colorKey = null; app.director.rest(); }   // 가려 둔 글과 세던 숫자를 본문대로
  btnSound.hidden = true;
  labels();
  app.readId = id;      // 화면을 눕혔다 세울 때 돌아올 자리(글을 굴리면 그때부터는 읽는 자리를 따른다)
  if (id) document.getElementById(id)?.scrollIntoView();
}
/** 장면 모드를 쓸 수 없을 때: 보던 대목의 글로 돌리고 전환 단추를 감춘다 */
function giveUp() { app.dead = true; if (xpOn()) leave(); btnMode.hidden = true; }
/* 주소 줄이 나와 있을 때의 화면 높이(svh)를 재는 자. 장면 모드에서는 문서가 구르지 않아 주소 줄이 접히지 않으므로 이 높이로 판단한다 */
const probe = document.createElement('div');
probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:100vh;height:100svh;visibility:hidden;pointer-events:none';
document.body.appendChild(probe);
/**
 * 화면이 낮으면 글과 장면을 함께 둘 자리가 없다. 그때는 글로 읽기로 둔다.
 * 글이 아래에 놓이는 좁은 화면은 600px, 글이 옆에 놓이는 넓은 화면은 500px 부터 장면을 보인다.
 */
function roomy() {
  const w = window.innerWidth, h = probe.offsetHeight || window.innerHeight;
  return h >= (w <= 860 || w / h <= 0.8 ? 600 : 500);
}
function currentSceneId() {
  const els = [...document.querySelectorAll('.scene')];
  let best = null;
  for (const el of els) { if (el.getBoundingClientRect().top <= window.innerHeight * 0.4) best = el.id; }
  return window.scrollY < 40 ? null : best;
}

/* ── 위쪽 단추와 장 표시: 보는 동안에는 물러나 있다 ──
   on  표지와 마지막 대목 / 마우스가 화면 위쪽이나 오른쪽 가장자리에 있을 때 / 가장자리를 누른 뒤 잠깐 / 자판 초점이 들어와 있을 때
   dim 머무는 동안(거의 보이지 않는다)
   off 다음 대목으로 옮겨 가는 동안 */
const hud = { state: '', near: false, until: 0, focus: false };
const hudBoxes = [document.querySelector('.hud'), document.querySelector('.chapters')];
const inHud = (el) => !!el && hudBoxes.some((b) => b && b.contains(el));
const EDGE_TOP = 64, EDGE_RIGHT = 40;      // 누르면 단추가 돌아오는 가장자리(px)
function hudPinned(d) { const st = d.stops[d.si]; return st.scene === 0 || st.el.classList.contains('contact'); }
function hudTick(now) {
  const d = app.director;
  let s;
  if (hud.focus || qs.has('hud')) s = 'on';
  else if (d.busy) s = 'off';
  else if (hudPinned(d) || hud.near || now < hud.until) s = 'on';
  else s = 'dim';
  if (s !== hud.state) { hud.state = s; html.dataset.hud = s; }
}
function hudShow(ms = 3600) { hud.until = performance.now() + ms; }
document.addEventListener('focusin', (e) => {
  let kb = true;
  try { kb = e.target.matches(':focus-visible'); } catch { /* 오래된 브라우저: 초점이 오면 보인다 */ }
  hud.focus = kb && inHud(e.target);
});
document.addEventListener('focusout', () => { hud.focus = false; });
window.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  const w = window.innerWidth;
  const near = e.clientY < 92 || e.clientX > w - Math.max(72, w * 0.055) || inHud(e.target);
  if (hud.near && !near) hudShow(1300);     // 가장자리를 떠나면 조금 있다가 물러난다
  hud.near = near;
}, { passive: true });
html.addEventListener('mouseleave', () => { if (hud.near) hudShow(900); hud.near = false; });
for (const b of [btnMode, btnSound]) b.addEventListener('click', (e) => { if (e.detail) b.blur(); });   // 마우스로 누른 뒤에는 초점을 남기지 않는다

/* ── 대목 넘기기: 휠, 쓸어 넘기기, 누르기, 자판 ── */
function go(dir) {
  const d = app.director;
  if (!d || !app.running || !xpOn()) return false;
  return d.step(dir);
}
function jumpTo(j) {
  const d = app.director;
  if (!d || !app.running || !xpOn()) return false;
  return d.jump(j);
}

// 휠과 트랙패드. 한 번 민 것은 한 대목이다: 옮겨 가는 동안 온 입력과 그 뒤에 이어지는 관성은 버린다
const wh = { last: -1e9, acc: 0, stepped: false, dense: false, dir: 0, hist: [] };
window.addEventListener('wheel', (e) => {
  if (!xpOn() || !app.running) return;
  if (e.ctrlKey || e.metaKey) return;                                   // 확대
  if (e.cancelable) e.preventDefault();
  let dy = e.deltaY;
  if (e.deltaMode === 1) dy *= 32; else if (e.deltaMode === 2) dy *= window.innerHeight;
  if (!dy || Math.abs(e.deltaX) > Math.abs(dy) * 1.2) return;           // 옆으로 쓸 때
  const t = e.timeStamp, gap = t - wh.last, mag = Math.abs(dy), dir = dy > 0 ? 1 : -1;
  wh.last = t;
  if (gap > 220 || dir !== wh.dir) { wh.acc = 0; wh.stepped = false; wh.dense = false; wh.hist.length = 0; }   // 새 손짓: 쉬었다가 다시 밀었거나 방향을 바꿨다
  wh.dir = dir;
  if (gap < 28) wh.dense = true;                                        // 촘촘히 이어지는 값은 트랙패드(관성이 따라온다)
  const h = wh.hist; h.push(mag); if (h.length > 24) h.shift();
  if (app.director.busy) { wh.stepped = true; wh.acc = 0; return; }
  if (wh.stepped) {
    // 이미 한 번 넘긴 손짓이 이어지는 중. 휠을 한 칸 더 돌렸거나(띄엄띄엄 오는 값), 줄어들던 관성 위에 다시 세게 밀었을 때만 새로 넘긴다
    const notch = !wh.dense && gap > 60 && mag >= 3.5;
    let push = false;
    if (!notch && h.length >= 9 && mag >= 6) {
      const n = h.length, a = (h[n - 1] + h[n - 2] + h[n - 3]) / 3;
      let b = 0; for (let i = n - 9; i < n - 3; i++) b += h[i]; b /= 6;
      push = a > b * 1.7 + 2;
    }
    if (!notch && !push) return;
    wh.stepped = false; wh.acc = 0;
  }
  wh.acc += dy;
  if ((gap > 60 && mag >= 3.5) || Math.abs(wh.acc) >= 12) { wh.stepped = true; wh.acc = 0; h.length = 0; go(dir); }
}, { passive: false });

// 손가락으로 쓸어 넘기기. 한 번 댄 손가락은 한 대목만 넘긴다
const tc = { on: false, x: 0, y: 0, done: false, t: -1e9, dim: false };
window.addEventListener('touchstart', (e) => {
  tc.t = e.timeStamp; tc.dim = hud.state === 'dim' || hud.state === 'off';      // 장면을 받는 동안(상태가 아직 없다)에는 단추가 다 보이므로 그대로 눌린다
  if (!xpOn() || e.touches.length !== 1) { tc.on = false; return; }
  const p = e.touches[0];
  tc.on = true; tc.x = p.clientX; tc.y = p.clientY; tc.done = false;
}, { passive: true, capture: true });
window.addEventListener('touchmove', (e) => {
  if (!xpOn() || !tc.on) return;
  if (e.touches.length !== 1) { tc.on = false; return; }
  if (window.visualViewport && window.visualViewport.scale > 1.02) return;    // 확대해 보는 중에는 화면을 움직일 수 있게 둔다
  const p = e.touches[0], dx = p.clientX - tc.x, dy = p.clientY - tc.y;
  if ((Math.abs(dx) > 8 || Math.abs(dy) > 8) && e.cancelable) e.preventDefault();   // 화면이 끌려가거나 당겨서 새로 고쳐지지 않게
  if (tc.done) return;
  if (Math.abs(dy) > 36 && Math.abs(dy) > Math.abs(dx) * 1.3) { tc.done = true; go(dy < 0 ? 1 : -1); }
}, { passive: false });
window.addEventListener('touchend', () => { tc.on = false; }, { passive: true });
window.addEventListener('touchcancel', () => { tc.on = false; }, { passive: true });

// 물러나 있는 단추를 손가락으로 누르면, 먼저 단추를 보여 주기만 한다(보이지 않는 단추가 눌리지 않게)
document.addEventListener('click', (e) => {
  if (!xpOn() || !tc.dim || e.timeStamp - tc.t > 900) return;
  if (!inHud(e.target)) return;
  tc.dim = false;
  e.preventDefault(); e.stopPropagation();
  hudShow(4200);
}, true);

// 누르면 다음 대목. 단추와 링크, 화면 가장자리는 빼고
const NO_STEP = 'a, button, input, select, textarea, label, summary, [role="button"], .hud, .chapters, .replies, .links';
canvas.addEventListener('click', () => {});     // iOS: 누를 수 있는 곳으로 알아보게 한다
let downEl = null;                              // 누르기 시작한 곳
window.addEventListener('pointerdown', (e) => { downEl = e.target instanceof Element ? e.target : null; }, { passive: true, capture: true });
// 장면을 보는 동안 마우스로 누른 단추에는 자판 초점을 옮기지 않는다(누르다 말고 다른 데서 떼도 초점이 남지 않게. 자판으로는 그대로 닿는다)
document.addEventListener('mousedown', (e) => {
  if (!xpOn() || e.button || !(e.target instanceof Element)) return;
  if (e.target.closest('.hud a, .hud button, .chapters a, .replies button')) e.preventDefault();
});
document.addEventListener('click', (e) => {
  if (!xpOn() || !app.booted || e.defaultPrevented) return;
  const el = e.target instanceof Element ? e.target : null;
  const home = el && el.closest('a[href="#cover"]');
  if (home) { e.preventDefault(); jumpTo(0); if (e.detail) home.blur(); return; }     // 처음으로(마우스로 누른 뒤에는 초점을 남기지 않는다)
  if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (el && el.closest(NO_STEP)) return;
  if (e.detail && downEl && downEl !== el && downEl.isConnected && downEl.closest(NO_STEP)) return;   // 단추나 링크에서 누르기 시작해 다른 곳에서 뗀 것은 넘기는 누름이 아니다
  if (e.clientY < EDGE_TOP || e.clientX > window.innerWidth - EDGE_RIGHT) {
    // 화면 위쪽이나 오른쪽 가장자리: 손가락으로 누르면 단추를 불러오거나 다시 물린다
    if (e.timeStamp - tc.t < 900) { if (hud.state === 'on' && !hud.near) hud.until = 0; else hudShow(4200); }
    return;
  }
  const sel = window.getSelection && window.getSelection();
  if (sel && !sel.isCollapsed) return;
  go(1);
});

window.addEventListener('keydown', (e) => {
  if (!xpOn() || !app.running || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  const t = e.target instanceof Element ? e.target : null;
  if (t && t.closest('input, select, textarea, [contenteditable]')) return;
  const d = app.director;
  switch (e.key) {
    case ' ': case 'Spacebar':
      if (t && t.closest('button:not(:disabled), summary, [role="button"]')) return;       // 초점이 단추에 있으면 그 단추를 누르는 키다(꺼진 단추는 빼고)
      e.preventDefault(); if (!e.repeat) go(e.shiftKey ? -1 : 1); break;
    case 'PageDown': case 'ArrowDown': case 'ArrowRight': e.preventDefault(); if (!(e.repeat && d.busy)) go(1); break;
    case 'PageUp': case 'ArrowUp': case 'ArrowLeft': e.preventDefault(); if (!(e.repeat && d.busy)) go(-1); break;
    case 'Home': e.preventDefault(); jumpTo(0); break;
    case 'End': e.preventDefault(); jumpTo(d.stops.length - 1); break;
    default:
  }
});

/* ── 그 밖의 입력 ── */
window.addEventListener('resize', () => {
  if (!canXp || app.dead) return;
  const xp = xpOn();
  if (!roomy()) { if (xp) { app.back = true; leave(); } btnMode.hidden = true; return; }
  if (xp) { if (app.booted) { size(); app.director.measureBeats(); } return; }
  if (app.back) { app.back = false; enter(app.readId); }        // 눕혔다가 다시 세우면 읽던 대목의 장면으로 돌아간다
  else btnMode.hidden = false;
});
window.addEventListener('orientationchange', () => { app.w = 0; });
window.addEventListener('scroll', () => { if (!xpOn()) app.readId = currentSceneId(); }, { passive: true });   // 글로 읽는 동안 어디를 읽는지 기억해 둔다
document.addEventListener('visibilitychange', () => {
  if (!xpOn() || !app.booted) return;
  if (document.hidden) { stop(); app.audio?.suspend(); } else { run(); app.audio?.resume(); }
});
window.addEventListener('pointermove', (e) => {
  const w = app.world; if (!w) return;
  const p = w.pointer;
  p.nx = (e.clientX / (app.w || window.innerWidth)) * 2 - 1; p.ny = -((e.clientY / (app.h || window.innerHeight)) * 2 - 1);
  p.has = true; p.moved = performance.now();
  if (e.pointerType === 'mouse') { p.x = p.nx; p.y = p.ny; }
}, { passive: true });
window.addEventListener('pointerdown', (e) => { const w = app.world; if (!w) return; const p = w.pointer; p.down = true; p.nx = (e.clientX / (app.w || window.innerWidth)) * 2 - 1; p.ny = -((e.clientY / (app.h || window.innerHeight)) * 2 - 1); p.has = true; p.moved = performance.now(); }, { passive: true });
window.addEventListener('pointerup', () => { if (app.world) app.world.pointer.down = false; }, { passive: true });

btnMode.addEventListener('click', () => { if (xpOn()) leave(); else enter(); });

btnSound.addEventListener('click', async () => {
  if (!app.audio) {
    const { Sound } = await import('./audio.js');
    app.audio = new Sound();
    if (app.world) app.world.audio = app.audio;
  }
  const on = await app.audio.toggle();
  btnSound.classList.toggle('on', on);
  labels();
});

/* ── 시작 ── */
if (canXp) {
  if (!roomy()) btnMode.hidden = true;
  else if (reduce && !qs.has('xp')) btnMode.hidden = false;
  else enter();
}
