// 정책 함수: 말은 보지 않고, 누가 언제 올렸는지만 본다
import * as THREE from 'three';
import { paperMaterial } from '../gfx.js';
import { Bars, Slips } from '../kit.js';
import { range, sstep, smooth, easeOutCubic, easeInOutCubic, easeInCubic, lerp, sat, damp } from '../util.js';

/** 쓰기 도구를 실행해도 되는지. 글의 내용은 받지 않는다 */
export function decideWrite({ agentPosted, humanAfterAgent, executed }) {
  if (!agentPosted) return { allow: false, cond: 1 };
  if (!humanAfterAgent) return { allow: false, cond: 2 };
  if (executed) return { allow: false, cond: 3 };
  return { allow: true, cond: 0 };
}
/** 스레드에서 코드가 남기는 정보: 누가 올렸는지와 순서 */
export function factsOf(msgs, executed) {
  const la = msgs.lastIndexOf('A'), lh = msgs.lastIndexOf('H');
  return { agentPosted: la >= 0, humanAfterAgent: la >= 0 && lh > la, executed };
}

export const GATE = { z: -153, w: 4.4, h: 4.6, top: 9.6 };

export function setupGate(W) {
  const { scene, tex } = W;
  const GZ = GATE.z, DW = GATE.w, DH = GATE.h, DY = DH / 2 + 0.05;

  /* ── 문틀과 문 ── */
  const frame = new Bars(scene, 8);
  const PX = DW / 2 + 0.13;
  frame.add([-PX, 0, GZ], [-PX, GATE.top, GZ], 0.2, 0.0);
  frame.add([PX, 0, GZ], [PX, GATE.top, GZ], 0.2, 0.08);
  frame.add([-PX - 0.4, GATE.top, GZ], [PX + 0.4, GATE.top, GZ], 0.22, 0.62);
  frame.add([-PX, DH + 0.2, GZ + 0.03], [PX, DH + 0.2, GZ + 0.03], 0.13, 0.5);
  frame.mat.uniforms.uSpan.value = 0.5;

  const leafMat = paperMaterial({ size: [DW, DH] });
  leafMat.uniforms.uGridA.value.set(6, 7, 0.9, 0.0);
  leafMat.uniforms.uCellBox.value.set(0.2925, 0.16, 0.11, 0.04);
  leafMat.uniforms.uTrans.value = 0.2;
  leafMat.uniforms.uTint.value.set(0.93, 0.895, 0.83);
  const leaf = new THREE.Mesh(new THREE.PlaneGeometry(DW, DH), leafMat);
  leaf.frustumCulled = false; leaf.visible = false;
  scene.add(leaf);
  const CELL_X = [-0.66, 0, 0.66], CELL_Y = 0.215 * DH + 0.05;

  /* ── 스레드: 사람의 글과 에이전트의 글 ── */
  const SW = 1.1, SH = 0.6, TZ = GZ + 2.0;
  const human = new Slips(scene, 6, { size: [SW, SH], scrib: tex.scrib });
  const agent = new Slips(scene, 4, { size: [SW, SH], scrib: tex.scrib, hole: [0.13, 0.5, 0.2] });
  const slots = Array.from({ length: 8 }, (_, i) => ({ a: 0, type: null, seed: 0.13 + i * 0.137, y: 0 }));

  // 도구 호출: 검은 패
  const cardMat = paperMaterial({ size: [0.46, 0.46] });
  cardMat.uniforms.uBright.value = 0.045; cardMat.uniforms.uGridA.value.set(1, 1, 2.4, 1); cardMat.uniforms.uTrans.value = 0;
  const card = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), cardMat);
  card.frustumCulled = false; card.visible = false;
  scene.add(card);

  // 실행 기록
  const LW = 0.52, LH = 1.5, LX = PX, LY = 2.7;
  const ledMat = paperMaterial({ size: [LW, LH] });
  ledMat.uniforms.uGridA.value.set(1, 5, 0.8, 0.5);
  ledMat.uniforms.uCellBox.value.set(0.5 - 0.085 * (LH / LW), 0.815, 0.17, 9);
  const ledger = new THREE.Mesh(new THREE.PlaneGeometry(LW, LH), ledMat);
  ledger.position.set(LX, LY, GZ + 0.14); ledger.rotation.y = -0.05; ledger.updateMatrixWorld();
  ledger.frustumCulled = false; ledger.visible = false;
  scene.add(ledger);

  /* ── 글과 단추 ── */
  const root = document.getElementById('gate');
  const lis = [...root.querySelectorAll('[data-cond]')];
  const buttons = [...root.querySelectorAll('.reply')];
  const says = [...root.querySelectorAll('[data-say]')];
  const sayBox = says[0]?.parentElement;
  const verdictEl = root.querySelector('.verdict');
  const st = { choices: [], auto: false, executed: false, call: null, c1: false, c3: false, clock: 0, lastP: -1, verdict: '', vT: -9, cells: [0, 0, 0], open: 0, stamp: 0, nudge: 0 };

  const setConds = (res, upto) => {
    lis.forEach((li, k) => {
      const n = k + 1;
      li.classList.toggle('met', !!res && n <= upto && (res.allow || n < res.cond));
      li.classList.toggle('block', !!res && !res.allow && n === res.cond && upto >= n);
    });
  };
  // 판정: '' | 'allow' | 'deny'. 화면에 찍는 글자는 지금 말(W.ui)을 따른다
  const setVerdict = (key) => {
    if (st.verdict === key) return;
    st.verdict = key; st.vT = st.clock;
    if (verdictEl) verdictEl.textContent = key ? W.ui[key] : '';
  };
  W.onLang(() => { if (verdictEl && st.verdict) verdictEl.textContent = W.ui[st.verdict]; });
  const startCall = (msgs, kind) => {
    const res = decideWrite(factsOf(msgs, st.executed));
    st.call = { t0: st.clock, res, kind, from: msgs.length, shown: 0, done: false };
    setConds(null, 0); setVerdict('');
  };
  const threadOf = (p) => {
    const m = [];
    if (p >= 0.15) m.push('H');
    if (p >= 0.4) m.push('A');
    for (const c of st.choices) { m.push('H'); if (c === 'edit') m.push('A'); }
    return m;
  };
  // 한 스레드에 다는 답글은 세 번까지. 마지막 자리는 승인하는 답글의 몫으로 남겨, 무엇을 고르든 승인하는 장면까지 이어지게 한다
  const MAX_SAY = 3;
  const full = (kind) => st.choices.includes('go') || st.choices.length >= (kind === 'go' ? MAX_SAY : MAX_SAY - 1);
  const markSay = () => {
    const last = st.choices[st.choices.length - 1];
    sayBox?.classList.toggle('said', st.choices.length > 0);
    says.forEach((s) => s.classList.toggle('on', s.dataset.say === last));
    buttons.forEach((b) => { const k = b.dataset.reply; b.classList.toggle('on', st.choices.includes(k)); b.disabled = full(k) || (k === 'edit' && st.choices.includes('edit')); });
    // 자판 초점이 놓인 단추가 꺼졌으면(직접 골랐든, 승인 답글이 저절로 달렸든) 초점을 남은 단추로 옮기거나 푼다
    const a = document.activeElement;
    if (a && a.disabled && buttons.includes(a)) { const next = buttons.find((x) => !x.disabled); if (next) next.focus({ preventScroll: true }); else a.blur(); }
  };
  const choose = (kind, auto = false) => {
    if (full(kind)) return;
    if (kind === 'edit' && st.choices.includes('edit')) return;
    st.choices.push(kind); st.auto = auto;
    markSay();
    W.audio?.hit('slip');
    if (kind === 'go') st.pending = st.clock + (auto ? 0.25 : 0.7);
  };
  buttons.forEach((b) => b.addEventListener('click', (ev) => {
    if (ev.detail) b.blur();      // 마우스나 손가락으로 누른 뒤에는 자판 초점을 남기지 않는다(스페이스로 다음 대목에 갈 수 있게)
    const p = W.p('gate');
    if (p > 0.46 && p < 0.7) choose(b.dataset.reply);      // 자판으로 누른 단추가 꺼지면 markSay 가 초점을 옮긴다
  }));
  // 답글을 고르는 대목은 두 번 멈춘다. 이미 승인하는 답글을 골랐으면, 승인 답글이 저절로 달리는 둘째 자리는 건너뛴다
  const autoStop = W.dir.stops.find((s) => s.el === sayBox?.closest('.beat') && s.k === 1);
  if (autoStop) autoStop.skip = () => st.choices.includes('go');

  /* ── 카메라와 빛 ── */
  W.onCamera((add, P) => {
    const wide = !P && !W.narrow, dx = wide ? 0.3 : 0;      // 넓은 화면에서는 문과 실행 기록을 글 옆 빈자리 가운데에 둔다
    const fit = P ? [5.6, 8.4] : wide ? W.fitFree(5.7, 5.9) : W.fitFree(5.7, 5.9 / 0.66), sh = P ? [0, lerp(0.17, 0.05, sat((W.aspect - 0.62) / 0.13))] : W.narrow ? [0, 0.1] : W.shift(1.24);   // 좁은 화면에서는 조건 목록 아래로 문을 내린다
    add('gate', 0.1, [-0.3 + dx, 2.4, -142.4], [-0.3 + dx, 2.4, GZ], { fit, shift: sh });
    add('gate', 0.4, [-0.5 + dx, 2.4, -142.7], [-0.4 + dx, 2.4, GZ], { fit, shift: sh });
    add('gate', 0.66, [-0.3 + dx, 2.4, -142.4], [-0.3 + dx, 2.4, GZ], { fit, shift: sh });
    add('gate', 0.73, [-4.6, 2.6, -145.4], [0.1, 2.4, GZ], { fit, shift: sh });
    add('gate', 0.79, [-4.8, 2.6, -145.6], [0.1, 2.4, GZ], { fit, shift: sh });
    add('gate', 0.86, [-0.5 + dx, 2.4, -142.7], [-0.4 + dx, 2.4, GZ], { fit, shift: sh });
    add('gate', 0.93, [-0.3 + dx, 2.5, -142.4], [-0.3 + dx, 2.6, GZ], { fit, shift: sh });
    add('gate', 0.96, [-0.3 + dx, 2.6, -142.3], [-0.3 + dx, 2.7, GZ], { fit, shift: sh });
    add('gate', 1.0, [0, 11.8, -149.5], [0, 3.2, -180], { shift: W.shift(0.5) });
  });
  W.envKey('rule', 0.08, 'day');
  W.envKey('rule', 0.4, 'day', { az: -30, el: 27 });
  W.envKey('gate', 0.92, 'day', { az: -30, el: 27 });

  /* ── 움직임 ── */
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
  W.onUpdate((W, dt, time) => {
    const pr = W.p('rule'), p = W.p('gate'), pd = W.p('doors');
    const on = pr > 0 && pd < 0.03;      // 카메라가 문 위로 넘어가 문이 화면 아래로 빠지면 거둔다(뒤로 물러설 때 다시 걸리지 않게)
    st.clock += dt;

    // 문틀이 서고 문이 내려온다
    frame.grow = lerp(-0.05, 1.3, range(pr, 0.08, 0.25));
    frame.mesh.visible = pr > 0.07 && pd < 0.03;
    if (frame.mesh.visible) frame.shadows(W, 0.5);
    const drop = easeOutCubic(range(pr, 0.17, 0.29));
    leaf.visible = pr > 0.17 && pd < 0.03;
    ledger.visible = on && p > 0.55;
    if (!leaf.visible) { human.mesh.visible = agent.mesh.visible = card.visible = false; return; }
    leafMat.uniforms.uGridA.value.w = 0.3 * sstep(0.49, 0.62, pr);

    /* 대목이 지나가며 일어나는 일 */
    if (p < 0.46 && st.choices.length) { st.choices = []; st.executed = false; st.pending = 0; markSay(); }
    if (p < 0.46) st.executed = false;
    if (p >= 0.62 && !st.choices.includes('go')) {
      choose('go', true);
      if (p > 0.72) { st.executed = true; st.pending = 0; }   // 건너뛰어 온 경우
    }
    const msgs = on && p > 0 ? threadOf(p) : [];
    if (st.pending && st.clock >= st.pending) { st.pending = 0; startCall(msgs, 'go'); }
    if (p >= 0.27 && p < 0.38) { if (!st.c1) { st.c1 = true; startCall(msgs, 'first'); } } else { if (st.c1 && st.call?.kind === 'first') { st.call = null; setConds(null, 0); setVerdict(''); } st.c1 = false; }
    if (p >= 0.82 && p < 0.935) { if (!st.c3) { st.c3 = true; st.executed = true; startCall(msgs, 'retry'); } } else { if (st.c3 && st.call?.kind === 'retry') { st.call = null; setConds(null, 0); setVerdict(''); } st.c3 = false; }
    if (st.call?.kind === 'go' && p < 0.46) { st.call = null; setConds(null, 0); setVerdict(''); }
    if (!on || p < 0.1 || p > 0.955) { if (st.verdict) setVerdict(''); if (st.call) { st.call = null; setConds(null, 0); } }

    /* 도구 호출 한 번의 흐름 */
    let cardOn = false, target = 0, cellT = [0, 0, 0], stampT = st.executed ? 1 : 0;
    const c = st.call;
    const n = msgs.length;
    const pitch = Math.min(0.74, 3.3 / Math.max(1, n));
    const yOf = (i) => 4.0 - i * pitch;
    if (c) {
      const t = st.clock - c.t0, res = c.res;
      const nEval = res.allow ? 3 : res.cond;
      const tv = 0.7 + nEval * 0.28;
      const shown = Math.min(nEval, Math.floor((t - 0.7) / 0.28) + 1);
      if (t > 0.7 && shown !== c.shown) {
        c.shown = shown; setConds(res, shown);
        const failing = !res.allow && shown === res.cond;
        W.audio?.hit(failing ? 'deny' : 'tick');
        if (failing) { st.nudge = 1; W.shake = Math.max(W.shake, 0.35); }
      }
      for (let k = 0; k < 3; k++) cellT[k] = (res.allow || k + 1 < res.cond) && k < shown ? 1 : 0;
      if (t > tv && !c.done) {
        c.done = true; setVerdict(res.allow ? 'allow' : 'deny');
        if (res.allow) { st.executed = true; W.audio?.hit('allow'); }
      }
      const hold = res.allow ? 3.4 : 2.6;
      if (t > tv + hold) { cellT = [0, 0, 0]; if (t > tv + hold + 0.5 && c.kind !== 'retry' && c.kind !== 'first') { setConds(null, 0); } }
      if (t > tv + hold + 0.2 && c.kind === 'go') setVerdict('');
      if (res.allow) { target = t > tv + 0.15 && t < tv + 2.7 ? 1 : 0; stampT = t > tv + 0.75 ? 1 : 0; if (t > tv + 0.75 && !c.stamped) { c.stamped = true; W.audio?.hit('seal'); } }
      // 패의 길
      const sx = -0.95, sy = yOf(c.from) + 0.02, sz = TZ;
      const tx = res.allow ? 0 : CELL_X[res.cond - 1], ty = CELL_Y + 0.72, tz = GZ + 0.34;
      const fly = easeInOutCubic(sat(t / 0.62));
      v.set(lerp(sx, tx, fly), lerp(sy, ty, fly) + Math.sin(fly * Math.PI) * 0.35, lerp(sz, tz, fly));
      let rx = 0, rz = (1 - fly) * 0.5, mist = 1 - sat(t / 0.18);
      if (t > tv) {
        const u = t - tv;
        if (res.allow) {
          const go = easeInCubic(sat((u - 0.5) / 1.1));
          v.z = lerp(tz, GZ - 5, go); v.y = lerp(ty, 1.5, go); mist = sat((u - 1.1) / 0.5);
        } else {
          const fall = sat(u / 0.7), f2 = fall * fall;
          v.z = tz + easeOutCubic(fall) * 0.7; v.y = Math.max(0.03, ty - f2 * (ty - 0.03)); rx = -smooth(fall) * 1.5; rz = fall * 0.6;
          mist = sat((u - 1.5) / 0.9);
        }
      }
      cardOn = mist < 0.99;
      if (cardOn) {
        e.set(rx, 0.08, rz); card.quaternion.setFromEuler(e); card.position.copy(v); card.updateMatrixWorld();
        cardMat.uniforms.uMist.value = mist;
        W.shadowOnZ(GZ, v.x, v.y, v.z, 0.23, 0, 0, 0, 0.23 * Math.cos(rx), 0, 0.5 * (1 - mist) * (1 - st.open), 0.02);
      }
    }
    card.visible = cardOn;

    // 문: 허용되면 올라간다
    st.open = damp(st.open, target, target ? 3.2 : 2.2, dt);
    st.nudge = Math.max(0, st.nudge - dt * 2.4);
    const up = smooth(sat(st.open)) * 3.95 + (1 - drop) * (DH + 0.3);
    leaf.position.set(Math.sin(st.clock * 46) * 0.035 * st.nudge, DY + up, GZ); leaf.updateMatrixWorld();
    const cu = leafMat.uniforms.uCells.value;
    for (let k = 0; k < 3; k++) st.cells[k] = damp(st.cells[k], cellT[k], 7, dt);
    cu.set(st.cells[0], st.cells[1], st.cells[2]);
    leafMat.uniforms.uCellBox.value.z = p > 0.11 && on ? 0.11 : 0;
    st.stamp = damp(st.stamp, stampT, 9, dt);
    ledMat.uniforms.uCells.value.x = st.stamp;

    // 스레드의 글
    human.mesh.visible = agent.mesh.visible = on;
    let hi = 0, ai = 0;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i], type = i < n ? msgs[i] : null;
      if (type && s.type !== type) { s.type = type; s.a = Math.min(s.a, 0.02); if (st.lastP >= 0 && Math.abs(p - st.lastP) < 0.1) W.audio?.hit('slip'); }
      s.a = damp(s.a, type ? 1 : 0, type ? 5 : 9, dt);
      if (s.a < 0.01) { if (!type) s.type = null; continue; }
      const a = easeOutCubic(s.a), isA = s.type === 'A';
      s.y = damp(s.y || yOf(i), yOf(i), 6, dt);
      const x = isA ? -0.95 : -1.3;
      v.set(x + Math.sin(time * 0.5 + i) * 0.012, s.y + (1 - a) * 0.35 + Math.sin(time * 0.6 + i * 1.7) * 0.012, TZ + (1 - a) * 1.4);
      e.set((1 - a) * -0.5, (isA ? -0.07 : 0.06) + Math.sin(time * 0.4 + i) * 0.015, (s.seed - 0.5) * 0.05); q.setFromEuler(e);
      const grp = isA ? agent : human, k = isA ? ai++ : hi++;
      if (k < grp.cap) grp.set(k, v, q, { seed: s.seed, tone: 1, mist: 1 - a });
      const hole = isA ? 0.2 * SH : 0;
      W.shadowOnZ(GZ, v.x, v.y, v.z, SW / 2, 0, 0, 0, SH / 2, 0, 0.5 * a * (1 - sat(st.open * 3)) * drop, 0.022, hole, (0.13 - 0.5) * SW, 0);
      W.shadowQuad(v.x, v.y, v.z, SW / 2, 0, 0, 0, SH / 2, 0, 0.22 * a, 0.06);
    }
    for (let k = hi; k < human.cap; k++) human.hide(k);
    for (let k = ai; k < agent.cap; k++) agent.hide(k);
    human.commit(); agent.commit();

    // 판정 도장과 이름표
    const va = W.project(0, CELL_Y + 1.5, GZ + 0.1, 'verdict');
    if (verdictEl) {
      const age = st.clock - st.vT, o = st.verdict ? sat(age / 0.08) : 0;
      const sc = st.verdict ? 1 + 0.9 * Math.pow(1 - sat(age / 0.22), 3) : 1;
      if (o !== st.vo || sc !== st.vs) { st.vo = o; st.vs = sc; verdictEl.style.setProperty('--o', o.toFixed(2)); verdictEl.style.setProperty('--s', sc.toFixed(3)); }
      va.on = va.on && o > 0;
    }
    W.project(LX - LW / 2 - 0.13, LY + LH / 2 - 0.14, GZ + 0.12, 'ledger');      // 붉은 기둥 위가 아니라 그 옆 문짝 쪽에 이름을 둔다. 이름의 오른쪽 끝을 이 점에 맞춘다(말이 길어져도 기록 쪽으로 넘어가지 않게)
    st.lastP = p;
  });
}
