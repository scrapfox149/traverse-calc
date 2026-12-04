/* check-instrument.cjs — 常用仪器预设 + 测距比例误差（ppm）传算
   2026-12-04：默认徕卡 TS60（0.5″ / 0.6mm+1ppm），全部预设均来自厂家官方规格，
   误差传算支持 mS = a + b·D（GB 50026-2020 第 3.3.14 条口径）。 */
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', '支导线计算器.html'), 'utf8');
const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!m) { console.error('未找到 core'); process.exit(1); }
eval(m[1]);
const C = globalThis.TraverseCore;

let pass = 0, fail = 0;
const t = (name, cond, detail) => {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (detail === undefined ? '' : '  << ' + JSON.stringify(detail))); }
};

/* ---- 1. 仪器预设表 ---- */
const list = C.INSTRUMENTS;
t('INSTRUMENTS 是数组且有 11 项（10 款已核实机型 + 自定义）', Array.isArray(list) && list.length === 11, list && list.length);
const first = list[0];
t('默认第一项是徕卡 TS60', first.id === 'leica-ts60' && /TS60/.test(first.name), first);
t('TS60 预设值 = 0.5″ / 0.6mm / 1ppm', first.mb === 0.5 && first.msA === 0.6 && first.msB === 1, first);
t('TS60 标记为已核实（verified）并带官方来源', first.verified === true && typeof first.source === 'string' && first.source.length > 0, first);

const models = list.slice(0, -1);
const ids = new Set(list.map(x => x.id));
t('所有预设 id 唯一', ids.size === list.length, list.map(x => x.id));
t('全部实机预设均已核实且带非空来源与合法非负三值', models.every(x =>
  x.verified === true &&
  typeof x.source === 'string' && x.source.length > 0 &&
  typeof x.mb === 'number' && isFinite(x.mb) && x.mb > 0 &&
  typeof x.msA === 'number' && isFinite(x.msA) && x.msA >= 0 &&
  typeof x.msB === 'number' && isFinite(x.msB) && x.msB >= 0
));
const south = list.find(x => x.id === 'south-nts362r');
t('含南方 NTS-362R（2″ / 2mm+2ppm）', Boolean(south && south.mb === 2 && south.msA === 2 && south.msB === 2), south);
const custom = list[list.length - 1];
t('最后一项是自定义且数值与来源均为 null', custom.id === 'custom' && custom.mb === null && custom.msA === null && custom.msB === null && custom.source === null, custom);
t('INSTRUMENTS 无 undefined 字段（无损 JSON）', list.every(x => Object.values(x).every(v => v !== undefined)));

/* ---- 2. 误差传算：固定 + 比例（mS = a + b·D） ---- */
function res1(alpha, dist) {
  return { rows: [{ id: '1', alpha: alpha, dist: dist, bad: false, pending: false }] };
}
// 单边 1000 m、alpha=0：mS = 0.6 + 1*1.0 = 1.6 mm，全部落在 X
let e = C.estimateErrors(res1(0, 1000), 0, 0.6, 0, 1);
t('1000 m 边：mX = 1.6 mm（0.6+1ppm×1km）', Math.abs(e[0].mX - 1.6) < 1e-6, e[0]);
t('1000 m 边：mY = 0', Math.abs(e[0].mY) < 1e-9, e[0]);
// 同样参数、边长 100 m：mS = 0.6 + 0.1 = 0.7 mm
e = C.estimateErrors(res1(0, 100), 0, 0.6, 0, 1);
t('100 m 边：mX = 0.7 mm（比例项随边长缩短）', Math.abs(e[0].mX - 0.7) < 1e-6, e[0]);
// 1000 m 边完整 TS60（0.5″ / 0.6mm+1ppm，m0=0，alpha=0）手算复现
e = C.estimateErrors(res1(0, 1000), 0.5, 0.6, 0, 1);
const expY = (0.5 / 206264.806) * 1000 * 1000;
const expP = Math.sqrt(1.6 * 1.6 + expY * expY);
t('1000 m 边 TS60 完整手算复现：mX=1.6, mY≈2.4241, mP≈2.9045',
  Math.abs(e[0].mX - 1.6) < 1e-6 && Math.abs(e[0].mY - expY) < 1e-6 && Math.abs(e[0].mP - expP) < 1e-6,
  e[0]);

// ppm 缺省（旧调用方式）：应等价于 0，即只用固定误差
e = C.estimateErrors(res1(0, 1000), 0, 3, 0);
t('不传 ppm 时按 0 处理（向后兼容）', Math.abs(e[0].mX - 3) < 1e-9, e[0]);
// a = 0 仅比例项
e = C.estimateErrors(res1(0, 1000), 0, 0, 0, 2);
t('a=0、b=2ppm、1000 m 边：mX = 2.0 mm', Math.abs(e[0].mX - 2) < 1e-6, e[0]);
// b = 0 仅固定项
e = C.estimateErrors(res1(0, 1000), 0, 1.5, 0, 0);
t('a=1.5mm、b=0、1000 m 边：mX = 1.5 mm', Math.abs(e[0].mX - 1.5) < 1e-6, e[0]);
// 起始点坐标误差 m0 叠加
e = C.estimateErrors(res1(0, 1000), 0, 0.6, 3, 1);
t('起始点 m0=3mm 叠加：mX=sqrt(3²+1.6²), mY=3',
  Math.abs(e[0].mX - Math.sqrt(9 + 1.6 * 1.6)) < 1e-6 && Math.abs(e[0].mY - 3) < 1e-6,
  e[0]);

// 两边 90°：mS1=1.6（1000 m）、mS2=1.1（500 m），mP = sqrt(1.6²+1.1²)
const two = { rows: [
  { id: '1', alpha: 0, dist: 1000, bad: false, pending: false },
  { id: '2', alpha: 90, dist: 500, bad: false, pending: false }
] };
e = C.estimateErrors(two, 0, 0.6, 0, 1);
t('两边：第 2 点 mX = 1.6 mm', Math.abs(e[1].mX - 1.6) < 1e-6, e[1]);
t('两边：第 2 点 mY = 1.1 mm', Math.abs(e[1].mY - 1.1) < 1e-6, e[1]);
t('两边：第 2 点 mP = sqrt(1.6²+1.1²)', Math.abs(e[1].mP - Math.sqrt(1.6 * 1.6 + 1.1 * 1.1)) < 1e-6, e[1]);

// 两站直行测角误差传递（第 1 站角影响 1000 m，第 2 站角影响 500 m）
const twoStraight = { rows: [
  { id: '1', alpha: 0, dist: 500, bad: false, pending: false },
  { id: '2', alpha: 0, dist: 500, bad: false, pending: false }
] };
e = C.estimateErrors(twoStraight, 2, 0, 0, 0);
const expY2 = (2 / 206264.806) * Math.sqrt(1000 * 1000 + 500 * 500) * 1000;
t('两站直行角度误差传递：mY2 符合理论公式', Math.abs(e[1].mY - expY2) < 1e-6 && Math.abs(e[1].mX) < 1e-9, e[1]);

// 角度项不受 ppm 影响：mb=2″、无距离误差，mP > 0
e = C.estimateErrors(res1(0, 1000), 2, 0, 0, 1);
t('测角 2″ 仍产生非零点位误差', e[0].mP > 0, e[0]);

/* ---- 3. 边界条件 ---- */
// 负参数不得相互抵消
e = C.estimateErrors(res1(0, 1000), -2, -1, -3, 1);
t('负数误差按 0 处理（不与正比例项抵消）', Math.abs(e[0].mX - 1.0) < 1e-6 && Math.abs(e[0].mY) < 1e-9, e[0]);
// bad / pending 行跳过
const mixed = { rows: [
  { id: '1', alpha: 0, dist: 1000, bad: false, pending: false },
  { id: '2', alpha: 0, dist: 500, bad: true, pending: false },
  { id: '3', alpha: 0, dist: 500, bad: false, pending: true }
] };
e = C.estimateErrors(mixed, 0, 0.6, 0, 1);
t('bad / pending 行自动跳过，仅输出有效行', e.length === 1 && e[0].id === '1' && Math.abs(e[0].mX - 1.6) < 1e-6, e);
// 全零：不报错、全 0
e = C.estimateErrors(res1(0, 1000), 0, 0, 0, 0);
t('全零参数：结果为 0 且不崩', e.length === 1 && e[0].mP === 0, e[0]);
// 空表与 null：返回空数组
e = C.estimateErrors({ rows: [] }, 0.5, 0.6, 0, 1);
t('空表返回空数组', Array.isArray(e) && e.length === 0);
e = C.estimateErrors(null, 0.5, 0.6, 0, 1);
t('null 输入返回空数组不崩', Array.isArray(e) && e.length === 0);

/* ---- 4. 内置 10 款锁定 + 「我的仪器」校验 ---- */
const BUILTIN_SNAPSHOT = [
  ['leica-ts60', '徕卡 TS60（0.5″ / 0.6mm+1ppm）', 0.5, 0.6, 1, 'Leica Nova TS60 官方 Datasheet（棱镜精测，ISO 17123-3/4）'],
  ['trimble-s9-hp', '天宝 Trimble S9 HP 0.5″（0.5″ / 0.8mm+1ppm）', 0.5, 0.8, 1, 'Trimble S9 HP 官方 Datasheet（DR HP，标准棱镜）'],
  ['leica-ts16-1', '徕卡 TS16 / TS07 1″（1″ / 1mm+1.5ppm）', 1, 1, 1.5, 'Leica TS16 / FlexLine TS07 官方 Datasheet（棱镜精测，ISO 17123-3/4）'],
  ['trimble-s7-1', '天宝 Trimble S7 / S5 1″（1″ / 1mm+2ppm）', 1, 1, 2, 'Trimble S7 / S5 官方 Datasheet（DR Plus，标准棱镜）'],
  ['topcon-gt1201', '拓普康 GT-1201 / 索佳 iX-1201（1″ / 1mm+2ppm）', 1, 1, 2, 'Topcon GT-1200 / Sokkia iX-1200 官方 Datasheet（棱镜精测）'],
  ['leica-ts07-2', '徕卡 TS07 / TS03 2″（2″ / 1mm+1.5ppm）', 2, 1, 1.5, 'Leica FlexLine TS07 / TS03 官方 Datasheet（棱镜精测，ISO 17123-3/4）'],
  ['topcon-gm52', '拓普康 GM-52（2″ / 1.5mm+2ppm）', 2, 1.5, 2, 'Topcon GM-50 系列官方 Datasheet（标准棱镜）'],
  ['south-nts362r', '南方 NTS-362R / NTS-332R（2″ / 2mm+2ppm）', 2, 2, 2, '南方测绘 southinstrument.com 官方规格（棱镜精测）'],
  ['hitarget-zts420r', '中海达 ZTS-420R / HTS-521L10（2″ / 2mm+2ppm）', 2, 2, 2, '中海达 hi-target.com.cn 官方规格（标准棱镜）'],
  ['topcon-gm55', '拓普康 GM-55（5″ / 1.5mm+2ppm）', 5, 1.5, 2, 'Topcon GM-50 系列官方 Datasheet（标准棱镜）']
];
t('内置 10 款数据一字未改（id/name/数值/source 全锁定）',
  models.length === BUILTIN_SNAPSHOT.length && BUILTIN_SNAPSHOT.every((exp, idx) => {
    const cur = models[idx];
    return cur.id === exp[0] && cur.name === exp[1] && cur.mb === exp[2] &&
      cur.msA === exp[3] && cur.msB === exp[4] && cur.verified === true && cur.source === exp[5];
  }),
  models);

const uOk = C.validateUserInstrument({ name: '本单位 TS15 2″', mb: '2', msA: '1', msB: '1.5' }, []);
const builtinKeys = Object.keys(list[0]).sort().join(',');
t('我的仪器：合法条目通过校验且结构与内置逐键同形',
  uOk.ok === true && uOk.item !== null &&
  Object.keys(uOk.item).sort().join(',') === builtinKeys &&
  uOk.item.verified === false && uOk.item.source === '用户自定，非厂家标称' &&
  uOk.item.mb === 2 && uOk.item.msA === 1 && uOk.item.msB === 1.5 &&
  Object.values(uOk.item).every(v => v !== undefined),
  uOk);

t('我的仪器：三值允许为 0', C.validateUserInstrument({ name: '理想仪器', mb: 0, msA: 0, msB: 0 }, []).ok === true);
t('我的仪器：空名/空白名拒绝',
  C.validateUserInstrument({ name: '', mb: 1, msA: 1, msB: 1 }, []).ok === false &&
  C.validateUserInstrument({ name: '   ', mb: 1, msA: 1, msB: 1 }, []).ok === false);
t('我的仪器：与内置重名拒绝',
  C.validateUserInstrument({ name: '徕卡 TS60（0.5″ / 0.6mm+1ppm）', mb: 0.5, msA: 0.6, msB: 1 }, []).ok === false);
t('我的仪器：与现有我的仪器重名拒绝',
  C.validateUserInstrument({ name: '本单位 TS15 2″', mb: 2, msA: 1, msB: 1.5 }, [uOk.item]).ok === false);
t('我的仪器：编辑自身时允许保留原名',
  C.validateUserInstrument({ id: uOk.item.id, name: '本单位 TS15 2″', mb: 2, msA: 1.2, msB: 1.5 }, [uOk.item], uOk.item.id).ok === true);
t('我的仪器：负值或非数字拒绝',
  C.validateUserInstrument({ name: 'A', mb: -1, msA: 1, msB: 1 }, []).ok === false &&
  C.validateUserInstrument({ name: 'A', mb: 1, msA: -0.1, msB: 1 }, []).ok === false &&
  C.validateUserInstrument({ name: 'A', mb: 1, msA: 1, msB: -2 }, []).ok === false &&
  C.validateUserInstrument({ name: 'A', mb: 'abc', msA: 1, msB: 1 }, []).ok === false);
t('sanitizeUserInstruments：旧存档缺失字段回落空数组',
  JSON.stringify(C.sanitizeUserInstruments(undefined)) === '[]' &&
  JSON.stringify(C.sanitizeUserInstruments(null)) === '[]' &&
  JSON.stringify(C.sanitizeUserInstruments('bad')) === '[]');
const sanitized = C.sanitizeUserInstruments([
  { id: 'u-1', name: '自定A', mb: 2, msA: 1, msB: 1.5 },
  { id: 'u-2', name: '自定A', mb: 3, msA: 2, msB: 2 },
  { id: 'u-3', name: '负值项', mb: -1, msA: 1, msB: 1 },
  { id: 'leica-ts60', name: '撞内置ID', mb: 1, msA: 1, msB: 1 }
]);
t('sanitizeUserInstruments：过滤非法/重名并重分配冲突内置 ID',
  sanitized.length === 2 && sanitized[0].id === 'u-1' && sanitized[1].id !== 'leica-ts60',
  sanitized);

console.log('合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
