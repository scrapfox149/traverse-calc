/* 严密平差核心独立验证脚本（不碰 DOM，绝不用被测函数自证）
   覆盖：
   1. Cholesky 分解 / 求解 / 求逆及非正定保护
   2. 算例 1：独立 atan2/hypot 反算零误差回归（左/右角、跨 0/360、1e8 大坐标、斜距）+ 有限差分 Jacobian 与 Q 阵检验
   3. 算例 2：Z 形折线「精角粗边」对照（近似 vs 严密，打印两类 VTPV、迭代次数、σ0 与角度残差）
   4. 算例 3：独立 3×3 条件平差跨模型对撞（附合 + 闭合）+ 4 点闭合环 α01 守恒与 P1 退化椭圆验证
   5. 定权（ppm/规范默认）、cfg.adjMethod 分派、异常保护与无损 JSON 校验 */

const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html', 'utf8');
const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!m) { console.error('未找到 <script id="core">'); process.exit(1); }
eval(m[1]);
const C = globalThis.TraverseCore;

let pass = 0, fail = 0;
function t(name, cond, detail) {
  if (cond) {
    pass++;
    console.log('PASS ' + name);
  } else {
    fail++;
    console.log('FAIL ' + name + (detail !== undefined ? '  << ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''));
  }
}

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const RHO = (180 * 3600) / Math.PI;
const norm360 = d => { let r = d % 360; if (r < 0) r += 360; return (r >= 360 || r === 0) ? 0 : r; };
const wrap180 = d => { let r = ((d + 180) % 360 + 360) % 360 - 180; if (r === -180) r = 180; return r === 0 ? 0 : r; };

/* 递归检查对象不含 undefined / NaN / Infinity */
function checkLosslessJSON(obj, pathStr) {
  const p = pathStr || '$';
  if (obj === undefined) return '发现 undefined @ ' + p;
  if (typeof obj === 'number' && !Number.isFinite(obj)) return '发现非有限数 ' + obj + ' @ ' + p;
  if (obj === null || typeof obj !== 'object') return null;
  if (ArrayBuffer.isView(obj)) {
    for (let i = 0; i < obj.length; i++) {
      if (!Number.isFinite(obj[i])) return 'TypedArray 非有限数 @ ' + p + '[' + i + ']';
    }
    return null;
  }
  const keys = Array.isArray(obj) ? obj.map((_, i) => i) : Object.keys(obj);
  for (const k of keys) {
    const err = checkLosslessJSON(obj[k], p + '.' + k);
    if (err) return err;
  }
  return null;
}

/* ===== 独立几何反算工具（只用 atan2 / hypot，不调用 TraverseCore） ===== */
function synthClosed(pts, angleType) {
  const n = pts.length;
  const s = angleType === 'right' ? -1 : 1;
  const az = [], dist = [], beta = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    az.push(norm360(Math.atan2(b.y - a.y, b.x - a.x) * R2D));
    dist.push(Math.hypot(b.x - a.x, b.y - a.y));
  }
  for (let i = 0; i < n; i++) {
    const back = norm360(az[(i - 1 + n) % n] + 180);
    beta.push(norm360(s * (az[i] - back)));
  }
  return { alpha01: az[0], az, dist, beta };
}

function synthConnecting(pts, alpha01, endAlpha, angleType) {
  const n = pts.length;
  const s = angleType === 'right' ? -1 : 1;
  const az = [], dist = [], beta = [];
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    az.push(norm360(Math.atan2(b.y - a.y, b.x - a.x) * R2D));
    dist.push(Math.hypot(b.x - a.x, b.y - a.y));
  }
  for (let i = 0; i < n; i++) {
    const back = i === 0 ? norm360(alpha01) : norm360(az[i - 1] + 180);
    const fwd = i === n - 1 ? norm360(endAlpha) : az[i];
    beta.push(norm360(s * (fwd - back)));
  }
  return { az, dist, beta };
}

/* 独立由坐标反算观测残差与 V^T P V（用于对近似平差成果做公平对比） */
function evalApproxVtpvConnecting(approxRes, obsBetas, obsDists, alpha01, endAlpha, angleType, mBeta, mSa, mSb) {
  const s = angleType === 'right' ? -1 : 1;
  const active = approxRes.rows.filter(r => !r.pending);
  const n = active.length;
  const m = n - 1;
  const az = [], distHat = [];
  for (let i = 0; i < m; i++) {
    const dx = active[i + 1].x - active[i].x;
    const dy = active[i + 1].y - active[i].y;
    az.push(norm360(Math.atan2(dy, dx) * R2D));
    distHat.push(Math.hypot(dx, dy));
  }
  let vtpv = 0;
  const vAng = [], vDist = [];
  for (let i = 0; i < n; i++) {
    const back = i === 0 ? norm360(alpha01) : norm360(az[i - 1] + 180);
    const fwd = i === n - 1 ? norm360(endAlpha) : az[i];
    const bHat = norm360(s * (fwd - back));
    const vSec = wrap180(bHat - obsBetas[i]) * 3600;
    vAng.push(vSec);
    vtpv += (vSec / mBeta) ** 2;
  }
  for (let i = 0; i < m; i++) {
    const vM = distHat[i] - obsDists[i];
    const mSi = (mSa + (mSb || 0) * obsDists[i] / 1000) / 1000;
    vDist.push(vM);
    vtpv += (vM / mSi) ** 2;
  }
  return { vtpv, vAng, vDist };
}

function evalApproxVtpvClosed(approxRes, obsBetas, obsDists, angleType, mBeta, mSa, mSb) {
  const s = angleType === 'right' ? -1 : 1;
  const rows = approxRes.rows;
  const n = rows.length;
  const az = [], distHat = [];
  for (let i = 0; i < n; i++) {
    const nxt = (i + 1) % n;
    const dx = rows[nxt].x - rows[i].x;
    const dy = rows[nxt].y - rows[i].y;
    az.push(norm360(Math.atan2(dy, dx) * R2D));
    distHat.push(Math.hypot(dx, dy));
  }
  let vtpv = 0;
  for (let i = 0; i < n; i++) {
    const back = norm360(az[(i - 1 + n) % n] + 180);
    const bHat = norm360(s * (az[i] - back));
    const vSec = wrap180(bHat - obsBetas[i]) * 3600;
    vtpv += (vSec / mBeta) ** 2;
  }
  for (let i = 0; i < n; i++) {
    const vM = distHat[i] - obsDists[i];
    const mSi = (mSa + (mSb || 0) * obsDists[i] / 1000) / 1000;
    vtpv += (vM / mSi) ** 2;
  }
  return vtpv;
}

/* ===== 独立 3×3 条件平差 Oracle（线性化 1 方位角 + 2 坐标闭合条件） =====
   仅用 3×3 高斯消元，不共享生产代码的任何矩阵/方程实现 */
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

/* 附合导线 3×3 条件平差（线性化展开于近似无闭合差推算路径，可多轮迭代到严密解） */
function condAdjustConnecting(x0, y0, alpha01, endX, endY, endAlpha, angleType, obsBetas, obsDists, mBeta, mSa, mSb) {
  const s = angleType === 'right' ? -1 : 1;
  const n = obsBetas.length, m = obsDists.length;
  const qAng = obsBetas.map(() => mBeta * mBeta);                     /* ″² */
  const qDist = obsDists.map(S => ((mSa + (mSb || 0) * S / 1000) / 1000) ** 2); /* m² */

  /* 逐站推算近似方位角与坐标（以观测值作展开初值） */
  let az = [], xs = [0], ys = [0];
  let curBack = norm360(alpha01);
  for (let i = 0; i < n; i++) {
    const fwd = norm360(curBack + s * obsBetas[i]);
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

  /* 条件方程 A v + w = 0（v = [v_beta_0..n-1 (″), v_S_0..m-1 (m)]）
     1) 方位角条件：s * Σ v_beta_i + w1 = 0
     2) X 坐标条件：Σ (-s/ρ * (Y_end - Y_i)) v_beta_i + Σ cos(az_j) v_Sj + w2 = 0
     3) Y 坐标条件：Σ (+s/ρ * (X_end - X_i)) v_beta_i + Σ sin(az_j) v_Sj + w3 = 0 */
  const A = [[], [], []];
  const Qinv = []; /* 实际为 P^{-1} 对角元素 */
  for (let i = 0; i < n; i++) {
    A[0].push(s);
    A[1].push(-s * (ys[m] - ys[i]) / RHO);
    A[2].push(s * (xs[m] - xs[i]) / RHO);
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
  const vAng = [], vDist = [];
  let vtpv = 0;
  for (let i = 0; i < n; i++) {
    const v = Qinv[i] * (A[0][i] * K[0] + A[1][i] * K[1] + A[2][i] * K[2]);
    vAng.push(v); vtpv += v * v / Qinv[i];
  }
  for (let j = 0; j < m; j++) {
    const idx = n + j;
    const v = Qinv[idx] * (A[0][idx] * K[0] + A[1][idx] * K[1] + A[2][idx] * K[2]);
    vDist.push(v); vtpv += v * v / Qinv[idx];
  }
  /* 用改正后角与边重推坐标 */
  const pts = [{ x: x0, y: y0 }];
  curBack = norm360(alpha01);
  for (let i = 0; i < n; i++) {
    const fwd = norm360(curBack + s * (obsBetas[i] + vAng[i] / 3600));
    curBack = norm360(fwd + 180);
    if (i < m) {
      const sAdj = obsDists[i] + vDist[i];
      pts.push({
        x: pts[i].x + sAdj * Math.cos(fwd * D2R),
        y: pts[i].y + sAdj * Math.sin(fwd * D2R)
      });
    }
  }
  return { vAng, vDist, pts, vtpv };
}

/* 闭合导线 3×3 条件平差（α01 固定，β1..β_{n-1} 推算各边，β0 检核闭合） */
function condAdjustClosed(x0, y0, alpha01, angleType, obsBetas, obsDists, mBeta, mSa, mSb) {
  const s = angleType === 'right' ? -1 : 1;
  const n = obsBetas.length;
  const qAng = obsBetas.map(() => mBeta * mBeta);
  const qDist = obsDists.map(S => ((mSa + (mSb || 0) * S / 1000) / 1000) ** 2);

  /* 未平差推算：边 0 方位角 = alpha01，边 i = (边 i-1 + 180) + s * beta[i] */
  const az = [norm360(alpha01)];
  for (let i = 1; i < n; i++) az.push(norm360(az[i - 1] + 180 + s * obsBetas[i]));
  const a0calc = norm360(az[n - 1] + 180 + s * obsBetas[0]);
  const w1 = wrap180(a0calc - norm360(alpha01)) * 3600;

  const xs = [0], ys = [0];
  for (let i = 0; i < n; i++) {
    xs.push(xs[i] + obsDists[i] * Math.cos(az[i] * D2R));
    ys.push(ys[i] + obsDists[i] * Math.sin(az[i] * D2R));
  }
  const w2 = xs[n];
  const w3 = ys[n];

  /* 条件方程：
     1) 方位角条件：s * (v_β0 + v_β1 + ... + v_β_{n-1}) + w1 = 0
     2) X 闭合条件：β0 不影响边 0..n-1 方位角（系数 0）；β_i (i>=1) 影响边 i..n-1，系数 = -s/ρ * (Y_n - Y_i)
     3) Y 闭合条件：β0 系数 0；β_i (i>=1) 系数 = +s/ρ * (X_n - X_i) */
  const A = [[], [], []];
  const Qinv = [];
  for (let i = 0; i < n; i++) {
    A[0].push(s);
    A[1].push(i === 0 ? 0 : -s * (ys[n] - ys[i]) / RHO);
    A[2].push(i === 0 ? 0 : s * (xs[n] - xs[i]) / RHO);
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
  const vAng = [], vDist = [];
  let vtpv = 0;
  for (let i = 0; i < n; i++) {
    const v = Qinv[i] * (A[0][i] * K[0] + A[1][i] * K[1] + A[2][i] * K[2]);
    vAng.push(v); vtpv += v * v / Qinv[i];
  }
  for (let j = 0; j < n; j++) {
    const idx = n + j;
    const v = Qinv[idx] * (A[0][idx] * K[0] + A[1][idx] * K[1] + A[2][idx] * K[2]);
    vDist.push(v); vtpv += v * v / Qinv[idx];
  }
  const pts = [{ x: x0, y: y0 }];
  const azAdj = [norm360(alpha01)];
  for (let i = 1; i < n; i++) azAdj.push(norm360(azAdj[i - 1] + 180 + s * (obsBetas[i] + vAng[i] / 3600)));
  for (let i = 0; i < n - 1; i++) {
    const sAdj = obsDists[i] + vDist[i];
    pts.push({
      x: pts[i].x + sAdj * Math.cos(azAdj[i] * D2R),
      y: pts[i].y + sAdj * Math.sin(azAdj[i] * D2R)
    });
  }
  return { vAng, vDist, pts, vtpv };
}

console.log('=== 1. Cholesky 分解 / 求解 / 求逆测试 ===');
{
  const N = new Float64Array([
    4, 2, -2,
    2, 10, 4,
    -2, 4, 9
  ]);
  const L = C.cholDecomp(N);
  t('Cholesky 正定分解成功', L instanceof Float64Array && L.length === 9);
  let maxErr = 0;
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += L[i * 3 + k] * L[j * 3 + k];
      maxErr = Math.max(maxErr, Math.abs(s - N[i * 3 + j]));
    }
  }
  t('Cholesky L*L^T = N (< 1e-12)', maxErr < 1e-12, maxErr);

  const b = new Float64Array([1, 2, 3]);
  const x = C.cholSolve(L, b);
  let maxRes = 0;
  for (let i = 0; i < 3; i++) {
    let s = 0;
    for (let j = 0; j < 3; j++) s += N[i * 3 + j] * x[j];
    maxRes = Math.max(maxRes, Math.abs(s - b[i]));
  }
  t('Cholesky cholSolve 残差 < 1e-12', maxRes < 1e-12, maxRes);

  const Q = C.cholInvert(L);
  let invErr = 0, symErr = 0;
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += N[i * 3 + k] * Q[k * 3 + j];
      invErr = Math.max(invErr, Math.abs(s - (i === j ? 1 : 0)));
      symErr = Math.max(symErr, Math.abs(Q[i * 3 + j] - Q[j * 3 + i]));
    }
  }
  t('Cholesky cholInvert N*Q = I 且严格对称 (< 1e-12)', invErr < 1e-12 && symErr === 0, { invErr, symErr });

  t('Cholesky 非正定矩阵返回 null', C.cholDecomp(new Float64Array([1, 2, 2, 1])) === null);
  t('Cholesky 奇异半正定矩阵返回 null', C.cholDecomp(new Float64Array([1, 1, 1, 1])) === null);
  t('Cholesky 含 NaN 返回 null', C.cholDecomp(new Float64Array([1, 0, 0, NaN])) === null);
}

console.log('\n=== 2. 算例 1：独立反算零误差回归 + 有限差分 Jacobian 检验 ===');
{
  /* 2a. 4 点不规则闭合环（跨 0/360，左角与右角） */
  const ptsClosed = [
    { x: 1000, y: 2000 },
    { x: 1210.5, y: 1995.2 }, /* 方位角 ~358.7°（跨 0/360） */
    { x: 1280.3, y: 2245.8 },
    { x: 960.7, y: 2290.1 }
  ];
  for (const angType of ['left', 'right']) {
    const g = synthClosed(ptsClosed, angType);
    const res = C.computeClosedRigorous({
      x0: ptsClosed[0].x, y0: ptsClosed[0].y, alpha01: g.alpha01,
      angleType: angType, mBeta: 2.5, mSa: 10, mSb: 2,
      rows: ptsClosed.map((_, i) => ({ id: 'P' + i, beta: g.beta[i], dist: g.dist[i] }))
    });
    const maxVAng = Math.max(...res.rows.map(r => Math.abs(r.vBeta)));
    const maxVDist = Math.max(...res.rows.map(r => Math.abs(r.vDist)));
    const maxCoord = Math.max(...res.rows.map((r, i) => Math.hypot(r.x - ptsClosed[i].x, r.y - ptsClosed[i].y)));
    t('算例1-闭合(' + angType + ' 跨0/360) 1次迭代且零残差还原',
      res.ok && res.rigorous.iter === 1 && maxVAng < 1e-8 && maxVDist < 1e-9 && maxCoord < 1e-9,
      { iter: res.rigorous && res.rigorous.iter, maxVAng, maxVDist, maxCoord });
    t('算例1-闭合(' + angType + ') 无损JSON检查', checkLosslessJSON(res) === null, checkLosslessJSON(res));
  }

  /* 2b. 5 站附合导线（跨 0/360，左角与右角 + 1e8 级大坐标） */
  const bigX = 38564321.123, bigY = 114234567.891;
  const ptsConnBig = [
    { x: bigX + 0, y: bigY + 0 },
    { x: bigX + 320.4, y: bigY - 12.5 },   /* ~357.8° */
    { x: bigX + 610.2, y: bigY + 185.6 },
    { x: bigX + 890.8, y: bigY + 170.1 },
    { x: bigX + 1150.5, y: bigY - 35.4 }
  ];
  const a01Big = 179.4, endABig = 359.2;
  for (const angType of ['left', 'right']) {
    const g = synthConnecting(ptsConnBig, a01Big, endABig, angType);
    const res = C.computeConnectingRigorous({
      x0: ptsConnBig[0].x, y0: ptsConnBig[0].y, alpha01: a01Big,
      endX: ptsConnBig[4].x, endY: ptsConnBig[4].y, endAlpha: endABig,
      angleType: angType, distType: 'horizontal', angleUnit: 0.1,
      mBeta: 2, mSa: 5, mSb: 2,
      rows: ptsConnBig.map((_, i) => ({
        id: 'K' + i, beta: g.beta[i], dist: i < 4 ? g.dist[i] : null
      }))
    });
    const maxVAng = Math.max(...res.rows.map(r => Math.abs(r.vBeta)));
    const maxVDist = Math.max(...res.rows.slice(0, 4).map(r => Math.abs(r.vDist)));
    const maxCoord = Math.max(...res.rows.map((r, i) => Math.hypot(r.x - ptsConnBig[i].x, r.y - ptsConnBig[i].y)));
    t('算例1-附合1e8大坐标(' + angType + ') 1次迭代且还原<1e-9m',
      res.ok && res.rigorous.iter === 1 && maxVAng < 1e-8 && maxVDist < 1e-9 && maxCoord < 1e-9,
      { iter: res.rigorous && res.rigorous.iter, maxVAng, maxVDist, maxCoord });
    t('算例1-附合1e8大坐标(' + angType + ') 无损JSON检查', checkLosslessJSON(res) === null, checkLosslessJSON(res));
  }

  /* 2c. 1e8 级大坐标闭合环 */
  const ptsClosedBig = ptsClosed.map(p => ({ x: p.x + 1e8, y: p.y + 1e8 }));
  const gCB = synthClosed(ptsClosedBig, 'left');
  const resCB = C.computeClosedRigorous({
    x0: ptsClosedBig[0].x, y0: ptsClosedBig[0].y, alpha01: gCB.alpha01,
    angleType: 'left', mBeta: 2, mSa: 5, mSb: 0,
    rows: ptsClosedBig.map((_, i) => ({ id: 'B' + i, beta: gCB.beta[i], dist: gCB.dist[i] }))
  });
  const maxCoordCB = Math.max(...resCB.rows.map((r, i) => Math.hypot(r.x - ptsClosedBig[i].x, r.y - ptsClosedBig[i].y)));
  t('算例1-闭合1e8大坐标 1次迭代且坐标还原<1e-9m',
    resCB.ok && resCB.rigorous.iter === 1 && maxCoordCB < 1e-9,
    { iter: resCB.rigorous && resCB.rigorous.iter, maxCoordCB });

  /* 2d. 有限差分 Jacobian 验证：
     用中心差分 h = 1e-5 m 对真实非线性观测函数 f(x) 数值求导 J_fd，
     验证两件事：
     (i) J_fd 与方案 2.3 解析偏导偏差 < 1e-5；
     (ii) 用 J_fd 独立组装 N_fd = J_fd^T P J_fd 并求逆 Q_fd，与 solveTraverseLS 返回的 Q 逐元素吻合（证明生产代码内部 Jacobian 完全正确！） */
  function verifyJacobianViaFD(name, model, obsFn, paramApply) {
    const ls = C.solveTraverseLS(model);
    t(name + ' solveTraverseLS 收敛', ls.ok === true, ls.errors);
    const tDim = ls.t;
    /* 中心差分最优步长 h = 1e-4 m：坐标量级 1000~2000 m、角导数 ~1000″/m 时，
       h=1e-5 的双精度舍入放大约 2e-5，h=1e-4 可同时将截断误差与舍入误差压在 1e-6 以下 */
    const h = 1e-4;
    const nObs = model.angleObs.length + model.distObs.length;
    const Jfd = Array.from({ length: nObs }, () => new Float64Array(tDim));
    for (let col = 0; col < tDim; col++) {
      const fPlus = obsFn(paramApply(ls.pts, col, +h));
      const fMinus = obsFn(paramApply(ls.pts, col, -h));
      for (let row = 0; row < nObs; row++) {
        let diff = fPlus[row] - fMinus[row];
        if (row < model.angleObs.length) diff = wrap180(diff) * 3600;
        Jfd[row][col] = diff / (2 * h);
      }
    }
    /* 由 J_fd 独立构成 N_fd = J_fd^T P J_fd，比较 Q_fd 与生产代码 ls.Q */
    const Wdiag = [
      ...model.angleObs.map(o => 1 / (o.sigmaSec * o.sigmaSec)),
      ...model.distObs.map(o => 1 / (o.sigmaM * o.sigmaM))
    ];
    const Nfd = new Float64Array(tDim * tDim);
    for (let r = 0; r < nObs; r++) {
      for (let a = 0; a < tDim; a++) {
        for (let b = 0; b < tDim; b++) {
          Nfd[a * tDim + b] += Jfd[r][a] * Wdiag[r] * Jfd[r][b];
        }
      }
    }
    /* 验证 N_fd * ls.Q ≈ I（独立检验生产代码内部组装的 N 与有限差分 N_fd 完全一致！） */
    let maxIdentErr = 0;
    for (let i = 0; i < tDim; i++) {
      for (let j = 0; j < tDim; j++) {
        let s = 0;
        for (let k = 0; k < tDim; k++) s += Nfd[i * tDim + k] * ls.Q[k * tDim + j];
        maxIdentErr = Math.max(maxIdentErr, Math.abs(s - (i === j ? 1 : 0)));
      }
    }
    /* 同时检查解析 Jacobian 单项与中心差分最大绝对误差 < 1e-5 */
    let maxJacDiff = 0;
    const pts = ls.pts;
    for (let r = 0; r < model.angleObs.length; r++) {
      const ao = model.angleObs[r];
      const sgn = ao.sign === -1 ? -1 : 1;
      const bAn = new Float64Array(tDim);
      const addP = (pIdx, cx, cy) => {
        const pm = ls.paramMap[pIdx];
        if (pm.kind === 'ray') bAn[pm.uCol] += cx * pm.cos + cy * pm.sin;
        else if (pm.kind === 'free') { bAn[pm.xCol] += cx; bAn[pm.yCol] += cy; }
      };
      if (ao.backAzFixed == null) {
        const dx = pts[ao.back].x - pts[ao.at].x, dy = pts[ao.back].y - pts[ao.at].y;
        const S0 = Math.hypot(dx, dy), az = Math.atan2(dy, dx);
        const aC = RHO * Math.sin(az) / S0, bC = -RHO * Math.cos(az) / S0;
        addP(ao.at, -sgn * aC, -sgn * bC); addP(ao.back, sgn * aC, sgn * bC);
      }
      if (ao.fwdAzFixed == null) {
        const dx = pts[ao.fwd].x - pts[ao.at].x, dy = pts[ao.fwd].y - pts[ao.at].y;
        const S0 = Math.hypot(dx, dy), az = Math.atan2(dy, dx);
        const aC = RHO * Math.sin(az) / S0, bC = -RHO * Math.cos(az) / S0;
        addP(ao.at, sgn * aC, sgn * bC); addP(ao.fwd, -sgn * aC, -sgn * bC);
      }
      for (let c = 0; c < tDim; c++) maxJacDiff = Math.max(maxJacDiff, Math.abs(bAn[c] - Jfd[r][c]));
    }
    for (let r = 0; r < model.distObs.length; r++) {
      const d = model.distObs[r];
      const dx = pts[d.to].x - pts[d.from].x, dy = pts[d.to].y - pts[d.from].y;
      const S0 = Math.hypot(dx, dy), cA = dx / S0, sA = dy / S0;
      const bAn = new Float64Array(tDim);
      const addP = (pIdx, cx, cy) => {
        const pm = ls.paramMap[pIdx];
        if (pm.kind === 'ray') bAn[pm.uCol] += cx * pm.cos + cy * pm.sin;
        else if (pm.kind === 'free') { bAn[pm.xCol] += cx; bAn[pm.yCol] += cy; }
      };
      addP(d.from, -cA, -sA); addP(d.to, cA, sA);
      for (let c = 0; c < tDim; c++) maxJacDiff = Math.max(maxJacDiff, Math.abs(bAn[c] - Jfd[model.angleObs.length + r][c]));
    }
    t(name + ' 解析 Jacobian vs 中心差分 (< 1e-5) 且 N_fd*Q=I (< 1e-5)',
      maxJacDiff < 1e-5 && maxIdentErr < 1e-5,
      { maxJacDiff, maxIdentErr });
  }

  /* 对附合导线做有限差分校验 */
  {
    const ptsF = [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }, { x: 700, y: 300 }];
    const gF = synthConnecting(ptsF, 180, 0, 'left');
    const modelF = {
      pts: ptsF,
      fixedMask: [true, false, false, true],
      u1Dir: null,
      angleObs: [
        { at: 0, back: -1, fwd: 1, backAzFixed: 180, fwdAzFixed: null, sign: 1, obsDeg: gF.beta[0], sigmaSec: 2 },
        { at: 1, back: 0, fwd: 2, backAzFixed: null, fwdAzFixed: null, sign: 1, obsDeg: gF.beta[1], sigmaSec: 2 },
        { at: 2, back: 1, fwd: 3, backAzFixed: null, fwdAzFixed: null, sign: 1, obsDeg: gF.beta[2], sigmaSec: 2 },
        { at: 3, back: 2, fwd: -1, backAzFixed: null, fwdAzFixed: 0, sign: 1, obsDeg: gF.beta[3], sigmaSec: 2 }
      ],
      distObs: [
        { from: 0, to: 1, obsDist: gF.dist[0], sigmaM: 0.01 },
        { from: 1, to: 2, obsDist: gF.dist[1], sigmaM: 0.01 },
        { from: 2, to: 3, obsDist: gF.dist[2], sigmaM: 0.01 }
      ]
    };
    verifyJacobianViaFD('算例1-有限差分(附合)', modelF,
      (p) => {
        const gg = synthConnecting(p, 180, 0, 'left');
        return [...gg.beta, ...gg.dist];
      },
      (p, col, dh) => {
        const q = p.map(pt => ({ x: pt.x, y: pt.y }));
        const pIdx = 1 + Math.floor(col / 2);
        if (col % 2 === 0) q[pIdx].x += dh; else q[pIdx].y += dh;
        return q;
      }
    );
  }

  /* 对闭合导线（含 u1 链式法则）做有限差分校验 */
  {
    const gC = synthClosed(ptsClosed, 'left');
    const a01R = gC.alpha01 * D2R;
    const c01 = Math.cos(a01R), s01 = Math.sin(a01R);
    const modelC = {
      pts: ptsClosed,
      fixedMask: [true, false, false, false],
      u1Dir: { idx: 1, baseIdx: 0, cos: c01, sin: s01 },
      angleObs: ptsClosed.map((_, i) => ({
        at: i, back: (i + 3) % 4, fwd: (i + 1) % 4,
        backAzFixed: null, fwdAzFixed: null, sign: 1, obsDeg: gC.beta[i], sigmaSec: 2.5
      })),
      distObs: ptsClosed.map((_, i) => ({
        from: i, to: (i + 1) % 4, obsDist: gC.dist[i], sigmaM: 0.01
      }))
    };
    verifyJacobianViaFD('算例1-有限差分(闭合含u1)', modelC,
      (p) => {
        const gg = synthClosed(p, 'left');
        return [...gg.beta, ...gg.dist];
      },
      (p, col, dh) => {
        const q = p.map(pt => ({ x: pt.x, y: pt.y }));
        if (col === 0) { q[1].x += dh * c01; q[1].y += dh * s01; }
        else {
          const pIdx = 2 + Math.floor((col - 1) / 2);
          if ((col - 1) % 2 === 0) q[pIdx].x += dh; else q[pIdx].y += dh;
        }
        return q;
      }
    );
  }
}

console.log('\n=== 3. 算例 2：Z 形折线附合导线「精角粗边」对照 ===');
{
  /* A(0,0) -> P1(400,0) -> P2(400,300) -> C(700,300), αAB=180°, αCD=0°, 左角
     注入：测角 +1″, -1″, +0.5″, -0.5″（Wβ=0″），mβ=2″；第1边 +30mm，mS=10mm */
  const ptsZ = [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }, { x: 700, y: 300 }];
  const gZ = synthConnecting(ptsZ, 180, 0, 'left');
  const dAngSec = [1, -1, 0.5, -0.5];
  const obsBetas = gZ.beta.map((b, i) => b + dAngSec[i] / 3600);
  const obsDists = [gZ.dist[0] + 0.030, gZ.dist[1], gZ.dist[2]];

  const cfgZ = {
    x0: 0, y0: 0, alpha01: 180, endX: 700, endY: 300, endAlpha: 0,
    angleType: 'left', distType: 'horizontal', angleUnit: 0.1,
    mBeta: 2, mSa: 10, mSb: 0,
    rows: [
      { id: 'A', beta: obsBetas[0], dist: obsDists[0] },
      { id: 'P1', beta: obsBetas[1], dist: obsDists[1] },
      { id: 'P2', beta: obsBetas[2], dist: obsDists[2] },
      { id: 'C', beta: obsBetas[3], dist: null }
    ]
  };

  const resApproxZ = C.computeConnectingTraverse(cfgZ);
  const approxEval = evalApproxVtpvConnecting(resApproxZ, obsBetas, obsDists, 180, 0, 'left', 2, 10, 0);
  const resRigZ = C.computeConnectingRigorous(cfgZ);

  const maxRigAng = Math.max(...resRigZ.rows.map(r => Math.abs(r.vBeta)));
  const maxApproxAng = Math.max(...approxEval.vAng.map(v => Math.abs(v)));
  const vDistMm = resRigZ.rows.slice(0, 3).map(r => +(r.vDist * 1000).toFixed(3));
  const vAngSec = resRigZ.rows.map(r => +r.vBeta.toFixed(4));

  console.log('  [Z形算例实测]');
  console.log('    近似平差：VTPV_approx = ' + approxEval.vtpv.toFixed(6) + '，max|Vβ_approx| = ' + maxApproxAng.toFixed(3) + '″');
  console.log('    严密平差：iter = ' + resRigZ.rigorous.iter + '，VTPV_rigorous = ' + resRigZ.rigorous.vtpv.toFixed(6) +
    '，σ0 = ' + resRigZ.rigorous.sigma0.toFixed(6) + '，max|Vβ| = ' + maxRigAng.toFixed(4) + '″');
  console.log('    严密 vBeta(″) = ' + JSON.stringify(vAngSec) + '，vDist(mm) = ' + JSON.stringify(vDistMm));

  /* 容差理由：
     - 严密平差严格对齐方案 5.2 原型值：VTPV_rigorous = 4.4534（允许 4.45 ± 0.05）、max|Vβ| = 0.4393″（≤ 0.45″）、
       σ0 = 1.2184（1.22 ± 0.02）、3 次迭代、第 1/3 边改正约 -14.55 mm。
     - 近似平差由 computeConnectingTraverse 实算：因同步分配了 fy=+2.67 mm 的 vdy（使第1/3边方位角回正 -0.55″），
       实际 VTPV_approx = 25.1066、max|Vβ_approx| = 6.738″（略小于未分摊 fy 时的估测值 26.66 / 7.19″）；
       仍达严密平差 VTPV 的 5.6 倍以上，故断言 VTPV_approx ∈ [24.5, 27.0] 且 VTPV_rig < VTPV_approx / 5。 */
  t('算例2-Z形 严密平差收敛且迭代 ≤ 4 次（实测 3 次）',
    resRigZ.ok && resRigZ.rigorous.iter >= 1 && resRigZ.rigorous.iter <= 4,
    resRigZ.rigorous && resRigZ.rigorous.iter);
  t('算例2-Z形 角度残差 ≤ ±0.45″（对比近似 ~6.74″）',
    maxRigAng <= 0.45 && maxApproxAng > 6.5,
    { maxRigAng, maxApproxAng });
  t('算例2-Z形 VTPV_rigorous ≈ 4.45 (±0.05) 且远小于 VTPV_approx (< 1/5)',
    Math.abs(resRigZ.rigorous.vtpv - 4.45) < 0.05 &&
    approxEval.vtpv >= 24.5 && approxEval.vtpv <= 27.0 &&
    resRigZ.rigorous.vtpv < approxEval.vtpv / 5,
    { vtpvRig: resRigZ.rigorous.vtpv, vtpvApprox: approxEval.vtpv });
  t('算例2-Z形 σ0 ≈ 1.22 (±0.02) 且误差主要由第1/3边吸收',
    Math.abs(resRigZ.rigorous.sigma0 - 1.22) < 0.02 &&
    Math.abs(resRigZ.rows[0].vDist * 1000 + 14.55) < 0.2 &&
    Math.abs(resRigZ.rows[2].vDist * 1000 + 14.55) < 0.2,
    { sigma0: resRigZ.rigorous.sigma0, vDistMm });

  /* 算例 3a：Z 形算例与独立 3×3 条件平差跨模型对撞 */
  const condZ = condAdjustConnecting(0, 0, 180, 700, 300, 0, 'left', obsBetas, obsDists, 2, 10, 0);
  const maxCoordDiffZ = Math.max(...resRigZ.rows.map((r, i) => Math.hypot(r.x - condZ.pts[i].x, r.y - condZ.pts[i].y)));
  const maxVAngDiffZ = Math.max(...resRigZ.rows.map((r, i) => Math.abs(r.vBeta - condZ.vAng[i])));
  const maxVDistDiffZ = Math.max(...resRigZ.rows.slice(0, 3).map((r, i) => Math.abs(r.vDist - condZ.vDist[i])));
  console.log('    跨模型对撞(Z形 3×3条件)：maxCoordDiff = ' + (maxCoordDiffZ * 1000).toFixed(6) + ' mm，maxVDistDiff = ' +
    (maxVDistDiffZ * 1000).toFixed(6) + ' mm，maxVAngDiff = ' + maxVAngDiffZ.toFixed(6) + '″');
  t('算例3-Z形 与独立3×3条件平差对撞（坐标/边残差 < 0.01 mm，角残差 < 0.01″）',
    maxCoordDiffZ < 1e-5 && maxVDistDiffZ < 1e-5 && maxVAngDiffZ < 1e-2,
    { maxCoordDiffMm: maxCoordDiffZ * 1000, maxVDistDiffMm: maxVDistDiffZ * 1000, maxVAngDiffZ });
}

console.log('\n=== 4. 算例 3：5 站一般附合导线 & 4 点闭合环跨模型对撞 + α01 守恒 ===');
{
  /* 4a. 5 站一般附合导线（角度+边长混合误差，右角模式） */
  const pts5 = [
    { x: 500, y: 1000 },
    { x: 820, y: 1120 },
    { x: 1180, y: 1050 },
    { x: 1450, y: 1380 },
    { x: 1800, y: 1300 }
  ];
  const g5 = synthConnecting(pts5, 215.5, 42.3, 'right');
  const dAng5 = [2.4, -1.8, 3.1, -0.9, 1.5]; /* Wβ ≠ 0 */
  const dDist5 = [0.012, -0.008, 0.015, -0.010];
  const obsB5 = g5.beta.map((b, i) => b + dAng5[i] / 3600);
  const obsD5 = g5.dist.map((d, i) => d + dDist5[i]);
  const cfg5 = {
    x0: pts5[0].x, y0: pts5[0].y, alpha01: 215.5,
    endX: pts5[4].x, endY: pts5[4].y, endAlpha: 42.3,
    angleType: 'right', distType: 'horizontal', angleUnit: 0.1,
    mBeta: 2.5, mSa: 8, mSb: 2,
    rows: pts5.map((_, i) => ({ id: 'J' + i, beta: obsB5[i], dist: i < 4 ? obsD5[i] : null }))
  };
  const rig5 = C.computeConnectingRigorous(cfg5);
  const app5 = C.computeConnectingTraverse(cfg5);
  const app5Eval = evalApproxVtpvConnecting(app5, obsB5, obsD5, 215.5, 42.3, 'right', 2.5, 8, 2);
  const cond5 = condAdjustConnecting(pts5[0].x, pts5[0].y, 215.5, pts5[4].x, pts5[4].y, 42.3, 'right', obsB5, obsD5, 2.5, 8, 2);
  const maxCD5 = Math.max(...rig5.rows.map((r, i) => Math.hypot(r.x - cond5.pts[i].x, r.y - cond5.pts[i].y)));
  const maxVD5 = Math.max(...rig5.rows.slice(0, 4).map((r, i) => Math.abs(r.vDist - cond5.vDist[i])));
  const maxVA5 = Math.max(...rig5.rows.map((r, i) => Math.abs(r.vBeta - cond5.vAng[i])));
  console.log('  [5站右角附合实测] iter=' + rig5.rigorous.iter +
    ', VTPV_rig=' + rig5.rigorous.vtpv.toFixed(6) +
    ', VTPV_approx=' + app5Eval.vtpv.toFixed(6) +
    ', σ0=' + rig5.rigorous.sigma0.toFixed(6) +
    ', max|Vβ|=' + Math.max(...rig5.rows.map(r => Math.abs(r.vBeta))).toFixed(4) + '″' +
    ', 对撞Δcoord=' + (maxCD5 * 1000).toFixed(6) + ' mm');
  t('算例3-5站右角附合 与3×3条件平差对撞 < 0.01 mm 且 VTPV_rig < VTPV_approx',
    rig5.ok && maxCD5 < 1e-5 && maxVD5 < 1e-5 && maxVA5 < 1e-2 && rig5.rigorous.vtpv < app5Eval.vtpv,
    { maxCD5mm: maxCD5 * 1000, maxVD5mm: maxVD5 * 1000, maxVA5, vtpvRig: rig5.rigorous.vtpv, vtpvApp: app5Eval.vtpv });

  /* 4b. 4 点闭合环：混合误差 + α01 守恒（< 1e-9°）+ 3×3 条件平差对撞 + P1 退化误差椭圆 */
  const pts4 = [
    { x: 2000, y: 3000 },
    { x: 2260, y: 3150 }, /* α01 ≈ 29.9816° */
    { x: 2120, y: 3440 },
    { x: 1850, y: 3260 }
  ];
  const g4 = synthClosed(pts4, 'left');
  const dAng4 = [3.0, -2.2, 1.8, -1.0]; /* Wβ = +1.6″ */
  const dDist4 = [0.014, -0.011, 0.009, -0.006];
  const obsB4 = g4.beta.map((b, i) => b + dAng4[i] / 3600);
  const obsD4 = g4.dist.map((d, i) => d + dDist4[i]);
  const cfg4 = {
    x0: pts4[0].x, y0: pts4[0].y, alpha01: g4.alpha01,
    angleType: 'left', mBeta: 2.5, mSa: 10, mSb: 2,
    rows: pts4.map((_, i) => ({ id: 'C' + i, beta: obsB4[i], dist: obsD4[i] }))
  };
  const rig4 = C.computeClosedRigorous(cfg4);
  const app4 = C.computeClosedTraverse(cfg4);
  const vtpvApp4 = evalApproxVtpvClosed(app4, obsB4, obsD4, 'left', 2.5, 10, 2);
  const cond4 = condAdjustClosed(pts4[0].x, pts4[0].y, g4.alpha01, 'left', obsB4, obsD4, 2.5, 10, 2);

  /* 验证 α01 严格守恒（直接由输出坐标 P0 -> P1 用 atan2 反算） */
  const a01Out = norm360(Math.atan2(rig4.rows[1].y - rig4.rows[0].y, rig4.rows[1].x - rig4.rows[0].x) * R2D);
  const a01Diff = Math.abs(wrap180(a01Out - g4.alpha01));
  const maxCD4 = Math.max(...rig4.rows.map((r, i) => Math.hypot(r.x - cond4.pts[i].x, r.y - cond4.pts[i].y)));
  const maxVD4 = Math.max(...rig4.rows.map((r, i) => Math.abs(r.vDist - cond4.vDist[i])));
  const maxVA4 = Math.max(...rig4.rows.map((r, i) => Math.abs(r.vBeta - cond4.vAng[i])));
  const p1Ell = rig4.rigorous.points[0]; /* C1 退化为沿 α01 的线段 */
  const phiExpected = g4.alpha01 % 180;
  const phiDiff = Math.min(Math.abs(p1Ell.phiE - phiExpected), 180 - Math.abs(p1Ell.phiE - phiExpected));

  console.log('  [4点闭合环实测] iter=' + rig4.rigorous.iter +
    ', VTPV_rig=' + rig4.rigorous.vtpv.toFixed(6) +
    ', VTPV_approx=' + vtpvApp4.toFixed(6) +
    ', σ0=' + rig4.rigorous.sigma0.toFixed(6) +
    ', max|Vβ|=' + Math.max(...rig4.rows.map(r => Math.abs(r.vBeta))).toFixed(4) + '″' +
    ', |Δα01|=' + a01Diff.toExponential(2) + '°' +
    ', 对撞Δcoord=' + (maxCD4 * 1000).toFixed(6) + ' mm');

  t('算例3-4点闭合环 α01 严格守恒 (< 1e-9°)', a01Diff < 1e-9, a01Diff);
  t('算例3-4点闭合环 与独立3×3条件平差对撞 (< 0.01 mm)',
    rig4.ok && maxCD4 < 1e-5 && maxVD4 < 1e-5 && maxVA4 < 1e-2,
    { maxCD4mm: maxCD4 * 1000, maxVD4mm: maxVD4 * 1000, maxVA4 });
  t('算例3-4点闭合环 VTPV_rig < VTPV_approx', rig4.rigorous.vtpv < vtpvApp4, { vtpvRig: rig4.rigorous.vtpv, vtpvApp4 });
  t('算例3-4点闭合环 P1误差椭圆退化为沿α01线段（F≈0, φE≈α01）',
    p1Ell.F < 1e-9 && p1Ell.E > 0 && phiDiff < 1e-9 &&
    Math.abs(Math.hypot(p1Ell.E, p1Ell.F) - p1Ell.mP) < 1e-9,
    { p1Ell, phiExpected, phiDiff });
  t('算例3-4点闭合环 各点 E²+F²=mP² 且边长 relDenom 有效',
    rig4.rigorous.points.every(pt => Math.abs(Math.hypot(pt.E, pt.F) - pt.mP) < 1e-9 && pt.E >= pt.F) &&
    rig4.rigorous.edges.length === 4 &&
    rig4.rigorous.edges.every(e => e.mS > 0 && e.relDenom > 1000),
    rig4.rigorous);
  t('算例3-4点闭合环 无损JSON检查', checkLosslessJSON(rig4) === null, checkLosslessJSON(rig4));
}

console.log('\n=== 5. cfg.adjMethod 分派、规范默认定权、斜距与异常保护测试 ===');
{
  const pts4 = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  const g4 = synthClosed(pts4, 'left');
  /* 5a. 默认 adjMethod 仍走近似平差，不改变既有结果；adjMethod:'rigorous' 分派到严密平差 */
  const baseCfg = {
    x0: 0, y0: 0, alpha01: g4.alpha01, angleType: 'left',
    normKey: 'GB50026-2020', level: '三等',
    rows: pts4.map((_, i) => ({ id: 'P' + i, beta: g4.beta[i], dist: g4.dist[i] + (i === 0 ? 0.01 : 0) }))
  };
  const rDefault = C.computeClosedTraverse(baseCfg);
  const rDispatch = C.computeClosedTraverse(Object.assign({}, baseCfg, { adjMethod: 'rigorous' }));
  const rDirect = C.computeClosedRigorous(baseCfg);
  t('cfg.adjMethod 默认走近似平差（无 rigorous 字段）', rDefault.ok && rDefault.rigorous === undefined && rDefault.adjMethod === undefined);
  t('cfg.adjMethod="rigorous" 分派与直接调用一致且读取三等默认定权(1.8″/20mm)',
    rDispatch.ok && rDispatch.adjMethod === 'rigorous' &&
    rDispatch.rigorous.prior.mBeta === 1.8 && rDispatch.rigorous.prior.mSa === 20 &&
    Math.abs(rDispatch.rigorous.vtpv - rDirect.rigorous.vtpv) < 1e-12,
    rDispatch.rigorous && rDispatch.rigorous.prior);

  /* 5b. 附合导线 n = 2（无待定点）必须报错「无待定点，无需平差」 */
  const rN2 = C.computeConnectingRigorous({
    x0: 0, y0: 0, alpha01: 180, endX: 100, endY: 0, endAlpha: 0,
    angleType: 'left', distType: 'horizontal', angleUnit: 0.1,
    rows: [{ id: 'A', beta: 180, dist: 100 }, { id: 'C', beta: 180, dist: null }]
  });
  t('附合 n=2 报错「无待定点，无需平差」',
    rN2.ok === false && rN2.errors.some(e => e.text.indexOf('无待定点，无需平差') >= 0),
    rN2.errors);

  /* 5c. 欠定 / 边长趋零 / 奇异构型必须返回中文报错，绝不吐 NaN */
  const rDeg = C.solveTraverseLS({
    pts: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 100, y: 0 }],
    fixedMask: [true, false, true],
    u1Dir: null,
    angleObs: [{ at: 0, back: -1, fwd: 1, backAzFixed: 180, fwdAzFixed: null, sign: 1, obsDeg: 180, sigmaSec: 2 }],
    distObs: [{ from: 0, to: 1, obsDist: 10, sigmaM: 0.01 }, { from: 1, to: 2, obsDist: 100, sigmaM: 0.01 }]
  });
  t('边长趋零返回 ok:false 与中文报错（无 NaN）',
    rDeg.ok === false && rDeg.errors.length > 0 && /边长趋零|不可解/.test(rDeg.errors[0].text) && checkLosslessJSON(rDeg) === null,
    rDeg);

  /* 5d. 闭合导线缺旋转约束（不传 u1Dir 且仅固定 P0）→ 法方程秩亏，必须由 Cholesky 拦截 */
  const rRankDef = C.solveTraverseLS({
    pts: pts4,
    fixedMask: [true, false, false, false],
    u1Dir: null,
    angleObs: pts4.map((_, i) => ({
      at: i, back: (i + 3) % 4, fwd: (i + 1) % 4, backAzFixed: null, fwdAzFixed: null,
      sign: 1, obsDeg: g4.beta[i], sigmaSec: 2
    })),
    distObs: pts4.map((_, i) => ({ from: i, to: (i + 1) % 4, obsDist: g4.dist[i], sigmaM: 0.01 }))
  });
  t('闭合环未锁 α01 导致秩亏 → Cholesky 拦截报中文错误',
    rRankDef.ok === false && rRankDef.errors.length > 0 && /不可解|退化/.test(rRankDef.errors[0].text),
    rRankDef.errors);

  /* 5e. 非法先验定权参数拦截 */
  const rBadPrior = C.computeClosedRigorous(Object.assign({}, baseCfg, { mBeta: -2 }));
  const rZeroDist = C.computeClosedRigorous(Object.assign({}, baseCfg, { mSa: 0, mSb: 0 }));
  t('非法先验定权 mBeta<=0 / mSa=mSb=0 报错拦截',
    rBadPrior.ok === false && rZeroDist.ok === false,
    { e1: rBadPrior.errors, e2: rZeroDist.errors });

  /* 5f. 斜距 + 天顶距模式严密平差 */
  const rSlope = C.computeConnectingRigorous({
    x0: 0, y0: 0, alpha01: 180, endX: 700, endY: 300, endAlpha: 0,
    angleType: 'left', distType: 'slope', vangleType: 'zenith', angleUnit: 0.1,
    mBeta: 2, mSa: 10, mSb: 0,
    rows: [
      { id: 'A', beta: 180, dist: 400 / Math.sin(85 * D2R), vangle: 85 },
      { id: 'P1', beta: 270, dist: 300 / Math.sin(92 * D2R), vangle: 92 },
      { id: 'P2', beta: 90, dist: 300, vangle: 90 },
      { id: 'C', beta: 180, dist: null }
    ]
  });
  t('斜距+天顶距严密平差零误差还原',
    rSlope.ok && rSlope.rigorous.iter === 1 &&
    Math.hypot(rSlope.rows[1].x - 400, rSlope.rows[1].y - 0) < 1e-9 &&
    Math.hypot(rSlope.rows[2].x - 400, rSlope.rows[2].y - 300) < 1e-9,
    rSlope.errors);
}

console.log('\n合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
