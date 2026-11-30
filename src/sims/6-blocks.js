/* =====================================================
   6. STACKING BLOCKS (cannon.js rigid bodies)
   ===================================================== */
sims.blocks = (() => {
  const params = { size: 1, fric: 0.6, bounce: 0.1, grav: 1, rain: 1.2, tower: 14, boom: 0.6, shake: 0.6 };
  let world = null, cm = null, blocks = [], acc = 0, rainAcc = 0, palette = [], shakeLvl = 0, ballMat = null;
  const MAXB = 320;

  function addBody(body, m, w, h, d) {
    world.addBody(body);
    body.allowSleep = true; body.sleepSpeedLimit = 0.15; body.sleepTimeLimit = 0.8;
    body.addEventListener('collide', e => {
      let v = 0;
      try { v = Math.abs(e.contact.getImpactVelocityAlongNormal()); } catch (err) { v = 0; }
      if (v > 2.5) {
        shakeLvl = Math.min(1.2, shakeLvl + Math.min(0.25, v * 0.012) * params.shake);
        if (v > 4) blip(70 + Math.random() * 90, 0.09, Math.min(0.07, v * 0.006), 'sine');
      }
    });
    blocks.push({ body, mesh: m, w, h, d });
    while (blocks.length > MAXB) removeBlock(blocks.shift());
  }
  function dropBlock(x, z, y) {
    if (!world) return;
    const s = params.size;
    const w = rand(0.8, 2) * s, hh = rand(0.5, 1.2) * s, d = rand(0.8, 2) * s;
    let top = 0;
    for (const b of blocks) if (b.body.position.y < 24 && b.w < 5) top = Math.max(top, b.body.position.y + Math.max(b.w, b.h, b.d));
    const yy = y !== undefined ? y : clamp(top + 4, 9, 26);
    const body = new CANNON.Body({ mass: w * hh * d, material: world.__mat });
    body.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, hh / 2, d / 2)));
    body.position.set(x, yy, z);
    body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), rand(0, TAU));
    body.angularVelocity.set(rand(-1, 1), rand(-1, 1), rand(-1, 1));
    const m = mesh(new THREE.BoxGeometry(w, hh, d), palette[Math.floor(Math.random() * palette.length)]);
    scene.add(m);
    addBody(body, m, w, hh, d);
    blip(160 + Math.random() * 60, 0.08, 0.05, 'sine');
  }
  function buildTower() {
    if (!world) return;
    clearBlocks();
    const s = params.size, L = 2.4 * s, Wd = 0.8 * s, Hh = 0.6 * s, levels = Math.round(params.tower);
    for (let lv = 0; lv < levels; lv++) {
      const rot = lv % 2 === 1;
      for (let k = -1; k <= 1; k++) {
        const body = new CANNON.Body({ mass: L * Wd * Hh, material: world.__mat });
        body.addShape(new CANNON.Box(new CANNON.Vec3(L / 2, Hh / 2, Wd / 2)));
        const off = k * (Wd + 0.02), y = 0.8 + Hh / 2 + lv * (Hh + 0.01);
        if (rot) { body.position.set(off, y, 0); body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), Math.PI / 2); }
        else body.position.set(0, y, off);
        const m = mesh(new THREE.BoxGeometry(L, Hh, Wd), palette[(lv + k + 1) % palette.length]);
        if (rot) m.rotation.y = Math.PI / 2;
        scene.add(m);
        addBody(body, m, L, Hh, Wd);
      }
    }
    for (const b of blocks) b.body.sleep && b.body.sleep();
    cam.target.y = 1 + levels * 0.3 * s; cam.dist = 17 + levels * 0.55 * s;
    blip(300, 0.2, 0.06, 'triangle');
  }
  function cannonball() {
    if (!world) return;
    const r = 0.9 * params.size, a = rand(0, TAU), dist = 16;
    const body = new CANNON.Body({ mass: 28 * params.size * params.size * params.size, material: world.__mat });
    body.addShape(new CANNON.Sphere(r));
    const ty = rand(1.5, Math.max(3, params.tower * 0.6 * params.size * 0.45));
    body.position.set(Math.cos(a) * dist, ty + 1.5, Math.sin(a) * dist);
    const sp = 34, dx = -Math.cos(a), dz = -Math.sin(a);
    body.velocity.set(dx * sp, 2, dz * sp);
    const m = mesh(new THREE.SphereGeometry(r, 24, 16), T.ink.clone(), { roughness: 0.3, metalness: 0.2 });
    scene.add(m);
    addBody(body, m, r * 2, r * 2, r * 2);
    shakeLvl = Math.min(1.2, shakeLvl + 0.3 * params.shake);
    blip(120, 0.25, 0.08, 'sawtooth');
  }
  function boom() {
    if (!world) return;
    for (const b of blocks) {
      const p = b.body.position, d = Math.hypot(p.x, p.z) || 1, k = b.body.mass * (6 + 16 * params.boom) / Math.max(1, d * 0.12);
      b.body.wakeUp();
      b.body.applyImpulse(new CANNON.Vec3((p.x / d) * k, k * (0.28 + 0.3 * params.boom), (p.z / d) * k), b.body.position);
      b.body.angularVelocity.set(rand(-4, 4), rand(-4, 4), rand(-4, 4));
    }
    shakeLvl = Math.min(1.4, 0.8 + params.boom * 0.6) * Math.max(0.3, params.shake);
    blip(45, 0.5, 0.12, 'sawtooth'); blip(80, 0.3, 0.08, 'triangle');
  }
  function removeBlock(b) {
    world.removeBody(b.body); scene.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh.material.dispose();
  }
  function clearBlocks() { for (const b of blocks) removeBlock(b); blocks = []; }
  function applyParams() {
    if (!world) return;
    world.gravity.set(0, -9.82 * params.grav, 0);
    cm.friction = params.fric; cm.restitution = params.bounce;
  }
  return {
    label: 'Blocks', title: 'Stacking blocks',
    desc: 'Build a tower, then blow it apart. Tap the floor to drop blocks. Drag to look around.',
    params,
    controls: [
      { k: 'tower', label: 'Tower height', min: 4, max: 36, step: 1, fmt: v => v + ' levels' },
      { k: 'size', label: 'Block size', min: 0.5, max: 2, step: 0.1, fmt: v => v.toFixed(1) + '×' },
      { k: 'boom', label: 'Boom power', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
      { k: 'shake', label: 'Impact shake', min: 0, max: 1, step: 0.05, fmt: v => v === 0 ? 'Off' : Math.round(v * 100) + '%' },
      { k: 'rain', label: 'Auto drop', min: 0, max: 12, step: 0.1, fmt: v => v === 0 ? 'Off' : v.toFixed(1) + '/s' },
      { k: 'fric', label: 'Grip', min: 0.05, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
      { k: 'bounce', label: 'Bounciness', min: 0, max: 0.8, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
      { k: 'grav', label: 'Gravity', min: 0.2, max: 2, step: 0.05, fmt: v => v.toFixed(2) + '×' }
    ],
    primary: { label: 'Build tower', run: () => buildTower() },
    secondary: { label: 'Boom!', run: () => boom() },
    tertiary: { label: 'Cannonball', run: () => cannonball() },
    onParam() { applyParams(); },
    init() {
      scene = makeScene(30);
      setCam(0.6, 0.45, 30, 0, 5, 0);
      palette = [T.accent.clone(), mixC(T.accent, T.stage, 0.45), T.ink.clone(), mixC(T.muted, T.stage, 0.3), new THREE.Color('#FF7A45'), new THREE.Color('#FFC857')];
      blocks = []; acc = 0; rainAcc = 0; shakeLvl = 0;
      if (typeof CANNON === 'undefined') { world = null; return; }
      world = new CANNON.World();
      world.broadphase = new CANNON.SAPBroadphase(world);
      world.solver.iterations = 14; world.allowSleep = true;
      const mat = new CANNON.Material('b');
      world.__mat = mat;
      cm = new CANNON.ContactMaterial(mat, mat, { friction: params.fric, restitution: params.bounce });
      world.addContactMaterial(cm);
      const ground = new CANNON.Body({ mass: 0, material: mat });
      ground.addShape(new CANNON.Plane());
      ground.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
      world.addBody(ground);
      const plinth = new CANNON.Body({ mass: 0, material: mat });
      plinth.addShape(new CANNON.Box(new CANNON.Vec3(3.5, 0.4, 3.5)));
      plinth.position.set(0, 0.4, 0);
      world.addBody(plinth);
      const pm = mesh(new THREE.BoxGeometry(7, 0.8, 7), mixC(T.muted, T.stage, 0.4));
      pm.position.set(0, 0.4, 0); scene.add(pm);
      applyParams();
    },
    tap(e) {
      const p = rayPlane(e, 0);
      if (p) dropBlock(clamp(p.x, -12, 12), clamp(p.z, -12, 12));
    },
    step(dt) {
      if (!world) return;
      rainAcc += dt * params.rain;
      while (rainAcc >= 1) { rainAcc -= 1; dropBlock(rand(-1.5, 1.5), rand(-1.5, 1.5)); }
      world.step(1 / 60, dt, 3);
      for (let i = blocks.length - 1; i >= 0; i--) {
        const b = blocks[i], v = b.body.velocity, sp = Math.hypot(v.x, v.y, v.z);
        if (sp > 40) v.scale(40 / sp, v);
        const p = b.body.position;
        if (p.y > 80 || Math.abs(p.x) > 120 || Math.abs(p.z) > 120) { removeBlock(b); blocks.splice(i, 1); }
      }
      shakeLvl *= Math.exp(-5 * dt);
      const sh = shakeLvl * 0.5;
      cam.shake.set(rand(-sh, sh), rand(-sh, sh), rand(-sh, sh));
    },
    update() {
      for (const b of blocks) {
        const p = b.body.position, q = b.body.quaternion;
        b.mesh.position.set(p.x, p.y, p.z); b.mesh.quaternion.set(q.x, q.y, q.z, q.w);
      }
    },
    hud: () => world ? blocks.length + ' blocks' : 'Physics library failed to load'
  };
})();

