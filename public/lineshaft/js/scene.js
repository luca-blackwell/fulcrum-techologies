// The factory floor in 3D. Nothing here decides anything: every pallet, person
// and light is placed from the plan at the moment on the clock.
import * as THREE from '/sentinel/js/vendor/three.module.min.js';
import { OrbitControls } from '/sentinel/js/vendor/OrbitControls.js';
import { MACHINES, GROUPS, SEATS, ROUTE, ITEMS } from './data.js';
import { NM, MOVE } from './engine.js';
import { route, along } from './paths.js';

const C = { floor: 0xcfd0d1, white: 0xfafafa, soft: 0xe4e4e3, mid: 0xb9babd, dark: 0x1b1c1f, black: 0x0c0c0e, steel: 0xc9ccd1, iron: 0x7f848c, bronze: 0xc98f4e, paint: 0x2c4a86, red: 0xe5383b, green: 0x2fa36b, amber: 0xf2a33a, blue: 0x3b6cf6, orange: 0xff7a1a };
const V = (x, z) => ({ x, z });
const IN = MACHINES.map((m) => V(m.x - 2.6, m.z + 2.1)), OUT = MACHINES.map((m) => V(m.x + 2.6, m.z + 2.1)), OP = MACHINES.map((m) => V(m.x, m.z + 2.25));
const RACK = ITEMS.map((_, i) => V(-31.5, -12 + i * 5.4)), SHOP = V(-31, 16.5);
const SHIP = (k) => V(23.2 + (k % 4) * 2.1, -9.4 + Math.floor(k / 4) * 2.7);

export function createScene(host, { onPick, onHover, quality }) {
  const small = matchMedia('(max-width:800px)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const gpu = (() => { try { const g = renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; } catch { return ''; } })();
  let q = quality || (/swiftshader|llvmpipe|software/i.test(gpu) ? 1 : small || (navigator.hardwareConcurrency || 4) < 6 ? 2 : 3);
  let dpr = Math.min(devicePixelRatio || 1, [0, 1, 1.5, 2][q]);
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xe6e6e7); scene.fog = new THREE.Fog(0xe6e6e7, 95, 190);
  const cam = new THREE.PerspectiveCamera(26, 1, 1, 400);
  const ctl = new OrbitControls(cam, renderer.domElement);
  Object.assign(ctl, { enableDamping: true, dampingFactor: 0.08, maxPolarAngle: 1.3, minPolarAngle: 0.25, minDistance: 22, maxDistance: 150, screenSpacePanning: false });
  ctl.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

  // Soft studio light: rows of ceiling strips, reflected in the metal and the floor.
  {
    const s = new THREE.Scene(), box = (w, h, d, x, y, z, c, i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); s.add(m); };
    box(40, 20, 40, 0, 0, 0, 0xdfe1e6, 0.75); for (const x of [-13, -6.5, 0, 6.5, 13]) box(1.7, 0.2, 26, x, 9, 0, 0xffffff, 11); box(0.2, 8, 16, 19, 2, 0, 0xffffff, 2.2); box(16, 6, 0.2, 0, 1, -19, 0xffffff, 1.6);
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(s, 0.04).texture; pm.dispose(); scene.environmentIntensity = 0.42;
  }
  const sun = new THREE.DirectionalLight(0xfffaf3, 2.75); sun.position.set(-30, 46, 14); sun.castShadow = true;
  sun.shadow.mapSize.setScalar([0, 1024, 2048, 4096][q]); Object.assign(sun.shadow.camera, { left: -44, right: 44, top: 34, bottom: -34, near: 5, far: 120 }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 5;
  renderer.shadowMap.autoUpdate = false; // drawn every other frame, see draw()
  scene.add(sun, new THREE.HemisphereLight(0xf4f7ff, 0xb4b6ba, 0.3));

  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.02, ...o });
  const mW = mat(C.white), mS = mat(C.soft), mD = mat(C.dark, { roughness: 0.35 }), mM = mat(C.steel, { metalness: 0.85, roughness: 0.28 }), mK = mat(C.black, { roughness: 0.18 });
  const mG = mat(0xffffff, { transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0, depthWrite: false });
  const mI = mat(C.iron, { metalness: 0.55, roughness: 0.38 }), mB = mat(C.bronze, { metalness: 0.85, roughness: 0.28 }), mP = mat(C.paint, { roughness: 0.25 }), mC = mat(0xd6b98d, { roughness: 0.85 }), mT = mat(0x3c3f45, { roughness: 0.5 });
  const mScreen = new THREE.MeshBasicMaterial({ color: 0xbcd6f2 });
  const geoCache = new Map();
  // A box with softly rounded edges.
  const rbox = (w, h, d, r = 0.12) => {
    const key = [w, h, d, r].join(); if (geoCache.has(key)) return geoCache.get(key);
    const s = new THREE.Shape(), x = w / 2 - r, y = d / 2 - r;
    s.moveTo(-x, -d / 2); s.lineTo(x, -d / 2); s.absarc(x, -y, r, -Math.PI / 2, 0); s.lineTo(w / 2, y); s.absarc(x, y, r, 0, Math.PI / 2); s.lineTo(-x, d / 2); s.absarc(-x, y, r, Math.PI / 2, Math.PI); s.lineTo(-w / 2, -y); s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5);
    const b = Math.min(r * 0.6, h / 4), g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b * 0.8, bevelOffset: -b * 0.8, bevelSegments: 2, curveSegments: 5 });
    g.rotateX(-Math.PI / 2); g.translate(0, b, 0); g.computeVertexNormals(); geoCache.set(key, g); return g;
  };
  const add = (p, g, m, x = 0, y = 0, z = 0, shadow = true) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = shadow && m !== mG; o.receiveShadow = m !== mG; p.add(o); return o; };
  // Join shapes into one, so the graphics card draws them in a single go.
  function mergeG(list, at) {
    let n = 0, k = 0; const tint = list.some((g) => g.attributes.color);
    for (const g of list) { n += g.attributes.position.count; k += g.index ? g.index.count : g.attributes.position.count; }
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), K = tint && new Float32Array(n * 3).fill(1), I = new Uint32Array(k); let a = 0, b = 0;
    list.forEach((g, j) => {
      const c = g.attributes.position.count, m = g.index ? g.index.count : c, p = g.attributes.position.array, q = g.attributes.normal.array;
      if (at) {
        // Move the shape to its place. Sizes are never stretched, so normals only turn.
        const e = at[j].elements, l = 1 / Math.hypot(e[0], e[1], e[2]);
        for (let i = 0, o = a * 3; i < c * 3; i += 3, o += 3) for (let d = 0; d < 3; d++) { P[o + d] = e[d] * p[i] + e[4 + d] * p[i + 1] + e[8 + d] * p[i + 2] + e[12 + d]; N[o + d] = (e[d] * q[i] + e[4 + d] * q[i + 1] + e[8 + d] * q[i + 2]) * l; }
      } else { P.set(p, a * 3); N.set(q, a * 3); }
      if (g.attributes.color) K.set(g.attributes.color.array, a * 3);
      for (let i = 0; i < m; i++) I[b + i] = (g.index ? g.index.array[i] : i) + a;
      a += c; b += m;
    });
    const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.BufferAttribute(N, 3)); if (tint) o.setAttribute('color', new THREE.BufferAttribute(K, 3)); o.setIndex(new THREE.BufferAttribute(I, 1)); return o;
  }
  // Merge everything under `root` that never moves, one mesh per material. What
  // `spin` moves is found by running it, and is merged within its own moving part;
  // the rest of the machine is merged later, together with the building.
  function bake(root, spin, skip = []) {
    const all = []; root.traverse((o) => { if (o !== root) all.push(o); });
    const moving = new Set(skip);
    if (spin) { const snap = () => all.map((o) => { o.updateMatrix(); return o.matrix.toArray().join(); }); spin(0.4); const a = snap(); spin(1.9); const b = snap(); spin(3.1); const c = snap(); all.forEach((o, i) => { if (a[i] !== b[i] || b[i] !== c[i]) moving.add(o); }); }
    root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), sets = new Map(), gone = [];
    const walk = (o) => { for (const c of o.children) { if (moving.has(c)) { if (!skip.includes(c) && c.isGroup) bake(c, null, c.children.filter((x) => moving.has(x))); continue; } if (c.isMesh && !c.isInstancedMesh && c.material.visible && !c.userData.own) { const k = c.material.uuid + c.castShadow; if (!sets.has(k)) sets.set(k, []); sets.get(k).push(c); gone.push(c); } walk(c); } };
    walk(root);
    if (!spin) for (const l of sets.values()) { const m = new THREE.Mesh(mergeG(l.map((o) => o.geometry), l.map((o) => inv.clone().multiply(o.matrixWorld))), l[0].material); m.castShadow = l[0].castShadow; m.receiveShadow = l[0].receiveShadow; root.add(m); }
    if (!spin) for (const o of gone) o.removeFromParent();
    return [...moving];
  }
  const cyl = (r, h, n = 28, r2 = r) => new THREE.CylinderGeometry(r2, r, h, n);

  // ------------------------------------------------------------ the building
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), mat(0xc9cacd, { roughness: 1, envMapIntensity: 0.3 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.62; ground.receiveShadow = true; scene.add(ground);
  const slab = add(scene, rbox(74, 0.6, 42, 0.6), mat(C.floor, { roughness: 0.55 }), 0, -0.6, 0);
  slab.castShadow = false;
  const floor = paintFloor();
  // Low glass walls and thin black frame.
  for (const [x, z, w, d] of [[0, -20.4, 72.4, 0.12], [-36.2, 0, 0.12, 40.8], [36.2, -14, 0.12, 12.8], [36.2, 14, 0.12, 12.8]]) { add(scene, new THREE.BoxGeometry(w, 3.4, d), mG, x, 1.7, z, false); add(scene, new THREE.BoxGeometry(w, 0.09, d + 0.05), mD, x, 3.42, z); }
  for (let x = -36.2; x <= 36.3; x += 9.05) add(scene, new THREE.BoxGeometry(0.12, 3.4, 0.12), mD, x, 1.7, -20.4);

  // Tool cabinets and an air line along the back wall.
  for (const x of [3.6, 6, 8.4, 10.8]) { add(scene, rbox(2.1, 1.9, 1, 0.06), x === 6 || x === 10.8 ? mS : mT, x, 0, -19.5); for (const y of [0.5, 0.95, 1.4]) add(scene, new THREE.BoxGeometry(1.7, 0.04, 0.04), mM, x, y, -18.97, false); }
  const pipe = add(scene, cyl(0.07, 70, 10), mM, 0, 2.75, -20.2); pipe.rotation.z = Math.PI / 2;

  // Polished concrete with everything painted on it: joints, aisles, zone names and
  // the soft dark under each machine. Drawn here in a few milliseconds, not downloaded.
  function paintFloor() {
    const W = 72, D = 40, k = q === 1 || small ? 16 : 28, c = document.createElement('canvas'); c.width = W * k; c.height = D * k;
    const x = c.getContext('2d'); let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    x.scale(k, k); x.translate(W / 2, D / 2);
    x.fillStyle = '#b9babd'; x.fillRect(-W / 2, -D / 2, W, D);
    for (let i = 0; i < 260; i++) { const r = 1.5 + rnd() * 6, a = (rnd() - 0.5) * W, b = (rnd() - 0.5) * D, g = x.createRadialGradient(a, b, 0, a, b, r), v = rnd() < 0.5 ? '255,255,255' : '96,98,104'; g.addColorStop(0, `rgba(${v},.07)`); g.addColorStop(1, `rgba(${v},0)`); x.fillStyle = g; x.fillRect(a - r, b - r, 2 * r, 2 * r); }
    for (let i = 0; i < 9000; i++) { x.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.06)' : 'rgba(60,62,68,.05)'; const s = 0.04 + rnd() * 0.05; x.fillRect((rnd() - 0.5) * W, (rnd() - 0.5) * D, s, s); }
    x.fillStyle = 'rgba(70,72,78,.28)'; for (let a = -27; a < 36; a += 9) x.fillRect(a, -D / 2, 0.05, D); for (let b = -10; b < 20; b += 10) x.fillRect(-W / 2, b, W, 0.05);
    // Aisles, and a bay for each pallet waiting to ship.
    for (const z of [-4.6, 7.6]) { x.fillStyle = 'rgba(255,255,255,.34)'; x.fillRect(-32, z - 0.85, 56, 1.7); x.fillStyle = '#fff'; x.fillRect(-32, z - 0.9, 56, 0.09); x.fillRect(-32, z + 0.81, 56, 0.09); }
    x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 0.07; for (let i = 0; i < 16; i++) { const p = SHIP(i); x.strokeRect(p.x - 1, p.z - 1.15, 2, 2.3); }
    x.fillStyle = 'rgba(40,42,48,.42)'; x.font = '600 50px Inter, system-ui, sans-serif'; x.textBaseline = 'middle'; x.textAlign = 'left';
    for (const [t, a, b] of [['Machining', -26, 15.2], ['Assembly', 2, 15.2], ['Shipping', 22.2, 3.1]]) { x.save(); x.translate(a, b); x.scale(0.025, 0.025); x.fillText(t, 0, 0); x.restore(); } // drawn big: Safari spaces tiny letters unevenly
    const soft = (a, b, w, d, o) => { x.save(); x.translate(a, b); x.scale(w / 2, d / 2); const g = x.createRadialGradient(0, 0, 0.25, 0, 0, 1); g.addColorStop(0, `rgba(20,22,28,${o})`); g.addColorStop(0.6, `rgba(20,22,28,${o * 0.42})`); g.addColorStop(1, 'rgba(20,22,28,0)'); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore(); };
    for (const m of MACHINES) { soft(m.x, m.z, 7.2, 5, 0.34); soft(m.x, m.z, 5.2, 3.4, 0.4); }
    for (const p of RACK) soft(p.x, p.z, 5.2, 5, 0.5);
    soft(7.2, -19.6, 13, 3, 0.4);
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = Math.min([0, 1, 4, 8][q], renderer.capabilities.getMaxAnisotropy());
    const m = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat(0xffffff, { map, roughness: 0.36 })); m.rotation.x = -Math.PI / 2; m.position.y = 0.006; m.receiveShadow = true; scene.add(m);
    ground.renderOrder = 2; slab.renderOrder = 1; // drawn after the floor that hides them
    return m;
  }

  // ------------------------------------------------------------ the machines
  // Each kind has its own outline and one moving part, so you can tell them apart.
  const BUILD = {
    saw(g) { add(g, rbox(3.6, 1, 1.9), mW); add(g, rbox(3.9, 0.18, 0.5, 0.06), mM, 0, 1, 0); add(g, rbox(0.7, 2.1, 0.7), mD, 0.9, 1, -0.7); const b = add(g, cyl(0.85, 0.05, 40), mM, 0.3, 1.75, 0); b.rotation.x = Math.PI / 2; return (t) => { b.rotation.y = t * 14; }; },
    lathe(g) { add(g, rbox(4.2, 1.2, 1.9), mW); add(g, rbox(1.4, 1.35, 1.7), mW, -1.35, 1.15, 0); add(g, rbox(2.5, 1.1, 1.6, 0.1), mG, 0.7, 1.2, 0); const s = add(g, cyl(0.16, 2.3, 18), mM, 0.55, 1.75, 0); s.rotation.z = Math.PI / 2; const ch = add(g, cyl(0.48, 0.4, 6), mD, -0.55, 1.75, 0); ch.rotation.z = Math.PI / 2; const tool = add(g, rbox(0.35, 0.5, 0.5, 0.05), mD, 0.5, 1.2, 0.45); return (t) => { s.rotation.x = ch.rotation.x = t * 12; tool.position.x = 0.7 + Math.sin(t * 0.9) * 0.75; }; },
    grind(g) { add(g, rbox(3.8, 1.15, 2), mW); add(g, rbox(1.1, 1.7, 1.4), mD, -1.2, 1.1, 0); const w = add(g, cyl(0.7, 0.3, 40), mat(0x9aa0aa, { roughness: 0.9 }), 0.1, 1.85, 0); w.rotation.z = Math.PI / 2; add(g, rbox(2.2, 1.2, 1.6, 0.1), mG, 0.7, 1.2, 0); return (t) => { w.rotation.x = t * 18; }; },
    mill(g) { add(g, rbox(3.6, 0.9, 2.3), mW); add(g, rbox(3.6, 2.6, 0.7), mW, 0, 0.8, -0.8); add(g, rbox(3.3, 1.9, 1.5, 0.1), mG, 0, 1, 0.25); const tb = add(g, rbox(1.7, 0.2, 1, 0.05), mM, 0, 0.95, 0.2); const h = new THREE.Group(); add(h, rbox(0.8, 1, 0.8), mD, 0, 0.35, 0); add(h, cyl(0.12, 0.6, 14), mM, 0, 0.1, 0); h.position.set(0, 1.75, 0.15); g.add(h); return (t) => { tb.position.x = Math.sin(t * 1.3) * 0.55; h.position.y = 1.7 + Math.sin(t * 2.1) * 0.14; h.children[1].rotation.y = t * 20; }; },
    drill(g) { add(g, rbox(2.3, 0.8, 1.9), mW); add(g, cyl(0.24, 2.9, 24), mM, -0.55, 2.1, -0.4); add(g, rbox(1.8, 0.75, 0.8), mW, 0.1, 2.7, -0.2); const b = add(g, cyl(0.1, 1.2, 12), mD, 0.55, 2.2, -0.2); return (t) => { b.position.y = 2 + Math.sin(t * 2.6) * 0.32; b.rotation.y = t * 24; }; },
    wash(g) { add(g, rbox(3.8, 0.7, 1.9), mS); add(g, rbox(2.5, 1.7, 1.9, 0.35), mW, 0, 0.65, 0); const w = add(g, new THREE.TorusGeometry(0.55, 0.07, 10, 40), mD, 0, 1.5, 0.98); const f = add(g, new THREE.CircleGeometry(0.52, 36), new THREE.MeshStandardMaterial({ color: 0x9cc4f2, roughness: 0.1, metalness: 0.1 }), 0, 1.5, 0.965, false); return (t) => { f.scale.setScalar(0.95 + Math.sin(t * 4) * 0.03); w.rotation.z = t; }; },
    mill5(g) { add(g, rbox(3.9, 1, 2.4, 0.4), mD); add(g, rbox(3.7, 1.9, 2.2, 0.4), mG, 0, 1, 0); add(g, rbox(3.9, 0.35, 2.4, 0.4), mD, 0, 2.85, 0); const cr = new THREE.Group(); add(cr, cyl(0.75, 0.18, 40), mM, 0, 0, 0); const im = impeller(cr); im.position.y = 0.1; im.scale.setScalar(1.5); cr.position.y = 1.35; g.add(cr); const s = add(g, cyl(0.07, 0.95, 12), mM, 0.35, 2.3, 0); return (t) => { cr.rotation.y = t * 1.4; cr.rotation.z = Math.sin(t * 0.8) * 0.28; s.rotation.y = t * 26; s.position.x = 0.3 + Math.sin(t * 1.7) * 0.15; }; },
    bal(g) { add(g, rbox(3.2, 0.9, 1.7), mW); add(g, rbox(0.4, 1.3, 1), mD, -0.9, 0.85, 0); add(g, rbox(0.4, 1.3, 1), mD, 0.9, 0.85, 0); const r = new THREE.Group(); const c = add(r, cyl(0.09, 2, 14), mM); c.rotation.z = Math.PI / 2; const im = impeller(r); im.rotation.z = Math.PI / 2; im.scale.setScalar(1.35); r.position.y = 1.75; g.add(r); return (t) => { r.rotation.x = t * 16; }; },
    asm(g) { add(g, rbox(4.2, 0.16, 1.9, 0.08), mW, 0, 0.95, 0); for (const x of [-1.8, 1.8]) for (const z of [-0.7, 0.7]) add(g, new THREE.BoxGeometry(0.1, 0.95, 0.1), mD, x, 0.475, z); add(g, rbox(4.2, 0.1, 0.35, 0.04), mD, 0, 2.6, -0.8); for (const x of [-2, 2]) add(g, new THREE.BoxGeometry(0.08, 1.6, 0.08), mD, x, 1.8, -0.85); const p = pump(g, mI); p.position.set(0, 1.12, 0.1); p.scale.setScalar(1.25); const a = add(g, cyl(0.06, 0.7, 10), mM, 0.5, 2.1, 0); return (t) => { p.rotation.y = Math.sin(t * 0.7) * 0.6; a.position.y = 2.05 + Math.abs(Math.sin(t * 2.4)) * 0.25; }; },
    test(g) { add(g, rbox(3.4, 0.8, 2), mW); add(g, cyl(0.95, 1.7, 40), mG, -0.4, 1.65, 0); const w = add(g, cyl(0.88, 1.1, 40), mat(0x6fb1ff, { transparent: true, opacity: 0.42, roughness: 0.05 }), -0.4, 1.35, 0, false); const p = pump(g, mI); p.position.set(-0.4, 0.85, 0); p.scale.setScalar(0.95); add(g, rbox(0.8, 1.9, 0.9), mD, 1.2, 0.75, 0); const n = add(g, new THREE.BoxGeometry(0.05, 0.3, 0.04), mat(C.red), 1.2, 2.1, 0.48); return (t) => { w.scale.y = 1 + Math.sin(t * 3) * 0.05; n.rotation.z = Math.sin(t * 2.2) * 0.9; }; },
    paint(g) { add(g, rbox(4.2, 0.35, 2.6), mS); for (const x of [-2, 2]) add(g, rbox(0.2, 2.7, 2.5, 0.06), mW, x, 0.3, 0); add(g, rbox(4.2, 0.25, 2.6, 0.08), mW, 0, 2.95, 0); add(g, rbox(4, 2.6, 0.14, 0.05), mW, 0, 0.3, -1.2); const a = new THREE.Group(); add(a, rbox(0.25, 1.4, 0.25, 0.05), mD, 0, -1.35, 0); const p = pump(g, mP); p.position.set(0, 0.4, 0.1); p.scale.setScalar(1.2); a.position.set(1, 2.9, 0.3); g.add(a); return (t) => { a.rotation.z = Math.sin(t * 1.8) * 0.45; p.rotation.y = t * 0.8; }; },
    pack(g) { add(g, rbox(4.2, 0.5, 1.8), mD); for (let i = 0; i < 7; i++) { const r = add(g, cyl(0.12, 1.6, 12), mM, -1.8 + i * 0.6, 0.62, 0); r.rotation.x = Math.PI / 2; } const b = add(g, rbox(1, 0.85, 1, 0.05), mC, 0, 0.75, 0); for (const z of [-0.9, 0.9]) add(g, rbox(0.25, 2.2, 0.25, 0.05), mW, 0.7, 0.4, z); add(g, rbox(0.3, 0.3, 2.1, 0.05), mW, 0.7, 2.5, 0); return (t) => { b.position.x = -1.6 + ((t * 0.9) % 3.2); }; },
  };
  function impeller(p) { const g = new THREE.Group(), m = mB; add(g, cyl(0.42, 0.06, 30), m); add(g, cyl(0.14, 0.26, 16), m, 0, 0.1, 0); for (let i = 0; i < 7; i++) { const b = add(g, new THREE.BoxGeometry(0.3, 0.17, 0.035), m, Math.cos(i * 0.898) * 0.24, 0.1, Math.sin(i * 0.898) * 0.24); b.rotation.y = -i * 0.898 + 0.5; } p.add(g); return g; }
  function pump(p, m) { const g = new THREE.Group(); const v = add(g, cyl(0.4, 0.34, 30), m, -0.25, 0.45, 0); v.rotation.z = Math.PI / 2; const mo = add(g, cyl(0.27, 0.85, 24), m, 0.35, 0.45, 0); mo.rotation.z = Math.PI / 2; add(g, cyl(0.13, 0.4, 16), m, -0.25, 0.95, 0); add(g, new THREE.BoxGeometry(1.15, 0.08, 0.55), m, 0.08, 0.06, 0); p.add(g); return g; }

  // Footprint of each kind, and where its control screen and light tower stand.
  const FOOT = { saw: [3.6, 1.9], lathe: [4.2, 1.9], grind: [3.8, 2], mill: [3.6, 2.3], drill: [2.3, 1.9], wash: [3.8, 1.9], mill5: [3.9, 2.4], bal: [3.2, 1.7], asm: null, test: [3.4, 2], paint: [4.2, 2.6], pack: [4.2, 1.8] };
  const TOWER = { saw: [0.9, 3.05, -0.7], lathe: [-1.35, 2.45, -0.5], grind: [-1.2, 2.75, -0.3], mill: [1.5, 3.35, -0.8], drill: [0.7, 3.4, -0.2], wash: [-0.9, 2.3, -0.5], mill5: [-1.5, 3.15, -0.8], bal: [-0.9, 2.1, -0.2], asm: [2, 2.65, -0.85], test: [1.2, 2.6, -0.2], paint: [1.8, 3.15, -0.9], pack: [0.7, 2.75, -0.9] };
  // Thin dark edges around a glass cover.
  const frame = (g, w, h, d, x, y, z) => { for (const a of [-1, 1]) { for (const b of [-1, 1]) add(g, new THREE.BoxGeometry(0.05, h, 0.05), mD, x + a * w / 2, y + h / 2, z + b * d / 2); add(g, new THREE.BoxGeometry(w, 0.05, 0.05), mD, x, y + h, z + a * d / 2); add(g, new THREE.BoxGeometry(0.05, 0.05, d), mD, x + a * w / 2, y + h, z); } add(g, new THREE.BoxGeometry(0.05, h * 0.4, 0.05), mM, x + w * 0.2, y + h * 0.5, z + d / 2 + 0.07); };
  const DETAIL = {
    lathe(g) { frame(g, 2.5, 1.12, 1.6, 0.7, 1.2, 0); }, grind(g) { frame(g, 2.2, 1.22, 1.6, 0.7, 1.2, 0); }, mill(g) { frame(g, 3.3, 1.92, 1.5, 0, 1, 0.25); },
    drill(g) { add(g, rbox(1.7, 0.1, 1.2, 0.04), mM, 0.2, 0.8, 0.1); }, wash(g) { for (let i = 0; i < 5; i++) add(g, new THREE.BoxGeometry(0.05, 0.6, 0.12), mT, 1.26, 1.5, -0.6 + i * 0.3); },
    asm(g) { add(g, rbox(3.6, 0.1, 1.4, 0.05), mT, 0, 0.3, 0); for (let i = 0; i < 5; i++) add(g, rbox(0.42, 0.26, 0.3, 0.04), i % 2 ? mS : mT, -1.5 + i * 0.75, 1.12, -0.7); add(g, new THREE.BoxGeometry(3.6, 0.03, 0.12), mScreen, 0, 2.585, -0.75, false); },
    paint(g) { add(g, new THREE.BoxGeometry(3.2, 0.04, 0.25), mScreen, 0, 2.92, 0.7, false); }, pack(g) { for (const z of [-0.85, 0.85]) add(g, new THREE.BoxGeometry(4.2, 0.1, 0.06), mM, 0, 0.74, z); },
  };
  const detail = (g, id) => {
    DETAIL[id]?.(g);
    const f = FOOT[id]; if (!f) return;
    const [w, d] = f, wide = Math.min(w, 3.4);
    if (id !== 'paint' && id !== 'pack' && id !== 'mill5') { add(g, new THREE.BoxGeometry(w * 0.99, 0.025, 0.02), mT, 0, 0.5, d / 2 - 0.005, false); for (let i = 0; i < 5; i++) add(g, new THREE.BoxGeometry(0.34, 0.03, 0.02), mT, -wide / 2 + 0.45, 0.16 + i * 0.065, d / 2, false); }
    // Control screen on an arm, facing the operator.
    const x = w / 2 + 0.12, z = d / 2 - 0.1; add(g, cyl(0.045, 1.25, 10), mD, x, 0.9, z);
    const s = new THREE.Group(); s.position.set(x, 1.68, z); s.rotation.x = -0.25; g.add(s); add(s, rbox(0.72, 0.5, 0.09, 0.04), mK, 0, -0.25, 0); add(s, new THREE.PlaneGeometry(0.6, 0.38), mScreen, 0, 0, 0.065, false);
  };

  const nodes = MACHINES.map((m, i) => {
    const g = new THREE.Group(); g.position.set(m.x, 0, m.z);
    const id = GROUPS[m.g].id, body = new THREE.Group(), foot = FOOT[id]; g.add(body);
    if (foot) { body.position.y = 0.13; add(g, new THREE.BoxGeometry(foot[0] - 0.24, 0.2, foot[1] - 0.24), mK, 0, 0.1, 0); }
    const spin = BUILD[id](body); detail(body, id);
    const tw = TOWER[id], ty = tw[1] + body.position.y; add(g, cyl(0.035, 0.3, 8), mM, tw[0], ty + 0.1, tw[2]);
    const live = bake(body, spin);
    const halo = new THREE.Mesh(new THREE.RingGeometry(3.0, 3.35, 64), new THREE.MeshBasicMaterial({ color: C.red, transparent: true, opacity: 0, depthWrite: false })); halo.rotation.x = -Math.PI / 2; halo.position.y = 0.035; halo.visible = false; g.add(halo);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(5, 3.6, 3.4), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 1.7; hit.userData = { kind: 'machine', id: i }; g.add(hit);
    scene.add(g);
    return { g, spin, live, halo, hit, tower: [m.x + tw[0], ty + 0.36, m.z + tw[2]], phase: i * 1.7, clock: 0 };
  });

  // Status light: a slim strip on the floor and a lamp on top, both in one draw.
  const lampM = new THREE.MeshBasicMaterial({ color: 0xffffff }), strips = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.4, 0.14).rotateX(-Math.PI / 2), lampM, NM), tops = new THREE.InstancedMesh(cyl(0.1, 0.32, 14), lampM, NM);
  nodes.forEach((n, i) => { const m = new THREE.Matrix4();  tops.setMatrixAt(i, m.makeTranslation(...n.tower)); }); strips.frustumCulled = false; scene.add(strips, tops);

  // ------------------------------------------------------------ shelves and docks
  const racks = ITEMS.map((it, i) => {
    const g = new THREE.Group(), p = RACK[i]; g.position.set(p.x, 0, p.z);
    for (const x of [-1.5, 1.5]) for (const z of [-1.4, 1.4]) add(g, new THREE.BoxGeometry(0.1, 3, 0.1), mD, x, 1.5, z);
    for (const y of [0.12, 1.1, 2.08]) add(g, new THREE.BoxGeometry(3.1, 0.08, 2.9), mW, 0, y, 0);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(3.6, 3.4, 3.6), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 1.6; hit.userData = { kind: 'item', id: i }; g.add(hit);
    for (const z of [-1.4, 1.4]) for (const a of [-1, 1]) { const b = add(g, new THREE.BoxGeometry(0.05, 3.1, 0.05), mD, 0, 1.55, z); b.rotation.z = a * 0.78; } scene.add(g); return { g, hit };
  });
  const box = new THREE.InstancedMesh(rbox(0.62, 0.62, 0.62, 0.05), mat(0xffffff, { roughness: 0.75 }), 5 * 36); box.castShadow = true; box.receiveShadow = true; scene.add(box);
  const boxC = [0xb9bdc4, 0x8d9299, 0xd0a56c, 0x33363c, 0xe9e4da].map((c) => new THREE.Color(c));

  const truck = (flip) => { const g = new THREE.Group(); add(g, rbox(6.4, 3, 2.7, 0.15), mW, 0, 0.7, 0); add(g, rbox(1.9, 2.4, 2.5, 0.3), mD, flip * 4.4, 0.45, 0); add(g, rbox(8.4, 0.25, 2.2, 0.08), mD, flip * 0.9, 0.5, 0); for (const x of [-2.2, -1, 4.5]) for (const z of [-1.1, 1.1]) { const w = add(g, cyl(0.48, 0.4, 24), mK, flip * x, 0.48, z); w.rotation.x = Math.PI / 2; } add(g, rbox(0.12, 0.8, 2.1, 0.04), mK, flip * 5.33, 1.75, 0); for (const z of [-1.36, 1.36]) add(g, new THREE.BoxGeometry(5.8, 0.08, 0.03), mT, 0, 1.1, z); for (const z of [-0.85, 0.85]) add(g, new THREE.BoxGeometry(0.05, 0.14, 0.35), mScreen, flip * 5.37, 1, z, false); bake(g); scene.add(g); g.position.y = -0.55; return g; };
  const trucks = [truck(1), truck(1)], inbound = truck(-1);
  bake(scene, null, [...trucks, inbound, ground, slab, floor, strips, tops, box, ...nodes.flatMap((n) => [...n.live, n.halo])]);

  // ------------------------------------------------------------ parts, pallets, carts, people
  const MAXU = 2600;
  const shaftG = cyl(0.07, 0.62, 10); shaftG.rotateZ(Math.PI / 2);
  const rz = (g, x, y, z) => { g.rotateZ(Math.PI / 2); g.translate(x, y, z); return g; };
  const houseG = mergeG([rz(cyl(0.2, 0.2, 14), 0, 0.2, 0), cyl(0.07, 0.2, 8).translate(0, 0.42, 0), new THREE.BoxGeometry(0.3, 0.05, 0.34).translate(0, 0.02, 0)]);
  const impG = mergeG([cyl(0.2, 0.05, 16).translate(0, 0.03, 0), cyl(0.08, 0.13, 10).translate(0, 0.09, 0)]);
  const pumpG = mergeG([rz(cyl(0.2, 0.18, 14), -0.13, 0.24, 0), rz(cyl(0.14, 0.42, 12), 0.16, 0.24, 0), cyl(0.065, 0.2, 8).translate(-0.13, 0.5, 0), new THREE.BoxGeometry(0.58, 0.05, 0.3).translate(0.03, 0.03, 0)]);
  const im = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; o.count = 0; o.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(o); return o; };
  const parts = { Shaft: im(shaftG, mat(0xffffff, { metalness: 0.7, roughness: 0.3 }), MAXU), Housing: im(houseG, mat(0xffffff, { metalness: 0.25, roughness: 0.5 }), MAXU), Impeller: im(impG, mat(0xffffff, { metalness: 0.7, roughness: 0.32 }), MAXU), Pump: im(pumpG, mat(0xffffff, { metalness: 0.15, roughness: 0.32 }), MAXU), Crate: im(rbox(0.62, 0.55, 0.5, 0.04), mat(0xffffff, { roughness: 0.85 }), MAXU) };
  const base = { Shaft: new THREE.Color(0xc6cad1), Housing: new THREE.Color(0x868b94), Impeller: new THREE.Color(0xcb924f), Raw: new THREE.Color(0x9ba0a8), Pump: new THREE.Color(0x8d929b), Paint: new THREE.Color(C.paint), Crate: new THREE.Color(0xdcc096) };
  const pallets = im(mergeG([...[0, 1, 2, 3, 4].map((i) => new THREE.BoxGeometry(1.75, 0.05, 0.26).translate(0, 0.135, -0.64 + i * 0.32)), ...[-0.8, 0, 0.8].map((x) => new THREE.BoxGeometry(0.12, 0.11, 1.54).translate(x, 0.055, 0))]), mat(0xffffff, { roughness: 0.75 }), 260);
  const carts = im(rbox(1.5, 0.26, 1.3, 0.12), mat(0x17181b, { roughness: 0.3 }), 90);
  // People: trousers and shoes stay dark, the shirt takes the crew colour.
  const limb = (r, h, x, y, z, a, v) => { const g = new THREE.CapsuleGeometry(r, h, 3, 10).rotateZ(a).translate(x, y, z), c = new Float32Array(g.attributes.position.count * 3).fill(v); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
  const bodies = im(mergeG([limb(0.115, 0.55, -0.13, 0.4, 0, 0, 0.16), limb(0.115, 0.55, 0.13, 0.4, 0, 0, 0.16), limb(0.2, 0.34, 0, 1.07, 0, 0, 1).scale(1.18, 1, 0.82), limb(0.072, 0.42, -0.31, 1.06, 0.05, -0.2, 0.9), limb(0.072, 0.42, 0.31, 1.06, 0.05, 0.2, 0.9)]), mat(0xffffff, { roughness: 0.7, vertexColors: true }), SEATS.length);
  const heads = im(new THREE.SphereGeometry(0.17, 18, 14).scale(0.92, 1.1, 1).translate(0, 1.64, 0), mat(0xffffff, { roughness: 0.6 }), SEATS.length);
  const hats = im(mergeG([new THREE.SphereGeometry(0.2, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.69, 0), cyl(0.235, 0.03, 20).translate(0, 1.695, 0.03)]), mat(0xffffff, { roughness: 0.3 }), SEATS.length);
  const crew = [new THREE.Color(0x24262b), new THREE.Color(0x3b6cf6), new THREE.Color(0xf4f4f4)], skin = [0xf0c9a6, 0xc68e63, 0x8a5a3c, 0xe5b48c].map((c) => new THREE.Color(c));
  const white = new THREE.Color(0xffffff), wood = new THREE.Color(0xe2d2b8), hatC = new THREE.Color(0x24262b), lateC = new THREE.Color(C.red), markC = new THREE.Color(C.orange), dimC = new THREE.Color(0xdcdcdc), black = new THREE.Color(0x101114), tmpC = new THREE.Color();
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S1 = new THREE.Vector3(1, 1, 1), P3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), pos = { x: 0, z: 0, a: 0 };
  const put = (mesh, x, y, z, a = 0, c = white, s = 1) => { if (mesh.count >= mesh.instanceMatrix.count) return; const i = mesh.count++; S1.setScalar(s); M4.compose(P3.set(x, y, z), Q.setFromAxisAngle(UP, a), S1); mesh.setMatrixAt(i, M4); mesh.setColorAt(i, c); };

  // ------------------------------------------------------------ read the plan
  let st = null, plan = null, view = { late: new Set(), mark: null, focus: -1, down: new Map(), away: new Set() }, now = 0, bySeat = [], byMach = [], shipOrder = [], shipSlot = [];
  function setPlan(state, p) {
    st = state; plan = p;
    bySeat = SEATS.map(() => []); byMach = Array.from({ length: NM + 1 }, () => []);
    st.ops.forEach((o, i) => { if (p.seat[i] >= 0) bySeat[p.seat[i]].push(i); byMach[p.mach[i]].push(i); });
    for (const l of [...bySeat, ...byMach]) l.sort((a, b) => p.start[a] - p.start[b]);
    // Parking places on the shipping floor, handed out in finishing order.
    shipOrder = st.orders.map((o, k) => ({ k, fin: p.fin[k], leave: st.cal.work(Math.max(o.due, st.cal.end(p.fin[k]) + 45)) })).sort((a, b) => a.fin - b.fin);
    shipSlot = []; const busy = [];
    for (const s of shipOrder) { let q = 0; while (busy[q] > s.fin) q++; busy[q] = s.leave; shipSlot[s.k] = q; }
  }
  const spots = new Map(); // how many pallets wait at each machine this frame

  // Stack n parts on a pallet.
  function load(kind, order, step, a, b, x, y, z, rot, color) {
    const mesh = parts[kind], c = Math.cos(rot), s = Math.sin(rot), per = kind === 'Crate' ? 6 : kind === 'Shaft' ? 16 : 9, cols = kind === 'Crate' ? 2 : kind === 'Shaft' ? 2 : 3;
    const dx = kind === 'Shaft' ? 0.74 : kind === 'Crate' ? 0.72 : 0.52, rows = per / cols, dz = 1.34 / rows, dy = { Shaft: 0.15, Housing: 0.5, Impeller: 0.2, Pump: 0.6, Crate: 0.58 }[kind];
    for (let u = a; u < b; u++) {
      const n = u - a, lay = Math.floor(n / per), k = n % per, lx = (k % cols - (cols - 1) / 2) * dx, lz = (Math.floor(k / cols) - (rows - 1) / 2) * dz;
      const hot = view.mark && view.mark(order, u, step);
      put(mesh, x + lx * c + lz * s, y + (kind === 'Shaft' ? 0.08 : 0) + lay * dy, z - lx * s + lz * c, rot, hot ? markC : view.mark ? tmpC.copy(color).lerp(dimC, 0.75).clone() : color);
    }
  }
  const palletColor = (o) => (o === view.focus ? black : view.mark ? dimC : view.late.has(o) ? lateC : wood);

  function place(t) {
    for (const k in parts) parts[k].count = 0;
    pallets.count = carts.count = bodies.count = heads.count = hats.count = 0; spots.clear();
    const { ops } = st, { start, end, mach } = plan;
    const kindOf = (step) => (ROUTE[step].part === 'Pump' ? (step === 11 ? 'Crate' : 'Pump') : ROUTE[step].part);
    const colorOf = (step, done) => (step === 11 && done ? base.Crate : step > 10 || (step === 10 && done) ? base.Paint : ROUTE[step].part === 'Pump' ? base.Pump : ROUTE[step].part === 'Impeller' ? base.Impeller : ROUTE[step].part === 'Shaft' ? base.Shaft : base.Housing);
    for (let i = 0; i < ops.length; i++) {
      const o = ops[i];
      if (start[i] > t) continue;
      const m = mach[i], home = m === NM;
      if (t < end[i]) {
        // Being made: parts move one by one from the left pallet to the right one.
        const done = Math.floor(o.qty * (t - start[i]) / (end[i] - start[i])), a = home ? V(SHOP.x, SHOP.z) : IN[m], b = home ? V(SHOP.x + 2.3, SHOP.z) : OUT[m], pc = palletColor(o.order);
        const inKind = o.step === 8 ? 'Housing' : o.step === 11 ? 'Pump' : kindOf(o.step);
        if (o.qty > done) { put(pallets, a.x, 0.06, a.z, 0, pc); load(inKind, o.order, o.step, o.from + done, o.from + o.qty, a.x, 0.24, a.z, 0, o.step === 8 ? base.Housing : colorOf(o.step, false)); }
        put(pallets, b.x, 0.06, b.z, 0, pc); if (done) load(kindOf(o.step), o.order, o.step, o.from, o.from + done, b.x, 0.24, b.z, 0, colorOf(o.step, true));
        continue;
      }
      // Finished here: on its way to the next machine, or waiting there.
      let next = -1;
      for (let j = i + 1; j < Math.min(ops.length, i + 13); j++) if (ops[j].order === o.order && ops[j].pre.includes(i)) { next = j; break; }
      if (next < 0) for (let j = ops.length - 1; j > 0 && ops[j].cont != null; j--) if (ops[j].pre.includes(i)) { next = j; break; }
      if (next >= 0 && start[next] <= t && ops[next].cont !== i) continue;
      if (o.step === 11) {
        const s = shipOrder.find((x) => x.k === o.order);
        if (t >= s.leave) continue;
        const to = SHIP(shipSlot[o.order]), f = (t - end[i]) / MOVE;
        travel(o, i, home ? SHOP : OUT[m], to, f, 'Crate', base.Crate); continue;
      }
      if (next < 0) continue;
      const contd = ops[next].cont === i, nm = mach[next], w = contd ? { x: OUT[m].x, z: OUT[m].z } : wait(nm);
      if (contd) { if (start[next] > t || nm !== m) { put(pallets, w.x, 0.06, w.z, 0, palletColor(o.order)); load(kindOf(o.step), o.order, o.step, o.from, o.from + o.qty, w.x, 0.24, w.z, 0, colorOf(o.step, true)); } continue; }
      travel(o, i, home ? V(SHOP.x + 2.3, SHOP.z) : OUT[m], w, (t - end[i]) / MOVE, kindOf(o.step), colorOf(o.step, true));
    }
    // People stand at their machine, or walk to the next one.
    SEATS.forEach((s, k) => {
      const l = bySeat[k]; let cur = -1;
      let lo = 0, hi = l.length - 1; while (lo <= hi) { const c = (lo + hi) >> 1; if (start[l[c]] <= t) { cur = c; lo = c + 1; } else hi = c - 1; }
      const bench = V(-13.2 + k * 1.1, 17.4);
      if (view.away.has(k)) return;
      let a = 0; const at = (i) => (i < 0 ? bench : OP[mach[l[i]]]);
      if (cur >= 0 && t < end[l[cur]]) { pos.x = at(cur).x; pos.z = at(cur).z; a = Math.PI; }
      else {
        const nx = l[cur + 1], from = at(cur), to = nx != null ? OP[mach[nx]] : bench, gone = nx != null ? start[nx] - 9 : cur >= 0 ? end[l[cur]] + 5 : 0;
        if (t < gone) { pos.x = from.x; pos.z = from.z; } else { along(route(from, to), (t - gone) / 9, pos); a = pos.a; }
      }
      put(bodies, pos.x, 0, pos.z, a, crew[s.skill]); put(heads, pos.x, 0, pos.z, a, skin[(k * 3) % 4]); put(hats, pos.x, 0, pos.z, a, s.skill === 2 ? hatC : white);
    });
    for (const m of [...Object.values(parts), pallets, carts, bodies, heads, hats]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  }
  function wait(m) {
    const n = spots.get(m) || 0; spots.set(m, n + 1);
    if (m === NM) return V(SHOP.x - 2 + n * 2, SHOP.z + 2);
    const p = IN[m]; // rows of waiting pallets in front of the machine
    return V(p.x + (n % 3) * 1.95, p.z + 1.75 + Math.floor(n / 3) * 0.5);
  }
  function travel(o, i, from, to, f, kind, color) {
    if (f >= 1) { pos.x = to.x; pos.z = to.z; pos.a = 0; } else { along(route(from, to), f, pos); put(carts, pos.x, 0.02, pos.z, pos.a); }
    const y = f < 1 ? 0.28 : 0.06;
    put(pallets, pos.x, y, pos.z, f < 1 ? pos.a : 0, palletColor(o.order)); load(kind, o.order, o.step, o.from, o.from + o.qty, pos.x, y + 0.18, pos.z, f < 1 ? pos.a : 0, color);
  }

  function shelves(t) {
    let n = 0;
    const used = new Float64Array(st.lots.length);
    st.ops.forEach((o, i) => { if (plan.use[i] && plan.start[i] <= t) for (const [l, k] of plan.use[i]) used[l] += k; });
    ITEMS.forEach((_, it) => {
      let s = 0; st.lots.forEach((l, k) => { if (l.item === it && st.cal.work(l.wall) <= t) s += l.qty - used[k]; });
      const show = Math.min(36, Math.ceil(s / 7));
      for (let k = 0; k < show; k++) { const lay = Math.floor(k / 12), c = k % 12; M4.makeTranslation(RACK[it].x - 1.05 + (c % 4) * 0.7, 0.17 + lay * 0.98, RACK[it].z - 0.8 + Math.floor(c / 4) * 0.8); box.setMatrixAt(n, M4); box.setColorAt(n++, boxC[it]); }
    });
    box.count = n; box.instanceMatrix.needsUpdate = true; if (box.instanceColor) box.instanceColor.needsUpdate = true;
  }
  function docks(t) {
    // Trucks collect at 11 AM and 5 PM, and bring deliveries in the morning.
    const wall = st.cal.wall(t), day = Math.floor(wall / 1440) * 1440;
    [11, 17].forEach((h, k) => { const d = wall - (day + h * 60), x = d < -80 ? 40 : d < -50 ? 40 * (1 - (d + 80) / 30) : d < 6 ? 0 : Math.min(60, (d - 6) ** 2 * 0.09); trucks[k].visible = d > -80 && d < 40; trucks[k].position.set(41.5 + x, -0.55, k ? 2.6 : -2.6); });
    let near = Infinity; for (const l of st.lots) { const d = wall - l.wall; if (Math.abs(d) < Math.abs(near)) near = d; }
    inbound.visible = near > -40 && near < 90; const x = near < -8 ? (-near - 8) * 1.4 : near < 45 ? 0 : (near - 45) * 1.2; inbound.position.set(-42 - x, -0.55, -2);
  }

  // ------------------------------------------------------------ camera
  const HOME = small ? { p: [-52, 66, 78], t: [0, 0, 2] } : { p: [-13, 58, 75], t: [2, 0, 1.5] };
  let fly = null;
  const lookAt = (p, t, ms = 1100) => { fly = { a: cam.position.clone(), b: new THREE.Vector3(...p), c: ctl.target.clone(), d: new THREE.Vector3(...t), s: performance.now(), ms: matchMedia('(prefers-reduced-motion:reduce)').matches ? 1 : ms }; };
  cam.position.set(...HOME.p); ctl.target.set(...HOME.t);
  const focusMachine = (i, ms) => { const m = MACHINES[i], f = small ? 1.5 : 1; lookAt([m.x - 11 * f, 27 * f, m.z + 39 * f], [m.x + (small ? 0 : 2), 0, m.z + (small ? 6 : 7)], ms); };
  // Step back on squarer screens so the whole floor stays in view.
  const home = (ms) => { const f = small ? 1 : Math.max(1, 2.05 / (host.clientWidth / Math.max(1, host.clientHeight))); scene.fog.near = 95 * f; scene.fog.far = 190 * f; lookAt(HOME.p.map((v, i) => HOME.t[i] + (v - HOME.t[i]) * f), HOME.t, ms); };
  ctl.addEventListener('start', () => { fly = null; });

  // ------------------------------------------------------------ picking
  const ray = new THREE.Raycaster(), mv = new THREE.Vector2(), targets = [...nodes.map((n) => n.hit), ...racks.map((r) => r.hit)];
  const pick = (e) => { const r = renderer.domElement.getBoundingClientRect(); mv.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(mv, cam); return ray.intersectObjects(targets, false)[0]?.object.userData || null; };
  let down = null, hov = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', (e) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 7) onPick(pick(e), e); down = null; });
  renderer.domElement.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || e.buttons) return; const h = pick(e); if (h?.id !== hov?.id || h?.kind !== hov?.kind) { hov = h; renderer.domElement.style.cursor = h ? 'pointer' : ''; onHover?.(h); } });

  // Slide the picture sideways so the lists don't cover the factory: a little left
  // for the orders, or right when a panel is open on the left.
  let shift = 84;
  const aside = (on) => { shift = on ? -70 : 84; resize(); };
  function resize() { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h); cam.aspect = w / h; cam.fov = w / h < 0.8 ? 40 : w / h < 1.3 ? 32 : 26; if (w > 1180) cam.setViewOffset(w, h, shift, 0, w, h); else cam.clearViewOffset(); cam.updateProjectionMatrix(); }
  new ResizeObserver(() => { resize(); renderer.render(scene, cam); }).observe(host); resize();
  const project = (x, y, z) => { P3.set(x, y, z).project(cam); return { x: (P3.x + 1) / 2 * host.clientWidth, y: (1 - P3.y) / 2 * host.clientHeight, on: P3.z < 1 }; };

  // ------------------------------------------------------------ draw
  let last = performance.now(), slow = 0, shelfT = -1, frames = 0;
  function draw(t, playing) {
    const real = performance.now(), dt = Math.min(0.1, (real - last) / 1000); last = real; now = t; frames++;
    if (fly) { const k = Math.min(1, (real - fly.s) / fly.ms), e = k * k * (3 - 2 * k); cam.position.lerpVectors(fly.a, fly.b, e); ctl.target.lerpVectors(fly.c, fly.d, e); if (k >= 1) fly = null; }
    ctl.update();
    ctl.target.x = Math.max(-30, Math.min(30, ctl.target.x)); ctl.target.z = Math.max(-18, Math.min(18, ctl.target.z));
    place(t); docks(t);
    if (Math.abs(t - shelfT) > 5) { shelves(t); shelfT = t; }
    nodes.forEach((n, i) => {
      const l = byMach[i]; let on = false;
      for (const j of l) { if (plan.start[j] > t) break; if (t < plan.end[j]) { on = true; break; } }
      const up = view.down.get(i), broken = up && t >= up[0] && t < up[1];
      if (on && playing && !broken) n.clock += dt; n.spin(n.clock + n.phase);
      const lit = broken ? C.red : on ? C.green : 0xb4b7bc; if (n.lit !== lit) { n.lit = lit; tmpC.setHex(lit); strips.setColorAt(i, tmpC); strips.setMatrixAt(i, on || broken ? M4.makeTranslation(MACHINES[i].x, 0.03, MACHINES[i].z + 1.62) : M4.makeScale(0, 0, 0)); strips.instanceMatrix.needsUpdate = true; tops.setColorAt(i, tmpC); strips.instanceColor.needsUpdate = tops.instanceColor.needsUpdate = true; }
      const sel = view.pick === i; n.halo.visible = !!broken || sel; n.halo.material.color.setHex(broken ? C.red : C.black); n.halo.material.opacity = broken ? 0.68 + 0.2 * Math.sin(real / 260) : sel ? 0.5 : 0;
      n.halo.scale.setScalar(broken ? 1 + 0.05 * Math.sin(real / 260) : 1);
    });
    // Shadows move slowly, so weaker devices redraw them every second or third frame.
    renderer.shadowMap.needsUpdate = frames < 3 || !playing || frames % [1, 3, 2, 1][q] === 0;
    renderer.render(scene, cam);
    // Lower the resolution, not the frame rate, when a device struggles.
    if (dt > 0.034) slow++; else slow = Math.max(0, slow - 0.5);
    if (slow > 40 && dpr > 0.75) { dpr = Math.max(0.75, dpr * 0.82); renderer.setPixelRatio(dpr); resize(); renderer.render(scene, cam); slow = 0; }
  }
  const near = () => cam.position.distanceTo(ctl.target) < 62;
  return { setPlan, draw, near, view, focusMachine, home, aside, lookAt, project, MACHINES, refreshShelves: () => { shelfT = -1; }, info: () => ({ q, dpr, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, frames, gpu }), canvas: renderer.domElement };
}
