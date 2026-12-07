// 세계: 카메라 길, 하늘빛, 바닥, 그리고 장면들이 함께 쓰는 것
import * as THREE from 'three';
import { U, skyMaterial, groundMaterial, Decals, moteMaterial, N_RECT } from './gfx.js';
import { Track, sampleLinear, lin, mulA, lerp, damp, sat, mulberry32 } from './util.js';
import { ROOM_TOP, ROOM_REF } from './director.js';

const D2R = Math.PI / 180;

/* 하늘빛. 선형 RGB */
const ENV_FIELDS = ['zen', 'hor', 'sun', 'amb', 'glow', 'shadow'];
const ENV_SCALARS = ['az', 'el', 'fogDen', 'fogPow', 'water', 'exposure', 'bloom', 'bloomThresh', 'dark', 'vignette', 'grain'];
export const ENV = {
  night: {
    zen: [0.0035, 0.005, 0.011], hor: [0.011, 0.019, 0.04], sun: [0.045, 0.06, 0.105], amb: [0.011, 0.015, 0.028], glow: [0, 0, 0], shadow: [1, 1, 1],
    az: -32, el: 52, fogDen: 0.0125, fogPow: 1.3, water: 1, exposure: 1.1, bloom: 1.5, bloomThresh: 0.82, dark: 1, vignette: 0.6, grain: 0.055,
  },
  predawn: {
    zen: [0.012, 0.02, 0.06], hor: [0.42, 0.15, 0.1], sun: [0.1, 0.1, 0.16], amb: [0.04, 0.045, 0.075], glow: [0.5, 0.16, 0.06], shadow: [1, 1, 1],
    az: -32, el: 30, fogDen: 0.016, fogPow: 1.3, water: 1, exposure: 1.1, bloom: 1.2, bloomThresh: 0.85, dark: 1, vignette: 0.55, grain: 0.05,
  },
  dawn: {
    zen: [0.5, 0.4, 0.46], hor: [1.05, 0.7, 0.46], sun: [0.8, 0.6, 0.46], amb: [0.46, 0.4, 0.42], glow: [0.5, 0.26, 0.12], shadow: [0.74, 0.72, 0.84],
    az: -36, el: 30, fogDen: 0.05, fogPow: 1.25, water: 0.4, exposure: 1.0, bloom: 0.6, bloomThresh: 1.0, dark: 0.45, vignette: 0.3, grain: 0.04,
  },
  day: {
    zen: [0.74, 0.77, 0.82], hor: [0.95, 0.92, 0.86], sun: [0.92, 0.84, 0.72], amb: [0.5, 0.52, 0.57], glow: [0.1, 0.08, 0.05], shadow: [0.5, 0.54, 0.7],
    az: -34, el: 38, fogDen: 0.0105, fogPow: 1.55, water: 0, exposure: 1.0, bloom: 0.22, bloomThresh: 1.15, dark: 0, vignette: 0.2, grain: 0.035,
  },
  mist: {
    zen: [0.86, 0.85, 0.84], hor: [0.93, 0.9, 0.86], sun: [0.6, 0.56, 0.5], amb: [0.62, 0.62, 0.64], glow: [0.05, 0.04, 0.03], shadow: [0.8, 0.82, 0.88],
    az: -34, el: 38, fogDen: 0.09, fogPow: 1.2, water: 0, exposure: 1.0, bloom: 0.25, bloomThresh: 1.15, dark: 0, vignette: 0.12, grain: 0.035,
  },
  dusk: {
    zen: [0.014, 0.018, 0.055], hor: [0.4, 0.125, 0.055], sun: [0.75, 0.3, 0.11], amb: [0.05, 0.05, 0.095], glow: [0.5, 0.15, 0.035], shadow: [0.4, 0.38, 0.6],
    az: 174, el: 2.5, fogDen: 0.008, fogPow: 1.4, water: 0, exposure: 1.05, bloom: 1.2, bloomThresh: 0.82, dark: 1, vignette: 0.52, grain: 0.05,
  },
  bluehour: {
    zen: [0.01, 0.014, 0.04], hor: [0.1, 0.07, 0.12], sun: [0.08, 0.08, 0.14], amb: [0.03, 0.035, 0.07], glow: [0.08, 0.03, 0.02], shadow: [1, 1, 1],
    az: 168, el: 30, fogDen: 0.02, fogPow: 1.3, water: 0.9, exposure: 1.1, bloom: 0.95, bloomThresh: 0.9, dark: 1, vignette: 0.55, grain: 0.05,
  },
};
function envVec(e) {
  const v = [];
  for (const f of ENV_FIELDS) v.push(...e[f]);
  for (const s of ENV_SCALARS) v.push(e[s]);
  return v;
}

export class World {
  constructor(gfx, director, tex) {
    this.gfx = gfx; this.scene = gfx.scene; this.camera = gfx.camera; this.dir = director;
    this.tex = tex;
    this.ix = director.index;
    this.P = false; this.aspect = 1; this.w = 1; this.h = 1;
    this.camFns = []; this.envKeys = []; this.updaters = []; this.layoutFns = [];
    this.lang = 'ko'; this.ui = { allow: '허용', deny: '거부' }; this.langFns = [];   // 캔버스에 직접 쓰는 글자와 판정 글자의 말
    this.anchors = {};
    this.env = { exposure: 1, bloom: 0.5, bloomThresh: 1, dark: 1, vignette: 0.4, grain: 0.04, flash: 0 };
    this.pointer = { x: 0, y: 0, sx: 0, sy: 0, down: false, has: false, ray: new THREE.Ray() };
    this.shake = 0;
    this.time = 0;
    this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3();
    this._cam = new Array(9).fill(0); this._env = [];
    this.sun = new THREE.Vector3(0.3, 0.8, 0.5);

    U.tFiber.value = tex.fiber;

    const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 24, 16), skyMaterial());
    sky.frustumCulled = false; sky.renderOrder = -100;
    this.scene.add(sky); this.sky = sky;

    const gm = groundMaterial();
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), gm);
    ground.frustumCulled = false; ground.renderOrder = -50;
    this.scene.add(ground); this.ground = ground; this.groundMat = gm;
    this.rects = Array.from({ length: N_RECT }, () => ({ x: 0, y: 0, z: 0, hw: 0, hh: 0, i: 0, tex: 0, soft: 0.2, col: [1, 0.56, 0.2] }));

    this.decals = new Decals(4096);
    this.free = { x0: 0.43, x1: 0.96 };
    this.scene.add(this.decals.mesh);

    // 떠다니는 먼지
    const n = 700, pos = new Float32Array(n * 3), s = new Float32Array(n), rnd = mulberry32(11);
    for (let i = 0; i < n; i++) { pos[i * 3] = rnd() * 26; pos[i * 3 + 1] = rnd() * 9; pos[i * 3 + 2] = rnd() * 30; s[i] = rnd(); }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); mg.setAttribute('aS', new THREE.BufferAttribute(s, 1));
    this.motes = new THREE.Points(mg, moteMaterial());
    this.motes.frustumCulled = false; this.motes.renderOrder = 20;
    this.scene.add(this.motes);
  }

  /** 장면 id 와 장면 안 진행(0..1)으로 시간을 만든다 */
  t(id, p = 0) { return this.ix[id] + p; }
  /** 장면 안 진행(범위 밖도 그대로) */
  p(id) { return this.dir.T - this.ix[id]; }

  onCamera(fn) { this.camFns.push(fn); }
  onLayout(fn) { this.layoutFns.push(fn); }
  onUpdate(fn) { this.updaters.push(fn); }
  onLang(fn) { this.langFns.push(fn); }
  /** 말을 바꾼다: 캔버스에 그린 글자를 다시 그린다 */
  setLang(lang, ui) { this.lang = lang; if (ui) this.ui = ui; for (const fn of this.langFns) fn(lang, this.ui); }
  envKey(id, p, preset, over) { this.envKeys.push({ t: this.t(id, p), v: envVec(over ? { ...ENV[preset], ...over } : ENV[preset]) }); }

  layout(w, h) {
    this.w = w; this.h = h; this.aspect = w / h;
    this.P = this.aspect < 0.82;
    this.narrow = w <= 860 || this.aspect < 0.8;
    // 넓은 화면에서 그림이 놓일 자리: 왼쪽 글 기둥의 오른쪽 끝부터 오른쪽 장 표시 앞까지(화면 너비에 대한 비율)
    this.free = { x0: 0.43, x1: 0.96 };
    if (!this.narrow && !this.P) {
      const col = document.querySelector('.beat.cl');
      const cs = col ? getComputedStyle(col) : null;
      const right = cs ? parseFloat(cs.left) + parseFloat(cs.width) : NaN;
      if (right > 0) this.free.x0 = Math.min(0.5, (right + Math.max(36, w * 0.028)) / w);
      this.free.x1 = 1 - Math.max(46, w * 0.036) / w;
    }
    for (const fn of this.layoutFns) fn(this);
    const P = this.P, keys = [];
    const baseFov = P ? 46 : 31;
    const add = (id, p, pos, look, o = {}) => {
      const fov = o.fov ?? baseFov;
      let px = pos[0], py = pos[1], pz = pos[2];
      if (o.fit && o.fit[0]) {
        const D = this.fitDist(o.fit, fov);
        let dx = px - look[0], dy = py - look[1], dz = pz - look[2];
        const L = Math.hypot(dx, dy, dz) || 1;
        px = look[0] + (dx / L) * D; py = look[1] + (dy / L) * D; pz = look[2] + (dz / L) * D;
      }
      const sh = o.shift ?? [0, 0];
      keys.push({ t: this.t(id, p), v: [px, py, pz, look[0], look[1], look[2], fov, sh[0], sh[1]] });
    };
    for (const fn of this.camFns) fn(add, P, this);
    this.camTrack = new Track(keys);
    this.envKeys.sort((a, b) => a.t - b.t);
    this.gfx.motes = this.motes;
    this.motes.material.uniforms.uScale.value = h * this.gfx.dpr * this.gfx.scale;
  }

  /** fit 값 [너비, 높이]가 화면에 다 들어오는 카메라 거리 */
  fitDist(fit, fov = this.P ? 46 : 31) {
    const vf = Math.tan((fov * D2R) / 2);
    return Math.max(fit[0] / (2 * vf * this.aspect), fit[1] / (2 * vf));
  }
  /** 너비 w 인 그림이 글 옆 빈자리에 들어가게 하는 fit 값. 글이 아래에 놓이는 좁은 화면에서는 화면 너비를 거의 다 쓴다 */
  fitFree(w, h) {
    const f = this.narrow || this.P ? 0.9 : (this.free.x1 - this.free.x0) * 0.94;
    return [w / f, h];
  }

  /** 글이 놓이는 자리를 비우려고 화면 중심을 옮기는 양 */
  shift(k = 1) {
    const kv = Math.min(k, 1);
    if (this.P) return [0, 0.3 * kv];
    if (this.narrow) return [0, 0.2 * kv];
    return [(k / 1.24) * (this.free.x0 + this.free.x1 - 1), 0];   // k 가 1.24 이면 보는 곳이 빈자리 한가운데에 온다
  }

  project(x, y, z, name) {
    const v = this._v.set(x, y, z).project(this.camera);
    const a = this.anchors[name] || (this.anchors[name] = { x: 0, y: 0, on: false });
    a.x = (v.x * 0.5 + 0.5) * this.w; a.y = (1 - (v.y * 0.5 + 0.5)) * this.h;
    a.on = v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
    return a;
  }

  /* 그림자: 해 반대쪽으로 바닥(y=0)에 떨어뜨린다 */
  shadowFlat(x, y, z, hx, hz, yaw, op = 0.5, blur = 0.03) {
    const L = this.sun; if (L.y < 0.03) return;
    const k = y / L.y;
    this.decals.flat(x - L.x * k, z - L.z * k, hx, hz, blur + y * 0.16, op / (1 + y * 0.35), 0, 0, 0, yaw);
  }
  /** 임의로 선 네모(중심 c, 반쪽 축 u·v)의 바닥 그림자 */
  shadowQuad(cx, cy, cz, ux, uy, uz, vx, vy, vz, op = 0.5, blur = 0.04) {
    const L = this.sun; if (L.y < 0.03) return;
    const kc = cy / L.y, ku = uy / L.y, kv = vy / L.y;
    this.decals.push(cx - L.x * kc, 0.004, cz - L.z * kc, ux - L.x * ku, 0, uz - L.z * ku, vx - L.x * kv, 0, vz - L.z * kv, blur + cy * 0.1, op, 0);
  }
  /** z=zp 인 벽에 떨어지는 그림자 */
  shadowOnZ(zp, cx, cy, cz, ux, uy, uz, vx, vy, vz, op = 0.5, blur = 0.03, hole = 0, hx = 0, hy = 0) {
    const L = this.sun; if (L.z < 0.05) return null;
    const kc = (cz - zp) / L.z, ku = uz / L.z, kv = vz / L.z;
    const X = cx - L.x * kc, Y = cy - L.y * kc;
    this.decals.push(X, Y, zp + 0.006, ux - L.x * ku, uy - L.y * ku, 0, vx - L.x * kv, vy - L.y * kv, 0, blur + Math.abs(kc) * 0.02, op, 0, 0, hole, hx, hy);
    return [X, Y];
  }

  update(dt, time) {
    this.time = time; this.dt = dt;
    const T = this.dir.T;
    this.T = T;
    U.uTime.value = time;

    // 하늘빛
    const e = sampleLinear(this.envKeys, T, this._env);
    let k = 0;
    U.uSkyZen.value.set(e[k++], e[k++], e[k++]);
    U.uSkyHor.value.set(e[k++], e[k++], e[k++]);
    U.uSunCol.value.set(e[k++], e[k++], e[k++]);
    U.uAmbCol.value.set(e[k++], e[k++], e[k++]);
    U.uSunGlow.value.set(e[k++], e[k++], e[k++]);
    U.uShadowCol.value.set(e[k++], e[k++], e[k++]);
    const az = e[k++] * D2R, el = e[k++] * D2R;
    this.sun.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    U.uSunDir.value.copy(this.sun);
    U.uFogDen.value = e[k++]; U.uFogPow.value = e[k++]; U.uWater.value = e[k++];
    const env = this.env;
    env.exposure = e[k++]; env.bloom = e[k++]; env.bloomThresh = e[k++]; env.dark = e[k++]; env.vignette = e[k++]; env.grain = e[k++];
    env.water = U.uWater.value;
    env.flash = 0;

    // 카메라
    const c = this.camTrack.at(T, this._cam);
    const ptr = this.pointer;
    ptr.sx = damp(ptr.sx, ptr.x, 3, dt); ptr.sy = damp(ptr.sy, ptr.y, 3, dt);
    const cam = this.camera;
    let px = c[0], py = c[1], pz = c[2];
    const lx = c[3], ly = c[4], lz = c[5];
    let fx = lx - px, fy = ly - py, fz = lz - pz;
    const dist = Math.hypot(fx, fy, fz) || 1;
    fx /= dist; fy /= dist; fz /= dist;
    // 내려다볼수록 화면의 위쪽을 길 방향(-z)으로 돌린다
    const s = sat((Math.abs(fy) - 0.72) / 0.26), ss = s * s * (3 - 2 * s);
    let ux = 0, uy = 1 - ss, uz = -ss;
    let rx = fy * uz - fz * uy, ry = fz * ux - fx * uz, rz = fx * uy - fy * ux;
    const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
    ux = ry * fz - rz * fy; uy = rz * fx - rx * fz; uz = rx * fy - ry * fx;
    // 숨 쉬듯 조금 흔들리고, 포인터를 따라 살짝 비켜 선다
    const amp = Math.min(0.06, dist * 0.004) * (this.still ? 0 : 1);
    const wob = this.shake;
    const ox = (Math.sin(time * 0.31) * 0.6 + Math.sin(time * 0.47 + 1.3) * 0.4) * amp + ptr.sx * Math.min(0.3, dist * 0.018) + (Math.sin(time * 71) * 0.5 + Math.sin(time * 113)) * wob * 0.03;
    const oy = (Math.sin(time * 0.27 + 2.1) * 0.6 + Math.sin(time * 0.53) * 0.4) * amp * 0.7 + ptr.sy * Math.min(0.2, dist * 0.011) + (Math.sin(time * 89 + 1) * 0.5 + Math.sin(time * 127)) * wob * 0.03;
    px += rx * ox + ux * oy; py += ry * ox + uy * oy; pz += rz * ox + uz * oy;
    if (py < 0.25) py = 0.25;
    this.shake = Math.max(0, this.shake - dt * 2.6);
    cam.matrix.set(rx, ux, -fx, px, ry, uy, -fy, py, rz, uz, -fz, pz, 0, 0, 0, 1);
    cam.matrixWorld.copy(cam.matrix);
    cam.matrixWorldInverse.copy(cam.matrix).invert();
    cam.position.set(px, py, pz);
    cam.fov = c[6]; cam.aspect = this.aspect; cam.near = 0.08; cam.far = 1400;
    cam.updateProjectionMatrix();
    cam.projectionMatrix.elements[8] = -c[7];
    cam.projectionMatrix.elements[9] = -c[8];
    // 좁은 화면: 글이 높이 올라오는 대목에서는 머리 줄 바로 아래를 기준으로 그림을 줄여 글 자리를 내준다
    if (this.narrow) {
      const kT = this.dir.room(this.h, this.P);
      const k = this.room = this.room == null || this.still ? kT : damp(this.room, kT, 8, dt);
      const A = ROOM_TOP, B = this.P && this.h < ROOM_REF ? (this.h * ROOM_TOP) / ROOM_REF : ROOM_TOP;   // 구도를 잡은 화면에서 B 였던 높이가 A 에 온다
      const e = cam.projectionMatrix.elements;
      e[0] *= k; e[5] *= k; e[8] *= k; e[9] = e[9] * k - ((1 - k) - (2 * (A - k * B)) / this.h);
    } else this.room = 1;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    U.uCamPos.value.set(px, py, pz);
    this.camRight = [rx, ry, rz]; this.camUp = [ux, uy, uz]; this.camFwd = [fx, fy, fz];
    this.sky.position.set(px, py, pz); this.sky.updateMatrixWorld();
    this.ground.position.set(px, 0, pz); this.ground.updateMatrixWorld();

    // 포인터가 가리키는 방향
    if (ptr.has) {
      this._v.set(ptr.nx, ptr.ny, 0.5).unproject(cam).sub(cam.position).normalize();
      ptr.ray.origin.copy(cam.position); ptr.ray.direction.copy(this._v);
    }

    for (const r of this.rects) r.i = 0;
    this.decals.begin();
    for (const fn of this.updaters) fn(this, dt, time);
    this.decals.end();

    const gu = this.groundMat.uniforms;
    for (let i = 0; i < N_RECT; i++) {
      const r = this.rects[i];
      gu.uRectA.value[i].set(r.x, r.y, r.z, r.hw);
      gu.uRectB.value[i].set(r.hh, r.i, r.tex, r.soft);
      gu.uRectC.value[i].set(r.col[0], r.col[1], r.col[2]);
    }
    this.motes.material.uniforms.uAmt.value = lerp(0.12, 1, env.dark) * (this.moteAmt ?? 1);
  }
}

export { D2R };
