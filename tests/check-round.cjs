const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html', 'utf8');
eval(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1]);
const C = globalThis.TraverseCore;
let pass = 0, fail = 0;
const t = (n, got, want) => { if (got === want) { pass++; console.log('PASS ' + n + '  = ' + got); } else { fail++; console.log('FAIL ' + n + '  要 ' + want + ' 实际 ' + got); } };

// 五看前：前一位偶数舍、奇数进
t('1.2345 → 3位(前位4偶)', C.fmtFixed(1.2345, 3), '1.234');
t('1.2355 → 3位(前位5奇)', C.fmtFixed(1.2355, 3), '1.236');
t('2.5 → 0位(前位2偶)', C.fmtFixed(2.5, 0), '2');
t('3.5 → 0位(前位3奇)', C.fmtFixed(3.5, 0), '4');
t('0.5 → 0位(前位0偶)', C.fmtFixed(0.5, 0), '0');

// 普通四舍六入
t('1.2344 → 3位', C.fmtFixed(1.2344, 3), '1.234');
t('1.2346 → 3位', C.fmtFixed(1.2346, 3), '1.235');
t('1.0004 → 3位', C.fmtFixed(1.0004, 3), '1.000');
t('1.0006 → 3位', C.fmtFixed(1.0006, 3), '1.001');

// 负数、整数、0
t('-1.2345 → 3位', C.fmtFixed(-1.2345, 3), '-1.234');
t('-1.2355 → 3位', C.fmtFixed(-1.2355, 3), '-1.236');
t('整数 100 → 3位', C.fmtFixed(100, 3), '100.000');
t('0 → 3位', C.fmtFixed(0, 3), '0.000');
t('-0.0001 → 3位', C.fmtFixed(-0.0001, 3), '0.000');   // 修约后为 0，不带负号

// 6 位显示
t('1.234567 → 6位', C.fmtFixed(1.234567, 6), '1.234567');
t('1.2345678 → 6位(五看前)', C.fmtFixed(1.2345678, 6), '1.234568');

// 真实算例
t('3823620.651xxx → 3位', C.fmtFixed(3823620.65103, 3), '3823620.651');
t('513152.6225 → 3位(前位2偶)', C.fmtFixed(513152.6225, 3), '513152.622');
t('513152.6235 → 3位(前位3奇)', C.fmtFixed(513152.6235, 3), '513152.624');

// 无效值
t('NaN', C.fmtFixed(NaN, 3), '—');
t('null', C.fmtFixed(null, 3), '—');

console.log('\n合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
