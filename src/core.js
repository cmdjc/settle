(() => {
const $ = s => document.querySelector(s);
const stage = $('#stage'), canvas = $('#c');
if (typeof THREE === 'undefined') {
  $('#hint').textContent = 'Could not load the 3D library. Check your connection and reload.';
  return;
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
let W = 1, H = 1;

/* ---------- theme ---------- */
let T = {}, themeVer = 0;
const mixC = (a, b, t) => a.clone().lerp(b, t);
function readTheme() {
  const s = getComputedStyle(document.documentElement);
  T = {};
  for (const k of ['stage', 'ink', 'muted', 'line', 'soft', 'accent']) T[k] = new THREE.Color(s.getPropertyValue('--' + k).trim());
  themeVer++;
}

/* ---------- sound ---------- */
let actx = null, soundOn = false, lastBlip = 0;
function blip(f, d = 0.05, v = 0.05, type = 'triangle') {
  if (!soundOn || !actx) return;
  const now = actx.currentTime;
  if (now - lastBlip < 0.02) return;
  lastBlip = now;
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(v, now);
  g.gain.exponentialRampToValueAtTime(0.0001, now + d);
  o.connect(g); g.connect(actx.destination);
  o.start(now); o.stop(now + d + 0.02);
}
$('#snd').addEventListener('change', e => {
  soundOn = e.target.checked;
  if (soundOn) {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.resume) actx.resume();
    blip(520, 0.08, 0.05);
  }
});

/* ---------- renderer, camera, scene helpers ---------- */
const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || Math.min(window.innerWidth || 1000, window.innerHeight || 1000) < 520;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 20000);
const cam = { yaw: 0.6, pitch: 0.5, dist: 500, target: new THREE.Vector3(), shake: new THREE.Vector3() };
let scene = null;
const raycaster = new THREE.Raycaster();

function setCam(yaw, pitch, dist, tx, ty, tz) {
  cam.yaw = yaw; cam.pitch = pitch; cam.dist = dist; cam.target.set(tx, ty, tz); cam.shake.set(0, 0, 0);
}
function placeCamera() {
  const d = cam.dist * Math.max(1, 1.15 / (W / H)), cp = Math.cos(cam.pitch);
  camera.position.set(
    cam.target.x + d * Math.sin(cam.yaw) * cp,
    cam.target.y + d * Math.sin(cam.pitch),
    cam.target.z + d * Math.cos(cam.yaw) * cp);
  camera.position.add(cam.shake);
  camera.lookAt(cam.target);
  if (scene && scene.fog) { scene.fog.near = d * 1.4; scene.fog.far = d * 4; }
}
function makeScene(ext, floorY = 0, mapSize = 1024) {
  const sc = new THREE.Scene();
  sc.background = T.stage.clone();
  sc.fog = new THREE.Fog(T.stage.clone(), 100, 1000);
  sc.add(new THREE.HemisphereLight(0xffffff, mixC(T.muted, T.stage, 0.5), 0.62));
  const sun = new THREE.DirectionalLight(0xffffff, 0.5);
  sun.position.set(-0.55 * ext, 1.5 * ext, 0.7 * ext);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mapSize, mapSize);
  const sh = sun.shadow.camera;
  sh.left = -ext * 1.1; sh.right = ext * 1.1; sh.top = ext * 1.1; sh.bottom = -ext * 1.1;
  sh.near = ext * 0.2; sh.far = ext * 5;
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = ext * 0.004;
  sc.add(sun); sc.add(sun.target);
  const floorGeo = new THREE.CircleGeometry(ext * 40, 48);
  floorGeo.rotateX(-Math.PI / 2);
  const floor = new THREE.Mesh(floorGeo, new THREE.MeshStandardMaterial({ color: mixC(T.soft, T.stage, 0.3), roughness: 1 }));
  floor.position.y = floorY; floor.receiveShadow = true;
  sc.add(floor);
  return sc;
}
function disposeScene(sc) {
  if (!sc) return;
  sc.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    const m = o.material;
    if (m) for (const mm of (Array.isArray(m) ? m : [m])) { if (mm.map) mm.map.dispose(); mm.dispose(); }
  });
}
function mesh(geo, color, opts = {}) {
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.8 }, opts)));
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function rayPlane(e, y) {
  const r = canvas.getBoundingClientRect();
  raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const o = raycaster.ray.origin, d = raycaster.ray.direction;
  if (Math.abs(d.y) < 1e-6) return null;
  const t = (y - o.y) / d.y;
  if (t < 0) return null;
  return new THREE.Vector3(o.x + d.x * t, y, o.z + d.z * t);
}
function gridGeo(N, size, withColor) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(N * N * 3);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const p = (j * N + i) * 3;
    pos[p] = (i / (N - 1) - 0.5) * size; pos[p + 2] = (j / (N - 1) - 0.5) * size;
  }
  const idx = [];
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  if (withColor) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * N * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(idx);
  return g;
}
const easeOutBack = t => { t = clamp(t, 0, 1); return 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2); };

/* ---------- 3D sphere physics (faces + balls) ---------- */
function collide3(items, bounce, passes = 2) {
  const n = items.length;
  if (n < 2) return;
  let mr = 0;
  for (const a of items) if (a.er > mr) mr = a.er;
  if (mr < 0.3) return;
  const cs = mr * 2, nxt = new Int32Array(n);
  for (let pass = 0; pass < passes; pass++) {
    const grid = new Map();
    for (let i = 0; i < n; i++) {
      const a = items[i];
      a.cx = Math.floor(a.x / cs); a.cy = Math.floor(a.y / cs); a.cz = Math.floor(a.z / cs);
      const key = ((a.cx + 512) * 1024 + (a.cy + 512)) * 1024 + (a.cz + 512);
      const hd = grid.get(key);
      nxt[i] = hd === undefined ? -1 : hd;
      grid.set(key, i);
    }
    for (let i = 0; i < n; i++) {
      const a = items[i];
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) for (let oz = -1; oz <= 1; oz++) {
        const key = ((a.cx + ox + 512) * 1024 + (a.cy + oy + 512)) * 1024 + (a.cz + oz + 512);
        let j = grid.get(key);
        if (j === undefined) continue;
        for (; j !== -1; j = nxt[j]) {
          if (j <= i) continue;
          const b = items[j];
          let dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
          const m = a.er + b.er, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= m * m) continue;
          let d = Math.sqrt(d2);
          if (d < 1e-4) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; dz = Math.random() - 0.5; d = Math.hypot(dx, dy, dz) || 1; }
          const nx = dx / d, ny = dy / d, nz = dz / d, ov = m - d;
          const ma = a.er * a.er * a.er, mb = b.er * b.er * b.er, wa = mb / (ma + mb), wb = 1 - wa;
          a.x -= nx * ov * wa * 0.6; a.y -= ny * ov * wa * 0.6; a.z -= nz * ov * wa * 0.6;
          b.x += nx * ov * wb * 0.6; b.y += ny * ov * wb * 0.6; b.z += nz * ov * wb * 0.6;
          if (pass === 0) {
            const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz;
            if (rv < 0) {
              const e = rv < -40 ? bounce : 0, jn = -(1 + e) * rv;
              a.vx -= nx * jn * wa; a.vy -= ny * jn * wa; a.vz -= nz * jn * wa;
              b.vx += nx * jn * wb; b.vy += ny * jn * wb; b.vz += nz * jn * wb;
            }
          }
        }
      }
    }
  }
}
function stepSpheres(items, dt, o) {
  const SUB = o.fast ? 1 : 2, h = dt / SUB, B = o.B;
  for (let s = 0; s < SUB; s++) {
    for (const a of items) {
      a.er = a.r * (a.sc === undefined ? 1 : Math.min(1, Math.max(0, a.sc)));
      a.vy -= o.g * h; a.x += a.vx * h; a.y += a.vy * h; a.z += a.vz * h;
      const e = a.er;
      if (a.x < -B + e) { a.x = -B + e; if (a.vx < 0) a.vx = -a.vx * o.bounce; }
      else if (a.x > B - e) { a.x = B - e; if (a.vx > 0) a.vx = -a.vx * o.bounce; }
      if (a.z < -B + e) { a.z = -B + e; if (a.vz < 0) a.vz = -a.vz * o.bounce; }
      else if (a.z > B - e) { a.z = B - e; if (a.vz > 0) a.vz = -a.vz * o.bounce; }
      if (a.y < e) {
        a.y = e;
        if (a.vy < 0) {
          if (o.onFloor && -a.vy > 120) o.onFloor(a);
          a.vy = -a.vy * o.bounce;
          if (Math.abs(a.vy) < 15) a.vy = 0;
        }
        a.vx *= 0.99; a.vz *= 0.99;
      }
    }
    if (o.pegs) {
      for (const a of items) for (const p of o.pegs) {
        const dx = a.x - p.x, dz = a.z - p.z, m = a.er + o.PR;
        if (a.y > p.y) {
          const dy = a.y - p.y, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < m * m) {
            const d = Math.sqrt(d2) || 0.001, nx = dx / d, ny = dy / d, nz = dz / d;
            a.x = p.x + nx * m; a.y = p.y + ny * m; a.z = p.z + nz * m;
            const vn = a.vx * nx + a.vy * ny + a.vz * nz;
            if (vn < 0) { const k = (1 + o.bounce) * vn; a.vx -= k * nx; a.vy -= k * ny; a.vz -= k * nz; }
          }
        } else {
          const d2 = dx * dx + dz * dz;
          if (d2 < m * m) {
            const d = Math.sqrt(d2) || 0.001, nx = dx / d, nz = dz / d;
            a.x = p.x + nx * m; a.z = p.z + nz * m;
            const vn = a.vx * nx + a.vz * nz;
            if (vn < 0) { const k = (1 + o.bounce) * vn; a.vx -= k * nx; a.vz -= k * nz; }
          }
        }
      }
    }
    collide3(items, o.bounce, o.fast ? 1 : 2);
  }
}

const sims = {};

