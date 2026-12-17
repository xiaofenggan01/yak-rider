// 把主体模块、环境模块与 three.js 打进单个 HTML。
// 用法：node tools/assemble.mjs <hero.js> <env.js> [输出.html]
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , heroArg, envArg, outArg] = process.argv;
if (!heroArg || !envArg) {
  console.error('用法：node tools/assemble.mjs <hero.js> <env.js> [输出.html]');
  process.exit(2);
}
const safe = (js) => js.replace(/<\/script/gi, '<\\/script');
const parts = {
  '/*__HERO__*/': safe(readFileSync(path.resolve(heroArg), 'utf8')),
  '/*__ENV__*/': safe(readFileSync(path.resolve(envArg), 'utf8')),
  '/*__LIB__*/': safe(readFileSync(path.join(root, 'lib/three.bundle.min.js'), 'utf8')),
};
let html = readFileSync(path.join(root, 'src/main.html'), 'utf8');
for (const [mark, code] of Object.entries(parts)) {
  if (!html.includes(mark)) { console.error('模板缺少占位符', mark); process.exit(1); }
  html = html.replace(mark, () => code);
}
const out = path.resolve(outArg || path.join(root, 'yak-rider.html'));
writeFileSync(out, html);
console.log(out, (html.length / 1024).toFixed(0) + ' KB', '| hero', (parts['/*__HERO__*/'].length / 1024).toFixed(1) + ' KB', '| env', (parts['/*__ENV__*/'].length / 1024).toFixed(1) + ' KB');
