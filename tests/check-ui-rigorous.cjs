/* check-ui-rigorous.cjs — 导线计算器「严密平差接界面」独立零依赖 DOM 桩回归测试
   覆盖点（共 6 组、35 条断言；不依赖第三方包，不 monkey-patch，不调用 compute*Rigorous 自证）：
   1) 控件与显隐联动（#adjMethod 选项与默认值；#adjMethodFld 在 open 下隐藏、closed/connecting 下显示、切回 open 隐藏且不污染支导线列数）
   2) 严密模式界面渲染与跨模型独立真值对撞（用独立 3×3 高斯消元条件平差 Oracle 校验附合 Z 形算例与闭合 4 点环平距/斜距算例：#msg/#basis/#resHead vS 列序/#resBody 列数、坐标、平差边长、vS/#errBox/#rigSummary/#errBody σ0 与待定点精度评定行）
   3) 近似模式零回归（默认与切回 approx：#msg/#basis 旧文案、无 vS 列、坐标回近似解、环状导线 #errBox 隐藏）
   4) 先验定权输入与边界报错（#mb/#ms/#mppm 改值真实改变平差权重与结果；#mb<=0 或非数、#ms=#mppm=0、附合仅 2 站无待定点时中文报错且页面不崩，改回合法输入自动恢复）
   5) 导出与复制同源（点击 #exportXlsx、#exportCsv、#copyRes 解析下载 Blob 与剪贴板 TSV：严密平距/斜距 vS(mm) 列位置、数值与界面同源且满足 |平差边长-改平观测边长-vS/1000| 复算、末站不塌列、表尾「平差方法」与 σ0 说明行；近似导出零回归）
   6) 持久化与向后兼容（localStorage['traverse-calc-v1'].adjMethod 保存与刷新恢复；#saveProject 导出工程 input.adjMethod='rigorous' 与干净实例 #importFile 导入恢复；无 adjMethod 的旧存档与旧工程文件回落 approx 不报错） */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const htmlPath = path.join(__dirname, '..', '支导线计算器.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
if (scripts.length < 2) {
  console.error('未找到两段 <script>');
  process.exit(1);
}

let pass = 0, fail = 0;
function t(name, cond, detail) {
  if (cond) {
    pass++;
    console.log('PASS ' + name);
  } else {
    fail++;
    console.log('FAIL ' + name + (detail === undefined ? '' : '  << ' + JSON.stringify(detail)));
  }
}

/* ---- HTML 实体反转义与标签剥离 ---- */
function stripHtml(raw) {
  return String(raw == null ? '' : raw)
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&')
    .trim();
}

function parseTableHead(theadEl) {
  if (!theadEl) return [];
  return [...theadEl.innerHTML.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map(m => stripHtml(m[1]));
}

function parseTableRows(tbodyEl) {
  if (!tbodyEl) return [];
  const rows = [];
  for (const rm of tbodyEl.innerHTML.matchAll(/<tr\b([^>]*)>([\s\S]*?)<\/tr>/g)) {
    const cls = (/\bclass="([^"]*)"/.exec(rm[1]) || [])[1] || '';
    const cells = [...rm[2].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map(cm => stripHtml(cm[1]));
    rows.push({ className: cls, cells });
  }
  return rows;
}

/* ---- 静态提取 HTML 初始元素元信息 ---- */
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
    let options = [];
    let innerHTML = '';
    if (tag === 'SELECT') {
      const rest = src.slice(m.index + m[0].length);
      const endIdx = rest.indexOf('</select>');
      const inner = endIdx >= 0 ? rest.slice(0, endIdx) : '';
      innerHTML = inner;
      options = [...inner.matchAll(/<option\b[^>]*\bvalue="([^"]*)"/g)].map(x => x[1]);
      const selOpt = /<option\b[^>]*\bselected\b[^>]*\bvalue="([^"]*)"|<option\b[^>]*\bvalue="([^"]*)"[^>]*\bselected\b/.exec(inner);
      if (selOpt) val = selOpt[1] || selOpt[2];
      else if (options.length) val = options[0];
    } else if (tag === 'P' || tag === 'DIV' || tag === 'SPAN' || tag === 'BUTTON' || tag === 'SUMMARY') {
      const rest = src.slice(m.index + m[0].length);
      const closeTag = '</' + m[1] + '>';
      const endIdx = rest.toLowerCase().indexOf(closeTag.toLowerCase());
      if (endIdx >= 0 && endIdx < 400) {
        innerHTML = rest.slice(0, endIdx);
        textContent = stripHtml(innerHTML);
      }
    }
    map.set(id, { tag, value: val, hidden, textContent, options, innerHTML });
  }
  return map;
}
const INITIAL_META = parseInitialElements(html);

/* ---- 标准 CSV 行解析（处理双引号包裹与转义） ---- */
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

/* ---- 零依赖 ZIP STORE 解析器（读取导出 .xlsx 的 sheet1.xml） ---- */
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
function createApp(storageMap) {
  const store = storageMap || new Map();
  const byId = new Map();
  const downloads = [];
  const copiedTexts = [];
  const alerts = [];
  const pendingTimers = [];
  const createdInputs = [];

  class ClassList {
    constructor() { this.set = new Set(); }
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
      this._options = [];
      this.children = [];
      this.parentNode = null;
      this.attrs = {};
      this.listeners = {};
      this.files = null;
      this.classList = new ClassList();
    }
    get firstChild() { return this.children[0] || null; }
    get innerHTML() { return this._innerHTML; }
    set innerHTML(v) {
      this._innerHTML = String(v == null ? '' : v);
      this.children = [];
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
        if (sel === 'button[data-act="del"]' && cur.tagName === 'BUTTON' && cur.getAttribute('data-act') === 'del') return cur;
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
    if (meta.innerHTML) el._innerHTML = meta.innerHTML;
    if (meta.options && meta.options.length) el._options = meta.options.slice();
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
    execCommand(cmd) {
      if (cmd === 'copy') {
        const ta = body.children.find(c => c.tagName === 'TEXTAREA');
        if (ta) copiedTexts.push(ta.value);
      }
      return true;
    }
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
    let guard = 0;
    while (pendingTimers.some(x => !x.cleared) && guard++ < 20) {
      const list = pendingTimers.splice(0, pendingTimers.length);
      for (const item of list) if (!item.cleared) item.fn();
    }
  }

  function setSelect(id, val) {
    const el = byId.get(id);
    el.value = String(val);
    el.dispatchEvent({ type: 'change', target: el });
    flushTimers();
  }

  function setInput(id, val) {
    const el = byId.get(id);
    el.value = String(val);
    el.dispatchEvent({ type: 'input', target: el });
    el.dispatchEvent({ type: 'change', target: el });
    flushTimers();
  }

  function setObsRows(list) {
    const obs = byId.get('obsBody');
    const addBtn = byId.get('addRow');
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
  function lastCopied() { return copiedTexts[copiedTexts.length - 1] || ''; }

  return {
    byId, store, downloads, copiedTexts, alerts, ctx,
    flushTimers, setSelect, setInput, setObsRows, lastDownload, lastCopied
  };
}

/* ---- 独立 3×3 条件平差 Oracle（仅用 atan2/sin/cos 与 3×3 高斯消元，不调用 TraverseCore 任何函数） ---- */
const D2R = Math.PI / 180;
const RHO = (180 * 3600) / Math.PI;
function norm360(d) { let r = d % 360; if (r < 0) r += 360; return (r >= 360 || r === 0) ? 0 : r; }
function wrap180(d) { let r = ((d + 180) % 360 + 360) % 360 - 180; return r === -180 ? 180 : (r === 0 ? 0 : r); }

function solve3x3(A, b) {
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < 3; col++) {
    let piv = col;
    for (let r = col + 1; r < 3; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    [M[col], M[piv]] = [M[piv], M[col]];
    const d = M[col][col];
    for (let c = col; c < 4; c++) M[col][c] /= d;
    for (let r = 0; r < 3; r++) {
      if (r === col) continue;
      const f = M[r][col];
      for (let c = col; c < 4; c++) M[r][c] -= f * M[col][c];
    }
  }
  return [M[0][3], M[1][3], M[2][3]];
}

function oracleCondConnecting(x0, y0, alpha01, endX, endY, endAlpha, obsBetas, obsDists, mBeta, mSa, mSb) {
  const n = obsBetas.length, m = obsDists.length;
  const qAng = obsBetas.map(() => mBeta * mBeta);
  const qDist = obsDists.map(S => ((mSa + (mSb || 0) * S / 1000) / 1000) ** 2);
  const az = [], xs = [0], ys = [0];
  let curBack = norm360(alpha01);
  for (let i = 0; i < n; i++) {
    const fwd = norm360(curBack + obsBetas[i]);
    az.push(fwd);
    curBack = norm360(fwd + 180);
    if (i < m) {
      xs.push(xs[i] + obsDists[i] * Math.cos(fwd * D2R));
      ys.push(ys[i] + obsDists[i] * Math.sin(fwd * D2R));
    }
  }
  const w1 = wrap180(az[n - 1] - norm360(endAlpha)) * 3600;
  const w2 = xs[m] - (endX - x0);
  const w3 = ys[m] - (endY - y0);
  const A = [[], [], []], Qinv = [];
  for (let i = 0; i < n; i++) {
    A[0].push(1);
    A[1].push(-(ys[m] - ys[i]) / RHO);
    A[2].push((xs[m] - xs[i]) / RHO);
    Qinv.push(qAng[i]);
  }
  for (let j = 0; j < m; j++) {
    A[0].push(0);
    A[1].push(Math.cos(az[j] * D2R));
    A[2].push(Math.sin(az[j] * D2R));
    Qinv.push(qDist[j]);
  }
  const Naa = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let k = 0; k < Qinv.length; k++) sum += A[r][k] * Qinv[k] * A[c][k];
      Naa[r][c] = sum;
    }
  }
  const K = solve3x3(Naa, [-w1, -w2, -w3]);
  const vAng = [], vDistMm = [];
  let vtpv = 0;
  for (let i = 0; i < n; i++) {
    const v = Qinv[i] * (A[0][i] * K[0] + A[1][i] * K[1] + A[2][i] * K[2]);
    vAng.push(v); vtpv += v * v / Qinv[i];
  }
  for (let j = 0; j < m; j++) {
    const idx = n + j;
    const v = Qinv[idx] * (A[0][idx] * K[0] + A[1][idx] * K[1] + A[2][idx] * K[2]);
    vDistMm.push(v * 1000); vtpv += v * v / Qinv[idx];
  }
  const pts = [{ x: x0, y: y0 }];
  curBack = norm360(alpha01);
  for (let i = 0; i < n; i++) {
    const fwd = norm360(curBack + obsBetas[i] + vAng[i] / 3600);
    curBack = norm360(fwd + 180);
    if (i < m) {
      const sAdj = obsDists[i] + vDistMm[i] / 1000;
      pts.push({ x: pts[i].x + sAdj * Math.cos(fwd * D2R), y: pts[i].y + sAdj * Math.sin(fwd * D2R) });
    }
  }
  return { pts, vAng, vDistMm, sigma0: Math.sqrt(vtpv / 3) };
}

function oracleCondClosed(x0, y0, alpha01, obsBetas, obsDists, mBeta, mSa, mSb) {
  const n = obsBetas.length;
  const qAng = obsBetas.map(() => mBeta * mBeta);
  const qDist = obsDists.map(S => ((mSa + (mSb || 0) * S / 1000) / 1000) ** 2);
  const az = [norm360(alpha01)];
  for (let i = 1; i < n; i++) az.push(norm360(az[i - 1] + 180 + obsBetas[i]));
  const w1 = wrap180(norm360(az[n - 1] + 180 + obsBetas[0]) - norm360(alpha01)) * 3600;
  const xs = [0], ys = [0];
  for (let i = 0; i < n; i++) {
    xs.push(xs[i] + obsDists[i] * Math.cos(az[i] * D2R));
    ys.push(ys[i] + obsDists[i] * Math.sin(az[i] * D2R));
  }
  const w2 = xs[n], w3 = ys[n];
  const A = [[], [], []], Qinv = [];
  for (let i = 0; i < n; i++) {
    A[0].push(1);
    A[1].push(i === 0 ? 0 : -(ys[n] - ys[i]) / RHO);
    A[2].push(i === 0 ? 0 : (xs[n] - xs[i]) / RHO);
    Qinv.push(qAng[i]);
  }
  for (let j = 0; j < n; j++) {
    A[0].push(0);
    A[1].push(Math.cos(az[j] * D2R));
    A[2].push(Math.sin(az[j] * D2R));
    Qinv.push(qDist[j]);
  }
  const Naa = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let k = 0; k < Qinv.length; k++) sum += A[r][k] * Qinv[k] * A[c][k];
      Naa[r][c] = sum;
    }
  }
  const K = solve3x3(Naa, [-w1, -w2, -w3]);
  const vAng = [], vDistMm = [];
  let vtpv = 0;
  for (let i = 0; i < n; i++) {
    const v = Qinv[i] * (A[0][i] * K[0] + A[1][i] * K[1] + A[2][i] * K[2]);
    vAng.push(v); vtpv += v * v / Qinv[i];
  }
  for (let j = 0; j < n; j++) {
    const idx = n + j;
    const v = Qinv[idx] * (A[0][idx] * K[0] + A[1][idx] * K[1] + A[2][idx] * K[2]);
    vDistMm.push(v * 1000); vtpv += v * v / Qinv[idx];
  }
  const pts = [{ x: x0, y: y0 }];
  const azAdj = [norm360(alpha01)];
  for (let i = 1; i < n; i++) azAdj.push(norm360(azAdj[i - 1] + 180 + obsBetas[i] + vAng[i] / 3600));
  for (let i = 0; i < n - 1; i++) {
    const sAdj = obsDists[i] + vDistMm[i] / 1000;
    pts.push({ x: pts[i].x + sAdj * Math.cos(azAdj[i] * D2R), y: pts[i].y + sAdj * Math.sin(azAdj[i] * D2R) });
  }
  return { pts, vAng, vDistMm, sigma0: Math.sqrt(vtpv / 3) };
}

/* ---- 独立测试算例数据（全部由几何解析值构造，不调用被测平差函数） ----
   算例 A：Z 形折线附合导线（精角 mβ=2″、粗边 a=10mm、b=0ppm）
     已知 A(0,0), α01=180°；待定 P1(400,0), P2(400,300)；已知 C(700,300), endAlpha=0°
     左角注入 +1″, -1″, +0.5″, -0.5″（Wβ=0″）；第 1 边注入 +30mm（400.030m）
     - 近似平差真值：vβ 全 0，fx=+0.030m 按 4:3:3 分摊 → P1.x = 400.0180, P2.x = 400.0090（第 2 边南北向被硬拉 9mm）
     - 严密平差真值（3×3 条件方程解析解）：第 1/3 边各吸收 vS ≈ -14.55mm，第 2 边 vS ≈ 0.00mm，
       P1.x ≈ 400.0155, P2.x ≈ 400.0145，单位权中误差 σ0 ≈ 1.2184（r=3）
   算例 B：4 点矩形闭合导线环（A01=0° 正北，左角）
     真值 P0(1000,2000) → P1(1200,2000) → P2(1200,2150) → P3(1000,2150)
     第 1 边（P0→P1，正北向）注入 +40mm（200.040m），左角注入 +2″, -2″, +2″, -2″；定权 mβ=2″, a=10mm, b=0ppm
     - 严密平差几何不变量：起始边 α01=0° 固定无误差 → P1.y 严格等于 2000.0000，P1 误差椭圆短半轴 F=0.00mm；
       北向 +40mm 闭合差主要由南北向第 1、3 边对称吸收（各约 -19.7mm），东西向第 2、4 边 vS ≈ 0mm */
const Z_CONN_ROWS = [
  { id: 'A',  angle: '180 00 01',   dist: '400.030', zenith: '' },
  { id: 'P1', angle: '269 59 59',   dist: '300.000', zenith: '' },
  { id: 'P2', angle: '90 00 00.5',  dist: '300.000', zenith: '' },
  { id: 'C',  angle: '179 59 59.5', dist: '',        zenith: '' }
];

const RECT_CLOSED_HORIZ_ROWS = [
  { id: 'P0', angle: '270 00 02', dist: '200.040', zenith: '' },
  { id: 'P1', angle: '269 59 58', dist: '150.000', zenith: '' },
  { id: 'P2', angle: '270 00 02', dist: '200.000', zenith: '' },
  { id: 'P3', angle: '269 59 58', dist: '150.000', zenith: '' }
];

/* 斜距等价算例：竖直角 60°（cos 60° = 0.5），斜距 = 2 × 平距 */
const RECT_CLOSED_SLOPE_ROWS = [
  { id: 'P0', angle: '270 00 02', dist: '400.080', zenith: '60 00 00' },
  { id: 'P1', angle: '269 59 58', dist: '300.000', zenith: '60 00 00' },
  { id: 'P2', angle: '270 00 02', dist: '400.000', zenith: '60 00 00' },
  { id: 'P3', angle: '269 59 58', dist: '300.000', zenith: '60 00 00' }
];

/* ================================================================
   1. 控件存在性、默认状态与导线类型显隐联动
   ================================================================ */
{
  const app = createApp();
  const sel = app.byId.get('adjMethod');
  const fld = app.byId.get('adjMethodFld');

  t('1.1 #adjMethod 下拉存在，选项为 [approx, rigorous] 且默认选中 approx',
    Boolean(sel && sel.tagName === 'SELECT' &&
      Array.isArray(sel._options) && sel._options.length === 2 &&
      sel._options[0] === 'approx' && sel._options[1] === 'rigorous' &&
      sel.value === 'approx'),
    sel ? { tag: sel.tagName, options: sel._options, value: sel.value } : null);

  t('1.2 默认支导线(travType=open)时 #adjMethodFld.hidden === true',
    Boolean(fld && app.byId.get('travType').value === 'open' && fld.hidden === true),
    fld ? fld.hidden : null);

  app.setSelect('travType', 'closed');
  t('1.3 切到闭合导线(closed)时 #adjMethodFld.hidden === false',
    fld.hidden === false, fld.hidden);

  app.setSelect('travType', 'connecting');
  t('1.4 切到附合导线(connecting)时 #adjMethodFld.hidden === false',
    fld.hidden === false, fld.hidden);

  /* 即使选了 rigorous，切回支导线也必须隐藏平差方法控件且不污染支导线结果表 */
  app.setSelect('adjMethod', 'rigorous');
  app.setSelect('travType', 'open');
  app.setObsRows([{ id: '1', angle: '90 00 00', dist: '100', zenith: '' }]);
  const openThs = parseTableHead(app.byId.get('resHead'));
  t('1.5 选 rigorous 后切回支导线(open)：#adjMethodFld 隐藏且支导线表头仍为 8 列无 vS',
    fld.hidden === true && openThs.length === 8 && !openThs.some(h => /vS/i.test(h)),
    { hidden: fld.hidden, openThs });
}

/* ================================================================
   2. 严密模式渲染（附合 Z 形算例 + 闭合 4 点环平距/斜距）与独立真值断言
   ================================================================ */
{
  const app = createApp();
  app.setSelect('travType', 'connecting');
  app.setSelect('adjMethod', 'rigorous');
  app.setInput('x0', '0');
  app.setInput('y0', '0');
  app.setInput('a0', '180 00 00');
  app.byId.get('endX').value = '700';
  app.byId.get('endY').value = '300';
  app.byId.get('endA0').value = '0 00 00';
  app.setInput('mb', '2');
  app.setInput('ms', '10');
  app.setInput('mppm', '0');
  app.setObsRows(Z_CONN_ROWS);

  const msgText = app.byId.get('msg').textContent;
  const basisText = app.byId.get('basis').textContent;
  const ths = parseTableHead(app.byId.get('resHead'));
  const bodyRows = parseTableRows(app.byId.get('resBody'));
  const dataRows = bodyRows.filter(r => !r.className.includes('startrow'));

  t('2.1 附合严密：#msg 含「严密平差完成」且 #basis 含「本表为严密平差结果」',
    msgText.includes('严密平差完成') && basisText.includes('本表为严密平差结果'),
    { msgText, basisText });

  const distColIdx = ths.findIndex(h => h.includes('边长'));
  const vsColIdx = ths.findIndex(h => h.includes('vS') && h.includes('mm'));
  t('2.2 附合严密(平距)：#resHead 共 12 列，「边长（m）」后紧跟 vS（mm）列',
    ths.length === 12 && distColIdx === 4 && vsColIdx === 5,
    ths);

  t('2.3 附合严密(平距)：4 个完整数据行每行 12 格（比近似多 1 格），末站无边长处 vS 显示「—」',
    dataRows.length === 4 && dataRows.every(r => r.cells.length === 12) &&
    dataRows[3].cells[vsColIdx] === '—',
    dataRows.map(r => r.cells));

  /* 跨模型独立真值防伪校验：与独立 3×3 条件平差 Oracle 逐项对撞，拒绝「只改文案没换算法」的假通过 */
  const zOracle = oracleCondConnecting(
    0, 0, 180, 700, 300, 0,
    [180 + 1 / 3600, 270 - 1 / 3600, 90 + 0.5 / 3600, 180 - 0.5 / 3600],
    [400.030, 300.000, 300.000],
    2, 10, 0
  );
  const p1X = Number(dataRows[1].cells[10]), p1Y = Number(dataRows[1].cells[11]);
  const p2X = Number(dataRows[2].cells[10]), p2Y = Number(dataRows[2].cells[11]);
  const vs0 = Number(dataRows[0].cells[vsColIdx]);
  const vs1 = Number(dataRows[1].cells[vsColIdx]);
  const vs2 = Number(dataRows[2].cells[vsColIdx]);
  const dAdj0 = Number(dataRows[0].cells[distColIdx]);
  const dAdj1 = Number(dataRows[1].cells[distColIdx]);
  const dAdj2 = Number(dataRows[2].cells[distColIdx]);
  t('2.4 附合严密跨模型真值对撞：界面坐标(P2.x≠近似400.0090)、vS 与平差边长均与独立 3×3 条件平差吻合',
    Math.abs(p1X - zOracle.pts[1].x) < 0.00015 &&
    Math.abs(p1Y - zOracle.pts[1].y) < 0.00015 &&
    Math.abs(p2X - zOracle.pts[2].x) < 0.00015 &&
    Math.abs(p2Y - zOracle.pts[2].y) < 0.00015 &&
    Math.abs(p2X - 400.0090) > 0.004 &&
    Math.abs(vs0 - zOracle.vDistMm[0]) < 0.02 &&
    Math.abs(vs1 - zOracle.vDistMm[1]) < 0.02 &&
    Math.abs(vs2 - zOracle.vDistMm[2]) < 0.02 &&
    Math.abs(dAdj0 - (400.030 + vs0 / 1000)) < 0.00015 &&
    Math.abs(dAdj1 - (300.000 + vs1 / 1000)) < 0.00015 &&
    Math.abs(dAdj2 - (300.000 + vs2 / 1000)) < 0.00015,
    { uiPts: [[p1X, p1Y], [p2X, p2Y]], oraclePts: zOracle.pts.slice(1, 3), vs: [vs0, vs1, vs2], oracleVs: zOracle.vDistMm });

  const errBox = app.byId.get('errBox');
  const rigSum = app.byId.get('rigSummary');
  const errRows = parseTableRows(app.byId.get('errBody'));
  const combinedSigmaText = [
    msgText,
    rigSum ? stripHtml(rigSum.innerHTML) : '',
    app.byId.get('errSummary') ? app.byId.get('errSummary').textContent : ''
  ].join(' | ');
  const sigmaMatch = /σ0[^0-9]*([0-9]+\.[0-9]+)/.exec(combinedSigmaText);
  const sigmaVal = sigmaMatch ? Number(sigmaMatch[1]) : NaN;

  t('2.5 附合严密精度区：#errBox 显示，#errBody 恰有 2 个待定点(P1/P2)评定行，且可见 σ0 ≈ 1.218',
    errBox.hidden === false &&
    errRows.length === 2 &&
    errRows[0].cells[0] === 'P1' && errRows[1].cells[0] === 'P2' &&
    errRows.every(r => r.cells.length >= 4 && Number(r.cells[3]) > 0) &&
    Number.isFinite(sigmaVal) && Math.abs(sigmaVal - 1.2184) < 0.005,
    { errHidden: errBox.hidden, errRows, combinedSigmaText });

  /* 2b. 闭合导线 4 点环（平距 + 斜距） */
  const appC = createApp();
  appC.setSelect('travType', 'closed');
  appC.setSelect('adjMethod', 'rigorous');
  appC.setInput('x0', '1000');
  appC.setInput('y0', '2000');
  appC.setInput('a0', '0 00 00');
  appC.setInput('mb', '2');
  appC.setInput('ms', '10');
  appC.setInput('mppm', '0');
  appC.setObsRows(RECT_CLOSED_HORIZ_ROWS);

  const cOracle = oracleCondClosed(
    1000, 2000, 0,
    [270 + 2 / 3600, 270 - 2 / 3600, 270 + 2 / 3600, 270 - 2 / 3600],
    [200.040, 150.000, 200.000, 150.000],
    2, 10, 0
  );
  const cRows = parseTableRows(appC.byId.get('resBody')).filter(r => !r.className.includes('startrow'));
  const cErrRows = parseTableRows(appC.byId.get('errBody'));
  const closedMatchOracle = cRows.every((r, idx) =>
    Math.abs(Number(r.cells[5]) - cOracle.vDistMm[idx]) < 0.02 &&
    Math.abs(Number(r.cells[10]) - cOracle.pts[idx].x) < 0.00015 &&
    Math.abs(Number(r.cells[11]) - cOracle.pts[idx].y) < 0.00015
  );
  t('2.6 闭合严密(平距)：#msg/#basis 正确，α01=0° 守恒(P1.y=2000.0000)，坐标与 vS 与独立 3×3 条件平差吻合，#errBody 含 3 待定点且 P1 短半轴 F=0.00',
    appC.byId.get('msg').textContent.includes('严密平差完成') &&
    appC.byId.get('basis').textContent.includes('本表为严密平差结果') &&
    cRows.length === 4 && cRows.every(r => r.cells.length === 12) &&
    cRows[1].cells[11] === '2000.0000' &&
    closedMatchOracle &&
    appC.byId.get('errBox').hidden === false &&
    cErrRows.length === 3 &&
    cErrRows[0].cells[0] === 'P1' && Number(cErrRows[0].cells[6]) === 0,
    { cRows: cRows.map(r => r.cells), oraclePts: cOracle.pts, oracleVs: cOracle.vDistMm, errRow0: cErrRows[0] && cErrRows[0].cells });

  /* 切斜距模式（竖直角 60°，斜距 = 2 × 平距） */
  appC.setSelect('distType', 'slope');
  appC.setSelect('vtype', 'vangle');
  appC.setObsRows(RECT_CLOSED_SLOPE_ROWS);
  const cSlopeThs = parseTableHead(appC.byId.get('resHead'));
  const cSlopeRows = parseTableRows(appC.byId.get('resBody')).filter(r => !r.className.includes('startrow'));
  t('2.7 闭合严密(斜距)：#resHead 共 14 列，顺序为「边长（m）→ vS（mm）→ 竖直读数(竖直角) … → 斜距(m)」，数据行每行 14 格',
    cSlopeThs.length === 14 &&
    cSlopeThs[4] === '边长（m）' &&
    cSlopeThs[5].includes('vS') && cSlopeThs[5].includes('mm') &&
    cSlopeThs[6] === '竖直读数(竖直角)' &&
    cSlopeThs[13] === '斜距(m)' &&
    cSlopeRows.length === 4 && cSlopeRows.every(r => r.cells.length === 14) &&
    cSlopeRows[0].cells[5] === cRows[0].cells[5] &&
    cSlopeRows[0].cells[13] === '400.0800',
    { cSlopeThs, row0: cSlopeRows[0] && cSlopeRows[0].cells });
}

/* ================================================================
   3. 近似模式（默认或切回 approx）零回归
   ================================================================ */
{
  const app = createApp();
  app.setSelect('travType', 'connecting');
  app.setInput('x0', '0');
  app.setInput('y0', '0');
  app.setInput('a0', '180 00 00');
  app.byId.get('endX').value = '700';
  app.byId.get('endY').value = '300';
  app.byId.get('endA0').value = '0 00 00';
  app.setObsRows(Z_CONN_ROWS);

  const thsDefault = parseTableHead(app.byId.get('resHead'));
  const rowsDefault = parseTableRows(app.byId.get('resBody')).filter(r => !r.className.includes('startrow'));
  t('3.1 默认近似模式(平距)：#basis 含「本表为近似平差结果」，#resHead 11 列无 vS，每行 11 格，#errBox 隐藏',
    app.byId.get('adjMethod').value === 'approx' &&
    app.byId.get('basis').textContent.includes('本表为近似平差结果') &&
    !app.byId.get('msg').textContent.includes('严密平差') &&
    thsDefault.length === 11 && !thsDefault.some(h => /vS/i.test(h)) &&
    rowsDefault.length === 4 && rowsDefault.every(r => r.cells.length === 11) &&
    rowsDefault[2].cells[9] === '400.0090' &&
    app.byId.get('errBox').hidden === true,
    { basis: app.byId.get('basis').textContent, thsDefault, p2x: rowsDefault[2] && rowsDefault[2].cells[9], errHidden: app.byId.get('errBox').hidden });

  /* 先切 rigorous 再切回 approx + 斜距，验证完全回退不残留严密状态 */
  app.setSelect('adjMethod', 'rigorous');
  app.setSelect('adjMethod', 'approx');
  t('3.2 从 rigorous 切回 approx：坐标回到近似解(400.0090)、vS 列消失、#errBox 重新隐藏',
    !parseTableHead(app.byId.get('resHead')).some(h => /vS/i.test(h)) &&
    parseTableRows(app.byId.get('resBody')).filter(r => !r.className.includes('startrow'))[2].cells[9] === '400.0090' &&
    app.byId.get('basis').textContent.includes('本表为近似平差结果') &&
    app.byId.get('errBox').hidden === true);

  app.setSelect('travType', 'closed');
  app.setSelect('distType', 'slope');
  app.setInput('x0', '1000');
  app.setInput('y0', '2000');
  app.setInput('a0', '0 00 00');
  app.setObsRows(RECT_CLOSED_SLOPE_ROWS);
  const approxSlopeThs = parseTableHead(app.byId.get('resHead'));
  const approxSlopeRows = parseTableRows(app.byId.get('resBody')).filter(r => !r.className.includes('startrow'));
  t('3.3 近似模式(斜距)：#resHead 为 13 列无 vS，数据行每行 13 格，#errBox 仍隐藏',
    approxSlopeThs.length === 13 && !approxSlopeThs.some(h => /vS/i.test(h)) &&
    approxSlopeRows.length === 4 && approxSlopeRows.every(r => r.cells.length === 13) &&
    app.byId.get('errBox').hidden === true,
    approxSlopeThs);
}

/* ================================================================
   4. 先验定权输入（#mb / #ms / #mppm）真实参与定权与非法输入防护
   ================================================================ */
{
  const app = createApp();
  app.setSelect('travType', 'connecting');
  app.setSelect('adjMethod', 'rigorous');
  app.setInput('x0', '0');
  app.setInput('y0', '0');
  app.setInput('a0', '180 00 00');
  app.byId.get('endX').value = '700';
  app.byId.get('endY').value = '300';
  app.byId.get('endA0').value = '0 00 00';
  app.setInput('mb', '2');
  app.setInput('ms', '10');
  app.setInput('mppm', '0');
  app.setObsRows(Z_CONN_ROWS);

  const rowsFineAng = parseTableRows(app.byId.get('resBody')).filter(r => !r.className.includes('startrow'));
  const vsFineAng = Number(rowsFineAng[0].cells[5]); /* ≈ -14.55 mm */

  /* 反转权比：改成粗角(mb=30″) + 精边(ms=0.5mm)，边长几乎不再改正，主要由角度吸收 */
  app.setInput('mb', '30');
  app.setInput('ms', '0.5');
  const rowsFineDist = parseTableRows(app.byId.get('resBody')).filter(r => !r.className.includes('startrow'));
  const vsFineDist = Number(rowsFineDist[0].cells[5]);
  t('4.1 #mb / #ms 真实参与定权：精角粗边(|vS1|≈14.55mm)切为粗角精边(mb=30,ms=0.5)后 |vS1| 骤降(< 1mm)',
    Math.abs(vsFineAng) > 14 && Math.abs(vsFineDist) < 1.0,
    { vsFineAng, vsFineDist });

  /* 修改 #mppm 验证比例误差参与定权（第 1 边 400m 比第 3 边 300m 更长，b>0 时长边权重更小、分担更多改正数） */
  app.setInput('mb', '2');
  app.setInput('ms', '0');
  app.setInput('mppm', '25'); /* 400m: mS=10mm; 300m: mS=7.5mm → 方差比 16:9，第 1 边吸收明显多于第 3 边 */
  const rowsPpm = parseTableRows(app.byId.get('resBody')).filter(r => !r.className.includes('startrow'));
  const vsEdge1Ppm = Math.abs(Number(rowsPpm[0].cells[5]));
  const vsEdge3Ppm = Math.abs(Number(rowsPpm[2].cells[5]));
  t('4.2 #mppm 真实参与按边长定权：a=0, b=25ppm 时 400m 长边 |vS1| 显著大于 300m 短边 |vS3|',
    vsEdge1Ppm > vsEdge3Ppm + 3.5 && stripHtml(app.byId.get('rigSummary').innerHTML).includes('25.00 ppm'),
    { vsEdge1Ppm, vsEdge3Ppm });

  /* 非法 #mb = 0 / 负数 / 非数字：页面不崩，报中文错误含「mBeta 必须为正数」 */
  app.setInput('ms', '10');
  for (const badMb of ['0', '-2.5', 'abc']) {
    let crashed = false;
    try { app.setInput('mb', badMb); } catch (e) { crashed = true; }
    const errText = app.byId.get('msg').textContent + ' | ' + stripHtml(app.byId.get('resBody').innerHTML);
    t('4.3 非法 #mb=' + JSON.stringify(badMb) + '：页面不崩且提示含「mBeta 必须为正数」，#errBox 隐藏',
      !crashed && errText.includes('mBeta 必须为正数') && app.byId.get('errBox').hidden === true,
      { crashed, errText, errHidden: app.byId.get('errBox').hidden });
  }

  /* 测距固定误差与比例误差同为 0 时的保护，以及改回合法值自动恢复 */
  app.setInput('mb', '2');
  app.setInput('ms', '0');
  app.setInput('mppm', '0');
  const zeroDistText = app.byId.get('msg').textContent + ' | ' + stripHtml(app.byId.get('resBody').innerHTML);
  app.setInput('ms', '10');
  t('4.4 #ms=0 且 #mppm=0 报中文错误不崩；改回合法值后自动恢复「严密平差完成」',
    zeroDistText.includes('不能同时为 0') && app.byId.get('msg').textContent.includes('严密平差完成'),
    { zeroDistText, recoveredMsg: app.byId.get('msg').textContent });

  /* 附合导线仅 2 个有效测站（无待定点）切严密模式时的中文报错保护 */
  const appN2 = createApp();
  appN2.setSelect('travType', 'connecting');
  appN2.setSelect('adjMethod', 'rigorous');
  appN2.setInput('x0', '0');
  appN2.setInput('y0', '0');
  appN2.setInput('a0', '180 00 00');
  appN2.byId.get('endX').value = '100';
  appN2.byId.get('endY').value = '0';
  appN2.byId.get('endA0').value = '0 00 00';
  appN2.setObsRows([
    { id: 'A', angle: '180 00 00', dist: '100', zenith: '' },
    { id: 'C', angle: '180 00 00', dist: '',    zenith: '' }
  ]);
  const n2Text = appN2.byId.get('msg').textContent + ' | ' + stripHtml(appN2.byId.get('resBody').innerHTML);
  t('4.5 附合仅 2 站（无待定点）选严密平差：提示「无待定点，无需平差」，#errBox 隐藏且不崩',
    n2Text.includes('无待定点，无需平差') && appN2.byId.get('errBox').hidden === true,
    { n2Text, errHidden: appN2.byId.get('errBox').hidden });
}

/* ================================================================
   5. 导出同源（走 #exportXlsx 与 #exportCsv 按钮点击 + 下载 Blob 解析）
   ================================================================ */
{
  /* 5a. 闭合严密 + 斜距（同时检验边长 / vS(mm) / 竖直读数 / 斜距 四列顺序与可复算关系） */
  const app = createApp();
  app.setSelect('travType', 'closed');
  app.setSelect('adjMethod', 'rigorous');
  app.setSelect('distType', 'slope');
  app.setSelect('vtype', 'vangle');
  app.setInput('x0', '1000');
  app.setInput('y0', '2000');
  app.setInput('a0', '0 00 00');
  app.setInput('mb', '2');
  app.setInput('ms', '10');
  app.setInput('mppm', '0');
  app.setObsRows(RECT_CLOSED_SLOPE_ROWS);

  const uiDataRows = parseTableRows(app.byId.get('resBody')).filter(r => !r.className.includes('startrow'));
  const uiVsList = uiDataRows.map(r => Number(r.cells[5]));

  app.byId.get('exportXlsx').click();
  const xlsxRows = parseXlsxStoreRows(app.lastDownload().blob.bytes());
  const xHdr = xlsxRows[4];
  const idxDist = xHdr.indexOf('边长(m)');
  const idxVs = xHdr.indexOf('vS(mm)');
  const idxVert = xHdr.indexOf('竖直读数(竖直角)');
  const idxSlope = xHdr.indexOf('斜距(m)');

  t('5.1 导出 Excel(闭合严密斜距)：表头含 vS(mm)，且严格位于 边长(m) 之后、竖直读数(竖直角) 之前（共 15 列）',
    xHdr.length === 15 && idxDist === 5 && idxVs === 6 && idxVert === 7 && idxSlope === 14,
    xHdr);

  /* 验证每行导出 vS 与界面 vS 同源，且 |平差边长 - 斜距*cos(60°) - vS/1000| < 1e-4 m */
  let xlsxRecompOk = true;
  for (let i = 0; i < 4; i++) {
    const xr = xlsxRows[5 + i];
    const dHat = Number(xr[idxDist]);
    const vsMm = Number(xr[idxVs]);
    const sRaw = Number(xr[idxSlope]);
    const dObs = sRaw * Math.cos(60 * Math.PI / 180);
    if (Math.abs(vsMm - uiVsList[i]) > 1e-6 || Math.abs((dHat - dObs) - vsMm / 1000) > 1e-4) {
      xlsxRecompOk = false;
    }
  }
  t('5.2 导出 Excel(闭合严密斜距)：数据行 vS(mm) 与界面完全同源，且满足 平差边长 − 斜距×cos(V) = vS/1000',
    xlsxRecompOk,
    { uiVsList, xlsxData: xlsxRows.slice(5, 9) });

  const methodTail = xlsxRows.find(r => r[0] === '平差方法') || [];
  const sigmaTail = xlsxRows.find(r => String(r[0] || '').includes('σ0')) || [];
  t('5.3 导出 Excel 表尾：含「平差方法 → 严密平差」说明行，且含单位权中误差 σ0 及数值行',
    String(methodTail[1] || '').includes('严密平差') &&
    String(sigmaTail[0] || '').includes('σ0') &&
    /[0-9]+\.[0-9]+/.test(String(sigmaTail[1] || '')),
    { methodTail, sigmaTail });

  app.byId.get('exportCsv').click();
  const csvLines = app.lastDownload().blob.text().replace(/^\ufeff/, '').split('\r\n');
  const cHdr = parseCsvLine(csvLines[0]);
  const cRow0 = parseCsvLine(csvLines[1]);
  t('5.4 导出 CSV(闭合严密斜距)：表头 15 列含 vS(mm)（位于 边长(m) 与 竖直读数 之间），数据行 vS 与界面一致',
    cHdr.length === 15 && cHdr[5] === '边长(m)' && cHdr[6] === 'vS(mm)' &&
    cHdr[7] === '竖直读数(竖直角)' && cHdr[14] === '斜距(m)' &&
    Math.abs(Number(cRow0[6]) - uiVsList[0]) < 1e-6,
    { cHdr, cRow0 });

  /* 5b. 附合严密(平距)导出：检验平距 13 列及末站空边长不塌列 */
  const appConn = createApp();
  appConn.setSelect('travType', 'connecting');
  appConn.setSelect('adjMethod', 'rigorous');
  appConn.setInput('x0', '0');
  appConn.setInput('y0', '0');
  appConn.setInput('a0', '180 00 00');
  appConn.byId.get('endX').value = '700';
  appConn.byId.get('endY').value = '300';
  appConn.byId.get('endA0').value = '0 00 00';
  appConn.setInput('mb', '2');
  appConn.setInput('ms', '10');
  appConn.setInput('mppm', '0');
  appConn.setObsRows(Z_CONN_ROWS);

  appConn.byId.get('exportXlsx').click();
  const connXlsx = parseXlsxStoreRows(appConn.lastDownload().blob.bytes());
  const connSigmaRow = connXlsx.find(r => String(r[0] || '').includes('σ0')) || [];
  appConn.byId.get('exportCsv').click();
  const connCsv = appConn.lastDownload().blob.text().replace(/^\ufeff/, '').split('\r\n');
  const connCsvHdr = parseCsvLine(connCsv[0]);
  const connCsvLast = parseCsvLine(connCsv[4]); /* 第 4 个测站 C（末站无边长） */
  t('5.5 导出 Excel/CSV(附合严密平距)：13 列含 vS(mm)，末站 vS 为空串且 13 列不塌列，表尾 σ0≈1.218',
    connXlsx[4].length === 13 && connXlsx[4][5] === '边长(m)' && connXlsx[4][6] === 'vS(mm)' &&
    connXlsx[8].length === 13 && connXlsx[8][6] === '' &&
    String(connSigmaRow[1] || '').includes('1.218') &&
    connCsvHdr.length === 13 && connCsvHdr[6] === 'vS(mm)' &&
    connCsvLast.length === 13 && connCsvLast[6] === '',
    { xlsxHdr: connXlsx[4], xlsxLast: connXlsx[8], connSigmaRow, connCsvLast });

  /* 5c. 复制结果(#copyRes → resultTSV) 与近似模式导出零回归 */
  appConn.setSelect('adjMethod', 'rigorous');
  appConn.byId.get('copyRes').click();
  const rigTsvLines = appConn.lastCopied().split('\r\n');
  const rigTsvHdr = rigTsvLines[0].split('\t');

  appConn.setSelect('adjMethod', 'approx');
  appConn.byId.get('copyRes').click();
  const approxTsvHdr = appConn.lastCopied().split('\r\n')[0].split('\t');

  appConn.byId.get('exportXlsx').click();
  const approxXlsx = parseXlsxStoreRows(appConn.lastDownload().blob.bytes());
  const approxMethodTail = approxXlsx.find(r => r[0] === '平差方法') || [];
  const approxSigmaTail = approxXlsx.find(r => String(r[0] || '').includes('σ0'));
  appConn.byId.get('exportCsv').click();
  const approxCsvHdr = parseCsvLine(appConn.lastDownload().blob.text().replace(/^\ufeff/, '').split('\r\n')[0]);

  t('5.6 复制结果(#copyRes / resultTSV)：严密表头 13 列含 vS(mm)（位于边长后），切回近似为 12 列不含 vS',
    rigTsvHdr.length === 13 && rigTsvHdr[5] === '边长(m)' && rigTsvHdr[6] === 'vS(mm)' &&
    approxTsvHdr.length === 12 && !approxTsvHdr.some(h => /vS/i.test(h)),
    { rigTsvHdr, approxTsvHdr });

  t('5.7 近似模式导出零回归：Excel 与 CSV 均为 12 列且不含 vS，表尾平差方法为近似平差且无 σ0 行',
    approxXlsx[4].length === 12 && !approxXlsx[4].some(h => /vS/i.test(h)) &&
    approxCsvHdr.length === 12 && !approxCsvHdr.some(h => /vS/i.test(h)) &&
    String(approxMethodTail[1] || '').includes('近似平差') && !approxSigmaTail,
    { xlsxHdr: approxXlsx[4], approxCsvHdr, approxMethodTail });
}

/* ================================================================
   6. 持久化（localStorage 刷新、工程文件保存/导入）与旧版兼容
   ================================================================ */
{
  const sharedStore = new Map();
  let app = createApp(sharedStore);
  app.setSelect('travType', 'closed');
  app.setSelect('adjMethod', 'rigorous');
  app.setInput('x0', '1000');
  app.setInput('y0', '2000');
  app.setInput('a0', '0 00 00');
  app.setInput('mb', '2');
  app.setInput('ms', '10');
  app.setInput('mppm', '0');
  app.setObsRows(RECT_CLOSED_HORIZ_ROWS);

  const savedRaw = JSON.parse(sharedStore.get('traverse-calc-v1'));
  t('6.1 localStorage["traverse-calc-v1"] 正确写入 adjMethod: "rigorous"',
    savedRaw && savedRaw.adjMethod === 'rigorous',
    savedRaw && savedRaw.adjMethod);

  /* 模拟页面刷新：用同一 Map store 重建 app */
  app = createApp(sharedStore);
  t('6.2 刷新重建 app 后：#adjMethod 仍为 rigorous、#adjMethodFld 显示且自动按严密平差渲染结果与 vS 列',
    app.byId.get('adjMethod').value === 'rigorous' &&
    app.byId.get('adjMethodFld').hidden === false &&
    app.byId.get('msg').textContent.includes('严密平差完成') &&
    app.byId.get('basis').textContent.includes('本表为严密平差结果') &&
    parseTableHead(app.byId.get('resHead')).some(h => h.includes('vS')),
    {
      adjMethod: app.byId.get('adjMethod').value,
      msg: app.byId.get('msg').textContent,
      basis: app.byId.get('basis').textContent
    });

  /* 点击 #saveProject 导出工程 JSON */
  app.byId.get('saveProject').click();
  const projJsonText = app.lastDownload().blob.text();
  const projObj = JSON.parse(projJsonText);
  t('6.3 保存工程(#saveProject)：下载 JSON 的 input.adjMethod === "rigorous"',
    projObj && projObj.input && projObj.input.adjMethod === 'rigorous',
    projObj && projObj.input && projObj.input.adjMethod);

  /* 导入到一个全新干净 app（初始为 open + approx） */
  const freshApp = createApp(new Map());
  const imp = freshApp.byId.get('importFile');
  imp.files = [{ name: 'rigorous-proj.json', type: 'application/json', _content: projJsonText }];
  imp.dispatchEvent({ type: 'change', target: imp });
  freshApp.flushTimers();

  const freshRows = parseTableRows(freshApp.byId.get('resBody')).filter(r => !r.className.includes('startrow'));
  t('6.4 干净实例导入严密工程文件：#adjMethod 恢复为 rigorous，#basis 含严密声明，结果表含 vS 列且重算一致',
    freshApp.byId.get('travType').value === 'closed' &&
    freshApp.byId.get('adjMethod').value === 'rigorous' &&
    freshApp.byId.get('adjMethodFld').hidden === false &&
    freshApp.byId.get('basis').textContent.includes('本表为严密平差结果') &&
    parseTableHead(freshApp.byId.get('resHead')).some(h => h.includes('vS')) &&
    freshRows.length === 4 && freshRows[1].cells[11] === '2000.0000' &&
    freshApp.byId.get('errBox').hidden === false,
    {
      adjMethod: freshApp.byId.get('adjMethod').value,
      msg: freshApp.byId.get('msg').textContent,
      basis: freshApp.byId.get('basis').textContent
    });

  /* 旧版 localStorage 存档（无 adjMethod 字段）向后兼容 */
  const legacyStore = new Map();
  legacyStore.set('traverse-calc-v1', JSON.stringify({
    x0: '1000', y0: '2000', a0: '0 00 00',
    travType: 'closed', angMode: 'dms', angleType: 'left', distType: 'horiz',
    mb: '2', ms: '10', m0: '0',
    rows: RECT_CLOSED_HORIZ_ROWS
  }));
  const legacyApp = createApp(legacyStore);
  t('6.5 旧 localStorage 存档无 adjMethod 字段：默认回落 approx，不报错且不出现 vS 列',
    legacyApp.byId.get('adjMethod').value === 'approx' &&
    legacyApp.byId.get('msg').textContent.includes('平差完成') &&
    !legacyApp.byId.get('msg').textContent.includes('严密平差') &&
    legacyApp.byId.get('basis').textContent.includes('本表为近似平差结果') &&
    !parseTableHead(legacyApp.byId.get('resHead')).some(h => /vS/i.test(h)),
    {
      adjMethod: legacyApp.byId.get('adjMethod').value,
      msg: legacyApp.byId.get('msg').textContent
    });

  /* 旧版工程文件（无 adjMethod 字段）导入到一个当前正处于 rigorous 的实例 → 必须回落 approx，不残留 rigorous */
  const legacyProj = JSON.stringify({
    format: 'traverse-project',
    version: 1,
    input: {
      x0: '1000', y0: '2000', a0: '0 00 00',
      travType: 'closed', angMode: 'dms', angleType: 'left', distType: 'horiz',
      mb: '2', ms: '10', m0: '0',
      rows: RECT_CLOSED_HORIZ_ROWS
    }
  });
  const imp2 = freshApp.byId.get('importFile');
  imp2.files = [{ name: 'legacy-proj.json', type: 'application/json', _content: legacyProj }];
  imp2.dispatchEvent({ type: 'change', target: imp2 });
  freshApp.flushTimers();
  t('6.6 旧工程文件无 adjMethod 字段导入至 rigorous 实例：自动回落 approx、隐藏 #errBox 且移除 vS 列',
    freshApp.byId.get('adjMethod').value === 'approx' &&
    freshApp.byId.get('basis').textContent.includes('本表为近似平差结果') &&
    !parseTableHead(freshApp.byId.get('resHead')).some(h => /vS/i.test(h)) &&
    freshApp.byId.get('errBox').hidden === true,
    {
      adjMethod: freshApp.byId.get('adjMethod').value,
      basis: freshApp.byId.get('basis').textContent
    });
}

console.log('\n合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
