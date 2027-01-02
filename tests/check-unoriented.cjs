/* check-unoriented.cjs — 无定向导线（r=1）与单端定向附合导线（r=2）独立回归测试（零依赖 DOM 桩）
   覆盖点（共 6 组、42 条断言）：
   1) 算例 1：无定向 3-4-5 直角折线（Helmert 近似精确还原 P1=(1300,2000) vs 排错 Bowditch；左右角对称；严密 r=1 真值与 σ0/mP_prior）
   2) 算例 2：旋转 45° 三边折线（近似 θ=45°/k=0.9999/P1/P2 + 严密 r=1 真值）与直伸无定向测角粗差盲区（f≈0.56 mm 但横向偏 -388 mm，仍常驻警示绝无角度绿灯）
   3) 算例 3：单端定向 Z 形 3 角 3 边（近似 Bowditch fx=+0.0200/P1/P2；严密 r=2 vS/vβ/σ0/mP 真值）
   4) 斜距（竖直角/天顶距）、10^8 大坐标平移精度、无损 JSON 及全部奇异/异常拦截（起终点重合、假定弦长≈0、边数不足、start 末行误填连接角、180° 填反告警、NaN/负边长）
   5) U1 界面联动与常驻警示（#orientModeFld/#a0Fld/#azBox/#endA0Fld/#unorientedWarn/#azMode/首行角置灰、#loadDemo 四组合、限差区无角度绿灯且有 warn、严密 #rigSummary 极小 r 警示）
   6) 导出/打印/持久化往返（buildExportRows、resultTSV、打印标题、localStorage 刷新恢复、工程导出→新实例导入往返、旧存档缺 orientMode 零回归） */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const htmlPath = path.join(__dirname, '..', '支导线计算器.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
if (scripts.length < 2) {
  console.error('未找到两段 <script>');
  process.exit(1);
}

let pass = 0, fail = 0;
function t(name, cond, detail) {
  if (cond) {
    pass++;
    console.log('PASS ' + name);
  } else {
    fail++;
    console.log('FAIL ' + name + (detail === undefined ? '' : '  << ' + JSON.stringify(detail)));
  }
}
function near(a, b, tol) { return typeof a === 'number' && isFinite(a) && Math.abs(a - b) <= tol; }

/* ---- 加载核心纯函数 ---- */
const coreSandbox = { globalThis: null, console, Math, Number, String, Array, Object, Boolean, RegExp, Date, JSON, Float64Array, isFinite, isNaN, parseInt, parseFloat };
coreSandbox.globalThis = coreSandbox;
vm.runInNewContext(scripts[0], coreSandbox);
const C = coreSandbox.TraverseCore;

/* ================= 1. 算例 1：无定向 3-4-5 直角折线（r=1） ================= */
const ex1Left = C.computeUnorientedTraverse({
  orientMode: 'none', x0: 1000, y0: 2000, endX: 1300, endY: 2400,
  angleType: 'left', distType: 'horizontal', adjMethod: 'approx',
  rows: [
    { id: 'A', beta: null, dist: 300.03 },
    { id: 'P1', beta: 270, dist: 400.04 }
  ]
});
t('1.1 无定向 3-4-5 Helmert 近似 ok 与无 Wβ', ex1Left.ok === true && ex1Left.wBeta === null && ex1Left.WbetaSec === null && ex1Left.dof === 1, ex1Left);
t('1.2 Helmert 精确还原 P1=(1300,2000)（非错误 Bowditch 偏 24.2mm）',
  near(ex1Left.rows[1].x, 1300, 1e-6) && near(ex1Left.rows[1].y, 2000, 1e-6) &&
  near(ex1Left.endX, 1300, 1e-6) && near(ex1Left.endY, 2400, 1e-6),
  { p1: [ex1Left.rows[1].x, ex1Left.rows[1].y], end: [ex1Left.endX, ex1Left.endY] });
t('1.3 3-4-5 参数：theta=0°, k=500/500.05, f=0.0500 m',
  near(ex1Left.theta, 0, 1e-7) && near(ex1Left.kScale, 500 / 500.05, 1e-9) && near(ex1Left.f, 0.05, 1e-6),
  { theta: ex1Left.theta, k: ex1Left.kScale, f: ex1Left.f });

const ex1Right = C.computeUnorientedTraverse({
  orientMode: 'none', x0: 1000, y0: 2000, endX: 1300, endY: 2400,
  angleType: 'right', distType: 'horizontal', adjMethod: 'approx',
  rows: [
    { id: 'A', beta: null, dist: 300.03 },
    { id: 'P1', beta: 90, dist: 400.04 }
  ]
});
t('1.4 左右角对称：left 270° 与 right 90° 坐标/方位角一致',
  ex1Right.ok && near(ex1Right.rows[1].x, ex1Left.rows[1].x, 1e-9) &&
  near(ex1Right.rows[1].y, ex1Left.rows[1].y, 1e-9) && near(ex1Right.theta, ex1Left.theta, 1e-9),
  { left: ex1Left.rows[1], right: ex1Right.rows[1] });

const ex1Rig = C.computeUnorientedTraverse({
  orientMode: 'none', x0: 1000, y0: 2000, endX: 1300, endY: 2400,
  angleType: 'left', distType: 'horizontal', adjMethod: 'rigorous',
  mBeta: 2.5, mSa: 2, mSb: 0,
  rows: [
    { id: 'A', beta: null, dist: 300.03 },
    { id: 'P1', beta: 270, dist: 400.04 }
  ]
});
t('1.5 3-4-5 严密平差 r=1 坐标与残差真值对拍',
  ex1Rig.ok && ex1Rig.rigorous.r === 1 &&
  near(ex1Rig.rows[1].x, 1300.0204, 5e-4) && near(ex1Rig.rows[1].y, 1999.9728, 5e-4) &&
  near(ex1Rig.rows[1].vBeta, 29.18, 0.15) &&
  near(ex1Rig.rows[0].vDist * 1000, -9.63, 0.15) && near(ex1Rig.rows[1].vDist * 1000, -12.84, 0.15) &&
  near(ex1Rig.rigorous.sigma0, 14.1629, 0.05),
  { p1: [ex1Rig.rows[1].x, ex1Rig.rows[1].y], vB: ex1Rig.rows[1].vBeta, vS: [ex1Rig.rows[0].vDist * 1000, ex1Rig.rows[1].vDist * 1000], s0: ex1Rig.rigorous && ex1Rig.rigorous.sigma0 });
t('1.6 3-4-5 严密平差精度评定含先验 mP_prior 与后验 mP',
  ex1Rig.rigorous.points.length === 1 && ex1Rig.rigorous.points[0].mP_prior > 0 && ex1Rig.rigorous.points[0].mP > 0,
  ex1Rig.rigorous.points);

/* ================= 2. 算例 2：旋转 45° 三边折线 + 直伸盲区 ================= */
const ex2Approx = C.computeUnorientedTraverse({
  orientMode: 'none', x0: 5000, y0: 8000, endX: 5200, endY: 8200,
  angleType: 'left', distType: 'horizontal', adjMethod: 'approx',
  rows: [
    { id: 'A', beta: null, dist: 141.4355 },
    { id: 'P1', beta: 135, dist: 100.0100 },
    { id: 'P2', beta: 270, dist: 100.0100 }
  ]
});
t('2.1 旋转 45° 三边折线 Helmert 近似真值（θ=45°, k≈0.9999, P1/P2）',
  ex2Approx.ok && near(ex2Approx.theta, 45, 5e-4) && near(ex2Approx.kScale, 0.9999, 2e-5) &&
  near(ex2Approx.rows[1].x, 5100, 5e-4) && near(ex2Approx.rows[1].y, 8100, 5e-4) &&
  near(ex2Approx.rows[2].x, 5200, 5e-4) && near(ex2Approx.rows[2].y, 8100, 5e-4),
  { theta: ex2Approx.theta, k: ex2Approx.kScale, p1: [ex2Approx.rows[1].x, ex2Approx.rows[1].y], p2: [ex2Approx.rows[2].x, ex2Approx.rows[2].y] });

const ex2Right = C.computeUnorientedTraverse({
  orientMode: 'none', x0: 5000, y0: 8000, endX: 5200, endY: 8200,
  angleType: 'right', distType: 'horizontal', adjMethod: 'approx',
  rows: [
    { id: 'A', beta: null, dist: 141.4355 },
    { id: 'P1', beta: 225, dist: 100.0100 },
    { id: 'P2', beta: 90, dist: 100.0100 }
  ]
});
t('2.2 旋转 45° 三边折线左右角对称一致',
  ex2Right.ok && near(ex2Right.rows[1].x, ex2Approx.rows[1].x, 1e-8) && near(ex2Right.rows[2].y, ex2Approx.rows[2].y, 1e-8));

const ex2Rig = C.computeUnorientedTraverse({
  orientMode: 'none', x0: 5000, y0: 8000, endX: 5200, endY: 8200,
  angleType: 'left', distType: 'horizontal', adjMethod: 'rigorous',
  mBeta: 2.5, mSa: 2, mSb: 0,
  rows: [
    { id: 'A', beta: null, dist: 141.4355 },
    { id: 'P1', beta: 135, dist: 100.0100 },
    { id: 'P2', beta: 270, dist: 100.0100 }
  ]
});
t('2.3 旋转 45° 三边折线严密 r=1 真值对拍',
  ex2Rig.ok && ex2Rig.rigorous.r === 1 &&
  near(ex2Rig.rows[1].x, 5100.0017, 6e-4) && near(ex2Rig.rows[1].y, 8100.0000, 6e-4) &&
  near(ex2Rig.rows[2].x, 5200.0025, 6e-4) && near(ex2Rig.rows[2].y, 8099.9992, 6e-4) &&
  near(ex2Rig.rows[1].vBeta, 0, 0.2) && near(ex2Rig.rows[2].vBeta, 6.94, 0.25) &&
  near(ex2Rig.rows[0].vDist * 1000, -12.95, 0.35),
  { p1: [ex2Rig.rows[1].x, ex2Rig.rows[1].y], p2: [ex2Rig.rows[2].x, ex2Rig.rows[2].y], vB: [ex2Rig.rows[1].vBeta, ex2Rig.rows[2].vBeta], vS0: ex2Rig.rows[0].vDist * 1000 });

const ex2Blind = C.computeUnorientedTraverse({
  orientMode: 'none', x0: 0, y0: 0, endX: 600, endY: 0,
  angleType: 'left', distType: 'horizontal', adjMethod: 'approx',
  rows: [
    { id: 'A', beta: null, dist: 200 },
    { id: 'P1', beta: 180 + 10 / 60, dist: 200 },
    { id: 'P2', beta: 180, dist: 200 }
  ]
});
t('2.4 直伸无定向 +10′ 粗差盲区：f 仅 ~0.56 mm 但 P1 横向已偏 ~-388 mm',
  ex2Blind.ok && ex2Blind.f < 0.001 && Math.abs(ex2Blind.rows[1].y + 0.3879) < 0.005,
  { f: ex2Blind.f, p1y: ex2Blind.rows[1].y });

/* ================= 3. 算例 3：单端定向 Z 形 3 角 3 边（r=2） ================= */
const ex3Approx = C.computeUnorientedTraverse({
  orientMode: 'start', x0: 0, y0: 0, alpha01: 180, endX: 400, endY: 150,
  angleType: 'left', distType: 'horizontal', adjMethod: 'approx',
  rows: [
    { id: 'A', beta: 180, dist: 200.02 },
    { id: 'P1', beta: 270, dist: 150 },
    { id: 'P2', beta: 90, dist: 200 }
  ]
});
t('3.1 单端定向 Z 形 Bowditch 近似真值（fx=+0.0200, fy=0, P1/P2）',
  ex3Approx.ok && ex3Approx.wBeta === null && ex3Approx.dof === 2 &&
  near(ex3Approx.fx, 0.02, 1e-9) && near(ex3Approx.fy, 0, 1e-9) && near(ex3Approx.f, 0.02, 1e-9) &&
  near(ex3Approx.rows[1].x, 200.0127, 2e-4) && near(ex3Approx.rows[1].y, 0, 1e-6) &&
  near(ex3Approx.rows[2].x, 200.0073, 2e-4) && near(ex3Approx.rows[2].y, 150, 1e-6) &&
  near(ex3Approx.endX, 400, 1e-6) && near(ex3Approx.endY, 150, 1e-6),
  { fx: ex3Approx.fx, p1: [ex3Approx.rows[1].x, ex3Approx.rows[1].y], p2: [ex3Approx.rows[2].x, ex3Approx.rows[2].y] });

const ex3Rig = C.computeUnorientedTraverse({
  orientMode: 'start', x0: 0, y0: 0, alpha01: 180, endX: 400, endY: 150,
  angleType: 'left', distType: 'horizontal', adjMethod: 'rigorous',
  mBeta: 2.0, mSa: 10, mSb: 0,
  rows: [
    { id: 'A', beta: 180, dist: 200.02 },
    { id: 'P1', beta: 270, dist: 150 },
    { id: 'P2', beta: 90, dist: 200 }
  ]
});
t('3.2 单端定向 Z 形严密 r=2 坐标、vS、vβ、σ0 真值对拍',
  ex3Rig.ok && ex3Rig.rigorous.r === 2 &&
  near(ex3Rig.rows[1].x, 200.0102, 3e-4) && near(ex3Rig.rows[1].y, 0.0002, 3e-4) &&
  near(ex3Rig.rows[2].x, 200.0098, 3e-4) && near(ex3Rig.rows[2].y, 149.9995, 3e-4) &&
  near(ex3Rig.rows[0].vDist * 1000, -9.82, 0.15) && near(ex3Rig.rows[1].vDist * 1000, -0.68, 0.15) && near(ex3Rig.rows[2].vDist * 1000, -9.82, 0.15) &&
  near(ex3Rig.rows[0].vBeta, 0.23, 0.08) && near(ex3Rig.rows[1].vBeta, 0.26, 0.08) && near(ex3Rig.rows[2].vBeta, -0.03, 0.08) &&
  near(ex3Rig.rigorous.sigma0, 0.9910, 0.02),
  { p1: [ex3Rig.rows[1].x, ex3Rig.rows[1].y], p2: [ex3Rig.rows[2].x, ex3Rig.rows[2].y], vS: ex3Rig.rows.map(r => +(r.vDist * 1000).toFixed(2)), vB: ex3Rig.rows.map(r => +r.vBeta.toFixed(2)), s0: ex3Rig.rigorous && ex3Rig.rigorous.sigma0 });

/* ================= 4. 斜距、大坐标、无损 JSON 与奇异/异常边界 ================= */
const slopeV = C.computeUnorientedTraverse({
  orientMode: 'none', x0: 1000, y0: 2000, endX: 1300, endY: 2400,
  angleType: 'left', distType: 'slope', vangleType: 'vangle', adjMethod: 'approx',
  rows: [
    { id: 'A', beta: null, dist: 300.03 / Math.cos(30 * Math.PI / 180), vangle: 30, vRaw: '30 00 00' },
    { id: 'P1', beta: 270, dist: 400.04 / Math.cos(20 * Math.PI / 180), vangle: -20, vRaw: '-20 00 00' }
  ]
});
const slopeZ = C.computeUnorientedTraverse({
  orientMode: 'none', x0: 1000, y0: 2000, endX: 1300, endY: 2400,
  angleType: 'left', distType: 'slope', vangleType: 'zenith', adjMethod: 'approx',
  rows: [
    { id: 'A', beta: null, dist: 300.03 / Math.cos(30 * Math.PI / 180), vangle: 60, vRaw: '60 00 00' },
    { id: 'P1', beta: 270, dist: 400.04 / Math.cos(20 * Math.PI / 180), vangle: 110, vRaw: '110 00 00' }
  ]
});
t('4.1 斜距竖直角与天顶距改平后与平距 3-4-5 精确一致',
  slopeV.ok && slopeZ.ok &&
  near(slopeV.rows[1].x, 1300, 1e-6) && near(slopeV.rows[1].y, 2000, 1e-6) &&
  near(slopeZ.rows[1].x, 1300, 1e-6) && near(slopeZ.rows[1].y, 2000, 1e-6));

const bigCoord = C.computeUnorientedTraverse({
  orientMode: 'none', x0: 1e8 + 1000, y0: 1e8 + 2000, endX: 1e8 + 1300, endY: 1e8 + 2400,
  angleType: 'left', distType: 'horizontal', adjMethod: 'approx',
  rows: [
    { id: 'A', beta: null, dist: 300.03 },
    { id: 'P1', beta: 270, dist: 400.04 }
  ]
});
t('4.2 10^8 级大坐标平移精度误差 < 1e-6 m',
  bigCoord.ok && near(bigCoord.rows[1].x - 1e8, 1300, 1e-6) && near(bigCoord.rows[1].y - 1e8, 2000, 1e-6));

const errSamePts = C.computeUnorientedTraverse({
  orientMode: 'none', x0: 100, y0: 200, endX: 100, endY: 200,
  angleType: 'left', distType: 'horizontal',
  rows: [{ id: 'A', beta: null, dist: 100 }, { id: 'P1', beta: 90, dist: 100 }]
});
t('4.3 起终点重合拦截报错', !errSamePts.ok && /重合/.test(errSamePts.errors[0].text), errSamePts.errors);

const errZeroChord = C.computeUnorientedTraverse({
  orientMode: 'none', x0: 0, y0: 0, endX: 100, endY: 0,
  angleType: 'left', distType: 'horizontal',
  rows: [{ id: 'A', beta: null, dist: 100 }, { id: 'P1', beta: 0, dist: 100 }]
});
t('4.4 假定折线首尾重合（L\'≈0）除零奇异拦截', !errZeroChord.ok && /趋近于 0/.test(errZeroChord.errors[0].text), errZeroChord.errors);

const errFewEdges = C.computeUnorientedTraverse({
  orientMode: 'none', x0: 0, y0: 0, endX: 100, endY: 0,
  angleType: 'left', distType: 'horizontal',
  rows: [{ id: 'A', beta: null, dist: 100 }]
});
t('4.5 无定向少于 2 条边拦截', !errFewEdges.ok && /至少需要 2 条边/.test(errFewEdges.errors[0].text), errFewEdges.errors);

const errRig1Edge = C.computeUnorientedTraverse({
  orientMode: 'start', x0: 0, y0: 0, alpha01: 180, endX: 100, endY: 0,
  angleType: 'left', distType: 'horizontal', adjMethod: 'rigorous',
  mBeta: 2, mSa: 2, mSb: 0,
  rows: [{ id: 'A', beta: 180, dist: 100 }]
});
t('4.6 单端定向仅 1 边严密平差报无待定点', !errRig1Edge.ok && /无待定点/.test(errRig1Edge.errors[0].text), errRig1Edge.errors);

const errMisLast = C.computeUnorientedTraverse({
  orientMode: 'start', x0: 0, y0: 0, alpha01: 180, endX: 400, endY: 150,
  angleType: 'left', distType: 'horizontal',
  rows: [
    { id: 'A', beta: 180, dist: 200 },
    { id: 'P1', beta: 270, dist: 150 },
    { id: 'C', beta: 90, dist: '' }
  ]
});
t('4.7 单端定向误填常规附合末站连接角给出友好报错', !errMisLast.ok && /末站不测连接角/.test(errMisLast.errors[0].text), errMisLast.errors);

const warnRev180 = C.computeUnorientedTraverse({
  orientMode: 'start', x0: 0, y0: 0, alpha01: 0, endX: 400, endY: 150,
  angleType: 'left', distType: 'horizontal',
  rows: [
    { id: 'A', beta: 180, dist: 200 },
    { id: 'P1', beta: 270, dist: 150 },
    { id: 'P2', beta: 90, dist: 200 }
  ]
});
t('4.8 单端定向起始方位角填反 180° 触发异常闭合差告警',
  warnRev180.ok && warnRev180.warnings.some(w => /180°/.test(w)), warnRev180.warnings);

const errBadNums = C.computeUnorientedTraverse({
  orientMode: 'none', x0: NaN, y0: 0, endX: 100, endY: 0,
  angleType: 'left', distType: 'horizontal',
  rows: [{ id: 'A', beta: null, dist: -5 }, { id: 'P1', beta: 90, dist: 100 }]
});
t('4.9 NaN 坐标与负边长防护且无损 JSON',
  !errBadNums.ok && !/undefined|NaN/.test(JSON.stringify(ex1Left)) && !/undefined|NaN/.test(JSON.stringify(ex3Rig)));

/* ================= 5 & 6. 零依赖 DOM 桩：U1 联动、警示、导出、打印、持久化 ================= */
function stripHtml(raw) {
  return String(raw == null ? '' : raw).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').trim();
}
function parseInitialElements(src) {
  const map = new Map();
  const reTag = /<([a-zA-Z0-9]+)\b([^>]*\bid="([^"]+)"[^>]*)>/g;
  let m;
  while ((m = reTag.exec(src))) {
    const tag = m[1].toUpperCase(), attrs = m[2], id = m[3];
    const vmAttr = /\bvalue="([^"]*)"/.exec(attrs);
    const hidden = /\bhidden\b/.test(attrs);
    let val = vmAttr ? vmAttr[1] : '', options = [], textContent = '', innerHTML = '';
    if (tag === 'SELECT') {
      const rest = src.slice(m.index + m[0].length);
      const endIdx = rest.indexOf('</select>');
      innerHTML = endIdx >= 0 ? rest.slice(0, endIdx) : '';
      options = [...innerHTML.matchAll(/<option\b[^>]*\bvalue="([^"]*)"/g)].map(x => x[1]);
      if (!val && options.length) val = options[0];
    } else if (tag === 'DIV' || tag === 'SPAN' || tag === 'H1' || tag === 'P') {
      const rest = src.slice(m.index + m[0].length);
      const closeTag = '</' + m[1] + '>';
      const endIdx = rest.toLowerCase().indexOf(closeTag.toLowerCase());
      if (endIdx >= 0 && endIdx < 800) { innerHTML = rest.slice(0, endIdx); textContent = stripHtml(innerHTML); }
    }
    map.set(id, { tag, value: val, hidden, options, textContent, innerHTML });
  }
  return map;
}
const INITIAL_META = parseInitialElements(html);

function createApp(sharedStore) {
  const store = sharedStore || Object.create(null);
  const byId = new Map();
  const timers = [];
  let printedTitle = null;
  let copiedText = '';
  const downloads = [];

  function makeEl(tag, id) {
    const meta = id ? INITIAL_META.get(id) : null;
    const listeners = Object.create(null);
    const attrs = Object.create(null);
    const children = [];
    const clsSet = new Set();
    const node = {
      tagName: (meta ? meta.tag : (tag || 'DIV')).toUpperCase(),
      id: id || '',
      value: meta ? meta.value : '',
      checked: false,
      disabled: false,
      hidden: meta ? meta.hidden : false,
      open: false,
      placeholder: '',
      title: '',
      style: {},
      children,
      _innerHTML: meta ? meta.innerHTML : '',
      _textContent: meta ? meta.textContent : '',
      get innerHTML() { return this._innerHTML; },
      set innerHTML(v) {
        this._innerHTML = String(v == null ? '' : v);
        this._textContent = stripHtml(this._innerHTML);
        children.length = 0;
        if (this.id === 'obsBody') {
          for (const trm of this._innerHTML.matchAll(/<tr\b[^>]*data-i="(\d+)"[^>]*>([\s\S]*?)<\/tr>/g)) {
            const tr = makeEl('TR', '');
            tr.setAttribute('data-i', trm[1]);
            tr._innerHTML = trm[2];
            for (const im of trm[2].matchAll(/<input\b([^>]*)>/g)) {
              const inp = makeEl('INPUT', '');
              const df = /data-f="([^"]+)"/.exec(im[1]);
              const iv = /value="([^"]*)"/.exec(im[1]);
              const ph = /placeholder="([^"]*)"/.exec(im[1]);
              if (df) inp.setAttribute('data-f', df[1]);
              if (iv) inp.value = iv[1];
              if (ph) inp.placeholder = ph[1];
              inp.disabled = /\bdisabled\b/.test(im[1]);
              inp.parentNode = tr;
              tr.children.push(inp);
            }
            children.push(tr);
          }
        }
      },
      get textContent() { return this._textContent; },
      set textContent(v) { this._textContent = String(v == null ? '' : v); this._innerHTML = this._textContent; },
      get className() { return [...clsSet].join(' '); },
      set className(v) { clsSet.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach(c => clsSet.add(c)); },
      classList: {
        add(c) { clsSet.add(c); },
        remove(c) { clsSet.delete(c); },
        contains(c) { return clsSet.has(c); },
        toggle(c, f) { if (f === undefined) { if (clsSet.has(c)) clsSet.delete(c); else clsSet.add(c); } else if (f) clsSet.add(c); else clsSet.delete(c); }
      },
      setAttribute(k, v) { attrs[k] = String(v); },
      getAttribute(k) { return attrs[k] === undefined ? null : attrs[k]; },
      appendChild(ch) { children.push(ch); ch.parentNode = this; return ch; },
      removeChild(ch) { const idx = children.indexOf(ch); if (idx >= 0) children.splice(idx, 1); return ch; },
      addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
      dispatch(ev, extra) {
        const e = Object.assign({ target: this, preventDefault() {} }, extra || {});
        (listeners[ev] || []).forEach(fn => fn(e));
      },
      closest(sel) {
        let p = this;
        while (p) {
          if (sel === 'tr' && p.tagName === 'TR') return p;
          if (sel === '.chkline' && p.classList.contains('chkline')) return p;
          p = p.parentNode;
        }
        return null;
      },
      querySelector(sel) {
        const dfm = /input\[data-f="([^"]+)"\]/.exec(sel);
        if (dfm) return children.find(c => c.tagName === 'INPUT' && c.getAttribute('data-f') === dfm[1]) || null;
        return null;
      },
      querySelectorAll(sel) {
        const dfm = /input\[data-f="([^"]+)"\]/.exec(sel);
        if (dfm) {
          const out = [];
          children.forEach(tr => tr.children.forEach(c => { if (c.tagName === 'INPUT' && c.getAttribute('data-f') === dfm[1]) out.push(c); }));
          return out;
        }
        return [];
      },
      focus() {},
      select() {},
      click() {
        if (this.tagName === 'A' && this.download) downloads.push({ name: this.download, href: this.href });
        this.dispatch('click');
      }
    };
    if (id) byId.set(id, node);
    return node;
  }

  for (const [id, meta] of INITIAL_META.entries()) makeEl(meta.tag, id);
  const body = makeEl('BODY', '__body__');
  const blobs = new Map();
  let blobSeq = 0;

  class FakeBlob {
    constructor(parts, opts) { this.parts = parts; this.type = (opts && opts.type) || ''; }
    text() { return Promise.resolve(this.parts.map(p => typeof p === 'string' ? p : Buffer.from(p).toString('utf8')).join('')); }
  }
  const winListeners = Object.create(null);
  const sandbox = {
    console, Math, Number, String, Array, Object, Boolean, RegExp, Date, JSON, Float64Array, Uint8Array, DataView, ArrayBuffer, Map, Set, Promise, TypeError, Error, TextEncoder, TextDecoder,
    isFinite, isNaN, parseInt, parseFloat,
    setTimeout(fn) { const id = timers.length + 1; timers.push({ id, fn, cleared: false }); return id; },
    clearTimeout(id) { const item = timers.find(x => x.id === id); if (item) item.cleared = true; },
    confirm() { return true; },
    alert() {},
    Blob: FakeBlob,
    URL: {
      createObjectURL(b) { const u = 'blob:' + (++blobSeq); blobs.set(u, b); return u; },
      revokeObjectURL() {}
    },
    localStorage: {
      getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem(k, v) { store[k] = String(v); },
      removeItem(k) { delete store[k]; }
    },
    document: {
      title: '导线计算器 · 工程测量',
      body,
      getElementById(id) { return byId.get(id) || makeEl('DIV', id); },
      createElement(tag) { return makeEl(tag, ''); },
      execCommand(cmd) {
        if (cmd === 'copy') {
          const ta = body.children.find(c => c.tagName === 'TEXTAREA');
          if (ta) copiedText = ta.value;
          return true;
        }
        return false;
      }
    },
    window: null,
    globalThis: null
  };
  sandbox.window = {
    addEventListener(ev, fn) { (winListeners[ev] = winListeners[ev] || []).push(fn); },
    print() { printedTitle = sandbox.document.title; }
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(scripts[0], sandbox);
  /* 暴露内部测试挂钩（仅在测试沙箱尾部读取，不修改原代码逻辑） */
  const uiInstrumented = scripts[1].replace(/\}\)\(\);\s*$/, '\n  globalThis.__UI__ = { buildExportRows: buildExportRows, resultTSV: resultTSV, buildProjectObject: buildProjectObject, importProjectText: importProjectText, getLastRes: function(){ return lastRes; } };\n})();');
  vm.runInNewContext(uiInstrumented, sandbox);

  function flushTimers() {
    let guard = 0;
    while (guard++ < 20) {
      const pending = timers.splice(0, timers.length).filter(x => !x.cleared);
      if (!pending.length) break;
      pending.forEach(x => x.fn());
    }
  }
  function $(id) { return sandbox.document.getElementById(id); }
  function setVal(id, val, ev) {
    const el = $(id);
    el.value = String(val);
    el.dispatch(ev || 'change');
    flushTimers();
  }
  return {
    sandbox, $, setVal, flushTimers, store, downloads, blobs,
    getUI() { return sandbox.__UI__; },
    getPrintedTitle() { return printedTitle; },
    getCopiedText() { return copiedText; }
  };
}

const app = createApp();
t('5.1 HTML #travType 包含 unoriented 选项且 #orientMode 含 none/start（不含 end）',
  INITIAL_META.get('travType').options.includes('unoriented') &&
  INITIAL_META.get('orientMode').options.join(',') === 'none,start',
  { trav: INITIAL_META.get('travType').options, orient: INITIAL_META.get('orientMode').options });

/* 初始 open 模式零污染 */
t('5.2 初始 open 模式下 #orientModeFld 与 #unorientedWarn 隐藏',
  app.$('orientModeFld').hidden === true && app.$('unorientedWarn').hidden === true && app.$('adjMethodFld').hidden === true);

/* 切到 unoriented + none */
app.setVal('travType', 'unoriented', 'change');
t('5.3 切 unoriented(none)：显示 #orientModeFld/#connBox/#adjMethodFld/#unorientedWarn，隐藏 #a0Fld/#azBox/#endA0Fld，禁用 #azMode',
  app.$('orientModeFld').hidden === false &&
  app.$('connBox').hidden === false &&
  app.$('adjMethodFld').hidden === false &&
  app.$('unorientedWarn').hidden === false &&
  app.$('a0Fld').hidden === true && app.$('a0').disabled === true &&
  app.$('azBox').hidden === true &&
  app.$('endA0Fld').hidden === true && app.$('endA0').disabled === true &&
  app.$('azMode').disabled === true);

const row0AngleInput = app.$('obsBody').children[0] && app.$('obsBody').children[0].querySelector('input[data-f="angle"]');
t('5.4 unoriented(none) 第 1 行转折角输入框置灰且含免填提示',
  !!row0AngleInput && row0AngleInput.disabled === true && /免填/.test(row0AngleInput.placeholder),
  row0AngleInput && { disabled: row0AngleInput.disabled, ph: row0AngleInput.placeholder });

/* 切到 start */
app.setVal('orientMode', 'start', 'change');
t('5.5 切 orientMode=start：#a0Fld/#azBox 恢复显示，#endA0Fld 仍隐藏，第 1 行转折角可填',
  app.$('a0Fld').hidden === false && app.$('a0').disabled === false &&
  app.$('azBox').hidden === false && app.$('endA0Fld').hidden === true &&
  app.$('obsBody').children[0].querySelector('input[data-f="angle"]').disabled === false);

/* #loadDemo 四组合（none/start × horiz/slope） */
app.setVal('orientMode', 'none', 'change');
app.setVal('distType', 'horiz', 'change');
app.$('loadDemo').click();
app.flushTimers();
const resDemoNoneH = app.getUI().getLastRes();
t('5.6 #loadDemo（none + 平距）正常算出无定向 45° 算例且无角度绿灯',
  resDemoNoneH && resDemoNoneH.ok && resDemoNoneH.type === 'unoriented' && resDemoNoneH.orientMode === 'none' &&
  near(resDemoNoneH.rows[1].x, 5100, 1e-3) &&
  /无角度检核/.test(app.$('sumWb').textContent) &&
  /无角度闭合检核/.test(app.$('basis').textContent) &&
  /5\.2\.9/.test(app.$('unorientedWarn').textContent));

const limItems = app.$('limits').children;
const hasAngOk = limItems.some(it => it.classList.contains('ok') && /角度闭合差/.test(it.textContent));
const hasAngWarn = limItems.some(it => it.classList.contains('warn') && /无检核条件/.test(it.textContent));
t('5.7 限差区绝不给角度闭合差亮 ok 绿灯，且必含 warn 无检核条件',
  !hasAngOk && hasAngWarn, limItems.map(it => it.className + ':' + it.textContent));

/* 切到严密平差验证 #errBox / #rigSummary 极小 r 警示 */
app.setVal('adjMethod', 'rigorous', 'change');
const resDemoNoneRig = app.getUI().getLastRes();
t('5.8 unoriented(none) 严密平差 r=1：#errBox 显示、#rigSummary 含 r=1 极小与先验 mP 警示',
  resDemoNoneRig && resDemoNoneRig.ok && resDemoNoneRig.rigorous.r === 1 &&
  app.$('errBox').hidden === false &&
  /自由度 r = 1 极小/.test(app.$('rigSummary').textContent) &&
  /mP 先验/.test(app.$('rigSummary').textContent));

/* #loadDemo（none + 斜距） */
app.setVal('adjMethod', 'approx', 'change');
app.setVal('distType', 'slope', 'change');
app.$('loadDemo').click();
app.flushTimers();
const resDemoNoneS = app.getUI().getLastRes();
t('5.9 #loadDemo（none + 斜距）正常算出且不误载支导线',
  resDemoNoneS && resDemoNoneS.ok && resDemoNoneS.type === 'unoriented' && resDemoNoneS.orientMode === 'none' && resDemoNoneS.distType === 'slope');

/* #loadDemo（start + 平距 & 斜距） */
app.setVal('orientMode', 'start', 'change');
app.setVal('distType', 'horiz', 'change');
app.$('loadDemo').click();
app.flushTimers();
const resDemoStartH = app.getUI().getLastRes();
t('5.10 #loadDemo（start + 平距）正常算出 Z 形算例（fx=+0.0200）',
  resDemoStartH && resDemoStartH.ok && resDemoStartH.orientMode === 'start' && near(resDemoStartH.fx, 0.02, 1e-6));

app.setVal('distType', 'slope', 'change');
app.$('loadDemo').click();
app.flushTimers();
const resDemoStartS = app.getUI().getLastRes();
t('5.11 #loadDemo（start + 斜距）正常算出',
  resDemoStartS && resDemoStartS.ok && resDemoStartS.orientMode === 'start' && resDemoStartS.distType === 'slope');

/* ================= 6. 导出、打印、复制与持久化往返 ================= */
app.setVal('distType', 'horiz', 'change');
app.setVal('orientMode', 'none', 'change');
app.$('loadDemo').click();
app.setVal('adjMethod', 'rigorous', 'change');
app.flushTimers();

const expRows = app.getUI().buildExportRows();
const expFlat = expRows.map(r => r.join(' | ')).join('\n');
t('6.1 buildExportRows（none 严密）：标题含无角度闭合检核、无已知方向、vS(mm) 列、表尾警示与 r=1 说明',
  /无定向导线计算成果表（无角度闭合检核）/.test(expRows[0][0]) &&
  /起点无已知方向/.test(expRows[1][0]) && /终点无已知方向/.test(expRows[1][0]) &&
  expRows[4].includes('vS(mm)') &&
  /无（无角度闭合检核）/.test(expFlat) &&
  /无角度检核警示/.test(expFlat) &&
  !/角度闭合差\s*合格/.test(expFlat));

const tsv = app.getUI().resultTSV();
t('6.2 resultTSV 含 vS(mm) 列、首行角占位 — 与无角度检核警示',
  /vS\(mm\)/.test(tsv.split('\r\n')[0]) && /无角度检核警示/.test(tsv) && !/支导线/.test(tsv));

app.$('printPage').click();
t('6.3 打印标题为「无定向导线计算成果表（无角度闭合检核）」',
  /无定向导线计算成果表（无角度闭合检核）/.test(app.getPrintedTitle()), app.getPrintedTitle());

/* 切到 start 验打印标题与导出 */
app.setVal('orientMode', 'start', 'change');
app.$('loadDemo').click();
app.flushTimers();
app.$('printPage').click();
const expStart = app.getUI().buildExportRows();
t('6.4 start 模式打印与导出标题为「单向定向附合导线计算成果表（无角度闭合检核）」且终点无已知方向',
  /单向定向附合导线计算成果表（无角度闭合检核）/.test(app.getPrintedTitle()) &&
  /单向定向附合导线计算成果表（无角度闭合检核）/.test(expStart[0][0]) &&
  /终点无已知方向/.test(expStart[1][0]));

/* localStorage 持久化刷新恢复 */
const savedRaw = JSON.parse(app.store['traverse-calc-v1']);
t('6.5 localStorage 保存 travType=unoriented 与 orientMode=start',
  savedRaw.travType === 'unoriented' && savedRaw.orientMode === 'start' && savedRaw.adjMethod === 'rigorous',
  { travType: savedRaw.travType, orientMode: savedRaw.orientMode, adjMethod: savedRaw.adjMethod });

const appReloaded = createApp(app.store);
t('6.6 刷新新建实例恢复 travType=unoriented、orientMode=start、adjMethod=rigorous 且结果正常',
  appReloaded.$('travType').value === 'unoriented' &&
  appReloaded.$('orientMode').value === 'start' &&
  appReloaded.$('adjMethod').value === 'rigorous' &&
  appReloaded.getUI().getLastRes() && appReloaded.getUI().getLastRes().ok);

/* 工程文件导出 → 干净实例导入往返 */
const projObj = app.getUI().buildProjectObject();
t('6.7 buildProjectObject 含 travType=unoriented、orientMode=start 及结果快照',
  projObj.input.travType === 'unoriented' && projObj.input.orientMode === 'start' &&
  projObj.result && projObj.result.pointCount === 3);

const cleanApp = createApp();
cleanApp.getUI().importProjectText(JSON.stringify(projObj), 'unoriented-start.json');
t('6.8 干净实例导入工程后恢复模式且快照逐点核对完全一致',
  cleanApp.$('travType').value === 'unoriented' &&
  cleanApp.$('orientMode').value === 'start' &&
  cleanApp.$('adjMethod').value === 'rigorous' &&
  /完全一致/.test(cleanApp.$('msg').textContent),
  cleanApp.$('msg').textContent);

/* 旧存档无 orientMode 零回归 */
const legacyStore = {
  'traverse-calc-v1': JSON.stringify({
    x0: '1000', y0: '2000', a0: '90 00 00', travType: 'open',
    angMode: 'dms', angleType: 'left', distType: 'horiz', vtype: 'vangle',
    rows: [{ id: '1', angle: '180 00 00', dist: '100', zenith: '' }]
  })
};
const legacyApp = createApp(legacyStore);
t('6.9 旧存档缺 orientMode 零回归（默认 open 正常算出，不报错）',
  legacyApp.$('travType').value === 'open' &&
  legacyApp.$('orientModeFld').hidden === true &&
  legacyApp.$('unorientedWarn').hidden === true &&
  legacyApp.getUI().getLastRes() && legacyApp.getUI().getLastRes().ok);

/* 切回 open 验证零残留 */
app.setVal('travType', 'open', 'change');
t('6.10 从 unoriented 切回 open 后所有无定向控件与警示彻底隐藏',
  app.$('orientModeFld').hidden === true && app.$('unorientedWarn').hidden === true &&
  app.$('connBox').hidden === true && app.$('a0Fld').hidden === false && app.$('a0').disabled === false &&
  app.$('azMode').disabled === false);

console.log('\nSUMMARY: ' + pass + ' PASS, ' + fail + ' FAIL');
process.exit(fail > 0 ? 1 : 0);
