/* 终审复审修复回归：妹妹 2026-12-02 终审提出的 8 个问题，逐条锁定。 */
const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html','utf8');
eval(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1]);
const C = globalThis.TraverseCore;
let pass = 0, fail = 0;
function t(n, c, d){ if (c) { pass++; } else { fail++; console.log('FAIL ' + n + '  << ' + JSON.stringify(d)); } }
// 1. 外角环 theoryBeta = (n+2)·180，不能写死 (n-2)·180
var ring = []; for (var i = 0; i < 6; i++) ring.push({ id:'P'+i, beta:240, dist:400 });
var rr = C.computeClosedTraverse({ x0:0,y0:0,alpha01:0,angleType:'left',distType:'horiz',angleUnit:0.1,rows:ring });
t('外角环 theoryBeta=1440', rr.theoryBeta === 1440, rr.theoryBeta);
t('外角环 sumBeta=theoryBeta', Math.abs(rr.sumBeta - rr.theoryBeta) < 1e-9, [rr.sumBeta, rr.theoryBeta]);
// 2. 闭合末尾空行容忍
var rr2 = C.computeClosedTraverse({ x0:0,y0:0,alpha01:0,angleType:'left',distType:'horiz',rows:ring.concat([{id:'tail',beta:null,dist:null}]) });
t('闭合末尾空行不报错', rr2.ok === true && rr2.errors.length === 0, rr2.errors);
// 3. 负零
var rr3 = C.computeClosedTraverse({ x0:0,y0:0,alpha01:0,angleType:'left',distType:'horiz',rows:ring });
t('vdx 无 -0', !Object.is(rr3.rows[0].vdx, -0) && !Object.is(rr3.rows[0].vdy, -0), [rr3.rows[0].vdx, rr3.rows[0].vdy]);
// 4. 附合 angleCount / edgeCount（限差平均边长分母）
var conn = []; for (var j = 0; j < 10; j++) conn.push({ id:'P'+j, beta:180, dist:j === 9 ? null : 300 });
var rc = C.computeConnectingTraverse({ x0:0,y0:0,alpha01:0,endX:0,endY:0,endAlpha:0,angleType:'left',distType:'horizontal',angleUnit:0.1,rows:conn });
t('附合 angleCount=10', rc.angleCount === 10, rc.angleCount);
t('附合 edgeCount=9', rc.edgeCount === 9, rc.edgeCount);
// 5. 附合异常闭合差给 warnings（起算方向反 180° 的典型场景）
var warnRows = []; for (var k = 0; k < 9; k++) warnRows.push({ id:'P'+k, beta:0, dist:k === 8 ? null : 300 });
var rw = C.computeConnectingTraverse({ x0:0,y0:0,alpha01:180,endX:0,endY:0,endAlpha:0,angleType:'left',distType:'horizontal',angleUnit:0.1,rows:warnRows });
t('附合 180° 闭合差给 warn', Math.abs(rw.wBeta) >= 648000 && rw.warnings.length > 0, [rw.wBeta, rw.warnings.length]);
// 6. 支导线天顶距兼容（天顶距 85° = 竖直角 5°，平距 = 100·cos5° ≈ 99.6195）
var rz = C.computeTraverse({ x0:0,y0:0,alpha0:0,angleMode:'turning',angleType:'left',distType:'slope',vangleType:'zenith',rows:[{ id:1, beta:0, dist:100, vangle:85 }] });
t('支导线 zenith 平距', Math.abs(rz.rows[0].dist - 99.6195) < 0.001, rz.rows[0].dist);
// 7. 支导线转折角范围校验
var rb = C.computeTraverse({ x0:0,y0:0,alpha0:0,angleType:'left',distType:'horiz',rows:[{ id:1, beta:-90, dist:100 }] });
t('支导线 beta=-90 报错', rb.ok === false, rb.ok);
// 8. parseAngle 负号位置错误不能被当空格吞掉
var pa = C.parseAngle('120 -30 00', 'dms');
t('parseAngle 负号错位报错', pa.ok === false, pa);
// 9. 相对闭合差显示向下取整（14999.6 显示 1/14999 而不是 1/15000）
var out = C.checkClosedLimits({ normKey:'GB50026-2020', level:'四等', overrides:{}, n:4, WbetaSec:0, f:1, totalDist:14999.6 });
var line = (out.items || []).filter(function(x){ return x.text.indexOf('相对闭合差') >= 0; })[0] || {};
t('K 显示取整一致', String(line.text || '').indexOf('1/14999') >= 0, line.text);
console.log('合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);