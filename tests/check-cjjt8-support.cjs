/* check-cjjt8-support.cjs — CJJ/T 8-2011 图根支导线（6.3.6 + 表 6.3.5）实盘校核回归（2026-12-30，共 36 项）
   覆盖：模板结构/basis/note、三比例尺(1:500/1:1000/1:2000)边数/总长(1/2)/最大边长(2×平均边长) ok 与超限两侧、
         lenRatio 文案动态化（CJJ 1/2 vs GB/T 50308 1/3）、旧 GB 50026 与 GB/T 50308 零回归、
         1:5000 未收录告警、空表不假通过、贴边小数显示、overrides.maxSide 自定义覆盖与 customs 并存、
         UI 控件联动（#limFlds/#basis/#limits/#normNote）及斜距改平后最长边判定。 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const htmlPath = path.join(__dirname, '..', '支导线计算器.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
if (scripts.length < 2) { console.error('未找到两段 script'); process.exit(1); }

eval(scripts[0]);
const C = globalThis.TraverseCore;
let pass = 0, fail = 0;
const t = (name, cond, detail) => {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (detail === undefined ? '' : '  << ' + JSON.stringify(detail))); }
};
const has = (r, lv, sub) => r.items.some(x => x.level === lv && x.text.includes(sub));

/* ==================== 1. 模板结构、basis 与说明文案（5 项） ==================== */
{
  const tpl = C.NORMS['CJJT8-2011'];
  t('1.1 NORMS[CJJT8-2011] 核心字段符合 6.3.6 + 表 6.3.5 口径',
    tpl.kind === '图根支导线' &&
    tpl.clause === '6.3.6 + 表 6.3.5' &&
    !tpl.avgSideIsMax &&
    tpl.lenRatio === 0.5 &&
    tpl.circumDiff === null &&
    tpl.roundTripRel === null,
    { kind: tpl.kind, clause: tpl.clause, lenRatio: tpl.lenRatio, avgSideIsMax: tpl.avgSideIsMax, circumDiff: tpl.circumDiff, roundTripRel: tpl.roundTripRel });

  const r = C.checkLimits({ normKey: 'CJJT8-2011', scale: '1:500', rows: [{ dist: 80 }] });
  t('1.2 basis 含图根支导线（6.3.6 + 表 6.3.5）',
    r.basis.includes('CJJ/T 8-2011 城市测量规范 图根支导线（6.3.6 + 表 6.3.5）'), r.basis);
  t('1.3 assume 含 6.3.6 适用前提（因地形限制，图根导线无法附合时）',
    has(r, 'info', '因地形限制，图根导线无法附合时（6.3.6 原文）'), r.items);
  t('1.4 note 写清 6.3.6 限值、仪器差异及 9.7.5 地下空间专项支导线（未单列）',
    has(r, 'info', '6.3.6 + 表 6.3.5') &&
    has(r, 'info', '450 m') && has(r, 'info', '900 m') && has(r, 'info', '1500 m') &&
    has(r, 'info', '160 / 300 / 500 m') &&
    has(r, 'info', '全站仪其他站可观测一测回') &&
    has(r, 'info', '9.7.5') && has(r, 'info', '±60″'),
    r.items.filter(x => x.level === 'info'));
  t('1.5 不伪造圆周角闭合差与往返相对误差硬限提示',
    !has(r, 'info', '规范另要求：'), r.items);
}

/* ==================== 2. 三比例尺边数 / 总长(1/2) / 最大边长 ok 与超限两侧（18 项） ==================== */
const CASES = [
  { scale: '1:500',  base: 900,  maxLen: 450,  avgRef: 80,  maxSide: 160, overSide: 160.5 },
  { scale: '1:1000', base: 1800, maxLen: 900,  avgRef: 150, maxSide: 300, overSide: 301   },
  { scale: '1:2000', base: 3000, maxLen: 1500, avgRef: 250, maxSide: 500, overSide: 500.2 }
];
for (const c of CASES) {
  /* 边数 4 条 ok vs 5 条 err */
  const e4 = Array.from({ length: 4 }, () => ({ dist: c.avgRef }));
  const e5 = Array.from({ length: 5 }, () => ({ dist: c.avgRef }));
  let r = C.checkLimits({ normKey: 'CJJT8-2011', scale: c.scale, rows: e4 });
  t(`2.${c.scale} 边数 4/4 → ok`, has(r, 'ok', '边数 4/4 条，未超限'), r.items);
  r = C.checkLimits({ normKey: 'CJJT8-2011', scale: c.scale, rows: e5 });
  t(`2.${c.scale} 边数 5 > 4 → err`, has(r, 'err', `边数 5 条，超过规范上限 4 条（${c.scale}）`), r.items);

  /* 总长刚好等于附合 1/2 → ok；超过 1 m → err 且文案说 1/2 不说 1/3 */
  const lenOk = [{ dist: c.maxLen / 3 }, { dist: c.maxLen / 3 }, { dist: c.maxLen / 3 }];
  const lenOver = [{ dist: c.maxLen / 3 }, { dist: c.maxLen / 3 }, { dist: c.maxLen / 3 + 1 }];
  r = C.checkLimits({ normKey: 'CJJT8-2011', scale: c.scale, rows: lenOk });
  t(`2.${c.scale} 总长 ${c.maxLen}/${c.maxLen} m → ok`, has(r, 'ok', `导线总长 ${c.maxLen} m / 上限 ${c.maxLen} m，未超限`), r.items);
  r = C.checkLimits({ normKey: 'CJJT8-2011', scale: c.scale, rows: lenOver });
  t(`2.${c.scale} 总长 ${c.maxLen + 1} > ${c.maxLen} m → err 且标注 1/2`,
    has(r, 'err', `导线总长 ${c.maxLen + 1} m，超过上限 ${c.maxLen} m（附合导线 ${c.base} m 的 1/2）`) &&
    !has(r, 'err', '1/3'),
    r.items);

  /* 最长边等于上限 → ok（平均边长故意 > 表参考值，验证平均边长仅 info 不判 err） */
  r = C.checkLimits({ normKey: 'CJJT8-2011', scale: c.scale, rows: [{ dist: c.maxSide }, { dist: c.maxSide }] });
  t(`2.${c.scale} 最长边 ${c.maxSide} m = 上限 → ok 且平均边长仅 info 不误报 err`,
    has(r, 'ok', `最长边 ${c.maxSide} m ≤ 规范上限 ${c.maxSide} m，未超限`) &&
    has(r, 'info', `表中参考值 ${c.avgRef} m`) &&
    !has(r, 'err', '平均边长'),
    r.items);

  /* 最长边超限 → err */
  r = C.checkLimits({ normKey: 'CJJT8-2011', scale: c.scale, rows: [{ dist: c.avgRef }, { dist: c.overSide }] });
  t(`2.${c.scale} 最长边 ${c.overSide} > ${c.maxSide} m → err`,
    has(r, 'err', `最长边 ${c.overSide} m > 规范上限 ${c.maxSide} m（6.3.6 + 表 6.3.5）`),
    r.items);
}

/* ==================== 3. lenRatio 动态文案、旧规范零回归与边界（6 项） ==================== */
{
  let r = C.checkLimits({ normKey: 'GBT50308-2017', scale: '1:500', rows: [{ dist: 150 }, { dist: 151 }] });
  t('3.1 GB/T 50308 1:500 总长 301 > 300 m → 仍报 1/3 且不产生最长边项',
    has(r, 'err', '导线总长 301 m，超过上限 300 m（附合导线 900 m 的 1/3）') &&
    !r.items.some(x => x.text.includes('最长边')),
    r.items);

  r = C.checkLimits({ normKey: 'GBT50308-2017', scale: '1:1000', rows: [{ dist: 300 }, { dist: 301 }] });
  t('3.2 GB/T 50308 1:1000 总长 601 > 600 m → 仍报 1/3',
    has(r, 'err', '导线总长 601 m，超过上限 600 m（附合导线 1800 m 的 1/3）'),
    r.items);

  r = C.checkLimits({ normKey: 'GB50026-2020', scale: '1:500', rows: [{ dist: 110 }, { dist: 110 }, { dist: 110 }, { dist: 110 }] });
  t('3.3 GB 50026 1:500 零回归（边数 3、平均边长硬上限 100、圆周角 40″/往返 1/3000、无最长边/总长）',
    has(r, 'err', '超过规范上限 3 条') &&
    has(r, 'err', '平均边长 110.0 m，超过规范上限 100 m') &&
    has(r, 'info', '圆周角闭合差 ≤40″') &&
    has(r, 'info', '1/3000') &&
    !r.items.some(x => x.text.includes('最长边')) &&
    !r.items.some(x => x.text.includes('导线总长')),
    r.items);

  r = C.checkLimits({ normKey: 'CJJT8-2011', scale: '1:5000', rows: [{ dist: 100 }] });
  t('3.4 CJJ/T 8 选 1:5000 → warn 未收录且不产生假 ok',
    has(r, 'warn', '未收录「1:5000」') && !has(r, 'ok', '最长边') && !has(r, 'ok', '导线总长'),
    r.items);

  const rEmpty = C.checkLimits({ normKey: 'CJJT8-2011', scale: '1:500', rows: [] });
  const rBlank = C.checkLimits({ normKey: 'CJJT8-2011', scale: '1:500', rows: [{ dist: '' }, { dist: null }] });
  t('3.5 空表与全空边长不亮最长边/总长绿灯',
    !has(rEmpty, 'ok', '最长边') && !has(rEmpty, 'ok', '导线总长') &&
    !has(rBlank, 'ok', '最长边') && !has(rBlank, 'ok', '导线总长'),
    { empty: rEmpty.items, blank: rBlank.items });

  r = C.checkLimits({ normKey: 'CJJT8-2011', scale: '1:500', rows: [{ dist: 150 }, { dist: 150 }, { dist: 150.2 }] });
  t('3.6 贴边小数总长 450.2 > 450 m → err 且显示 450.2 m（不误显 450 m 超过上限 450 m）',
    has(r, 'err', '导线总长 450.2 m，超过上限 450 m（附合导线 900 m 的 1/2）'),
    r.items);
}

/* ==================== 4. 自定义覆盖、customs 并存与 UI 联动（7 项） ==================== */
{
  let r = C.checkLimits({ normKey: 'CJJT8-2011', scale: '1:500', overrides: { maxSide: '120' }, rows: [{ dist: 130 }] });
  t('4.1 overrides.maxSide 覆盖为 120 → err 标「自定义上限」且 basis 记录改规范值',
    has(r, 'err', '最长边 130 m > 自定义上限 120 m') &&
    r.basis.includes('改规范值 1 项：最大边长上限'),
    { basis: r.basis, items: r.items });

  r = C.checkLimits({ normKey: 'CJJT8-2011', scale: '1:500', overrides: { maxSide: '160' }, rows: [{ dist: 150 }] });
  t('4.2 overrides.maxSide 填回原值 160 → 不算自定义',
    r.changed.length === 0 && has(r, 'ok', '最长边 150 m ≤ 规范上限 160 m，未超限'),
    { changed: r.changed, basis: r.basis });

  r = C.checkLimits({ normKey: 'CJJT8-2011', scale: '1:500', overrides: { maxSide: 'abc' }, rows: [{ dist: 170 }] });
  t('4.3 overrides.maxSide 非法值 → 报错并按规范值 160 检查',
    has(r, 'err', '最大边长上限') && has(r, 'err', '不是有效正数') &&
    has(r, 'err', '最长边 170 m > 规范上限 160 m（6.3.6 + 表 6.3.5）'),
    r.items);

  r = C.checkLimits({ normKey: 'GB50026-2020', scale: '1:500', overrides: { maxSide: '90' }, rows: [{ dist: 95 }] });
  t('4.4 GB 50026 下自定义 overrides.maxSide=90 → 正常启用自定义最长边校核',
    has(r, 'err', '最长边 95 m > 自定义上限 90 m') && r.basis.includes('最大边长上限'),
    { basis: r.basis, items: r.items });

  r = C.checkLimits({
    normKey: 'CJJT8-2011', scale: '1:500', rows: [{ dist: 150 }, { dist: 100 }],
    customs: [{ metric: 'maxSide', cmp: 'max', limit: '120', unit: 'm', name: '内控单边' }]
  });
  t('4.5 customs 用户自定限值与内置 maxSide 并存互不干扰',
    has(r, 'ok', '最长边 150 m ≤ 规范上限 160 m，未超限') &&
    has(r, 'err', '内控单边 150.0 m，超过自定上限 120 m'),
    r.items);

  /* 极简 DOM 桩验证 UI 联动 */
  function createApp() {
    const byId = new Map();
    const pendingTimers = [];
    const store = new Map();
    function parseMeta(src) {
      const mMap = new Map();
      const reTag = /<([a-zA-Z0-9]+)\b([^>]*\bid="([^"]+)"[^>]*)>/g;
      let m;
      while ((m = reTag.exec(src))) {
        const tag = m[1].toUpperCase(), attrs = m[2], id = m[3];
        const vmA = /\bvalue="([^"]*)"/.exec(attrs);
        let val = vmA ? vmA[1] : '';
        if (tag === 'SELECT') {
          const rest = src.slice(m.index + m[0].length);
          const endIdx = rest.indexOf('</select>');
          const inner = endIdx >= 0 ? rest.slice(0, endIdx) : '';
          const fo = /<option\b[^>]*\bvalue="([^"]*)"/.exec(inner);
          if (fo) val = fo[1];
        }
        mMap.set(id, { tag, val, hidden: /\bhidden\b/.test(attrs) });
      }
      return mMap;
    }
    class ClassList {
      constructor() { this.set = new Set(); }
      toggle(c, f) { if (f === undefined) { if (this.set.has(c)) this.set.delete(c); else this.set.add(c); } else if (f) this.set.add(c); else this.set.delete(c); }
      contains(c) { return this.set.has(c); }
    }
    class El {
      constructor(tag, id) {
        this.tagName = String(tag || 'DIV').toUpperCase();
        this.id = id || '';
        this.value = '';
        this.checked = false;
        this.hidden = false;
        this.disabled = false;
        this.title = '';
        this.className = '';
        this.style = {};
        this.textContent = '';
        this._innerHTML = '';
        this.children = [];
        this.parentNode = null;
        this.attrs = {};
        this.listeners = {};
        this.classList = new ClassList();
      }
      get firstChild() { return this.children[0] || null; }
      get innerHTML() { return this._innerHTML; }
      set innerHTML(v) {
        this._innerHTML = String(v == null ? '' : v);
        this.children = [];
        if (this.tagName === 'TBODY') {
          for (const rm of this._innerHTML.matchAll(/<tr\b[^>]*data-i="(\d+)"[^>]*>([\s\S]*?)<\/tr>/g)) {
            const tr = new El('TR');
            tr.setAttribute('data-i', rm[1]);
            tr.parentNode = this;
            for (const im of rm[2].matchAll(/<input\b([^>]*)>/g)) {
              const inp = new El('INPUT');
              const df = /data-f="([^"]+)"/.exec(im[1]);
              const vl = /value="([^"]*)"/.exec(im[1]);
              if (df) inp.setAttribute('data-f', df[1]);
              if (vl) inp.value = vl[1];
              inp.parentNode = tr;
              tr.children.push(inp);
            }
            this.children.push(tr);
          }
        } else if (this.tagName === 'SELECT') {
          const opts = [...this._innerHTML.matchAll(/<option\b[^>]*value="([^"]*)"/g)].map(x => x[1]);
          if (opts.length && !opts.includes(this.value)) this.value = opts[0];
        }
      }
      appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
      removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; }
      setAttribute(k, v) { this.attrs[k] = String(v); }
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
      addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
      dispatchEvent(evt) {
        const e = Object.assign({ target: this }, evt || {});
        for (const fn of (this.listeners[e.type] || [])) fn(e);
        if (e.type === 'change' && typeof this.onchange === 'function') this.onchange(e);
        if (this.parentNode && (e.type === 'input' || e.type === 'click')) this.parentNode.dispatchEvent(e);
      }
      click() { this.dispatchEvent({ type: 'click', target: this }); }
      focus() {}
      select() {}
      closest(sel) { let cur = this; while (cur) { if (sel === 'tr' && cur.tagName === 'TR') return cur; if (sel === '.chkline' && cur.className.includes('chkline')) return cur; cur = cur.parentNode; } return null; }
      querySelector(sel) {
        if (sel === '.tag-ov') return this.children.find(c => c.className === 'tag-ov') || null;
        const m = /^input\[data-f="([^"]+)"\]$/.exec(sel);
        if (m) return this.children.find(c => c.tagName === 'INPUT' && c.getAttribute('data-f') === m[1]) || null;
        return null;
      }
      querySelectorAll(sel) {
        const out = [], m = /^input\[data-f="([^"]+)"\]$/.exec(sel);
        if (m) for (const tr of this.children) for (const ch of tr.children) if (ch.tagName === 'INPUT' && ch.getAttribute('data-f') === m[1]) out.push(ch);
        return out;
      }
    }
    for (const [id, meta] of parseMeta(html).entries()) {
      const e = new El(meta.tag, id); e.value = meta.val; e.hidden = meta.hidden; byId.set(id, e);
    }
    let tid = 1;
    const ctx = {
      console, Math, Number, String, Array, Object, Boolean, Date, RegExp, JSON,
      Error, TypeError, Map, Set, Uint8Array, Uint32Array, DataView, ArrayBuffer,
      TextEncoder, TextDecoder, isFinite, isNaN, parseInt, parseFloat,
      document: { body: new El('BODY'), getElementById: id => byId.get(id) || null, createElement: tag => new El(tag), execCommand: () => true },
      localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k), clear: () => store.clear() },
      Blob: class { constructor(p) { this.p = p; } },
      URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} },
      FileReader: class {},
      confirm: () => true, alert: () => {},
      setTimeout: fn => { const id = tid++; pendingTimers.push({ id, fn, cleared: false }); return id; },
      clearTimeout: id => { const x = pendingTimers.find(p => p.id === id); if (x) x.cleared = true; },
      window: { print() {} }
    };
    ctx.globalThis = ctx; ctx.self = ctx;
    vm.runInNewContext(scripts[0], ctx);
    vm.runInNewContext(scripts[1], ctx);
    return {
      byId,
      flush() { const list = pendingTimers.splice(0); for (const p of list) if (!p.cleared) p.fn(); },
      set(id, v) { const e = byId.get(id); e.value = String(v); e.dispatchEvent({ type: 'input', target: e }); e.dispatchEvent({ type: 'change', target: e }); }
    };
  }

  const app = createApp();
  app.set('normSel', 'CJJT8-2011');
  app.set('scaleSel', '1:1000');
  app.byId.get('loadDemo').click();
  app.flush();
  const limChildren = app.byId.get('limFlds').children;
  const maxSideInput = limChildren[2] && limChildren[2].children[1];
  t('4.6 UI 切换 CJJ/T 8 + 1:1000：#limFlds 含 5 项且第 3 项最大边长预填 300，#normNote 与 #basis/#limits 同步',
    limChildren.length === 5 &&
    limChildren[2].children[0].textContent.includes('最大边长上限') &&
    maxSideInput && maxSideInput.value === '300' &&
    app.byId.get('normNote').textContent.includes('6.3.6 + 表 6.3.5') &&
    app.byId.get('basis').textContent.includes('图根支导线（6.3.6 + 表 6.3.5）') &&
    app.byId.get('limits').children.some(el => el.textContent.includes('附合导线 1800 m 的 1/2')),
    { count: limChildren.length, label: limChildren[2]?.children[0]?.textContent, val: maxSideInput?.value, basis: app.byId.get('basis').textContent });

  app.set('scaleSel', '1:500');
  app.set('distType', 'slope');
  app.byId.get('loadDemo').click();
  app.flush();
  const limTexts = app.byId.get('limits').children.map(el => el.textContent);
  t('4.7 UI 斜距算例（200m / +60° → 平距 100m）在 CJJ 1:500 下按平距判 ok 且无浮点尾巴',
    limTexts.some(s => s === '最长边 100 m ≤ 规范上限 160 m，未超限') &&
    limTexts.every(s => !s.includes('000000')),
    limTexts);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
