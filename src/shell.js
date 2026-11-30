/* ---------- app shell ---------- */
const order = ['sheet', 'faces', 'sand', 'dominoes', 'balls', 'blocks', 'wrecker', 'ripples'];
let cur = null, curId = '', lastHud = '';

function buildControls() {
  const box = $('#controls');
  box.innerHTML = '';
  for (const c of cur.controls) {
    const row = document.createElement('label');
    row.className = 'row';
    const v = cur.params[c.k];
    row.innerHTML = '<span class="rl"><span>' + c.label + '</span><output>' + c.fmt(v) + '</output></span>' +
      '<input type="range" min="' + c.min + '" max="' + c.max + '" step="' + c.step + '" value="' + v + '">';
    const inp = row.querySelector('input'), out = row.querySelector('output');
    inp.addEventListener('input', () => {
      const val = +inp.value;
      cur.params[c.k] = val;
      out.textContent = c.fmt(val);
      if (cur.onParam) cur.onParam(c.k);
    });
    box.appendChild(row);
  }
}
function select(id) {
  if (scene) { disposeScene(scene); scene = null; }
  curId = id; cur = sims[id];
  document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.id === id)));
  $('#simTitle').textContent = cur.title;
  $('#simDesc').textContent = cur.desc;
  buildControls();
  const p = $('#primary'), s = $('#secondary');
  p.textContent = cur.primary.label; p.onclick = cur.primary.run;
  if (cur.secondary) { s.hidden = false; s.textContent = cur.secondary.label; s.onclick = cur.secondary.run; }
  else s.hidden = true;
  const t3 = $('#tertiary');
  if (cur.tertiary) { t3.hidden = false; t3.textContent = cur.tertiary.label; t3.onclick = cur.tertiary.run; }
  else t3.hidden = true;
  cur.init();
}
const tabs = $('#tabs');
for (const id of order) {
  const b = document.createElement('button');
  b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.id = id; b.textContent = sims[id].label;
  b.addEventListener('click', () => select(id));
  tabs.appendChild(b);
}

/* adaptive quality: lower the resolution (then shadows) when frames get slow */
const dpr = window.devicePixelRatio || 1;
const PR_LEVELS = [Math.min(dpr, coarse ? 1.5 : 2), 1.25, 1, 0.8, 0.65].filter((v, i, a) => i === 0 || v < a[i - 1]);
let prLevel = 0, shadowsOn = true, slowCount = 0, fastCount = 0, ema = 16, qualityNote = '';
function measure() {
  const r = stage.getBoundingClientRect();
  W = Math.max(1, Math.floor(r.width)); H = Math.max(1, Math.floor(r.height));
  renderer.setPixelRatio(PR_LEVELS[prLevel]);
  renderer.setSize(W, H, false);
  camera.aspect = W / H; camera.updateProjectionMatrix();
}
function setShadows(on) {
  if (shadowsOn === on) return;
  shadowsOn = on;
  renderer.shadowMap.enabled = on;
  if (scene) scene.traverse(o => { if (o.material) for (const m of (Array.isArray(o.material) ? o.material : [o.material])) m.needsUpdate = true; });
}
function governor(dtMs) {
  ema += (dtMs - ema) * 0.08;
  if (ema > 27) { slowCount++; fastCount = 0; } else if (ema < 15) { fastCount++; slowCount = 0; } else { slowCount = 0; fastCount = 0; }
  if (slowCount > 70) {
    slowCount = 0;
    if (prLevel < PR_LEVELS.length - 1) { prLevel++; measure(); qualityNote = ' · resolution ' + Math.round(PR_LEVELS[prLevel] / PR_LEVELS[0] * 100) + '%'; }
    else if (shadowsOn) { setShadows(false); qualityNote += ' · shadows off'; }
  }
  if (fastCount > 600 && (prLevel > 0 || !shadowsOn)) {
    fastCount = 0;
    if (!shadowsOn) { setShadows(true); qualityNote = qualityNote.replace(' · shadows off', ''); }
    else { prLevel--; measure(); qualityNote = prLevel ? ' · resolution ' + Math.round(PR_LEVELS[prLevel] / PR_LEVELS[0] * 100) + '%' : ''; }
  }
}
new ResizeObserver(measure).observe(stage);
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { readTheme(); if (cur) select(curId); });

/* ---------- pointer: orbit, pinch, tap ---------- */
const ptrs = new Map();
let down = null;
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  down = { t: performance.now(), moved: 0, multi: ptrs.size > 1 || (down && down.multi && ptrs.size > 1) };
});
canvas.addEventListener('pointermove', e => {
  const p = ptrs.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (ptrs.size === 1) {
    cam.yaw -= dx * 0.006;
    cam.pitch = clamp(cam.pitch + dy * 0.006, 0.08, 1.45);
  } else if (ptrs.size === 2) {
    const other = [...ptrs.entries()].find(([id]) => id !== e.pointerId)[1];
    const d0 = Math.hypot(p.x - other.x, p.y - other.y), d1 = Math.hypot(e.clientX - other.x, e.clientY - other.y);
    if (d1 > 0 && d0 > 0) cam.dist = clamp(cam.dist * d0 / d1, 20, 5000);
  }
  if (down) { down.moved += Math.abs(dx) + Math.abs(dy); if (ptrs.size > 1) down.multi = true; }
  p.x = e.clientX; p.y = e.clientY;
});
function endPtr(e, cancelled) {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  if (!cancelled && down && !down.multi && down.moved < 6 && performance.now() - down.t < 400 && ptrs.size === 0) {
    if (cur && cur.tap) cur.tap(e);
  }
  if (ptrs.size === 0) down = null;
}
canvas.addEventListener('pointerup', e => endPtr(e, false));
canvas.addEventListener('pointercancel', e => endPtr(e, true));
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.001), 20, 5000);
}, { passive: false });

/* ---------- main loop ---------- */
let last = 0;
function frame(ts) {
  const raw = (ts - last) || 16;
  const dt = Math.min(0.033, raw / 1000 || 0.016);
  last = ts;
  if (raw < 250 && !document.hidden) governor(raw);
  if (cur && scene) {
    cur.step(dt);
    placeCamera();
    if (cur.update) cur.update();
    renderer.render(scene, camera);
    const hud = cur.hud() + qualityNote;
    if (hud !== lastHud) { $('#hint').textContent = hud; lastHud = hud; }
  }
  requestAnimationFrame(frame);
}

if (coarse) {
  sims.faces.params.max = 250; sims.wrecker.params.n = 5; sims.sheet.params.panels = 6; sims.balls.params.flow = 10;
}
readTheme();
measure();
select('sheet');
requestAnimationFrame(frame);
})();
