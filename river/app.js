import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/* ================= 基本工具 ================= */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hash2(x, y) { let h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); }
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, o = 4) { let s = 0, a = .5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * noise(x * f + i * 17.3, y * f - i * 9.1); n += a; f *= 2.03; a *= .5; } return s / n; }
function noiseP(x, y, P, Q = P) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const m = k => ((k % P) + P) % P, q = k => ((k % Q) + Q) % Q;
  const a = hash2(m(xi), q(yi)), b = hash2(m(xi + 1), q(yi)), c = hash2(m(xi), q(yi + 1)), d = hash2(m(xi + 1), q(yi + 1));
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const col = h => new THREE.Color(h);
const C = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ================= 渲染器 ================= */
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let QUALITY = (matchMedia('(max-width: 820px)').matches || (navigator.hardwareConcurrency || 4) <= 4) ? 1 : 2;
renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY === 2 ? 1.75 : 1.25));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const camera = new THREE.PerspectiveCamera(42, 1, 0.3, 5000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.495;
controls.screenSpacePanning = true;

/* ================= 程序貼圖 ================= */
function makeDetailTex() {
  const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(N, N), d = img.data;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N;
    let r = noiseP(u * 8, v * 8, 8) * .45 + noiseP(u * 16, v * 16, 16) * .25 + noiseP(u * 48, v * 48, 48) * .2 + noiseP(u * 128, v * 128, 128) * .1;
    const ck = Math.abs(noiseP(u * 6 + 3, v * 6, 6) - .5); r *= .7 + .3 * sstep(.0, .06, ck);
    const g = noiseP(u * 64, v * 64, 64) * .35 + noiseP(u * 128, v * 128, 128) * .35 + noiseP(u * 256, v * 256, 256) * .3;
    const b = noiseP(u * 48, v * 4, 48, 4) * .6 + noiseP(u * 96, v * 16, 96, 16) * .4;
    const i = (y * N + x) * 4; d[i] = r * 255; d[i + 1] = g * 255; d[i + 2] = b * 255; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace;
  return t;
}
function stripeTex(c1, c2, alpha) {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256; const x = cv.getContext('2d');
  x.fillStyle = c1; x.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 70; i++) { x.globalAlpha = .15 + Math.random() * .5; x.fillStyle = c2; x.fillRect(Math.random() * 64, Math.random() * 256, 1 + Math.random() * 3, 20 + Math.random() * 70); }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

const G = { uContour: { value: 0 }, uTime: { value: 0 }, uDetail: { value: null } };
const terrainMats = [];

/* 地形材質：坡度混合岩石/草地、三平面貼圖、層理、凹凸、等高線與分層設色 */
function terrainMat(o = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.rough ?? .93, metalness: 0, side: o.side ?? THREE.FrontSide, envMapIntensity: o.env ?? .55 });
  const U = {
    uRock: { value: col(o.rock ?? 0xb3aea2) }, uRock2: { value: col(o.rock2 ?? 0x7f7a70) },
    uStrata: { value: o.strata ?? 1 }, uStrataF: { value: o.strataF ?? .55 },
    uSlope: { value: new THREE.Vector2(o.sa ?? .40, o.sb ?? .62) },
    uTexS: { value: o.texS ?? .07 }, uBump: { value: o.bump ?? 1.6 },
    uHyp: { value: new THREE.Vector2(o.hmin ?? 0, o.hmax ?? 80) }, uCStep: { value: o.cstep ?? 4 },
    uTint: { value: o.tint ?? 0 }, uBare: { value: 0 }, uBareR: { value: new THREE.Vector3(0, 0, -1) },
    uHoles: { value: [V(0, 0, -1), V(0, 0, -1), V(0, 0, -1), V(0, 0, -1)] }, uFieldS: { value: new THREE.Vector2(o.fs ? o.fs[0] : 6, o.fs ? o.fs[1] : 4) },
  };
  m.userData.U = U;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, { uContour: G.uContour, uDetail: G.uDetail });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute float aMode; attribute float aField; varying float vMode; varying float vField; varying vec3 vWP; varying vec3 vWN;`).replace('#include <fog_vertex>', `#include <fog_vertex>
vec4 tw = vec4(transformed,1.0); vec3 tn = objectNormal;
#ifdef USE_INSTANCING
 tw = instanceMatrix*tw; tn = mat3(instanceMatrix)*tn;
#endif
vWP = (modelMatrix*tw).xyz; vWN = normalize(mat3(modelMatrix)*tn); vMode = aMode; vField = aField;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform vec2 uFieldS; uniform vec3 uRock, uRock2; uniform float uStrata, uStrataF, uTexS, uBump, uCStep, uContour, uBare, uTint;
uniform vec2 uSlope, uHyp; uniform vec3 uBareR; uniform vec3 uHoles[4]; uniform sampler2D uDetail;
varying float vMode; varying float vField; varying vec3 vWP; varying vec3 vWN;
vec3 kPerturb(vec3 p, vec3 n, vec2 dh){ vec3 sx=normalize(dFdx(p)), sy=normalize(dFdy(p)); vec3 r1=cross(sy,n), r2=cross(n,sx); float det=dot(sx,r1); vec3 g=sign(det)*(dh.x*r1+dh.y*r2); return normalize(abs(det)*n-g); }
vec4 tri(vec3 p, vec3 bw, float s, float o){ return texture2D(uDetail,p.zy*s+o)*bw.x+texture2D(uDetail,p.xz*s+o)*bw.y+texture2D(uDetail,p.xy*s+o)*bw.z; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
for(int i=0;i<4;i++){ if(uHoles[i].z>0. && distance(vWP.xz,uHoles[i].xy)<uHoles[i].z) discard; }
vec3 bw = pow(abs(vWN), vec3(4.)); bw /= (bw.x+bw.y+bw.z+1e-5);
vec4 d1 = tri(vWP,bw,uTexS,0.); vec4 d2 = tri(vWP,bw,uTexS*.21,.37);
float slope = 1.-clamp(abs(vWN.y),0.,1.);
float ar = smoothstep(uSlope.x,uSlope.y,slope+(d2.r-.5)*.3); float rm = vMode<0. ? ar*clamp(1.+vMode,0.,1.) : mix(ar,1.,clamp(vMode,0.,1.));
if(uBareR.z>0.){ float bm = 1.-smoothstep(uBareR.z*.6,uBareR.z,distance(vWP.xz,uBareR.xy)); float th = d2.g*.55+d1.r*.45; rm = max(rm, bm*smoothstep(1.02-uBare,1.1-uBare,th)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62,.47,.30), bm*smoothstep(.15,.8,uBare)*.75); }
float strat = uStrata*(.5+.5*sin(vWP.y*uStrataF+d2.b*4.));
float bed = uStrata*smoothstep(.9,.985,fract(vWP.y*uStrataF*.31+d2.r*.5));
vec3 rc = mix(uRock,uRock2,strat*.5+(1.-d1.r)*.5);
rc *= .72+.56*d1.r; rc *= 1.-bed*.38; rc *= .74+.5*d1.b; rc *= mix(vec3(1.), diffuseColor.rgb, uTint);
vec4 d3 = tri(vWP,bw,uTexS*3.7,.71);
vec3 gc = diffuseColor.rgb*(.8+.36*d1.g)*(.9+.2*d2.g);
float gsp = d3.g*.6+d1.g*.4; gc *= .64+.72*gsp; gc = mix(gc, gc*vec3(1.08,1.1,.82), smoothstep(.62,.85,d3.r)*.6);
if(vField>.01){
 vec2 q = vec2(vWP.x*.94+vWP.z*.34, -vWP.x*.34+vWP.z*.94); vec2 cs = uFieldS; vec2 cell = floor(q/cs), f = fract(q/cs);
 float fh = fract(sin(dot(cell, vec2(12.9898,78.233)))*43758.5453);
 vec3 fc = fh<.16 ? vec3(.86,.8,.42) : fh<.36 ? vec3(.62,.84,.3) : fh<.52 ? vec3(.42,.72,.2) : fh<.56 ? vec3(.55,.74,.86) : fh<.8 ? vec3(.74,.86,.36) : vec3(.33,.62,.16);
 fc *= .86+.14*sin(dot(q, fh<.5 ? vec2(4.2,0.) : vec2(0.,4.2)));
 vec2 e = min(f,1.-f)*cs; float ed = min(e.x,e.y);
 fc = mix(vec3(.8,.72,.5), fc, smoothstep(.05,.13,ed));
 gc = mix(gc, pow(fc, vec3(2.2))*(.9+.2*d1.g), vField);
}
vec3 alb = mix(gc,rc,rm);
float gH = mix(d1.g*.7+d2.g*.3, d1.r*.8+d2.r*.5+d1.b*.9, rm);
if(uContour>.5){
 float t = clamp((vWP.y-uHyp.x)/(uHyp.y-uHyp.x),0.,1.);
 vec3 hy = t<.3? mix(vec3(.58,.74,.48),vec3(.86,.86,.58),t/.3) : t<.65 ? mix(vec3(.86,.86,.58),vec3(.88,.71,.48),(t-.3)/.35) : mix(vec3(.88,.71,.48),vec3(.74,.55,.42),(t-.65)/.35);
 alb = mix(alb, hy*(.9+.12*d1.r), .85);
 float c = vWP.y/uCStep; float ln = 1.-smoothstep(0.,1.1,abs(fract(c-.5)-.5)/max(fwidth(c),1e-4));
 float c5 = vWP.y/(uCStep*5.); float ln5 = 1.-smoothstep(0.,1.5,abs(fract(c5-.5)-.5)/max(fwidth(c5),1e-4));
 alb = mix(alb, vec3(.38,.22,.12), max(ln*.65, ln5*.95));
}
diffuseColor.rgb = alb;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal = kPerturb(-vViewPosition, normal, vec2(dFdx(gH),dFdy(gH))*uBump);`);
  };
  terrainMats.push(m);
  return m;
}

/* 水面材質（波紋法線） */
const waterMats = [];
function waterMat(color = 0x3d93a3, o = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: .08, metalness: .1, transparent: true, opacity: o.op ?? .88, envMapIntensity: 1.2, depthWrite: o.dw ?? true });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = G.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uTime; varying vec3 vWP;
vec3 kP(vec3 p, vec3 n, vec2 dh){ vec3 sx=normalize(dFdx(p)), sy=normalize(dFdy(p)); vec3 r1=cross(sy,n), r2=cross(n,sx); float det=dot(sx,r1); vec3 g=sign(det)*(dh.x*r1+dh.y*r2); return normalize(abs(det)*n-g); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
float wh = sin(vWP.x*.9+uTime*1.7)*.5+sin(vWP.z*1.3-uTime*1.3+vWP.x*.4)*.5+sin((vWP.x+vWP.z)*2.7+uTime*2.3)*.25;
normal = kP(-vViewPosition, normal, vec2(dFdx(wh),dFdy(wh))*.35);`);
  };
  waterMats.push(m);
  return m;
}

/* 天空 */
function makeSky(scene, top, hor, bot, fogNear, fogFar) {
  const g = new THREE.SphereGeometry(2400, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { t: { value: col(top) }, h: { value: col(hor) }, b: { value: col(bot) } },
    vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 t,h,b; varying vec3 vP;
float hs(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p*=2.03; a*=.5; } return s; }
void main(){ float y=vP.y; vec3 c = y>0. ? mix(h,t,pow(clamp(y,0.,1.),.55)) : mix(h,b,clamp(-y*4.,0.,1.));
 if(y>0.){ vec2 uv = vP.xz/(y+.12)*1.4; float n = fb(uv+vec2(3.,1.)); float cl = smoothstep(.52,.78,n)*smoothstep(0.,.18,y); float sh = smoothstep(.5,.95,fb(uv*1.1+vec2(3.4,1.6))); c = mix(c, mix(vec3(1.), vec3(.78,.83,.9), sh*.6), cl*.92); }
 gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}`
  });
  const s = new THREE.Mesh(g, m); s.renderOrder = -10; s.frustumCulled = false; scene.add(s);
  scene.fog = new THREE.Fog(hor, fogNear, fogFar);
  return s;
}
const pmrem = new THREE.PMREMGenerator(renderer);
function envFromSky(top, hor, bot) {
  const sc = new THREE.Scene(); makeSky(sc, top, hor, bot, 1e5, 1e6); sc.fog = null;
  const sun = new THREE.Mesh(new THREE.SphereGeometry(120, 16, 8), new THREE.MeshBasicMaterial({ color: 0xfff6e0 }));
  sun.position.set(900, 1300, 700); sc.add(sun);
  return pmrem.fromScene(sc, 0.02).texture;
}

function addLights(scene, o = {}) {
  const hemi = new THREE.HemisphereLight(o.sky ?? 0xd9ecff, o.ground ?? 0x56603f, o.hi ?? .55); scene.add(hemi);
  const sun = new THREE.DirectionalLight(o.sun ?? 0xfff0d8, o.si ?? 2.9);
  const p = o.pos ?? [160, 240, 140]; sun.position.set(...p);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  const s = o.ext ?? 300; Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 10, far: 1400 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
  scene.add(sun); scene.add(sun.target);
  return { hemi, sun };
}

/* 高度場地形網格 */
function buildTerrain({ w, d, nx, nz, cx = 0, cz = 0, h, color, mode, field, mat }) {
  const g = new THREE.PlaneGeometry(w, d, nx, nz); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, n = p.count;
  for (let i = 0; i < n; i++) { const x = p.getX(i) + cx, z = p.getZ(i) + cz; p.setXYZ(i, x, h(x, z), z); }
  g.computeVertexNormals();
  const nr = g.attributes.normal, cA = new Float32Array(n * 3), mA = new Float32Array(n), fA = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const c = color(x, y, z, nr.getY(i)); cA[i * 3] = c[0]; cA[i * 3 + 1] = c[1]; cA[i * 3 + 2] = c[2];
    mA[i] = mode ? mode(x, y, z) : 0; fA[i] = field ? field(x, y, z) : 0;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cA, 3));
  g.setAttribute('aMode', new THREE.BufferAttribute(mA, 1)); g.setAttribute('aField', new THREE.BufferAttribute(fA, 1));
  const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.castShadow = true;
  return mesh;
}
function setColorAll(g, c) { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2]; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
function setModeAll(g, v) { const n = g.attributes.position.count; g.setAttribute('aMode', new THREE.BufferAttribute(new Float32Array(n).fill(v), 1)); return g; }

/* ================= 植被（instanced） ================= */
function prep(g, c, ao = true) {
  g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv');
  const p = g.attributes.position, n = p.count, a = new Float32Array(n * 3);
  let ymin = Infinity, ymax = -Infinity; for (let i = 0; i < n; i++) { ymin = Math.min(ymin, p.getY(i)); ymax = Math.max(ymax, p.getY(i)); }
  for (let i = 0; i < n; i++) { const k = ao ? .55 + .45 * (p.getY(i) - ymin) / (ymax - ymin + 1e-6) : 1; a[i * 3] = c[0] * k; a[i * 3 + 1] = c[1] * k; a[i * 3 + 2] = c[2] * k; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
function blob(r, det, seed, sq = 1) {
  let g = new THREE.IcosahedronGeometry(r, det); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r; const k = 1 + (noise(x * 2.6 + seed, z * 2.6 + y * 1.9) - .5) * .5 + (noise(x * 7 + seed, y * 7 - z * 3) - .5) * .18; p.setXYZ(i, x * r * k, y * r * k * sq, z * r * k); }
  g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(p.count * 2), 2)); return g;
}
/* 風格化葉片貼圖（灰階，由頂點／實例顏色上色） */
function leafTex(kind) {
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N; const x = cv.getContext('2d'), r = mulberry32(kind === 'fir' ? 9 : 4);
  if (kind === 'fir') {
    // 杉樹枝：中央枝條＋兩側斜生針葉
    x.translate(0, N / 2);
    for (let i = 0; i < 70; i++) { const t = i / 70, px = 8 + t * (N - 20), len = 52 * (1 - t * .7) + 8, s = i % 2 ? 1 : -1, g = 150 + r() * 105 | 0;
      x.strokeStyle = `rgb(${g},${g},${g})`; x.lineWidth = 5 * (1 - t * .5) + 1.5; x.beginPath(); x.moveTo(px, 0); x.quadraticCurveTo(px + len * .35, s * len * .5, px + len * .6, s * len); x.stroke(); }
    x.strokeStyle = 'rgb(120,120,120)'; x.lineWidth = 6; x.beginPath(); x.moveTo(4, 0); x.lineTo(N - 10, 0); x.stroke();
  } else {
    // 闊葉叢：許多尖橢圓葉片，中心密、邊緣疏
    for (let i = 0; i < 230; i++) { const a = r() * TAU, d = Math.pow(r(), .6) * 108, px = N / 2 + Math.cos(a) * d, py = N / 2 + Math.sin(a) * d * .9, g = 196 + r() * 59 | 0, L = 13 + r() * 10;
      x.save(); x.translate(px, py); x.rotate(r() * TAU); x.fillStyle = `rgb(${g},${g},${g})`; x.beginPath(); x.moveTo(-L, 0); x.quadraticCurveTo(0, -L * .55, L, 0); x.quadraticCurveTo(0, L * .55, -L, 0); x.fill();
      x.strokeStyle = `rgba(0,0,0,.12)`; x.lineWidth = 1.2; x.beginPath(); x.moveTo(-L * .8, 0); x.lineTo(L * .8, 0); x.stroke(); x.restore(); }
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/* 葉片卡：在樹冠球面上撒四邊形，法線由樹冠中心向外（柔和的風格化光影） */
function cardCanopy(cx, cy, cz, r, n, seed, c, opt = {}) {
  const rnd = mulberry32(seed), P = [], N = [], Cc = [], U = [], I = [];
  for (let i = 0; i < n; i++) {
    let dx = rnd() * 2 - 1, dy = rnd() * 1.6 - .5, dz = rnd() * 2 - 1; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    const o = V(cx + dx * r * .66, cy + dy * r * .66 * (opt.sq ?? 1), cz + dz * r * .66), s = r * (opt.size ?? .9);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * TAU, rnd() * TAU, rnd() * TAU));
    const ax = V(1, 0, 0).applyQuaternion(q).multiplyScalar(s), ay = V(0, 1, 0).applyQuaternion(q).multiplyScalar(s), b = P.length / 3;
    [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]].forEach(([u, v, tu, tv]) => {
      const p = o.clone().addScaledVector(ax, u * .5).addScaledVector(ay, v * .5); P.push(p.x, p.y, p.z);
      const nn = V(p.x - cx, (p.y - cy) * 1.2 + r * .25, p.z - cz).normalize(); N.push(nn.x, nn.y, nn.z);
      const k = .68 + .36 * clamp((p.y - (cy - r)) / (2 * r), 0, 1), wy = clamp((p.y - cy) / r, 0, 1) * .16; Cc.push(c[0] * k * (1 + wy), c[1] * k * (1 + wy * .6), c[2] * k * (1 - wy)); U.push(tu, tv);
    });
    I.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g.toNonIndexed();
}
function solidPart(g) { g = g.index ? g.toNonIndexed() : g; if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; }
const TREE_GEOS = (() => {
  const trunkC = C(0x6a4c36), leafA = C(0x7dbb4c), leafB = C(0x5fa83c), leafC = C(0x9ccb62), dark = C(0x5a9a3c), firC = C(0x2f7a32);
  // 闊葉樹：樹幹＋暗色內核＋外層葉片卡
  const tr = new THREE.CylinderGeometry(.08, .16, 1.5, 6); tr.translate(0, .75, 0);
  const bl = [[0, 1.8, 0, .8], [.45, 1.5, .15, .58], [-.4, 1.55, -.2, .6], [.05, 1.45, .48, .52], [-.1, 2.2, .05, .52]];
  const core = [prep(tr, trunkC, false)], cards = [];
  bl.forEach((b, i) => { const g = blob(b[3] * .78, 0, i * 3.1); g.translate(b[0], b[1], b[2]); core.push(prep(g, dark)); cards.push(cardCanopy(b[0], b[1], b[2], b[3], 20, 11 + i, [leafA, leafB, leafC][i % 3])); });
  const broad = mergeGeometries([mergeGeometries(core.map(solidPart)), mergeGeometries(cards)], true); broad.userData.mk = 'leaf'; broad.computeBoundingSphere();
  // 針葉樹：層層下垂的枝條卡
  const tr2 = new THREE.CylinderGeometry(.05, .12, 2.6, 5); tr2.translate(0, 1.3, 0);
  const cc = [prep(tr2, trunkC, false)], fc = []; const rf = mulberry32(21);
  const tiers = [[.85, .75], [.72, 1.15], [.58, 1.55], [.44, 1.92], [.3, 2.25], [.17, 2.52]];
  tiers.forEach(([R, y], ti) => {
    const cn = new THREE.ConeGeometry(R * .62, R * 1.05, 7, 1); cn.translate(0, y + R * .2, 0); cc.push(prep(cn, dark));
    const nb = 7 + (ti < 3 ? 2 : 0), P = [], N = [], Cc = [], U = [];
    for (let k = 0; k < nb; k++) { const a = k / nb * TAU + rf() * .5, ca = Math.cos(a), sa = Math.sin(a), w = R * .55, L = R * 1.15, droop = R * .55;
      const inner = V(ca * .05, y + .18, sa * .05), outer = V(ca * L, y - droop, sa * L), side = V(-sa, 0, ca).multiplyScalar(w * .5);
      const pts = [inner.clone().sub(side), outer.clone().sub(side), outer.clone().add(side), inner.clone().add(side)], uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
      [0, 1, 2, 0, 2, 3].forEach(j => { const p = pts[j]; P.push(p.x, p.y, p.z); const nn = V(p.x, (p.y - y) + R * .8, p.z).normalize(); N.push(nn.x, nn.y, nn.z);
        const kk = .55 + .5 * (ti / tiers.length) + .15 * (j === 1 || j === 2 ? 1 : 0); Cc.push(firC[0] * kk, firC[1] * kk, firC[2] * kk); U.push(uv[j][1], uv[j][0]); }); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); fc.push(g);
  });
  const conifer = mergeGeometries([mergeGeometries(cc.map(solidPart)), mergeGeometries(fc)], true); conifer.userData.mk = 'fir'; conifer.computeBoundingSphere();
  // 灌木
  const sc0 = [], sc1 = [];
  [[0, .34, 0, .48], [.32, .27, .12, .34], [-.3, .28, -.1, .36], [.05, .52, -.05, .32]].forEach((b, i) => { const g = blob(b[3] * .75, 0, 7 + i, .8); g.translate(b[0], b[1], b[2]); sc0.push(prep(g, dark)); sc1.push(cardCanopy(b[0], b[1], b[2], b[3], 8, 40 + i, [leafA, leafC, leafB, leafA][i], { sq: .8, size: 1.15 })); });
  const shrub = mergeGeometries([mergeGeometries(sc0.map(solidPart)), mergeGeometries(sc1)], true); shrub.userData.mk = 'leaf'; shrub.computeBoundingSphere();
  // 草葉：三段彎曲細葉，含根部暗色
  const blade = new THREE.BufferGeometry(); const pos = [], cl = [], idx = [];
  const segs = 4; for (let i = 0; i <= segs; i++) { const t = i / segs, w = .05 * (1 - t * .92), y = t, bend = t * t * .28; pos.push(-w, y, bend, w, y, bend); const k = .35 + .65 * t; cl.push(.34 * k, .62 * k, .16 * k, .34 * k, .62 * k, .16 * k); if (i < segs) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  blade.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); blade.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); blade.setIndex(idx); blade.computeVertexNormals();
  const fp = [];
  for (let k = 0; k < 7; k++) { const a = k / 7 * TAU + (k % 2) * .3, len = .8 + (k % 3) * .15; const g = new THREE.BufferGeometry(), P = [], I = [], Cc = []; for (let i = 0; i <= 5; i++) { const t = i / 5, w = .16 * Math.sin(Math.PI * Math.min(1, t * 1.15)) + .01, d = t * len, y = .55 * Math.sin(t * 2.2) * len; const cx = Math.cos(a), cz = Math.sin(a); P.push(cx * d - cz * w, y, cz * d + cx * w, cx * d + cz * w, y, cz * d - cx * w); const kk = .45 + .55 * t; Cc.push(.3 * kk, .62 * kk, .18 * kk, .3 * kk, .62 * kk, .18 * kk); if (i < 5) { const b = i * 2; I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); g.setIndex(I); fp.push(g.toNonIndexed()); }
  const fern = mergeGeometries(fp); fern.computeVertexNormals();
  return { broad, conifer, shrub, blade, fern };
})();
const vegMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88, metalness: 0, envMapIntensity: .5 });
vegMat.onBeforeCompile = sh => { sh.uniforms.uTime = G.uTime; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
float ph = instanceMatrix[3].x*.21+instanceMatrix[3].z*.17; transformed.x += sin(uTime*1.3+ph)*.035*max(position.y-1.,0.); transformed.z += cos(uTime*1.1+ph)*.03*max(position.y-1.,0.);
#endif`); };
function foliageMat(map) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map, alphaTest: .42, alphaToCoverage: true, side: THREE.DoubleSide, roughness: .82, metalness: 0, envMapIntensity: .6 });
  m.onBeforeCompile = sh => { sh.uniforms.uTime = G.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
float ph = instanceMatrix[3].x*.21+instanceMatrix[3].z*.17; float hh = max(position.y-.8,0.); transformed.x += (sin(uTime*1.3+ph)*.045 + sin(uTime*3.1+position.x*4.+ph)*.015)*hh; transformed.z += (cos(uTime*1.1+ph)*.035 + cos(uTime*2.7+position.z*4.)*.015)*hh;
#endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(.04,.06,.02);');
  };
  return m;
}
const leafMat = foliageMat(leafTex('leaf')), firMat = foliageMat(leafTex('fir'));
const vegMats = geo => geo.userData.mk === 'fir' ? [vegMat, firMat] : geo.userData.mk === 'leaf' ? [vegMat, leafMat] : vegMat;
const grassMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
grassMat.onBeforeCompile = sh => { sh.uniforms.uTime = G.uTime; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
float ph = instanceMatrix[3].x*.35+instanceMatrix[3].z*.27; float sw = (sin(uTime*2.1+ph)+.5*sin(uTime*3.7+ph*1.7))*.16*position.y*position.y; transformed.x += sw; transformed.z += sw*.5;
#endif`); };

/* 撒點：依高度函數與規則產生實例 */
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color();
function normalY(h, x, z, e = 1) { const dx = h(x + e, z) - h(x - e, z), dz = h(x, z + e) - h(x, z - e); return 2 * e / Math.sqrt(dx * dx + dz * dz + 4 * e * e); }
function scatter({ geo, mat = vegMat, count, sample, scale = [1, 1], tint, seed = 1, shadow = true }) {
  const rnd = mulberry32(seed), im = new THREE.InstancedMesh(geo, mat === vegMat ? vegMats(geo) : mat, count);
  let n = 0, tries = 0;
  while (n < count && tries < count * 12) {
    tries++; const s = sample(rnd); if (!s) continue;
    const sc = lerp(scale[0], scale[1], rnd()) * (s.k ?? 1);
    _e.set((rnd() - .5) * .12, rnd() * TAU, (rnd() - .5) * .12); _q.setFromEuler(_e);
    _s.set(sc * (s.sx ?? 1), sc * (s.sy ?? (.85 + rnd() * .35)), sc * (s.sx ?? 1)); _p.set(s.x, s.y - .15 * sc, s.z);
    _m.compose(_p, _q, _s); im.setMatrixAt(n, _m);
    const t = tint ? tint(rnd, s) : [1, 1, 1]; _c.setRGB(t[0], t[1], t[2]); im.setColorAt(n, _c); n++;
  }
  im.count = n; im.castShadow = shadow; im.receiveShadow = true; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.userData.vegetation = true;
  return im;
}
const leafTint = (rnd) => { const v = .75 + rnd() * .45, y = rnd() * .25; return [v * (1 + y * .4), v * (1 + y * .1), v * (1 - y * .5)]; };
const grassTint = (rnd) => { const v = .62 + rnd() * .38, y = rnd(); return [v * (.9 + y * .3), v, v * (.7 - y * .2)]; };

/* 粒子點精靈 */
function pointsMat() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, clipping: true,
    uniforms: { uScale: { value: 600 } },
    vertexShader: '#include <clipping_planes_pars_vertex>\nattribute vec3 color; attribute float size; uniform float uScale; varying vec3 vC; varying float vA; void main(){ vC=color; vA=size>0.?1.:0.; vec4 mvPosition=modelViewMatrix*vec4(position,1.); gl_PointSize=size*uScale/max(-mvPosition.z,1.); gl_Position=projectionMatrix*mvPosition;\n#include <clipping_planes_vertex>\n}',
    fragmentShader: '#include <clipping_planes_pars_fragment>\nvarying vec3 vC; varying float vA; void main(){\n#include <clipping_planes_fragment>\n vec2 d=gl_PointCoord-.5; float r=length(d); if(r>.5||vA<.5) discard; float a=smoothstep(.5,.2,r); vec3 c=vC*(1.15-r*.6)+vec3(.35)*smoothstep(.25,0.,length(d+vec2(.12,.12))); gl_FragColor=vec4(c,a*.95); }'
  });
}

/* 標籤資料 */
const LABELS = []; // {el, world, pos, steps, text, desc}

/* ================= 世界框架 ================= */
const WORLDS = {};
function defWorld(id, o) { WORLDS[id] = Object.assign({ id, built: false, scene: null, update() { }, water: [], cams: {} }, o); }
function ensureWorld(id) {
  const w = WORLDS[id];
  if (!w.built) { w.scene = new THREE.Scene(); w.build(w); w.built = true; w.scene.traverse(o => { if (o.userData.water) w.water.push(o); }); }
  return w;
}

function addLabel(world, pos, text, desc, steps, cls = "") { LABELS.push({ world, pos, text, desc, steps, cls }); }

/* ================= 河流地形引擎：動態高度場 ================= */
const SKIRT_MATS = [];
/* 剖面材質：依「距地表深度」分層（草皮、土壤、砂礫層、基岩） */
function sectionMat(o = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: .96, metalness: 0, side: o.side ?? THREE.FrontSide, envMapIntensity: .4 });
  const U = { uSoil: { value: o.soil ?? 1.4 }, uGrav: { value: o.grav ?? 1.1 }, uRockA: { value: col(o.rockA ?? 0x8b7b66) }, uRockB: { value: col(o.rockB ?? 0x5f544a) }, uSoilC: { value: col(o.soilC ?? 0x7a5234) }, uGravC: { value: col(o.gravC ?? 0xb8a684) }, uStr: { value: o.strF ?? .9 } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, { uDetail: G.uDetail });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aDep; varying float vDep; varying vec3 vWP2;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvDep = aDep; vWP2 = (modelMatrix*vec4(transformed,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uSoil, uGrav, uStr; uniform vec3 uRockA, uRockB, uSoilC, uGravC; uniform sampler2D uDetail; varying float vDep; varying vec3 vWP2;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec2 tp = vec2(vWP2.x+vWP2.z, vWP2.y);
vec4 d1 = texture2D(uDetail, tp*.11), d2 = texture2D(uDetail, tp*.031+.3);
float dp = vDep + (d2.r-.5)*.35;
vec3 c;
if(dp < .16) c = vec3(.18,.36,.08)*(.8+.4*d1.g);
else if(dp < uSoil) c = uSoilC*(.78+.4*d1.r)*mix(1.,.82,smoothstep(.16,uSoil,dp));
else if(dp < uSoil+uGrav){ float peb = smoothstep(.55,.75,texture2D(uDetail,tp*.6).g); c = mix(uGravC*(.85+.25*d1.r), uGravC*.62, peb); }
else { float s = .5+.5*sin(vWP2.y*uStr*3.1+d2.b*5.); c = mix(uRockA,uRockB,s*.6+(1.-d1.r)*.4)*(.8+.35*d1.r); float bed = smoothstep(.92,.99,fract(vWP2.y*uStr*.5+d2.r*.4)); c *= 1.-bed*.35; }
diffuseColor.rgb = c;`);
  };
  SKIRT_MATS.push(m); m.userData.o = o;
  return m;
}

/* 帶有剖面「深度」屬性的直立面：pts = [{x,z,top}]，base 為底 */
function wallGeo(pts, base, g) {
  const n = pts.length, P = new Float32Array(n * 6), D = new Float32Array(n * 2), N = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const p = pts[i]; P.set([p.x, p.top, p.z, p.x, base, p.z], i * 6); D[i * 2] = 0; D[i * 2 + 1] = p.top - base;
  }
  if (!g) {
    g = new THREE.BufferGeometry(); const I = [];
    for (let i = 0; i < n - 1; i++) { const a = i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(I);
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aDep', new THREE.BufferAttribute(D, 1));
  g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
/* 剖面上的水體橫截面 */
function waterWallGeo(pts) {
  const P = [], I = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (a.sep || b.sep || !(a.w > a.top || b.w > b.top)) continue;
    const ya = Math.max(a.w ?? -1e9, a.top), yb = Math.max(b.w ?? -1e9, b.top);
    const k = P.length / 3; P.push(a.x, a.top, a.z, a.x, ya, a.z, b.x, b.top, b.z, b.x, yb, b.z); I.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g;
}
const waterCutMat = new THREE.MeshBasicMaterial({ color: 0x3b86b0, transparent: true, opacity: .78, side: THREE.DoubleSide, depthWrite: false });

class Land {
  constructor({ x0, x1, z0, z1, nx, nz, base = -6, mat, smat }) {
    Object.assign(this, { x0, x1, z0, z1, nx, nz, base });
    this.dx = (x1 - x0) / nx; this.dz = (z1 - z0) / nz;
    const n = (nx + 1) * (nz + 1); this.n = n;
    this.H = new Float32Array(n); this.W = new Float32Array(n); this.VEG = new Float32Array(n); this.KIND = new Float32Array(n); this.NY = new Float32Array(n); this.FLD = new Float32Array(n);
    const g = new THREE.BufferGeometry(), P = new Float32Array(n * 3), I = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const k = j * (nx + 1) + i; P[k * 3] = x0 + i * this.dx; P[k * 3 + 2] = z0 + j * this.dz; }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; I.push(a, c, b, b, c, d); }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(I);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aMode', new THREE.BufferAttribute(new Float32Array(n), 1)); g.setAttribute('aField', new THREE.BufferAttribute(new Float32Array(n), 1));
    this.geo = g; this.mesh = new THREE.Mesh(g, mat); this.mesh.receiveShadow = true; this.mesh.castShadow = true;
    this.smat = smat || sectionMat(); this.cmat = sectionMat(Object.assign({}, smat ? smat.userData.o : {}, { side: THREE.DoubleSide }));
    this.group = new THREE.Group(); this.group.add(this.mesh);
    this.skirts = []; for (let e = 0; e < 4; e++) { const m = new THREE.Mesh(new THREE.BufferGeometry(), this.smat); m.receiveShadow = true; this.skirts.push(m); this.group.add(m); }
    this.wskirt = new THREE.Mesh(new THREE.BufferGeometry(), waterCutMat); this.wskirt.renderOrder = 3; this.group.add(this.wskirt);
    this.o = {};
  }
  idx(i, j) { return j * (this.nx + 1) + i; }
  update(fn) {
    const { nx, nz, H, W, VEG, KIND, FLD } = this, P = this.geo.attributes.position.array, Cc = this.geo.attributes.color.array, M = this.geo.attributes.aMode.array, F = this.geo.attributes.aField.array, o = this.o;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const k = j * (nx + 1) + i, x = P[k * 3], z = P[k * 3 + 2];
      o.idx = k; o.h = 0; o.w = -1e9; o.c = null; o.mode = 0; o.field = 0; o.veg = 1; o.kind = .5;
      fn(x, z, o);
      P[k * 3 + 1] = H[k] = o.h; W[k] = o.w; VEG[k] = o.veg; KIND[k] = o.kind; FLD[k] = o.field;
      const c = o.c || [.4, .6, .2]; Cc[k * 3] = c[0]; Cc[k * 3 + 1] = c[1]; Cc[k * 3 + 2] = c[2]; M[k] = o.mode; F[k] = o.field;
    }
    const g = this.geo; g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = g.attributes.aMode.needsUpdate = g.attributes.aField.needsUpdate = true;
    g.computeVertexNormals(); g.computeBoundingSphere();
    const Nn = g.attributes.normal.array; for (let k = 0; k < this.n; k++) this.NY[k] = Nn[k * 3 + 1];
    this.updSkirt();
  }
  edgePts(e) {
    const { nx, nz, H, W } = this, P = this.geo.attributes.position.array, r = [];
    const push = k => r.push({ x: P[k * 3], z: P[k * 3 + 2], top: H[k], w: W[k] > H[k] ? W[k] : null });
    if (e === 0) for (let i = 0; i <= nx; i++) push(this.idx(i, nz));
    if (e === 1) for (let i = nx; i >= 0; i--) push(this.idx(i, 0));
    if (e === 2) for (let j = 0; j <= nz; j++) push(this.idx(0, j));
    if (e === 3) for (let j = nz; j >= 0; j--) push(this.idx(nx, j));
    return r;
  }
  updSkirt() {
    const all = [];
    for (let e = 0; e < 4; e++) { const pts = this.edgePts(e); this.skirts[e].geometry.dispose(); this.skirts[e].geometry = wallGeo(pts, this.base); all.push(...pts, { sep: true }); }
    this.wskirt.geometry.dispose(); this.wskirt.geometry = waterWallGeo(all);
  }
  _bl(A, x, z) {
    const fx = clamp((x - this.x0) / this.dx, 0, this.nx - 1e-4), fz = clamp((z - this.z0) / this.dz, 0, this.nz - 1e-4);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * (this.nx + 1) + i, n1 = this.nx + 1;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + n1] * (1 - u) + A[k + n1 + 1] * u) * v;
  }
  _nn(A, x, z) { const i = Math.round(clamp((x - this.x0) / this.dx, 0, this.nx)), j = Math.round(clamp((z - this.z0) / this.dz, 0, this.nz)); return A[j * (this.nx + 1) + i]; }
  hAt(x, z) { return this._bl(this.H, x, z); }
  nyAt(x, z) { return this._bl(this.NY, x, z); }
  vegAt(x, z) { return this._bl(this.VEG, x, z); }
  kindAt(x, z) { return this._nn(this.KIND, x, z); }
  fldAt(x, z) { return this._nn(this.FLD, x, z); }
  wAt(x, z) { const w = this._nn(this.W, x, z); return w > this.hAt(x, z) ? w : null; }
  inside(x, z, m = 0) { return x > this.x0 + m && x < this.x1 - m && z > this.z0 + m && z < this.z1 - m; }
}

/* 剖切：垂直切面＋剖面蓋（地層與水體） */
class Cutter {
  constructor(land, sc) { this.land = land; this.plane = new THREE.Plane(); this.cap = new THREE.Mesh(new THREE.BufferGeometry(), land.cmat); this.wcap = new THREE.Mesh(new THREE.BufferGeometry(), waterCutMat); this.wcap.renderOrder = 3; this.cap.visible = this.wcap.visible = false; sc.add(this.cap, this.wcap); this.def = null; }
  // 保留 normal 相反的一側：p 點、n 法線（水平）
  set(px, pz, nx, nz) { this.def = [px, pz, nx, nz]; this.rebuild(); }
  rebuild() {
    if (!this.def) return; const [px, pz, nx, nz] = this.def, L = this.land; const l = Math.hypot(nx, nz), ux = nx / l, uz = nz / l;
    this.plane.set(V(-ux, 0, -uz), ux * px + uz * pz + .02);
    const tx = -uz, tz = ux, pts = [], R = Math.hypot(L.x1 - L.x0, L.z1 - L.z0);
    for (let t = -R; t <= R; t += Math.min(L.dx, L.dz) * .9) { const x = px + tx * t, z = pz + tz * t; if (!L.inside(x, z, -1e-3)) continue; const top = L.hAt(x, z), w = L.wAt(x, z); pts.push({ x: x - ux * .01, z: z - uz * .01, top, w }); }
    if (pts.length < 2) return;
    this.cap.geometry.dispose(); this.cap.geometry = wallGeo(pts, L.base);
    this.wcap.geometry.dispose(); this.wcap.geometry = waterWallGeo(pts);
  }
  show(v) { this.cap.visible = this.wcap.visible = v; }
}

/* ================= 河道中心線 ================= */
function catmull(ctrl, per = 8) {
  const out = [], n = ctrl.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(n - 1, i + 2)];
    for (let k = 0; k < per; k++) { const t = k / per, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => .5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]); }
  }
  out.push(ctrl[n - 1]); return out;
}
function resample(pts, step) {
  const out = [pts[0]]; let acc = 0, prev = pts[0];
  for (let i = 1; i < pts.length; i++) {
    let a = prev, b = pts[i], seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (acc + seg >= step) { const t = (step - acc) / seg; const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; out.push(p); a = p; seg = Math.hypot(b[0] - a[0], b[1] - a[1]); acc = 0; }
    acc += seg; prev = b;
  }
  const last = pts[pts.length - 1], lo = out[out.length - 1]; if (Math.hypot(last[0] - lo[0], last[1] - lo[1]) > step * .3) out.push(last);
  return out;
}
/* Kinoshita 曲流曲線 */
function kinoshita(theta0, lambda, waves, ds = .25, js = .02, jf = .02, env = null) {
  const pts = [[0, 0]]; let x = 0, z = 0; const k = TAU / lambda, N = Math.round(waves * lambda / ds);
  for (let i = 0; i < N; i++) { const s = i * ds; const t0 = env ? theta0 * env(s / (N * ds)) : theta0; const th = t0 * Math.sin(k * s) + t0 ** 3 * (js * Math.cos(3 * k * s) - jf * Math.sin(3 * k * s)); x += Math.cos(th) * ds; z += Math.sin(th) * ds; pts.push([x, z]); }
  return pts;
}
function kinoshitaOld(theta0, lambda, waves, ds = .25, js = .02, jf = .02) {
  const pts = [[0, 0]]; let x = 0, z = 0; const k = TAU / lambda, N = Math.round(waves * lambda / ds);
  for (let i = 0; i < N; i++) { const s = i * ds; const th = theta0 * Math.sin(k * s) + theta0 ** 3 * (js * Math.cos(3 * k * s) - jf * Math.sin(3 * k * s)); x += Math.cos(th) * ds; z += Math.sin(th) * ds; pts.push([x, z]); }
  return pts;
}
class River {
  constructor(pts, { step = .4, maxD = 30 } = {}) {
    const p = resample(pts, step); this.n = p.length; this.maxD = maxD;
    this.x = new Float32Array(this.n); this.z = new Float32Array(this.n); this.s = new Float32Array(this.n); this.k = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) { this.x[i] = p[i][0]; this.z[i] = p[i][1]; if (i) this.s[i] = this.s[i - 1] + Math.hypot(this.x[i] - this.x[i - 1], this.z[i] - this.z[i - 1]); }
    this.L = this.s[this.n - 1];
    // 曲率（平滑）
    const raw = new Float32Array(this.n), W = 6;
    for (let i = 0; i < this.n; i++) { const a = Math.max(0, i - W), b = Math.min(this.n - 1, i + W), c = i; if (b - a < 2) continue;
      const ax = this.x[c] - this.x[a], az = this.z[c] - this.z[a], bx = this.x[b] - this.x[c], bz = this.z[b] - this.z[c];
      const ang = Math.atan2(ax * bz - az * bx, ax * bx + az * bz); raw[i] = ang / Math.max(1e-3, this.s[b] - this.s[a]); }
    for (let i = 0; i < this.n; i++) { let s = 0, m = 0; for (let j = -5; j <= 5; j++) { const q = i + j; if (q < 0 || q >= this.n) continue; s += raw[q]; m++; } this.k[i] = s / m; }
    // 空間格網
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < this.n; i++) { x0 = Math.min(x0, this.x[i]); x1 = Math.max(x1, this.x[i]); z0 = Math.min(z0, this.z[i]); z1 = Math.max(z1, this.z[i]); }
    this.cs = Math.max(3, maxD / 3); this.gx0 = x0 - maxD; this.gz0 = z0 - maxD; this.gw = Math.ceil((x1 - x0 + 2 * maxD) / this.cs) + 1; this.gh = Math.ceil((z1 - z0 + 2 * maxD) / this.cs) + 1;
    const cells = Array.from({ length: this.gw * this.gh }, () => []);
    for (let i = 0; i < this.n - 1; i++) {
      const a0 = Math.floor((Math.min(this.x[i], this.x[i + 1]) - maxD - this.gx0) / this.cs), a1 = Math.floor((Math.max(this.x[i], this.x[i + 1]) + maxD - this.gx0) / this.cs);
      const b0 = Math.floor((Math.min(this.z[i], this.z[i + 1]) - maxD - this.gz0) / this.cs), b1 = Math.floor((Math.max(this.z[i], this.z[i + 1]) + maxD - this.gz0) / this.cs);
      for (let b = Math.max(0, b0); b <= Math.min(this.gh - 1, b1); b++) for (let a = Math.max(0, a0); a <= Math.min(this.gw - 1, a1); a++) cells[b * this.gw + a].push(i);
    }
    this.cells = cells.map(c => Int32Array.from(c));
    this.o = { d: maxD, ad: maxD, s: 0, u: 0, i: 0, k: 0, tx: 1, tz: 0 };
  }
  near(x, z) {
    const o = this.o; o.ad = this.maxD; o.d = this.maxD; o.s = 0; o.i = -1; o.k = 0; o.far = true; o.end = false;
    const a = Math.floor((x - this.gx0) / this.cs), b = Math.floor((z - this.gz0) / this.cs);
    if (a < 0 || b < 0 || a >= this.gw || b >= this.gh) { o.u = 0; return o; }
    const C = this.cells[b * this.gw + a]; let best = this.maxD * this.maxD, bi = -1, bt = 0;
    for (let q = 0; q < C.length; q++) {
      const i = C[q], ax = this.x[i], az = this.z[i], ex = this.x[i + 1] - ax, ez = this.z[i + 1] - az, l2 = ex * ex + ez * ez;
      let t = ((x - ax) * ex + (z - az) * ez) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = x - ax - ex * t, dz = z - az - ez * t, d2 = dx * dx + dz * dz; if (d2 < best) { best = d2; bi = i; bt = t; }
    }
    if (bi < 0) { o.u = 0; return o; }
    o.far = false;
    const i = bi, ex = this.x[i + 1] - this.x[i], ez = this.z[i + 1] - this.z[i], l = Math.hypot(ex, ez);
    const ad = Math.sqrt(best), cr = ex * (z - this.z[i]) - ez * (x - this.x[i]);
    o.ad = ad; o.d = cr >= 0 ? ad : -ad; o.i = i; o.s = this.s[i] + bt * l; o.u = o.s / this.L; o.k = this.k[i] * (1 - bt) + this.k[i + 1] * bt; o.tx = ex / l; o.tz = ez / l;
    // 端點外側不算在河道內
    if ((i === 0 && bt === 0) || (i === this.n - 2 && bt === 1)) o.end = true; else o.end = false;
    return o;
  }
  at(s) { s = clamp(s, 0, this.L); let lo = 0, hi = this.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.s[m] <= s) lo = m; else hi = m; } const t = (s - this.s[lo]) / Math.max(1e-6, this.s[hi] - this.s[lo]); const x = lerp(this.x[lo], this.x[hi], t), z = lerp(this.z[lo], this.z[hi], t); let tx = this.x[hi] - this.x[lo], tz = this.z[hi] - this.z[lo]; const l = Math.hypot(tx, tz) || 1; return { x, z, tx: tx / l, tz: tz / l, nx: -tz / l, nz: tx / l, k: lerp(this.k[lo], this.k[hi], t) }; }
}
/* 多條河道取最近 */
function nearAny(rivers, x, z) { let best = null; for (const r of rivers) { if (!r) continue; const o = r.near(x, z); if (!best || o.ad < best.ad) best = Object.assign(best || {}, o, { r }); } return best; }

/* ================= 流水材質（沿河道流動的波紋與白浪） ================= */
const flowMats = [];
function flowMat(o = {}) {
  const U = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uDeep: { value: col(o.deep ?? 0x1d5f86) }, uShal: { value: col(o.shal ?? 0x4fa3c4) }, uMud: { value: col(0x9a7a4e) }, uSky: { value: col(0xcfe5f5) },
    uSunD: { value: V(.45, .75, .4).normalize() }, uTurb: { value: o.turb ?? .08 }, uSpeed: { value: o.speed ?? 1 }, uAlpha: { value: o.alpha ?? .9 }, uStill: { value: o.still ? 1 : 0 },
  }]);
  U.uTime = G.uTime;
  const m = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, fog: true, clipping: true, depthWrite: true,
    vertexShader: `attribute float aSp; varying vec2 vUv; varying float vSp; varying vec3 vWP;
#include <fog_pars_vertex>
#include <clipping_planes_pars_vertex>
void main(){ vUv = uv; vSp = aSp; vec4 wp = modelMatrix*vec4(position,1.); vWP = wp.xyz; vec4 mvPosition = viewMatrix*wp; gl_Position = projectionMatrix*mvPosition;
#include <clipping_planes_vertex>
#include <fog_vertex>
}`,
    fragmentShader: `uniform float uTime, uTurb, uSpeed, uAlpha, uStill; uniform vec3 uDeep, uShal, uMud, uSky, uSunD; varying vec2 vUv; varying float vSp; varying vec3 vWP;
#include <fog_pars_fragment>
#include <clipping_planes_pars_fragment>
float hs(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y); }
float wav(vec2 p, float t){ return vn(p+vec2(0.,-t))*.5 + vn(p*2.1+vec2(3.,-t*1.6))*.3 + vn(p*4.3+vec2(7.,-t*2.4))*.2; }
void main(){
#include <clipping_planes_fragment>
 float sp = max(vSp,.0); float t = uTime*uSpeed*(uStill>.5 ? .25 : (.6+sp*1.6));
 vec2 q = uStill>.5 ? vWP.xz*.35 : vec2(vUv.x*3.2, vUv.y*.55);
 float h0 = wav(q,t), hx = wav(q+vec2(.05,0.),t), hy = wav(q+vec2(0.,.05),t);
 vec3 n = normalize(vec3((h0-hx)*(1.2+sp*2.), 1., (h0-hy)*(1.2+sp*2.)));
 vec3 vd = normalize(cameraPosition - vWP);
 float fr = pow(1.-max(dot(n,vd),0.), 3.)*.85+.05;
 float edge = uStill>.5 ? 0. : 1.-smoothstep(0.,.5,min(vUv.x,1.-vUv.x)*2.);
 vec3 base = mix(uDeep, uShal, clamp(.35+edge*.5+(h0-.5)*.5,0.,1.));
 base = mix(base, uMud*(.85+.3*h0), uTurb);
 vec3 c = mix(base, uSky, fr*.7);
 float spec = pow(max(dot(reflect(-uSunD,n),vd),0.), 90.)*1.6; c += vec3(1.,.97,.9)*spec;
 vec2 gq = vWP.xz*5.5; float g1 = vn(gq+vec2(t*.9,-t*.6)), g2 = vn(gq*1.7+vec2(-t*.7,t*.8));
 vec3 n2 = normalize(vec3((g1-.5)*1.4, 1., (g2-.5)*1.4));
 float glint = pow(max(dot(reflect(-uSunD,n2),vd),0.), 18.) * smoothstep(.62,.9,g1*g2*1.9);
 glint *= 1.-uStill; c += vec3(1.,.98,.92)*glint*1.8;
 c += uSky*pow(max(dot(n2,vd),0.),.5)*.04;
 float st = uStill>.5 ? 0. : smoothstep(.7,.92, vn(vec2(vUv.x*9., vUv.y*.18 - t*1.3)))*(.35+sp*.6);
 float foam = smoothstep(.55,1.,sp)*smoothstep(.35,.7, wav(q*2.3, t*1.5));
 c = mix(c, vec3(.95,.97,1.), clamp(st*.55+foam*.9,0.,1.));
 gl_FragColor = vec4(c, uAlpha*(1.-.32*edge) + glint*.2);
#include <tonemapping_fragment>
#include <colorspace_fragment>
#include <fog_fragment>
}`
  });
  flowMats.push(m); return m;
}
/* 河道水面帶：沿中心線，水位 wl(s)、半寬 hw(s)、流速 sp(s) */
function ribbonGeo(R, { wl, hw, sp = () => .3, margin = .35, s0 = 0, s1 = R.L, step = .35, clip = null }) {
  const P = [], UV = [], S = [], I = [];
  let row = 0;
  for (let s = s0; s <= s1 + 1e-6; s += step) {
    const a = R.at(s); const w = hw(s, a) + margin, y = wl(s, a);
    if (clip && !(a.x > clip[0] - 2 && a.x < clip[1] + 2 && a.z > clip[2] - 2 && a.z < clip[3] + 2)) { row = 0; continue; }
    let lx = a.x + a.nx * w, lz = a.z + a.nz * w, rx = a.x - a.nx * w, rz = a.z - a.nz * w;
    if (clip) { lx = clamp(lx, clip[0], clip[1]); rx = clamp(rx, clip[0], clip[1]); lz = clamp(lz, clip[2], clip[3]); rz = clamp(rz, clip[2], clip[3]); }
    const k = P.length / 3; P.push(lx, y, lz, rx, y, rz); UV.push(0, s * .5, 1, s * .5); const v = sp(s, a); S.push(v, v);
    if (row > 0) I.push(k - 2, k, k - 1, k - 1, k, k + 1);
    row++;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('aSp', new THREE.Float32BufferAttribute(S, 1)); g.setIndex(I); g.computeBoundingSphere(); return g;
}
/* 瀑布水簾：沿實際岩壁（地形網格）貼合，自崖頂到潭面 */
function fallSearch(land, R, sA, sB, t, y) {
  // 由上游往下游找地形高度首次低於 y 的位置
  let prev = sA, ph = null;
  for (let s = sA; s <= sB; s += .04) { const a = R.at(s), h = land.hAt(a.x + a.nx * t, a.z + a.nz * t); if (h <= y) { if (ph === null) return s; const k = (ph - y) / Math.max(1e-4, ph - h); return lerp(prev, s, k); } prev = s; ph = h; }
  return sB;
}
function fallInfo(land, R, sA, sB, top, bot, dep) {
  const lip = fallSearch(land, R, sA, sB, 0, top - dep - .12), foot = fallSearch(land, R, lip, sB, 0, bot + .05);
  return { lip, foot };
}
function curtainGeo(land, R, sA, sB, top, bot, hw, dep, o = {}) {
  const nW = o.nW ?? 12, nH = o.nH ?? 18, off = o.off ?? .16, P = [], UV = [], I = [];
  for (let c = 0; c <= nW; c++) {
    const t = lerp(-hw, hw, c / nW);
    for (let r = 0; r <= nH; r++) {
      const v = r / nH, y = lerp(top, bot - .15, Math.pow(v, .9));
      const ys = Math.min(y, top - dep - .12);
      const s = fallSearch(land, R, sA, sB, t, ys), a = R.at(s);
      const bulge = off + .22 * (1 - sstep(0, .25, v));
      P.push(a.x + a.nx * t + a.tx * bulge, y, a.z + a.nz * t + a.tz * bulge); UV.push(c / nW, v);
      if (c > 0 && r > 0) { const k = c * (nH + 1) + r, kl = k - (nH + 1); I.push(kl - 1, k - 1, kl, kl, k - 1, k); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
function curtainMat() {
  const U = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]); U.uTime = G.uTime;
  return new THREE.ShaderMaterial({
    uniforms: U, transparent: true, fog: true, clipping: true, side: THREE.DoubleSide, depthWrite: false,
    vertexShader: `varying vec2 vUv; varying vec3 vWP;
#include <fog_pars_vertex>
#include <clipping_planes_pars_vertex>
void main(){ vUv = uv; vec4 wp = modelMatrix*vec4(position,1.); vWP = wp.xyz; vec4 mvPosition = viewMatrix*wp; gl_Position = projectionMatrix*mvPosition;
#include <clipping_planes_vertex>
#include <fog_vertex>
}`,
    fragmentShader: `uniform float uTime; varying vec2 vUv; varying vec3 vWP;
#include <fog_pars_fragment>
#include <clipping_planes_pars_fragment>
float hs(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y); }
void main(){
#include <clipping_planes_fragment>
 float t = uTime;
 float s1 = vn(vec2(vUv.x*22., vUv.y*2.2 - t*2.6)), s2 = vn(vec2(vUv.x*48.+3., vUv.y*4. - t*3.9));
 float st = smoothstep(.35,.9, s1*.6+s2*.4);
 vec3 c = mix(vec3(.55,.76,.86), vec3(.97,.99,1.), st*.85 + .15);
 float edge = smoothstep(0.,.12,min(vUv.x,1.-vUv.x));
 float foam = smoothstep(.72,1.,vUv.y);
 c = mix(c, vec3(1.), foam*.8);
 c *= .92 + .12*smoothstep(.0,.15,vUv.y);
 float a = (.78 + .2*st) * mix(.35, 1., edge);
 gl_FragColor = vec4(c, a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
#include <fog_fragment>
}`
  });
}
/* 平靜水面（湖、海、水庫）：依格網遮罩產生 */
function maskWaterGeo(land, level, pred) {
  const P = [], UV = [], S = [], I = [], { nx, nz } = land, Pp = land.geo.attributes.position.array;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const ks = [land.idx(i, j), land.idx(i + 1, j), land.idx(i, j + 1), land.idx(i + 1, j + 1)];
    let any = false; for (const k of ks) if (land.H[k] < level && pred(Pp[k * 3], Pp[k * 3 + 2])) any = true; if (!any) continue;
    const b = P.length / 3; for (const k of ks) { P.push(Pp[k * 3], level, Pp[k * 3 + 2]); UV.push(Pp[k * 3] * .1, Pp[k * 3 + 2] * .1); S.push(0); }
    I.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('aSp', new THREE.Float32BufferAttribute(S, 1)); g.setIndex(I); g.computeBoundingSphere(); return g;
}
function swapGeo(mesh, g) { if (mesh.geometry) mesh.geometry.dispose(); mesh.geometry = g; }

/* ================= 植被層（可隨地形更新） ================= */
const ROCK_GEOS = [0, 1, 2].map(i => { const g = blob(.5, 1, i * 5.3 + 1, .62); g.deleteAttribute('uv'); return prep(g, C([0x9b9284, 0x8a8478, 0xa89a86][i]), false); });
const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, metalness: 0, flatShading: true });
const HOUSE_GEO = (() => {
  const wall = new THREE.BoxGeometry(1, .7, .7); wall.translate(0, .35, 0);
  const roof = new THREE.CylinderGeometry(.5, .5, 1.1, 3, 1); roof.rotateZ(Math.PI / 2); roof.rotateX(Math.PI / 6); roof.scale(1, .55, .95); roof.translate(0, .9, 0);
  const g = mergeGeometries([prep(wall, C(0xf1ece0), false), prep(roof, C(0xb8462e), false)]); g.computeVertexNormals(); return g;
})();
const houseMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, flatShading: true });
class VegLayer {
  constructor(land, { geo, mat, count, seed = 1, scale = [1, 1], tint, test, shadow = true, region = null, yo = -.12 }) {
    this.land = land; this.test = test; this.yo = yo;
    this.im = new THREE.InstancedMesh(geo, mat || (geo.userData.mk ? vegMats(geo) : vegMat), count);
    this.im.castShadow = shadow; this.im.receiveShadow = true; this.im.userData.vegetation = true;
    const rnd = mulberry32(seed); this.c = [];
    const R = region || [land.x0, land.x1, land.z0, land.z1];
    for (let i = 0; i < count; i++) {
      const x = lerp(R[0], R[1], rnd()), z = lerp(R[2], R[3], rnd()), sc = lerp(scale[0], scale[1], rnd()), rot = rnd() * TAU, r1 = rnd(), r2 = rnd();
      const t = tint ? tint(rnd) : [1, 1, 1]; this.c.push({ x, z, sc, rot, r1, r2, sy: .85 + rnd() * .35, t });
      _c.setRGB(t[0], t[1], t[2]); this.im.setColorAt(i, _c);
    }
    if (this.im.instanceColor) this.im.instanceColor.needsUpdate = true;
  }
  refresh() {
    const L = this.land; let n = 0;
    for (const c of this.c) {
      if (!L.inside(c.x, c.z, .3)) continue;
      const y = L.hAt(c.x, c.z), r = this.test(c.x, c.z, y, c); if (!r) continue;
      const sc = c.sc * (typeof r === 'number' ? r : 1);
      _e.set(0, c.rot, 0); _q.setFromEuler(_e); _s.set(sc, sc * c.sy, sc); _p.set(c.x, y + this.yo * sc, c.z); _m.compose(_p, _q, _s);
      this.im.setMatrixAt(n, _m); _c.setRGB(c.t[0], c.t[1], c.t[2]); this.im.setColorAt(n, _c); n++;
    }
    this.im.count = n; this.im.instanceMatrix.needsUpdate = true; if (this.im.instanceColor) this.im.instanceColor.needsUpdate = true; this.im.computeBoundingSphere();
  }
}
/* 常用植被組合：依地形的 veg（適生度）、kind（0 針葉→1 闊葉）、坡度與農田遮罩 */
function standardVeg(land, sc, o = {}) {
  const q = QUALITY === 2 ? 1 : .55, d = o.dens ?? 1, A = (land.x1 - land.x0) * (land.z1 - land.z0) / 10000;
  const dry = (x, z, y) => { const w = land.wAt(x, z); return w === null; };
  const L = [];
  const conifer = new VegLayer(land, { geo: TREE_GEOS.conifer, count: (o.conifer ?? 2600) * A * q * d | 0, seed: 11, scale: o.cs ?? [.9, 1.6], tint: leafTint, test: (x, z, y, c) => { const v = land.vegAt(x, z), k = land.kindAt(x, z); return dry(x, z, y) && land.fldAt(x, z) < .5 && land.nyAt(x, z) > .62 && v > c.r1 * .9 + .1 && c.r2 > k ? 1 : 0; } });
  const broad = new VegLayer(land, { geo: TREE_GEOS.broad, count: (o.broad ?? 2600) * A * q * d | 0, seed: 12, scale: o.bs ?? [.75, 1.35], tint: leafTint, test: (x, z, y, c) => { const v = land.vegAt(x, z), k = land.kindAt(x, z); return dry(x, z, y) && land.fldAt(x, z) < .5 && land.nyAt(x, z) > .66 && v > c.r1 * .9 + .1 && c.r2 < k ? 1 : 0; } });
  const shrub = new VegLayer(land, { geo: TREE_GEOS.shrub, count: (o.shrub ?? 3200) * A * q * d | 0, seed: 13, shadow: false, scale: o.ss ?? [.55, 1.1], tint: leafTint, test: (x, z, y, c) => { const v = land.vegAt(x, z); return dry(x, z, y) && land.fldAt(x, z) < .5 && land.nyAt(x, z) > .5 && v > c.r1 * .8 + .05 ? 1 : 0; } });
  const grass = new VegLayer(land, { geo: TREE_GEOS.blade, mat: grassMat, count: (o.grass ?? 16000) * A * q * d | 0, seed: 14, shadow: false, scale: o.gs ?? [.35, .7], tint: grassTint, yo: 0, test: (x, z, y, c) => { const v = land.vegAt(x, z); return dry(x, z, y) && land.fldAt(x, z) < .5 && land.nyAt(x, z) > .75 && v > c.r1 * .5 ? 1 : 0; } });
  const fern = new VegLayer(land, { geo: TREE_GEOS.fern, mat: grassMat, count: (o.fern ?? 2500) * A * q * d | 0, seed: 15, shadow: false, scale: o.fs ?? [.45, .9], tint: grassTint, yo: 0, test: (x, z, y, c) => { const v = land.vegAt(x, z); return dry(x, z, y) && land.fldAt(x, z) < .5 && land.nyAt(x, z) > .7 && v > c.r1 * .7 + .2 ? 1 : 0; } });
  const rocks = new VegLayer(land, { geo: ROCK_GEOS[0], mat: rockMat, count: (o.rocks ?? 900) * A * q | 0, seed: 16, scale: o.rs ?? [.25, .9], yo: -.2, tint: r => { const v = .8 + r() * .35; return [v, v * .97, v * .92]; }, test: (x, z, y, c) => { const ny = land.nyAt(x, z); const w = land.wAt(x, z); if (w !== null && w - y > .9) return 0; return (ny < .8 && ny > .3 && c.r1 < .55) || (land.vegAt(x, z) < .15 && c.r1 < .25 && land.fldAt(x, z) < .5) ? 1 : 0; } });
  [conifer, broad, shrub, grass, fern, rocks].forEach(l => { sc.add(l.im); L.push(l); });
  return { layers: L, refresh() { L.forEach(l => l.refresh()); } };
}

/* ================= 疊加圖層（侵蝕標示、箭頭） ================= */
function drapeGeo(land, R, s0, s1, off, wd, step = .3, lift = .1) {
  const P = [], I = []; let row = 0;
  for (let s = s0; s <= s1 + 1e-6; s += step) {
    const a = R.at(s), o = off(s, a); if (o === null) { row = 0; continue; }
    const cx = a.x + a.nx * o, cz = a.z + a.nz * o, w = wd / 2;
    const pts = [[cx + a.nx * w, cz + a.nz * w], [cx - a.nx * w, cz - a.nz * w]];
    if (!land.inside(cx, cz, .2)) { row = 0; continue; }
    const k = P.length / 3; for (const [x, z] of pts) { const h = land.hAt(x, z), wv = land.wAt(cx, cz); P.push(x, Math.max(h, wv ?? -1e9) + lift, z); }
    if (row > 0) I.push(k - 2, k, k - 1, k - 1, k, k + 1); row++;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g;
}
const ovMat = c => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, side: THREE.DoubleSide, fog: false });
const OVC = { head: 0x8b3fd9, down: 0xd63a2f, lat: 0xf08a1c, dep: 0x2fae6a, base: 0x2f5fd0, flow: 0xffffff };
function arrowMesh(color, len = 3, r = .18) {
  const g1 = new THREE.CylinderGeometry(r, r, len * .7, 10); g1.translate(0, len * .35, 0);
  const g2 = new THREE.ConeGeometry(r * 2.6, len * .32, 14); g2.translate(0, len * .84, 0);
  const m = new THREE.Mesh(mergeGeometries([g1, g2]), new THREE.MeshStandardMaterial({ color, roughness: .5, emissive: color, emissiveIntensity: .35 })); return m;
}
function pointArrow(m, from, to) { const d = to.clone().sub(from), l = d.length(); m.position.copy(from); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); m.scale.setScalar(l / 3); return m; }
/* 曲線箭頭（環流示意） */
function loopArrow(color, rx, ry, a0 = .2, a1 = 5.6, r = .1) {
  const pts = []; for (let i = 0; i <= 48; i++) { const a = lerp(a0, a1, i / 48); pts.push(V(Math.cos(a) * rx, Math.sin(a) * ry, 0)); }
  const cv = new THREE.CatmullRomCurve3(pts), tube = new THREE.TubeGeometry(cv, 64, r, 8, false);
  const end = pts[pts.length - 1], pre = pts[pts.length - 3], dir = end.clone().sub(pre).normalize();
  const cone = new THREE.ConeGeometry(r * 3, r * 7, 12); cone.translate(0, r * 3.5, 0); cone.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir)); cone.translate(end.x, end.y, end.z);
  return new THREE.Mesh(mergeGeometries([tube, cone]), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .95, depthTest: false, fog: false }));
}
/* 粒子：小石塊（跳躍／滾動）與點 */
function pointCloud(n, size = .35, color = [1, 1, 1]) {
  const g = new THREE.BufferGeometry(), P = new Float32Array(n * 3), Cc = new Float32Array(n * 3), S = new Float32Array(n);
  for (let i = 0; i < n; i++) { Cc.set(color, i * 3); S[i] = size; }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(Cc, 3)); g.setAttribute('size', new THREE.BufferAttribute(S, 1));
  const p = new THREE.Points(g, pointsMat()); p.frustumCulled = false; return p;
}

/* 共用：地表顏色 */
const GC = { g1: C(0x2e9a18), g2: C(0x52c022), g3: C(0x7fd23a), dry: C(0xae9a5c), dry2: C(0x8f7748), sand: C(0xd8cba2), grav: C(0xbdb39a), bed: C(0x8a8170), mud: C(0x8b7a58), forest: C(0x268a18), alp: C(0x5fb032) };
function grassCol(x, z, lush = 1) { const g = fbm(x * .06, z * .06), g2 = noise(x * .21 + 4, z * .21); let c = mixc(GC.g1, GC.g2, g); c = mixc(c, GC.g3, sstep(.55, .8, g2) * .5 * lush); return c; }

/* ================= 共用：世界場景外觀 ================= */
function stdScene(w, o = {}) {
  const sc = w.scene; makeSky(sc, 0x4f92d8, 0xd5e7f2, 0xc3d6e2, o.fogN ?? 160, o.fogF ?? 700);
  sc.environment = envFromSky(0x6aa3d6, 0xe3ecf0, 0x8a9878);
  w.L = addLights(sc, { ext: o.ext ?? 110, pos: o.sun ?? [70, 110, 60], hi: .95, sky: 0xcfe6ff, ground: 0x5f7d3c, sun: 0xfff0d2, si: 3.0 });
}
const ridged = (x, z) => 1 - Math.abs(2 * fbm(x, z, 5) - 1);
const smin = (a, b, k) => { const h = clamp(.5 + .5 * (b - a) / k, 0, 1); return lerp(b, a, h) - k * h * (1 - h); };
const smax = (a, b, k) => -smin(-a, -b, k);

/* ================= 世界一：全流域（總覽、侵蝕基準面、探究） ================= */
const BS = { x0: -80, x1: 80, z0: -55, z1: 55 };
const B_CTRL = [[-98, -64], [-79, -53], [-68, -47], [-57, -42], [-48, -34], [-39, -28], [-30, -22], [-21, -17], [-12, -11], [-3, -7], [6, -2], [15, 2], [24, 5], [33, 9], [42, 13], [50, 17], [57, 21], [64, 26], [72, 31], [82, 37], [96, 45]];
const bq = (x, z) => (x - 47) * .6 + (z - 30) * .8 + 2.5 * (noise(x * .08, z * .08) - .5); // >0 為海
// 分水嶺（直線）與山麓高原上的高位河
const DV = { x: -57, z: -42, nx: .877, nz: .48 };
const dvAt = (x, z) => -((x - DV.x) * DV.nx + (z - DV.z) * DV.nz); // >0：高原側
const ttAt = (x, z) => (x - DV.x) * (-DV.nz) + (z - DV.z) * DV.nx;   // 沿分水嶺方向
const PB = tt => 30.5 - .045 * tt;            // 高原基面（向 +tt 緩降）
const HRW = tt => PB(tt) - 1.1;               // 高位河水位
const HR_OFF = 9;
const HR_PTS = (() => { const a = []; for (let t = -40; t <= 90; t += 1.5) { const o = HR_OFF + 1.4 * Math.sin(t * .11 + .6) + .6 * Math.sin(t * .27); a.push([DV.x - DV.nx * o - DV.nz * t, DV.z - DV.nz * o + DV.nx * t]); } return a; })();
const DIV_PTS = (() => { const a = []; for (let t = -40; t <= 90; t += 1) a.push([DV.x - DV.nz * t, DV.z + DV.nx * t]); return a; })();
const BEX0 = { Q: .65, S: .55, Sed: .28, Veg: .7, Base: .5, Rock: .45 };
function basinRiver(lat = 1) {
  const base = resample(catmull(B_CTRL, 10), .5), n = base.length, out = []; let s = 0, ph = 0;
  const S = [0]; for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(base[i][0] - base[i - 1][0], base[i][1] - base[i - 1][1]));
  const L = S[n - 1];
  for (let i = 0; i < n; i++) {
    const u = S[i] / L, a = base[Math.max(0, i - 1)], b = base[Math.min(n - 1, i + 1)]; let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    if (i) ph += TAU / ((8 + 7 * u) * (1 + .35 * Math.sin(u * 23 + 1))) * (S[i] - S[i - 1]);
    const A = (.5 * sstep(.05, .3, u) + 1.6 * sstep(.3, .55, u) + 3.4 * sstep(.55, .78, u) * lat) * (1 - sstep(.9, .99, u) * .6);
    const off = A * (.75 + .5 * noise(u * 9, 3)) * Math.sin(ph) + .5 * Math.sin(ph * .37 + 1);
    out.push([base[i][0] - tz * off, base[i][1] + tx * off]);
  }
  const R = new River(out, { step: .4, maxD: 60 }); R.base = new River(base, { step: .6, maxD: 70 }); return R;
}
defWorld('basin', {
  ground(x, z) { return this.land ? this.land.hAt(x, z) : 0; },
  cams: {
    一條河: [[-48, 172, 132], [6, 0, -6]], 全流域: [[14, 128, 158], [8, 0, 4]], 分水嶺: [[-30, 62, -12], [-66, 22, -42]], 上游: [[-36, 52, 6], [-58, 14, -40]], 中游: [[22, 40, 34], [-4, 4, -4]], 下游: [[50, 34, 62], [36, 0, 18]], 河口: [[74, 28, 58], [56, 0, 22]], 俯視: [[0, 175, 8], [0, 0, 0]],
  },
  P: { sea: 0, tau: 1, dam: false, T: 0, ex: Object.assign({}, BEX0), explore: false, lake: false },
  build(w) {
    stdScene(w, { ext: 110, sun: [60, 120, 70], fogN: 220, fogF: 900 });
    const sc = w.scene;
    w.tm = terrainMat({ rock: 0xa88d62, rock2: 0x8a7352, sa: .62, sb: .86, texS: .16, bump: 1.2, strata: 0, strataF: .5, fs: [5.5, 3.6] });
    w.land = new Land({ ...BS, nx: 360, nz: 248, base: -9, mat: w.tm, smat: sectionMat({ soil: 1.2, grav: 1.4 }) });
    sc.add(w.land.group);
    w.SS = new Float32Array(w.land.n); w.DD = new Float32Array(w.land.n);
    w.fm = flowMat({ deep: 0x2c6c94, shal: 0x78b6cf });
    w.river = new THREE.Mesh(new THREE.BufferGeometry(), w.fm); w.river.userData.water = true; w.river.renderOrder = 2; sc.add(w.river);
    w.HR = new River(HR_PTS, { step: .4, maxD: 24 }); w.DIV = new River(DIV_PTS, { step: .5, maxD: 10 });
    w.hrM = new THREE.Mesh(new THREE.BufferGeometry(), w.fm); w.hrM.userData.water = true; w.hrM.renderOrder = 2; sc.add(w.hrM);
    w.fallM = new THREE.Mesh(new THREE.BufferGeometry(), curtainMat()); w.fallM.renderOrder = 4; sc.add(w.fallM);
    w.divM = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, side: THREE.DoubleSide, fog: false })); w.divM.renderOrder = 5; sc.add(w.divM);
    w.sm = flowMat({ deep: 0x1b5f8c, shal: 0x3f97bf, still: true, alpha: .93 });
    w.sea = new THREE.Mesh(new THREE.BufferGeometry(), w.sm); w.sea.userData.water = true; w.sea.renderOrder = 1; sc.add(w.sea);
    w.res = new THREE.Mesh(new THREE.BufferGeometry(), flowMat({ deep: 0x1d6884, shal: 0x4e9fb5, still: true, alpha: .92 })); w.res.userData.water = true; w.res.renderOrder = 1; sc.add(w.res);
    // 水壩
    const dm = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xd9d6cf, roughness: .7 })); dm.castShadow = dm.receiveShadow = true; w.damM = dm; sc.add(dm);
    w.veg = standardVeg(w.land, sc, { conifer: 1300, broad: 2300, shrub: 2600, grass: 9000, fern: 1400, rocks: 500, cs: [1, 1.9], bs: [.9, 1.6], ss: [.6, 1.2], gs: [.25, .5] });
    w.houses = new VegLayer(w.land, { geo: HOUSE_GEO, mat: houseMat, count: 520, seed: 21, scale: [.7, 1.05], tint: r => { const v = .85 + r() * .2; return [v, v, v]; }, yo: -.05, test: (x, z, y, c) => { const k = w.land._nn(w.DD, x, z), s = w.land._nn(w.SS, x, z) / (w.R ? w.R.L : 1); if (w.land.wAt(x, z) !== null || w.land.nyAt(x, z) < .93) return 0; for (const v of w.VIL) { const dd = Math.hypot(x - v[0], z - v[1]); if (dd < v[2] * (.4 + c.r1 * .7)) return k > 3.5 && y > w.P.sea + .7 ? 1 : 0; } return 0; } });
    w.VIL = [[44, 6, 6], [18, 14, 5], [61, 34, 4.5], [30, 24, 5], [-4, 6, 4], [52, 30, 3]];
    sc.add(w.houses.im);
    // 疊加圖層
    w.ov = new THREE.Group(); sc.add(w.ov);
    w.ovM = Object.fromEntries(Object.entries(OVC).map(([k, c]) => [k, new THREE.Mesh(new THREE.BufferGeometry(), ovMat(c))]));
    Object.values(w.ovM).forEach(m => w.ov.add(m));
    w.cut = new Cutter(w.land, sc);
    w.apply();
    ovExtras(w);
    w.mkLabels();
  },
  intens() {
    const e = this.P.ex, d = this.P.dam;
    const c = v => clamp(v, .03, 1);
    return {
      up: { down: c(.3 + .45 * e.Q + .4 * e.S - .3 * e.Sed - .35 * e.Rock + .3 * (1 - e.Base) - .1), side: c(.08 + .15 * e.Q), head: c(.15 + .4 * e.Q + .35 * e.S - .3 * e.Rock + .2 * (1 - e.Base)), dep: c(.05 + .25 * e.Sed * (1.3 - e.S) + .12 * (1 - e.Veg)) },
      mid: { down: c(.15 + .3 * e.Q + .25 * e.S - .25 * e.Sed - .2 * e.Rock + .25 * (1 - e.Base)), side: c(.25 + .35 * e.Q + .15 * e.Sed - .2 * e.Rock), head: c(.05 + .1 * e.S), dep: c(.15 + .35 * e.Sed + .2 * (1 - e.Veg) - .15 * e.Q + (d ? .3 : 0)) },
      low: { down: c(.05 + .15 * e.Q + .45 * (1 - e.Base) - .1 * e.Sed + (d ? .22 : 0) - .1), side: c(.35 + .35 * e.Q + .15 * e.Sed - .1 * e.Rock), head: c(.03), dep: c(.2 + .5 * e.Sed + .25 * (1 - e.Veg) + .2 * e.Base - .25 * e.Q - (d ? .38 : 0)) },
    };
  },
  apply() {
    const w = this, P = w.P, L = w.land, e = P.ex, I = w.intens(), T = P.explore ? P.T : 0;
    const latK = P.explore ? 1 + T * (I.low.side - .45) * 1.1 : 1;
    if (!w.R || w._lat !== latK) { w.R = basinRiver(latK); w._lat = latK; }
    const R = w.R;
    const cutUp = P.explore ? T * (I.up.down - .3) * 6 : 0, cutLow = P.explore ? T * (I.low.down - .25) * 2.5 : 0;
    const delta = P.explore ? T * (I.low.dep - .3) * 9 : 0, vegK = P.explore ? .25 + e.Veg * .95 : 1;
    const fr = 1 - P.tau * .78, front = u => sstep(fr - .1, fr, u);
    const sea = P.sea, seaV = sea < 0 ? sea * .35 : sea;
    const uf = .12, ud = .5; w.uf = uf; w.ud = ud;
    const wl0 = u => .35 + 19 * Math.pow(1 - u, 2.1);
    const fallH = 3.4;
    w.wl = (u) => {
      let y = wl0(u) + fallH * (1 - sstep(uf - .0015, uf + .0015, u));
      if (sea < 0) y += sea * front(u); else if (sea > 0) y += sea * front(u) * .9;
      y -= cutUp * sstep(.05, .25, u) * (1 - sstep(.45, .7, u)) + cutLow * sstep(.55, .75, u) * (1 - sstep(.95, 1, u));
      return y;
    };
    const sEnd = w.sEnd = (() => { for (let s = 0; s < R.L; s += .5) { const a = R.at(s); if (bq(a.x, a.z) > 1) return s + 1; } return R.L; })();
    const Rb = R.base, a0 = R.at(sEnd), sbEnd = Rb.near(a0.x, a0.z).s;
    let sb0 = 0; for (let s = 0; s < Rb.L; s += .25) { const a = Rb.at(s); if (dvAt(a.x, a.z) < -5.8) { sb0 = s; break; } }
    const s0 = w.s0 = (() => { const a = Rb.at(sb0); return R.near(a.x, a.z).s; })();
    const ub = (x, z) => clamp((Rb.near(x, z).s - sb0) / (sbEnd - sb0), 0, 1); w.ub = ub;
    const UT = []; { let m = 0; for (let s = s0; s <= sEnd + .01; s += .5) { const a = R.at(s); m = Math.max(m, ub(a.x, a.z)); UT.push([s, m]); } }
    const sU = w.sU = u => { if (u <= UT[0][1]) return UT[0][0]; let lo = 0, hi = UT.length - 1; if (u >= UT[hi][1]) return UT[hi][0]; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (UT[m][1] < u) lo = m; else hi = m; } const k = (u - UT[lo][1]) / Math.max(1e-6, UT[hi][1] - UT[lo][1]); return lerp(UT[lo][0], UT[hi][0], k); };
    const uS = s => { const a = R.at(s); return ub(a.x, a.z); };
    w.Ld = wl0(ud) + 4.2; w.sd = sU(ud);
    const hw = u => .75 + 1.9 * u, dep = u => .45 + .5 * u, bank = u => lerp(.55, .35, u);
    const fpw = u => 15 * sstep(.3, .82, u) + 2 * sstep(.1, .3, u), wallK = u => lerp(1.4, .16, sstep(.04, .7, u));
    w.hw = hw;
    const SS = w.SS, DD = w.DD;
    L.update((x, z, o) => {
      const q = bq(x, z), up = clamp(-q / 118, 0, 1);
      let Rl = 1.3 + 3.2 * up + 1.4 * fbm(x * .05, z * .05) + 3.5 * sstep(.12, .45, up) * fbm(x * .09 + 3, z * .09);
      const sdS = z - (-42 + (x + 57) * .55), mtn = 1 - .62 * sstep(6, 34, sdS);
      Rl += (16 * Math.pow(up, 1.3) + 26 * Math.pow(up, 1.5) * (.3 + .7 * ridged(x * .03 + 1.3, z * .03 - .7))) * mtn + 8 * up * (fbm(x * .07, z * .07) - .35);
      if (q > -6) Rl = lerp(Rl, Math.min(Rl, .9 - q * .2), sstep(-6, 2, q));
      const n = R.near(x, z), u = ub(x, z), d = n.ad; SS[o.idx] = n.s; DD[o.idx] = d;
      const inR = !n.far && (!n.end || d < hw(u) + 1);
      const wl = w.wl(u), wlo = wl0(u) + fallH * (1 - sstep(uf - .0015, uf + .0015, u));
      const H = hw(u), F = fpw(u), K = wallK(u), B = bank(u);
      // 原始谷地（以舊水位）
      const valleyAt = (lv, fpx) => d < H ? lv - dep(u) * (1 - (d / H) ** 2) : lv + B * sstep(H, H + 1.3, d) + .02 * (d - H) + Math.pow(Math.max(0, d - H - fpx), 1.12) * K;
      let vs = valleyAt(sea < 0 ? wlo : wl, F);
      const gW = (1 - sstep(H + F + 5, H + F + 18, d)) * (1 - sstep(-3, 1.5, q)), Rg = lerp(Rl, Math.max(Rl, (sea < 0 ? wlo : wl) + B + .5 + .22 * Math.max(0, d - H - F)), gW);
      let h = inR ? lerp(smin(Rg, vs, 1.4), Rl, sstep(40, 59, d)) : Rl; if (inR && q > 1.5 && d > H + .2) h = Math.min(h, Rl);
      // 侵蝕基準面下降：新河道下切，舊氾濫平原成為河階
      if (sea < 0 && inR) { const tr = wl + B + Math.pow(Math.max(0, d - H - 1.2), 1.05) * 1.8; if (d < H) h = Math.min(h, wl - dep(u) * (1 - (d / H) ** 2)); else h = Math.min(h, tr); }
      if (sea > 0 && inR && d < H + F) h = Math.max(h, d < H ? wl - dep(u) * (1 - (d / H) ** 2) : Math.min(wl + B, h + 99));
      // 三角洲
      const mx = w.mouth ? w.mouth[0] : 58, mz = w.mouth ? w.mouth[1] : 22, dd = Math.hypot(x - mx, z - mz); const dR = 5 + Math.max(0, delta);
      if (delta > -4 && q > -6) h = Math.max(h, (.7 + Math.min(0, delta) * .1) - Math.pow(dd / dR, 2) * 1.4);
      // 分水嶺與山麓高原
      const dv = dvAt(x, z), tt = ttAt(x, z); let onPl = false;
      if (dv > -14) {
        const crest = PB(tt) + 2.6;
        if (dv > 0) {
          const hn = w.HR.near(x, z), dh = hn.ad, hwv = HRW(tt);
          const rim = dv < HR_OFF ? 2.6 * Math.pow(1 - clamp(dv / HR_OFF, 0, 1), 1.3) : .14 * (dv - HR_OFF);
          const base = PB(tt) - .3 + rim + .9 * (fbm(x * .07 + 2, z * .07) - .45);
          const chn = dh < 1.25 ? hwv - .55 * (1 - (dh / 1.25) ** 2) : hwv + .28 * sstep(1.25, 1.9, dh) + .2 * (dh - 1.25);
          h = smin(base, chn, .8); onPl = true; o.hr = dh;
          if (dh < 1.3) o.w = hwv;
        } else {
          h = Math.min(h, crest + (-dv) * .95 + 1.5 * (fbm(x * .1, z * .1) - .5) * sstep(0, -4, dv));
          // 河源谷頭：向分水嶺收斂的峽谷頭
          if (inR && d < H + 14) { const hd = Math.pow(sstep(-5.5, 0, dv), 1.3); h = lerp(h, Math.max(h, crest - .6), hd); }
        }
      }
      o.pl = onPl;
      o.h = h;
      // 水
      let wv = onPl ? o.w : -1e9;
      if (!onPl && inR && d < H + .1 && (q < 1.5 || u < .98) && dvAt(x, z) < -5.6) wv = wl;
      if (h < seaV) wv = Math.max(wv, seaV);
      if (P.dam && n.s < w.sd && d < 34 && h < w.Ld) wv = Math.max(wv, w.Ld);
      o.w = wv;
      // 顏色
      const ny = 1;
      let c = grassCol(x, z, 1 - up);
      const hiDry = sstep(.45, .85, up) * sstep(.45, .75, fbm(x * .07 + 9, z * .07));
      c = mixc(c, mixc(GC.dry, GC.alp, .4), hiDry * .7);
      if (up > .45) c = mixc(c, GC.forest, .35 * sstep(.45, .7, up));
      o.veg = (up > .3 ? .2 + .55 * sstep(.4, .75, fbm(x * .06 + 5, z * .06)) : .12 + .3 * sstep(.5, .75, fbm(x * .05 + 2, z * .05))) * vegK;
      o.kind = up > .55 ? .45 : up > .3 ? .6 : .9;
      o.mode = 0;
      if (q > -3.5 && h < 1.6) { c = mixc(GC.sand, C(0xe6d6ae), fbm(x * .3, z * .3)); o.veg = 0; }
      if (dd < dR + 1.5 && q > -12) { const t = sstep(dR + 1.5, dR - 2, dd); c = mixc(c, mixc(GC.sand, C(0xa7b56a), sstep(.4, .7, fbm(x * .4, z * .4)) * .6), t); o.veg *= 1 - t; }
      if (inR) {
        if (d < H + .25 && dvAt(x, z) < -5.7) { c = mixc(GC.bed, GC.grav, .4 + .4 * noise(x * .6, z * .6)); o.veg = 0; o.mode = -1; }
        else if (d < H + 1.3 + 1.2 * u && dvAt(x, z) < -5.7) { const inner = Math.sign(n.d) === Math.sign(n.k) && Math.abs(n.k) > .04; const sand = u < .3 ? .45 : inner ? 1 : .35; c = mixc(c, u < .3 ? GC.grav : GC.sand, sand * sstep(H + 1.3 + 1.2 * u, H, d)); o.veg = inner ? 0 : .5; o.kind = .9; o.mode = -1; }
        else if (d < H + 3) { o.veg = Math.max(o.veg, .75 * vegK); o.kind = .95; }
        // 農田：中下游平坦谷底
        if (u > .38 && d > H + 2.6 && d < H + F + 1 && h < wl + B + 1.4 && h > sea + .5) { o.field = sstep(H + 2.6, H + 4, d) * sstep(.38, .48, u); if (w.VIL && w.VIL.some(v => Math.hypot(x - v[0], z - v[1]) < v[2] * .9)) o.field = 0; }
        if (sea < 0 && d > H + .3 && h < wlo + B - .3 && h > wl + .1) { o.field = 0; o.veg = .4; }
      }
      if (o.pl) { c = mixc(grassCol(x, z, 1), GC.alp, .25); o.veg = .22 + .3 * sstep(.5, .75, fbm(x * .09 + 3, z * .09)); o.kind = .15; o.mode = -1; o.field = 0;
        if (o.hr < 1.35) { c = mixc(GC.bed, GC.grav, .5); o.veg = 0; o.mode = -1; } else if (o.hr < 2.3) { c = mixc(c, GC.grav, .45); o.veg = .1; } }
      else if (dv > -3.5 && dv <= 0) { o.mode = 0; }
      if (q < -3.5 && up < .3 && h < 4 && !o.field) o.field = sstep(.55, .62, fbm(x * .04 + 7, z * .04)) * (h > sea + .8 ? 1 : 0) * .9;
      if (q > -3.5 && h < 1.6) o.veg = 0;
      o.c = c;
    });
    // 水體
    const sp = (s) => { const u = uS(s); let v = lerp(.75, .12, sstep(0, .75, u)); if (Math.abs(u - uf) < .012) v = 1; if (P.dam && s < w.sd && w.wl(u) < w.Ld) v = 0; return v; };
    { const rw = s => { let y = w.wl(uS(s)); if (P.dam && s < w.sd) y = Math.max(y, w.Ld + .02); return y; }, clip = [BS.x0, BS.x1, BS.z0, BS.z1];
      const sF0 = sU(uf), top = w.wl(uf - .01), bot = w.wl(uf + .01), fi = fallInfo(L, R, sF0 - 5, sF0 + 5, top, bot, dep(uf)); w.fall = fi;
      const g1 = ribbonGeo(R, { wl: rw, hw: s => hw(uS(s)), sp, margin: .3, s0, s1: fi.lip + .05, step: .3, clip });
      const g2 = ribbonGeo(R, { wl: s => Math.min(rw(s), bot), hw: s => hw(uS(s)) + (s < fi.foot + 3 ? .5 : 0), sp: s => s < fi.foot + 3.5 ? .95 : sp(s), margin: .3, s0: fi.foot - .25, s1: sEnd, step: .35, clip });
      swapGeo(w.river, mergeGeometries([g1, g2]));
      swapGeo(w.fallM, curtainGeo(L, R, fi.lip - .6, fi.foot + 1.5, top, bot, hw(uf) + .2, dep(uf)));
      swapGeo(w.hrM, ribbonGeo(w.HR, { wl: (s, a) => HRW(ttAt(a.x, a.z)), hw: () => 1.05, sp: () => .3, margin: .22, step: .4, clip }));
      if (!w.divM.geometry.attributes.position) { const P = [], I = []; for (let s0 = 0; s0 < w.DIV.L - 2; s0 += 2.4) { let row = 0; for (let s = s0; s <= s0 + 1.3; s += .26) { const a = w.DIV.at(s); if (!L.inside(a.x, a.z, .4)) { row = 0; continue; } const y = Math.max(L.hAt(a.x, a.z), L.hAt(a.x + a.nx * .5, a.z + a.nz * .5), L.hAt(a.x - a.nx * .5, a.z - a.nz * .5)) + .3; const k = P.length / 3; P.push(a.x + a.nx * .2, y, a.z + a.nz * .2, a.x - a.nx * .2, y, a.z - a.nz * .2); if (row) I.push(k - 2, k, k - 1, k - 1, k, k + 1); row++; } }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); swapGeo(w.divM, g); }
    }
    swapGeo(w.sea, maskWaterGeo(L, seaV, (x, z) => bq(x, z) > -14 || sea > 0));
    w.res.visible = P.dam;
    if (P.dam) swapGeo(w.res, maskWaterGeo(L, w.Ld, (x, z) => { const s = L._nn(SS, x, z), d = L._nn(DD, x, z); return s < w.sd - .5 && d < 34; }));
    // 水壩幾何
    { const a = R.at(w.sd), hwid = 9, top = w.Ld + 1; w.damM.visible = P.dam; w.damM.position.set(a.x, (top + w.wl(ud) - 2) / 2, a.z); w.damM.scale.set(hwid * 2, top - w.wl(ud) + 2, 1.4); w.damM.rotation.y = -Math.atan2(a.nz, a.nx); }
    w.fm.uniforms.uTurb.value = P.explore ? clamp(e.Sed * .75 + (1 - e.Veg) * .45 - (P.dam ? .15 : 0) - .15, 0, .85) : .1;
    w.veg.refresh(); w.houses.refresh();
    // 侵蝕標示
    const ov = w.ovM, sF = sU(uf);
    const side = (want) => (s, a) => { const u = uS(s); if (Math.abs(a.k) < .045) return null; const outer = -Math.sign(a.k); return (want === 'out' ? outer : -outer) * (hw(u) + .25); };
    swapGeo(ov.head, drapeGeo(L, R, sF - 9, sF + .5, () => 0, .9));
    swapGeo(ov.down, drapeGeo(L, R, s0 + 1, sU(.42), () => 0, .75));
    swapGeo(ov.lat, drapeGeo(L, R, sU(.35), sEnd - 3, side('out'), .55));
    swapGeo(ov.dep, drapeGeo(L, R, sU(.45), sEnd - 3, side('in'), .55));
    swapGeo(ov.base, new THREE.BufferGeometry()); swapGeo(ov.flow, new THREE.BufferGeometry());
    if (w.cut && w.cut.def) w.cut.rebuild();
    { const af = R.at(sU(uf)), ad = R.at(sU(uf) + 28), am = R.at(sU(uf) + 1), yf = w.wl(uf);
      w.cams.三個方向 = [[ad.x + ad.nx * 7, yf + 17, ad.z + ad.nz * 7], [am.x, yf - 1, am.z]];
      w.cams.瀑布 = [[af.x + af.tx * 9 + af.nx * 5, yf + 2, af.z + af.tz * 9 + af.nz * 5], [af.x, yf - 2, af.z]]; }
    w.dirP = null; w.cams.沿河飛行 = flyCam(w);
    w.wlMouth = w.wl(1); { const a = R.at(sEnd - 2); const nm = [a.x, a.z]; if (!w.mouth || Math.hypot(nm[0] - w.mouth[0], nm[1] - w.mouth[1]) > .5) { w.mouth = nm; w.apply(); return; } }
  },
  mkLabels() {
    const w = this, R = w.R, L = w.land;
    const at = (u, dy = 3, off = 0) => () => { const a = w.R.at(w.sU(u)); const x = a.x + a.nx * off, z = a.z + a.nz * off; return V(x, Math.max(L.hAt(x, z), w.wl(u)) + dy, z); };
    addLabel('basin', at(.12, 3), '上游', '地勢高、坡陡流急，以下蝕為主，形成 V 形谷、急流與瀑布。', ['ex1']);
    addLabel('basin', at(.48, 3), '中游', '坡度變緩、谷地展寬，下蝕減弱、側蝕增強，開始發育曲流。', ['ex1']);
    addLabel('basin', at(.78, 3), '下游', '地勢低平、流速緩，以側蝕與堆積為主：曲流、氾濫平原、三角洲。', ['ex1']);
    addLabel('basin', () => { const a = w.HR.at(w.HR.L * .42); return V(a.x, HRW(ttAt(a.x, a.z)) + 3.2, a.z); }, '高位河（山麓高原）', '分水嶺另一側、位置較高的河流，流在平緩的山麓高原上。主河的谷頭不斷向源侵蝕，若切穿分水嶺，就可能把它「搶」過來（河川襲奪）。', ['ov1']);
    addLabel('basin', () => { const t = -13, x = DV.x - DV.nz * t, z = DV.z + DV.nx * t; return V(x, PB(t) + 4.6, z); }, '分水嶺', '分隔相鄰兩條河流集水區的山脊或高地（白色虛線）。雨水落在兩側，分別流入不同的河流。', ['ov1']);
    addLabel('basin', at(.07, 3.4), '上游・峽谷與瀑布', '地勢高、坡陡流急，以下蝕、向源侵蝕為主：深切的 V 形峽谷、急流與瀑布。', ['ov1']);
    addLabel('basin', at(.4, 3), '中游・河谷展寬', '坡度變緩、流量增加，下蝕減弱、側蝕增強，谷底逐漸展寬，河道開始彎曲。', ['ov1']);
    addLabel('basin', at(.74, 2.6), '下游・河曲平原', '地勢低平、流速緩，以側蝕與堆積為主，曲流蜿蜒，兩岸是寬廣的氾濫平原。', ['ov1']);
    addLabel('basin', () => V(w.mouth[0], 1.8, w.mouth[1]), '河口', '河流注入海洋之處，流速驟減，泥沙堆積成三角洲。', ['ov1']);
    addLabel('basin', () => V(70, 1, 46), '海洋', '入海河流的終極侵蝕基準面：海平面。', ['ov1']);
    addLabel('basin', at(.12, 2), '瀑布', '河床遇抗蝕力強的硬岩，形成陡坎與瀑布，是一個局部侵蝕基準面。', ['bl1']);
    addLabel('basin', () => V(w.mouth[0], 1.8, w.mouth[1]), '三角洲', '河流入海，流速驟減，泥沙在河口堆積成扇形的低平陸地。', ['ex1']);
    addLabel('basin', () => V(74, (w.P.sea < 0 ? w.P.sea * .35 : w.P.sea) + 1, 49), '海平面', '入海河流的終極侵蝕基準面：河流下蝕不能低於海平面。', ['bl1', 'bl2', 'bl3']);
    addLabel('basin', () => { if (!w.P.dam) return V(0, -99, 0); const a = w.R.at(w.sd); return V(a.x, w.Ld + 2.5, a.z); }, '水庫大壩', '人為的局部侵蝕基準面：壩上游水位抬高、泥沙淤積；壩下游缺沙，河床受清水沖刷下切。', ['bl1', 'ex1']);
    addLabel('basin', () => { const u = clamp(1 - w.P.tau * .78, .05, 1), a = w.R.at(w.sU(u)); return V(a.x, w.wl(u) + 2.5, a.z); }, '遷急點', '基準面下降後，下切由河口向上游推進，河床坡度急變的位置稱為遷急點。', ['bl2']);
    addLabel('basin', at(.86, 1.2, 4.5), '河階', '基準面下降，河流重新下切，原本的氾濫平原被抬高留在兩側，成為階梯狀的河階。', ['bl2']);
    addLabel('basin', at(.9, 1.4), '河道淤積', '基準面上升，河流坡度變緩、流速減慢，泥沙在河道與谷底堆積。', ['bl3']);
  },
  update(dt, t) { ovUpdate(this); },
});

/* ================= 世界二：上游 V 形谷（下蝕） ================= */
const VV = { x0: -36, x1: 36, z0: -48, z1: 48 };
const vvX = z => 2.6 * Math.sin(z * .07) + 1.2 * Math.sin(z * .17 + 1);
defWorld('vvalley', {
  ground(x, z) { return this.land ? this.land.hAt(x, z) : 0; },
  cams: { 俯瞰谷地: [[22, 52, 64], [0, 8, 4]], 順流而下: [[3, 34, -66], [0, 10, 6]], 剖面: [[8, 30, 84], [0, 8, 8]], 近看河床: [[10, 15, 22], [1, 6.5, 6]] },
  P: { cut: 1, mode: 0 },
  build(w) {
    stdScene(w, { ext: 70, sun: [50, 80, 40] });
    const sc = w.scene;
    w.tm = terrainMat({ rock: 0xab8f66, rock2: 0x6f5a42, sa: .42, sb: .66, texS: .2, bump: 1.6, strata: .5, strataF: .9 });
    w.land = new Land({ ...VV, nx: 216, nz: 288, base: -6, mat: w.tm, smat: sectionMat({ soil: .7, grav: .4, rockA: 0x8d7a62, rockB: 0x5d4f42 }) }); sc.add(w.land.group);
    w.DD = new Float32Array(w.land.n);
    const pts = []; for (let z = -60; z <= 60; z += 1) pts.push([vvX(z), z]); w.R = new River(pts, { step: .3, maxD: 40 });
    w.fm = flowMat({ deep: 0x2a6f86, shal: 0x6db5c8, turb: .12, speed: 1.3 });
    w.river = new THREE.Mesh(new THREE.BufferGeometry(), w.fm); w.river.userData.water = true; w.river.renderOrder = 2; sc.add(w.river);
    w.veg = standardVeg(w.land, sc, { conifer: 5200, broad: 900, shrub: 4200, grass: 16000, fern: 2500, rocks: 1400, cs: [1, 1.8], gs: [.4, .8] });
    w.boulders = new VegLayer(w.land, { geo: ROCK_GEOS[1], mat: rockMat, count: 420, seed: 5, scale: [.3, 1.1], yo: -.15, tint: r => { const v = .75 + r() * .4; return [v, v * .96, v * .9]; }, test: (x, z, y, c) => w.land._nn(w.DD, x, z) < 1.6 ? 1 : 0 });
    sc.add(w.boulders.im);
    // 跳躍的礫石（磨蝕）
    const N = 70, cols = [0xc2452f, 0xe8e2d6, 0x6b6560, 0xd06a2a, 0x9a8f80];
    w.peb = new THREE.InstancedMesh(ROCK_GEOS[2], rockMat, N); w.peb.castShadow = true; w.pebD = [];
    for (let i = 0; i < N; i++) { const r = mulberry32(i * 7 + 3); w.pebD.push({ z: -48 + r() * 96, o: (r() - .5) * 1.2, ph: r() * TAU, sp: 2 + r() * 2.5, sz: .22 + r() * .3 }); _c.set(cols[i % cols.length]); w.peb.setColorAt(i, _c); }
    sc.add(w.peb);
    w.foam = pointCloud(260, .25, [1, 1, 1]); w.foamD = Array.from({ length: 260 }, (_, i) => ({ z: -48 + Math.random() * 96, o: (Math.random() - .5) * 1.4, sp: 5 + Math.random() * 4 })); sc.add(w.foam);
    w.sol = pointCloud(160, .22, [.55, .45, .95]); w.solD = Array.from({ length: 160 }, () => ({ z: -40 + Math.random() * 80, o: (Math.random() - .5) * 1.2, t: Math.random() })); sc.add(w.sol);
    w.fall = pointCloud(120, .3, [.55, .45, .35]); w.fallD = Array.from({ length: 120 }, () => ({ z: -40 + Math.random() * 80, side: Math.random() < .5 ? -1 : 1, d0: 6 + Math.random() * 12, t: Math.random() })); sc.add(w.fall);
    // 箭頭
    w.arrows = new THREE.Group(); sc.add(w.arrows);
    w.downA = [-28, -12, 4, 20].map(z => { const m = arrowMesh(OVC.down, 3, .2); w.arrows.add(m); return { m, z }; });
    w.slopeA = [[-20, -1], [-4, 1], [12, -1], [26, 1]].map(([z, s]) => { const m = arrowMesh(0x8a5a2b, 3, .16); w.arrows.add(m); return { m, z, s }; });
    w.cut = new Cutter(w.land, sc); w.cut.set(0, 8, 0, 1);
    w.apply();
    const L = w.land;
    const lab = (k, fn, t, d) => addLabel('vvalley', fn, t, d, k);
    lab(['dc1'], () => V(vvX(-6), w.wl(-6) + 2.6, -6), '河床（基岩）', '水流挾帶礫石不斷沖刷、磨蝕河床，使河床向下加深。');
    lab(['dc1', 'dc2'], () => V(vvX(14) + 9, L.hAt(vvX(14) + 9, 14) + 2, 14), '谷坡', '河床加深後，兩側谷坡變陡，岩屑崩落、滑落到河道，再被河水搬走。');
    lab(['dc2', 'dc3'], () => V(vvX(8), w.wl(8) + 1.8, 8), '下蝕：向下', '上游坡陡流急，能量集中向下，河床持續加深。');
    lab(['dc3'], () => V(vvX(8) - 14, L.hAt(vvX(8) - 14, 8) + 2, 8), 'V 形谷', '下蝕快、谷坡又不斷崩落後退，橫剖面呈 V 字形，例如立霧溪的太魯閣峽谷。');
    lab(['dc1'], () => V(vvX(-28) - 1, w.wl(-28) + 2.2, -28), '急流', '坡度大、流速快，水流能量大，以下蝕和搬運為主。');
  },
  wl(z) { return lerp(19.5, 9.5, this.P.cut) - z * .07; },
  apply() {
    const w = this, P = w.P, L = w.land, R = w.R, DD = w.DD, cut = P.cut;
    const K = lerp(.55, 1.3, cut), hw = .95, dep = .7;
    L.update((x, z, o) => {
      const n = R.near(x, z), d = n.ad; DD[o.idx] = d;
      const Rl = 28.5 - z * .05 + 6 * fbm(x * .05, z * .05) + 7 * ridged(x * .035 + 3, z * .035) * sstep(12, 30, Math.abs(x));
      const wl = w.wl(z);
      const gul = -2 * Math.pow(Math.max(0, 1 - Math.abs(Math.sin((z + .35 * n.d) * .16 + 2.2 * fbm(x * .05, z * .05))) * 2.6), 2) * sstep(2.5, 7, d) * (1 - sstep(14, 26, d)) * cut;
      const vs = d < hw ? wl - dep * (1 - (d / hw) ** 2) : wl + .25 * sstep(hw, hw + .4, d) + K * Math.pow(d - hw, 1.08) + gul;
      const h = d < hw + .8 ? Math.min(smin(Rl, vs, 2), vs) : smin(Rl, vs, 2);
      o.h = h; o.w = d < hw + .1 ? wl : -1e9;
      const top = sstep(-4, -1, h - Rl);
      let c = mixc(mixc(GC.dry, GC.dry2, fbm(x * .2, z * .2)), grassCol(x, z, .6), top * .85 + .15 * sstep(.5, .7, fbm(x * .12, z * .12)));
      const patch = sstep(.42, .62, fbm(x * .11 + 7, z * .11)); c = mixc(c, grassCol(x, z, .5), patch * .65 * (1 - top)); o.veg = top > .5 ? .55 + .35 * fbm(x * .07 + 3, z * .07) : .1 + .5 * patch; o.kind = .12;
      if (d < hw + .6) { c = mixc(GC.bed, GC.grav, .35 + .5 * noise(x * .8, z * .8)); o.veg = 0; }
      else if (d < hw + 1.4) { c = mixc(c, GC.grav, .7); o.veg = 0; }
      o.c = c;
    });
    swapGeo(w.river, ribbonGeo(R, { wl: s => w.wl(R.at(s).z), hw: () => hw, sp: () => .55 + .35 * cut, margin: .3, clip: [VV.x0, VV.x1, VV.z0, VV.z1] }));
    w.veg.refresh(); w.boulders.refresh();
    if (w.cut.def) w.cut.rebuild();
    for (const a of w.downA) { const y = w.wl(a.z); pointArrow(a.m, V(vvX(a.z), y + 3.6, a.z), V(vvX(a.z), y - .3, a.z)); }
    for (const a of w.slopeA) { const x0 = vvX(a.z) + a.s * 9, x1 = vvX(a.z) + a.s * 3.5; pointArrow(a.m, V(x0, L.hAt(x0, a.z) + 1, a.z), V(x1, L.hAt(x1, a.z) + 1, a.z)); }
  },
  update(dt, t) {
    const w = this, L = w.land, m = w.P.mode, st = cur().k;
    // 礫石跳躍
    const showP = m === 0 || m === 2; w.peb.visible = showP;
    if (showP) w.pebD.forEach((p, i) => { p.z += p.sp * dt * .6; if (p.z > 48) p.z = -48; p.ph += dt * p.sp * 1.6; const y = w.wl(p.z) - .5 + Math.abs(Math.sin(p.ph)) * (m === 2 ? 1.3 : .8); const sz = p.sz * (m === 2 ? 1.5 : 1); _e.set(p.ph, p.ph * .7, 0); _q.setFromEuler(_e); _s.set(sz, sz, sz); _p.set(vvX(p.z) + p.o, y, p.z); _m.compose(_p, _q, _s); w.peb.setMatrixAt(i, _m); });
    w.peb.instanceMatrix.needsUpdate = true;
    // 水力沖刷：白浪
    const fv = m === 0 || m === 1; w.foam.visible = fv;
    if (fv) { const P = w.foam.geometry.attributes.position.array; w.foamD.forEach((p, i) => { p.z += p.sp * dt * (m === 1 ? 1.6 : 1); if (p.z > 48) p.z = -48; P[i * 3] = vvX(p.z) + p.o; P[i * 3 + 1] = w.wl(p.z) + .12; P[i * 3 + 2] = p.z; }); w.foam.geometry.attributes.position.needsUpdate = true; w.foam.material.uniforms.uScale.value = m === 1 ? 900 : 500; }
    // 溶蝕：紫色溶質
    const sv = m === 0 || m === 3; w.sol.visible = sv;
    if (sv) { const P = w.sol.geometry.attributes.position.array; w.solD.forEach((p, i) => { p.t += dt * .35; if (p.t > 1) { p.t = 0; p.z = -40 + Math.random() * 80; } const z = p.z + p.t * 6; P[i * 3] = vvX(z) + p.o; P[i * 3 + 1] = w.wl(z) - .65 + p.t * .7; P[i * 3 + 2] = z; }); w.sol.geometry.attributes.position.needsUpdate = true; }
    // 谷坡崩落
    const fl = st === 'dc2'; w.fall.visible = fl;
    if (fl) { const P = w.fall.geometry.attributes.position.array; w.fallD.forEach((p, i) => { p.t += dt * .4; if (p.t > 1) { p.t = 0; p.z = -40 + Math.random() * 80; p.d0 = 6 + Math.random() * 12; } const dd = lerp(p.d0, 1.2, p.t * p.t), x = vvX(p.z) + p.side * dd; P[i * 3] = x; P[i * 3 + 1] = L.hAt(x, p.z) + .25; P[i * 3 + 2] = p.z; }); w.fall.geometry.attributes.position.needsUpdate = true; }
    w.downA.forEach(a => a.m.visible = UI.ero || st === 'dc2' || st === 'dc3' || m === 0);
    w.slopeA.forEach(a => a.m.visible = st === 'dc2');
  },
});

/* ================= 世界三：瀑布後退（向源侵蝕） ================= */
const FS = { x0: -30, x1: 30, z0: -50, z1: 50 };
const fsX = z => 1.6 * Math.sin(z * .08) + .8 * Math.sin(z * .19);
defWorld('falls', {
  ground(x, z) { return this.land ? this.land.hAt(x, z) : 0; },
  cams: { 斜視: [[30, 40, 52], [0, 10, 0]], 瀑布正面: [[3, 18, 30], [0, 13, 0]], 上游看: [[-2, 34, -56], [0, 12, 10]], 俯視: [[0, 90, 6], [0, 0, 0]] },
  P: { t: .3 },
  build(w) {
    stdScene(w, { ext: 70, sun: [40, 80, 60] });
    const sc = w.scene;
    w.tm = terrainMat({ rock: 0xffffff, rock2: 0xd8d2c8, tint: 1, sa: .5, sb: .7, texS: .2, bump: 1.4, strata: .6, strataF: 1.4 });
    w.land = new Land({ ...FS, nx: 180, nz: 300, base: -4, mat: w.tm, smat: sectionMat({ soil: .6, grav: .3, rockA: 0x9a7a62, rockB: 0x6d5444 }) }); sc.add(w.land.group);
    const pts = []; for (let z = -60; z <= 60; z += 1) pts.push([fsX(z), z]); w.R = new River(pts, { step: .25, maxD: 30 });
    w.fm = flowMat({ deep: 0x2b7390, shal: 0x76bfd2, speed: 1.2 });
    w.river = new THREE.Mesh(new THREE.BufferGeometry(), w.fm); w.river.userData.water = true; w.river.renderOrder = 2; sc.add(w.river);
    w.veg = standardVeg(w.land, sc, { conifer: 1800, broad: 3600, shrub: 4200, grass: 18000, fern: 3500, rocks: 600 });
    w.fallM = new THREE.Mesh(new THREE.BufferGeometry(), curtainMat()); w.fallM.renderOrder = 4; sc.add(w.fallM);
    w.mist = pointCloud(220, .55, [1, 1, 1]); w.mistD = Array.from({ length: 220 }, () => ({ t: Math.random(), a: Math.random() * TAU, r: Math.random() })); sc.add(w.mist);
    w.mark = new THREE.Mesh(new THREE.BoxGeometry(1, .12, .25), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .85 })); sc.add(w.mark);
    w.head = arrowMesh(OVC.head, 3, .22); sc.add(w.head);
    w.headR = new THREE.Mesh(new THREE.BufferGeometry(), ovMat(OVC.head)); sc.add(w.headR);
    w.cut = new Cutter(w.land, sc);
    w.apply();
    const L = w.land;
    const lab = (k, fn, t, d) => addLabel('falls', fn, t, d, k);
    lab(['hd1', 'hd2'], () => V(fsX(w.zk), w.top(w.zk) + 2.5, w.zk), '瀑布（遷急點）', '河床坡度突然變陡之處。水流在此沖刷最強，陡坎不斷向上游後退。');
    lab(['hd1'], () => V(fsX(w.zk - 12), w.top(w.zk - 12) + 2, w.zk - 12), '陡坎不斷向上游後退', '瀑布下方的軟岩被掏空，上方硬岩失去支撐而崩落，瀑布位置就一步步往上游移動。');
    lab(['hd2'], () => V(fsX(w.zk) + 6, w.top(w.zk) - .6, w.zk + 1), '硬岩層', '抗蝕力強，構成瀑布頂部的岩坎。');
    lab(['hd2'], () => V(fsX(w.zk) + 5.2, w.top(w.zk) - 6, w.zk + 2), '軟岩層', '抗蝕力弱，被水流和水花掏蝕成凹槽，使上方硬岩懸空崩落。');
    lab(['hd1', 'hd2'], () => V(fsX(w.zk + 3.5), w.low(w.zk + 3.5) + 1.5, w.zk + 3.5), '深潭', '瀑布落水不斷沖擊形成的深水潭（瀑潭）。');
    lab(['hd2'], () => V(fsX(36), w.low(36) + 4, 36), '峽谷', '瀑布後退留下的狹長峽谷，長度約等於瀑布後退的距離。');
    lab(['hd2'], () => V(fsX(24), w.low(24) + 2.4, 24), '原瀑布位置', '模擬開始時瀑布所在的位置。');
  },
  top(z) { return 21.5 - z * .04; },
  low(z) { return 8.5 - z * .05; },
  apply() {
    const w = this, P = w.P, L = w.land, R = w.R;
    const zk = lerp(24, -24, P.t); w.zk = zk;
    const hw = 1.3, dep = .5;
    L.update((x, z, o) => {
      const n = R.near(x, z), d = n.ad;
      const Rt = w.top(z) + 1.4 + 1.6 * fbm(x * .06, z * .06) + .14 * Math.max(0, d - 6);
      const wu = w.top(z) - .3;
      const up = d < hw ? wu - dep * (1 - (d / hw) ** 2) : wu + .3 * sstep(hw, hw + .5, d) + .1 * (d - hw) + .5 * fbm(x * .1, z * .1);
      let h = smin(Rt, up, 1);
      const gw = 3.2 + .07 * Math.max(0, z - zk) + .6 * fbm(x * .2, z * .1);
      const gd = z >= zk ? d : Math.hypot(d, (zk - z) * 1.15);
      const fl = w.low(z) + (d < hw + .6 ? -dep * (1 - (d / (hw + .6)) ** 2) : .25 + .12 * (d - hw));
      const pool = Math.hypot(d, z - zk - 2.4); const flp = pool < 3.4 ? fl - 1.6 * (1 - (pool / 3.4) ** 2) : fl;
      const g = flp + Math.pow(Math.max(0, gd - gw), 1.1) * lerp(3.2, 7, sstep(zk + 1.5, zk - 1, z));
      h = Math.min(h, g);
      o.h = h;
      const inG = gd < gw + .2;
      o.w = (z < zk && d < hw + .1) ? wu : (inG && (d < hw + .7 || pool < 3.4)) ? w.low(z) : -1e9;
      // 岩層顏色
      const tp = w.top(z);
      let c = grassCol(x, z, .9); o.veg = .5 + .4 * fbm(x * .07, z * .07); o.kind = .7;
      const wall = h < tp - .8;
      if (wall || inG) { const y = h; c = y > tp - 2.6 ? C(0xd9cfb6) : (y > tp - 3.1 ? C(0x5a4a40) : mixc(C(0x8f5d46), C(0x6f4a3c), .5 + .5 * Math.sin(y * 3.2))); o.mode = inG && gd > gw - .2 ? 1 : 0; o.veg = inG ? .12 : .3; }
      if (inG && gd < gw - .3) { c = mixc(GC.grav, GC.bed, .4); o.mode = 0; o.veg = d > hw + 1.4 ? .35 : 0; if (d > hw + 1.4) c = mixc(grassCol(x, z), GC.grav, .4); }
      if (z < zk && d < hw + .7) { c = mixc(GC.bed, GC.grav, .5); o.veg = 0; }
      o.c = c;
    });
    const sp = s => { const z = R.at(s).z; return Math.abs(z - zk) < 1 ? 1 : z > zk && z < zk + 6 ? .8 : z < zk ? .35 : .45; };
    { const sk = R.near(fsX(zk), zk).s, top = w.top(zk) - .3, bot = w.low(zk), clip = [FS.x0, FS.x1, FS.z0, FS.z1];
      const fi = fallInfo(L, R, sk - 12, sk + 6, top, bot, dep); w.fall = fi;
      const g1 = ribbonGeo(R, { wl: s => w.top(R.at(s).z) - .3, hw: () => hw, sp, margin: .3, step: .2, s0: 0, s1: fi.lip + .04, clip });
      const g2 = ribbonGeo(R, { wl: s => w.low(R.at(s).z), hw: s => { const z = R.at(s).z; return z < zk + 5.5 ? 2.6 : hw; }, sp, margin: .3, step: .2, s0: fi.foot - .3, s1: R.L, clip });
      swapGeo(w.river, mergeGeometries([g1, g2]));
      swapGeo(w.fallM, curtainGeo(L, R, fi.lip - .6, fi.foot + 1.5, top, bot, hw + .25, dep, { nW: 14, nH: 26 })); }
    w.veg.refresh();
    w.cams.瀑布正面 = [[fsX(zk) + 9, w.low(zk) + 9, zk + 26], [fsX(zk), w.low(zk) + 6, zk]]; w.cams.斜視 = [[fsX(zk) + 30, w.top(zk) + 22, zk + 40], [fsX(zk), w.low(zk) + 4, zk + 6]];
    w.mark.position.set(fsX(24), w.low(24) + .5, 24); w.mark.scale.set(9, 1, 1);
    w.mark.visible = P.t > .05;
    pointArrow(w.head, V(fsX(zk - 2), w.top(zk) + .3, zk - 2), V(fsX(zk - 9), w.top(zk) + .3, zk - 9));
    swapGeo(w.headR, drapeGeo(L, R, R.L / 2 + zk - 18, R.L / 2 + zk - 1, () => 0, .7, .3, .35));
    if (w.cut.def) w.cut.rebuild();
  },
  update(dt) {
    const w = this, P = w.mist.geometry.attributes.position.array, zk = w.zk;
    w.mistD.forEach((m, i) => { m.t += dt * .5; if (m.t > 1) { m.t = 0; m.a = Math.random() * TAU; m.r = Math.random(); } const r = .5 + m.r * 3 * m.t; P[i * 3] = fsX(zk) + Math.cos(m.a) * r; P[i * 3 + 1] = w.low(zk) + .3 + m.t * 3.2; P[i * 3 + 2] = zk + 2.2 + Math.sin(m.a) * r * .7; });
    w.mist.geometry.attributes.position.needsUpdate = true; w.mist.material.uniforms.uScale.value = 700;
    w.head.visible = w.headR.visible = UI.ero || ['hd1', 'hd2'].includes(cur().k);
  },
});

/* ================= 世界四：河川襲奪 ================= */
const CP = { x0: -45, x1: 45, z0: -38, z1: 38 };
const cpAz = x => -17 + 3 * Math.sin(x * .08 + .5);
const cpBx = z => 5 + 2.2 * Math.sin(z * .11 + .3);
const CPX = 5;
defWorld('capture', {
  ground(x, z) { return this.land ? this.land.hAt(x, z) : 0; },
  cams: { 斜視: [[26, 56, 62], [2, 6, -4]], 俯視: [[2, 100, 10], [2, 0, 0]], 襲奪灣: [[22, 30, 6], [5, 9, -15]] },
  P: { t: 0 },
  build(w) {
    stdScene(w, { ext: 80 });
    const sc = w.scene;
    w.tm = terrainMat({ rock: 0xa58c63, rock2: 0x75644a, sa: .45, sb: .7, texS: .18, bump: 1.4 });
    w.land = new Land({ ...CP, nx: 270, nz: 228, base: -5, mat: w.tm, smat: sectionMat({ soil: .9, grav: .6 }) }); sc.add(w.land.group);
    const pa = []; for (let x = -55; x <= 55; x += 1) pa.push([x, cpAz(x)]); w.RA = new River(pa, { step: .35, maxD: 30 });
    w.fmA = flowMat({ deep: 0x2a6f8a, shal: 0x6db6ca }); w.fmB = flowMat({ deep: 0x2a6f8a, shal: 0x6db6ca }); w.fmC = flowMat({ deep: 0x2a6f8a, shal: 0x6db6ca });
    w.wA = new THREE.Mesh(new THREE.BufferGeometry(), w.fmA); w.wB = new THREE.Mesh(new THREE.BufferGeometry(), w.fmB); w.wC = new THREE.Mesh(new THREE.BufferGeometry(), w.fmC);
    [w.wA, w.wB, w.wC].forEach(m => { m.userData.water = true; m.renderOrder = 2; sc.add(m); });
    w.veg = standardVeg(w.land, sc, { conifer: 2200, broad: 2600, shrub: 3600, grass: 12000, fern: 2400, rocks: 500 });
    w.head = arrowMesh(OVC.head, 3, .22); sc.add(w.head);
    w.cut = new Cutter(w.land, sc);
    w.apply();
    const L = w.land, lab = (k, fn, t, d) => addLabel('capture', fn, t, d, k);
    lab(['hd3', 'hd4'], () => V(-28, w.wlA(-28) + 3, cpAz(-28)), '被襲奪河', '位置較高、侵蝕力較弱的河流，上游河段被鄰河奪走。');
    lab(['hd3', 'hd4'], () => V(cpBx(24), w.wlB(24) + 3, 24), '襲奪河', '位置較低、坡度較陡的河流，向源侵蝕旺盛，谷頭不斷向分水嶺推進。');
    lab(['hd3'], () => V(cpBx(w.zh) , L.hAt(cpBx(w.zh), w.zh) + 2.5, w.zh), () => (w.P.t < .62 ? '谷頭向源侵蝕' : '襲奪點'), '襲奪河的谷頭不斷向上游延伸，切穿分水嶺後，便把鄰河的上游搶過來。');
    lab(['hd4'], () => V(CPX, w.wlA(CPX) + 2.4, cpAz(CPX) + .5), '襲奪灣', '被搶河流在襲奪處急轉彎，形成近乎直角的河流轉彎。');
    lab(['hd4'], () => V(CPX + 4.5, L.hAt(CPX + 4.5, cpAz(CPX + 4.5)) + 2.2, cpAz(CPX + 4.5)), '風口', '襲奪點下游一段無水的乾谷，成為谷地中的低平鞍部。台灣的思源埡口即為一例。');
    lab(['hd4'], () => V(30, w.wlA(30) + 2.2, cpAz(30)), '斷頭河', '被奪去上游、水量變少的下游河段，河谷顯得「谷大水小」。');
  },
  wlA(x) { return 12.5 - x * .03; },
  wlB(z) { return 9.6 - (z + 17) * .12; },
  apply() {
    const w = this, P = w.P, L = w.land;
    const zh = lerp(15, -16.6, sstep(0, .62, P.t)); w.zh = zh; const cap = P.t >= .62; w.capd = cap;
    const pb = []; for (let z = zh; z <= 48; z += 1) pb.push([cpBx(z), z]); if (pb.length < 2) pb.push([cpBx(48), 48]);
    w.RB = new River(pb, { step: .35, maxD: 30 });
    L.update((x, z, o) => {
      const a = w.RA.near(x, z), dA = a.ad, ax = a.s - 55;
      const b = w.RB.near(x, z); let dB = b.ad; if (z < zh) dB = Math.hypot(dB, (zh - z) * 1.3);
      const Rt = 16.5 + 2.6 * fbm(x * .05, z * .05) + 4 * ridged(x * .04, z * .04) * sstep(.2, .8, Math.abs(z + 17) / 40);
      const hwA = cap && x > CPX ? .55 : 1.1, wA = w.wlA(x);
      const dry = cap && x > CPX - .5 && x < CPX + 7;
      const lvA = dry ? wA + 1.1 * sstep(CPX - .5, CPX + 2, x) * (1 - sstep(CPX + 5, CPX + 7, x)) : wA;
      let vA = dA < 1.1 ? lvA - .5 * (1 - (dA / 1.1) ** 2) * (dry ? .2 : 1) : lvA + .35 * sstep(1.1, 1.6, dA) + .09 * (dA - 1.1) + Math.pow(Math.max(0, dA - 3), 1.1) * .3;
      let h = smin(Rt, vA, 1.5);
      const wB = w.wlB(Math.max(z, zh)), hwB = 1.0, depth = sstep(zh, zh + 10, z);
      const vB = dB < hwB ? wB - .5 * (1 - (dB / hwB) ** 2) : wB + .3 * sstep(hwB, hwB + .4, dB) + Math.pow(dB - hwB, 1.06) * lerp(1.6, .9, sstep(zh, zh + 30, z));
      h = Math.min(h, smin(h, vB, .8));
      o.h = h;
      o.w = (dA < hwA + .05 && !dry && (!cap || x <= CPX + 1 || x >= CPX + 7)) ? wA : (dB < hwB + .05 && z >= zh) ? wB : -1e9;
      if (cap && x < CPX + .5 && dA < hwA + .05) o.w = wA;
      let c = grassCol(x, z, .9); o.veg = .45 + .45 * fbm(x * .06, z * .06); o.kind = .55;
      if (h < Rt - 3 && z > zh - 2) { c = mixc(c, GC.dry, .35); }
      if ((dA < hwA + .5 && !dry) || dB < hwB + .5) { c = mixc(GC.bed, GC.grav, .5); o.veg = 0; }
      if (dry && dA < 2) { c = mixc(grassCol(x, z), GC.dry, .35); o.veg = .1; }
      if (dA < 4 && dA > 1.5 && !dry) { o.field = 0; o.veg = .7; o.kind = .9; }
      o.c = c;
    });
    // 水體
    if (!cap) {
      swapGeo(w.wA, ribbonGeo(w.RA, { wl: s => w.wlA(s - 55), hw: () => 1.1, sp: () => .3, clip: [CP.x0, CP.x1, CP.z0, CP.z1] }));
      swapGeo(w.wC, new THREE.BufferGeometry());
    } else {
      const pts = []; for (let x = -55; x <= CPX - 1; x += 1) pts.push([x, cpAz(x)]); for (let z = cpAz(CPX) + 1.2; z <= 48; z += 1) pts.push([cpBx(z), z]);
      const RC = new River(pts, { step: .35, maxD: 20 }); const sJ = 55 + CPX - 1;
      swapGeo(w.wA, ribbonGeo(RC, { wl: s => s < sJ ? w.wlA(s - 55) : Math.max(w.wlB(RC.at(s).z), w.wlA(CPX) - (s - sJ) * .9), hw: s => s < sJ ? 1.1 : 1.0, sp: s => Math.abs(s - sJ - 2) < 3 ? .9 : .4, clip: [CP.x0, CP.x1, CP.z0, CP.z1] }));
      swapGeo(w.wC, ribbonGeo(w.RA, { wl: s => w.wlA(s - 55), hw: () => .55, sp: () => .2, s0: 55 + CPX + 7, clip: [CP.x0, CP.x1, CP.z0, CP.z1] }));
    }
    swapGeo(w.wB, cap ? new THREE.BufferGeometry() : ribbonGeo(w.RB, { wl: s => w.wlB(w.RB.at(s).z), hw: () => 1, sp: () => .5, s0: 1.5, clip: [CP.x0, CP.x1, CP.z0, CP.z1] }));
    w.veg.refresh();
    pointArrow(w.head, V(cpBx(zh + 4), w.wlB(zh + 4) + 2, zh + 4), V(cpBx(zh - 3), w.wlB(zh) + 2.5, zh - 3));
    w.head.visible = !cap;
  },
  update() { },
});

/* ================= 世界五：曲流（側蝕） ================= */
const MS = { x0: -46, x1: 46, z0: -32, z1: 32 };
function meanderPaths(t) {
  const th = lerp(.4, 2.05, sstep(0, .8, t)), lam = 34, waves = 4, ds = .25;
  let p = kinoshita(th, lam, waves, ds, .025, .02, f => lerp(.5, 1, Math.exp(-Math.pow((f - .4375) / .2, 2))));
  // 置中、轉正
  const m = p[(p.length / 2) | 0], e0 = p[0], e1 = p[p.length - 1], ang = Math.atan2(e1[1] - e0[1], e1[0] - e0[0]);
  const ca = Math.cos(-ang), sa = Math.sin(-ang);
  p = p.map(([x, z]) => { const dx = x - m[0], dz = z - m[1]; return [dx * ca - dz * sa, dx * sa + dz * ca]; });
  { let a = 1e9, b = -1e9; for (const q of p) { a = Math.min(a, q[1]); b = Math.max(b, q[1]); } const zc = (a + b) / 2; p = p.map(([x, z]) => [x, z - zc]); }
  const a = p[0], b = p[p.length - 1]; const pre = [], post = [];
  for (let x = -70; x < a[0] - .5; x += 1) pre.push([x, a[1]]); for (let x = b[0] + 1; x < 70; x += 1) post.push([x, b[1]]);
  let main = pre.concat(p, post), ox = null, neck = null;
  // 曲流頸：中央河灣兩翼最接近處
  const mid = pre.length + ((p.length / 2) | 0), span = Math.round(lam * .95 / ds), minSep = Math.round(lam * .35 / ds);
  let best = 1e9, bi = -1, bj = -1;
  for (let i = mid - span; i < mid; i += 2) for (let j = Math.max(i + minSep, mid); j < mid + span; j += 2) { if (i < 0 || j >= main.length) continue; const d = Math.hypot(main[i][0] - main[j][0], main[i][1] - main[j][1]); if (d < best) { best = d; bi = i; bj = j; } }
  neck = { i: bi, j: bj, d: best, p: [(main[bi][0] + main[bj][0]) / 2, (main[bi][1] + main[bj][1]) / 2] };
  if (t > .8 && bi > 0) {
    const trim = Math.round(2.6 / ds);
    ox = main.slice(bi + trim, bj - trim + 1);
    main = main.slice(0, bi + 1).concat(main.slice(bj));
  }
  // 頂點（中央河灣最彎處）
  return { main, ox, neck, th, mid, lam };
}
defWorld('meander', {
  ground(x, z) { return this.land ? this.land.hAt(x, z) : 0; },
  cams: { 斜視: [[16, 50, 58], [0, 2, 2]], 俯視: [[0, 88, 6], [0, 0, 0]], 河灣: [[0, 20, 30], [0, 3, 0]] },
  P: { t: .55, helix: false },
  build(w) {
    stdScene(w, { ext: 70 });
    const sc = w.scene;
    w.tm = terrainMat({ rock: 0x9a7a55, rock2: 0x6e563f, sa: .55, sb: .8, texS: .2, bump: 1.2, fs: [5.5, 3.5] });
    w.land = new Land({ ...MS, nx: 276, nz: 192, base: -5.5, mat: w.tm, smat: sectionMat({ soil: 1.6, grav: 1.3 }) }); sc.add(w.land.group);
    w.DD = new Float32Array(w.land.n);
    w.fm = flowMat({ deep: 0x2a6f8f, shal: 0x5fb0cc, speed: .8 }); w.om = flowMat({ deep: 0x2d6b72, shal: 0x5a9a8e, still: true, alpha: .9 });
    w.river = new THREE.Mesh(new THREE.BufferGeometry(), w.fm); w.oxw = new THREE.Mesh(new THREE.BufferGeometry(), w.om);
    [w.river, w.oxw].forEach(m => { m.userData.water = true; m.renderOrder = 2; sc.add(m); });
    w.veg = standardVeg(w.land, sc, { conifer: 300, broad: 2600, shrub: 3200, grass: 22000, fern: 2400, rocks: 120, bs: [.8, 1.3] });
    w.houses = new VegLayer(w.land, { geo: HOUSE_GEO, mat: houseMat, count: 160, seed: 3, scale: [.8, 1.1], test: (x, z, y, c) => { const d = w.land._nn(w.DD, x, z); return d > 7 && Math.hypot(x + 30, z + 20) < 6 * (.5 + c.r1 * .6) ? 1 : 0; } }); sc.add(w.houses.im);
    // 環流
    w.helix = new THREE.Group(); sc.add(w.helix);
    w.loop = loopArrow(0xffffff, 1, 1, .35, 5.7, .06); w.helix.add(w.loop);
    w.hp = pointCloud(240, .22, [1, 1, 1]); w.hpD = Array.from({ length: 240 }, () => ({ s: Math.random(), a: Math.random() * TAU, r: .45 + Math.random() * .5 })); sc.add(w.hp);
    w.ovO = new THREE.Mesh(new THREE.BufferGeometry(), ovMat(OVC.lat)); w.ovI = new THREE.Mesh(new THREE.BufferGeometry(), ovMat(OVC.dep)); sc.add(w.ovO, w.ovI);
    w.cut = new Cutter(w.land, sc);
    w.apply();
    const L = w.land, lab = (k, fn, t, d) => addLabel('meander', fn, t, d, k);
    const bank = sgn => () => { const a = w.apex; const o = -Math.sign(a.k) * sgn * (w.hw + 1.2); const x = a.x + a.nx * o, z = a.z + a.nz * o; return V(x, L.hAt(x, z) + 1.6, z); };
    lab(['lt1', 'lt2'], bank(1), '凹岸（攻擊坡）', '彎道外側：水深流急，受侵蝕而後退，河岸陡峭。');
    lab(['lt1', 'lt2'], bank(-1), '凸岸（滑走坡）', '彎道內側：水淺流緩，泥沙堆積成平緩的沙洲（邊灘）。');
    lab(['lt1'], () => { const a = w.apex; return V(a.x, w.wl + 2.4, a.z); }, '橫向環流', '表層水流因慣性沖向凹岸，底層水流則帶著泥沙流回凸岸，形成螺旋前進的環流。');
    lab(['lt3'], () => { const n = w.paths.neck; return V(n.p[0], L.hAt(n.p[0], n.p[1]) + 1.8, n.p[1]); }, () => (w.P.t > .8 ? '截彎取直' : '曲流頸'), '兩個河彎越靠越近，河道間狹窄的陸地稱為曲流頸；洪水時一旦被沖開，河道便截彎取直。');
    lab(['lt3'], () => { const o = w.paths.ox; if (!o) return V(0, -99, 0); const p = o[(o.length * .5) | 0]; return V(p[0], w.wl + 1.8, p[1]); }, '牛軛湖', '截彎取直後被遺棄的舊河道，兩端被泥沙淤塞，成為形似牛軛的湖泊，之後會逐漸淤積成沼澤。');
    lab(['lt4'], () => V(-34, L.hAt(-34, 22) + 1.5, 22), '氾濫平原', '洪水溢出河道，在兩岸堆積細粒泥沙，地勢平坦、土壤肥沃。');
  },
  apply() {
    const w = this, P = w.P, L = w.land, DD = w.DD;
    const paths = meanderPaths(P.t); w.paths = paths;
    w.RM = new River(paths.main, { step: .35, maxD: 26 }); w.RO = paths.ox ? new River(paths.ox, { step: .35, maxD: 26 }) : null;
    const hw = 1.5, dep = 1.5, fp = 5, wl = 4.2; w.hw = hw; w.wl = wl;
    const oxF = sstep(.82, 1, P.t);
    // 頂點
    let best = 0, bs = w.RM.L / 2; const sm = w.RM.L / 2; for (let s = sm - 16; s < sm + 16; s += .5) { const a = w.RM.at(s); if (Math.abs(a.k) > best && Math.abs(a.x) < 20) { best = Math.abs(a.k); bs = s; } }
    w.apexS = bs; w.apex = w.RM.at(bs);
    L.update((x, z, o) => {
      const fpH = fp + .35 * fbm(x * .07, z * .07) + .25 * noise(x * .3, z * .3);
      let h = fpH, wv = -1e9; o.veg = .2 + .25 * sstep(.55, .75, fbm(x * .08 + 4, z * .08)); o.kind = .9;
      let c = grassCol(x, z, 1);
      const n = w.RM.near(x, z), d = n.ad; DD[o.idx] = d;
      const a = clamp(n.k * hw * 2.6, -.85, .85), xs = n.d / hw; // xs>0 左岸
      const outerSide = -Math.sign(n.k);
      if (d < hw) { h = wl - dep * (1 - xs * xs) * (1 + a * xs * .9) * .9; wv = wl; c = mixc(GC.bed, GC.sand, .3); o.veg = 0; }
      else {
        const isOuter = Math.sign(n.d) === outerSide && Math.abs(n.k) > .02;
        const ramp = isOuter ? .5 : .5 + Math.abs(a) * 6;
        const t = sstep(0, ramp, d - hw);
        h = lerp(wl + .05, fpH, isOuter ? Math.min(1, (d - hw) / .5) : t * t);
        if (!isOuter && d < hw + ramp) { c = mixc(GC.sand, C(0xe2d3a8), noise(x * .5, z * .5)); o.veg = 0; }
        else if (isOuter && d < hw + 1) { c = mixc(c, C(0x8b6a48), .6); o.veg = .1; }
        else if (d < hw + 3.5) { o.veg = .85; }
        if (d > 7 && d < 22 && !(Math.hypot(x + 30, z + 20) < 7)) o.field = sstep(.45, .5, fbm(x * .03 + 11, z * .03)) * sstep(7, 8.5, d);
      }
      if (w.RO) {
        const m = w.RO.near(x, z), od = m.ad, ohw = lerp(1.6, 1.0, oxF);
        if (od < ohw + .8) { const oh = od < ohw ? wl + .2 - lerp(1.2, .5, oxF) * (1 - (od / ohw) ** 2) : lerp(wl + .4, fpH, sstep(0, .8, od - ohw)); if (oh < h) { h = oh; } if (od < ohw) { wv = Math.max(wv, wl + .15); o.veg = 0; c = mixc(GC.mud, GC.bed, .5); } else { c = mixc(c, C(0x7c8f4a), .5); o.veg = .5; } }
        if (od < ohw + 2.5 && od > ohw) { o.field = 0; o.veg = .9; }
      }
      o.h = h; o.w = wv; o.c = c;
    });
    swapGeo(w.river, ribbonGeo(w.RM, { wl: () => wl, hw: () => hw, sp: () => .3, margin: .25, clip: [MS.x0, MS.x1, MS.z0, MS.z1] }));
    if (w.RO) swapGeo(w.oxw, ribbonGeo(w.RO, { wl: () => wl + .15, hw: () => lerp(1.6, 1.0, oxF), sp: () => 0, margin: .2, clip: [MS.x0, MS.x1, MS.z0, MS.z1] })); else swapGeo(w.oxw, new THREE.BufferGeometry());
    w.veg.refresh(); w.houses.refresh();
    const side = want => (s, a) => { if (Math.abs(a.k) < .03) return null; const outer = -Math.sign(a.k); return (want === 'out' ? outer : -outer) * (hw + .3); };
    swapGeo(w.ovO, drapeGeo(L, w.RM, 0, w.RM.L, side('out'), .6));
    swapGeo(w.ovI, drapeGeo(L, w.RM, 0, w.RM.L, side('in'), .6));
    // 環流箭頭置於河灣頂點的橫剖面
    const A = w.apex, out = -Math.sign(A.k);
    w.helix.position.set(A.x, wl - dep * .45, A.z);
    w.loop.scale.set(hw * .8 * out, dep * .4, 1);
    w.helix.rotation.set(0, -Math.atan2(A.nz, A.nx), 0);
    w.cams.河灣 = [[A.x + A.tx * 16 + A.nx * 4, 13, A.z + A.tz * 16 + A.nz * 4], [A.x, 3, A.z]];
    if (w.cut.def) { w.cut.set(A.x, A.z, A.tx, A.tz); }
  },
  update(dt) {
    const w = this, st = cur().k, on = st === 'lt1' || w.P.helix;
    w.helix.visible = on; w.hp.visible = on;
    w.ovO.visible = w.ovI.visible = UI.ero || st === 'lt2';
    if (on) {
      const P = w.hp.geometry.attributes.position.array, R = w.RM, out = -Math.sign(w.apex.k);
      w.hpD.forEach((p, i) => { p.s += dt * .05; if (p.s > 1) p.s = 0; p.a += dt * 2.2; const s = w.apexS - 8 + p.s * 16, a = R.at(s); const lat = Math.cos(p.a) * p.r * w.hw * .85 * out, vy = Math.sin(p.a) * p.r * .6; P[i * 3] = a.x + a.nx * lat; P[i * 3 + 1] = w.wl - .75 + vy; P[i * 3 + 2] = a.z + a.nz * lat; });
      w.hp.geometry.attributes.position.needsUpdate = true;
    }
  },
});

/* ================= 世界六：河谷的演變 ================= */
const EVS = { x0: -45, x1: 45, z0: -34, z1: 34 };
defWorld('evolve', {
  ground(x, z) { return this.land ? this.land.hAt(x, z) : 0; },
  cams: { 正面剖面: [[0, 44, 112], [0, 8, 0]], 斜視: [[48, 52, 70], [0, 6, 0]], 俯視: [[0, 95, 8], [0, 0, 0]] },
  P: { t: 0 },
  build(w) {
    stdScene(w, { ext: 75 });
    const sc = w.scene;
    w.tm = terrainMat({ rock: 0xa88f68, rock2: 0x735f47, sa: .45, sb: .7, texS: .18, bump: 1.4, fs: [5.5, 3.5] });
    w.land = new Land({ ...EVS, nx: 270, nz: 204, base: -6, mat: w.tm, smat: sectionMat({ soil: 1.2, grav: 1.2 }) }); sc.add(w.land.group);
    w.fm = flowMat({ deep: 0x2a6f8f, shal: 0x60b1cc });
    w.river = new THREE.Mesh(new THREE.BufferGeometry(), w.fm); w.river.userData.water = true; w.river.renderOrder = 2; sc.add(w.river);
    w.veg = standardVeg(w.land, sc, { conifer: 2600, broad: 2600, shrub: 3200, grass: 16000, fern: 2400, rocks: 500 });
    w.apply();
    const L = w.land, lab = (k, fn, t, d) => addLabel('evolve', fn, t, d, k);
    lab(['vv1'], () => V(w.cx(10) + 7, L.hAt(w.cx(10) + 7, 10) + 2, 10), 'V 形谷', '幼年期：河流以下蝕為主，谷深而窄，谷坡陡峭，多急流、瀑布。');
    lab(['vv2'], () => V(w.cx(8) + w.FP * .6 + 3, L.hAt(w.cx(8) + w.FP * .6 + 3, 8) + 2, 8), '谷底拓寬', '壯年期：下蝕減弱、側蝕增強，河道左右擺動，谷底展寬，出現小片氾濫平原。');
    lab(['vv2', 'vv3'], () => V(w.cx(-12), w.wl(-12) + 2, -12), '曲流', '河道蜿蜒擺動，凹岸侵蝕、凸岸堆積，使谷底不斷拓寬。');
    lab(['vv3'], () => V(w.cx(14) - 14, L.hAt(w.cx(14) - 14, 14) + 1.6, 14), '氾濫平原', '老年期：谷地寬廣平坦，河流以側蝕與堆積為主，形成寬廣的氾濫平原。');
  },
  cx(z) { const t = this.P.t; return lerp(.6, 9.5, Math.pow(t, 1.3)) * Math.sin(z * TAU / lerp(26, 34, t) + .5) + .6 * Math.sin(z * .23); },
  wl(z) { return lerp(10, 2.6, sstep(0, .8, this.P.t)) - z * .04; },
  apply() {
    const w = this, t = w.P.t, L = w.land;
    const pts = []; for (let z = -46; z <= 46; z += .5) pts.push([w.cx(z), z]); w.R = new River(pts, { step: .3, maxD: 40 });
    const hw = lerp(.8, 1.9, t), dep = lerp(.6, 1.1, t), K = lerp(1.55, .32, sstep(0, 1, t)), FP = lerp(0, 26, sstep(.15, 1, t)); w.FP = FP;
    L.update((x, z, o) => {
      const n = w.R.near(x, z), d = n.ad, wl = w.wl(z);
      const top = lerp(31, 13, Math.pow(t, .8)) - z * .03 + lerp(7, 3, t) * fbm(x * .05, z * .05) + lerp(6, 2, t) * ridged(x * .04, z * .04) * sstep(10, 30, Math.abs(x));
      const fpd = Math.abs(x - w.cx(z) * .6) - FP * .5, span = Math.max(fpd, d - hw);
      const gul = -1.5 * Math.pow(Math.max(0, 1 - Math.abs(Math.sin(z * .17 + 2.4 * fbm(x * .05, z * .05))) * 2.6), 2) * sstep(2, 6, span) * (1 - sstep(16, 26, span)) * (1 - t);
      let vs = d < hw ? wl - dep * (1 - (d / hw) ** 2) : wl + lerp(.25, .45, t) * sstep(hw, hw + .5, d) + .015 * (d - hw) + K * Math.pow(Math.max(0, span), 1.1) + gul;
      const h = d < hw + .5 ? Math.min(vs, smin(top, vs, 2)) : smin(top, vs, 2);
      o.h = h; o.w = d < hw + .1 ? wl : -1e9;
      const steep = 1 - sstep(.5, 2.5, h - wl - .6) * 0;
      let c = grassCol(x, z, t);
      if (span > 0 && t < .6) c = mixc(c, mixc(GC.dry, GC.dry2, fbm(x * .2, z * .2)), (1 - t) * .55 * sstep(.4, .7, fbm(x * .1, z * .1) + .2));
      o.veg = fpd > 0 ? .45 + .4 * fbm(x * .07, z * .07) : .14; o.kind = lerp(.1, .85, t);
      if (d < hw + .4) { c = mixc(GC.bed, GC.grav, .5); o.veg = 0; }
      else if (d < hw + 1.5 && t > .3) { c = mixc(c, GC.sand, .6); o.veg = 0; }
      if (t > .55 && fpd < -1.5 && d > hw + 3) o.field = sstep(.55, .75, t) * sstep(.42, .5, fbm(x * .04 + 3, z * .04));
      o.c = c;
    });
    swapGeo(w.river, ribbonGeo(w.R, { wl: s => w.wl(w.R.at(s).z), hw: () => hw, sp: () => lerp(.7, .2, t), margin: .3, clip: [EVS.x0, EVS.x1, EVS.z0, EVS.z1] }));
    w.veg.refresh();
  },
  update() { },
});

/* ================= 世界七：河階與嵌入曲流 ================= */
const TS = { x0: -45, x1: 45, z0: -34, z1: 34 };
const tsX = z => 9 * Math.sin(z * TAU / 40 + .3) + 1.8 * Math.sin(z * .21);
defWorld('terrace', {
  ground(x, z) { return this.land ? this.land.hAt(x, z) : 0; },
  cams: { 正面剖面: [[2, 34, 100], [0, 2, 0]], 斜視: [[50, 44, 62], [0, 0, 0]], 俯視: [[0, 92, 8], [0, 0, 0]], 河階近看: [[-6, 16, 40], [-10, 2, 14]] },
  P: { U: 0, people: false },
  build(w) {
    stdScene(w, { ext: 75 });
    const sc = w.scene;
    w.tm = terrainMat({ rock: 0xa1876a, rock2: 0x6d5a48, sa: .5, sb: .72, texS: .2, bump: 1.4, fs: [5, 3.3] });
    w.land = new Land({ ...TS, nx: 270, nz: 204, base: -16, mat: w.tm, smat: sectionMat({ soil: 1.0, grav: 1.8, rockA: 0x8f8170, rockB: 0x625a50 }) }); sc.add(w.land.group);
    const pts = []; for (let z = -46; z <= 46; z += .5) pts.push([tsX(z), z]); w.R = new River(pts, { step: .3, maxD: 40 });
    w.DD = new Float32Array(w.land.n); w.LV = new Float32Array(w.land.n);
    w.fm = flowMat({ deep: 0x2a6f8f, shal: 0x60b1cc });
    w.river = new THREE.Mesh(new THREE.BufferGeometry(), w.fm); w.river.userData.water = true; w.river.renderOrder = 2; sc.add(w.river);
    w.veg = standardVeg(w.land, sc, { conifer: 500, broad: 2800, shrub: 3200, grass: 16000, fern: 2400, rocks: 400 });
    w.houses = new VegLayer(w.land, { geo: HOUSE_GEO, mat: houseMat, count: 420, seed: 8, scale: [.8, 1.15], test: (x, z, y, c) => { if (!w.P.people) return 0; const lv = w.land._nn(w.LV, x, z); if (lv < .5 || w.land.nyAt(x, z) < .95) return 0; const v = [[-20, 18], [19, -10], [-24, -16], [26, 20], [-8, 26]]; return v.some(p => Math.hypot(x - p[0], z - p[1]) < 4.5 + c.r1 * 2.5) ? 1 : 0; } }); sc.add(w.houses.im);
    w.road = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0x8c877c, roughness: .9, polygonOffset: true, polygonOffsetFactor: -3 })); sc.add(w.road);
    w.apply();
    const L = w.land, lab = (k, fn, t, d) => addLabel('terrace', fn, t, d, k);
    lab(['bl4'], () => V(tsX(6), w.wlv(6) + 2, 6), '嵌入曲流', '地殼抬升或基準面下降，原本在平原上蜿蜒的曲流重新下切，河道形狀被「刻」進地層，成為曲流峽谷。');
    lab(['bl4', 'bl5'], () => V(-34, L.hAt(-34, 10) + 1.6, 10), () => (w.P.U > .55 ? '高位河階' : '舊氾濫平原'), '最早的氾濫平原，下切後被抬高留在高處，成為最高一級的河階面。');
    lab(['bl5', 'bl6'], () => { const x = w.t1x(); return V(x, L.hAt(x, 30) + 1.4, 30); }, '低位河階', '第二次下切後，前一期的氾濫平原留在兩側，成為較低一級的河階面。');
    lab(['bl5'], () => { const x = w.t1x() + 3.6; return V(x, L.hAt(x, 30) + 1, 30.5); }, '河階崖', '河階面之間的陡坎，是河流下切時切出的谷壁。');
    lab(['bl5', 'bl6'], () => V(tsX(-14), w.wlv(-14) + 1.6, -14), '現今河床', '河流目前流動的位置，仍在持續下切或側蝕。');
    lab(['bl6'], () => V(-20, L.hAt(-20, 18) + 2.5, 18), '河階上的聚落', '河階面平坦、地勢較高不易淹水，又靠近水源，適合發展聚落與農業，例如桃園大溪的大漢溪河階。');
  },
  stage() { const U = this.P.U; return { D1: 5.5 * sstep(0, .42, U), fp1: 6 * sstep(.25, .5, U), D2: 5 * sstep(.52, .88, U), fp2: 3.2 * sstep(.82, 1, U) }; },
  wlv(z) { const S = this.stage(); return 6.2 - S.D1 - S.D2 - z * .02; },
  t1x() { const S = this.stage(), z = 30; return tsX(z) - (1.6 + S.fp2 + .6 + (S.D2 > 0 ? S.D2 / 2.4 : 0) + 3); },
  apply() {
    const w = this, L = w.land, S = w.stage(), hw = 1.6, dep = .9, L0 = 7;
    L.update((x, z, o) => {
      const n = w.R.near(x, z), d = n.ad; w.DD[o.idx] = d;
      const wall = sstep(30, 45, Math.abs(x)) * (9 + 4 * fbm(x * .06, z * .06));
      const h0 = L0 + .35 * fbm(x * .08, z * .08) + wall - z * .02;
      const wl1 = L0 - .8 - S.D1 - z * .02, wl = w.wlv(z);
      let h = h0, lv = 2;
      const riser = e => Math.pow(Math.max(0, e), 1.05) * 2.3;
      if (S.D1 > .01) { const s1 = wl1 + .55 + riser(d - hw - S.fp1 - .2); if (s1 < h) { h = smin(h, s1, .3); lv = 1; } }
      if (S.D2 > .01) { const s2 = wl + .55 + riser(d - hw - S.fp2 - .2); if (s2 < h - .05) { h = smin(h, s2, .3); lv = 0; } }
      if (S.D1 <= .01) { const s0 = L0 - .8 - z * .02; if (d < hw + 1.5) h = Math.min(h, d < hw ? s0 - dep * (1 - (d / hw) ** 2) : lerp(s0 + .1, h, sstep(0, 1.5, d - hw))); }
      const wlc = S.D1 <= .01 ? L0 - .8 - z * .02 : wl;
      if (d < hw) { h = Math.min(h, wlc - dep * (1 - (d / hw) ** 2)); }
      o.h = h; o.w = d < hw + .1 ? wlc : -1e9;
      w.LV[o.idx] = (lv === 2 && h > h0 - .3 && wall < .5) || (lv === 1 && S.D2 > 2 && h > wl1 + .3 && h < wl1 + 1.4) ? 1 : 0;
      let c = grassCol(x, z, 1); o.veg = .25 + .3 * fbm(x * .08, z * .08); o.kind = .85;
      if (wall > 1) { o.veg = .7; o.kind = .4; }
      if (d < hw + .4) { c = mixc(GC.bed, GC.grav, .5); o.veg = 0; }
      const flatT = (lv === 2 && wall < .5 && d > hw + 3) || (lv === 1 && h < wl1 + 1.4 && d > hw + 2);
      if (w.P.people && flatT && !(w.LV[o.idx] && fbm(x * .2, z * .2) > .55)) o.field = sstep(.4, .48, fbm(x * .04 + 5, z * .04));
      else if (flatT) o.field = .0;
      o.c = c;
    });
    swapGeo(w.river, ribbonGeo(w.R, { wl: s => { const z = w.R.at(s).z; return S.D1 <= .01 ? L0 - .8 - z * .02 : w.wlv(z); }, hw: () => hw, sp: () => .35 + S.D1 * .03, margin: .3, clip: [TS.x0, TS.x1, TS.z0, TS.z1] }));
    w.veg.refresh(); w.houses.refresh();
    // 河階上的道路
    if (w.P.people) { const P = [], I = []; for (let z = -34; z <= 34; z += .5) { const x = -22 + 2 * Math.sin(z * .1); const y = L.hAt(x, z) + .06; const k = P.length / 3; P.push(x - .35, L.hAt(x - .35, z) + .06, z, x + .35, L.hAt(x + .35, z) + .06, z); if (k) I.push(k - 2, k, k - 1, k - 1, k, k + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); swapGeo(w.road, g); w.road.visible = true; } else w.road.visible = false;
  },
  update() { },
});

/* ================= 教學內容 ================= */
const STEP = o => o;
const setB = (o) => w => { const P = w.P; Object.assign(P, { sea: 0, tau: 1, dam: false, explore: false, T: 0 }, o); };
const CH = [
  { id: 'ov', name: '總覽', sub: '一條河的旅程', steps: [
    STEP({ k: 'ov1', t: '一條河', world: 'basin', cam: '一條河', set: setB({}), panel: null, title: '一條河', text: '河流從分水嶺流向大海，一路侵蝕地表，切出各種各樣的河谷：上游峽谷與瀑布、中游河谷展寬、下游曲流蜿蜒，最後在河口注入海洋。', chain: ['分水嶺・河源', '上游：峽谷與瀑布', '中游：河谷展寬', '下游：河曲平原', '河口・海洋'], pts: ['分水嶺（白色虛線）分隔相鄰河流的集水區', '分水嶺另一側的高位河流在山麓高原上，位置比主河谷高', '主河谷頭不斷向源侵蝕，未來可能切穿分水嶺、襲奪高位河', '點選標籤可看說明；工具列「侵蝕」可疊加各作用位置'] }),
    STEP({ k: 'ov2', t: '三個方向', world: 'basin', cam: '三個方向', set: setB({}), panel: 'dir', title: '三個方向', text: '流水的侵蝕朝三個方向進行：向下（下蝕）、向兩岸（側蝕）、向源頭（向源侵蝕）。在上游的峽谷與瀑布，三種作用同時可見。', pts: ['紅色・下蝕：向下，使河床加深', '橙色・側蝕：向兩岸，使河谷展寬', '紫色・溯源侵蝕：向源頭，使河谷伸長', '上游以下蝕、溯源侵蝕為主；越往下游，側蝕越重要'] }),
    STEP({ k: 'ov3', t: '沿河飛行', world: 'basin', cam: '沿河飛行', set: w => { setB({})(w); w.P.fly = 0; }, slider: 'flight', panel: 'fly', title: '沿河飛行', text: '自河源到河口，離侵蝕基準面越近、坡降越小，下蝕漸弱而側蝕漸強。按下播放順流而下，右上角即時顯示所在河段的流速與各種侵蝕作用的強弱。', chain: ['坡降變小', '流速變慢', '下蝕減弱', '側蝕、堆積增強'], pts: ['紅色箭頭越長，下蝕越強', '河彎處：凹岸側蝕（橙）、凸岸堆積（綠）', '河源與瀑布：溯源侵蝕（紫）', '取消「鏡頭跟隨」可自由旋轉視角'] }),
    STEP({ k: 'ov4', t: '動力與搬運', world: 'basin', camP: null, cam: '動力', set: w => { setB({})(w); w.P.reach = w.P.reach ?? 0; }, mini: 'reach', panel: 'dyn', title: '動力與搬運', text: '流水的侵蝕力源於河水的動能（由流量與坡降決定）；流速快慢與含沙多少，共同決定泥沙被沖起侵蝕、持續搬運，還是停落堆積。點選上、中、下游，或在右側自行調整。', chain: ['流量大・坡降陡', '流速快・動能大', '含沙少', '淨侵蝕力強'], pts: ['上游：流量不大但坡降陡，流速快，連巨石也能沖動', '中游：坡降變緩，以搬運為主', '下游：坡降極緩、含沙多，泥沙大量沉積', '侵蝕流速曲線：細黏土與巨石都不易沖起，沙最容易被侵蝕'] }),
  ] },
  { id: 'dc', name: '下蝕', sub: '上游・V 形谷', steps: [
    STEP({ k: 'dc1', t: '下蝕的成因', world: 'vvalley', cam: '順流而下', set: w => Object.assign(w.P, { cut: 1, mode: 0 }), mini: 'mech', panel: 'dc', title: '下蝕的成因', text: '上游距侵蝕基準面遠、坡度大，河水的位能轉為高速水流，能量集中向下。水流以水力沖刷、礫石磨蝕與溶蝕，不斷切深基岩河床。', chain: ['遠離基準面・坡陡', '位能轉為急流動能', '沖刷・磨蝕・溶蝕', '河床加深'], pts: ['① 水力沖刷：急流直接沖擊、掏挖河床與裂隙', '② 磨蝕（主力）：水流挾帶的礫石在河床上跳躍、滾動，像砂紙一樣刮磨基岩', '③ 溶蝕（輔助）：水溶解岩石中的可溶礦物，石灰岩區特別明顯', '下方按鈕可單獨觀察每一種作用'] }),
    STEP({ k: 'dc2', t: '下蝕與 V 形谷', world: 'vvalley', cam: '俯瞰谷地', set: w => Object.assign(w.P, { mode: 0 }), slider: 'vcut', panel: 'dc2', title: '下切加深，谷坡崩落', text: '河床被向下切深後，兩側谷坡變陡、失去支撐，岩屑崩落、滑落到河道中，再被河水搬走。下切和谷坡後退同時進行，河谷便越切越深。拖曳或播放下方滑桿。', chain: ['河床下切', '谷坡變陡', '崩落・滑落', '河水搬走岩屑'] }),
    STEP({ k: 'dc3', t: 'V 形谷', world: 'vvalley', cam: '剖面', cut: true, set: w => Object.assign(w.P, { cut: 1, mode: 0 }), panel: 'dc3', title: 'V 形谷', text: '下蝕速度遠大於側蝕，河谷深而窄；谷坡又因崩落、坡地作用不斷後退，橫剖面呈 V 字形。打開的剖面可直接看到河谷的橫剖面形狀。', pts: ['形成條件：坡陡、流急、地殼抬升快', '台灣地殼抬升快速，山區河流下切旺盛，V 形谷與峽谷十分普遍', '例：立霧溪切穿大理岩形成太魯閣峽谷'] }),
  ] },
  { id: 'hd', name: '向源侵蝕', sub: '瀑布後退與河川襲奪', steps: [
    STEP({ k: 'hd1', t: '向源侵蝕', world: 'falls', cam: '斜視', set: w => { w.P.t = .3; }, panel: 'hd', ero: true, title: '向源侵蝕', text: '河床坡度突然變陡的地方（如瀑布），水流沖刷特別強烈，陡坎不斷向上游後退，使河谷向源頭方向延伸，稱為向源侵蝕（溯源侵蝕）。', pts: ['發生位置：河源、瀑布、遷急點', '結果：河谷向上游延長、流域面積擴大', '紫色箭頭：向源侵蝕的方向（指向上游）'] }),
    STEP({ k: 'hd2', t: '瀑布後退', world: 'falls', cam: '瀑布正面', set: w => { }, slider: 'fall', panel: 'hd', title: '瀑布後退，留下峽谷', text: '瀑布下方的軟岩被水流與水花掏蝕成凹槽，上方的硬岩失去支撐而崩落，瀑布便一步步向上游後退，在下游留下一段狹長峽谷。拖曳下方滑桿觀察。', chain: ['落水沖擊成深潭', '掏空下方軟岩', '上方硬岩崩落', '瀑布向上游後退'], pts: ['硬岩在上、軟岩在下的岩層，最容易形成後退的瀑布', '例：北美尼加拉瀑布每年後退可達一公尺以上（人工整治前）', '台灣：基隆河上游的十分瀑布、蛟龍瀑布'] }),
    STEP({ k: 'hd3', t: '河川襲奪', world: 'capture', cam: '斜視', set: w => { }, slider: 'cap', panel: 'cap', title: '河川襲奪', text: '兩條相鄰河流中，位置較低、坡度較陡的一條向源侵蝕較快，谷頭不斷向分水嶺推進，最後切穿分水嶺，把鄰河的上游「搶」過來，稱為河川襲奪。拖曳下方滑桿觀察。', chain: ['谷頭向源侵蝕', '切穿分水嶺', '搶走鄰河上游'] }),
    STEP({ k: 'hd4', t: '襲奪地形', world: 'capture', cam: '襲奪灣', set: w => { w.P.t = 1; }, panel: 'cap2', title: '襲奪後的地形', text: '襲奪發生後，被搶的上游河段在襲奪點急轉彎，形成襲奪灣；襲奪點下游一段河谷因無水而乾涸，成為風口；被奪去上游的河段水量大減，成為斷頭河。', pts: ['襲奪灣：河道近乎直角轉彎', '風口：谷地中的乾谷鞍部', '斷頭河：谷大水小', '台灣：蘭陽溪向源侵蝕襲奪大甲溪上游，思源埡口即為風口'] }),
  ] },
  { id: 'lt', name: '側蝕', sub: '中下游・曲流', steps: [
    STEP({ k: 'lt1', t: '彎道環流', world: 'meander', cam: '河灣', cut: true, set: w => { w.P.t = .55; }, panel: 'lt', title: '彎道環流', text: '河道轉彎時，表層水流因慣性沖向凹岸，使凹岸水面略高；底層水流則沿河床帶著泥沙流回凸岸，形成螺旋前進的橫向環流：凹岸侵蝕、凸岸堆積。', chain: ['表層水沖向凹岸', '凹岸水面略高', '底層水流回凸岸', '凹岸蝕・凸岸積'], pts: ['凹岸（攻擊坡）：水深流急、侵蝕後退、岸壁陡', '凸岸（滑走坡）：水淺流緩、泥沙堆積成邊灘', '判斷法：以「陸地」為參照，陸地向河凹進的是凹岸', '剖面上可看到河床不對稱：靠凹岸側最深'] }),
    STEP({ k: 'lt2', t: '曲流發育', world: 'meander', cam: '斜視', set: w => { w.P.t = .45; }, slider: 'mea', ero: true, panel: 'lt2', title: '側蝕與曲流發育', text: '凹岸不斷侵蝕後退、凸岸不斷堆積延伸，河彎越來越彎，河道越來越長，形成蜿蜒的曲流。橙色為侵蝕的凹岸，綠色為堆積的凸岸。拖曳下方滑桿觀察。', chain: ['凹岸侵蝕後退', '凸岸堆積延伸', '河彎加大', '曲流發育'] }),
    STEP({ k: 'lt3', t: '截彎取直', world: 'meander', cam: '俯視', set: w => { w.P.t = .9; }, slider: 'mea', panel: 'ox', title: '曲流切斷與牛軛湖', text: '河彎持續發展，相鄰兩個河彎越靠越近，只剩狹窄的曲流頸。洪水時河水沖開曲流頸，河道截彎取直；被遺棄的舊河彎兩端淤塞，成為牛軛湖。', chain: ['河彎發展', '曲流頸變窄', '洪水沖開', '截彎取直・牛軛湖'], pts: ['牛軛湖會逐漸淤積、長出植物，最後變成沼澤或窪地', '人工截彎取直：可縮短航道、加快洪水宣洩，例如台北的基隆河截彎取直', '中國長江荊江河段、美國密西西比河都有許多牛軛湖'] }),
    STEP({ k: 'lt4', t: '曲流的條件', world: 'meander', cam: '斜視', set: w => { w.P.t = .6; }, panel: 'mc', title: '曲流發育的條件', text: '曲流多出現在坡度平緩、河岸由鬆軟沉積物組成的中下游平原。河流的能量不再集中向下，而是用在兩岸，左右擺動的側蝕便成為主角。', pts: ['坡度緩：下蝕弱，能量用於側蝕', '河岸物質鬆軟：易被侵蝕', '流量季節變化：洪水期侵蝕、枯水期堆積', '曲流常伴隨氾濫平原、自然堤與牛軛湖'] }),
  ] },
  { id: 'vv', name: '河谷的演變', sub: 'V 形谷到寬谷', steps: [
    STEP({ k: 'vv1', t: '幼年期', world: 'evolve', cam: '正面剖面', set: w => { w.P.t = 0; }, slider: 'evo', panel: 'ev', title: '幼年期：V 形谷', text: '河流以下蝕為主，谷深而窄，谷坡陡峭，橫剖面呈 V 字形，多急流與瀑布。方塊前緣就是河谷的橫剖面。', pts: ['作用：下蝕 ≫ 側蝕', '谷底幾乎只有河道', '台灣山區河流多處於此階段'] }),
    STEP({ k: 'vv2', t: '壯年期', world: 'evolve', cam: '正面剖面', set: w => { w.P.t = .5; }, slider: 'evo', panel: 'ev', title: '壯年期：谷底拓寬', text: '河床接近平衡，下蝕減弱、側蝕增強，河道左右擺動，谷坡後退、谷底展寬，開始出現曲流與小片氾濫平原。', pts: ['作用：下蝕減弱，側蝕增強', '谷坡變緩、谷底變寬', '曲流開始發育'] }),
    STEP({ k: 'vv3', t: '老年期', world: 'evolve', cam: '斜視', set: w => { w.P.t = 1; }, slider: 'evo', panel: 'ev', title: '老年期：寬廣谷地', text: '地勢起伏小，河流以側蝕與堆積為主，曲流發達，谷地寬廣平坦，形成寬闊的氾濫平原。', pts: ['作用：側蝕、堆積為主', '谷底寬廣、曲流蜿蜒', '氾濫平原是重要的農業與聚落區'] }),
  ] },
  { id: 'bl', name: '侵蝕基準面', sub: '終極與局部', steps: [
    STEP({ k: 'bl1', t: '侵蝕基準面', world: 'basin', cam: '全流域', set: setB({ dam: true }), mini: 'base', panel: 'bl', title: '侵蝕基準面', text: '侵蝕基準面是河流下蝕所能達到的最低高度。入海河流的終極侵蝕基準面是海平面；上游的硬岩瀑布、湖泊或水庫則構成暫時的局部侵蝕基準面。', pts: ['終極侵蝕基準面：海平面', '局部侵蝕基準面：硬岩、湖泊、主流（對支流而言）', '人工：水庫大壩', '河流的下蝕都朝向基準面調整'] }),
    STEP({ k: 'bl2', t: '基準面下降', world: 'basin', cam: '下游', set: setB({ sea: -3.6, tau: .6 }), slider: 'knick', panel: 'bl2', title: '基準面下降：下蝕復活', text: '海平面下降或地殼抬升，使河流與基準面的高差變大，下蝕重新活躍。下切由河口向上游推進，原本的氾濫平原被留在高處，成為河階。拖曳下方滑桿觀察。', chain: ['基準面下降', '河口坡度變陡', '下切向上游推進', '形成河階'] }),
    STEP({ k: 'bl3', t: '基準面上升', world: 'basin', cam: '河口', set: setB({ sea: 1.6, tau: .7 }), slider: 'knick', panel: 'bl3', title: '基準面上升：堆積增強', text: '海平面上升或地層下陷，河流坡度變緩、流速變慢，搬運力下降，泥沙在河道與谷底堆積，河口低地被海水淹沒。', chain: ['基準面上升', '坡度變緩', '流速變慢', '河道堆積'], pts: ['水庫也有類似效果：壩上游水位抬高、泥沙淤積', '冰期結束後海平面上升，許多河口成為溺谷'] }),
    STEP({ k: 'bl4', t: '嵌入曲流', world: 'terrace', cam: '斜視', set: w => { w.P.U = .42; w.P.people = false; }, slider: 'up', panel: 'tr', title: '嵌入曲流（曲流峽谷）', text: '原本在平原上蜿蜒的曲流，遇到地殼抬升或基準面下降，重新向下切，河道的彎曲形狀被「刻」進岩層，形成兩岸陡峭的曲流峽谷。拖曳下方滑桿。', chain: ['平原上的曲流', '地殼抬升', '沿原河道下切', '嵌入曲流'] }),
    STEP({ k: 'bl5', t: '河階', world: 'terrace', cam: '正面剖面', set: w => { w.P.U = 1; w.P.people = false; }, slider: 'up', panel: 'tr', title: '河階', text: '每一次抬升，河流就下切一次，原來的氾濫平原被留在兩側高處，成為階梯狀的河階。抬升幾次，就可能留下幾級河階：位置越高的河階越古老。看方塊前緣的剖面。', pts: ['河階面：平坦的階面（舊氾濫平原）', '河階崖：階面之間的陡坎', '越高的河階越老', '台灣河階發達：大漢溪、荖濃溪、卑南溪等'] }),
    STEP({ k: 'bl6', t: '河階與人', world: 'terrace', cam: '斜視', set: w => { w.P.U = 1; w.P.people = true; }, panel: 'tr2', title: '河階與人類活動', text: '河階面平坦、地勢較高不易淹水，又鄰近河流取水方便，常成為聚落、農田與交通路線所在。但河階崖陡峭，也要注意邊坡崩塌。', pts: ['優點：地勢平坦、不易淹水、近水源', '限制：階面取水需抽水或開圳；河階崖易崩塌', '例：桃園大溪（大漢溪河階）、高雄六龜（荖濃溪河階）'] }),
  ] },
  { id: 'ex', name: '探究', sub: '六因素與人地情境', steps: [
    STEP({ k: 'ex1', t: '綜合探究', world: 'basin', cam: '全流域', set: w => { Object.assign(w.P, { sea: 0, tau: 1, explore: true }); }, slider: 'long', panel: 'ex', title: '綜合探究', text: '綜合調節流量、坡降、來沙、植被、侵蝕基準面與岩性六項因素，或切換工程情境，觀察上、中、下游侵蝕與堆積的強弱變化；按下「長期演化」看地形的長期反應。', pts: ['右側長條圖：上游、中游、下游四種作用的相對強弱', '植被覆蓋率改變山坡的森林密度與河水混濁度', '水庫：壩上游淤積、壩下游清水沖刷'] }),
    STEP({ k: 'ex2', t: '隨堂自測', world: 'basin', cam: '俯視', set: w => { Object.assign(w.P, { explore: false, sea: 0, tau: 1, dam: false }); }, panel: 'quiz', title: '隨堂自測', text: '十題選擇題，檢查對下蝕、側蝕、向源侵蝕、河川襲奪與侵蝕基準面的理解。按右側按鈕或工具列「自測」開始。' }),
  ] },
];

/* ---------- 地形英文名稱 ---------- */
const EN = { 'V 形谷': 'V-shaped Valley', '瀑布': 'Waterfall', '遷急點': 'Knickpoint', '深潭': 'Plunge Pool', '峽谷': 'Gorge', '向源侵蝕': 'Headward Erosion', '河川襲奪': 'River Capture', '襲奪灣': 'Elbow of Capture', '風口': 'Wind Gap', '斷頭河': 'Beheaded River', '凹岸': 'Cut Bank', '凸岸': 'Point Bar', '橫向環流': 'Helical Flow', '曲流頸': 'Meander Neck', '牛軛湖': 'Oxbow Lake', '截彎取直': 'Cutoff', '曲流': 'Meander', '氾濫平原': 'Floodplain', '三角洲': 'Delta', '河階': 'River Terrace', '嵌入曲流': 'Incised Meander', '侵蝕基準面': 'Base Level', '下蝕': 'Downcutting', '側蝕': 'Lateral Erosion', '谷坡': 'Valley Side', '河階崖': 'Terrace Scarp' };
const EN_KEYS = Object.keys(EN).sort((a, b) => b.length - a.length);
function enOf(t) { let s = t; const hit = []; for (const k of EN_KEYS) { let i = s.indexOf(k); while (i >= 0) { hit.push([i, EN[k]]); s = s.slice(0, i) + '\u0000'.repeat(k.length) + s.slice(i + k.length); i = s.indexOf(k); } } return hit.sort((a, b) => a[0] - b[0]).map(h => h[1]).filter((v, i, a) => a.indexOf(v) === i).join(' · '); }
const enTag = t => { const e = enOf(t); return e ? ` <em class="en">${e}</em>` : ''; };

/* ---------- 圖解（SVG） ---------- */
const SV = (vb, body) => `<svg viewBox="${vb}" class="svg" role="img">${body}</svg>`;
const tx = (x, y, s, o = '') => `<text x="${x}" y="${y}" class="t ${o}">${s}</text>`;
const FIG = {
  profile: () => SV('0 0 300 120', `<rect width="300" height="120" fill="#eef4f6"/><path d="M8 18 Q70 30 110 62 Q170 100 292 104 L292 120 L8 120Z" fill="#c9b48c"/><path d="M8 18 Q70 30 110 62 Q170 100 292 104" fill="none" stroke="#2d7fb0" stroke-width="3"/><line x1="8" x2="292" y1="106" y2="106" stroke="#2f5fd0" stroke-dasharray="5 3"/>${tx(200, 116, '海平面（終極基準面）', 's')}${tx(14, 14, '上游：坡陡', 's')}${tx(100, 54, '中游', 's')}${tx(210, 96, '下游：坡緩', 's')}<path d="M40 30 l0 14" stroke="#d63a2f" stroke-width="2.5" marker-end="url(#ar)"/><path d="M150 84 l14 0 M150 84 l-14 0" stroke="#f08a1c" stroke-width="2.5"/><circle cx="250" cy="100" r="4" fill="#2fae6a"/><defs><marker id="ar" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#d63a2f"/></marker></defs>`),
  mech: (m) => SV('0 0 300 130', `<rect width="300" height="130" fill="#eef4f6"/>${[0, 1, 2].map(i => { const x = 10 + i * 98, on = m === 0 || m === i + 1; return `<g opacity="${on ? 1 : .35}"><rect x="${x}" y="8" width="88" height="114" rx="8" fill="#fff" stroke="${on ? '#1f6f58' : '#ccc'}"/><path d="M${x + 6} 70 Q${x + 44} ${i === 1 ? 96 : 92} ${x + 82} 70 L${x + 82} 112 L${x + 6} 112Z" fill="#9c8a70"/><path d="M${x + 6} 70 Q${x + 44} ${i === 1 ? 96 : 92} ${x + 82} 70" fill="#4a9cc8" opacity=".5"/><rect x="${x + 6}" y="44" width="76" height="26" fill="#4a9cc8" opacity=".55"/>${i === 0 ? `<path d="M${x + 14} 54 h50" stroke="#fff" stroke-width="3" marker-end="url(#aw)"/><path d="M${x + 40} 62 q8 14 0 24" stroke="#d63a2f" stroke-width="2.5" fill="none"/>` : i === 1 ? `<circle cx="${x + 30}" cy="80" r="5" fill="#c2452f"/><circle cx="${x + 50}" cy="74" r="4" fill="#eee" stroke="#777"/><circle cx="${x + 62}" cy="82" r="4.5" fill="#6b6560"/><path d="M${x + 22} 86 q10 -16 20 0 q8 -12 16 0" stroke="#333" fill="none" stroke-dasharray="2 2"/>` : `${[0, 1, 2, 3, 4].map(k => `<circle cx="${x + 18 + k * 13}" cy="${76 - k % 2 * 8}" r="2.4" fill="#7b5fd0"/>`).join('')}`}${tx(x + 8, 26, ['① 水力沖刷', '② 磨蝕（主力）', '③ 溶蝕（輔助）'][i])}${tx(x + 8, 40, ['急流沖擊掏挖', '礫石刮磨河床', '溶解可溶礦物'][i], 's')}</g>`; }).join('')}<defs><marker id="aw" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#fff"/></marker></defs>`),
  vcut: (c) => { const d = 18 + c * 60; return SV('0 0 300 120', `<rect width="300" height="120" fill="#eef4f6"/><path d="M0 16 L${150 - 60 - c * 10} 16 L150 ${20 + d} L${150 + 60 + c * 10} 16 L300 16 L300 120 L0 120Z" fill="#b39a74"/><path d="M0 16 L${150 - 60 - c * 10} 16 L150 ${20 + d} L${150 + 60 + c * 10} 16 L300 16" fill="none" stroke="#5a8a2f" stroke-width="3"/><path d="M144 ${16 + d} h12 l-6 6Z" fill="#2d7fb0"/><path d="M150 ${d - 10} v22" stroke="#d63a2f" stroke-width="3"/>${tx(8, 110, '下切深度 ' + Math.round(c * 100) + '%', 's')}${tx(190, 110, c > .6 ? '深切 V 形谷' : '谷地逐漸加深', 's')}`); },
  fall: () => SV('0 0 300 130', `<rect width="300" height="130" fill="#eef4f6"/><rect x="0" y="34" width="170" height="16" fill="#d9cfb6"/><rect x="0" y="50" width="160" height="80" fill="#8f5d46"/><path d="M160 50 Q150 70 160 92 L300 92 L300 130 L160 130Z" fill="#8f5d46"/><path d="M152 50 Q146 70 152 92" fill="#eef4f6"/><rect x="0" y="26" width="170" height="8" fill="#4a9cc8" opacity=".8"/><path d="M170 30 q12 20 6 62" stroke="#4a9cc8" stroke-width="7" fill="none" opacity=".8"/><ellipse cx="186" cy="96" rx="20" ry="6" fill="#2d7fb0"/><path d="M200 22 h-60" stroke="#8b3fd9" stroke-width="3" marker-end="url(#ap)"/>${tx(8, 46, '硬岩層', 's')}${tx(8, 72, '軟岩層（易被掏蝕）', 's w')}${tx(190, 116, '深潭', 's')}${tx(120, 16, '瀑布向上游後退', 's')}<defs><marker id="ap" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#8b3fd9"/></marker></defs>`),
  cap: () => SV('0 0 300 120', `<rect width="300" height="120" fill="#eef4f6"/><g><rect x="6" y="6" width="140" height="108" rx="8" fill="#fff"/><path d="M14 30 Q70 22 140 32" stroke="#2d7fb0" stroke-width="4" fill="none"/><path d="M78 108 Q72 80 76 58" stroke="#2d7fb0" stroke-width="4" fill="none"/><path d="M76 58 l0 -14" stroke="#8b3fd9" stroke-width="2.5" stroke-dasharray="3 2"/>${tx(14, 20, '襲奪前', '')}${tx(14, 48, '被襲奪河', 's')}${tx(84, 96, '襲奪河', 's')}</g><g transform="translate(150 0)"><rect x="6" y="6" width="140" height="108" rx="8" fill="#fff"/><path d="M14 30 Q50 24 74 30 Q76 60 78 108" stroke="#2d7fb0" stroke-width="4" fill="none"/><path d="M100 32 Q120 31 140 32" stroke="#2d7fb0" stroke-width="2" fill="none"/><path d="M78 30 L100 32" stroke="#b39a5e" stroke-width="3" stroke-dasharray="3 2"/>${tx(14, 20, '襲奪後', '')}${tx(58, 50, '襲奪灣', 's')}${tx(78, 24, '風口', 's')}${tx(100, 46, '斷頭河', 's')}</g>`),
  helix: () => SV('0 0 300 120', `<rect width="300" height="120" fill="#eef4f6"/><path d="M10 30 L60 30 Q80 100 160 98 Q240 96 290 40 L290 30 L300 30 L300 120 L0 120 L0 30Z" fill="#9c8564"/><path d="M60 30 Q80 100 160 98 Q240 96 290 40" fill="#4a9cc8" opacity=".6"/><path d="M60 28 L290 34" stroke="#2d7fb0" stroke-width="2"/><path d="M220 50 A50 26 0 1 0 110 80" stroke="#fff" stroke-width="3" fill="none" marker-end="url(#aw2)"/>${tx(14, 22, '凹岸：水面略高、侵蝕', 's')}${tx(200, 26, '凸岸：堆積', 's')}${tx(120, 64, '橫向環流', 'w')}<path d="M60 30 l0 20" stroke="#f08a1c" stroke-width="4"/><path d="M262 60 l18 -12" stroke="#2fae6a" stroke-width="4"/><defs><marker id="aw2" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#fff"/></marker></defs>`),
  ox: () => SV('0 0 300 90', `<rect width="300" height="90" fill="#eef4f6"/>${[0, 1, 2, 3].map(i => { const x = 6 + i * 74, a = [12, 20, 26, 26][i], neck = [14, 8, 3, 0][i]; return `<g transform="translate(${x} 0)"><rect width="68" height="86" y="2" rx="6" fill="#fff"/>${i < 3 ? `<path d="M2 70 C 20 70, ${34 - neck} ${70 - a}, ${34 - neck} ${44 - a}, C ${34 - neck} ${16 - a * .3}, ${34 + neck} ${16 - a * .3}, ${34 + neck} ${44 - a} C ${34 + neck} ${70 - a}, 48 70, 66 70" stroke="#2d7fb0" stroke-width="3.5" fill="none"/>` : `<path d="M2 70 L66 70" stroke="#2d7fb0" stroke-width="3.5"/><path d="M30 60 C 30 30, 24 8, 34 8 C 44 8, 38 30, 38 60" stroke="#3f8a86" stroke-width="3.5" fill="none"/>`}${tx(4, 84, ['河彎發展', '曲流頸變窄', '洪水沖開', '牛軛湖'][i], 's')}</g>`; }).join('')}`),
  ev: (t) => SV('0 0 300 100', `<rect width="300" height="100" fill="#eef4f6"/>${[0, .5, 1].map((s, i) => { const x = 6 + i * 98, on = Math.abs(t - s) < .26; const fw = 4 + s * 50, k = 1 - s * .65; return `<g opacity="${on ? 1 : .45}"><rect x="${x}" y="4" width="90" height="90" rx="6" fill="#fff" stroke="${on ? '#1f6f58' : '#ddd'}"/><path d="M${x + 2} ${20 + s * 30} L${x + 45 - fw / 2} ${70 - (1 - k) * 10} L${x + 45 + fw / 2} ${70 - (1 - k) * 10} L${x + 88} ${20 + s * 30} L${x + 88} 92 L${x + 2} 92Z" fill="#b39a74"/><rect x="${x + 41}" y="${66 - (1 - k) * 10}" width="8" height="4" fill="#2d7fb0"/>${tx(x + 8, 18, ['幼年：V 形谷', '壯年：谷底拓寬', '老年：寬谷'][i], 's')}</g>`; }).join('')}`),
  base: () => SV('0 0 300 120', `<rect width="300" height="120" fill="#eef4f6"/><path d="M6 14 Q50 22 90 44 L92 60 Q140 70 170 72 L200 72 Q240 86 294 98 L294 120 L6 120Z" fill="#c9b48c"/><path d="M6 14 Q50 22 90 44 L92 60 Q140 70 170 72 L200 72 Q240 86 294 98" fill="none" stroke="#2d7fb0" stroke-width="3"/><rect x="170" y="62" width="30" height="10" fill="#4a9cc8"/><line x1="0" x2="300" y1="100" y2="100" stroke="#2f5fd0" stroke-dasharray="5 3"/><line x1="40" x2="130" y1="60" y2="60" stroke="#8b3fd9" stroke-dasharray="3 3"/><rect x="196" y="58" width="5" height="16" fill="#ddd" stroke="#888"/>${tx(96, 40, '硬岩瀑布：局部基準面', 's')}${tx(150, 56, '水庫：人工局部基準面', 's')}${tx(160, 114, '海平面：終極侵蝕基準面', 's')}`),
  knick: (tau, drop) => { const fx = 290 - tau * 200, y0 = drop < 0 ? 104 : 92; return SV('0 0 300 120', `<rect width="300" height="120" fill="#eef4f6"/><path d="M8 18 Q90 60 180 86 Q240 96 292 98" fill="none" stroke="#9c8a70" stroke-width="2" stroke-dasharray="4 3"/><path d="M8 18 Q90 60 ${Math.min(180, fx)} ${Math.min(86, 18 + (fx - 8) * .4)} L${fx} ${drop < 0 ? 96 - (290 - fx) * .0 : 90} L292 ${y0}" fill="none" stroke="#2d7fb0" stroke-width="3"/><line x1="0" x2="300" y1="${y0 + 2}" y2="${y0 + 2}" stroke="#2f5fd0" stroke-dasharray="5 3"/>${drop < 0 ? `<circle cx="${fx}" cy="${Math.min(90, 18 + (fx - 8) * .4)}" r="4" fill="#d63a2f"/>${tx(fx - 40, 80, '遷急點', 's')}<path d="M${fx - 4} 70 h-30" stroke="#8b3fd9" stroke-width="2.5" marker-end="url(#ak)"/>` : ''}${tx(8, 114, drop < 0 ? '虛線：原河床縱剖面；藍線：下切中的河床' : '基準面上升：河床淤高、坡度變緩', 's')}<defs><marker id="ak" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#8b3fd9"/></marker></defs>`); },
  terr: () => SV('0 0 300 110', `<rect width="300" height="110" fill="#eef4f6"/><path d="M0 22 L60 22 L72 50 L110 50 L120 80 L140 80 L146 92 L156 92 L162 80 L182 80 L192 50 L232 50 L244 22 L300 22 L300 110 L0 110Z" fill="#b39a74"/><path d="M0 22 L60 22 M72 50 L110 50 M120 80 L140 80 M162 80 L182 80 M192 50 L232 50 M244 22 L300 22" stroke="#5a8a2f" stroke-width="3"/><rect x="146" y="86" width="10" height="6" fill="#2d7fb0"/>${tx(4, 16, '高位河階（較老）', 's')}${tx(196, 44, '低位河階', 's')}${tx(70, 74, '河階崖', 's')}${tx(118, 104, '現今河道與氾濫平原', 's w')}`),
};

/* ---------- 右側面板 ---------- */
const lg = (arr) => `<div class="lg">${arr.map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('')}</div>`;
const LG_ALL = [['#8b3fd9', '向源侵蝕：向源頭'], ['#d63a2f', '下蝕：向下'], ['#f08a1c', '側蝕：向兩岸'], ['#2fae6a', '堆積'], ['#2f5fd0', '侵蝕基準面']];
const PANELS = {
  ov: () => `<h3>上、中、下游比較</h3>${FIG.profile()}<table class="tb"><tr><th></th><th>上游</th><th>中游</th><th>下游</th></tr>
   <tr><td>坡度・流速</td><td>陡・急</td><td>漸緩</td><td>緩・慢</td></tr><tr><td>主要作用</td><td>下蝕、向源</td><td>側蝕增強</td><td>側蝕、堆積</td></tr>
   <tr><td>河谷</td><td>V 形谷</td><td>谷底展寬</td><td>寬廣平原</td></tr><tr><td>代表地形</td><td>峽谷、瀑布</td><td>曲流、河階</td><td>氾濫平原、三角洲</td></tr></table>
   <p class="sm">點選工具列「侵蝕」疊加各作用位置：</p>${lg(LG_ALL.slice(0, 4))}
   <div class="grid2" style="margin-top:10px">${CH.slice(1).map((c, i) => `<button class="tile" data-go="${i + 1}"><b>${String(i + 2).padStart(2, '0')}</b>${c.name}<small>${c.sub}</small></button>`).join('')}</div>`,
  dc: () => `<h3>下蝕的成因：能量與切岩機制</h3>${FIG.mech(WORLDS.vvalley.P.mode)}<div class="kv"><span>當前聚焦機制</span><b>${['落差勢能驅動・磨蝕為主、沖刷與溶蝕協同', '水力沖刷：急流沖擊、掏挖裂隙', '磨蝕：礫石跳躍撞擊、刮磨河床', '溶蝕：溶解可溶礦物（石灰岩區明顯）'][WORLDS.vvalley.P.mode]}</b></div><div class="kv"><span>影響下蝕強弱</span><b>坡度、流量、挾帶礫石、岩性</b></div>${lg([['#d63a2f', '下蝕：向下'], ['#c2452f', '跳躍的礫石'], ['#ffffff', '白浪：急流'], ['#7b5fd0', '溶解物質']])}`,
  dc2: () => `<h3>下切加深與谷坡後退</h3><div id="vfig">${FIG.vcut(WORLDS.vvalley.P.cut)}</div><div class="kv"><span>下蝕</span><b>河床向下切深</b></div><div class="kv"><span>坡地作用</span><b>谷坡崩落、滑落，岩屑落入河道</b></div><div class="kv"><span>搬運</span><b>急流把岩屑帶往下游</b></div>${lg([['#d63a2f', '下蝕'], ['#8a5a2b', '谷坡崩落方向']])}`,
  dc3: () => `<h3>V 形谷的特徵</h3>${FIG.vcut(1)}<table class="tb"><tr><th>項目</th><th>特徵</th></tr><tr><td>橫剖面</td><td>V 字形，谷深而窄</td></tr><tr><td>谷坡</td><td>陡峭，常見崩塌</td></tr><tr><td>河床</td><td>巨礫、急流、瀑布</td></tr><tr><td>分布</td><td>河流上游、地殼抬升區</td></tr></table><p class="sm">剖面顏色：地表草皮、土壤、碎石層與基岩。可在工具列「剖切」開關剖面。</p>`,
  hd: () => `<h3>瀑布後退的機制</h3>${FIG.fall()}<div class="kv"><span>瀑布位置</span><b id="fpos">—</b></div><div class="kv"><span>峽谷長度</span><b id="glen">—</b></div><p class="sm">瀑布越向上游後退，下游留下的峽谷越長；河谷也因此向源頭延伸。</p>${lg([['#8b3fd9', '向源侵蝕：指向上游']])}`,
  cap: () => `<h3>河川襲奪的過程</h3>${FIG.cap()}<div class="kv"><span>目前階段</span><b id="cstage">—</b></div><p class="sm">襲奪的條件：兩河相鄰、分水嶺狹窄；一河位置低、坡度陡、侵蝕力強，向源侵蝕快。</p>`,
  cap2: () => `<h3>襲奪後的地形</h3>${FIG.cap()}<table class="tb"><tr><th>地形</th><th>特徵</th></tr><tr><td>襲奪灣</td><td>河道急轉彎</td></tr><tr><td>風口</td><td>無水的乾谷鞍部</td></tr><tr><td>斷頭河</td><td>上游被奪、谷大水小</td></tr></table><p class="sm">台灣實例：蘭陽溪上游向源侵蝕，奪取大甲溪上游，兩河之間的思源埡口即為風口。</p>`,
  lt: () => `<h3>彎道環流：凹凸岸與侵蝕堆積</h3>${FIG.helix()}<div class="kv"><span>判讀法則</span><b>以陸地為參照：陸地凹進為凹岸（蝕）、凸出為凸岸（積）</b></div><div class="kv"><span>河床剖面</span><b>靠凹岸深、靠凸岸淺</b></div><div class="kv"><span>人地關係</span><b>凹岸水深適合港口、取水口；凸岸沙洲適合農耕</b></div>${lg([['#ffffff', '水流（含橫向環流）'], ['#f08a1c', '凹岸侵蝕'], ['#2fae6a', '凸岸堆積']])}`,
  lt2: () => `<h3>曲流發育</h3>${FIG.ox()}<div class="kv"><span>彎曲度</span><b id="sinu">—</b></div><p class="sm">彎曲度＝河道長度 ÷ 兩端直線距離；大於 1.5 通常稱為曲流。</p>${lg([['#f08a1c', '凹岸侵蝕'], ['#2fae6a', '凸岸堆積']])}`,
  ox: () => `<h3>牛軛湖的形成</h3>${FIG.ox()}<div class="kv"><span>目前階段</span><b id="ostage">—</b></div><p class="sm">截彎取直後河道變短、坡度變陡，流速加快；舊河道成為牛軛湖，最後淤積成沼澤。</p>`,
  mc: () => `<h3>曲流發育的條件</h3><table class="tb"><tr><th>條件</th><th>說明</th></tr><tr><td>坡度平緩</td><td>下蝕弱，能量轉向兩岸</td></tr><tr><td>河岸鬆軟</td><td>沖積物易被侵蝕</td></tr><tr><td>流量變化</td><td>洪水期侵蝕、枯水期堆積</td></tr><tr><td>沉積物多</td><td>凸岸堆積邊灘</td></tr></table>${FIG.helix()}`,
  ev: () => `<h3>河谷演變的三個階段</h3><div id="evfig">${FIG.ev(WORLDS.evolve.P.t)}</div><table class="tb"><tr><th></th><th>幼年</th><th>壯年</th><th>老年</th></tr><tr><td>主要作用</td><td>下蝕</td><td>下蝕＋側蝕</td><td>側蝕・堆積</td></tr><tr><td>河谷</td><td>V 形谷</td><td>谷底拓寬</td><td>寬廣谷地</td></tr><tr><td>河道</td><td>急流、瀑布</td><td>曲流出現</td><td>曲流發達</td></tr></table><p class="sm">方塊前緣即河谷橫剖面。這是理想化的模式，實際河流會因抬升、基準面變化而「回春」。</p>`,
  bl: () => `<h3>侵蝕基準面：終極與局部</h3>${FIG.base()}<div class="kv"><span>當前聚焦</span><b id="bfocus">${['海平面（終極）＋硬岩瀑布／水庫（局部）', '海平面：入海河流的終極基準面', '硬岩瀑布：上游河段的局部基準面', '水庫大壩：人工局部基準面'][UI.miniV ?? 0]}</b></div><div class="kv"><span>地貌響應</span><b>基準面一旦升降，就引發河流的下切或堆積重新調整</b></div>${lg([['#2f5fd0', '侵蝕基準面'], ['#d63a2f', '下蝕'], ['#2fae6a', '堆積']])}`,
  bl2: () => `<h3>基準面下降：遷急點上移</h3><div id="kfig">${FIG.knick(WORLDS.basin.P.tau, -1)}</div><div class="kv"><span>海平面變化</span><b>下降 ${Math.abs(WORLDS.basin.P.sea * 15).toFixed(0)} 公尺（示意）</b></div><div class="kv"><span>結果</span><b>河流下切、河階、嵌入曲流</b></div>`,
  bl3: () => `<h3>基準面上升：河道淤積</h3>${FIG.knick(1, 1)}<div class="kv"><span>海平面變化</span><b>上升 ${(WORLDS.basin.P.sea * 15).toFixed(0)} 公尺（示意）</b></div><div class="kv"><span>結果</span><b>坡度變緩、河道淤高、河口低地被淹沒</b></div>`,
  tr: () => `<h3>河階與嵌入曲流</h3>${FIG.terr()}<div class="kv"><span>目前階段</span><b id="tstage">—</b></div><p class="sm">台灣位於板塊交界，地殼抬升快，河階與嵌入曲流十分常見，例如大漢溪、荖濃溪、卑南溪沿岸。</p>`,
  tr2: () => `<h3>河階上的土地利用</h3>${FIG.terr()}<table class="tb"><tr><th>條件</th><th>對人類活動的意義</th></tr><tr><td>階面平坦</td><td>適合聚落、農田、道路</td></tr><tr><td>地勢較高</td><td>不易淹水</td></tr><tr><td>離河面高</td><td>取水需開圳或抽水</td></tr><tr><td>河階崖陡</td><td>注意崩塌，常保留林地</td></tr></table>`,
  ex: () => {
    const w = WORLDS.basin, e = w.P.ex, I = w.intens();
    const bar = (v, c) => `<i><b style="width:${(v * 100).toFixed(0)}%;background:${c}"></b></i>`;
    const block = (k, n) => `<div class="exb"><b>${n}</b>${[['down', '下蝕', '#d63a2f'], ['side', '側蝕', '#f08a1c'], ['head', '向源', '#8b3fd9'], ['dep', '堆積', '#2fae6a']].map(([kk, t, c]) => `<div class="rb"><em>${t}</em>${bar(I[k][kk], c)}</div>`).join('')}</div>`;
    const S = (k, t, a, b) => `<label class="rg"><span>${t} <output>${Math.round(e[k] * 100)}</output></span><input type="range" min="0" max="1" step=".01" value="${e[k]}" data-ex="${k}"><em><span>${a}</span><span>${b}</span></em></label>`;
    return `<h3>全流域綜合探究：六因素與工程情境</h3><div class="exg">${block('up', '上游河段')}${block('mid', '中游河段')}${block('low', '下游河口')}</div>
    <p class="sm">自然情境（一鍵套用）</p><div class="mini">${[['nat', '自然基準'], ['flood', '豪雨洪水'], ['mine', '河道採砂'], ['drop', '基準面下降']].map(([k, t]) => `<button data-sc="${k}" class="${UI.scen === k ? 'on' : ''}">${t}</button>`).join('')}</div>
    <p class="sm">人為工程</p><div class="mini"><button data-dam="0" class="${!w.P.dam ? 'on' : ''}">無水庫・自然河道</button><button data-dam="1" class="${w.P.dam ? 'on' : ''}">興建水庫・攔沙</button></div>
    <div class="exs">${S('Q', '流量', '少', '多')}${S('S', '坡降（落差）', '緩', '陡')}${S('Sed', '上游來沙', '少', '多')}${S('Veg', '植被覆蓋率', '低', '高')}${S('Base', '侵蝕基準面', '低', '高')}${S('Rock', '岩性（抗蝕性）', '軟', '硬')}</div>
    <div class="kv"><span>上游與河道</span><b id="exu"></b></div><div class="kv"><span>中下游響應</span><b id="exl"></b></div>${lg(LG_ALL.slice(0, 4))}`;
  },
  quiz: () => `<h3>隨堂自測</h3><p class="sm">共 ${QUIZ.length} 題，題目順序隨機。</p><button class="btn" id="qopen">開始測驗</button>`,
};
const SCEN = { nat: { Q: .65, S: .55, Sed: .28, Veg: .7, Base: .5, Rock: .45 }, flood: { Q: .98, S: .55, Sed: .75, Veg: .55, Base: .5, Rock: .45 }, mine: { Q: .6, S: .55, Sed: .05, Veg: .7, Base: .5, Rock: .45 }, drop: { Q: .65, S: .7, Sed: .28, Veg: .7, Base: .08, Rock: .45 } };
function exText() {
  const I = WORLDS.basin.intens(), w = WORLDS.basin;
  const u = I.up.down > .6 ? '下切加深中・向源侵蝕旺盛' : I.up.down > .4 ? '穩定下切' : '下切趨緩、河床淤積';
  const l = (I.low.dep > .55 ? '堆積旺盛・三角洲外伸' : I.low.dep < .25 ? '缺沙・河床刷深、海岸後退' : '堆積與侵蝕平衡') + (I.low.side > .6 ? '・側蝕擺動' : '') + (w.P.dam ? '・壩下清水沖刷' : '');
  const a = $('#exu'), b = $('#exl'); if (a) a.textContent = u; if (b) b.textContent = l;
}

/* ---------- 底部：機制切換（mini） ---------- */
const MINIS = {
  mech: { items: ['總覽・三合力', '① 水力沖刷', '② 磨蝕', '③ 溶蝕'], get: () => WORLDS.vvalley.P.mode, set: i => { WORLDS.vvalley.P.mode = i; renderPanel(); const C = [[[3, 34, -66], [0, 10, 6]], [[6, 12, 10], [1, 8, -2]], [[7, 12, 2], [1, 8.5, -8]], [[-6, 11, 6], [1, 8, -3]]]; flyTo(...C[i], 1.3); } },
  base: { items: ['全流域對照', '終極・海平面', '局部・硬岩瀑布', '人工・水庫大壩'], get: () => UI.miniV ?? 0, set: i => { UI.miniV = i; const w = WORLDS.basin, R = w.R; let c; if (i === 0) c = w.cams.全流域; else if (i === 1) c = w.cams.河口; else { const a = R.at(w.sU(i === 2 ? w.uf : w.ud)); c = [[a.x + 18, w.wl(i === 2 ? w.uf : w.ud) + 16, a.z + 22], [a.x, w.wl(i === 2 ? w.uf : w.ud), a.z]]; } flyTo(c[0], c[1], 1.5); renderPanel(); } },
};
function renderMini() {
  const k = cur().mini, el = $('#mini');
  if (!k) { el.hidden = true; return; }
  const M = MINIS[k], v = M.get(); el.hidden = false;
  el.innerHTML = M.items.map((t, i) => `<button class="${i === v ? 'on' : ''}" data-i="${i}">${t}</button>`).join('');
  el.querySelectorAll('button').forEach(b => b.onclick = () => { M.set(+b.dataset.i); renderMini(); });
}

/* ---------- 底部滑桿 ---------- */
let applyPending = new Set();
const reapply = id => applyPending.add(id);
const SLIDERS = {
  vcut: { label: '下蝕時間', min: 0, max: 1, step: .01, dur: 10, play: true, get: () => WORLDS.vvalley.P.cut, set: v => { WORLDS.vvalley.P.cut = v; reapply('vvalley'); const f = $('#vfig'); if (f) f.innerHTML = FIG.vcut(v); }, fmt: v => v < .3 ? '淺谷' : v < .7 ? '下切加深' : '深切 V 形谷' },
  fall: { label: '後退時間', min: 0, max: 1, step: .005, dur: 12, play: true, get: () => WORLDS.falls.P.t, set: v => { WORLDS.falls.P.t = v; reapply('falls'); }, fmt: v => `約 ${Math.round(v * 12)} 千年` },
  cap: { label: '襲奪過程', min: 0, max: 1, step: .005, dur: 12, play: true, get: () => WORLDS.capture.P.t, set: v => { WORLDS.capture.P.t = v; reapply('capture'); }, fmt: v => v < .3 ? '向源侵蝕' : v < .62 ? '逼近分水嶺' : '襲奪完成' },
  mea: { label: '曲流發育', min: 0, max: 1, step: .005, dur: 14, play: true, get: () => WORLDS.meander.P.t, set: v => { WORLDS.meander.P.t = v; reapply('meander'); }, fmt: v => v < .3 ? '微彎河道' : v < .65 ? '曲流發育' : v < .8 ? '曲流頸變窄' : v < .9 ? '截彎取直' : '牛軛湖淤積' },
  evo: { label: '河谷演變', min: 0, max: 1, step: .005, dur: 12, play: true, get: () => WORLDS.evolve.P.t, set: v => { WORLDS.evolve.P.t = v; reapply('evolve'); const f = $('#evfig'); if (f) f.innerHTML = FIG.ev(v); }, fmt: v => v < .33 ? '幼年期' : v < .7 ? '壯年期' : '老年期' },
  knick: { label: '調整時間', min: 0, max: 1, step: .005, dur: 10, play: true, get: () => WORLDS.basin.P.tau, set: v => { WORLDS.basin.P.tau = v; reapply('basin'); const f = $('#kfig'); if (f) f.innerHTML = FIG.knick(v, -1); }, fmt: v => v < .2 ? '基準面剛改變' : v < .6 ? '向上游推進' : '影響到中游' },
  up: { label: '地殼抬升', min: 0, max: 1, step: .005, dur: 14, play: true, get: () => WORLDS.terrace.P.U, set: v => { WORLDS.terrace.P.U = v; reapply('terrace'); }, fmt: v => v < .05 ? '平原上的曲流' : v < .45 ? '第一次抬升・下切' : v < .52 ? '側蝕形成新平原' : v < .9 ? '第二次抬升・下切' : '兩級河階' },
  long: { label: '長期演化', min: 0, max: 1, step: .005, dur: 12, play: true, get: () => WORLDS.basin.P.T, set: v => { WORLDS.basin.P.T = v; reapply('basin'); }, fmt: v => `約 ${Math.round(v * 10)} 千年` },
};
function stageText() {
  const f = $('#fpos'); if (f && WORLDS.falls.built) { const w = WORLDS.falls; f.textContent = `已後退 ${Math.round((24 - w.zk) * 15)} 公尺（示意）`; $('#glen').textContent = `${Math.round((50 - w.zk) * 15)} 公尺（示意）`; }
  const c = $('#cstage'); if (c) { const t = WORLDS.capture.P.t; c.textContent = t < .3 ? '襲奪河谷頭向源侵蝕' : t < .62 ? '谷頭逼近分水嶺' : '切穿分水嶺，襲奪完成'; }
  const s = $('#sinu'); if (s && WORLDS.meander.built) { const R = WORLDS.meander.RM; let L = 0, a = null; for (let x = -40; x <= 40; x += 1) { } const p0 = R.at(0), clipL = (() => { let l = 0, prev = null; for (let ss = 0; ss <= R.L; ss += .5) { const p = R.at(ss); if (Math.abs(p.x) <= 40) { if (prev) l += Math.hypot(p.x - prev.x, p.z - prev.z); prev = p; } } return l; })(); s.textContent = (clipL / 80).toFixed(2); }
  const o = $('#ostage'); if (o) { const t = WORLDS.meander.P.t; o.textContent = t < .65 ? '河彎發展' : t < .8 ? '曲流頸變窄' : t < .9 ? '截彎取直，牛軛湖形成' : '牛軛湖逐漸淤積'; }
  const ts = $('#tstage'); if (ts) { const U = WORLDS.terrace.P.U; ts.textContent = U < .05 ? '平原上的自由曲流' : U < .45 ? '抬升・沿曲流下切（嵌入曲流）' : U < .52 ? '側蝕拓寬，形成新氾濫平原' : U < .9 ? '再次抬升下切' : '形成兩級河階'; }
  exText();
}

/* ---------- 自測題 ---------- */
const QUIZ = [
  { q: '河流上游常形成 V 形谷，主要是因為哪一種作用最旺盛？', o: ['側蝕', '下蝕', '堆積', '風蝕'], a: 1, e: '上游坡陡流急，能量集中向下，以下蝕為主。' },
  { q: '下列哪一種作用是河流下蝕基岩河床的「主力」？', o: ['溶蝕', '磨蝕：水流挾帶的礫石刮磨河床', '風化', '凍融'], a: 1, e: '礫石在河床跳躍、滾動，如砂紙般刮磨基岩，是下蝕的主要方式。' },
  { q: '河流彎道處，哪一岸受到侵蝕？', o: ['凸岸（滑走坡）', '凹岸（攻擊坡）', '兩岸同樣侵蝕', '兩岸都只有堆積'], a: 1, e: '表層水流因慣性沖向凹岸，凹岸水深流急而受侵蝕；凸岸水淺流緩而堆積。', fig: FIG.helix() },
  { q: '若要在河彎處選址興建港口，較適合的位置是？', o: ['凸岸，因為沙洲平坦', '凹岸，因為水深', '河道正中央', '牛軛湖內'], a: 1, e: '凹岸水深，船隻容易停靠；凸岸泥沙淤積、水淺。' },
  { q: '牛軛湖是如何形成的？', o: ['冰河刨蝕', '曲流頸被沖開、河道截彎取直後留下的舊河道', '斷層陷落', '火山口積水'], a: 1, e: '河彎發展到曲流頸被洪水沖開，舊河道兩端淤塞成牛軛湖。', fig: FIG.ox() },
  { q: '瀑布不斷向上游後退，屬於哪一種侵蝕？', o: ['向源侵蝕', '側蝕', '堆積作用', '海蝕'], a: 0, e: '陡坎向源頭方向後退、河谷向上游延長，屬於向源侵蝕。', fig: FIG.fall() },
  { q: '河川襲奪後，被奪去上游、谷大水小的下游河段稱為？', o: ['襲奪灣', '風口', '斷頭河', '牛軛湖'], a: 2, e: '被奪去上游的河段水量大減，稱為斷頭河。', fig: FIG.cap() },
  { q: '台灣的思源埡口是因為哪一種作用形成的「風口」？', o: ['蘭陽溪向源侵蝕襲奪大甲溪上游', '冰河侵蝕', '海浪侵蝕', '風力吹蝕'], a: 0, e: '蘭陽溪向源侵蝕切穿分水嶺，奪取大甲溪上游，留下無水的乾谷鞍部（風口）。' },
  { q: '入海河流的「終極侵蝕基準面」是？', o: ['湖面', '硬岩瀑布頂', '海平面', '水庫水面'], a: 2, e: '河流下蝕不能低於海平面；湖泊、硬岩、水庫則是局部侵蝕基準面。' },
  { q: '地殼抬升使河流重新下切，原本的氾濫平原被留在兩側高處，這種地形是？', o: ['三角洲', '河階', '沖積扇', '自然堤'], a: 1, e: '下切後留在兩側的舊氾濫平原稱為河階，越高的河階越老。', fig: FIG.terr() },
  { q: '興建水庫後，壩下游河道最可能出現的變化是？', o: ['泥沙增加、河床淤高', '缺少泥沙、河床受清水沖刷而下切', '河流變成牛軛湖', '海平面下降'], a: 1, e: '泥沙被攔在水庫內，下游河水含沙少、侵蝕力增強，河床刷深，河口海岸也可能後退。' },
  { q: '河谷由幼年期發展到老年期，下列變化何者正確？', o: ['谷地越來越窄', '下蝕越來越強', '谷底拓寬、側蝕與堆積增強', '瀑布越來越多'], a: 2, e: '幼年期以下蝕為主（V 形谷），之後側蝕增強，谷底拓寬成寬廣谷地。', fig: FIG.ev(.5) },
];
/* ================= 第一章「總覽」：一條河、三個方向、沿河飛行、動力與搬運 ================= */
const FLC = { down: 0xd63a2f, lat: 0xf08a1c, head: 0x8b3fd9, dep: 0x1fae8f, mouth: 0x2fae6a };
function arrowOnTop(color, r = .2) { const m = arrowMesh(color, 3, r); m.material.depthTest = false; m.material.transparent = true; m.material.opacity = .96; m.renderOrder = 20; m.visible = false; return m; }
const LV = v => v > .75 ? '強' : v > .5 ? '較強' : v > .28 ? '較弱' : '弱';

/* ---------- 各河段的作用強度（0~1，示意） ---------- */
function flyIntens(u) {
  const w = WORLDS.basin, uf = w.uf ?? .12;
  const vel = clamp(.95 - .72 * Math.pow(u, .7), .14, 1) + .08 * Math.exp(-(((u - uf) / .03) ** 2));
  const down = clamp(1 - 1.15 * Math.pow(u, .75), .04, 1);
  const side = clamp(.14 + .78 * sstep(.04, .62, u), 0, 1);
  const head = clamp(Math.max(Math.exp(-u / .05), .92 * Math.exp(-(((u - uf) / .028) ** 2))), 0, 1);
  const dep = clamp(.04 + .7 * sstep(.4, 1, u) + .2 * sstep(.93, 1, u), 0, 1);
  return { vel, down, side, head, dep };
}

/* ---------- 3D 箭頭（三個方向、沿河飛行） ---------- */
function ovExtras(w) {
  const g = w.ovx = new THREE.Group(); w.scene.add(g);
  w.dirA = { down: arrowOnTop(FLC.down, .17), head: arrowOnTop(FLC.head, .17), latL: arrowOnTop(FLC.lat, .15), latR: arrowOnTop(FLC.lat, .15) };
  w.flyA = { down: arrowOnTop(FLC.down, .15), out: arrowOnTop(FLC.lat, .14), inn: arrowOnTop(FLC.dep, .14), head: arrowOnTop(FLC.head, .14), mouth: arrowOnTop(FLC.mouth, .16) };
  Object.values(w.dirA).forEach(m => g.add(m)); Object.values(w.flyA).forEach(m => g.add(m));
  w.P.fly = 0; w.P.flyEro = true; w.P.flyLock = true; w.P.reach = 0;
  w.flyPos = {};
  // 標籤：三個方向
  const hid = V(0, -99, 0), on = k => cur().k === k;
  addLabel('basin', () => on('ov2') && w.dirP ? w.dirP.head : hid, '溯源侵蝕：向源頭，使河谷伸長', '河床陡坎（瀑布、河源）處水流沖刷最強，侵蝕不斷往上游推進，河谷向源頭延伸。', ['ov2'], 'c-head');
  addLabel('basin', () => on('ov2') && w.dirP ? w.dirP.down : hid, '下蝕：向下，使河床加深', '流水挾帶礫石沖刷、磨蝕河床，使河床不斷加深。上游坡陡流急，下蝕最強。', ['ov2'], 'c-down');
  addLabel('basin', () => on('ov2') && w.dirP ? w.dirP.lat : hid, '側蝕：向兩岸，使河谷展寬', '流水沖刷兩岸，使河岸後退、河谷展寬；河道彎曲處的凹岸側蝕最明顯。', ['ov2'], 'c-lat');
  // 標籤：沿河飛行（跟著箭頭移動）
  const fp = k => () => (on('ov3') && w.P.flyEro && w.flyPos[k]) ? w.flyPos[k] : hid;
  addLabel('basin', fp('down'), '下蝕', '向下侵蝕，使河床加深。箭頭越長，下蝕越強。', ['ov3'], 'c-down');
  addLabel('basin', fp('out'), '凹岸・側蝕', '河道彎曲處，水流沖向外側的凹岸，使河岸後退。', ['ov3'], 'c-lat');
  addLabel('basin', fp('inn'), '凸岸・堆積', '彎道內側的凸岸水流較緩，泥沙堆積成邊灘（點沙壩）。', ['ov3'], 'c-dep');
  addLabel('basin', fp('head'), '溯源侵蝕', '河源與瀑布處，侵蝕向上游推進。', ['ov3'], 'c-head');
  addLabel('basin', fp('mouth'), '河口・堆積', '河流入海，流速驟減，泥沙大量堆積。', ['ov3'], 'c-dep');
  // 標籤：動力與搬運
  addLabel('basin', () => { if (!on('ov4')) return hid; const r = DYN.R[w.P.reach], a = w.R.at(w.sU(r.u)); return V(a.x, w.wl(r.u) + 3.2, a.z); }, () => { const m = dynModel(w.P.reach); return `流速 ${m.v.toFixed(1)} m/s・${m.resp}`; }, '依目前的流量、坡降與含沙量計算的示意流速，以及河床泥沙的反應。', ['ov4'], 'c-dyn');
}
function dirLayout(w) {
  const R = w.R, sf = w.sU(w.uf), a = R.at(sf), yf = w.wl(w.uf - .01), L = w.land;
  const A = w.dirA;
  const lip = w.fall ? R.at(w.fall.lip) : a;
  // 溯源侵蝕：瀑布頂端指向上游
  const h0 = V(lip.x - lip.tx * .6, yf + .9, lip.z - lip.tz * .6), h1 = V(lip.x - lip.tx * 7.5, yf + 2.2, lip.z - lip.tz * 7.5);
  pointArrow(A.head, h0, h1);
  // 下蝕：瀑布下游河床
  const sd = sf + 7, b = R.at(sd), u = w.ub(b.x, b.z), yb = w.wl(u);
  pointArrow(A.down, V(b.x, yb + 7.5, b.z), V(b.x, yb + .25, b.z));
  // 側蝕：向兩岸
  const sl = sf + 12, c = R.at(sl), uc = w.ub(c.x, c.z), yc = w.wl(uc) + .9, hw = w.hw(uc);
  pointArrow(A.latL, V(c.x + c.nx * .3, yc, c.z + c.nz * .3), V(c.x + c.nx * (hw + 4.2), yc + .8, c.z + c.nz * (hw + 4.2)));
  pointArrow(A.latR, V(c.x - c.nx * .3, yc, c.z - c.nz * .3), V(c.x - c.nx * (hw + 4.2), yc + .8, c.z - c.nz * (hw + 4.2)));
  w.dirP = { head: h1.clone().add(V(0, 1, 0)), down: V(b.x, yb + 8.4, b.z), lat: V(c.x - c.nx * (hw + 4.6), yc + 1.6, c.z - c.nz * (hw + 4.6)) };
}
function flyLayout(w) {
  const R = w.R, f = w.P.fly, u = clamp(f, 0, 1), s = w.sU(Math.min(u, .995)); let a = R.at(s); const y = w.wl(u), I = flyIntens(u), F = w.flyA, hw = w.hw(u);
  const P = w.flyPos = {}, ero = w.P.flyEro;
  // 下蝕
  F.down.visible = ero && u < .95; if (F.down.visible) { const l = 1.4 + 4.2 * I.down; pointArrow(F.down, V(a.x, y + l + .3, a.z), V(a.x, y + .2, a.z)); P.down = V(a.x, y + l + 1.1, a.z); }
  // 凹岸・側蝕／凸岸・堆積（依彎曲方向）
  let kk = 0, ka = 0; for (let j = -8; j <= 8; j += 1) { const q = R.at(s + j).k; kk += q * (1 - Math.abs(j) / 9); if (Math.abs(q) > Math.abs(ka)) ka = q; }
  if (Math.abs(kk) < .02) kk = ka; if (kk) w._fk = Math.sign(kk); const outer = -(w._fk || 1);
  F.out.visible = ero && u < .95; F.inn.visible = ero && u > .1 && u < .95;
  { const bn = w.R.base.near(a.x, a.z), bx = -bn.tz, bz = bn.tx, sg = Math.sign(a.nx * bx + a.nz * bz) || 1; a = Object.assign({}, a, { nx: bx * sg, nz: bz * sg }); }
  if (F.out.visible) { const l = 1.2 + 2.6 * I.side, o = outer; const p0 = V(a.x + a.nx * o * .2, y + .7, a.z + a.nz * o * .2), p1 = V(a.x + a.nx * o * (hw + l), y + 1.2, a.z + a.nz * o * (hw + l)); pointArrow(F.out, p0, p1); P.out = p1.clone().add(V(0, 1, 0)); }
  if (F.inn.visible) { const l = 1.2 + 2.4 * I.dep, o = -outer; const p1 = V(a.x + a.nx * o * (hw + .6), y + .5, a.z + a.nz * o * (hw + .6)), p0 = V(a.x + a.nx * o * (hw + .6 + l), y + 1.1, a.z + a.nz * o * (hw + .6 + l)); pointArrow(F.inn, p0, p1); P.inn = p0.clone().add(V(0, 1, 0)); }
  // 溯源侵蝕：河源與瀑布附近
  F.head.visible = ero && I.head > .22; if (F.head.visible) { const l = 1.5 + 3.5 * I.head, o = hw + 1.2; const p0 = V(a.x + a.nx * o, y + 1.1, a.z + a.nz * o), p1 = V(a.x + a.nx * o - a.tx * l, y + 1.9, a.z + a.nz * o - a.tz * l); pointArrow(F.head, p0, p1); P.head = p1.clone().add(V(0, 1, 0)); }
  // 河口
  F.mouth.visible = ero && u > .95; if (F.mouth.visible) { const m = w.mouth || [a.x, a.z]; pointArrow(F.mouth, V(m[0], 6, m[1]), V(m[0], .6, m[1])); P.mouth = V(m[0], 6.8, m[1]); F.out.visible = F.inn.visible = false; delete P.out; delete P.inn; }
  if (!F.down.visible) delete P.down;
  // 鏡頭跟隨：沿主河道（平滑的基線）飛行
  if (w.P.flyLock && cur().k === 'ov3' && !fly) {
    const b = w.R.base.near(a.x, a.z), bs = b.s, bb = w.R.base.at(bs + 23), bt = w.R.base.at(bs - 7);
    const hy = y + 11 + 5 * (1 - u);
    camera.position.set(bb.x + bb.nx * 3, Math.max(hy, w.land.hAt(bb.x, bb.z) + 4), bb.z + bb.nz * 3);
    controls.target.set(bt.x, y + .5, bt.z);
    { const fx = bt.x - camera.position.x, fz = bt.z - camera.position.z, l = Math.hypot(fx, fz) || 1, rx = -fz / l * 4.5, rz = fx / l * 4.5; camera.position.x += rx; camera.position.z += rz; controls.target.x += rx; controls.target.z += rz; }
  }
  const pn = $('#flyp'); if (pn) updFlyPanel();
}
function flyCam(w) { const s0 = w.sU(0), a = w.R.at(s0), b = w.R.base.near(a.x, a.z), bb = w.R.base.at(b.s + 23), bt = w.R.base.at(b.s - 7), y = w.wl(0); return [[bb.x + bb.nx * 3, y + 16, bb.z + bb.nz * 3], [bt.x, y + .5, bt.z]]; }
function ovUpdate(w) {
  const k = cur().k;
  const dirOn = k === 'ov2', flyOn = k === 'ov3';
  Object.values(w.dirA).forEach(m => m.visible = dirOn);
  if (dirOn && !w.dirP) dirLayout(w);
  if (!flyOn) Object.values(w.flyA).forEach(m => m.visible = false);
  else flyLayout(w);
  if (k === 'ov4') { const m = dynModel(w.P.reach); w.fm.uniforms.uSpeed.value = .45 + m.v * .4; w.fm.uniforms.uTurb.value = clamp(DYN.R[w.P.reach].Sed / 100 * .7, 0, .7); }
  else if (w.fm.uniforms.uSpeed.value !== 1) { w.fm.uniforms.uSpeed.value = 1; }
  w.divM.visible = w.hrM.visible || true;
}

/* ---------- 動力與搬運：流量、坡降、含沙量 → 流速、動能、搬運 ---------- */
const DYN = {
  R: [
    { k: '上游・峽谷急流', u: .07, Q: 85, S: 30, Sed: 15, d0: { Q: 85, S: 30, Sed: 15 } },
    { k: '中游・穩定搬運', u: .46, Q: 65, S: 5, Sed: 42, d0: { Q: 65, S: 5, Sed: 42 } },
    { k: '下游・平緩堆積', u: .82, Q: 52, S: .4, Sed: 82, d0: { Q: 52, S: .4, Sed: 82 } },
  ],
};
function dynModel(i) {
  const r = DYN.R[i], v = .86 * Math.pow(r.Q / 50, .45) * Math.pow(Math.max(r.S, .05), .35);
  const E = r.Q * Math.pow(v, 1.5) / 5.8, cost = E * r.Sed / 100 * .5, net = Math.max(0, E - cost);
  const resp = v >= 2.5 ? '強侵蝕・連巨石也被沖起' : v >= 1.2 ? '搬運為主・礫石滾動、細粒懸浮' : v >= .75 ? '侵蝕減弱・礫石停積、沙泥續行' : '泥沙沉積・沙洲與河口堆積';
  return { v, E, cost, net, resp };
}
const HJ = {
  ero: [[-3, .45], [-2.5, .26], [-2, .02], [-1.5, -.32], [-1, -.58], [-.5, -.7], [0, -.56], [.5, -.3], [1, .04], [1.5, .34], [2, .64]],
  dep: [[-2.15, -2], [-1.5, -1.62], [-1, -1.24], [-.5, -.9], [0, -.64], [.5, -.42], [1, -.16], [1.5, .12], [2, .42]],
  at(c, x) { for (let i = 0; i < c.length - 1; i++) if (x <= c[i + 1][0]) { const t = (x - c[i][0]) / (c[i + 1][0] - c[i][0]); return lerp(c[i][1], c[i + 1][1], clamp(t, 0, 1)); } return c[c.length - 1][1]; },
  G: [['黏土', -2.6], ['粉沙', -1.55], ['沙', -.45], ['礫石', .75], ['巨石', 1.8]],
};
function hjSVG(i) {
  const m = dynModel(i), X = lg => 34 + (lg + 3) / 5 * 182, Y = lv => 118 - (lv + 2) / 3 * 104, lv = Math.log10(Math.max(m.v, .011));
  const path = c => c.map((p, j) => `${j ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('');
  const eroTop = path(HJ.ero) + `L${X(2)} ${Y(1)}L${X(-3)} ${Y(1)}Z`;
  const depBot = path(HJ.dep) + `L${X(2)} ${Y(-2)}L${X(-2.15)} ${Y(-2)}Z`;
  const mid = path(HJ.ero) + HJ.dep.slice().reverse().map(p => `L${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('') + `L${X(-2.15)} ${Y(-2)}L${X(-3)} ${Y(-2)}Z`;
  const st = HJ.G.map(([n, g]) => { const e = HJ.at(HJ.ero, g), d = HJ.at(HJ.dep, g); const s = lv > e ? ['被侵蝕', '#d63a2f'] : lv > d ? ['搬運中', '#2f78c4'] : ['沉積', '#1f9a62']; return { n, g, s }; });
  const bars = [['總動能', m.E, '#2f86d6'], ['搬運耗', m.cost, '#e08a2a'], ['淨侵蝕', m.net, '#d63a2f']];
  const bx = 236, bw = 16, H0 = 118, Hm = 92;
  return SV('0 0 300 150', `<rect width="300" height="150" rx="6" fill="#f6f8f6"/>
   <path d="${eroTop}" fill="#f6d9d4"/><path d="${mid}" fill="#d9ecf6"/><path d="${depBot}" fill="#d8f0e2"/>
   <path d="${path(HJ.ero)}" fill="none" stroke="#c8402f" stroke-width="2"/><path d="${path(HJ.dep)}" fill="none" stroke="#1f9a62" stroke-width="2"/>
   ${tx(40, 24, '侵蝕區', 's red')}${tx(120, 82, '搬運區', 's blu')}${tx(150, 112, '沉積區', 's grn')}
   <line x1="${X(-3)}" x2="${X(2)}" y1="${Y(lv)}" y2="${Y(lv)}" stroke="#1d4f8f" stroke-width="1.6" stroke-dasharray="4 3"/>
   <rect x="${X(2) - 44}" y="${Y(lv) - 13}" width="44" height="12" rx="6" fill="#1d6fc4"/><text x="${X(2) - 22}" y="${Y(lv) - 4}" class="t s" fill="#fff" text-anchor="middle" style="fill:#fff">${m.v.toFixed(1)} m/s</text>
   ${st.map((o, j) => `<circle cx="${X(o.g)}" cy="${Y(lv)}" r="3" fill="${o.s[1]}"/><text x="${X(o.g)}" y="130" class="t s" text-anchor="middle" style="font-size:8.5px">${o.n}</text><text x="${X(o.g)}" y="141" class="t s" text-anchor="middle" style="fill:${o.s[1]};font-size:8px">${o.s[0]}</text>`).join('')}
   <text x="10" y="70" class="t s" transform="rotate(-90 10 70)" text-anchor="middle">流速</text>
   <line x1="${X(-3)}" x2="${X(2)}" y1="${Y(-2)}" y2="${Y(-2)}" stroke="#8a8f88"/><line x1="${X(-3)}" x2="${X(-3)}" y1="${Y(-2)}" y2="${Y(1)}" stroke="#8a8f88"/>
   ${tx(bx - 4, 12, '能量與淨侵蝕力', 's')}
   ${bars.map(([n, v, c], j) => { const h = Math.min(Hm, v / 100 * Hm * .95); return `<rect x="${bx + j * (bw + 5)}" y="${H0 - h}" width="${bw}" height="${h}" rx="2" fill="${c}"/><text x="${bx + j * (bw + 5) + bw / 2}" y="${H0 - h - 3}" class="t s" text-anchor="middle">${Math.round(v)}</text><text x="${bx + j * (bw + 5) + bw / 2}" y="${H0 + 11 + (j % 2) * 10}" class="t s" text-anchor="middle" style="font-size:8.5px">${n}</text>`; }).join('')}`);
}
const sedWord = v => v < 25 ? '清水' : v < 55 ? '中等' : v < 80 ? '混濁' : '極混濁';
function dynRows(i) {
  const r = DYN.R[i], m = dynModel(i);
  return `<div class="kv col"><span>流速與水流動能</span><b>流速 ${m.v.toFixed(1)} m/s・總動能 ${Math.round(m.E)}／淨侵蝕力 ${Math.round(m.net)}</b></div>
  <div class="kv col"><span>河床顆粒響應</span><b>${m.resp}</b></div>`;
}
function dynPanel() {
  const w = WORLDS.basin, i = w.P.reach ?? 0, r = DYN.R[i];
  const sl = (key, lab, min, max, step, fmt) => `<label class="dy"><span>${lab}</span><output id="dyo-${key}">${fmt(r[key])}</output><input type="range" data-dy="${key}" min="${min}" max="${max}" step="${step}" value="${r[key]}"></label>`;
  return `<h3>流水動力・流速與侵蝕搬運堆積</h3>
  <div id="hj">${hjSVG(i)}</div>
  <div class="dys">${sl('Q', '流量', 10, 100, 1, v => Math.round(v))}${sl('S', '坡降', .2, 40, .1, v => (v < 2 ? v.toFixed(1) : Math.round(v)) + '‰')}${sl('Sed', '上游來沙（含沙量）', 0, 100, 1, v => Math.round(v) + '・' + sedWord(v))}</div>
  <div id="dyr">${dynRows(i)}</div>
  <p class="sm">流量越大、坡降越陡，水流動能越大；含沙量越多，搬運消耗越多，剩下的淨侵蝕力越小。<button class="lnk" id="dyreset">恢復預設值</button></p>`;
}
function dynBind(el) {
  const w = WORLDS.basin;
  el.querySelectorAll('[data-reach]').forEach(b => b.onclick = () => setReach(+b.dataset.reach));
  el.querySelectorAll('input[data-dy]').forEach(r => r.oninput = () => {
    const i = w.P.reach, k = r.dataset.dy; DYN.R[i][k] = +r.value;
    const fm = { Q: v => Math.round(v), S: v => (v < 2 ? v.toFixed(1) : Math.round(v)) + '‰', Sed: v => Math.round(v) + '・' + sedWord(v) };
    $('#dyo-' + k).textContent = fm[k](+r.value); $('#hj').innerHTML = hjSVG(i); $('#dyr').innerHTML = dynRows(i);
  });
  const rs = $('#dyreset'); if (rs) rs.onclick = () => { const r = DYN.R[w.P.reach]; Object.assign(r, r.d0); renderPanel(); };
}
function reachCam(i) {
  const w = WORLDS.basin, r = DYN.R[i], u = r.u, R = w.R;
  if (i === 0) { const a = R.at(w.sU(.015)), b = R.at(w.sU(.16)); return [[a.x - a.nx * 1.5, w.wl(.015) + 6, a.z - a.nz * 1.5], [b.x, w.wl(.16) + 1, b.z]]; }
  const a = R.at(w.sU(u - .07)), b = R.at(w.sU(u + .04)), sd = i === 1 ? 5 : 7;
  return [[a.x + a.nx * sd, w.wl(u - .07) + (i === 1 ? 6 : 4.5), a.z + a.nz * sd], [b.x, w.wl(u + .04) + .6, b.z]];
}
function setReach(i) { const w = WORLDS.basin; w.P.reach = i; const c = reachCam(i); flyTo(c[0], c[1], 1.6); renderPanel(); renderMini(); }

/* ---------- 沿河飛行：右側面板（縱剖面＋作用強度） ---------- */
function flyProfile() {
  const w = WORLDS.basin, X = u => 34 + u * 252, Y = h => 96 - h * 2.25;
  const pts = []; for (let i = 0; i <= 60; i++) { const u = i / 60; pts.push([X(u), Y(Math.max(w.wl(u), 0))]); }
  const crest = PB(0) + 2.6, hr = HRW(0);
  const prof = `M8 ${Y(hr + .8)}L16 ${Y(hr)}L24 ${Y(hr + 1)}L30 ${Y(crest)}` + pts.map(p => `L${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
  const area = prof + `L286 112L8 112Z`;
  return `<svg viewBox="0 0 300 124" class="svg" id="flysvg"><rect width="300" height="124" rx="6" fill="#f6f8f6"/>
   <path d="${area}" fill="#d9c7a4"/><path d="M${X(0)} ${Y(w.wl(0))}${pts.map(p => `L${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('')}" fill="none" stroke="#2d7fb0" stroke-width="2.4"/>
   <path d="M30 ${Y(crest)}L${X(.5)} ${Y(crest * .25)}L286 ${Y(0)}" fill="none" stroke="#8a8f88" stroke-dasharray="3 3" stroke-width="1"/>
   <line x1="8" x2="292" y1="${Y(0)}" y2="${Y(0)}" stroke="#2f5fd0" stroke-dasharray="5 3"/>
   <circle cx="16" cy="${Y(hr)}" r="2.6" fill="#2d7fb0"/>${tx(3, Y(hr) + 13, '高位河', 's blu')}${tx(26, Y(crest) - 5, '分水嶺', 's')}
   ${tx(X(w.uf) + 4, Y(w.wl(w.uf)) - 2, '瀑布', 's pur')}${tx(X(.18), Y(0) - 4, '侵蝕基準面（海平面）', 's blu')}
   ${tx(X(.08), 121, '上游', 's')}${tx(X(.43), 121, '中游', 's')}${tx(X(.78), 121, '下游', 's')}${tx(284, 121, '海', 's')}
   <line id="flym" x1="0" x2="0" y1="8" y2="112" stroke="#222" stroke-width="1.2"/><circle id="flyd" r="4" fill="#fff" stroke="#222" stroke-width="1.6"/></svg>`;
}
function flyPanel() {
  const row = (k, n, c) => `<div class="fb"><span>${n}</span><i><b id="fb-${k}" style="background:${c}"></b></i><em id="fw-${k}"></em></div>`;
  return `<h3>所在河段的侵蝕力</h3><div id="flyp">${flyProfile()}</div>
  <div class="fbars">${row('vel', '流速', '#2f86d6')}${row('down', '下蝕', '#d63a2f')}${row('side', '側蝕', '#f08a1c')}${row('head', '溯源侵蝕', '#8b3fd9')}${row('dep', '堆積', '#1fae8f')}</div>
  ${lg([['#d63a2f', '下蝕：向下'], ['#f08a1c', '側蝕：向兩岸（凹岸）'], ['#8b3fd9', '溯源侵蝕：向源頭'], ['#1fae8f', '堆積：凸岸、河口']])}
  <p class="sm" id="flyt"></p>`;
}
function updFlyPanel() {
  const w = WORLDS.basin, u = clamp(w.P.fly, 0, 1), I = flyIntens(u), X = 34 + u * 252, Y = 96 - Math.max(w.wl(u), 0) * 2.25;
  const m = $('#flym'), d = $('#flyd'); if (m) { m.setAttribute('x1', X); m.setAttribute('x2', X); d.setAttribute('cx', X); d.setAttribute('cy', Y); }
  for (const k of ['vel', 'down', 'side', 'head', 'dep']) { const b = $('#fb-' + k), e = $('#fw-' + k); if (b) { b.style.width = (I[k] * 100).toFixed(0) + '%'; e.textContent = LV(I[k]); } }
  const t = $('#flyt'); if (t) t.textContent = u < .1 ? '河源・谷頭：坡陡流急，下蝕與溯源侵蝕最強，河谷向分水嶺伸長。' : u < .2 ? '峽谷與瀑布：硬岩陡坎形成瀑布，瀑布下方深切，陡坎持續向上游後退。' : u < .4 ? '上游→中游：坡度變緩、流量增加，下蝕減弱，側蝕逐漸增強，谷底開始展寬。' : u < .7 ? '中游：河道左右擺動，凹岸侵蝕、凸岸堆積，河谷持續展寬。' : u < .95 ? '下游：接近侵蝕基準面，下蝕微弱，以側蝕與堆積為主，曲流蜿蜒。' : '河口：流入海洋，流速驟減，泥沙大量堆積。';
}
Object.assign(PANELS, {
  dir: () => `<h3>圖例</h3>${lg([['#d63a2f', '下蝕：向下'], ['#f08a1c', '側蝕：向兩岸'], ['#8b3fd9', '溯源侵蝕：向源頭']])}
   <table class="tb" style="margin-top:8px"><tr><th>方向</th><th>結果</th><th>最明顯的地方</th></tr><tr><td>向下</td><td>河床加深</td><td>上游、瀑布下方</td></tr><tr><td>向兩岸</td><td>河谷展寬</td><td>中下游、凹岸</td></tr><tr><td>向源頭</td><td>河谷伸長</td><td>河源、瀑布</td></tr></table>`,
  fly: flyPanel,
  dyn: dynPanel,
});
SLIDERS.flight = { label: '順流而下', min: 0, max: 1, step: .001, dur: 32, play: true, get: () => WORLDS.basin.P.fly ?? 0, set: v => { WORLDS.basin.P.fly = v; }, fmt: v => v < .12 ? '河源' : v < .2 ? '瀑布' : v < .4 ? '上游' : v < .7 ? '中游' : v < .95 ? '下游' : '河口',
  extra: () => `<label class="tg"><input type="checkbox" id="fl-ero" ${WORLDS.basin.P.flyEro ? 'checked' : ''}>侵蝕標示</label><label class="tg"><input type="checkbox" id="fl-lock" ${WORLDS.basin.P.flyLock ? 'checked' : ''}>鏡頭跟隨</label>`,
  bind: () => { $('#fl-ero').onchange = e => { WORLDS.basin.P.flyEro = e.target.checked; }; $('#fl-lock').onchange = e => { WORLDS.basin.P.flyLock = e.target.checked; }; } };
MINIS.reach = { items: DYN.R.map(r => r.k), get: () => WORLDS.basin.P.reach ?? 0, set: i => setReach(i) };

/* ================= 介面狀態 ================= */
const UI = { labels: true, ero: false, cut: false, draw: false, ch: 0, st: 0, world: null, slider: null, play: false, veg: true, spin: false, scen: 'nat' };
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cur = () => CH[UI.ch].steps[UI.st];
function renderNav() {
  $('#chap').innerHTML = CH.map((c, i) => `<button class="ch${i === UI.ch ? ' on' : ''}" data-i="${i}"><b>${String(i + 1).padStart(2, '0')}</b><span>${c.name}<small>${c.sub}</small></span></button>`).join('');
  $('#chap').querySelectorAll('.ch').forEach(b => b.onclick = () => go(+b.dataset.i, 0));
}
function renderSteps() {
  const c = CH[UI.ch];
  $('#steps').innerHTML = `<button class="arr" id="prev" aria-label="上一步">‹</button><div class="pills">${c.steps.map((s, i) => `<button class="pill${i === UI.st ? ' on' : ''}" data-i="${i}"><b>${i + 1}</b>${s.t}</button>`).join('')}</div><button class="arr" id="next" aria-label="下一步">›</button>`;
  $('#steps').querySelectorAll('.pill').forEach(b => b.onclick = () => go(UI.ch, +b.dataset.i));
  $('#prev').onclick = () => stepBy(-1); $('#next').onclick = () => stepBy(1);
  const on = $('#steps .pill.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'center' });
}
function stepBy(d) { let c = UI.ch, s = UI.st + d; if (s < 0) { c = (c - 1 + CH.length) % CH.length; s = CH[c].steps.length - 1; } else if (s >= CH[c].steps.length) { c = (c + 1) % CH.length; s = 0; } go(c, s); }
function renderCard() {
  const s = cur(), c = CH[UI.ch], pts = s.pts || [];
  $('#card').innerHTML = `<div class="kick"><b>${String(UI.ch + 1).padStart(2, '0')}</b> ${c.name}<span>・${s.t}</span></div><h2>${s.title}${enTag(s.title)}</h2><p>${s.text}</p>${s.chain ? `<div class="chain">${s.chain.map(c => `<span>${c}</span>`).join('<b>→</b>')}</div>` : ''}
  ${pts.length ? `<button class="more" aria-expanded="false">展開要點・${pts.length} 條</button><ul class="pts" hidden>${pts.map(p => `<li>${p}</li>`).join('')}</ul>` : ''}`;
  const m = $('#card .more'); if (m) m.onclick = () => { const u = $('#card .pts'); u.hidden = !u.hidden; m.setAttribute('aria-expanded', !u.hidden); m.textContent = (u.hidden ? '展開要點' : '收合要點') + `・${pts.length} 條`; };
}
function renderPanel() {
  const s = cur(), el = $('#panel');
  el.innerHTML = (PANELS[s.panel] || (() => ''))();
  el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(+b.dataset.go, 0));
  if (s.panel === 'quiz') $('#qopen').onclick = openQuiz;
  if (s.panel === 'dyn') dynBind(el);
  el.querySelectorAll('input[data-ex]').forEach(r => r.oninput = () => { WORLDS.basin.P.ex[r.dataset.ex] = +r.value; r.previousElementSibling.querySelector('output').textContent = Math.round(r.value * 100); UI.scen = null; el.querySelectorAll('[data-sc]').forEach(b => b.classList.remove('on')); reapply('basin'); updExBars(); });
  el.querySelectorAll('[data-sc]').forEach(b => b.onclick = () => { UI.scen = b.dataset.sc; Object.assign(WORLDS.basin.P.ex, SCEN[b.dataset.sc]); reapply('basin'); renderPanel(); });
  el.querySelectorAll('[data-dam]').forEach(b => b.onclick = () => { WORLDS.basin.P.dam = b.dataset.dam === '1'; reapply('basin'); renderPanel(); });
  stageText();
}
function updExBars() { const p = $('#panel'), st = p.scrollTop; const exs = [...p.querySelectorAll('input[data-ex]')].map(r => r === document.activeElement); const h = PANELS.ex(); const tmp = document.createElement('div'); tmp.innerHTML = h; const a = p.querySelector('.exg'), b = tmp.querySelector('.exg'); if (a && b) a.replaceWith(b); exText(); p.scrollTop = st; }
function renderSlider() {
  const k = cur().slider, el = $('#slider'); UI.play = false;
  if (!k) { el.hidden = true; UI.slider = null; return; }
  const S = SLIDERS[k]; UI.slider = S; el.hidden = false;
  el.innerHTML = `${S.play ? '<button class="play" id="play" aria-label="播放">▶</button>' : ''}<label for="rng">${S.label}</label><input type="range" id="rng" min="${S.min}" max="${S.max}" step="${S.step}" value="${S.get()}"><output id="rv"></output>${S.extra ? `<span class="ext">${S.extra()}</span>` : ''}`; if (S.bind) S.bind();
  const r = $('#rng'); r.oninput = () => { if (UI.play) { UI.pT0 = performance.now(); UI.pV0 = +r.value; } S.set(+r.value); $('#rv').textContent = S.fmt(+r.value); stageText(); }; $('#rv').textContent = S.fmt(+r.value);
  if (S.play) $('#play').onclick = () => { UI.play = !UI.play; if (UI.play && +r.value >= S.max - .01) setSlider(S.min); if (UI.play) { UI.pT0 = performance.now(); UI.pV0 = +r.value; } $('#play').textContent = UI.play ? '❚❚' : '▶'; };
}
function setSlider(v) { const S = UI.slider; if (!S) return; v = clamp(v, S.min, S.max); const r = $('#rng'); if (r) r.value = v; S.set(v); const o = $('#rv'); if (o) o.textContent = S.fmt(v); stageText(); }

/* ---------- 自測 ---------- */
let QZ = null;
const modal = () => $('#modal');
function openQuiz() { const order = QUIZ.map((_, i) => i).sort(() => Math.random() - .5); QZ = { order, i: 0, ans: [] }; modal().hidden = false; quizRender(); }
function closeQuiz() { modal().hidden = true; }
function quizRender() {
  const el = $('#mbody'), n = QZ.order.length, score = QZ.ans.filter((a, i) => a === QUIZ[QZ.order[i]].a).length;
  if (QZ.i >= n) { el.innerHTML = `<h3>測驗完成</h3><div class="score">${score}<small>/ ${n}</small></div><p class="sm">${score >= n - 1 ? '非常好！觀念清楚。' : score >= n * .6 ? '不錯，回到答錯的章節再操作一次模型吧。' : '建議從「總覽」與「侵蝕基準面」章節重新操作一次。'}</p><button class="btn" id="qa">再測一次</button>`; $('#qa').onclick = openQuiz; return; }
  const q = QUIZ[QZ.order[QZ.i]], my = QZ.ans[QZ.i];
  el.innerHTML = `<div class="qh"><span>第 ${QZ.i + 1} / ${n} 題</span><span>得分 ${score}</span></div>${q.fig || ''}<h3>${q.q}</h3><div class="opts">${q.o.map((o, i) => `<button class="opt${my === undefined ? '' : i === q.a ? ' ok' : i === my ? ' no' : ' dim'}" data-i="${i}">${'ABCD'[i]}. ${o}</button>`).join('')}</div><p class="sm" id="qe">${my === undefined ? '' : (my === q.a ? '答對了！' : '再想想。') + q.e}</p><div class="qnav"><button class="btn2" id="qp"${QZ.i ? '' : ' disabled'}>上一題</button><button class="btn" id="qn"${my === undefined ? ' disabled' : ''}>${QZ.i === n - 1 ? '看成績' : '下一題'}</button></div>`;
  el.querySelectorAll('.opt').forEach(b => b.onclick = () => { if (QZ.ans[QZ.i] !== undefined) return; QZ.ans[QZ.i] = +b.dataset.i; quizRender(); });
  $('#qn').onclick = () => { QZ.i++; quizRender(); }; $('#qp').onclick = () => { QZ.i = Math.max(0, QZ.i - 1); quizRender(); };
}

/* ================= 切換 ================= */
let fly = null;
function flyTo(pos, tgt, dur = 1.6, queue) { fly = { p0: camera.position.clone(), t0: controls.target.clone(), p1: V(...pos), t1: V(...tgt), t: 0, dur, queue }; }
function stepCam(s, w) { if (s.camP) return s.camP; if (s.k === 'ov4') return reachCam(w.P.reach || 0); return w.cams[s.cam] || Object.values(w.cams)[0]; }
const loading = $('#loading');
function go(c, s) {
  UI.ch = c; UI.st = s; const st = cur(); closeQuiz(); menu(null);
  try { history.replaceState(null, '', '#' + st.k); } catch (e) { }
  const need = !WORLDS[st.world].built;
  renderNav(); renderSteps(); renderCard();
  const fin = () => { enterStep(); renderSlider(); renderMini(); renderPanel(); };
  if (need) { loading.hidden = false; $('#lt').textContent = '正在生成「' + CH[c].name + '」場景…'; setTimeout(() => { ensureWorld(st.world); buildLabelEls(); fin(); loading.hidden = true; }, 60); }
  else fin();
}
function cutDef(w) {
  if (w.id === 'basin') { const a = w.R.at(w.sU(.62)); return [a.x, a.z, a.tx, a.tz]; }
  if (w.id === 'meander') { const a = w.apex; return [a.x, a.z, a.tx, a.tz]; }
  if (w.id === 'falls') return [0, Math.min(40, w.zk + 9), 0, 1];
  if (w.id === 'capture') return [0, 6, 0, 1];
  return [0, w.id === 'vvalley' ? 8 : 10, 0, 1];
}
function applyCut() {
  const w = UI.world; if (!w) return;
  Object.values(WORLDS).forEach(x => x.cut && x.cut.show(false));
  if (UI.cut && w.cut) { const d = cutDef(w); w.cut.set(...d); w.cut.show(true); renderer.clippingPlanes = [w.cut.plane]; }
  else renderer.clippingPlanes = [];
}
function enterStep() {
  const st = cur(), w = ensureWorld(st.world), changed = UI.world !== w;
  if (st.set) { st.set(w); w.apply(); }
  UI.cut = !!st.cut; UI.world = w; applyCut(); syncTools();
  controls.maxPolarAngle = Math.PI * .495; controls.minDistance = 4; controls.maxDistance = 320;
  const [p, t] = stepCam(st, w);
  if (changed) { camera.position.set(...p).add(V(0, 25, 40)); controls.target.set(...t); }
  flyTo(p, t, changed ? 2 : 1.5);
  if (!st.mini) UI.miniV = 0;
  vegVis();
}

/* ================= 工具列 ================= */
function syncTools() { document.querySelectorAll('#tools [data-t]').forEach(b => { const k = b.dataset.t; if (k in UI && typeof UI[k] === 'boolean') b.classList.toggle('on', UI[k]); }); }
function vegVis() { Object.values(WORLDS).forEach(w => w.scene && w.scene.traverse(o => { if (o.userData.vegetation) o.visible = UI.veg; })); }
const menuEl = $('#menu');
function menu(kind, btn) {
  if (!kind || menuEl.dataset.k === kind) { menuEl.hidden = true; menuEl.dataset.k = ''; return; }
  menuEl.dataset.k = kind; menuEl.hidden = false;
  if (kind === 'cam') { const w = UI.world; menuEl.innerHTML = `<b>預設機位</b>` + Object.keys(w.cams).map(k => `<button data-c="${k}">${k}</button>`).join('') + `<button data-c="_spin" class="${UI.spin ? 'on' : ''}">自動環繞${UI.spin ? '：開' : '：關'}</button>`; menuEl.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { const k = b.dataset.c; if (k === '_spin') { UI.spin = !UI.spin; controls.autoRotate = UI.spin; controls.autoRotateSpeed = .6; menu(null); return; } const [p, t] = w.cams[k]; flyTo(p, t, 1.4); menu(null); }); }
  if (kind === 'set') { menuEl.innerHTML = `<b>設定</b><button data-s="hq">${QUALITY === 2 ? '畫質：高（陰影開）' : '畫質：流暢（陰影關）'}</button><button data-s="veg">${UI.veg ? '植被：顯示' : '植被：隱藏'}</button>`; menuEl.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { const k = b.dataset.s; if (k === 'hq') { QUALITY = QUALITY === 2 ? 1 : 2; renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY === 2 ? 1.75 : 1.1)); renderer.shadowMap.enabled = QUALITY === 2; Object.values(WORLDS).forEach(w => w.scene && w.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); })); resize(); } if (k === 'veg') { UI.veg = !UI.veg; vegVis(); } menu(null); menu('set', btn); }); }
  const r = btn.getBoundingClientRect(); menuEl.style.top = (r.bottom + 8) + 'px'; menuEl.style.left = clamp(r.left + r.width / 2 - 100, 8, innerWidth - 210) + 'px';
}
document.querySelectorAll('#tools [data-t]').forEach(b => b.onclick = () => {
  const k = b.dataset.t;
  if (k === 'labels') UI.labels = !UI.labels;
  else if (k === 'ero') UI.ero = !UI.ero;
  else if (k === 'cut') { UI.cut = !UI.cut; applyCut(); }
  else if (k === 'cam' || k === 'set') { menu(k, b); return; }
  else if (k === 'quiz') { openQuiz(); return; }
  else if (k === 'draw') { UI.draw = !UI.draw; document.body.classList.toggle('drawing', UI.draw); }
  else if (k === 'panel') { document.body.classList.toggle('pn'); b.classList.toggle('on', document.body.classList.contains('pn')); return; }
  else if (k === 'fs') { const d = document.documentElement; try { if (!document.fullscreenElement) d.requestFullscreen().catch(() => toast('此瀏覽器不允許全螢幕')); else document.exitFullscreen(); } catch (e) { toast('此瀏覽器不允許全螢幕'); } }
  syncTools();
});
let toastT; function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 1600); }

/* ---------- 畫筆 ---------- */
{
  const cv = $('#draw'), ctx = cv.getContext('2d'); let drawing = false, colr = '#e8402c';
  const fit = () => { const r = devicePixelRatio || 1; cv.width = innerWidth * r; cv.height = innerHeight * r; ctx.setTransform(r, 0, 0, r, 0, 0); ctx.lineCap = ctx.lineJoin = 'round'; };
  fit(); addEventListener('resize', fit);
  cv.addEventListener('pointerdown', e => { drawing = true; cv.setPointerCapture(e.pointerId); ctx.strokeStyle = colr; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(e.clientX, e.clientY); });
  cv.addEventListener('pointermove', e => { if (!drawing) return; ctx.lineTo(e.clientX, e.clientY); ctx.stroke(); });
  cv.addEventListener('pointerup', () => drawing = false);
  document.querySelectorAll('#drawbar [data-c]').forEach(b => b.onclick = () => { colr = b.dataset.c; document.querySelectorAll('#drawbar [data-c]').forEach(x => x.classList.toggle('on', x === b)); });
  $('#dclear').onclick = () => ctx.clearRect(0, 0, cv.width, cv.height);
  $('#dexit').onclick = () => { UI.draw = false; document.body.classList.remove('drawing'); syncTools(); };
}

/* ================= 標籤 ================= */
const labRoot = $('#labels'), pop = $('#pop');
function buildLabelEls() { LABELS.forEach(L => { if (L.el) return; const d = document.createElement('button'); d.className = 'lab ' + L.cls; d.innerHTML = '<span></span><i></i>'; d.onclick = e => { e.stopPropagation(); showPop(L, d); }; labRoot.appendChild(d); L.el = d; }); }
function labText(L) { return typeof L.text === 'function' ? L.text() : L.text; }
function showPop(L, d) { const t = labText(L); pop.innerHTML = `<b>${esc(t)}${enOf(t) ? ` <em class="en">${esc(enOf(t))}</em>` : ''}</b><p>${esc(L.desc)}</p>`; const r = d.getBoundingClientRect(); pop.style.left = clamp(r.left + r.width / 2 - 130, 8, innerWidth - 270) + 'px'; pop.style.top = Math.max(8, r.top - 8) + 'px'; pop.classList.add('on'); }
document.addEventListener('pointerdown', e => { if (!pop.contains(e.target)) pop.classList.remove('on'); if (!menuEl.contains(e.target) && !e.target.closest('#tools')) menu(null); });
const _v = new THREE.Vector3();
function updLabels() {
  const st = cur(), wid = UI.world && UI.world.id, W = canvas.clientWidth, H = canvas.clientHeight, cp = renderer.clippingPlanes[0];
  for (const L of LABELS) {
    if (!L.el) continue;
    let show = UI.labels && !document.body.classList.contains('intro') && L.world === wid && L.steps.includes(st.lab || st.k);
    if (show) { const p = typeof L.pos === 'function' ? L.pos() : L.pos; if (p.y < -50 || (cp && cp.distanceToPoint(p) < -.5)) show = false; else { _v.copy(p).project(camera); if (_v.z > 1 || Math.abs(_v.x) > 1.1 || Math.abs(_v.y) > 1.1) show = false; else L.el.style.transform = `translate(${((_v.x + 1) / 2 * W).toFixed(1)}px,${((1 - _v.y) / 2 * H).toFixed(1)}px) translate(-50%,-100%)`; } }
    if (show) { const t = labText(L); if (L.el._t !== t) { L.el._t = t; const sp = L.el.querySelector('span'); sp.textContent = t; const e = enOf(t); if (e) { const m = document.createElement('em'); m.textContent = e; sp.appendChild(m); } } }
    if (L.el._s !== show) { L.el.style.display = show ? '' : 'none'; L.el._s = show; }
  }
}

/* ================= 主迴圈 ================= */
function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
const ro = new ResizeObserver(resize); ro.observe(canvas);
const clock = new THREE.Clock(); let T = 0, lastApply = 0;
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function loop() {
  requestAnimationFrame(loop);
  const rdt = clock.getDelta(), dt = Math.min(rdt, .05); T += dt; G.uTime.value = T;
  const w = UI.world; if (!w) return;
  if (fly) { fly.t += Math.min(rdt, .3) / fly.dur; const k = ease(Math.min(1, fly.t)); camera.position.lerpVectors(fly.p0, fly.p1, k); controls.target.lerpVectors(fly.t0, fly.t1, k); if (fly.t >= 1) { const q = fly.queue; fly = null; if (q && q.length) flyTo(q[0][0], q[0][1], q[0][2], q.slice(1)); } }
  controls.update();
  if (!fly && w.ground) { const c = camera.position, gy = w.ground(c.x, c.z) + 2; if (c.y < gy) c.y = gy; }
  if (UI.play && UI.slider) { const S = UI.slider; let v = UI.pV0 + (S.max - S.min) * (performance.now() - UI.pT0) / 1000 / (S.dur || 10); if (v >= S.max) { v = S.max; UI.play = false; const pb = $('#play'); if (pb) pb.textContent = '▶'; } setSlider(v); }
  const now = performance.now();
  if (applyPending.size && now - lastApply > (applyPending.has('basin') ? 140 : 50)) { applyPending.forEach(id => { const x = WORLDS[id]; if (x.built) { x.apply(); if (UI.cut && x === w && x.cut) { x.cut.set(...cutDef(x)); } } }); applyPending.clear(); lastApply = now; if (cur().panel === 'ex') updExBars(); }
  if (w.ov) w.ov.visible = UI.ero || !!cur().ero;
  w.update(dt, T);
  updLabels();
  renderer.render(w.scene, camera);
}
addEventListener('hashchange', () => { const h = location.hash.slice(1); CH.forEach((ch, i) => ch.steps.forEach((st, j) => { if (st.k === h && (i !== UI.ch || j !== UI.st)) go(i, j); })); });
addEventListener('keydown', e => { if (e.target.tagName === 'INPUT' || !$('#modal').hidden) return; if (e.key === 'ArrowRight') stepBy(1); else if (e.key === 'ArrowLeft') stepBy(-1); else if (e.key === 'Escape') { closeQuiz(); menu(null); } });

/* ================= 啟動 ================= */
window.__dbg = { WORLDS, UI, camera, controls, renderer, go, THREE, setSlider, setReach, snap() { if (fly) { camera.position.copy(fly.p1); controls.target.copy(fly.t1); fly = null; } } };
G.uDetail.value = makeDetailTex();
$('#mclose').onclick = closeQuiz; $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeQuiz(); });
{
  const h = location.hash.slice(1); let c = 0, s = 0, found = false;
  CH.forEach((ch, i) => ch.steps.forEach((st, j) => { if (st.k === h) { c = i; s = j; found = true; } }));
  syncTools(); resize();
  setTimeout(() => { go(c, s); loop(); }, 30);
}
