/* 生成《插件与桌宠交互逻辑及算法逻辑清单》Word 文档 */
const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  AlignmentType, LevelFormat, HeadingLevel, BorderStyle, WidthType, ShadingType,
  Header, Footer, PageNumber, VerticalAlign, TableOfContents, PageBreak,
} = require('docx');

const OUT = path.join(__dirname, '..', '..', 'docs', 'extension-pet-interaction.docx');

const FONT_CN = '微软雅黑';
const FONT_CODE = 'Consolas';
const CW = 9026; // A4 内容宽 (11906 - 1440*2)

const border = { style: BorderStyle.SINGLE, size: 1, color: 'C9D4E0' };
const borders = { top: border, bottom: border, left: border, right: border };
const CELL_MARGIN = { top: 70, bottom: 70, left: 110, right: 110 };

const HEAD_FILL = 'DCE6F1';
const ALT_FILL = 'F5F8FB';

function p(text, opts = {}) {
  const { bold = false, size = 21, color, font = FONT_CN, align, spacing, italics = false } = opts;
  return new Paragraph({
    alignment: align,
    spacing: spacing || { before: 40, after: 60, line: 300 },
    children: [new TextRun({ text, bold, size, color, font, italics })],
  });
}

function cellPara(text, o = {}) {
  return new Paragraph({
    spacing: { before: 20, after: 20, line: 260 },
    children: [new TextRun({
      text,
      bold: !!o.bold,
      size: o.size || 19,
      color: o.color,
      font: o.font || FONT_CN,
    })],
  });
}

function table(headerRow, rows, widths) {
  const total = widths.reduce((a, b) => a + b, 0);
  const w = widths.map((x) => Math.round((x / total) * CW));
  w[w.length - 1] += CW - w.reduce((a, b) => a + b, 0);

  const mkCell = (content, width, fill, bold) => new TableCell({
    borders,
    width: { size: width, type: WidthType.DXA },
    shading: fill ? { fill, type: ShadingType.CLEAR } : undefined,
    margins: CELL_MARGIN,
    verticalAlign: VerticalAlign.CENTER,
    children: Array.isArray(content)
      ? content
      : [cellPara(String(content), { bold, font: /^[\x20-\x7E\s]+$/.test(String(content)) ? FONT_CODE : FONT_CN })],
  });

  const trs = [new TableRow({
    tableHeader: true,
    children: headerRow.map((h, i) => mkCell(h, w[i], HEAD_FILL, true)),
  })];

  rows.forEach((r, ri) => {
    trs.push(new TableRow({
      children: r.map((c, i) => mkCell(c, w[i], ri % 2 === 1 ? ALT_FILL : undefined, false)),
    }));
  });

  return new Table({
    width: { size: CW, type: WidthType.DXA },
    columnWidths: w,
    rows: trs,
  });
}

function h1(t) {
  return new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 320, after: 160 }, children: [new TextRun({ text: t, font: FONT_CN, bold: true })] });
}
function h2(t) {
  return new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 120 }, children: [new TextRun({ text: t, font: FONT_CN, bold: true })] });
}
function h3(t) {
  return new Paragraph({ heading: HeadingLevel.HEADING_3, spacing: { before: 200, after: 100 }, children: [new TextRun({ text: t, font: FONT_CN, bold: true })] });
}
function bullet(text) {
  return new Paragraph({
    numbering: { reference: 'bullets', level: 0 },
    spacing: { before: 20, after: 40, line: 280 },
    children: [new TextRun({ text, font: FONT_CN, size: 20 })],
  });
}
function code(text) {
  const lines = String(text).split('\n');
  const runs = lines.map((ln, i) => new TextRun({
    text: ln,
    font: FONT_CODE,
    size: 18,
    break: i === 0 ? 0 : 1,
  }));
  return new Paragraph({
    spacing: { before: 60, after: 60, line: 260 },
    shading: { fill: 'F3F5F7', type: ShadingType.CLEAR },
    indent: { left: 220 },
    children: runs,
  });
}
function spacer(h = 100) {
  return new Paragraph({ spacing: { before: 0, after: h }, children: [] });
}

/* ---------------- 内容 ---------------- */

const flowLines = [
  '浏览器工单页',
  '  │  content.js（手动框选正文） / auto.js（全页自动扫描）',
  '  ▼',
  'browser-extension（background 代理 / 配对 / 去重）',
  '  │  POST http://127.0.0.1:8765/api/risk/analyze    Authorization: Bearer <pairingToken>',
  '  ▼',
  'Electron 本机桥接 startBridge()   Host 白名单 + 拒绝 Origin + Bearer Token 三重校验',
  '  │  去重 → prepareText → classify() → 算法执行 → validateResult',
  '  ▼',
  '算法层   localAnalyze | customAnalyze | analyzeAPI',
  '  │  setCurrent(status) → emit() 广播 state',
  '  ▼',
  '桌宠窗口 Vue   renderRisk()（气泡文案 / 场景 / 动作 clip / 粒子特效）',
  '  +  主进程 speakLevel()（PowerShell 中文语音播报）',
  '  +  成长系统 noteWork()（+8 XP）→ 升级 celebrate()',
];

const A1 = [
  ['权限与注入', 'manifest.json 申请 storage / scripting / activeTab 等权限；content_scripts 注册 auto.js 为静态注入脚本', 'browser-extension/manifest.json'],
  ['自动扫描链路', 'auto.js 拉取 risk-keywords.json → 构建正则 → scan() 扫描全页可见文字 → 命中句打 .rp-mark 高亮', 'auto.js L23-29、L60-103、L155-166'],
  ['精确正文链路', 'content.js 由用户手动框选工单正文区域，作为 current_ticket_text_only 上报', 'browser-extension/content.js'],
  ['去噪与上限', 'selectorFor() 过滤导航/广告等噪声节点；snapshot() 提取可见文本；总长截断至 24000 字', 'auto.js L23-29、L102'],
  ['配对流程', 'config() 发现 desktopToken 为空 → GET /api/pair 取回 token → 存入 storage.local', 'background.js L18-37；src/main.js L634-637'],
  ['上报报文', '{ticket:{text, coverage, tabId, generation, identity}}；coverage 区分 visible_page_text 与 current_ticket_text_only', 'background.js L46-61'],
  ['鉴权与超时', '请求携带 Bearer 头；AbortController 设 21000ms 超时', 'background.js L70、L124-148'],
  ['去重机制', '插件端 generation（时间戳）+ lastText 比对；工单切换时发 CLEAR_PAGE → POST /api/risk/clear', 'auto.js L121-148、L46-58；background.js L106-113'],
  ['站点开关', 'popup 中启用站点 → ENABLE_SITE 消息 → 动态注册 content script', 'popup.js L28-45；background.js L39-45、L151-158'],
  ['关键词库用途', 'risk-keywords.json 仅用于前端高亮标记，不参与风险等级判定', 'browser-extension/risk-keywords.json'],
];

const A2 = [
  ['轻量扩展', 'keyword-extension 只做「关键词框选 + 页面内桌宠」渲染，不与本机桥接通信、不上报风险数据', 'keyword-extension/src/content.js、src/pet.js'],
  ['素材来源', '桌宠身体素材与 keyword-extension/assets/pet-body.png 同源（已删除仓库内重复文件）', 'keyword-extension/assets/pet-body.png'],
];

const B = [
  ['监听地址', 'node:http 监听 127.0.0.1:8765（端口可通过环境变量 RISKPET_PORT 覆盖）', 'src/main.js L623-666'],
  ['路由集合', '/api/pair（配对取 token）、/api/risk/analyze（上报识别）、/api/risk/clear（清理当前结果）', 'src/main.js L623-666'],
  ['鉴权一：Host', 'Host 头白名单，仅允许 127.0.0.1:8765 与 localhost', 'src/main.js L627-642'],
  ['鉴权二：Origin', '拒绝任何 http(s) Origin 请求，只放行扩展 origin 或无 Origin 请求', 'src/main.js L627-642'],
  ['鉴权三：Token', 'pairingToken 通过 Bearer 头传递，使用 timingSafeEqual 定长比较防时序侧信道', 'src/main.js L627-642'],
  ['请求体限制', 'bodyOf() 要求 Content-Type 为 JSON，且长度 ≤ 150000 字节', 'src/main.js L562-572'],
  ['入参校验', 'prepareText() 校验非空且 ≤ 24000 字；sourceOf() 取出 tab / generation / label', 'shared/core.js L9-13；src/main.js L573-578、L589-590'],
  ['请求去重', 'latest[tab] < generation 判定为过期请求，直接返回 409 作废', 'src/main.js L591-592'],
  ['规则来源分发', 'classify() 决定走 local（内置 36 条）/ custom（自定义规则库）/ api（外部接口）', 'src/main.js L579-585、L184-187'],
  ['状态广播', 'setCurrent() 更新 current 并 emit() 推送 state 事件；桌宠显示/隐藏另走 pet-visibility 事件', 'src/main.js L233-236、L241-253'],
  ['语音播报', 'speakLevel(level) 按等级输出三句文案，调用 PowerShell System.Speech 中文女声朗读', 'src/main.js L248、L259-283'],
  ['结果清理', '/api/risk/clear 作废旧结果、停止语音播报并将状态置为 idle', 'src/main.js L613-622'],
];

const C = [
  ['localAnalyze', '本地规则引擎：分句 → 正则规则族匹配（轻生 / 曝光 / 投诉 / 上门 / 未成年等）→ 否定式排除 → missing 规则 → 取最高等级（不累加）', 'shared/core.js L14-89'],
  ['customAnalyze', '自定义规则库关键词命中判定，支持导入 JSON / CSV / Markdown / docx', 'shared/core.js L90-104；src/rules.js L154-178'],
  ['analyzeAPI', '外部接口模式：组装提示词 → 适配 custom 与 openai 双协议 → 提示词注入防护', 'shared/api.js L11-36'],
  ['validateResult', '结果二次校验（9 项）：防编造原文（引用句必须真实存在于原文）、等级一致性、字段完整性等', 'shared/api.js'],
  ['规则库', 'shared/rules.json 共 36 条规则（R01–R36）以及 C01–C04 未决项', 'shared/rules.json'],
  ['双份一致性', 'tests/shared-sync.test.mjs 校验 shared/ 与 browser-extension/ 中的副本一致，防止规则漂移', 'tests/shared-sync.test.mjs'],
  ['外部调用兜底', '外部 API 调用设置 20s 超时，超时后回退本地规则判定', 'src/main.js L599-603'],
];

const D = [
  ['风险渲染', 'renderRisk() 按 current 切换气泡文案、场景 class 与状态 pill', 'src/vue/pet/usePetRuntime.js L184-224'],
  ['动作映射', 'scanning → look；tier3 → alert；tier2 → salute；tier1 → look', 'src/vue/pet/usePetRuntime.js L138-154'],
  ['粒子特效', '扫描阶段播放 scan 粒子、结果阶段播放 tierN 粒子；prefers-reduced-motion 时降级', 'src/vue/pet/usePetRuntime.js L197-214'],
  ['语音播报', '主进程 speakLevel(level) 按等级播报中文语音', 'src/main.js L259-283'],
  ['成长结算', 'noteWork()：+8 XP、bond +0.4；等级公式 xpForLevel(L) = 60 + (L-1) * 40；上限 MAX_LEVEL = 20', 'src/growth.js L262-279'],
  ['每日上限', 'work 每日 12 次、xp 每日 200 点，防止刷分', 'src/growth.js'],
  ['徽章与庆祝', '徽章显示 Lv.N + 阶段 + XP%；升级时触发 celebrate() 动画', 'src/vue/pet/usePetRuntime.js L226-248、L265-276'],
  ['互动门槛', 'ACTIONS：feed 45s/+10XP、pet 20s/+5XP、play 90s/+12XP（需精力 ≥ 20）', 'src/growth.js L21-40、L213-260'],
];

const SEQ = [
  ['1', '桌宠启动 startBridge()，监听 127.0.0.1:8765，生成或沿用 pairingToken', 'src/main.js L623-666、L99-100'],
  ['2', '插件 config() 发现 desktopToken 为空 → GET /api/pair 取回 token 并存入 storage.local', 'background.js L18-37；src/main.js L634-637'],
  ['3', '用户在工单页启用扩展 → popup 下发 ENABLE_SITE → 动态注册 content.js', 'popup.js L28-45；background.js L39-45、L151-158'],
  ['4', 'auto.js 启动：拉取 risk-keywords.json、构建正则、scan() 扫描并高亮 .rp-mark', 'auto.js L23-29、L60-103、L155-166'],
  ['5', '收集命中句 → scheduleAnalyze() 截断 24000 字 + 1100ms debounce', 'auto.js L102、L105-110'],
  ['6', 'runAnalyze() 发 ANALYZE_RISK_TEXT 消息，携带 generation: Date.now()', 'auto.js L121-148'],
  ['7', '后台 route() 校验来源为顶层 frame、读取配置、启动 AbortController 21s 超时', 'background.js L70、L124-148'],
  ['8', 'desktopRequest() POST /api/risk/analyze，携带 Bearer token，body 为 {ticket:{text, coverage, tabId, generation, identity}}', 'background.js L46-61、L134-137'],
  ['9', '桥接校验 Host / Origin / Bearer；bodyOf() 限制 150000 字节并要求 JSON', 'src/main.js L562-572、L627-642'],
  ['10', 'prepareText() 校验非空且 ≤ 24000 字；sourceOf() 取出 tab / generation / label', 'shared/core.js L9-13；src/main.js L573-578、L589-590'],
  ['11', '去重：latest[tab] < generation 判定旧请求，返回 409 作废', 'src/main.js L591-592'],
  ['12', 'setCurrent(status: scanning) → 桌宠气泡变「正在看工单」、动作 look、粒子 scan', 'src/main.js L241-253、L593；usePetRuntime.js L192、L197-214'],
  ['13', 'classify() 选择规则来源：local（内置 36 条）/ custom（自定义库）/ api（外部接口）', 'src/main.js L579-585'],
  ['14', '算法执行：localAnalyze 分句+正则+missing ／ customAnalyze 关键词命中 ／ analyzeAPI 提示词 + validateResult 防编造', 'shared/core.js L14-104；src/rules.js L154-178；shared/api.js L11-36'],
  ['15', '二次校验 generation 未被切换 → noteWork()（+8 XP）→ setCurrent(status: result)', 'src/main.js L599-603；src/growth.js L262-279'],
  ['16', 'emit() 广播 state；桌宠 renderRisk() 切换气泡、场景 class、动作 clip（3→alert、2→salute、1→look）与 tierN 粒子', 'src/main.js L233-236；usePetRuntime.js L138-154、L184-224'],
  ['17', '主进程 speakLevel(level) 播报等级语音；徽章更新 Lv.N + 阶段 + XP%，升级则 celebrate()', 'src/main.js L248、L259-283；usePetRuntime.js L226-248、L265-276'],
  ['18', '插件侧回包：badge 显示「疑似 X 级风险 · N 处」，点击定位首个 .rp-mark；工单切换时 CLEAR_PAGE → /api/risk/clear 停语音并置 idle', 'auto.js L46-58、L135-140；background.js L106-113；src/main.js L613-622'],
];

/* ---------------- 文档组装 ---------------- */

const children = [];

children.push(new Paragraph({
  spacing: { before: 0, after: 80 },
  alignment: AlignmentType.CENTER,
  children: [new TextRun({ text: '工单风险桌宠', font: FONT_CN, bold: true, size: 40, color: '1F3864' })],
}));
children.push(new Paragraph({
  spacing: { before: 0, after: 60 },
  alignment: AlignmentType.CENTER,
  children: [new TextRun({ text: '插件与桌宠交互逻辑及算法逻辑清单', font: FONT_CN, bold: true, size: 30, color: '2E75B6' })],
}));
children.push(new Paragraph({
  spacing: { before: 0, after: 300 },
  alignment: AlignmentType.CENTER,
  children: [new TextRun({ text: '基于仓库当前代码静态梳理　·　2026-12-03', font: FONT_CN, size: 19, color: '7F7F7F' })],
}));

children.push(h1('目录'));
children.push(new TableOfContents('目录', { hyperlink: true, headingStyleRange: '1-3' }));
children.push(p('提示：目录为 Word 域，若未显示页码，可全选（Ctrl+A）后按 F9 更新域。', { size: 18, color: '7F7F7F', italics: true }));
children.push(new Paragraph({ children: [new PageBreak()] }));

children.push(h1('一、总览链路'));
children.push(p('浏览器扩展负责采集工单文本并上报，本机 Electron 桥接服务完成鉴权与调度，算法层给出风险等级，桌宠窗口呈现气泡、动画、语音与成长反馈。整体为「本地优先」架构，无独立后端目录，HTTP 桥接内嵌于 src/main.js 的 startBridge()。'));
children.push(code(flowLines.join('\n')));
children.push(spacer(120));

children.push(h1('二、插件侧'));
children.push(h2('2.1 browser-extension（主扩展：识别 + 上报）'));
children.push(table(['项', '说明', '位置'], A1, [1700, 4500, 2826]));
children.push(spacer(120));
children.push(h2('2.2 keyword-extension（轻量扩展）'));
children.push(table(['项', '说明', '位置'], A2, [1700, 4500, 2826]));
children.push(spacer(120));

children.push(h1('三、本机桥接（src/main.js / startBridge）'));
children.push(p('桥接服务基于 node:http 实现，固定监听 127.0.0.1:8765（可用 RISKPET_PORT 覆盖），对外仅暴露三个路由，并实施 Host、Origin、Token 三重校验。'));
children.push(table(['项', '说明', '位置'], B, [1700, 4500, 2826]));
children.push(spacer(120));

children.push(h1('四、算法层'));
children.push(p('风险等级判定有三条可选路径，由 classify() 与 activeRules() 共同决定规则来源；外部接口结果必须再经 validateResult 校验，防止模型编造原文。'));
children.push(table(['算法 / 机制', '逻辑说明', '位置'], C, [1700, 4500, 2826]));
children.push(spacer(120));

children.push(h1('五、桌宠端反馈'));
children.push(table(['项', '说明', '位置'], D, [1700, 4500, 2826]));
children.push(spacer(120));

children.push(new Paragraph({ children: [new PageBreak()] }));
children.push(h1('六、端到端时序清单（18 步）'));
children.push(p('自插件采集至桌宠反馈的完整调用顺序如下：'));
children.push(table(['#', '步骤', '位置'], SEQ, [520, 5500, 3006]));
children.push(spacer(140));

children.push(h1('七、多路径设计要点'));
children.push(h2('7.1 正文采集双路'));
children.push(bullet('content.js：用户手动框选正文区域，精确但需要一次配置，coverage 为 current_ticket_text_only。'));
children.push(bullet('auto.js：全页可见文字自动扫描，粗糙但零配置，coverage 为 visible_page_text。'));
children.push(bullet('桌宠设置页文案按后者描述：「插件会自动扫描页面、框出风险词并同步给桌宠，不需要再选择正文区域」（src/vue/settings/components/ConnectView.vue L16）。'));
children.push(bullet('两种 coverage 会原样转发给外部 API，影响提示词与判级口径（shared/api.js L17、L19）。'));
children.push(spacer(80));
children.push(h2('7.2 规则来源三路'));
children.push(bullet('内置 36 条规则：shared/rules.json。'));
children.push(bullet('导入的自定义规则库：src/rules.js，支持 JSON / CSV / Markdown / docx。'));
children.push(bullet('外部 API：shared/api.js，适配 custom 与 openai 双协议。'));
children.push(bullet('activeRules()（src/main.js L184-187）与 classify()（L579-585）共同决定实际生效规则；接口模式下 catalog.riskRules 随 ruleMode 切换，这是「接口模式 + 自定义规则」可组合的关键点。'));

const doc = new Document({
  creator: 'CodeBuddy',
  title: '插件与桌宠交互逻辑及算法逻辑清单',
  description: '工单风险桌宠 · 交互链路与算法逻辑梳理',
  styles: {
    default: { document: { run: { font: FONT_CN, size: 21 }, paragraph: { spacing: { line: 300 } } } },
    paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { size: 30, bold: true, font: FONT_CN, color: '1F3864' },
        paragraph: { spacing: { before: 320, after: 160 }, outlineLevel: 0 } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { size: 25, bold: true, font: FONT_CN, color: '2E75B6' },
        paragraph: { spacing: { before: 240, after: 120 }, outlineLevel: 1 } },
      { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { size: 22, bold: true, font: FONT_CN, color: '404040' },
        paragraph: { spacing: { before: 200, after: 100 }, outlineLevel: 2 } },
    ],
  },
  numbering: {
    config: [{
      reference: 'bullets',
      levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 520, hanging: 260 } } } }],
    }],
  },
  sections: [{
    properties: {
      page: {
        size: { width: 11906, height: 16838 },
        margin: { top: 1240, right: 1440, bottom: 1240, left: 1440 },
      },
    },
    headers: {
      default: new Header({
        children: [new Paragraph({
          alignment: AlignmentType.RIGHT,
          border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'D9E2EC', space: 1 } },
          children: [new TextRun({ text: '工单风险桌宠 · 插件与桌宠交互逻辑及算法逻辑清单', font: FONT_CN, size: 16, color: '7F7F7F' })],
        })],
      }),
    },
    footers: {
      default: new Footer({
        children: [new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({ text: '第 ', font: FONT_CN, size: 16, color: '7F7F7F' }),
            new TextRun({ children: [PageNumber.CURRENT], font: FONT_CN, size: 16, color: '7F7F7F' }),
            new TextRun({ text: ' 页 / 共 ', font: FONT_CN, size: 16, color: '7F7F7F' }),
            new TextRun({ children: [PageNumber.TOTAL_PAGES], font: FONT_CN, size: 16, color: '7F7F7F' }),
            new TextRun({ text: ' 页', font: FONT_CN, size: 16, color: '7F7F7F' }),
          ],
        })],
      }),
    },
    children,
  }],
});

Packer.toBuffer(doc).then((buf) => {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, buf);
  console.log('OK ->', OUT, (buf.length / 1024).toFixed(1) + ' KB');
}).catch((e) => { console.error('FAIL', e); process.exit(1); });
