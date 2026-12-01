const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html', 'utf8');
const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
eval(m[1]);
const C = globalThis.TraverseCore;
let pass = 0, fail = 0;
const t = (n, c, d) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (d ? '  << ' + d : '')); } };
const has = (r, lv, sub) => r.items.some(x => x.level === lv && x.text.includes(sub));

// 总长上限 200，实际 300
let r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500',
  rows:[{dist:100},{dist:100},{dist:100}],
  customs:[{metric:'totalLen', cmp:'max', limit:'200', name:'总长不超200'}] });
t('总长超自定上限 → err', has(r, 'err', '超过自定上限 200'), JSON.stringify(r.items));
t('basis 标注非规范', r.basis.includes('用户自定限值 1 项（非规范）'), r.basis);

// 总长下限 500，实际 300
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500',
  rows:[{dist:100},{dist:100},{dist:100}],
  customs:[{metric:'totalLen', cmp:'min', limit:'500', name:'总长不少于500'}] });
t('总长低于自定下限 → err', has(r, 'err', '小于自定下限 500'), JSON.stringify(r.items));

// 边长比
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500',
  rows:[{dist:100},{dist:300},{dist:100}],
  customs:[{metric:'ratio', cmp:'max', limit:'2', name:'长短边比'}] });
t('长短边比 3 > 2 → err', has(r, 'err', '超过自定上限 2'), JSON.stringify(r.items));

// 最长边
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500',
  rows:[{dist:100},{dist:150}],
  customs:[{metric:'maxSide', cmp:'max', limit:'120', name:'单边不超120'}] });
t('最长边超限 → err', has(r, 'err', '超过自定上限 120'), JSON.stringify(r.items));

// 非法阈值
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500',
  rows:[{dist:100}], customs:[{metric:'totalLen', cmp:'max', limit:'abc', name:'坏阈值'}] });
t('非法阈值 → err', has(r, 'err', '不是有效正数'), JSON.stringify(r.items));

// 空数据
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500', rows:[],
  customs:[{metric:'totalLen', cmp:'max', limit:'200', name:'总长'}] });
t('空数据 → info 不算不出来', has(r, 'info', '暂时算不出来'), JSON.stringify(r.items));

// 不传 customs 不崩
r = C.checkLimits({ normKey:'GB50026-2020', scale:'1:500', rows:[{dist:100}] });
t('无 customs 正常', !r.basis.includes('用户自定'), r.basis);

console.log('\n合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
