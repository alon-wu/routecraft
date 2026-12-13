# 诊断码 API

诊断包含明确的码、严重程度、相关路径与修复提示。发生 error 时整次生成失败，不输出部分路由树；warning 允许继续生成，但可能忽略文件、字段或空节点。

## 诊断形状

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `code` | `string` | 例如 `E201` |
| `severity` | `'error' \| 'warning'` | 严重程度 |
| `rule` | 可选 `string` | 例如 `R03` |
| `message` | `string` | 具体原因 |
| `absPath` | 可选 `string` | 绝对路径 |
| `relPath` | 可选 `string` | 扫描根相对路径；error 消息带相关路径 |
| `hint` | 可选 `string` | 修复提示 |

控制台 / overlay 示例：

```text
[routecraft] E201 (R03) page 不能出现在分组目录
  File: src/routes/(auth)/page.tsx
  Hint: 将页面放到分组的子目录（例如 (auth)/login/page.tsx），或使用 index/page.tsx
```

## Error

| 码 | 规则 | 原因与处理 |
| --- | --- | --- |
| E101 | R02 | 非法目录名；使用五类目录的严格格式，或 exclude 辅助子树 |
| E102 | — | 兄弟目录仅大小写不同；重命名以跨文件系统一致 |
| E103 | R07 | 同槽位存在两个真实属性文件；保留一种精确文件名 |
| E104 | — | 目录或属性文件符号链接真实路径越出扫描根；修复链接，不靠 fs.allow 绕过 |
| E105 | — | 符号链接断链或无法解析；修复或排除 |
| E201 | R03 | 分组目录直接有 page；移到 index 或页面子目录 |
| E202 | R04 | page 与 layout 同目录；使用 layout + index/page |
| E203 | R05 | 通配目录有未排除子目录；通配必须是叶节点 |
| E204 | R06 | 索引目录有未排除子目录；索引必须是叶节点 |
| E301 | R08 | route.ts 与对应属性文件重复；只保留一个来源 |
| E302 | R09 | route.ts 包含禁止键；结构交给目录和属性文件 |
| E303 | R10 | route.ts 默认导出形状非法；使用对象字面量或 defineRoute({ ... })，不导出变量、spread 或工厂结果 |
| E304 | R11 | lazyOptions 键非法或值不是 boolean 字面量；只使用八个可 lazy 键 |
| E305 | R16 | route.ts.middleware 不是数组字面量；直接写 [first, second] |
| E307 | — | route.ts 没有 default export |
| E308 | R21 | id / caseSensitive / lazyOptions 结构字段不是字面量，或顶层计算属性无法静态确定 |
| E309 | — | route.ts 对象顶层键重复；删除重复定义 |
| E401 | R12 | 全树 ID 冲突；检查 route.ts.id 与 idGenerator |
| E402 | R13 | 有效 URL 段冲突，包含穿透分组后的同路径或不同名称动态兄弟 |
| E403 | R14 | 同一有效父 URL 空间存在多个 index |
| E404 | R15 | 同一有效父 URL 空间存在多个 splat |
| E500 | — | 内部不变式被破坏，例如生成了 element 家族；这是实现问题，不是可配置开关 |

不使用 E306；route.ts 的运行时执行错误由 Vite 模块加载错误呈现。计算顶层键若导致整份默认对象形状不可证明，也可能 E303；不要依赖动态键写配置。

## Warning

| 码 | 原因与处理 |
| --- | --- |
| W001 | 扫描根不存在或不是目录，导出 `[]`；检查 Vite root 与 routesFolder |
| W002 | exclude 试图排除扫描根，忽略该模式 |
| W003 | 目录符号链接循环；该链接占位不进入路由树 |
| W004 | 扫描文件节点超过 10,000，继续扫描；考虑缩小范围或 exclude |
| W005 | 扫描根为空，导出 `[]` |
| W006 | 空目录节点已删除；确认是否遗漏默认导出属性文件 |
| W007 | route.ts 未知键，忽略该键；检查拼写，不以未知键扩展模型 |
| W008 | index 没有 Component；如需可见默认页，添加 page.tsx |
| W009 | 有 children 的节点用了 page；合法，但建议 layout + index/page，并确认 Outlet |
| W010 | 静态兄弟段存在大小写差异；避免依赖默认大小写匹配差异 |
| W011 | lazyOptions 项为 true，但没有对应属性来源；忽略该项 |
| W013 | 最终 Vite root 与预计算值不同，已重算扫描根；检查其他插件对 root 的修改 |
| W014 | 重算后的扫描根不在最终 server.fs.allow 中，开发期可能 403；显式补齐并保留既有允许范围 |

没有 W012 的“无法静态分析但继续运行”路径。结构无法确定会报错，插件不会为了规避检查去执行 route.ts。

## 快速复现与修复

```text
# 反例 E202
src/routes/dashboard/layout.tsx
src/routes/dashboard/page.tsx
```

```text
# 正例
src/routes/dashboard/layout.tsx
src/routes/dashboard/index/page.tsx
```

同目录 loader 与 route.ts.loader 冲突不是文件优先；删除一个来源。`users/[id]` 与 `users/[slug]` 冲突不能靠改 ID 修复，必须调整 URL 结构。

开发失败时路由模块抛错，Manifest `ok: false`、`routes: []`；Devtools 显示当前文件树和错误，不回放旧路由树。修复后由下一次结果恢复。更多示例见[排障](../guide/troubleshooting.md)。
