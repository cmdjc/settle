/* =====================================================
   8. WRECKER (pendulum wrecking ball vs a cube of metal cubes)
   ===================================================== */
sims.wrecker = (() => {
  const params = { n: 6, balls: 3, angle: 60, mass: 1.5, bounce: 0.2, shake: 0.7 };
  const S = 8, L = 20, RB = 2.0, G = 9.82, RESTI = 0.985;
  let world = null, cubes = [], inst = null, kball = null, kanchor = null, cust = [], ballMeshes = [], rods = [], anch = [], rig = [], held = true;
  let startPos = null, shakeLvl = 0, timer = 0, envTex = null, mats = null, cons = [], last = 0, nbCur = 0, Hh = 0, th0 = 0, clackT = 0;
  const dummy = new THREE.Object3D(), UP = new THREE.Vector3(0, 1, 0), tv = new THREE.Vector3();

  function makeEnv() {
    envTex = null;
    try {
      if (!renderer.capabilities || !renderer.capabilities.isWebGL2) return;
      const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene();
      const g = new THREE.SphereGeometry(50, 32, 16), n = g.attributes.position.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const y = g.attributes.position.getY(i) / 50, k = clamp((y + 0.2) / 1.2, 0, 1), v = 0.4 + 0.57 * k;
        col[i * 3] = v * 0.96; col[i * 3 + 1] = v * 0.98; col[i * 3 + 2] = v;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      es.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
      const soft = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
      const p1 = new THREE.Mesh(new THREE.PlaneGeometry(30, 14), soft); p1.position.set(-24, 30, 20); p1.lookAt(0, 0, 0); es.add(p1);
      const p2 = new THREE.Mesh(new THREE.PlaneGeometry(14, 30), soft); p2.position.set(30, 14, -10); p2.lookAt(0, 0, 0); es.add(p2);
      envTex = pm.fromScene(es, 0.03).texture;
      pm.dispose(); g.dispose();
    } catch (e) { envTex = null; }
  }
  function disposeMesh(m) { scene.remove(m); if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }
  function clearAll() {
    if (!world) return;
    for (const c of cons) world.removeConstraint(c);
    cons = [];
    for (const b of world.bodies.slice()) world.removeBody(b);
    for (const m of rig) disposeMesh(m);
    for (const m of ballMeshes) disposeMesh(m);
    for (const m of rods) disposeMesh(m);
    rig = []; ballMeshes = []; rods = []; cust = []; anch = []; cubes = []; kball = null; kanchor = null;
    if (inst) { disposeMesh(inst); inst = null; }
  }
  function build(hold) {
    if (!world) return;
    clearAll();
    const N = Math.round(params.n), c = S / N, total = N * N * N, nb = Math.round(params.balls);
    nbCur = nb;
    const dark = T.stage.getHSL({}).l < 0.5, post = mixC(T.ink, T.stage, dark ? 0.55 : 0.25);
    const H = S / 2 + L, gap = 2 * RB + 0.03;
    Hh = H;
    const x0 = (nb - 1) * gap + RB + 0.15;
    const endX = x0 + S + 1.5, begX = -RB - 3;
    const beam = mesh(new THREE.BoxGeometry(endX - begX, 1.2, 1.2), post); beam.position.set((begX + endX) / 2, H + 0.6, 0); scene.add(beam); rig.push(beam);
    for (const x of [begX + 0.6, endX - 0.6]) { const p = mesh(new THREE.BoxGeometry(1.2, H + 1.2, 6), post); p.position.set(x, (H + 1.2) / 2, 0); scene.add(p); rig.push(p); }
    const pad = mesh(new THREE.BoxGeometry(endX - begX + 2, 0.4, 7), mixC(T.muted, T.stage, 0.45)); pad.position.set((begX + endX) / 2, 0.2, 0); scene.add(pad); rig.push(pad);
    const ground = new CANNON.Body({ mass: 0, material: mats.cube });
    ground.addShape(new CANNON.Plane());
    ground.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
    world.addBody(ground);
    const shape = new CANNON.Box(new CANNON.Vec3(c * 0.495, c * 0.495, c * 0.495));
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) {
      const body = new CANNON.Body({ mass: c * c * c, material: mats.cube });
      body.addShape(shape);
      body.position.set(x0 + (i + 0.5) * c, (j + 0.5) * c + 0.005, -S / 2 + (k + 0.5) * c);
      body.allowSleep = true; body.sleepSpeedLimit = 0.25; body.sleepTimeLimit = 0.6;
      world.addBody(body);
      cubes.push(body);
    }
    for (const b of cubes) b.sleep();
    world.solver.iterations = total > 700 ? 4 : total > 300 ? 6 : total > 60 ? 10 : 14;
    world.quatNormalizeFast = true; world.quatNormalizeSkip = 2;
    const metal = new THREE.MeshStandardMaterial({ color: envTex ? mixC(T.muted, T.stage, 0.35) : mixC(T.muted, T.stage, 0.5), roughness: envTex ? 0.28 : 0.4, metalness: envTex ? 0.85 : 0.25, envMap: envTex, envMapIntensity: 1.1 });
    inst = new THREE.InstancedMesh(new THREE.BoxGeometry(c * 0.99, c * 0.99, c * 0.99), metal, total);
    inst.castShadow = true; inst.receiveShadow = true; inst.frustumCulled = false;
    scene.add(inst);
    // the last ball is a physics body, the rest are exact pendulums
    th0 = params.angle * Math.PI / 180;
    const bm = mixC(T.ink, T.muted, dark ? 0.7 : 0.2), bg = new THREE.SphereGeometry(RB, 32, 24), rg = new THREE.CylinderGeometry(0.1, 0.1, 1, 10);
    for (let i = 0; i < nb; i++) {
      const ax = i * gap;
      anch.push({ x: ax, y: H, z: 0 });
      if (i < nb - 1) cust.push({ ax, th: i === 0 ? -th0 : 0, om: 0 });
      const bmesh = mesh(bg, bm, { roughness: envTex ? 0.22 : 0.35, metalness: envTex ? 0.9 : 0.3, envMap: envTex, envMapIntensity: 1.2 });
      scene.add(bmesh); ballMeshes.push(bmesh);
      const rod = mesh(rg, post); scene.add(rod); rods.push(rod);
    }
    const ax = (nb - 1) * gap;
    kanchor = new CANNON.Body({ mass: 0 }); kanchor.position.set(ax, H, 0); world.addBody(kanchor);
    kball = new CANNON.Body({ mass: S * S * S * params.mass, material: mats.ball });
    kball.addShape(new CANNON.Sphere(RB));
    kball.linearDamping = 0.004; kball.angularDamping = 0.3; kball.allowSleep = false;
    if (nb === 1) kball.position.set(ax - L * Math.sin(th0), H - L * Math.cos(th0), 0); else kball.position.set(ax, H - L, 0);
    world.addBody(kball);
    const con = new CANNON.DistanceConstraint(kanchor, kball, L); world.addConstraint(con); cons.push(con);
    kball.addEventListener('collide', e => {
      const now = performance.now();
      let v = 0; try { v = Math.abs(e.contact.getImpactVelocityAlongNormal()); } catch (err) { v = 0; }
      if (v > 3 && now - last > 70) {
        last = now;
        shakeLvl = Math.min(1.4, shakeLvl + Math.min(0.5, v * 0.03) * params.shake);
        blip(60 + Math.random() * 60, 0.25, Math.min(0.1, v * 0.006), 'sawtooth');
      }
    });
    startPos = kball.position.clone();
    held = true; timer = hold ? 1e9 : 0.8;
    mats.bc.restitution = params.bounce;
    shakeLvl = 0;
    cam.target.set((begX + endX) / 2 - 1, 9, 0); cam.dist = 58 + nb * 3.5;
  }
  function release() { held = false; timer = 1e9; blip(260, 0.18, 0.05, 'triangle'); }
  function pos(i) { const c = cust[i]; return [c.ax + L * Math.sin(c.th), Hh - L * Math.cos(c.th)]; }
  function clack(strength) {
    shakeLvl = Math.min(1.4, shakeLvl + Math.min(0.12, strength * 0.01) * params.shake);
    if (strength > 1.5 && performance.now() - clackT > 40) { clackT = performance.now(); blip(900 + Math.random() * 500, 0.035, Math.min(0.07, 0.02 + strength * 0.004), 'square'); }
  }
  function stepCustom(dt) {
    if (!cust.length) return;
    const SUB = 8, h = dt / SUB;
    for (let s = 0; s < SUB; s++) {
      for (let i = 0; i < cust.length; i++) {
        const c = cust[i];
        if (held && i === 0) { c.th = -th0; c.om = 0; continue; }
        c.om += -(G / L) * Math.sin(c.th) * h; c.th += c.om * h;
      }
      for (let i = 0; i < cust.length - 1; i++) {
        const a = cust[i], b = cust[i + 1], pa = pos(i), pb = pos(i + 1);
        const d = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
        if (d < 2 * RB && a.om - b.om > 0) {
          const m = (a.om + b.om) / 2, dv = (a.om - b.om) / 2;
          clack(Math.abs(a.om - b.om) * L);
          a.om = m - RESTI * dv; b.om = m + RESTI * dv;
        }
      }
      const li = cust.length - 1, pl = pos(li), kp = kball.position;
      const d = Math.hypot(kp.x - pl[0], kp.y - pl[1]);
      const vc = cust[li].om * L * Math.cos(cust[li].th), vk = kball.velocity.x;
      if (d < 2 * RB && vc - vk > 0) {
        const m = (vc + vk) / 2, dv = (vc - vk) / 2, vcn = m - RESTI * dv, vkn = m + RESTI * dv;
        clack(Math.abs(vc - vk));
        cust[li].om = vcn / (L * Math.max(0.2, Math.cos(cust[li].th)));
        kball.velocity.x = vkn;
      }
    }
  }
  return {
    label: 'Wrecker', title: 'Wrecking ball',
    desc: 'Pull back the first ball of a Newton\'s cradle row and let the last one smash into a cube of small metal cubes. Tap to release or swing again. Drag to look around.',
    params,
    controls: [
      { k: 'n', label: 'Cubes per edge', min: 1, max: 10, step: 1, fmt: v => v + ' → ' + (v * v * v).toLocaleString() + ' cubes' },
      { k: 'balls', label: 'Balls in the row', min: 1, max: 7, step: 1, fmt: v => String(v) },
      { k: 'angle', label: 'Swing angle', min: 15, max: 85, step: 1, fmt: v => v + '°' },
      { k: 'mass', label: 'Ball weight', min: 0.2, max: 4, step: 0.1, fmt: v => v.toFixed(1) + '×' },
      { k: 'bounce', label: 'Bounciness', min: 0, max: 0.8, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
      { k: 'shake', label: 'Impact shake', min: 0, max: 1, step: 0.05, fmt: v => v === 0 ? 'Off' : Math.round(v * 100) + '%' }
    ],
    primary: { label: 'Rebuild and swing', run: () => build(false) },
    secondary: { label: 'Rebuild, hold ball', run: () => build(true) },
    tertiary: { label: 'Release ball', run: () => release() },
    onParam(k) { if (k === 'n' || k === 'balls' || k === 'angle' || k === 'mass') build(true); else if (k === 'bounce' && mats) mats.bc.restitution = params.bounce; },
    init() {
      scene = makeScene(40, 0, 2048);
      setCam(0.35, 0.28, 62, 4, 9, 0);
      makeEnv();
      cons = []; cubes = []; cust = []; ballMeshes = []; rods = []; rig = []; anch = []; inst = null; kball = null;
      world = typeof CANNON === 'undefined' ? null : new CANNON.World();
      if (!world) return;
      world.broadphase = new CANNON.SAPBroadphase(world);
      world.gravity.set(0, -9.82, 0); world.allowSleep = true;
      const cube = new CANNON.Material('cube'), ball = new CANNON.Material('ball');
      mats = { cube, ball };
      world.addContactMaterial(new CANNON.ContactMaterial(cube, cube, { friction: 0.5, restitution: 0.1 }));
      mats.bc = new CANNON.ContactMaterial(ball, cube, { friction: 0.5, restitution: params.bounce });
      world.addContactMaterial(mats.bc);
      build(false);
    },
    tap() { if (held) release(); else build(false); },
    step(dt) {
      if (!world || !kball) return;
      if (held) {
        timer -= dt;
        if (nbCur === 1) { kball.position.copy(startPos); kball.velocity.set(0, 0, 0); kball.angularVelocity.set(0, 0, 0); }
        if (timer <= 0) release();
      }
      stepCustom(dt);
      world.step(1 / 60, dt, 1);
      for (const b of cubes) {
        const v = b.velocity, sp = Math.hypot(v.x, v.y, v.z);
        if (sp > 60) v.scale(60 / sp, v);
        if (b.position.y > 200 || Math.abs(b.position.x) > 250 || Math.abs(b.position.z) > 250) { b.velocity.set(0, 0, 0); b.position.set(60, 0.5, 60); b.sleep(); }
      }
      shakeLvl *= Math.exp(-5 * dt);
      const sh = shakeLvl * 0.6;
      cam.shake.set(rand(-sh, sh), rand(-sh, sh), rand(-sh, sh));
    },
    update() {
      if (!world || !inst) return;
      for (let i = 0; i < cubes.length; i++) {
        const p = cubes[i].position, q = cubes[i].quaternion;
        dummy.position.set(p.x, p.y, p.z); dummy.quaternion.set(q.x, q.y, q.z, q.w); dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < ballMeshes.length; i++) {
        let bx, by, bz = 0;
        if (i < cust.length) { const p = pos(i); bx = p[0]; by = p[1]; } else { const p = kball.position; bx = p.x; by = p.y; bz = p.z; }
        const a = anch[i];
        ballMeshes[i].position.set(bx, by, bz);
        const dx = bx - a.x, dy = by - a.y, dz = bz - a.z, len = Math.hypot(dx, dy, dz) || 1;
        rods[i].position.set(a.x + dx / 2, a.y + dy / 2, a.z + dz / 2);
        rods[i].scale.set(1, len, 1);
        rods[i].quaternion.setFromUnitVectors(UP, tv.set(dx / len, dy / len, dz / len));
      }
    },
    hud: () => {
      if (!world) return 'Physics library failed to load';
      let awake = 0; for (const b of cubes) if (b.sleepState === 0) awake++;
      return nbCur + (nbCur === 1 ? ' ball · ' : ' balls · ') + (cubes.length).toLocaleString() + ' cubes · ' + awake + ' moving' + (held ? ' · tap to release' : '');
    }
  };
})();

