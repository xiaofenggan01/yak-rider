// 交互冒烟测试：用真实的点击、拖拽、滚轮与按键，检查相机机位、旋转缩放、调速、暂停、天色切换与手机视口。
// 用法：node tools/smoke.mjs [页面.html] [截图目录]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire('/Users/lubenwei/cyber-ukiyoe-blog/');
const { chromium } = require('playwright-core');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const pagePath = path.resolve(process.argv[2] || 'yak-rider.html');
const outDir = path.resolve(process.argv[3] || 'shots/smoke');
mkdirSync(outDir, { recursive: true });

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? '通过' : '失败'}  ${name}${detail ? '  — ' + detail : ''}`);
};
const near = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const logs = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[console.${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  const external = [];
  page.on('request', (r) => { const u = r.url(); if (!/^(file|data|blob):/.test(u)) external.push(u); });
  await page.goto(pathToFileURL(pagePath).href);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  await sleep(900);

  const cam = () => page.evaluate(() => {
    const c = window.__dbg.camera.position, t = window.__dbg.controls.target;
    return [c.x, c.y, c.z, t.x, t.y, t.z];
  });
  const dist = (v) => Math.hypot(v[0] - v[3], v[1] - v[4], v[2] - v[5]);
  const text = (sel) => page.evaluate((s) => document.querySelector(s).textContent, sel);

  // 1. 机位按钮
  const home = await cam();
  await page.click('button[data-view="side"]');
  await sleep(1500);
  let c = await cam();
  check('点击「侧视」后相机到达侧视机位', near(c, [0, 1.5, 8.4, 0, 1.25, 0], 0.05), c.map((v) => v.toFixed(2)).join(', '));

  await page.click('button[data-view="front"]');
  await sleep(1500);
  c = await cam();
  check('点击「前方」后相机到达前方机位', near(c, [6.4, 2.0, 3.2, 0, 1.25, 0], 0.05), c.map((v) => v.toFixed(2)).join(', '));
  await page.screenshot({ path: path.join(outDir, 'view-front.png') });

  // 2. 拖拽旋转
  const before = await cam();
  await page.mouse.move(640, 300);
  await page.mouse.down();
  await page.mouse.move(820, 330, { steps: 12 });
  await page.mouse.up();
  await sleep(600);
  c = await cam();
  const moved = Math.hypot(c[0] - before[0], c[1] - before[1], c[2] - before[2]);
  check('拖拽画布后相机绕主体旋转', moved > 0.5 && Math.abs(dist(c) - dist(before)) < 0.1, `位移 ${moved.toFixed(2)}，距离 ${dist(before).toFixed(2)} → ${dist(c).toFixed(2)}`);
  check('拖拽后机位按钮不再高亮', (await page.evaluate(() => document.querySelectorAll('button[data-view].on').length)) === 0);

  // 3. 滚轮缩放
  const d0 = dist(await cam());
  await page.mouse.move(640, 300);
  await page.mouse.wheel(0, -500);
  await sleep(700);
  const d1 = dist(await cam());
  await page.mouse.wheel(0, 900);
  await sleep(700);
  const d2 = dist(await cam());
  check('滚轮向上拉近、向下推远', d1 < d0 - 0.3 && d2 > d1 + 0.3, `${d0.toFixed(2)} → ${d1.toFixed(2)} → ${d2.toFixed(2)}`);

  // 4. 右键平移
  const t0 = await cam();
  await page.mouse.move(640, 300);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(700, 340, { steps: 8 });
  await page.mouse.up({ button: 'right' });
  await sleep(600);
  const t1 = await cam();
  const pan = Math.hypot(t1[3] - t0[3], t1[4] - t0[4], t1[5] - t0[5]);
  check('右键拖拽平移视点', pan > 0.05 && pan < 3.5, `视点移动 ${pan.toFixed(2)}`);

  // 5. 调速
  const v0 = await text('#speedVal');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await sleep(200);
  const v1 = await text('#speedVal');
  check('按两次 ↑ 后速度读数增加', v0 !== v1 && parseInt(v1, 10) > parseInt(v0, 10), `${v0} → ${v1}`);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await sleep(200);
  const v2 = await text('#speedVal');
  check('按三次 ↓ 后速度读数减少', parseInt(v2, 10) < parseInt(v0, 10), `${v1} → ${v2}`);
  await page.fill('#speed', '8');
  await page.dispatchEvent('#speed', 'input');
  await sleep(4500);
  const sp = await page.evaluate(() => window.__dbg.sim.speed);
  check('滑块拉到最大后实际速度升到 8', Math.abs(sp - 8) < 0.05, `speed = ${sp.toFixed(2)}`);
  await page.screenshot({ path: path.join(outDir, 'speed8.png') });

  // 6. 暂停
  await page.keyboard.press('Space');
  await sleep(200);
  const p0 = await page.evaluate(() => window.__dbg.sim.time);
  await sleep(600);
  const p1 = await page.evaluate(() => window.__dbg.sim.time);
  check('空格暂停后模拟时间停止', (await text('#pause')) === '继续' && p1 === p0, `time ${p0.toFixed(3)} → ${p1.toFixed(3)}`);
  await page.keyboard.press('Space');
  await sleep(600);
  const p2 = await page.evaluate(() => window.__dbg.sim.time);
  check('再按空格后模拟继续', (await text('#pause')) === '暂停' && p2 > p1, `time ${p1.toFixed(3)} → ${p2.toFixed(3)}`);

  // 7. 天色
  await page.evaluate(() => window.__dbg.setSpeed(4.5));
  await page.click('button[data-mode="dusk"]');
  await sleep(1200);
  check('点击「黄昏」后按钮高亮', await page.evaluate(() => document.querySelector('button[data-mode="dusk"]').classList.contains('on')));
  await page.evaluate(() => window.__dbg.goView('home', true));
  await sleep(400);
  await page.screenshot({ path: path.join(outDir, 'dusk-home.png') });
  await page.click('button[data-mode="day"]');
  await sleep(1200);
  await page.screenshot({ path: path.join(outDir, 'day-home.png') });

  // 8. 数字键切机位
  await page.keyboard.press('Digit5');
  await sleep(1500);
  c = await cam();
  const head = await page.evaluate(() => { const h = window.__dbg.hero.anchors.head; return [h.x, h.y, h.z]; });
  check('按 5 后相机到达头部特写', near(c.slice(3), [head[0], head[1] - 0.1, head[2]], 0.05), c.map((v) => v.toFixed(2)).join(', '));
  await page.screenshot({ path: path.join(outDir, 'view-close.png') });

  // 9. 手机视口
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.__dbg.goView('home', true));
  await sleep(600);
  const m = await page.evaluate(() => {
    const bar = document.querySelector('#bar').getBoundingClientRect();
    return { sw: document.documentElement.scrollWidth, iw: innerWidth, left: bar.left, right: bar.right, bottom: bar.bottom, ih: innerHeight };
  });
  check('手机视口下无横向溢出且控制条在屏内', m.sw <= m.iw && m.left >= 0 && m.right <= m.iw + 0.5 && m.bottom <= m.ih, JSON.stringify(m));
  await page.screenshot({ path: path.join(outDir, 'phone.png') });

  // 10. 大屏
  await page.setViewportSize({ width: 1920, height: 1080 });
  await sleep(600);
  await page.screenshot({ path: path.join(outDir, 'wide.png') });

  check('页面控制台无错误与警告', logs.length === 0, logs.slice(0, 5).join(' | '));
  check('除本地文件外没有任何网络请求', external.length === 0, external.slice(0, 5).join(' | '));
} finally {
  await browser.close();
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n共 ${results.length} 项，失败 ${failed} 项`);
process.exit(failed ? 1 : 0);
