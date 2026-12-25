/* check-backcalc.cjs — 「反算列」（GB 50026-2020 3.3.24 二、三级简化/近似平差）回归（2026-12-25）
   规范：二、三级导线网采用简化方法平差时，成果表方位角与边长应采用最终坐标反算值。
   覆盖：核心 cfg.backCalc（闭合/附合）、不改原 alpha/dist、独立 atan2/hypot 验 alphaBack/distBack、
         缺省/严密不启用；checkClosedLimits 依据行；界面切 GB50026 二/三级才启用（其它等级/规范不误伤）；
         界面结果表显示 alphaBack/distBack 而不是原推算值；xlsx 合计=显示反算边长之和。只用合成分体数据。 */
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
/* ---- 从 HTML 静态提取各 id 的标签与初始 value ---- */
function parseInitialElements(src) {
  const map = new Map();
  const reTag = /<([a-zA-Z0-9]+)\b([^>]*\bid="([^"]+)"[^>]*)>/g;
  let m;
  while ((m = reTag.exec(src))) {
    const tag = m[1].toUpperCase();
    const attrs = m[2];
    const id = m[3];
    const vmAttr = /\bvalue="([^"]*)"/.exec(attrs);
    const hidden = /\bhidden\b/.test(attrs);
    let val = vmAttr ? vmAttr[1] : '';
    let textContent = '';
    if (tag === 'SELECT') {
      const rest = src.slice(m.index + m[0].length);
      const endIdx = rest.indexOf('</select>');
      const inner = endIdx >= 0 ? rest.slice(0, endIdx) : '';
      const firstOpt = /<option\b[^>]*\bvalue="([^"]*)"/.exec(inner);
      if (firstOpt) val = firstOpt[1];
    } else if (tag === 'P' || tag === 'DIV' || tag === 'SPAN' || tag === 'BUTTON') {
      const rest = src.slice(m.index + m[0].length);
      const closeTag = '</' + m[1] + '>';
      const endIdx = rest.toLowerCase().indexOf(closeTag.toLowerCase());
      if (endIdx >= 0 && endIdx < 300) {
        textContent = rest.slice(0, endIdx).replace(/<[^>]+>/g, '').trim();
      }
    }
    map.set(id, { tag, value: val, hidden, textContent });
  }
  return map;
}
const INITIAL_META = parseInitialElements(html);

/* ---- 极简标准 CSV 行解析（正确处理引号内逗号，如 "X坐标(北, m)"） ---- */
function parseCsvLine(line) {
  const out = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cur += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
  }
  out.push(cur);
  return out;
}

/* ---- 极简零依赖 ZIP STORE 解析器，直接读取 buildXlsx 产出的 sheet1.xml ---- */
function parseXlsxStoreRows(uint8) {
  const buf = Buffer.from(uint8);
  const files = new Map();
  let pos = 0;
  while (pos + 30 <= buf.length && buf.readUInt32LE(pos) === 0x04034b50) {
    const method = buf.readUInt16LE(pos + 8);
    const compSize = buf.readUInt32LE(pos + 18);
    const nameLen = buf.readUInt16LE(pos + 26);
    const extraLen = buf.readUInt16LE(pos + 28);
    const name = buf.subarray(pos + 30, pos + 30 + nameLen).toString('utf8');
    const dataStart = pos + 30 + nameLen + extraLen;
    if (method !== 0) throw new Error('unexpected zip method ' + method);
    files.set(name, buf.subarray(dataStart, dataStart + compSize).toString('utf8'));
    pos = dataStart + compSize;
  }
  const ssXml = files.get('xl/sharedStrings.xml') || '';
  const shared = [];
  for (const m of ssXml.matchAll(/<si><t[^>]*>([\s\S]*?)<\/t><\/si>/g)) {
    shared.push(m[1]
      .replace(/&apos;/g, "'").replace(/&quot;/g, '"')
      .replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&'));
  }
  const sheetXml = files.get('xl/worksheets/sheet1.xml') || '';
  const rows = [];
  for (const rm of sheetXml.matchAll(/<row\b[^>]*r="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rIdx = parseInt(rm[1], 10) - 1;
    while (rows.length <= rIdx) rows.push([]);
    const rowBody = rm[2] || '';
    for (const cm of rowBody.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1], body = cm[2] || '';
      const refM = /\br="([A-Z]+)\d+"/.exec(attrs);
      if (!refM) continue;
      let col = 0;
      for (const ch of refM[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
      col -= 1;
      while (rows[rIdx].length <= col) rows[rIdx].push('');
      const typeM = /\bt="([^"]+)"/.exec(attrs);
      const valM = /<v>([\s\S]*?)<\/v>/.exec(body);
      if (!valM) { rows[rIdx][col] = ''; continue; }
      rows[rIdx][col] = (typeM && typeM[1] === 's') ? (shared[parseInt(valM[1], 10)] || '') : valM[1];
    }
  }
  return rows;
}

/* ---- 零依赖 DOM 桩构造器 ---- */
function createApp(storageMap, opts) {
  opts = opts || {};
  const store = storageMap || new Map();
  const byId = new Map();
  const downloads = [];
  const alerts = [];
  const pendingTimers = [];
  let createdInputs = [];

  class ClassList {
    constructor(el) { this.el = el; this.set = new Set(); }
    toggle(cls, force) {
      if (force === undefined) { if (this.set.has(cls)) this.set.delete(cls); else this.set.add(cls); }
      else if (force) this.set.add(cls);
      else this.set.delete(cls);
    }
    contains(cls) { return this.set.has(cls); }
  }

  class StubElement {
    constructor(tag, id) {
      this.tagName = String(tag || 'DIV').toUpperCase();
      this.id = id || '';
      this.value = '';
      this.checked = false;
      this.hidden = false;
      this.disabled = false;
      this.title = '';
      this.type = '';
      this.accept = '';
      this.placeholder = '';
      this.inputMode = '';
      this.autocomplete = '';
      this.className = '';
      this.style = {};
      this.textContent = '';
      this._innerHTML = '';
      this.children = [];
      this.parentNode = null;
      this.attrs = {};
      this.listeners = {};
      this.files = null;
      this.classList = new ClassList(this);
    }
    get firstChild() { return this.children[0] || null; }
    get innerHTML() { return this._innerHTML; }
    set innerHTML(v) {
      this._innerHTML = String(v == null ? '' : v);
      this.children = [];
      /* 解析 select option 以便读取选项；解析 tr[data-i] 以便 markRows / onRowInput 工作 */
      if (this.tagName === 'TBODY') {
        const reTr = /<tr\b[^>]*data-i="(\d+)"[^>]*>([\s\S]*?)<\/tr>/g;
        let rm;
        while ((rm = reTr.exec(this._innerHTML))) {
          const tr = new StubElement('TR');
          tr.setAttribute('data-i', rm[1]);
          tr.parentNode = this;
          const reInp = /<input\b([^>]*)>/g;
          let im;
          while ((im = reInp.exec(rm[2]))) {
            const inp = new StubElement('INPUT');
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
        const optsFound = [...this._innerHTML.matchAll(/<option\b[^>]*value="([^"]*)"/g)].map(x => x[1]);
        this._options = optsFound;
        if (optsFound.length && !optsFound.includes(this.value)) {
          this.value = optsFound[0];
        }
      }
    }
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    }
    removeChild(child) {
      const i = this.children.indexOf(child);
      if (i >= 0) this.children.splice(i, 1);
      child.parentNode = null;
      return child;
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    addEventListener(type, fn) {
      if (!this.listeners[type]) this.listeners[type] = [];
      this.listeners[type].push(fn);
    }
    dispatchEvent(evt) {
      const e = Object.assign({ target: this }, evt || {});
      const list = this.listeners[e.type] || [];
      for (const fn of list) fn(e);
      if (e.type === 'change' && typeof this.onchange === 'function') this.onchange(e);
      if (this.parentNode && (e.type === 'input' || e.type === 'click')) {
        this.parentNode.dispatchEvent(e);
      }
    }
    click() {
      if (this.tagName === 'A' && this.download) {
        const blob = urlMap.get(this.href);
        downloads.push({ download: this.download, blob });
      }
      if (this.tagName === 'INPUT' && this.type === 'file') {
        createdInputs.push(this);
      }
      this.dispatchEvent({ type: 'click', target: this });
    }
    focus() {}
    select() {}
    closest(sel) {
      let cur = this;
      while (cur) {
        if (sel === 'tr' && cur.tagName === 'TR') return cur;
        if (sel === '.chkline' && cur.className.includes('chkline')) return cur;
        cur = cur.parentNode;
      }
      return null;
    }
    querySelector(sel) {
      if (sel === '.tag-ov') return this.children.find(c => c.className === 'tag-ov') || null;
      const m = /^input\[data-f="([^"]+)"\]$/.exec(sel);
      if (m) return this.children.find(c => c.tagName === 'INPUT' && c.getAttribute('data-f') === m[1]) || null;
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      const m = /^input\[data-f="([^"]+)"\]$/.exec(sel);
      if (m) {
        for (const tr of this.children) {
          for (const ch of tr.children) {
            if (ch.tagName === 'INPUT' && ch.getAttribute('data-f') === m[1]) out.push(ch);
          }
        }
      }
      return out;
    }
  }

  for (const [id, meta] of INITIAL_META.entries()) {
    const el = new StubElement(meta.tag, id);
    el.value = meta.value;
    el.hidden = meta.hidden;
    el.textContent = meta.textContent || '';
    byId.set(id, el);
  }

  class StubBlob {
    constructor(parts, blobOpts) {
      this.parts = parts || [];
      this.type = (blobOpts && blobOpts.type) || '';
    }
    text() { return this.parts.map(p => String(p)).join(''); }
    bytes() { return this.parts[0]; }
  }

  let urlSeq = 1;
  const urlMap = new Map();
  const StubURL = {
    createObjectURL(blob) { const u = 'blob:stub-' + (urlSeq++); urlMap.set(u, blob); return u; },
    revokeObjectURL(u) { urlMap.delete(u); }
  };

  class StubFileReader {
    readAsText(file) {
      this.result = file._content;
      if (typeof this.onload === 'function') this.onload();
    }
    readAsArrayBuffer(file) {
      this.result = file._buffer;
      if (typeof this.onload === 'function') this.onload();
    }
  }

  const body = new StubElement('BODY');
  const document = {
    body,
    getElementById(id) { return byId.get(id) || null; },
    createElement(tag) { return new StubElement(tag); },
    execCommand() { return true; }
  };

  const localStorage = {
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
    removeItem(k) { store.delete(k); },
    clear() { store.clear(); }
  };

  let timerSeq = 1;
  const ctx = {
    console, Math, Number, String, Array, Object, Boolean, Date, RegExp, JSON,
    Error, TypeError, Map, Set, Uint8Array, Uint32Array, DataView, ArrayBuffer,
    TextEncoder, TextDecoder, isFinite, isNaN, parseInt, parseFloat,
    document, localStorage, Blob: StubBlob, URL: StubURL, FileReader: StubFileReader,
    confirm: () => true,
    alert: (m) => { alerts.push(String(m)); },
    setTimeout: (fn) => {
      const id = timerSeq++;
      pendingTimers.push({ id, fn, cleared: false });
      return id;
    },
    clearTimeout: (id) => {
      const tObj = pendingTimers.find(x => x.id === id);
      if (tObj) tObj.cleared = true;
    },
    window: { print() {} }
  };
  ctx.globalThis = ctx;
  ctx.self = ctx;

  vm.runInNewContext(scripts[0], ctx);
  vm.runInNewContext(scripts[1], ctx);

  function flushTimers() {
    const list = pendingTimers.splice(0, pendingTimers.length);
    for (const item of list) if (!item.cleared) item.fn();
  }

  function setObsRows(list) {
    const obs = byId.get('obsBody');
    const addBtn = byId.get('addRow');
    /* 删到剩 1 行再按需补行，再通过 input 事件填值 */
    while (obs.children.length < list.length) addBtn.click();
    for (let i = 0; i < obs.children.length; i++) {
      const r = list[i] || { id: '', angle: '', dist: '', zenith: '' };
      const tr = obs.children[i];
      for (const f of ['id', 'angle', 'dist', 'zenith']) {
        const inp = tr.querySelector('input[data-f="' + f + '"]');
        if (inp) {
          inp.value = r[f] != null ? String(r[f]) : '';
          inp.dispatchEvent({ type: 'input', target: inp });
        }
      }
    }
    flushTimers();
  }

  function lastDownload() { return downloads[downloads.length - 1] || null; }

  return {
    byId, store, downloads, alerts, ctx, flushTimers, setObsRows, lastDownload,
    getLastFileInput: () => createdInputs[createdInputs.length - 1] || null
  };
}

/* ---------- 纯核心：合成分体观测（来自 check-ui-rigorous 的矩形/Z形，均为合成数据） ---------- */
const coreCtx = { console: console }; coreCtx.globalThis = coreCtx; vm.runInNewContext(scripts[0], coreCtx);
const C = coreCtx.TraverseCore;
const deg = s => C.parseAngle(s, 'dms').deg;
const RECT_RAW = [['P0','270 00 02',200.040],['P1','269 59 58',150.000],['P2','270 00 02',200.000],['P3','269 59 58',150.000]];
const Z_RAW = [['A','180 00 01',400.030],['P1','269 59 59',300.000],['P2','90 00 00.5',300.000],['C','179 59 59.5',null]];
const RECT_ROWS = RECT_RAW.map(r => ({ id: r[0], beta: deg(r[1]), dist: r[2] }));
const Z_ROWS = Z_RAW.map(r => ({ id: r[0], beta: deg(r[1]), dist: r[2] }));
const closedCfg = (backCalc) => ({ x0: 1000, y0: 2000, alpha01: 0, angleType: 'left', distType: 'horizontal', angleUnit: 1, adjMethod: 'approx', backCalc: backCalc, rows: RECT_ROWS });
const connCfg = (backCalc) => ({ x0: 0, y0: 0, alpha01: 180, endX: 700, endY: 300, endAlpha: 0, angleType: 'left', distType: 'horizontal', angleUnit: 1, adjMethod: 'approx', backCalc: backCalc, rows: Z_ROWS });
function coordDiff(a, b) { return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)); }
function parseTableRows(html) {
  const out = [];
  for (const m of String(html).matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cls = (/<tr[^>]*class="([^"]*)"/.exec(m[0]) || [])[1] || '';
    const cells = [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(x => x[1].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim());
    out.push({ cls: cls, cells: cells });
  }
  return out;
}
function setSelect(app, id, val) { const el = app.byId.get(id); el.value = String(val); el.dispatchEvent({ type: 'change', target: el }); app.flushTimers(); }
function setInput(app, id, val) { const el = app.byId.get(id); el.value = String(val); el.dispatchEvent({ type: 'input', target: el }); el.dispatchEvent({ type: 'change', target: el }); app.flushTimers(); }
function flushAll(app) { for (let k = 0; k < 12; k++) app.flushTimers(); }
function buildUI(kind, norm, level, adj) {
  const app = createApp(new Map());
  setSelect(app, 'travType', kind);
  if (adj) setSelect(app, 'adjMethod', adj);
  setInput(app, 'x0', kind === 'closed' ? '1000' : '0'); setInput(app, 'y0', kind === 'closed' ? '2000' : '0');
  setInput(app, 'a0', kind === 'closed' ? '0 00 00' : '180 00 00');
  if (kind === 'connecting') { setInput(app, 'endX', '700'); setInput(app, 'endY', '300'); setInput(app, 'endA0', '0 00 00'); }
  setSelect(app, 'normSel', norm);
  setSelect(app, 'lvlSel', level);
  app.setObsRows((kind === 'closed' ? RECT_RAW : Z_RAW).map(r => ({ id: r[0], angle: r[1], dist: r[2] == null ? '' : r[2], zenith: '' })));
  flushAll(app);
  return app;
}

/* ---------- 1. 闭合近似：cfg.backCalc 才生成反算值，且确实等于最终坐标反算 ---------- */
{
  const base = C.computeClosedTraverse(closedCfg(false));
  const r = C.computeClosedTraverse(closedCfg(true));
  t('1.1 闭合近似 默认/backCalc=false：无 backCalc 标志、无 alphaBack/distBack', !base.backCalc && base.rows.every(o => o.alphaBack === undefined && o.distBack === undefined));
  t('1.2 闭合近似 backCalc=true：res.backCalc=true，四行均有 alphaBack/distBack', r.backCalc === true && r.rows.every(o => typeof o.alphaBack === 'number' && typeof o.distBack === 'number'), { ok: r.ok, errs: r.errors });
  let maxAng = 0, maxLen = 0, posDiff = 0;
  for (let i = 0; i < 4; i++) {
    const o = r.rows[i], dxa = o.dxAdj, dya = o.dyAdj;
    const ea = C.norm360(Math.atan2(dya, dxa) * 180 / Math.PI), es = Math.hypot(dxa, dya);
    maxAng = Math.max(maxAng, Math.abs(C.wrap180(o.alphaBack - ea))); maxLen = Math.max(maxLen, Math.abs(o.distBack - es));
    posDiff = Math.max(posDiff, coordDiff(o, C.computeClosedTraverse(closedCfg(false)).rows[i]));
  }
  t('1.3 闭合：alphaBack 独立按 atan2(dyAdj,dxAdj) 复核，误差<1e-10°', maxAng < 1e-10, maxAng);
  t('1.4 闭合：distBack 独立按 hypot(dxAdj,dyAdj) 复核，误差<1e-10 m', maxLen < 1e-10, maxLen);
  t('1.5 闭合：坐标本身未被 backCalc 改动（与 base 相同）', posDiff === 0, posDiff);
  const maxdA = Math.max(...r.rows.map((o, i) => Math.abs(C.wrap180(o.alphaBack - r.rows[i].beta) * 0 + C.wrap180(o.alphaBack - base.rows[i].alpha))));
  const maxdD = Math.max(...r.rows.map((o, i) => Math.abs(o.distBack - base.rows[i].dist)));
  t('1.6 本算例反算值与旧推算 α / 观测边长的确有可见差异（检验不是原样照抄）', maxdD > 1e-4, { maxdAngDeg: maxdA, maxdDist: maxdD });
  t('1.7 原 alpha/dist 字段保持原义，不被反算值覆盖', r.rows.every((o, i) => o.alpha === base.rows[i].alpha && o.dist === base.rows[i].dist));
}

/* ---------- 2. 附合近似：前 m 条边反算，末站无出边不造 alphaBack ---------- */
{
  const base = C.computeConnectingTraverse(connCfg(false));
  const r = C.computeConnectingTraverse(connCfg(true));
  t('2.1 附合近似 backCalc=true：res.backCalc=true、ok', r.backCalc === true && r.ok, { ok: r.ok, errs: r.errors });
  t('2.2 附合：前 3 条边有 alphaBack/distBack，末站无出边不造（undefined）', r.rows.slice(0, 3).every(o => typeof o.alphaBack === 'number' && typeof o.distBack === 'number') && r.rows[3].alphaBack === undefined && r.rows[3].distBack === undefined);
  let maxAng = 0, maxLen = 0;
  for (let i = 0; i < 3; i++) { const o = r.rows[i]; const dxa = o.dx + o.vdx, dya = o.dy + o.vdy; const ea = C.norm360(Math.atan2(dya, dxa) * 180 / Math.PI), es = Math.hypot(dxa, dya); maxAng = Math.max(maxAng, Math.abs(C.wrap180(o.alphaBack - ea))); maxLen = Math.max(maxLen, Math.abs(o.distBack - es)); }
  t('2.3 附合：alphaBack 独立按 atan2(dxa,dya) 复核（<1e-10°）', maxAng < 1e-10, maxAng);
  t('2.4 附合：distBack 独立按 hypot(dxa,dya) 复核（<1e-10 m）', maxLen < 1e-10, maxLen);
  const maxdD = Math.max(...r.rows.slice(0, 3).map((o, i) => Math.abs(o.distBack - base.rows[i].dist)));
  t('2.5 附合：本算例反算边长与观测值确有差异', maxdD > 1e-4, maxdD);
  t('2.6 附合：原 alpha/dist 与无 backCalc 时逐项相同', r.rows.every((o, i) => o.alpha === base.rows[i].alpha && o.dist === base.rows[i].dist));
}

/* ---------- 3. 依据行与开关条件 ---------- */
{
  const b = C.checkClosedLimits({ normKey: 'GB50026-2020', level: '二级', adjMethod: 'approx', backCalc: true, n: 4, WbetaSec: 0, f: 0, totalDist: 700 });
  t('3.1 checkClosedLimits GB50026 二级近似 + backCalc → 依据写「平差后坐标反算值」', b.basis.includes('本表方位角和边长为平差后坐标反算值') && !b.basis.includes('未作坐标反算'), b.basis);
  const b0 = C.checkClosedLimits({ normKey: 'GB50026-2020', level: '二级', adjMethod: 'approx', n: 4, WbetaSec: 0, f: 0, totalDist: 700 });
  t('3.2 直接调 checkClosedLimits 未给 backCalc（老调用/自查）→ 仍保留旧警示逐字不丢', b0.basis.includes('本表方位角和边长为推算值，未作坐标反算'), b0.basis);
  const b1 = C.checkClosedLimits({ normKey: 'GB50026-2020', level: '一级', adjMethod: 'approx', backCalc: true, n: 4, WbetaSec: 0, f: 0, totalDist: 700 });
  t('3.3 一级近似 + backCalc=true 仍走「要求严密、仅估算校核」，不被反算文案误伤', b1.basis.includes('要求该等级采用严密平差') && !b1.basis.includes('平差后坐标反算值'), b1.basis);
  const b2 = C.checkClosedLimits({ normKey: 'CJJT8-2011', level: '二级', adjMethod: 'approx', backCalc: true, n: 4, WbetaSec: 0, f: 0, totalDist: 700 });
  t('3.4 CJJ/T 8 二级近似（本程序不声称其需反算）不被误改依据', !b2.basis.includes('平差后坐标反算值') && !b2.basis.includes('未作坐标反算'), b2.basis);
  const b3 = C.checkClosedLimits({ normKey: 'GB50026-2020', level: '三级', adjMethod: 'rigorous', n: 4, WbetaSec: 0, f: 0, totalDist: 700 });
  t('3.5 GB50026 三级严密 → 依据仍是严密平差（不出现简化平差旧句）', b3.basis.includes('本表为严密平差结果') && !b3.basis.includes('简化平差'), b3.basis);
}

/* ---------- 4. 界面：GB50026 二级近似才启用；表显示 alphaBack/distBack；xlsx 合计同口径 ---------- */
{
  const app = buildUI('closed', 'GB50026-2020', '二级', 'approx');
  const basis = app.byId.get('basis').textContent;
  t('4.1 界面：GB50026 二级 + 近似 → 依据含「本表方位角和边长为平差后坐标反算值」', basis.includes('本表方位角和边长为平差后坐标反算值') && !basis.includes('未作坐标反算'), basis);
  const rows = parseTableRows(app.byId.get('resBody').innerHTML).filter(r => r.cells.length >= 10 && r.cells[0] !== '闭合检核');
  const exp = C.computeClosedTraverse(closedCfg(true));
  t('4.2 界面：闭合结果表 4 行显示方位角 = fmtDMS(alphaBack)', rows.length === 4 && rows.every((r, i) => r.cells[3] === C.fmtDMS(exp.rows[i].alphaBack)), rows.map(r => r.cells[3]));
  t('4.3 界面：闭合结果表 4 行显示边长 = fx(distBack)（不再显示观测边长）', rows.every((r, i) => r.cells[4] === C.fmtFixed(exp.rows[i].distBack, 4)), rows.map(r => r.cells[4]));
  // xlsx 合计 = 显示反算边长逐格之和
  app.byId.get('exportXlsx').click();
  const xbuf = app.lastDownload().blob.bytes();
  const xrows = parseXlsxStoreRows(xbuf);
  const sumShown = exp.rows.reduce((s, o) => s + Number(C.fmtFixed(o.distBack, 4)), 0);
  const sumRow = xrows.find(r => r.some(c => String(c).includes('合计')));
  const sumTxt = sumRow ? sumRow.find(c => /^\d+\.\d+$/.test(String(c)) && Math.abs(Number(c) - sumShown) < 1) : null;
  t('4.4 xlsx 合计 = 显示的反算边长列之和（不是观测总长）', !!sumRow && Number(sumRow[5]) === Number(sumShown.toFixed(4)), { sumRow: sumRow && sumRow.slice(0, 8), sumShown: Number(sumShown.toFixed(4)) });
  // xlsx 平差方法行注明反算
  t('4.5 xlsx 平差方法行注明 GB50026 简化平差方位角/边长为坐标反算值', xrows.some(r => r[0] === '平差方法' && String(r[1]).includes('坐标反算值')), xrows.filter(r => r[0] === '平差方法'));
  // 切到一级：反算关闭、依据回到警告、表回来旧推算值
  setSelect(app, 'lvlSel', '一级'); flushAll(app);
  const basis1 = app.byId.get('basis').textContent;
  const rows1 = parseTableRows(app.byId.get('resBody').innerHTML).filter(r => r.cells.length >= 10 && r.cells[0] !== '闭合检核');
  const base = C.computeClosedTraverse(closedCfg(false));
  t('4.6 界面切一级：依据回到「要求该等级采用严密平差」、不称反算', basis1.includes('要求该等级采用严密平差') && !basis1.includes('平差后坐标反算值') && !basis1.includes('简化平差：GB'), basis1);
  t('4.7 界面切一级：结果表方位角回到旧推算 α（不是 alphaBack）', rows1.every((r, i) => r.cells[3] === C.fmtDMS(base.rows[i].alpha)), rows1.map(r => r.cells[3]));
  t('4.8 界面切一级：结果表边长回到观测值', rows1.every((r, i) => r.cells[4] === C.fmtFixed(base.rows[i].dist, 4)), rows1.map(r => r.cells[4]));
}

/* ---------- 5. 界面：附合 GB50026 三级近似；末站不反算、不破坏列 ---------- */
{
  const app = buildUI('connecting', 'GB50026-2020', '三级', 'approx');
  const rows = parseTableRows(app.byId.get('resBody').innerHTML).filter(r => r.cells.length >= 10 && r.cells[0] !== '附合检核');
  const exp = C.computeConnectingTraverse(connCfg(true));
  t('5.1 界面：附合三级近似 → 依据写反算值', app.byId.get('basis').textContent.includes('本表方位角和边长为平差后坐标反算值'), app.byId.get('basis').textContent);
  t('5.2 界面：附合前 3 条边显示 alphaBack / distBack', rows.length === 4 && rows.slice(0, 3).every((r, i) => r.cells[3] === C.fmtDMS(exp.rows[i].alphaBack) && r.cells[4] === C.fmtFixed(exp.rows[i].distBack, 4)), rows.map(r => [r.cells[3], r.cells[4]]));
  t('5.3 界面：附合末站无出边→边长显示 —（不因反算崩列）', rows[3].cells[3] === C.fmtDMS(exp.rows[3].alpha) && rows[3].cells[4] === '—', rows[3].cells.slice(0, 6));
}

/* ---------- 6. 界面：严密模式 / 其它规范不启用近似反算 ---------- */
{
  const appR = buildUI('closed', 'GB50026-2020', '二级', 'rigorous');
  t('6.1 GB50026 二级 + 严密：依据为严密平差（已有坐标反算），不出现“简化平差”旧段', appR.byId.get('basis').textContent.includes('本表为严密平差结果') && !appR.byId.get('basis').textContent.includes('简化平差'), appR.byId.get('basis').textContent);
  const appC = buildUI('closed', 'CJJT8-2011', '二级', 'approx');
  const rowsC = parseTableRows(appC.byId.get('resBody').innerHTML).filter(r => r.cells.length >= 10 && r.cells[0] !== '闭合检核');
  const base = C.computeClosedTraverse(closedCfg(false));
  t('6.2 CJJ/T 8 二级近似：不显示反算值、仍为旧推算 α', rowsC.every((r, i) => r.cells[3] === C.fmtDMS(base.rows[i].alpha)), rowsC.map(r => r.cells[3]));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
