const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html', 'utf8');
const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!m) { console.error('未找到 core'); process.exit(1); }
eval(m[1]);
const C = globalThis.TraverseCore;
let pass = 0, fail = 0;
const t = (n, c, d) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (d ? '  << ' + d : '')); } };
const has = (r, lv, sub) => r.items.some(x => x.level === lv && x.text.includes(sub));

// 平均边长：国标是上限
let r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500', rows:[{dist:100},{dist:100},{dist:100}] });
t('国标 平均100 = 上限 → ok', has(r, 'ok', '≤ 规范上限 100'), JSON.stringify(r.items));
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500', rows:[{dist:110},{dist:110},{dist:110}] });
t('国标 平均110 > 上限 → err', has(r, 'err', '超过规范上限 100'), JSON.stringify(r.items));
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500', rows:[{dist:80},{dist:80},{dist:80}] });
t('国标 平均80 偏短 → 仍 ok', !has(r, 'err', '平均边长') && has(r, 'ok', '≤ 规范上限'), JSON.stringify(r.items));

// 轨交是"应符合"，只提示
r = C.checkLimits({ normKey:'GBT50308-2017', scale:'1:500', rows:[{dist:200},{dist:200},{dist:200}] });
t('轨交 平均200 → info 不判超限', has(r, 'info', '未明确此值为上限') && !has(r, 'err', '平均边长'), JSON.stringify(r.items));

// 其余回归
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500', overrides:{maxEdges:'abc'}, rows:[{dist:100}] });
t('非法输入 → err', has(r, 'err', '不是有效正数'), '');
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500', overrides:{maxEdges:'3'}, rows:[{dist:100}] });
t('填回原值 → 不算自定义', r.changed.length === 0, r.basis);
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500', rows:[] });
t('n=0 → 不判 ok', !has(r, 'ok', '边数'), '');
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500', rows:[{dist:100},{dist:''},{dist:100}] });
t('边长缺失 → warn', has(r, 'warn', '没有有效边长'), '');
r = C.checkLimits({ normKey:'GBT50308-2017', scale:'1:5000', rows:[{dist:100}] });
t('缺比例尺 → warn', has(r, 'warn', '未收录「1:5000」'), '');
r = C.checkLimits({ normKey:'CJJT8-2011', scale:'1:500', rows:[{dist:100}] });
t('CJJT8 → 图根支导线 6.3.6', r.basis.includes('图根支导线（6.3.6 + 表 6.3.5）'), r.basis);
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500', rows:[{dist:100}] });
t('国标 → 适用前提', has(r, 'info', '困难地区'), '');
t('国标 → 说明含不应超过', has(r, 'info', '不应超过表 5.2.8'), '');

const tr = C.computeTraverse({ x0:1000, y0:2000, alpha0:90, angleType:'left', distType:'horiz',
  rows:[{id:1,beta:270,dist:100,zenith:90},{id:2,beta:180,dist:50,zenith:90}] });
t('回归 点2=(1150,2000)', Math.abs(tr.rows[1].x-1150)<1e-6 && Math.abs(tr.rows[1].y-2000)<1e-6, tr.rows[1].x+','+tr.rows[1].y);

console.log('\n合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
