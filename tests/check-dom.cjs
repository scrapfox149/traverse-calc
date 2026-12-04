const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html', 'utf8');

// 1) 所有 id
const ids = new Set();
let m;
const reId = /\bid="([^"]+)"/g;
while ((m = reId.exec(html))) ids.add(m[1]);

// 2) $('x') 引用
const refs = new Set();
const reRef = /\$\(\s*'([^']+)'\s*\)/g;
while ((m = reRef.exec(html))) refs.add(m[1]);

const missing = [...refs].filter(x => !ids.has(x));
console.log('id 总数 ' + ids.size + ' | 引用 ' + refs.size);
console.log(missing.length ? 'MISSING $() 引用: ' + missing.join(', ') : 'PASS 所有 $() 引用都有对应 id');

// 3) 重复 id
const cnt = {};
const reId2 = /\bid="([^"]+)"/g;
while ((m = reId2.exec(html))) cnt[m[1]] = (cnt[m[1]] || 0) + 1;
const dup = Object.keys(cnt).filter(k => cnt[k] > 1);
console.log(dup.length ? 'DUPLICATE id: ' + dup.join(', ') : 'PASS id 无重复');

// 4) 两个 script 段各自做语法检查
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(x => x[1]);
console.log('script 段数: ' + scripts.length);
let ok = true;
scripts.forEach((s, i) => {
  if (!s.trim()) return;
  try { new Function(s); console.log('PASS script#' + i + ' 语法正常 (' + s.length + ' 字符)'); }
  catch (e) { ok = false; console.log('FAIL script#' + i + ' 语法错误: ' + e.message); }
});

// 5) 关键新增函数是否存在
['renderNorm', 'renderNormEditor', 'exportCfg', 'importCfg', 'checkLimits'].forEach(fn => {
  const found = html.includes(fn);
  console.log((found ? 'PASS 存在 ' : 'FAIL 缺失 ') + fn);
});

// 6) UI 调 core 时不能重复传 vangleType：render 已把天顶距换算成竖直角，
//    再传一次 zenith 会让 core 二次 90−V（附合实测：报错或静默算反）
const callBlocks = html.match(/compute(?:Connecting|Closed)Traverse\(\{[\s\S]*?\}\);/g) || [];
const badCall = callBlocks.filter(function (b) { return /vangleType\s*:/.test(b); });
console.log(badCall.length
  ? 'FAIL 调用 core 时重复传 vangleType（' + badCall.length + ' 处）'
  : 'PASS 调用 core 未重复传 vangleType（检查 ' + callBlocks.length + ' 处调用）');

process.exit(missing.length || dup.length || !ok || badCall.length ? 1 : 0);
