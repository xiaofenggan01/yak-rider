// 环境模块：高原草地公路 —— 金色午后（day）与日落暮色（dusk）两套氛围
// createEnvironment(THREE, renderer, scene) -> { group, update(dt, s), setMode(name), modes, setQuality(level) }
// 约定：主体始终在原点、车头朝 +X、轮胎接地 y = 0；道路沿 X 轴，路面 y = 0。
// 滚动方式：世界以 distance 为偏移向 -X 平移（跑步机），远山/地面纹理/草/景物按各自周期循环复用。
// 全部内容程序化生成：几何体由代码构建，贴图只有一张由类型化数组生成的 DataTexture（可平铺噪声）。
function createEnvironment(THREE, renderer, scene) {
  const group = new THREE.Group();
  group.name = 'environment';

  // ───────────────────────── 常量与数学工具 ─────────────────────────
  const P = 3000;        // 地形在 X 方向的循环周期（米）
  const FAR = 1500;      // 可见范围上限（米）：雾在 1500 米处完全合拢
  const LPROP = 600;     // 路边景物的循环周期
  const LGRASS = 300;    // 草的循环周期
  const DEG = Math.PI / 180;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const mod = (a, n) => ((a % n) + n) % n;
  const rngOf = (seed) => {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const shuffle = (arr, r) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  };

  // 可平铺的 Perlin 噪声（晶格周期 per），fbm 与脊状噪声在 X 方向严格以 P 为周期
  const perlinCache = new Map();
  const perlin = (per, seed) => {
    const key = per * 131071 + seed;
    let n = perlinCache.get(key);
    if (!n) {
      const g = new Float32Array(per * per * 2);
      const r = rngOf(seed * 7919 + per * 31 + 17);
      for (let i = 0; i < per * per; i++) { const a = r() * Math.PI * 2; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); }
      n = (x, y) => {
        const xi = Math.floor(x), yi = Math.floor(y);
        const fx = x - xi, fy = y - yi;
        const x0 = mod(xi, per), x1 = x0 + 1 === per ? 0 : x0 + 1;
        const y0 = mod(yi, per), y1 = y0 + 1 === per ? 0 : y0 + 1;
        const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
        const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
        const i00 = (y0 * per + x0) * 2, i10 = (y0 * per + x1) * 2, i01 = (y1 * per + x0) * 2, i11 = (y1 * per + x1) * 2;
        const a = g[i00] * fx + g[i00 + 1] * fy;
        const b = g[i10] * (fx - 1) + g[i10 + 1] * fy;
        const c = g[i01] * fx + g[i01 + 1] * (fy - 1);
        const d = g[i11] * (fx - 1) + g[i11 + 1] * (fy - 1);
        const top = a + (b - a) * u, bot = c + (d - c) * u;
        return (top + (bot - top) * v) * 0.7071 + 0.5;
      };
      perlinCache.set(key, n);
    }
    return n;
  };
  const fbm = (x, y, per, seed, oct) => {
    let a = 0.5, f = 1, s = 0, w = 0;
    for (let i = 0; i < oct; i++) { s += a * perlin(per * f, seed + i * 101)(x * f, y * f); w += a; a *= 0.5; f *= 2; }
    return s / w;
  };
  const ridged = (x, y, per, seed, oct) => {
    let a = 0.5, f = 1, s = 0, w = 0, prev = 1;
    for (let i = 0; i < oct; i++) {
      let n = clamp(1 - Math.abs(perlin(per * f, seed + i * 101)(x * f, y * f) - 0.5) * 2.6, 0, 1);
      n *= n;
      s += a * n * (0.35 + 0.65 * prev); w += a; prev = n; a *= 0.5; f *= 2;
    }
    return s / w;
  };
  const bump = (x, center, halfW) => { const t = Math.abs(mod(x, P) - center) / halfW; return t < 1 ? (1 - t * t) * (1 - t * t) : 0; };

  // 地形高度：公路两侧 30 米内绝对平坦；向外是缓丘、两侧连绵山、沿 X 方向不断档的远山，以及横在前方 1250 米处的一道山梁（公路从垭口穿过）
  const height = (x, z) => {
    const az = Math.abs(z);
    if (az <= 30) return 0;
    const bx = bump(x, 1250, 640);
    const dip = 1 - 0.7 * bump(x, 1400, 900);
    let h = 0;
    h += 24 * Math.max(0, fbm(x / 375, z / 375, 8, 11, 4) - 0.28) * sstep(30, 260, az);
    h += 118 * ridged(x / 750, z / 750, 4, 23, 5) * sstep(230, 880, az) * dip;
    h += 150 * ridged(x / 500, z / 500, 6, 37, 5) * sstep(55, 380, az) * bx;
    // 远山不随垭口衰减：骑多远地平线上都有一排雪山
    h += 205 * ridged(x / 1000, z / 750, 3, 51, 4) * sstep(800, 1300, az) * (1 - 0.75 * sstep(1370, 1500, az));
    return h;
  };

  // ───────────────────────── 可平铺噪声贴图（DataTexture） ─────────────────────────
  const TN = 256;
  const ndata = new Uint8Array(TN * TN * 4);
  const chans = [[4, 5, 3], [8, 4, 17], [16, 2, 29], [8, 3, 43]];   // [晶格周期, 倍频数, 种子]；最小晶格不小于 4 个纹素，放大后不会出现块状
  for (let c = 0; c < 4; c++) {
    const per = chans[c][0], oct = chans[c][1], seed = chans[c][2];
    for (let y = 0; y < TN; y++) {
      for (let x = 0; x < TN; x++) {
        const v = fbm((x / TN) * per, (y / TN) * per, per, seed, oct);
        ndata[(y * TN + x) * 4 + c] = clamp(Math.round((v - 0.5) * 2.0 * 255 + 127.5), 0, 255);
      }
    }
  }
  const noiseTex = new THREE.DataTexture(ndata, TN, TN, THREE.RGBAFormat, THREE.UnsignedByteType);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.magFilter = THREE.LinearFilter;
  noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTex.generateMipmaps = true;
  noiseTex.colorSpace = THREE.NoColorSpace;
  noiseTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  noiseTex.needsUpdate = true;

  // ───────────────────────── 共享 uniform ─────────────────────────
  const U = {
    uScroll: { value: 0 },                                   // distance mod P
    uTime: { value: 0 },
    uNoise: { value: noiseTex },
    uSunDir: { value: new THREE.Vector3(0.7, 0.35, 0.6).normalize() },
    uFogBase: { value: new THREE.Vector3(0.9, 0.86, 0.78) }, // 显示空间（sRGB）颜色，与天空地平线同色
    uFogSun: { value: new THREE.Vector3(1.0, 0.86, 0.66) },
    uFogParams: { value: new THREE.Vector4(0, FAR, 1.35, 0.45) },   // near, far, 指数, 高处减雾
    uWind: { value: new THREE.Vector2(0.86, 0.5) },
    uSunE: { value: new THREE.Color(0x000000) },             // 透光用的太阳辐照（颜色 × 强度 × 系数）
  };

  // 雾：颜色随视线与太阳的夹角变化（朝太阳一侧更暖），与天空地平线用同一个函数
  const FOG_GLSL = `
    uniform vec3 uFogBase; uniform vec3 uFogSun; uniform vec3 uSunDir; uniform vec4 uFogParams;
    vec3 envFogColor(vec3 dir) {
      vec2 dh = normalize(dir.xz + vec2(1e-5));
      float s = max(dot(dh, normalize(uSunDir.xz + vec2(1e-5))), 0.0);
      return mix(uFogBase, uFogSun, pow(s, 4.0) * 0.8 + pow(s, 24.0) * 0.2);
    }
    float envFogAmount(float dist, float y) {
      float f = pow(clamp((dist - uFogParams.x) / (uFogParams.y - uFogParams.x), 0.0, 1.0), uFogParams.z);
      f *= 1.0 - uFogParams.w * smoothstep(35.0, 170.0, y) * (1.0 - smoothstep(uFogParams.y * 0.80, uFogParams.y, dist));
      return clamp(f, 0.0, 1.0);
    }`;
  const FOG_APPLY = `
    {
      vec3 envV = vWPos - cameraPosition;
      float envD = length(envV);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, envFogColor(envV / max(envD, 1e-4)), envFogAmount(envD, vWPos.y));
    }`;
  const fogUniforms = () => ({ uFogBase: U.uFogBase, uFogSun: U.uFogSun, uSunDir: U.uSunDir, uFogParams: U.uFogParams });

  // ───────────────────────── 天空穹顶 ─────────────────────────
  const skyU = {
    uZenith: { value: new THREE.Color() }, uMid: { value: new THREE.Color() },
    uSunCol: { value: new THREE.Color() }, uCloudLit: { value: new THREE.Color() }, uCloudDark: { value: new THREE.Color() },
    uCover: { value: 0.58 }, uCloudAmt: { value: 0.9 },
    uTime: U.uTime, uNoise: U.uNoise, ...fogUniforms(),
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyU,
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;
        vec4 p = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;          // 深度恒为最远，不受相机远裁剪面影响
      }`,
    fragmentShader: `
      uniform vec3 uZenith; uniform vec3 uMid; uniform vec3 uSunCol; uniform vec3 uCloudLit; uniform vec3 uCloudDark;
      uniform float uCover; uniform float uCloudAmt; uniform float uTime; uniform sampler2D uNoise;
      varying vec3 vDir;
      ${FOG_GLSL}
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 hor = envFogColor(d);
        vec3 col = mix(pow(hor, vec3(2.2)), uMid, smoothstep(0.0, 0.26, h));
        col = mix(col, uZenith, smoothstep(0.14, 0.92, h));
        float sd = max(dot(d, uSunDir), 0.0);
        col += uSunCol * (pow(sd, 5.0) * 0.14 + pow(sd, 36.0) * 0.28 + pow(sd, 420.0) * 0.6 + pow(sd, 3000.0) * 1.2);
        // 云：把视线投到一层平面上取噪声，朝太阳方向偏移采样得到受光/背光
        float hc = max(h, 0.0);
        vec2 cuv = d.xz / (hc + 0.11) * 0.17 + vec2(uTime * 0.0035, uTime * 0.0012);
        float n = texture2D(uNoise, cuv).r * 0.62 + texture2D(uNoise, cuv * 2.9 + 0.31).g * 0.28 + texture2D(uNoise, cuv * 8.0 + 0.7).a * 0.10;
        float c = smoothstep(uCover, uCover + 0.17, n);
        vec2 sdir = normalize(uSunDir.xz + vec2(1e-5)) * 0.03;
        float n2 = texture2D(uNoise, cuv + sdir).r * 0.62 + texture2D(uNoise, (cuv + sdir) * 2.9 + 0.31).g * 0.28 + 0.05;
        float lit = clamp(0.5 + (n - n2) * 6.0, 0.0, 1.0);
        vec3 cc = mix(uCloudDark, uCloudLit, lit) + uSunCol * pow(sd, 8.0) * 0.35;
        float cf = c * smoothstep(0.02, 0.20, h) * uCloudAmt;
        col = mix(col, cc, cf);
        float disc = smoothstep(0.99983, 0.99992, sd);
        col = mix(col, mix(uSunCol * 2.4, vec3(1.0), 0.55), disc * (1.0 - cf * 0.85));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), skyMat);
  sky.name = 'sky';
  sky.renderOrder = 1000;          // 不透明物体里最后画，只填没被挡住的像素
  sky.frustumCulled = false;
  group.add(sky);

  // ───────────────────────── 地形 + 草地 + 公路（同一张网格、同一套着色） ─────────────────────────
  const NX = 250, NZ = 52, CELL = P / NX;
  const zs = [];
  for (let k = NZ; k >= 1; k--) zs.push(-FAR * Math.pow(k / NZ, 1.5));
  for (let k = 1; k <= NZ; k++) zs.push(FAR * Math.pow(k / NZ, 1.5));
  const ROWS = zs.length;
  const tPos = new Float32Array(NX * ROWS * 3);
  const tNor = new Float32Array(NX * ROWS * 3);
  const tH = new Float32Array(NX * ROWS);
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < NX; i++) {
      const x = -FAR + i * CELL;
      tH[j * NX + i] = height(x, zs[j]);
      const o = (j * NX + i) * 3;
      tPos[o] = x; tPos[o + 1] = tH[j * NX + i]; tPos[o + 2] = zs[j];
    }
  }
  for (let j = 0; j < ROWS; j++) {
    const j0 = Math.max(j - 1, 0), j1 = Math.min(j + 1, ROWS - 1);
    const dz = zs[j1] - zs[j0];
    for (let i = 0; i < NX; i++) {
      const i0 = (i + NX - 1) % NX, i1 = (i + 1) % NX;
      const dhdx = (tH[j * NX + i1] - tH[j * NX + i0]) / (2 * CELL);
      const dhdz = (tH[j1 * NX + i] - tH[j0 * NX + i]) / dz;
      const l = 1 / Math.hypot(dhdx, 1, dhdz);
      const o = (j * NX + i) * 3;
      tNor[o] = -dhdx * l; tNor[o + 1] = l; tNor[o + 2] = -dhdz * l;
    }
  }
  const tIdx = new Uint32Array((NX - 1) * (ROWS - 1) * 6);
  let ti = 0;
  for (let j = 0; j < ROWS - 1; j++) {
    for (let i = 0; i < NX - 1; i++) {
      const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1;
      tIdx[ti++] = a; tIdx[ti++] = c; tIdx[ti++] = b;
      tIdx[ti++] = b; tIdx[ti++] = c; tIdx[ti++] = d;
    }
  }
  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
  terrainGeo.setAttribute('normal', new THREE.BufferAttribute(tNor, 3));
  terrainGeo.setIndex(new THREE.BufferAttribute(tIdx, 1));
  terrainGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2300);

  const groundU = {
    uGrassA: { value: new THREE.Color(0xb8994a) }, uGrassB: { value: new THREE.Color(0x6f7a35) },
    uGrassC: { value: new THREE.Color(0xd0b96a) }, uSoil: { value: new THREE.Color(0x7a6248) },
    uAsphalt: { value: new THREE.Color(0x4f4c49) }, uGravel: { value: new THREE.Color(0x8a7d6c) },
    uLine: { value: new THREE.Color(0xe9bd3c) }, uLineEdge: { value: new THREE.Color(0xe2dfd4) },
    uRockA: { value: new THREE.Color(0x6c635a) }, uRockB: { value: new THREE.Color(0x978a7c) },
    uSnow: { value: new THREE.Color(0xdde4f0) }, uSnowLine: { value: 62 }, uWater: { value: new THREE.Color(0x86a9c9) },
    uNoise: U.uNoise, uScroll: U.uScroll, uTime: U.uTime, ...fogUniforms(),
  };
  const groundMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  groundMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, groundU);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNrm = normalize(mat3(modelMatrix) * objectNormal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uNoise; uniform float uScroll; uniform float uTime;
        uniform vec3 uGrassA; uniform vec3 uGrassB; uniform vec3 uGrassC; uniform vec3 uSoil;
        uniform vec3 uAsphalt; uniform vec3 uGravel; uniform vec3 uLine; uniform vec3 uLineEdge;
        uniform vec3 uRockA; uniform vec3 uRockB; uniform vec3 uSnow; uniform float uSnowLine; uniform vec3 uWater;
        varying vec3 vWPos; varying vec3 vWNrm;
        ${FOG_GLSL}
        // 盒式滤波覆盖率：条带 [-e, e] 在宽度 w 的像素足迹里的占比，远处不会闪烁
        float boxCov(float x, float e, float w) { float hw = 0.5 * w; return clamp((min(e, x + hw) - max(-e, x - hw)) / max(w, 1e-5), 0.0, 1.0); }
        // 噪声采样：显式指定 mip 层级，取屏幕导数的最大奇异值（像素足迹的长轴）。
        // 默认的各向异性采样在掠射角下沿纵深只取有限几个点，细节会被拉成横向条纹。
        float nLod(vec2 uv) {
          vec2 dx = dFdx(uv), dy = dFdy(uv);
          float a = dot(dx, dx) + dot(dy, dy);
          float det = dx.x * dy.y - dx.y * dy.x;
          float s2 = 0.5 * (a + sqrt(max(a * a - 4.0 * det * det, 0.0)));
          return 0.5 * log2(max(s2, 1e-12)) + 8.0;
        }
        vec4 nTex(vec2 uv) { return textureLod(uNoise, uv, max(nLod(uv), 0.0)); }`)
      .replace('#include <color_fragment>', `
        vec2 gp = vec2(vWPos.x + uScroll, vWPos.z);
        float hgt = vWPos.y;
        vec3 gV = normalize(vWPos - cameraPosition);
        float n1 = nTex(gp / 240.0).r;
        float n2 = nTex(gp / 60.0 + vec2(0.37, 0.11)).g;
        float n3 = nTex(gp / 12.0).a;
        float n4 = nTex(gp / 2.5).b;
        float n5 = nTex(gp / 0.6).b;
        float slope = 1.0 - clamp(vWNrm.y, 0.0, 1.0);
        // 草地：大块深浅、中等斑块、小碎斑
        vec3 meadow = mix(uGrassB, uGrassA, smoothstep(0.30, 0.70, n1 + (n2 - 0.5) * 0.22) * 0.9);
        meadow = mix(meadow, uGrassC, smoothstep(0.50, 0.74, n2) * 0.5);
        meadow = mix(meadow, uSoil, smoothstep(0.58, 0.76, n1 * 0.5 + n2 * 0.5) * 0.5);
        // 掠射角下大块斑驳会被透视压成横向色带：越贴近地平线，平地越向平均色收敛
        float graze = 1.0 - smoothstep(0.015, 0.16, -gV.y) * (1.0 - smoothstep(0.0, 0.04, slope));
        meadow = mix(meadow, mix(uGrassB, uGrassA, 0.45), graze * 0.72);
        float n6 = nTex(gp / 0.25).a;                 // 近看才有的细颗粒
        meadow *= (0.78 + 0.44 * n3) * (0.88 + 0.24 * n4) * (0.86 + 0.28 * nTex(gp / 24.0).r) * (0.82 + 0.36 * n5) * (0.86 + 0.28 * n6);
        // 丘陵与山：越高越偏土黄，陡坡露岩，雪线以上积雪
        float m1 = nTex(gp / 375.0 + vec2(hgt / 190.0, hgt / 260.0)).g;
        float m2 = nTex(gp / 150.0).r;
        vec3 rock = mix(uRockA, uRockB, smoothstep(0.3, 0.7, m1)) * (0.82 + 0.36 * m2);
        float upland = smoothstep(6.0, 50.0, hgt + (n2 - 0.5) * 24.0);
        vec3 hill = mix(meadow, mix(uGrassB, uSoil, 0.3 + 0.4 * n1) * (0.8 + 0.3 * n3), upland * 0.75);
        float rocky = smoothstep(0.09, 0.28, slope + (m2 - 0.5) * 0.10) * smoothstep(14.0, 60.0, hgt);
        vec3 col = mix(hill, rock, rocky);
        float snowLine = uSnowLine + (n2 - 0.5) * 30.0 + (m1 - 0.5) * 26.0 + slope * 90.0;
        float snow = smoothstep(snowLine - 4.0, snowLine + 8.0, hgt);
        col = mix(col, uSnow * (0.86 + 0.22 * n3) * (0.92 + 0.16 * m2), snow);
        // 公路：沥青 + 碎石路肩 + 轮迹 + 中心虚线与边线
        float az = abs(vWPos.z);
        float wz = fwidth(vWPos.z) + 0.002;
        float wx = fwidth(vWPos.x) + 0.002;
        float nearK = clamp(1.0 - wz * 2.5, 0.0, 1.0);
        float gAsphalt = boxCov(az + ((n3 - 0.5) * 0.16 + (n4 - 0.5) * 0.08) * nearK, 1.78, max(wz, 0.10));
        float gGravel = boxCov(az + ((n3 - 0.5) * 0.55 + (n4 - 0.5) * 0.30) * nearK, 2.42, max(wz, 0.75)) * (1.0 - gAsphalt);
        vec3 road = uAsphalt * (0.84 + 0.32 * n5) * (0.90 + 0.20 * nTex(gp / 24.0).g);
        float track = exp(-pow((az - 0.82) / 0.27, 2.0));
        road = mix(road, road * 1.20 + 0.010, track * 0.6);
        float wear = 0.45 + 0.55 * smoothstep(0.34, 0.60, nTex(gp / vec2(3.0, 1.5)).a + (n5 - 0.5) * 0.3);
        float dashU = (fract(gp.x / 6.0) - 0.5) * 6.0;
        road = mix(road, uLine, boxCov(az, 0.065, wz) * boxCov(dashU, 1.3, wx) * wear);
        road = mix(road, uLineEdge, boxCov(abs(az - 1.50), 0.05, wz) * mix(0.82, 1.0, wear));
        vec3 gravel = mix(uGravel * (0.78 + 0.44 * n5), meadow, smoothstep(0.42, 0.70, n3) * 0.65);
        col = mix(col, gravel, gGravel);
        col = mix(col, road, gAsphalt);
        // 溪流：水面映出天色并带细碎波光，两岸水草更绿，岸边是一圈渐隐的湿土
        float zc = -47.0 + 9.0 * sin(gp.x * 0.0083776) + 5.0 * sin(gp.x * 0.020944 + 1.3);
        float sdist = abs(gp.y - zc);
        float sHalf = 2.3 + (n3 - 0.5) * 1.4;
        float sFlat = step(hgt, 0.8);
        float gWater = boxCov(sdist, sHalf, max(fwidth(gp.y), 0.8)) * sFlat;
        float gLush = (1.0 - smoothstep(sHalf, sHalf + 9.0, sdist)) * sFlat;
        col = mix(col, col * vec3(0.66, 1.0, 0.60), gLush * 0.7);
        float gBank = (1.0 - smoothstep(sHalf + 0.2, sHalf + 2.4, sdist + (n4 - 0.5) * 1.6)) * sFlat;
        col = mix(col, uSoil * 0.55, gBank * 0.55 * (1.0 - gWater));
        vec3 wV = gV;
        float wFres = pow(1.0 - clamp(-wV.y, 0.0, 1.0), 3.0);
        float wRip = nTex(gp / vec2(7.0, 2.2) + vec2(uTime * 0.03, uTime * 0.011)).a;
        float wDeep = 1.0 - smoothstep(0.0, sHalf, sdist);
        vec3 wCol = mix(uWater * mix(1.08, 0.78, wDeep) * (0.90 + 0.20 * n4), pow(envFogColor(wV), vec3(2.2)), 0.08 + 0.22 * wFres) * (0.90 + 0.20 * wRip);
        col = mix(col, wCol, gWater);
        diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.97, 0.76, gAsphalt), 0.10, gWater);')
      .replace('#include <fog_fragment>', FOG_APPLY);
  };
  groundMat.customProgramCacheKey = () => 'env-ground';
  const terrainA = new THREE.Mesh(terrainGeo, groundMat);
  const terrainB = new THREE.Mesh(terrainGeo, groundMat);
  for (const t of [terrainA, terrainB]) { t.frustumCulled = false; t.receiveShadow = true; t.castShadow = false; group.add(t); }
  terrainA.name = 'terrainA'; terrainB.name = 'terrainB';

  // ───────────────────────── 材质补丁：实例循环 + 风 + 自定义雾 ─────────────────────────
  // 顶点着色器里按 uScroll 把实例的 x 折回 [-L/2, L/2)，两端用缩放淡入淡出，CPU 每帧零开销
  const patch = (mat, key, o) => {
    const inst = !!o.instanced;
    const L = o.L || 0;
    const half = (L / 2).toFixed(1), fade = (L / 2 - (o.fade || 0)).toFixed(1), Ls = L.toFixed(1);
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uScroll = U.uScroll;
      shader.uniforms.uTime = U.uTime;
      shader.uniforms.uWind = U.uWind;
      shader.uniforms.uSunE = U.uSunE;
      Object.assign(shader.uniforms, fogUniforms());
      if (o.uniforms) Object.assign(shader.uniforms, o.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uScroll; uniform float uTime; uniform vec2 uWind;
          varying vec3 vWPos;
          ${o.vpars || ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          ${o.vpre || ''}
          ${inst ? `
          vec4 envWorld = instanceMatrix * vec4(transformed, 1.0);
          float envWx = mod(instanceMatrix[3].x - uScroll + ${half}, ${Ls}) - ${half};
          envWorld.x += envWx - instanceMatrix[3].x;
          envWorld.xyz = (modelMatrix * envWorld).xyz;
          transformed *= 1.0 - smoothstep(${fade}, ${half}, abs(envWx));` : `
          vec4 envWorld = modelMatrix * vec4(transformed, 1.0);`}
          ${o.vmain || ''}
          vWPos = envWorld.xyz;`)
        .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * envWorld;\ngl_Position = projectionMatrix * mvPosition;')
        .replace('#include <worldpos_vertex>', `#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
          vec4 worldPosition = envWorld;
        #endif`);
      let fs = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\n${FOG_GLSL}\n${o.fpars || ''}`)
        .replace('#include <fog_fragment>', FOG_APPLY);
      if (o.fcolor) fs = fs.replace('#include <color_fragment>', o.fcolor);
      if (o.femissive) fs = fs.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + o.femissive);
      if (o.fnormal) fs = fs.replace('#include <normal_fragment_begin>', o.fnormal);
      shader.fragmentShader = fs;
    };
    mat.customProgramCacheKey = () => key;
    return mat;
  };
  const makeInstanced = (geo, mat, list) => {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler();
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      p.set(it.x, it.y || 0, it.z);
      e.set(it.rx || 0, it.ry || 0, it.rz || 0);
      q.setFromEuler(e);
      s.set(it.sx || 1, it.sy || 1, it.sz || it.sx || 1);
      mesh.setMatrixAt(i, m.compose(p, q, s));
      if (it.color) mesh.setColorAt(i, it.color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    return mesh;
  };
  const tint = (geo, hex) => {
    const c = new THREE.Color(hex);
    const n = geo.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (geo.attributes.uv) geo.deleteAttribute('uv');
    return geo;
  };

  // 假阴影登记：每根投影体是一条折线 pts = [[x, z, 高度], ...]，影子就是折线沿背光方向投到地面的像
  const casters = [];
  const addCaster = (pts, w, str) => {
    if (pts.some((p) => height(p[0], p[1]) > 0.2)) return;
    casters.push({ pts, w, str });
  };
  const addPoleCaster = (x, z, h, w, str) => addCaster([[x, z, 0], [x, z, h]], w, str);
  // 溪流中线（X 方向以 750 与 300 米为周期）：草、石头、灌木都避开它
  const streamZ = (x) => -47 + 9 * Math.sin(x * 0.0083776) + 5 * Math.sin(x * 0.020944 + 1.3);
  const inStream = (x, z, margin) => Math.abs(z - streamZ(x)) < 3.8 + margin;

  // ───────────────────────── 石头 ─────────────────────────
  {
    let g = new THREE.IcosahedronGeometry(1, 1);
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    g = THREE.BufferGeometryUtils.mergeVertices(g, 1e-4);
    const p = g.attributes.position;
    const n1 = perlin(16, 5), n2 = perlin(16, 9);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const r = 1 + (n1(x * 1.6 + z * 0.7, y * 1.6 - z * 0.5) - 0.5) * 0.75 + (n2(x * 3.1 - y, z * 3.1 + y) - 0.5) * 0.35;
      p.setXYZ(i, x * r, Math.max(y * r * 0.72, -0.28), z * r);
    }
    g = THREE.BufferGeometryUtils.toCreasedNormals(g, 0.5);
    const r = rngOf(4101);
    const list = [];
    const put = (x, z, s) => {
      if (inStream(x, z, 0.5)) return;
      const c = new THREE.Color().setHSL(0.07 + r() * 0.05, 0.05 + r() * 0.09, 0.22 + r() * 0.18);
      const it = { x, z, y: 0.16 * s, sx: s * (0.8 + r() * 0.5), sy: s * (0.7 + r() * 0.5), sz: s * (0.8 + r() * 0.5), ry: r() * 6.28, rx: (r() - 0.5) * 0.3, color: c };
      list.push(it);
      addPoleCaster(x, z, 0.75 * s * it.sy, 2.2 * s * it.sx, 1.0);
    };
    put(5.6, -3.2, 0.42); put(-3.4, 3.5, 0.58); put(8.6, 3.1, 0.28); put(-9.5, -4.4, 0.75); put(12.5, 4.6, 0.5);
    put(-14.5, 3.9, 0.34); put(19, -3.4, 0.4); put(27, 5.2, 0.9);
    for (let i = 0; i < 120; i++) {
      const big = r() < 0.12;
      const z = (2.9 + Math.pow(r(), 1.7) * 70) * (r() < 0.5 ? -1 : 1);
      put((r() - 0.5) * LPROP, z, big ? 0.7 + r() * 0.8 : 0.12 + r() * 0.34);
    }
    const mat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 }), 'env-rock', { instanced: true, L: LPROP, fade: 30 });
    const mesh = makeInstanced(g, mat, list);
    mesh.name = 'stones';
    group.add(mesh);
  }

  // ───────────────────────── 灌木 ─────────────────────────
  {
    const r = rngOf(5202);
    const blobs = [];
    const n1 = perlin(16, 21);
    for (let k = 0; k < 4; k++) {
      let g = new THREE.IcosahedronGeometry(1, 1);
      g.deleteAttribute('uv'); g.deleteAttribute('normal');
      g = THREE.BufferGeometryUtils.mergeVertices(g, 1e-4);
      const p = g.attributes.position;
      const a = (k / 4) * 6.28 + r(), rad = k === 0 ? 0 : 0.55 + r() * 0.25, sc = k === 0 ? 0.85 : 0.5 + r() * 0.25;
      const cx = Math.cos(a) * rad, cz = Math.sin(a) * rad;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const rr = 1 + (n1(x * 2.2 + k * 3.1, z * 2.2 + y * 1.7) - 0.5) * 0.7;
        p.setXYZ(i, cx + x * rr * sc, Math.max(0.05 + (y * 0.75 + 0.45) * rr * sc, 0.0), cz + z * rr * sc);
      }
      g.computeVertexNormals();
      g = THREE.BufferGeometryUtils.toCreasedNormals(g, 0.75);
      const pa = g.attributes.position;
      const cnt = pa.count, arr = new Float32Array(cnt * 3);
      for (let i = 0; i < cnt; i++) {
        const v = clamp(pa.getY(i) / 1.1, 0, 1);
        const s = 0.45 + 0.55 * v;
        arr[i * 3] = s; arr[i * 3 + 1] = s; arr[i * 3 + 2] = s;
      }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      blobs.push(g);
    }
    const g = THREE.BufferGeometryUtils.mergeGeometries(blobs);
    const hues = [[0.20, 0.42, 0.22], [0.16, 0.45, 0.20], [0.13, 0.50, 0.26], [0.07, 0.50, 0.25]];
    const list = [];
    const put = (x, z, s) => {
      if (inStream(x, z, 1.5)) return;
      const h = hues[Math.floor(r() * hues.length)];
      const c = new THREE.Color().setHSL(h[0] + (r() - 0.5) * 0.03, h[1], h[2] * (0.8 + r() * 0.4));
      const it = { x, z, y: 0, sx: s * (0.9 + r() * 0.4), sy: s * (0.6 + r() * 0.3), sz: s * (0.9 + r() * 0.4), ry: r() * 6.28, color: c };
      list.push(it);
      addPoleCaster(x, z, 0.9 * s * it.sy, 2.3 * s * it.sx, 1.1);
    };
    put(-11.5, -5.6, 0.8); put(7.2, -6.8, 0.6); put(15.5, 6.2, 0.9); put(22, -5.2, 0.7); put(-21, 6.8, 1.0); put(31, -8, 1.1);
    for (let i = 0; i < 62; i++) {
      const z = (3.6 + Math.pow(r(), 1.5) * 75) * (r() < 0.5 ? -1 : 1);
      put((r() - 0.5) * LPROP, z, 0.35 + r() * 0.75);
    }
    // 远处稀疏散落的灌丛，给平原加一点尺度感
    for (let i = 0; i < 170; i++) {
      const z = (85 + Math.pow(r(), 1.3) * 380) * (r() < 0.5 ? -1 : 1);
      put((r() - 0.5) * LPROP, z, 1.2 + r() * 1.8);
    }
    const mat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, vertexColors: true }), 'env-bush', { instanced: true, L: LPROP, fade: 30 });
    const mesh = makeInstanced(g, mat, list);
    mesh.name = 'bushes';
    group.add(mesh);
  }

  // ───────────────────────── 路边示廓桩（每 50 米一根） ─────────────────────────
  {
    const post = tint(new THREE.BoxGeometry(0.11, 0.86, 0.06).translate(0, 0.43, 0), 0xe6e3da);
    const refl = tint(new THREE.BoxGeometry(0.07, 0.15, 0.075).translate(0, 0.66, 0), 0xd2432c);
    const g = THREE.BufferGeometryUtils.mergeGeometries([post, refl]);
    const list = [];
    for (let k = 0; k < 12; k++) {
      const x = -275 + k * 50;
      for (const z of [-2.62, 2.62]) { list.push({ x, z, y: 0 }); addPoleCaster(x, z, 0.86, 0.22, 0.9); }
    }
    const mat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0, vertexColors: true }), 'env-post', { instanced: true, L: LPROP, fade: 30 });
    const mesh = makeInstanced(g, mat, list);
    mesh.name = 'posts';
    group.add(mesh);
  }

  // ───────────────────────── 经幡柱与经幡 ─────────────────────────
  // 景物按 LPROP 周期循环：放两份（相隔一个周期），任意滚动位置下原点两侧 [-300, 300] 米内都有景物
  const propsGroup = new THREE.Group();
  propsGroup.name = 'props';
  const propsGroupB = new THREE.Group();
  propsGroupB.name = 'propsB';
  group.add(propsGroup, propsGroupB);
  const twin = (m) => {
    const c = new THREE.Mesh(m.geometry, m.material);
    c.name = m.name + 'B';
    c.frustumCulled = false; c.castShadow = false; c.receiveShadow = true; c.renderOrder = m.renderOrder;
    propsGroupB.add(c);
  };
  {
    const r = rngOf(6303);
    const staticGeos = [];
    const fPos = [], fNor = [], fCol = [], fFlap = [], fPhase = [], fIdx = [];
    const sPos = [], sNor = [], sCol = [], sIdx = [];
    const flagCols = [0x2b5fd0, 0xf3f0e6, 0xcf2d22, 0x2f9445, 0xedc21f].map((h) => new THREE.Color(h));
    const UP = new THREE.Vector3(0, 1, 0);
    const WIND = new THREE.Vector3(0.86, 0, 0.5);
    const addFlag = (p0, p1, hang, len, col, phase) => {
      const b = fPos.length / 3;
      const n = new THREE.Vector3().crossVectors(p1.clone().sub(p0), hang).normalize();
      const q = [p0, p1, p1.clone().addScaledVector(hang, len), p0.clone().addScaledVector(hang, len)];
      for (let k = 0; k < 4; k++) {
        fPos.push(q[k].x, q[k].y, q[k].z); fNor.push(n.x, n.y, n.z); fCol.push(col.r, col.g, col.b);
        fFlap.push(k < 2 ? 0 : 1); fPhase.push(phase);
      }
      fIdx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    };
    const addString = (top, end, sag, nFlags, fh, seed) => {
      const dir = end.clone().sub(top);
      const len = dir.length();
      dir.normalize();
      const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
      const hang = new THREE.Vector3().crossVectors(side, dir).normalize();
      if (hang.y > 0) hang.negate();
      hang.addScaledVector(WIND, 0.3).normalize();
      const at = (s) => top.clone().addScaledVector(dir, s * len).addScaledVector(UP, -sag * 4 * s * (1 - s));
      const rr = rngOf(seed);
      const step = 0.93 / nFlags;
      for (let i = 0; i < nFlags; i++) {
        const s0 = 0.05 + i * step;
        addFlag(at(s0), at(s0 + step * 0.8), hang, fh * (0.85 + rr() * 0.3), flagCols[i % 5], rr() * 6.28);
      }
      const seg = 8, w = 0.012;
      for (let i = 0; i <= seg; i++) {
        const p = at(i / seg);
        sPos.push(p.x + side.x * w, p.y, p.z + side.z * w, p.x - side.x * w, p.y, p.z - side.z * w);
        sNor.push(0, 1, 0, 0, 1, 0); sCol.push(0.62, 0.59, 0.54, 0.62, 0.59, 0.54);
        if (i < seg) { const b = i * 2; sIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
      }
    };
    const addPole = (x, z, H, strings) => {
      staticGeos.push(tint(new THREE.CylinderGeometry(0.035, 0.07, H, 6, 1, true).translate(x, H / 2, z), 0x4b3626));
      staticGeos.push(tint(new THREE.CylinderGeometry(0.015, 0.12, 0.34, 7, 1, false).translate(x, H + 0.12, z), 0xf0ece2));
      addPoleCaster(x, z, H, 0.5, 1.3);
      for (let k = 0; k < 5; k++) {            // 柱顶的一小簇经幡
        const a = (k / 5) * 6.28 + r();
        const dx = Math.cos(a), dz = Math.sin(a);
        const p0 = new THREE.Vector3(x + dx * 0.05 - dz * 0.1, H - 0.06, z + dz * 0.05 + dx * 0.1);
        const p1 = new THREE.Vector3(x + dx * 0.05 + dz * 0.1, H - 0.06, z + dz * 0.05 - dx * 0.1);
        addFlag(p0, p1, new THREE.Vector3(dx * 0.55, -0.8, dz * 0.55).normalize(), 0.4 + r() * 0.12, flagCols[k], r() * 6.28);
      }
      for (const s of strings) {
        const top = new THREE.Vector3(x, H - 0.3, z);
        const end = new THREE.Vector3(x + s.dx, 0.06, z + s.dz);
        addString(top, end, 0.32, 15, 0.30, Math.floor(r() * 1e6));
        addCaster([[end.x, end.z, 0.06], [x, z, H - 0.3]], 0.6, 1.0);
      }
    };
    // 近处手工摆放：给标准机位留背景
    addPole(-7, -7.6, 5.2, [{ dx: -3.5, dz: 0.9 }, { dx: 3.4, dz: -0.7 }]);
    addPole(13.5, -9.6, 5.0, [{ dx: -3.4, dz: -0.8 }, { dx: 3.6, dz: 0.9 }]);
    addPole(35, 7.6, 5.3, [{ dx: -3.6, dz: 0.7 }, { dx: 3.4, dz: -0.9 }]);
    addPole(-58, 8.5, 5.1, [{ dx: -3.5, dz: -0.8 }, { dx: 3.5, dz: 0.8 }]);
    addPole(-96, -7.0, 5.3, [{ dx: -3.4, dz: 0.9 }, { dx: 3.6, dz: -0.7 }]);
    addPole(74, 9.5, 5.0, [{ dx: -3.5, dz: 0.8 }, { dx: 3.5, dz: -0.8 }]);
    addPole(128, -8.0, 5.2, [{ dx: -3.6, dz: -0.7 }, { dx: 3.4, dz: 0.9 }]);
    addPole(-150, 7.5, 5.1, [{ dx: -3.5, dz: 0.8 }, { dx: 3.5, dz: -0.8 }]);
    addPole(205, -10.5, 5.3, [{ dx: -3.4, dz: 0.9 }, { dx: 3.6, dz: -0.7 }]);
    addPole(-218, -9.0, 5.0, [{ dx: -3.5, dz: -0.8 }, { dx: 3.5, dz: 0.8 }]);
    addPole(262, 8.0, 5.2, [{ dx: -3.6, dz: 0.7 }, { dx: 3.4, dz: -0.9 }]);
    // 两根柱子之间拉一道长经幡
    const lp = [[-27, -14.5, 5.4], [9.5, -16, 5.2]];
    for (const p of lp) addPole(p[0], p[1], p[2], []);
    addString(new THREE.Vector3(lp[0][0], lp[0][2] - 0.3, lp[0][1]), new THREE.Vector3(lp[1][0], lp[1][2] - 0.3, lp[1][1]), 1.5, 82, 0.34, 77);
    {
      const pts = [];
      for (let k = 0; k <= 8; k++) {
        const t = k / 8;
        pts.push([lerp(lp[0][0], lp[1][0], t), lerp(lp[0][1], lp[1][1], t), lerp(lp[0][2], lp[1][2], t) - 0.3 - 1.5 * 4 * t * (1 - t)]);
      }
      addCaster(pts, 0.9, 1.1);
    }

    const strip = new THREE.BufferGeometry();
    strip.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sPos), 3));
    strip.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(sNor), 3));
    strip.setAttribute('color', new THREE.BufferAttribute(new Float32Array(sCol), 3));
    strip.setIndex(sIdx);
    staticGeos.push(strip);
    const poleGeo = THREE.BufferGeometryUtils.mergeGeometries(staticGeos);
    const poleMat = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'env-pole', {});
    const poles = new THREE.Mesh(poleGeo, poleMat);
    poles.name = 'poles';
    const flagGeo = new THREE.BufferGeometry();
    flagGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(fPos), 3));
    flagGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(fNor), 3));
    flagGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(fCol), 3));
    flagGeo.setAttribute('aFlap', new THREE.BufferAttribute(new Float32Array(fFlap), 1));
    flagGeo.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(fPhase), 1));
    flagGeo.setIndex(fIdx);
    const flagMat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'env-flag', {
      vpars: 'attribute float aFlap; attribute float aPhase;',
      vpre: `transformed += objectNormal * (sin(uTime * 6.3 + aPhase) * 0.055 + sin(uTime * 11.1 + aPhase * 1.7 + position.y * 8.0) * 0.028) * aFlap;`,
      fpars: 'uniform vec3 uSunE;',
      // 布面透光：背向太阳的一面被照亮
      femissive: 'totalEmissiveRadiance += diffuseColor.rgb * uSunE * max(dot(-normal, normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz)), 0.0);',
    });
    const flags = new THREE.Mesh(flagGeo, flagMat);
    flags.name = 'flags';
    for (const m of [poles, flags]) { m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; propsGroup.add(m); twin(m); }
  }

  // ───────────────────────── 远处吃草的牦牛群（低面数，随世界循环；只放在平地，影子走假阴影贴片） ─────────────────────────
  {
    const r = rngOf(9137);
    const parts = [];
    const add = (g, hex) => parts.push(tint(g, hex));
    add(new THREE.SphereGeometry(1, 12, 8).scale(0.98, 0.50, 0.40).translate(0, 1.08, 0), 0x33261d);                    // 躯干
    add(new THREE.SphereGeometry(1, 10, 6).scale(0.50, 0.40, 0.34).translate(0.48, 1.42, 0), 0x2c2019);                // 肩峰
    add(new THREE.SphereGeometry(1, 12, 6).scale(0.92, 0.42, 0.44).translate(-0.05, 0.72, 0), 0x2a1f18);               // 垂下的毛裙
    add(new THREE.SphereGeometry(1, 10, 6).scale(0.30, 0.22, 0.19).rotateZ(-0.9).translate(1.12, 0.62, 0), 0x3a2b21);  // 低头吃草的头
    add(new THREE.SphereGeometry(1, 8, 5).scale(0.15, 0.12, 0.15).translate(1.32, 0.40, 0), 0x9a8276);                 // 宽口鼻
    for (const sg of [-1, 1]) add(new THREE.ConeGeometry(0.04, 0.46, 6).rotateZ(-0.5).rotateX(sg * 0.9).translate(1.0, 0.80, sg * 0.16), 0xcdbf9f);   // 牛角
    for (const [lx, lz] of [[0.55, 0.2], [0.55, -0.2], [-0.6, 0.2], [-0.6, -0.2]]) add(new THREE.CylinderGeometry(0.085, 0.07, 0.62, 6).translate(lx, 0.31, lz), 0x241a14);   // 四条短腿
    add(new THREE.ConeGeometry(0.11, 0.85, 6).rotateZ(Math.PI - 0.25).translate(-1.0, 0.95, 0), 0x241a14);             // 尾巴
    const g = THREE.BufferGeometryUtils.mergeGeometries(parts);
    const list = [];
    const place = (cx, cz, n) => {
      for (let i = 0, tries = 0; i < n && tries < 80; tries++) {
        const a = r() * 6.28, d = 2.5 + r() * 8;
        const x = mod(cx + Math.cos(a) * d + LPROP / 2, LPROP) - LPROP / 2, z = cz + Math.sin(a) * d;
        if (Math.abs(z) < 26 || Math.abs(z) > 75 || inStream(x, z, 4) || height(x, z) > 0.12) continue;
        const sc = 0.92 + r() * 0.3, ry = r() * 6.28, v = 0.8 + r() * 0.35;
        list.push({ x, z, y: height(x, z) - 0.06, sx: sc, sy: sc, sz: sc, ry, color: new THREE.Color(v, v * (0.95 + r() * 0.1), v * (0.9 + r() * 0.1)) });
        const c = Math.cos(ry), s = Math.sin(ry), hx = 0.85 * sc;
        addCaster([[x - c * hx, z + s * hx, 0.95 * sc], [x + c * hx, z - s * hx, 0.95 * sc]], 0.8 * sc, 0.9);
        i++;
      }
    };
    for (let k = 0; k < 7; k++) place((r() - 0.5) * LPROP, (28 + r() * 40) * (r() < 0.6 ? -1 : 1), 3 + Math.floor(r() * 3));
    const mat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, vertexColors: true }), 'env-herd', { instanced: true, L: LPROP, fade: 30 });
    const mesh = makeInstanced(g, mat, list);
    mesh.name = 'herd';
    group.add(mesh);
  }

  // ───────────────────────── 假阴影贴片（阴影贴图只覆盖主体附近，远处景物的长影用贴片画） ─────────────────────────
  const decalU = {
    uCol: { value: new THREE.Vector3(0.035, 0.04, 0.075) }, uAlpha: { value: 0.42 },
    uZone: { value: new THREE.Vector4(1, 0, 2.2, -10) }, uZoneMax: { value: 1.2 }, ...fogUniforms(),
  };
  const NQ = casters.reduce((n, c) => n + c.pts.length - 1, 0);
  const DECAL_MAX = NQ * 2;
  const decalPos = new Float32Array(DECAL_MAX * 12);
  const decalUv = new Float32Array(DECAL_MAX * 8);
  const decalStr = new Float32Array(DECAL_MAX * 4);
  const decalIdx = new Uint16Array(DECAL_MAX * 6);
  for (let i = 0; i < DECAL_MAX; i++) {
    const b = i * 4;
    decalIdx.set([b, b + 1, b + 2, b + 1, b + 3, b + 2], i * 6);
  }
  {
    let q = 0;
    for (const c of casters) {
      const acc = [0];
      for (let i = 1; i < c.pts.length; i++) acc.push(acc[i - 1] + Math.hypot(c.pts[i][0] - c.pts[i - 1][0], c.pts[i][1] - c.pts[i - 1][1], c.pts[i][2] - c.pts[i - 1][2]));
      const total = acc[acc.length - 1] || 1;
      for (let i = 1; i < c.pts.length; i++, q++) {
        const uv = [0, acc[i - 1] / total, 1, acc[i - 1] / total, 0, acc[i] / total, 1, acc[i] / total];
        decalUv.set(uv, q * 8);
        decalUv.set(uv, (NQ + q) * 8);
        for (const base of [q * 4, (NQ + q) * 4]) decalStr[base] = decalStr[base + 1] = decalStr[base + 2] = decalStr[base + 3] = c.str;
      }
    }
  }
  const decalGeo = new THREE.BufferGeometry();
  decalGeo.setAttribute('position', new THREE.BufferAttribute(decalPos, 3));
  decalGeo.setAttribute('aUv', new THREE.BufferAttribute(decalUv, 2));
  decalGeo.setAttribute('aStr', new THREE.BufferAttribute(decalStr, 1));
  decalGeo.setIndex(new THREE.BufferAttribute(decalIdx, 1));
  const decalMat = new THREE.ShaderMaterial({
    uniforms: decalU, transparent: true, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: `
      attribute vec2 aUv; attribute float aStr;
      varying vec2 vUv; varying float vStr; varying vec3 vWPos;
      void main() {
        vUv = aUv; vStr = aStr;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform vec3 uCol; uniform float uAlpha; uniform vec4 uZone; uniform float uZoneMax;
      varying vec2 vUv; varying float vStr; varying vec3 vWPos;
      ${FOG_GLSL}
      void main() {
        float lat = abs(vUv.x - 0.5) * 2.0;
        float soft = mix(0.62, 1.0, vUv.y);
        float e = 1.0 - smoothstep(1.0 - soft, 1.0, lat);
        float along = 1.0 - smoothstep(0.55, 1.0, vUv.y) * 0.88;
        float s = dot(vWPos.xz, uZone.xy);
        float perp = dot(vWPos.xz, vec2(-uZone.y, uZone.x));
        float real = (1.0 - smoothstep(uZone.z, uZone.z + 0.8, abs(perp))) * smoothstep(uZone.w - 0.8, uZone.w, s) * (1.0 - smoothstep(uZoneMax, uZoneMax + 0.8, s));
        vec3 v = vWPos - cameraPosition;
        float alpha = uAlpha * vStr * e * along * (1.0 - real) * (1.0 - envFogAmount(length(v), 0.0));
        gl_FragColor = vec4(uCol, alpha);
      }`,
  });
  const decals = new THREE.Mesh(decalGeo, decalMat);
  decals.name = 'fakeShadows';
  decals.frustumCulled = false;
  decals.renderOrder = 2;
  propsGroup.add(decals);
  twin(decals);
  const buildDecals = (dir) => {
    const hl = Math.hypot(dir.x, dir.z) || 1;
    const sx = -dir.x / hl, sz = -dir.z / hl;                       // 影子方向：背离太阳
    const cot = Math.min(1 / Math.max(dir.y / hl, 0.09), 9.5);
    let q = 0;
    for (const c of casters) {
      const hw = c.w * 0.5;
      for (let i = 0; i < c.pts.length - 1; i++, q++) {
        const a = c.pts[i], b = c.pts[i + 1];
        const ax = a[0] + sx * a[2] * cot, az = a[1] + sz * a[2] * cot;
        const bx = b[0] + sx * b[2] * cot, bz = b[1] + sz * b[2] * cot;
        const dl = Math.hypot(bx - ax, bz - az) || 1;
        const px = (-(bz - az) / dl) * hw, pz = ((bx - ax) / dl) * hw;
        for (let copy = 0; copy < 2; copy++) {
          let ox = 0, slot = q;
          if (copy === 1) {
            if (Math.min(ax, bx) < -LPROP / 2) ox = LPROP;
            else if (Math.max(ax, bx) > LPROP / 2) ox = -LPROP;
            else break;
            slot = NQ + q;
          }
          const k = slot * 12;
          decalPos[k] = ax + ox + px; decalPos[k + 1] = 0.02; decalPos[k + 2] = az + pz;
          decalPos[k + 3] = ax + ox - px; decalPos[k + 4] = 0.02; decalPos[k + 5] = az - pz;
          decalPos[k + 6] = bx + ox + px; decalPos[k + 7] = 0.02; decalPos[k + 8] = bz + pz;
          decalPos[k + 9] = bx + ox - px; decalPos[k + 10] = 0.02; decalPos[k + 11] = bz - pz;
        }
      }
    }
    decalGeo.attributes.position.needsUpdate = true;
    decalU.uZone.value.set(dir.x / hl, dir.z / hl, 2.2, -3.4 * cot - 0.6);
  };

  // ───────────────────────── 野花 ─────────────────────────
  {
    // 单位空间：细茎从地面长到 8 个单位高，顶端是六瓣浅锥花盘，花盘中央立一个小花苞（任何角度都像一朵花）
    const pos = [], idx = [];
    pos.push(-0.14, 0, 0, 0.14, 0, 0, 0, 8, 0);
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; pos.push(Math.cos(a), 7.85, Math.sin(a)); }
    pos.push(0, 8.1, 0);
    idx.push(0, 1, 2);
    for (let k = 0; k < 6; k++) idx.push(3 + k, 3 + ((k + 1) % 6), 9);
    pos.push(0, 8.52, 0, 0, 7.68, 0);
    for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + Math.PI / 4; pos.push(Math.cos(a) * 0.5, 8.1, Math.sin(a) * 0.5); }
    for (let k = 0; k < 4; k++) idx.push(10, 12 + k, 12 + ((k + 1) % 4), 11, 12 + ((k + 1) % 4), 12 + k);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const up = new Float32Array(pos.length);
    for (let i = 1; i < up.length; i += 3) up[i] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(up, 3));
    g.setIndex(idx);
    const r = rngOf(7404);
    const palette = [0x8a5fd0, 0x9a6fe0, 0xf2cf3a, 0xf6f1e4, 0xe58ab0, 0x5f8fe8];
    const list = [];
    const patchAt = (cx, cz, n, rad, hex) => {
      const c = new THREE.Color(hex);
      for (let i = 0; i < n; i++) {
        const a = r() * 6.28, d = Math.sqrt(r()) * rad;
        const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        if (Math.abs(z) < 2.5) continue;
        const s = 0.024 + r() * 0.02;
        list.push({ x: mod(x + LGRASS / 2, LGRASS) - LGRASS / 2, z, y: 0, sx: s, sy: s, sz: s, ry: r() * 6.28, color: c.clone().offsetHSL((r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.08) });
      }
    };
    patchAt(2.6, -3.3, 34, 0.9, palette[0]); patchAt(6.4, 3.1, 30, 0.8, palette[2]); patchAt(-4.6, 3.4, 28, 0.8, palette[3]);
    patchAt(-8.6, -3.5, 32, 1.0, palette[1]); patchAt(11.2, -3.7, 26, 0.7, palette[4]); patchAt(17.5, 3.6, 30, 0.9, palette[5]);
    for (let i = 0; i < 26; i++) {
      const z = (2.9 + Math.pow(r(), 1.4) * 11) * (r() < 0.5 ? -1 : 1);
      patchAt((r() - 0.5) * LGRASS, z, 14 + Math.floor(r() * 22), 0.5 + r() * 1.1, palette[Math.floor(r() * palette.length)]);
    }
    const mat = patch(new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), 'env-flower', {
      instanced: true, L: LGRASS, fade: 25,
      vmain: 'envWorld.xz += uWind * (sin(uTime * 2.1 + envWorld.x * 0.8 + envWorld.z * 0.6) * 0.5 + 0.4) * 0.03 * (transformed.y / 8.0);',
      // 双面材质不翻转法线：花与茎统一按朝上的法线受光
      fnormal: 'float faceDirection = 1.0;\nvec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;',
    });
    const mesh = makeInstanced(g, mat, list);
    mesh.name = 'flowers';
    group.add(mesh);
  }

  // ───────────────────────── 草丛（实例化，随风摆动） ─────────────────────────
  const grassU = {
    uTipA: { value: new THREE.Color(0xdcb45a) }, uTipB: { value: new THREE.Color(0x9aa046) },
    uRoot: { value: new THREE.Color(0x5a5a26) }, uBack: { value: new THREE.Color(0x000000) },
  };
  const buildClump = (blades, segs, seed) => {
    const r = rngOf(seed);
    const pos = [], nor = [], at = [], idx = [];
    for (let b = 0; b < blades; b++) {
      const ang = (b / blades) * Math.PI * 2 + r() * 0.9;
      const lean = 0.16 + r() * 0.5;
      const w0 = 0.008 + r() * 0.007;
      const hgt = 0.62 + r() * 0.38;
      const cx = Math.cos(ang), cz = Math.sin(ang);
      const px = -cz, pz = cx;
      const ox = cx * 0.05 * r(), oz = cz * 0.05 * r();
      const base = pos.length / 3;
      const nl = 1 / Math.hypot(cx * 0.32, 0.95, cz * 0.32);
      if (segs === 1) {
        pos.push(ox - px * w0, 0, oz - pz * w0, ox + px * w0, 0, oz + pz * w0, ox + cx * lean * hgt, hgt, oz + cz * lean * hgt);
        at.push(0, 0, 1);
        for (let k = 0; k < 3; k++) nor.push(cx * 0.32 * nl, 0.95 * nl, cz * 0.32 * nl);
        idx.push(base, base + 1, base + 2);
      } else {
        for (let k = 0; k < 3; k++) {
          const t = k * 0.5, off = lean * t * t * hgt, yy = t * hgt, w = k === 2 ? 0 : w0 * (1 - 0.4 * t);
          if (k < 2) { pos.push(ox + cx * off - px * w, yy, oz + cz * off - pz * w, ox + cx * off + px * w, yy, oz + cz * off + pz * w); at.push(t, t); }
          else { pos.push(ox + cx * off, yy, oz + cz * off); at.push(t); }
          for (let q = 0; q < (k < 2 ? 2 : 1); q++) nor.push(cx * 0.32 * nl, 0.95 * nl, cz * 0.32 * nl);
        }
        idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
    g.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(at), 1));
    g.setIndex(idx);
    return g;
  };
  const grassMat = patch(new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), 'env-grass', {
    instanced: true, L: LGRASS, fade: 28, uniforms: grassU,
    vpars: 'attribute float aT; attribute vec2 aRnd; varying float vT; varying vec2 vRnd;',
    vpre: 'vT = aT; vRnd = aRnd;',
    vmain: `
      float gH = length(instanceMatrix[1].xyz);
      float gust = sin(uTime * 1.25 + envWorld.x * 0.19 + envWorld.z * 0.31) * 0.6 + sin(uTime * 2.7 + envWorld.x * 0.83 + envWorld.z * 0.67 + aRnd.x * 6.283) * 0.4;
      envWorld.xz += uWind * (0.42 + gust) * aT * aT * gH * 0.2;`,
    fpars: 'varying float vT; varying vec2 vRnd; uniform vec3 uTipA; uniform vec3 uTipB; uniform vec3 uRoot; uniform vec3 uBack;',
    fcolor: `
      vec3 gTip = mix(uTipA, uTipB, vRnd.y);
      vec3 gCol = mix(uRoot, gTip, smoothstep(0.0, 0.8, vT)) * (0.72 + 0.5 * vRnd.x);
      // 远处的草丛并入地面色，避免变成一片深色麻点
      float gDist = length(vWPos - cameraPosition);
      diffuseColor.rgb = mix(gCol, gTip * 0.74, smoothstep(14.0, 70.0, gDist));`,
    // 逆光时草尖透光发亮
    femissive: 'totalEmissiveRadiance += diffuseColor.rgb * uBack * pow(max(dot(normalize(vWPos - cameraPosition), uSunDir), 0.0), 3.0) * vT;',
    // 双面材质不翻转法线：草叶统一按朝上的法线受光
    fnormal: 'float faceDirection = 1.0;\nvec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;',
  });
  let grassNear = null, grassFar = null, grassNearTotal = 0, grassFarTotal = 0;
  {
    const gr = rngOf(8505);
    const near = [], far = [];
    const add = (list, n, z0, z1, s0, s1, h0, h1, pw) => {
      for (let i = 0; i < n; i++) {
        const z = (z0 + Math.pow(gr(), pw) * (z1 - z0)) * (gr() < 0.5 ? -1 : 1);
        const x = (gr() - 0.5) * LGRASS;
        if (inStream(x, z, 0)) continue;
        const sc = s0 + gr() * (s1 - s0);
        list.push({ x, z, y: height(x, z) - 0.015, sx: sc * (0.8 + gr() * 0.4), sy: h0 + gr() * (h1 - h0), sz: sc * (0.8 + gr() * 0.4), ry: gr() * 6.283, r1: gr(), r2: gr() });
      }
    };
    add(near, 2400, 2.10, 3.5, 0.6, 1.05, 0.09, 0.27, 1.15);
    add(near, 5000, 2.7, 9.0, 0.8, 1.35, 0.22, 0.52, 1.25);
    add(far, 3000, 8.0, 32, 1.4, 2.4, 0.34, 0.66, 1.3);
    add(far, 2200, 30, 130, 2.4, 3.8, 0.45, 0.80, 1.2);
    add(far, 900, 120, 240, 3.4, 5.0, 0.50, 0.85, 1.0);
    shuffle(near, gr); shuffle(far, gr);
    grassNear = new THREE.InstancedMesh(buildClump(7, 2, 811), grassMat, near.length);
    grassFar = new THREE.InstancedMesh(buildClump(5, 1, 977), grassMat, far.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler();
    const fill = (mesh, list) => {
      const rnd = new Float32Array(list.length * 2);
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        p.set(it.x, it.y, it.z); e.set(0, it.ry, 0); q.setFromEuler(e); s.set(it.sx, it.sy, it.sz);
        mesh.setMatrixAt(i, m.compose(p, q, s));
        rnd[i * 2] = it.r1; rnd[i * 2 + 1] = it.r2;
      }
      mesh.geometry.setAttribute('aRnd', new THREE.InstancedBufferAttribute(rnd, 2));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true;
    };
    fill(grassNear, near); fill(grassFar, far);
    grassNearTotal = near.length; grassFarTotal = far.length;
    grassNear.name = 'grassNear'; grassFar.name = 'grassFar';
    group.add(grassNear, grassFar);
  }

  // ───────────────────────── 灯光 ─────────────────────────
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.name = 'sun';
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 2.5;
  group.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  hemi.name = 'skyLight';
  group.add(hemi);
  const fill = new THREE.DirectionalLight(0xffffff, 0.3);
  fill.name = 'fill';
  group.add(fill, fill.target);

  // ───────────────────────── 两套氛围 ─────────────────────────
  const srgb = (hex) => { const c = new THREE.Color(hex); const o = { r: 0, g: 0, b: 0 }; c.getRGB(o, THREE.SRGBColorSpace); return new THREE.Vector3(o.r, o.g, o.b); };
  const MODES = {
    // 金色午后：暖色低角度阳光、长长的软阴影
    day: {
      sunAz: 24, sunEl: 20, sunColor: new THREE.Color(0xffd7a2), sunI: 3.4,
      hemiSky: new THREE.Color(0xa9c8f2), hemiGround: new THREE.Color(0x9a7a48), hemiI: 0.95,
      fillColor: new THREE.Color(0x9db8ff), fillI: 0.32,
      zenith: new THREE.Color(0x2c66b3), mid: new THREE.Color(0x8fbae0),
      fogBase: srgb(0xe8dcc6), fogSun: srgb(0xffdcae),
      sunCol: new THREE.Color(0xfff0d2), cloudLit: new THREE.Color(0xfff3e4), cloudDark: new THREE.Color(0x9aabc8), cover: 0.57, cloudAmt: 0.92,
      exposure: 1.0, shadowAlpha: 0.5, back: new THREE.Color(0x4a3a1c), water: new THREE.Color(0x93b1cc),
    },
    // 日落暮色：太阳贴近地平线，天空由橙转紫
    dusk: {
      sunAz: 17, sunEl: 6.5, sunColor: new THREE.Color(0xff9a58), sunI: 3.3,
      hemiSky: new THREE.Color(0x8f96e0), hemiGround: new THREE.Color(0x8a5a3c), hemiI: 1.15,
      fillColor: new THREE.Color(0x8090dc), fillI: 0.35,
      zenith: new THREE.Color(0x26346e), mid: new THREE.Color(0xa8749a),
      fogBase: srgb(0xd6a488), fogSun: srgb(0xff9a58),
      sunCol: new THREE.Color(0xffb070), cloudLit: new THREE.Color(0xffb48c), cloudDark: new THREE.Color(0x5d5582), cover: 0.54, cloudAmt: 0.95,
      exposure: 1.18, shadowAlpha: 0.36, back: new THREE.Color(0x6a3414), water: new THREE.Color(0x84768c),
    },
  };
  const mixState = (A, B, t) => {
    const o = {};
    for (const k in A) {
      const a = A[k], b = B[k];
      o[k] = a && a.isColor ? a.clone().lerp(b, t) : a && a.isVector3 ? a.clone().lerp(b, t) : lerp(a, b, t);
    }
    return o;
  };
  const apply = (o) => {
    const az = o.sunAz * DEG, el = o.sunEl * DEG;
    const dir = U.uSunDir.value.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    const ax = Math.cos(az), az2 = Math.sin(az);
    sun.color.copy(o.sunColor); sun.intensity = o.sunI;
    sun.position.copy(dir).multiplyScalar(70);
    sun.target.position.set(0, 0, 0);
    // 阴影相机：正交视锥刚好包住 x∈[-5,5]、y∈[0,4]、z∈[-5,5] 这只盒子在光线空间里的投影，并留出地面接收长影的余量
    const B = 5.3 * (Math.abs(ax) + Math.abs(az2));
    const se = Math.sin(el), ce = Math.cos(el);
    const cam = sun.shadow.camera;
    cam.left = -B; cam.right = B;
    cam.bottom = -B * se - 0.5;
    cam.top = 4.2 * ce + B * se + 0.4;
    cam.near = 10;
    cam.far = Math.min(70 + cam.top / Math.max(se, 0.03) + 12, 420);
    cam.updateProjectionMatrix();
    hemi.color.copy(o.hemiSky); hemi.groundColor.copy(o.hemiGround); hemi.intensity = o.hemiI;
    fill.color.copy(o.fillColor); fill.intensity = o.fillI;
    fill.position.set(-ax * 14, 12, -az2 * 14);
    skyU.uZenith.value.copy(o.zenith); skyU.uMid.value.copy(o.mid);
    skyU.uSunCol.value.copy(o.sunCol); skyU.uCloudLit.value.copy(o.cloudLit); skyU.uCloudDark.value.copy(o.cloudDark);
    skyU.uCover.value = o.cover; skyU.uCloudAmt.value = o.cloudAmt;
    U.uFogBase.value.copy(o.fogBase); U.uFogSun.value.copy(o.fogSun);
    scene.fog.color.setRGB(o.fogBase.x, o.fogBase.y, o.fogBase.z, THREE.SRGBColorSpace);
    scene.background.setRGB(o.fogBase.x, o.fogBase.y, o.fogBase.z, THREE.SRGBColorSpace);
    renderer.toneMappingExposure = o.exposure;
    decalU.uAlpha.value = o.shadowAlpha;
    grassU.uBack.value.copy(o.back);
    groundU.uWater.value.copy(o.water);
    U.uSunE.value.copy(o.sunColor).multiplyScalar(o.sunI * 0.2);
    buildDecals(dir);
  };

  scene.fog = new THREE.Fog(0xffffff, 30, FAR);
  scene.background = new THREE.Color(0xffffff);
  let cur = MODES.day, from = null, to = null, tweenT0 = -1, modeName = 'day';
  apply(cur);

  let dist = 0, windT = 0;
  const api = {
    group,
    modes: ['day', 'dusk'],
    get mode() { return modeName; },
    setMode(name) {
      if (!MODES[name]) name = 'day';
      modeName = name;
      from = cur; to = MODES[name];
      tweenT0 = performance.now();
    },
    setQuality(level) {
      const low = level === 'low';
      grassNear.count = Math.floor(grassNearTotal * (low ? 0.5 : 1));
      grassFar.count = Math.floor(grassFarTotal * (low ? 0.45 : 1));
      const size = low ? 1024 : 2048;
      if (sun.shadow.mapSize.x !== size) {
        sun.shadow.mapSize.set(size, size);
        if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      }
    },
    update(dt, s) {
      dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
      const speed = s && Number.isFinite(s.speed) ? s.speed : 0;
      dist = s && Number.isFinite(s.distance) ? s.distance : dist + speed * dt;
      const dw = mod(dist, P);
      U.uScroll.value = dw;
      terrainA.position.x = -dw;
      terrainB.position.x = P - dw;
      propsGroup.position.x = -mod(dist, LPROP);
      propsGroupB.position.x = LPROP - mod(dist, LPROP);
      windT += dt;
      U.uTime.value = windT;
      if (tweenT0 >= 0) {
        const t = clamp((performance.now() - tweenT0) / 220, 0, 1);
        cur = mixState(from, to, t * t * (3 - 2 * t));
        apply(cur);
        if (t >= 1) tweenT0 = -1;
      }
    },
  };
  return api;
}
