// 맡길 수 있게 된 일 · 코딩 에이전트가 고쳐도 구조가 깨지지 않게
import * as THREE from 'three';
import { U, paperMaterial, solidMaterial } from '../gfx.js';
import { Bars, Slips } from '../kit.js';
import { mulberry32, range, sstep, smooth, easeOutCubic, easeInOutCubic, lerp, sat, damp, bell } from '../util.js';

export function setupDoors(W) {
  const { scene, tex } = W;
  const INK = [0.03, 0.031, 0.038];
  const RED = [U.uRedCol.value.x, U.uRedCol.value.y, U.uRedCol.value.z];
  const D = W.decals;
  const outline = (x, z, hx, hz, w, op, seed = 0) => D.flat(x, z, hx, hz, 0.001, op, 4, seed, w);
  const inkSq = (x, z, h, op, seed = 0) => D.flat(x, z, h, h, 0.002, op, 2, seed);
  const stroke = (x, z, len, wid, op, seed = 0, dry = 0.4, rot = 0) => D.flat(x, z, len / 2, wid / 2, 0.004, op, 5, seed, dry, rot);
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), eF = new THREE.Euler(0, 0, 0, 'YXZ');   // eF: 바닥에 눕힌 쪽지(도는 순서가 다르다)
  const flatQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));

  const slipsH = new Slips(scene, 28, { size: [0.56, 0.38], scrib: tex.scrib });
  const slipsA = new Slips(scene, 3, { size: [0.56, 0.38], scrib: tex.scrib, hole: [0.14, 0.5, 0.22] });

  const box = (color, gloss = 0.35) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), solidMaterial(color, gloss)); m.frustumCulled = false; m.visible = false; scene.add(m); return m; };

  /* ── 운영 DB: 말뜻이 아니라 예상 비용을 본다 ── */
  const Z1 = -167, LX = [-1.2, 0.6, 2.4, 4.2], HL = 0.9;
  const b1 = new Bars(scene, 24);
  for (let i = 0; i <= 4; i++) { const x = LX[0] - HL + i * 1.8; b1.add([x, 0, Z1], [x, 2.4, Z1], 0.1, 0); }
  b1.add([LX[0] - HL - 0.2, 2.4, Z1], [LX[3] + HL + 0.2, 2.4, Z1], 0.11, 0);
  for (const li of [0, 3]) for (let k = 0; k < 5; k++) b1.add([LX[li] - HL, 0.22 + k * 0.42, Z1], [LX[li] + HL, 0.22 + k * 0.42, Z1], 0.05, 0);
  b1.add([LX[1] - HL, 0.98, Z1], [LX[1] + HL, 0.98, Z1], 0.07, 0);
  b1.grow = 2;
  const liftBar = box(RED, 0.3);
  const blocks = [
    { m: box(RED, 0.4), s: [0.86, 0.62, 0.86], lane: 0, pass: false },
    { m: box(INK), s: [0.8, 0.52, 0.8], lane: 1, pass: true },
    { m: box(INK), s: [1.0, 1.55, 1.0], lane: 2, pass: true, wait: true },
    { m: box(INK), s: [0.9, 1.0, 0.9], lane: 3, pass: false, fuzz: true },
  ];
  blocks[3].m.material.uniforms.uFuzz.value = 0.5;

  /* ── 작은 문: 살이 바닥에서 자라 서고, 문짝은 위로 끝까지 올라가 길을 내준다 ── */
  const GROW = 0.28;
  const frame = (b, x, z, px, top, over) => {
    b.add([x - px, 0, z], [x - px, top, z], 0.14, 0);
    b.add([x + px, 0, z], [x + px, top, z], 0.14, 0);
    b.add([x - px - over, top, z], [x + px + over, top, z], 0.15, 0.1);
  };
  const miniGate = (x, z, w, h, nCells = 0, over = 0.25) => {
    const b = new Bars(scene, 4), px = w / 2 + 0.09, top = h * 2 + 0.3;
    frame(b, x, z, px, top, over);
    b.add([x - px, h + 0.12, z + 0.02], [x + px, h + 0.12, z + 0.02], 0.09, 0.16);
    const mat = paperMaterial({ size: [w, h] });
    mat.uniforms.uTint.value.set(0.93, 0.895, 0.83); mat.uniforms.uTrans.value = 0.2;
    mat.uniforms.uGridA.value.set(Math.round(w / 0.7), Math.round(h / 0.66), 0.9, 0.3);
    const cs = 0.13, cw = cs * h / w;
    if (nCells === 1) mat.uniforms.uCellBox.value.set(0.5 - cw / 2, 0.24, cs, 9);
    if (nCells === 3) mat.uniforms.uCellBox.value.set(0.5 - (2 * (cs + 0.04) + cw) / 2, 0.24, cs, 0.04);
    const leaf = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    leaf.frustumCulled = false; leaf.visible = false; scene.add(leaf);
    const g = { x, z, w, h, bars: b, leaf, mat, open: 0, target: 0, on: false, cells: mat.uniforms.uCells.value };
    /** amt: 서 있는 정도(0..1). force: 카메라가 지나갈 때 문짝을 올려 두는 값. 카메라가 지나간 문은 그리지 않는다 */
    g.update = (dt, amt, force = 0) => {
      const vis = amt > 0.002 && W.camera.position.z > z + 0.15;
      g.on = vis; b.mesh.visible = vis; leaf.visible = vis && amt > 0.55; if (!vis) return;
      b.grow = amt * GROW;
      g.open = Math.max(damp(g.open, g.target, 4, dt), force);
      // 문짝은 가운데 가로살에서 펴져 나오고, 거둘 때는 그리로 말려 들어간다
      const k = Math.max(0.001, sstep(0.55, 1, amt)), o = smooth(sat(g.open));
      leaf.scale.y = k;
      leaf.position.set(x, h / 2 + 0.03 + o * (h + 0.15) + (1 - k) * (h / 2) * (o > 0.5 ? -1 : 1), z); leaf.updateMatrixWorld();
      b.shadows(W, 0.45);
      if (leaf.visible) W.shadowQuad(x, leaf.position.y, z, w / 2, 0, 0, 0, (h / 2) * k, 0, 0.4, 0.05);
    };
    return g;
  };
  const ZM = -197.5, ZA = -209, ZE = -229, GX = 1.6, EX = [-2.1, 0, 2.1];
  const gMerge = miniGate(GX, ZM, 1.8, 2.0, 1);
  const gAlert = miniGate(GX, ZA, 1.8, 2.0, 3);
  const gDev = miniGate(EX[0], ZE, 1.5, 1.8, 0, 0.15), gStg = miniGate(EX[1], ZE, 1.5, 1.8, 0, 0.15);
  // 운영: 문이 없는 벽
  const wall = box(RED, 0.25);
  const wb = new Bars(scene, 3);
  frame(wb, EX[2], ZE, 0.84, 3.9, 0.15);
  // 저장소 목록 설정
  const cfgMat = paperMaterial({ size: [0.96, 0.36] });
  cfgMat.uniforms.uCellBox.value.set(0.08, 0.2, 0.6, -0.29);
  const cfg = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.36), cfgMat);
  cfg.position.set(GX - 0.99 - 0.62, 1.25, ZA + 0.16); cfg.updateMatrixWorld(); cfg.frustumCulled = false; cfg.visible = false;
  scene.add(cfg);
  let passM = true, passA = true, D1 = 10, D3 = 15;      // 다음에 설 자리가 문 너머인가(화면 비율에 따라 달라진다)

  /* ── 코딩 에이전트: 커밋 149개 ── */
  const AZ = -236;
  let AG = { cols: 15, rows: 10, p: 0.56, x0: 0, z0: 0, w: 1, h: 1 };
  const empty = new Set();
  { const r = mulberry32(143); while (empty.size < 6) empty.add(Math.floor(r() * 149)); }
  const order = [...Array(149).keys()];
  { const r = mulberry32(7); for (let i = 148; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; } }
  const rankOf = new Array(149); order.forEach((id, k) => { rankOf[id] = k; });
  W.onLayout(() => {
    const cols = W.P ? 10 : 15, rows = Math.ceil(149 / cols), p = 0.56;
    AG = { cols, rows, p, w: cols * p, h: rows * p, x0: -(cols - 1) * p / 2, z0: AZ - (rows - 1) * p / 2 };
  });

  /* ── 카메라 ── */
  W.onCamera((add, P) => {
    const sh = W.shift(1.15);
    if (P) add('doors', 0.07, [-0.6, 7.2, -155.8], [1.2, 0.8, Z1], { shift: W.shift(0.8) });
    else add('doors', 0.07, [1.3, 13.6, -156], [1.5, 0.8, Z1], { fit: W.fitFree(8.2, 5.2), shift: sh });      // 넓은 화면: 큰 문 너머 위에서 내려다본다
    add('doors', 0.15, [-1.6, 3.9, -158.6], [1.5, 1.1, Z1], { fit: P ? [9.6, 9] : W.fitFree(7.8, 6.6), shift: sh });
    add('doors', 0.29, [-2.0, 3.7, -159], [1.5, 1.1, Z1 - 0.6], { fit: P ? [9.4, 9] : W.fitFree(7.6, 6.4), shift: sh });
    const fitS = P ? [8.2 / 0.86, 4.6 / 0.42] : W.fitFree(8.2, 5.2 / 0.62);
    add('doors', 0.335, [0.1, 20, -181 + 1.4], [0.1, 0, -181], { fit: fitS, shift: W.shift(1.24) });
    add('doors', 0.44, [0.1, 20, -181 + 1.1], [0.1, 0, -181], { fit: fitS.map((x) => x * 0.96), shift: W.shift(1.24) });
    add('doors', 0.475, [0.7, 20, -190 + 1.4], [0.7, 0, -190], { fit: fitS, shift: W.shift(1.24) });
    add('doors', 0.575, [0.7, 20, -190 + 1.1], [0.7, 0, -190], { fit: fitS.map((x) => x * 0.96), shift: W.shift(1.24) });
    // 문 하나를 보는 거리와 문 셋을 보는 거리. 다음에 설 자리가 문 너머이면 열린 문으로 지나가고, 아니면 그 문을 거둔다
    const up = P ? [0, 0.36] : sh, ly = P ? 1.9 : 2.15;      // 세로 화면: 긴 글이 아래를 차지하므로 문을 조금 더 위에 둔다
    const fit1 = P ? [3.8, 9.2] : W.fitFree(3.6, 5.5), fit3 = P ? [7.1, 7.8] : W.fitFree(6.5, 4.9);
    D1 = W.fitDist(fit1); D3 = W.fitDist(fit3);
    passM = ZA + D1 < ZM - 0.3; passA = ZE + D3 < ZA - 0.3;
    add('doors', 0.62, [1.25, 1.75, ZM + 9], [1.5, ly, ZM], { fit: fit1, shift: up });
    add('doors', 0.688, [1.3, 1.75, ZM + 9], [1.5, ly, ZM], { fit: fit1.map((x) => x * 0.97), shift: up });
    add('doors', 0.735, [1.25, 1.75, ZA + 9], [1.25, ly, ZA], { fit: fit1, shift: up });
    add('doors', 0.87, [1.3, 1.75, ZA + 9], [1.25, ly, ZA], { fit: fit1.map((x) => x * 0.97), shift: up });
    if (passA) add('doors', 0.893, [1.3, 1.8, ZA - 0.5], [0.4, 1.9, ZE], { shift: sh });
    add('doors', 0.915, [-0.2, 2.3, ZE + 12], [0, 1.9, ZE], { fit: fit3, shift: sh });
    add('doors', 1.0, [-0.2, 2.35, ZE + 12], [0, 1.95, ZE], { fit: fit3.map((x) => x * 0.97), shift: sh });
    const fitA = P ? [AG.w / 0.84, AG.h / 0.5] : W.fitFree(AG.w * 1.11, AG.h / 0.62), shA = P ? [0, 0.34] : W.shift(1.24);
    // 세로 화면: 격자가 위쪽 단추 밑으로 들어가지 않게 조금 낮고 작게 잡는다. 예외 목록이 나올 때는 격자를 덜 올리고 더 물러난다
    const kA = P ? 1.04 : 1, kB = P ? 1.12 : 1, lzA = P ? 0.55 : 0.9;
    add('agent', 0.07, [0, 20, AZ + 1.4], [0, 0, AZ], { fit: fitA.map((x) => x * kA), shift: shA });
    add('agent', 0.66, [0, 20, AZ + 1.0], [0, 0, AZ], { fit: fitA.map((x) => x * 0.96 * kA), shift: shA });
    add('agent', 0.72, [0, 20, AZ + 1.1 + lzA], [0, 0, AZ + lzA], { fit: fitA.map((x) => x * 1.04 * kB), shift: shA });
    add('agent', 0.95, [0, 20, AZ + 0.9 + lzA], [0, 0, AZ + lzA], { fit: fitA.map((x) => x * kB), shift: shA });
  });
  W.envKey('doors', 0.02, 'day', { az: -30, el: 27 });
  W.envKey('doors', 0.14, 'day');
  W.envKey('agent', 0.9, 'day');

  /* ── 움직임 ── */
  let flow = 0, cfgFill = 1;
  const rs = mulberry32(404);
  const dots = Array.from({ length: 190 }, () => ({ x: -3.2 + rs() * 7.8, z: -192.7 + rs() * 5.4, r: 0.09 + rs() * rs() * 0.34, t: rs(), s: rs() * 9 }));
  const SB = [{ x: -0.6, z: -190, h: 1.35 }, { x: 2.75, z: -190.3, h: 0.9 }];
  const inSB = (x, z, r) => SB.some((b) => Math.abs(x - b.x) < b.h - r - 0.05 && Math.abs(z - b.z) < b.h - r - 0.05);
  const outs = Array.from({ length: 9 }, () => ({ x: (rs() - 0.5) * 12, z: AZ + (rs() - 0.5) * 9, t: rs() })).filter((o) => Math.abs(o.x) > 15 * 0.56 / 2 + 0.5 || Math.abs(o.z - AZ) > 10 * 0.56 / 2 + 0.5);

  W.onUpdate((W, dt, time) => {
    const p = W.p('doors'), pa = W.p('agent'), pg = W.p('gate');
    const on = pg > 0.9 && pa < 1.2;
    let hi = 0, ai = 0;
    const putH = (x, y, z, rx, ry, rz, mist = 0, seed = 0.3) => { if (hi >= slipsH.cap || mist > 0.985) return; v.set(x, y, z); e.set(rx, ry, rz); q.setFromEuler(e); slipsH.set(hi++, v, q, { seed, mist }); };
    const putA = (x, y, z, rx, ry, rz, mist = 0, seed = 0.6) => { if (ai >= slipsA.cap) return; v.set(x, y, z); e.set(rx, ry, rz); q.setFromEuler(e); slipsA.set(ai++, v, q, { seed, mist }); };

    /* 운영 DB */
    const v1 = on && p < 0.4;
    b1.mesh.visible = v1; liftBar.visible = v1;
    for (const b of blocks) b.m.visible = v1;
    if (v1) {
      b1.shadows(W, 0.45);
      const u = range(p, 0.13, 0.282);
      const okd = sstep(0.5, 0.62, u);           // 사람이 한마디를 썼다
      const barY = 0.98 + sstep(0.62, 0.74, u) * 1.05;
      liftBar.position.set(LX[2], barY, Z1); liftBar.scale.set(HL * 2, 0.07, 0.07); liftBar.updateMatrixWorld();
      for (const b of blocks) {
        const x = LX[b.lane], zs = -160.6, zStop = Z1 + 0.5 + b.s[2] / 2;
        let z, mist = 1 - sat(u * 12 - b.lane * 0.6), h = b.s[1];
        const go = easeInOutCubic(range(u, 0.02 + b.lane * 0.03, 0.3 + b.lane * 0.03));
        if (b.pass && !b.wait) z = lerp(zs, Z1 - 6.5, easeInOutCubic(range(u, 0.05, 0.62)));
        else if (b.wait) z = lerp(lerp(zs, zStop, go), Z1 - 6.5, easeInOutCubic(range(u, 0.72, 1)));
        else { z = lerp(zs, zStop, go) + sstep(0.34 + b.lane * 0.03, 0.5 + b.lane * 0.03, u) * 0.9; }
        if (b.fuzz) h = b.s[1] * (0.75 + 0.5 * Math.sin(time * 2.3) * Math.sin(time * 1.1 + 1));
        if (!b.pass) mist = Math.max(mist, sstep(0.72, 0.95, u) * 0.75);
        if (z < Z1 - 5) mist = Math.max(mist, sat((Z1 - 5 - z) / 1.4));
        b.m.position.set(x, h / 2, z); b.m.scale.set(b.s[0], h, b.s[2]); b.m.updateMatrixWorld();
        b.m.material.uniforms.uMist.value = mist;
        b.m.visible = mist < 0.985;      // 다 흐려진 덩어리는 거둔다(하늘빛 상자로 남아 바닥 위에 비치지 않게)
        const op = (1 - mist) * (b.fuzz ? 0.5 : 1);
        W.shadowFlat(x, h, z, b.s[0] / 2, b.s[2] / 2, 0, 0.5 * op, 0.03);
        D.flat(x, z, b.s[0] / 2 + 0.03, b.s[2] / 2 + 0.03, 0.06, 0.4 * op, 0);
      }
      if (okd > 0) putH(LX[2] - 0.05, 2.15 + (1 - okd) * 0.8, Z1 + 1.75, -0.1, 0.25, 0.04, 1 - okd, 0.42);
      // 좁은 화면에서는 이름표를 엇갈려 둔다. 휴대폰 너비에서는 긴 마지막 이름표가 둘째와 닿으므로 오른쪽으로 민다
      for (let i = 0; i < 4; i++) W.project(LX[i] + (i === 3 && W.w < 480 ? 1 : 0), 2.78 + (W.narrow && i % 2 ? 0.72 : 0), Z1, 'q' + (i + 1));
    }

    /* 코드 수정: 구현과 리뷰를 다른 세션으로 */
    if (on && p > 0.28 && p < 0.5) {
      const u = range(p, 0.325, 0.42), a = sstep(0.3, 0.335, p) * (1 - sstep(0.445, 0.47, p));
      const Lc = [-1.9, -181], Rc = [2.1, -181], hx = 1.55, hz = 2.1;
      outline(Lc[0], Lc[1], hx, hz, 0.022, 0.85 * a, 1); outline(Rc[0], Rc[1], hx, hz, 0.022, 0.85 * a, 2);
      for (let r = 0; r < 9; r++) {       // 구현: 길게 이어진 작업
        const k = sat(u * 22 - r * 0.8); if (k <= 0) break;
        const len = (2.5 - (r * 37 % 5) * 0.22) * k;
        stroke(Lc[0] - hx + 0.3 + len / 2, Lc[1] - hz + 0.42 + r * 0.33, len, 0.12, a, r * 1.7, 0.25);
      }
      for (let r = 0; r < 3; r++) {       // 리뷰: 문제만 적는다
        const k = sat((u - 0.62) * 9 - r * 0.7); if (k <= 0) break;
        const len = (2.1 - r * 0.5) * k;
        stroke(Rc[0] - hx + 0.3 + len / 2, Rc[1] - hz + 0.42 + r * 0.33, len, 0.12, a, 20 + r * 1.7, 0.25);
      }
      for (let t = 0; t < 5; t++) {       // 도구: 구현은 다섯, 리뷰는 셋(편집 둘은 주지 않는다)
        const xo = (t - 2) * 0.52, zt = Lc[1] + hz - 0.42;
        inkSq(Lc[0] + xo, zt, 0.17, 0.9 * a * sat(u * 30 - t), t);
        if (t < 3) inkSq(Rc[0] + xo, zt, 0.17, 0.9 * a * sat((u - 0.3) * 30 - t), 9 + t);
        else outline(Rc[0] + xo, zt, 0.17, 0.17, 0.018, 0.8 * a * sat((u - 0.3) * 30 - t), t);
      }
      for (let s = 0; s < 2; s++) {       // 지시와 변경 내용만 건너간다
        const k = easeInOutCubic(range(u, 0.34 + s * 0.08, 0.56 + s * 0.08));
        const x = lerp(Lc[0] + 0.5 - s * 0.9, Rc[0] - 0.45 + s * 0.9, k), z = lerp(Lc[1] + 0.75, Rc[1] + 0.2, k);
        const y = 0.03 + Math.sin(k * Math.PI) * 0.5;
        v.set(x, y, z); eF.set(-Math.PI / 2, 0, (s - 0.5) * 0.2 + k * 0.3); q.setFromEuler(eF);
        if (hi < slipsH.cap) slipsH.set(hi++, v, q, { seed: 0.2 + s * 0.3, mist: 1 - a });
        W.shadowFlat(x, y, z, 0.28, 0.19, 0, 0.45 * a, 0.03);
      }
      W.project(Lc[0], 0, Lc[1] - hz - 0.34, 'sImpl'); W.project(Rc[0], 0, Rc[1] - hz - 0.34, 'sRev');
    }

    /* 샌드박스: 쓸 수 있는 곳은 두 곳뿐 */
    if (on && p > 0.44 && p < 0.64) {
      const u = range(p, 0.465, 0.56), a = sstep(0.45, 0.475, p) * (1 - sstep(0.585, 0.61, p));
      for (const b of SB) outline(b.x, b.z, b.h, b.h, 0.03, 0.95 * a, b.x);
      for (const d of dots) {
        const k = (u * 1.25 - d.t) * 7; if (k <= 0) continue;
        const inside = inSB(d.x, d.z, d.r);
        const op = inside ? sat(k) : bell(k, 0, 0.6, 0.9, 2.2) * 0.34;
        D.flat(d.x, d.z, d.r, d.r, 0.01, (inside ? 0.8 : 0.95) * op * a, 1, d.s, inside ? 0.85 : 0.5);
      }
      W.project(SB[0].x, 0, SB[0].z - SB[0].h - 0.34, 'sb1'); W.project(SB[1].x, 0, SB[1].z - SB[1].h - 0.34, 'sb2');
    }

    /* 머지: 에이전트가 아닌 사람이 승인했을 때만 */
    {
      const amt = on ? sstep(0.575, 0.62, p) * (passM ? 1 : 1 - sstep(0.69, 0.72, p)) : 0;
      const u = range(p, 0.6, 0.71);
      const aIn = sstep(0.04, 0.2, u), hIn = sstep(0.4, 0.56, u);
      gMerge.target = u > 0.62 ? 1 : 0;
      gMerge.update(dt, amt, passM ? sstep(0.688, 0.706, p) : 0);
      if (gMerge.on) {
        gMerge.cells.x = damp(gMerge.cells.x, u > 0.56 ? 1 : 0, 8, dt);
        const k = amt * (1 - sstep(0.672, 0.696, p));       // 문을 지나기 전에 두 장을 거둔다
        const ax = GX - 0.3, ay = 1.55, hx = GX - 0.5, hy = 1.08, sz = ZM + 1.5;
        if (aIn * k > 0) { putA(ax, ay + (1 - aIn) * 0.5, sz + (1 - aIn), -0.1 * (1 - aIn), -0.06, 0.02, 1 - aIn * k); W.shadowOnZ(ZM, ax, ay, sz, 0.28, 0, 0, 0, 0.19, 0, 0.5 * aIn * k * (1 - gMerge.open), 0.02, 0.084, -0.2, 0); }
        if (hIn * k > 0) { putH(hx, hy + (1 - hIn) * 0.5, sz + (1 - hIn), -0.1 * (1 - hIn), 0.07, -0.02, 1 - hIn * k, 0.72); W.shadowOnZ(ZM, hx, hy, sz, 0.28, 0, 0, 0, 0.19, 0, 0.5 * hIn * k * (1 - gMerge.open), 0.02); }
      }
    }

    /* 오류 알림: 정해 둔 저장소에서는 사람의 답을 기다리지 않는다 */
    {
      const amt = on ? sstep(0.665, 0.71, p) * (passA ? 1 : 1 - sstep(0.875, 0.905, p)) : 0;
      const u = range(p, 0.73, 0.875);
      const filled = u < 0.45 || u > 0.75;       // 목록을 비우면 자동 수정이 멈추고, 다시 채우면 다시 돈다
      gAlert.target = filled && u > 0.05 ? 1 : 0;
      gAlert.update(dt, amt, passA ? sstep(0.866, 0.884, p) : 0);
      cfg.visible = gAlert.on && amt > 0.55;
      cfgFill = damp(cfgFill, filled ? 1 : 0, 6, dt);
      cfgMat.uniforms.uCells.value.set(cfgFill, cfgFill, cfgFill);
      cfg.scale.setScalar(Math.max(0.001, sstep(0.55, 1, amt))); cfg.updateMatrixWorld();
      gAlert.cells.set(0, 0, damp(gAlert.cells.z, filled ? 1 : 0, 6, dt));
      const fl = on && p > 0.712 ? sstep(0.712, 0.74, p) * (1 - sstep(0.89, 0.915, p)) : 0;
      if (fl > 0) {
        flow += dt * 0.085 * sat(gAlert.open * 1.5 - 0.3);
        // 알림은 문 앞 허공에서 한 장씩 생겨나 문을 지난 바로 뒤에서 사라진다. 닫힌 문 앞에서는 건너가지 못한다
        const shut = 1 - sat(gAlert.open * 1.6), zs = ZA + (W.P ? 3.8 : 5.8), ze = ZA - 1.8;
        for (let i = 0; i < 14; i++) {
          const s = (flow + i / 14) % 1, z = lerp(zs, ze, s);
          const x = GX + Math.sin(i * 2.4) * 0.5, y = 0.7 + Math.sin(i * 1.3 + s * 5) * 0.18 + (i % 3) * 0.16;
          const k = easeOutCubic(Math.min(sat((zs - z) / 0.8), sat((z - ze) / 0.8))) * (1 - shut * sat(1.7 - Math.abs(z - ZA))) * fl;
          if (k <= 0.01 || hi >= slipsH.cap) continue;
          v.set(x, y, z); e.set(0.05, Math.sin(i) * 0.4, 0.03); q.setFromEuler(e);
          slipsH.set(hi++, v, q, { seed: (i * 0.137) % 1, scale: k });
          if (k > 0.3) W.shadowFlat(x, y, z, 0.28 * k, 0.1 * k, 0, 0.2 * k, 0.08);
        }
      }
      if (cfg.visible) W.project(cfg.position.x + (W.w <= 860 ? 0.48 : 0), cfg.position.y + 0.36, cfg.position.z, 'cfg');   // 좁은 화면: 이름표가 문기둥에 걸리지 않게 판의 오른쪽 끝에 맞춘다
    }

    /* 운영: 개발과 검증만 받는다 */
    {
      const amt = on ? sstep(0.845, 0.89, p) * (1 - sstep(0, 0.045, pa)) : 0;
      gDev.update(dt, amt); gStg.update(dt, amt);
      const v5 = amt > 0.002;
      wall.visible = wb.mesh.visible = v5;
      if (v5) {
        const u = range(p, 0.9, 0.97);
        gDev.target = u > 0.12 ? 1 : 0; gStg.target = u > 0.3 ? 1 : 0;
        wb.grow = amt * GROW;
        const wh = Math.max(0.001, 1.8 * sstep(0.35, 1, amt));       // 벽도 바닥에서 올라온다
        wall.position.set(EX[2], wh / 2 + 0.02, ZE); wall.scale.set(1.5, wh, 0.07); wall.updateMatrixWorld();
        wb.shadows(W, 0.45);
        if (wh > 0.02) W.shadowQuad(EX[2], wh / 2 + 0.02, ZE, 0.75, 0, 0, 0, wh / 2, 0, 0.4, 0.05);
        EX.forEach((x, i) => {
          const k = easeInOutCubic(range(u, 0.2 + i * 0.16, 0.62 + i * 0.16));
          const zEnd = i < 2 ? ZE - 4.5 : ZE + 0.7;
          const z = lerp(ZE + D3 + 1.2, zEnd, k), mist = Math.max(i < 2 ? sat((k - 0.8) * 5) : 0, 1 - amt);      // 카메라 뒤에서 날아 들어온다
          putH(x, 1.0 + Math.sin(k * 3) * 0.1, z, 0, 0.1, 0.02, mist, 0.2 + i * 0.3);
          if (mist < 0.8) W.shadowFlat(x, 1.0, z, 0.28, 0.1, 0, 0.22 * (1 - mist), 0.08);
          W.project(x, 0, ZE + 1.5, 'dv' + (i + 1));
        });
      }
    }

    /* 코딩 에이전트 */
    if (pa > -0.2 && pa < 1.2) {
      const a = sstep(-0.05, 0.05, pa) * (1 - sstep(1.0, 1.12, pa));
      const { cols, p: cp, x0, z0, w, h } = AG;
      const shown = range(pa, 0.02, 0.1) * 149, inked = range(pa, 0.06, 0.2) * 149;
      for (let i = 0; i < 149; i++) {
        const c = i % cols, r = Math.floor(i / cols), x = x0 + c * cp, z = z0 + r * cp;
        const k = sat(shown - i); if (k <= 0) break;
        outline(x, z, cp / 2 - 0.045, cp / 2 - 0.045, 0.012, 0.7 * k * a, i);
        if (!empty.has(i)) { const kk = sat(inked - rankOf[i]); if (kk > 0) inkSq(x, z, cp / 2 - 0.1, 0.92 * kk * a, i * 1.3); }
      }
      // 표: 실패하는 테스트로 바꾼 규칙
      const fr = sstep(0.48, 0.54, pa);
      if (fr > 0) {
        outline(0, AZ, w / 2 + 0.16, h / 2 + 0.16, 0.05, 0.95 * fr * a, 77);
        const u = range(pa, 0.52, 0.65);
        for (const o of outs) { const k = (u * 1.3 - o.t) * 6; if (k > 0) inkSq(o.x, o.z, cp / 2 - 0.1, bell(k, 0, 0.5, 0.8, 1.9) * 0.4 * a, o.t * 50); }
      }
      // 예외 목록: 개수만 세면 바꿔치기를 못 잡는다
      const ex = sstep(0.7, 0.74, pa) * (1 - sstep(0.9, 0.95, pa));
      if (ex > 0) {
        const zr = AZ + h / 2 + 1.0, n = 4, u = range(pa, 0.75, 0.9);
        outline(0, zr, (n + 1) * cp / 2 + 0.1, cp / 2 + 0.1, 0.02, 0.85 * ex * a, 5);
        const sw = sstep(0.3, 0.6, u);
        for (let i = 0; i <= n; i++) {
          const x = (i - n / 2) * cp;
          outline(x, zr, cp / 2 - 0.045, cp / 2 - 0.045, 0.012, 0.7 * ex * a, 40 + i);
          const op = i === 1 ? 1 - sw : i === n ? sw : 1;
          if (op > 0) inkSq(x, zr, cp / 2 - 0.1, 0.92 * op * ex * a, 60 + i);
        }
      }
    }

    for (let k = hi; k < slipsH.cap; k++) slipsH.hide(k);
    for (let k = ai; k < slipsA.cap; k++) slipsA.hide(k);
    slipsH.mesh.visible = slipsA.mesh.visible = on;
    slipsH.commit(); slipsA.commit();
  });
}
