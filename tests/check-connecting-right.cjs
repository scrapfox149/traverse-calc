const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html', 'utf8');
const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!m) { console.error('未找到 core'); process.exit(1); }
eval(m[1]);
const C = globalThis.TraverseCore;

let pass = 0, fail = 0;
const t = (name, cond, detail) => {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (detail === undefined ? '' : '  << ' + JSON.stringify(detail))); }
};

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
function norm360(deg) { let r = deg % 360; if (r < 0) r += 360; if (r >= 360 || r === 0) r = 0; return r; }
function wrap180(deg) { let r = (((deg + 180) % 360) + 360) % 360 - 180; if (r === -180) r = 180; return r === 0 ? 0 : r; }

// ===== 10 站附合右角算例（从真值坐标反算起算要素，几何完全自洽，含跨 0°/360° 与大坐标） =====
const pts = [
  { id: 'A',  x: 3521000.000, y: 512000.000 },
  { id: 'P1', x: 3521180.000, y: 512060.000 },
  { id: 'P2', x: 3521310.000, y: 512210.000 },
  { id: 'P3', x: 3521370.000, y: 512430.000 },
  { id: 'P4', x: 3521260.000, y: 512610.000 },
  { id: 'P5', x: 3521140.000, y: 512710.000 },
  { id: 'P6', x: 3521220.000, y: 512980.000 },
  { id: 'P7', x: 3521390.000, y: 512920.000 },
  { id: 'P8', x: 3521510.000, y: 512960.000 },
  { id: 'C',  x: 3521740.000, y: 513140.000 }
];
const alpha01 = 215.25;   // 起始定向边方位角 A -> 后视已知点 B（215°15′00″）
const endAlpha = 312.75;  // 终止边方位角 C -> 终止后视已知点 D（312°45′00″）

// 独立反算 9 条真边方位角与边长
const trueAlphas = [];
const trueDists = [];
for (let i = 0; i < pts.length - 1; i++) {
  const dx = pts[i + 1].x - pts[i].x;
  const dy = pts[i + 1].y - pts[i].y;
  trueAlphas.push(norm360(Math.atan2(dy, dx) * R2D));
  trueDists.push(Math.hypot(dx, dy));
}
// 独立反算 10 个真值右角：α前 = α后 - β右  =>  β右 = norm360(α后 - α前)
const trueRightBetas = [];
for (let i = 0; i < pts.length; i++) {
  const back = i === 0 ? alpha01 : norm360(trueAlphas[i - 1] + 180);
  const fwd = i < pts.length - 1 ? trueAlphas[i] : endAlpha;
  trueRightBetas.push(norm360(back - fwd));
}

function makeRows(betas, dists) {
  return pts.map((p, i) => ({
    id: p.id,
    beta: betas[i],
    dist: i < pts.length - 1 ? dists[i] : null
  }));
}

// ===== 场景 A：10 站附合右角零误差真值 =====
const r0 = C.computeConnectingTraverse({
  x0: pts[0].x, y0: pts[0].y, alpha01,
  endX: pts[9].x, endY: pts[9].y, endAlpha,
  angleType: 'right', distType: 'horizontal', angleUnit: 0.1,
  rows: makeRows(trueRightBetas, trueDists)
});
t('零误差：计算通过且 10 站 9 边', r0.ok === true && r0.angleCount === 10 && r0.edgeCount === 9, r0.errors);
t('零误差：wBeta 与 wBetaAfter 为 0', Math.abs(r0.wBeta) < 1e-9 && Math.abs(r0.wBetaAfter) < 1e-9, [r0.wBeta, r0.wBetaAfter]);
t('零误差：fx/fy 为 0', Math.abs(r0.fx) < 1e-9 && Math.abs(r0.fy) < 1e-9, [r0.fx, r0.fy]);
t('零误差：10 站坐标逐点还原真值（≤1e-6 m）',
  r0.rows.every((row, i) => Math.abs(row.x - pts[i].x) < 1e-6 && Math.abs(row.y - pts[i].y) < 1e-6),
  r0.rows.map((row, i) => [row.id, row.x - pts[i].x, row.y - pts[i].y]));
t('零误差：末站第 10 站无边 dist===null 且不报错',
  r0.rows[9].id === 'C' && r0.rows[9].dist === null && r0.rows[9].bad === false, r0.rows[9]);
t('零误差：平距模式 10 行 vRaw 均为空串',
  r0.rows.every(row => row.vRaw === ''), r0.rows.map(row => row.vRaw));

// ===== 场景 B：10 站附合右角注入多站角度 + 边长观测误差（正向总右角误差 +23.7″） =====
const obsBetas = trueRightBetas.slice();
obsBetas[1] += 10.2 / 3600;
obsBetas[4] += 8.5 / 3600;
obsBetas[8] += 5.0 / 3600;   // ΣΔβ右 = +23.7″
const obsDists = trueDists.slice();
obsDists[0] += 0.015;
obsDists[3] -= 0.012;
obsDists[6] += 0.018;

const r1 = C.computeConnectingTraverse({
  x0: pts[0].x, y0: pts[0].y, alpha01,
  endX: pts[9].x, endY: pts[9].y, endAlpha,
  angleType: 'right', distType: 'horizontal', angleUnit: 0.1,
  rows: makeRows(obsBetas, obsDists)
});

// 独立参考计算（不调用被测函数，按右角公式与相邻边短优先规则逐步推导）
const s = -1; // 右角符号
let refBack = alpha01;
const refAlphaRaw = [];
for (let i = 0; i < 10; i++) {
  const fwd = norm360(refBack - obsBetas[i]);
  refAlphaRaw.push(fwd);
  refBack = norm360(fwd + 180);
}
const refAzDiffSec = wrap180(refAlphaRaw[9] - endAlpha) * 3600; // α'CD - αCD = -23.7″
const refWbetaRightSec = s * refAzDiffSec;                       // Wβ = s·wrap180(α'CD - αCD) = +23.7″
// 0.1″ 取位分配：总改正 = -Wβ = -23.7″（237 个 0.1″ 单位 → 7 站 -2.4″、3 站 -2.3″）
const adjLens = [];
for (let i = 0; i < 10; i++) {
  if (i === 0) adjLens.push(obsDists[0]);
  else if (i === 9) adjLens.push(obsDists[8]);
  else adjLens.push((obsDists[i - 1] + obsDists[i]) / 2);
}
const rank = adjLens.map((len, idx) => ({ idx, len })).sort((a, b) => (a.len !== b.len ? a.len - b.len : a.idx - b.idx));
const expVBeta = new Array(10).fill(-2.3);
for (let k = 0; k < 7; k++) expVBeta[rank[k].idx] = -2.4;

refBack = alpha01;
const expAlphaAdj = [];
for (let i = 0; i < 10; i++) {
  const fwd = norm360(refBack - (obsBetas[i] + expVBeta[i] / 3600));
  expAlphaAdj.push(fwd);
  refBack = norm360(fwd + 180);
}
let expSumD = 0, expSumDx = 0, expSumDy = 0;
const expDx = [], expDy = [];
for (let i = 0; i < 9; i++) {
  const dxi = obsDists[i] * Math.cos(expAlphaAdj[i] * D2R);
  const dyi = obsDists[i] * Math.sin(expAlphaAdj[i] * D2R);
  expDx.push(dxi); expDy.push(dyi);
  expSumD += obsDists[i]; expSumDx += dxi; expSumDy += dyi;
}
const expFx = expSumDx - (pts[9].x - pts[0].x);
const expFy = expSumDy - (pts[9].y - pts[0].y);
const expCoords = [{ x: pts[0].x, y: pts[0].y }];
for (let i = 0; i < 9; i++) {
  const prev = expCoords[i];
  expCoords.push({
    x: prev.x + expDx[i] - expFx * (obsDists[i] / expSumD),
    y: prev.y + expDy[i] - expFy * (obsDists[i] / expSumD)
  });
}

t('扰动+23.7″：计算通过且 10 站 9 边', r1.ok === true && r1.angleCount === 10 && r1.edgeCount === 9, r1.errors);
t('扰动+23.7″：角度闭合差符合右角口径（s·wrap180=+23.7″, r.wBeta=-23.7″）',
  Math.abs(r1.wBeta - refAzDiffSec) < 1e-9 && Math.abs(s * r1.wBeta - 23.7) < 1e-9 && Math.abs(refWbetaRightSec - 23.7) < 1e-9,
  { wBeta: r1.wBeta, rightWbeta: s * r1.wBeta });
t('扰动+23.7″：vβ 逐站分配匹配短边优先（7 站 -2.4″、3 站 -2.3″，总和 -23.7″）',
  r1.rows.every((row, i) => Math.abs(row.vBeta - expVBeta[i]) < 1e-9) &&
  Math.abs(r1.rows.reduce((acc, row) => acc + row.vBeta, 0) + 23.7) < 1e-9,
  { got: r1.rows.map(row => row.vBeta), exp: expVBeta });
t('扰动+23.7″：平差后末边方位角与已知终边一致（≤1e-9°）',
  Math.abs(wrap180(r1.rows[9].alpha - endAlpha)) < 1e-9 && Math.abs(r1.wBetaAfter) < 1e-9,
  { alphaEnd: r1.rows[9].alpha, endAlpha, wBetaAfter: r1.wBetaAfter });
t('扰动+23.7″：坐标闭合差 fx/fy 与理论值一致（≤1e-9）',
  Math.abs(r1.fx - expFx) < 1e-9 && Math.abs(r1.fy - expFy) < 1e-9,
  { got: [r1.fx, r1.fy], exp: [expFx, expFy] });
t('扰动+23.7″：终点坐标严格回到已知点 C（≤1e-6 m）',
  Math.abs(r1.rows[9].x - pts[9].x) < 1e-6 && Math.abs(r1.rows[9].y - pts[9].y) < 1e-6,
  { got: [r1.rows[9].x, r1.rows[9].y], exp: [pts[9].x, pts[9].y] });
t('扰动+23.7″：全部 10 站平差坐标与独立参考快照一致（≤1e-6 m）',
  r1.rows.every((row, i) => Math.abs(row.x - expCoords[i].x) < 1e-6 && Math.abs(row.y - expCoords[i].y) < 1e-6),
  r1.rows.map((row, i) => [row.id, row.x - expCoords[i].x, row.y - expCoords[i].y]));
t('扰动+23.7″：末站第 10 站仅连接角 dist/dx/dy 均为 null 不报错',
  r1.rows[9].dist === null && r1.rows[9].dx === null && r1.rows[9].vdx === null &&
  r1.rows[9].dy === null && r1.rows[9].vdy === null && r1.rows[9].bad === false,
  r1.rows[9]);
t('扰动+23.7″：平距模式 10 行 vRaw 均为空串且无 undefined',
  r1.rows.every(row => row.vRaw === '') && !JSON.stringify(r1).includes('undefined'),
  r1.rows.map(row => row.vRaw));

// ===== 场景 C：负向总右角误差 -15.3″，反向核验右角符号链对称性 =====
const obsBetasNeg = trueRightBetas.slice();
obsBetasNeg[2] -= 9.3 / 3600;
obsBetasNeg[7] -= 6.0 / 3600; // ΣΔβ右 = -15.3″ → α'CD 偏大 +15.3″ → r.wBeta = +15.3″, Wβ右 = -15.3″, Σvβ = +15.3″
const r2 = C.computeConnectingTraverse({
  x0: pts[0].x, y0: pts[0].y, alpha01,
  endX: pts[9].x, endY: pts[9].y, endAlpha,
  angleType: 'right', distType: 'horizontal', angleUnit: 0.1,
  rows: makeRows(obsBetasNeg, trueDists)
});
t('反向扰动-15.3″：右角闭合差与改正符号反向对称',
  r2.ok === true &&
  Math.abs(r2.wBeta - 15.3) < 1e-9 &&
  Math.abs(s * r2.wBeta + 15.3) < 1e-9 &&
  Math.abs(r2.rows.reduce((acc, row) => acc + row.vBeta, 0) - 15.3) < 1e-9 &&
  Math.abs(wrap180(r2.rows[9].alpha - endAlpha)) < 1e-9 &&
  Math.abs(r2.rows[9].x - pts[9].x) < 1e-6 &&
  Math.abs(r2.rows[9].y - pts[9].y) < 1e-6 &&
  r2.rows[9].dist === null &&
  r2.rows.every(row => row.vRaw === ''),
  { wBeta: r2.wBeta, sumV: r2.rows.reduce((acc, row) => acc + row.vBeta, 0), end: [r2.rows[9].x, r2.rows[9].y] });

console.log('\n合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
