# RouteCraft 设计文档

| 项 | 值 |
| --- | --- |
| 文档版本 | 1.3.3 |
| 状态 | 实现依据（Normative） |
| 对应需求 | `docs/requirement.md` |
| 目标运行时 | Vite 插件（开发 + 生产构建） |
| 目标路由库 | react-router v8 数据路由（Data Mode） |
| 文档日期 | 2026-12-11 |

本文档是 RouteCraft 的**唯一实现规格**。实现、测试、文档站点与 Skill 均以本文为准。若与 `docs/requirement.md` 冲突，以需求原文的约定规则为准，并在实现前修订本文。

---

## 1. 引言

### 1.1 产品定位

RouteCraft 是面向 **Vite + React + react-router v8 数据路由** 的文件系统路由插件。开发者按约定组织 `src/routes`（可配置）下的目录与文件，插件在开发与构建阶段扫描该目录，生成符合 react-router v8 `RouteObject[]` 的路由表，并通过虚拟模块提供给应用。

插件不引入 Framework Mode（不依赖 `@react-router/dev`、不生成 `routes.ts` 配置 DSL），只服务 Data Mode：`createBrowserRouter` / `createHashRouter` / `createMemoryRouter` / `createStaticHandler`。

### 1.2 设计动机

react-router v8 数据路由以 `RouteObject` 树为中心，手工维护该树成本高、易与文件系统脱节。RouteCraft 用「目录即路由节点、文件即节点属性」把路由表变成目录结构的投影，使新增页面等于新增目录，并配套开发期可视化与 AI Skill，降低人工与 Agent 的使用门槛。

### 1.3 四个模块

| 模块 | 职责 | 运行时机 |
| --- | --- | --- |
| 核心模块 | 扫描、校验、生成 `RouteObject[]` 虚拟模块 | 开发 + 构建 |
| Devtools 模块 | 实时展示目录树、路由树、节点详情 | 仅 `command === 'serve'`，可关闭 |
| 文档模块 | 设计说明、安装与使用指南（开源项目级） | 发布物 / 站点 |
| Skill 模块 | 让 AI 编码代理正确使用本插件的约定 | 消费方项目的 Agent 环境 |

---

## 2. 设计目标与原则

### 2.1 目标

1. **正确性**：生成的对象必须是合法的 react-router v8 `IndexRouteObject | NonIndexRouteObject`，可直接传入 `createBrowserRouter`。
2. **确定性**：同一文件系统状态必须得到字节级稳定的生成代码（排序、id、import 顺序固定）。
3. **失败可见**：违反约定必须在 Vite overlay / 构建错误中给出带路径与规则编号的诊断，禁止静默丢路由。
4. **开发体验**：目录变更自动更新路由表；组件文件内容变更走 Vite 正常 HMR；Devtools 可关闭。
5. **生产可用**：`route.ts.lazyOptions` 显式开启的属性按 `LazyRouteObject` **延迟取得**；可靠的代码分割以**物理模块**为边界，见 §9.5.5。
6. **可测试**：扫描 / 解析 / 校验 / IR / 代码生成均与 Vite 解耦，可在 Node 中单测。

### 2.2 原则

- **约定优于配置**。全局配置只保留需求规定的四项。
- **文件优先于 `route.ts`**。同名属性同时出现视为错误，不以合并掩盖冲突。
- **只生成 Component 家族属性**。永远不生成 `element`、`errorElement`、`hydrateFallbackElement`。
- **扫描白名单**。未列出的文件名一律忽略，不参与路由。
- **路径 POSIX 化**。内部路径、id、glob、生成 import 一律 `/`，Windows 下同样如此。

### 2.3 非目标（v1）

- 不支持 Framework Mode / `@react-router/fs-routes` 的扁平文件约定（`$param`、dot delimiter 等）。
- 不生成 `element` JSX。
- 不支持多 `routesFolder`。
- 不支持 `.js` / `.jsx` / `.mdx` 路由文件。
- 不提供浏览器扩展形态的 Devtools。
- 不在 v1 生成按 path 字面量收窄的强类型 `href()`（可在后续版本加入）。
- 不实现服务端「按目录自动产出 Remix loader 文档」之外的框架。

---

## 3. 术语表

| 术语 | 定义 |
| --- | --- |
| 扫描根 | `routesFolder` 解析后的绝对目录，默认 `{viteRoot}/src/routes` |
| 目录节点 | 扫描根或其符合命名规则的子目录，对应一棵 `RouteObject` |
| 根节点 | 为扫描根生成的那一个 `NonIndexRouteObject`（在满足「省略根节点」条件时不生成） |
| 属性文件 | 被白名单识别、映射到路由对象属性的文件（`page.tsx` 等） |
| `route.ts` | 目录内的路由补充配置模块 |
| IR | 与 Vite 无关的中间表示 `RouteIR`，代码生成与 Devtools **路由树**的输入 |
| 扫描快照 | `ScanSnapshot`：完整目录状态（含 exclude / 非法 / 诊断），Devtools **文件树**的输入 |
| 虚拟模块 | `virtual:routecraft` 及其子路径，由插件 `resolveId` + `load` 提供 |
| lazy 模式 | 将属性放到 `RouteObject.lazy`（`LazyRouteObject` 对象形式）中按需加载 |
| 分组目录 | 命名 `(group)`、不贡献 URL 段的布局/分组节点 |
| 索引目录 | 命名精确为 `index`、生成 `index: true` 的叶节点 |
| 通配目录 | 命名 `[...param]`、生成 `path: "*"` 的叶节点 |

---

## 4. 总体架构

### 4.1 逻辑视图

```
                    ┌──────────────────────────────────────┐
                    │            用户应用                    │
                    │  import routes from 'virtual:routecraft'
                    │  createBrowserRouter(routes)          │
                    └──────────────────▲───────────────────┘
                                       │ load() 生成 ESM
┌──────────────┐    ┌──────────────────┴───────────────────┐
│ Vite Dev/Build│◄──►│  vite-plugin-routecraft（核心插件）   │
└──────┬───────┘    │  resolveId / load / watch / HMR      │
       │            └──────────────────▲───────────────────┘
       │                               │
       │            ┌──────────────────┴───────────────────┐
       │            │           核心纯函数管线               │
       │            │  Scan（含 exclude 剪枝）→ Parse → Validate │
       │            │       → Inspect route.ts → Build IR      │
       │            │       → Generate ESM + Snapshot          │
       │            └──────────────────▲───────────────────┘
       │                               │
       │            ┌──────────────────┴───────────────────┐
       │            │         文件系统（routesFolder）        │
       └────────────►  chokidar / Vite watcher              │
                    └──────────────────────────────────────┘

仅 serve 且 devtools !== false：
                    ┌──────────────────────────────────────┐
                    │ Devtools：中间件 + 注入脚本 + WS 推送   │
                    └──────────────────────────────────────┘
```

### 4.2 处理管线

管线必须是纯函数序列（I/O 仅「读取磁盘」与「读 `route.ts` 源码做 AST」；**不执行** `route.ts`），便于单测。

| 步骤 | 函数 | 输入 | 输出 |
| --- | --- | --- | --- |
| 1. 规范化配置 | `normalizeOptions` | 用户选项 + `viteRoot` | `NormalizedOptions` |
| 2. 扫描 | `scanDirectory` | 扫描根 + exclude | `FsDir` 树。exclude 命中的目录记为 stub 且**不递归进入**；非法名仍进入树并打标，留给解析阶段报 E101 |
| 3. 解析 | `parseTree` | `FsDir`（跳过 `excluded` stub） | `ParsedDir` 树 |
| 4. 校验 | `validateTree` | `ParsedDir` | `Diagnostic[]` |
| 5. 检查配置 | `inspectRouteConfigs` | 含 `route.ts` 的节点 | 静态提取的**结构字段值**与业务字段键集合 |
| 6. 构建 IR | `buildIR` | 合法树 + 结构字段 + idGenerator | `RouteIR[]`；有 error 则不产出 IR |
| 7. 冲突检测 | `detectPathConflicts` | `RouteIR[]` | 同 URL 竞争诊断 |
| 8. 代码生成 | `generateModule` | `RouteIR[]` | ESM 字符串（仅当无 error） |
| 9. 快照 | `publishSnapshot` | FsDir + ParsedDir + IR + 诊断 + ESM | 带 `generation` 的 `PluginSnapshot` |

开发期该管线的结果缓存在插件实例上；扫描根下相关文件变动时整管线重跑，更新虚拟模块并通知 Devtools。

### 4.3 进程内对象所有权

- **插件实例**拥有唯一的 `PluginSnapshot`（见 §10.5.4）：扫描树、诊断、IR、生成代码、`generation` 计数。
- **虚拟模块**不读盘，只读当前快照的 ESM（失败时读失败模块）。
- **Devtools HTTP/WS** 只读当前快照的 Manifest，不重新扫描。

---

## 5. 仓库结构与包契约

### 5.1 源码布局

当前仓库已具备 `package.json` / `tsconfig.json` / `tsconfig.build.json`。实现按下列布局展开：

```
routecraft/
├── package.json
├── tsconfig.json
├── tsconfig.build.json
├── README.md
├── LICENSE
├── src/
│   ├── index.ts                 # 默认导出插件工厂
│   ├── types.ts                 # 全部公共与内部类型
│   ├── constants.ts             # 虚拟模块 id、文件白名单、正则
│   ├── options.ts               # normalizeOptions
│   ├── diagnostics.ts           # Diagnostic / format / throw
│   ├── fs/
│   │   ├── scan.ts              # 递归扫描
│   │   └── glob.ts              # exclude 匹配
│   ├── parse/
│   │   ├── dir-name.ts          # 目录名 → kind + path 段
│   │   ├── files.ts             # 文件名 → 属性槽
│   │   └── tree.ts              # FsDir → ParsedDir
│   ├── validate/
│   │   ├── rules.ts             # 规则 R01–R21
│   │   └── path-conflict.ts
│   ├── ir/
│   │   ├── id.ts                # 默认 idGenerator
│   │   ├── build.ts             # ParsedDir → RouteIR
│   │   └── sort.ts              # 兄弟排序
│   ├── route-config/
│   │   ├── types.ts             # defineRoute 类型
│   │   ├── define.ts            # defineRoute()
│   │   └── inspect.ts           # 静态解析 route.ts 的键（不执行）
│   ├── codegen/
│   │   ├── module.ts            # virtual:routecraft
│   │   ├── imports.ts           # 路径 → import 语句
│   │   └── lazy.ts              # lazy 对象生成
│   ├── plugin/
│   │   ├── core.ts              # Vite Plugin
│   │   ├── virtual.ts           # resolveId / load
│   │   ├── watch.ts             # 目录监视与失效
│   │   └── dts.ts               # 可选生成 routecraft.generated.d.ts
│   ├── devtools/
│   │   ├── plugin.ts            # 中间件、HTML 注入、WS
│   │   ├── client/              # 注入到页面的客户端（构建为 IIFE 或 ESM）
│   │   └── payload.ts           # Manifest → 面板数据
│   └── runtime/
│       └── hmr.ts               # 可选的运行时 HMR 辅助（若导出）
├── skill/
│   └── SKILL.md
├── docs/
│   ├── requirement.md
│   ├── routecraft-design.md     # 本文
│   └── site/                    # VitePress 用户文档
├── test/
│   ├── fixtures/                # 目录夹具
│   ├── parse.test.ts
│   ├── validate.test.ts
│   ├── ir.test.ts
│   ├── codegen.test.ts
│   └── plugin.test.ts
└── virtual.d.ts                 # 随包分发的虚拟模块类型
```

`tsconfig.build.json` 的 `rootDir` 为 `src`，`devtools/client` 若包含 JSX，需在构建中单独打包（esbuild）为可注入字符串，或将客户端写成无 JSX 的 DOM API。**v1 采用无 JSX 的 DOM API**，避免插件包对 React 的构建期耦合。

### 5.2 `package.json` 契约

```json
{
  "name": "routecraft",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    },
    "./route": {
      "types": "./dist/route-config/define.d.ts",
      "import": "./dist/route-config/define.js"
    },
    "./virtual": {
      "types": "./virtual.d.ts"
    }
  },
  "peerDependencies": {
    "vite": ">=6",
    "react": ">=19.2.7",
    "react-dom": ">=19.2.7",
    "react-router": "^8.0.0"
  },
  "peerDependenciesMeta": {
    "react": { "optional": true },
    "react-dom": { "optional": true }
  },
  "keywords": ["vite-plugin", "react-router", "file-based-routing", "routecraft"]
}
```

说明：

- 插件在 Node 侧运行，**不 import React**。`react` / `react-dom` 列为 peer 是因为消费方应用需要它们；对插件包自身标记 optional。
- `react-router` 仅用于类型（`RouteObject` 等）。实现不得依赖 react-router 的运行时代码来生成字符串。
- 包名保持 `routecraft`。Vite 插件 `name` 字段为 `'routecraft'`。

### 5.3 Node / 语言约束

与现有仓库对齐：

- `packageManager`: pnpm 12
- `engines.node`: `>=22.22.0`
- ESM only（`"type": "module"`，tsconfig `module: NodeNext`）
- 测试：vitest
- 编译目标：ES2022

### 5.4 公共导出清单

| 导出路径 | 符号 | 说明 |
| --- | --- | --- |
| `routecraft` | `default function routecraft(options?: RoutecraftOptions): PluginOption` | 插件工厂，可能返回插件数组 |
| `routecraft` | `type RoutecraftOptions` | 用户配置 |
| `routecraft` | `type IdGenerator` / `IdGeneratorContext` | 自定义 id |
| `routecraft` | `devtools` 选项仅为 `boolean`，见 §6.1 | — |
| `routecraft/route` | `defineRoute` | `route.ts` 辅助函数 |
| `routecraft/route` | `type RouteConfig` / `LazyOptions` | `route.ts` 类型 |
| `virtual:routecraft` | `default` / `routes` | `RouteObject[]` |
| `virtual:routecraft/manifest` | `default` / `manifest` | 仅开发期；生产构建可导出空或同样数据（见 §10.3） |

---

## 6. 核心模块：配置

### 6.1 用户配置（唯一允许的全局项）

```ts
import type { PluginOption } from 'vite'

export interface RoutecraftOptions {
  /**
   * 扫描目录。
   * - 以 `/` 开头且不是 UNC：相对 Vite `config.root`，不是操作系统根。
   *   需求默认值 `/src/routes` → `{root}/src/routes`。
   * - 相对路径（含 `../shared/routes`）：相对 Vite `config.root`，再 `path.resolve`。
   * - Windows 盘符或 UNC：按文件系统绝对路径。
   * v1 不把 POSIX `/...` 解释成 OS 根路径。项目外目录用 `../` 或 Windows/UNC 绝对路径。
   * @default '/src/routes'
   */
  routesFolder?: string

  /**
   * 扫描忽略 glob，语法与 picomatch / 常见 Vite glob 一致。
   * 匹配基准：扫描根的相对 POSIX 路径（目录以 `/` 结尾或不结尾均可命中，见 §6.3）。
   * @default []
   */
  exclude?: string[]

  /**
   * 路由 id 生成器。未提供则使用默认生成器（§9.6）。
   */
  idGenerator?: IdGenerator

  /**
   * 是否启用 Devtools。仅在 `command === 'serve'` 时生效；生产构建永远关闭。
   * @default true
   */
  devtools?: boolean
}
```

**禁止**在 v1 再增加未写入需求的全局配置（例如 `lazyDefaults`、`extensions`、`importMode`）。lazy 的默认策略是规格的一部分（§9.5），不是用户配置项。

### 6.2 规范化

```ts
export interface NormalizedOptions {
  viteRoot: string              // POSIX
  routesFolder: string          // 绝对 POSIX 路径
  routesFolderInput: string     // 用户原始值，用于报错
  exclude: string[]
  idGenerator: IdGenerator
  devtools: boolean
  outsideRoot: boolean
}
```

`config` 钩子拿到的是**尚未 resolve 的原始用户配置**：`root` 可能缺省、可能是相对路径，后续插件仍可能改 `root`。规范化必须自己算出绝对项目根，并在 `configResolved` 与最终 `resolved.root` 核对。

**预计算（`config` 钩子）：**

1. `previewRoot = normalizePath(path.resolve(config.root ?? process.cwd()))`。
   - 未配置 `root` → `process.cwd()`。
   - 相对 `root` → 相对 `process.cwd()` 解析为绝对路径。仅 `normalizePath` **不够**。
2. 相对 `previewRoot` 解析 `routesFolder`：
   - `undefined` → `posix.join(previewRoot, 'src/routes')`。
   - Windows 盘符或 UNC → `normalizePath(routesFolder)`。
   - 以 `/` 开头且不是 UNC（含 `/src/routes`）→ `posix.join(previewRoot, routesFolder.replace(/^\//, ''))`。v1 **不**把 POSIX `/...` 当成 OS 根。
   - 否则 → `normalizePath(path.resolve(previewRoot, routesFolder))`。
3. `exclude` 缺省 `[]`；拷贝后冻结。
4. `idGenerator` 缺省 `defaultIdGenerator`。
5. `devtools` 缺省 `true`。
6. `outsideRoot`：扫描根是否在 `previewRoot` 之外。若是，**仅开发服务器**合并 `server.fs.allow`（见下）。`server.fs.allow` **不是**生产构建的模块解析开关，构建阶段不要为了 Rolldown「能解析项目外模块」去改这个字段。项目外模块靠 `file:` 导入 id 与真实 `vite build` 用例验收（§9.9）。

**`server.fs.allow` 合并（仅 `outsideRoot === true`）：**

| 用户配置 | 策略 |
| --- | --- |
| 已设置 `server.fs.allow` 数组 | 保留用户条目，**追加**扫描根绝对路径 |
| 未设置 | 显式设置会关掉 Vite 的工作区根自动检测。必须写成 `[searchForWorkspaceRoot(process.cwd()), 扫描根]`，以保留默认工作区访问范围 |

从 `vite` 导入 `searchForWorkspaceRoot`。返回的 partial config 只追加，不删除用户或默认条目。

**最终核对（`configResolved`）：**

7. `finalRoot = normalizePath(resolved.root)`。若与 `previewRoot` 不同：按 `finalRoot` **重新**解析 `routesFolder`，替换 `NormalizedOptions`，发 **W013**。不得静默沿用旧扫描目录。
8. 若重算后 `outsideRoot` 且扫描根不在 `resolved.server.fs.allow` 的已解析列表中：发 **W014**（`configResolved` 不能再可靠地改 allow）。开发期访问该目录可能 403；文档提示把扫描根写进用户的 `server.fs.allow`。

扫描根不存在或不是目录：发出 **W001**，IR 视为 `[]`，虚拟模块导出空数组。**不抛错**。该检查在 `buildStart` / 首次扫描，不在 `config`。

### 6.3 exclude 匹配规则

- 使用 picomatch，`dot: true` 关闭（以 `.` 开头的条目本来就会被扫描器忽略，见 §8.1）。
- 匹配发生在 **scan 递归中**：进入子目录前先算 `rel`，命中则写入 `excluded: true` stub，**不 `readdir` 其子项**。
- 对每个目录与文件计算 `rel = posix.relative(routesFolder, absPath)`。
- 目录同时用 `rel` 与 `rel + '/'` 尝试匹配，以便 `**/components/**` 与 `components` 都能排除整棵子树。
- 命中 exclude 的文件：不加入 `files`。
- exclude **不能**把扫描根本身排除；若用户写出匹配 `.` 的模式，忽略该条并警告 **W002**。
- stub 进入扫描快照（Devtools 灰色节点），不进入 `ParsedDir` / IR。

---

## 7. 核心模块：文件系统扫描

### 7.1 扫描算法 `scanDirectory`

```
resolveLink(abs) → { kind, real? }:
  try:
    real = fs.realpathSync(abs)
  catch ENOENT / EINVAL:          # 断链或无法解析
    return { kind: 'dangling' }
  if real 不在 routesFolderReal 之下且不是它本身:
    return { kind: 'outside', real }
  return { kind: 'ok', real }

scan(absDir, seenRealPaths) → FsDir:
  dirLink = resolveLink(absDir)
  if dirLink.kind === 'dangling': 记 E105，返回 { kind: 'dangling', absPath, name }
  if dirLink.kind === 'outside':  记 E104，返回 { kind: 'outside', absPath, name, realPath: dirLink.real }
  real = dirLink.real
  if real 已在 seenRealPaths:     记 W003，返回 { kind: 'cycle', absPath, name, realPath: real }
  seenRealPaths.add(real)
  entries = readdir(absDir, { withFileTypes: true })
  entries 按 name.localeCompare 稳定排序
  files = []
  dirs = []
  for entry in entries:
    if name 以 '.' 开头: continue
    childAbs = posix.join(absDir, name)
    rel = posix.relative(routesFolder, childAbs)
    isDirectory = entry.isDirectory() 或 (symlink 且目标是目录)
    if isDirectory:
      if exclude 命中 rel 或 rel+'/':
        dirs.push({ kind: 'excluded', absPath: childAbs, name, files: [], dirs: [] })
        continue                      # 不 readdir、不 realpath 目标
      dirs.push(scan(childAbs, seenRealPaths))
    else:
      if exclude 命中 rel: continue
      if name 不在属性文件白名单:          # R01，先于链接检查
        ignoredNames.push(name)           # 仅供 Devtools；不 realpath、不报 E104/E105
        continue
      fileLink = resolveLink(childAbs)
      if fileLink.kind === 'dangling': 记 E105，files 不收录
      else if fileLink.kind === 'outside': 记 E104，files 不收录；不读内容
      else: files.push({ name, realPath: fileLink.real })
  return { kind: 'dir', absPath, realPath: real, name, files, dirs, ignoredNames }
```

文件处理顺序（规范性，与 R01 一致）：

```
文件条目
  ├─ 命中 exclude → 忽略，不检查链接
  ├─ 不在属性文件白名单 → 不参与路由；可记入 ignoredNames；不因越界/断链失败
  └─ 属于属性文件 → 检查真实路径
                    ├─ 越界 → E104
                    ├─ 断链 → E105
                    └─ 正常 → 收录
```

- 不使用 `import.meta.glob` 做权威扫描。权威来源是 `fs.readdir`。
- 深度不设硬上限。若单次扫描文件节点超过 10_000，发出 **W004** 并继续。
- **目录**符号链接：目标必须落在扫描根 realpath 之下，否则 E104；断链 E105；循环 W003。exclude 目录 stub **不** `realpath`。
- **属性文件**符号链接：同上。越界的 `route.ts` 不得进入 `inspectRouteConfigs`。
- **非白名单文件**（如 `notes.txt` → 扫描根外）：静默忽略，即使链接越界或断链，也**不得**让整次生成失败。

### 7.2 原始结构

```ts
export type FsDirKind = 'dir' | 'excluded' | 'outside' | 'cycle' | 'dangling'

export interface FsFile {
  name: string
  realPath: string        // 仅 kind 可收录的文件；越界/断链不进入此数组
}

export interface FsDir {
  kind: FsDirKind
  absPath: string
  name: string
  realPath?: string       // dir / outside / cycle 有；excluded / dangling 可缺省
  files: FsFile[]         // 仅白名单且通过链接检查的属性文件
  dirs: FsDir[]
  ignoredNames?: string[] // 非白名单文件名，不跟随链接
}
```

`parseTree` 只处理 `kind === 'dir'` 的节点。`excluded` / `outside` / `cycle` / `dangling` 进入扫描快照供 Devtools 灰色展示，不进入 `ParsedDir`。属性文件的 E104 / E105 使整次生成为失败快照（`ok: false`）。非白名单文件的链接问题不产生这些诊断。

---

## 8. 核心模块：命名与属性文件解析

### 8.1 忽略规则（解析前）

| 对象 | 行为 |
| --- | --- |
| 以 `.` 开头的文件/目录 | 忽略 |
| 不在属性文件白名单中的文件 | 忽略 |
| 目录名无法归入五种类型 | **E101**，整次生成失败（不输出部分路由表） |

未识别文件（如 `utils.ts`、`Foo.tsx`、`page.css`）必须忽略，不得警告（避免噪声）。目录名非法必须报错，避免用户以为 `User Profile`（含空格）或 `[[id]]` 已经生效。注意：`UserProfile`、`User-Profile` 匹配静态目录规则，是合法名称。

### 8.2 目录命名规则

标识符子集：

```
IDENT_BODY  = [A-Za-z0-9_-]
IDENT_START_NAME_PARAM = [A-Za-z_]
IDENT_START_GROUP      = [A-Za-z]
NAME  = IDENT_START_NAME_PARAM IDENT_BODY*
PARAM = IDENT_START_NAME_PARAM IDENT_BODY*
GROUP = IDENT_START_GROUP IDENT_BODY*
```

对应正则（整段匹配）：

| kind | 目录名正则 | 生成 `path` | `index` | 允许子目录 |
| --- | --- | --- | --- | --- |
| `static` | `/^[A-Za-z_][A-Za-z0-9_-]*$/` 且不是 `index` | `"name"` | 不设（隐含 false） | 是 |
| `dynamic` | `/^\[([A-Za-z_][A-Za-z0-9_-]*)\]$/` | `":param"` | 不设 | 是 |
| `splat` | `/^\[\.\.\.([A-Za-z_][A-Za-z0-9_-]*)\]$/` | `"*"` | 不设 | **否** |
| `group` | `/^\(([A-Za-z][A-Za-z0-9_-]*)\)$/` | 省略 `path` | 不设 | 是 |
| `index` | `/^index$/`（精确、区分大小写） | 省略 `path` | `true` | **否** |

解析优先级：先测 `index`，再测 `splat`，再测 `dynamic`，再测 `group`，再测 `static`。`index` 必须优先于 `static`，否则名为 `index` 的目录会变成 `path: "index"`。

补充约束：

- `Index`、`INDEX` 不是索引目录。它们若匹配 `static`（`Index` 匹配，`INDEX` 匹配），则生成静态段 `"Index"` / `"INDEX"`。
- 在大小写不敏感文件系统上，`index` 与 `Index` 作为兄弟会出现 inode 冲突。若 `readdir` 返回两个仅大小写不同的名字，报 **E102**。
- 分组名**不能**以下划线开头（`(_auth)` 非法 → E101）。静态名可以（`_internal` → `path: "_internal"`）。
- 通配的 `param` 只用于 id 与诊断展示。生成的 `path` **永远是** `"*"`。react-router 运行时参数键是 `params["*"]`，不是 `params[param]`。

### 8.3 属性文件白名单

只识别下表。扩展名与大小写均按表执行，多一个字符都不识别。

| 文件名 | 槽位 | 必需导出 | 写入 RouteObject |
| --- | --- | --- | --- |
| `page.tsx` 或 `Page.tsx` | `page` | `export default` 组件 | `Component` |
| `layout.tsx` 或 `Layout.tsx` | `layout` | `export default` 组件 | `Component` |
| `errorBoundary.tsx` 或 `ErrorBoundary.tsx` | `errorBoundary` | `export default` 组件 | `ErrorBoundary` |
| `hydrateFallback.tsx` 或 `HydrateFallback.tsx` | `hydrateFallback` | `export default` 组件 | `HydrateFallback` |
| `loader.ts` | `loader` | `export default` 函数 | `loader` |
| `action.ts` | `action` | `export default` 函数 | `action` |
| `middleware.ts` | `middleware` | `export default` 数组 | `middleware`（保序） |
| `route.ts` | `route` | `export default` 配置对象 | 见 §9.4 |

同一槽位若两个文件名同时存在（`page.tsx` 与 `Page.tsx` 为不同 inode）：**E103**。

在大小写不敏感磁盘上二者是同一文件：`readdir` 通常只返回一种实际大小写。以 `readdir` 返回的字符串做精确匹配：若返回 `page.tsx` 则命中 `page`；若返回 `PAGE.tsx` 则**不识别**（当作忽略文件）。这是可预测行为，文档中明确。

### 8.4 `ParsedDir`

```ts
export type DirKind = 'root' | 'static' | 'dynamic' | 'splat' | 'group' | 'index'

export interface FileSlots {
  page?: string            // 扫描根内的绝对 POSIX 路径（已通过 E104）
  layout?: string
  errorBoundary?: string
  hydrateFallback?: string
  loader?: string
  action?: string
  middleware?: string
  route?: string
}

export interface ParsedDir {
  kind: DirKind
  dirName: string
  absPath: string
  relPath: string          // 相对扫描根，扫描根本身为 ''
  paramName?: string       // dynamic / splat
  groupName?: string
  path?: string            // 本段 path；root 为 '/'；group/index 为 undefined
  index: boolean
  files: FileSlots
  children: ParsedDir[]
}
```

扫描根的 `kind` 恒为 `'root'`，`path` 在生成节点时为 `'/'`，`index` 为 `false`。扫描根**不**按五种目录命名规则解析（即使文件夹叫 `index` 或 `(app)`）。

---

## 9. 核心模块：组树、校验、IR 与生成

### 9.1 根节点生成规则（需求第 1 条）

设扫描根经过 exclude 后：

- `hasSlotFile`：扫描根 `FileSlots` 中**任一**属性文件存在（含 `route.ts`）。根上仅有 `route.ts` 也视为有槽位文件，必须生成根节点。
- `childKinds`：直接子目录的 kind 集合（不含被 E101 拒绝的非法目录；非法目录会使整次生成失败，谈根节点无意义）。

**省略根节点**当且仅当：

```
!hasSlotFile && childKinds.size > 0 && [...childKinds].every(k => k === 'group')
```

即：扫描根自身没有任何属性文件 / `route.ts`，且至少有一个子目录，且子目录全部是分组目录。

此时 `buildIR` 的输出是各分组目录 IR 组成的数组（顶层就是这些 pathless 节点）。

**否则生成根节点**：

- `id`：由 idGenerator 产生（默认 `'__root'`）。
- `path`: `'/'`。
- `index`: 不设置。
- 属性来自扫描根的 `FileSlots` + 扫描根 `route.ts`。
- `children`：直接子目录转换结果。

边界：

| 扫描根状态 | 结果 |
| --- | --- |
| 目录不存在 | `[]` + W001 |
| 存在但无子目录、无属性文件 | `[]` + W005（空路由表） |
| 仅有被忽略的文件（如 `README.md`） | 同空 |
| 仅有非法目录名 | 失败（E101），不生成 |
| 只有分组目录 + 根上 `layout.tsx` | **生成根节点**（因为有属性文件） |
| 只有分组目录，无根文件 | 省略根节点 |
| 有 `about/` 静态目录 | 生成根节点，`about` 为 child |
| 有 `index/` | 生成根节点（`index` 不是 group） |

### 9.2 目录文件组树规则（规范性）

下列规则编号在诊断信息中引用。

| ID | 规则 | 级别 |
| --- | --- | --- |
| R01 | 属性文件白名单外的文件忽略 | 静默 |
| R02 | 目录名必须匹配五种类型之一 | E101 |
| R03 | `page` 不得出现在 `kind === 'group'` 的目录 | E201 |
| R04 | `page` 与 `layout` 不得出现在同一目录 | E202 |
| R05 | `kind === 'splat'` 不得有子目录（在 exclude 之后判定；子目录全部被 exclude 则视为无子目录） | E203 |
| R06 | `kind === 'index'` 不得有子目录（判定同 R05） | E204 |
| R07 | 同一槽位不能有两个物理文件 | E103 |
| R08 | `route.ts` 若配置了 `loader` / `action` / `middleware` / `ErrorBoundary` / `HydrateFallback`，且对应属性文件存在，报错 | E301 |
| R09 | `route.ts` 不得包含 `path` / `index` / `children` / `Component` / `element` / `errorElement` / `hydrateFallbackElement` / `lazy` | E302 |
| R10 | `route.ts` 默认导出必须是对象字面量或 `defineRoute({ ... })`；标识符 / spread / 工厂调用一律 **E303**，不降级为警告 | E303 |
| R11 | `lazyOptions` 只允许 §9.5 列出的键，值必须是 boolean **字面量** | E304 |
| R21 | 结构字段 `id` / `caseSensitive` / `lazyOptions` 必须能静态提取（字符串 / boolean / 对象字面量）；表达式形式 **E308** | E308 |
| R12 | 自定义或默认 id 在整棵树（扁平）内唯一 | E401 |
| R13 | 展开 pathless 分组后，同一父 URL 空间内不得有相同的有效 path 段竞争（见 §9.7） | E402 |
| R14 | 兄弟级不得出现两个 `index: true` | E403 |
| R15 | 兄弟级不得出现两个 `path: "*"` | E404 |
| R16 | `route.ts.middleware` 若出现，AST 上必须是数组字面量；否则 E305 | E305 |
| R17 | 扫描根若生成节点，其 `path` 必须是 `'/'`，且不得设 `index: true` | 内部不变式 |
| R18 | 不生成 `element` / `errorElement` / `hydrateFallbackElement` | 内部不变式 |
| R19 | 空目录（无属性文件、无有效子节点）删除，并 W006 | 警告 |
| R20 | `route.ts` 未知键：W007，忽略该键，不失败 | 警告 |

R19 递归：先转换子节点，丢弃空子树，再判断自己是否为空。扫描根在「应生成根节点」但最终 children 与 files 都空时走 W005 返回 `[]`，不输出空洞 `{ path: '/' }`。

### 9.3 节点形态映射

每个 `ParsedDir` 转成一个 `RouteIR`（空目录除外）。

| kind | RR 形态 | path | index | Component 来源 |
| --- | --- | --- | --- | --- |
| root | NonIndex | `'/'` | 省略 | `layout` 或 `page`（互斥） |
| static | NonIndex | `'name'` | 省略 | 同上 |
| dynamic | NonIndex | `':param'` | 省略 | 同上 |
| splat | NonIndex | `'*'` | 省略 | 同上 |
| group | NonIndex | 省略 | 省略 | **只能是 `layout`**（page 已由 R03 禁止） |
| index | Index | 省略 | `true` | `layout` 或 `page` |

`Component` 缺省是合法的：表示路径前缀节点或纯分组节点。index 节点没有 Component 也合法（少见，W008）。

有子节点却使用 `page` 而非 `layout`：合法，但 W009。页面组件若要渲染子路由必须自己放 `<Outlet />`。推荐写法是 `layout.tsx` + `index/page.tsx`。

### 9.4 `route.ts` 规格

#### 9.4.1 允许字段

```ts
export interface LazyOptions {
  Component?: boolean
  loader?: boolean
  action?: boolean
  middleware?: boolean
  ErrorBoundary?: boolean
  HydrateFallback?: boolean
  shouldRevalidate?: boolean
  handle?: boolean
}

export interface RouteConfig {
  id?: string
  caseSensitive?: boolean
  handle?: unknown
  unstable_validateParams?: Record<string, RegExp>
  shouldRevalidate?: ShouldRevalidateFunction
  loader?: LoaderFunction | boolean
  action?: ActionFunction | boolean
  middleware?: MiddlewareFunction[]
  ErrorBoundary?: ComponentType
  HydrateFallback?: ComponentType
  lazyOptions?: LazyOptions
}
```

`defineRoute` 实现为恒等函数，仅提供类型：

```ts
export function defineRoute<T extends RouteConfig>(config: T): T {
  return config
}
```

消费方：

```ts
import { defineRoute } from 'routecraft/route'

export default defineRoute({
  caseSensitive: true,
  handle: { title: 'User' },
  lazyOptions: { Component: true },
})
```

#### 9.4.2 合并语义

对每个槽位：

| 属性 | 来源优先级 | 冲突 |
| --- | --- | --- |
| `id` | `route.ts.id` > idGenerator | 无（覆盖） |
| `caseSensitive` | 仅 `route.ts` | 无 |
| `handle` | 仅 `route.ts` | 无 |
| `unstable_validateParams` | 仅 `route.ts` | 无 |
| `shouldRevalidate` | 仅 `route.ts` | 无 |
| `loader` | **文件** `loader.ts`；否则 `route.ts.loader` | 两者都有 → E301 |
| `action` | 文件优先，否则 route.ts | E301 |
| `middleware` | 文件优先，否则 route.ts | E301 |
| `ErrorBoundary` | 文件优先，否则 route.ts | E301 |
| `HydrateFallback` | 文件优先，否则 route.ts | E301 |
| `Component` | 仅 `page` / `layout` 文件 | route.ts 若出现 Component → E302 |
| `lazyOptions` | 仅 `route.ts` | 无 |
| `path` / `index` / `children` | 仅由目录约定推导 | route.ts 出现 → E302 |

代码生成器**不得**为 lazy `loader` / `action` 自动写入顶层 boolean 占位；函数只存在于 `lazy.loader` / `lazy.action`。用户在 `route.ts` 显式写入的 `loader` / `action` boolean 仍作为 RR 支持的原始值保留，不得当作 lazy 函数；它不等于提供了可执行的数据函数。若同时有对应的 `loader.ts` / `action.ts`，仍算 E301 冲突。

#### 9.4.3 检查与加载

插件**不执行** `route.ts`：不 `ssrLoadModule`、不在管线里 `import()` 求值、不创建辅助 Vite server。

校验阶段用 TypeScript Compiler API 解析源码。`route.ts` 的 default 必须是：

- 对象字面量 `export default { ... }`，或
- `export default defineRoute({ ... })`（只允许一个对象字面量实参）。

其它形式（标识符、`spread`、工厂函数、`defineRoute(foo)`）一律 **E303**，中止该次生成。**不存在 W012 降级路径。** v1 不为了「完整校验」去执行用户模块。

字段分两类：

| 类别 | 字段 | 生成前必须 |
| --- | --- | --- |
| 结构控制 | `id`、`caseSensitive`、`lazyOptions` | 静态提取出具体值。`id` 必须是字符串字面量；`caseSensitive` 必须是 boolean 字面量；`lazyOptions` 必须是对象字面量且值为 boolean 字面量。否则 **E308** |
| 业务属性 | `handle`、`loader`、`action`、`middleware`、`ErrorBoundary`、`HydrateFallback`、`shouldRevalidate`、`unstable_validateParams` | 只要求能看到键名（用于 E301/E302）。值保留为模块成员引用，运行时由生成代码 `import` |

| 检查 | 码 |
| --- | --- |
| 无 default export | E307 |
| default 不是对象字面量 / `defineRoute({...})` | E303 |
| 出现禁止键（`path` / `index` / `children` / `Component` / `element` 家族 / `lazy`） | E302 |
| 与属性文件重复的 `loader` / `action` / `middleware` / `ErrorBoundary` / `HydrateFallback` | E301 |
| `lazyOptions` 非法键或值不是 boolean 字面量 | E304 |
| `middleware` 出现且不是数组字面量 | E305 |
| 结构字段不是字面量 | E308 |

`defineRoute()` 视为透传，检查其第一个实参。允许的语法仅此两种；`defineRoute({ ... } as const)` 若 AST 上仍能看到对象字面量实参，视为合法。多层包装、命名导入再 re-export、`export { x as default }` 一律 E303。

对象字面量的**顶层键**必须是标识符或字符串字面量。计算属性名（`[foo]`、`['id' + suffix]`）视为无法静态确定 → **E308**（结构字段）或 **E303**（因此无法证明 default 形状合法，整份配置失败）。同一对象字面量出现重复顶层键 → **E309**，即使值相同。Spread（`...other`）出现在顶层 → **E303**。

IR 的 `id` / `caseSensitive` / `lazy` 矩阵在生成前已经是确定值。`idGenerator` 看到的 `parentId` 也是确定值。越界或断链的 `route.ts` 在扫描阶段已被 E104/E105 剔除，**不得**进入 `inspectRouteConfigs` 的源码读取。

**代码生成不内联函数体**。来自 `route.ts` 的值一律：

```ts
import __rc_0 from '/src/routes/users/[id]/route.ts'
// ...
handle: __rc_0.handle,
shouldRevalidate: __rc_0.shouldRevalidate,
unstable_validateParams: __rc_0.unstable_validateParams,
```

因此 `route.ts`、`loader.ts`、`action.ts`、`page.tsx` 等凡被路由表引用的模块，**都会进入浏览器模块图**（Data Mode SPA 默认如此）。v1 **不**按文件名做 `.server` 剥离，也 **不**把 `loader.ts` / `action.ts` 当成服务端独占边界。这些文件里不得放 Node 专属 API、密钥或不可被打包的依赖。需要服务端能力时，由 loader/action 调用独立后端接口。`route.ts` 运行时抛错由 Vite 模块加载失败呈现，不再单独占用 E306。

### 9.5 lazy 模式

#### 9.5.1 形式选择

react-router v8 的 `lazy` 有两种：

- `LazyRouteFunction`：`() => Promise<partial route>`，**不能**返回 `middleware` / `id` / `path` / `index` / `children` / `caseSensitive` / `unstable_validateParams`。
- `LazyRouteObject`：`{ Component: () => Promise<Component>, loader: () => Promise<loader>, middleware: () => Promise<middleware[]>, ... }`，禁止键为 `lazy` / `caseSensitive` / `path` / `id` / `index` / `children` / `unstable_validateParams`。

RouteCraft **只生成 `LazyRouteObject`**，以便：

- 与 `lazyOptions`「哪些属性走 lazy」一一对应；
- 允许 `middleware` 作为 lazy 对象的键（`LazyRouteFunction` 不能返回 middleware）；
- 延迟取得属性，直到该路由被匹配。

**不承诺**「每个 lazy 属性都拆成独立异步 chunk」。拆包边界见 §9.5.5。

#### 9.5.2 默认策略（opt-in）

需求原文：`lazyOptions`「配置哪些属性需要使用 lazy 模式」。因此 **未在 `lazyOptions` 中声明为 `true` 的属性一律 eager**（静态 import / 直接挂到 RouteObject）。只有 `lazyOptions.X === true` 且该属性确实有来源时，才把 `X` 放进 `lazy` 对象。例外：用户显式配置的 loader/action boolean 不是函数，即使同名 lazy 选项为 `true` 也须保留为顶层原始值，不生成返回 boolean 的 lazy 方法。

| 属性 | 可 lazy | 默认 |
| --- | --- | --- |
| `Component` | 是 | eager；`lazyOptions.Component === true` 才 lazy |
| `loader` | 是 | eager；opt-in |
| `action` | 是 | eager；opt-in |
| `middleware` | 是 | eager；opt-in |
| `ErrorBoundary` | 是 | eager；opt-in |
| `HydrateFallback` | 是 | eager；opt-in |
| `shouldRevalidate` | 是 | eager；opt-in |
| `handle` | 是 | eager；opt-in |
| `id` | 否 | 永远 eager |
| `path` | 否 | 永远 eager |
| `index` | 否 | 永远 eager |
| `children` | 否 | 永远 eager |
| `caseSensitive` | 否 | 永远 eager |
| `unstable_validateParams` | 否 | 永远 eager |

`lazyOptions.X === false` 与缺省等价（eager）。`lazyOptions.X === true` 但该属性没有文件、也没有 `route.ts` 对应字段：忽略该键并发 **W011**，不生成空的 lazy thunk。

无任何 lazy 属性时，省略 `lazy` 字段。

#### 9.5.3 不生成 boolean 占位（运行时约束）

当 `loader` / `action` 走 lazy 时，生成节点**不包含**同名顶层字段，只通过 `lazy.loader` / `lazy.action` 取得真实函数。`middleware` 同样不生成 boolean 占位。默认 eager 及其他按属性 opt-in 规则不变。

真实安装的 React Router **8.5.4** 已用 `createMemoryRouter` 验证：顶层 `loader: true` / `action: true` 与同名 lazy 键并存时，lazy 键被忽略，GET / POST 导航报错。其 `dist/development/lib/router/router.js` 第 2290 行起把任何非 `undefined` 静态值视为已定义，而不是仅检测函数；因此不能用 `false` 等其他静态值代替占位。类型允许 boolean 不代表这种组合在运行时可用。

移除占位后，`test/router-runtime.test.ts` 的真实 GET 导航、POST action 与随后的 GET loader 重验证已通过；断言保留导航无错误、返回数据、调用次数及 lazy 解析前无顶层 `loader` / `action`。这只证明已执行的 8.5.4 用例，不替代其他版本或场景的验证。

用户 `route.ts` 显式 boolean 仍按 §9.4.2 保留为配置值，不合成函数或把它当作 lazy 函数。

#### 9.5.4 生成形状

无 `lazyOptions` 时全部 eager：

```ts
import UserPage from '/src/routes/users/[id]/page.tsx'
import userLoader from '/src/routes/users/[id]/loader.ts'
import userAction from '/src/routes/users/[id]/action.ts'
import userRoute from '/src/routes/users/[id]/route.ts'

{
  id: 'users/[id]',
  path: ':id',
  Component: UserPage,
  loader: userLoader,
  action: userAction,
  handle: userRoute.handle,
}
```

`route.ts` 为 `{ lazyOptions: { Component: true, loader: true } }` 时：

```ts
import userAction from '/src/routes/users/[id]/action.ts'
import userRoute from '/src/routes/users/[id]/route.ts'

{
  id: 'users/[id]',
  path: ':id',
  action: userAction,
  handle: userRoute.handle,
  lazy: {
    Component: () => import('/src/routes/users/[id]/page.tsx')
      .then(m => m.default),
    loader: () => import('/src/routes/users/[id]/loader.ts')
      .then(m => m.default),
  },
}
```

同一 `route.ts` 被多个 lazy 键引用时，代码生成器必须只发出一条 `import()` 路径（Vite 会去重模块）。若同一文件既被静态 import 又被 `import()`，见 §9.5.5：不保证拆包。

import 标识符由单调计数器生成：`__rc_c0`、`__rc_l0`，禁止用目录名直接当标识符（`index`、`[id]` 非法）。

#### 9.5.5 lazy 与代码分割边界

`lazyOptions` 控制的是 **属性何时被取得**（静态挂到 RouteObject vs `() => import(...).then(...)`），不是「该属性一定单独成包」。

| 场景 | 延迟取得 | 独立异步 chunk |
| --- | --- | --- |
| `page.tsx` 仅被 `lazy.Component` 引用 | 是 | 通常是（该文件是独立模块） |
| `loader.ts` 仅被 `lazy.loader` 引用 | 是 | 通常是 |
| 同一 `route.ts` 里 `handle` eager、`loader` lazy | handle 的静态 import 会拉取整个 `route.ts` 及其同步依赖；再 `import()` 同一文件 **不能** 把 loader 从该模块拆走 | **不保证** |
| `lazyOptions` 未开启 | 否 | 否 |

需要可靠拆包的属性必须放进独立属性文件（`loader.ts`、`page.tsx` 等），不要和 eager 字段写在同一个 `route.ts`。v1 不对 `route.ts` 做模块变换或拆文件。

文档与 Devtools 把「lazy」展示为延迟取得，不展示为「已拆包」。

### 9.6 id 生成

```ts
export interface IdGeneratorContext {
  kind: DirKind
  relPath: string          // '' 表示扫描根
  dirName: string
  parentId: string | null
  path?: string
  index: boolean
  isRoot: boolean
}

export type IdGenerator = (ctx: IdGeneratorContext) => string
```

默认算法：根节点与子节点命名空间互不相交。名为 `root` 的子目录得到 id `'root'`，与 `'__root'` 不冲突。名为 `__root` 的子目录加 `./` 前缀。

```
defaultId(ctx):
  if ctx.isRoot: return '__root'
  if ctx.relPath === '__root': return './__root'
  return ctx.relPath
```

示例：

| relPath | id |
| --- | --- |
| `''`（根） | `__root` |
| `about` | `about` |
| `(auth)/login` | `(auth)/login` |
| `users/[id]` | `users/[id]` |
| `files/[...path]` | `files/[...path]` |
| `dashboard/index` | `dashboard/index` |
| `__root`（子目录） | `./__root` |

`route.ts` 提供字面量 `id` 则覆盖。结果必须是非空字符串。冲突 E401，消息列出两个 `relPath`。`route.ts` 若把两个节点写成同一 `id` 同样 E401。

省略根节点时不产生 `'__root'`。

### 9.7 兄弟排序与 URL 冲突

#### 9.7.1 排序（稳定）

对同一 `children` 数组：

1. `index: true`
2. pathless（group / 无 path 的 layout）——按 `dirName.localeCompare`
3. 静态 path ——按 `path.localeCompare`
4. 动态 `path.startsWith(':')`
5. splat `path === '*'`

同优先级再用 `dirName.localeCompare`。这不替代 RR 的 ranking，但保证生成稳定，并让 splat 落在最后。

#### 9.7.2 URL 空间冲突

pathless 节点不消耗 URL 段，其子节点与「同一父节点下的其他消耗段的兄弟」处于同一 URL 空间。检测算法：

```
function collect(parentAbsPattern, node):
  if node.index:
    key = parentAbsPattern + '∅index'
    登记 (key, node)
  else if node.path 为空:          # group / pathless
    for child in node.children:
      collect(parentAbsPattern, child)
    # pathless 自身若有 Component，也占用 parentAbsPattern 的 layout 槽，不占用 path 键
  else:
    key = parentAbsPattern + '/' + normalizeSegment(node.path)
    登记 (key, node)
    for child in node.children:
      collect(key, child)
```

`normalizeSegment`：动态段一律视为 `:param`（两个不同 param 名仍冲突），`*` 视为 `*`，静态保持字面量（区分大小写；若某节点 `caseSensitive: false` 则该层静态段比较用大小写折叠，v1 简化：**冲突比较一律区分大小写**，与默认 `caseSensitive: false` 的运行时略有差别，文档注明；若两兄弟 `About` 与 `about` 同时存在发 W010）。

同一 `key` 登记到两个节点 → E402。

### 9.8 `RouteIR`

```ts
export interface RouteIR {
  id: string
  kind: DirKind
  relPath: string
  absPath: string
  path?: string
  index?: true
  caseSensitive?: boolean
  handleFrom?: 'route-config'
  sources: {
    Component?: { file: string; kind: 'page' | 'layout' }
    loader?: { file: string; from: 'file' | 'route-config' }
    action?: { file: string; from: 'file' | 'route-config' }
    middleware?: { file: string; from: 'file' | 'route-config' }
    ErrorBoundary?: { file: string; from: 'file' | 'route-config' }
    HydrateFallback?: { file: string; from: 'file' | 'route-config' }
    shouldRevalidate?: { file: string }
    handle?: { file: string }
    unstable_validateParams?: { file: string }
    routeConfig?: { file: string }
  }
  lazy: Required<LazyOptions>   // 每个键已解析为 boolean；无源属性的键为 false
  children: RouteIR[]
}
```

IR 不含业务属性的运行时值。结构字段（`id`、`caseSensitive`、`lazy` 矩阵）是生成前已提取的字面量。业务属性只记录来源文件，生成阶段通过 import 取值。

用户显式 boolean 型 `loader` / `action` 若来自 route.ts 且无对应属性文件：`sources.loader` / `sources.action` 仍指向 route.ts，生成顶层 `loader: __rc.loader` / `action: __rc.action`，保留其原值；不得把 boolean 作为 lazy 函数。它与为 lazy 数据函数自动合成的 boolean 占位不同，后者禁止生成。

### 9.9 虚拟模块代码生成

模块头注释：

```
/* eslint-disable */
/* Generated by routecraft. Do not edit. */
```

导出：

```ts
export const routes = [ /* ... */ ]
export default routes
```

开发期追加 HMR 边界（见 §10.5）。

生成的对象字面量键顺序固定：`id` → `path` → `index` → `caseSensitive` → `loader` → `action` → `middleware` → `Component` → `ErrorBoundary` → `HydrateFallback` → `shouldRevalidate` → `handle` → `unstable_validateParams` → `lazy` → `children`。缺省键省略（不要 `index: false`，不要 `path: undefined`）。

`index: true` 的节点禁止输出 `children` 与 `path`。

生成代码里的模块 id：

```
toImportId(abs):
  rel = posix.relative(viteRoot, abs)
  if rel 不以 '..' 开头: return '/' + rel          # 项目内：/src/routes/about/page.tsx
  return pathToFileURL(abs).href                   # 项目外：file:///...
```

项目内使用 Vite 根相对 URL。项目外使用 `file:` URL。`server.fs.allow` 只影响开发服务器能否读该文件，**不**决定生产构建能否打包它。测试快照把 `viteRoot` 替换为 `{ROOT}`。阶段 C 必须用真实 Vite `createServer` 与 `vite build` 各跑一条项目外 `routesFolder`（`../shared/routes`）用例。

### 9.10 诊断格式

```ts
export type Severity = 'error' | 'warning'

export interface Diagnostic {
  code: string            // 'E201'
  severity: Severity
  rule?: string           // 'R03'
  message: string
  absPath?: string
  relPath?: string
  hint?: string
}
```

控制台与 overlay 文本：

```
[routecraft] E201 (R03) page 不能出现在分组目录
  File: src/routes/(auth)/page.tsx
  Hint: 将页面放到分组的子目录（例如 (auth)/login/page.tsx），或使用 index/page.tsx
```

error 使用 `this.error()`（build）或 `server.ssrFixStacktrace` + 向虚拟模块注入 `throw new Error(...)`（dev，保证 overlay）。同时 `console.error`。

warning 使用 `this.warn()` / `config.logger.warn`。

完整代码表见 §16。

---

## 10. Vite 插件集成

### 10.1 插件工厂

```ts
export default function routecraft(options: RoutecraftOptions = {}): PluginOption {
  return [
    createCorePlugin(options),
    createDevtoolsPlugin(options), // 内部根据 command / options.devtools 自废
  ]
}
```

核心插件 `enforce: 'pre'`，因为虚拟模块需要尽早解析。

### 10.2 钩子职责

| 钩子 | 行为 |
| --- | --- |
| `config` | 按 §6.2 预计算绝对 `previewRoot` 与扫描目录；若 `outsideRoot`，按是否已有 `server.fs.allow` 合并默认工作区根或用户条目。不得假定 `config.root` 已是绝对路径 |
| `configResolved` | 记录 `command`；用 `resolved.root` 与 `previewRoot` 核对，不一致则重算扫描目录（W013）。**不再**改 `fs.allow` |
| `buildStart` | 首次跑管线；扫描根缺失则 W001 |
| `configureServer` | 保存 `ViteDevServer`；注册 watcher |
| `resolveId` | `virtual:routecraft` → `\0virtual:routecraft`；`virtual:routecraft/routes` 与 `virtual:routecraft/manifest` 同理 |
| `load` | 按 id 返回当前快照的 ESM 或 Manifest JSON 模块；失败时路由模块为 throw |
| `handleHotUpdate` | 见 §10.5 |
| `closeServer` | 释放 watcher 与缓存 |

顺序：预计算绝对项目根与扫描目录 → 合并 `server.fs.allow`（仅 dev、且仅 outsideRoot）→ Vite resolve 完成 → `configResolved` 核对 root → `buildStart` 首次扫描。

### 10.3 虚拟模块

| 请求 id | 解析 id | 内容 |
| --- | --- | --- |
| `virtual:routecraft` | `\0virtual:routecraft` | 路由表 ESM |
| `virtual:routecraft/routes` | 同上（别名，避免写错） | 同上 |
| `virtual:routecraft/manifest` | `\0virtual:routecraft/manifest` | `export const manifest = {...}; export default manifest` |

`manifest` 在生产构建仍生成（体积很小，无函数），便于调试包；devtools 客户端不进入生产包。

随包 `virtual.d.ts`：

```ts
declare module 'virtual:routecraft' {
  import type { RouteObject } from 'react-router'
  const routes: RouteObject[]
  export { routes }
  export default routes
}

declare module 'virtual:routecraft/routes' {
  import type { RouteObject } from 'react-router'
  const routes: RouteObject[]
  export { routes }
  export default routes
}

declare module 'virtual:routecraft/manifest' {
  import type { RoutecraftManifest } from 'routecraft'
  const manifest: RoutecraftManifest
  export { manifest }
  export default manifest
}
```

用户在 `src/vite-env.d.ts` 写 `/// <reference types="routecraft/virtual" />`。文档模块必须说明这一步。

可选：`plugin/dts.ts` 向 `viteRoot/routecraft.generated.d.ts` 写入同样内容（已在 `.gitignore`）。v1 **默认不写文件**，避免未配置 gitignore 的消费方把生成物提交；文档给出两种用法。

### 10.4 应用接入（规范示例）

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import routecraft from 'routecraft'

export default defineConfig({
  plugins: [react(), routecraft()],
})
```

```tsx
// src/main.tsx
import { createBrowserRouter, RouterProvider } from 'react-router'
import routes from 'virtual:routecraft'

const router = createBrowserRouter(routes)

export function App() {
  return <RouterProvider router={router} />
}
```

插件**不**自动改 `main.tsx`。

### 10.5 Watch 与 HMR

#### 10.5.1 监视范围

对 `routesFolder` 做 recursive watch（Vite `server.watcher.add`）。忽略点文件。exclude 命中的路径变动不触发管线。

触发重生成的事件：

- 属性文件 add / unlink / rename
- 目录 add / unlink / rename
- `route.ts` change
- 属性文件 rename 导致槽位变化

**不**因 `page.tsx` 的内容 change 重生成路由表（模块图会对该文件自身 HMR）。`route.ts` 的内容 change **要**重生成，因为可能增删键 / lazyOptions。

#### 10.5.2 失效策略

发布新快照后，按固定顺序：

1. 把 `PluginSnapshot` 设为当前已发布快照（消费者此后只读这一份）。
2. 失效**所有**依赖该快照的虚拟模块：`\0virtual:routecraft`、`\0virtual:routecraft/routes`、`\0virtual:routecraft/manifest`、`\0virtual:routecraft/devtools-client`（若已加载）。只失效路由模块会导致 Manifest 继续返回旧 `generation`。
3. 向客户端发送 `routecraft:tree-update`（payload：`{ generation }`）。
4. 再发送 `full-reload`。

v1 对**路由表结构或 route.ts 配置变化**采用 **full reload**。理由：`createBrowserRouter(routes)` 通常在模块顶层执行一次，react-router 没有稳定的公开「热替换整棵路由树」API；`patchRoutes` 面向延迟发现，不适合整表替换。

`page.tsx` / `layout.tsx` 等组件内容修改：不走上述路径，由 Vite + React Fast Refresh 处理。

#### 10.5.3 生成模块

v1 **不**在生成模块里写 `import.meta.hot.accept()`。结构变化只走服务端 `full-reload`。

#### 10.5.4 重建与快照

所有文件事件进入同一队列。一次 tick 内的 add/unlink/rename **合并**为一次重建。每次重建分配单调递增的 `generation: number`。若重建尚未完成又有新事件，丢弃进行中的结果，只发布最新 generation。

```ts
export interface PluginSnapshot {
  generation: number
  ok: boolean
  diagnostics: Diagnostic[]
  scan: FsDir                      // 含 excluded stub、越界 stub
  ir: RouteIR[] | null             // ok === false 时为 null
  esm: string                      // ok === false 时为 throw 模块
  manifest: RoutecraftManifest
}
```

失败也是完整快照：诊断、扫描树、`ok: false`、`ir: null`、虚拟模块导出 `throw`。**禁止**把「上一份成功 IR」和「这一份失败诊断」拼在一起。修复错误后，下一次成功快照同时替换 ESM、IR、Manifest、诊断。

虚拟模块 `load` 与 Devtools API 只读当前已发布快照。`load` 在失效之后才可能被再次调用，因此不会读到发布前的旧 generation。

### 10.6 构建

`apply` 不限制。`vite build` 时跑同一管线，虚拟模块成为静态 ESM，Rollup/Rolldown 处理其中的 `import()` 作为异步分块。

SSR 构建（`config.build.ssr === true`）：同样导出 `RouteObject[]`。loader/action 会进该包。v1 不按文件名隔离服务端模块；浏览器包同样会包含被路由表引用的 loader/action。需要 SSR 专用逻辑时由应用自行拆分入口，插件不代劳。

---

## 11. 路由约定完备说明（实现者与用户共用）

### 11.1 五种目录与 URL

以扫描根 `{root}/src/routes` 且生成根节点为例。

```
src/routes/
├── layout.tsx                 → 根 Component，path: '/'
├── about/
│   └── page.tsx               → /about
├── users/
│   └── [id]/
│       └── page.tsx           → /users/:id
├── files/
│   └── [...rest]/
│       └── page.tsx           → /files/*
├── (marketing)/
│   ├── layout.tsx             → 无 path，包裹子路由
│   ├── index/
│   │   └── page.tsx           → /
│   └── pricing/
│       └── page.tsx           → /pricing
└── dashboard/
    ├── layout.tsx
    ├── index/
    │   └── page.tsx           → /dashboard
    └── settings/
        └── page.tsx           → /dashboard/settings
```

对应树（简化；无 `lazyOptions` 时全部 eager 静态 import）：

```ts
import RootLayout from '/src/routes/layout.tsx'
import MarketingLayout from '/src/routes/(marketing)/layout.tsx'
import MarketingIndex from '/src/routes/(marketing)/index/page.tsx'
import PricingPage from '/src/routes/(marketing)/pricing/page.tsx'
import AboutPage from '/src/routes/about/page.tsx'
import DashboardLayout from '/src/routes/dashboard/layout.tsx'
import DashboardIndex from '/src/routes/dashboard/index/page.tsx'
import SettingsPage from '/src/routes/dashboard/settings/page.tsx'
import FilesSplat from '/src/routes/files/[...rest]/page.tsx'
import UserPage from '/src/routes/users/[id]/page.tsx'

[
  {
    id: '__root',
    path: '/',
    Component: RootLayout,
    children: [
      {
        id: '(marketing)',
        Component: MarketingLayout,
        children: [
          { id: '(marketing)/index', index: true, Component: MarketingIndex },
          { id: '(marketing)/pricing', path: 'pricing', Component: PricingPage },
        ],
      },
      { id: 'about', path: 'about', Component: AboutPage },
      {
        id: 'dashboard',
        path: 'dashboard',
        Component: DashboardLayout,
        children: [
          { id: 'dashboard/index', index: true, Component: DashboardIndex },
          { id: 'dashboard/settings', path: 'settings', Component: SettingsPage },
        ],
      },
      {
        id: 'files',
        path: 'files',
        children: [
          { id: 'files/[...rest]', path: '*', Component: FilesSplat },
        ],
      },
      {
        id: 'users',
        path: 'users',
        children: [
          { id: 'users/[id]', path: ':id', Component: UserPage },
        ],
      },
    ],
  },
]
```

（实际 children 顺序按 §9.7.1，上树为示意。）

### 11.2 省略根节点

```
src/routes/
├── (app)/
│   ├── layout.tsx
│   └── dashboard/page.tsx
└── (auth)/
    ├── layout.tsx
    └── login/page.tsx
```

导出：

```ts
import AppLayout from '/src/routes/(app)/layout.tsx'
import DashboardPage from '/src/routes/(app)/dashboard/page.tsx'
import AuthLayout from '/src/routes/(auth)/layout.tsx'
import LoginPage from '/src/routes/(auth)/login/page.tsx'

[
  {
    id: '(app)',
    Component: AppLayout,
    children: [{ id: '(app)/dashboard', path: 'dashboard', Component: DashboardPage }],
  },
  {
    id: '(auth)',
    Component: AuthLayout,
    children: [{ id: '(auth)/login', path: 'login', Component: LoginPage }],
  },
]
```

无 `{ path: '/' }` 包裹。`createBrowserRouter` 允许顶层多个 pathless layout。

### 11.3 合法 / 非法对照

| 结构 | 结果 |
| --- | --- |
| `(auth)/page.tsx` | E201 |
| `about/page.tsx` + `about/layout.tsx` | E202 |
| `[...all]/extra/page.tsx` | E203 |
| `index/about/page.tsx` | E204 |
| `about/page.tsx` + `about/Page.tsx`（真两文件） | E103 |
| `about/loader.ts` + `route.ts` 里 `loader` | E301 |
| `users/[id]` 与 `users/[slug]` 兄弟 | E402 |
| `index/` 与另一个 `index: true` 兄弟 | E403 |
| `blog/components/Button.tsx` 且 exclude 含 `**/components/**` | 忽略 |
| `about/utils.ts` | 忽略 |
| `dashboard/page.tsx` + `dashboard/settings/page.tsx` | 合法 + W009 |

### 11.4 推荐目录模式

需要「布局 + 默认页 + 子页」时：

```
dashboard/
  layout.tsx          # 含 <Outlet />
  index/page.tsx      # /dashboard
  settings/page.tsx   # /dashboard/settings
```

不要把默认页写成 `dashboard/page.tsx` 同时再挂子目录。

需要「一组路由共享布局但不增加 URL 段」时用分组目录。

需要 404 时在合适的父节点下建 `[...splat]/page.tsx`。

---

## 12. Devtools 模块

### 12.1 启用条件

```
command === 'serve' && options.devtools !== false && 扫描根解析完成
```

生产构建：`createDevtoolsPlugin` 返回 `apply: 'serve'` 的插件，构建阶段不出现。

### 12.2 形态

对标 Vue Devtools / TanStack Router Devtools 的**页内浮层**，而不是独立浏览器扩展。

组成：

1. **服务端中间件** `GET /__routecraft/`：返回面板 HTML（调试备用，可单独打开）。
2. **`GET /__routecraft/api/manifest`**：当前 Manifest JSON。
3. **`transformIndexHtml`**：向 HTML 注入一条 `<script type="module" src="/@id/__x00__virtual:routecraft/devtools-client">`。
4. **虚拟模块** `virtual:routecraft/devtools-client`：浮层 UI。
5. **WS 事件** `routecraft:tree-update`：面板刷新。

注入失败（非 HTML 入口、框架接管 `transformIndexHtml`）时，用户仍可访问 `/__routecraft/`。文档说明该回退。

### 12.3 UI 规格

浮层默认收起，右下角 40×40 按钮，文案 `RC`，`aria-label="RouteCraft Devtools"`。

展开后三栏：

| 栏 | 内容 |
| --- | --- |
| 左：文件系统 | 来自扫描快照：含 exclude / outside / cycle / dangling stub（灰 + 诊断码）、属性文件徽章 |
| 中：路由树 | 来自当前快照的 IR；`ok === false` 时显示空树 + 横幅「生成失败」，不回放上一份 IR |
| 右：详情 | id、kind、URL pattern、文件映射、lazy 矩阵（延迟取得，非拆包承诺）。`handle` 只显示「来自 route.ts」或字面量摘要（若 AST 能看到对象字面量键名）；**不** `JSON.stringify` 运行时值，因为管线不执行 `route.ts` |

交互：

- 左栏点击文件：尝试 `fetch` 不打开编辑器（v1 不做 IDE 协议）；显示绝对路径供复制。
- 中栏点击节点：右侧详情。
- `Esc` 关闭。
- 本地记住开关状态：消费方浏览器使用 `sessionStorage` 键 `routecraft.devtools.open`（`'1'` / 缺省）。不要用 `localStorage`，避免跨项目串扰。

样式：自包含 CSS，不依赖宿主 Tailwind。深色半透明面板，不影响宿主点击穿透（展开时有遮罩，收起时只有按钮）。

z-index：`2147483000`。

### 12.4 Manifest 形状

```ts
export interface RoutecraftManifest {
  version: 1
  generation: number
  ok: boolean
  generatedAt: number
  routesFolder: string          // 相对 viteRoot；项目外则为绝对 POSIX
  omittedRoot: boolean
  diagnostics: Diagnostic[]
  files: ManifestFileNode       // 来自扫描快照，含 excluded / invalid
  routes: ManifestRouteNode[]   // ok 时来自 IR；失败时 []
  handlePreview?: never         // 不提供运行时 handle 值
}

export interface ManifestFileNode {
  name: string
  relPath: string
  type: 'dir' | 'file'
  kind?: DirKind
  slot?: keyof FileSlots
  excluded?: boolean
  invalid?: boolean
  children?: ManifestFileNode[]
}

export interface ManifestRouteNode {
  id: string
  kind: DirKind
  path?: string
  index?: true
  urlPattern: string            // 如 /users/:id
  caseSensitive?: boolean
  lazy: Partial<Record<keyof LazyOptions, boolean>>
  files: Partial<Record<string, string>>  // 槽位 → 相对路径
  children: ManifestRouteNode[]
}
```

`urlPattern` 算法：从根拼 path；index 节点使用父 pattern；group 不追加段；根 `'/'` 与子 `'about'` → `/about`；注意不要出现 `//`。

### 12.5 安全

Devtools 中间件仅绑定 Vite 开发服务器。不在 `configurePreviewServer` 注册。不读取扫描根以外的文件。API 不接受任意路径参数。

---

## 13. 文档模块

文档模块是本仓库面向人类的说明体系，要求达到常规开源插件标准。

### 13.1 信息架构

| 文档 | 受众 | 位置 | 是否发布到 npm 包 |
| --- | --- | --- | --- |
| README.md | 所有人 | 仓库根 | 是（npm 首页） |
| 本设计文档 | 贡献者 / 实现者 | `docs/routecraft-design.md` | 否（files 字段不包含也可；仓库公开即可） |
| 需求原文 | 贡献者 | `docs/requirement.md` | 否 |
| 用户指南 | 使用者 | `docs/site/`（VitePress） | 否，CI 发布 GitHub Pages |
| CHANGELOG | 使用者 | `CHANGELOG.md` | 是 |
| Skill | Agent | `skill/SKILL.md` | 是 |

### 13.2 README 必备章节

1. 一句话介绍 + 徽章（npm / node / license）
2. 特性列表（目录即路由、数据路由、lazy、devtools、skill）
3. 安装（pnpm / npm / yarn）
4. 最小 Vite 配置与 `main.tsx`
5. 最小目录示例
6. 配置项表（四项）
7. 链接：完整指南、设计文档、Skill
8. 与 Framework Mode / `@react-router/fs-routes` 的差异（本插件面向 Data Mode）
9. License

### 13.3 VitePress 用户指南目录

```
docs/site/
  index.md                      # 落地页
  guide/
    getting-started.md
    directory-conventions.md    # 五种目录
    files.md                    # 属性文件
    route-config.md             # route.ts / defineRoute / lazyOptions
    root-node.md                # 何时省略根节点
    exclude.md
    ids.md
    lazy.md
    hmr.md
    typescript.md
    troubleshooting.md
  devtools.md
  skill.md
  api/
    plugin-options.md
    virtual-modules.md
    define-route.md
    diagnostics.md
```

用户指南必须包含可复制的正例与反例，并与 §11 一致。语气为教程，不复制本文全部实现细节。

### 13.4 文档与实现同步规则

- 诊断码、配置项、文件名白名单若变更，必须同时改：本文、用户指南、Skill、README 配置表。
- 发布前用测试夹具生成附录示例，人工核对指南中的树。

---

## 14. Skill 模块

### 14.1 目的

当消费 RouteCraft 的项目用 AI 代理（Claude Code、Cursor、Codex 等）开发时，代理容易按 Next.js App Router 或 Remix fs-routes 的习惯写文件。Skill 用短规则把代理钉在本插件约定上。

### 14.2 交付物

```
skill/
  SKILL.md                 # 主技能（≤ 500 行，指令型）
  references.md            # 可选：完整对照表，SKILL 用链接引用
```

`package.json` 的 `files` 包含 `skill/`。用户指南说明安装方式：

- Claude Code：复制到消费方 `.claude/skills/routecraft/SKILL.md`
- 或在消费方 CLAUDE.md 中写 `@node_modules/routecraft/skill/SKILL.md`

### 14.3 `SKILL.md` 内容大纲（实现时按此撰写）

1. YAML frontmatter：`name: routecraft`，`description` 含触发词（新增页面、路由、loader、react-router 数据路由、目录即路由）。
2. 先读消费方 `vite.config` 确认 `routesFolder` 与 `exclude`。
3. 硬规则列表（禁止 page+layout 同目录、禁止 group 下放 page、index/splat 无子目录、只用白名单文件名、只用 Component 家族）。
4. 「如何新增页面」步骤：建目录 → `page.tsx` 默认导出 → 需要布局则父级 `layout.tsx` + 本级改 `index/page.tsx`。
5. 「如何加 loader/action/middleware/errorBoundary」。
6. `route.ts` 只放允许字段；与文件冲突会构建失败。
7. 动态 / 通配 / 分组 / 索引目录名模板。
8. 反模式：不要写 `routes/dashboard.tsx` 扁平文件；不要用 `$id`；不要用 `_index`；不要写 `element:`。
9. 改完目录后提醒：Devtools 查看 URL pattern；无需手动改路由表。

Skill **不得**教代理去改 `virtual:routecraft` 生成结果。

---

## 15. 公开类型完整清单

```ts
// 以下为实现必须落地的公共类型（可放 src/types.ts 再 re-export）

export interface RoutecraftOptions { /* §6.1 */ }
export interface IdGeneratorContext { /* §9.6 */ }
export type IdGenerator = (ctx: IdGeneratorContext) => string

export type LazyableKey =
  | 'Component'
  | 'loader'
  | 'action'
  | 'middleware'
  | 'ErrorBoundary'
  | 'HydrateFallback'
  | 'shouldRevalidate'
  | 'handle'

export type LazyOptions = Partial<Record<LazyableKey, boolean>>

export interface RouteConfig { /* §9.4.1 */ }

export interface Diagnostic { /* §9.10 */ }
export interface RoutecraftManifest { /* §12.4 */ }
```

内部类型不从根导出。

---

## 16. 诊断代码表

### 16.1 Error

| 码 | 规则 | 含义 |
| --- | --- | --- |
| E101 | R02 | 非法目录名 |
| E104 | — | 符号链接真实路径越出扫描根（目录或属性文件） |
| E105 | — | 符号链接断链或无法解析 |
| E102 | — | 兄弟目录仅大小写不同 |
| E103 | R07 | 同一槽位两个文件 |
| E201 | R03 | 分组目录出现 page |
| E202 | R04 | page 与 layout 共存 |
| E203 | R05 | 通配目录存在子目录 |
| E204 | R06 | 索引目录存在子目录 |
| E301 | R08 | route.ts 与属性文件重复配置 |
| E302 | R09 | route.ts 含禁止键 |
| E303 | R10 | route.ts 默认导出非法 |
| E304 | R11 | lazyOptions 非法 |
| E305 | R16 | route.ts.middleware 不是数组 |
| E307 | — | route.ts 无 default export |
| E308 | R21 | 结构字段 `id` / `caseSensitive` / `lazyOptions` 不是字面量，或顶层计算属性名 |
| E309 | — | `route.ts` 对象字面量顶层键重复 |
| E401 | R12 | id 冲突 |
| E402 | R13 | URL 段冲突 |
| E403 | R14 | 多个 index 兄弟 |
| E404 | R15 | 多个 splat 兄弟 |
| E500 | — | 内部不变式破坏（生成了 element 等）——测试用断言 |

### 16.2 Warning

| 码 | 含义 |
| --- | --- |
| W001 | 扫描根不存在，导出 `[]` |
| W002 | exclude 模式试图排除扫描根，已忽略该模式 |
| W003 | 符号链接循环 |
| W004 | 扫描节点过多 |
| W005 | 扫描根为空，导出 `[]` |
| W006 | 删除空目录节点 |
| W007 | route.ts 未知键 |
| W008 | index 节点无 Component |
| W009 | 含 children 的节点使用 page 而非 layout |
| W010 | 大小写不同的静态兄弟段 |
| W011 | `lazyOptions.X === true` 但该属性没有来源，已忽略 |
| W013 | `configResolved.root` 与预计算项目根不一致，已按最终 root 重算扫描目录 |
| W014 | 重算后扫描根不在已解析的 `server.fs.allow` 中，开发期可能 403 |

所有 error 消息必须包含 `relPath`。不得使用含糊的 `Invalid route`。

---

## 17. 测试设计

### 17.1 原则

- 管线纯函数测试不启动 Vite（除 `plugin.test.ts`）。
- 每个需求规则至少一条正例、一条反例。
- 代码生成测试对字符串做规范化后快照（把绝对根替换为 `{ROOT}`）。
- 夹具放在 `test/fixtures/<case-name>/routes/**`。

### 17.2 必测矩阵

| 用例 | 断言 |
| --- | --- |
| 默认扫描根缺失 | W001，代码 `export const routes = []` |
| 仅分组目录 | `omittedRoot === true`，顶层无 `path: '/'` |
| 根上有 layout | 有根节点 `id === '__root'` |
| 子目录名为 `root` | 默认 id 为 `root`，与 `__root` 不冲突 |
| 子目录名为 `__root` | 默认 id 为 `./__root` |
| `route.ts` 导出标识符 | E303 |
| `id: generateId()` | E308 |
| 五种目录名 | path / index 字段 |
| 非法目录名 `user profile`、`[id`、`(_g)`、`[... ]` | E101 |
| group + page | E201 |
| page + layout | E202 |
| splat 子目录 | E203 |
| index 子目录 | E204 |
| exclude `**/components/**` | 不出现该子树节点 |
| `loader.ts` + route.ts.loader | E301 |
| 无 lazyOptions | 全部静态 import，节点无 `lazy` 字段 |
| `lazyOptions: { Component: true }` | 仅 `Component` 走动态 import；其余 eager |
| id 默认值 | `(auth)/login` |
| 自定义 idGenerator | 覆盖；冲突 E401 |
| 动态兄弟 `[id]` `[slug]` | E402 |
| 生成代码不含 `element` | 快照 |
| index 节点无 children 键 | 快照 |
| 兄弟排序 | index → group → static → dynamic → splat |
| 属性文件 symlink 指向扫描根内 | 按约定收录，import 使用扫描树内路径 |
| 属性文件 symlink 指向扫描根外 | E104，不读目标，不进 `inspectRouteConfigs` |
| 断链的 `route.ts` | E105 |
| `../shared/routes` 开发 + 生产 | `file:` 导入可解析；`server.fs.allow` 为追加 |
| 成功重建 | `virtual:routecraft` 与 `virtual:routecraft/manifest` 的 `generation` 相同 |
| 非白名单文件 symlink 越界或断链 | 不影响生成（R01） |
| 未配置 `root` | 扫描目录相对 `process.cwd()` |
| 相对 `root: 'packages/app'` | 解析为绝对路径后再拼 `src/routes` |
| 用户未设 `server.fs.allow` 且扫描根在项目外 | allow 含 `searchForWorkspaceRoot(cwd)` 与扫描根 |

### 17.3 插件测试

使用 `vite` 的 `createServer` + 临时目录：

- `ssrLoadModule('virtual:routecraft')` 得到数组。
- 必测闭环：新增合法路由 → 引入冲突（诊断 + 虚拟模块 throw）→ 修复后恢复 → 连续 rename 后最终状态正确 → 路由模块与 Devtools Manifest 的 `generation` 一致。

---

## 18. 实现路线图

实现必须按阶段提交，每一阶段有可运行的测试。

### 阶段 A — 纯函数核心（无 Vite）

1. `constants.ts` / `types.ts` / `diagnostics.ts`
2. `parse/dir-name.ts` + 单测
3. `parse/files.ts` + 单测
4. `fs/scan.ts`（扫描期 exclude 剪枝、符号链接）+ `parse/tree.ts`
5. `validate/rules.ts`（R01–R07、R19）
6. `ir/id.ts` / `ir/sort.ts` / `ir/build.ts`（暂不加载 route.ts）
7. `validate/path-conflict.ts`

### 阶段 B — route.ts 与 codegen

1. `defineRoute` + RouteConfig 类型
2. `inspectRouteConfigs`（TypeScript AST 读键，不执行模块）
3. R08–R11、R16、R21、E309
4. `codegen/module.ts` + 快照
5. lazy / eager 分支

### 阶段 C — Vite 插件

1. `plugin/core.ts` 虚拟模块
2. 扫描根缺失警告
3. watch + 统一失效全部虚拟模块 + full reload
4. `virtual.d.ts`
5. 最小 playground；项目外 `routesFolder` 的 dev/build 用例

### 阶段 D — Devtools

1. Manifest
2. 中间件 + 客户端浮层
3. WS 刷新
4. `devtools: false` 不注入

### 阶段 E — 文档与 Skill

1. README
2. VitePress 骨架与核心指南页
3. `skill/SKILL.md`
4. CHANGELOG 起稿

阶段 C 完成即具备「可在真实 Vite 应用使用」的最小闭环。不得在 A 未测通时写插件胶水。

---

## 19. 实现约束清单（编码时逐条遵守）

1. 生成的 `RouteObject` **禁止**出现键 `element`、`errorElement`、`hydrateFallbackElement`。
2. 只识别 §8.3 的文件名；`loader.tsx`、`Page.ts`、`page.jsx` 都不算属性文件。
3. 通配节点 `path` 必须是 `"*"`，不得写成 `"*param"` 或 `":*param"`。
4. 动态节点 `path` 必须是 `":" + paramName`。
5. 索引节点必须 `index: true`，且不得有 `path`、`children`。
6. 分组节点不得有 `path`、`index`、`page`。
7. 根节点（若生成）`path` 必须是 `"/"`。
8. `middleware` 保序，不做排序、不去重。
9. 仅当 `lazyOptions.X === true` 时该属性进入 `LazyRouteObject`；默认全部 eager。lazy 保证延迟取得，不保证独立 chunk。
10. 扫描根不存在 → 警告 + `[]`，不是异常退出。
11. Devtools 默认开，生产永远关，`devtools: false` 开发也关。
12. 诊断必须带 code 与路径。
13. 内部路径 POSIX。以 `/` 开头的 `routesFolder` 相对 Vite root，不是 OS 根。
14. 不跟随越出扫描根 realpath 的符号链接（目录与属性文件皆 E104）。断链 E105。`route.ts` 自己 import 的模块由用户模块图负责。
15. 包为 ESM，入口 `routecraft()`。
16. `route.ts` 结构字段必须是字面量；业务属性以 import 引用。不执行用户配置模块。
17. 被路由表引用的模块均可进入浏览器包，包括 loader/action。
18. 根节点默认 id 为 `__root`。
19. 一次重建发布一份带 `generation` 的完整快照；失败不混用上一份 IR。发布后失效全部相关虚拟模块再发事件。
20. `routesFolder` 在 `config` 用自行解析的绝对项目根预计算；`configResolved` 与最终 root 核对。未配置 `server.fs.allow` 时用 `searchForWorkspaceRoot` 保留默认工作区范围。`server.fs.allow` 只约束开发服务器。

---

## 20. 附录 A — 端到端夹具（实现快照金标准）

### A.1 文件系统

```
src/routes/
  layout.tsx
  errorBoundary.tsx
  loader.ts
  route.ts                         # { handle: { root: true } }
  index/
    page.tsx
  about/
    page.tsx
  (auth)/
    layout.tsx
    login/
      page.tsx
      action.ts
    register/
      page.tsx
  dashboard/
    layout.tsx
    index/
      page.tsx
    settings/
      page.tsx
      loader.ts
    users/
      [id]/
        page.tsx
        loader.ts
        route.ts                   # { lazyOptions: { loader: true }, handle: { breadcrumb: 'User' } }
  files/
    [...path]/
      page.tsx
  blog/
    components/                    # exclude: ['**/components/**']
      Card.tsx
    [slug]/
      page.tsx
```

配置：`{ exclude: ['**/components/**'] }`。

### A.2 期望 IR 要点

- 生成根节点 `id: "__root"`，`path: "/"`。
- 根 `ErrorBoundary` 来自 `errorBoundary.tsx`，`loader` 来自 `loader.ts`，`handle` 来自 `route.ts`。
- 不存在 `blog/components` 节点。
- `dashboard/users/[id]` 的 Component **eager**（静态 import）；因 `lazyOptions.loader === true`，loader 仅位于 `lazy.loader`，生成节点没有顶层 `loader`（不自动写 boolean 占位）。
- `(auth)/login` 的 `action` **eager**（无 lazyOptions）。
- `files/[...path]` 的 `path === "*"`，无 children。
- 根下 `index/` 为索引节点（`index: true`）。`(auth)` 没有 `index/`。
- URL：`/`、`/about`、`/login`、`/register`、`/dashboard`、`/dashboard/settings`、`/dashboard/users/:id`、`/files/*`、`/blog/:slug`。

实现阶段 B 结束时，本夹具的 codegen 快照应入库。

---

## 21. 附录 B — 与 react-router v8 的对应关系

| RouteCraft | react-router v8 Data Mode |
| --- | --- |
| 目录树 | `RouteObject[]` 的 `children` 树 |
| `page` / `layout` | `Component` |
| `errorBoundary` | `ErrorBoundary` |
| `hydrateFallback` | `HydrateFallback` |
| `loader.ts` | `loader` |
| `action.ts` | `action` |
| `middleware.ts` | `middleware` |
| `route.ts.shouldRevalidate` | `shouldRevalidate` |
| `route.ts.handle` | `handle` |
| `route.ts.unstable_validateParams` | `unstable_validateParams` |
| `route.ts.caseSensitive` | `caseSensitive` |
| `lazyOptions` | `lazy: LazyRouteObject` |
| 分组目录 | 省略 `path` 的 layout route |
| 索引目录 | `index: true` |
| `[param]` | `path: ":param"` |
| `[...param]` | `path: "*"` |
| 扫描根节点 | 顶层 `{ path: "/" }` |

不使用的 RR 能力：`element` 家族、Framework `routes.ts` DSL、`@react-router/fs-routes`。

`lazy` 禁止返回的键（id/path/index/children/caseSensitive/unstable_validateParams）由目录约定与 eager 字段提供，绝不放入 `lazy` 对象。

以上对应 react-router 8.5.4 Data Mode 的 `RouteObject` / `LazyRouteObject` / `LazyRouteFunction`（见官方 Route Object 文档与 `packages/react-router/lib/router/utils.ts`）。类型验收与运行时验收必须分开：虽然类型允许 `loader` / `action` boolean，真实 `createMemoryRouter` 已证实自动占位会阻止同名 lazy 函数（§9.5.3）。现有真实 GET、POST 重验证与 lazy middleware 用例已通过；生成形状不得包含自动 boolean，占位不能因类型接受而恢复。其他版本及尚未执行的用例仍须单独验证。

---

## 22. 附录 C — 消费方 TypeScript 最小配置

```ts
// src/vite-env.d.ts
/// <reference types="vite/client" />
/// <reference types="routecraft/virtual" />
```

`route.ts`：

```ts
import { defineRoute } from 'routecraft/route'

export default defineRoute({
  handle: { title: 'About' },
})
```

组件文件必须 `export default function ...`。命名导出不被识别。v1 不对 `page.tsx` / `loader.ts` 等属性文件做导出形状的静态检查；缺 default 由 Vite 在加载该模块时失败。`route.ts` 必须是对象字面量或 `defineRoute({ ... })`，结构字段必须是字面量（§9.4.3）。

浏览器路由引用的所有模块都必须能安全进入客户端，包括 `loader.ts` / `action.ts`。v1 不提供服务端专属路由模块的自动隔离。

---

## 23. 修订记录

| 版本 | 日期 | 说明 |
| --- | --- | --- |
| 1.0.0 | 2026-12-11 | 首版，覆盖 requirement.md 全部已陈述规则，并补全实现所需的未陈述决策（lazy 默认策略、根 path、HMR、虚拟模块、诊断码、Devtools 形态、文档/Skill 交付物） |
| 1.1.0 | 2026-12-11 | 评审修订：lazy 改为 opt-in（默认 eager）；修正 `routesFolder` 绝对路径解析、E101 失败语义、交叉引用、附录 A 夹具与 lazy 对齐 |
| 1.2.0 | 2026-12-11 | 评审修订：管线改为 Scan → Exclude → Parse；`route.ts` 只做 AST 检查、不执行；HMR 去掉 accept 桩只保留 full-reload；§11 示例改为 eager；删除 E306；修正附录 A 与非法目录名举例 |
| 1.3.0 | 2026-12-11 | 吸收外部评审：结构字段必须字面量（删 W012、加 E308）；lazy 只保证延迟取得不保证拆包；明确客户端边界；默认根 id 改为 `__root`；扫描期剪枝与符号链接越界；Devtools 用扫描快照；重建 generation 快照 |
| 1.3.1 | 2026-12-11 | 复评补齐：属性文件符号链接同样做 E104/E105；`config` 钩子完成路径规范化与 `fs.allow` 追加；发布快照后统一失效全部虚拟模块；stub 类型可缺省 realPath；AST 顶层键约束与 E309 |
| 1.3.2 | 2026-12-11 | 复评：`config` 自行解析绝对 root 并与 `configResolved` 核对；未配置 `fs.allow` 时用 `searchForWorkspaceRoot`；删除「allow 影响构建」；链接检查仅针对白名单属性文件 |
| 1.3.3 | 2026-12-11 | React Router 8.5.4 真实 GET / POST 证实顶层 `loader: true` / `action: true` 会屏蔽同名 lazy 并导航报错；禁止自动 boolean 占位，仅生成 lazy 对象键，保留用户显式 boolean；修订示例、固定快照、无顶层字段断言及类型消费形状。无占位的真实 GET / POST 重验证用例已执行通过，类型允许 boolean 不替代运行时约束 |
