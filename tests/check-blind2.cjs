/* 盲测第二批（2026-12-02）：跨 0/360、大坐标+边长悬殊、n=2、斜距俯角、极端转折角、中间断链。
   判据不经过被测递推：Wβ 必须等于注入误差代数和；坐标对设计真值；断链必须被拒。 */
const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html','utf8');
const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!m) { console.error('未找到 core'); process.exit(1); }
eval(m[1]);
const C = globalThis.TraverseCore;
const DATA = [{"case":"07-闭合-左角-平距-跨0度起始边非正交","type":"closed","angleType":"left","distType":"horizontal","x0":1000,"y0":1000,"alpha01":359.9995,"design":[{"id":"P1","x":1200,"y":999.998254671},{"id":"P2","x":1212,"y":815},{"id":"P3","x":992,"y":828},{"id":"A","x":1000,"y":1000}],"rows":[{"id":"A","beta":92.663611877,"dist":200.003,"errBeta":4,"errDist":0.003},{"id":"P1","beta":93.710429835,"dist":185.385039,"errBeta":-5,"errDist":-0.002},{"id":"P2","beta":82.908620619,"dist":220.387756,"errBeta":6,"errDist":0.004},{"id":"P3","beta":90.717893225,"dist":172.182946,"errBeta":-3,"errDist":-0.003}]},{"case":"08-闭合-左角-平距-大坐标非特殊角边长悬殊","type":"closed","angleType":"left","distType":"horizontal","x0":3500000,"y0":500000,"alpha01":36.869897646,"design":[{"id":"P1","x":3500012,"y":500009},{"id":"P2","x":3500780,"y":499785},{"id":"P3","x":3500450,"y":499420},{"id":"A","x":3500000,"y":500000}],"rows":[{"id":"A","beta":89.061701034,"dist":15.002,"errBeta":-6,"errDist":0.002},{"id":"P1","beta":126.871286535,"dist":799.995,"errBeta":5,"errDist":-0.005},{"id":"P2","beta":64.14205705,"dist":492.064988,"errBeta":-4,"errDist":0.003},{"id":"P3","beta":79.925510937,"dist":734.094086,"errBeta":7,"errDist":-0.004}]},{"case":"09-附合-左角-平距-最小两站单边","type":"connecting","angleType":"left","distType":"horizontal","x0":100,"y0":200,"alpha01":285,"endX":340,"endY":380,"endAlpha":120,"design":[{"id":"C","x":340,"y":380}],"rows":[{"id":"A","beta":111.871008757,"dist":300.003,"errBeta":4,"errDist":0.003},{"id":"C","beta":263.128435687,"dist":null,"errBeta":-6,"errDist":null}]},{"case":"10-附合-左角-斜距-俯角与天顶距","type":"connecting","angleType":"left","distType":"slope","vangleType":"vangle","x0":500,"y0":500,"alpha01":250,"endX":910,"endY":790,"endAlpha":110,"design":[{"id":"P1","x":660,"y":620},{"id":"P2","x":810,"y":620},{"id":"C","x":910,"y":790}],"rows":[{"id":"A","beta":146.871286535,"dist":230.943108,"vangle":-30,"errBeta":5,"errDist":0.003},{"id":"P1","beta":143.128991243,"dist":152.311992,"vangle":-10,"errBeta":-4,"errDist":-0.002},{"id":"P2","beta":239.536121747,"dist":204.19238,"vangle":15,"errBeta":6,"errDist":0.004},{"id":"C","beta":230.464711586,"dist":null,"vangle":null,"errBeta":-3,"errDist":null}]},{"case":"11-附合-左角-平距-极端转折角近0与近360","type":"connecting","angleType":"left","distType":"horizontal","x0":0,"y0":0,"alpha01":0,"endX":0.003588,"endY":240,"endAlpha":180,"design":[{"id":"P1","x":0,"y":200},{"id":"P2","x":0.003054,"y":20},{"id":"C","x":0.003588,"y":240}],"rows":[{"id":"A","beta":90.000555556,"dist":200.002,"errBeta":2,"errDist":0.002},{"id":"P1","beta":0.000138785,"dist":179.997,"errBeta":-3,"errDist":-0.003},{"id":"P2","beta":359.999722142,"dist":220.002,"errBeta":3,"errDist":0.002},{"id":"C","beta":269.999027961,"dist":null,"errBeta":-4,"errDist":null}]},{"case":"12-附合-左角-平距-中间行incomplete断链","type":"connecting","angleType":"left","distType":"horizontal","x0":200,"y0":100,"alpha01":270,"endX":320,"endY":460,"endAlpha":210,"design":[{"id":"P1","x":350,"y":100},{"id":"P2","x":470,"y":220},{"id":"P3","x":470,"y":380},{"id":"C","x":320,"y":460}],"rows":[{"id":"A","beta":90.000833333,"dist":150.002,"errBeta":3,"errDist":0.002},{"id":"P1","beta":224.998888889,"dist":169.702627,"errBeta":-4,"errDist":-0.003},{"id":"P2","beta":null,"dist":null,"errBeta":null,"errDist":null,"incomplete":true},{"id":"P3","beta":241.926957509,"dist":169.999,"errBeta":-2,"errDist":-0.001},{"id":"C","beta":238.073598047,"dist":null,"errBeta":4,"errDist":null}]}];
function wrap180(d){ var r = (((d + 180) % 360) + 360) % 360 - 180; if (r === -180) r = 180; return r === 0 ? 0 : r; }
let pass = 0, fail = 0;
function chk(name, cond, detail){ if (cond) { pass++; } else { fail++; console.log('FAIL ' + name + '  << ' + JSON.stringify(detail)); } }
DATA.forEach(function(tc){
  var rows = tc.rows.map(function(r){ return { id:r.id, beta:r.beta, dist:r.dist, vangle:r.vangle, incomplete:r.incomplete === true }; });
  var res;
  if (tc.type === 'closed') res = C.computeClosedTraverse({ x0:tc.x0,y0:tc.y0,alpha01:tc.alpha01,angleType:tc.angleType,distType:tc.distType,vangleType:tc.vangleType,angleUnit:0.1,rows:rows });
  else res = C.computeConnectingTraverse({ x0:tc.x0,y0:tc.y0,alpha01:tc.alpha01,endX:tc.endX,endY:tc.endY,endAlpha:tc.endAlpha,angleType:tc.angleType,distType:tc.distType,vangleType:tc.vangleType,angleUnit:0.1,rows:rows });
  if (tc.case.indexOf('12-') === 0) {
    chk(tc.case + ' 中间 incomplete 必须被拒', res.ok === false && res.errors.some(function(e){ return e && e.row === 2; }), res.errors);
    return;
  }
  chk(tc.case + ' 能算', res.ok === true, res.errors);
  if (!res.ok) return;
  var s = (tc.angleType === 'right') ? -1 : 1;
  var sum = tc.rows.reduce(function(a, r){ return a + (r.errBeta == null ? 0 : r.errBeta); }, 0);
  var expW = wrap180(sum / 3600) * 3600;
  var gotW = (tc.type === 'closed') ? res.WbetaSec : s * res.wBeta;
  chk(tc.case + ' Wβ', Math.abs(gotW - expW) < 0.01, { got: gotW, exp: expW });
  var maxDev = 0, n = tc.design.length;
  for (var i = 0; i < n; i++) { var o = res.rows[i + 1]; if (!o) continue; var dx = o.x - tc.design[i].x, dy = o.y - tc.design[i].y; maxDev = Math.max(maxDev, Math.sqrt(dx*dx + dy*dy)); }
  chk(tc.case + ' 各点偏差 <5cm', maxDev < 0.05, maxDev);
  if (tc.type === 'connecting') { var last = res.rows[res.rows.length-1]; chk(tc.case + ' 终点回 C', Math.abs(last.x - tc.endX) < 1e-6 && Math.abs(last.y - tc.endY) < 1e-6, { x:last.x, y:last.y }); }
  else { chk(tc.case + ' 闭合回起点', Math.abs(res.endX - tc.x0) < 1e-6 && Math.abs(res.endY - tc.y0) < 1e-6, { x:res.endX, y:res.endY }); }
});
console.log('合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);