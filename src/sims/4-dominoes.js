/* =====================================================
   4. DOMINOES (3D path)
   ===================================================== */
sims.dominoes = (() => {
  const params = { n: 36, gap: 0.45, speed: 0.35, curve: 0.5 };
  const CAP = 1.2;
  let th = [], om = [], hit = [], groups = [], h = 20, tk = 4, gapPx = 9, state = 'standing', timer = 0, auto = true;

  function build(autoStart, resetCam) {
    if (scene) disposeScene(scene);
    const n = Math.round(params.n);
    const pitch = clamp(520 / n, 6, 16);
    h = pitch / (0.2 + params.gap); tk = 0.2 * h; gapPx = params.gap * h;
    const L = n * pitch, pts = [];
    let px = 0, pz = 0;
    for (let i = 0; i < n; i++) {
      const a = params.curve * 1.7 * Math.sin(TAU * (i * pitch) / (L * 0.6));
      pts.push({ x: px, z: pz, a });
      px += pitch * Math.cos(a); pz += pitch * Math.sin(a);
    }
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2, ext = Math.max(maxX - minX, maxZ - minZ) + h * 2;
    scene = makeScene(ext * 0.7 + 30);
    if (resetCam) setCam(0.55, 0.6, ext * 0.8 + h * 4, 0, h * 0.3, 0);
    groups = [];
    const dg = new THREE.BoxGeometry(h * 0.55, h, tk), lg = new THREE.BoxGeometry(h * 0.5, h * 0.05, tk * 1.04);
    const lineCol = T.stage.clone();
    for (let i = 0; i < n; i++) {
      const p = pts[i], dx = Math.cos(p.a), dz = Math.sin(p.a);
      const g = new THREE.Group();
      g.rotation.order = 'YXZ';
      g.position.set(p.x - cx + dx * tk / 2, 0, p.z - cz + dz * tk / 2);
      g.rotation.y = Math.atan2(dx, dz);
      const col = mixC(T.ink, T.accent, n > 1 ? i / (n - 1) : 0);
      const body = mesh(dg, col); body.position.set(0, h / 2, -tk / 2);
      const line = new THREE.Mesh(lg, new THREE.MeshStandardMaterial({ color: lineCol, roughness: 0.8 }));
      line.position.set(0, h / 2, -tk / 2);
      g.add(body); g.add(line);
      scene.add(g); groups.push(g);
    }
    th = new Array(n).fill(0); om = new Array(n).fill(0); hit = new Array(n).fill(false);
    state = 'standing'; auto = autoStart; timer = 0.8;
  }
  function push() { if (state !== 'standing') return; th[0] = 0.03; om[0] = 0.8; state = 'falling'; }
  function solve(qx, qy) {
    const f = a => qx * Math.cos(a) - qy * Math.sin(a) + tk;
    if (f(0) <= 0) return 0;
    if (f(Math.PI / 2) > 0) return Math.PI / 2;
    let lo = 0, hi = Math.PI / 2;
    for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; }
    return hi;
  }
  return {
    label: 'Dominoes', title: 'Dominoes',
    desc: 'A winding line of dominoes tips over one by one. Tap to topple a standing line. Drag to look around.',
    params,
    controls: [
      { k: 'n', label: 'Dominoes', min: 8, max: 70, step: 1, fmt: v => String(v) },
      { k: 'gap', label: 'Spacing', min: 0.15, max: 0.8, step: 0.01, fmt: v => Math.round(v * 100) + '%' },
      { k: 'curve', label: 'Curviness', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
      { k: 'speed', label: 'Fall speed', min: 0.08, max: 2, step: 0.01, fmt: v => v.toFixed(2) + '×' }
    ],
    primary: { label: 'Restart', run: () => build(true, false) },
    secondary: { label: 'Reset only', run: () => build(false, false) },
    onParam(k) { if (k === 'n' || k === 'gap' || k === 'curve') build(true, k !== 'gap'); },
    init() { scene = null; build(true, true); },
    tap() { push(); },
    step(dt) {
      if (state === 'standing' && auto) { timer -= dt; if (timer <= 0) push(); }
      const n = th.length, SUB = 6, hs = dt / SUB;
      const Gs = 4 * params.speed * params.speed * (70 / h), pitch = tk + gapPx;
      for (let s = 0; s < SUB; s++) {
        for (let i = 0; i < n; i++) {
          if (i > 0 && th[i - 1] > 0) {
            const tp = th[i - 1];
            const qx = h * Math.sin(tp) - pitch, qy = h * Math.cos(tp);
            if (qx + tk > 0) {
              const need = solve(qx, qy);
              if (need > th[i]) { th[i] = need; om[i] = Math.max(om[i], om[i - 1] * 0.5); }
            }
          }
          if (th[i] > 0) {
            if (!hit[i]) { hit[i] = true; blip(380 + (i % 16) * 28, 0.04, 0.07, 'triangle'); }
            om[i] += Gs * (Math.sin(th[i]) + 0.25) * hs;
            th[i] += om[i] * hs;
            const cap = i === n - 1 ? Math.PI / 2 : CAP;
            if (th[i] > cap) { th[i] = cap; om[i] = 0; }
          }
        }
      }
    },
    update() { for (let i = 0; i < groups.length; i++) groups[i].rotation.x = th[i]; },
    hud: () => state === 'standing' && !auto ? 'Tap to topple' : ''
  };
})();

