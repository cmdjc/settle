/* =====================================================
   1. SHEET ON A BED (3D cloth)
   ===================================================== */
sims.sheet = (() => {
  const params = { panels: 8, size: 1.3, layers: 2, stiff: 0, air: 0.6, grav: 1, pillow: 1, wind: 0.35, slam: 0.4, thud: 0.6 };
  const R = 3.5, MU = 0.5;
  const boxes = [
    { x0: -90, x1: 90, y0: 40, y1: 64, z0: -130, z1: 120, k: 'mat' },
    { x0: -96, x1: 96, y0: 26, y1: 40, z0: -142, z1: 126, k: 'frame' },
    { x0: -96, x1: -86, y0: 0, y1: 26, z0: -142, z1: -132, k: 'frame' },
    { x0: 86, x1: 96, y0: 0, y1: 26, z0: -142, z1: -132, k: 'frame' },
    { x0: -96, x1: -86, y0: 0, y1: 26, z0: 116, z1: 126, k: 'frame' },
    { x0: 86, x1: 96, y0: 0, y1: 26, z0: 116, z1: 126, k: 'frame' },
    { x0: -96, x1: 96, y0: 26, y1: 100, z0: -142, z1: -130, k: 'frame' }
  ];
  const pillows = [
    { cx: -46, cz: -95, a: 40, b: 28, hh: 20, base: 64 },
    { cx: 46, cz: -95, a: 40, b: 28, hh: 20, base: 64 },
    { cx: -20, cz: 25, a: 38, b: 26, hh: 19, base: 64, dyn: true, vx: 0, vz: 0, fx: 0, fz: 0, x0: -20, z0: 25 }
  ];
  const LOOSE = pillows[2];
  let HITP = -1, HGX = 0, HGZ = 0, loosePillow = null, WX = 0, WY = 0, WZ = 0, windT = 0, prevMeanVy = 0, shakeLvl = 0;
  const RN = 7, SN = 26, SMOOTH_AT = 14;
  /* height map of the layers below, so each layer can rest on the one under it */
  const HN = 80, HX0 = -200, HZ0 = -230, HCX = 400 / HN, HCZ = 460 / HN;
  let layers = [], acc = 0, hfs = [];
  let CM = 0, CNX = 0, CNY = 0, CNZ = 0;

  function pillowMesh(P) {
    const n = (RN + 1) * SN, pos = new Float32Array(n * 3), idx = [], ox = P.dyn ? P.cx : 0, oz = P.dyn ? P.cz : 0;
    for (let r = 0; r <= RN; r++) {
      const rho = r / RN;
      for (let s = 0; s < SN; s++) {
        const phi = s / SN * TAU, i = (r * SN + s) * 3;
        pos[i] = P.cx - ox + P.a * rho * Math.cos(phi);
        pos[i + 1] = P.base + P.hh * Math.pow(Math.max(0, 1 - rho * rho), 0.4);
        pos[i + 2] = P.cz - oz + P.b * rho * Math.sin(phi);
      }
    }
    for (let r = 0; r < RN; r++) for (let s = 0; s < SN; s++) {
      const s2 = (s + 1) % SN, a = r * SN + s, b = r * SN + s2, c = (r + 1) * SN + s2, d = (r + 1) * SN + s;
      idx.push(a, c, b, a, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  function findContact(x, y, z) {
    CM = 0; HITP = -1;
    if (y > 108 + R) return false;
    if (y < R) { CM = R - y; CNX = 0; CNY = 1; CNZ = 0; }
    for (let bi = 0; bi < boxes.length; bi++) {
      const B = boxes[bi];
      if (x > B.x0 - R && x < B.x1 + R && y > B.y0 - R && y < B.y1 + R && z > B.z0 - R && z < B.z1 + R) {
        let m = x - (B.x0 - R), nx = -1, ny = 0, nz = 0, t;
        t = (B.x1 + R) - x; if (t < m) { m = t; nx = 1; ny = 0; nz = 0; }
        t = y - (B.y0 - R); if (t < m) { m = t; nx = 0; ny = -1; nz = 0; }
        t = (B.y1 + R) - y; if (t < m) { m = t; nx = 0; ny = 1; nz = 0; }
        t = z - (B.z0 - R); if (t < m) { m = t; nx = 0; ny = 0; nz = -1; }
        t = (B.z1 + R) - z; if (t < m) { m = t; nx = 0; ny = 0; nz = 1; }
        if (m > CM) { CM = m; CNX = nx; CNY = ny; CNZ = nz; }
      }
    }
    for (let qi = 0; qi < pillows.length; qi++) {
      const P = pillows[qi];
      const u = (x - P.cx) / P.a, v = (z - P.cz) / P.b, s = u * u + v * v;
      if (s < 1) {
        const top = P.base + P.hh * Math.pow(1 - s, 0.4) + R;
        if (y < top && y > P.base - 6 && top - y > CM) {
          CM = top - y; CNX = 0; CNY = 1; CNZ = 0;
          if (P.dyn) {
            const q = Math.max(0.02, 1 - s), dh = -0.4 * P.hh * Math.pow(q, -0.6);
            HITP = qi; HGX = dh * 2 * u / P.a; HGZ = dh * 2 * v / P.b;
          } else HITP = -1;
        }
      }
    }
    return CM > 0;
  }
  function hfContact(hf, x, y, z) {
    if (!hf) return false;
    const ix = Math.floor((x - HX0) / HCX), iz = Math.floor((z - HZ0) / HCZ);
    if (ix < 0 || iz < 0 || ix >= HN || iz >= HN) return false;
    const top = hf[iz * HN + ix] + R;
    if (top > -1e8 && y < top && y > top - 18 && top - y > CM) { CM = top - y; CNX = 0; CNY = 1; CNZ = 0; HITP = -1; return true; }
    return false;
  }

  const PUSH = 40, FRIC = 0.9, HS = 180;
  function pushPillow(depth, gx, gz, vx, vz) {
    const P = LOOSE, L = Math.sqrt(1 + gx * gx + gz * gz);
    P.fx += depth * PUSH * gx / L; P.fz += depth * PUSH * gz / L;
    P.fx += (vx * HS - P.vx) * FRIC * 0.08; P.fz += (vz * HS - P.vz) * FRIC * 0.08;
  }
  function stepPillow(h) {
    const P = LOOSE, inv = 1 / params.pillow;
    P.vx += P.fx * inv * h * 60; P.vz += P.fz * inv * h * 60;
    P.fx = 0; P.fz = 0;
    const damp = Math.exp(-2.2 * h * inv * 0.5 - 1.2 * h); P.vx *= damp; P.vz *= damp;
    const sp = Math.hypot(P.vx, P.vz); if (sp > 90) { P.vx *= 90 / sp; P.vz *= 90 / sp; }
    P.cx += P.vx * h; P.cz += P.vz * h;
    const xl = 90 - 14, zl0 = -130 + P.b, zl1 = 120 - 8;
    if (P.cx < -xl) { P.cx = -xl; P.vx = 0; } else if (P.cx > xl) { P.cx = xl; P.vx = 0; }
    if (P.cz < zl0) { P.cz = zl0; P.vz = 0; } else if (P.cz > zl1) { P.cz = zl1; P.vz = 0; }
    for (let i = 0; i < 2; i++) {
      const Q = pillows[i], ox = (P.a + Q.a) * 0.8 - Math.abs(P.cx - Q.cx), oz = (P.b + Q.b) * 0.8 - Math.abs(P.cz - Q.cz);
      if (ox > 0 && oz > 0) {
        if (ox < oz) { P.cx += (P.cx < Q.cx ? -ox : ox); P.vx = 0; } else { P.cz += (P.cz < Q.cz ? -oz : oz); P.vz = 0; }
      }
    }
  }
  function makeCloth(layer, color) {
    let cols = 0, rows = 0, gx = 0, gz = 0, np = 0, curGG = 0, flat = true, vmap = null, ITER = 12, below = null, mshape = null;
    let X, Y, Z, PX, PY, PZ, NX, NY, NZ, cA, cB, cR, bA, bB, bR, prN, prW, prS;
    const L = {};
    function drop() {
      cols = Math.round(params.panels);
      const s = 180 * params.size / cols;
      rows = Math.max(1, Math.round(215 * params.size / s));
      gx = cols + 1; gz = rows + 1; np = gx * gz;
      const mk = () => new Float64Array(np);
      X = mk(); Y = mk(); Z = mk(); PX = mk(); PY = mk(); PZ = mk(); NX = mk(); NY = mk(); NZ = mk();
      const U = mk(), Wl = mk();
      const spread = layer ? 2.5 : 1;
      const psi = rand(-0.05, 0.05) * spread, tx = rand(-0.03, 0.03), tz = rand(-0.03, 0.03);
      const amp = cols >= 4 ? rand(2, 5) : 0, fr = rand(1.2, 2.6), ph = rand(0, TAU);
      const y0 = 250 + layer * (params.layers > 6 ? 55 : 70), zc = 12 + (layer ? rand(-14, 14) : 0), xc = rand(-8, 8) * spread;
      const Xl = cols * s, Zl = rows * s;
      for (let k = 0; k < gz; k++) for (let i = 0; i < gx; i++) {
        const p = k * gx + i, u = (i - cols / 2) * s, w = (k - rows / 2) * s;
        U[p] = u; Wl[p] = w;
        X[p] = xc + u * Math.cos(psi) + w * Math.sin(psi);
        Z[p] = zc - u * Math.sin(psi) + w * Math.cos(psi);
        Y[p] = y0 + tz * u + tx * w + amp * Math.sin(u / Xl * TAU * fr + ph) * Math.cos(w / Zl * TAU * 0.7);
        PX[p] = X[p]; PY[p] = Y[p] + params.slam * 3.2; PZ[p] = Z[p];
      }
      const ca = [], cb = [], cr = [], ba = [], bb = [], br = [];
      const addC = (a, b) => { ca.push(a); cb.push(b); cr.push(Math.hypot(U[a] - U[b], Wl[a] - Wl[b])); };
      for (let k = 0; k < gz; k++) for (let i = 0; i < gx; i++) {
        const p = k * gx + i;
        if (i < gx - 1) addC(p, p + 1);
        if (k < gz - 1) addC(p, p + gx);
        if (i < gx - 1 && k < gz - 1) { addC(p, p + gx + 1); addC(p + 1, p + gx); }
        if (i < gx - 2) { ba.push(p); bb.push(p + 2); br.push(2 * s); }
        if (k < gz - 2) { ba.push(p); bb.push(p + 2 * gx); br.push(2 * s); }
      }
      cA = Int32Array.from(ca); cB = Int32Array.from(cb); cR = Float64Array.from(cr);
      bA = Int32Array.from(ba); bB = Int32Array.from(bb); bR = Float64Array.from(br);
      const pn = [], pw = [], ps = [];
      if (s > 12) {
        const m = Math.ceil(s / 12);
        for (let k = 0; k < rows; k++) for (let i = 0; i < cols; i++) {
          const n00 = k * gx + i, n10 = n00 + 1, n01 = n00 + gx, n11 = n01 + 1;
          for (let jb = 0; jb < m; jb++) for (let ia = 0; ia < m; ia++) {
            const a = (ia + 0.5) / m, b = (jb + 0.5) / m;
            const w0 = (1 - a) * (1 - b), w1 = a * (1 - b), w2 = (1 - a) * b, w3 = a * b;
            pn.push(n00, n10, n01, n11); pw.push(w0, w1, w2, w3); ps.push(w0 * w0 + w1 * w1 + w2 * w2 + w3 * w3);
          }
        }
      }
      prN = Int32Array.from(pn); prW = Float32Array.from(pw); prS = Float32Array.from(ps);
      /* raster sample layout for the height map */
      const rm = Math.min(60, Math.max(1, Math.ceil(s / 4.5)));
      mshape = { m: rm };
      /* mesh */
      flat = cols < SMOOTH_AT;
      const g = new THREE.BufferGeometry();
      let mat;
      if (flat) {
        vmap = new Int32Array(rows * cols * 6);
        const colr = new Float32Array(rows * cols * 18);
        let q = 0;
        for (let k = 0; k < rows; k++) for (let i = 0; i < cols; i++) {
          const a = k * gx + i, b = a + 1, c = a + gx, d = c + 1;
          vmap.set([a, c, b, b, c, d], q * 6);
          const sh = ((i + k) & 1) ? 1 : 0.86;
          for (let v = 0; v < 6; v++) { colr[(q * 6 + v) * 3] = color.r * sh; colr[(q * 6 + v) * 3 + 1] = color.g * sh; colr[(q * 6 + v) * 3 + 2] = color.b * sh; }
          q++;
        }
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vmap.length * 3), 3).setUsage(THREE.DynamicDrawUsage));
        g.setAttribute('color', new THREE.BufferAttribute(colr, 3));
        mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
      } else {
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(np * 3), 3).setUsage(THREE.DynamicDrawUsage));
        const idx = [];
        for (let k = 0; k < rows; k++) for (let i = 0; i < cols; i++) {
          const a = k * gx + i, b = a + 1, c = a + gx, d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
        g.setIndex(idx);
        mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide });
      }
      L.mesh = new THREE.Mesh(g, mat);
      L.mesh.castShadow = true; L.mesh.receiveShadow = true; L.mesh.frustumCulled = false;
      scene.add(L.mesh);
      sync();
    }
    function sync() {
      const pos = L.mesh.geometry.attributes.position.array;
      if (flat) {
        for (let v = 0; v < vmap.length; v++) { const p = vmap[v]; pos[v * 3] = X[p]; pos[v * 3 + 1] = Y[p]; pos[v * 3 + 2] = Z[p]; }
      } else {
        for (let p = 0; p < np; p++) { pos[p * 3] = X[p]; pos[p * 3 + 1] = Y[p]; pos[p * 3 + 2] = Z[p]; }
      }
      L.mesh.geometry.attributes.position.needsUpdate = true;
      L.mesh.geometry.computeVertexNormals();
    }
    function normals() {
      for (let k = 0; k < gz; k++) {
        const k0 = k > 0 ? k - 1 : 0, k1 = k < gz - 1 ? k + 1 : k;
        for (let i = 0; i < gx; i++) {
          const i0 = i > 0 ? i - 1 : 0, i1 = i < gx - 1 ? i + 1 : i;
          const p = k * gx + i, a = k * gx + i0, b = k * gx + i1, c = k0 * gx + i, d = k1 * gx + i;
          const ax = X[b] - X[a], ay = Y[b] - Y[a], az = Z[b] - Z[a];
          const bx = X[d] - X[c], by = Y[d] - Y[c], bz = Z[d] - Z[c];
          const nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax;
          const m = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
          NX[p] = nx / m; NY[p] = ny / m; NZ[p] = nz / m;
        }
      }
    }
    function resolve(p, nx, ny, nz, vx, vy, vz, first) {
      const vn = vx * nx + vy * ny + vz * nz;
      let tx = vx - vn * nx, ty = vy - vn * ny, tz = vz - vn * nz;
      const sp = Math.sqrt(tx * tx + ty * ty + tz * tz);
      if (sp > 0) {
        const f = Math.max(0, sp - (first ? MU * curGG : 0)) / sp;
        tx *= f; ty *= f; tz *= f;
      }
      PX[p] = X[p] - tx; PY[p] = Y[p] - ty; PZ[p] = Z[p] - tz;
    }
    function contact(x, y, z) {
      const a = findContact(x, y, z);
      const b = hfContact(below, x, y, z);
      return a || b;
    }
    function collideAll(first) {
      for (let p = 0; p < np; p++) {
        if (!contact(X[p], Y[p], Z[p])) continue;
        const vx = X[p] - PX[p], vy = Y[p] - PY[p], vz = Z[p] - PZ[p];
        X[p] += CNX * CM; Y[p] += CNY * CM; Z[p] += CNZ * CM;
        if (HITP >= 0) pushPillow(CM, HGX, HGZ, vx, vz);
        resolve(p, CNX, CNY, CNZ, vx, vy, vz, first);
      }
      const pc = prS.length;
      for (let q = 0; q < pc; q++) {
        const n0 = prN[q * 4], n1 = prN[q * 4 + 1], n2 = prN[q * 4 + 2], n3 = prN[q * 4 + 3];
        const w0 = prW[q * 4], w1 = prW[q * 4 + 1], w2 = prW[q * 4 + 2], w3 = prW[q * 4 + 3];
        const x = X[n0] * w0 + X[n1] * w1 + X[n2] * w2 + X[n3] * w3;
        const y = Y[n0] * w0 + Y[n1] * w1 + Y[n2] * w2 + Y[n3] * w3;
        const z = Z[n0] * w0 + Z[n1] * w1 + Z[n2] * w2 + Z[n3] * w3;
        if (!contact(x, y, z)) continue;
        const ss = prS[q], dx = CNX * CM, dy = CNY * CM, dz = CNZ * CM;
        if (HITP >= 0) pushPillow(CM, HGX, HGZ, (X[n0] - PX[n0]) * 0.25 + (X[n1] - PX[n1]) * 0.25 + (X[n2] - PX[n2]) * 0.25 + (X[n3] - PX[n3]) * 0.25, (Z[n0] - PZ[n0]) * 0.25 + (Z[n1] - PZ[n1]) * 0.25 + (Z[n2] - PZ[n2]) * 0.25 + (Z[n3] - PZ[n3]) * 0.25);
        for (let t = 0; t < 4; t++) {
          const nd = prN[q * 4 + t], f = prW[q * 4 + t] / ss;
          const vx = X[nd] - PX[nd], vy = Y[nd] - PY[nd], vz = Z[nd] - PZ[nd];
          X[nd] += dx * f; Y[nd] += dy * f; Z[nd] += dz * f;
          resolve(nd, CNX, CNY, CNZ, vx, vy, vz, first);
        }
      }
    }
    function sub(h) {
      ITER = Math.round(Math.min(18, 12 + cols * 0.2)) - (layers.length > 1 && cols > 20 ? 3 : 0) - (layers.length > 5 ? 3 : 0);
      const gg = 700 * params.grav * h * h;
      curGG = gg;
      const c = params.air * 0.05;
      for (let p = 0; p < np; p++) {
        const k = ((X[p] - PX[p] - WX) * NX[p] + (Y[p] - PY[p] - WY) * NY[p] + (Z[p] - PZ[p] - WZ) * NZ[p]) * c;
        PX[p] += NX[p] * k; PY[p] += NY[p] * k; PZ[p] += NZ[p] * k;
      }
      for (let p = 0; p < np; p++) {
        let vx = (X[p] - PX[p]) * 0.999, vy = (Y[p] - PY[p]) * 0.999, vz = (Z[p] - PZ[p]) * 0.999;
        if (vx < 1e-9 && vx > -1e-9) vx = 0;
        if (vy < 1e-9 && vy > -1e-9) vy = 0;
        if (vz < 1e-9 && vz > -1e-9) vz = 0;
        PX[p] = X[p]; PY[p] = Y[p]; PZ[p] = Z[p];
        X[p] += vx; Y[p] += vy - gg; Z[p] += vz;
      }
      const wb = params.stiff * 0.3, cn = cA.length, bn = bA.length;
      for (let it = 0; it < ITER; it++) {
        for (let k = 0; k < cn; k++) {
          const a = cA[k], b = cB[k];
          const dx = X[b] - X[a], dy = Y[b] - Y[a], dz = Z[b] - Z[a];
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
          const df = (d - cR[k]) / d * 0.5;
          X[a] += dx * df; Y[a] += dy * df; Z[a] += dz * df;
          X[b] -= dx * df; Y[b] -= dy * df; Z[b] -= dz * df;
        }
        if (wb > 0) {
          for (let k = 0; k < bn; k++) {
            const a = bA[k], b = bB[k];
            const dx = X[b] - X[a], dy = Y[b] - Y[a], dz = Z[b] - Z[a];
            const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
            const df = (d - bR[k]) / d * 0.5 * wb;
            X[a] += dx * df; Y[a] += dy * df; Z[a] += dz * df;
            X[b] -= dx * df; Y[b] -= dy * df; Z[b] -= dz * df;
          }
        }
        if (it === 2) collideAll(false);
      }
      collideAll(true);
    }
    /* write this cloth's surface (plus whatever is below it) into a height map */
    function raster(hf) {
      const m = mshape.m;
      for (let k = 0; k < rows; k++) for (let i = 0; i < cols; i++) {
        const n00 = k * gx + i, n10 = n00 + 1, n01 = n00 + gx, n11 = n01 + 1;
        for (let jb = 0; jb < m; jb++) {
          const b = (jb + 0.5) / m;
          for (let ia = 0; ia < m; ia++) {
            const a = (ia + 0.5) / m, w0 = (1 - a) * (1 - b), w1 = a * (1 - b), w2 = (1 - a) * b, w3 = a * b;
            const x = X[n00] * w0 + X[n10] * w1 + X[n01] * w2 + X[n11] * w3;
            const z = Z[n00] * w0 + Z[n10] * w1 + Z[n01] * w2 + Z[n11] * w3;
            const ix = Math.floor((x - HX0) / HCX), iz = Math.floor((z - HZ0) / HCZ);
            if (ix < 0 || iz < 0 || ix >= HN || iz >= HN) continue;
            const y = Y[n00] * w0 + Y[n10] * w1 + Y[n01] * w2 + Y[n11] * w3, id = iz * HN + ix;
            if (y > hf[id]) hf[id] = y;
          }
        }
      }
    }
    L.meanVy = () => { let t = 0; for (let p = 0; p < np; p++) t += Y[p] - PY[p]; return t / np; };
    L.flap = up => {
      const ph = rand(0, TAU);
      for (let p = 0; p < np; p++) {
        const w = 0.55 + 0.45 * Math.sin(X[p] * 0.045 + Z[p] * 0.03 + ph);
        PY[p] = Y[p] - up * w; PX[p] += rand(-0.3, 0.3); PZ[p] += rand(-0.3, 0.3);
      }
    };
    L.drop = drop; L.sub = sub; L.sync = sync; L.normals = normals; L.raster = raster;
    L.setBelow = hf => { below = hf; };
    L.remove = () => { scene.remove(L.mesh); L.mesh.geometry.dispose(); L.mesh.material.dispose(); };
    L.panels = () => cols * rows;
    drop();
    return L;
  }

  function dropAll() {
    LOOSE.cx = LOOSE.x0; LOOSE.cz = LOOSE.z0; LOOSE.vx = 0; LOOSE.vz = 0; LOOSE.fx = 0; LOOSE.fz = 0;
    for (const l of layers) l.remove();
    layers = []; hfs = [];
    const base5 = [T.accent.clone(), mixC(T.accent, T.stage, 0.55), mixC(T.accent, T.ink, 0.6), new THREE.Color('#FF7A45'), new THREE.Color('#FFC857')];
    const cols = [];
    for (let i = 0; i < 12; i++) cols.push(i < 5 ? base5[i] : new THREE.Color().setHSL((0.55 + i * 0.137) % 1, 0.62, T.stage.getHSL({}).l < 0.5 ? 0.62 : 0.58));
    const n = Math.round(params.layers);
    for (let i = 0; i < n; i++) {
      hfs.push(new Float32Array(HN * HN).fill(-1e9));
      layers.push(makeCloth(i, cols[i]));
    }
    acc = 0;
  }
  return {
    label: 'Sheet', title: 'Panel blanket',
    desc: 'Blankets made of rigid square panels hinged at the seams. Slide the panel count up for silky cloth, and add layers. Drag to look around.',
    params,
    controls: [
      { k: 'panels', label: 'Panels across', min: 1, max: 32, step: 1, fmt: v => { const r = Math.max(1, Math.round(v * 215 / 180)); return v + '×' + r + ' = ' + (v * r); } },
      { k: 'layers', label: 'Blanket layers', min: 1, max: 12, step: 1, fmt: v => String(v) },
      { k: 'size', label: 'Blanket size', min: 0.9, max: 1.8, step: 0.05, fmt: v => v.toFixed(2) + '×' },
      { k: 'wind', label: 'Wind gusts', min: 0, max: 1, step: 0.05, fmt: v => v === 0 ? 'Off' : Math.round(v * 100) + '%' },
      { k: 'slam', label: 'Slam speed', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
      { k: 'thud', label: 'Impact shake', min: 0, max: 1, step: 0.05, fmt: v => v === 0 ? 'Off' : Math.round(v * 100) + '%' },
      { k: 'stiff', label: 'Seam stiffness', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
      { k: 'pillow', label: 'Loose pillow weight', min: 0.3, max: 4, step: 0.1, fmt: v => v.toFixed(1) + '×' },
      { k: 'air', label: 'Air resistance', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
      { k: 'grav', label: 'Gravity', min: 0.3, max: 3, step: 0.05, fmt: v => v.toFixed(2) + '×' }
    ],
    primary: { label: 'Drop again', run: () => dropAll() },
    secondary: { label: 'Flap!', run: () => { for (const l of layers) l.flap(2.2 + params.slam * 2); shakeLvl = Math.max(shakeLvl, 0.5); blip(180, 0.12, 0.06, 'sine'); } },
    onParam(k) {
      if (k === 'layers') { const n = Math.round(params.layers); cam.dist = 560 + (n - 1) * 60; cam.target.y = 60 + (n - 1) * 26; }
      if (k === 'panels' || k === 'size' || k === 'layers' || k === 'slam') dropAll();
    },
    tap() { for (const l of layers) l.flap(1.6 + params.slam * 1.5); shakeLvl = Math.max(shakeLvl, 0.3); blip(200, 0.1, 0.05, 'sine'); },
    init() {
      scene = makeScene(260);
      { const n = Math.round(params.layers); setCam(0.6, 0.5, 560 + (n - 1) * 60, 0, 60 + (n - 1) * 26, 10); }
      layers = []; hfs = []; windT = 0; prevMeanVy = 0; shakeLvl = 0;
      const matCol = mixC(T.muted, T.stage, 0.55), frameCol = mixC(T.ink, T.stage, 0.2), pilCol = mixC(T.muted, T.stage, 0.85);
      for (const B of boxes) {
        const m = mesh(new THREE.BoxGeometry(B.x1 - B.x0, B.y1 - B.y0, B.z1 - B.z0), B.k === 'mat' ? matCol : frameCol);
        m.position.set((B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2, (B.z0 + B.z1) / 2);
        scene.add(m);
      }
      for (const P of pillows) {
        const pm = mesh(pillowMesh(P), P.dyn ? mixC(T.accent, T.stage, 0.8) : pilCol, { roughness: 0.9 });
        if (P.dyn) loosePillow = pm;
        scene.add(pm);
      }
      dropAll();
    },
    step(dt) {
      acc += dt; windT += dt;
      const wa = params.wind * 0.9;
      WX = wa * (Math.sin(windT * 0.8) + 0.6 * Math.sin(windT * 2.3 + 1.3));
      WZ = wa * (Math.cos(windT * 0.65) + 0.5 * Math.sin(windT * 1.9 + 0.4));
      WY = wa * 0.45 * Math.max(0, Math.sin(windT * 1.1 + 2.0)) ;
      for (const l of layers) l.normals();
      const h = 1 / 180; let n = 0;
      while (acc >= h && n < 6) {
        for (let i = 0; i < layers.length; i++) {
          layers[i].setBelow(i > 0 ? hfs[i - 1] : null);
          layers[i].sub(h);
          if (i === layers.length - 1) stepPillow(h);
          if (i < layers.length - 1) {
            const hf = hfs[i];
            if (i > 0) hf.set(hfs[i - 1]); else hf.fill(-1e9);
            layers[i].raster(hf);
          }
        }
        acc -= h; n++;
      }
      if (n >= 6) acc = 0;
      let mv = 0; for (const l of layers) mv += l.meanVy(); mv = layers.length ? mv / layers.length : 0;
      if (prevMeanVy < -0.4 && mv > prevMeanVy * 0.45) {
        const hit = Math.min(1.4, -prevMeanVy * 0.8);
        shakeLvl = Math.max(shakeLvl, hit * params.thud);
        if (params.thud > 0) { blip(55, 0.3, 0.09 * Math.min(1, hit), 'sine'); blip(95, 0.15, 0.05, 'triangle'); }
      }
      prevMeanVy = mv;
      shakeLvl *= Math.exp(-5 * dt);
      const sh = shakeLvl * 9;
      cam.shake.set(rand(-sh, sh), rand(-sh, sh), rand(-sh, sh));
    },
    update() { for (const l of layers) l.sync(); if (loosePillow) loosePillow.position.set(LOOSE.cx, 0, LOOSE.cz); },
    hud: () => layers.length + (layers.length === 1 ? ' layer' : ' layers') + ' · ' + (layers[0] ? layers[0].panels() : 0) + ' panels each · tap to flap'
  };
})();

