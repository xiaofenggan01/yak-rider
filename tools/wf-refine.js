export const meta = {
  name: 'yak-rider-refine-verify',
  description: '对合成后的单文件做多视角审查、修复与独立验证',
  phases: [
    { title: 'Review', detail: '5 个视角并行审查，输出带证据的缺陷清单' },
    { title: 'Fix', detail: '主体与环境各一位修复者，按清单修改并自查' },
    { title: 'Verify', detail: '3 位验证者独立复核修复结果、需求符合度与运行质量' },
  ],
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

const NOTES = `已知情况（来自实现者自述、环境评审与前期查看）。审查者要逐条用截图核实是否仍然存在，不要盲目照抄，也不要重复报告已经不存在的问题：
环境（env-A，已选定）：
- 中景地表在掠射角下有横向拉丝条纹（hero、side 机位，道路与河流之间）。
- 贴地机位下近景草丛是超大尺寸的平面三角片，像一排尖刺。
- 蓝色小花是贴地的平面菱形色片，没有茎叶。
- 俯视时地面是黄绿两色大块斑驳，像迷彩。
- 雪峰背景随骑行距离耗尽：距离 0 到 300 米有完整雪山，400 到 1000 米变成近处大山丘，2000 米以后只剩极淡的远山轮廓，长时间骑行后远景变空。
- 河流是边缘生硬的纯色蓝带；白色路缘线边缘有锯齿；经幡串横在主体头部高度；黄昏时画面左缘有一条来源不明的竖直亮橙色光带。
- setMode 的过渡由 update 的 dt 驱动，暂停时切换天色不生效。
- 可选加分项：远处加几头吃草的牦牛和一处地标（如白塔或藏式小屋），离路 25 米以外，造型简单、三角形少、随世界滚动；做不干净就放弃。
主体（hero-C，已选定）：
- 躯干长毛束相对躯干静止，踩踏时大腿从毛裙里穿过，近看有穿插。
- 背部毛束贴得较平，侧视时后腰一带偏光滑，蓬松感主要靠体侧毛裙和肩峰鬃毛。
- 壳层毛发的噪声在远景被 mipmap 平均，蓬松边缘减弱。
- 头部不是躯干的子节点，颈部末端埋入后脑约 4 厘米；当前动画幅度下接缝不可见。
- 眼球边缘有一圈环境反射造成的浅色环；口鼻最前端有轻微放射状细纹。
- 侧视时头部相对躯干偏小，可考虑放大约 8 到 12%，注意颈头衔接。
- 三角形约 21.5 万、约 180 次绘制调用。`

const LENSES = [
  {
    id: 'yak',
    title: '牦牛造型与特征',
    focus: `审查牦牛本体：牛角（形状、弧度、粗细、与头骨的衔接）、耳朵、宽口鼻（鼻孔、嘴缝）、眼睛与表情、尾巴（多节、长毛）、肩峰、躯干与腹部体量、偶蹄、标志性的长毛（毛裙、腿毛、额前刘海）、整体比例与轮廓。方法：head、front、front34、rear34、back、top、low 机位加多个自定义近景（头部正面、头部侧面、尾部特写、蹄部特写），多个相位；dusk 模式下看毛发在暖光下的层次。`,
  },
  {
    id: 'ride',
    title: '骑姿与动画',
    focus: `审查骑姿与动画：臀部是否坐在座垫上、后蹄是否踩在踏板上、前蹄是否握住车把、腿与车架有无穿模、膝关节方向是否自然；踩踏节奏与车轮转速是否匹配地面速度（无打滑）；身体起伏幅度与频率、头部是否稳定、尾巴摆动是否自然并带滞后、耳朵与眨眼、长毛与配饰的次级动态；用 --sheet 12 看整个踩踏周期的连贯性；检查 --speed 0（平滑静止）与 --speed 8（不穿模、不抽搐）；检查冻结相位与暂停时有无 NaN 或跳变。`,
  },
  {
    id: 'bike',
    title: '电瓶车',
    focus: `审查电瓶车：是否加大加粗、结构结实、与牦牛体型匹配；车架、前叉、车把、刹把、座垫、曲柄、牙盘、链条、踏板、挡泥板、后货架、撑脚、电池包、轮毂电机、仪表、前大灯、尾灯是否齐全且装配合理（不悬空、不穿插）；胖胎胎纹、轮圈与辐条、刹车盘；金属与橡胶材质；dusk 模式下灯是否点亮。方法：pedals、grips、low、front、back、top 机位与自定义近景。`,
  },
  {
    id: 'env',
    title: '环境与光影',
    focus: `审查环境、灯光与材质：天空、云、远山、中景草地与点缀、近景道路与草；主光方向与软阴影（主体在地面上的影子是否完整、柔和、无条纹无漏光）、环境光与补光、雾与大气透视；材质是否合理；主体与环境色调是否协调（深色牦牛在画面里是否足够醒目）；day 与 dusk 两套氛围；滚动是否无缝（把 state.distance 设到任意值再停住，对比距离为 0）；草地与路面在近处是否经得起看。方法：hero、side、ahead、landscape、aerial、ground、front34、rear34 机位，day 与 dusk。`,
  },
  {
    id: 'app',
    title: '交互、界面与运行',
    focus: `审查交互、界面与运行质量：OrbitControls（拖动旋转、滚轮缩放、右键平移、阻尼、不能钻到地面以下、平移范围受限）；机位按钮的切换动画与中断；速度滑块与键盘（↑↓、空格、1 到 5）；天色切换；暂停；界面文字（中文、无英文装饰、无 emoji）；手机视口（--w 390 --h 844）与大屏（--w 1920 --h 1080）下的布局；控制台错误与警告；性能（用 --eval 读 renderer.info 的 calls 与 triangles，并测 4 秒平均帧率）；约束合规（用 grep 确认没有 SVG、CanvasTexture、getContext('2d')、http 链接、import 语句）；单文件在 file:// 下直接打开是否完整可用。`,
  },
]

const FINDINGS_SCHEMA = {
  type: 'object',
  properties: {
    lens: { type: 'string' },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: '例如 YAK-1' },
          severity: { type: 'string', description: 'high、medium 或 low' },
          what: { type: 'string', description: '看到的现象，具体到部位与画面位置' },
          evidence: { type: 'string', description: '截图绝对路径，以及在哪张图哪个位置' },
          where: { type: 'string', description: '文件绝对路径加函数名或行号范围' },
          fix: { type: 'string', description: '具体改法，能直接照做' },
        },
        required: ['id', 'severity', 'what', 'evidence', 'where', 'fix'],
      },
    },
    summary: { type: 'string' },
  },
  required: ['lens', 'findings', 'summary'],
}

const reviewPrompt = (lens) => `你是审查者，视角是「${lens.title}」。

${CONTEXT}

任务：审查当前合成结果，找出真实存在、值得修的问题。只报你能用截图或代码证据支撑的问题，不要泛泛而谈；没有问题就少报。每条给出截图证据、代码位置和具体改法。

${lens.focus}

${NOTES}

步骤：
1. 合成一份私有副本：${ASSEMBLE} /tmp/review-${lens.id}.html
2. 截图并用 Read 看图（多轮）：
   ${SHOOT} /tmp/review-${lens.id}.html /tmp/review-${lens.id} --views side,front34,rear34,front,back,top,head,pedals,grips,low --phases 0,0.5
   ${SHOOT} /tmp/review-${lens.id}.html /tmp/review-${lens.id} --views side --sheet 12
   ${SHOOT} /tmp/review-${lens.id}.html /tmp/review-${lens.id}-dusk --views hero,front34,head,ahead --eval "window.__dbg.setMode('dusk')"
   按你的视角补充自定义机位与 --speed 0、--speed 8。
3. 读与你视角相关的代码（${HERO}、${ENV}、${ROOT}/src/main.html 之一或全部），确认问题在代码里的位置。
4. 用结构化输出返回缺陷清单。id 用 ${lens.id.toUpperCase()}-序号。`

const FIX_SCHEMA = {
  type: 'object',
  properties: {
    fixed: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          how: { type: 'string' },
          evidence: { type: 'string', description: '修完后能证明问题消失的截图绝对路径' },
        },
        required: ['id', 'how', 'evidence'],
      },
    },
    skipped: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, why: { type: 'string' } },
        required: ['id', 'why'],
      },
    },
    extraChanges: { type: 'array', items: { type: 'string' } },
    screenshots: { type: 'array', items: { type: 'string' } },
    notes: { type: 'string' },
  },
  required: ['fixed', 'skipped', 'extraChanges', 'screenshots', 'notes'],
}

const fixPrompt = (who, file, findings) => `你是修复者，负责${who}。

${CONTEXT}

下面是审查者提交的缺陷清单（JSON）：

${JSON.stringify(findings, null, 1)}

任务：逐条修改 ${file}，解决这些问题。要求：
- 先复现：合成私有副本 ${ASSEMBLE} /tmp/fix-${who}.html，截图确认问题存在。
- 修改后重新合成并截图，确认问题消失且没有引入新问题（破面、穿模、闪烁、控制台报错、比例走样）。
- high 与 medium 必须修；low 视情况修。不同意某条时不要改，在 skipped 里说明理由。
- 改动要收敛：只改与缺陷相关的部分，不要重写整个模块，不要顺手做与清单无关的重构。
- 保持接口与硬性约束不变；不修改 lib 与 tools。
- 修完后把 ${ROOT}/src/hero.js 与 ${ROOT}/src/env.js 各自保持可直接合成的状态。
- 用结构化输出返回：修了哪些、怎么修的、证据截图、跳过了哪些及原因。`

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

phase('Review')
log('开始 5 视角并行审查')
const reviews = (await parallel(LENSES.map((l) => () => run(reviewPrompt(l), { label: `review-${l.id}`, phase: 'Review', schema: FINDINGS_SCHEMA })))).filter(Boolean)
const all = reviews.flatMap((r) => r.findings.map((f) => ({ ...f, lens: r.lens })))
log(`审查完成，共 ${all.length} 条缺陷`)

const isEnvSide = (f) => /env\.js|main\.html/.test(f.where || '') || (f.lens === 'env') || (f.lens === 'app' && !/hero\.js/.test(f.where || ''))
const heroFindings = all.filter((f) => !isEnvSide(f))
const envFindings = all.filter(isEnvSide)

phase('Fix')
const fixes = (await parallel([
  () => run(fixPrompt('主体模块', HERO, heroFindings), { label: 'fix-hero', phase: 'Fix', schema: FIX_SCHEMA }),
  () => run(fixPrompt('环境模块与主模板', `${ENV} 与 ${ROOT}/src/main.html`, envFindings), { label: 'fix-env', phase: 'Fix', schema: FIX_SCHEMA }),
])).filter(Boolean)

phase('Verify')
const verifies = (await parallel(
  ['画面回归', '需求符合度', '运行质量'].map((k) => () => run(verifyPrompt(k), { label: `verify-${k}`, phase: 'Verify', schema: VERIFY_SCHEMA })),
)).filter(Boolean)

return { reviews, fixes, verifies }
