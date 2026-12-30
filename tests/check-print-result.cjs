/* check-print-result.cjs — 只打印成果表 / 存 PDF（2026-12-30，共 24 项）
   覆盖：结果卡与打印标题静态唯一性、按钮文案与提示、@media print 隔离规则（含 Ctrl+P 默认生效）、
         A4 横向与分页表头重复、#errBox 空框/未展开/输入区隐藏规则、DOM 桩标题/精度框联动、
         点击 #printPage 与触发 beforeprint/afterprint 时 document.title 与严密 #errBox 状态切换与恢复。 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const htmlPath = path.join(__dirname, '..', '支导线计算器.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
if (scripts.length < 2) { console.error('未找到两段 script'); process.exit(1); }

let pass = 0, fail = 0;
const t = (name, cond, detail) => {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (detail === undefined ? '' : '  << ' + JSON.stringify(detail))); }
};

/* ---- 提取 @media print { ... } 块 ---- */
function extractMediaPrint(src) {
  const m = /@media\s+print\s*\{/.exec(src);
  if (!m) return '';
  let depth = 0;
  let i = m.index + m[0].length - 1;
  const start = i + 1;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i);
    }
  }
  return '';
}

const styleSrc = (html.match(/<style>([\s\S]*?)<\/style>/) || ['', ''])[1];
const printCss = extractMediaPrint(styleSrc);
const normCss = printCss.replace(/\s+/g, ' ');

/* ==================== 1. 静态结构与文案（5 项） ==================== */
{
  const rcMatches = html.match(/<section\b[^>]*\bid="resultCard"[^>]*>/g) || [];
  t('1.1 #resultCard 存在且全局唯一', rcMatches.length === 1, rcMatches.length);

  const rcStart = html.indexOf('<section class="card" id="resultCard">');
  const rcEnd = rcStart >= 0 ? html.indexOf('</section>', rcStart) : -1;
  const rcHtml = (rcStart >= 0 && rcEnd > rcStart) ? html.slice(rcStart, rcEnd) : '';
  t('1.2 #printHead 与 #printTitle 位于 #resultCard 内部且唯一',
    (rcHtml.match(/id="printHead"/g) || []).length === 1 &&
    (rcHtml.match(/id="printTitle"/g) || []).length === 1 &&
    (html.match(/id="printHead"/g) || []).length === 1 &&
    (html.match(/id="printTitle"/g) || []).length === 1);

  const btnMatch = /<button\b([^>]*\bid="printPage"[^>]*)>([^<]*)<\/button>/.exec(html);
  t('1.3 #printPage 保留 ID、文案含「打印成果表 / 存 PDF」且带 title 提示',
    !!btnMatch && btnMatch[2].trim() === '打印成果表 / 存 PDF' &&
    /\btitle="[^"]*PDF[^"]*"/.test(btnMatch[1]),
    btnMatch ? { attrs: btnMatch[1], text: btnMatch[2] } : null);

  const footerCount = (html.match(/<footer\b/gi) || []).length;
  t('1.4 全局仍只有唯一一个 <footer class="copyright">',
    footerCount === 1 && html.includes('<footer class="copyright">'), footerCount);

  t('1.5 结果卡内含 .print-tip 提示语（说明 Ctrl+P 与另存为 PDF）',
    rcHtml.includes('class="note print-tip"') && rcHtml.includes('Ctrl+P') && rcHtml.includes('PDF'));
}

/* ==================== 2. @media print CSS 隔离规则（7 项） ==================== */
{
  t('2.1 @media print 存在且设置 @page A4 landscape',
    printCss.length > 0 && /@page\s*\{\s*size:\s*A4 landscape/i.test(normCss), printCss.slice(0, 120));

  t('2.2 默认隐藏 header、.copyright 及所有非 #resultCard 卡片（Ctrl+P 直接生效）',
    /header\s*,\s*\.copyright\s*,\s*\.wrap>section\.card:not\(#resultCard\)\s*\{\s*display:\s*none\s*!important/i.test(normCss));

  t('2.3 隐藏结果卡内非成果控件（h2 / .unitrow / #msg / .toolbar / .print-tip / .btn / .nbtn）',
    ['#resultCard>h2', '#resultCard .unitrow', '#msg', '#resultCard .toolbar', '.print-tip', '.btn', '.nbtn']
      .every(sel => normCss.includes(sel)) &&
    /#resultCard>h2[^}]*display:\s*none\s*!important/i.test(normCss));

  t('2.4 #resultCard 允许跨页（break-inside:auto）且 thead 重复表头、tr 不被拆半',
    /#resultCard\s*\{[^}]*break-inside:\s*auto/i.test(normCss) &&
    /thead\s*\{\s*display:\s*table-header-group/i.test(normCss) &&
    /tr\s*\{[^}]*break-inside:\s*avoid/i.test(normCss));

  t('2.5 .tblwrap 在打印下 overflow:visible!important（防止裁切宽表）',
    /\.tblwrap\s*\{[^}]*overflow:\s*visible\s*!important/i.test(normCss));

  t('2.6 #errBox 空框与支导线未展开可选框在打印下隐藏',
    normCss.includes('#errBox[hidden]') &&
    normCss.includes('#errBox:not(.has-data)') &&
    normCss.includes('#errBox.has-data:not([open]):not(.rig-active)'));

  t('2.7 #errBox 内部输入框、我的仪器、说明与页脚在打印下隐藏',
    ['#errBox .unitrow', '#errBox .grid3', '#errBox .cstbox', '#instNote', '#errFoot']
      .every(sel => normCss.includes(sel)));
}

/* ==================== 3. DOM 桩动态联动与打印标题/展开恢复（12 项） ==================== */
function createApp() {
  const byId = new Map();
  const store = new Map();
  const pendingTimers = [];
  const winListeners = {};
  let printSnapshot = null;
  let printCalls = 0;

  function parseMeta(src) {
    const mMap = new Map();
    const reTag = /<([a-zA-Z0-9]+)\b([^>]*\bid="([^"]+)"[^>]*)>/g;
    let m;
    while ((m = reTag.exec(src))) {
      const tag = m[1].toUpperCase(), attrs = m[2], id = m[3];
      const vmA = /\bvalue="([^"]*)"/.exec(attrs);
      let val = vmA ? vmA[1] : '';
      let textContent = '';
      if (tag === 'SELECT') {
        const rest = src.slice(m.index + m[0].length);
        const endIdx = rest.indexOf('</select>');
        const inner = endIdx >= 0 ? rest.slice(0, endIdx) : '';
        const fo = /<option\b[^>]*\bvalue="([^"]*)"/.exec(inner);
        if (fo) val = fo[1];
      } else if (tag === 'H1' || tag === 'BUTTON' || tag === 'SPAN' || tag === 'DIV' || tag === 'P') {
        const rest = src.slice(m.index + m[0].length);
        const closeIdx = rest.toLowerCase().indexOf('</' + m[1].toLowerCase() + '>');
        if (closeIdx >= 0 && closeIdx < 200) textContent = rest.slice(0, closeIdx).replace(/<[^>]+>/g, '').trim();
      }
      mMap.set(id, { tag, val, hidden: /\bhidden\b/.test(attrs), textContent });
    }
    return mMap;
  }

  class ClassList {
    constructor() { this.set = new Set(); }
    toggle(c, f) {
      if (f === undefined) { if (this.set.has(c)) this.set.delete(c); else this.set.add(c); }
      else if (f) this.set.add(c);
      else this.set.delete(c);
    }
    contains(c) { return this.set.has(c); }
  }

  class El {
    constructor(tag, id) {
      this.tagName = String(tag || 'DIV').toUpperCase();
      this.id = id || '';
      this.value = '';
      this.checked = false;
      this.hidden = false;
      this.open = false;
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
    const e = new El(meta.tag, id);
    e.value = meta.val;
    e.hidden = meta.hidden;
    e.textContent = meta.textContent || '';
    byId.set(id, e);
  }

  const document = {
    title: '导线计算器 · 工程测量',
    body: new El('BODY'),
    getElementById: id => byId.get(id) || null,
    createElement: tag => new El(tag),
    execCommand: () => true
  };
  const windowObj = {
    addEventListener(type, fn) { (winListeners[type] ||= []).push(fn); },
    dispatch(type) { for (const fn of (winListeners[type] || [])) fn({ type }); },
    print() {
      printCalls++;
      const errBox = byId.get('errBox');
      printSnapshot = { title: document.title, errOpen: errBox.open };
    }
  };
  let tid = 1;
  const ctx = {
    console, Math, Number, String, Array, Object, Boolean, Date, RegExp, JSON,
    Error, TypeError, Map, Set, Uint8Array, Uint32Array, DataView, ArrayBuffer,
    TextEncoder, TextDecoder, isFinite, isNaN, parseInt, parseFloat,
    document, window: windowObj,
    localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k), clear: () => store.clear() },
    Blob: class { constructor(p) { this.p = p; } },
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} },
    FileReader: class {},
    confirm: () => true, alert: () => {},
    setTimeout: fn => { const id = tid++; pendingTimers.push({ id, fn, cleared: false }); return id; },
    clearTimeout: id => { const x = pendingTimers.find(p => p.id === id); if (x) x.cleared = true; }
  };
  ctx.globalThis = ctx; ctx.self = ctx;
  vm.runInNewContext(scripts[0], ctx);
  vm.runInNewContext(scripts[1], ctx);

  return {
    byId, document, window: windowObj,
    getPrintCalls: () => printCalls,
    getPrintSnapshot: () => printSnapshot,
    flush() { const list = pendingTimers.splice(0); for (const p of list) if (!p.cleared) p.fn(); },
    set(id, v) { const e = byId.get(id); e.value = String(v); e.dispatchEvent({ type: 'input', target: e }); e.dispatchEvent({ type: 'change', target: e }); }
  };
}

{
  const app = createApp();
  const errBox = app.byId.get('errBox');
  const printTitle = app.byId.get('printTitle');
  const printErrMeta = app.byId.get('printErrMeta');

  t('3.1 初始空表：#printTitle=支导线计算成果表，#errBox 无 has-data',
    printTitle.textContent === '支导线计算成果表' && !errBox.classList.contains('has-data'),
    { title: printTitle.textContent, hasData: errBox.classList.contains('has-data') });

  app.byId.get('loadDemo').click();
  app.flush();
  t('3.2 支导线载入算例：#errBox 有 has-data、无 rig-active，#printErrMeta 显示先验参数',
    printTitle.textContent === '支导线计算成果表' &&
    errBox.classList.contains('has-data') &&
    !errBox.classList.contains('rig-active') &&
    !printErrMeta.hidden &&
    printErrMeta.textContent.includes('mβ = 0.50″') &&
    printErrMeta.textContent.includes('0.60 mm'),
    { meta: printErrMeta.textContent, hidden: printErrMeta.hidden });

  app.set('mb', '2');
  app.set('m0', '3');
  app.flush();
  t('3.3 支导线改 #mb=2 / #m0=3：#printErrMeta 实时更新',
    printErrMeta.textContent.includes('mβ = 2.00″') &&
    printErrMeta.textContent.includes('m0 = 3.00 mm'),
    printErrMeta.textContent);

  app.set('travType', 'closed');
  app.byId.get('loadDemo').click();
  app.flush();
  t('3.4 闭合导线近似平差：#printTitle=闭合导线计算成果表，#errBox 隐藏且无 rig-active',
    printTitle.textContent === '闭合导线计算成果表' && errBox.hidden && !errBox.classList.contains('rig-active'));

  app.set('travType', 'connecting');
  app.byId.get('loadDemo').click();
  app.flush();
  t('3.5 附合导线近似平差：#printTitle=附合导线计算成果表，#errBox 隐藏',
    printTitle.textContent === '附合导线计算成果表' && errBox.hidden);

  app.set('adjMethod', 'rigorous');
  app.flush();
  t('3.6 附合导线严密平差：#errBox 显示且具备 has-data 与 rig-active，#printErrMeta 隐藏',
    !errBox.hidden && errBox.classList.contains('has-data') && errBox.classList.contains('rig-active') && printErrMeta.hidden);

  app.set('adjMethod', 'approx');
  app.flush();
  t('3.7 切回近似平差：rig-active 与 has-data 被干净清除',
    errBox.hidden && !errBox.classList.contains('rig-active') && !errBox.classList.contains('has-data'));

  /* 3.8 ~ 3.12 打印标题与严密 #errBox 展开/恢复 */
  app.set('adjMethod', 'rigorous');
  app.flush();
  errBox.open = false;
  app.byId.get('printPage').click();
  const snap1 = app.getPrintSnapshot();
  t('3.8 点击 #printPage：window.print 被调用 1 次且期间 document.title 为附合成果表+时间戳',
    app.getPrintCalls() === 1 && /^附合导线计算成果表-\d{8}-\d{4}$/.test(snap1.title),
    { calls: app.getPrintCalls(), snap1 });
  t('3.9 点击 #printPage 返回后：document.title 恢复原值',
    app.document.title === '导线计算器 · 工程测量', app.document.title);
  t('3.10 严密 #errBox 原折叠：打印期间自动展开，返回后恢复折叠',
    snap1.errOpen === true && errBox.open === false, { during: snap1.errOpen, after: errBox.open });

  errBox.open = true;
  app.byId.get('printPage').click();
  t('3.11 严密 #errBox 原已手动展开：打印返回后保持展开不误关',
    errBox.open === true, errBox.open);

  errBox.open = false;
  app.window.dispatch('beforeprint');
  const duringCtrlP = { title: app.document.title, errOpen: errBox.open };
  app.window.dispatch('afterprint');
  t('3.12 直接 Ctrl+P（beforeprint/afterprint）：切换标题并展开严密 #errBox，完成后双双恢复',
    /^附合导线计算成果表-\d{8}-\d{4}$/.test(duringCtrlP.title) &&
    duringCtrlP.errOpen === true &&
    app.document.title === '导线计算器 · 工程测量' &&
    errBox.open === false,
    { during: duringCtrlP, afterTitle: app.document.title, afterOpen: errBox.open });
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
