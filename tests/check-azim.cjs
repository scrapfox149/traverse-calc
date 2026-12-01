const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html', 'utf8');
eval(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1]);
const C = globalThis.TraverseCore;
let pass = 0, fail = 0;
const t = (n, c, d) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (d ? '  << ' + d : '')); } };

// 用户真实数据：方位角模式
let r = C.computeTraverse({
  x0: 3823566.221, y0: 513119.9175, alpha0: 210.973583,
  angleMode: 'azimuth', angleType: 'left', distType: 'horiz',
  rows: [{ id: 1, beta: 31.000122, dist: 63.499936 }]
});
const p = r.rows[0];
t('方位角模式 命中用户目标 X', Math.abs(p.x - 3823620.651) < 0.002, p.x.toFixed(3));
t('方位角模式 命中用户目标 Y', Math.abs(p.y - 513152.6225) < 0.002, p.y.toFixed(3));
t('方位角模式 方位角=31°', Math.abs(p.alpha - 31.000122) < 1e-6, p.alpha.toFixed(4));

// 方位角模式 a0 可以为空
r = C.computeTraverse({ x0: 0, y0: 0, alpha0: null, angleMode: 'azimuth',
  rows: [{ id: 1, beta: 90, dist: 100 }] });
t('方位角模式 a0 可空', r.ok && Math.abs(r.rows[0].x) < 1e-9 && Math.abs(r.rows[0].y - 100) < 1e-9,
  JSON.stringify({ ok: r.ok, x: r.rows[0].x, y: r.rows[0].y }));

// 转角模式回归（不能受新参数影响）
r = C.computeTraverse({ x0: 1000, y0: 2000, alpha0: 90, angleType: 'left', distType: 'horiz',
  rows: [{ id: 1, beta: 270, dist: 100, zenith: 90 }, { id: 2, beta: 180, dist: 50, zenith: 90 }] });
t('转角模式回归 点2=(1150,2000)',
  Math.abs(r.rows[1].x - 1150) < 1e-6 && Math.abs(r.rows[1].y - 2000) < 1e-6,
  r.rows[1].x + ',' + r.rows[1].y);

// 转角模式 a0 必填
r = C.computeTraverse({ x0: 0, y0: 0, alpha0: null, rows: [{ id: 1, beta: 90, dist: 100 }] });
t('转角模式 a0 缺失仍报错', !r.ok, JSON.stringify(r.errors));

// 多行方位角
r = C.computeTraverse({ x0: 0, y0: 0, alpha0: 0, angleMode: 'azimuth',
  rows: [{ id: 1, beta: 0, dist: 10 }, { id: 2, beta: 90, dist: 20 }, { id: 3, beta: 180, dist: 5 }] });
t('多行方位角累加', Math.abs(r.rows[2].x - 5) < 1e-9 && Math.abs(r.rows[2].y - 20) < 1e-9,
  JSON.stringify({ x: r.rows[2].x, y: r.rows[2].y }));

console.log('\n合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
