/* check-ui-rigorous-fixes.cjs — 严密平差接界面「审阅四项边界修复」回归（2026-12-23）
   来自小咪交付信里的 4 条边界；鱼逐条复现 → 修复 → 用本文件断言（=18 条，独立于 check-ui-rigorous.cjs 的 35 条）：
   1) 严密平差成果表回读：跳过 xlsx 表尾 4 行说明（修复前 mapImportRows 读 14 行→10 行）；平距表按 边长−vS(mm)/1000 还原原始观测边长，斜距表仍读原始斜距（不减 vS）；
      严密 xlsx 的「合计」边长列 = 各数据行显示出来的平差后边长之和（Z 形附合 999.9977，不是观测总长 1000.03）
   2) 附合 #endX / #endY / #endA0 绑定 input/change：改后立即重算并存 localStorage（修复前要等别的输入才刷）
   3) 工程快照：严密快照 points[i].dist 存 distAdj；导入按 1e-6 m 逐点比对 x/y（篡改 P4.x +1.234m → 报「不一致…点位差：P4 1234.000 mm」；近似快照被标 rigorous 导入也抓出；各模式一致工程仍「完全一致」）
   4) buildXlsx 的合计加粗扫描窗已从「最多 12 行」改为扫到表头为止（style 断言略，23 个原有脚本全绿兜底）
   运行：工作区根 node tools/survey/tests/check-ui-rigorous-fixes.cjs */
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

function setV(app, id, val) { const el = app.byId.get(id); el.value = String(val); el.dispatchEvent({ type: 'input', target: el }); el.dispatchEvent({ type: 'change', target: el }); app.flushTimers(); }
function setSel(app, id, val) { const el = app.byId.get(id); el.value = String(val); el.dispatchEvent({ type: 'change', target: el }); app.flushTimers(); }
function demo(app) { app.byId.get('loadDemo').click(); app.flushTimers(); }
const C0 = (() => { const a = createApp(); return a.ctx.TraverseCore; })();

// 1. 合成表：严密平距成果表回读 → 跳过4行新表尾，还原原始观测边长
const head = ['点号','转折角','vβ(″)','平差角','方位角','边长(m)','vS(mm)','X增量ΔX(m)','ΔX改正(m)','Y增量ΔY(m)','ΔY改正(m)','X坐标(北, m)','Y坐标(东, m)'];
const sample = [
  ['闭合导线计算成果表'], ['起算点 X=1'], ['依据：…'], [], head,
  ['P1','219°55′20.4″','-6.0','219°55′14.4″','326°18′35.8″','360.5599','-0.09','300.0041','-0.0001','-200.0026','0.0000','500000.0000','300000.0000'],
  ['合计','','','','','360.5599','','','','','','500000.0000','300000.0000'],
  ['角度闭合差 Wβ(″)','60.9'], ['全长闭合差 f(m)','0.0055'], ['全长相对闭合差 K','1/654531'],
  ['平差方法','严密平差（…）'], ['单位权中误差 σ0（验后）','22.252（r = 3，迭代 3 次）'], ['先验定权','mβ = 0.50″；…'],
  ['最弱点点位中误差 mP','61.07 mm（后验…）'], ['精度评定说明','后验取 μ = σ0…'], ['改平说明','末列…']
];
const r1 = C0.mapImportRows(sample);
t('合成严密 xlsx 表：14 行有效数据→1 行（跳过4新表尾+其余说明）', r1.headerIdx === 4 && r1.rows.length === 1, { h: r1.headerIdx, rows: r1.rows });
t('合成严密 xlsx 表：原始观测边长由 平差边长−vS/1000 还原（360.5599+0.00009≈360.56）', Math.abs(Number(r1.rows[0].dist) - 360.56) < 0.0001, r1.rows[0].dist);
// 斜距列优先时不做 vS 换算
const headS = ['点号','转折角','vβ(″)','平差角','方位角','边长(m)','vS(mm)','竖直读数(竖直角)','X增量ΔX(m)','ΔX改正(m)','Y增量ΔY(m)','ΔY改正(m)','X坐标(北, m)','Y坐标(东, m)','斜距(m)'];
const r1s = C0.mapImportRows([['闭'],['依'],[''],headS,['P1','219°55′20.4″','-6.0','219°55′14.4″','326°18′35.8″','350.0000','-0.09','10','1','2','3','4','5','6','352.35'],['合计','','','','','350.0000','','','','','','','',''],['平差方法','严密'],['单位权中误差 σ0（验后）','1.2'],['先验定权','x'],['最弱点点位中误差 mP','x'],['精度评定说明','x']]);
t('合成严密斜距表：优先读「斜距(m)」原始观测，不减去 vS', r1s.distKind === 'slope' && r1s.rows.length === 1 && r1s.rows[0].dist === '352.35' && r1s.rows[0].vangle === '10', r1s.rows);

// 2. 实际闭合严密 demo xlsx 回读
const app = createApp(); setSel(app, 'travType', 'closed'); setSel(app, 'adjMethod', 'rigorous'); demo(app);
app.byId.get('exportXlsx').click();
const xl = parseXlsxStoreRows(app.lastDownload().blob.bytes());
const r2 = C0.mapImportRows(xl);
t('实际闭合严密 xlsx：10 行（不再吸 4 行表尾），首行观测边长≈360.56', r2.rows.length === 10 && Math.abs(Number(r2.rows[0].dist) - 360.56) < 0.0001, { n: r2.rows.length, first: r2.rows[0] });

// 3. Z 形附合：严密导出 合计 列 = 显示边长列之和（不再用观测总长）
const appZ = createApp(); setSel(appZ, 'travType', 'connecting'); setSel(appZ, 'adjMethod', 'rigorous');
setV(appZ, 'x0', '0'); setV(appZ, 'y0', '0'); setV(appZ, 'a0', '180 00 00');
appZ.byId.get('endX').value = '700'; appZ.byId.get('endY').value = '300'; appZ.byId.get('endA0').value = '0 00 00';
setV(appZ, 'mb', '2'); setV(appZ, 'ms', '10'); setV(appZ, 'mppm', '0');
appZ.setObsRows([
  { id: 'A', angle: '180 00 01', dist: '400.030', zenith: '' },
  { id: 'P1', angle: '269 59 59', dist: '300.000', zenith: '' },
  { id: 'P2', angle: '90 00 00.5', dist: '300.000', zenith: '' },
  { id: 'C', angle: '179 59 59.5', dist: '', zenith: '' }
]);
appZ.byId.get('exportXlsx').click();
const xlZ = parseXlsxStoreRows(appZ.lastDownload().blob.bytes());
const hdZ = xlZ[4], diZ = hdZ.indexOf('边长(m)'), viZ = hdZ.indexOf('vS(mm)');
let sumShown = 0; let totalRow = null;
for (const row of xlZ.slice(5)) { if (row[0] === '合计') { totalRow = row; break; } if (row[0] === 'C') continue; sumShown += Number(row[diZ]); }
t('Z 形附合严密 xlsx：合计=显示边长列之和（999.9977），不是观测总长 1000.03', totalRow && Math.abs(Number(totalRow[diZ]) - sumShown) < 1e-9 && Math.abs(Number(totalRow[diZ]) - 1000.03) > 0.02, { total: totalRow && totalRow[diZ], sumShown });
const rZ = C0.mapImportRows(xlZ);
t('Z 形附合严密 xlsx 回读：4 个测站 + 前 3 个观测边长≈原值', rZ.rows.length === 4 && Math.abs(Number(rZ.rows[0].dist) - 400.03) < 0.0001 && Math.abs(Number(rZ.rows[1].dist) - 300) < 0.0001 && Math.abs(Number(rZ.rows[2].dist) - 300) < 0.0001 && rZ.rows[3].dist === '', rZ.rows.map(x => x.dist));

// 4. 附合终点/终止边输入触发重算与保存
const appE = createApp(); setSel(appE, 'travType', 'connecting'); setSel(appE, 'adjMethod', 'rigorous'); demo(appE);
const m0 = appE.byId.get('msg').textContent, x0 = appE.byId.get('sumX').textContent;
setV(appE, 'endX', '502600.000');
const m1 = appE.byId.get('msg').textContent, x1 = appE.byId.get('sumX').textContent;
t('改 #endX：立即重算（msg 与终点坐标变化）并存 localStorage', m1 !== m0 && x1 !== x0 && JSON.parse(appE.store.get('traverse-calc-v1')).endX === '502600.000', { m0: m0.slice(0,40), m1: m1.slice(0,60), x0, x1 });
const a0 = appE.byId.get('basis').textContent; setV(appE, 'endA0', '45 00 00');
t('改 #endA0：立即重算（msg 变化）', appE.byId.get('msg').textContent !== m1);
const y0 = appE.byId.get('sumY').textContent; setV(appE, 'endY', '301500.000');
t('改 #endY：立即重算（sumY / msg 变化）', appE.byId.get('sumY').textContent !== y0 && appE.byId.get('sumY').textContent !== '—');

// 5. 工程快照：严密 dist 存 distAdj；中间点篡改能发现；一致仍通过
const appS = createApp(); setSel(appS, 'travType', 'closed'); setSel(appS, 'adjMethod', 'rigorous'); demo(appS);
appS.byId.get('saveProject').click();
const objR = JSON.parse(appS.lastDownload().blob.text());
t('严密工程快照 points[0].dist 存平差后 distAdj（≠观测 360.56）', objR.input.adjMethod === 'rigorous' && Math.abs(objR.result.points[0].dist - 360.5599) < 0.0002 && objR.result.points[0].dist !== 360.56, objR.result.points[0]);
const appI = createApp();
appI.byId.get('importFile').files = [{ name: 'r.json', type: 'application/json', _content: JSON.stringify(objR) }];
appI.byId.get('importFile').dispatchEvent({ type: 'change' }); appI.flushTimers();
t('一致工程导入仍报「完全一致」', appI.byId.get('msg').textContent.includes('完全一致'), appI.byId.get('msg').textContent.slice(0, 100));
const objT = JSON.parse(JSON.stringify(objR)); objT.result.points[3].x += 1.234;
const appT = createApp();
appT.byId.get('importFile').files = [{ name: 't.json', type: 'application/json', _content: JSON.stringify(objT) }];
appT.byId.get('importFile').dispatchEvent({ type: 'change' }); appT.flushTimers();
const tm = appT.byId.get('msg').textContent;
t('篡改中间点 P4.x +1.234m：导入报不一致并指认 P4 / 1234.000 mm', tm.includes('不一致') && tm.includes('P4') && tm.includes('1234.000 mm'), tm);
// 近似快照一致
const appA = createApp(); setSel(appA, 'travType', 'closed'); demo(appA); appA.byId.get('saveProject').click();
const objA = JSON.parse(appA.lastDownload().blob.text());
const appA2 = createApp(); appA2.byId.get('importFile').files = [{ name: 'a.json', type: 'application/json', _content: JSON.stringify(objA) }]; appA2.byId.get('importFile').dispatchEvent({ type: 'change' }); appA2.flushTimers();
t('近似工程导入仍报「完全一致」', appA2.byId.get('msg').textContent.includes('完全一致'), appA2.byId.get('msg').textContent.slice(0,80));
// 近似 vs 严密互换也能抓到（同一输入、改 adjMethod，用严密点坐标与近似快照比）
const objSwap = JSON.parse(JSON.stringify(objA)); objSwap.input.adjMethod = 'rigorous';
const appW = createApp(); appW.byId.get('importFile').files = [{ name: 's.json', type: 'application/json', _content: JSON.stringify(objSwap) }]; appW.byId.get('importFile').dispatchEvent({ type: 'change' }); appW.flushTimers();
t('近似快照被标 rigorous 导入：逐点比对抓出不一致', appW.byId.get('msg').textContent.includes('不一致'), appW.byId.get('msg').textContent.slice(0, 120));

// 6. 支导线 / 附合（近似/严密）一致工程导入仍通过
for (const [tt, mm] of [['open', 'approx'], ['connecting', 'approx'], ['connecting', 'rigorous'], ['closed', 'approx']]) {
  const ax = createApp(); setSel(ax, 'travType', tt); if (tt !== 'open') setSel(ax, 'adjMethod', mm); demo(ax);
  ax.byId.get('saveProject').click();
  const ox = JSON.parse(ax.lastDownload().blob.text());
  const bx = createApp(); bx.byId.get('importFile').files = [{ name: 'x.json', type: 'application/json', _content: JSON.stringify(ox) }]; bx.byId.get('importFile').dispatchEvent({ type: 'change' }); bx.flushTimers();
  t('工程快照一致（' + tt + ' / ' + mm + '）导入仍「完全一致」', bx.byId.get('msg').textContent.includes('完全一致'), bx.byId.get('msg').textContent.slice(0, 110));
}

console.log('TOTAL pass=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
