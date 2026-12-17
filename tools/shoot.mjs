// 用无头 Chrome 按预设机位与踏频相位给页面截图，供开发时自查画面。
// 用法：node tools/shoot.mjs <页面.html> <输出目录> [--views side,front34] [--view "名字=px,py,pz,tx,ty,tz[,fov]"]
//        [--phases 0,0.25,0.5] [--sheet 12] [--w 1280] [--h 800] [--speed 4.5] [--eval "js 表达式"] [--wait 300]
// 页面需提供 window.__dbg = { view(px,py,pz,tx,ty,tz,fov), freeze(phase01|null), setSpeed?(v) } 与 window.__ready。
// --sheet N：在第一个机位上把一个踏频周期切成 N 帧拼成一张联系表，用来检查动画连贯性。
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire('/Users/lubenwei/cyber-ukiyoe-blog/');
const { chromium } = require('playwright-core');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const PRESETS = {
  side: [0, 1.5, 7.5, 0, 1.25, 0, 35],
  front34: [5.2, 2.3, 4.6, 0, 1.2, 0, 35],
  rear34: [-5.2, 2.4, 4.6, 0, 1.2, 0, 35],
  front: [7.5, 1.7, 0, 0, 1.3, 0, 35],
  back: [-7.5, 1.9, 0, 0, 1.3, 0, 35],
  top: [0.01, 9.5, 0, 0, 1, 0, 35],
  head: [2.3, 2.6, 1.9, 0.55, 2.2, 0, 35],
  pedals: [0.9, 0.75, 2.6, -0.1, 0.55, 0, 35],
  grips: [1.9, 2.0, 1.7, 0.34, 1.45, 0.3, 35],
  low: [-3.2, 0.5, 2.6, 0, 1.0, 0, 35],
  wide: [3.5, 2.2, 11, 0, 1.2, 0, 35],
  left: [0, 1.5, -7.5, 0, 1.25, 0, 35],
  left34: [-4.6, 2.3, -5.2, 0, 1.2, 0, 35],
  ahead: [-9, 2.6, 2.4, 10, 1.4, 0, 40],
  landscape: [-10, 5, 14, 30, 4, -20, 45],
  aerial: [0, 45, 35, 0, 0, 0, 40],
  ground: [2.5, 0.35, 3.5, -1, 0.4, 0, 40],
  hero: [3.5, 2.2, 11, 0, 1.2, 0, 35],
  home: [3.8, 2.1, 9.2, 0, 1.2, 0, 35],
};

const argv = process.argv.slice(2);
if (argv.length < 2) {
  console.error('用法：node tools/shoot.mjs <页面.html> <输出目录> [选项]');
  process.exit(2);
}
const pagePath = path.resolve(argv[0]);
const outDir = path.resolve(argv[1]);
const opt = { views: [], custom: [], phases: null, sheet: 0, w: 1280, h: 800, speed: null, eval: null, wait: 800 };
for (let i = 2; i < argv.length; i++) {
  const k = argv[i], v = argv[i + 1];
  if (k === '--views') { opt.views.push(...v.split(',').filter(Boolean)); i++; }
  else if (k === '--view') { opt.custom.push(v); i++; }
  else if (k === '--phases') { opt.phases = v.split(',').map(Number); i++; }
  else if (k === '--sheet') { opt.sheet = Number(v); i++; }
  else if (k === '--w') { opt.w = Number(v); i++; }
  else if (k === '--h') { opt.h = Number(v); i++; }
  else if (k === '--speed') { opt.speed = Number(v); i++; }
  else if (k === '--eval') { opt.eval = v; i++; }
  else if (k === '--wait') { opt.wait = Number(v); i++; }
  else { console.error('未知选项', k); process.exit(2); }
}
const views = [];
for (const name of opt.views) {
  if (!PRESETS[name]) { console.error('未知机位', name, '可选：' + Object.keys(PRESETS).join(',')); process.exit(2); }
  views.push({ name, args: PRESETS[name] });
}
for (const spec of opt.custom) {
  const eq = spec.indexOf('=');
  const name = spec.slice(0, eq);
  const nums = spec.slice(eq + 1).split(',').map(Number);
  if (nums.length < 6 || nums.some(Number.isNaN)) { console.error('自定义机位格式应为 名字=px,py,pz,tx,ty,tz[,fov]'); process.exit(2); }
  views.push({ name, args: nums });
}
if (!views.length) views.push({ name: 'side', args: PRESETS.side });

mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const logs = [];
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: opt.w, height: opt.h }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[console.${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => { logs.push(`[pageerror] ${e.message}`); failed = true; });
  await page.goto(pathToFileURL(pagePath).href);
  try {
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  } catch {
    console.error('页面在 60 秒内没有置位 window.__ready');
    console.error(logs.join('\n'));
    process.exit(1);
  }
  if (opt.speed != null) await page.evaluate((v) => { if (window.__dbg.setSpeed) window.__dbg.setSpeed(v); }, opt.speed);
  if (opt.eval) {
    const r = await page.evaluate(opt.eval);
    if (r !== undefined) console.log('eval =>', typeof r === 'string' ? r : JSON.stringify(r));
  }
  const settle = async () => {
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
    if (opt.wait) await page.waitForTimeout(opt.wait);
  };
  const files = [];
  const shoot = async (name) => {
    const file = path.join(outDir, name + '.png');
    await page.screenshot({ path: file });
    files.push(file);
  };
  for (const v of views) {
    await page.evaluate((a) => window.__dbg.view(...a), v.args);
    const st = await page.evaluate(() => {
      const c = window.__dbg.camera;
      return { pos: c.position.toArray().map((x) => +x.toFixed(2)), fov: +c.fov.toFixed(1) };
    });
    console.log(`机位 ${v.name}: 相机 ${JSON.stringify(st.pos)}，视角 ${st.fov}`);
    if (opt.phases) {
      for (const p of opt.phases) {
        await page.evaluate((x) => window.__dbg.freeze(x), p);
        await settle();
        await shoot(`${v.name}_p${String(p).replace('.', '_')}`);
      }
    } else {
      await settle();
      await shoot(v.name);
    }
  }
  if (opt.sheet > 0) {
    const v = views[0];
    const sw = 640, sh = Math.round(640 * opt.h / opt.w);
    await page.setViewportSize({ width: sw, height: sh });
    await page.evaluate((a) => window.__dbg.view(...a), v.args);
    await page.evaluate(() => { for (const id of ['dock', 'title', 'boot']) { const el = document.getElementById(id); if (el) el.style.display = 'none'; } });
    const frames = [];
    for (let i = 0; i < opt.sheet; i++) {
      const p = i / opt.sheet;
      await page.evaluate((x) => window.__dbg.freeze(x), p);
      await settle();
      frames.push((await page.screenshot()).toString('base64'));
    }
    const cols = Math.min(opt.sheet, 4);
    const sheetPage = await browser.newPage({ viewport: { width: cols * sw, height: Math.ceil(opt.sheet / cols) * sh }, deviceScaleFactor: 1 });
    await sheetPage.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${sw}px);background:#222">` +
      frames.map((f, i) => `<div style="position:relative;width:${sw}px;height:${sh}px"><img src="data:image/png;base64,${f}" style="width:100%;height:100%;display:block"><span style="position:absolute;left:6px;top:4px;font:14px monospace;color:#fff;background:#0008;padding:1px 5px">${(i / opt.sheet).toFixed(3)}</span></div>`).join('') + '</body>');
    const file = path.join(outDir, `${v.name}_sheet.png`);
    await sheetPage.screenshot({ path: file });
    files.push(file);
  }
  console.log(files.map((f) => path.relative(process.cwd(), f)).join('\n'));
  if (logs.length) console.log('--- 页面控制台 ---\n' + [...new Set(logs)].slice(0, 40).join('\n'));
  else console.log('页面控制台无错误与警告');
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
