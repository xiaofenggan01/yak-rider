// 主体模块：牦牛 + 电瓶车 + 骑姿动画（全部程序化生成）
// createHero(THREE) -> { group, update(dt, s), anchors, info, setMode(name) }
//   group   : THREE.Group，车头朝 +X，Y 向上，骑手右侧为 +Z，轮胎接地在 y = 0
//   update  : dt 秒；s = { time, speed, distance, crank? }
//   anchors : { center, head, pedals, grips }（THREE.Vector3，主体局部坐标）
//   info    : { wheelRadius, wheelbase, height }
function createHero(THREE) {
  const group = new THREE.Group();
  group.name = 'yak-rider-hero';

  // ───────────────────────── 基础工具 ─────────────────────────
  const V3 = THREE.Vector3;
  const v = (x, y, z) => new V3(x, y, z);
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const TAU = Math.PI * 2, DEG = Math.PI / 180;
  let seed = 0x2f6e2b1;
  const rnd = () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rr = (a, b) => a + (b - a) * rnd();

  // 合并几何：统一成非索引、只保留 position/normal/uv
  const mergeG = (list) => {
    const out = [];
    for (const g0 of list) {
      const g = g0.index ? g0.toNonIndexed() : g0;
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      out.push(g);
    }
    return THREE.BufferGeometryUtils.mergeGeometries(out, false);
  };
  const _up = v(0, 1, 0);
  // 圆管：从 a 到 b，两端半径 r0 / r1
  const tubeG = (a, b, r0, r1, seg, open) => {
    const d = v().subVectors(b, a), len = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, len, seg || 12, 1, !!open);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_up, d.normalize()));
    const m = v().addVectors(a, b).multiplyScalar(0.5);
    g.translate(m.x, m.y, m.z);
    return g;
  };
  const cylZ = (c, r, len, seg) => { const g = new THREE.CylinderGeometry(r, r, len, seg || 16); g.rotateX(Math.PI / 2); g.translate(c.x, c.y, c.z); return g; };
  const cylX = (c, r, len, seg) => { const g = new THREE.CylinderGeometry(r, r, len, seg || 16); g.rotateZ(Math.PI / 2); g.translate(c.x, c.y, c.z); return g; };
  const ballG = (c, rx, ry, rz, seg) => {
    const g = new THREE.SphereGeometry(1, seg || 16, Math.max(6, Math.round((seg || 16) * 0.62)));
    g.scale(rx, ry, rz); g.translate(c.x, c.y, c.z); return g;
  };
  const boxG = (c, sx, sy, sz, rz, rad) => {
    const g = rad ? new THREE.RoundedBoxGeometry(sx, sy, sz, 2, Math.min(rad, sx / 2, sy / 2, sz / 2)) : new THREE.BoxGeometry(sx, sy, sz);
    if (rz) g.rotateZ(rz);
    g.translate(c.x, c.y, c.z);
    return g;
  };
  const pathG = (pts, r, radial, tubular, closed) =>
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, !!closed, 'catmullrom', 0.5), tubular || 24, r, radial || 8, !!closed);

  // ───────────────────────── 放样体（loft） ─────────────────────────
  // st: [{ c:V3, rw, ru, rd, n? }]；沿中心线放样，截面为超椭圆（rw 沿侧向 w，ru/rd 沿背/腹向 u）
  function makeLoft(st, o) {
    o = o || {};
    const radial = o.radial || 20, sub = o.sub || 2, N = st.length;
    const ref = (o.ref || v(0, 0, 1)).clone().normalize();
    const cr = (p0, p1, p2, p3, t) => { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3); };
    const get = (k) => st[k < 0 ? 0 : k > N - 1 ? N - 1 : k];
    const evalAt = (sf) => {
      sf = clamp(sf, 0, N - 1);
      const i = Math.min(Math.floor(sf), N - 2), t = sf - i;
      const a = get(i - 1), b = st[i], c = st[i + 1], d = get(i + 2);
      return {
        c: v(cr(a.c.x, b.c.x, c.c.x, d.c.x, t), cr(a.c.y, b.c.y, c.c.y, d.c.y, t), cr(a.c.z, b.c.z, c.c.z, d.c.z, t)),
        rw: Math.max(1e-4, cr(a.rw, b.rw, c.rw, d.rw, t)),
        ru: Math.max(1e-4, cr(a.ru, b.ru, c.ru, d.ru, t)),
        rd: Math.max(1e-4, cr(a.rd, b.rd, c.rd, d.rd, t)),
        n: lerp(b.n || 2, c.n || 2, t),
      };
    };
    const frameAt = (sf) => {
      const e = 0.02;
      const t = evalAt(sf + e).c.sub(evalAt(sf - e).c).normalize();
      const w = ref.clone().addScaledVector(t, -ref.dot(t)).normalize();
      const u = new V3().crossVectors(w, t);
      return { t, w, u };
    };
    const pointAt = (sf, a, f) => {
      const s = evalAt(sf);
      f = f || frameAt(sf);
      const ca = Math.cos(a), sa = Math.sin(a), ex = 2 / s.n;
      const x = Math.sign(ca) * Math.pow(Math.abs(ca), ex) * s.rw;
      const y = Math.sign(sa) * Math.pow(Math.abs(sa), ex) * (sa >= 0 ? s.ru : s.rd);
      return s.c.clone().addScaledVector(f.w, x).addScaledVector(f.u, y);
    };
    // 表面采样：返回位置、法线、局部标架
    const sample = (sf, a) => {
      const f = frameAt(sf), e = 0.02;
      const p = pointAt(sf, a, f);
      const du = pointAt(sf, a + e, f).sub(pointAt(sf, a - e, f));
      const dv = pointAt(Math.min(sf + e, N - 1), a, f).sub(pointAt(Math.max(sf - e, 0), a, f));
      const n = new V3().crossVectors(du, dv);
      const c = evalAt(sf).c;
      if (n.lengthSq() < 1e-14) n.copy(f.t).multiplyScalar(sf < 0.5 ? -1 : 1);
      else { n.normalize(); if (n.dot(p.clone().sub(c)) < 0) n.negate(); }
      return { p, n, t: f.t, w: f.w, u: f.u, c };
    };
    const rings = (N - 1) * sub + 1, cols = radial + 1;
    const P = [], F = [], CL = [];
    for (let j = 0; j < rings; j++) {
      const sf = j / sub;
      F.push(frameAt(sf)); CL.push(evalAt(sf).c);
      const row = [];
      for (let k = 0; k < radial; k++) row.push(pointAt(sf, k / radial * TAU, F[j]));
      P.push(row);
    }
    const pos = new Float32Array(rings * cols * 3), nor = new Float32Array(rings * cols * 3), uv = new Float32Array(rings * cols * 2);
    const colr = o.color ? new Float32Array(rings * cols * 3) : null;
    const fur = o.fur ? new Float32Array(rings * cols) : null;
    const tmp = new THREE.Color();
    let len = 0;
    for (let j = 0; j < rings; j++) {
      if (j > 0) len += CL[j].distanceTo(CL[j - 1]);
      for (let k = 0; k <= radial; k++) {
        const i = j * cols + k, kk = k % radial;
        const p = P[j][kk];
        pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
        const du = P[j][(kk + 1) % radial].clone().sub(P[j][(kk + radial - 1) % radial]);
        const dv = P[Math.min(j + 1, rings - 1)][kk].clone().sub(P[Math.max(j - 1, 0)][kk]);
        const n = new V3().crossVectors(du, dv);
        if (n.lengthSq() < 1e-16) n.copy(F[j].t).multiplyScalar(j === 0 ? -1 : 1);
        else { n.normalize(); if (n.dot(p.clone().sub(CL[j])) < 0) n.negate(); }
        nor[i * 3] = n.x; nor[i * 3 + 1] = n.y; nor[i * 3 + 2] = n.z;
        uv[i * 2] = k / radial * (o.uRep || 1); uv[i * 2 + 1] = len / (o.vScale || 1);
        if (colr) { o.color(j / sub, kk / radial * TAU, tmp, p); colr[i * 3] = tmp.r; colr[i * 3 + 1] = tmp.g; colr[i * 3 + 2] = tmp.b; }
        if (fur) fur[i] = o.fur(j / sub, kk / radial * TAU, p);
      }
    }
    const idx = [];
    for (let j = 0; j < rings - 1; j++) for (let k = 0; k < radial; k++) {
      const a = j * cols + k, b = a + 1, c = a + cols, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (colr) geo.setAttribute('color', new THREE.BufferAttribute(colr, 3));
    if (fur) geo.setAttribute('aFur', new THREE.BufferAttribute(fur, 1));
    geo.setIndex(idx);
    return { geo, sample, evalAt, frameAt, pointAt, N };
  }

  // ───────────────────────── 程序化贴图 ─────────────────────────
  // 毛发噪声：256×256 单通道随机数，壳层按高度阈值裁剪
  const FS = 256;
  const fdata = new Uint8Array(FS * FS);
  for (let i = 0; i < FS * FS; i++) fdata[i] = (rnd() * 255) | 0;
  const furTex = new THREE.DataTexture(fdata, FS, FS, THREE.RedFormat, THREE.UnsignedByteType);
  furTex.wrapS = furTex.wrapT = THREE.RepeatWrapping;
  furTex.magFilter = THREE.LinearFilter;
  furTex.minFilter = THREE.LinearMipmapLinearFilter;
  furTex.generateMipmaps = true;
  furTex.needsUpdate = true;

  // 仪表屏：32×16 像素的小图案（电量条 + 速度弧）
  const SW = 32, SH = 16;
  const sdata = new Uint8Array(SW * SH * 4);
  for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) {
    const i = (y * SW + x) * 4;
    let r = 6, g = 26, b = 30;
    const dx = x - 15.5, dy = y - 3;
    const rad = Math.hypot(dx, dy);
    const ang = Math.atan2(dx, dy);
    if (rad > 8.2 && rad < 10.4 && Math.abs(ang) < 1.15) { const k = (ang + 1.15) / 2.3; if (k < 0.72) { r = 90; g = 255; b = 215; } else { r = 30; g = 90; b = 86; } }
    if (y >= 1 && y <= 3 && x >= 20 && x <= 29 && (x - 20) % 3 !== 2) { r = 140; g = 255; b = 110; }
    if (y === 0 && x >= 1 && x <= 30) { r = 20; g = 70; b = 72; }
    sdata[i] = r; sdata[i + 1] = g; sdata[i + 2] = b; sdata[i + 3] = 255;
  }
  const screenTex = new THREE.DataTexture(sdata, SW, SH, THREE.RGBAFormat, THREE.UnsignedByteType);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.magFilter = THREE.NearestFilter;
  screenTex.minFilter = THREE.NearestFilter;
  screenTex.needsUpdate = true;

  // 程序化环境贴图（等距柱状，半浮点）：让金属件有反射
  const makeEnvTex = (dusk) => {
    const W = 64, H = 32, data = new Uint16Array(W * H * 4);
    const sun = dusk ? v(0.75, 0.22, 0.45).normalize() : v(0.39, 0.78, 0.49).normalize();
    const zen = dusk ? [0.16, 0.17, 0.34] : [0.42, 0.62, 0.95];
    const hor = dusk ? [1.25, 0.62, 0.36] : [1.05, 1.08, 1.12];
    const gnd = dusk ? [0.10, 0.09, 0.08] : [0.30, 0.31, 0.20];
    const toH = THREE.DataUtils.toHalfFloat;
    for (let y = 0; y < H; y++) {
      const el = ((y + 0.5) / H - 0.5) * Math.PI, s = Math.sin(el), ce = Math.cos(el);
      for (let x = 0; x < W; x++) {
        const az = ((x + 0.5) / W - 0.5) * TAU;
        let c;
        if (s >= 0) { const k = Math.pow(s, 0.45); c = [lerp(hor[0], zen[0], k), lerp(hor[1], zen[1], k), lerp(hor[2], zen[2], k)]; }
        else { const k = Math.pow(-s, 0.35); c = [lerp(hor[0] * 0.55, gnd[0], k), lerp(hor[1] * 0.55, gnd[1], k), lerp(hor[2] * 0.55, gnd[2], k)]; }
        const d = Math.max(0, ce * Math.cos(az) * sun.x + s * sun.y + ce * Math.sin(az) * sun.z);
        const glow = Math.pow(d, 40) * (dusk ? 9 : 14) + Math.pow(d, 5) * (dusk ? 0.8 : 0.5);
        const i = (y * W + x) * 4;
        data[i] = toH(c[0] + glow); data[i + 1] = toH(c[1] + glow * (dusk ? 0.6 : 0.95)); data[i + 2] = toH(c[2] + glow * (dusk ? 0.35 : 0.85)); data[i + 3] = toH(1);
      }
    }
    const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
    t.mapping = THREE.EquirectangularReflectionMapping;
    t.colorSpace = THREE.LinearSRGBColorSpace;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  };
  const envTex = { day: makeEnvTex(false), dusk: makeEnvTex(true) };

  // ───────────────────────── 材质 ─────────────────────────
  const envMats = [];
  const reg = (m, k) => { m.envMapIntensity = k; envMats.push(m); return m; };
  const M = {
    paint: reg(new THREE.MeshPhysicalMaterial({ color: 0x0f8f96, metalness: 0.2, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.12 }), 1.0),
    cream: reg(new THREE.MeshPhysicalMaterial({ color: 0xe6dcc4, metalness: 0.05, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 }), 0.9),
    black: reg(new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.5, metalness: 0.2 }), 0.9),
    rubber: reg(new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.92, metalness: 0.0 }), 0.35),
    steel: reg(new THREE.MeshStandardMaterial({ color: 0xd2d6da, roughness: 0.28, metalness: 0.9 }), 1.1),
    dark: reg(new THREE.MeshStandardMaterial({ color: 0x3a3d43, roughness: 0.38, metalness: 0.8 }), 1.0),
    leather: reg(new THREE.MeshStandardMaterial({ color: 0x6a4022, roughness: 0.55, metalness: 0.0 }), 0.6),
    battery: reg(new THREE.MeshStandardMaterial({ color: 0x25272c, roughness: 0.42, metalness: 0.3 }), 0.9),
    yellow: reg(new THREE.MeshStandardMaterial({ color: 0xf0bf2c, roughness: 0.45, metalness: 0.05 }), 0.7),
    led: new THREE.MeshStandardMaterial({ color: 0x0a1a0c, emissive: 0x4dff7c, emissiveIntensity: 1.5, roughness: 0.4 }),
    lens: new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xffe2a0, emissiveIntensity: 0.35, roughness: 0.12, metalness: 0.0 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x8c1010, emissive: 0xff2414, emissiveIntensity: 0.35, roughness: 0.3 }),
    screen: new THREE.MeshStandardMaterial({ color: 0x05090a, emissive: 0xffffff, emissiveMap: screenTex, emissiveIntensity: 1.3, roughness: 0.25 }),
    fender: reg(new THREE.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.45, metalness: 0.25, side: THREE.DoubleSide }), 0.9),
  };
  let curEnv = null;
  const applyEnv = (mode) => {
    const sceneEnv = group.parent && group.parent.isScene ? group.parent.environment : null;
    const want = sceneEnv || envTex[mode] || envTex.day;
    if (want === curEnv) return;
    curEnv = want;
    for (const m of envMats) { m.envMap = want; m.needsUpdate = true; }
  };

  // ───────────────────────── 电瓶车 ─────────────────────────
  const R = 0.42;                         // 轮胎外半径
  const AX_R = v(-0.75, R, 0), AX_F = v(0.75, R, 0);
  const BB = v(-0.10, 0.42, 0);           // 中轴
  const CRANK = 0.24, PEDAL_Z = 0.27;     // 曲柄长、踏板中心横向位置
  const SADDLE = v(-0.50, 1.02, 0);       // 座垫顶面中心
  const GRIP = v(0.34, 1.40, 0.44);       // 握把中心（右侧）
  const HT_TOP = v(0.40, 1.31, 0), HT_BOT = v(0.52, 1.01, 0);
  const STEER_AXIS = HT_TOP.clone().sub(HT_BOT).normalize();
  const STEER_PIVOT = HT_TOP.clone().add(HT_BOT).multiplyScalar(0.5);
  const STEER_TILT = Math.atan2(-STEER_AXIS.x, STEER_AXIS.y);
  const CH_Z = 0.078;                     // 链条所在平面
  const RING_R = 0.105, COG_R = 0.046;

  const bike = new THREE.Group();
  group.add(bike);
  const bucket = () => ({ paint: [], cream: [], black: [], steel: [], dark: [], rubber: [], leather: [], battery: [], yellow: [], led: [], lens: [], tail: [], fender: [] });
  const flush = (b, parent) => {
    for (const k of Object.keys(b)) {
      if (!b[k].length) continue;
      const mesh = new THREE.Mesh(mergeG(b[k]), M[k]);
      mesh.castShadow = true; mesh.receiveShadow = true;
      parent.add(mesh);
    }
  };

  // —— 车架 ——
  const G = bucket();
  const ST_TOP = v(-0.36, 0.90, 0), SEAT_TOP = v(-0.395, 0.965, 0);
  G.paint.push(tubeG(HT_BOT, HT_TOP, 0.054, 0.054, 20));
  G.black.push(tubeG(HT_BOT.clone().addScaledVector(STEER_AXIS, -0.014), HT_BOT.clone().addScaledVector(STEER_AXIS, 0.012), 0.061, 0.061, 20));
  G.black.push(tubeG(HT_TOP.clone().addScaledVector(STEER_AXIS, -0.012), HT_TOP.clone().addScaledVector(STEER_AXIS, 0.014), 0.061, 0.061, 20));
  G.paint.push(tubeG(v(0.438, 1.245, 0), ST_TOP, 0.036, 0.036, 14));
  G.paint.push(tubeG(v(0.505, 1.045, 0), BB, 0.054, 0.054, 16));
  G.paint.push(tubeG(BB, SEAT_TOP, 0.038, 0.038, 14));
  G.paint.push(cylZ(BB, 0.062, 0.135, 20));
  G.black.push(cylZ(BB, 0.05, 0.15, 20));
  G.paint.push(ballG(ST_TOP, 0.04, 0.04, 0.04, 12));
  for (const sg of [-1, 1]) {
    G.paint.push(tubeG(v(BB.x - 0.02, BB.y, sg * 0.062), v(AX_R.x, AX_R.y, sg * 0.135), 0.026, 0.02, 10));
    G.paint.push(tubeG(v(-0.365, 0.885, sg * 0.045), v(AX_R.x, AX_R.y, sg * 0.135), 0.021, 0.018, 10));
    G.dark.push(boxG(v(AX_R.x, AX_R.y, sg * 0.139), 0.075, 0.06, 0.012, 0, 0.004));
  }
  // 座管与座垫
  G.dark.push(tubeG(SEAT_TOP, v(-0.415, 0.957, 0), 0.026, 0.026, 12));
  const saddleLoft = makeLoft([
    { c: v(-0.735, 0.985, 0), rw: 0.02, ru: 0.01, rd: 0.01, n: 2.6 },
    { c: v(-0.72, 0.985, 0), rw: 0.11, ru: 0.03, rd: 0.026, n: 2.6 },
    { c: v(-0.67, 0.985, 0), rw: 0.185, ru: 0.036, rd: 0.03, n: 2.8 },
    { c: v(-0.58, 0.985, 0), rw: 0.20, ru: 0.037, rd: 0.03, n: 2.8 },
    { c: v(-0.48, 0.985, 0), rw: 0.185, ru: 0.037, rd: 0.03, n: 2.8 },
    { c: v(-0.40, 0.985, 0), rw: 0.13, ru: 0.035, rd: 0.03, n: 2.6 },
    { c: v(-0.32, 0.985, 0), rw: 0.08, ru: 0.032, rd: 0.028, n: 2.4 },
    { c: v(-0.28, 0.985, 0), rw: 0.045, ru: 0.025, rd: 0.025, n: 2.2 },
    { c: v(-0.27, 0.985, 0), rw: 0.01, ru: 0.01, rd: 0.01, n: 2.2 },
  ], { radial: 24, sub: 2 });
  {
    const sg = saddleLoft.geo;
    for (const k of Object.keys(sg.attributes)) if (k !== 'position' && k !== 'normal') sg.deleteAttribute(k);
    G.leather.push(sg);
  }
  for (const sg of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const t = new THREE.TorusGeometry(0.021, 0.0055, 6, 14);
      t.rotateX(Math.PI / 2); t.translate(-0.645, 0.925 + i * 0.014, sg * 0.085);
      G.steel.push(t);
    }
    G.dark.push(pathG([v(-0.645, 0.92, sg * 0.085), v(-0.55, 0.948, sg * 0.07), v(-0.42, 0.955, sg * 0.03), v(-0.32, 0.955, 0)], 0.006, 6, 12));
  }
  // 电池包（装在车架下管上）
  const DT = v(0.505, 1.045, 0).sub(BB).normalize();
  const DTN = v(-DT.y, DT.x, 0);
  const BAT_C = BB.clone().addScaledVector(DT, 0.40).addScaledVector(DTN, 0.165);
  const batRot = Math.atan2(DT.y, DT.x);
  G.battery.push(boxG(BAT_C, 0.36, 0.20, 0.18, batRot, 0.03));
  G.black.push(boxG(BAT_C.clone().addScaledVector(DTN, 0.098), 0.30, 0.035, 0.15, batRot, 0.012));
  G.black.push(boxG(BAT_C.clone().addScaledVector(DT, -0.185), 0.03, 0.14, 0.13, batRot, 0.01));
  for (const sg of [-1, 1]) {
    G.yellow.push(boxG(BAT_C.clone().add(v(0, 0, sg * 0.0905)), 0.30, 0.032, 0.006, batRot, 0.002));
    for (let i = 0; i < 4; i++) {
      G.led.push(boxG(BAT_C.clone().addScaledVector(DT, -0.105 + i * 0.034).addScaledVector(DTN, 0.052).add(v(0, 0, sg * 0.0905)), 0.022, 0.028, 0.006, batRot, 0.002));
    }
  }
  G.steel.push(cylZ(BAT_C.clone().addScaledVector(DT, 0.12).addScaledVector(DTN, 0.03).add(v(0, 0, 0.09)), 0.014, 0.012, 10));
  // 电机线
  G.black.push(pathG([v(-0.02, 0.66, -0.075), v(-0.10, 0.50, -0.10), v(-0.30, 0.45, -0.125), v(-0.55, 0.44, -0.145), v(-0.70, 0.43, -0.12)], 0.006, 6, 24));
  // 后货架
  for (const sg of [-1, 1]) {
    G.dark.push(pathG([v(-0.43, 0.93, sg * 0.10), v(-0.60, 0.952, sg * 0.13), v(-0.85, 0.958, sg * 0.13), v(-1.06, 0.958, sg * 0.13)], 0.011, 8, 16));
    G.dark.push(tubeG(v(-0.99, 0.955, sg * 0.133), v(AX_R.x, AX_R.y + 0.02, sg * 0.142), 0.009, 0.009, 8));
    G.dark.push(tubeG(v(-0.60, 0.95, sg * 0.131), v(-0.50, 0.80, sg * 0.075), 0.008, 0.008, 8));
  }
  for (const x of [-0.47, -0.62, -0.78, -0.93, -1.06]) G.dark.push(tubeG(v(x, 0.953, -0.13), v(x, 0.953, 0.13), 0.009, 0.009, 8));
  G.black.push(boxG(v(-1.068, 0.94, 0), 0.014, 0.075, 0.17, 0, 0.004));
  G.tail.push(boxG(v(-1.078, 0.94, 0), 0.012, 0.04, 0.10, 0, 0.004));
  // 尾灯装在后挡泥板尾端（不被垂下的尾巴挡住）
  G.black.push(boxG(v(AX_R.x + Math.cos(170 * DEG) * 0.462, AX_R.y + Math.sin(170 * DEG) * 0.462, 0), 0.03, 0.085, 0.13, 170 * DEG, 0.006));
  G.tail.push(boxG(v(AX_R.x + Math.cos(170 * DEG) * 0.482, AX_R.y + Math.sin(170 * DEG) * 0.482, 0), 0.02, 0.06, 0.105, 170 * DEG, 0.006));
  // 撑脚（收起状态）
  G.dark.push(tubeG(v(-0.60, 0.445, -0.165), v(-0.30, 0.53, -0.185), 0.012, 0.010, 8));
  G.dark.push(boxG(v(-0.29, 0.535, -0.187), 0.05, 0.02, 0.035, 0, 0.005));
  G.dark.push(boxG(v(-0.615, 0.445, -0.155), 0.05, 0.04, 0.03, 0, 0.005));
  // 后挡泥板
  G.fender.push(fenderG(AX_R.x, AX_R.y, 0.452, 12 * DEG, 200 * DEG, 0.105, 36));
  for (const sg of [-1, 1]) {
    for (const a of [100, 165]) {
      G.dark.push(tubeG(v(AX_R.x, AX_R.y, sg * 0.12), v(AX_R.x + Math.cos(a * DEG) * 0.47, AX_R.y + Math.sin(a * DEG) * 0.47, sg * 0.10), 0.006, 0.006, 6));
    }
  }
  // 链条
  {
    const pts = [v(AX_R.x, AX_R.y + COG_R, CH_Z), v(BB.x, BB.y + RING_R, CH_Z)];
    for (let i = 1; i < 12; i++) { const a = Math.PI / 2 - i / 12 * Math.PI; pts.push(v(BB.x + Math.cos(a) * RING_R, BB.y + Math.sin(a) * RING_R, CH_Z)); }
    pts.push(v(BB.x, BB.y - RING_R, CH_Z), v(AX_R.x, AX_R.y - COG_R, CH_Z));
    for (let i = 1; i < 8; i++) { const a = -Math.PI / 2 - i / 8 * Math.PI; pts.push(v(AX_R.x + Math.cos(a) * COG_R, AX_R.y + Math.sin(a) * COG_R, CH_Z)); }
    const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.15);
    const n = Math.round(curve.getLength() / 0.0254);
    const lp = curve.getSpacedPoints(n);
    for (let i = 0; i < n; i++) {
      const p0 = lp[i], p1 = lp[i + 1];
      const g = new THREE.BoxGeometry(0.021, i % 2 ? 0.011 : 0.008, i % 2 ? 0.010 : 0.006);
      g.rotateZ(Math.atan2(p1.y - p0.y, p1.x - p0.x));
      g.translate((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, CH_Z);
      G.dark.push(g);
    }
  }
  flush(G, bike);

  // —— 车轮 ——
  function buildWheel(rear) {
    const g = new THREE.Group();
    const b = { rubber: [], steel: [], dark: [], paint: [], black: [] };
    b.rubber.push(new THREE.TorusGeometry(0.327, 0.085, 16, 56));
    const NL = 40;
    for (let i = 0; i < NL; i++) {
      const a = i / NL * TAU;
      b.rubber.push(lugG(a, 0, 0.05, 0.02, 0.05));
      for (const sg of [-1, 1]) b.rubber.push(lugG(a + Math.PI / NL, sg * 0.056, 0.045, 0.02, 0.04));
    }
    const rim = new THREE.TorusGeometry(0.25, 0.022, 10, 56);
    rim.scale(1, 1, 2.4);
    b.dark.push(rim);
    const NS = 28;
    for (let i = 0; i < NS; i++) {
      const a = i / NS * TAU, sg = i % 2 ? 1 : -1;
      const hr = rear ? 0.116 : 0.034, hz = rear ? 0.062 : 0.046;
      const p0 = v(Math.cos(a + sg * 0.3) * hr, Math.sin(a + sg * 0.3) * hr, sg * hz);
      const p1 = v(Math.cos(a) * 0.236, Math.sin(a) * 0.236, sg * 0.012);
      b.steel.push(tubeG(p0, p1, 0.0045, 0.0045, 5, true));
    }
    if (rear) {
      // 轮毂电机
      b.dark.push(cylZ(v(0, 0, 0), 0.118, 0.15, 32));
      b.steel.push(cylZ(v(0, 0, 0.079), 0.098, 0.014, 28));
      b.steel.push(cylZ(v(0, 0, -0.079), 0.098, 0.014, 28));
      b.paint.push(cylZ(v(0, 0, 0.087), 0.06, 0.006, 24));
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * TAU;
        const f = new THREE.BoxGeometry(0.014, 0.006, 0.12);
        f.rotateZ(a); f.translate(Math.cos(a) * 0.121, Math.sin(a) * 0.121, 0);
        b.dark.push(f);
      }
      b.steel.push(cylZ(v(0, 0, CH_Z), COG_R, 0.008, 20));
      b.steel.push(cylZ(v(0, 0, -0.094), 0.105, 0.004, 28));
      b.dark.push(cylZ(v(0, 0, -0.097), 0.06, 0.006, 20));
    } else {
      b.dark.push(cylZ(v(0, 0, 0), 0.03, 0.21, 16));
      b.steel.push(cylZ(v(0, 0, 0.046), 0.044, 0.006, 18));
      b.steel.push(cylZ(v(0, 0, -0.046), 0.044, 0.006, 18));
      b.steel.push(cylZ(v(0, 0, -0.082), 0.105, 0.004, 28));
      b.dark.push(cylZ(v(0, 0, -0.085), 0.06, 0.006, 20));
    }
    b.steel.push(cylZ(v(0, 0, 0), 0.012, 0.30, 8));
    flush(b, g);
    return g;
  }
  // 胎纹块：贴在胎面法线上
  function lugG(a, zo, sx, sy, sz) {
    const ca = Math.cos(a), sa = Math.sin(a);
    const zc = Math.sqrt(0.085 * 0.085 - zo * zo);
    const n = v(ca * zc, sa * zc, zo).normalize();
    const tan = v(-sa, ca, 0);
    const c = v(ca * (0.327 + zc), sa * (0.327 + zc), zo).addScaledVector(n, sy * 0.5 - 0.012);
    const g = new THREE.BoxGeometry(sx, sy, sz);
    g.applyMatrix4(new THREE.Matrix4().makeBasis(tan, n, new V3().crossVectors(tan, n)).setPosition(c));
    return g;
  }
  // 挡泥板：绕轮轴的一段弧形薄板
  function fenderG(cx, cy, r, a0, a1, halfW, segs) {
    const cross = 6, pos = [], nor = [], uv = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const a = lerp(a0, a1, i / segs), ca = Math.cos(a), sa = Math.sin(a);
      for (let k = 0; k <= cross; k++) {
        const z = lerp(-halfW, halfW, k / cross);
        const bulge = 0.03 * (1 - (z / halfW) * (z / halfW));
        pos.push(cx + ca * (r + bulge), cy + sa * (r + bulge), z);
        const n = v(ca, sa, 0.06 * z / (halfW * halfW)).normalize();
        nor.push(n.x, n.y, n.z);
        uv.push(i / segs, k / cross);
      }
    }
    for (let i = 0; i < segs; i++) for (let k = 0; k < cross; k++) {
      const a = i * (cross + 1) + k, b = a + cross + 1, c = a + 1, d = b + 1;
      idx.push(a, b, c, c, b, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }
  const rearWheel = buildWheel(true);
  rearWheel.position.copy(AX_R);
  bike.add(rearWheel);

  // —— 曲柄、牙盘、踏板 ——
  const crankG = new THREE.Group();
  crankG.position.copy(BB);
  bike.add(crankG);
  {
    const b = { dark: [], steel: [], black: [], yellow: [] };
    b.dark.push(cylZ(v(0, 0, 0), 0.02, 0.30, 12));
    b.dark.push(boxG(v(0.12, 0, 0.135), 0.29, 0.042, 0.02, 0, 0.008));
    b.dark.push(boxG(v(-0.12, 0, -0.135), 0.29, 0.042, 0.02, 0, 0.008));
    const ring = new THREE.TorusGeometry(RING_R - 0.008, 0.011, 8, 40);
    ring.scale(1, 1, 0.55); ring.translate(0, 0, CH_Z);
    b.dark.push(ring);
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * TAU + 0.3;
      const arm = new THREE.BoxGeometry(RING_R - 0.01, 0.022, 0.008);
      arm.rotateZ(a); arm.translate(Math.cos(a) * (RING_R - 0.01) / 2, Math.sin(a) * (RING_R - 0.01) / 2, CH_Z);
      b.dark.push(arm);
    }
    for (let i = 0; i < 26; i++) {
      const a = i / 26 * TAU;
      const tooth = new THREE.BoxGeometry(0.014, 0.009, 0.005);
      tooth.rotateZ(a); tooth.translate(Math.cos(a) * (RING_R + 0.003), Math.sin(a) * (RING_R + 0.003), CH_Z);
      b.steel.push(tooth);
    }
    b.steel.push(cylZ(v(0, 0, CH_Z + 0.004), 0.03, 0.012, 14));
    flush(b, crankG);
  }
  const pedalGeo = (() => {
    const b = { black: [], yellow: [], steel: [] };
    b.black.push(boxG(v(0, 0, 0), 0.105, 0.026, 0.125, 0, 0.006));
    for (const sx of [-1, 1]) b.yellow.push(boxG(v(sx * 0.0535, 0, 0), 0.004, 0.014, 0.08));
    return { black: mergeG(b.black), yellow: mergeG(b.yellow) };
  })();
  const makePedal = (x, z) => {
    const p = new THREE.Group();
    p.position.set(x, 0, z);
    const m1 = new THREE.Mesh(pedalGeo.black, M.black); m1.castShadow = m1.receiveShadow = true; p.add(m1);
    const m2 = new THREE.Mesh(pedalGeo.yellow, M.yellow); m2.castShadow = true; p.add(m2);
    const ax = new THREE.Mesh(cylZ(v(0, 0, -Math.sign(z) * 0.07), 0.008, 0.15, 8), M.steel);
    ax.castShadow = true; p.add(ax);
    crankG.add(p);
    return p;
  };
  const pedalR = makePedal(CRANK, PEDAL_Z), pedalL = makePedal(-CRANK, -PEDAL_Z);

  // —— 转向组件（前叉、车把、前轮、前挡泥板、大灯、仪表） ——
  const steerPivot = new THREE.Group();
  steerPivot.position.copy(STEER_PIVOT);
  steerPivot.rotation.order = 'ZYX';
  steerPivot.rotation.z = STEER_TILT;
  const steer = new THREE.Group();
  steerPivot.add(steer);
  const steerBack = new THREE.Group();
  steerBack.rotation.z = -STEER_TILT;
  steer.add(steerBack);
  const steerIn = new THREE.Group();          // 先绕转向轴转回，再平移回原坐标，组合后绕轴转动不产生位移
  steerIn.position.copy(STEER_PIVOT).negate();
  steerBack.add(steerIn);
  group.add(steerPivot);
  const GS = bucket();
  const CROWN = v(0.538, 0.972, 0);
  GS.dark.push(tubeG(HT_BOT, CROWN, 0.03, 0.03, 12));
  GS.paint.push(cylZ(CROWN, 0.036, 0.30, 14));
  for (const sg of [-1, 1]) {
    GS.paint.push(tubeG(v(CROWN.x, CROWN.y, sg * 0.128), v(0.675, 0.59, sg * 0.128), 0.03, 0.028, 12));
    GS.dark.push(tubeG(v(0.675, 0.59, sg * 0.128), v(AX_F.x, AX_F.y, sg * 0.128), 0.024, 0.022, 12));
    GS.dark.push(boxG(v(AX_F.x, AX_F.y, sg * 0.132), 0.065, 0.06, 0.014, 0, 0.004));
    GS.dark.push(tubeG(v(AX_F.x, AX_F.y, sg * 0.12), v(AX_F.x + Math.cos(150 * DEG) * 0.47, AX_F.y + Math.sin(150 * DEG) * 0.47, sg * 0.10), 0.006, 0.006, 6));
    GS.steel.push(tubeG(v(0.548, 0.985, sg * 0.05), v(0.612, 1.05, sg * 0.05), 0.008, 0.008, 6));
  }
  GS.fender.push(fenderG(AX_F.x, AX_F.y, 0.452, 25 * DEG, 165 * DEG, 0.105, 30));
  // 把立、车把、握把、刹把
  GS.dark.push(tubeG(HT_TOP.clone().addScaledVector(STEER_AXIS, 0.01), v(0.405, 1.42, 0), 0.027, 0.027, 12));
  GS.dark.push(cylZ(v(0.405, 1.42, 0), 0.031, 0.085, 14));
  GS.dark.push(pathG([v(0.34, 1.40, -0.56), v(0.34, 1.40, -0.40), v(0.365, 1.41, -0.27), v(0.40, 1.42, -0.12), v(0.405, 1.42, 0),
    v(0.40, 1.42, 0.12), v(0.365, 1.41, 0.27), v(0.34, 1.40, 0.40), v(0.34, 1.40, 0.56)], 0.019, 10, 48));
  for (const sg of [-1, 1]) {
    GS.leather.push(tubeG(v(0.34, 1.40, sg * 0.355), v(0.34, 1.40, sg * 0.535), 0.027, 0.027, 14));
    GS.black.push(ballG(v(0.34, 1.40, sg * 0.54), 0.03, 0.03, 0.012, 12));
    GS.black.push(boxG(v(0.352, 1.40, sg * 0.332), 0.05, 0.05, 0.03, 0, 0.008));
    GS.steel.push(pathG([v(0.372, 1.398, sg * 0.33), v(0.43, 1.392, sg * 0.38), v(0.452, 1.385, sg * 0.46), v(0.455, 1.38, sg * 0.535)], 0.007, 6, 12));
    GS.black.push(ballG(v(0.455, 1.38, sg * 0.54), 0.011, 0.011, 0.014, 8));
    GS.black.push(pathG([v(0.36, 1.39, sg * 0.31), v(0.44, 1.34, sg * 0.2), v(0.47, 1.22, sg * 0.08), v(0.45, 1.08, sg * 0.05)], 0.004, 5, 16));
  }
  // 仪表
  GS.black.push(boxG(v(0.452, 1.452, 0), 0.085, 0.024, 0.125, 0.6, 0.008));
  GS.dark.push(tubeG(v(0.405, 1.42, 0), v(0.452, 1.452, 0), 0.012, 0.012, 8));
  // 大灯
  const HL = v(0.64, 1.10, 0);
  GS.cream.push(cylX(HL, 0.076, 0.085, 24));
  GS.cream.push(ballG(v(0.60, 1.10, 0), 0.05, 0.075, 0.075, 16));
  GS.steel.push((() => { const t = new THREE.TorusGeometry(0.073, 0.009, 8, 28); t.rotateY(Math.PI / 2); t.translate(0.683, 1.10, 0); return t; })());
  GS.lens.push(ballG(v(0.668, 1.10, 0), 0.022, 0.068, 0.068, 20));
  flush(GS, steerIn);
  {
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.10), M.screen);
    scr.geometry.rotateX(-Math.PI / 2); scr.geometry.rotateZ(0.6);
    scr.position.set(0.452 - Math.sin(0.6) * 0.0125, 1.452 + Math.cos(0.6) * 0.0125, 0);
    steerIn.add(scr);
  }
  const frontWheel = buildWheel(false);
  frontWheel.position.copy(AX_F);
  steerIn.add(frontWheel);
  // 灯光
  const headLight = new THREE.SpotLight(0xffe9c0, 0, 16, 0.55, 0.6, 1.6);
  headLight.position.set(0.70, 1.10, 0);
  headLight.target.position.set(4.0, 0.25, 0);
  steerIn.add(headLight); steerIn.add(headLight.target);
  const tailLight = new THREE.PointLight(0xff3020, 0, 3.2, 1.8);
  tailLight.position.set(-1.28, 0.50, 0);
  bike.add(tailLight);

  // 转向矩阵（用于求握把的世界位置）
  steerPivot.updateMatrix(); steerBack.updateMatrix(); steerIn.updateMatrix();
  const mSteerA = steerPivot.matrix.clone().multiply(steerBack.matrix).multiply(steerIn.matrix);
  const mSteer = new THREE.Matrix4(), mTmp = new THREE.Matrix4();
  const gripLocal = [v(GRIP.x, GRIP.y, GRIP.z), v(GRIP.x, GRIP.y, -GRIP.z)];
  const gripPos = [gripLocal[0].clone(), gripLocal[1].clone()];

  // ───────────────────────── 毛发着色器 ─────────────────────────
  const U = {
    uTime: { value: 0 },
    uShear: { value: v(1.25, 1.85, 0) },     // 躯干扭转：局部 y 区间 + 肩部相对髋部的反向滚转角
    uShearYaw: { value: v(1.25, 1.85, 0) },  // 肩部反向微扭（绕竖轴）
    uBreath: { value: v(1.5, 0, 0.30) },     // 呼吸：中心高度、幅度、作用半径
    uWind: { value: 0 },
    uSwayDir: { value: v(0, 0, 0) },
    uTuftSway: { value: v(0, 0, 0) },
  };
  const FUR_VP = `
  attribute float aFur;
  attribute float aSway;
  attribute float aPhase;
  uniform float uShell;
  uniform float uFurLen;
  uniform vec3 uComb;
  uniform float uCombAmt;
  uniform float uTime;
  uniform vec3 uSwayDir;
  uniform vec3 uTuftSway;
  uniform float uWind;
  uniform vec3 uShear;
  uniform vec3 uShearYaw;
  uniform vec3 uBreath;
  varying vec2 vFurUv;
  varying float vFurH;
  varying float vFurPh;
`;
  const FUR_VM = `
  vFurUv = uv;
  vFurH = uShell;
  vFurPh = aPhase;
  #ifdef FUR_SHELL
{
  vec3 fn = normalize( normal );
  vec3 cd = uComb - fn * min( 0.0, dot( uComb, fn ) );
  float cl = length( cd );
  cd = cl > 1e-4 ? cd / cl : vec3( 0.0 );
  float fl = uFurLen * aFur;
  float h = uShell;
  float sw = 0.7 + 0.3 * sin( uTime * 2.6 + position.x * 5.1 + position.y * 4.3 + position.z * 6.7 );
  transformed += fn * ( fl * h ) + cd * ( fl * uCombAmt * h * h ) + uSwayDir * ( fl * h * h * sw );
  }
  #endif
  #ifdef FUR_TUFT
{
  transformed += uTuftSway * aSway + vec3( -1.0, 0.0, 0.0 ) * ( uWind * aSway );
  }
  #endif
  #ifdef FUR_TORSO
{
  float wy = smoothstep( uShear.x, uShear.y, position.y );
  float ang = uShear.z * wy;
  float ca = cos( ang ), sa = sin( ang );
  transformed.y = position.y - sa * transformed.z;
  transformed.z = ca * transformed.z;
  transformed.x += uShearYaw.z * wy * transformed.z;
  vec2 rb = vec2( position.y - uBreath.x, position.z );
  float br = length( rb );
  transformed.yz += ( rb / max( br, 1e-3 ) ) * ( uBreath.y * smoothstep( 0.12, uBreath.z, br ) );
  }
  #endif
`;
  const FUR_FP = `
  uniform sampler2D uFurTex;
  uniform float uFurShell;
  varying vec2 vFurUv;
  varying float vFurH;
  varying float vFurPh;
`;
  const FUR_FM = `
  #ifdef FUR_SHELL
{
  float n1 = texture2D( uFurTex, vFurUv ).r;
  float n2 = texture2D( uFurTex, vFurUv * 0.31 + vec2( 0.37, 0.11 ) ).r;
  float n3 = texture2D( uFurTex, vFurUv * 0.085 + vec2( 0.13, 0.71 ) ).r;
  float n = n1 * 0.4 + n2 * 0.6;
  if ( uFurShell > 0.001 && n < uFurShell * 0.9 + 0.05 ) discard;
  diffuseColor.rgb *= mix( 0.34, 1.0, smoothstep( 0.0, 0.8, uFurShell ) ) * ( 0.5 + 0.55 * n2 + 0.45 * n3 );
  }
  #endif
  #ifdef FUR_TUFT
{
  float st = texture2D( uFurTex, vec2( vFurUv.x * 0.5 + vFurPh * 0.37, vFurUv.y * 0.07 ) ).r;
  diffuseColor.rgb *= 0.68 + 0.64 * st;
  }
  #endif
`;
  const furCompile = (m) => (shader) => {
    Object.assign(shader.uniforms, m.userData.u);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + FUR_VP).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + FUR_VM);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + FUR_FP).replace('#include <map_fragment>', '#include <map_fragment>\n' + FUR_FM);
  };
  const furKey = () => 'yak-fur';
  const furBase = (m, extra, torso) => {
    m.envMapIntensity = 0.3;
    m.userData.u = Object.assign({
      uFurTex: { value: furTex }, uTime: U.uTime, uShear: U.uShear, uShearYaw: U.uShearYaw, uBreath: U.uBreath,
      uWind: U.uWind, uSwayDir: U.uSwayDir, uTuftSway: U.uTuftSway, uShell: { value: 0 }, uFurLen: { value: 0 },
      uComb: { value: v(0, -1, 0) }, uCombAmt: { value: 0 },
    }, extra);
    m.defines = Object.assign({}, m.defines, torso ? { FUR_TORSO: '' } : {});
    m.onBeforeCompile = furCompile(m);
    m.customProgramCacheKey = furKey;
    envMats.push(m);
    return m;
  };
  // 壳层毛发材质：第 0 层是不透明底色，第 1..n-1 层逐层外扩并按噪声裁剪
  const furMats = (o) => {
    const out = [], n = o.shells;
    for (let i = 0; i < n; i++) {
      const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: o.rough || 0.95, metalness: 0 });
      furBase(m, { uShell: { value: n > 1 ? i / (n - 1) : 0 }, uFurLen: { value: o.len }, uComb: { value: o.comb }, uCombAmt: { value: o.combAmt === undefined ? 0.9 : o.combAmt } }, o.torso);
      m.defines.FUR_SHELL = '';
      out.push(m);
    }
    return out;
  };
  const tuftMat = (torso) => {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.93, metalness: 0 });
    furBase(m, {}, torso);
    m.defines.FUR_TUFT = '';
    return m;
  };
  const mk = (geo, mat, parent, cast) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast !== false; m.receiveShadow = true; parent.add(m); return m; };
  const addShells = (geo, mats, parent) => { for (let i = 0; i < mats.length; i++) mk(geo, mats[i], parent, i === 0); };
  const strip = (g) => { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k); return g; };

  // 长毛束：沿一条弯曲中心线生成扁锥形毛片，根部暗、梢部亮
  function tuftBatch() {
    const pos = [], colr = [], sway = [], phase = [], uvs = [], idx = [];
    let count = 0;
    const TS = [0, 0.12, 0.26, 0.42, 0.58, 0.74, 0.88, 0.96, 1.0], RS = 6;
    const T = v(), W = v(), Nn = v(), P = v();
    const add = (root, dir, flat, len, wid, c0, c1, bend, ph) => {
      const base = count;
      for (let j = 0; j < TS.length; j++) {
        const t = TS[j];
        T.copy(dir).addScaledVector(bend, 2 * t).normalize();
        W.copy(flat).addScaledVector(T, -flat.dot(T)).normalize();
        Nn.crossVectors(T, W);
        P.copy(root).addScaledVector(dir, len * t).addScaledVector(bend, len * t * t);
        const prof = (0.5 + 0.5 * sstep(0, 0.3, t)) * Math.pow(1 - t, 0.8);
        const w = wid * prof, th = wid * 0.6 * prof;
        const wav = sstep(0.08, 0.5, t);
        P.addScaledVector(W, Math.sin(t * 5.0 + ph) * wid * 0.32 * wav).addScaledVector(Nn, Math.cos(t * 4.0 + ph * 1.3) * wid * 0.2 * wav);
        for (let k = 0; k < RS; k++) {
          const a = k / RS * TAU, cx = Math.cos(a) * w, cy = Math.sin(a) * th;
          pos.push(P.x + W.x * cx + Nn.x * cy, P.y + W.y * cx + Nn.y * cy, P.z + W.z * cx + Nn.z * cy);
          colr.push(lerp(c0.r, c1.r, t), lerp(c0.g, c1.g, t), lerp(c0.b, c1.b, t));
          sway.push(t * t * len);
          phase.push(ph);
          uvs.push(k / RS * 2, t * len * 2.2);
        }
      }
      for (let j = 0; j < TS.length - 1; j++) for (let k = 0; k < RS; k++) {
        const a = base + j * RS + k, b = base + j * RS + (k + 1) % RS, c = a + RS, d = b + RS;
        idx.push(a, b, c, b, d, c);
      }
      count += TS.length * RS;
    };
    const build = () => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
      g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
      g.setAttribute('aPhase', new THREE.Float32BufferAttribute(phase, 1));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    };
    return { add, build };
  }

  // ───────────────────────── 牦牛 ─────────────────────────
  const C = (hex) => new THREE.Color(hex);
  const C_BODY = C(0x4c3729), C_BACK = C(0x3d2c21), C_BELLY = C(0x5a4231), C_LEG = C(0x33251c), C_TAIL = C(0x241a13);
  const C_MUZZLE = C(0xb9998d), C_BLAZE = C(0xd9d0c3), C_FACE = C(0x4a362a), C_BRIDGE = C(0x5e4838);
  const HIP = v(-0.48, 1.12, 0.20), SHO = v(0.15, 1.87, 0.24);
  const THIGH = 0.47, SHANK = 0.45, UARM = 0.30, FARM = 0.26;
  const DOWN = v(0, -1, 0), FWD = v(1, 0, 0), BACK = v(-1, 0, 0);

  // —— 躯干（含颈部、肩峰） ——
  const torso = new THREE.Group();
  torso.position.copy(SADDLE);
  group.add(torso);
  const torsoIn = new THREE.Group();
  torsoIn.position.copy(SADDLE).negate();
  torso.add(torsoIn);
  const B0 = v(-0.65, 1.35, 0), BD = v(0.643, 0.766, 0).normalize();
  const bs = (s, rw, ru, rd, n) => ({ c: B0.clone().addScaledVector(BD, s), rw, ru, rd, n: n || 2.3 });
  const ns = (x, y, rw, ru, rd, n) => ({ c: v(x, y, 0), rw, ru, rd, n: n || 2.2 });
  const torsoLoft = makeLoft([
    bs(-0.36, 0.02, 0.02, 0.02), bs(-0.335, 0.15, 0.15, 0.12), bs(-0.29, 0.23, 0.24, 0.18), bs(-0.22, 0.285, 0.275, 0.235),
    bs(-0.13, 0.32, 0.29, 0.28), bs(-0.03, 0.34, 0.295, 0.315), bs(0.08, 0.355, 0.30, 0.335), bs(0.20, 0.365, 0.30, 0.345),
    bs(0.34, 0.37, 0.30, 0.35), bs(0.48, 0.37, 0.30, 0.35), bs(0.62, 0.365, 0.325, 0.34), bs(0.74, 0.355, 0.36, 0.325),
    bs(0.84, 0.345, 0.365, 0.305), bs(0.93, 0.33, 0.335, 0.285),
    ns(0.025, 2.105, 0.295, 0.265, 0.265), ns(0.115, 2.14, 0.25, 0.21, 0.235), ns(0.21, 2.172, 0.21, 0.185, 0.205),
    ns(0.30, 2.205, 0.18, 0.17, 0.18), ns(0.375, 2.235, 0.155, 0.15, 0.155), ns(0.42, 2.255, 0.10, 0.10, 0.10), ns(0.44, 2.262, 0.012, 0.012, 0.012),
  ], {
    radial: 32, sub: 2, uRep: 2, vScale: 1.024, torso: true,
    color: (sf, a, out) => {
      const up = Math.sin(a);
      out.copy(C_BODY).lerp(C_BACK, sstep(0.25, 0.95, up)).lerp(C_BELLY, sstep(0.1, 0.9, -up) * 0.7);
    },
    fur: (sf, a) => lerp(lerp(1.2, 1.35, sstep(0.2, 0.7, Math.sin(a))), 1.3, sstep(0.3, 0.9, -Math.sin(a))),
  });
  const torsoMats = furMats({ shells: 12, len: 0.056, comb: v(-0.35, -1, 0), combAmt: 0.9, torso: true });
  addShells(torsoLoft.geo, torsoMats, torsoIn);
  // 肩峰：架在鬐甲上方的隆起
  const humpLoft = makeLoft([
    [-1, 0.02], [-0.82, 0.12], [-0.5, 0.185], [0, 0.215], [0.5, 0.185], [0.82, 0.115], [1, 0.02],
  ].map((p) => ({ c: v(-0.30, 2.14, 0).addScaledVector(BD, p[0] * 0.31), rw: p[1] * 0.95, ru: p[1], rd: p[1] * 0.6, n: 2.2 })), {
    radial: 24, sub: 2, uRep: 1, vScale: 1.024,
    color: (sf, a, out) => out.copy(C_BACK),
    fur: () => 1.15,
  });
  addShells(humpLoft.geo, torsoMats, torsoIn);

  // 躯干长毛：体侧毛裙、腹下、肩峰鬃毛、胸颈长毛
  {
    const tb = tuftBatch();
    const c0 = C_BODY.clone().multiplyScalar(0.36), c1 = C_BODY.clone().multiplyScalar(1.12), c2 = C_BELLY.clone().multiplyScalar(1.15), c3 = C_BACK.clone().multiplyScalar(1.2);
    const put = (s, len, wid, dir, bend, tip) => {
      const d = dir.clone().normalize();
      const flat = new V3().crossVectors(d, s.n).normalize();
      const k = rr(0.85, 1.15);
      tb.add(s.p.clone().addScaledVector(s.n, 0.022), d, flat, len, wid, c0, (tip || c1).clone().multiplyScalar(k), bend, rnd() * TAU);
    };
    const rows = [[-14, 0.15, 0.05], [-34, 0.21, 0.055], [-56, 0.27, 0.06], [-78, 0.27, 0.06], [-96, 0.22, 0.055]];
    for (let r = 0; r < rows.length; r++) {
      const [deg, len, wid] = rows[r];
      const stepS = 0.25;
      for (let sf = 2.4 + r * 0.09; sf < 13.6; sf += stepS) {
        for (const side of [0, 1]) {
          if (r === 4 && (sf < 5.6 || sf > 12.6)) continue;            // 腹下中线：避开座垫与车架
          if (r >= 2 && sf > 3.4 && sf < 7.6) continue;                // 大腿所在区域
          const a = (side ? 180 - deg : deg) * DEG + rr(-0.08, 0.08);
          const s = torsoLoft.sample(sf + rr(-0.08, 0.08), a);
          const dir = s.n.clone().multiplyScalar(0.4).addScaledVector(DOWN, 0.8).addScaledVector(BACK, 0.22);
          put(s, len * rr(0.85, 1.15), wid * rr(0.85, 1.15), dir, v(0, -0.3, 0), r >= 2 ? c2 : c1);
        }
      }
    }
    for (let i = 0; i < 240; i++) {                                     // 背部与上体侧：长毛顺身体向后下披
      const sf = rr(1.3, 13.2), a = rr(8, 172) * DEG;
      const s = torsoLoft.sample(sf, a);
      const dir = s.t.clone().multiplyScalar(-0.62).addScaledVector(DOWN, 0.42).addScaledVector(s.n, 0.82);
      put(s, rr(0.19, 0.29), rr(0.042, 0.06), dir, s.t.clone().multiplyScalar(-0.2).addScaledVector(DOWN, 0.45), c3);
    }
    for (let i = 0; i < 110; i++) {                                     // 臀与后腰：毛束更蓬，撑起侧视轮廓
      const sf = rr(0.7, 6.4), a = rr(15, 165) * DEG;
      const s = torsoLoft.sample(sf, a);
      const dir = s.t.clone().multiplyScalar(-0.5).addScaledVector(DOWN, 0.5).addScaledVector(s.n, 0.95);
      put(s, rr(0.2, 0.3), rr(0.05, 0.07), dir, s.t.clone().multiplyScalar(-0.2).addScaledVector(DOWN, 0.5), c3);
    }
    for (let i = 0; i < 40; i++) {                                      // 肩峰鬃毛
      const sf = rr(0.6, 5.4), a = rr(20, 160) * DEG;
      const s = humpLoft.sample(sf, a);
      const dir = s.n.clone().multiplyScalar(0.5).addScaledVector(s.t, -0.75).addScaledVector(v(0, 1, 0), 0.1);
      put(s, rr(0.12, 0.18), rr(0.045, 0.065), dir, s.t.clone().multiplyScalar(-0.3).addScaledVector(DOWN, 0.3), c3);
    }
    for (let i = 0; i < 54; i++) {                                      // 胸前与颈下垂毛
      const sf = rr(12.2, 17.3), a = rr(-170, -10) * DEG;
      if (sf > 14.1 && sf < 15.2) continue;                             // 项圈位置留空
      const s = torsoLoft.sample(sf, a);
      const dir = DOWN.clone().multiplyScalar(0.9).addScaledVector(s.n, 0.45).addScaledVector(FWD, 0.15);
      put(s, rr(0.13, 0.22), rr(0.045, 0.065), dir, v(0, -0.25, 0), c2);
    }
    for (let i = 0; i < 20; i++) {                                      // 颈背鬃毛
      const sf = rr(15.3, 17.6), a = rr(40, 140) * DEG;
      const s = torsoLoft.sample(sf, a);
      const dir = s.n.clone().multiplyScalar(0.6).addScaledVector(s.t, -0.6);
      put(s, rr(0.09, 0.14), rr(0.042, 0.06), dir, s.t.clone().multiplyScalar(-0.3), c3);
    }
    mk(tb.build(), tuftMat(true), torsoIn);
  }

  // —— 腿（两段骨骼 + 蹄） ——
  const legRef = v(0, 0, -1);
  const legLoft = (prof, radial) => makeLoft(prof.map((p) => ({ c: v(0, p[0], 0), rw: p[1], ru: p[2], rd: p[3], n: 2.2 })), {
    ref: legRef, radial: radial || 16, sub: 2, uRep: 1, vScale: 1.024,
    color: (sf, a, out) => out.copy(C_BODY).lerp(C_LEG, sf / (prof.length - 1)),
    fur: (sf) => lerp(1, 0.4, sf / (prof.length - 1)),
  }).geo;
  const thighGeo = legLoft([[-0.11, 0.06, 0.06, 0.06], [-0.06, 0.17, 0.18, 0.15], [0.0, 0.19, 0.20, 0.17], [0.10, 0.195, 0.20, 0.175], [0.22, 0.175, 0.175, 0.16], [0.34, 0.145, 0.14, 0.135], [0.44, 0.118, 0.115, 0.112], [0.50, 0.10, 0.10, 0.10], [0.535, 0.02, 0.02, 0.02]]);
  const shankGeo = legLoft([[-0.05, 0.03, 0.03, 0.03], [0.0, 0.105, 0.105, 0.105], [0.10, 0.095, 0.10, 0.088], [0.22, 0.075, 0.085, 0.07], [0.32, 0.062, 0.072, 0.058], [0.40, 0.056, 0.06, 0.055], [0.455, 0.06, 0.062, 0.06], [0.50, 0.02, 0.02, 0.02]], 14);
  const uarmGeo = legLoft([[-0.09, 0.04, 0.04, 0.04], [-0.04, 0.14, 0.14, 0.13], [0.0, 0.15, 0.15, 0.14], [0.12, 0.14, 0.14, 0.13], [0.24, 0.115, 0.115, 0.105], [0.31, 0.10, 0.10, 0.10], [0.35, 0.02, 0.02, 0.02]]);
  const farmGeo = legLoft([[-0.05, 0.03, 0.03, 0.03], [0.0, 0.10, 0.10, 0.10], [0.08, 0.09, 0.09, 0.085], [0.18, 0.07, 0.07, 0.068], [0.26, 0.058, 0.058, 0.058], [0.30, 0.02, 0.02, 0.02]], 14);
  const thighMats = furMats({ shells: 7, len: 0.05, comb: v(0, 1, 0), combAmt: 0.9 });
  const shankMats = furMats({ shells: 5, len: 0.03, comb: v(0, 1, 0), combAmt: 0.8 });
  const uarmMats = furMats({ shells: 7, len: 0.05, comb: v(0, 1, 0), combAmt: 0.9 });
  const farmMats = furMats({ shells: 5, len: 0.03, comb: v(0, 1, 0), combAmt: 0.8 });
  const legTuft = tuftMat(false);
  // 腿上部的长毛（局部坐标：+Y 沿骨骼，a=0 朝 +Z，a=90° 朝前）
  const legTufts = (prof, a0, a1, n, len, wid) => {
    const tb = tuftBatch();
    const c0 = C_BODY.clone().multiplyScalar(0.5), c1 = C_BODY.clone().multiplyScalar(1.2);
    const lo = makeLoft(prof.map((p) => ({ c: v(0, p[0], 0), rw: p[1], ru: p[2], rd: p[3], n: 2.2 })), { ref: legRef, radial: 8, sub: 1 });
    for (let i = 0; i < n; i++) {
      const sf = rr(1.1, prof.length - 2.4), a = rr(a0, a1) * DEG;
      const s = lo.sample(sf, a);
      const d = v(0, 1, 0).multiplyScalar(0.85).addScaledVector(s.n, 0.45).normalize();
      const flat = new V3().crossVectors(d, s.n).normalize();
      tb.add(s.p.clone().addScaledVector(s.n, -0.01), d, flat, len * rr(0.8, 1.2), wid * rr(0.85, 1.15), c0, c1.clone().multiplyScalar(rr(0.85, 1.15)), v(0, 0.25, 0), rnd() * TAU);
    }
    return tb.build();
  };
  const hoofGeo = (() => {
    const parts = [];
    for (const sg of [-1, 1]) {
      const toe = makeLoft([
        { c: v(0.03, -0.004, 0), rw: 0.012, ru: 0.02, rd: 0.02, n: 2.4 },
        { c: v(0.028, 0.0, 0), rw: 0.035, ru: 0.074, rd: 0.07, n: 2.6 },
        { c: v(0.02, 0.03, 0), rw: 0.037, ru: 0.072, rd: 0.068, n: 2.6 },
        { c: v(0.006, 0.07, 0), rw: 0.034, ru: 0.062, rd: 0.06, n: 2.4 },
        { c: v(-0.008, 0.10, 0), rw: 0.03, ru: 0.052, rd: 0.052, n: 2.2 },
        { c: v(-0.012, 0.118, 0), rw: 0.012, ru: 0.02, rd: 0.02, n: 2.2 },
      ], { ref: legRef, radial: 14, sub: 2 }).geo;
      toe.rotateY(-sg * 0.14); toe.translate(-0.01, 0, sg * 0.04);
      parts.push(strip(toe));
      parts.push(ballG(v(-0.068, 0.088, sg * 0.036), 0.02, 0.024, 0.016, 10));
    }
    return mergeG(parts);
  })();
  const hoofMat = reg(new THREE.MeshStandardMaterial({ color: 0x241f1b, roughness: 0.42, metalness: 0.05 }), 0.8);
  const legs = [];
  for (const sg of [1, -1]) {
    const thigh = new THREE.Group(), shank = new THREE.Group(), hoof = new THREE.Group();
    const uarm = new THREE.Group(), farm = new THREE.Group(), fhoof = new THREE.Group();
    group.add(thigh, shank, hoof, uarm, farm, fhoof);
    addShells(thighGeo, thighMats, thigh);
    addShells(shankGeo, shankMats, shank);
    addShells(uarmGeo, uarmMats, uarm);
    addShells(farmGeo, farmMats, farm);
    const PROF_THIGH = [[-0.11, 0.06, 0.06, 0.06], [-0.06, 0.17, 0.18, 0.15], [0.0, 0.19, 0.20, 0.17], [0.10, 0.195, 0.20, 0.175], [0.22, 0.175, 0.175, 0.16], [0.34, 0.145, 0.14, 0.135], [0.44, 0.118, 0.115, 0.112], [0.50, 0.10, 0.10, 0.10], [0.535, 0.02, 0.02, 0.02]];
    const PROF_UARM = [[-0.09, 0.04, 0.04, 0.04], [-0.04, 0.14, 0.14, 0.13], [0.0, 0.15, 0.15, 0.14], [0.12, 0.14, 0.14, 0.13], [0.24, 0.115, 0.115, 0.105], [0.31, 0.10, 0.10, 0.10], [0.35, 0.02, 0.02, 0.02]];
    const PROF_SHANK = [[-0.05, 0.03, 0.03, 0.03], [0.0, 0.105, 0.105, 0.105], [0.10, 0.095, 0.10, 0.088], [0.22, 0.075, 0.085, 0.07], [0.32, 0.062, 0.072, 0.058], [0.40, 0.056, 0.06, 0.055], [0.455, 0.06, 0.062, 0.06], [0.50, 0.02, 0.02, 0.02]];
    const PROF_FARM = [[-0.05, 0.03, 0.03, 0.03], [0.0, 0.10, 0.10, 0.10], [0.08, 0.09, 0.09, 0.085], [0.18, 0.07, 0.07, 0.068], [0.26, 0.058, 0.058, 0.058], [0.30, 0.02, 0.02, 0.02]];
    mk(legTufts(PROF_THIGH, sg > 0 ? -90 : 180, sg > 0 ? 50 : 270, 48, 0.2, 0.055), legTuft, thigh);
    mk(legTufts(PROF_THIGH, sg > 0 ? 50 : 180, sg > 0 ? 270 : 360, 26, 0.15, 0.05), legTuft, thigh);
    mk(legTufts(PROF_UARM, sg > 0 ? -90 : 180, sg > 0 ? 70 : 270, 34, 0.17, 0.05), legTuft, uarm);
    mk(legTufts(PROF_SHANK, sg > 0 ? -100 : 170, sg > 0 ? 40 : 280, 14, 0.13, 0.045), legTuft, shank);
    mk(legTufts(PROF_FARM, sg > 0 ? -100 : 170, sg > 0 ? 60 : 280, 10, 0.11, 0.04), legTuft, farm);
    mk(hoofGeo, hoofMat, hoof);
    mk(hoofGeo, hoofMat, fhoof);
    legs.push({ sg, thigh, shank, hoof, uarm, farm, fhoof, hip: v(), sho: v(), knee: v(), elbow: v(), ankle: v(), wrist: v() });
  }

  // —— 头部 ——
  const head = new THREE.Group();
  const HEAD_POS = v(0.55, 2.2, 0), HEAD_PITCH = -25 * DEG;
  head.position.copy(HEAD_POS);
  head.scale.setScalar(1.1);          // 头略放大：侧视时相对躯干偏小，放大后颈部末端埋入后脑更深，衔接不受影响
  group.add(head);
  const hs = (x, cy, rw, ru, rd, n) => ({ c: v(x, cy, 0), rw, ru, rd, n: n || 2.3 });
  const headColor = (sf, a, out, p) => {
    out.copy(C_FACE).lerp(C_BRIDGE, sstep(0.02, 0.16, p.x) * 0.6).lerp(C_MUZZLE, sstep(0.165, 0.235, p.x));
    const w = 0.44 * (1 - Math.pow(Math.abs((p.x + 0.01) / 0.118), 2));
    if (w > 0) out.lerp(C_BLAZE, sstep(w, w * 0.5, Math.abs(a - Math.PI / 2)) * 0.93);
  };
  const EYE_A = 34 * DEG, EYE_S = 5.05;
  const headFur = (sf, a, p) => {
    let f = lerp(lerp(1.0, 1.35, sstep(0.5, 1.0, Math.sin(a)) * sstep(0.06, -0.08, p.x)), 0.16, sstep(0.13, 0.21, p.x));
    const da = Math.min(Math.abs(a - EYE_A), Math.abs(a - (Math.PI - EYE_A)));
    f *= lerp(1, 0.18, sstep(1.0, 0.5, Math.hypot((p.x - 0.05) / 0.085, da / 0.55)));
    return f;
  };
  const headLoft = makeLoft([
    hs(-0.215, 0.035, 0.012, 0.012, 0.012), hs(-0.20, 0.035, 0.09, 0.075, 0.09), hs(-0.16, 0.032, 0.135, 0.115, 0.14),
    hs(-0.10, 0.028, 0.155, 0.13, 0.165), hs(-0.03, 0.022, 0.162, 0.135, 0.17), hs(0.04, 0.016, 0.158, 0.128, 0.155),
    hs(0.11, 0.008, 0.142, 0.11, 0.13), hs(0.17, 0.0, 0.138, 0.098, 0.118, 2.4), hs(0.22, -0.006, 0.155, 0.098, 0.118, 2.5),
    hs(0.27, -0.01, 0.172, 0.10, 0.12, 2.6), hs(0.31, -0.013, 0.168, 0.094, 0.112, 2.6), hs(0.335, -0.015, 0.135, 0.075, 0.09, 2.5),
    hs(0.35, -0.016, 0.07, 0.04, 0.05, 2.3), hs(0.356, -0.016, 0.012, 0.01, 0.012, 2.2),
  ], { radial: 28, sub: 2, uRep: 1, vScale: 1.024, color: headColor, fur: headFur });
  addShells(headLoft.geo, furMats({ shells: 9, len: 0.04, comb: v(1, -0.55, 0), combAmt: 0.9 }), head);
  // 牛角：自头顶两侧向外再向上弯
  const hornMat = reg(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.45, metalness: 0.0 }), 0.7);
  const hornColor = (sf, a, out) => out.copy(C(0x4a3d30)).lerp(C(0xcdbf9f), sstep(0.12, 0.45, sf / 5)).lerp(C(0x2a221c), sstep(0.72, 1.0, sf / 5));
  for (const sg of [-1, 1]) {
    const pts = [[-0.085, 0.085, 0.085, 0.056], [-0.10, 0.145, 0.165, 0.051], [-0.115, 0.20, 0.265, 0.042], [-0.105, 0.275, 0.345, 0.031], [-0.075, 0.37, 0.385, 0.018], [-0.035, 0.455, 0.375, 0.004]];
    const horn = makeLoft(pts.map((p) => ({ c: v(p[0], p[1], sg * p[2]), rw: p[3], ru: p[3], rd: p[3], n: 2 })), { ref: v(1, 0, 0), radial: 12, sub: 3, color: hornColor });
    mk(horn.geo, hornMat, head);
  }
  // 耳朵：短小，水平伸出
  const earMats = furMats({ shells: 4, len: 0.018, comb: v(0, 0, 1), combAmt: 0.4 });
  const ears = [];
  for (const sg of [-1, 1]) {
    const base = v(-0.11, 0.035, sg * 0.115);
    const pts = [[0, 0, 0, 0.03, 0.02], [-0.015, -0.005, 0.055, 0.046, 0.022], [-0.035, -0.015, 0.11, 0.042, 0.018], [-0.05, -0.025, 0.15, 0.028, 0.012], [-0.058, -0.031, 0.17, 0.006, 0.004]];
    const ear = makeLoft(pts.map((p) => ({ c: v(p[0], p[1], sg * p[2]), rw: p[3], ru: p[4], rd: p[4], n: 2.2 })), {
      ref: v(0, 1, 0), radial: 12, sub: 2, uRep: 1, vScale: 1.024, fur: () => 1,
      color: (sf, a, out) => { const inner = sg > 0 ? Math.sin(a) > 0 : Math.sin(a) < 0; out.copy(C_BODY).lerp(C(0x8f7468), inner ? 0.75 * sstep(0.1, 0.5, sf / 4) : 0); },
    });
    const g = new THREE.Group();
    g.position.copy(base);
    head.add(g);
    addShells(ear.geo, earMats, g);
    ears.push(g);
  }
  // 眼睛、眼睑
  const eyeMat = reg(new THREE.MeshPhysicalMaterial({ color: 0x0c0907, roughness: 0.16, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.1 }), 0.2);
  const lidMat = new THREE.MeshStandardMaterial({ color: 0x2c2019, roughness: 0.9 });
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const lids = [];
  for (const sg of [-1, 1]) {
    const s = headLoft.sample(EYE_S, sg > 0 ? EYE_A : Math.PI - EYE_A);
    const c = s.p.clone().addScaledVector(s.n, -0.008);
    const eye = mk(new THREE.SphereGeometry(0.038, 20, 14), eyeMat, head, false);
    eye.position.copy(c);
    const gl = mk(new THREE.SphereGeometry(0.008, 8, 6), glintMat, head, false);
    gl.position.copy(c).add(v(0.38, 0.55, 0.74 * sg).normalize().multiplyScalar(0.0355));
    const gz = s.n.clone().add(v(0.42, 0, 0)).normalize();
    const gy = v(0, 1, 0).addScaledVector(gz, -gz.y).normalize();
    const gx = new V3().crossVectors(gy, gz);
    const lid = new THREE.Group();
    lid.position.copy(c);
    lid.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(gx, gy, gz));
    head.add(lid);
    const up = mk(new THREE.SphereGeometry(0.0418, 18, 8, 0, TAU, 0, 0.95), lidMat, lid, false);
    up.rotation.x = -80 * DEG;
    const lo = mk(new THREE.SphereGeometry(0.0412, 18, 8, 0, TAU, 0, 0.85), lidMat, lid, false);
    lo.rotation.x = 105 * DEG;
    lids.push(up);
    // 眉弓
    const brow = mk(new THREE.SphereGeometry(1, 12, 8), lidMat, head, false);
    brow.scale.set(0.052, 0.017, 0.026);
    brow.position.copy(c).addScaledVector(gy, 0.047).addScaledVector(gz, 0.006).addScaledVector(gx, 0.012 * sg);
    brow.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(gx, gy, gz));
  }
  // 鼻孔与嘴缝
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x130d0b, roughness: 0.6 });
  for (const sg of [-1, 1]) {
    const s = headLoft.sample(11.25, sg > 0 ? 40 * DEG : Math.PI - 40 * DEG);
    const z = s.n.clone(), ot = new V3().crossVectors(v(0, 1, 0), z).normalize().multiplyScalar(-sg);
    const x = ot.clone().addScaledVector(new V3().crossVectors(z, ot), 0.75).normalize();
    const m = mk(new THREE.SphereGeometry(1, 14, 10), darkMat, head, false);
    m.scale.set(0.03, 0.016, 0.013);
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new V3().crossVectors(z, x), z));
    m.position.copy(s.p).addScaledVector(s.n, -0.004);
  }
  {
    const at = (sf, y, sg) => {
      const st = headLoft.evalAt(sf);
      const a = -Math.asin(Math.pow(clamp((st.c.y - y) / st.rd, 0, 1), st.n / 2));
      const p = headLoft.pointAt(sf, sg > 0 ? a : Math.PI - a);
      return p.addScaledVector(p.clone().sub(st.c).normalize(), 0.003);
    };
    const sfs = [7.2, 7.9, 8.6, 9.3, 10, 10.6, 11.2, 11.8, 12.3];
    const pts = sfs.map((sf, i) => at(sf, lerp(-0.058, -0.048, i / 8), 1));
    pts.push(at(12.55, -0.047, 1));
    for (let i = sfs.length - 1; i >= 0; i--) pts.push(at(sfs[i], lerp(-0.058, -0.048, i / 8), -1));
    const rad = pts.map((p, i) => 0.0068 * sstep(0, 0.12, Math.min(i, pts.length - 1 - i) / (pts.length - 1)) + 0.001);
    const mouth = makeLoft(pts.map((p, i) => ({ c: p, rw: rad[i], ru: rad[i], rd: rad[i], n: 2 })), { ref: v(0, 1, 0), radial: 6, sub: 2 });
    mk(mouth.geo, darkMat, head, false);
  }
  // 头部长毛：额前刘海、颊毛、头顶鬃毛
  {
    const tb = tuftBatch();
    const c0 = C_FACE.clone().multiplyScalar(0.5), c1 = C_FACE.clone().multiplyScalar(1.2);
    const put = (s, len, wid, dir, bend, tip) => {
      const d = dir.clone().normalize();
      const flat = new V3().crossVectors(d, s.n).normalize();
      tb.add(s.p.clone().addScaledVector(s.n, -0.008), d, flat, len, wid, c0, (tip || c1).clone().multiplyScalar(rr(0.85, 1.15)), bend, rnd() * TAU);
    };
    for (let i = 0; i < 28; i++) {                                      // 刘海：从头顶向前下披，遮住额头上部
      const sf = rr(1.3, 3.9), a = rr(50, 130) * DEG;
      const s = headLoft.sample(sf, a);
      put(s, rr(0.14, 0.2), rr(0.04, 0.055), FWD.clone().multiplyScalar(0.85).addScaledVector(DOWN, 0.35).addScaledVector(s.n, 0.4), v(0, -0.5, 0));
    }
    for (let i = 0; i < 32; i++) {                                      // 颊毛与下颌毛
      const sf = rr(2.0, 6.4), side = i % 2 ? 1 : -1;
      const a = side > 0 ? rr(-66, -10) * DEG : Math.PI - rr(-66, -10) * DEG;
      const s = headLoft.sample(sf, a);
      put(s, rr(0.12, 0.19), rr(0.04, 0.058), DOWN.clone().multiplyScalar(0.9).addScaledVector(s.n, 0.35).addScaledVector(BACK, 0.2), v(0, -0.2, 0));
    }
    for (let i = 0; i < 12; i++) {                                      // 头顶鬃毛
      const sf = rr(1.0, 2.6), a = rr(62, 118) * DEG;
      const s = headLoft.sample(sf, a);
      put(s, rr(0.09, 0.13), rr(0.045, 0.06), s.n.clone().multiplyScalar(0.7).addScaledVector(BACK, 0.5), v(-0.3, -0.2, 0));
    }
    mk(tb.build(), tuftMat(false), head);
  }

  // —— 尾巴：多节链式 ——
  const tailSegs = [];
  {
    const base = torsoLoft.sample(2.3, Math.PI / 2);
    const tail0 = new THREE.Group();
    tail0.position.copy(base.p).addScaledVector(base.n, -0.03);
    torsoIn.add(tail0);
    tailSegs.push(tail0);
    const TAIL_N = 6, TAIL_L = 0.085;
    const mats = furMats({ shells: 3, len: 0.03, comb: v(0, 1, 0), combAmt: 0.6 });
    const tm = tuftMat(false);
    const c0 = C_TAIL.clone().multiplyScalar(0.5), c1 = C_TAIL.clone().multiplyScalar(2.2);
    let parent = tail0;
    for (let i = 0; i < TAIL_N; i++) {
      const g = i === 0 ? tail0 : new THREE.Group();
      if (i > 0) { g.position.set(0, TAIL_L, 0); parent.add(g); tailSegs.push(g); }
      const r0 = lerp(0.05, 0.03, i / TAIL_N), r1 = lerp(0.05, 0.03, (i + 1) / TAIL_N);
      const geo = makeLoft([
        { c: v(0, -0.012, 0), rw: 0.004, ru: 0.004, rd: 0.004 }, { c: v(0, 0, 0), rw: r0, ru: r0, rd: r0 },
        { c: v(0, TAIL_L, 0), rw: r1, ru: r1, rd: r1 }, { c: v(0, TAIL_L + 0.012, 0), rw: 0.004, ru: 0.004, rd: 0.004 },
      ], { radial: 10, sub: 1, uRep: 1, vScale: 1.024, color: (sf, a, out) => out.copy(C_TAIL), fur: () => 1 }).geo;
      addShells(geo, mats, g);
      const tb = tuftBatch();
      const last = i === TAIL_N - 1;
      const n = last ? 24 : 7;
      for (let k = 0; k < n; k++) {
        const a = (k / n + i * 0.37) * TAU + rr(-0.2, 0.2);
        const nrm = v(Math.cos(a), 0, Math.sin(a));
        const root = v(Math.cos(a) * r0 * 0.8, last ? rr(0.01, TAIL_L) : rr(0, TAIL_L * 0.6), Math.sin(a) * r0 * 0.8);
        const d = v(0, 1, 0).multiplyScalar(last ? 0.9 : 0.85).addScaledVector(nrm, last ? 0.42 : 0.3).normalize();
        const flat = new V3().crossVectors(d, nrm).normalize();
        tb.add(root, d, flat, last ? rr(0.26, 0.34) : rr(0.13, 0.19), last ? rr(0.06, 0.085) : rr(0.05, 0.07), c0, c1, v(0, 0.12, 0), rnd() * TAU);
      }
      mk(tb.build(), tm, g);
      parent = g;
    }
  }

  // —— 项圈与铜铃 ——
  const COLLAR_S = 14.65;
  const bell = new THREE.Group();
  {
    const pts = [];
    for (let k = 0; k < 40; k++) { const s = torsoLoft.sample(COLLAR_S, k / 40 * TAU); pts.push(s.p.clone().addScaledVector(s.n, 0.078)); }
    mk(pathG(pts, 0.016, 8, 72, true), new THREE.MeshStandardMaterial({ color: 0x9a2218, roughness: 0.8 }), torsoIn);
    const s = torsoLoft.sample(COLLAR_S, -Math.PI / 2);
    bell.position.copy(s.p).addScaledVector(s.n, 0.08);
    torsoIn.add(bell);
    const brass = reg(new THREE.MeshStandardMaterial({ color: 0xd4a72c, roughness: 0.3, metalness: 0.95 }), 1.2);
    const g = new THREE.Group(); g.position.set(0, -0.075, 0); bell.add(g);
    mk(ballG(v(0, 0, 0), 0.052, 0.056, 0.052, 20), brass, g);
    mk(cylZ(v(0, 0.05, 0), 0.016, 0.02, 12), brass, g);
    mk(pathG([v(0, 0.058, 0), v(0, 0.075, 0), v(0, 0.082, 0)], 0.006, 6, 6), brass, g);
    mk(boxG(v(0.045, -0.012, 0), 0.02, 0.012, 0.07), darkMat, g, false);
  }

  // ───────────────────────── 动画 ─────────────────────────
  let crank = 0, speedS = 0;
  const cadence = (sp) => 0.85 * Math.pow(Math.max(sp, 0) / 4.5, 0.7);
  const _d = v(), _p = v(), _x = v(), _y = v(), _z = v(), _q = v(), _m = new THREE.Matrix4();
  const HOOF_UP = v(-0.012, 0.122, 0);
  const hipLocal = legs.map((L) => v(HIP.x, HIP.y, L.sg * HIP.z));
  const shoLocal = legs.map((L) => v(SHO.x, SHO.y, L.sg * SHO.z));
  // 躯干上一点（主体坐标）经「肩部反向扭转 + 整体滚转 + 起伏」后的位置，与着色器里的形变保持一致
  const torsoPoint = (p, out) => {
    const wy = sstep(U.uShear.value.x, U.uShear.value.y, p.y);
    const ang = U.uShear.value.z * wy, ca = Math.cos(ang), sa = Math.sin(ang);
    const y = p.y - sa * p.z - SADDLE.y, z = ca * p.z, x = p.x + U.uShearYaw.value.z * wy * z - SADDLE.x;
    const r = torso.rotation.x, cr = Math.cos(r), sr = Math.sin(r);
    return out.set(x + torso.position.x, y * cr - z * sr + torso.position.y, y * sr + z * cr + torso.position.z);
  };
  // 两段骨骼解析 IK：给定根、目标、两段长度与弯曲方向，求中间关节
  const solveIK = (root, target, l1, l2, pole, outJoint) => {
    _d.subVectors(target, root);
    const dist = clamp(_d.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.999);
    _d.normalize();
    const x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize();
    return outJoint.copy(root).addScaledVector(_d, x).addScaledVector(_p, h);
  };
  // 让骨骼的 +Y 指向 to，+X 尽量朝 front
  const aim = (obj, from, to, front) => {
    _y.subVectors(to, from).normalize();
    _x.copy(front).addScaledVector(_y, -front.dot(_y)).normalize();
    _z.crossVectors(_x, _y);
    obj.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    obj.position.copy(from);
  };
  function update(dt, s) {
    const speed = s.speed || 0, time = s.time || 0, dist = s.distance || 0;
    const dtc = Math.max(dt || 0, 0);
    speedS += (speed - speedS) * (1 - Math.exp(-dtc * 3));
    if (s.crank !== undefined) crank = s.crank; else crank = (crank + TAU * cadence(speed) * dtc) % TAU;
    const act = clamp(cadence(speed) / 0.85, 0, 1.3);   // 踩踏强度
    const sn = clamp(speedS / 4.5, 0, 1.8);             // 归一化速度

    // 车轮与地面速度严格匹配；曲柄、踏板
    rearWheel.rotation.z = -dist / R;
    frontWheel.rotation.z = -dist / R;
    crankG.rotation.z = -crank;
    pedalR.rotation.z = crank; pedalL.rotation.z = crank;
    // 前轮极轻微的转向摆动
    const steerAng = (Math.sin(time * 1.7) * 0.6 + Math.sin(crank) * 0.4) * 0.02 * clamp(speedS / 3, 0, 1);
    steer.rotation.y = steerAng;
    mTmp.makeRotationY(steerAng); mSteer.multiplyMatrices(mSteerA, mTmp);
    gripPos[0].copy(gripLocal[0]).applyMatrix4(mSteer);
    gripPos[1].copy(gripLocal[1]).applyMatrix4(mSteer);

    // 躯干：随踩踏起伏（踏频两倍）、左右摆动、肩部反向微扭、呼吸
    const bob = Math.sin(crank * 2 - 0.6) * 0.015 * act;
    const roll = Math.sin(crank + 0.3) * 0.016 * act;
    const yaw = Math.sin(crank + 1.1) * 0.018 * act;
    torso.position.y = SADDLE.y + bob;
    torso.rotation.x = roll;
    U.uShear.value.z = -2 * roll;
    U.uShearYaw.value.z = yaw;
    U.uBreath.value.y = 0.005 + 0.005 * Math.sin(time * 2.1);
    U.uTime.value = time;
    U.uWind.value = 0.05 * sn;
    U.uSwayDir.value.set(-0.32 * sn, 0, 0);
    U.uTuftSway.value.set(0.02 * Math.sin(time * 2.3), 0.006 * Math.sin(time * 3.1), 0.032 * Math.sin(time * 1.7 + 1.0)).multiplyScalar(0.7 + 0.6 * sn);

    // 四肢 IK
    for (let i = 0; i < 2; i++) {
      const L = legs[i], sg = L.sg;
      torsoPoint(hipLocal[i], L.hip);
      torsoPoint(shoLocal[i], L.sho);
      // 后腿：蹄踩踏板，踝部微调
      const ph = crank + (sg > 0 ? 0 : Math.PI);
      const tilt = Math.sin(ph + 0.7) * 0.07 * act;
      L.hoof.position.set(BB.x + Math.cos(ph) * CRANK + 0.012 + Math.sin(ph) * 0.008, BB.y - Math.sin(ph) * CRANK + 0.013, sg * PEDAL_Z);
      L.hoof.rotation.z = tilt;
      const ct = Math.cos(tilt), st = Math.sin(tilt);
      L.ankle.set(L.hoof.position.x + HOOF_UP.x * ct - HOOF_UP.y * st, L.hoof.position.y + HOOF_UP.x * st + HOOF_UP.y * ct, L.hoof.position.z);
      solveIK(L.hip, L.ankle, THIGH, SHANK, _q.set(0.85, 0.55, sg * 0.12), L.knee);
      aim(L.thigh, L.hip, L.knee, FWD);
      aim(L.shank, L.knee, L.ankle, FWD);
      // 前腿：蹄搭握车把
      const gp = gripPos[sg > 0 ? 0 : 1];
      L.fhoof.position.set(gp.x + 0.006, gp.y + 0.027, gp.z);
      L.fhoof.rotation.z = -0.38;
      const c2 = Math.cos(-0.38), s2 = Math.sin(-0.38);
      L.wrist.set(L.fhoof.position.x + HOOF_UP.x * c2 - HOOF_UP.y * s2, L.fhoof.position.y + HOOF_UP.x * s2 + HOOF_UP.y * c2, L.fhoof.position.z);
      solveIK(L.sho, L.wrist, UARM, FARM, _q.set(-0.85, 0.05, sg * 0.5), L.elbow);
      aim(L.uarm, L.sho, L.elbow, FWD);
      aim(L.farm, L.elbow, L.wrist, FWD);
    }

    // 头部：反向补偿躯干的起伏与摆动，保持稳定，视线朝前
    head.position.set(HEAD_POS.x + Math.sin(time * 0.31) * 0.004, HEAD_POS.y + bob * 0.15 + Math.sin(time * 2.1 + 0.6) * 0.004, 1.23 * roll * 0.35);
    head.rotation.set(roll * 0.3, -yaw * 0.6 + Math.sin(time * 0.37) * 0.06, HEAD_PITCH + Math.sin(crank * 2 + 1.0) * 0.012 * act);
    // 耳朵偶尔抖动、迎风后掠；眨眼
    const tw = Math.max(0, Math.sin(time * 1.9) - 0.93) * 6;
    ears[0].rotation.set(0, tw * 0.35 + Math.sin(time * 2.3) * 0.03, Math.sin(time * 1.3) * 0.04 - sn * 0.06);
    ears[1].rotation.set(0, -tw * 0.35 - Math.sin(time * 2.3 + 1) * 0.03, Math.sin(time * 1.3 + 2) * 0.04 + sn * 0.06);
    const bt = (time + 1.3) % 3.9;
    const blink = bt < 0.22 ? Math.sin(Math.PI * bt / 0.22) : 0;
    for (const lid of lids) lid.rotation.x = (-80 + 62 * blink) * DEG;
    // 尾巴：链式摆动，相位逐节滞后；速度越快越向后扬起
    const lift = 2.35 - 0.3 * sn, sc = clamp(sn, 0, 1.5);
    for (let i = 0; i < tailSegs.length; i++) {
      const g = tailSegs[i];
      g.rotation.z = i === 0 ? lift : 0.17 * (1 - 0.3 * sc);
      g.rotation.x = (0.05 + 0.032 * i) * (0.55 + 0.45 * sc) * (Math.sin(time * 2.1 - i * 0.75) * 0.7 + Math.sin(crank - i * 0.6) * 0.5 * act);
    }
    // 铜铃
    bell.rotation.x = Math.sin(crank + 0.4) * 0.32 * act + Math.sin(time * 2.4) * 0.05;
    bell.rotation.z = Math.sin(time * 1.8) * 0.04 + roll * 2;
    applyEnv(mode);
  }
  let mode = 'day';
  applyEnv('day');

  return {
    group,
    update,
    anchors: {
      center: v(0, 1.25, 0),
      head: v(0.55, 2.2, 0),
      pedals: v(BB.x, BB.y, 0),
      grips: v(GRIP.x, GRIP.y, 0),
    },
    info: { wheelRadius: R, wheelbase: AX_F.x - AX_R.x, height: 2.74 },
    setMode(name) {
      const dusk = name === 'dusk';
      mode = dusk ? 'dusk' : 'day';
      M.lens.emissiveIntensity = dusk ? 4.0 : 0.35;
      M.tail.emissiveIntensity = dusk ? 3.2 : 0.35;
      M.led.emissiveIntensity = dusk ? 2.4 : 1.5;
      M.screen.emissiveIntensity = dusk ? 2.0 : 1.3;
      headLight.intensity = dusk ? 26 : 0;
      tailLight.intensity = dusk ? 1.6 : 0;
      applyEnv(mode);
    },
  };
  }
