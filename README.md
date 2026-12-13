# RouteCraft

[![CI](https://github.com/alon-wu/routecraft/actions/workflows/ci.yml/badge.svg)](https://github.com/alon-wu/routecraft/actions/workflows/ci.yml)
[![文档部署](https://github.com/alon-wu/routecraft/actions/workflows/docs.yml/badge.svg)](https://github.com/alon-wu/routecraft/actions/workflows/docs.yml)

[在线文档](https://alon-wu.github.io/routecraft/) · [GitHub](https://github.com/alon-wu/routecraft)

![npm 状态未验证](https://img.shields.io/badge/npm-unverified-lightgrey)
![Node 至少 22.22.0](https://img.shields.io/badge/node-%3E%3D22.22.0-brightgreen)
![License MIT](https://img.shields.io/badge/license-MIT-blue)

面向 **React Router Data Mode** 的 ESM Vite 插件：把严格约定的目录转换成 `RouteObject[]`，无需手写路由表。

> 当前为 `0.1.0` 发布候选，尚未发布到 npm。本地已锁定并验证 Node 24.14.0、Vite 8.4.2、React / React DOM 19.3.1、React Router 8.5.4、TypeScript 5.9.3 和 VitePress 1.6.4，包含发布压缩包的独立安装、类型检查、客户端 / SSR 构建与路由运行。声明支持范围为 Node >=22.22.0、Vite >=6、React / React DOM >=19.2.7、React Router `^8.0.0`；上述单组版本验证不等于完整范围都已验证。正式发布前仍须通过完整 `npm run check`，并确认 npm 包名、版本与发布权限。

## 特性

- 五类目录：静态、动态、通配、分组、索引。
- Data Mode：`loader`、`action`、`middleware` 与 `Component` 家族。
- 按路由、按属性 opt-in lazy；**默认全部 eager**，lazy 不等于独立拆包。
- 开发期页内 Devtools；无法注入时可访问 `/__routecraft/`。
- 随包 Skill 约束 AI 代理，避免混用 Next.js、Remix 的文件约定。
- TypeScript 虚拟模块声明；不需要提交生成的路由表。

## 安装

先在本仓库执行 `pnpm install --frozen-lockfile` 和 `npm run check`，再在**消费方 Vite + React + TypeScript 项目**安装验收生成的压缩包。将路径替换为实际仓库路径：

```sh
# pnpm
pnpm add file:../routecraft/.cache/release/routecraft-0.1.0.tgz
pnpm add react@">=19.2.7" react-dom@">=19.2.7" react-router@"^8.0.0"
pnpm add -D vite@">=6" @vitejs/plugin-react typescript @types/react @types/react-dom
```

```sh
# npm
npm install file:../routecraft/.cache/release/routecraft-0.1.0.tgz
npm install react@">=19.2.7" react-dom@">=19.2.7" react-router@"^8.0.0"
npm install -D vite@">=6" @vitejs/plugin-react typescript @types/react @types/react-dom
```

```sh
# yarn
yarn add file:../routecraft/.cache/release/routecraft-0.1.0.tgz
yarn add react@">=19.2.7" react-dom@">=19.2.7" react-router@"^8.0.0"
yarn add -D vite@">=6" @vitejs/plugin-react typescript @types/react @types/react-dom
```

确认 registry 已有目标版本后，才可将 `file:../routecraft/.cache/release/routecraft-0.1.0.tgz` 替换为 `routecraft@<已验证版本>`。当前离线环境无法确认 registry 状态；上述命令需要可用网络或完整离线缓存。

## 最小接入

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import routecraft from 'routecraft'

export default defineConfig({
  plugins: [react(), routecraft()],
})
```

```ts
// src/vite-env.d.ts
/// <reference types="vite/client" />
/// <reference types="routecraft/virtual" />
```

```tsx
// src/main.tsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import routes from 'virtual:routecraft'

const router = createBrowserRouter(routes)
const container = document.getElementById('root')
if (!container) throw new Error('缺少 #root 容器')

createRoot(container).render(
  <StrictMode><RouterProvider router={router} /></StrictMode>,
)
```

消费方的 `index.html` 应含 `<div id="root"></div>` 和指向 `/src/main.tsx` 的模块入口。插件不会自动修改入口文件。

```text
src/routes/
  layout.tsx
  index/page.tsx       → /
  about/page.tsx       → /about
  users/[id]/page.tsx  → /users/:id
```

```tsx
// src/routes/layout.tsx
import { Outlet } from 'react-router'
export default function Layout() {
  return <main><h1>RouteCraft</h1><Outlet /></main>
}
```

```tsx
// src/routes/index/page.tsx
export default function Home() {
  return <p>首页</p>
}
```

`about/page.tsx` 与 `users/[id]/page.tsx` 同样默认导出组件。目录中的 `page.tsx` 与 `layout.tsx` 不能共存；需要默认页时用 `layout.tsx` + `index/page.tsx`。分组目录不能直接含 `page.tsx`；索引和通配目录不能含子目录。

## 配置项

全局配置**仅四项**：

| 配置 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `routesFolder` | `string` | `'/src/routes'` | 相对 Vite root；POSIX `/` 前缀不是操作系统根路径 |
| `exclude` | `string[]` | `[]` | 相对扫描根的 POSIX glob，命中目录后剪枝 |
| `idGenerator` | `IdGenerator` | 内置生成器 | 根默认 `__root`，其他默认相对目录路径 |
| `devtools` | `boolean` | `true` | 只在开发服务器启用，build / preview 不注册面板 |

没有 `lazyDefaults`、`extensions`、`importMode`。lazy 仅在对应 `route.ts` 写 `lazyOptions: { Component: true }` 等字面量开启。`id`、`caseSensitive`、`lazyOptions` 都必须可静态提取；插件不执行 `route.ts` 检查配置。

lazy loader/action 仅生成 `lazy.loader` / `lazy.action`，顶层不自动写 boolean 占位。React Router 8.5.4 真实 `createMemoryRouter` 已证实顶层 `true` 会屏蔽同名 lazy 并导致 GET / POST 导航报错；无占位的 GET、POST action 及 GET 重验证用例已通过。类型允许 boolean 不代表该组合在运行时可用。用户 `route.ts` 显式 boolean 仍按 RR 支持值保留，不得当作 lazy 函数；其余默认 eager 规则不变。

仅当根无任何属性文件，且至少一个有效直接子目录并全部为分组时，省略根节点。其余非空场景生成 `path: '/'`、默认 `id: '__root'` 的根。

## 客户端安全边界

浏览器路由引用的 `route.ts`、`loader.ts`、`action.ts`、组件及其同步依赖均可能进入客户端包。文件名不是服务端边界；不要放密钥、Node 专用 API 或数据库连接。服务端能力应通过独立后端接口提供。

## 指南与 Skill

- [完整指南源码](docs/site/index.md) · [快速开始](docs/site/guide/getting-started.md)
- [目录约定](docs/site/guide/directory-conventions.md) · [配置 API](docs/site/api/plugin-options.md)
- [设计文档](docs/routecraft-design.md) · [Skill](skill/SKILL.md) · [更新记录](CHANGELOG.md)

Claude Code 可将 `skill/SKILL.md` 复制到消费方 `.claude/skills/routecraft/SKILL.md`，或在消费方 `CLAUDE.md` 写 `@node_modules/routecraft/skill/SKILL.md`。其他代理请按工具的技能加载方式引用同一文件。

指南使用 VitePress：在仓库根执行 `pnpm docs:dev` 启动开发站点，执行 `pnpm docs:build` 构建。站点默认 `base: '/'`，发布到子路径时通过 `DOCS_BASE` 设置；GitHub Pages 工作流会从部署配置读取该路径。

在线文档地址为 <https://alon-wu.github.io/routecraft/>。首次发布需在仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**，并将仓库 **About → Website** 设置为该地址。推送 `main` 分支的文档、依赖或部署工作流变更后会自动部署，也可在 Actions 中手动运行 `Deploy documentation`；是否上线以部署成功及站点实际可访问为准。

CI 会在推送、PR 或手动触发时，在 Linux、Windows、macOS 和 Node 22.22.0、24 的组合下运行 `npm run check`，覆盖类型检查、测试、包构建、消费方类型验证、文档构建及发布压缩包验收。

### 用独立应用做发布前验收

[在线路由实验室](https://alon-wu.github.io/routecraft/demo/) 展示五种目录路由、嵌套布局、数据读写和错误边界。[消费方源码](./test/consumer-app/) 使用 `virtual:routecraft` 生成路由，不导入插件源码。除浏览器操作外，还逐项验收设计文档 R01–R21 的规则，检查错误码与生成结果。下列命令都在仓库根目录运行，需先安装本仓库依赖：

| 命令 | 用途 |
| --- | --- |
| `npm run check:artifact` | 运行 `npm pack`，将应用复制到独立临时目录，只从 `.tgz` 安装插件，再执行消费方类型检查、客户端与 SSR 构建、内存路由导航。 |
| `npm run test:consumer` | 在上述检查后，用本机安装的 **Google Chrome** 分别访问开发站和生产预览站，实际操作导航、提交笔记、刷新详情页，并检查 Devtools API 是否只在开发环境提供。 |
| `npm run consumer:prepare` | 生成并保留已安装的临时应用。按输出的 `cd` 和 `npm run dev` 启动，在浏览器中手动验收。修改仓库里的示例或插件后，重新运行此命令生成新副本。 |

CI 的六组任务均做压缩包消费方验收，Ubuntu / Node 24 另跑 Chrome 流程。首次安装需要网络或完整 npm 缓存。测试不会发布到 npm：应用自身标记为 `private`，且根包的 `files` 不含 `test/`；验收脚本还逐项检查实际压缩包，一旦发现 `test/` 文件就失败。

## 与 Framework Mode 的差异

RouteCraft 生成 `RouteObject[]`，由应用调用 `createBrowserRouter`，属于 **Data Mode**。它不是 React Router Framework Mode，不提供服务器路由模块、服务端代码剥离或框架构建接管；也不使用 `@react-router/fs-routes` 的文件命名或 `routes.ts` DSL。不要把 `$id`、`_index`、扁平 `routes/dashboard.tsx` 当成等价写法。

## 发布前验证

- 实际解析并锁定 Node、Vite、React Router `^8` 及 VitePress 的可用版本，检查 peer 范围。
- 分别用选定 React Router 类型和真实运行时验收 `LazyRouteObject`、`lazy.middleware`、无顶层 loader/action 自动占位的生成形状；8.5.4 的已有 GET / POST 结果不代表其他版本或场景已验证。
- 执行类型检查、测试、包与站点构建；人工核对指南目录树与夹具。
- 检查包导出、`routecraft/virtual`、Skill 打包内容、License 与实际发布权限。

## License

MIT，见 [LICENSE](LICENSE)。
