const fs = require('fs');
const html = fs.readFileSync('tools/survey/支导线计算器.html', 'utf8');
eval(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1]);
const C = globalThis.TraverseCore;
const pts = JSON.parse(fs.readFileSync('tmp/survey-test/axis-a.json', 'utf8'));
const R2D = 180 / Math.PI;

// 找坐标跳跃点（距离 > 5 m 视为不连续）
const breaks = [];
for (let i = 0; i < pts.length - 1; i++) {
  const d = Math.hypot(pts[i+1].x - pts[i].x, pts[i+1].y - pts[i].y);
  if (d > 5) breaks.push({ i, d, m: pts[i].m });
}
console.log('坐标跳跃处: ' + breaks.length);
breaks.forEach(b => console.log('  段' + b.i + ' (里程 ' + b.m.toFixed(2) + ') 跳到 ' + b.d.toFixed(1) + ' m 外'));

// 分段
const bounds = [0];
breaks.forEach(b => bounds.push(b.i + 1));
bounds.push(pts.length);
console.log('\n共 ' + (bounds.length - 1) + ' 个连续区段');

function segRun(a, b, label, round) {
  const rows = [];
  for (let i = a; i < b - 1; i++) {
    const dX = pts[i+1].x - pts[i].x, dY = pts[i+1].y - pts[i].y;
    const az = (Math.atan2(dY, dX) * R2D + 360) % 360;
    const dist = Math.hypot(dX, dY);
    rows.push({
      id: String(i - a + 1),
      beta: round ? Math.round(az * 36000) / 10 / 3600 : az,
      dist: round ? Math.round(dist * 1000) / 1000 : dist
    });
  }
  if (!rows.length) return null;
  const res = C.computeTraverse({
    x0: pts[a].x, y0: pts[a].y, alpha0: rows[0].beta,
    angleMode: 'azimuth', angleType: 'left', distType: 'horiz', rows: rows
  });
  let maxD = 0, maxAt = 0, endD = 0;
  for (let k = 0; k < res.rows.length; k++) {
    const r = res.rows[k];
    if (r.bad || r.pending) continue;
    const t = pts[a + k + 1]; if (!t) continue;
    const d = Math.hypot(r.x - t.x, r.y - t.y);
    if (d > maxD) { maxD = d; maxAt = k + 1; }
    endD = d;
  }
  console.log('  ' + label + ': 里程 ' + pts[a].m.toFixed(1) + '~' + pts[b-1].m.toFixed(1) +
    ' (' + (pts[b-1].m - pts[a].m).toFixed(1) + ' m, ' + (b - a) + ' 点) → 最大 ' + (maxD*1000).toFixed(3) +
    ' mm / 末端 ' + (endD*1000).toFixed(3) + ' mm, 总长 ' + res.totalDist.toFixed(3));
  return { maxD, endD, total: res.totalDist };
}

console.log('\n【全精度】');
let t1 = 0;
for (let k = 0; k < bounds.length - 1; k++) {
  const o = segRun(bounds[k], bounds[k+1], '区段' + (k+1), false);
  if (o) t1 += o.total;
}
console.log('  合计实际长度 ' + t1.toFixed(3) + ' m');

console.log('\n【修约后 方位角0.1″ / 边长0.001m】');
let t2 = 0, worst = 0;
for (let k = 0; k < bounds.length - 1; k++) {
  const o = segRun(bounds[k], bounds[k+1], '区段' + (k+1), true);
  if (o) { t2 += o.total; if (o.maxD > worst) worst = o.maxD; }
}
console.log('  合计实际长度 ' + t2.toFixed(3) + ' m | 各区段最大偏差中的最大 ' + (worst*1000).toFixed(3) + ' mm');
