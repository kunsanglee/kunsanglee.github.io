// 부르지 않은 메시지에 먼저 답하기 · 마치며
import * as THREE from 'three';
import { paperMaterial, pointsMaterial } from '../gfx.js';
import { Bars, Slips, streaksFor } from '../kit.js';
import { mulberry32, range, sstep, lerp, sat, damp } from '../util.js';

export function setupFirst(W) {
  const { scene, tex } = W;
  const QZ = -298, N = 64, SCRIPTED = 4;
  const Z_IN = QZ + 19, Z_LEN = 38;                 // 글은 보는 쪽에서 먼 쪽으로 흘러간다
  const rnd = mulberry32(930);

  /* ── 채널에 흘러가는 글 ── */
  const stream = new Slips(scene, N, { size: [0.5, 0.72], scrib: tex.scrib });
  stream.mat.uniforms.uGlowShape.value = 2.2;
  const streaks = streaksFor(scene, stream, 0.5);

  // 코드가 보는 조건 다섯: 붉은 틀 다섯 개를 모두 지난 글만 채널 세션으로 넘어간다
  const HX = [-1.3, 1.3], HY = [0.75, 3.05], HZ = [4.6, 3.45, 2.3, 1.15, 0].map((d) => QZ + d);
  const hoops = new Bars(scene, 20);
  HZ.forEach((z, k) => {
    const b = k * 0.2;
    hoops.add([HX[0], HY[0], z], [HX[0], HY[1], z], 0.055, b);
    hoops.add([HX[0], HY[1], z], [HX[1], HY[1], z], 0.055, b + 0.04);
    hoops.add([HX[1], HY[1], z], [HX[1], HY[0], z], 0.055, b + 0.08);
    hoops.add([HX[1], HY[0], z], [HX[0], HY[0], z], 0.055, b + 0.12);
  });
  hoops.mat.uniforms.uSpan.value = 0.2;
  hoops.mat.uniforms.uEmit.value = 0.55;

  // 채널 세션: 틀을 지난 글을 한 장씩 읽는 창. 여기서 정하는 것은 답을 달지 말지 하나뿐이다
  const WX = 0.05, WY = 1.95, EZ = QZ - 3;
  const mkPoints = (pos, aI, col) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aI', new THREE.BufferAttribute(new Float32Array(aI), 4));
    const m = pointsMaterial();
    m.uniforms.uBob.value = 0; m.uniforms.uSeq.value = 1; m.uniforms.uCol.value.set(col[0], col[1], col[2]);
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 23; pts.visible = false;
    scene.add(pts);
    return pts;
  };
  const wp = [], wa = [];
  {
    const hw = 0.38, hh = 0.52, arm = 0.18, n = 6;
    [[-1, 1], [1, 1], [1, -1], [-1, -1]].forEach(([sx, sy], c) => {
      for (let i = 0; i <= n; i++) { wp.push(WX + sx * (hw - (arm * i) / n), WY + sy * hh, EZ); wa.push(rnd(), 1, 0.03, (c + (i / n) * 0.45) / 4); }
      for (let i = 1; i <= n; i++) { wp.push(WX + sx * hw, WY + sy * (hh - (arm * i) / n), EZ); wa.push(rnd(), 1, 0.03, (c + 0.45 + (i / n) * 0.45) / 4); }
    });
  }
  const win = mkPoints(wp, wa, [1.7, 0.98, 0.44]);

  // 글이 지나는 자리
  const T_READ = 0.765, T_LIT = 0.8;
  const scripted = [
    { x: WX, y: WY },                                   // 9월 말의 그 글
    { x: -0.85, y: 2.55, t: 0.52, lit: 0.965 },
    { x: 1.0, y: 2.5, t: 0.57, lit: 0.94 },
    { x: 0.62, y: 1.55, t: 0.62, lit: 0.915 },
  ];
  const clear = (x, y) => scripted.every((s) => !(Math.abs(x - s.x) < 0.52 && y > s.y - 1.3 && y < s.y + 0.6));
  const lanes = [];
  for (let i = 0; i < N; i++) {
    let inside = false, x, y;
    if (i < SCRIPTED) { inside = true; x = scripted[i].x; y = scripted[i].y; }
    else if (rnd() < 0.2) {
      inside = true;
      let guard = 0;
      do { x = lerp(HX[0] + 0.35, HX[1] - 0.35, rnd()); y = lerp(HY[0] + 0.5, HY[1] - 0.5, rnd()); } while (!clear(x, y) && guard++ < 40);
    } else {
      do { x = -6.6 + rnd() * 12.4; y = 0.7 + rnd() * 3.8; } while (x > HX[0] - 0.5 && x < HX[1] + 0.5 && y > HY[0] - 0.45 && y < HY[1] + 0.45);
    }
    lanes.push({ inside, x, y, ph: rnd(), sp: 0.7 + rnd() * 0.5, seed: rnd(), yaw: (rnd() - 0.5) * 0.6 });
  }

  // 에이전트가 단 답(불이 켜진 쪽지)
  const replies = new Slips(scene, SCRIPTED, { size: [0.5, 0.5], scrib: tex.scrib, hole: [0.16, 0.5, 0.17] });
  replies.mat.uniforms.uGlowShape.value = 2.0;
  const rStreaks = streaksFor(scene, replies, 0.6);
  const rOn = [0, 0, 0, 0];

  // 1분 30초: 눈금 아흔 개
  const R90 = 0.46, rp = [], ra = [];
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    rp.push(Math.sin(a) * R90, Math.cos(a) * R90, 0);
    ra.push((i * 0.618) % 1, 1, i % 30 === 0 ? 0.05 : 0.028, i / 90);
  }
  const ring = mkPoints(rp, ra, [1.8, 1.0, 0.44]);

  /* ── 마치며: 처음의 그 한 장 ── */
  const CZ = -346, PW = W.PANEL.w, PH = W.PANEL.h, PY = PH / 2 + 0.06;
  const pMat = paperMaterial({ art: W.coverTex, size: [PW, PH] });
  pMat.uniforms.uGlowShape.value = 0.9; pMat.uniforms.uInk.value = 5.0;
  pMat.uniforms.uRedGlow = W.panelMat.uniforms.uRedGlow;      // 표지의 판과 같은 값을 함께 쓴다(말에 따라 달라진다)
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH, 2, 6), pMat);
  panel.position.set(0, PY, CZ); panel.updateMatrixWorld(); panel.frustumCulled = false; panel.visible = false;
  scene.add(panel);

  // 그 글은 다른 글과 같은 빠르기로 흘러오다가 읽히는 동안 느려지고, 답이 달린 뒤 다시 흘러간다
  const soft = (x) => 0.5 * (x + Math.sqrt(x * x + 0.0004));
  const heroD = (p) => { const u = p - T_READ; return 7 * u - 9 * soft(-u) + 33 * soft(p - 0.885); };

  W.onCamera((add, P) => {
    const sh = W.shift(1);
    add('first', 0.05, [-2.4, 2.6, QZ + 21], [0.4, 1.9, QZ - 3], { fit: P ? [6, 10] : null, shift: sh });
    add('first', 0.2, [-1.9, 2.0, QZ + 17.5], [0.3, 1.9, QZ - 5], { fit: P ? [6, 10] : null, shift: sh });
    add('first', 0.37, [-4.8, 3.3, QZ + 13.6], [0.1, 1.9, QZ + 2.3], { fit: P ? [5.2, 9] : null, shift: sh });
    add('first', 0.52, [-3.9, 2.6, QZ + 11], [0, 1.9, EZ + 0.5], { fit: P ? [5.2, 9] : null, shift: sh });
    add('first', 0.67, [-2.6, 2.2, QZ + 8.6], [0, 1.9, EZ], { fit: P ? [4.6, 9] : null, shift: sh });
    add('first', 0.775, [-0.12, 1.74, EZ + 4.8], [0.04, 1.58, EZ - 0.3], { fit: P ? [1.5, 3.1] : null, shift: sh });
    add('first', 0.885, [-0.1, 1.76, EZ + 4.6], [0.06, 1.58, EZ - 1.0], { fit: P ? [1.5, 3.1] : null, shift: sh });
    add('first', 0.96, [-0.25, 2.5, EZ + 3.2], [0.1, 1.1, EZ - 6], { fit: P ? [2.6, 5] : null, shift: sh });
    add('first', 1.0, [-0.3, 2.45, EZ + 1.2], [0, 1.5, EZ - 14], { shift: W.shift(0.9) });
    add('coda', 0.07, [-3.4, 2.9, EZ - 6.5], [0, 2.3, CZ], { shift: W.shift(0.85) });      // 불빛을 곁에 두고 마지막 한 장 쪽으로 돌아선다
    add('coda', 0.2, [-1.2, 2.3, CZ + 33], [0, 2.5, CZ], { shift: W.shift(0.85) });
    add('coda', 0.62, [-0.6, 2.2, CZ + 20], [0, 2.3, CZ], { shift: W.shift(0.85) });
    add('coda', 0.86, [0, 2.2, CZ + 15], [0, P ? 1.75 : 1.5, CZ], { fit: P ? [3.5, 10.6] : [16, 9.6], fov: P ? 42 : 30 });
    // 좁은 화면에서는 마지막 대목(만든 사람)의 글이 화면 아래 절반을 쓴다. 불빛을 조금 물리고 위로 올려 글과 겹치지 않게 한다
    const up = P ? 0.2275 : W.narrow ? 0.2 : 0;
    add('coda', 0.945, [0, 2.2, CZ + 15], [0, P ? 1.75 : 1.5, CZ], { fit: P ? [3.5, 11.6] : [15.8, 9.5], fov: P ? 42 : 30, shift: [0, up] });
    add('coda', 1.0, [0, 2.2, CZ + 15], [0, P ? 1.75 : 1.5, CZ], { fit: P ? [3.5, 11.5] : [15.6, 9.4], fov: P ? 42 : 30, shift: [0, up] });
  });
  W.envKey('first', 0.05, 'bluehour');
  W.envKey('first', 0.2, 'night', { fogDen: 0.016 });
  W.envKey('coda', 0.3, 'night', { fogDen: 0.016 });
  W.envKey('coda', 1.0, 'night');

  const v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
  let lastP = 0;
  W.onUpdate((W, dt, time) => {
    const p = W.p('first'), pc = W.p('coda'), pm = W.p('memory');
    const on = pm > 0.9 && pc < 0.6;
    stream.mesh.visible = replies.mesh.visible = on;
    streaks.visible = rStreaks.visible = on && W.env.water > 0.02;
    hoops.mesh.visible = on;
    win.visible = ring.visible = false;
    panel.visible = pc > 0;

    if (on) {
      const leave = sstep(0.0, 0.13, pc), live = sstep(-0.1, 0.06, p) * (1 - leave);
      const lit4 = sstep(-0.1, 0.06, p) * (pc < 0.3 ? 1 : 0), ps = Math.min(p, 1);    // 켜진 불은 꺼지지 않는다. 화면이 다음 장면으로 돌아설 뿐이다
      const camZ = W.camera.position.z, near = (z) => sstep(2.4, 5.0, camZ - z), near2 = (z) => sstep(1.6, 3.4, camZ - z);
      hoops.grow = sstep(0.3, 0.43, p) * 1.5 - 0.05;
      hoops.mat.uniforms.uMist.value = leave;
      const sc = (W.h * W.gfx.dpr * W.gfx.scale) / (2 * Math.tan((W.camera.fov * Math.PI) / 360));
      const drawn = range(p, 0.455, 0.5), reading = sstep(0.47, 0.51, p) * (1 - leave);
      const funnel = (z) => (1 - sstep(0.5, 2.6, Math.abs(z - EZ))) * reading;      // 창 앞에서 한 줄로 모인다
      const readAt = (z) => (1 - sstep(0.12, 0.9, Math.abs(z - EZ + 0.15))) * reading;
      const clock = time * 0.01 + p * 0.5;      // 머물러 있을 때도 글은 천천히 흘러간다
      const hz = EZ - heroD(ps);
      const alone = sstep(0.69, 0.75, p);                                            // 그 글부터는 뒤따르는 글을 비운다

      // 흘러가는 글. 틀 밖을 지나는 글은 모델에 가지 않는다
      for (let i = SCRIPTED; i < N; i++) {
        const L = lanes[i];
        const s = (L.ph + clock * L.sp) % 1;
        const z = Z_IN - s * Z_LEN;
        let vis = Math.min(sat(s * 8), sat((1 - s) * 8)) * live * near(z), x = L.x, y = L.y, read = 0;
        if (L.inside) {
          const f = funnel(z);
          x = lerp(x, WX, f); y = lerp(y, WY, f); read = readAt(z);
          vis *= 1 - alone * (1 - sstep(1.5, 3.2, hz - z));
        }
        if (vis < 0.03) { stream.hide(i); continue; }
        v.set(x, y + Math.sin(time * 0.5 + i) * 0.05, z);
        e.set(0, L.yaw * 0.5, (L.seed - 0.5) * 0.12); q.setFromEuler(e);
        stream.set(i, v, q, { glow: read * 0.4, seed: L.seed, tone: 1, mist: Math.max(1 - vis, lerp(0.6, 0.14, read)) });
      }

      // 9월 말: 부르지 않은 메시지에 1분 30초 뒤 먼저 단 답
      {
        const a = lit4 * near2(hz), lit = sstep(T_LIT, T_LIT + 0.014, p);
        const read = sstep(-0.75, -0.1, hz < EZ ? 0 : -(hz - EZ)) * reading;
        const hy = WY + Math.sin(time * 0.5) * 0.03;
        if (a < 0.03) { stream.hide(0); replies.hide(0); rOn[0] = 0; }
        else {
          v.set(WX, hy, hz); e.set(0, 0.1, 0.025); q.setFromEuler(e);
          stream.set(0, v, q, { glow: (0.36 * read * (1 - 0.4 * lit) + 0.16 * lit) * a, seed: lanes[0].seed, tone: 1, mist: Math.max(1 - a, lerp(0.55, 0.05, Math.max(read, lit))) });
          rOn[0] = lit * a;
          const rx = WX + 0.04, ry = hy - 0.74, rz = hz + 0.05;
          const ringA = a * sstep(T_READ, T_READ + 0.008, p) * (1 - sstep(0.845, 0.885, p));
          if (ringA > 0.01) {
            ring.visible = true; ring.position.set(rx, ry, rz + 0.03); ring.rotation.y = 0.1; ring.updateMatrixWorld();
            const ru = ring.material.uniforms; ru.uScale.value = sc; ru.uAppear.value = range(p, T_READ + 0.004, T_LIT) * 0.9999; ru.uFade.value = ringA * 1.2;
          }
          if (W.P) W.project(rx + R90 * 0.707 + 0.27, ry + R90 * 0.707 + 0.12, rz, 'r90');   // 세로 화면: 고리 오른쪽에 자리가 없어 고리의 오른쪽 위 밖에 둔다
          else W.project(rx + R90 + 0.22, ry, rz, 'r90');
          if (lastP < T_LIT && p >= T_LIT && p - lastP < 0.1) W.audio?.hit('lantern');
          if (rOn[0] > 0.01) {
            const glow = rOn[0] * 2.4 * (0.94 + 0.06 * Math.sin(time * 2.1));
            v.set(rx, ry, rz); e.set(0, 0.1, -0.035); q.setFromEuler(e);
            replies.set(0, v, q, { glow, seed: 0.5, tone: 1, mist: 1 - rOn[0], scale: lerp(0.88, 1, rOn[0]) });
            const r = W.rects[2];
            r.x = rx; r.y = ry; r.z = rz; r.hw = 0.25; r.hh = 0.25; r.i = glow * 0.5; r.tex = 0; r.soft = 0.5; r.col = [1.0, 0.6, 0.24];
          } else replies.hide(0);
        }
      }
      // 먼저 지나간 글에도 답이 달린다. 불빛이 물길을 따라 켜진다
      for (let k = 1; k < SCRIPTED; k++) {
        const S = scripted[k], L = lanes[k];
        const z = EZ - (ps - S.t) * 20, a = lit4 * near2(z) * sat((Z_IN - z) * 0.5), f = funnel(z), read = readAt(z);
        const want = p >= S.lit ? 1 : 0;
        if (lastP < S.lit && p >= S.lit && p - lastP < 0.1) W.audio?.hit('lantern');
        rOn[k] = W.still ? want : damp(rOn[k], want, want ? 4 : 10, dt);
        if (a < 0.03) { stream.hide(k); replies.hide(k); continue; }
        const x = lerp(S.x, WX, f), y = lerp(S.y, WY, f) + Math.sin(time * 0.5 + k * 1.7) * 0.03;
        v.set(x, y, z); e.set(0, L.yaw * 0.4, 0.02); q.setFromEuler(e);
        stream.set(k, v, q, { glow: (0.36 * read + 0.16 * rOn[k]) * a, seed: L.seed, tone: 1, mist: Math.max(1 - a, lerp(0.55, 0.06, Math.max(read, rOn[k]))) });
        const g = rOn[k] * a;
        if (g > 0.01) {
          v.set(x + 0.04, y - 0.74, z + 0.05); e.set(0, L.yaw * 0.4, -0.035); q.setFromEuler(e);
          replies.set(k, v, q, { glow: g * 2.3 * (0.94 + 0.06 * Math.sin(time * 2.1 + k)), seed: 0.5 + k * 0.13, tone: 1, mist: 1 - g, scale: lerp(0.88, 1, rOn[k]) });
        } else replies.hide(k);
      }
      // 채널 세션의 창
      const winA = live * sstep(2.2, 4.2, camZ - EZ) * (1 - 0.8 * sstep(T_READ, T_READ + 0.02, p));
      if (drawn > 0.001 && winA > 0.01) {
        win.visible = true;
        const wu = win.material.uniforms; wu.uScale.value = sc; wu.uAppear.value = drawn * 0.9999; wu.uFade.value = winA;
      }
      stream.commit(); replies.commit();
    }

    // 마지막 한 장
    if (panel.visible) {
      const g = 1.5 * (0.94 + 0.06 * Math.sin(time * 0.8)) * sstep(0, 0.3, pc);
      pMat.uniforms.uGlow.value = g; pMat.uniforms.uReveal.value = 1;
      const r = W.rects[1];
      r.x = 0; r.y = PY; r.z = CZ; r.hw = PW / 2; r.hh = PH / 2; r.i = g * 0.9; r.tex = 1; r.soft = 0.16; r.col = [1.0, 0.6, 0.24];
    }
    lastP = p;
  });
}
