// Draws the city: aerial photos of Austin on the ground, with streets, water,
// downtown, routes and vans on top, with three.js. One unit is 100 metres, north is away from the viewer. It knows
// nothing about jobs or people; p-map.js tells it what to show.

import * as THREE from '../../../sentinel/js/vendor/three.module.min.js';
import { OrbitControls } from '../../../sentinel/js/vendor/OrbitControls.js';
import { xy } from './net.js';

THREE.ColorManagement.enabled = false; // colors go to the screen exactly as written
// Where the two aerial photos lie, in metres: west, south, east, north (tools/corva-map/aerial.py).
const AERIAL = { all: [-12320, -15140, 12320, 15140], core: [-1600, -7200, 3800, -900] }, SUN = new THREE.Vector3(-0.42, 0.62, 0.66).normalize();
const U = 100, ease = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
export const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

// ---------- the city file ----------
export function parseCity(buf) {
  const v = new DataView(buf); let o = 4; const u16 = () => { const n = v.getUint16(o, true); o += 2; return n; };
  const ring = () => Array.from({ length: u16() }, () => { const x = v.getInt16(o, true) / 2, y = v.getInt16(o + 2, true) / 2; o += 4; return new THREE.Vector2(x / U, y / U); });
  const areas = () => Array.from({ length: u16() }, () => Array.from({ length: u16() }, ring));
  return { water: areas(), parks: areas(), blocks: Array.from({ length: u16() }, () => ({ h: u16() / U, p: ring() })) };
}

// ---------- ribbons ----------
// Streets and routes are flat ribbons whose width is set on the graphics card,
// so they stay readable at every zoom without building them again.
function ribbon(lines) {
  let n = 0, m = 0; for (const l of lines) { n += l.p.length * 2; m += (l.p.length - 1) * 6; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 2), ex = new Float32Array(n * 2), idx = new Uint32Array(m); let i = 0, k = 0;
  for (const l of lines) {
    const p = l.p; let run = 0;
    for (let a = 0; a < p.length; a++) {
      const q = p[Math.max(0, a - 1)], r = p[Math.min(p.length - 1, a + 1)]; if (a) run += Math.hypot(p[a][0] - q[0], p[a][1] - q[1]);
      let d1 = [p[a][0] - q[0], p[a][1] - q[1]], d2 = [r[0] - p[a][0], r[1] - p[a][1]]; const L1 = Math.hypot(...d1), L2 = Math.hypot(...d2); if (!L1) d1 = d2; if (!L2) d2 = d1;
      const u1 = [d1[0] / (L1 || L2 || 1), d1[1] / (L1 || L2 || 1)], u2 = [d2[0] / (L2 || L1 || 1), d2[1] / (L2 || L1 || 1)]; let x = -(u1[1] + u2[1]), y = u1[0] + u2[0]; const s = Math.hypot(x, y) || 1; x /= s; y /= s;
      const miter = Math.min(1.8, 1 / Math.max(0.3, -u1[1] * x + u1[0] * y)); x *= miter; y *= miter;
      for (const side of [1, -1]) { pos[i * 3] = p[a][0] / U; pos[i * 3 + 1] = l.lift || 0; pos[i * 3 + 2] = -p[a][1] / U; nor[i * 2] = x * side; nor[i * 2 + 1] = -y * side; ex[i * 2] = l.v ? l.v[a] : run / U; ex[i * 2 + 1] = side; i++; }
      if (a) { idx[k++] = i - 4; idx[k++] = i - 3; idx[k++] = i - 2; idx[k++] = i - 3; idx[k++] = i - 1; idx[k++] = i - 2; }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('nor', new THREE.BufferAttribute(nor, 2)); g.setAttribute('ex', new THREE.BufferAttribute(ex, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 400);
  return g;
}
const VERT = `attribute vec2 nor; attribute vec2 ex; uniform float w; uniform float px; uniform float low; varying vec2 vE; varying float vF;
void main(){ vec4 m = viewMatrix * vec4(position,1.); float half_ = max(w, low * px * -m.z); vec3 p = position + vec3(nor.x,0.,nor.y) * half_; vE = ex; vec4 q = viewMatrix * vec4(p,1.); vF = -q.z; gl_Position = projectionMatrix * q; }`;
const FOG = 'uniform vec3 fogC; uniform vec2 fog; varying float vF; float fogged(){ return smoothstep(fog.x, fog.y, vF); }';
const STREET = `precision highp float; ${FOG} uniform vec3 c; uniform float a; uniform float reach; uniform float photo; uniform float thin; varying vec2 vE;
vec3 heat(float t){ vec3 g=vec3(.05,.62,.52), y=vec3(.98,.74,.22), r=vec3(.93,.33,.27); return t<.5?mix(g,y,t*2.):mix(y,r,t*2.-1.); }
void main(){ vec3 k=c; float al=a*mix(1.,thin*(1.-smoothstep(.35,1.,abs(vE.y))),photo); if(reach>0.){ float t=vE.x; if(t<reach){ k=heat(clamp(t/20.,0.,1.)); al=max(al,.95); if(reach-t<.8&&reach<20.) k=mix(k,vec3(1.),.6); } else al*=.5; } gl_FragColor=vec4(mix(k,fogC,fogged()),al*(1.-fogged()*.9)); }`;
const ROUTE = `precision highp float; ${FOG} uniform vec3 c; uniform float a; uniform float from; uniform float to; uniform float time; uniform float flow; uniform float dash; varying vec2 vE;
void main(){ if(vE.x<from||vE.x>to) discard; float k=1.; if(dash>0.) k=step(.45,fract(vE.x/dash)); float s=flow>0.?smoothstep(.0,.35,fract(vE.x/flow-time))*smoothstep(1.,.35,fract(vE.x/flow-time)):0.; float edge=1.-smoothstep(.72,1.,abs(vE.y)); gl_FragColor=vec4(mix(mix(c,vec3(1.),s*.55),fogC,fogged()*.6),a*k*edge); if(gl_FragColor.a<.01) discard; }`;

// The sharper photo of downtown takes over from the large one near its edge.
const rect = ([a, b, c, d]) => `vec4(${[a / U, -d / U, (c - a) / U, (d - b) / U].map((n) => n.toFixed(4)).join(',')})`;
const PHOTO = `uniform sampler2D all; uniform sampler2D core; uniform float hasCore; vec3 aerial(vec2 p){ vec4 A=${rect(AERIAL.all)}, B=${rect(AERIAL.core)}; vec2 u=(p-A.xy)/A.zw, v=(p-B.xy)/B.zw; vec3 k=texture2D(all,vec2(u.x,1.-u.y)).rgb; vec2 e=min(v,1.-v); float m=hasCore*smoothstep(0.,.06,min(e.x,e.y)); if(m>0.) k=mix(k,texture2D(core,vec2(v.x,1.-v.y)).rgb,m); k=mix(vec3(dot(k,vec3(.3,.59,.11))),k,1.18); k=pow(k,vec3(.86)); return clamp((k-.045)*1.16*vec3(1.035,1.,.95),0.,1.); }`;

export function makeScene(box, g, city) {
  const gl = new THREE.WebGLRenderer({ antialias: true, stencil: true, powerPreference: 'high-performance' }); gl.setPixelRatio(Math.min(devicePixelRatio, 2)); gl.outputColorSpace = THREE.LinearSRGBColorSpace; box.append(gl.domElement);
  const S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 1, 0.5, 900), BG = new THREE.Color('#d3dbe2'); S.background = BG;
  const shared = { fogC: { value: new THREE.Color('#d3dbe2') }, fog: { value: new THREE.Vector2(200, 420) }, px: { value: 0.001 }, time: { value: 0 }, photo: { value: 0 }, all: { value: null }, core: { value: null }, hasCore: { value: 0 }, sun: { value: SUN } };
  const ctl = new OrbitControls(cam, gl.domElement); Object.assign(ctl, { enableDamping: true, dampingFactor: 0.09, minDistance: 6, maxDistance: 330, maxPolarAngle: 1.22, zoomToCursor: true, screenSpacePanning: false }); ctl.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }; ctl.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };

  // ground, water, parks
  const flat = (areas, color, y) => {
    const shapes = areas.map((rs) => { const s = new THREE.Shape(rs[0]); s.holes = rs.slice(1).map((h) => new THREE.Path(h)); return s; }), geo = new THREE.ShapeGeometry(shapes, 1); geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { ...shared, c: { value: new THREE.Color(color) } }, vertexShader: 'varying float vF; void main(){ vec4 q=modelViewMatrix*vec4(position,1.); vF=-q.z; gl_Position=projectionMatrix*q; }', fragmentShader: `${FOG} uniform vec3 c; void main(){ gl_FragColor=vec4(mix(c,fogC,fogged()),1.); }`, depthWrite: false })); m.position.y = y; m.renderOrder = -10 + y * 10; S.add(m); return m;
  };
  flat(city.parks, '#d3e2ce', 0); const water = flat(city.water, '#a9cbe2', 0.01);

  // The real ground: aerial photos, faded in once they have loaded. The map works without them.
  const [x0, y0, x1, y1] = AERIAL.all, ground = new THREE.Mesh(new THREE.PlaneGeometry((x1 - x0) / U, (y1 - y0) / U).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: shared, vertexShader: 'varying vec3 vP; varying float vF; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vec4 q=viewMatrix*w; vF=-q.z; gl_Position=projectionMatrix*q; }', fragmentShader: `precision highp float; ${FOG} ${PHOTO} uniform float photo; varying vec3 vP;
    void main(){ gl_FragColor=vec4(mix(aerial(vP.xz),fogC,fogged()),photo); }` }));
  ground.position.set((x0 + x1) / 2 / U, 0.012, -(y0 + y1) / 2 / U); ground.renderOrder = -9.5; ground.visible = false; S.add(ground);
  // Water moves and catches the sun, over its own photo.
  water.material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...shared, c: { value: new THREE.Color('#a9cbe2') } }, vertexShader: 'varying vec3 vP; varying float vF; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vec4 q=viewMatrix*w; vF=-q.z; gl_Position=projectionMatrix*q; }', fragmentShader: `precision highp float; ${FOG} uniform vec3 c; uniform vec3 sun; uniform float photo; uniform float time; varying vec3 vP;
    float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    void main(){ vec3 V=normalize(cameraPosition-vP); vec2 p=vP.xz*5.; float e=.12, a=n(p+time*.35)+.5*n(p*2.3-time*.5); vec3 N=normalize(vec3(a-n(p+vec2(e,0.)+time*.35)-.5*n((p+vec2(e,0.))*2.3-time*.5),1.6,a-n(p+vec2(0.,e)+time*.35)-.5*n((p+vec2(0.,e))*2.3-time*.5)));
      float f=.03+.97*pow(1.-max(0.,dot(N,V)),5.), s=pow(max(0.,dot(N,normalize(V+sun))),260.); vec3 w=mix(vec3(.10,.22,.25),vec3(.62,.72,.80),f)+vec3(1.,.95,.84)*s*.9; gl_FragColor=vec4(mix(mix(c,w,photo),fogC,fogged()),mix(1.,.62+.3*f,photo)); }` }); water.position.y = 0.014; water.renderOrder = -9.4;
  const small = Math.min(innerWidth, innerHeight) < 600, load = (f) => new THREE.TextureLoader().loadAsync(new URL(`../../map/${f}.webp`, import.meta.url).href).then((t) => { t.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy()); return t; });
  load(small || gl.capabilities.maxTextureSize < 4096 ? 'aerial-small' : 'aerial').then((t) => { shared.all.value = t; ground.visible = true; box.closest('.omap')?.classList.add('photo'); return load('aerial-core'); }).then((t) => { shared.core.value = t; shared.hasCore.value = 1; }).catch(() => {});

  // streets
  const groups = [[[0, 1], false, '#f3cf82', '#cfae63', 0.14, 1.9, 6, 0.5], [[0, 1], true, '#f6dda4', '#d4bb80', 0.075, 1.0, 5, 0.25], [[2, 3], null, '#ffffff', '#c5cad3', 0.1, 1.25, 4, 0.34], [[4], null, '#ffffff', '#ccd1d9', 0.075, 0.75, 3, 0.2], [[5, 6, 7], null, '#fbfcfd', '#d3d7de', 0.045, 0.32, 2, 0]];
  const lines = groups.map(() => []), edgeOf = groups.map(() => []);
  for (let e = 0; e < g.M; e++) { const k = groups.findIndex(([cs, link]) => cs.includes(g.cls(e)) && (link === null || link === g.link(e))); lines[k].push({ p: g.shape(e) }); edgeOf[k].push(e); }
  const streets = groups.map(([, , fill, edge, w, low, order, see], k) => {
    const geo = ribbon(lines[k]), mk = (c, wide, l, ro, thin) => { const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { ...shared, c: { value: new THREE.Color(c) }, w: { value: wide }, low: { value: l }, a: { value: 1 }, reach: { value: 0 }, thin: { value: thin } }, vertexShader: VERT, fragmentShader: STREET, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide })); m.renderOrder = ro; m.frustumCulled = false; S.add(m); return m; };
    return { geo, k, casing: mk(edge, w * 1.32, low + 0.55, order - 6.5, 0), fill: mk(fill, w, low, order - 6, see) };
  });

  // downtown: real footprints and heights. Walls get floors and windows, roofs the photo.
  {
    const pos = [], nor = [], wall = [], idx = []; let n = 0;
    for (const { h, p } of city.blocks) {
      const ccw = THREE.ShapeUtils.area(p) > 0 ? p : p.slice().reverse(), kind = Math.abs(Math.sin(ccw[0].x * 91.7 + ccw[0].y * 47.3) * 999) % 1; let run = 0;
      for (let i = 0; i < ccw.length; i++) {
        const a = ccw[i], b = ccw[(i + 1) % ccw.length], nx = b.y - a.y, ny = -(b.x - a.x), L = Math.hypot(nx, ny) || 1;
        pos.push(a.x, 0, -a.y, b.x, 0, -b.y, b.x, h, -b.y, a.x, h, -a.y); for (let q = 0; q < 4; q++) { nor.push(nx / L, 0, -ny / L); wall.push(run + (q === 1 || q === 2 ? L : 0), kind, h); } idx.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4; run += L;
      }
      const top = THREE.ShapeUtils.triangulateShape(ccw, []); ccw.forEach((q) => { pos.push(q.x, h, -q.y); nor.push(0, 1, 0); wall.push(0, kind, h); }); for (const t of top) idx.push(n + t[0], n + t[1], n + t[2]); n += ccw.length;
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('wall', new THREE.Float32BufferAttribute(wall, 3)); geo.setIndex(idx);
    const rise = { value: 1 }, m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { ...shared, rise }, side: THREE.DoubleSide, transparent: true, // so that it is drawn after the streets and shadows, never under them
      vertexShader: 'attribute vec3 wall; varying vec3 vP; varying vec3 vN; varying vec3 vW; varying float vF; uniform float rise; void main(){ vP=vec3(position.x,position.y*rise,position.z); vN=normal; vW=wall; vec4 q=modelViewMatrix*vec4(vP,1.); vF=-q.z; gl_Position=projectionMatrix*q; }',
      fragmentShader: `precision highp float; ${FOG} ${PHOTO} uniform vec3 sun; uniform float photo; varying vec3 vP; varying vec3 vN; varying vec3 vW; float r(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
        void main(){ vec3 V=normalize(cameraPosition-vP); float lit=max(0.,dot(vN,sun)); vec3 k;
          if(vN.y>.5){ vec3 g=mix(vec3(.86),aerial(vP.xz),photo); k=mix(g,vec3(dot(g,vec3(.33))),.35)*1.02+.05; }
          else { float tall=step(.45,vW.z), glass=tall*step(.55,fract(vW.y*7.3)); vec3 stone=vW.y<.2?vec3(.93,.91,.87):vW.y<.42?vec3(.84,.79,.71):vW.y<.6?vec3(.88,.89,.90):vW.y<.8?vec3(.76,.62,.53):vec3(.80,.75,.68); vec2 c=vec2(vW.x/.032,vP.y/.036), f=fract(c), id=floor(c);
            vec3 R=reflect(-V,vN); vec3 sky=mix(vec3(.60,.66,.70),mix(vec3(.30,.46,.64),vec3(.34,.50,.54),step(.5,fract(vW.y*31.))),clamp(R.y*1.6+.35,0.,1.)); float soft=clamp(fwidth(c.y)*1.2,0.,1.), sx=clamp(fwidth(c.x)*1.2,0.,1.);
            float win=mix(smoothstep(.0,.08,f.y-.34)*smoothstep(.0,.08,.88-f.y),.46,soft)*mix(smoothstep(.0,.06,f.x-.2)*smoothstep(.0,.06,.82-f.x),.56,sx); if(glass>.5) win=mix(smoothstep(.0,.05,f.y-.1),.9,soft);
            vec3 pane=sky*(glass>.5?.78+.22*mix(r(id),.5,max(soft,sx)):.34+.36*mix(r(id),.5,max(soft,sx)))+pow(max(0.,dot(R,sun)),24.)*vec3(.9,.8,.6); vec3 w=stone*(vec3(.44,.49,.56)+vec3(.72,.66,.56)*lit); k=mix(w,pane*(.7+.45*lit),win*photo); k*=mix(.62,1.,smoothstep(0.,.5,vP.y)); }
          gl_FragColor=vec4(mix(k,fogC,fogged()),1.); }` })); m.renderOrder = 1; S.add(m); streets.rise = rise;
    // Their shadows, laid flat along the sun. The stencil keeps overlapping ones from getting darker.
    const sh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { ...shared, rise }, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: 0, stencilZPass: THREE.IncrementStencilOp,
      vertexShader: 'varying float vF; uniform float rise; uniform vec3 sun; void main(){ float h=position.y*rise; vec4 q=viewMatrix*vec4(position.x-sun.x/sun.y*h,.016,position.z-sun.z/sun.y*h,1.); vF=-q.z; gl_Position=projectionMatrix*q; }', fragmentShader: `${FOG} void main(){ gl_FragColor=vec4(.05,.07,.12,.42*(1.-fogged())); }` })); sh.renderOrder = 0.5; S.add(sh);
  }

  // vans: one body, drawn as many times as there are vans
  const van = (() => {
    const pos = [], nor = [], col = [], add = (geo, c) => { const g = geo.index ? geo.toNonIndexed() : geo; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) col.push(...c); };
    const side = (pts, half, bevel) => { const s = new THREE.Shape(pts.map((q) => new THREE.Vector2(...q))), g = new THREE.ExtrudeGeometry(s, { depth: (half - bevel) * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, steps: 1 }); g.translate(0, 0, -(half - bevel)); return g; };
    const slab = (x, y, z, w, h, d, c) => add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c), DARK = [0.09, 0.11, 0.14], WHITE = [0.96, 0.96, 0.95];
    add(side([[-1.1, 0.24], [1.12, 0.24], [1.16, 0.5], [1.05, 0.62], [0.78, 0.68], [0.5, 1.1], [0.36, 1.16], [-1.06, 1.16], [-1.12, 1.08]], 0.5, 0.05), WHITE);
    add(side([[0.74, 0.69], [0.83, 0.7], [0.55, 1.1], [0.47, 1.1]], 0.43, 0.01), DARK); add(side([[0.22, 0.72], [0.66, 0.72], [0.45, 1.05], [0.22, 1.05]], 0.512, 0.004), DARK);
    slab(1.17, 0.3, 0, 0.06, 0.13, 0.94, [0.2, 0.21, 0.23]); slab(-1.16, 0.3, 0, 0.05, 0.12, 0.94, [0.2, 0.21, 0.23]); for (const z of [-0.36, 0.36]) { slab(1.17, 0.5, z, 0.03, 0.1, 0.17, [1, 0.97, 0.84]); slab(-1.17, 0.62, z * 1.2, 0.02, 0.24, 0.07, [0.8, 0.1, 0.08]); }
    slab(-0.35, 0.7, 0, 0.015, 0.8, 1.012, [0.62, 0.64, 0.66]); slab(-1.175, 0.75, 0, 0.012, 0.7, 0.02, [0.4, 0.42, 0.45]); for (const x of [-0.85, -0.3, 0.2]) slab(x, 1.23, 0, 0.04, 0.03, 0.86, [0.25, 0.26, 0.28]); for (const z of [0.12, 0.34]) slab(-0.33, 1.26, z, 1.3, 0.035, 0.035, [0.72, 0.74, 0.77]);
    for (const x of [-0.72, 0.74]) for (const z of [-0.45, 0.45]) { add(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 18).rotateX(Math.PI / 2).translate(x, 0.2, z), [0.07, 0.07, 0.08]); add(new THREE.CylinderGeometry(0.11, 0.11, 0.15, 14).rotateX(Math.PI / 2).translate(x, 0.2, z), [0.62, 0.64, 0.67]); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    S.add(new THREE.HemisphereLight('#dfeaf5', '#7c7a72', 1.9)); const key = new THREE.DirectionalLight('#fff3df', 2.6); key.position.copy(SUN); S.add(key);
    const m = new THREE.InstancedMesh(geo, new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: '#555555', side: THREE.DoubleSide }), 40); m.frustumCulled = false; m.renderOrder = 9; m.material.transparent = true; S.add(m);
    const sh = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.6, 2.2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, vertexShader: 'varying vec2 v; void main(){ v=position.xz; gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 v; void main(){ vec2 d=abs(v)-vec2(1.05,.42); float k=length(max(d,0.)); gl_FragColor=vec4(.03,.04,.07,.6*smoothstep(.6,.0,k)); }' }), 40); sh.frustumCulled = false; sh.renderOrder = 8; S.add(sh);
    return { m, sh };
  })();
  // visits: flat dots
  const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 30).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: shared, vertexShader: 'varying vec2 v; varying vec3 vC; void main(){ v=uv-.5; vC=instanceColor; gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 v; varying vec3 vC; void main(){ float d=length(v)*2.; float a=1.-smoothstep(.92,1.,d); vec3 c=d<.62?vC:vec3(1.); gl_FragColor=vec4(c,a); }' }), 120); dots.frustumCulled = false; dots.renderOrder = 7; dots.setColorAt(0, new THREE.Color('#fff')); S.add(dots);

  // routes and marked streets
  const routes = new Map();
  function route(id, o) {
    let r = routes.get(id); if (!o) { if (r) { S.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); routes.delete(id); } return; }
    if (!r || r.key !== o.key) {
      route(id, null); const m = new THREE.Mesh(ribbon(o.lines), new THREE.ShaderMaterial({ uniforms: { ...shared, c: { value: new THREE.Color() }, w: { value: 0.1 }, low: { value: 2 }, a: { value: 0 }, from: { value: 0 }, to: { value: 1e9 }, flow: { value: 0 }, dash: { value: 0 } }, vertexShader: VERT, fragmentShader: ROUTE, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide })); m.frustumCulled = false; S.add(m); r = { m, key: o.key, a: 0, grow: o.grow ? 0 : 1, L: Math.max(...o.lines.map((l) => { let s = 0; for (let i = 1; i < l.p.length; i++) s += Math.hypot(l.p[i][0] - l.p[i - 1][0], l.p[i][1] - l.p[i - 1][1]); return s; })) / U }; routes.set(id, r);
    }
    r.o = o; const u = r.m.material.uniforms; u.c.value.set(o.color); u.low.value = o.width || 2; u.w.value = (o.width || 2) * 0.045; u.dash.value = o.dash || 0; u.flow.value = o.flow || 0; u.from.value = (o.from || 0) / U; r.m.renderOrder = o.order || 6;
  }

  // weather
  const cloud = new THREE.Mesh(new THREE.PlaneGeometry(130, 130).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { ...shared, a: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){ v=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `precision highp float; uniform float a; uniform float time; varying vec2 v; float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    void main(){ float d=length(v)*2.; float k=n(v*9.+time*.06)*.6+n(v*21.-time*.1)*.4; float s=smoothstep(1.,.15,d+k*.45); vec3 c=mix(vec3(.45,.72,.95),mix(vec3(.2,.62,.4),vec3(.98,.78,.2),smoothstep(.7,.95,s)),smoothstep(.35,.7,s)); gl_FragColor=vec4(c,s*.5*a); }` })); cloud.position.y = 0.4; cloud.renderOrder = 10; S.add(cloud);

  // ---------- camera ----------
  let fly = null, touched = false, drift = !calm(), last = performance.now(), size = [0, 0], onFrame = null, raf = 0;
  const place = (v) => { cam.position.set(v.x + Math.sin(v.turn) * Math.sin(v.tilt) * v.d, Math.cos(v.tilt) * v.d, v.z + Math.cos(v.turn) * Math.sin(v.tilt) * v.d); ctl.target.set(v.x, 0, v.z); cam.lookAt(ctl.target); };
  const view = () => { const o = cam.position.clone().sub(ctl.target), d = o.length(); return { x: ctl.target.x, z: ctl.target.z, d, tilt: Math.acos(Math.min(1, o.y / d)), turn: Math.atan2(o.x, o.z) }; };
  function go(to, ms = 1600) { const a = view(), b = { ...a, ...to }; if (to.at) { b.x = to.at[0] / U; b.z = -to.at[1] / U; } if (calm() || !ms) { fly = null; place(b); return; } fly = { a, b, t: performance.now(), ms }; }
  ctl.addEventListener('start', () => { fly = null; touched = true; drift = false; api.onTouch?.(); });
  function resize() { const w = box.clientWidth, h = box.clientHeight; if (!w || !h || (w === size[0] && h === size[1])) return; size = [w, h]; gl.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  const V = new THREE.Vector3(), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), SC = new THREE.Vector3(), C = new THREE.Color();
  function frame() {
    raf = 0; if (!box.isConnected) return; if (document.hidden) { raf = requestAnimationFrame(frame); return; } resize();
    const now = performance.now(), dt = Math.min(0.25, (now - last) / 1000); last = now; if (!calm()) shared.time.value += dt;
    if (fly) { const k = Math.min(1, (now - fly.t) / fly.ms), e = ease(k), m = {}; for (const f of ['x', 'z', 'd', 'tilt', 'turn']) m[f] = f === 'd' ? fly.a.d * (fly.b.d / fly.a.d) ** e : fly.a[f] + (fly.b[f] - fly.a[f]) * e; place(m); if (k >= 1) fly = null; }
    else { if (drift && !touched) { const v = view(); v.turn += dt * 0.012; place(v); } ctl.update(); }
    if (ground.visible && shared.photo.value < 1) shared.photo.value = Math.min(1, shared.photo.value + dt * 1.6);
    const d = view().d; shared.fog.value.set(d * 1.5 + 60, d * 2.6 + 150); shared.px.value = (2 * Math.tan((cam.fov * Math.PI) / 360)) / size[1];
    const near = Math.max(0, Math.min(1, (230 - d) / 90)); streets[4].fill.material.uniforms.a.value = near; streets[4].casing.material.uniforms.a.value = Math.max(0, Math.min(1, (70 - d) / 30));
    for (const s of streets) if (s.k < 4) s.casing.material.uniforms.a.value = s.k < 2 ? 1 : Math.max(0.15, Math.min(1, (190 - d) / 90));
    for (const r of routes.values()) { r.a += ((r.o.alpha ?? 1) - r.a) * Math.min(1, dt * 6); r.grow = Math.min(1, r.grow + dt / 0.9); const u = r.m.material.uniforms; u.a.value = r.a * (r.o.pulse ? 0.7 + 0.3 * Math.sin(shared.time.value * 4) : 1); u.to.value = r.grow < 1 ? u.from.value + (r.L - u.from.value) * ease(r.grow) : 1e9; }
    onFrame?.(dt); gl.render(S, cam); raf = requestAnimationFrame(frame);
  }

  const api = {
    THREE, canvas: gl.domElement, go, view, place, lost: () => gl.getContext().isContextLost(),
    /** The camera that shows these points inside the free part of the screen. */
    frame(points, { tilt = 0.72, turn = 0, min = 14 }, [l, t, r, b]) {
      resize(); const [w, h] = size, c = cam.clone(); let x = 0, y = 0; for (const p of points) { x += p[0] / points.length; y += p[1] / points.length; } x /= U; y /= U; let d = 90; const k = 2 * Math.tan((cam.fov * Math.PI) / 360);
      for (let i = 0; i < 24; i++) {
        c.position.set(x + Math.sin(turn) * Math.sin(tilt) * d, Math.cos(tilt) * d, -y + Math.cos(turn) * Math.sin(tilt) * d); c.lookAt(x, 0, -y); c.updateMatrixWorld();
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of points) { V.set(p[0] / U, 0, -p[1] / U).project(c); const f = V.z < 1 ? 1 : 9, a = ((V.x + 1) / 2) * w * f, q = ((1 - V.y) / 2) * h * f; x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, q); y1 = Math.max(y1, q); }
        const over = Math.max((x1 - x0) / (w - l - r), (y1 - y0) / (h - t - b)), px = (d * k) / h, dx = ((x0 + x1) / 2 - (l + w - r) / 2) * px, dy = (((y0 + y1) / 2 - (t + h - b) / 2) * px) / Math.cos(tilt) * 0.8;
        x += dx * Math.cos(turn) + dy * Math.sin(turn); y += dx * Math.sin(turn) - dy * Math.cos(turn); d = Math.max(min, Math.min(300, d * Math.max(0.6, Math.min(1.6, 1 + (over - 1) * 0.8))));
      }
      return { at: [x * U, y * U], d, tilt, turn };
    },
    start(fn) { onFrame = fn; last = performance.now(); if (!raf) raf = requestAnimationFrame(frame); },
    get touched() { return touched; }, free() { touched = false; },
    /** Screen position of a place, in pixels, and whether it is in view. */
    screen(x, y, up = 0) { V.set(x / U, up, -y / U).project(cam); return [(V.x + 1) / 2 * size[0], (1 - V.y) / 2 * size[1], V.z < 1 && Math.abs(V.x) < 1.05 && Math.abs(V.y) < 1.05]; },
    scale: () => Math.min(2.1, view().d * 0.0125),
    vans(list) { const s = Math.min(2.1, view().d * 0.0125 + 0.02); list.forEach((v, i) => { const k = s * (v.big ? 1.45 : 1); M4.compose(V.set(v.x / U, 0.02, -v.y / U), Q.setFromAxisAngle(UP, v.turn), SC.set(k, k, k)); van.m.setMatrixAt(i, M4); van.m.setColorAt(i, C.set(v.c || '#fff')); van.sh.setMatrixAt(i, M4); }); van.m.count = van.sh.count = list.length; van.m.instanceColor.needsUpdate = van.m.instanceMatrix.needsUpdate = van.sh.instanceMatrix.needsUpdate = true; },
    dots(list) { const s = Math.min(1.1, view().d * 0.0066 + 0.01); list.forEach((v, i) => { const k = s * (v.k || 1); M4.compose(V.set(v.x / U, 0.02, -v.y / U), Q.identity(), SC.set(k, k, k)); dots.setMatrixAt(i, M4); dots.setColorAt(i, C.set(v.c)); }); dots.count = list.length; dots.instanceMatrix.needsUpdate = true; dots.instanceColor.needsUpdate = true; },
    route, routes, storm(at, a) { cloud.visible = a > 0.01; if (at) cloud.position.set(at[0] / U, 0.4, -at[1] / U); cloud.material.uniforms.a.value = a; },
    /** Paint every street by the minutes a van needs to get there. */
    minutes(T) { for (const s of streets) { const ex = s.geo.attributes.ex; let i = 0; edgeOf[s.k].forEach((e, q) => { const n = lines[s.k][q].p.length, a = T[g.a[e]] / 60, b = T[g.b[e]] / 60; for (let j = 0; j < n; j++) { const v = a + ((b - a) * j) / (n - 1); ex.array[i * 2] = v; ex.array[(i + 1) * 2] = v; i += 2; } }); ex.needsUpdate = true; } },
    reach(k) { for (const s of streets) { s.fill.material.uniforms.reach.value = k; s.casing.material.uniforms.a.value *= k ? 0.4 : 1; } }, rise: (k) => (streets.rise.value = k), xy,
  };
  resize(); return api;
}
