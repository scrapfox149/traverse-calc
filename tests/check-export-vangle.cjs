const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html', 'utf8');
const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!m) { console.error('未找到 core'); process.exit(1); }
eval(m[1]);
const C = globalThis.TraverseCore;
let pass = 0, fail = 0;
const t = (n, c, d) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (d ? '  << ' + d : '')); } };

// 斜距模式：结果行里保留原始竖直读数（导出要用）
let r = C.computeTraverse({
  x0: 0, y0: 0, alpha0: 90, angleType: 'left', distType: 'slope', vangleType: 'vangle',
  rows: [{ id: 1, beta: 0, dist: 100, vangle: 60, vRaw: '60' }]
});
t('斜距：平距 50', Math.abs(r.rows[0].dist - 50) < 1e-9, String(r.rows[0].dist));
t('斜距：slopeDist 保留原始斜距 100', Math.abs(r.rows[0].slopeDist - 100) < 1e-9, JSON.stringify(r.rows[0]));
t('斜距(竖直角)：可复算 |边长 - 斜距×cos(竖直角)| < 1e-6',
  Math.abs(r.rows[0].dist - r.rows[0].slopeDist * Math.cos(C.parseAngle(r.rows[0].vRaw, 'dms').deg * C.D2R)) < 1e-6);
t('斜距：vRaw 原样保留', r.rows[0].vRaw === '60', JSON.stringify(r.rows[0]));

// 天顶距输入：vRaw 不能是换算后的 60，必须是用户填的 30
r = C.computeTraverse({
  x0: 0, y0: 0, alpha0: 90, angleType: 'left', distType: 'slope', vangleType: 'zenith',
  rows: [{ id: 1, beta: 0, dist: 100, vangle: 30, vRaw: '30' }]
});
t('天顶距：平距 50（sin30）', Math.abs(r.rows[0].dist - 50) < 1e-9, String(r.rows[0].dist));
t('天顶距：slopeDist 保留原始斜距 100', Math.abs(r.rows[0].slopeDist - 100) < 1e-9, JSON.stringify(r.rows[0]));
t('斜距(天顶距)：可复算 |边长 - 斜距×sin(天顶距)| < 1e-6',
  Math.abs(r.rows[0].dist - r.rows[0].slopeDist * Math.sin(C.parseAngle(r.rows[0].vRaw, 'dms').deg * C.D2R)) < 1e-6);
t('天顶距：vRaw 保留用户原始值', r.rows[0].vRaw === '30', JSON.stringify(r.rows[0]));

// 平距模式：没有竖直读数，vRaw 为空（导出不该多列）
r = C.computeTraverse({
  x0: 0, y0: 0, alpha0: 90, angleType: 'left', distType: 'horiz',
  rows: [{ id: 1, beta: 0, dist: 100 }]
});
t('平距：vRaw 空串', r.rows[0].vRaw === '', JSON.stringify(r.rows[0]));
t('平距：slopeDist 为 null（无斜距列）', r.rows[0].slopeDist === null, JSON.stringify(r.rows[0]));
t('平距：平距不变', Math.abs(r.rows[0].dist - 100) < 1e-9, String(r.rows[0].dist));

// 多行：vRaw 逐行对应，不串行
r = C.computeTraverse({
  x0: 0, y0: 0, alpha0: 90, angleType: 'left', distType: 'slope', vangleType: 'vangle',
  rows: [
    { id: 1, beta: 0, dist: 100, vangle: 0, vRaw: '0' },
    { id: 2, beta: 90, dist: 50, vangle: 60, vRaw: '60' }
  ]
});
t('多行 vRaw 不串行', r.rows[0].vRaw === '0' && r.rows[1].vRaw === '60', JSON.stringify(r.rows.map(x => x.vRaw)));
t('多行 slopeDist 不串行', r.rows[0].slopeDist === 100 && r.rows[1].slopeDist === 50, JSON.stringify(r.rows.map(x => x.slopeDist)));

// 坏行也保留 vRaw（导出时会跳过坏行，但不能因此错位）
r = C.computeTraverse({
  x0: 0, y0: 0, alpha0: 90, angleType: 'left', distType: 'slope', vangleType: 'vangle',
  rows: [{ id: 1, beta: 361, dist: 100, vangle: 0, vRaw: '0' }]
});
t('坏行不崩', r.rows[0].bad === true, JSON.stringify(r.rows[0]));

console.log('\n合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
