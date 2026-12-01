const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html', 'utf8');
eval(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1]);
const C = globalThis.TraverseCore;
let pass = 0, fail = 0;
const t = (n, c, d) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (d ? '  << ' + d : '')); } };
const has = (r, lv, sub) => r.items.some(x => x.level === lv && x.text.includes(sub));
const rows3 = [{dist:100},{dist:100},{dist:100}];

// ① 误报：轨交/CJJ 选合法比例尺不该报"未收录"
let r = C.checkLimits({ normKey:'GBT50308-2017', scale:'1:500', rows:rows3 });
t('轨交1:500 不误报未收录', !has(r, 'warn', '未收录'), JSON.stringify(r.items.filter(x=>x.level==='warn')));
r = C.checkLimits({ normKey:'CJJT8-2011', scale:'1:500', rows:rows3 });
t('CJJ1:500 不误报未收录', !has(r, 'warn', '未收录'), JSON.stringify(r.items.filter(x=>x.level==='warn')));
r = C.checkLimits({ normKey:'GBT50308-2017', scale:'1:5000', rows:rows3 });
t('轨交1:5000 该报缺失', has(r, 'warn', '未收录「1:5000」'), '');

// ② 空表不该亮绿
r = C.checkLimits({ normKey:'GBT50308-2017', scale:'1:500', rows:[] });
t('空表 总长不亮ok', !has(r, 'ok', '导线总长'), JSON.stringify(r.items));
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500', rows:[],
  customs:[{metric:'edges', cmp:'max', limit:'3', name:'边数'}] });
t('空表 自定边数不亮ok', !has(r, 'ok', '自定上限'), JSON.stringify(r.items));

// ③ 部分边长空 → 自定项降 info
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500', rows:[{dist:50},{dist:''},{dist:''},{dist:''}],
  customs:[{metric:'totalLen', cmp:'max', limit:'200', name:'总长'}] });
t('部分空 自定项不亮ok', !has(r, 'ok', '自定上限'), JSON.stringify(r.items.filter(x=>x.text.includes('总长'))));
t('部分空 标注仅计入', has(r, 'info', '仅计入 1/4'), '');

// ④ ratio 需 2 条边
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500', rows:[{dist:100}],
  customs:[{metric:'ratio', cmp:'max', limit:'2', name:'比'}] });
t('ratio 单边算不出', has(r, 'info', '至少要 2 条有效边长'), JSON.stringify(r.items));

// ⑤ 阈值 0 / 负数
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500', rows:rows3,
  customs:[{metric:'totalLen', cmp:'max', limit:'0', name:'零'}] });
t('阈值0 被拦', has(r, 'err', '不是有效正数'), '');
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500', rows:rows3,
  customs:[{metric:'totalLen', cmp:'max', limit:'-5', name:'负'}] });
t('阈值负 被拦', has(r, 'err', '不是有效正数'), '');

// ⑥ 数据不全 + 坏阈值 → 先报阈值
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500', rows:[],
  customs:[{metric:'totalLen', cmp:'max', limit:'abc', name:'坏'}] });
t('数据不全也先报坏阈值', has(r, 'err', '不是有效正数'), JSON.stringify(r.items));

// ⑦ 轨交平均边长：一律 info，不亮 ok
r = C.checkLimits({ normKey:'GBT50308-2017', scale:'1:500', rows:[{dist:80},{dist:80}] });
t('轨交平均边长 不亮ok', !has(r, 'ok', '平均边长'), JSON.stringify(r.items.filter(x=>x.text.includes('平均边长'))));
t('轨交平均边长 给 info', has(r, 'info', '未明确此值为上限'), '');

// ⑧ 覆盖后文案改"自定义上限"
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500', overrides:{maxEdges:'6'}, rows:[{dist:100},{dist:100},{dist:100},{dist:100},{dist:100},{dist:100},{dist:100}] });
t('覆盖后说自定义上限', has(r, 'err', '超过自定义上限 6'), JSON.stringify(r.items));

// ⑨ 未知 metric / cmp
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500', rows:rows3,
  customs:[{metric:'wtf', cmp:'max', limit:'1', name:'X'}] });
t('未知 metric 报错', has(r, 'err', '不认识'), '');

console.log('\n合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
