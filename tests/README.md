# 支导线计算器 · 回归测试

改完 `../支导线计算器.html` 后，从这里跑一遍。**全绿才算没改坏。**

## 怎么跑

```bash
NODE="C:/Users/24172/.dsh/dsh-runtimes/dsh-next-primary-runtime/dependencies/node/bin/node.exe"
cd <工作区根>
for f in tools/survey/tests/check-*.cjs; do echo "=== $f ==="; "$NODE" "$f"; done
```

## 每个测什么

| 文件 | 覆盖 |
|---|---|
| `check-core.cjs` | 核心计算：坐标回归（1150/2000）、限差基本判定、CJJ 措辞、适用前提 |
| `check-custom.cjs` | 用户自定义限值项（六种可测对象、阈值、空数据） |
| `check-fix.cjs` | 第二轮复审的 15 条修复（误报、假通过、补编） |
| `check-round.cjs` | 数值修约「四舍六入五看前」+ 浮点容差 |
| `check-azim.cjs` | 方位角输入模式 + 转角模式回归 |
| `check-fmtdms.cjs` | 度分秒显示精度（0.1″）+ 四种输入格式 |
| `check-angle.cjs` | 角度解析（空格/连写/符号/度分秒汉字） |
| `check-import.cjs` | 导入解析：表头认竖直角/天顶距列、列序、合计行、末站空边长、无表头兜底、疑似竖直角防护、端到端改平 |
| `check-export-vangle.cjs` | 导出用数据：结果行保留原始竖直读数（天顶距不被换算）、平距模式为空、多行不串行 |
| `check-dom.cjs` | 静态检查：`$()` 引用的 id 都存在、script 语法通过 |
| `verify-seg.cjs` | 真实设计轴线分段验算（**需要先准备数据**，见下） |

## verify-seg.cjs 的数据准备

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

- **xlsx 导出**：需要浏览器（Blob / URL.createObjectURL），只能手工点、用 Excel 或 openpyxl 验
- **xlsx / CSV 导入**：需要浏览器（DOMParser / FileReader），只能手工传文件验

这两项的手工验证记录见项目记忆。