/* =====================================================
   7. RIPPLES (3D water)
   ===================================================== */
sims.ripples = (() => {
  const params = { speed: 0.34, damp: 0.08, size: 12, rain: 5, edge: 0.4, punch: 4, depth: 40, floaters: 8, fsize: 9, spray: 0.6 };
  const N = coarse ? 80 : 110, SIZE = 220, CELL = SIZE / (N - 1);
  let spray = null, sprayPos, sprayVel, sprayLife, floaters = [], h, hp, hn, geo, acc = 0, rainAcc = 0, edgeSrc = [], base, deep;

  function drop(wx, wz, amp) {
    const ci = Math.round((wx / SIZE + 0.5) * (N - 1)), cj = Math.round((wz / SIZE + 0.5) * (N - 1));
    const sig = 2.4 * Math.sqrt(Math.max(1, params.size / 12)), rad = Math.min(30, Math.ceil(sig * 3.3));
    for (let dj = -rad; dj <= rad; dj++) for (let di = -rad; di <= rad; di++) {
      const i = ci + di, j = cj + dj;
      if (i < 1 || j < 1 || i > N - 2 || j > N - 2) continue;
      const v = -amp * 1.6 * Math.exp(-(di * di + dj * dj) / (2 * sig * sig));
      h[j * N + i] += v; hp[j * N + i] += v;
    }
  }
  function simStep() {
    const c2 = Math.min(0.48, params.speed * params.depth / 40), d0 = 1 - params.damp * 0.004;
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const idx = j * N + i;
      const lap = h[idx - 1] + h[idx + 1] + h[idx - N] + h[idx + N] - 4 * h[idx];
      const e = Math.min(i, j, N - 1 - i, N - 1 - j);
      let d = d0;
      if (e < 10 && params.edge > 0) { const q = (10 - e) / 10; d *= 1 - params.edge * 0.25 * q * q; }
      hn[idx] = (2 * h[idx] - hp[idx] + c2 * lap) * d;
    }
    const tmp = hp; hp = h; h = hn; hn = tmp;
  }
  const UP = new THREE.Vector3(0, 1, 0), tmpN = new THREE.Vector3();
  function vis(i, j) {
    const Lm = params.depth * 0.9;
    i = clamp(i, 0, N - 1); j = clamp(j, 0, N - 1);
    return Lm * Math.tanh(h[j * N + i] * params.punch / Lm);
  }
  function surf(x, z) {
    const fx = clamp((x / SIZE + 0.5) * (N - 1), 0, N - 1.001), fz = clamp((z / SIZE + 0.5) * (N - 1), 0, N - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    return vis(i, j) * (1 - u) * (1 - v) + vis(i + 1, j) * u * (1 - v) + vis(i, j + 1) * (1 - u) * v + vis(i + 1, j + 1) * u * v;
  }
  function buildFloaters() {
    for (const f of floaters) { scene.remove(f.mesh); f.mesh.geometry.dispose(); f.mesh.material.dispose(); }
    floaters = [];
    const cols = [new THREE.Color('#FF7A45'), mixC(T.stage, T.muted, 0.1), T.ink.clone(), new THREE.Color('#FFC857')];
    for (let i = 0; i < Math.round(params.floaters); i++) {
      const sz = params.fsize * rand(0.8, 1.2), kind = i % 3;
      const geo = kind === 0 ? new THREE.SphereGeometry(sz, 20, 14) : kind === 1 ? new THREE.BoxGeometry(sz * 1.7, sz * 1.7, sz * 1.7) : new THREE.CylinderGeometry(sz * 0.8, sz * 0.8, sz * 1.8, 20);
      const m = mesh(geo, cols[i % cols.length], { roughness: 0.45 });
      scene.add(m);
      floaters.push({ mesh: m, x: rand(-SIZE * 0.4, SIZE * 0.4), z: rand(-SIZE * 0.4, SIZE * 0.4), y: 0, vx: 0, vy: 0, vz: 0, sz, nx: 0, ny: 1, nz: 0, spin: rand(0, TAU) });
    }
  }
  function stepFloaters(dt) {
    const d = CELL * 1.5, lim = SIZE / 2 - 8;
    for (const f of floaters) {
      const y0 = surf(f.x, f.z);
      const gx = (surf(f.x + d, f.z) - surf(f.x - d, f.z)) / (2 * d), gz = (surf(f.x, f.z + d) - surf(f.x, f.z - d)) / (2 * d);
      f.vx += -gx * 900 * dt; f.vz += -gz * 900 * dt;
      const damp = Math.exp(-1.6 * dt); f.vx *= damp; f.vz *= damp;
      f.x += f.vx * dt; f.z += f.vz * dt;
      if (f.x < -lim) { f.x = -lim; f.vx = Math.abs(f.vx) * 0.5; } else if (f.x > lim) { f.x = lim; f.vx = -Math.abs(f.vx) * 0.5; }
      if (f.z < -lim) { f.z = -lim; f.vz = Math.abs(f.vz) * 0.5; } else if (f.z > lim) { f.z = lim; f.vz = -Math.abs(f.vz) * 0.5; }
      const target = y0 + f.sz * 0.35;
      f.vy += ((target - f.y) * 220 - f.vy * 7) * dt;
      f.y += f.vy * dt;
      const k = Math.min(1, dt * 10), m = Math.hypot(gx, 1, gz);
      f.nx += (-gx / m - f.nx) * k; f.ny += (1 / m - f.ny) * k; f.nz += (-gz / m - f.nz) * k;
      f.spin += dt * 0.25;
    }
  }
  const MAXS = 500;
  function stepSpray(dt) {
    const Lm = params.depth * 0.9;
    for (let k = 0; k < 40 * params.spray; k++) {
      const i = 2 + Math.floor(Math.random() * (N - 4)), j = 2 + Math.floor(Math.random() * (N - 4)), idx = j * N + i;
      const rate = (h[idx] - hp[idx]) * params.punch, top = Lm * Math.tanh(h[idx] * params.punch / Lm);
      if (rate < 1.1 || top < 5) continue;
      for (let p = 0; p < MAXS; p++) {
        if (sprayLife[p] > 0) continue;
        sprayLife[p] = rand(0.6, 1.4);
        sprayPos[p * 3] = (i / (N - 1) - 0.5) * SIZE; sprayPos[p * 3 + 1] = top; sprayPos[p * 3 + 2] = (j / (N - 1) - 0.5) * SIZE;
        sprayVel[p * 3] = rand(-12, 12); sprayVel[p * 3 + 1] = Math.min(90, 25 + rate * 18) * rand(0.6, 1); sprayVel[p * 3 + 2] = rand(-12, 12);
        break;
      }
    }
    for (let p = 0; p < MAXS; p++) {
      if (sprayLife[p] <= 0) { sprayPos[p * 3 + 1] = -1e5; continue; }
      sprayLife[p] -= dt;
      sprayVel[p * 3 + 1] -= 260 * dt;
      sprayPos[p * 3] += sprayVel[p * 3] * dt; sprayPos[p * 3 + 1] += sprayVel[p * 3 + 1] * dt; sprayPos[p * 3 + 2] += sprayVel[p * 3 + 2] * dt;
      if (sprayPos[p * 3 + 1] < -params.depth * 0.5) sprayLife[p] = 0;
    }
    spray.geometry.attributes.position.needsUpdate = true;
  }
  return {
    label: 'Ripples', title: 'Ripples',
    desc: 'A block of water with raindrops. Tap the surface to make a drop. Drag to look around.',
    params,
    controls: [
      { k: 'speed', label: 'Wave speed', min: 0.1, max: 0.48, step: 0.01, fmt: v => v.toFixed(2) },
      { k: 'damp', label: 'Fade out', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
      { k: 'punch', label: 'Wave height', min: 1, max: 8, step: 0.1, fmt: v => v.toFixed(1) + '×' },
      { k: 'depth', label: 'Water depth', min: 10, max: 120, step: 5, fmt: v => v + ' units' },
      { k: 'size', label: 'Drop size', min: 1, max: 240, step: 1, fmt: v => String(v) },
      { k: 'rain', label: 'Rain', min: 0, max: 15, step: 0.1, fmt: v => v === 0 ? 'Off' : v.toFixed(1) + '/s' },
      { k: 'edge', label: 'Edge absorb', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
      { k: 'floaters', label: 'Floating toys', min: 0, max: 40, step: 1, fmt: v => String(v) },
      { k: 'fsize', label: 'Toy size', min: 4, max: 24, step: 1, fmt: v => v + ' units' },
      { k: 'spray', label: 'Foam and spray', min: 0, max: 1, step: 0.05, fmt: v => v === 0 ? 'Off' : Math.round(v * 100) + '%' }
    ],
    primary: { label: 'Calm water', run: () => { h.fill(0); hp.fill(0); hn.fill(0); } },
    secondary: { label: 'Storm', run: () => { for (let i = 0; i < 10; i++) drop(rand(-SIZE * 0.4, SIZE * 0.4), rand(-SIZE * 0.4, SIZE * 0.4), params.size * rand(2, 4)); } },
    onParam(k) { if (k === 'depth') this.init(true); else if (k === 'floaters' || k === 'fsize') buildFloaters(); },
    init(keepCam) {
      const DEPTH = params.depth;
      if (keepCam && scene) disposeScene(scene);
      scene = makeScene(200, -DEPTH - 0.5);
      if (!keepCam) setCam(0.6, 0.6, 340, 0, -4, 0);
      h = new Float32Array(N * N); hp = new Float32Array(N * N); hn = new Float32Array(N * N);
      base = mixC(T.accent, T.stage, 0.15); deep = mixC(T.accent, T.ink, 0.55);
      const nTop = N * N, nExtra = 4 * N * 2;
      geo = gridGeo(N, SIZE, true);
      const pos = new Float32Array((nTop + nExtra) * 3), col = new Float32Array((nTop + nExtra) * 3);
      pos.set(geo.attributes.position.array); 
      const idx = Array.from(geo.index.array);
      edgeSrc = [];
      for (let s = 0; s < 4; s++) for (let k = 0; k < N; k++) {
        const src = s === 0 ? k : s === 1 ? (N - 1) * N + k : s === 2 ? k * N : k * N + N - 1;
        const v = nTop + (s * N + k) * 2;
        edgeSrc.push(src);
        pos[v * 3] = geo.attributes.position.array[src * 3]; pos[v * 3 + 2] = geo.attributes.position.array[src * 3 + 2];
        pos[(v + 1) * 3] = pos[v * 3]; pos[(v + 1) * 3 + 1] = -DEPTH; pos[(v + 1) * 3 + 2] = pos[v * 3 + 2];
        col[(v + 1) * 3] = deep.r; col[(v + 1) * 3 + 1] = deep.g; col[(v + 1) * 3 + 2] = deep.b;
        if (k < N - 1) { const a = v, b = v + 1, c = v + 2, d = v + 3; idx.push(a, b, c, c, b, d); }
      }
      geo.dispose();
      geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setIndex(idx);
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.1, side: THREE.DoubleSide }));
      m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      scene.add(m);
      acc = 0; rainAcc = 0;
      sprayPos = new Float32Array(MAXS * 3).fill(0); sprayVel = new Float32Array(MAXS * 3); sprayLife = new Float32Array(MAXS);
      for (let p = 0; p < MAXS; p++) sprayPos[p * 3 + 1] = -1e5;
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3).setUsage(THREE.DynamicDrawUsage));
      const dc = document.createElement('canvas'); dc.width = dc.height = 32;
      const dg = dc.getContext('2d'); dg.fillStyle = '#fff'; dg.beginPath(); dg.arc(16, 16, 15, 0, TAU); dg.fill();
      spray = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 4.2, map: new THREE.CanvasTexture(dc), alphaTest: 0.4, transparent: true, opacity: 0.95, sizeAttenuation: true }));
      spray.frustumCulled = false; scene.add(spray);
      buildFloaters();
      drop(0, 0, params.size * 3);
    },
    tap(e) {
      const p = rayPlane(e, 0);
      if (p && Math.abs(p.x) < SIZE / 2 && Math.abs(p.z) < SIZE / 2) drop(p.x, p.z, params.size);
    },
    step(dt) {
      rainAcc += dt * params.rain;
      while (rainAcc >= 1) { rainAcc -= 1; drop(rand(-SIZE * 0.4, SIZE * 0.4), rand(-SIZE * 0.4, SIZE * 0.4), params.size * rand(0.6, 1.2)); }
      acc += dt;
      let n = 0;
      while (acc >= 1 / 60 && n < 3) { simStep(); simStep(); acc -= 1 / 60; n++; }
      if (n >= 3) acc = 0;
      stepFloaters(dt);
      stepSpray(dt);
    },
    update() {
      for (const f of floaters) {
        f.mesh.position.set(f.x, f.y, f.z);
        tmpN.set(f.nx, f.ny, f.nz).normalize();
        f.mesh.quaternion.setFromUnitVectors(UP, tmpN);
        f.mesh.rotateY(f.spin);
      }
      const pos = geo.attributes.position.array, col = geo.attributes.color.array, nTop = N * N, Lm = params.depth * 0.9;
      for (let idx = 0; idx < nTop; idx++) {
        const v = Lm * Math.tanh(h[idx] * params.punch / Lm);
        let foam = 0;
        if (params.spray > 0) {
          const ii = idx % N, jj = (idx / N) | 0;
          if (ii > 0 && jj > 0 && ii < N - 1 && jj < N - 1) {
            const sl = (Math.abs(h[idx + 1] - h[idx - 1]) + Math.abs(h[idx + N] - h[idx - N])) * params.punch;
            foam = clamp((sl - 4) / 8, 0, 1) * params.spray * (v > 0 ? 1 : 0.35);
          }
        }
        pos[idx * 3 + 1] = v;
        const t = clamp(v / 9, -1, 1), k = idx * 3;
        if (t >= 0) { col[k] = base.r + (1 - base.r) * t * 0.95; col[k + 1] = base.g + (1 - base.g) * t * 0.95; col[k + 2] = base.b + (1 - base.b) * t * 0.95; }
        else { const u = -t * 0.8; col[k] = base.r + (deep.r - base.r) * u; col[k + 1] = base.g + (deep.g - base.g) * u; col[k + 2] = base.b + (deep.b - base.b) * u; }
        if (foam > 0) { col[k] += (1 - col[k]) * foam; col[k + 1] += (1 - col[k + 1]) * foam; col[k + 2] += (1 - col[k + 2]) * foam; }
      }
      for (let e = 0; e < edgeSrc.length; e++) {
        const v = nTop + e * 2, src = edgeSrc[e];
        pos[v * 3 + 1] = pos[src * 3 + 1];
        col[v * 3] = col[src * 3]; col[v * 3 + 1] = col[src * 3 + 1]; col[v * 3 + 2] = col[src * 3 + 2];
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
      geo.computeVertexNormals();
    },
    hud: () => floaters.length ? floaters.length + ' toys afloat' : ''
  };
})();

