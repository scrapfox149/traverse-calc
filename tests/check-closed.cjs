
const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html', 'utf8');
const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!m) { console.error('未找到 core'); process.exit(1); }
eval(m[1]);
const C = globalThis.TraverseCore;
let pass = 0, fail = 0;
const t = (n, c, d) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (d ? '  << ' + d : '')); } };
const near = (a, b, tol) => Math.abs(a - b) <= (tol == null ? 1e-9 : tol);
const D2R = Math.PI / 180;
const norm = d => { let r = d % 360; if (r < 0) r += 360; return r; };

/* ===== 独立几何：由多边形顶点坐标反算方位角、边长、转折角 =====
   注意：这条路径只用 atan2 / 距离，不经过被测算术（避免自证）。 */
function polyFromPoints(pts) {
  const n = pts.length;
  const az = [], dist = [], beta = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const dx = b.x - a.x, dy = b.y - a.y;
    az.push(norm(Math.atan2(dy, dx) / D2R));
    dist.push(Math.hypot(dx, dy));
  }
  for (let i = 0; i < n; i++) {
    const back = norm(az[(i - 1 + n) % n] + 180);
    beta.push(norm(az[i] - back));   // 左角
  }
  return { az, dist, beta };
}

/* 1. 正方形：左角 270 ×4（起点→P1 方位角 0） */
let r = C.computeClosedTraverse({
  x0: 1000, y0: 2000, alpha01: 0, angleType: 'left',
  rows: [ {id:'P0',beta:270,dist:100}, {id:'P1',beta:270,dist:100},
          {id:'P2',beta:270,dist:100}, {id:'P3',beta:270,dist:100} ]
});
t('方形-左角 Wβ=0', Math.abs(r.WbetaSec) < 1e-9, r.WbetaSec);
t('方形-左角 终点闭合', near(r.endX, 1000, 1e-9) && near(r.endY, 2000, 1e-9), r.endX + ',' + r.endY);
t('方形-左角 P2=(1100,2100)', near(r.rows[1].x, 1100) && near(r.rows[1].y, 2000) &&
  near(r.rows[2].x, 1100) && near(r.rows[2].y, 2100), JSON.stringify(r.rows.map(o=>[o.x,o.y])));

/* 2. 同几何用右角 90 ×4 */
let r2 = C.computeClosedTraverse({
  x0: 1000, y0: 2000, alpha01: 0, angleType: 'right',
  rows: [ {id:'P0',beta:90,dist:100}, {id:'P1',beta:90,dist:100},
          {id:'P2',beta:90,dist:100}, {id:'P3',beta:90,dist:100} ]
});
t('方形-右角 Wβ=0 且坐标一致', Math.abs(r2.WbetaSec) < 1e-9 &&
  near(r2.rows[2].x, r.rows[2].x) && near(r2.rows[2].y, r.rows[2].y), r2.WbetaSec);

/* 3. 角度扰动 −12″/站：Wβ 应为 −48″，每站改正 +12″，坐标还原 */
r = C.computeClosedTraverse({
  x0: 1000, y0: 2000, alpha01: 0, angleType: 'left',
  rows: [ {id:'P0',beta:270-12/3600,dist:100}, {id:'P1',beta:270-12/3600,dist:100},
          {id:'P2',beta:270-12/3600,dist:100}, {id:'P3',beta:270-12/3600,dist:100} ]
});
t('角度扰动 Wβ=-48″', near(r.WbetaSec, -48, 1e-6), r.WbetaSec);
t('角度扰动 每站改正 +12″', r.rows.every(o => near(o.vBeta, 12, 1e-9)), r.rows.map(o=>o.vBeta).join(','));
t('角度扰动 平差后闭合残差 0', Math.abs(r.WbetaPostSec) < 1e-6, r.WbetaPostSec);
t('角度扰动 坐标还原', near(r.rows[2].x, 1100, 1e-9) && near(r.rows[2].y, 2100, 1e-9), r.rows[2].x + ',' + r.rows[2].y);

/* 4. 亚秒扰动：−12.05″/站，unit=0.1 时应整分配 12.05 */
r = C.computeClosedTraverse({
  x0: 1000, y0: 2000, alpha01: 0, angleType: 'left', angleUnit: 0.1,
  rows: [ {id:'P0',beta:270-12.05/3600,dist:100}, {id:'P1',beta:270-12.05/3600,dist:100},
          {id:'P2',beta:270-12.05/3600,dist:100}, {id:'P3',beta:270-12.05/3600,dist:100} ]
});
t('亚秒 Wβ=-48.2″', near(r.WbetaSec, -48.2, 1e-6), r.WbetaSec);
t('亚秒 改正总和 +48.2″ 且按 0.1″ 取位', near(r.rows.reduce((s,o)=>s+o.vBeta,0), 48.2, 1e-9) &&
  r.rows.every(o => near(o.vBeta * 10, Math.round(o.vBeta * 10), 1e-9)), r.rows.map(o=>o.vBeta).join(','));
/* 同一组数据用精确平均（angleUnit=0）：应每站 +12.05″ */
let rExact = C.computeClosedTraverse({
  x0: 1000, y0: 2000, alpha01: 0, angleType: 'left', angleUnit: 0,
  rows: [ {id:'P0',beta:270-12.05/3600,dist:100}, {id:'P1',beta:270-12.05/3600,dist:100},
          {id:'P2',beta:270-12.05/3600,dist:100}, {id:'P3',beta:270-12.05/3600,dist:100} ]
});
t('亚秒 精确模式每站 +12.05″', rExact.rows.every(o => near(o.vBeta, 12.05, 1e-9)), rExact.rows.map(o=>o.vBeta).join(','));

/* 5. 边长扰动：Δx = 100.005 − 99.997 = 0.008，Δy = 100.000 − 100.002 = −0.002 */
r = C.computeClosedTraverse({
  x0: 1000, y0: 2000, alpha01: 0, angleType: 'left',
  rows: [ {id:'P0',beta:270,dist:100.005}, {id:'P1',beta:270,dist:100.000},
          {id:'P2',beta:270,dist:99.997}, {id:'P3',beta:270,dist:100.002} ]
});
t('边长扰动 fx=+0.008', near(r.fx, 0.008, 1e-9), r.fx);
t('边长扰动 fy=-0.002', near(r.fy, -0.002, 1e-9), r.fy);
t('边长扰动 平差后 fx/fy=0', near(r.fxPost, 0, 1e-12) && near(r.fyPost, 0, 1e-12), r.fxPost + ',' + r.fyPost);
t('边长扰动 终点闭合', near(r.endX, 1000, 1e-12) && near(r.endY, 2000, 1e-12), r.endX + ',' + r.endY);
t('边长扰动 全长相对闭合差 1/48xxx', r.Kdenom > 40000 && r.Kdenom < 60000, r.Kdenom);

/* 6. 几何定义驱动：不规则五边形，坐标反算角度边长后应还原坐标 */
const pts = [ {x:1000,y:2000}, {x:1080,y:2040}, {x:1120,y:2130}, {x:1040,y:2180}, {x:980,y:2100} ];
const g = polyFromPoints(pts);
r = C.computeClosedTraverse({
  x0: pts[0].x, y0: pts[0].y, alpha01: g.az[0], angleType: 'left',
  rows: g.beta.map((b, i) => ({ id: 'P' + i, beta: b, dist: g.dist[i] }))
});
let maxErr = 0;
for (let i = 0; i < pts.length; i++) {
  maxErr = Math.max(maxErr, Math.hypot(r.rows[i].x - pts[i].x, r.rows[i].y - pts[i].y));
}
t('五边形 坐标还原（几何反算）', maxErr < 1e-9, maxErr);
t('五边形 Wβ≈0', Math.abs(r.WbetaSec) < 1e-7, r.WbetaSec);

/* 7. 打乱角度但总闭合：用五边形角各加 ±k″ 且总和不变 */
const perturb = [1, -1.5, 2, -1, -0.5];
r = C.computeClosedTraverse({
  x0: pts[0].x, y0: pts[0].y, alpha01: g.az[0], angleType: 'left',
  rows: g.beta.map((b, i) => ({ id: 'P' + i, beta: b + perturb[i] / 3600, dist: g.dist[i] }))
});
t('角度和为零时 Wβ≈0', Math.abs(r.WbetaSec) < 1e-6, r.WbetaSec);
t('角度扰动后 坐标有小残差但不发散', r.f > 1e-6 && r.f < 1, r.f);

/* 8. 非法输入 */
t('n<3 → 报错', C.computeClosedTraverse({x0:0,y0:0,alpha01:0,rows:[{beta:90,dist:10},{beta:90,dist:10}]}).ok === false, '');
t('角<0 → 报错', C.computeClosedTraverse({x0:0,y0:0,alpha01:0,rows:[{beta:-1,dist:10},{beta:90,dist:10},{beta:90,dist:10}]}).ok === false, '');
t('角=0 合法（掉头），不再阻断', C.computeClosedTraverse({x0:0,y0:0,alpha01:0,rows:[{beta:0,dist:10},{beta:90,dist:10},{beta:90,dist:10}]}).ok === true, '');
t('边长<=0 → 报错', C.computeClosedTraverse({x0:0,y0:0,alpha01:0,rows:[{beta:90,dist:0},{beta:90,dist:10},{beta:90,dist:10}]}).ok === false, '');
t('起始方位角空 → 报错', C.computeClosedTraverse({x0:0,y0:0,rows:[{beta:90,dist:10},{beta:90,dist:10},{beta:90,dist:10}]}).ok === false, '');

/* 9. 限差 */
let lim = C.checkClosedLimits({ normKey:'GB50026-2020', level:'四等', n:4, WbetaSec:10, f:0.01, totalDist:400 });
t('GB四等 Wβ=10″ 合格', lim.items.some(x => x.level==='ok' && x.text.includes('10.0″ / 允许 10.0″')), JSON.stringify(lim.items));
lim = C.checkClosedLimits({ normKey:'GB50026-2020', level:'四等', n:4, WbetaSec:10.1, f:0.01, totalDist:400 });
t('GB四等 Wβ=10.1″ 超限', lim.items.some(x => x.level==='err' && x.text.includes('10.1″')), JSON.stringify(lim.items));
lim = C.checkClosedLimits({ normKey:'GB50026-2020', level:'四等', n:4, WbetaSec:5, f:0.02, totalDist:400 });
t('相对闭合差 1/20000 超限', lim.items.some(x => x.level==='err' && x.text.includes('1/20000')), JSON.stringify(lim.items));
lim = C.checkClosedLimits({ normKey:'GBT50308-2017', level:'四等', n:4, WbetaSec:5, f:0.01, totalDist:400 });
t('轨交无四等 → 报错', lim.items.some(x => x.level==='err' && x.text.includes('未设')), JSON.stringify(lim.items));
lim = C.checkClosedLimits({ normKey:'CJJT8-2011', level:'三等', n:6, WbetaSec:10, f:0.01, totalDist:1000 });
t('CJJ basis 含表 4.4.2', lim.basis.includes('表 4.4.2') && lim.basis.includes('三等'), lim.basis);
t('导线长度超限 → err', C.checkClosedLimits({ normKey:'GB50026-2020', level:'三级', n:8, WbetaSec:1, f:0.01, totalDist:1300 }).items.some(x => x.level==='err' && x.text.includes('导线全长')), '');
t('改规范值 → 依据标自定义', C.checkClosedLimits({ normKey:'GB50026-2020', level:'四等', overrides:{relDenom:'50000'}, n:4, WbetaSec:1, f:0.01, totalDist:400 }).basis.includes('改规范值 1 项'), '');
t('非法改值 → 忽略并按规范', C.checkClosedLimits({ normKey:'GB50026-2020', level:'四等', overrides:{angleCoef:'abc'}, n:4, WbetaSec:1, f:0.01, totalDist:400 }).items.some(x => x.level==='err' && x.text.includes('abc')), '');

/* 10. wrap180 边界 */
t('wrap180(0)=0', C.wrap180(0) === 0, '');
t('wrap180(359)= -1', near(C.wrap180(359), -1), '');
t('wrap180(180)=180', C.wrap180(180) === 180, '');
t('wrap180(-180)=180', C.wrap180(-180) === 180, '');
t('wrap180(720)=0', C.wrap180(720) === 0, '');

/* 11. 复审修复：coordDecimals 必须严格闭合 */
var cdR = C.computeClosedTraverse({ x0:1000,y0:2000,alpha01:0,angleType:'left',distType:'horiz',angleUnit:0.1,coordDecimals:2,rows:[{beta:270,dist:100.005},{beta:270,dist:100},{beta:270,dist:99.997},{beta:270,dist:100.002}] });
t('cd=2 平差后 fx/fy 严格为 0', Math.abs(cdR.fxPost) < 1e-12 && Math.abs(cdR.fyPost) < 1e-12, cdR.fxPost + ',' + cdR.fyPost);
t('cd=2 终点严格闭合', Math.abs(cdR.endX - 1000) < 1e-12 && Math.abs(cdR.endY - 2000) < 1e-12, cdR.endX + ',' + cdR.endY);
var cd3 = C.computeClosedTraverse({ x0:1000,y0:2000,alpha01:0,angleType:'left',distType:'horiz',angleUnit:0.1,coordDecimals:3,rows:[{beta:270,dist:100.005},{beta:270,dist:100},{beta:270,dist:99.997},{beta:270,dist:100.002}] });
t('cd=3 平差后 fx/fy 严格为 0', Math.abs(cd3.fxPost) < 1e-12 && Math.abs(cd3.fyPost) < 1e-12, cd3.fxPost + ',' + cd3.fyPost);
/* 12. 相邻边等长时的平局规则（vβ 余数按站序，索引小优先） */
var eqPts = [[1000,2000],[1100,2000],[1100,2100],[1000,2100]];
var eqAz = function(x1,y1,x2,y2){ return C.norm360(Math.atan2(y2-y1, x2-x1) * C.R2D); };
var eqA01 = eqAz(1000,2000,1100,2000);
var eqRows = [];
for (var ei = 0; ei < 4; ei++) {
  var eqCur = eqPts[ei], eqNext = eqPts[(ei+1)%4];
  var eqBack = (ei === 0) ? eqAz(1000,2000,1000,2100) : C.norm360(eqAz(eqPts[ei-1][0],eqPts[ei-1][1],eqCur[0],eqCur[1]) + 180);
  var eqB = C.norm360(eqAz(eqCur[0],eqCur[1],eqNext[0],eqNext[1]) - eqBack);
  eqRows.push({ id:'E'+ei, beta: eqB - 12.05/3600, dist: Math.hypot(eqNext[0]-eqCur[0], eqNext[1]-eqCur[1]) });
}
var eqR = C.computeClosedTraverse({ x0:1000, y0:2000, alpha01:eqA01, angleType:'left', distType:'horiz', angleUnit:0.1, rows:eqRows });
t('等长平局 Wβ=-48.2″', near(eqR.WbetaSec, -48.2, 1e-6), eqR.WbetaSec);
t('等长平局 余数给前两站', eqR.rows.map(function(o){ return o.vBeta.toFixed(2); }).join(',') === '12.10,12.10,12.00,12.00', eqR.rows.map(function(o){ return o.vBeta.toFixed(2); }));
console.log('\n合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
