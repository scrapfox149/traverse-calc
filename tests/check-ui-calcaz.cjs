/* check-ui-calcaz.cjs — 「用后视点坐标反算方位角」写回精度回归（2026-12-25）
   背景：小咪 2026-12-24 复核指出 calcAz 写回只保留 0.1″(dms) / 0.0001°(dec)，
   会把坐标反算的起算方位角尾部舍掉，经长导线放大成 0.2–0.9 mm 横向偏转。
   本测试只用零依赖 DOM 桩 + 合成坐标，不用任何真实项目数据。
   覆盖：dms 4 位小数秒 / dec 8 位小数的写回精度、parseAngle 回读误差、
         1 km 放大误差 ≤0.001 mm、0°/90°/270°、跨 360° 进位边界与秒进位。 */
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
    } else if (tag === 'P' || tag === 'DIV' || tag === 'SPAN' || tag === 'BUTTON' || tag === 'SUMMARY' || tag === 'CODE') {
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

/* ---------- 测试驱动辅助 ---------- */
function setVal(app, id, val) {
  const el = app.byId.get(id);
  el.value = String(val);
  el.dispatchEvent({ type: 'input', target: el });
  el.dispatchEvent({ type: 'change', target: el });
}
function runCalcAz(mode, x0, y0, bx, by) {
  const app = createApp(new Map());
  const am = app.byId.get('angMode');
  am.value = mode; am.dispatchEvent({ type: 'change', target: am });
  setVal(app, 'x0', x0); setVal(app, 'y0', y0);
  setVal(app, 'bx', bx); setVal(app, 'by', by);
  app.byId.get('calcAz').click();
  for (let k = 0; k < 8; k++) app.flushTimers();
  const raw = app.byId.get('a0').value;
  const C = app.ctx.TraverseCore;
  const parsed = C.parseAngle(raw, mode);
  const dx = bx - x0, dy = by - y0;
  const exact = C.norm360(Math.atan2(dy, dx) * 180 / Math.PI);
  return { app, raw, parsed, exact, C };
}
function arcsecErr(r) { return Math.abs(r.C.wrap180(r.parsed.deg - r.exact)) * 3600; }
function kmErrMm(r) { return Math.abs(r.C.wrap180(r.parsed.deg - r.exact)) * Math.PI / 180 * 1e6; }

/* ---------- 1. dms 写回：4 位小数秒，回读精确、1 km 放大 ≤0.001 mm ---------- */
{
  const r = runCalcAz('dms', 0, 0, 100, 30);
  t('1.1 dms 反算写回匹配 `度 分 秒.xxxx`（秒 4 位小数）', /^\d+ \d{2} \d{2}\.\d{4}$/.test(r.raw), r.raw);
  t('1.2 dms 写回不再是旧版 0.1″ 截断（本例旧值会是 16 41 57.3）', r.raw !== '16 41 57.3' && r.raw.indexOf('16 41 57.27') === 0, r.raw);
  t('1.3 dms 写回可被 parseAngle 正常解析', r.parsed.ok === true, r.parsed);
  t('1.4 dms 回读角度误差 ≤0.0001″', arcsecErr(r) <= 0.0001, { err: arcsecErr(r), raw: r.raw, exact: r.exact });
  t('1.5 dms 回读误差按 1 km 放大 ≤0.001 mm（旧版约 0.21 mm）', kmErrMm(r) <= 0.001, { mm: kmErrMm(r), raw: r.raw });
}

/* ---------- 2. dec 写回：8 位小数，回读精确、1 km 放大 ≤0.001 mm ---------- */
{
  const r = runCalcAz('dec', 625000.125, 417500.375, 624912.5, 417461.875);
  t('2.1 dec 反算写回保留 8 位小数', /^\d+\.\d{8}$/.test(r.raw), r.raw);
  t('2.2 dec 写回不再是旧版 4 位小数截断', r.raw.indexOf('.') >= 0 && r.raw.split('.')[1].length === 8, r.raw);
  t('2.3 dec 写回可被 parseAngle(…, "dec") 解析', r.parsed.ok === true, r.parsed);
  t('2.4 dec 回读角度误差 ≤1e-8°（约 0.000036″）', Math.abs(r.parsed.deg - r.exact) <= 1e-8, { err: r.parsed.deg - r.exact, raw: r.raw });
  t('2.5 dec 回读误差按 1 km 放大 ≤0.001 mm（旧版约 0.39 mm）', kmErrMm(r) <= 0.001, { mm: kmErrMm(r), raw: r.raw });
}

/* ---------- 3. 方向整值：0° / 90° / 180° / 270° 的 dms 与 dec 写法 ---------- */
{
  const a = runCalcAz('dms', 0, 0, 100, 0);
  t('3.1 dms 正东(0°) 写回 0 00 00.0000', a.raw === '0 00 00.0000' && a.parsed.ok && Math.abs(a.parsed.deg) < 1e-12, a.raw);
  const b = runCalcAz('dms', 0, 0, 0, 100);
  t('3.2 dms 正北(90°) 写回 90 00 00.0000', b.raw === '90 00 00.0000' && Math.abs(b.parsed.deg - 90) < 1e-12, b.raw);
  const c = runCalcAz('dms', 0, 0, -100, 0);
  t('3.3 dms 正西(180°) 写回 180 00 00.0000', c.raw === '180 00 00.0000' && Math.abs(c.parsed.deg - 180) < 1e-12, c.raw);
  const d = runCalcAz('dms', 0, 0, 0, -100);
  t('3.4 dms 正南(270°) 写回 270 00 00.0000', d.raw === '270 00 00.0000' && Math.abs(d.parsed.deg - 270) < 1e-12, d.raw);
  const e = runCalcAz('dec', 0, 0, 100, 0);
  t('3.5 dec 正东(0°) 写回 0.00000000', e.raw === '0.00000000' && e.parsed.ok, e.raw);
  const f = runCalcAz('dec', 0, 0, 0, -100);
  t('3.6 dec 正南(270°) 写回 270.00000000', f.raw === '270.00000000' && Math.abs(f.parsed.deg - 270) < 1e-12, f.raw);
}

/* ---------- 4. 跨 360° 进位边界：359.999…° 舍入到 360.0000 时应归 0，不能拆成 0°06′ ---------- */
{
  const r = runCalcAz('dms', 0, 0, 100, -1e-8);
  t('4.1 dms 靠近 360° 进位后归零为 0 00 00.0000（旧式 %360 会错成 0 06 00.0）', r.raw === '0 00 00.0000', { raw: r.raw, exact: r.exact });
  t('4.2 dms 该边界值 parseAngle 回读为 0°（与 359.99999994° 等价）', r.parsed.ok && Math.abs(r.C.wrap180(r.parsed.deg - r.exact)) < 0.001 / 3600, { raw: r.raw, errArcsec: arcsecErr(r) });
  const q = runCalcAz('dec', 0, 0, 100, -1e-9);
  t('4.3 dec 靠近 360° 进位后写回 0.00000000（不写 360.00000000）', q.raw === '0.00000000', { raw: q.raw, exact: q.exact });
}

/* ---------- 5. 秒位进位：59.99999″ 应进位到下一分，不应出现 ss=60 ---------- */
{
  const a = 59.99999 / 3600;
  const by = 100 * Math.tan(a * Math.PI / 180);
  const r = runCalcAz('dms', 0, 0, 100, by);
  t('5.1 dms 秒位 59.99999″ 四舍五入进位到 0 01 00.0000', r.raw === '0 01 00.0000', { raw: r.raw, exact: r.exact });
  t('5.2 进位后 parseAngle 仍合法且与真值差 ≤0.0001″', r.parsed.ok && arcsecErr(r) <= 0.0001, { raw: r.raw, err: arcsecErr(r) });
}

/* ---------- 6. .azbox 闭合导线防误填文案联动（7 项） ---------- */
{
  const app = createApp(new Map());
  t('6.1 默认支导线模式 .azbox 为后视点语义',
    app.byId.get('azSummary').textContent === '用后视点坐标反算方位角' &&
    app.byId.get('bxLabel').textContent === '后视点 X（北）' &&
    app.byId.get('byLabel').textContent === '后视点 Y（东）' &&
    app.byId.get('azFormula').textContent.includes('Y后 − Y起'),
    {
      s: app.byId.get('azSummary').textContent,
      x: app.byId.get('bxLabel').textContent,
      y: app.byId.get('byLabel').textContent,
      f: app.byId.get('azFormula').textContent
    });

  setVal(app, 'travType', 'closed');
  t('6.2 切换闭合导线后 .azbox 立即更新为「第 1 点 / 起始边方位角」语义',
    app.byId.get('azSummary').textContent === '用第 1 点坐标反算起始边方位角' &&
    app.byId.get('bxLabel').textContent === '第 1 点 X（北）' &&
    app.byId.get('byLabel').textContent === '第 1 点 Y（东）' &&
    app.byId.get('azFormula').textContent === 'α = atan2(Y1 − Y0, X1 − X0)',
    {
      s: app.byId.get('azSummary').textContent,
      x: app.byId.get('bxLabel').textContent,
      y: app.byId.get('byLabel').textContent,
      f: app.byId.get('azFormula').textContent
    });

  setVal(app, 'travType', 'connecting');
  t('6.3 切换附合导线后 .azbox 切回后视点语义（不残留「第 1 点」）',
    app.byId.get('azSummary').textContent === '用后视点坐标反算方位角' &&
    app.byId.get('bxLabel').textContent === '后视点 X（北）' &&
    app.byId.get('byLabel').textContent === '后视点 Y（东）' &&
    app.byId.get('azFormula').textContent.includes('Y后 − Y起'));

  const coldStore = new Map([['traverse-calc-v1', JSON.stringify({
    travType: 'closed', x0: '1000', y0: '2000', a0: '0 00 00',
    rows: [{ id: 'P1', angle: '270 00 00', dist: '100', zenith: '' }]
  })]]);
  const appCold = createApp(coldStore);
  t('6.4 localStorage 存闭合导线冷启动：初始化 .azbox 即为「第 1 点」语义',
    appCold.byId.get('azSummary').textContent === '用第 1 点坐标反算起始边方位角' &&
    appCold.byId.get('bxLabel').textContent === '第 1 点 X（北）' &&
    appCold.byId.get('azFormula').textContent === 'α = atan2(Y1 − Y0, X1 − X0)');

  /* 6.5 缺坐标报错文案 */
  setVal(app, 'travType', 'closed');
  setVal(app, 'bx', ''); setVal(app, 'by', '');
  app.byId.get('calcAz').click();
  const errClosedMiss = app.byId.get('msg').textContent;
  setVal(app, 'travType', 'open');
  app.byId.get('calcAz').click();
  const errOpenMiss = app.byId.get('msg').textContent;
  setVal(app, 'travType', 'connecting');
  app.byId.get('calcAz').click();
  const errConnMiss = app.byId.get('msg').textContent;
  t('6.5 缺坐标报错文案按导线类型区分（闭合=第 1 点；支/附=后视点）',
    errClosedMiss === '第 1 点坐标要填两个数字' &&
    errOpenMiss === '后视点坐标要填两个数字' &&
    errConnMiss === '后视点坐标要填两个数字',
    { errClosedMiss, errOpenMiss, errConnMiss });

  /* 6.6 重合报错文案 */
  setVal(app, 'x0', '1000'); setVal(app, 'y0', '2000');
  setVal(app, 'bx', '1000'); setVal(app, 'by', '2000');
  setVal(app, 'travType', 'closed');
  app.byId.get('calcAz').click();
  const errClosedSame = app.byId.get('msg').textContent;
  setVal(app, 'travType', 'open');
  app.byId.get('calcAz').click();
  const errOpenSame = app.byId.get('msg').textContent;
  setVal(app, 'travType', 'connecting');
  app.byId.get('calcAz').click();
  const errConnSame = app.byId.get('msg').textContent;
  t('6.6 重合报错文案按导线类型区分（闭合=第 1 点；支/附=后视点）',
    errClosedSame === '第 1 点和起点重合了，反算不出方位角' &&
    errOpenSame === '后视点和起始点重合了，反算不出方位角' &&
    errConnSame === '后视点和起始点重合了，反算不出方位角',
    { errClosedSame, errOpenSame, errConnSame });

  /* 6.7 成功提示文案 */
  setVal(app, 'bx', '1100'); setVal(app, 'by', '2000');
  setVal(app, 'travType', 'closed');
  app.byId.get('calcAz').click();
  const okClosed = app.byId.get('msg').textContent;
  setVal(app, 'travType', 'open');
  app.byId.get('calcAz').click();
  const okOpen = app.byId.get('msg').textContent;
  setVal(app, 'travType', 'connecting');
  app.byId.get('calcAz').click();
  const okConn = app.byId.get('msg').textContent;
  t('6.7 成功提示文案按导线类型区分（闭合=起始边方位角；支/附=后视 α）',
    okClosed.includes('反算得到起始边方位角 α = 0°00′00.0000″，已填入') &&
    okOpen === '反算得到 α = 0°00′00.0000″，已填入' &&
    okConn === '反算得到 α = 0°00′00.0000″，已填入',
    { okClosed, okOpen, okConn });
}

/* ---------- 7. calcAz 写回后同步渲染与防抖竞态清理（3 项） ---------- */
{
  /* 7.1 支导线点击 #calcAz 不调用 flushTimers 也能立刻看到新结果与 localStorage */
  const app = createApp(new Map());
  app.setObsRows([{ id: '1', angle: '0 00 00', dist: '100', zenith: '' }]);
  setVal(app, 'x0', '1000'); setVal(app, 'y0', '2000');
  setVal(app, 'bx', '1000'); setVal(app, 'by', '2100'); // 正东 90°
  app.byId.get('calcAz').click(); // 不 flushTimers
  const savedAfter = JSON.parse(app.store.get('traverse-calc-v1') || '{}');
  t('7.1 支导线点击 #calcAz（不 flushTimers）：#sumX/#sumY/#resBody 与 localStorage 立即更新',
    app.byId.get('sumX').textContent === '1000.0000' &&
    app.byId.get('sumY').textContent === '2100.0000' &&
    app.byId.get('resBody').innerHTML.includes('2100.0000') &&
    savedAfter.a0 === '90 00 00.0000',
    { sumX: app.byId.get('sumX').textContent, sumY: app.byId.get('sumY').textContent, a0: savedAfter.a0 });

  /* 7.2 闭合导线点击 #calcAz 不 flushTimers 也能立即重算 */
  const appC = createApp(new Map());
  setVal(appC, 'travType', 'closed');
  appC.byId.get('loadDemo').click();
  appC.flushTimers();
  const bodyBefore = appC.byId.get('resBody').innerHTML;
  setVal(appC, 'bx', '500300'); setVal(appC, 'by', '299800');
  appC.byId.get('calcAz').click(); // 不 flushTimers
  const bodyAfter = appC.byId.get('resBody').innerHTML;
  t('7.2 闭合导线点击 #calcAz（不 flushTimers）：#resBody 当场按新起始边方位角重算',
    bodyAfter !== bodyBefore &&
    bodyAfter.includes('326°18′35.8″') &&
    appC.byId.get('a0').value === '326 18 35.7569' &&
    appC.byId.get('msg').textContent.includes('反算得到起始边方位角'),
    { a0: appC.byId.get('a0').value, msg: appC.byId.get('msg').textContent });

  /* 7.3 先输入产生挂起 timer，再立即点击 #calcAz，随后 flushTimers 不覆盖 #msg */
  const appT = createApp(new Map());
  appT.setObsRows([{ id: '1', angle: '0 00 00', dist: '100', zenith: '' }]);
  setVal(appT, 'x0', '0'); setVal(appT, 'y0', '0');
  setVal(appT, 'bx', '100'); setVal(appT, 'by', '0'); // 挂起 timer
  appT.byId.get('calcAz').click();
  const msgNow = appT.byId.get('msg').textContent;
  appT.flushTimers();
  const msgAfterFlush = appT.byId.get('msg').textContent;
  t('7.3 挂起防抖 timer 被 #calcAz 清理：flushTimers 后 #msg 不被旧渲染覆盖',
    msgNow === '反算得到 α = 0°00′00.0000″，已填入' && msgAfterFlush === msgNow,
    { msgNow, msgAfterFlush });
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
