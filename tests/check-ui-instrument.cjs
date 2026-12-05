/* check-ui-instrument.cjs — 界面层零依赖 DOM 桩回归测试（C2）
   覆盖：
   1) restoreInstrumentState（旧存档 / 旧工程文件无 mppm → mppm=0 且 instSel='custom'）
   2) syncInstByInputs（手改 mb / ms / mppm 切回 'custom'）
   3) buildExportRows / resultTSV / 界面表（斜距多「斜距(m)」列且值=输入斜距；平距无此列；附合末站空边长该格为空不塌列）
   4) 「我的仪器」新增 → 刷新 → 导出工程 → 清 localStorage → 导入工程 → 删除选中回落 custom + 独立配置导出导入
   5) 本轮小修：K 统一 floor、m0>0 提示、唯一 footer、依据行取位标注 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const htmlPath = path.join(__dirname, '..', '支导线计算器.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
if (scripts.length < 2) {
  console.error('未找到两段 script');
  process.exit(1);
}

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

/* ================================================================
   1. restoreInstrumentState：旧存档 / 旧工程无 mppm → mppm=0 & custom
   ================================================================ */
{
  const store = new Map();
  store.set('traverse-calc-v1', JSON.stringify({
    x0: '1000', y0: '2000', a0: '90',
    mb: '2', ms: '3', m0: '1',
    rows: [{ id: '1', angle: '270', dist: '100', zenith: '' }]
  }));
  const app = createApp(store);
  t('restoreInstrumentState(旧存档无 mppm)：mppm 归 0，不残留默认值 1',
    app.byId.get('mppm').value === '0', app.byId.get('mppm').value);
  t('restoreInstrumentState(旧存档无 inst)：下拉切回 custom',
    app.byId.get('instSel').value === 'custom', app.byId.get('instSel').value);
  t('restoreInstrumentState(旧存档)：保留 mb/ms/m0 原值',
    app.byId.get('mb').value === '2' && app.byId.get('ms').value === '3' && app.byId.get('m0').value === '1');
  t('m0 > 0 时结果表下显示起算方位角误差提示',
    app.byId.get('m0Warn').hidden === false &&
    app.byId.get('m0Warn').textContent.includes('未计起算方位角误差'),
    { hidden: app.byId.get('m0Warn').hidden, text: app.byId.get('m0Warn').textContent });

  /* 旧工程文件无 mppm 导入 */
  app.byId.get('instSel').value = 'leica-ts60';
  app.byId.get('instSel').dispatchEvent({ type: 'change' });
  t('切回 TS60 后 mppm 变为 1', app.byId.get('mppm').value === '1');
  const oldProj = JSON.stringify({
    format: 'traverse-project', version: 1,
    input: {
      x0: '1000', y0: '2000', a0: '90', travType: 'open',
      mb: '5', ms: '2', m0: '0',
      rows: [{ id: '1', angle: '270', dist: '100', zenith: '' }]
    }
  });
  const impFile = app.byId.get('importFile');
  impFile.files = [{ name: 'old.json', type: 'application/json', _content: oldProj }];
  impFile.dispatchEvent({ type: 'change' });
  t('restoreInstrumentState(旧工程文件无 mppm)：mppm=0 且 instSel=custom',
    app.byId.get('mppm').value === '0' && app.byId.get('instSel').value === 'custom',
    { mppm: app.byId.get('mppm').value, inst: app.byId.get('instSel').value });
  t('m0 = 0 时隐藏起算方位角误差提示', app.byId.get('m0Warn').hidden === true);
}

/* ================================================================
   2. syncInstByInputs：手改 mb / ms / mppm 自动切回 custom
   ================================================================ */
{
  const app = createApp();
  t('首次打开默认选中徕卡 TS60（0.5 / 0.6 / 1）',
    app.byId.get('instSel').value === 'leica-ts60' &&
    app.byId.get('mb').value === '0.5' &&
    app.byId.get('ms').value === '0.6' &&
    app.byId.get('mppm').value === '1');
  t('#instNote 含单方向标准差与 1.41× 口径说明',
    app.byId.get('instNote').textContent.includes('ISO 17123-3') &&
    app.byId.get('instNote').textContent.includes('1.41×'),
    app.byId.get('instNote').textContent);

  /* 手改 mb */
  app.byId.get('mb').value = '1.2';
  app.byId.get('mb').dispatchEvent({ type: 'input' });
  t('syncInstByInputs：手改 mb 自动切 custom', app.byId.get('instSel').value === 'custom');

  /* 选回 TS60 再手改 mppm */
  app.byId.get('instSel').value = 'leica-ts60';
  app.byId.get('instSel').dispatchEvent({ type: 'change' });
  app.byId.get('mppm').value = '2';
  app.byId.get('mppm').dispatchEvent({ type: 'input' });
  t('syncInstByInputs：手改 mppm 自动切 custom', app.byId.get('instSel').value === 'custom');
}

/* ================================================================
   3. buildExportRows / CSV / XLSX / 界面表：斜距列在末列 + 改平口径可复算（支导线 / 闭合 / 附合）
   ================================================================ */
{
  const app = createApp();
  const C = app.ctx.TraverseCore;
  /* 3a. 支导线：斜距模式（竖直角：斜距 200，竖直角 60° → 平距 100） */
  app.byId.get('distType').value = 'slope';
  app.byId.get('distType').dispatchEvent({ type: 'change' });
  app.byId.get('vtype').value = 'vangle';
  app.byId.get('vtype').dispatchEvent({ type: 'change' });
  app.setObsRows([{ id: '1', angle: '270 00 00', dist: '200', zenith: '60' }]);

  const resHeadThs = [...app.byId.get('resHead').innerHTML.matchAll(/<th[^>]*>([^<]+)<\/th>/g)].map(m => m[1]);
  t('支导线斜距：界面表头 10 列，转折角 β 在方位角 α 左侧，末列「斜距(m)」，竖直读数带口径(竖直角)',
    resHeadThs.length === 10 && resHeadThs[1] === '转折角 β' && resHeadThs[2] === '方位角 α' &&
    resHeadThs[3] === '边长（m）' && resHeadThs[4] === '竖直读数(竖直角)' &&
    resHeadThs[resHeadThs.length - 1] === '斜距(m)',
    resHeadThs);
  t('支导线斜距：界面数据行含输入转折角 270°00′00″、斜距 200.0000 与平距 100.0000',
    app.byId.get('resBody').innerHTML.includes('270°00′00″') &&
    app.byId.get('resBody').innerHTML.includes('200.0000') && app.byId.get('resBody').innerHTML.includes('100.0000'));

  app.byId.get('exportXlsx').click();
  const xlsxOpenSlope = parseXlsxStoreRows(app.lastDownload().blob.bytes());
  const hdrOS = xlsxOpenSlope[4];
  const rowOS = xlsxOpenSlope[5];
  const noteOS = String(xlsxOpenSlope[1][0] || '');
  const tailOS = xlsxOpenSlope.find(r => r[0] === '改平说明') || [];
  t('buildExportRows(支导线斜距 xlsx)：10 列，转折角在方位角左(1/2)，边长/竖直读数(3/4)，末列「斜距(m)」(9)',
    hdrOS.length === 10 && hdrOS[1] === '转折角' && hdrOS[2] === '方位角' &&
    hdrOS[3] === '边长(m)' && hdrOS[4] === '竖直读数(竖直角)' && hdrOS[9] === '斜距(m)', hdrOS);
  t('buildExportRows(支导线斜距 xlsx)：表头第 2 行与表尾附改平口径与算式（第 10 / 5 / 4 列）',
    noteOS.includes('斜距为原始观测值') && noteOS.includes('cos') &&
    String(tailOS[1] || '').includes('第 10 列') && String(tailOS[1] || '').includes('第 5 列') && String(tailOS[1] || '').includes('第 4 列'),
    { noteOS, tailOS });
  const distOS = Number(rowOS[3]), slopeOS = Number(rowOS[9]), vDegOS = C.parseAngle(rowOS[4], 'dms').deg;
  t('buildExportRows(支导线斜距 xlsx)：转折角原值 270°00′00″、斜距=200 且可复算 |边长 - 斜距×cos(竖直角)| < 1e-6',
    rowOS[1] === '270°00′00″' && slopeOS === 200 && Math.abs(distOS - slopeOS * Math.cos(vDegOS * C.D2R)) < 1e-6,
    { beta: rowOS[1], distOS, slopeOS, vRaw: rowOS[4] });

  app.byId.get('exportCsv').click();
  const csvOpenSlope = app.lastDownload().blob.text().replace(/^\ufeff/, '').split('\r\n');
  const csvOSCols = parseCsvLine(csvOpenSlope[0]);
  const csvOSData = parseCsvLine(csvOpenSlope[2]);
  t('导出 CSV(支导线斜距)：10 列，转折角=270°00′00″，最后一列是「斜距(m)」且值=200.0000',
    csvOSCols.length === 10 && csvOSCols[1] === '转折角' && csvOSData[1] === '270°00′00″' &&
    csvOSCols[9] === '斜距(m)' && csvOSData[9] === '200.0000',
    { hdr: csvOSCols, row: csvOSData });

  /* 3a-2. 支导线：天顶距口径（天顶距 30° → sin 30° = 0.5）可复算 */
  app.byId.get('vtype').value = 'zenith';
  app.byId.get('vtype').dispatchEvent({ type: 'change' });
  app.setObsRows([{ id: '1', angle: '270 00 00', dist: '200', zenith: '30' }]);
  app.byId.get('exportXlsx').click();
  const xlsxOpenZen = parseXlsxStoreRows(app.lastDownload().blob.bytes());
  const hdrOZ = xlsxOpenZen[4];
  const rowOZ = xlsxOpenZen[5];
  const noteOZ = String(xlsxOpenZen[1][0] || '');
  const distOZ = Number(rowOZ[3]), slopeOZ = Number(rowOZ[9]), zDegOZ = C.parseAngle(rowOZ[4], 'dms').deg;
  const resHeadZenThs = [...app.byId.get('resHead').innerHTML.matchAll(/<th[^>]*>([^<]+)<\/th>/g)].map(m => m[1]);
  t('支导线天顶距：界面表头与 xlsx 同口径(天顶距)且可复算 |边长 - 斜距×sin(天顶距)| < 1e-6',
    resHeadZenThs[4] === '竖直读数(天顶距)' &&
    hdrOZ[4] === '竖直读数(天顶距)' && hdrOZ[9] === '斜距(m)' &&
    noteOZ.includes('sin') &&
    slopeOZ === 200 && Math.abs(distOZ - slopeOZ * Math.sin(zDegOZ * C.D2R)) < 1e-6,
    { resHeadZenThs, hdrOZ, noteOZ, rowOZ });

  /* 3b. 支导线：平距模式 → 不得出现「斜距(m)」，且 8 列含转折角原值 90°00′00″ */
  app.byId.get('distType').value = 'horiz';
  app.byId.get('distType').dispatchEvent({ type: 'change' });
  app.setObsRows([{ id: '1', angle: '90', dist: '100', zenith: '' }]);
  app.flushTimers();
  app.byId.get('exportXlsx').click();
  const xlsxOpenHoriz = parseXlsxStoreRows(app.lastDownload().blob.bytes());
  t('buildExportRows(支导线平距 xlsx)：8 列无「斜距(m)」，输入 90 转折角显示 90°00′00″',
    !xlsxOpenHoriz[4].includes('斜距(m)') && xlsxOpenHoriz[4].length === 8 &&
    xlsxOpenHoriz[4][1] === '转折角' && xlsxOpenHoriz[5][1] === '90°00′00″',
    { hdr: xlsxOpenHoriz[4], row: xlsxOpenHoriz[5] });
  app.byId.get('exportCsv').click();
  const csvOpenHoriz = app.lastDownload().blob.text().replace(/^\ufeff/, '').split('\r\n');
  const csvOpenHorizHdr = parseCsvLine(csvOpenHoriz[0]);
  const csvOpenHorizRow = parseCsvLine(csvOpenHoriz[2]);
  t('导出 CSV(支导线平距)：8 列无「斜距(m)」，转折角列=90°00′00″',
    !csvOpenHoriz[0].includes('斜距(m)') && csvOpenHorizHdr.length === 8 && csvOpenHorizRow[1] === '90°00′00″',
    { hdr: csvOpenHorizHdr, row: csvOpenHorizRow });
  t('支导线平距：界面表头 8 列无「斜距(m)」且含转折角 β',
    !app.byId.get('resHead').innerHTML.includes('斜距(m)') && app.byId.get('resHead').innerHTML.includes('转折角 β'));

  /* 3b-2. 支导线：方位角模式（勾选 azMode）→ 列保留（8 列），转折角显示「—」，依据行与导出说明注明无转折角 */
  app.byId.get('azMode').checked = true;
  app.byId.get('azMode').dispatchEvent({ type: 'change' });
  app.flushTimers();
  const azResHeadThs = [...app.byId.get('resHead').innerHTML.matchAll(/<th[^>]*>([^<]+)<\/th>/g)].map(m => m[1]);
  const azBodyTds = [...app.byId.get('resBody').innerHTML.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1].replace(/<[^>]+>/g, ''));
  app.byId.get('exportXlsx').click();
  const xlsxAz = parseXlsxStoreRows(app.lastDownload().blob.bytes());
  app.byId.get('exportCsv').click();
  const csvAzLines = app.lastDownload().blob.text().replace(/^\ufeff/, '').split('\r\n');
  const csvAzHdr = parseCsvLine(csvAzLines[0]);
  const csvAzRow = parseCsvLine(csvAzLines[2]);
  t('支导线方位角模式：界面/xlsx/CSV 保持 8 列，转折角列显示「—」并注明「方位角模式下无转折角」',
    azResHeadThs.length === 8 && xlsxAz[4].length === 8 && csvAzHdr.length === 8 &&
    azBodyTds.length === 16 && azBodyTds[9] === '—' && xlsxAz[5][1] === '—' && csvAzRow[1] === '—' &&
    app.byId.get('basis').textContent.includes('方位角模式下无转折角') &&
    String(xlsxAz[1][0] || '').includes('方位角模式下无转折角'),
    { azResHeadThs, azBodyTds, xlsxRow: xlsxAz[5], csvRow: csvAzRow, basis: app.byId.get('basis').textContent });
  app.byId.get('azMode').checked = false;
  app.byId.get('azMode').dispatchEvent({ type: 'change' });
  app.flushTimers();

  /* 3c. 附合导线：斜距模式（末列斜距、末站空边长该格为空不塌列） vs 平距模式 */
  app.byId.get('travType').value = 'connecting';
  app.byId.get('travType').dispatchEvent({ type: 'change' });
  app.byId.get('x0').value = '0'; app.byId.get('y0').value = '0'; app.byId.get('a0').value = '180';
  app.byId.get('endX').value = '100'; app.byId.get('endY').value = '100'; app.byId.get('endA0').value = '90';
  app.byId.get('distType').value = 'slope';
  app.byId.get('distType').dispatchEvent({ type: 'change' });
  app.byId.get('vtype').value = 'vangle';
  app.byId.get('vtype').dispatchEvent({ type: 'change' });
  app.setObsRows([
    { id: 'A', angle: '180', dist: '200', zenith: '60' },
    { id: '1', angle: '270', dist: '200', zenith: '-60' },
    { id: 'C', angle: '180', dist: '', zenith: '' }
  ]);
  app.byId.get('exportXlsx').click();
  const xlsxConnSlope = parseXlsxStoreRows(app.lastDownload().blob.bytes());
  const hdrCS = xlsxConnSlope[4];
  const sIdxCS = hdrCS.length - 1;
  const lastRowCS = xlsxConnSlope[7];
  const tailCS = xlsxConnSlope.find(r => r[0] === '改平说明') || [];
  t('buildExportRows(附合斜距 xlsx)：14 列且最后一列是「斜距(m)」，边长/竖直读数在索引 5/6',
    hdrCS.length === 14 && hdrCS[sIdxCS] === '斜距(m)' &&
    hdrCS[5] === '边长(m)' && hdrCS[6] === '竖直读数(竖直角)' &&
    String(tailCS[1] || '').includes('第 14 列') && String(tailCS[1] || '').includes('第 7 列'),
    { hdrCS, tailCS });
  t('buildExportRows(附合斜距 xlsx)：前两站斜距=200 且可复算，末站该格为空串且 14 列不塌列',
    xlsxConnSlope[5][sIdxCS] === '200.0000' &&
    xlsxConnSlope[6][sIdxCS] === '200.0000' &&
    Math.abs(Number(xlsxConnSlope[5][5]) - Number(xlsxConnSlope[5][sIdxCS]) * Math.cos(60 * C.D2R)) < 1e-6 &&
    Math.abs(Number(xlsxConnSlope[6][5]) - Number(xlsxConnSlope[6][sIdxCS]) * Math.cos(-60 * C.D2R)) < 1e-6 &&
    lastRowCS[sIdxCS] === '' && lastRowCS.length === 14,
    { r0: xlsxConnSlope[5][sIdxCS], r1: xlsxConnSlope[6][sIdxCS], last: lastRowCS });

  app.byId.get('exportCsv').click();
  const csvConnSlope = app.lastDownload().blob.text().replace(/^\ufeff/, '').split('\r\n');
  const csvConnHdr = parseCsvLine(csvConnSlope[0]);
  const csvLastCols = parseCsvLine(csvConnSlope[3]);
  t('导出 CSV(附合斜距)：末列是「斜距(m)」、末站斜距格为空且 14 列不塌列',
    csvConnHdr.length === 14 && csvConnHdr[13] === '斜距(m)' &&
    csvLastCols.length === 14 && csvLastCols[13] === '', { hdr: csvConnHdr, last: csvLastCols });

  /* 附合平距无斜距列 */
  app.byId.get('distType').value = 'horiz';
  app.byId.get('distType').dispatchEvent({ type: 'change' });
  app.flushTimers();
  app.byId.get('exportXlsx').click();
  const xlsxConnHoriz = parseXlsxStoreRows(app.lastDownload().blob.bytes());
  t('buildExportRows(附合平距 xlsx)：无「斜距(m)」列（12 列）',
    !xlsxConnHoriz[4].includes('斜距(m)') && xlsxConnHoriz[4].length === 12, xlsxConnHoriz[4]);
}

/* ================================================================
   4. 「我的仪器」全闭环：新增 → 刷新 → 导出工程 → 清库 → 导入 → 删除回落 + 独立配置 JSON
   ================================================================ */
{
  const sharedStore = new Map();
  let app = createApp(sharedStore);

  /* 新增非法项被拒绝 */
  app.byId.get('uInstAdd').click();
  app.byId.get('uInstName').value = '';
  app.byId.get('uInstMb').value = '2';
  app.byId.get('uInstMsA').value = '1';
  app.byId.get('uInstMsB').value = '1.5';
  app.byId.get('uInstSave').click();
  t('我的仪器 UI：空名称被拒绝并提示', app.byId.get('uInstErr').hidden === false && app.byId.get('uInstErr').textContent.length > 0);

  /* 新增合法项 */
  app.byId.get('uInstName').value = '本单位 TS15 2″';
  app.byId.get('uInstMb').value = '2';
  app.byId.get('uInstMsA').value = '1';
  app.byId.get('uInstMsB').value = '1.5';
  app.byId.get('uInstSave').click();
  const addedId = app.byId.get('instSel').value;
  t('我的仪器 UI：新增后自动选中、带「用户自定，非厂家标称」标注且三值生效',
    addedId.startsWith('user-') &&
    app.byId.get('instSel').innerHTML.includes('我的仪器') &&
    app.byId.get('instNote').textContent.includes('用户自定，非厂家标称') &&
    app.byId.get('mb').value === '2' && app.byId.get('ms').value === '1' && app.byId.get('mppm').value === '1.5',
    { addedId, note: app.byId.get('instNote').textContent });

  /* 模拟刷新（同 localStorage 重建页面） */
  app = createApp(sharedStore);
  t('我的仪器持久化(localStorage)：刷新后条目与选中状态保留',
    app.byId.get('instSel').value === addedId &&
    app.byId.get('instSel').innerHTML.includes('本单位 TS15 2″') &&
    app.byId.get('uInstSelActs').hidden === false,
    { val: app.byId.get('instSel').value, addedId });

  /* 导出工程文件 */
  app.setObsRows([{ id: '1', angle: '270', dist: '100', zenith: '' }]);
  app.byId.get('saveProject').click();
  const projText = app.lastDownload().blob.text();
  const projObj = JSON.parse(projText);
  t('我的仪器持久化(工程文件)：input.userInstruments 正确导出',
    Array.isArray(projObj.input.userInstruments) &&
    projObj.input.userInstruments.length === 1 &&
    projObj.input.userInstruments[0].name === '本单位 TS15 2″',
    projObj.input.userInstruments);

  /* 导出独立配置 JSON */
  app.byId.get('cfgExport').click();
  const cfgText = app.lastDownload().blob.text();
  const cfgObj = JSON.parse(cfgText);
  t('我的仪器持久化(独立配置 JSON)：与 norm 并列导出 userInstruments',
    Boolean(cfgObj.norm && Array.isArray(cfgObj.userInstruments) && cfgObj.userInstruments.length === 1),
    cfgObj);

  /* 清空 localStorage，全新打开，再导入工程文件 */
  const emptyStore = new Map();
  app = createApp(emptyStore);
  t('清空 localStorage 后默认无我的仪器', !app.byId.get('instSel').innerHTML.includes('本单位 TS15 2″'));
  const impFile = app.byId.get('importFile');
  impFile.files = [{ name: 'proj.json', type: 'application/json', _content: projText }];
  impFile.dispatchEvent({ type: 'change' });
  t('导入工程文件后我的仪器条目恢复且保持选中',
    app.byId.get('instSel').value === addedId &&
    app.byId.get('instSel').innerHTML.includes('本单位 TS15 2″'),
    app.byId.get('instSel').value);

  /* 选中用户条目手改参数 → 切回 custom */
  app.byId.get('ms').value = '9.9';
  app.byId.get('ms').dispatchEvent({ type: 'input' });
  t('syncInstByInputs：选中我的仪器后手改参数自动切 custom', app.byId.get('instSel').value === 'custom');

  /* 重新选中并删除当前用户条目 → 回落 custom */
  app.byId.get('instSel').value = addedId;
  app.byId.get('instSel').dispatchEvent({ type: 'change' });
  app.byId.get('uInstDelSel').click();
  t('删除正选中的我的仪器：条目移除且下拉回落 custom',
    app.byId.get('instSel').value === 'custom' &&
    !app.byId.get('instSel').innerHTML.includes('本单位 TS15 2″') &&
    app.byId.get('uInstSelActs').hidden === true);

  /* 通过 cfgImport 导入刚才的独立配置 JSON → 恢复条目 */
  app.byId.get('cfgImport').click();
  const cfgInput = app.getLastFileInput();
  cfgInput.files = [{ name: 'cfg.json', type: 'application/json', _content: cfgText }];
  cfgInput.dispatchEvent({ type: 'change' });
  t('独立配置 JSON 导入：恢复 userInstruments 条目',
    app.byId.get('instSel').innerHTML.includes('本单位 TS15 2″'));
}

/* ================================================================
   5. K 取整统一 floor + 唯一 footer + 依据行取位标注
   ================================================================ */
{
  const app = createApp();
  /* 闭合方形环：4 边周长 14999.6 m，让一条边偏 1 m → f=1, totalDist=14999.6 → total/f = 14999.6 → floor=14999 */
  app.byId.get('travType').value = 'closed';
  app.byId.get('travType').dispatchEvent({ type: 'change' });
  app.byId.get('x0').value = '0'; app.byId.get('y0').value = '0'; app.byId.get('a0').value = '0';
  app.setObsRows([
    { id: 'P1', angle: '270', dist: '3750.4', zenith: '' },
    { id: 'P2', angle: '270', dist: '3749.4', zenith: '' },
    { id: 'P3', angle: '270', dist: '3749.4', zenith: '' },
    { id: 'P4', angle: '270', dist: '3749.4', zenith: '' }
  ]);
  /* sumDist = 14998.6, fx = 1.0 → 14998.6/1 = 14998.6 → round 是 14999，floor 是 14998！ */
  app.byId.get('exportXlsx').click();
  const xlsxK = parseXlsxStoreRows(app.lastDownload().blob.bytes());
  const kRow = xlsxK.find(r => r[0] === '全长相对闭合差 K') || [];
  t('K 取整统一 floor：界面 #sumK 与导出 xlsx 均为 1/14998（非 round 1/14999）',
    app.byId.get('sumK').textContent === '1/14998' && kRow[1] === '1/14998',
    { sumK: app.byId.get('sumK').textContent, xlsxK: kRow[1] });
  t('成果表依据行含方位角 0.1″ 取位标注',
    app.byId.get('basis').textContent.includes('方位角 0.1″（规范最低取位：一级及以下 1″，CJJ/T 8 表 4.6.9 / GB 50026 表 3.3.28）'),
    app.byId.get('basis').textContent);

  const footerCount = (html.match(/<footer\b/g) || []).length;
  t('页面仅保留 1 个 <footer>（底部版权页脚）',
    footerCount === 1 && html.includes('<footer class="copyright">'), footerCount);
}

console.log('\n合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
