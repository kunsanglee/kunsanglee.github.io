// 표지 · 기다림 · 세어 보기
import * as THREE from 'three';
import { paperMaterial, streakMaterial } from '../gfx.js';
import { Art, textV, textLine, measureH, gridOn } from '../art.js';
import { CANVAS } from '../i18n.js';
import { mulberry32, range, sstep, smooth, easeInOutCubic, easeOutCubic, lerp, sat, bell } from '../util.js';

export const N_SLIP = 235;
const SW = 0.5, SH = 0.72;

export function setupNight(W) {
  const { scene, tex } = W;
  const renderer = W.gfx.renderer;

  /* ── 표지: 불 켜진 원고지 한 장 ── */
  const PW = 2.3, PH = 5.175;
  const art = new Art(1024, 2304);
  const drawCover = (lang) => {
    art.clear();
    const cell = 220, x0 = 72, y0 = 52, tg = art.time, T = (CANVAS[lang] || CANVAS.ko).title;
    const gray = (v) => { const n = Math.round(v); return `rgb(${n},${n},${n})`; };
    if (lang === 'en') {
      // 영어: 가로로 쓴 짧은 줄을 위에서 아래로 놓는다(라틴 글자는 세우거나 눕히지 않는다).
      // 윗줄들은 먹, 아랫줄들은 인주이고, 인주 줄은 괘선 칸 하나에 한 줄씩 놓는다
      const lines = T.flat(), nInk = T[0].length, nRed = lines.length - nInk, opt = { weight: 900 };
      const bw = 1024 - x0 * 2, pad = 32, left = x0 + pad;      // 칸의 너비, 칸 안쪽 여백, 글이 시작하는 곳
      const widest = Math.max(...lines.map((s) => measureH(art.ink, s, { ...opt, size: 100 })));
      const size = Math.min(168, ((bw - pad * 2) / widest) * 100);
      const gap = cell / 2, top = Math.round((2304 - cell * lines.length - gap) / 2) - 44, ry = top + cell * nInk + gap;   // 먹 줄과 인주 칸 사이, 먹 줄이 시작하는 높이(한가운데보다 조금 위), 인주 칸이 시작하는 높이
      const rowY = (k) => (k < nInk ? top + cell * k : ry + cell * (k - nInk));
      const lens = lines.map((s, k) => textLine(k < nInk ? art.ink : art.red, s, left, rowY(k) + cell / 2, { ...opt, size }));
      // 인주 줄 밑에는 먹을 한 번 더 받친다. 라틴 글자는 획이 가늘어, 받치지 않으면 불 켜진 종이빛이 비쳐 글자가 묻힌다
      lines.forEach((s, k) => { if (k >= nInk) textLine(art.ink, s, left, rowY(k) + cell / 2, { ...opt, size }); });
      // 칸의 괘선은 한국어 원고지와 같은 굵기로 긋는다
      const r = art.red;
      r.save(); r.globalAlpha = 0.62; r.strokeStyle = '#fff'; r.lineWidth = 3;
      for (let j = 0; j < nRed; j++) r.strokeRect(x0 + 1.5, ry + cell * j + 1.5, bw - 3, cell - 3);
      r.lineWidth = 4.8; r.strokeRect(x0 - 6, ry - 6, bw + 12, cell * nRed + 12);
      r.restore();
      // 나타나는 순서: 윗줄부터, 줄마다 왼쪽에서 오른쪽으로(인주 줄은 칸의 괘선과 함께)
      const spans = lines.map((_, k) => (k < nInk ? lens[k] : bw + 18)), total = spans.reduce((a, b) => a + b, 0);
      let c = 10;
      lines.forEach((_, k) => {
        const j = k - nInk, xa = j < 0 ? left : x0 - 9, c1 = c + (230 * spans[k]) / total;
        const ya = rowY(k) - (j === 0 ? 12 : 0), yb = rowY(k) + cell + (j === nRed - 1 ? 12 : 0);
        const g = tg.createLinearGradient(xa, 0, xa + spans[k], 0);
        g.addColorStop(0, gray(c)); g.addColorStop(1, gray(c1));
        tg.fillStyle = g; tg.fillRect(0, ya, 1024, yb - ya);
        c = c1;
      });
    } else {
      // 한국어: 세로쓰기. 오른쪽 먹 줄이 먼저, 왼쪽 붉은 줄이 다음(나타나는 순서도 위에서 아래로, 오른쪽 줄부터)
      const band = (xa, xb, len, c0, c1) => {
        const g = tg.createLinearGradient(0, y0, 0, y0 + len);
        g.addColorStop(0, gray(c0)); g.addColorStop(1, gray(c1));
        tg.fillStyle = g; tg.fillRect(xa, 0, xb - xa, 2304);
      };
      const mid = 528;      // 두 줄을 가르는 자리. 붉은 칸의 겉 테두리(오른쪽 끝 x≈520)가 붉은 줄과 함께 나타나게 한가운데보다 조금 오른쪽에 둔다
      band(mid, 1024, cell * 7.5, 10, 110); band(0, mid, cell * 10, 125, 240);
      textV(art.ink, T[0], x0 + cell * 2.5, y0, { size: 172, weight: 900, pitch: cell / 172, space: 1 });
      gridOn(art, x0 + cell, y0, 1, 10, cell, { line: 3, alpha: 0.62 });
      textV(art.red, T[1], x0 + cell * 1.5, y0, { size: 150, weight: 900, pitch: cell / 150, space: 1 });
    }
  };
  drawCover(W.lang);
  const coverTex = art.toTexture(renderer);
  const panelMat = paperMaterial({ art: coverTex, size: [PW, PH] });
  panelMat.uniforms.uGlowShape.value = 0.9;
  panelMat.uniforms.uInk.value = 5.0;
  const redGlow = (lang) => (lang === 'en' ? 0.8 : 1.25);      // 영어 제목은 인주를 덜 밝혀, 불빛 속에서도 붉은 줄이 또렷하게 읽히게 한다
  panelMat.uniforms.uRedGlow.value = redGlow(W.lang);
  panelMat.uniforms.uSoft.value = 0.12;
  panelMat.uniforms.uReveal.value = 0;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH, 2, 6), panelMat);
  const PY = PH / 2 + 0.06;
  panel.position.set(0, PY, 0);
  panel.frustumCulled = false;
  scene.add(panel);
  W.panel = panel; W.panelMat = panelMat; W.coverTex = coverTex; W.PANEL = { w: PW, h: PH };
  W.groundMat.uniforms.tRectArt.value = coverTex;
  W.onLang((lang) => { drawCover(lang); art.refill(coverTex); panelMat.uniforms.uRedGlow.value = redGlow(lang); });

  /* ── 쪽지 235장 ── */
  const rnd = mulberry32(2026);
  const geo = new THREE.PlaneGeometry(1, 1, 2, 3);
  const mat = paperMaterial({ inst: true, scrib: true, size: [SW, SH] });
  mat.uniforms.uFlutter.value = 0.0;
  mat.uniforms.uGlow.value = 1;
  mat.uniforms.tScrib.value = tex.scrib;
  mat.uniforms.uGlowShape.value = 2.2;
  const slips = new THREE.InstancedMesh(geo, mat, N_SLIP);
  slips.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const aI = new THREE.InstancedBufferAttribute(new Float32Array(N_SLIP * 4), 4);
  aI.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aI', aI);
  slips.frustumCulled = false;
  scene.add(slips);
  W.slips = slips; W.slipAttr = aI; W.slipMat = mat;

  // 먹물에 비친 불빛
  const sg = new THREE.InstancedBufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  sg.setIndex([0, 1, 2, 0, 2, 3]);
  sg.setAttribute('instanceMatrix', slips.instanceMatrix);
  sg.setAttribute('aI', aI);
  sg.instanceCount = N_SLIP;
  const streaks = new THREE.Mesh(sg, streakMaterial());
  streaks.frustumCulled = false; streaks.renderOrder = 4;
  streaks.material.uniforms.uGain.value = 0.5;
  scene.add(streaks);
  W.streaks = streaks;

  // 밤의 자리(떠 있는 등불)
  const path = [[1.6, 1.9, -1], [0.9, 1.7, -5], [0.3, 2.2, -8], [0, 3.2, -14], [0, 4.4, -20], [0, 5.5, -26]];
  const nearPath = (x, y, z) => {
    for (let k = 0; k < path.length - 1; k++) {
      const a = path[k], b = path[k + 1];
      for (let s = 0; s <= 1; s += 0.2) {
        const px = lerp(a[0], b[0], s), py = lerp(a[1], b[1], s), pz = lerp(a[2], b[2], s);
        if (Math.hypot(x - px, (y - py) * 1.1, z - pz) < 2.3) return true;
      }
    }
    return false;
  };
  const F = [], seeds = [];
  const HERO = [-0.42, 1.58, -9.2];
  for (let i = 0; i < N_SLIP; i++) {
    let x, y, z, tries = 0;
    if (i === 0) { [x, y, z] = HERO; } else {
      do {
        const u = rnd();
        z = -12 - Math.pow(u, 0.85) * 84;
        const spread = 5 + (-z - 10) * 0.46;
        x = (rnd() - 0.5) * 2 * spread;
        y = 0.7 + Math.pow(rnd(), 1.5) * (3.0 + (-z - 10) * 0.085);
      } while ((nearPath(x, y, z) || Math.hypot(x - HERO[0], y - HERO[1], (z - HERO[2]) * 0.5) < 2.4) && ++tries < 40);
    }
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.24, i === 0 ? 0.2 : (rnd() - 0.5) * 1.3, (rnd() - 0.5) * 0.16, 'YXZ'));
    F.push({ p: new THREE.Vector3(x, y, z), q, glow: 0.95 + rnd() * 0.75 });
    seeds.push(rnd());
  }
  // 불이 켜지는 순서: 가까운 것부터 멀리
  const order = F.map((f, i) => ({ i, d: i === 0 ? -1 : Math.hypot(f.p.x, f.p.z + 9) + rnd() * 9 })).sort((a, b) => a.d - b.d);
  const rank = new Array(N_SLIP);
  order.forEach((o, k) => { rank[o.i] = k; });
  // 다른 파트의 코드를 물은 78건
  const pick78 = new Array(N_SLIP).fill(false);
  { const r2 = mulberry32(78); const ids = [...Array(N_SLIP).keys()]; for (let k = 0; k < 78; k++) { const j = k + Math.floor(r2() * (N_SLIP - k)); [ids[k], ids[j]] = [ids[j], ids[k]]; pick78[ids[k]] = true; } }

  // 낮의 자리(바닥의 칸)
  const GZ = -92;
  let G = [], cols = 24, rows = 10, PX = 0.62, PZ = 0.9;
  const flatQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  const layoutGrid = () => {
    cols = W.P ? 12 : 24; rows = Math.ceil(N_SLIP / cols);
    G = [];
    const r3 = mulberry32(5);
    for (let i = 0; i < N_SLIP; i++) {
      const c = i % cols, r = Math.floor(i / cols);
      const x = (c - (cols - 1) / 2) * PX, z = GZ + (r - (rows - 1) / 2) * PZ;
      const yaw = (r3() - 0.5) * 0.09;
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(flatQ);
      G.push({ p: new THREE.Vector3(x + (r3() - 0.5) * 0.03, 0.012 + r3() * 0.012, z + (r3() - 0.5) * 0.03), q, yaw });
    }
    W.GRID = { cols, rows, w: cols * PX, h: rows * PZ, z: GZ };
    // 고리(96초, 99초)
    W.RINGS = W.P
      ? { a: [0, -112.2], b: [0, -106.6], r: 2.05, w: 5.4, h: 10.6, z: -109.4 }
      : { a: [-3.0, -109], b: [3.0, -109], r: 2.3, w: 11.4, h: 5.6, z: -109 };
  };
  W.onLayout(layoutGrid);
  // 약 38시간: 226건을 획으로 늘어놓을 자리(맨 앞줄에서 보이는 너비에 맞춘다)
  let TALLY = { cols: 11, rows: 21, dx: 0.5, dz: 1.1, x0: -2.5, z0: -121 };
  W.onLayout(() => {
    const vis = 2 * 13 * Math.tan(((W.P ? 46 : 31) * Math.PI) / 360) * W.aspect;
    const room = vis * (W.P || W.narrow ? 0.84 : (W.free.x1 - W.free.x0) * 0.86);
    const cols = Math.max(6, Math.min(13, Math.floor(room / 0.5))), rows = Math.ceil(226 / cols);
    TALLY = { cols, rows, dx: 0.5, dz: 22 / (rows - 1), x0: -((cols - 1) * 0.5) / 2, z0: -121 };
  });

  /* ── 카메라 ── */
  W.onCamera((add, P) => {
    const g = W.GRID, rg = W.RINGS;
    add('cover', 0, [0, 2.2, 15], [0, P ? 1.75 : 1.5, 0], { fit: P ? [3.5, 10.6] : [16, 9.6], fov: P ? 42 : 30 });
    add('cover', 0.6, [0.4, 2.1, 12], [0, 1.7, 0], { fov: P ? 42 : 30 });
    add('wait', 0.0, [2.6, 2.3, 4.2], [-0.2, 1.9, -6], {});
    add('wait', 0.2, [1.5, 1.9, -1.6], [-0.42, 1.62, -9.2], { shift: W.shift(0.75) });
    add('wait', 0.42, [0.75, 1.72, -5.3], [-0.42, 1.6, -9.2], { shift: W.shift(0.8) });
    add('wait', 0.6, [0.55, 1.78, -5.9], [-0.42, 1.62, -9.2], { shift: W.shift(0.8) });
    add('wait', 0.78, [0.1, 2.9, -10.5], [0, 2.4, -34], { shift: W.shift(0.6) });
    add('wait', 1.0, [0, 6.2, -24], [0, 2.0, -62], { shift: W.shift(0.5) });
    add('count', 0.07, [0, 15, -64], [0, 0, g.z + 2], { shift: W.shift(0.6) });
    const fitG = P ? [g.w / 0.84, g.h / 0.46] : W.fitFree(g.w, g.h / 0.74), shG = P ? [0, 0.4] : W.shift(1.24);
    add('count', 0.17, [0, 20, g.z + 0.9], [0, 0, g.z], { fit: fitG, shift: shG });
    add('count', 0.5, [0, 20, g.z + 0.6], [0, 0, g.z], { fit: fitG.map((v) => v * 0.96), shift: shG });
    const fitR = P ? [rg.w / 0.8, rg.h / 0.52] : W.fitFree(rg.w, rg.h / 0.6);
    add('count', 0.585, [0, 20, rg.z + 0.7], [0, 0, rg.z], { fit: fitR, shift: W.shift(1.24) });
    add('count', 0.71, [0, 20, rg.z + 0.5], [0, 0, rg.z], { fit: fitR.map((v) => v * 0.97), shift: W.shift(1.24) });
    add('count', 0.8, [0, 3.4, -108], [0, 1.9, -150], { shift: W.shift(1.24) });
    add('count', 1.0, [0, 2.6, -113], [0, 2.1, -152], { shift: W.shift(1.24) });
  });

  /* ── 하늘빛 ── */
  W.envKey('cover', 0, 'night');
  W.envKey('wait', 0.97, 'night');
  W.envKey('count', 0.045, 'predawn');
  W.envKey('count', 0.1, 'dawn');
  W.envKey('count', 0.175, 'day');

  /* ── 움직임 ── */
  const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  const tiltQ = new THREE.Quaternion(), ax = new THREE.Vector3();
  let intro = 0;
  W.onUpdate((W, dt, time) => {
    const T = W.T, pw = W.p('wait'), pc = W.p('count');
    intro = Math.min(1, intro + dt / 2.6);
    // 표지
    const pcov = W.p('cover');
    const panelOn = T < W.t('wait', 0.5);
    panel.visible = panelOn;
    if (panelOn) {
      panelMat.uniforms.uReveal.value = smooth(sat(intro));
      const breathe = 0.94 + 0.06 * Math.sin(time * 0.8) + 0.02 * Math.sin(time * 5.3);
      const g = 1.5 * breathe * smooth(sat(intro * 1.4)) * (1 - sstep(0.25, 0.5, pw));
      panelMat.uniforms.uGlow.value = g;
      const r = W.rects[0];
      r.x = 0; r.y = PY; r.z = 0; r.hw = PW / 2; r.hh = PH / 2; r.i = g * 0.9; r.tex = 1; r.soft = 0.16; r.col = [1.0, 0.6, 0.24];
    }
    /* 약 38시간: 226건마다 처리 5분(짙은 획)과 복귀 5분(옅은 획)을 한 쌍씩 긋는다 */
    const ps = W.p('swap');
    if (pc > 0.745 && ps < 0.36) {
      const a = 1 - sstep(0.2, 0.34, ps), shown = range(pc, 0.755, 0.872) * 226;
      const { cols, dx, dz, x0, z0 } = TALLY;
      for (let i = 0; i < 226; i++) {
        const k = sat(shown - i); if (k <= 0) break;
        const c = i % cols, r = (i / cols) | 0;
        const x = x0 + c * dx + Math.sin(i * 12.9898) * 0.03, z = z0 - r * dz + Math.sin(i * 78.233) * 0.06;
        const len = 0.5 + 0.07 * Math.sin(i * 5.1), rot = Math.PI / 2 + Math.sin(i * 3.7) * 0.08;
        W.decals.flat(x - 0.075, z, (len / 2) * easeOutCubic(sat(k * 2)), 0.021, 0.004, 0.95 * a, 5, i * 1.37, 0.3, rot);
        if (k > 0.5) W.decals.flat(x + 0.075, z, (len / 2) * easeOutCubic(k * 2 - 1), 0.021, 0.004, 0.34 * a, 5, i * 2.11 + 40, 0.8, rot);
      }
    }
    // 쪽지
    const active = T < W.t('count', 0.95);
    slips.visible = active; streaks.visible = active && W.env.water > 0.02;
    if (!active) return;
    const arr = aI.array;
    const litN = Math.round(N_SLIP * easeOutCubic(range(pw, 0.70, 0.95)));
    const heroLit = sstep(0.12, 0.17, pw);      // 새벽 1시 반의 그 요청: 첫 대목에서 불이 켜진다
    const dayK = sstep(0.02, 0.13, pc);
    const pale = sstep(0.19, 0.23, pc) * (1 - sstep(0.37, 0.4, pc));
    const lift = sstep(0.385, 0.43, pc) * (1 - sstep(0.52, 0.56, pc));
    const gone = W.P ? sstep(0.52, 0.575, pc) : sstep(0.735, 0.8, pc);   // 세로 화면에서는 시계 장면 아래에 격자 윗줄이 남으므로 떠날 때 거둔다
    const cellsIn = range(pc, 0.02, 0.13), cellsOut = 1 - gone;
    const L = W.sun;
    for (let i = 0; i < N_SLIP; i++) {
      const f = F[i], g = G[i], rk = rank[i] / (N_SLIP - 1);
      const s0 = 0.035 + rk * 0.085;
      const m = easeInOutCubic(range(pc, s0, s0 + 0.075));
      // 밤: 천천히 떠다닌다
      const bob = Math.sin(time * 0.5 + seeds[i] * 40) * 0.06;
      v.copy(f.p); v.y += bob * (1 - m);
      q.copy(f.q);
      if (m > 0) {
        v.lerp(g.p, m); v.y += Math.sin(Math.PI * m) * (1.2 + seeds[i] * 1.4);
        q.slerp(g.q, smooth(m));
      }
      let k78 = 0, ang = 0;
      if (lift > 0 && pick78[i]) {
        // 아래 변을 축으로 일으켜 세운다
        k78 = smooth(sat(lift * 1.4 - seeds[i] * 0.4));
        ang = k78 * 0.8;
        const cy = Math.cos(g.yaw), sy = Math.sin(g.yaw), hz = SH / 2;
        tiltQ.setFromAxisAngle(ax.set(cy, 0, -sy), ang);
        q.copy(g.q).premultiply(tiltQ);
        v.set(g.p.x + hz * -sy * (Math.cos(ang) - 1), g.p.y + hz * Math.sin(ang) + 0.004, g.p.z + hz * -cy * (Math.cos(ang) - 1));
      }
      sc.set(SW, SH, 1);
      if (gone >= 1) sc.set(0, 0, 0);
      m4.compose(v, q, sc);
      slips.setMatrixAt(i, m4);
      // 불빛
      let lit = i === 0 ? heroLit : (rank[i] < litN ? sat((litN - rank[i]) / 6 + 0.25) : 0);
      const flick = 0.93 + 0.07 * Math.sin(time * (1.3 + seeds[i] * 2.2) + seeds[i] * 50);
      const glow = lit * f.glow * flick * (1 - dayK) * 1.9;
      const isPale = i >= 216 ? pale : 0;
      const ghost = (1 - sat(lit * 3)) * (1 - dayK) * lerp(0.86, 0.5, sstep(0.05, 0.4, pw)) * (i === 0 ? 0.35 : 1);
      arr[i * 4] = glow; arr[i * 4 + 1] = seeds[i]; const back = lift > 0 && !pick78[i] ? lift * 0.42 : 0;
      arr[i * 4 + 2] = 1 - isPale * 0.75; arr[i * 4 + 3] = Math.max(isPale * 0.5, gone, ghost, back);
      // 낮: 칸과 그림자
      if (m > 0.02 && gone < 1) {
        const op = m * (1 - gone);
        if (k78 > 0.01) {
          const cy = Math.cos(g.yaw), sy = Math.sin(g.yaw), hz = SH / 2, ca = Math.cos(ang), sa = Math.sin(ang);
          W.shadowQuad(v.x, v.y, v.z, (SW / 2) * cy, 0, -(SW / 2) * sy, hz * -sy * ca, hz * sa, hz * -cy * ca, 0.46 * op, 0.025);
        } else {
          W.shadowFlat(v.x, v.y, v.z, SW / 2, SH / 2, g.yaw, 0.5 * op * (1 - isPale * 0.5), 0.02);
          if (m > 0.9) W.decals.flat(v.x + 0.012, v.z - 0.016, SW / 2 + 0.012, SH / 2 + 0.012, 0.05, 0.34 * (m - 0.9) * 10 * (1 - gone) * (1 - isPale * 0.7), 0, 0, 0, g.yaw);
        }
      }
      const ck = sat(cellsIn * (N_SLIP + 30) / 30 - i / 30) * cellsOut;
      if (ck > 0) W.decals.flat(G[i].p.x, G[i].p.z, PX / 2 - 0.03, PZ / 2 - 0.03, 0.001, 0.8 * ck, 4, i, 0.016);
    }
    slips.instanceMatrix.needsUpdate = true; aI.needsUpdate = true;

    // 58%: 동료 216건 가운데 비개발 직군
    const g = W.GRID;
    const bar = sstep(0.24, 0.3, pc) * (1 - sstep(0.36, 0.385, pc));
    if (bar > 0) {
      const x0 = -g.w / 2 + 0.06, wAll = g.w - 0.12, zb = g.z + g.h / 2 + (W.P ? 0.42 : 0.5);
      W.decals.flat(x0 + wAll / 2, zb + 0.16, wAll / 2, 0.006, 0.001, 0.8 * bar, 3, 1);
      const wk = wAll * 0.58 * easeOutCubic(bar);
      W.decals.flat(x0 + wk / 2, zb, wk / 2, 0.085, 0.004, 0.95 * sat(bar * 3), 5, 3.3, 0.5);
    }

    // 고리: 96초와 99초
    const rg = W.RINGS;
    const rp = range(pc, 0.565, 0.665), rout = 1 - sstep(0.72, 0.76, pc);
    if (rp > 0 && rout > 0) {
      const ring = (cx, cz, n, prog, seed) => {
        const shown = prog * n;
        for (let i = 0; i < n; i++) {
          const k = sat(shown - i); if (k <= 0) break;
          const a = (i / n) * Math.PI * 2;
          const x = cx + Math.sin(a) * rg.r, z = cz - Math.cos(a) * rg.r;
          // 1초에 눈금 하나. 갈수록 먹이 마른다
          const len = 0.15 * (0.9 + 0.2 * Math.sin(i * 12.9898 + seed)), wid = 0.03;
          const sa = Math.sin(a), ca = Math.cos(a);
          W.decals.push(x, 0.005, z, sa * len, 0, -ca * len, ca * wid, 0, sa * wid, 0.004, 0.97 * k * rout, 5, i * 0.37 + seed, (i / n) * 0.75);
        }
      };
      ring(rg.a[0], rg.a[1], 96, sat(rp * 1.25), 1.7);
      ring(rg.b[0], rg.b[1], 99, sat(rp * 1.25 - 0.22), 5.1);
    }
    W.project(rg.a[0], 0, rg.a[1], 'ring96');
    W.project(rg.b[0], 0, rg.b[1], 'ring99');
  });
}
