/* =====================================================
   3. SAND (3D heightfield pile)
   ===================================================== */
sims.sand = (() => {
  const params = { flow: 14, width: 12, slide: 0.35, collapse: 0.65, rumble: 0.5, sweep: 0, streams: 1 };
  const N = coarse ? 72 : 100, SIZE = 200, CELL = SIZE / (N - 1), SPOUT_Y = 300;
  const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414]];
  let prevH = 0, sliding = false, slideT = 0, calm = 0, baseH = 30, peakH = 0, frameN = 0, activeCount = 0, slides = 0, rumbleLvl = 0, Tn, S, C, dS, In, Cacc, geo, streamsM = [], nozzles = [], maxH = 0, time = 0, tcol = 0, terrainCol, c1, c2;
  const fl = new Float32Array(8);

  function bump(x, z, a, s) { return (i, j) => a * Math.exp(-(Math.pow((i / (N - 1) - 0.5) * SIZE - x, 2) + Math.pow((j / (N - 1) - 0.5) * SIZE - z, 2)) / (2 * s * s)); }
  function buildTerrain() {
    const bs = [bump(0, 0, 14, 18), bump(-55, 40, 22, 16), bump(55, 40, 22, 16)];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      let h = 0; for (const b of bs) h += b(i, j);
      Tn[j * N + i] = h;
    }
  }
  function clearSand() { S.fill(0); C.fill(0); }
  function sandColor(out) {
    tcol = (tcol + 0.012) % 2;
    const t = tcol < 1 ? tcol : 2 - tcol;
    const c = c1.clone().lerp(c2, t);
    out[0] = c.r; out[1] = c.g; out[2] = c.b;
  }
  const colTmp = [0, 0, 0];
  function spawnAt(wx, wz, amount, widthU) {
    const ci = (wx / SIZE + 0.5) * (N - 1), cj = (wz / SIZE + 0.5) * (N - 1);
    const sig = Math.max(1, widthU / CELL / 2), rad = Math.ceil(sig * 2.5);
    sandColor(colTmp);
    let tot = 0;
    const cells = [];
    for (let dj = -rad; dj <= rad; dj++) for (let di = -rad; di <= rad; di++) {
      const i = Math.round(ci) + di, j = Math.round(cj) + dj;
      if (i < 2 || j < 2 || i > N - 3 || j > N - 3) continue;
      const w = Math.exp(-(di * di + dj * dj) / (2 * sig * sig));
      cells.push(j * N + i, w); tot += w;
    }
    if (!tot) return;
    for (let k = 0; k < cells.length; k += 2) {
      const idx = cells[k], dh = amount * cells[k + 1] / tot;
      if (Tn[idx] + S[idx] > SPOUT_Y - 15) continue;
      const s0 = S[idx], s1 = s0 + dh;
      for (let c = 0; c < 3; c++) C[idx * 3 + c] = (C[idx * 3 + c] * s0 + colTmp[c] * dh) / s1;
      S[idx] = s1;
    }
  }
  function relax() {
    const dyn = (72 - params.slide * 62) * Math.PI / 180, steep = 64 * Math.PI / 180;
    const maxd = CELL * Math.tan(dyn), maxs = CELL * Math.tan(steep);
    const thrBase = params.collapse > 0 && !sliding ? maxs : maxd, rate = sliding ? 0.4 : 0.12, iters = sliding ? 14 : 5, limF = sliding ? 0.5 : 0.4;
    let active = 0;
    for (let it = 0; it < iters; it++) {
      dS.fill(0); In.fill(0); Cacc.fill(0);
      active = 0;
      for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
        const idx = j * N + i, s = S[idx];
        if (s <= 1e-4) continue;
        const h = Tn[idx] + s;
        let tot = 0, maxExc = 0;
        for (let k = 0; k < 8; k++) {
          const n2 = idx + NB[k][1] * N + NB[k][0], diff = h - (Tn[n2] + S[n2]);
          fl[k] = diff > thrBase * NB[k][2] ? (diff - maxd * NB[k][2]) * rate : 0; tot += fl[k];
          const ex = diff - maxd * NB[k][2]; if (ex > maxExc) maxExc = ex;
        }
        if (tot <= 0) continue;
        const lim = Math.min(s * 0.8, maxExc * limF), sc = tot > lim ? lim / tot : 1;
        active++;
        for (let k = 0; k < 8; k++) {
          if (fl[k] <= 0) continue;
          const f = fl[k] * sc, n2 = idx + NB[k][1] * N + NB[k][0];
          dS[idx] -= f; In[n2] += f;
          Cacc[n2 * 3] += C[idx * 3] * f; Cacc[n2 * 3 + 1] += C[idx * 3 + 1] * f; Cacc[n2 * 3 + 2] += C[idx * 3 + 2] * f;
        }
      }
      for (let idx = 0; idx < N * N; idx++) {
        if (In[idx] === 0 && dS[idx] === 0) continue;
        const keep = S[idx] + dS[idx], s1 = keep + In[idx];
        if (In[idx] > 0 && s1 > 1e-6) for (let c = 0; c < 3; c++) C[idx * 3 + c] = (C[idx * 3 + c] * keep + Cacc[idx * 3 + c]) / s1;
        S[idx] = Math.max(0, s1);
      }
      for (let k = 0; k < N; k++) { S[k] = 0; S[(N - 1) * N + k] = 0; S[k * N] = 0; S[k * N + N - 1] = 0; }
    }
    activeCount = active;
  }
  function currentMaxH() {
    let m = 0;
    for (let idx = 0; idx < N * N; idx++) { const v = Tn[idx] + S[idx]; if (v > m) m = v; }
    return m;
  }
  /* explicit slump events: build a steep spire, then collapse it */
  function slumpLogic(dt) {
    if (params.collapse <= 0) { sliding = false; return; }
    if (!sliding) {
      const rise = 20 + (1.05 - params.collapse) * 140;
      if (frameN % 6 === 0) peakH = currentMaxH();
      if (peakH > baseH + rise) {
        sliding = true; slideT = 0; slides++; calm = 0; prevH = peakH;
        rumbleLvl = Math.min(1.3, 0.7 + (peakH - baseH) / 120);
        blip(70, 0.4, 0.1, 'sawtooth'); blip(110, 0.3, 0.06, 'sawtooth');
      }
    } else {
      slideT += dt; calm += dt;
      rumbleLvl = Math.max(rumbleLvl, Math.min(1, activeCount / 400) * 0.7);
      if (calm >= 0.4) {
        calm = 0;
        const hh = currentMaxH();
        if ((prevH - hh < 1.5 && slideT > 0.8) || slideT > 4) { sliding = false; baseH = hh; peakH = hh; }
        prevH = hh;
      }
    }
  }
  function spoutPos(k, n) {
    if (n === 1) return [params.sweep > 0 ? Math.sin(time * params.sweep * 1.2) * 55 : 0, 0];
    const ang = k / n * TAU + time * params.sweep * 0.8, rad = 48;
    return [Math.cos(ang) * rad, Math.sin(ang) * rad];
  }
  function surfaceAt(x, z) {
    const i = clamp(Math.round((x / SIZE + 0.5) * (N - 1)), 0, N - 1), j = clamp(Math.round((z / SIZE + 0.5) * (N - 1)), 0, N - 1);
    return Tn[j * N + i] + S[j * N + i];
  }
  return {
    label: 'Sand', title: 'Sand',
    desc: 'Sand pours onto a hilly platform and piles up. Tap the ground to add a burst. Drag to look around.',
    params,
    controls: [
      { k: 'flow', label: 'Flow', min: 1, max: 60, step: 1, fmt: v => String(v) },
      { k: 'streams', label: 'Streams', min: 1, max: 5, step: 1, fmt: v => String(v) },
      { k: 'width', label: 'Spout width', min: 4, max: 40, step: 1, fmt: v => v + ' units' },
      { k: 'collapse', label: 'Avalanche frequency', min: 0, max: 1, step: 0.05, fmt: v => v === 0 ? 'Off' : Math.round(v * 100) + '%' },
      { k: 'rumble', label: 'Rumble shake', min: 0, max: 1, step: 0.05, fmt: v => v === 0 ? 'Off' : Math.round(v * 100) + '%' },
      { k: 'slide', label: 'Slipperiness', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
      { k: 'sweep', label: 'Sweep', min: 0, max: 1, step: 0.05, fmt: v => v === 0 ? 'Off' : Math.round(v * 100) + '%' }
    ],
    primary: { label: 'Clear sand', run: () => { clearSand(); slides = 0; sliding = false; baseH = 30; peakH = 0; } },
    secondary: { label: 'Trigger avalanche', run: () => { if (params.collapse > 0) { sliding = true; slideT = 0; calm = 0; prevH = currentMaxH(); slides++; rumbleLvl = 1; blip(70, 0.4, 0.1, 'sawtooth'); } else { const [x] = spoutPos(0, 1); spawnAt(x, 0, 14000, 16); } } },
    init() {
      scene = makeScene(300, -0.8, 2048);
      setCam(0.7, 0.45, 760, 0, 120, 0);
      Tn = new Float32Array(N * N); S = new Float32Array(N * N); C = new Float32Array(N * N * 3);
      dS = new Float32Array(N * N); In = new Float32Array(N * N); Cacc = new Float32Array(N * N * 3);
      activeCount = 0; sliding = false; slideT = 0; calm = 0; baseH = 30; peakH = 0; frameN = 0; slides = 0; rumbleLvl = 0;
      buildTerrain();
      c1 = T.accent.clone(); c2 = mixC(T.accent, T.ink, 0.65);
      terrainCol = mixC(T.muted, T.stage, 0.5);
      geo = gridGeo(N, SIZE, true);
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
      m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      scene.add(m);
      const cg = new THREE.CylinderGeometry(0.9, 0.9, 1, 8), ng = new THREE.ConeGeometry(6, 12, 20);
      streamsM = []; nozzles = [];
      for (let k = 0; k < 5; k++) {
        const st = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: T.accent, transparent: true, opacity: 0.75 }));
        scene.add(st); streamsM.push(st);
        const nz = mesh(ng, T.ink.clone());
        nz.rotation.x = Math.PI; nz.position.y = SPOUT_Y + 6; scene.add(nz); nozzles.push(nz);
      }
      time = 0; tcol = 0;
    },
    tap(e) {
      const p = rayPlane(e, 0);
      if (p && Math.abs(p.x) < SIZE / 2 - 8 && Math.abs(p.z) < SIZE / 2 - 8) spawnAt(p.x, p.z, 3500, 10);
    },
    step(dt) {
      time += dt;
      const n = Math.round(params.streams);
      for (let k = 0; k < 5; k++) {
        const on = k < n;
        streamsM[k].visible = on; nozzles[k].visible = on;
        if (!on) continue;
        const [sx, sz] = spoutPos(k, n);
        spawnAt(sx, sz, params.flow * 750 * dt, params.width);
      }
      frameN++;
      relax();
      slumpLogic(dt);
      rumbleLvl *= Math.exp(-3 * dt);
      const sh = rumbleLvl * params.rumble * 6;
      cam.shake.set(rand(-sh, sh), rand(-sh, sh), rand(-sh, sh));
      for (let k = 0; k < n; k++) {
        const [sx, sz] = spoutPos(k, n), top = surfaceAt(sx, sz);
        streamsM[k].scale.set(1, Math.max(0.1, SPOUT_Y - top), 1);
        streamsM[k].position.set(sx, top + (SPOUT_Y - top) / 2, sz);
        nozzles[k].position.x = sx; nozzles[k].position.z = sz;
      }
    },
    update() {
      const pos = geo.attributes.position.array, col = geo.attributes.color.array;
      let mh = 0;
      for (let idx = 0; idx < N * N; idx++) {
        const s = S[idx];
        pos[idx * 3 + 1] = Tn[idx] + s;
        if (pos[idx * 3 + 1] > mh) mh = pos[idx * 3 + 1];
        const k = Math.min(1, s / 0.8), t = idx * 3;
        col[t] = terrainCol.r + (C[t] - terrainCol.r) * k;
        col[t + 1] = terrainCol.g + (C[t + 1] - terrainCol.g) * k;
        col[t + 2] = terrainCol.b + (C[t + 2] - terrainCol.b) * k;
      }
      maxH = mh;
      geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
      geo.computeVertexNormals();
    },
    hud: () => 'Pile height ' + Math.round(maxH) + (slides ? ' · ' + slides + (slides === 1 ? ' avalanche' : ' avalanches') : '')
  };
})();

