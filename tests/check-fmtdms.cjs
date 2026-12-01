const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html', 'utf8');
eval(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1]);
const C = globalThis.TraverseCore;
let pass = 0, fail = 0;
const t = (n, c, d) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (d ? '  << ' + d : '')); } };

const deg = 120 + 15/60 + 12.43/3600;
t('fmtDMS 保留 0.1″', C.fmtDMS(deg) === '120°15′12.4″', C.fmtDMS(deg));
t('fmtDMS 整秒不带小数', C.fmtDMS(90 + 45/60 + 36/3600) === '90°45′36″', C.fmtDMS(90 + 45/60 + 36/3600));
t('fmtDMS 59.97 进位', C.fmtDMS(10 + 59/60 + 59.97/3600) === '11°00′00″', C.fmtDMS(10 + 59/60 + 59.97/3600));

// 空格分隔解析回归
[['120 15 12.43', 120+15/60+12.43/3600],
 ['120 15', 120+15/60],
 ['120.151243', 120+15/60+12.43/3600],
 ['90°45′36″', 90+45/60+36/3600]].forEach(([s, want]) => {
  const r = C.parseAngle(s, 'dms');
  t('解析 ' + JSON.stringify(s), r.ok && Math.abs(r.deg - want) < 1e-9, r.ok ? String(r.deg) : r.msg);
});

// 坐标回归不能动
const tr = C.computeTraverse({ x0:1000, y0:2000, alpha0:90, angleType:'left', distType:'horiz',
  rows:[{id:1,beta:270,dist:100,zenith:90},{id:2,beta:180,dist:50,zenith:90}] });
t('回归 点2=(1150,2000)', Math.abs(tr.rows[1].x-1150)<1e-6 && Math.abs(tr.rows[1].y-2000)<1e-6, tr.rows[1].x+','+tr.rows[1].y);

console.log('\n合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
