// 把 three.js + OrbitControls + BufferGeometryUtils + RoundedBoxGeometry 打成一个全局 THREE 的 IIFE，供单文件 HTML 内联。
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const require = createRequire('/Users/lubenwei/Documents/Codex/_medieval/');
const esbuild = require('esbuild');
const NM = '/Users/lubenwei/Documents/Codex/_medieval/node_modules';
const out = await esbuild.build({
  stdin: {
    contents: `
      export * from 'three';
      export { OrbitControls } from 'three/addons/controls/OrbitControls.js';
      export * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
      export { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
    `,
    resolveDir: NM,
    loader: 'js',
  },
  bundle: true, minify: true, format: 'iife', globalName: 'THREE', write: false,
  target: ['es2020'], legalComments: 'none', nodePaths: [NM],
});
let js = out.outputFiles[0].text;
const v = JSON.parse(readFileSync(NM + '/three/package.json', 'utf8')).version;
const banner = `/*! three.js r${v.split('.')[1]} (MIT License, Copyright 2010-2026 three.js authors) + OrbitControls + BufferGeometryUtils + RoundedBoxGeometry | bundled with esbuild */\n`;
if (/<\/script/i.test(js)) js = js.replace(/<\/script/gi, '<\\/script');
writeFileSync(new URL('../lib/three.bundle.min.js', import.meta.url), banner + js);
console.log('three', v, 'bundle bytes', (banner + js).length);
