// 렌더러, 후처리, 함께 쓰는 유니폼과 재질
import * as THREE from 'three';
import { lin } from './util.js';

const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

/** 모든 재질이 함께 보는 값 */
export const U = {
  uTime: { value: 0 },
  uCamPos: { value: new THREE.Vector3() },
  uSkyZen: { value: new THREE.Vector3() },
  uSkyHor: { value: new THREE.Vector3() },
  uSunDir: { value: new THREE.Vector3(0.3, 0.8, 0.5).normalize() },
  uSunCol: { value: new THREE.Vector3() },
  uAmbCol: { value: new THREE.Vector3() },
  uSunGlow: { value: new THREE.Vector3() },
  uShadowCol: { value: new THREE.Vector3(0.6, 0.63, 0.7) },
  uFogDen: { value: 0.012 },
  uFogPow: { value: 1.35 },
  uWater: { value: 1 },
  uPaperCol: { value: V3(lin(0xf6f1e6)) },
  uGroundCol: { value: V3(lin(0xebe3d3)) },
  uRedCol: { value: V3(lin(0xcf3a22)) },
  tFiber: { value: null },
};

export const COMMON = /* glsl */ `
uniform float uTime;
uniform vec3 uCamPos;
uniform vec3 uSkyZen, uSkyHor, uSunDir, uSunCol, uAmbCol, uSunGlow, uShadowCol;
uniform float uFogDen, uFogPow, uWater;
float hash11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float hash21(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.1; a*=.5; } return s; }
vec3 skyColor(vec3 rd){
  float h=rd.y;
  vec3 c=mix(uSkyHor,uSkyZen,pow(clamp(h,0.,1.),.5));
  c=mix(c,uSkyHor*.94,smoothstep(0.,-.5,h));
  float s=max(dot(rd,uSunDir),0.);
  c+=uSunGlow*(pow(s,120.)*1.1+pow(s,14.)*.3+pow(s,3.)*.08);
  return c;
}
float fogAmount(vec3 wp){ float d=distance(wp,uCamPos); return 1.-exp(-pow(d*uFogDen,uFogPow)); }
vec3 applyFog(vec3 col, vec3 wp){
  vec3 v=wp-uCamPos; float d=length(v);
  float f=1.-exp(-pow(d*uFogDen,uFogPow));
  return mix(col,skyColor(v/max(d,1e-4)),clamp(f,0.,1.));
}
`;

const VS_HEAD = /* glsl */ `
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
`;
const FS_HEAD = /* glsl */ `
precision highp float;
precision highp sampler2D;
out highp vec4 o;
`;

function raw(opts) {
  return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, ...opts });
}
const shared = (...names) => Object.fromEntries(names.map((n) => [n, U[n]]));
const ENV = ['uTime', 'uCamPos', 'uSkyZen', 'uSkyHor', 'uSunDir', 'uSunCol', 'uAmbCol', 'uSunGlow', 'uShadowCol', 'uFogDen', 'uFogPow', 'uWater'];

/* ───────────── 하늘 ───────────── */
export function skyMaterial() {
  return raw({
    uniforms: { ...shared(...ENV) },
    vertexShader: VS_HEAD + /* glsl */ `
      in vec3 position; out vec3 vDir;
      void main(){ vDir=position; vec4 p=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); gl_Position=p.xyww; }`,
    fragmentShader: FS_HEAD + COMMON + /* glsl */ `
      in vec3 vDir;
      void main(){
        vec3 rd=normalize(vDir);
        vec3 c=skyColor(rd);
        float m=fbm(rd.xz/(abs(rd.y)+.35)*1.6+uTime*.004);
        c*=1.+(m-.5)*.12*smoothstep(.0,.5,rd.y);
        o=vec4(c,1.);
      }`,
    side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth,
  });
}

/* ───────────── 바닥: 낮에는 한지, 밤에는 먹물 ───────────── */
export const N_RECT = 4;
export function groundMaterial() {
  return raw({
    uniforms: {
      ...shared(...ENV, 'tFiber', 'uPaperCol', 'uGroundCol', 'uRedCol'),
      uRectA: { value: Array.from({ length: N_RECT }, () => new THREE.Vector4()) },
      uRectB: { value: Array.from({ length: N_RECT }, () => new THREE.Vector4()) },
      uRectC: { value: Array.from({ length: N_RECT }, () => new THREE.Vector3()) },
      tRectArt: { value: null },
      uRip: { value: 1 },
    },
    vertexShader: VS_HEAD + /* glsl */ `
      in vec3 position; out vec3 vW;
      void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: FS_HEAD + COMMON + /* glsl */ `
      #define NR ${N_RECT}
      in vec3 vW;
      uniform sampler2D tFiber, tRectArt;
      uniform vec3 uPaperCol, uGroundCol, uRedCol;
      uniform vec4 uRectA[NR]; uniform vec4 uRectB[NR]; uniform vec3 uRectC[NR];
      uniform float uRip;
      vec3 paperGround(vec2 p){
        vec4 f=texture(tFiber,p*.46);
        float mott=texture(tFiber,p*.093+vec2(.31,.57)).g;
        float big=texture(tFiber,p*.017+vec2(.11,.73)).g;
        vec2 dh=(f.ba-.5)*2.;
        vec3 N=normalize(vec3(-dh.x*1.3,1.,-dh.y*1.3));
        float ndl=max(dot(N,uSunDir),0.);
        float fine=texture(tFiber,p*1.9+vec2(.7,.2)).r;
        vec3 alb=uGroundCol*(.94+.1*(mott-.5)+.09*(big-.5)+.06*f.r+.035*fine);
        alb=mix(alb,alb*vec3(1.02,.99,.93),big);
        return alb*(uAmbCol+uSunCol*ndl);
      }
      vec3 waterGround(vec3 wp, vec3 rd){
        vec2 p=wp.xz; float t=uTime;
        float dc=length(wp-uCamPos);
        vec2 vd=normalize(wp.xz-uCamPos.xz+1e-4);          // 보는 방향
        vec2 sd=vec2(-vd.y,vd.x);
        vec2 q=vec2(dot(p,sd)*.55,dot(p,vd)*2.6);          // 보는 방향으로 촘촘한 물결
        float e=.07;
        float a0=fbm(q+vec2(t*.05,-t*.16)), a1=fbm(q+vec2(0.,e)+vec2(t*.05,-t*.16)), a2=fbm(q+vec2(e,0.)+vec2(t*.05,-t*.16));
        vec2 q2=vec2(dot(p,sd)*1.7,dot(p,vd)*8.5)+vec2(-t*.11,t*.33);
        float b0=vnoise(q2), b1=vnoise(q2+vec2(0.,e)), b2=vnoise(q2+vec2(e,0.));
        float fade=1./(1.+dc*.03);
        float gv=((a0-a1)*2.4+(b0-b1)*.8)*fade;            // 앞뒤 기울기
        float gs=((a0-a2)*.5+(b0-b2)*.25)*fade;            // 좌우 기울기
        vec3 n=normalize(vec3(sd.x*gs+vd.x*gv,1./max(uRip,1e-3),sd.y*gs+vd.y*gv));
        vec3 rr=reflect(rd,n);
        rr.y=abs(rr.y);
        float fres=.025+.975*pow(1.-max(dot(-rd,n),0.),5.);
        vec3 col=vec3(.0028,.0033,.0052)+skyColor(rr)*fres*.85;
        for(int i=0;i<NR;i++){
          vec4 A=uRectA[i], B=uRectB[i];
          if(B.y<=0.) continue;
          float tz=(A.z-wp.z)/rr.z;
          if(tz<=0.) continue;
          vec3 h=wp+rr*tz;
          vec2 uvq=(h.xy-A.xy)/vec2(A.w,B.x);
          float soft=B.w*(1.+tz*.05);
          float m=smoothstep(1.+soft,1.-soft,abs(uvq.x))*smoothstep(1.+soft*.5,1.-soft*.5,abs(uvq.y));
          vec3 c=uRectC[i];
          if(B.z>.5){
            vec4 a=textureLod(tRectArt,clamp(uvq*.5+.5,0.,1.),2.2+tz*.3);
            vec3 cc=c*exp(-a.r*2.6);
            c=mix(cc,uRedCol*dot(c,vec3(.45))*1.7,clamp(a.g,0.,1.));
          }
          col+=c*m*B.y*max(fres,.5)*exp(-tz*.01);
        }
        return col;
      }
      void main(){
        vec3 rd=normalize(vW-uCamPos);
        vec3 col=vec3(0.);
        if(uWater<.999) col=paperGround(vW.xz);
        if(uWater>.001) col=mix(col,waterGround(vW,rd),uWater);
        col=applyFog(col,vW);
        o=vec4(col,1.);
      }`,
  });
}

/* ───────────── 종이(판, 문, 쪽지) ───────────── */
const PAPER_VS = /* glsl */ `
  in vec3 position; in vec2 uv; in vec3 normal;
  #ifdef INST
  in mat4 instanceMatrix; in vec4 aI; out vec4 vI;
  #endif
  uniform float uTime, uFlutter;
  out vec2 vUv; out vec3 vW; out vec3 vN;
  void main(){
    vec3 p=position; mat4 M=modelMatrix;
    float ph=0.;
    #ifdef INST
      M=modelMatrix*instanceMatrix; vI=aI; ph=aI.y*40.;
    #else
      ph=modelMatrix[3].x*1.7+modelMatrix[3].z*.9;
    #endif
    float w=sin(uTime*.9+ph+uv.y*2.6)*.6+sin(uTime*1.7+ph*1.3+uv.x*3.1)*.4;
    p.z+=w*uFlutter*(.25+uv.y*(1.-uv.y)*2.+abs(uv.x-.5));
    vec4 wp=M*vec4(p,1.);
    vW=wp.xyz; vN=normalize(mat3(M)*normal); vUv=uv;
    gl_Position=projectionMatrix*viewMatrix*wp;
  }`;
const PAPER_FS = /* glsl */ `
  in vec2 vUv; in vec3 vW; in vec3 vN;
  #ifdef INST
  in vec4 vI;
  #endif
  uniform sampler2D tFiber;
  uniform vec3 uPaperCol, uRedCol, uGlowCol, uTint;
  #ifdef ART
  uniform sampler2D tArt; uniform float uReveal, uSoft;
  #endif
  uniform vec2 uSize;
  uniform float uGlow, uGlowShape, uTrans, uInk, uBright, uMist, uRedGlow;
  uniform vec4 uGridA, uGridB, uHole;
  uniform vec3 uCells;   // 조건 칸 세 개(0..1 채움)
  uniform vec4 uCellBox; // x0,y0,칸 크기,간격 (uv)
  #ifdef SCRIB
  uniform sampler2D tScrib;
  float scrib(vec2 uv, float seed){
    vec2 cell=vec2(floor(fract(seed*7.31)*4.),floor(fract(seed*3.17)*4.));
    return texture(tScrib,(cell+clamp(uv,.02,.98))/4.).r;
  }
  #endif
  void main(){
    vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N;
    vec2 fuv=vUv*uSize*1.25;
    vec4 f=texture(tFiber,fuv);
    float mott=texture(tFiber,fuv*.21+.31).g;
    float fiber=f.r;
    float glowAmt=uGlow, tone=1., seed=0., mist=uMist;
    #ifdef INST
      glowAmt*=vI.x; seed=vI.y; tone=vI.z; mist=max(mist,vI.w);
    #endif
    vec3 paper=uPaperCol*uTint*(.955+.08*(mott-.5)+.05*fiber)*uBright;
    float edgeD=min(min(vUv.x,1.-vUv.x)*uSize.x,min(vUv.y,1.-vUv.y)*uSize.y);
    paper*=mix(.86,1.,smoothstep(0.,.014,edgeD));
    float ink=0., red=0.;
    #ifdef ART
      vec4 a=texture(tArt,vUv);
      float rv=smoothstep(a.b-uSoft,a.b+1e-4,uReveal*(1.+uSoft));
      ink=a.r*rv; red=a.g*rv;
    #endif
    #ifdef SCRIB
      vec2 sfw=fwidth(vUv)*vec2(256.,368.);
      float slod=clamp(log2(max(sfw.x,sfw.y)+1e-4),0.,3.);
      ink+=min(1.,scrib(vUv,seed)*(1.+slod*1.1))*tone*.85;
    #endif
    if(uGridA.w>0.){
      vec2 g=(vUv-uGridB.xy)/(uGridB.zw-uGridB.xy);
      if(g.x>-.002&&g.x<1.002&&g.y>-.002&&g.y<1.002){
        vec2 c=g*uGridA.xy; vec2 fw=fwidth(c);
        vec2 d=abs(fract(c-.5)-.5);
        vec2 l=1.-smoothstep(uGridA.z*fw,uGridA.z*fw+fw,d);
        red=max(red,max(l.x,l.y)*uGridA.w);
      }
    }
    if(uCellBox.z>0.){
      for(int i=0;i<3;i++){
        vec2 c0=uCellBox.xy+vec2(float(i)*(uCellBox.z+uCellBox.w),0.);
        vec2 q=(vUv-c0)/vec2(uCellBox.z*uSize.y/uSize.x,uCellBox.z);
        if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.){
          vec2 e=min(q,1.-q); float edge=min(e.x,e.y);
          float fwq=fwidth(q.y);
          float frame=1.-smoothstep(.055,.055+fwq,edge);
          float fill=smoothstep(.0,.25,uCells[i])*smoothstep(.12-fwq,.12,edge);
          float nz=vnoise(q*9.+float(i)*7.)*.25+fiber*.25;
          fill*=smoothstep(.0,.4,uCells[i]*1.3-(1.-q.y)*.3-nz*.4+.1);
          red=max(red,max(frame*.9,fill));
        }
      }
    }
    if(uHole.w>.5){
      vec2 hq=(vUv-uHole.xy)*vec2(uSize.x/uSize.y,1.);
      float hd=length(hq)-uHole.z;
      if(hd<0.) discard;
    }
    float ndl=dot(N,uSunDir);
    float thick=.8+.6*(mott-.5)-.35*fiber;
    vec3 light=uAmbCol+uSunCol*max(ndl,0.)+uSunCol*max(-ndl,0.)*uTrans*(1.3-thick*.5);
    vec2 cc=vUv-.5; float hot=exp(-dot(cc*vec2(1.,uSize.y/uSize.x),cc*vec2(1.,uSize.y/uSize.x))*uGlowShape);
    vec3 glow=uGlowCol*glowAmt*(.5+.8*hot)*(1.32-thick*.5);
    vec3 col=paper*light+glow;
    float gran=1.+.55*(fiber-.3);
    col*=exp(-ink*uInk*gran*vec3(1.,.985,.94));
    vec3 redLit=uRedCol*(light+glow*uRedGlow);
    col=mix(col,redLit,clamp(red*(.92+.3*(fiber-.3)),0.,1.));
    vec3 v=vW-uCamPos; float d=length(v);
    float fg=1.-exp(-pow(d*uFogDen,uFogPow));
    col=mix(col,skyColor(v/max(d,1e-4)),clamp(max(fg,mist),0.,1.));
    o=vec4(col,1.);
  }`;

export function paperMaterial({ art = null, inst = false, scrib = false, size = [1, 1] } = {}) {
  const defines = {};
  if (art) defines.ART = 1;
  if (inst) defines.INST = 1;
  if (scrib) defines.SCRIB = 1;
  return raw({
    defines,
    uniforms: {
      ...shared(...ENV, 'tFiber', 'uPaperCol', 'uRedCol'),
      tArt: { value: art }, tScrib: { value: null },
      uReveal: { value: 1 }, uSoft: { value: 0.08 },
      uSize: { value: new THREE.Vector2(size[0], size[1]) },
      uGlow: { value: 0 }, uGlowShape: { value: 3 }, uGlowCol: { value: V3([1.0, 0.56, 0.2]) },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
      uTrans: { value: 0.45 }, uInk: { value: 3.2 }, uBright: { value: 1 }, uMist: { value: 0 }, uRedGlow: { value: 1.6 },
      uFlutter: { value: 0 },
      uGridA: { value: new THREE.Vector4(1, 1, 0.6, 0) }, uGridB: { value: new THREE.Vector4(0, 0, 1, 1) },
      uHole: { value: new THREE.Vector4(0.5, 0.5, 0.1, 0) },
      uCells: { value: new THREE.Vector3() }, uCellBox: { value: new THREE.Vector4(0, 0, 0, 0) },
    },
    vertexShader: VS_HEAD + PAPER_VS,
    fragmentShader: FS_HEAD + COMMON + PAPER_FS,
    side: THREE.DoubleSide,
  });
}

/* ───────────── 먹물 위에 비친 등불 ───────────── */
export function streakMaterial() {
  return raw({
    uniforms: { ...shared(...ENV), uGlowCol: { value: V3([1.0, 0.56, 0.2]) }, uGain: { value: 1 } },
    vertexShader: VS_HEAD + /* glsl */ `
      in vec3 position; in mat4 instanceMatrix; in vec4 aI;
      uniform vec3 uCamPos;
      out vec2 vQ; out float vG; out vec3 vW; out float vS;
      void main(){
        vec3 c=instanceMatrix[3].xyz;
        float sx=length(instanceMatrix[0].xyz);
        float h=max(c.y,.02);
        float t=uCamPos.y/(uCamPos.y+h);
        vec3 hit=uCamPos+(vec3(c.x,-h,c.z)-uCamPos)*t;
        vec2 fw=normalize(hit.xz-uCamPos.xz);
        vec2 rt=vec2(-fw.y,fw.x);
        float dist=length(hit.xz-uCamPos.xz);
        float len=(.3+h*.75)*(1.+dist*.05)*sx*2.;
        float wid=.2*sx*2.;
        vec2 xz=hit.xz+rt*position.x*wid+fw*position.y*len;
        vW=vec3(xz.x,.012,xz.y);
        vQ=position.xy; vG=aI.x*step(.001,sx); vS=aI.y;
        gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
      }`,
    fragmentShader: FS_HEAD + COMMON + /* glsl */ `
      in vec2 vQ; in float vG; in vec3 vW; in float vS;
      uniform vec3 uGlowCol; uniform float uGain;
      void main(){
        if(vG<=.001) discard;
        float ax=1.-smoothstep(.0,1.,abs(vQ.x));
        float ay=exp(-vQ.y*vQ.y*2.6);
        float rip=vnoise(vec2(vW.x*1.4+vS*9.,vW.z*7.-uTime*.8))*.7+vnoise(vec2(vW.x*3.+vS*3.,vW.z*19.+uTime*1.2))*.55;
        float a=ax*ax*ay*smoothstep(.42,1.02,rip);
        vec3 col=uGlowCol*vG*a*uGain*uWater;
        col*=1.-fogAmount(vW);
        o=vec4(col,1.);
      }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
}

/* ───────────── 그림자·먹 자국(곱하기로 얹는 납작한 네모) ───────────── */
export function decalMaterial() {
  return raw({
    uniforms: { ...shared(...ENV, 'tFiber', 'uRedCol') },
    vertexShader: VS_HEAD + /* glsl */ `
      in vec3 position; in vec3 aC; in vec3 aU; in vec3 aV; in vec4 aP; in vec4 aQ;
      out vec2 vQ; out vec2 vH; out vec4 vP; out vec4 vQQ; out vec3 vW;
      void main(){
        float lu=max(length(aU),1e-5), lv=max(length(aV),1e-5);
        float pad=aP.x*1.5;
        vec2 s=vec2(1.+pad/lu,1.+pad/lv);
        vec3 w=aC+aU*position.x*s.x+aV*position.y*s.y;
        vQ=position.xy*s*vec2(lu,lv); vH=vec2(lu,lv); vP=aP; vQQ=aQ; vW=w;
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      }`,
    fragmentShader: FS_HEAD + COMMON + /* glsl */ `
      in vec2 vQ; in vec2 vH; in vec4 vP; in vec4 vQQ; in vec3 vW;
      uniform sampler2D tFiber; uniform vec3 uRedCol;
      void main(){
        float b=max(vP.x,1e-4), op=vP.y, kind=vP.z, seed=vP.w;
        vec2 e=vH-abs(vQ);
        float a=0.; vec3 tint=uShadowCol;
        vec2 fuv=vW.xz*.46; if(abs(dot(normalize(cross(dFdx(vW),dFdy(vW))),vec3(0.,1.,0.)))<.5) fuv=vW.xy*.46;
        float fiber=texture(tFiber,fuv).r;
        if(kind<.5){            // 부드러운 그림자
          a=smoothstep(-b,b,e.x)*smoothstep(-b,b,e.y);
          if(vQQ.x>0.) a*=smoothstep(vQQ.x-b*1.2,vQQ.x+b*1.2,length(vQ-vQQ.yz));
          a*=1.-uWater;
        } else if(kind<1.5){    // 먹 점
          float r=length(vQ/vH); float n=vnoise(vQ/vH*3.+seed*17.)*.5+fiber*.6;
          a=1.-smoothstep(.78-b,.86+b,r+(n-.5)*.16);
          a*=.7+.3*smoothstep(.2,.9,r+(n-.5)*.3)+.25*(fiber-.3);
          a*=mix(1.,smoothstep(.2,.75,n+vQQ.x*.9-.2),1.-vQQ.x);
          tint=vec3(.035,.036,.045);
        } else if(kind<2.5){    // 먹 네모(칸 채움)
          vec2 q=e/vH; float n=vnoise(vQ*14.+seed*31.)*.5+fiber*.6;
          a=smoothstep(.0,.07,min(q.x,q.y)+(n-.55)*.08);
          a*=.82+.3*(fiber-.3)+.12*n;
          tint=vec3(.04,.041,.05);
        } else if(kind<3.5){    // 인주 네모(채움)
          vec2 q=e/vH; float n=vnoise(vQ*16.+seed*31.)*.5+fiber*.5;
          a=smoothstep(.0,.06,min(q.x,q.y)+(n-.5)*.06)*(.86+.3*(fiber-.3));
          tint=uRedCol*1.02;
        } else if(kind<4.5){    // 인주 칸(테두리만)
          float w=max(vQQ.x,fwidth(vQ.x)*1.1);
          float d=min(e.x,e.y);
          a=smoothstep(-fwidth(d),0.,d)*(1.-smoothstep(w,w+fwidth(d),d));
          a*=.82+.3*(fiber-.3);
          tint=uRedCol*1.05;
        } else if(kind<5.5){    // 먹 줄(붓질): 길이 방향으로 먹이 마른다
          float t=vQ.x/vH.x*.5+.5;
          float br=texture(tFiber,vec2(vQ.y*3.1+seed*.37,t*.07+seed)).r;
          float dry=mix(1.,smoothstep(.15,.6,br+.55-t*vQQ.x*1.1),vQQ.x);
          float ey=1.-smoothstep(.7,1.,abs(vQ.y/vH.y)+(br-.4)*.5);
          float ex=smoothstep(0.,.06,t)*(1.-smoothstep(.93,1.,t+(br-.4)*.1));
          a=ey*ex*dry*(.8+.3*(fiber-.3));
          tint=vec3(.04,.041,.05);
        } else {               // 인주 점
          float r=length(vQ/vH); float n=fiber;
          a=(1.-smoothstep(.8,.9,r+(n-.4)*.14))*(.86+.3*(fiber-.3));
          tint=uRedCol;
        }
        a*=op*(1.-fogAmount(vW));
        o=vec4(mix(vec3(1.),tint,clamp(a,0.,1.)),1.);
      }`,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    depthWrite: false, transparent: true, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
}

/** 매 프레임 다시 채우는 납작한 자국 묶음 */
export class Decals {
  constructor(cap = 4096) {
    this.cap = cap; this.n = 0;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const mk = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.aC = mk(3); this.aU = mk(3); this.aV = mk(3); this.aP = mk(4); this.aQ = mk(4);
    g.setAttribute('aC', this.aC); g.setAttribute('aU', this.aU); g.setAttribute('aV', this.aV); g.setAttribute('aP', this.aP); g.setAttribute('aQ', this.aQ);
    this.geo = g;
    this.mesh = new THREE.Mesh(g, decalMaterial());
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }
  begin() { this.n = 0; }
  /** c:중심, u,v:반쪽 축(세계 좌표), blur, op, kind, seed, q0 */
  push(cx, cy, cz, ux, uy, uz, vx, vy, vz, blur, op, kind = 0, seed = 0, q0 = 0, q1 = 0, q2 = 0) {
    if (this.n >= this.cap || op <= 0.002) return;
    const i = this.n++, a = i * 3, b = i * 4;
    const C = this.aC.array, Uu = this.aU.array, Vv = this.aV.array, P = this.aP.array, Q = this.aQ.array;
    C[a] = cx; C[a + 1] = cy; C[a + 2] = cz;
    Uu[a] = ux; Uu[a + 1] = uy; Uu[a + 2] = uz;
    Vv[a] = vx; Vv[a + 1] = vy; Vv[a + 2] = vz;
    P[b] = blur; P[b + 1] = op; P[b + 2] = kind; P[b + 3] = seed;
    Q[b] = q0; Q[b + 1] = q1; Q[b + 2] = q2; Q[b + 3] = 0;
  }
  /** 바닥(y=0)에 눕힌 네모 */
  flat(x, z, hx, hz, blur, op, kind = 0, seed = 0, q0 = 0, rot = 0, y = 0.004) {
    const c = Math.cos(rot), s = Math.sin(rot);
    this.push(x, y, z, hx * c, 0, -hx * s, hz * s, 0, hz * c, blur, op, kind, seed, q0);
  }
  end() {
    this.geo.instanceCount = this.n;
    for (const a of [this.aC, this.aU, this.aV, this.aP, this.aQ]) {
      a.clearUpdateRanges?.();
      a.addUpdateRange?.(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
    this.mesh.visible = this.n > 0;
  }
}

/* ───────────── 붉은 살(주칠 막대) ───────────── */
export function barMaterial() {
  return raw({
    uniforms: { ...shared(...ENV, 'uRedCol'), uGrow: { value: 0 }, uSpan: { value: 0.12 }, uMist: { value: 0 }, uEmit: { value: 0 } },
    vertexShader: VS_HEAD + /* glsl */ `
      in vec3 position; in vec3 normal; in mat4 instanceMatrix; in float aBirth;
      uniform float uGrow, uSpan;
      out vec3 vW; out vec3 vN; out float vK;
      void main(){
        float k=clamp((uGrow-aBirth)/uSpan,0.,1.); k=k*k*(3.-2.*k);
        vec3 p=position; p.x=(p.x+.5)*k-.5;
        float thick=mix(.0,1.,step(.001,k));
        p.yz*=thick;
        vec4 w=modelMatrix*instanceMatrix*vec4(p,1.);
        vW=w.xyz; vN=normalize(mat3(modelMatrix*instanceMatrix)*normal); vK=k;
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: FS_HEAD + COMMON + /* glsl */ `
      in vec3 vW; in vec3 vN; in float vK;
      uniform vec3 uRedCol; uniform float uMist, uEmit;
      void main(){
        if(vK<=.001) discard;
        vec3 N=normalize(vN); vec3 V=normalize(uCamPos-vW);
        float ndl=max(dot(N,uSunDir),0.);
        vec3 H=normalize(V+uSunDir);
        float sp=pow(max(dot(N,H),0.),60.);
        float fr=pow(1.-max(dot(N,V),0.),4.);
        vec3 col=uRedCol*(uAmbCol*1.05+uSunCol*ndl*1.1+uEmit*(.6+.6*fr))+uSunCol*sp*.35+skyColor(reflect(-V,N))*fr*.12;
        vec3 v=vW-uCamPos; float d=length(v);
        float fg=1.-exp(-pow(d*uFogDen,uFogPow));
        col=mix(col,skyColor(v/d),clamp(max(fg,uMist),0.,1.));
        o=vec4(col,1.);
      }`,
  });
}

/* ───────────── 돌 도장 ───────────── */
export function sealMaterial() {
  return raw({
    uniforms: { ...shared(...ENV, 'uRedCol'), uH: { value: 1 }, uMist: { value: 0 }, uDim: { value: new THREE.Vector3(1, 1, 1) } },
    vertexShader: VS_HEAD + /* glsl */ `
      in vec3 position; in vec3 normal;
      out vec3 vW; out vec3 vN; out vec3 vL;
      void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vL=position; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: FS_HEAD + COMMON + /* glsl */ `
      in vec3 vW; in vec3 vN; in vec3 vL;
      uniform vec3 uRedCol, uDim; uniform float uH, uMist;
      void main(){
        vec3 N=normalize(vN); vec3 V=normalize(uCamPos-vW);
        vec3 q=vL*uDim;
        float sp=fbm(q.xz*2.2+q.y*3.)*.6+fbm(q.xy*9.+q.z*7.)*.4;
        float vein=smoothstep(.47,.5,fbm(q.xz*1.1+vec2(3.,7.)+q.y))*smoothstep(.56,.5,fbm(q.xz*1.1+vec2(3.,7.)+q.y));
        vec3 stone=mix(vec3(.026,.027,.031),vec3(.062,.06,.062),sp)+vein*.012;
        float y=vL.y/uH+.5;
        float stain=smoothstep(.2,.0,y+(sp-.5)*.12);
        vec3 alb=mix(stone,uRedCol*.9,stain*.92);
        float ndl=max(dot(N,uSunDir),0.);
        vec3 H=normalize(V+uSunDir);
        float spc=pow(max(dot(N,H),0.),26.)*.42;
        float fr=pow(1.-max(dot(N,V),0.),3.);
        vec3 col=alb*(uAmbCol+uSunCol*ndl*1.15)+uSunCol*spc*(.35+stain*.3)+skyColor(reflect(-V,N))*fr*.16;
        vec3 v=vW-uCamPos; float d=length(v);
        float fg=1.-exp(-pow(d*uFogDen,uFogPow));
        col=mix(col,skyColor(v/d),clamp(max(fg,uMist),0.,1.));
        o=vec4(col,1.);
      }`,
  });
}

/* ───────────── 바닥에 쓴 먹 글씨와 찍은 도장(곱하기로 얹는다) ───────────── */
export function groundArtMaterial({ mode = 0, sdf = null, art = null, size = [1, 1] } = {}) {
  return raw({
    uniforms: {
      ...shared(...ENV, 'tFiber', 'uRedCol'),
      tSdf: { value: sdf }, tArt: { value: art },
      uMode: { value: mode }, uWet: { value: 0 }, uShow: { value: 0 }, uPress: { value: 0 },
      uAspect: { value: new THREE.Vector2(size[0], size[1]) },
      uTouch: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0.3)) },
    },
    vertexShader: VS_HEAD + /* glsl */ `
      in vec3 position; in vec2 uv; out vec2 vUv; out vec3 vW;
      void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vUv=uv; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: FS_HEAD + COMMON + /* glsl */ `
      in vec2 vUv; in vec3 vW;
      uniform sampler2D tFiber, tSdf, tArt; uniform vec3 uRedCol;
      uniform float uMode, uWet, uShow, uPress; uniform vec2 uAspect; uniform vec4 uTouch[6];
      void main(){
        vec4 f=texture(tFiber,vW.xz*.46);
        float fib=f.r; vec2 grad=(f.ba-.5)*2.;
        float a=0.; vec3 tint=vec3(.035,.036,.045);
        if(uMode<.5){
          float wet=uWet;
          for(int i=0;i<6;i++){ vec2 d=(vUv-uTouch[i].xy)*uAspect; wet+=uTouch[i].z*exp(-dot(d,d)/(uTouch[i].w*uTouch[i].w)); }
          wet=clamp(wet,0.,1.7);
          float n1=fbm(vW.xz*2.3), n2=vnoise(vW.xz*11.), n3=vnoise(vW.xz*41.);
          vec2 warp=(grad*.9+vec2(n1-.5,n2-.5)*.6)/uAspect;
          float d0=(texture(tSdf,vUv).r-.5)*2.;
          float d1=(texture(tSdf,vUv+warp*wet*.3).r-.5)*2.;
          float cap=fib*.8+n1*.75+n2*.3+n3*.12;
          float reach=wet*(cap-.42)*1.25;
          float core=smoothstep(-.035,.05,d0+(n3-.5)*.05);
          float halo=smoothstep(-.02,.3,d1+reach);
          float feather=smoothstep(-.5,.35,d1+reach*1.6);
          float w1=clamp(wet,0.,1.);
          float dens=core*(1.-.4*w1)+(halo*.52+feather*.13)*clamp(wet*1.5,0.,1.);
          dens*=.86+.34*(fib-.3)+.1*n3;
          dens*=smoothstep(vUv.x-.1,vUv.x+.02,uShow*1.14-.02);
          a=clamp(dens,0.,1.);
        } else {
          float red=texture(tArt,vUv).g;
          a=clamp(red*(.92+.28*(fib-.3)),0.,1.)*uPress;
          tint=uRedCol;
        }
        a*=1.-fogAmount(vW);
        o=vec4(mix(vec3(1.),tint,a),1.);
      }`,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    depthWrite: false, transparent: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
}

/* ───────────── 단색 덩어리(먹빛·주칠) ───────────── */
export function solidMaterial(color = [0.04, 0.041, 0.05], gloss = 0.3) {
  return raw({
    uniforms: { ...shared(...ENV), uCol: { value: V3(color) }, uGloss: { value: gloss }, uMist: { value: 0 }, uFuzz: { value: 0 } },
    vertexShader: VS_HEAD + /* glsl */ `
      in vec3 position; in vec3 normal; out vec3 vW; out vec3 vN;
      void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: FS_HEAD + COMMON + /* glsl */ `
      in vec3 vW; in vec3 vN;
      uniform vec3 uCol; uniform float uGloss, uMist, uFuzz;
      void main(){
        if(uFuzz>0.){ float n=hash21(floor(gl_FragCoord.xy*.5)+floor(uTime*7.)*3.7); if(n<uFuzz) discard; }
        vec3 N=normalize(vN); vec3 V=normalize(uCamPos-vW);
        float ndl=max(dot(N,uSunDir),0.);
        vec3 H=normalize(V+uSunDir);
        float sp=pow(max(dot(N,H),0.),50.)*uGloss;
        float fr=pow(1.-max(dot(N,V),0.),4.);
        vec3 col=uCol*(uAmbCol*1.05+uSunCol*ndl*1.1)+uSunCol*sp+skyColor(reflect(-V,N))*fr*.12*uGloss;
        vec3 v=vW-uCamPos; float d=length(v);
        float fg=1.-exp(-pow(d*uFogDen,uFogPow));
        col=mix(col,skyColor(v/d),clamp(max(fg,uMist),0.,1.));
        o=vec4(col,1.);
      }`,
  });
}

/* ───────────── 뜻의 점(임베딩): 해 질 녘의 불빛 ───────────── */
export function pointsMaterial() {
  return raw({
    uniforms: {
      ...shared(...ENV, 'uRedCol'),
      uScale: { value: 1 }, uAppear: { value: 0 }, uPick: { value: 0 }, uNear: { value: 0 }, uFade: { value: 1 }, uPair: { value: 0 },
      uSeq: { value: 0 }, uBob: { value: 1 },
      uCol: { value: V3([1.0, 0.62, 0.3]) }, uPickCol: { value: V3([3.2, 0.3, 0.12]) },
    },
    vertexShader: VS_HEAD + /* glsl */ `
      in vec3 position; in vec4 aI; // seed, rank(0..1: 가까운 순), size, order
      uniform float uTime, uScale, uAppear, uNear, uPick, uPair, uSeq, uBob;
      out float vA; out float vNear; out float vSeed; out vec3 vW; out float vPick; out float vPair;
      void main(){
        vec3 p=position;
        p.y+=sin(uTime*.5+aI.x*40.)*.06*uBob; p.x+=cos(uTime*.37+aI.x*23.)*.05*uBob;
        float ap=clamp(uAppear*1.3-aI.w*.3,0.,1.); ap=ap*ap*(3.-2.*ap);
        if(uSeq>.5) ap=smoothstep(aI.w-.012,aI.w,uAppear);
        p.y+=(1.-ap)*(2.5+aI.x*3.)*(1.-uSeq);
        vec4 mv=viewMatrix*modelMatrix*vec4(p,1.);
        vW=(modelMatrix*vec4(p,1.)).xyz;
        float isNear=step(aI.y,uNear)*step(.00001,uNear);
        vNear=isNear; vA=ap; vSeed=aI.x;
        vPick=step(aI.y,.00001)*uPick;
        vPair=step(1.5,aI.z)*uPair;
        float sz=mod(aI.z,1.)*(1.+isNear*1.1+vPick*1.6+vPair*1.4);
        gl_PointSize=min(uScale*sz/max(-mv.z,.1),64.);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: FS_HEAD + COMMON + /* glsl */ `
      in float vA; in float vNear; in float vSeed; in vec3 vW; in float vPick; in float vPair;
      uniform vec3 uRedCol, uCol, uPickCol; uniform float uNear, uFade;
      void main(){
        vec2 q=gl_PointCoord*2.-1.; float r=length(q);
        if(r>1.) discard;
        float core=smoothstep(.34,.0,r), halo=(1.-r)*(1.-r);
        float tw=.8+.2*sin(uTime*(1.2+vSeed*2.)+vSeed*60.);
        float dim=mix(1.,.16,step(.00001,uNear)*(1.-vNear));
        vec3 c=uCol*(.55+1.9*vNear+1.6*vPair)*dim*tw;
        c=mix(c,uPickCol,vPick);
        o=vec4(c*(core*1.6+halo*.5)*vA*uFade*(1.-fogAmount(vW)),1.);
      }`,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  });
}

/* ───────────── 가는 빛 줄(가까운 20건을 잇는다) ───────────── */
export function lineMaterial() {
  return raw({
    uniforms: { ...shared(...ENV), uShow: { value: 0 }, uFade: { value: 1 }, uCol: { value: V3([1.0, 0.62, 0.3]) } },
    vertexShader: VS_HEAD + /* glsl */ `
      in vec3 position; in float aT; out float vT; out vec3 vW;
      void main(){ vT=aT; vW=position; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }`,
    fragmentShader: FS_HEAD + COMMON + /* glsl */ `
      in float vT; in vec3 vW; uniform float uShow, uFade; uniform vec3 uCol;
      void main(){
        float a=smoothstep(vT-.04,vT+.02,uShow*1.1)*uFade*(1.-fogAmount(vW));
        if(a<=.002) discard;
        o=vec4(uCol*.5*a,1.);
      }`,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  });
}

/* ───────────── 떠다니는 먼지 ───────────── */
export function moteMaterial() {
  return raw({
    uniforms: { ...shared(...ENV), uScale: { value: 1 }, uAmt: { value: 1 }, uCol: { value: V3([1.0, 0.72, 0.42]) } },
    vertexShader: VS_HEAD + /* glsl */ `
      in vec3 position; in float aS;
      uniform float uTime, uScale; uniform vec3 uCamPos;
      out float vA;
      void main(){
        vec3 p=position;
        vec3 box=vec3(26.,9.,30.);
        p.x+=sin(uTime*.07+aS*31.)*1.2; p.y+=uTime*.03*(.5+aS)+sin(uTime*.11+aS*17.)*.4; p.z+=cos(uTime*.05+aS*13.)*1.2;
        p=mod(p-uCamPos+box*.5,box)-box*.5+uCamPos;
        p.y=abs(p.y-uCamPos.y)*.0+p.y;
        vec4 mv=viewMatrix*vec4(p,1.);
        float d=-mv.z;
        vA=smoothstep(.6,2.5,d)*(1.-smoothstep(9.,15.,d))*(.35+.65*fract(aS*7.7))*step(.05,p.y);
        gl_PointSize=uScale*(.008+.016*fract(aS*3.3))/max(d,.1);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: FS_HEAD + /* glsl */ `
      in float vA; uniform vec3 uCol; uniform float uAmt;
      void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); if(r>1.) discard; o=vec4(uCol*vA*uAmt*(1.-r)*(1.-r),1.); }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
}

/* ───────────── 후처리 ───────────── */
const FSQ_VS = /* glsl */ `
  precision highp float; in vec3 position; out vec2 vUv;
  void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;
function fsq(frag, uniforms) {
  return raw({ uniforms, vertexShader: FSQ_VS, fragmentShader: FS_HEAD + frag, depthTest: false, depthWrite: false });
}

export class Gfx {
  constructor(canvas) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: false });
    this.renderer = renderer;
    renderer.autoClear = false;
    renderer.setClearColor(0x05070c, 1);
    const gl = renderer.getContext();
    this.gl = gl;
    this.float = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.type = this.float ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.maxSamples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);
    this.scale = 1;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 1200);
    this.camera.matrixAutoUpdate = false;

    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.tri = new THREE.Mesh(tri, null);
    this.tri.frustumCulled = false;
    this.fsScene = new THREE.Scene(); this.fsScene.add(this.tri);
    this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.mPre = fsq(/* glsl */ `
      in vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThresh, uKnee;
      vec3 s(vec2 d){ return min(texture(tSrc,vUv+uTexel*d).rgb,vec3(24.)); }
      void main(){
        vec3 a=s(vec2(-2,-2)),b=s(vec2(0,-2)),c=s(vec2(2,-2)),d=s(vec2(-2,0)),e=s(vec2(0,0)),f=s(vec2(2,0)),g=s(vec2(-2,2)),h=s(vec2(0,2)),i=s(vec2(2,2));
        vec3 j=s(vec2(-1,-1)),k=s(vec2(1,-1)),l=s(vec2(-1,1)),m=s(vec2(1,1));
        vec3 col=e*.125+(a+c+g+i)*.03125+(b+d+f+h)*.0625+(j+k+l+m)*.125;
        float br=max(col.r,max(col.g,col.b));
        float soft=clamp(br-uThresh+uKnee,0.,2.*uKnee); soft=soft*soft/(4.*uKnee+1e-4);
        float w=max(soft,br-uThresh)/max(br,1e-4);
        o=vec4(col*w,1.);
      }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThresh: { value: 1 }, uKnee: { value: 0.5 } });
    this.mDown = fsq(/* glsl */ `
      in vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel;
      vec3 s(vec2 d){ return texture(tSrc,vUv+uTexel*d).rgb; }
      void main(){
        vec3 a=s(vec2(-2,-2)),b=s(vec2(0,-2)),c=s(vec2(2,-2)),d=s(vec2(-2,0)),e=s(vec2(0,0)),f=s(vec2(2,0)),g=s(vec2(-2,2)),h=s(vec2(0,2)),i=s(vec2(2,2));
        vec3 j=s(vec2(-1,-1)),k=s(vec2(1,-1)),l=s(vec2(-1,1)),m=s(vec2(1,1));
        o=vec4(e*.125+(a+c+g+i)*.03125+(b+d+f+h)*.0625+(j+k+l+m)*.125,1.);
      }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.mUp = fsq(/* glsl */ `
      in vec2 vUv; uniform sampler2D tSrc, tAdd; uniform vec2 uTexel; uniform float uMix;
      vec3 s(vec2 d){ return texture(tSrc,vUv+uTexel*d).rgb; }
      void main(){
        vec3 c=s(vec2(0))*4.+(s(vec2(-1,0))+s(vec2(1,0))+s(vec2(0,-1))+s(vec2(0,1)))*2.+s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1));
        o=vec4(texture(tAdd,vUv).rgb+c/16.*uMix,1.);
      }`, { tSrc: { value: null }, tAdd: { value: null }, uTexel: { value: new THREE.Vector2() }, uMix: { value: 1 } });
    this.mOut = fsq(/* glsl */ `
      in vec2 vUv; uniform sampler2D tScene, tBloom;
      uniform float uBloom, uExposure, uVig, uGrain, uTime, uCA, uDark, uFlash;
      uniform vec2 uRes; uniform vec3 uTint;
      float h21(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
      vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
      vec3 dayMap(vec3 x){ x*=.93; vec3 hi=.6+.4*tanh(max(x-.6,0.)/.4); return mix(x,hi,step(.6,x)); }
      void main(){
        vec2 d=vUv-.5;
        float ca=dot(d,d)*uCA;
        vec3 col=vec3(texture(tScene,vUv-d*ca).r,texture(tScene,vUv).g,texture(tScene,vUv+d*ca).b);
        vec3 bl=texture(tBloom,vUv).rgb;
        col+=bl*(uBloom/5.);
        col*=uExposure;
        vec2 vd=d*vec2(min(uRes.x/uRes.y,1.6),1.);
        float v=smoothstep(1.05,.2,length(vd));
        col*=mix(1.,v,uVig);
        col=mix(aces(col*.92),dayMap(col),1.-uDark);
        col=pow(col,vec3(1./2.2));
        float l=dot(col,vec3(.299,.587,.114));
        col=mix(vec3(l),col,1.06);
        col*=uTint;
        col=mix(col,vec3(1.),uFlash);
        float n=h21(vUv*uRes+fract(uTime)*417.)-.5;
        col+=n*uGrain*(1.15-l*.6);
        col+=(h21(vUv*uRes*1.7+3.)-.5)/255.;
        o=vec4(col,1.);
      }`, {
      tScene: { value: null }, tBloom: { value: null }, uBloom: { value: 0.6 }, uExposure: { value: 1 }, uVig: { value: 0.4 }, uGrain: { value: 0.04 },
      uTime: U.uTime, uCA: { value: 0.012 }, uRes: { value: new THREE.Vector2(1, 1) }, uDark: { value: 1 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uFlash: { value: 0 },
    });
    this.levels = 5;
    this.rtMain = null; this.rtB = [];
  }
  setSize(w, h, dpr) {
    this.w = w; this.h = h; this.dpr = dpr;
    const r = this.renderer;
    r.setPixelRatio(1);
    const W = Math.max(2, Math.round(w * dpr * this.scale)), H = Math.max(2, Math.round(h * dpr * this.scale));
    r.setSize(W, H, false);
    this.W = W; this.H = H;
    this.rtMain?.dispose(); this.rtB.forEach((t) => t.dispose()); this.rtB = [];
    this.rtMain = new THREE.WebGLRenderTarget(W, H, { type: this.type, samples: this.maxSamples, depthBuffer: true, stencilBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
    this.rtMain.texture.colorSpace = THREE.NoColorSpace;
    let bw = Math.max(2, W >> 1), bh = Math.max(2, H >> 1);
    for (let i = 0; i < this.levels; i++) {
      const t = new THREE.WebGLRenderTarget(bw, bh, { type: this.type, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
      const u = new THREE.WebGLRenderTarget(bw, bh, { type: this.type, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
      this.rtB.push({ d: t, u, w: bw, h: bh, dispose() { t.dispose(); u.dispose(); } });
      bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1);
    }
    this.mOut.uniforms.uRes.value.set(W, H);
  }
  pass(mat, target) {
    this.tri.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.fsScene, this.fsCam);
  }
  render(env) {
    const r = this.renderer, B = this.rtB;
    r.setRenderTarget(this.rtMain);
    r.clear(true, true, false);
    r.render(this.scene, this.camera);
    // 번짐(블룸)
    this.mPre.uniforms.tSrc.value = this.rtMain.texture;
    this.mPre.uniforms.uTexel.value.set(1 / this.W, 1 / this.H);
    this.mPre.uniforms.uThresh.value = env.bloomThresh;
    this.pass(this.mPre, B[0].d);
    for (let i = 1; i < B.length; i++) {
      this.mDown.uniforms.tSrc.value = B[i - 1].d.texture;
      this.mDown.uniforms.uTexel.value.set(1 / B[i - 1].w, 1 / B[i - 1].h);
      this.pass(this.mDown, B[i].d);
    }
    let src = B[B.length - 1].d.texture;
    for (let i = B.length - 2; i >= 0; i--) {
      this.mUp.uniforms.tSrc.value = src;
      this.mUp.uniforms.tAdd.value = B[i].d.texture;
      this.mUp.uniforms.uTexel.value.set(1 / B[i + 1].w, 1 / B[i + 1].h);
      this.mUp.uniforms.uMix.value = 1.0;
      this.pass(this.mUp, B[i].u);
      src = B[i].u.texture;
    }
    const u = this.mOut.uniforms;
    u.tScene.value = this.rtMain.texture; u.tBloom.value = src;
    u.uBloom.value = env.bloom; u.uExposure.value = env.exposure; u.uVig.value = env.vignette; u.uGrain.value = env.grain; u.uDark.value = env.dark;
    u.uFlash.value = env.flash || 0;
    this.pass(this.mOut, null);
  }
}
