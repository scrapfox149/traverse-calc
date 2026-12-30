/* check-demo-slope.cjs — 算例入口按当前距离模式（#loadDemo）独立自测与回归（2026-12-30，共 34 项）
   覆盖：唯一 #loadDemo 按钮按 #distType 切换平距/斜距算例、无独立 #loadDemoSlope 按钮、
         支导线(3边竖直角)/闭合(6点环天顶距)/附合(6站5边天顶距)三套合成斜距算例、
         独立初等三角函数平距与坐标真值核对、结果表/CSV/XLSX同源、原平距三套不回归、
         azMode自动复位、防抖timer清理、已有数据取消确认不覆盖（平距/斜距双模式）、未知travType安全回落。 */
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
    confirm: () => (opts.confirmResult !== undefined ? opts.confirmResult : true),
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

  return { document,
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

/* ---------- 独立初等三角函数手算辅助（不调用 TraverseCore 充当真值） ---------- */
const D2R = Math.PI / 180;
function indepDms(str) {
  const s = String(str).trim();
  const neg = s.startsWith('-');
  const parts = (neg ? s.slice(1) : s).trim().split(/\s+/).map(Number);
  const deg = parts[0] + (parts[1] || 0) / 60 + (parts[2] || 0) / 3600;
  return neg ? -deg : deg;
}
function normDeg(a) { let r = a % 360; return r < 0 ? r + 360 : r; }
function wrapDeg180(a) { let r = ((a + 180) % 360 + 360) % 360 - 180; return r <= -180 ? r + 360 : r; }

function readObsRows(app) {
  const obs = app.byId.get('obsBody');
  return obs.children.map(tr => ({
    id: (tr.querySelector('input[data-f="id"]') || {}).value || '',
    angle: (tr.querySelector('input[data-f="angle"]') || {}).value || '',
    dist: (tr.querySelector('input[data-f="dist"]') || {}).value || '',
    zenith: (tr.querySelector('input[data-f="zenith"]') || {}).value || ''
  }));
}
function stripHtml(s) {
  return String(s || '').replace(/<[^>]+>/g, '').replace(/&minus;/g, '-').replace(/&nbsp;/g, ' ').trim();
}
function parseTableHtml(src) {
  const rows = [];
  for (const rm of String(src || '').matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [];
    for (const cm of rm[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)) {
      cells.push(stripHtml(cm[1]));
    }
    rows.push(cells);
  }
  return rows;
}

/* ==================== 1. 静态入口检查（2 项） ==================== */
{
  const app = createApp(new Map());
  const btnSlope = app.byId.get('loadDemoSlope');
  const btnFlat = app.byId.get('loadDemo');
  t('1.1 独立 #loadDemoSlope 按钮已移除且 HTML 中无 loadDemoSlope 残留',
    !btnSlope && !html.includes('loadDemoSlope'),
    { hasBtn: !!btnSlope, hasInHtml: html.includes('loadDemoSlope') });
  t('1.2 唯一 #loadDemo「载入算例」按钮存在且不隐藏',
    !!btnFlat && !btnFlat.hidden && btnFlat.textContent === '载入算例',
    btnFlat ? { hidden: btnFlat.hidden, text: btnFlat.textContent } : null);
}

/* ==================== 2. 支导线斜距算例（竖直角 vangle，9 项） ==================== */
{
  const app = createApp(new Map());
  /* 先切距离类型为斜距并勾选 azMode，验证 #loadDemo 能按 distType 载入斜距并自动复位 azMode */
  setVal(app, 'distType', 'slope');
  const az = app.byId.get('azMode');
  az.checked = true; az.dispatchEvent({ type: 'change', target: az });
  app.byId.get('loadDemo').click();
  app.flushTimers();

  t('2.1 支导线斜距载入后自动复位 azMode=false 并设 angMode=dms / angleType=left',
    !az.checked && app.byId.get('angMode').value === 'dms' && app.byId.get('angleType').value === 'left');
  t('2.2 支导线斜距载入后 distType=slope、vtype=vangle 且 body 激活 slope-mode',
    app.byId.get('distType').value === 'slope' &&
    app.byId.get('vtype').value === 'vangle' &&
    app.document.body.classList.contains('slope-mode'));

  const obs = readObsRows(app);
  t('2.3 支导线观测表 3 行保留原始斜距与原始竖直角读数（含负俯角）',
    obs.length === 3 &&
    obs.map(r => r.dist).join('/') === '200.000/100.000/95.000' &&
    obs.map(r => r.zenith).join('/') === '60 00 00/-30 00 00/8 30 00', obs);

  /* 独立三角函数推算 3 站平距与坐标 */
  const s1 = 200 * Math.cos(60 * D2R);           // 100.0000
  const a1 = normDeg(90 + 270);                  // 0°
  const x1 = 1000 + s1 * Math.cos(a1 * D2R), y1 = 2000 + s1 * Math.sin(a1 * D2R);

  const s2 = 100 * Math.cos(-30 * D2R);          // 86.6025403784...
  const a2 = normDeg(a1 + 180 + 240);            // 60°
  const dx2 = s2 * Math.cos(a2 * D2R), dy2 = s2 * Math.sin(a2 * D2R); // dy2 = 75.0000
  const x2 = x1 + dx2, y2 = y1 + dy2;

  const s3 = 95 * Math.cos(8.5 * D2R);           // 93.9565564431...
  const a3 = normDeg(a2 + 180 + 165.5);          // 45.5°
  const x3 = x2 + s3 * Math.cos(a3 * D2R), y3 = y2 + s3 * Math.sin(a3 * D2R);
  const sumHoriz = s1 + s2 + s3;                 // 280.5590968216...

  const head = parseTableHtml(app.byId.get('resHead').innerHTML)[0] || [];
  const bodyRows = parseTableHtml(app.byId.get('resBody').innerHTML);
  t('2.4 支导线结果表头 10 列，含「竖直读数(竖直角)」与末列「斜距(m)」',
    head.length === 10 && head[4] === '竖直读数(竖直角)' && head[9] === '斜距(m)', head);
  t('2.5 支导线第 1 边：斜距 200m / 竖直角 +60° → 平距 100.0000m、坐标 (1100.0000, 2000.0000)',
    bodyRows.length === 4 && bodyRows[0][0] === '起算点' &&
    bodyRows[1][3] === '100.0000' && bodyRows[1][4] === '60 00 00' &&
    bodyRows[1][7] === '1100.0000' && bodyRows[1][8] === '2000.0000' && bodyRows[1][9] === '200.0000',
    bodyRows[1]);
  t('2.6 支导线第 2 边：斜距 100m / 俯角 -30° → 平距 86.6025m、ΔY=75.0000m、坐标 (1143.3013, 2075.0000)',
    Math.abs(Number(bodyRows[2][3]) - s2) <= 1e-4 && bodyRows[2][4] === '-30 00 00' &&
    bodyRows[2][6] === '75.0000' && Math.abs(Number(bodyRows[2][7]) - x2) <= 1e-4 && bodyRows[2][8] === '2075.0000' &&
    bodyRows[2][9] === '100.0000',
    bodyRows[2]);
  t('2.7 支导线第 3 边平距（93.9565m）与终点坐标同独立手算完全吻合',
    bodyRows[3][3] === '93.9565' && Math.abs(Number(bodyRows[3][3]) - s3) <= 1e-4 &&
    Math.abs(Number(bodyRows[3][7]) - x3) <= 1e-4 && Math.abs(Number(bodyRows[3][8]) - y3) <= 1e-4 &&
    bodyRows[3][9] === '95.0000',
    { row: bodyRows[3], exp: [s3, x3, y3] });
  t('2.8 支导线顶部总长汇总与独立平距之和一致（280.5590 m）',
    app.byId.get('sumLen').textContent.includes('280.5590') && Math.abs(sumHoriz - 280.5590474) < 1e-6,
    { sumLen: app.byId.get('sumLen').textContent, sumHoriz });
  t('2.9 支导线斜距结果表无报错提示且点数显示 3',
    app.byId.get('sumN').textContent.includes('3') && !app.byId.get('resBody').innerHTML.includes('var(--err)'));
}

/* ==================== 3. 闭合导线斜距算例（天顶距 zenith，8 项） ==================== */
{
  const app = createApp(new Map());
  setVal(app, 'travType', 'closed');
  setVal(app, 'distType', 'slope');
  app.byId.get('loadDemo').click();
  app.flushTimers();

  t('3.1 闭合导线斜距载入后 distType=slope、vtype=zenith 且 body 激活 slope-mode',
    app.byId.get('distType').value === 'slope' &&
    app.byId.get('vtype').value === 'zenith' &&
    app.document.body.classList.contains('slope-mode'));

  const obs = readObsRows(app);
  const zDegs = obs.map(r => indepDms(r.zenith));
  t('3.2 闭合 6 点环整环填满（含末行闭合边 S6），且同时涵盖 <90° 仰视与 >90° 俯视天顶距',
    obs.length === 6 &&
    obs[5].id === 'S6' && obs[5].dist === '236.113' && obs[5].zenith === '91 40 00' &&
    zDegs.some(z => z < 90) && zDegs.some(z => z > 90), obs);

  /* 独立用 S = slope * sin(Z) 手算 6 条边平距与闭合差 */
  const horiz = obs.map(r => Number(r.dist) * Math.sin(indepDms(r.zenith) * D2R));
  const sumD = horiz.reduce((a, b) => a + b, 0);
  const betas = obs.map(r => indepDms(r.angle));
  let aCur = indepDms('33 41 24.2');
  for (let i = 1; i < 6; i++) aCur = normDeg(aCur + 180 + betas[i]);
  const aBack = normDeg(aCur + 180 + betas[0]);
  const wBetaIndep = wrapDeg180(aBack - indepDms('33 41 24.2')) * 3600; // +5.0"

  const head = parseTableHtml(app.byId.get('resHead').innerHTML)[0] || [];
  const bodyRows = parseTableHtml(app.byId.get('resBody').innerHTML);
  t('3.3 闭合结果表头 13 列，含「竖直读数(天顶距)」与末列「斜距(m)」',
    head.length === 13 && head[5] === '竖直读数(天顶距)' && head[12] === '斜距(m)', head);
  t('3.4 闭合各边改平后平距与独立 S=斜距×sin(Z) 逐行一致（4 位小数）',
    bodyRows.length === 7 &&
    horiz.every((h, i) => Math.abs(Number(bodyRows[i][4]) - h) <= 1e-4),
    { ui: bodyRows.slice(0, 6).map(r => r[4]), exp: horiz.map(h => h.toFixed(4)) });
  t('3.5 闭合汇总总平距（1327.7988 m）与角度闭合差 Wβ(+5.0″) 同独立手算一致',
    Math.abs(wBetaIndep - 5.0) < 0.05 &&
    app.byId.get('sumWb').textContent.includes('5.0') &&
    app.byId.get('sumLen').textContent.includes('1327.7988'),
    { sumWb: app.byId.get('sumWb').textContent, sumLen: app.byId.get('sumLen').textContent, sumD });
  t('3.6 闭合检核行精确回到起点 (10000.0000, 20000.0000)',
    bodyRows[6][2] === '10000.0000' && bodyRows[6][3] === '20000.0000',
    bodyRows[6]);

  app.byId.get('exportCsv').click();
  const csvText = app.lastDownload().blob.text().replace(/^\ufeff/, '');
  const csvLines = csvText.split(/\r?\n/).filter(Boolean).map(parseCsvLine);
  t('3.7 闭合斜距导出 CSV 保留原始天顶距读数（84 00 00 / 91 40 00）与末列原始斜距',
    csvLines[0][6] === '竖直读数(天顶距)' && csvLines[0][13] === '斜距(m)' &&
    csvLines[1][6] === '84 00 00' && csvLines[1][13] === '217.5310' &&
    csvLines[6][6] === '91 40 00' && csvLines[6][13] === '236.1130',
    { head: csvLines[0], r1: csvLines[1], r6: csvLines[6] });

  app.byId.get('exportXlsx').click();
  const xRows = parseXlsxStoreRows(app.lastDownload().blob.bytes());
  const xHeadIdx = xRows.findIndex(r => r[0] === '点号');
  t('3.8 闭合斜距导出 XLSX 表头与数据行同样保留原始天顶距文本与末列斜距，且含 sin(天顶距) 改平说明',
    xHeadIdx >= 0 &&
    xRows[xHeadIdx][6] === '竖直读数(天顶距)' && xRows[xHeadIdx][13] === '斜距(m)' &&
    xRows[xHeadIdx + 1][6] === '84 00 00' &&
    xRows.some(r => r.join(' ').includes('sin(天顶距)')),
    { xHeadIdx, head: xRows[xHeadIdx] });
}

/* ==================== 4. 附合导线斜距算例（天顶距 zenith，7 项） ==================== */
{
  const app = createApp(new Map());
  setVal(app, 'travType', 'connecting');
  setVal(app, 'distType', 'slope');
  app.byId.get('loadDemo').click();
  app.flushTimers();

  t('4.1 附合导线斜距载入后 distType=slope、vtype=zenith 且起终点坐标正确填入',
    app.byId.get('distType').value === 'slope' &&
    app.byId.get('vtype').value === 'zenith' &&
    app.byId.get('x0').value === '30000.000' && app.byId.get('endX').value === '30760.000' &&
    app.byId.get('endY').value === '40620.000');

  const obs = readObsRows(app);
  const edgeObs = obs.slice(0, 5);
  t('4.2 附合 6 站 5 边：前 5 行含斜距与仰/俯天顶距，末站 N 仅连接角且边长与天顶距留空',
    obs.length === 6 &&
    edgeObs.every(r => r.dist && r.zenith) &&
    edgeObs.some(r => indepDms(r.zenith) < 90) && edgeObs.some(r => indepDms(r.zenith) > 90) &&
    obs[5].id === 'N' && obs[5].angle === '205 14 10.2' && obs[5].dist === '' && obs[5].zenith === '',
    obs);

  const horiz = edgeObs.map(r => Number(r.dist) * Math.sin(indepDms(r.zenith) * D2R));
  const sumD = horiz.reduce((a, b) => a + b, 0);
  let az = indepDms('240 00 00');
  for (let i = 0; i < 6; i++) {
    az = normDeg((i === 0 ? az : az + 180) + indepDms(obs[i].angle));
  }
  const wBetaIndep = wrapDeg180(az - indepDms('75 00 00')) * 3600;

  const head = parseTableHtml(app.byId.get('resHead').innerHTML)[0] || [];
  const bodyRows = parseTableHtml(app.byId.get('resBody').innerHTML);
  t('4.3 附合结果表头 13 列，含「竖直读数(天顶距)」与末列「斜距(m)」',
    head.length === 13 && head[5] === '竖直读数(天顶距)' && head[12] === '斜距(m)', head);
  t('4.4 附合前 5 边改平平距与独立 S=斜距×sin(Z) 逐行一致',
    bodyRows.length === 7 &&
    horiz.every((h, i) => Math.abs(Number(bodyRows[i][4]) - h) <= 1e-4),
    { ui: bodyRows.slice(0, 5).map(r => r[4]), exp: horiz.map(h => h.toFixed(4)) });
  t('4.5 附合总平距（989.7665 m）与角度闭合差 Wβ(-4.5″) 同独立手算一致',
    Math.abs(wBetaIndep - (-4.5)) < 0.05 &&
    app.byId.get('sumWb').textContent.includes('-4.5') &&
    app.byId.get('sumLen').textContent.includes('989.7665'),
    { wBetaIndep, sumWb: app.byId.get('sumWb').textContent, sumLen: app.byId.get('sumLen').textContent, sumD });
  t('4.6 附合终点站 N 平差后坐标精确闭合到已知终点 (30760.0000, 40620.0000)',
    bodyRows[5][10] === '30760.0000' && bodyRows[5][11] === '40620.0000',
    bodyRows[5]);
  t('4.7 附合末站 N 无出边：竖直读数格与末列斜距格为空/破折，不塌列（仍为 13 列）',
    bodyRows[5].length === 13 && (bodyRows[5][5] === '' || bodyRows[5][5] === '—') &&
    (bodyRows[5][12] === '' || bodyRows[5][12] === '—'),
    bodyRows[5]);
}

/* ==================== 5. 同一 #loadDemo 切换平距/斜距零回归 & 防抖/取消/异常兜底（8 项） ==================== */
{
  const app = createApp(new Map());
  /* 先载入斜距，再切回平距点同一 #loadDemo：三种模式各验一次 */
  setVal(app, 'distType', 'slope');
  app.byId.get('loadDemo').click();
  app.flushTimers();
  setVal(app, 'distType', 'horiz');
  app.byId.get('loadDemo').click();
  app.flushTimers();
  t('5.1 支导线从斜距切 horiz 点同一 #loadDemo：载入平距 9 边、移除 slope-mode、8 列表头',
    app.byId.get('distType').value === 'horiz' &&
    !app.document.body.classList.contains('slope-mode') &&
    readObsRows(app).length === 9 &&
    parseTableHtml(app.byId.get('resHead').innerHTML)[0].length === 8);

  setVal(app, 'travType', 'closed');
  setVal(app, 'distType', 'slope');
  app.byId.get('loadDemo').click();
  app.flushTimers();
  setVal(app, 'distType', 'horiz');
  app.byId.get('loadDemo').click();
  app.flushTimers();
  t('5.2 闭合导线从斜距切 horiz 点同一 #loadDemo：载入平距 10 点环且 Wβ≈+60.8″~61.0″ 不回归',
    app.byId.get('distType').value === 'horiz' &&
    readObsRows(app).length === 10 &&
    Math.abs(parseFloat(app.byId.get('sumWb').textContent.replace(/[^\d.+-]/g, '')) - 60.9) <= 0.25,
    app.byId.get('sumWb').textContent);

  setVal(app, 'travType', 'connecting');
  setVal(app, 'distType', 'slope');
  app.byId.get('loadDemo').click();
  app.flushTimers();
  setVal(app, 'distType', 'horiz');
  app.byId.get('loadDemo').click();
  app.flushTimers();
  const connRows = parseTableHtml(app.byId.get('resBody').innerHTML);
  t('5.3 附合导线从斜距切 horiz 点同一 #loadDemo：载入平距 10 站且终点闭合回 (502500.0000, 301400.0000)',
    app.byId.get('distType').value === 'horiz' &&
    readObsRows(app).length === 10 &&
    connRows[9][9] === '502500.0000' && connRows[9][10] === '301400.0000',
    connRows[9]);

  /* 挂起防抖 timer 后立刻切换 distType 并点 #loadDemo：旧 timer 应被清理，斜距算例不被污染 */
  const appTimer = createApp(new Map());
  setVal(appTimer, 'travType', 'open');
  setVal(appTimer, 'distType', 'horiz');
  appTimer.byId.get('loadDemo').click();
  appTimer.flushTimers();
  /* 模拟用户刚切换下拉（不 flushTimers），立即点击 #loadDemo */
  setVal(appTimer, 'distType', 'slope');
  appTimer.byId.get('loadDemo').click();
  appTimer.flushTimers();
  const tOpenRows = readObsRows(appTimer);
  setVal(appTimer, 'travType', 'closed');
  setVal(appTimer, 'distType', 'slope');
  appTimer.byId.get('loadDemo').click();
  appTimer.flushTimers();
  const tClosedRows = readObsRows(appTimer);
  setVal(appTimer, 'travType', 'connecting');
  setVal(appTimer, 'distType', 'slope');
  appTimer.byId.get('loadDemo').click();
  appTimer.flushTimers();
  const tConnRows = readObsRows(appTimer);
  t('5.4 挂起防抖 timer 时切斜距立即点 #loadDemo：3×2 套算例均准确载入且不被旧防抖污染',
    tOpenRows.length === 3 && tOpenRows[0].dist === '200.000' &&
    tClosedRows.length === 6 && tClosedRows[0].id === 'S1' &&
    tConnRows.length === 6 && tConnRows[0].id === 'M' && tConnRows[5].id === 'N',
    { open: tOpenRows.length, closed: tClosedRows.length, conn: tConnRows.length });

  /* 平距模式下已有数据时 confirm=false：不覆盖数据也不改距离类型 */
  const appCancelFlat = createApp(new Map(), { confirmResult: false });
  appCancelFlat.setObsRows([{ id: 'KEEPF', angle: '180 00 00', dist: '77.777', zenith: '' }]);
  appCancelFlat.byId.get('loadDemo').click();
  appCancelFlat.flushTimers();
  const keptFlat = readObsRows(appCancelFlat);
  t('5.5 平距模式已有数据时 confirm 返回 false：不覆盖原观测行且保持 distType=horiz',
    appCancelFlat.byId.get('distType').value === 'horiz' &&
    keptFlat[0].id === 'KEEPF' && keptFlat[0].dist === '77.777', keptFlat[0]);

  /* 斜距模式下已有数据时 confirm=false：不覆盖原数据、不改 vtype/azMode（无半状态） */
  const appCancelSlope = createApp(new Map(), { confirmResult: false });
  setVal(appCancelSlope, 'distType', 'slope');
  setVal(appCancelSlope, 'vtype', 'zenith');
  const azCancel = appCancelSlope.byId.get('azMode');
  azCancel.checked = true; azCancel.dispatchEvent({ type: 'change', target: azCancel });
  appCancelSlope.setObsRows([{ id: 'KEEPS', angle: '180 00 00', dist: '88.888', zenith: '89 00 00' }]);
  appCancelSlope.byId.get('loadDemo').click();
  appCancelSlope.flushTimers();
  const keptSlope = readObsRows(appCancelSlope);
  t('5.6 斜距模式已有数据时 confirm 返回 false：不覆盖原行且保持 distType=slope / vtype=zenith / azMode=true',
    appCancelSlope.byId.get('distType').value === 'slope' &&
    appCancelSlope.byId.get('vtype').value === 'zenith' &&
    azCancel.checked === true &&
    keptSlope[0].id === 'KEEPS' && keptSlope[0].dist === '88.888' && keptSlope[0].zenith === '89 00 00',
    { distType: appCancelSlope.byId.get('distType').value, vtype: appCancelSlope.byId.get('vtype').value, az: azCancel.checked, row: keptSlope[0] });

  /* 未知/异常 travType + distType=slope 点击 #loadDemo：不抛错、不静默失效，优雅回落支导线斜距 */
  const appUnknown = createApp(new Map());
  setVal(appUnknown, 'distType', 'slope');
  appUnknown.byId.get('travType').value = 'unknown_mode';
  let threw = false;
  try {
    appUnknown.byId.get('loadDemo').click();
    appUnknown.flushTimers();
  } catch (e) { threw = true; }
  const unkBody = parseTableHtml(appUnknown.byId.get('resBody').innerHTML);
  t('5.7 异常未知 travType + distType=slope 点击 #loadDemo 不抛错、安全回落支导线斜距算例',
    !threw && appUnknown.byId.get('distType').value === 'slope' && unkBody.length === 4);
  t('5.8 回落算例计算成果正常（第 1 点坐标 1100.0000, 2000.0000）',
    unkBody[1] && unkBody[1][7] === '1100.0000' && unkBody[1][8] === '2000.0000', unkBody[1]);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
