const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html', 'utf8');
const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!m) { console.error('未找到 core'); process.exit(1); }
eval(m[1]);
const C = globalThis.TraverseCore;
let pass = 0, fail = 0;
const t = (n, c, d) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (d ? '  << ' + d : '')); } };

/* ---------- ① 表头：点号 / 水平角 / 斜距 / 竖直角 ---------- */
let r = C.mapImportRows([
  ['点号', '水平角', '斜距', '竖直角'],
  ['1', '210 58 24.9', '63.5', '1 23 45'],
  ['2', '180 30 15', '50.0', '-0 30 12']
]);
t('表头认角度列', r.headerIdx === 0 && r.rows.length === 2, JSON.stringify(r));
t('斜距 → distKind=slope', r.distKind === 'slope', r.distKind);
t('竖直角 → vAngleKind=vangle', r.vAngleKind === 'vangle', r.vAngleKind);
t('竖直角进 vangle 字段', r.rows[0].vangle === '1 23 45' && r.rows[1].vangle === '-0 30 12', JSON.stringify(r.rows));

/* ---------- ② 表头：平距 + 天顶距 ---------- */
r = C.mapImportRows([
  ['点号', '角度', '平距', '天顶距'],
  ['1', '90 00 00', '100', '92 15 30']
]);
t('平距 → distKind=horiz', r.distKind === 'horiz', r.distKind);
t('天顶距 → vAngleKind=zenith', r.vAngleKind === 'zenith', r.vAngleKind);
t('天顶距进 vangle 字段', r.rows[0].vangle === '92 15 30', JSON.stringify(r.rows));

/* ---------- ③ 竖直角列排在最前：不能被当成水平角列 ---------- */
r = C.mapImportRows([
  ['竖直角', '点号', '水平角', '斜距'],
  ['1 23 45', '1', '210 58 24.9', '63.5']
]);
t('竖直角在前仍认对角度列', r.rows.length === 1 && r.rows[0].angle === '210 58 24.9' && r.rows[0].dist === '63.5', JSON.stringify(r.rows));
t('竖直角列位置=0', r.vCol === 0, String(r.vCol));

/* ---------- ④ 合计行跳过、附合末站边长空保留 ---------- */
r = C.mapImportRows([
  ['点号', '角度', '边长'],
  ['1', '210 58 24.9', '63.5'],
  ['合计', '', '113.5'],
  ['2', '180 30 15', '']
]);
t('合计行跳过', r.rows.length === 2, JSON.stringify(r.rows));
t('末站边长空也保留', r.rows[1].angle === '180 30 15' && r.rows[1].dist === '', JSON.stringify(r.rows));

/* ---------- ⑤ 无表头：退回归「最后两列」 ---------- */
r = C.mapImportRows([
  ['1', '210 58 24.9', '63.5'],
  ['2', '180 30 15', '50']
]);
t('无表头按最后两列', r.headerIdx === -1 && r.rows.length === 2 && r.rows[0].dist === '63.5', JSON.stringify(r));

/* ---------- ⑥ 文本：逗号 / 制表符 / 纯空格 ---------- */
let p = C.parseImportText('1,210 58 24.9,63.5\n2,180 30 15,50');
t('CSV 三列取最后两列', p.rows.length === 2 && p.rows[0].angle === '210 58 24.9' && p.rows[0].dist === '63.5', JSON.stringify(p));
p = C.parseImportText('210 58 24.9\t63.5');
t('TSV 解析', p.rows.length === 1 && p.rows[0].dist === '63.5', JSON.stringify(p));
p = C.parseImportText('210 58 24.9 63.5');
t('纯空格：角度拼回、末列当边长', p.rows.length === 1 && p.rows[0].angle === '210 58 24.9' && p.rows[0].dist === '63.5', JSON.stringify(p));

/* ---------- ⑦ 无表头多一列竖直角：不猜，标 suspect ---------- */
const bad = '1,210 58 24.9,63.5,1 23 45';
p = C.parseImportText(bad);
t('疑似竖直角列 → 不静默算错', p.suspectV === true && p.rows.length === 0, JSON.stringify(p));
r = C.mapImportRows([['1', '210 58 24.9', '63.5', '1 23 45']]);
t('二维数组同样标 suspect', r.suspectV === true, JSON.stringify(r));

/* ---------- ⑧ 表头前有起算说明行：不能误判成表头 ---------- */
r = C.mapImportRows([
  ['起算数据', '起始边方位角 90', '终止边方位角 180'],
  ['点号', '水平角', '斜距', '竖直角'],
  ['1', '210 58 24.9', '63.5', '1 23 45']
]);
t('起算说明行不当表头', r.headerIdx === 1 && r.rows.length === 1, JSON.stringify(r));

/* ---------- ⑨ splitImportText ---------- */
t('制表符优先', JSON.stringify(C.splitImportText('a\tb\nc\td')) === JSON.stringify([['a','b'],['c','d']]));
t('逗号', JSON.stringify(C.splitImportText('1,2\n3,4')) === JSON.stringify([['1','2'],['3','4']]));
t('纯空格返回 null', C.splitImportText('210 58 24.9 63.5') === null);
t('空行跳过', C.splitImportText('a,b\n\n c,d ') .length === 2);

/* ---------- ⑩ 端到端：斜距 + 竖直角 → 平距与坐标 ---------- */
const tr = C.computeTraverse({
  x0: 1000, y0: 2000, alpha0: 90, angleType: 'left', distType: 'slope', vangleType: 'vangle',
  rows: [{ id: 1, beta: 270, dist: 100, vangle: 0 }]
});
t('竖直角 0 → 平距=斜距', Math.abs(tr.rows[0].dist - 100) < 1e-9 && Math.abs(tr.rows[0].x - 1100) < 1e-6, JSON.stringify(tr.rows[0]));
const tr2 = C.computeTraverse({
  x0: 0, y0: 0, alpha0: 90, angleType: 'left', distType: 'slope', vangleType: 'vangle',
  rows: [{ id: 1, beta: 0, dist: 100, vangle: 60 }]
});
t('竖直角 60° → 平距 50', Math.abs(tr2.rows[0].dist - 50) < 1e-9, String(tr2.rows[0].dist));
const tr3 = C.computeTraverse({
  x0: 0, y0: 0, alpha0: 90, angleType: 'left', distType: 'slope', vangleType: 'zenith',
  rows: [{ id: 1, beta: 0, dist: 100, vangle: 30 }]
});
t('天顶距 30° → 平距 50（sin 30）', Math.abs(tr3.rows[0].dist - 50) < 1e-9, String(tr3.rows[0].dist));

/* ---------- ⑪ 回读导出成果表：边长在前、末列斜距(m) + 竖直读数 + 表尾改平说明 ---------- */
r = C.mapImportRows([
  ['支导线计算成果表'],
  ['起算点 X=1000.0000   Y=2000.0000   后视方位角=90°00′00″   距离=平距   竖直读数=竖直角   斜距为原始观测值'],
  ['依据：GB 50026-2020'],
  [],
  ['点号', '方位角', '边长(m)', '竖直读数(竖直角)', 'X增量ΔX(m)', 'Y增量ΔY(m)', 'X坐标(北, m)', 'Y坐标(东, m)', '斜距(m)'],
  ['1', '0°00′00″', '100.0000', '60', '100.0000', '0.0000', '1100.0000', '2000.0000', '200.0000'],
  ['合计', '', '100.0000', '', '', '', '1100.0000', '2000.0000', ''],
  [],
  ['改平说明', '末列（第 9 列）「斜距(m)」对应第 4 列「竖直读数(竖直角)」改平得第 3 列「边长(m)」']
]);
t('导出表回读：优先认出末列斜距(m)且跳过改平说明行',
  r.headerIdx === 4 && r.distKind === 'slope' && r.vAngleKind === 'vangle' &&
  r.rows.length === 1 && r.rows[0].dist === '200.0000' && r.rows[0].vangle === '60',
  JSON.stringify(r));

/* ---------- ⑫ 反算列平距表识别：排除改正/坐标列干扰；普通表修约噪声不漂移 ---------- */
r = C.mapImportRows([
  ['点号', '转折角', 'vβ(″)', '平差角', '方位角', '边长(m)', 'ΔX改正(m)', 'vΔx(m)', 'X坐标(北, m)', 'X增量ΔX(m)', 'Y增量ΔY(m)', 'ΔY改正(m)'],
  ['P1', '270 00 00', '0.0', '270 00 00', '30°00′00″', '100.0045', '0.0045', '0.0045', '1000.0000', '86.6025', '50.0000', '0.0000']
]);
t('原始ΔX/ΔY列抗干扰识别并还原 hypot(ΔX,ΔY)',
  r.rows.length === 1 && r.rows[0].dist === '100.0000',
  JSON.stringify(r.rows));

r = C.mapImportRows([
  ['点号', '转折角', '方位角', '边长(m)', 'X增量ΔX(m)', 'Y增量ΔY(m)', 'ΔX改正(m)', 'ΔY改正(m)'],
  ['P1', '270 00 00', '35°00′00″', '100.0000', '81.9152', '57.3576', '0.0000', '0.0000']
]);
t('普通平距表仅修约噪声时原字不动不漂移',
  r.rows.length === 1 && r.rows[0].dist === '100.0000',
  JSON.stringify(r.rows));

console.log('\n合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
