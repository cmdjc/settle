/* =====================================================
   5. BOUNCING BALLS (3D)
   ===================================================== */
sims.balls = (() => {
  const params = { grav: 1, bounce: 0.8, size: 7, flow: 14, pegs: 3 };
  const B = 110, PR = 6, PH = 110, MAXB = 260, NC = 6;
  let items = [], pegs = [], pegMeshes = [], acc = 0, t = 0, insts = [], cols = [], envTex = null;
  const dummy = new THREE.Object3D();

  function makeEnv() {
    envTex = null;
    try {
      if (!renderer.capabilities || !renderer.capabilities.isWebGL2) return;
      const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene();
      const g = new THREE.SphereGeometry(50, 32, 16), n = g.attributes.position.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const y = g.attributes.position.getY(i) / 50, k = clamp((y + 0.2) / 1.2, 0, 1);
        const top = 0.97, bot = 0.45;
        const v = bot + (top - bot) * k;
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
  function buildPegs() {
    for (const p of pegMeshes) { scene.remove(p); }
    pegMeshes = []; pegs = [];
    const rows = Math.round(params.pegs), sx = 46, sz = 40;
    const pc = mixC(T.muted, T.stage, 0.25);
    const cg = new THREE.CylinderGeometry(PR * 0.92, PR * 0.92, PH, 20), sg = new THREE.SphereGeometry(PR, 20, 14);
    const mat = new THREE.MeshStandardMaterial({ color: pc, roughness: 0.35, metalness: 0.1, envMap: envTex, envMapIntensity: 0.7 });
    for (let r = 0; r < rows; r++) {
      const z = (r - (rows - 1) / 2) * sz, off = (r % 2) ? sx / 2 : 0;
      const cnt = Math.floor((2 * (B - 24)) / sx) + 1, start = -(cnt - 1) * sx / 2;
      for (let i = 0; i < cnt; i++) {
        const px = start + i * sx + off;
        if (Math.abs(px) > B - PR - 6 || Math.abs(z) > B - PR - 6) continue;
        const post = new THREE.Mesh(cg, mat); post.position.set(px, PH / 2, z); post.castShadow = true; post.receiveShadow = true;
        const cap = new THREE.Mesh(sg, mat); cap.position.set(px, PH, z); cap.castShadow = true;
        scene.add(post); scene.add(cap); pegMeshes.push(post, cap);
        pegs.push({ x: px, z, y: PH });
      }
    }
  }
  function spawn(x, y, z, vx, vy, vz) {
    items.push({ x, y, z, vx, vy, vz, r: params.size * rand(0.8, 1.2), c: Math.floor(Math.random() * NC) });
  }
  const onFloor = a => blip(140 + Math.random() * 120, 0.07, Math.min(0.07, -a.vy / 6000), 'sine');
  return {
    label: 'Balls', title: 'Bouncing balls',
    desc: 'Glossy balls tumble through a forest of pillars and bounce around the tray. Tap to drop one. Drag to look around.',
    params,
    controls: [
      { k: 'grav', label: 'Gravity', min: 0.2, max: 2, step: 0.05, fmt: v => v.toFixed(2) + '×' },
      { k: 'bounce', label: 'Bounciness', min: 0.2, max: 0.98, step: 0.01, fmt: v => Math.round(v * 100) + '%' },
      { k: 'size', label: 'Ball size', min: 3, max: 14, step: 1, fmt: v => v + ' units' },
      { k: 'flow', label: 'Flow', min: 2, max: 60, step: 1, fmt: v => v + '/s' },
      { k: 'pegs', label: 'Pillar rows', min: 0, max: 5, step: 1, fmt: v => String(v) }
    ],
    primary: { label: 'Clear balls', run: () => { items = []; } },
    onParam(k) { if (k === 'pegs') buildPegs(); },
    init() {
      scene = makeScene(180, -4.5, 2048);
      setCam(0.5, 0.48, 540, 0, 75, 0);
      makeEnv();
      const rim = new THREE.DirectionalLight(0xffffff, 0.22); rim.position.set(160, 120, -180); scene.add(rim);
      cols = [T.accent.clone(), new THREE.Color('#FF7A45'), new THREE.Color('#FFC857'), new THREE.Color('#4CC9A7'),
        T.stage.getHSL({}).l < 0.5 ? mixC(T.ink, T.stage, 0.1) : T.ink.clone(), mixC(T.stage, T.muted, 0.08)];
      const tileCol = mixC(T.soft, T.stage, 0.1), rimCol = mixC(T.muted, T.stage, 0.3);
      const tile = mesh(new THREE.BoxGeometry(B * 2 + 14, 4, B * 2 + 14), tileCol);
      tile.position.y = -2; scene.add(tile);
      for (const [w, d, x, z] of [[B * 2 + 26, 8, 0, B + 8], [B * 2 + 26, 8, 0, -B - 8], [8, B * 2 + 8, B + 8, 0], [8, B * 2 + 8, -B - 8, 0]]) {
        const wall = mesh(new THREE.BoxGeometry(w, 14, d), rimCol, { roughness: 0.5 });
        wall.position.set(x, 7, z); scene.add(wall);
      }
      const bg = coarse ? new THREE.SphereGeometry(1, 16, 12) : new THREE.SphereGeometry(1, 20, 14);
      insts = cols.map(c => {
        const im = new THREE.InstancedMesh(bg, new THREE.MeshStandardMaterial({ color: c, roughness: 0.22, metalness: 0.05, envMap: envTex, envMapIntensity: 0.9 }), MAXB);
        im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; im.count = 0;
        scene.add(im);
        return im;
      });
      items = []; acc = 0; t = 0;
      buildPegs();
    },
    tap(e) {
      const p = rayPlane(e, 0);
      if (p && Math.abs(p.x) < B && Math.abs(p.z) < B) spawn(p.x, 170, p.z, rand(-30, 30), 0, rand(-30, 30));
    },
    step(dt) {
      t += dt; acc += dt * params.flow;
      while (acc >= 1) {
        acc -= 1;
        spawn(Math.sin(t * 1.7) * 60, 190, Math.cos(t * 1.3) * 60, rand(-40, 40), rand(0, 30), rand(-40, 40));
      }
      while (items.length > MAXB) items.shift();
      stepSpheres(items, dt, { B, g: 600 * params.grav, bounce: params.bounce, pegs, PR, onFloor });
    },
    update() {
      const cnt = new Array(NC).fill(0);
      for (let i = 0; i < items.length; i++) {
        const b = items[i], im = insts[b.c];
        dummy.position.set(b.x, b.y, b.z); dummy.scale.setScalar(b.r); dummy.updateMatrix();
        im.setMatrixAt(cnt[b.c]++, dummy.matrix);
      }
      for (let k = 0; k < NC; k++) { insts[k].count = cnt[k]; insts[k].instanceMatrix.needsUpdate = true; }
    },
    hud: () => items.length + ' balls'
  };
})();

