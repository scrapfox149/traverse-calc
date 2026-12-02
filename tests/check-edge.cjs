const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html','utf8');
eval(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1]);
const C = globalThis.TraverseCore;
let pass = 0, fail = 0;
const t = (n,c,d) => { if (c) { pass++; } else { fail++; console.log('FAIL ' + n + (d === undefined ? '' : '  << ' + JSON.stringify(d))); } };
function az(x1,y1,x2,y2){ return C.norm360(Math.atan2(y2-y1, x2-x1) * C.R2D); }
function ring(pts){
  const n = pts.length, a01 = az(pts[0][0], pts[0][1], pts[1][0], pts[1][1]);
  const rows = [];
  for (let i = 0; i < n; i++) {
    const cur = pts[i], next = pts[(i + 1) % n];
    let back;
    if (i === 0) back = az(pts[0][0], pts[0][1], pts[n-1][0], pts[n-1][1]);
    else back = C.norm360(az(pts[(i-1)%n][0], pts[(i-1)%n][1], cur[0], cur[1]) + 180);
    let b = C.norm360(az(cur[0], cur[1], next[0], next[1]) - back);
    rows.push({ beta: b, dist: Math.hypot(next[0] - cur[0], next[1] - cur[1]) });
  }
  return { a01: a01, rows: rows };
}
// 1) 跨 0/360：起始边约 359.9994°，几何轻微非正交避免 0° 转折角
var pts1 = [[0,0],[0.001,-100],[0.9,0.2],[100.001,0.3]];
var g1 = ring(pts1);
var r1 = C.computeClosedTraverse({ x0:0, y0:0, alpha01:g1.a01, angleType:'left', distType:'horiz', angleUnit:0.1, rows:g1.rows });
t('跨0/360 闭合 ok', r1.ok === true, r1.errors);
t('跨0/360 Wβ≈0', Math.abs(r1.WbetaSec) < 1e-5, r1.WbetaSec);
t('跨0/360 终点回起点', Math.abs(r1.endX) < 0.002 && Math.abs(r1.endY) < 0.002, [r1.endX, r1.endY]);
// 2) 大坐标 + 非特殊角 + 边长悬殊
var pts2 = [[3500000,500000],[3500010,500011],[3500800,500020],[3500790,500009]];
var g2 = ring(pts2);
var r2 = C.computeClosedTraverse({ x0:3500000, y0:500000, alpha01:g2.a01, angleType:'left', distType:'horiz', angleUnit:0.1, rows:g2.rows });
t('大坐标 ok', r2.ok === true, r2.errors);
t('大坐标 Wβ≈0', Math.abs(r2.WbetaSec) < 1e-4, r2.WbetaSec);
t('大坐标 终点回起点（<1mm）', Math.abs(r2.endX - 3500000) < 0.001 && Math.abs(r2.endY - 500000) < 0.001, [r2.endX, r2.endY]);
// 3) 最小附合导线 n=2
var r3 = C.computeConnectingTraverse({ x0:0, y0:0, alpha01:180, endX:100, endY:100, endAlpha:90, angleType:'left', distType:'horizontal', angleUnit:0.1, rows:[{beta:180,dist:100},{beta:270,dist:null}] });
t('n=2 附合 ok', r3.ok === true, r3.errors);
t('n=2 终点回 C', Math.abs(r3.rows[1].x - 100) < 1e-9 && Math.abs(r3.rows[1].y - 100) < 1e-9, [r3.rows[1].x, r3.rows[1].y]);
// 4) 竖直角边界
var okSlope = C.computeConnectingTraverse({ x0:0, y0:0, alpha01:180, endX:0, endY:100, endAlpha:45, angleType:'left', distType:'slope', angleUnit:0.1, rows:[{beta:180,dist:100/Math.cos(-45*Math.PI/180),vangle:-45},{beta:270,dist:100,vangle:0},{beta:270,dist:100,vangle:0},{beta:45,dist:null}] });
t('俯角 -45° 合法且改平正确', okSlope.ok === true && Math.abs(okSlope.rows[0].dist - 100) < 1e-6, okSlope.errors);
var bad90 = C.computeConnectingTraverse({ x0:0, y0:0, alpha01:180, endX:0, endY:100, endAlpha:45, angleType:'left', distType:'slope', angleUnit:0.1, rows:[{beta:180,dist:100,vangle:90},{beta:270,dist:100,vangle:0},{beta:270,dist:100,vangle:0},{beta:45,dist:null}] });
t('竖直角 90° 报错', bad90.ok === false, bad90.errors);
// 5) 零误差不含 -0
var r5 = C.computeClosedTraverse({ x0:0,y0:0,alpha01:0,angleType:'left',distType:'horiz',angleUnit:0.1,rows:[{beta:270,dist:100},{beta:270,dist:100},{beta:270,dist:100},{beta:270,dist:100}] });
t('零误差 vBeta 无 -0', r5.rows.every(function(o){ return !Object.is(o.vBeta, -0); }), r5.rows.map(function(o){ return Object.is(o.vBeta,-0)?'-0':o.vBeta; }));
t('零误差 Wβ 为 +0', !Object.is(r5.WbetaSec, -0) && r5.WbetaSec === 0, r5.WbetaSec);
// 6) 精确 0° 与 360° 转折角（掉头）必须能算，不是报错
var zeroRing = C.computeClosedTraverse({ x0:0,y0:0,alpha01:0,angleType:'left',distType:'horiz',angleUnit:0.1,rows:[{beta:0,dist:100},{beta:0,dist:50},{beta:180,dist:50}] });
t('闭合含 0° 转角 ok', zeroRing.ok === true, zeroRing.errors);
t('闭合含 0° 转角 Wβ≈0 且回起点', Math.abs(zeroRing.WbetaSec) < 1e-9 && Math.abs(zeroRing.endX) < 1e-9 && Math.abs(zeroRing.endY) < 1e-9, [zeroRing.WbetaSec, zeroRing.endX, zeroRing.endY]);
var fullRing = C.computeClosedTraverse({ x0:0,y0:0,alpha01:0,angleType:'left',distType:'horiz',angleUnit:0.1,rows:[{beta:360,dist:100},{beta:0,dist:50},{beta:180,dist:50}] });
t('360° 与 0° 等价', fullRing.ok === true && Math.abs(fullRing.WbetaSec - zeroRing.WbetaSec) < 1e-9, fullRing.errors);
var zeroConn = C.computeConnectingTraverse({ x0:0,y0:0,alpha01:0,endX:50,endY:100,endAlpha:90,angleType:'left',distType:'horizontal',angleUnit:0.1,rows:[{beta:0,dist:100},{beta:0,dist:50},{beta:90,dist:100},{beta:180,dist:null}] });
t('附合含 0° 转角 ok 且回 C', zeroConn.ok === true && Math.abs(zeroConn.rows[3].x - 50) < 1e-9 && Math.abs(zeroConn.rows[3].y - 100) < 1e-9, zeroConn.errors);
// 7) 平移计算：1e8 级坐标的精度（以起点为原点算，最后加回）
var big8 = [[100000000.123456, 200000000.654321],[100000200.123456, 200000000.0],[100000200.0, 199999800.0],[100000000.0, 199999800.0]];
var g8 = ring(big8);
var r8 = C.computeClosedTraverse({ x0:big8[0][0], y0:big8[0][1], alpha01:g8.a01, angleType:'left', distType:'horiz', angleUnit:0.1, rows:g8.rows });
t('1e8 坐标 闭合差 <1e-6 m', Math.abs(r8.endX - big8[0][0]) < 1e-6 && Math.abs(r8.endY - big8[0][1]) < 1e-6, [r8.endX - big8[0][0], r8.endY - big8[0][1]]);
t('1e8 坐标 Wβ≈0', Math.abs(r8.WbetaSec) < 1e-6, r8.WbetaSec);
var r9 = C.computeConnectingTraverse({ x0:100000000.0, y0:200000000.0, alpha01:90, endX:100000300.0, endY:200000000.0, endAlpha:90, angleType:'left', distType:'horizontal', angleUnit:0.1, rows:[{beta:180,dist:300},{beta:270,dist:null}] });
t('1e8 坐标 附合终点回 C', Math.abs(r9.rows[1].x - 100000300) < 1e-6 && Math.abs(r9.rows[1].y - 200000000) < 1e-6, [r9.rows[1].x, r9.rows[1].y]);
console.log('合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);