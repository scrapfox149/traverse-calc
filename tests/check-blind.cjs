/* 盲测：数据由妹妹按「设计坐标 + 注入误差」生成，只给真值不给结果。
   判据不经过被测递推：Wβ 必须等于注入误差的代数和；坐标必须落在设计真值附近。 */
const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html', 'utf8');
const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!m) { console.error('未找到 core'); process.exit(1); }
eval(m[1]);
const C = globalThis.TraverseCore;
const DATA = [{"case":"01-附合-左角-平距-零误差","type":"connecting","angleType":"left","distType":"horizontal","x0":0,"y0":0,"alpha01":270,"endX":0,"endY":150,"endAlpha":90,"design":[{"id":"P1","x":200,"y":0},{"id":"P2","x":200,"y":150},{"id":"C","x":0,"y":150}],"rows":[{"id":"A","beta":90,"dist":200,"errBeta":0,"errDist":0},{"id":"P1","beta":270,"dist":150,"errBeta":0,"errDist":0},{"id":"P2","beta":270,"dist":200,"errBeta":0,"errDist":0},{"id":"C","beta":90,"dist":null,"errBeta":0,"errDist":null}]},{"case":"02-附合-左角-平距-常规小误差","type":"connecting","angleType":"left","distType":"horizontal","x0":500,"y0":1000,"alpha01":315,"endX":300,"endY":1400,"endAlpha":135,"design":[{"id":"P1","x":600,"y":1100},{"id":"P2","x":600,"y":1300},{"id":"P3","x":500,"y":1400},{"id":"C","x":300,"y":1400}],"rows":[{"id":"A","beta":90.001111111,"dist":141.424356,"errBeta":4,"errDist":0.003},{"id":"P1","beta":224.998333333,"dist":199.998,"errBeta":-6,"errDist":-0.002},{"id":"P2","beta":225.001388889,"dist":141.425356,"errBeta":5,"errDist":0.004},{"id":"P3","beta":224.999166667,"dist":199.997,"errBeta":-3,"errDist":-0.003},{"id":"C","beta":135.002222222,"dist":null,"errBeta":8,"errDist":null}]},{"case":"03-附合-右角-平距-常规小误差","type":"connecting","angleType":"right","distType":"horizontal","x0":1000,"y0":500,"alpha01":180,"endX":1500,"endY":300,"endAlpha":0,"design":[{"id":"P1","x":1150,"y":650},{"id":"P2","x":1350,"y":650},{"id":"P3","x":1500,"y":500},{"id":"C","x":1500,"y":300}],"rows":[{"id":"A","beta":134.998611111,"dist":212.134034,"errBeta":-5,"errDist":0.002},{"id":"P1","beta":225.001944444,"dist":199.996,"errBeta":7,"errDist":-0.004},{"id":"P2","beta":224.998888889,"dist":212.135034,"errBeta":-4,"errDist":0.003},{"id":"P3","beta":225.0025,"dist":200.005,"errBeta":9,"errDist":0.005},{"id":"C","beta":89.999444444,"dist":null,"errBeta":-2,"errDist":null}]},{"case":"04-附合-左角-斜距天顶距-常规小误差","type":"connecting","angleType":"left","distType":"slope","x0":200,"y0":300,"alpha01":270,"endX":650,"endY":450,"endAlpha":45,"design":[{"id":"P1","x":400,"y":300},{"id":"P2","x":400,"y":450},{"id":"C","x":650,"y":450}],"rows":[{"id":"A","beta":90.000833333,"dist":200.125909,"vangle":88,"errBeta":3,"errDist":0.004},{"id":"P1","beta":269.998611111,"dist":150.202852,"vangle":93,"errBeta":-5,"errDist":-0.003},{"id":"P2","beta":90.001666667,"dist":250.612475,"vangle":86,"errBeta":6,"errDist":0.002},{"id":"C","beta":224.999444444,"dist":null,"vangle":null,"errBeta":-2,"errDist":null}]},{"case":"05-闭合-左角-平距-大误差接近限差","type":"closed","angleType":"left","distType":"horizontal","x0":0,"y0":0,"alpha01":90,"design":[{"id":"P1","x":0,"y":250},{"id":"P2","x":200,"y":250},{"id":"P3","x":300,"y":150},{"id":"P4","x":300,"y":0},{"id":"A","x":0,"y":0}],"rows":[{"id":"A","beta":90.001944444,"dist":250.035,"errBeta":7,"errDist":0.035},{"id":"P1","beta":90.001666667,"dist":200.03,"errBeta":6,"errDist":0.03},{"id":"P2","beta":135.002222222,"dist":141.446356,"errBeta":8,"errDist":0.025},{"id":"P3","beta":135.001388889,"dist":149.972,"errBeta":5,"errDist":-0.028},{"id":"P4","beta":90.001944444,"dist":299.974,"errBeta":7,"errDist":-0.026}]},{"case":"06-附合-右角-平距-第2站角度粗差+30分","type":"connecting","angleType":"right","distType":"horizontal","x0":100,"y0":100,"alpha01":270,"endX":400,"endY":400,"endAlpha":180,"design":[{"id":"P1","x":300,"y":100},{"id":"P2","x":400,"y":200},{"id":"C","x":400,"y":400}],"rows":[{"id":"A","beta":270.000833333,"dist":200.002,"errBeta":3,"errDist":0.002},{"id":"P1","beta":135.5,"dist":141.418356,"errBeta":1800,"errDist":-0.003},{"id":"P2","beta":134.998888889,"dist":200.001,"errBeta":-4,"errDist":0.001},{"id":"C","beta":90.000555556,"dist":null,"errBeta":2,"errDist":null}]}];
function wrap180(d){ var r = (((d + 180) % 360) + 360) % 360 - 180; if (r === -180) r = 180; return r === 0 ? 0 : r; }
let pass = 0, fail = 0;
function chk(name, cond, detail){ if (cond) { pass++; } else { fail++; console.log('FAIL ' + name + '  << ' + JSON.stringify(detail)); } }
const EXPECT = {
  '01-附合-左角-平距-零误差': { maxDev: 0.000001 },
  '02-附合-左角-平距-常规小误差': { maxDev: 0.02 },
  '03-附合-右角-平距-常规小误差': { maxDev: 0.02 },
  '04-附合-左角-斜距天顶距-常规小误差': { maxDev: 0.02 },
  '05-闭合-左角-平距-大误差接近限差': { maxDev: 0.05 },
  '06-附合-右角-平距-第2站角度粗差+30分': { maxDev: 1.0 }
};
DATA.forEach(function(tc){
  var rows = tc.rows.map(function(r){ return { id: r.id, beta: r.beta, dist: r.dist, vangle: r.vangle, incomplete: false }; });
  var res;
  if (tc.type === 'closed') res = C.computeClosedTraverse({ x0: tc.x0, y0: tc.y0, alpha01: tc.alpha01, angleType: tc.angleType, distType: tc.distType, angleUnit: 0.1, rows: rows });
  else res = C.computeConnectingTraverse({ x0: tc.x0, y0: tc.y0, alpha01: tc.alpha01, endX: tc.endX, endY: tc.endY, endAlpha: tc.endAlpha, angleType: tc.angleType, distType: tc.distType, vangleType: 'zenith', angleUnit: 0.1, rows: rows });
  chk(tc.case + ' 能算', res.ok === true, res.errors);
  if (!res.ok) return;
  var s = (tc.angleType === 'right') ? -1 : 1;
  var expW = wrap180(tc.rows.reduce(function(a, r){ return a + r.errBeta; }, 0) / 3600) * 3600;
  var gotW = (tc.type === 'closed') ? res.WbetaSec : s * res.wBeta;
  chk(tc.case + ' Wβ = 注入误差代数和', Math.abs(gotW - expW) < 1e-3, { got: gotW, exp: expW });
  var maxDev = 0, n = tc.design.length;
  for (var i = 0; i < n; i++) {
    var o = res.rows[i + 1];
    if (!o) continue;
    var dx = o.x - tc.design[i].x, dy = o.y - tc.design[i].y;
    maxDev = Math.max(maxDev, Math.sqrt(dx * dx + dy * dy));
  }
  var lim = (EXPECT[tc.case] || {}).maxDev;
  chk(tc.case + ' 与设计真值偏差 ' + (maxDev * 1000).toFixed(1) + 'mm', maxDev <= lim, { maxDev: maxDev, limit: lim });
  if (tc.type === 'connecting') {
    var last = res.rows[res.rows.length - 1];
    chk(tc.case + ' 终点回到已知点', Math.abs(last.x - tc.endX) < 1e-6 && Math.abs(last.y - tc.endY) < 1e-6, { x: last.x, y: last.y });
  } else {
    chk(tc.case + ' 闭合回起点', Math.abs(res.endX - tc.x0) < 1e-6 && Math.abs(res.endY - tc.y0) < 1e-6, { x: res.endX, y: res.endY });
  }
});
// 限差判定：粗差与接近限差的算例必须能被抓到
var lim06 = C.checkClosedLimits({ normKey:'GB50026-2020', level:'四等', n:5, WbetaSec:1801, f:0.72, totalDist:541 });
chk('06 粗差被四等限差判超限', lim06.items.some(function(x){ return x.level === 'err' && x.text.indexOf('角度闭合差') >= 0; }), lim06.items);
var lim05a = C.checkClosedLimits({ normKey:'GB50026-2020', level:'一级', n:5, WbetaSec:33, f:0.103, totalDist:1240 });
chk('05 大误差按一级超限', lim05a.items.some(function(x){ return x.level === 'err'; }), lim05a.items);
var lim05b = C.checkClosedLimits({ normKey:'GB50026-2020', level:'二级', n:5, WbetaSec:33, f:0.103, totalDist:1240 });
chk('05 同一组数据按二级合格', !lim05b.items.some(function(x){ return x.level === 'err'; }), lim05b.items);
console.log('合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);