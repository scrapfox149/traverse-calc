# 导线计算器 · 回归测试

改完 `../支导线计算器.html` 后，从这里跑一遍。**30 个 `check-*.cjs` 脚本全绿才算没改坏。**

## 怎么跑

```bash
NODE=node   # 用你本机的 Node（≥22）
cd <工作区根>
for f in tools/survey/tests/check-*.cjs; do echo "=== $f ==="; "$NODE" "$f"; done
```

## 每个测什么（30 个 `check-*.cjs`）

| 文件 | 规模 | 覆盖 |
|---|---|---|
| `check-core.cjs` | 13 项 | 支导线核心计算：坐标回归（1150/2000）、限差基本判定、CJJ/T 8 图根支导线 6.3.6 basis、适用前提 |
| `check-custom.cjs` | 8 项 | 用户自定义限值项（六种可测对象、阈值、空数据） |
| `check-fix.cjs` | 15 项 | 第二轮复审的 15 条修复（误报、假通过、补编） |
| `check-round.cjs` | 21 项 | 数值修约「四舍六入五看前」+ 浮点容差 |
| `check-azim.cjs` | 7 项 | 方位角输入模式 + 转角模式回归 |
| `check-fmtdms.cjs` | 8 项 | 度分秒显示精度（0.1″）+ 多种输入格式 |
| `check-angle.cjs` | 10 组 | 角度解析（空格 / 连写 / 符号 / 度分秒汉字 / 十进制度） |
| `check-closed.cjs` | 43 项 | 闭合导线：方形环左右角、角度扰动、亚秒取位、边长扰动、不规则五边形坐标反算、非法输入、限差判定、等长平局余数分配 |
| `check-connecting.cjs` | 24 项 | 附合导线：左右角零误差与 ±30″ 扰动、末站禁填边长、单行/中间空行断链、斜距天顶距改平与极值防护 |
| `check-connecting-right.cjs` | 16 项 | 10 站附合右角独立快照（atan2 反算造数、零误差还原 1e-6 m、不均等正负扰动对称校验） |
| `check-blind.cjs` | 27 项 | 盲测第一批：按「设计坐标 + 注入误差」独立校验闭合/附合 Wβ 与坐标 |
| `check-blind2.cjs` | 21 项 | 盲测第二批：跨 0/360、大坐标+边长悬殊、n=2、斜距俯角、极端转折角、中间断链 |
| `check-demo.cjs` | 20 项 | 界面「载入算例」三套加长算例（9 边支导线 / 10 点闭合环 / 10 站附合导线）回归 |
| `check-edge.cjs` | 19 项 | 边界与精度：跨 0/360、大坐标与 1e8 级坐标平移精度、n=2 附合、竖直角边界、零误差无 -0、0°/360° 掉头角 |
| `check-review.cjs` | 11 项 | v1.2.1 终审复审修复锁定（外角环 `theoryBeta`、附合限差、`Math.floor` 相对闭合差、附合 warnings、支导线天顶距与角度范围、末尾空行、内部负号等） |
| `check-import.cjs` | 28 项 | 导入解析：表头认竖直角/天顶距列、列序、合计行、末站空边长、导出表末列斜距回读、原始 ΔX/ΔY 列抗干扰识别与普通平距表修约噪声不漂移、无表头兜底、疑似竖直角防护、端到端改平 |
| `check-export-vangle.cjs` | 14 项 | 支导线导出数据：斜距结果行保留原始斜距（`slopeDist`）与原始竖直读数（竖直角/天顶距不被换算）及 cos/sin 可复算、平距模式为空、多行不串行、坏行不崩 |
| `check-export-loop-vangle.cjs` | 21 项 | 闭合/附合导出数据：斜距结果行保留原始斜距与竖直读数（含天顶距原值）及 cos/sin 可复算、附合末站无边置空、平距模式为空、多行不串行 |
| `check-instrument.cjs` | 37 项 | 常用仪器 10 款内置预设锁定 + 测距比例误差（`mS = a + b·D`）误差传算（原 27 项）+ 「我的仪器」校验与清洗（10 项） |
| `check-ui-instrument.cjs` | 39 项 | 零依赖 DOM 桩 UI 回归：`restoreInstrumentState`、`syncInstByInputs`、`buildExportRows`/CSV/XLSX 末列斜距与改平说明及可复算、附合末站空格、「我的仪器」三处持久化、K 统一 floor、m0 提示与唯一 footer |
| `check-rigorous.cjs` | 39 项 | 严密平差核心：独立反算/有限差分 Jacobian/3×3 条件平差对撞/Z形精角粗边 |
| `check-ui-rigorous.cjs` | 35 项 | **严密平差接界面**（小咪供稿）：控件显隐联动、跨模型独立 3×3 条件平差 Oracle 真值对撞（Z 形附合 / 四点矩形闭合平距+斜距）、σ0/点位中误差/误差椭圆行、近似模式零回归、先验 mβ/a/b 真参与定权与非法输入报错、xlsx/CSV/复制 TSV 同源、localStorage/工程文件持久化与旧存档回落 approx |
| `check-ui-rigorous-fixes.cjs` | 18 项 | **审阅四项边界修复回归**（鱼补）：严密成果表回读（xlsx 表尾 4 行不再误吸、平距 边长−vS/1000 还原原始观测、斜距仍读原始斜距、合计=显示边长列之和 999.9977）、附合 #endX/#endY/#endA0 改后立即重算并落 localStorage、工程快照逐点比对 x/y（篡改 P4.x 1.234m 报「点位差 P4 1234.000 mm」；近似↔严密互换抓出；各模式一致工程仍「完全一致」）、严密快照 dist 存 distAdj |
| `check-dom.cjs` | 静态检查 | `$()` 引用的 id 均存在、无重复 id、两段 `<script>` 语法检查、关键函数存在、UI 调 core 未重复传 `vangleType` |
| `check-ui-calcaz.cjs` | 31 项 | **反算并填入写回精度、文案防误填与同步渲染**：`calcAz` 写回 `#a0` 校验 dms 4 位小数秒 / dec 8 位小数回读误差、1 km 放大 ≤0.001 mm、0°/90°/180°/270°、359.999…° 进位归 0、秒位进位（21 项）；闭合导线 `.azbox` 文案（第 1 点 / 起始边方位角）与支/附合后视语义联动及报错/成功提示区分（7 项）；点击后同步渲染与挂起防抖 timer 清理（3 项） |
| `check-backcalc.cjs` | 43 项 | **反算列（GB 50026-2020 二、三级简化平差）**：核心 `backCalc` 另存 `alphaBack/distBack`、独立 atan2/hypot 核对、原 `alpha/dist` 不改、依据行开关、界面表与 xlsx 合计（31 项）；**平距反算成果表 CSV/XLSX 回读还原观测平距**（`hypot(ΔX,ΔY)`，含 `show6`、0.1 mm 元信息、附合末站留空、普通表/支导线/严密/斜距/无增量列零回归，12 项） |
| `check-demo-slope.cjs` | 34 项 | **算例入口按当前距离模式**（唯一 `#loadDemo`「载入算例」按 `#distType` 切换平距/斜距，无独立 `#loadDemoSlope`）：支导线 3 边竖直角（含 200 m / +60° → 100 m 与 -30° 俯角）+ 闭合 6 点环天顶距 + 附合 6 站 5 边天顶距三套合成算例 UI 载入、独立三角函数平距/闭合差/坐标真值核对、导出同源、3×2 套平距/斜距切换零回归、防抖 timer 清理、平距/斜距取消确认与异常模式兜底 |
| `check-cjjt8-support.cjs` | 36 项 | **CJJ/T 8-2011 图根支导线实盘校核**（`6.3.6 + 表 6.3.5`）：模板结构/basis/note、1:500/1:1000/1:2000 三比例尺边数上限 4、总长上限 450/900/1500（1/2）与最大边长上限 160/300/500 的 ok/超限两侧、`lenRatio` 动态文案（CJJ 1/2 vs GB/T 50308 1/3）、旧规范零回归、`overrides.maxSide` 覆盖与 `customs` 并存、UI 联动与斜距改平无浮点尾巴 |
| `check-print-result.cjs` | 24 项 | **只打印成果表 / 存 PDF**：`#resultCard` / `#printHead` / `#printTitle` 静态唯一、`#printPage` 文案与 PDF 提示、`@media print` 默认隔离（含 `Ctrl+P` 生效、A4 横向、表头重复、隐藏输入卡与 `#errBox` 空框/内部输入框）、标题/严密 `#errBox` 在点击打印与 `beforeprint`/`afterprint` 时自动切换与恢复 |
| `check-unoriented.cjs` | 42 项 | **无定向（r=1）与单端定向附合导线（r=2）**：3-4-5 直角折线（Helmert 精确还原 vs 排错 Bowditch）、旋转 45° 三边折线与直伸 +10′ 测角粗差盲区、单端定向 Z 形近似与严密（r=1/r=2 `vS`/`vβ`/`σ0`/`mP_prior`）真值对拍、左右角/斜距/10⁸ 大坐标/奇异与 180° 填反防护、U1 界面联动与常驻警示（无角度绿灯）、4 组合算例、导出/打印/localStorage/工程快照往返与旧存档零回归 |

## 单独脚本：`verify-seg.cjs`

`verify-seg.cjs` 用于**真实设计轴线分段验算**，不在上面的 `check-*.cjs` 通配内，需先自行准备轴线数据再手动运行。

它不依赖仓库里的数据，用之前先把设计轴线导成 JSON：

```python
import openpyxl, json
wb = openpyxl.load_workbook(r'<设计轴线.xlsx>', data_only=True, read_only=True)
ws = wb['A线轴线']
pts = [{'m': r[0], 'x': r[1], 'y': r[2]} for r in ws.iter_rows(min_row=2, values_only=True)
       if r[1] is not None and r[2] is not None]
json.dump(pts, open('tmp/axis.json', 'w'), ensure_ascii=False)
```

然后把它读的文件名改成 `tmp/axis.json` 即可。

**注意**：那条轴线有两处坐标跳跃（里程 7335.00、7500.45，各跳 2135 m），
脚本里已按 `> 5 m` 自动分段，不用手工处理。

## 已知不在这套测试里

- **xlsx 导出文件生成**：需要浏览器（Blob / URL.createObjectURL），只能手工点、用 Excel 或 openpyxl 验
- **xlsx / CSV 文件读取**：需要浏览器（DOMParser / FileReader），只能手工传文件验（纯表头识别与行映射逻辑已拆进 `check-import.cjs` 覆盖）

这两项的手工验证记录见项目记忆与 `CHANGELOG.md`。
