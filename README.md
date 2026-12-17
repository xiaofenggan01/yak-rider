# 牦牛骑电瓶车 · Yak Rider

纯程序化生成的 Three.js 单文件 3D 场景：一头牦牛骑着电瓶车，行驶在高原草地公路上。

**在线访问：** https://xiaofenggan01.github.io/yak-rider/

## 它有什么

- **牦牛**：牛角、耳朵、宽口鼻、肩峰、偶蹄、多节尾巴、壳层毛发加长毛束；后腿两段骨骼解析 IK 踩踏踏板，前蹄扶住车把，身体随踩踏起伏，头部反向补偿保持稳定，尾巴链式滞后摆动，偶尔眨眼抖耳。
- **电瓶车**：按牦牛体型加大的胖胎电动车，电池包、轮毂电机、链条、挡泥板、货架、大灯尾灯一应俱全，黄昏模式下车灯点亮。
- **环境**：着色器天穹与云、三层雪山、经幡柱、溪流、实例化草丛与野花、远处吃草的牦牛群，白天与黄昏两套氛围，世界沿公路无缝循环滚动。
- **交互**：拖动旋转、滚轮缩放、右键平移；速度 0 到 29 公里/时；侧视、前方、后方、俯视、特写五个机位；暂停；键盘 ↑↓ 调速、空格暂停、1 到 5 切机位。

全部内容程序化生成：没有 SVG，没有 2D Canvas，没有外部模型、图片或字体，所有贴图由类型化数组 DataTexture 或着色器计算得出。Three.js r180 以 720 KB 打包内联进单个 HTML，双击即可离线打开，除本地文件外零网络请求。

## 在线访问与本地打开

- 在线：https://xiaofenggan01.github.io/yak-rider/
- 本地：下载 `index.html`，浏览器直接打开，无需任何服务器。

## 性能

约 63 万三角形，199 次绘制调用，Apple M 系列芯片上 60 帧；内置自适应降级，帧率不足时先降像素比再降草密度与阴影精度。

## 仓库结构

```
index.html              成品单文件，GitHub Pages 直接托管
src/main.html           页面模板：渲染器、相机、界面、主循环
src/hero.js             主体模块：牦牛、电瓶车、骑姿动画
src/env.js              环境模块：天空、地形、道路、景物、灯光
lib/three.bundle.min.js three.js r180 + OrbitControls 等的打包产物
tools/assemble.mjs      合成脚本：把两个模块打进模板，产出单文件
tools/build-lib.mjs     three.js 打包脚本，需要本机 node_modules 里的 three
tools/shoot.mjs         无头 Chrome 截图验收工具
tools/smoke.mjs         交互冒烟测试，16 项自动检查
```

## 本地修改与构建

改 `src/hero.js` 或 `src/env.js` 后，一条命令重新合成单文件：

```bash
node tools/assemble.mjs src/hero.js src/env.js
```

`build-lib.mjs`、`shoot.mjs`、`smoke.mjs` 是开发期的自检工具，依赖开发机的 node_modules 路径与 Chrome，克隆后需按注释调整路径才能运行；只想改场景内容的话，`src` 加 `assemble.mjs` 就够了。

## 背景

本场景为一次 AI 全程序化生成实验的产物，从一个提示词出发到交付，未使用任何外部素材。生成与验收过程见作者的文章。

## License

[MIT](LICENSE)
