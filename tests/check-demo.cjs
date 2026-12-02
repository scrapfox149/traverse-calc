/* 界面「载入算例」的三套算例（加长版：9 边 / 10 点环 / 10 站），与 loadDemo 同一组数据。 */
const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html','utf8');
const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!m) { console.error('未找到 core'); process.exit(1); }
eval(m[1]);
const C = globalThis.TraverseCore;
let pass = 0, fail = 0;
function chk(name, cond, detail){ if (cond) { pass++; } else { fail++; console.log('FAIL ' + name + '  << ' + JSON.stringify(detail)); } }
function near(x, exp, tol){ return Math.abs(x - exp) <= tol; }
function ang(s){ return C.parseAngle(s, 'dms').deg; }
const openRows = [
  { id:'P1', angle:'352 52 34.9', dist:228.039 },
  { id:'P2', angle:'168 41 21.2', dist:268.325 },
  { id:'P3', angle:'161 34 00.2', dist:282.848 },
  { id:'P4', angle:'206 33 50.2', dist:316.226 },
  { id:'P5', angle:'178 59 46.7', dist:288.448 },
  { id:'P6', angle:'196 04 18.9', dist:340.585 },
  { id:'P7', angle:'189 16 25.4', dist:349.862 },
  { id:'P8', angle:'190 24 24.8', dist:341.758 },
  { id:'P9', angle:'194 32 55.3', dist:382.103 }
];
const openDesign = [[500180,300140],[500420,300260],[500700,300300],[500960,300480],[501200,300640],[501420,300900],[501600,301200],[501720,301520],[501760,301900]];
const ro = C.computeTraverse({ x0:500000, y0:300000, alpha0:ang('45.0000'), angleMode:'turning', angleType:'left', distType:'horiz', rows: openRows.map(r=>({id:r.id,beta:ang(r.angle),dist:r.dist})) });
let maxO=0; ro.rows.forEach((r,i)=>{ maxO=Math.max(maxO, Math.hypot(r.x-openDesign[i][0], r.y-openDesign[i][1])); });
console.log('实际 支导线: total='+ro.totalDist.toFixed(3)+' maxDev='+(maxO*1000).toFixed(2)+'mm');
chk('支导线 能算', ro.ok===true, ro.errors);
chk('支导线 总长 2798.19', near(ro.totalDist, 2798.19, 0.05), ro.totalDist);
chk('支导线 偏差 71.8mm', near(maxO*1000, 71.8, 2.0), maxO*1000);
const ringRows = [
  { id:'P1', angle:'219 55 20.4', dist:360.560 },
  { id:'P2', angle:'221 49 18.6', dist:353.549 },
  { id:'P3', angle:'219 04 26', dist:367.973 },
  { id:'P4', angle:'210 16 14.9', dist:368.779 },
  { id:'P5', angle:'213 05 11.5', dist:341.765 },
  { id:'P6', angle:'218 28 55.7', dist:349.853 },
  { id:'P7', angle:'218 52 20.3', dist:363.462 },
  { id:'P8', angle:'213 35 27.5', dist:347.128 },
  { id:'P9', angle:'222 09 55', dist:362.220 },
  { id:'P10', angle:'202 43 51', dist:354.397 }
];
const ringDesign = [[500300,299800],[500650,299850],[500900,300120],[500980,300480],[500860,300800],[500560,300980],[500200,300930],[499940,300700],[499900,300340]];
const rr = C.computeClosedTraverse({ x0:500000, y0:300000, alpha01:ang('326 18 35.8'), angleType:'left', distType:'horiz', angleUnit:0.1, rows: ringRows.map(r=>({id:r.id,beta:ang(r.angle),dist:r.dist})) });
let maxR=0; for(let i=1;i<rr.rows.length;i++){ maxR=Math.max(maxR, Math.hypot(rr.rows[i].x-ringDesign[i-1][0], rr.rows[i].y-ringDesign[i-1][1])); }
console.log('实际 闭合: total='+rr.totalDist.toFixed(3)+' Wb='+rr.WbetaSec.toFixed(3)+' f='+(rr.f*1000).toFixed(3)+'mm maxDev='+(maxR*1000).toFixed(2)+'mm K=1/'+Math.round(rr.Kdenom));
chk('闭合 能算', rr.ok===true, rr.errors);
chk('闭合 总长 3569.69', near(rr.totalDist, 3569.69, 0.05), rr.totalDist);
chk('闭合 Wβ=+61.0″', near(rr.WbetaSec, 61.0, 0.2), rr.WbetaSec);
chk('闭合 f=5.45mm', near(rr.f*1000, 5.45, 0.3), rr.f*1000);
chk('闭合 终点回起点', near(rr.endX, 500000, 0.003) && near(rr.endY, 300000, 0.003), [rr.endX, rr.endY]);
chk('闭合 与设计真值偏差', near(maxR*1000, 5.7, 1.0), maxR*1000);
chk('闭合 fx=-1.806mm', near(rr.fx*1000, -1.806, 0.002), rr.fx*1000);
chk('闭合 fy=-5.146mm', near(rr.fy*1000, -5.146, 0.002), rr.fy*1000);
chk('闭合 vβ 序列（第4站 -6.0）', rr.rows.map(function(o){return o.vBeta.toFixed(1);}).join(',') === '-6.1,-6.1,-6.1,-6.0,-6.1,-6.1,-6.1,-6.1,-6.1,-6.1', rr.rows.map(function(o){return o.vBeta.toFixed(1);}));
const connRows = [
  { id:'P1', angle:'90 00 06', dist:340.004 },
  { id:'P2', angle:'191 01 12.9', dist:412.306 },
  { id:'P3', angle:'191 26 06.3', dist:440.460 },
  { id:'P4', angle:'183 08 51.3', dist:422.016 },
  { id:'P5', angle:'170 14 40.2', dist:374.838 },
  { id:'P6', angle:'165 49 36.9', dist:322.486 },
  { id:'P7', angle:'168 41 21.2', dist:316.234 },
  { id:'P8', angle:'150 15 24.4', dist:305.938 },
  { id:'P9', angle:'152 38 56.4', dist:256.130 },
  { id:'C', angle:'268 39 40.3', dist:null }
];
const connDesign = [[500300,300160],[500620,300420],[500900,300760],[501150,301100],[501420,301360],[501700,301520],[502000,301620],[502300,301560],[502500,301400]];
const rc = C.computeConnectingTraverse({ x0:500000, y0:300000, alpha01:ang('298 04 21'), endX:502500, endY:301400, endAlpha:ang('50 00 00'), angleType:'left', distType:'horizontal', angleUnit:0.1, rows: connRows.map(r=>({id:r.id,beta:ang(r.angle),dist:r.dist})) });
let maxC=0; if(rc.ok){ for(let j=1;j<rc.rows.length;j++){ const d=connDesign[j-1]; if(!d) continue; maxC=Math.max(maxC, Math.hypot(rc.rows[j].x-d[0], rc.rows[j].y-d[1])); } }
console.log('实际 附合: ok='+rc.ok+' total='+(rc.ok?rc.sumD.toFixed(3):'-')+' Wb='+(rc.ok?rc.wBeta.toFixed(3):JSON.stringify(rc.errors).slice(0,120))+' f='+(rc.ok?(rc.f*1000).toFixed(3):'-')+'mm maxDev='+(maxC*1000).toFixed(2)+'mm');
chk('附合 能算', rc.ok===true, rc.errors);
chk('附合 总长 3190.41', near(rc.sumD, 3190.41, 0.05), rc.sumD);
chk('附合 Wβ=17.0″', near(rc.wBeta, 17.0, 0.3), rc.wBeta);
chk('附合 f=23.6mm', near(rc.f*1000, 23.6, 1.0), rc.f*1000);
chk('附合 终点回 C', near(rc.rows[9].x, 502500, 0.003) && near(rc.rows[9].y, 301400, 0.003), [rc.rows[9].x, rc.rows[9].y]);
chk('附合 fx=-12.781mm', near(rc.fx*1000, -12.781, 0.002), rc.fx*1000);
chk('附合 fy=+19.880mm', near(rc.fy*1000, 19.880, 0.002), rc.fy*1000);
chk('附合 vβ 序列（第4站 -1.6）', rc.rows.map(function(o){return o.vBeta.toFixed(1);}).join(',') === '-1.7,-1.7,-1.7,-1.6,-1.7,-1.7,-1.7,-1.7,-1.7,-1.7', rc.rows.map(function(o){return o.vBeta.toFixed(1);}));
console.log('合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);