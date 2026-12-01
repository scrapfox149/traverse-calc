const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html', 'utf8');
eval(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1]);
const C = globalThis.TraverseCore;
const cases = [
  ['120 15 12.43', 'dms'],
  ['120 15', 'dms'],
  ['120 15 12', 'dms'],
  ['120°15′12.43″', 'dms'],
  ['120度15分12.43秒', 'dms'],
  ['120.151243', 'dms'],
  ['120.2512', 'dms'],
  ['-30 20 10', 'dms'],
  ['90 45 36', 'dms'],
  ['120.25', 'dec']
];
cases.forEach(([s, m]) => {
  const r = C.parseAngle(s, m);
  const back = r.ok ? C.fmtDMS(r.deg) : 'ERR:' + r.msg;
  console.log((r.ok ? 'OK  ' : 'NG  ') + JSON.stringify(s).padEnd(20) + ' → ' + back);
});
