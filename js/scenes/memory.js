// 지난 대화를 뜻으로 찾기: 해 질 녘, 불빛 1,111개
import * as THREE from 'three';
import { pointsMaterial, lineMaterial } from '../gfx.js';
import { mulberry32, range, sstep, lerp, sat } from '../util.js';

export const N_MEM = 1111;

export function setupMemory(W) {
  const { scene } = W;
  const rnd = mulberry32(1111);
  const gauss = () => { let s = 0; for (let i = 0; i < 4; i++) s += rnd(); return (s - 2) / 0.58; };
  const centers = [
    [-3.3, 3.7, -262, 0.75], [2.6, 3.2, -262.8, 0.8], [-0.4, 5.2, -266, 1.0], [5.6, 4.6, -267, 1.0], [-6.4, 2.6, -266, 0.9],
    [0.6, 1.9, -259.5, 0.6], [-2.2, 2.0, -269, 1.1], [3.4, 6.2, -271, 1.2], [-5.4, 5.6, -270, 1.1],
  ];
  const Q = [2.25, 3.25, -261.6];
  const A = [-3.45, 3.95, -261.4], B = [-2.95, 3.6, -261.2];
  const pos = new Float32Array(N_MEM * 3), aI = new Float32Array(N_MEM * 4);
  const pts = [];
  for (let i = 0; i < N_MEM; i++) {
    let x, y, z;
    if (i === 0) [x, y, z] = A; else if (i === 1) [x, y, z] = B;
    else if (rnd() < 0.13) { x = (rnd() - 0.5) * 20; y = 0.8 + rnd() * 7; z = -258 - rnd() * 15; }
    else {
      const c = centers[Math.floor(rnd() * centers.length)];
      x = c[0] + gauss() * c[3]; y = Math.max(0.5, c[1] + gauss() * c[3] * 0.8); z = c[2] + gauss() * c[3];
    }
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    pts.push({ i, d: Math.hypot(x - Q[0], y - Q[1], z - Q[2]) });
  }
  pts.sort((a, b) => a.d - b.d);
  const near = pts.slice(0, 20).map((p) => p.i);
  pts.forEach((p, k) => {
    const i = p.i;
    aI[i * 4] = rnd(); aI[i * 4 + 1] = k / (N_MEM - 1);
    aI[i * 4 + 2] = 0.075 + rnd() * 0.085 + (i < 2 ? 2 : 0);
    aI[i * 4 + 3] = sat((pos[i * 3 + 2] + 274) / 17 * 0.7 + rnd() * 0.3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aI', new THREE.BufferAttribute(aI, 4));
  const mat = pointsMaterial();
  mat.uniforms.uPickCol.value.set(3.4, 2.7, 1.9);
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false; points.renderOrder = 22; points.visible = false;
  scene.add(points);

  // 검색어
  const qg = new THREE.BufferGeometry();
  qg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Q), 3));
  qg.setAttribute('aI', new THREE.BufferAttribute(new Float32Array([0.37, 0, 0.13, 0]), 4));
  const qm = pointsMaterial(); qm.uniforms.uPick.value = 1;
  const qp = new THREE.Points(qg, qm);
  qp.frustumCulled = false; qp.renderOrder = 23; qp.visible = false;
  scene.add(qp);

  // 가까운 20건으로 가는 줄, 그리고 뜻이 가까운 두 글 사이
  const lp = new Float32Array(20 * 6), lt = new Float32Array(20 * 2);
  near.forEach((i, k) => {
    lp.set(Q, k * 6); lp.set([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], k * 6 + 3);
    lt[k * 2] = (k / 20) * 0.75; lt[k * 2 + 1] = (k / 20) * 0.75 + 0.25;
  });
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.BufferAttribute(lp, 3)); lg.setAttribute('aT', new THREE.BufferAttribute(lt, 1));
  const lm = lineMaterial();
  const lines = new THREE.LineSegments(lg, lm);
  lines.frustumCulled = false; lines.renderOrder = 21; lines.visible = false;
  scene.add(lines);
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([...A, ...B]), 3)); pg.setAttribute('aT', new THREE.BufferAttribute(new Float32Array([0, 0.6]), 1));
  const pm = lineMaterial();
  const pair = new THREE.LineSegments(pg, pm);
  pair.frustumCulled = false; pair.renderOrder = 21; pair.visible = false;
  scene.add(pair);

  W.onCamera((add, P) => {
    add('memory', 0.08, [0, 2.3, -246], [0, 3.7, -264], { shift: W.shift(0.9) });
    add('memory', 0.34, [-0.6, 2.5, -249.5], [0.4, 3.7, -264], { shift: W.shift(1) });
    add('memory', 0.46, [-3.9, 3.2, -255.2], [-3.2, 3.78, -261.3], { shift: W.shift(1) });
    add('memory', 0.53, [-3.8, 3.2, -255], [-3.2, 3.78, -261.3], { shift: W.shift(1) });
    add('memory', 0.63, [1.2, 2.9, -254.2], [2.25, 3.3, -261.6], { shift: W.shift(1) });
    add('memory', 0.86, [1.0, 3.0, -253.4], [2.2, 3.4, -261.6], { shift: W.shift(1) });
    add('memory', 1.0, [0, 3.2, -255], [0, 3.6, -292], { shift: W.shift(0.6) });
  });
  W.envKey('memory', 0.06, 'dusk');
  W.envKey('memory', 0.93, 'dusk');

  W.onUpdate((W, dt, time) => {
    const p = W.p('memory'), pq = W.p('first');
    const on = p > 0.02 && pq < 0.35;
    points.visible = on;
    if (!on) { qp.visible = lines.visible = pair.visible = false; return; }
    const sc = (W.h * W.gfx.dpr * W.gfx.scale) / (2 * Math.tan((W.camera.fov * Math.PI) / 360));
    const fade = 1 - sstep(0.02, 0.3, pq);
    mat.uniforms.uScale.value = qm.uniforms.uScale.value = sc;
    mat.uniforms.uAppear.value = range(p, 0.17, 0.4);
    mat.uniforms.uFade.value = fade;
    const nearK = sstep(0.725, 0.76, p) * (1 - sstep(0.9, 0.97, p));
    mat.uniforms.uNear.value = nearK > 0.02 ? 19.5 / (N_MEM - 1) : 0;
    mat.uniforms.uPick.value = sstep(0.81, 0.85, p) * (1 - sstep(0.9, 0.97, p));
    const pairK = sstep(0.41, 0.46, p) * (1 - sstep(0.52, 0.56, p));
    mat.uniforms.uPair.value = pairK;
    pair.visible = pairK > 0.01; pm.uniforms.uShow.value = pairK; pm.uniforms.uFade.value = pairK * 1.6;
    const qk = sstep(0.585, 0.63, p) * (1 - sstep(0.9, 0.97, p));
    qp.visible = qk > 0.01; qm.uniforms.uAppear.value = 1; qm.uniforms.uFade.value = qk * (0.85 + 0.15 * Math.sin(time * 3));
    lines.visible = nearK > 0.01; lm.uniforms.uShow.value = range(p, 0.725, 0.8); lm.uniforms.uFade.value = nearK;
    W.project(A[0] - 0.05, A[1] + 0.34, A[2], 'memA');
    W.project(B[0] + 0.1, B[1] - 0.36, B[2], 'memB');
    W.project(Q[0], Q[1] + 0.42, Q[2], 'memQ');
  });
}
