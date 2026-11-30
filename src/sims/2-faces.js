/* =====================================================
   2. FACES MULTIPLYING (3D)
   ===================================================== */
sims.faces = (() => {
  const params = { speed: 1.5, max: 400, size: 16, grav: 0.5, pop: 220, jump: 0.5, shake: 0.5 };
  const EYES = 5, MOUTHS = 6, TINTS = 4, MAXF = 3000;
  let B = 150, items = [], acc = 0, texs = [], insts = new Map(), geo = null, tints = [], tile = null, shake = 0, lowPoly = false;
  const dummy = new THREE.Object3D();

  function arena() { return 150 * clamp(Math.sqrt(params.max / 400), 1, 2.2); }
  function faceTex(eye, mouth) {
    const k = eye * MOUTHS + mouth;
    if (texs[k]) return texs[k];
    const c = document.createElement('canvas');
    c.width = 512; c.height = 256;
    const g = c.getContext('2d'), dark = T.stage.getHSL({}).l < 0.5, ink = '#' + (dark ? T.stage : T.ink).getHexString();
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 512, 256);
    g.fillStyle = ink; g.strokeStyle = ink; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 7;
    const cx = 128, cy = 128, ex = 30, ey = cy - 12;
    if (eye === 0) { g.beginPath(); g.arc(cx - ex, ey, 8, 0, TAU); g.arc(cx + ex, ey, 8, 0, TAU); g.fill(); }
    else if (eye === 1) {
      g.beginPath(); g.arc(cx - ex, ey + 8, 13, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
      g.beginPath(); g.arc(cx + ex, ey + 8, 13, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    } else if (eye === 2) {
      g.beginPath(); g.arc(cx - ex, ey, 8, 0, TAU); g.fill();
      g.beginPath(); g.moveTo(cx + ex - 12, ey); g.lineTo(cx + ex + 12, ey); g.stroke();
    } else if (eye === 3) {
      g.beginPath(); g.arc(cx - ex, ey, 15, 0, TAU); g.arc(cx + ex, ey, 15, 0, TAU); g.stroke();
      g.beginPath(); g.arc(cx - ex, ey, 5, 0, TAU); g.arc(cx + ex, ey, 5, 0, TAU); g.fill();
    } else {
      g.fillRect(cx - ex - 17, ey - 10, 34, 20); g.fillRect(cx + ex - 17, ey - 10, 34, 20);
      g.beginPath(); g.moveTo(cx - ex + 17, ey - 4); g.lineTo(cx + ex - 17, ey - 4); g.stroke();
    }
    g.beginPath();
    if (mouth === 0) { g.arc(cx, cy + 6, 30, Math.PI * 0.2, Math.PI * 0.8); g.stroke(); }
    else if (mouth === 1) { g.arc(cx, cy + 20, 22, 0, Math.PI); g.closePath(); g.fill(); }
    else if (mouth === 2) { g.moveTo(cx - 20, cy + 36); g.lineTo(cx + 20, cy + 36); g.stroke(); }
    else if (mouth === 3) { g.arc(cx, cy + 34, 10, 0, TAU); g.stroke(); }
    else if (mouth === 4) { g.ellipse(cx, cy + 38, 18, 24, 0, 0, TAU); g.fill(); }
    else { g.arc(cx, cy + 6, 30, Math.PI * 0.2, Math.PI * 0.8); g.stroke(); g.beginPath(); g.arc(cx + 12, cy + 38, 9, 0, Math.PI); g.fill(); }
    const t = new THREE.CanvasTexture(c);
    texs[k] = t;
    return t;
  }
  function instFor(eye, mouth, tb) {
    const key = (eye * MOUTHS + mouth) * TINTS + tb;
    let im = insts.get(key);
    if (!im) {
      im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ map: faceTex(eye, mouth), color: tints[tb], roughness: 0.55 }), 64);
      im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; im.count = 0; im.__cap = 64;
      scene.add(im);
      insts.set(key, im);
    }
    return im;
  }
  function growInst(key, im) {
    const cap = im.__cap * 2;
    const n = new THREE.InstancedMesh(geo, im.material, cap);
    n.castShadow = true; n.receiveShadow = true; n.frustumCulled = false; n.count = 0; n.__cap = cap;
    scene.remove(im); scene.add(n); insts.set(key, n);
    return n;
  }
  function mk(x, y, z, vx, vy, vz, r) {
    const e = Math.random();
    const eye = e < 0.5 ? 0 : e < 0.65 ? 1 : e < 0.78 ? 2 : e < 0.9 ? 3 : 4;
    const m = Math.random(), mouth = m < 0.3 ? 0 : m < 0.5 ? 1 : m < 0.62 ? 2 : m < 0.78 ? 3 : m < 0.9 ? 4 : 5;
    return { x, y, z, vx, vy, vz, r, sc: 0, er: 0, rot: 0, eye, mouth, tb: Math.floor(Math.random() * TINTS), key: -1 };
  }
  function reset() {
    items = [mk(0, params.size, 0, 0, 0, 0, params.size)];
    acc = 0; shake = 0;
  }
  function tick() {
    const n = items.length, room = params.max - n;
    if (room <= 0) return;
    const parents = items.slice();
    if (room < n) parents.sort(() => Math.random() - 0.5);
    let spawned = 0;
    for (const p of parents) {
      if (spawned >= room) break;
      let dx = rand(-1, 1), dy = rand(-0.2, 1), dz = rand(-1, 1);
      const m = Math.hypot(dx, dy, dz) || 1; dx /= m; dy /= m; dz /= m;
      const d = p.er * 0.6 + 2, f = params.pop * rand(0.6, 1.4);
      items.push(mk(clamp(p.x + dx * d, -B + 4, B - 4), Math.max(p.er, p.y + dy * d), clamp(p.z + dz * d, -B + 4, B - 4), p.vx + dx * f, p.vy + dy * f + params.pop * 0.3, p.vz + dz * f, p.r));
      spawned++;
    }
    if (params.jump > 0) for (const f of items) if (f.y < f.r * 1.6 + 4) f.vy += rand(0.3, 1) * 380 * params.jump;
    shake = Math.min(1.2, shake + Math.min(1, spawned / 150) * params.shake);
    blip(300 + Math.min(n, 400) * 2, 0.07, 0.05, 'sine');
  }
  return {
    label: 'Faces', title: 'Faces multiplying',
    desc: 'One face becomes two, then four, and the whole crowd hops and bursts with every doubling. Tap the floor for a burst. Drag to look around.',
    params,
    controls: [
      { k: 'speed', label: 'Multiply speed', min: 0.3, max: 8, step: 0.1, fmt: v => v.toFixed(1) + '/s' },
      { k: 'max', label: 'Max faces', min: 10, max: 3000, step: 10, fmt: v => String(v) },
      { k: 'size', label: 'Face size', min: 6, max: 30, step: 1, fmt: v => v + ' units' },
      { k: 'pop', label: 'Pop force', min: 0, max: 600, step: 10, fmt: v => String(v) },
      { k: 'jump', label: 'Crowd hop', min: 0, max: 1, step: 0.05, fmt: v => v === 0 ? 'Off' : Math.round(v * 100) + '%' },
      { k: 'shake', label: 'Camera shake', min: 0, max: 1, step: 0.05, fmt: v => v === 0 ? 'Off' : Math.round(v * 100) + '%' },
      { k: 'grav', label: 'Gravity', min: 0, max: 1.5, step: 0.05, fmt: v => v.toFixed(2) + '×' }
    ],
    primary: { label: 'Start over', run: reset },
    secondary: { label: 'Multiply now', run: tick },
    onParam(k) {
      if (k === 'max') {
        B = arena(); if (tile) tile.scale.set(B / 150, 1, B / 150);
        if ((params.max > 1200) !== lowPoly) { const keep = { y: cam.yaw, p: cam.pitch, d: cam.dist }; this.init(); cam.yaw = keep.y; cam.pitch = keep.p; cam.dist = keep.d; }
      }
    },
    init() {
      B = arena();
      scene = makeScene(560, -4.5, 2048);
      setCam(0.5, 0.55, 520 * Math.max(1, B / 150 * 0.95), 0, 30, 0);
      lowPoly = params.max > 1200;
      geo = lowPoly ? new THREE.SphereGeometry(1, 10, 7) : coarse ? new THREE.SphereGeometry(1, 14, 10) : new THREE.SphereGeometry(1, 16, 11);
      texs = []; insts = new Map();
      const dark = T.stage.getHSL({}).l < 0.5, white = new THREE.Color(1, 1, 1);
      tints = dark
        ? [mixC(T.accent, white, 0.1), mixC(T.accent, white, 0.45), new THREE.Color('#FFB38A'), new THREE.Color('#FFE08A')]
        : [mixC(T.accent, T.stage, 0.45), mixC(T.accent, T.stage, 0.75), new THREE.Color('#FFA77A'), new THREE.Color('#FFD97A')];
      tile = mesh(new THREE.BoxGeometry(310, 4, 310), mixC(T.soft, T.stage, 0.1));
      tile.position.y = -2; tile.scale.set(B / 150, 1, B / 150); scene.add(tile);
      items = []; shake = 0;
      reset();
    },
    tap(e) {
      const p = rayPlane(e, 0);
      if (!p || Math.abs(p.x) > B || Math.abs(p.z) > B) return;
      for (let i = 0; i < 14 && items.length < params.max; i++) {
        const a = rand(0, TAU), f = rand(80, 160) + params.pop * 0.4;
        items.push(mk(p.x, params.size * 1.5, p.z, Math.cos(a) * f, rand(120, 260), Math.sin(a) * f, params.size));
      }
      shake = Math.min(1.2, shake + 0.4 * params.shake);
    },
    step(dt) {
      acc += dt * params.speed;
      while (acc >= 1) { acc -= 1; tick(); }
      const n = Math.max(1, items.length);
      const rt = Math.min(params.size, Math.sqrt(B * B * 4 * 1.6 / (n * Math.PI)));
      for (const f of items) {
        f.r += (rt - f.r) * Math.min(1, dt * 6);
        f.sc = Math.min(1, f.sc + dt * 3.2);
        f.rot += (clamp(f.vx * 0.004, -0.6, 0.6) - f.rot) * Math.min(1, dt * 8);
      }
      stepSpheres(items, dt, { B, g: 900 * params.grav, bounce: 0.35, fast: n > 1400 });
      shake *= Math.exp(-4 * dt);
      const s = shake * 7;
      cam.shake.set(rand(-s, s), rand(-s, s), rand(-s, s));
    },
    update() {
      for (const im of insts.values()) im.count = 0;
      for (const f of items) {
        let key = (f.eye * MOUTHS + f.mouth) * TINTS + f.tb, im = instFor(f.eye, f.mouth, f.tb);
        if (im.count >= im.__cap) im = growInst(key, im);
        dummy.position.set(f.x, f.y, f.z);
        dummy.scale.setScalar(Math.max(0.001, f.r * easeOutBack(f.sc)));
        dummy.lookAt(camera.position);
        dummy.rotateZ(f.rot);
        dummy.updateMatrix();
        im.setMatrixAt(im.count++, dummy.matrix);
      }
      for (const im of insts.values()) im.instanceMatrix.needsUpdate = true;
    },
    hud: () => items.length + (items.length === 1 ? ' face' : ' faces')
  };
})();


