const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html', 'utf8');
const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!m) { console.error('未找到 core'); process.exit(1); }
eval(m[1]);
const C = globalThis.TraverseCore;
let pass = 0, fail = 0;
const t = (n, c, d) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (d ? '  << ' + d : '')); } };

// ===== 1. 闭合导线：斜距 + 竖直角，多行不同 vRaw 不串行 =====
let r = C.computeClosedTraverse({
  x0: 1000, y0: 2000, alpha01: 0, angleType: 'left', distType: 'slope', vangleType: 'vangle', angleUnit: 0.1,
  rows: [
    { id: 'P0', beta: 270, dist: 200, vangle: 60, vRaw: '60 00 00' },
    { id: 'P1', beta: 270, dist: 100, vangle: 0, vRaw: '0' },
    { id: 'P2', beta: 270, dist: 200, vangle: -60, vRaw: '-60 00 00' },
    { id: 'P3', beta: 270, dist: 100, vangle: 0, vRaw: '0 00 00' }
  ]
});
t('闭合斜距(竖直角)：计算通过', r.ok === true, JSON.stringify(r.errors));
t('闭合斜距(竖直角)：4 边改平均为 100',
  r.rows.every(x => Math.abs(x.dist - 100) < 1e-9),
  JSON.stringify(r.rows.map(x => x.dist)));
t('闭合斜距(竖直角)：slopeDist 原样保留输入斜距',
  JSON.stringify(r.rows.map(x => x.slopeDist)) === JSON.stringify([200, 100, 200, 100]),
  JSON.stringify(r.rows.map(x => x.slopeDist)));
t('闭合斜距(竖直角)：逐行可复算 |边长 - 斜距×cos(竖直角)| < 1e-6',
  r.rows.every(x => Math.abs(x.dist - x.slopeDist * Math.cos(C.parseAngle(x.vRaw, 'dms').deg * C.D2R)) < 1e-6));
t('闭合斜距(竖直角)：多行 vRaw 原样保留不串行',
  JSON.stringify(r.rows.map(x => x.vRaw)) === JSON.stringify(['60 00 00', '0', '-60 00 00', '0 00 00']),
  JSON.stringify(r.rows.map(x => x.vRaw)));

// ===== 2. 闭合导线：斜距 + 天顶距，vRaw 保留用户原值（不是 90-Z） =====
r = C.computeClosedTraverse({
  x0: 1000, y0: 2000, alpha01: 0, angleType: 'left', distType: 'slope', vangleType: 'zenith', angleUnit: 0.1,
  rows: [
    { id: 'P0', beta: 270, dist: 200, vangle: 30, vRaw: '30' },
    { id: 'P1', beta: 270, dist: 100, vangle: 90, vRaw: '90 00 00' },
    { id: 'P2', beta: 270, dist: 200, vangle: 150, vRaw: '150' },
    { id: 'P3', beta: 270, dist: 100, vangle: 90, vRaw: '90' }
  ]
});
t('闭合斜距(天顶距)：计算通过', r.ok === true, JSON.stringify(r.errors));
t('闭合斜距(天顶距)：平距按 sinZ 改平为 100',
  r.rows.every(x => Math.abs(x.dist - 100) < 1e-9),
  JSON.stringify(r.rows.map(x => x.dist)));
t('闭合斜距(天顶距)：slopeDist 原样保留输入斜距',
  JSON.stringify(r.rows.map(x => x.slopeDist)) === JSON.stringify([200, 100, 200, 100]),
  JSON.stringify(r.rows.map(x => x.slopeDist)));
t('闭合斜距(天顶距)：逐行可复算 |边长 - 斜距×sin(天顶距)| < 1e-6',
  r.rows.every(x => Math.abs(x.dist - x.slopeDist * Math.sin(C.parseAngle(x.vRaw, 'dms').deg * C.D2R)) < 1e-6));
t('闭合斜距(天顶距)：vRaw 为用户原值而非 90-Z',
  JSON.stringify(r.rows.map(x => x.vRaw)) === JSON.stringify(['30', '90 00 00', '150', '90']),
  JSON.stringify(r.rows.map(x => x.vRaw)));

// ===== 3. 闭合导线：斜距未传 vRaw 时兜底为空串，不得为 undefined =====
r = C.computeClosedTraverse({
  x0: 1000, y0: 2000, alpha01: 0, angleType: 'left', distType: 'slope', vangleType: 'vangle', angleUnit: 0.1,
  rows: [
    { id: 'P0', beta: 270, dist: 100, vangle: 0 },
    { id: 'P1', beta: 270, dist: 100, vangle: 0 },
    { id: 'P2', beta: 270, dist: 100, vangle: 0 },
    { id: 'P3', beta: 270, dist: 100, vangle: 0 }
  ]
});
t('闭合斜距未传 vRaw：全部为空串无 undefined',
  r.ok === true && r.rows.every(x => x.vRaw === ''),
  JSON.stringify(r.rows.map(x => x.vRaw)));

// ===== 4. 闭合导线：平距模式 vRaw 为空串（即便行内带残留值） =====
r = C.computeClosedTraverse({
  x0: 1000, y0: 2000, alpha01: 0, angleType: 'left', distType: 'horiz', angleUnit: 0.1,
  rows: [
    { id: 'P0', beta: 270, dist: 100, vRaw: '30' },
    { id: 'P1', beta: 270, dist: 100 },
    { id: 'P2', beta: 270, dist: 100 },
    { id: 'P3', beta: 270, dist: 100 }
  ]
});
t('闭合平距：vRaw 全部为空串且平距不变、slopeDist 为 null',
  r.ok === true && r.rows.every(x => x.vRaw === '' && x.slopeDist === null && Math.abs(x.dist - 100) < 1e-9),
  JSON.stringify(r.rows.map(x => ({ d: x.dist, sd: x.slopeDist, v: x.vRaw }))));

// ===== 5. 附合导线：斜距 + 竖直角，多行不串行 + 末站无边 vRaw 为空串不报错 =====
// 起点 A(0,0), 起始定向角 α01=180°(A→后视);
// A站左角 180° → α_A1=0°, 平距 100 → 1(100,0);
// 1站左角 270° → α_1C=90°, 平距 100 → C(100,100);
// C站左角 180° → 终止边 α_CD=90°
r = C.computeConnectingTraverse({
  x0: 0, y0: 0, alpha01: 180, endX: 100, endY: 100, endAlpha: 90,
  angleType: 'left', distType: 'slope', vangleType: 'vangle', angleUnit: 0.1,
  rows: [
    { id: 'A', beta: 180, dist: 200, vangle: 60, vRaw: '60 00 00' },
    { id: '1', beta: 270, dist: 200, vangle: -60, vRaw: '-60 00 00' },
    { id: 'C', beta: 180, dist: '', vangle: '' }
  ]
});
t('附合斜距(竖直角)：计算通过', r.ok === true, JSON.stringify(r.errors));
t('附合斜距(竖直角)：前两站平距改平为 100，末站 dist 为 null',
  Math.abs(r.rows[0].dist - 100) < 1e-9 && Math.abs(r.rows[1].dist - 100) < 1e-9 && r.rows[2].dist === null,
  JSON.stringify(r.rows.map(x => x.dist)));
t('附合斜距(竖直角)：前两站 slopeDist=200，末站为 null',
  r.rows[0].slopeDist === 200 && r.rows[1].slopeDist === 200 && r.rows[2].slopeDist === null,
  JSON.stringify(r.rows.map(x => x.slopeDist)));
t('附合斜距(竖直角)：多行 vRaw 不串行且末站为空串',
  r.rows[0].vRaw === '60 00 00' && r.rows[1].vRaw === '-60 00 00' && r.rows[2].vRaw === '',
  JSON.stringify(r.rows.map(x => x.vRaw)));

// ===== 6. 附合导线：斜距 + 天顶距，vRaw 保留用户原值 + 末站即便带残留 vRaw 也清空 =====
r = C.computeConnectingTraverse({
  x0: 0, y0: 0, alpha01: 180, endX: 100, endY: 100, endAlpha: 90,
  angleType: 'left', distType: 'slope', vangleType: 'zenith', angleUnit: 0.1,
  rows: [
    { id: 'A', beta: 180, dist: 200, vangle: 30, vRaw: '30' },
    { id: '1', beta: 270, dist: 100, vangle: 90, vRaw: '90 00 00' },
    { id: 'C', beta: 180, dist: '', vangle: '', vRaw: '90' }
  ]
});
t('附合斜距(天顶距)：计算通过且平距正确',
  r.ok === true && Math.abs(r.rows[0].dist - 100) < 1e-9 && Math.abs(r.rows[1].dist - 100) < 1e-9,
  JSON.stringify(r.rows.map(x => x.dist)));
t('附合斜距(天顶距)：vRaw 保留用户原值且末站为空串',
  r.rows[0].vRaw === '30' && r.rows[1].vRaw === '90 00 00' && r.rows[2].vRaw === '',
  JSON.stringify(r.rows.map(x => x.vRaw)));
t('附合斜距(天顶距)：slopeDist 为 [200, 100, null]',
  r.rows[0].slopeDist === 200 && r.rows[1].slopeDist === 100 && r.rows[2].slopeDist === null,
  JSON.stringify(r.rows.map(x => x.slopeDist)));
t('附合斜距(天顶距)：有边站可复算 |边长 - 斜距×sin(天顶距)| < 1e-6',
  r.rows.slice(0, 2).every(x => Math.abs(x.dist - x.slopeDist * Math.sin(C.parseAngle(x.vRaw, 'dms').deg * C.D2R)) < 1e-6));

// ===== 7. 附合导线：平距模式所有行 vRaw 均为空串 =====
r = C.computeConnectingTraverse({
  x0: 0, y0: 0, alpha01: 180, endX: 100, endY: 100, endAlpha: 90,
  angleType: 'left', distType: 'horiz', angleUnit: 0.1,
  rows: [
    { id: 'A', beta: 180, dist: 100, vRaw: '30' },
    { id: '1', beta: 270, dist: 100 },
    { id: 'C', beta: 180, dist: '' }
  ]
});
t('附合平距：所有行 vRaw 为空串、slopeDist 为 null 且平距不变',
  r.ok === true && r.rows.every(x => x.vRaw === '' && x.slopeDist === null) && Math.abs(r.rows[0].dist - 100) < 1e-9 && r.rows[2].dist === null,
  JSON.stringify(r.rows.map(x => ({ d: x.dist, sd: x.slopeDist, v: x.vRaw }))));

console.log('\n合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
