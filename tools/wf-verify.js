export const meta = {
  name: "yak-rider-verify",
  description: "三位独立验证者复核最终单文件：画面回归、需求符合度、运行质量",
  phases: [{ title: "Verify", detail: "3 位验证者并行取证并逐项判定" }],
}

const ROOT = '/Users/lubenwei/yak-rider'
const HERO = `${ROOT}/src/hero.js`
const ENV = `${ROOT}/src/env.js`
const OUT = `${ROOT}/yak-rider.html`
const BASE = `${ROOT}/shots/baseline`
const SHOOT = `node ${ROOT}/tools/shoot.mjs`
const ASSEMBLE = `node ${ROOT}/tools/assemble.mjs ${HERO} ${ENV}`

const REQUIREMENT = `使用Three.js创建一个精致、可交互的3D网页场景：一头牦牛正在骑电瓶车。所有内容——牛、电瓶车、环境、动画、灯光、摄像机和交互——都必须通过程序化方式实现。牛需要真实地骑在自行车上，并具有协调的动画：后腿踩踏踏板、前蹄扶住车把、身体随踩踏轻微起伏、尾巴自然摆动、头部保持稳定。牛应具备清晰的牛的特征：牛角、耳朵、宽口鼻、尾巴和合理的身体比例；自行车应适当加大、结构结实，以匹配牛的体型。场景需有完整环境、柔和阴影、合理材质和可交互摄像机控制。不要使用SVG、2D Canvas、外部3D模型或预渲染动画。最终输出一个可以直接在现代浏览器中运行的完整HTML文件。`

const CONTEXT = `项目在 ${ROOT}，是一个 Three.js 单文件网页场景。用户原始需求：

${REQUIREMENT}

构成：
- ${HERO}：主体模块，顶层只有 createHero(THREE)，返回 { group, update(dt, s), anchors, info, setMode? }。坐标：+X 车头，+Y 向上，+Z 骑手右侧，轮胎接地 y = 0。s = { time, speed, distance, crank }，crank 存在时是曲柄绝对角度。
- ${ENV}：环境模块，顶层只有 createEnvironment(THREE, renderer, scene)，返回 { group, update(dt, s), setMode, modes, setQuality? }。世界按 distance 向 -X 滚动。
- ${ROOT}/src/main.html：主模板（渲染器、相机、OrbitControls、界面、主循环、window.__dbg 调试接口）。占位符 /*__HERO__*/、/*__ENV__*/、/*__LIB__*/。
- ${ROOT}/tools/assemble.mjs：把三个部分合成一个 HTML。用法：${ASSEMBLE} [输出.html]，默认输出 ${OUT}。
- ${ROOT}/tools/shoot.mjs：无头 Chrome 截图。页面提供 window.__dbg.view(px,py,pz,tx,ty,tz,fov)、freeze(phase01)、setSpeed(v)、setMode(name)。内置机位：side front34 rear34 front back top head pedals grips low wide left left34 ahead landscape aerial ground hero。选项：--views、--view "名字=px,py,pz,tx,ty,tz[,fov]"、--phases、--sheet N、--speed、--eval、--w、--h、--wait。截图后用 Read 工具看图。

硬性约束：
- 不得使用 SVG、2D Canvas（含 CanvasTexture）、外部模型、图片、字体文件或任何网络资源。贴图只能用 DataTexture 或着色器程序化生成。
- 模块顶层只允许 createHero（或 createEnvironment）这一个函数声明，其余全部写在函数内部（模块会被拼进同一个函数体）。
- 不修改 lib 与 tools 下的文件；不安装依赖；所有路径用绝对路径。
- 页面控制台必须无错误、无警告。`

const VERIFY_SCHEMA = {
  type: 'object',
  properties: {
    passed: { type: 'boolean' },
    checks: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: { type: 'string' }, ok: { type: 'boolean' }, detail: { type: 'string' } },
        required: ['name', 'ok', 'detail'],
      },
    },
    regressions: { type: 'array', items: { type: 'string' } },
    remainingIssues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          severity: { type: 'string' },
          what: { type: 'string' },
          where: { type: 'string' },
          fix: { type: 'string' },
        },
        required: ['severity', 'what', 'where', 'fix'],
      },
    },
    verdict: { type: 'string' },
  },
  required: ['passed', 'checks', 'regressions', 'remainingIssues', 'verdict'],
}

const verifyPrompt = (kind) => `你是独立验证者，任务是「${kind}」。

${CONTEXT}

修复前的基线截图在 ${BASE}（同一批机位与相位）。当前源码已由修复者修改。

步骤：
1. 合成当前结果：${ASSEMBLE} ${OUT}
2. 按你的任务取证并逐项判定，证据要具体（截图路径、命令输出、数字）。
3. 用结构化输出返回：每项检查的结论、发现的新问题（regressions）与遗留问题（remainingIssues）。

${kind === '画面回归' ? `任务：检查修复是否引入画面回归。用同一批机位与相位给 ${OUT} 截图（side、front34、rear34、front、back、top、head、pedals、grips、low，day 与 dusk，--sheet 12，--speed 0 与 8），与 ${BASE} 逐张对比，列出任何变差的地方；同时确认之前报告的缺陷确实消失了。` : ''}
${kind === '需求符合度' ? `任务：逐条核对用户原始需求。把它拆成可验证的条款（牦牛特征、真实骑姿、五项动画、电瓶车加大结实、完整环境、柔和阴影、合理材质、可交互摄像机控制、无 SVG、无 2D Canvas、无外部模型与预渲染动画、单文件可直接运行），每条给出截图或命令证据，判定是否满足。` : ''}
${kind === '运行质量' ? `任务：检查运行质量。控制台有无错误与警告；有无任何网络请求（除 file:// 外不应有）；有无 SVG、CanvasTexture、getContext('2d')、import 语句、http 链接；三角形数、绘制调用、4 秒平均帧率；--w 390 --h 844 与 --w 1920 --h 1080 下的界面布局与文字；速度 0、速度 8、暂停、切换天色、切换机位时的状态是否正确；文件大小；模块顶层是否只有 createHero 与 createEnvironment。` : ''}`

// 上游偶发 503 时允许重试一次
async function run(prompt, opts) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await agent(prompt, opts)
      if (r) return r
    } catch (e) {}
  }
  return null
}

phase('Verify')
const verifies = (await parallel(
  ['画面回归', '需求符合度', '运行质量'].map((k) => () => run(verifyPrompt(k), { label: `verify-${k}`, phase: 'Verify', schema: VERIFY_SCHEMA })),
)).filter(Boolean)

return { verifies }
