// 장면들이 함께 쓰는 부품: 붉은 살 묶음, 쪽지 묶음
import * as THREE from 'three';
import { barMaterial, paperMaterial, streakMaterial } from './gfx.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _x = new THREE.Vector3(1, 0, 0), _d = new THREE.Vector3();

/** 붉은 살. a 에서 b 로 자란다 */
export class Bars {
  constructor(scene, cap) {
    this.cap = cap; this.items = [];
    const geo = new THREE.BoxGeometry(1, 1, 1);
    this.birth = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    geo.setAttribute('aBirth', this.birth);
    this.mat = barMaterial();
    this.mesh = new THREE.InstancedMesh(geo, this.mat, cap);
    this.mesh.count = 0; this.mesh.frustumCulled = false;
    this._grow = 0;
    scene.add(this.mesh);
  }
  add(a, b, th = 0.05, birth = 0) {
    const i = this.items.length; if (i >= this.cap) return -1;
    _d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const len = _d.length(); _d.normalize();
    _q.setFromUnitVectors(_x, _d);
    _p.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    _m.compose(_p, _q, _s.set(len, th, th));
    this.mesh.setMatrixAt(i, _m); this.birth.array[i] = birth;
    this.items.push({ a, d: [_d.x, _d.y, _d.z], len, th, birth });
    this.mesh.count = i + 1;
    this.mesh.instanceMatrix.needsUpdate = true; this.birth.needsUpdate = true;
    return i;
  }
  get grow() { return this._grow; }
  set grow(v) { this._grow = v; this.mat.uniforms.uGrow.value = v; }
  /** 바닥에 떨어지는 그림자 */
  shadows(W, op = 0.4) {
    const L = W.sun; if (L.y < 0.05 || op <= 0.01) return;
    const span = this.mat.uniforms.uSpan.value, grow = this._grow;
    for (const it of this.items) {
      let k = (grow - it.birth) / span; if (k <= 0) continue; k = k >= 1 ? 1 : k * k * (3 - 2 * k);
      const hl = (it.len * k) / 2;
      const cx = it.a[0] + it.d[0] * hl, cy = it.a[1] + it.d[1] * hl, cz = it.a[2] + it.d[2] * hl;
      const kc = cy / L.y, ku = (it.d[1] * hl) / L.y;
      const ux = it.d[0] * hl - L.x * ku, uz = it.d[2] * hl - L.z * ku;
      const ul = Math.hypot(ux, uz); if (ul < 1e-4) continue;
      const t = it.th * 0.6;
      W.decals.push(cx - L.x * kc, 0.004, cz - L.z * kc, ux, 0, uz, (-uz / ul) * t, 0, (ux / ul) * t, 0.012 + cy * 0.022, op / (1 + cy * 0.1), 0);
    }
  }
}

/** 쪽지 몇 장 */
export class Slips {
  constructor(scene, cap, { size = [0.5, 0.72], scrib = null, hole = null } = {}) {
    const geo = new THREE.PlaneGeometry(1, 1, 2, 3);
    this.mat = paperMaterial({ inst: true, scrib: !!scrib, size });
    if (scrib) this.mat.uniforms.tScrib.value = scrib;
    if (hole) this.mat.uniforms.uHole.value.set(hole[0], hole[1], hole[2], 1);
    this.mat.uniforms.uGlow.value = 1;
    this.aI = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    this.aI.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aI', this.aI);
    this.mesh = new THREE.InstancedMesh(geo, this.mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.size = size; this.cap = cap;
    for (let i = 0; i < cap; i++) this.hide(i);
    scene.add(this.mesh);
  }
  set(i, p, q, { glow = 0, seed = 0, tone = 1, mist = 0, scale = 1 } = {}) {
    _m.compose(p, q, _s.set(this.size[0] * scale, this.size[1] * scale, 1));
    this.mesh.setMatrixAt(i, _m);
    const a = this.aI.array; a[i * 4] = glow; a[i * 4 + 1] = seed; a[i * 4 + 2] = tone; a[i * 4 + 3] = mist;
  }
  hide(i) { _m.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, _m); }
  commit() { this.mesh.instanceMatrix.needsUpdate = true; this.aI.needsUpdate = true; }
}

/** 먹물 위에 비치는 쪽지의 불빛 */
export function streaksFor(scene, slips, gain = 0.5) {
  const sg = new THREE.InstancedBufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  sg.setIndex([0, 1, 2, 0, 2, 3]);
  sg.setAttribute('instanceMatrix', slips.mesh.instanceMatrix);
  sg.setAttribute('aI', slips.aI);
  sg.instanceCount = slips.cap;
  const m = new THREE.Mesh(sg, streakMaterial());
  m.frustumCulled = false; m.renderOrder = 4;
  m.material.uniforms.uGain.value = gain;
  scene.add(m);
  return m;
}
