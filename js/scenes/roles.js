// 뒤바뀐 역할 · 대부분과 반드시 · 원칙
import * as THREE from 'three';
import { groundArtMaterial, sealMaterial } from '../gfx.js';
import { Bars, Slips } from '../kit.js';
import { Art, textH, measureH, sdfTexture, stampOn } from '../art.js';
import { CANVAS } from '../i18n.js';
import { mulberry32, range, sstep, smooth, easeOutCubic, easeInCubic, easeInOutCubic, lerp, sat } from '../util.js';

export function setupRoles(W) {
  const { scene, tex } = W;
  const renderer = W.gfx.renderer;
  const SZ = -152;

  /* ── 붉은 틀: 단계와 분기 ── */
  const bars = new Bars(scene, 460);
  const rnd = mulberry32(33);
  const S = 1.0, TH = 0.05, H = S / 2;
  const flows = [
    { y: 2.3, z: SZ, n: 3, b: 0.0, step: 0.05 },
    { y: 3.75, z: SZ, n: 3, b: 0.24 },
    { y: 0.85, z: SZ, n: 3, b: 0.34 },
    { y: 2.3, z: SZ - 1.6, n: 3, b: 0.44 },
    { y: 3.75, z: SZ - 1.6, n: 4, b: 0.54 },
    { y: 5.2, z: SZ, n: 2, b: 0.64 },
    { y: 0.85, z: SZ - 1.6, n: 2, b: 0.72 },
    { y: 5.2, z: SZ - 1.6, n: 3, b: 0.8 },
  ];
  const nodes = [];
  const cube = (cx, cy, cz, b) => {
    let k = 0; const nb = () => b + (k++) * 0.004;
    for (const sy of [-H, H]) for (const sz of [-H, H]) bars.add([cx - H, cy + sy, cz + sz], [cx + H, cy + sy, cz + sz], TH, nb());
    for (const sx of [-H, H]) for (const sz of [-H, H]) bars.add([cx + sx, cy - H, cz + sz], [cx + sx, cy + H, cz + sz], TH, nb());
    for (const sx of [-H, H]) for (const sy of [-H, H]) bars.add([cx + sx, cy + sy, cz + H], [cx + sx, cy + sy, cz - H], TH, nb());
  };
  flows.forEach((f, fi) => {
    f.nodes = [];
    for (let j = 0; j < f.n; j++) {
      const x = (j - (f.n - 1) / 2) * 2.0;
      const b = f.b + j * (f.step ?? 0.035);
      cube(x, f.y, f.z, b);
      const nd = { x, y: f.y, z: f.z, b, fi };
      // 앞 단계에서 이어지는 살
      if (j > 0) bars.add([f.nodes[j - 1].x + H, f.y, f.z], [x - H, f.y, f.z], TH * 1.3, b - 0.02);
      // 다른 흐름으로 갈라지는 살
      for (const o of nodes) {
        if (o.fi === fi || Math.abs(o.x - x) > 0.01) continue;
        if (o.z === f.z && Math.abs(Math.abs(o.y - f.y) - 1.45) < 0.01 && rnd() < 0.8) {
          const up = f.y > o.y;
          bars.add([x, o.y + (up ? H : -H), f.z], [x, f.y + (up ? -H : H), f.z], TH, b + 0.03);
        } else if (o.y === f.y && o.z !== f.z && rnd() < 0.75) {
          bars.add([x, f.y, o.z - H], [x, f.y, f.z + H], TH, b + 0.03);
        }
      }
      f.nodes.push(nd); nodes.push(nd);
    }
  });
  // 건너뛰는 사선
  for (let k = 0; k < 9; k++) {
    const a = nodes[3 + Math.floor(rnd() * (nodes.length - 3))], b = nodes[Math.floor(rnd() * nodes.length)];
    if (a === b || a.fi === b.fi || Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 3.4) continue;
    bars.add([a.x, a.y, a.z], [b.x, b.y, b.z], TH * 0.8, Math.max(a.b, b.b) + 0.06);
  }
  bars.mat.uniforms.uSpan.value = 0.1;

  // 틀 안에서 단계를 옮겨 다니는 말
  const NS = 6;
  const slips = new Slips(scene, NS, { size: [0.5, 0.66], scrib: tex.scrib });
  const free = [], seeds = [];
  for (let i = 0; i < NS; i++) { free.push(new THREE.Vector3((rnd() - 0.5) * 9, 1.3 + rnd() * 2.6, -145 - rnd() * 4.5)); seeds.push(rnd()); }
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();

  /* ── 대부분(먹) / 반드시(인주) ── */
  const WW = 5.4, WH = 2.19;
  const inkCv = new Art(1280, 520);
  const drawInk = (lang) => {
    inkCv.clear();
    const words = (CANVAS[lang] || CANVAS.ko).mostly;
    if (words.length === 1) textH(inkCv.ink, words[0], 640, 268, { size: 372, weight: 900, spacing: 0.03 });
    else {
      // 영어는 두 줄로 쓴다
      const opt = { weight: 900, spacing: 0.012 };
      const widest = Math.max(...words.map((s) => measureH(inkCv.ink, s, { ...opt, size: 100 })));
      const size = Math.min(212, (1100 / widest) * 100);
      words.forEach((s, k) => textH(inkCv.ink, s, 640, 262 + (k - (words.length - 1) / 2) * size * 0.98, { ...opt, size }));
    }
    return sdfTexture(inkCv.ink, 48);
  };
  const inkMat = groundArtMaterial({ mode: 0, sdf: drawInk(W.lang), size: [WW, WH] });
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const inkMesh = new THREE.Mesh(flat, inkMat);
  inkMesh.renderOrder = 6; inkMesh.frustumCulled = false;
  scene.add(inkMesh);

  const sealArt = new Art(1280, 520);
  const drawSeal = (lang) => {
    sealArt.clear();
    const word = (CANVAS[lang] || CANVAS.ko).always;
    if (lang === 'en') {
      const w100 = measureH(sealArt.red, word, { size: 100, weight: 900, spacing: 0.07 });
      stampOn(sealArt, word, 640, 260, 1230, 480, { size: Math.min(300, (1010 / w100) * 100), relief: false, seed: 9, spacing: 0.07, rough: 0.9 });
    } else stampOn(sealArt, word, 640, 260, 1230, 480, { size: 340, relief: false, seed: 9, spacing: 0.05, rough: 0.9 });
  };
  drawSeal(W.lang);
  const sealTex = sealArt.toTexture(renderer);
  const printMat = groundArtMaterial({ mode: 1, art: sealTex, size: [WW, WH] });
  const printMesh = new THREE.Mesh(flat, printMat);
  printMesh.renderOrder = 6; printMesh.frustumCulled = false;
  scene.add(printMesh);
  W.onLang((lang) => {
    const old = inkMat.uniforms.tSdf.value;
    inkMat.uniforms.tSdf.value = drawInk(lang); old?.dispose();
    drawSeal(lang); sealArt.refill(sealTex);
  });

  const BH = 1.5;
  const blockMat = sealMaterial();
  // 위로 갈수록 좁아지는 돌
  const frustum = (ix, iz) => {
    const b = [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5]];
    const t = [[-0.5 + ix, 0.5, 0.5 - iz], [0.5 - ix, 0.5, 0.5 - iz], [0.5 - ix, 0.5, -0.5 + iz], [-0.5 + ix, 0.5, -0.5 + iz]];
    const pos = [];
    const quad = (a, b2, c, d) => { for (const p of [a, b2, c, a, c, d]) pos.push(...p); };
    quad(t[0], t[1], t[2], t[3]); quad(b[3], b[2], b[1], b[0]);
    for (let i = 0; i < 4; i++) quad(b[i], b[(i + 1) % 4], t[(i + 1) % 4], t[i]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.computeVertexNormals();
    return g;
  };
  const block = new THREE.Mesh(frustum(0.06, 0.14), blockMat);
  block.frustumCulled = false; block.visible = false;
  scene.add(block);

  const L = { ink: [0, -139], seal: [0, -139], s: 1 };
  W.onLayout(() => {
    if (W.P) { L.s = 0.8; L.ink = [0, -140.35]; L.seal = [0, -137.75]; }
    else { L.s = 1; L.ink = [-3.45, -139]; L.seal = [3.45, -139]; }
    inkMesh.scale.set(WW * L.s, 1, WH * L.s); inkMesh.position.set(L.ink[0], 0.006, L.ink[1]); inkMesh.updateMatrixWorld();
    printMesh.scale.set(WW * L.s, 1, WH * L.s); printMesh.position.set(L.seal[0], 0.007, L.seal[1]); printMesh.updateMatrixWorld();
    inkMat.uniforms.uAspect.value.set(WW * L.s, WH * L.s);
  });

  /* ── 카메라 ── */
  W.onCamera((add, P) => {
    add('swap', 0.1, [-1.2, 2.3, -127], [0.2, 2.3, SZ], { shift: W.shift(0.9) });
    add('swap', 0.3, [-2.0, 2.25, -141.6], [-0.2, 2.3, SZ], { fit: P ? [7.4, 9] : [10.8, 5.8], shift: W.shift(1.28) });
    add('swap', 0.42, [-2.5, 2.3, -141.9], [-0.2, 2.35, SZ], { fit: P ? [7.4, 9] : [10.6, 5.7], shift: W.shift(1.28) });
    add('swap', 0.62, [-3.4, 2.7, -137], [0, 3.0, SZ - 0.5], { fit: P ? [9.4, 13] : [14.6, 7.9], shift: W.shift(1.1) });
    add('swap', 0.8, [-1.6, 2.4, -134], [0, 3.1, SZ - 0.5], { fit: P ? [9.4, 13] : [13.6, 7.4], shift: W.shift(1.1) });
    add('swap', 1.0, [-0.5, 3.6, -131], [0, 2.9, SZ - 0.5], { shift: W.shift(0.7) });
    const fitM = P ? [(WW * 0.8) / 0.84, 5.2 / 0.44] : [12.4 / 0.78, WH / 0.26];
    add('mostly', 0.1, [0, 20, -139 + 7.5], [0, 0, -139], { fit: fitM, shift: P ? [0, 0.3] : [0, 0.16] });
    add('mostly', 0.92, [0, 20, -139 + 6.6], [0, 0, -139], { fit: fitM.map((x) => x * 0.94), shift: P ? [0, 0.3] : [0, 0.16] });
    add('rule', 0.1, [0, 3.2, -134], [0, 3.0, SZ - 1], {});
    add('rule', 0.19, [0, 2.8, -140], [0, 2.6, SZ - 1], {});
    add('rule', 0.29, [0, 2.4, -144.6], [0, 2.4, SZ - 1], { fit: P ? [5.6, 7] : [7.6, 4.9] });
    add('rule', 0.49, [0, 2.4, -145], [0, 2.4, SZ - 1], { fit: P ? [5.5, 7] : [7.4, 4.8] });
    // 넓은 화면에서는 문과 실행 기록이 글 옆 빈자리에 다 들어오게 물러선다(정책 함수 장면과 같은 자리)
    const wide = !P && !W.narrow, gx = wide ? 0 : -0.3;
    const gfit = P ? [5.6, 8.4] : wide ? W.fitFree(5.7, 5.9) : W.fitFree(5.7, 5.9 / 0.66), gsh = W.shift(wide ? 1.24 : 1.2);
    add('rule', 0.59, [gx, 2.4, -142.8], [gx, 2.4, SZ - 1], { fit: gfit, shift: gsh });
    add('rule', 1.0, [gx, 2.4, -142.4], [gx, 2.4, SZ - 1], { fit: gfit, shift: gsh });
  });

  /* ── 움직임 ── */
  const touches = Array.from({ length: 6 }, () => ({ u: 0, v: 0, s: 0 }));
  let tHead = 0, lastHitP = 2;
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();

  W.onUpdate((W, dt, time) => {
    const ps = W.p('swap'), pm = W.p('mostly'), pr = W.p('rule');
    const on = ps > -0.3 && pr < 1.3;

    // 틀
    let grow = ps < 0.45 ? lerp(-0.05, 0.24, range(ps, 0.24, 0.42)) : lerp(0.24, 1.25, range(ps, 0.45, 0.66));
    if (pr > 0) grow = lerp(1.25, -0.1, easeInOutCubic(range(pr, 0.02, 0.2)));
    bars.grow = grow;
    bars.mesh.visible = on && grow > -0.04;
    if (bars.mesh.visible) bars.shadows(W, 0.42);

    // 말
    const freeK = sstep(0.04, 0.2, pr);
    for (let i = 0; i < NS; i++) {
      const f = flows[i];
      const born = sat((grow - f.b - 0.1 - (f.n - 1) * 0.035) / 0.08);
      if (!on || (born <= 0 && freeK <= 0) || pr > 0.2) { slips.hide(i); continue; }
      const u = (ps * 3.1 + seeds[i] * 0.9) % 1;
      const st = u * f.n, j = Math.min(f.n - 1, Math.floor(st)), fr = st - j;
      const a = f.nodes[j], b = f.nodes[Math.min(f.n - 1, j + 1)];
      const hop = j < f.n - 1 ? easeInOutCubic(range(fr, 0.62, 1)) : 0;
      v.set(lerp(a.x, b.x, hop), f.y + Math.sin(time * 0.7 + i) * 0.02, f.z);
      const edge = j === f.n - 1 ? 1 - range(fr, 0.7, 1) : (j === 0 ? range(fr, 0, 0.25) : 1);
      e.set(0, 0.32 + (seeds[i] - 0.5) * 0.3, (seeds[i] - 0.5) * 0.1); q.setFromEuler(e);
      let mist = 1 - born * edge;
      if (freeK > 0) {
        v.lerp(free[i], smooth(freeK)); v.y += Math.sin(time * 0.5 + i * 2) * 0.05 * freeK;
        mist = Math.max(mist * (1 - freeK), sstep(0.06, 0.19, pr));
      }
      slips.set(i, v, q, { seed: seeds[i], tone: 1, mist });
      if (mist < 0.9) W.shadowQuad(v.x, v.y, v.z, 0.25, 0, -0.08, 0, 0.33, 0, 0.3 * (1 - mist), 0.05);
    }
    slips.commit();
    // 첫 흐름의 단계 이름
    const f0 = flows[0].nodes;
    for (let j = 0; j < 3; j++) W.project(f0[j].x, 2.3 - 0.86, SZ + 0.5, 'st' + (j + 1));

    // 대부분: 먹으로 쓰고, 번진다
    const wordsOn = pm > -0.25 && pr < 0.6;
    inkMesh.visible = printMesh.visible = wordsOn;
    if (!wordsOn) { block.visible = false; lastHitP = pm; return; }
    inkMat.uniforms.uShow.value = sstep(0.0, 0.13, pm);
    inkMat.uniforms.uWet.value = 0.92 * easeOutCubic(range(pm, 0.1, 0.98)) + 0.08 * sat(pr * 3);
    // 손이 닿은 자리는 더 번진다
    const ptr = W.pointer;
    if (pm > 0.05 && pm < 1.05 && ptr.has && performance.now() - (ptr.moved || 0) < 140 && ptr.ray.intersectPlane(plane, hit)) {
      const u = (hit.x - L.ink[0]) / (WW * L.s) + 0.5, vv = 0.5 - (hit.z - L.ink[1]) / (WH * L.s);
      if (u > -0.1 && u < 1.1 && vv > -0.3 && vv < 1.3) {
        const h = touches[tHead];
        if (Math.hypot((u - h.u) * WW, (vv - h.v) * WH) > 0.42 || h.s <= 0) { tHead = (tHead + 1) % 6; touches[tHead].u = u; touches[tHead].v = vv; touches[tHead].s = 0.05; }
        touches[tHead].s = Math.min(0.9, touches[tHead].s + dt * 1.6);
      }
    }
    const tu = inkMat.uniforms.uTouch.value;
    for (let i = 0; i < 6; i++) { touches[i].s = Math.max(0, touches[i].s - dt * 0.012); tu[i].set(touches[i].u, touches[i].v, touches[i].s, 0.34); }

    // 반드시: 돌 도장이 내려와 찍힌다
    const BW = WW * L.s + 0.1, BD = WH * L.s + 0.1;
    const fall = range(pm, 0.5, 0.6), lift = range(pm, 0.66, 0.8);
    const pressed = pm >= 0.6;
    printMat.uniforms.uPress.value = pressed ? 1 : 0;
    block.visible = pm > 0.5 && pm < 0.8;
    if (block.visible) {
      const x = L.seal[0] + (1 - easeOutCubic(fall)) * 11 + lift * lift * 7;
      const y = BH / 2 + (1 - easeInCubic(fall)) * 9 + easeInCubic(lift) * 13;
      block.position.set(x, y, L.seal[1]);
      block.rotation.set(0, 0, (1 - fall) * 0.3 - smooth(sat(lift * 2.2)) * 0.22);
      block.scale.set(BW, BH, BD); blockMat.uniforms.uDim.value.set(BW, BH, BD);
      block.updateMatrixWorld();
      W.shadowFlat(x, y - BH / 2, L.seal[1], BW / 2, BD / 2, 0, 0.62, 0.03);
    }
    if (lastHitP < 0.6 && pm >= 0.6 && pm < 0.7 && Math.abs(pm - lastHitP) < 0.2) { W.shake = 1; W.audio?.hit('seal'); }
    lastHitP = pm;
  });
}
