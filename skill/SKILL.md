---
name: routecraft
description: 在 RouteCraft 项目新增页面、路由、loader、action、middleware 或维护 react-router 数据路由、目录即路由时使用；遵循 Vite Data Mode 的严格文件系统约定。
---

# RouteCraft 消费方开发规则

## 先确认项目

1. 阅读消费方 `vite.config.*`，确认已启用 `routecraft()`，读取实际 `routesFolder`、`exclude`。
2. 确认 ESM、React Router Data Mode 与项目已安装的 React Router `^8`。不要擅自迁移到 Framework Mode 或用 v7 冒充兼容。
3. 默认扫描目录是 Vite root 下的 `src/routes`。`routesFolder: '/src/routes'` 不是操作系统绝对路径；项目外用相对 `../`。
4. 全局选项只有 `routesFolder`、`exclude`、`idGenerator`、`devtools`。不要新增 `lazyDefaults`、`extensions`、`importMode`。
5. 若依赖未安装或离线，明确说明未验证；不要声称 registry 已发布、测试已通过。

## 硬规则

- 每个目录表示一个路由节点；普通文件不是独立路由。
- 同目录禁止同时出现 `page.tsx` 与 `layout.tsx`（含白名单大小写变体），否则 E202。
- 分组目录禁止直接放 `page.tsx`，否则 E201；默认页放其 `index/page.tsx`。
- `index` 与 `[...name]` 目录不得有未排除的子目录，分别 E204 / E203。
- 只使用下方白名单文件名和默认导出；不要将 `loader.tsx`、`page.jsx`、`PAGE.tsx` 当作等价名字。
- 路由组件仅用 `Component`、`ErrorBoundary`、`HydrateFallback` 家族；禁止 `element` 家族。
- `layout.tsx` 要渲染子路由时放 `<Outlet />`。有子节点的 `page.tsx` 虽合法但 W009，优先重构为布局 + 索引页。
- 默认全部 eager；只有路由自己的 `lazyOptions.X: true` 才启用该属性的 lazy。
- 所有被浏览器路由引用的模块都必须客户端安全，包括 loader/action 和 route.ts；禁止密钥、Node 专用 API、数据库连接。调用独立后端接口获取服务端能力。

## 五种目录

| 用途 | 写法 | URL 段 |
| --- | --- | --- |
| 静态 | `about/` | `about` |
| 动态 | `users/[id]/` | `users/:id` |
| 通配 | `files/[...rest]/` | `files/*`；参数读 `params['*']` |
| 分组 | `(auth)/login/` | `login`，不增加 auth 段 |
| 索引 | `dashboard/index/` | 父 URL `/dashboard` |

静态、动态及通配参数名以英文字母或 `_` 开头，后续只能用英文字母、数字、`_`、`-`。分组名必须以英文字母开头，不能用 `(_auth)`。`index` 区分大小写；`Index` 是静态段。空格、中文目录名、`[[id]]`、`$id` 非法。点文件和点目录忽略；其他非白名单文件忽略，但目录不能随意当成“辅助文件夹”。辅助目录应显式 exclude。

## 属性文件白名单

| 文件 | 默认导出 |
| --- | --- |
| `page.tsx` / `Page.tsx` | 页面组件 |
| `layout.tsx` / `Layout.tsx` | 布局组件 |
| `errorBoundary.tsx` / `ErrorBoundary.tsx` | 错误组件 |
| `hydrateFallback.tsx` / `HydrateFallback.tsx` | hydration 回退组件 |
| `loader.ts` | loader 函数 |
| `action.ts` | action 函数 |
| `middleware.ts` | 按顺序执行的 middleware 数组 |
| `route.ts` | 对象字面量或 `defineRoute({ ... })` |

同槽位两个真实文件触发 E103。命名导出不能替代默认导出。

## 新增页面

1. 在实际扫描根下建合法目录，例如 `about/`。
2. 新建 `about/page.tsx` 并默认导出组件。
3. 若需要共享布局与子页，使用以下结构，不要同目录放 page + layout：

```text
dashboard/
  layout.tsx
  index/page.tsx
  settings/page.tsx
```

```tsx
// dashboard/layout.tsx
import { Outlet } from 'react-router'
export default function DashboardLayout() {
  return <section><h1>控制台</h1><Outlet /></section>
}
```

4. 分组共享布局放在 `(auth)/layout.tsx`；登录页面放 `(auth)/login/page.tsx`。
5. 不要手写或编辑 `virtual:routecraft` 的生成结果；不需要维护手动路由表。

## 添加数据与错误处理

- 同路由目录添加 `loader.ts` / `action.ts`，默认导出对应函数。在 Data Mode 中它们可能运行于浏览器，不是服务端接口。
- 添加 `middleware.ts` 默认导出数组，保留消费方声明顺序，不排序、不去重；或者在 `route.ts` 写数组字面量 `middleware: [first, second]`。
- 添加 `errorBoundary.tsx` / `hydrateFallback.tsx` 并默认导出组件。
- 同一属性只能选属性文件或 `route.ts` 字段之一；两处同时定义会 E301，不能用覆盖优先级规避。
- 用户在 `route.ts` 显式写 loader/action boolean 是 RR 支持的配置值，应保留原值、不得当成 lazy 函数；boolean 不能替代真正的数据函数，通常应提供函数或独立属性文件。

## route.ts

```ts
import { defineRoute } from 'vite-plugin-routecraft/route'

export default defineRoute({
  id: 'user-detail',
  caseSensitive: true,
  handle: { title: '用户' },
  lazyOptions: { Component: true, loader: true },
})
```

只有存在对应属性来源时才配置 lazy；无来源会 W011。

lazy loader/action 只放在 `lazy.loader` / `lazy.action`，不要在路由顶层自动生成 `loader: true` / `action: true` 或其他 boolean 占位。React Router 8.5.4 的真实 GET / POST 已证实：顶层 `true` 会屏蔽同名 lazy 并导致导航报错；其运行时判断覆盖任何非 `undefined` 的同名静态值。去掉占位后的 GET、POST action 及 GET 重验证用例已通过。类型允许 boolean 不解除这项运行时限制。保留用户显式 boolean，但不把它解释为 lazy 函数；其他默认 eager 规则不变，其他版本或未执行场景仍须验证。

允许字段：`id`、`caseSensitive`、`handle`、`unstable_validateParams`、`shouldRevalidate`、`loader`、`action`、`middleware`、`ErrorBoundary`、`HydrateFallback`、`lazyOptions`。

- `id` 必须为字符串字面量；`caseSensitive` 必须为 boolean 字面量；`lazyOptions` 必须为对象字面量，键对应以下八项且值必须为 boolean 字面量：`Component`、`loader`、`action`、`middleware`、`ErrorBoundary`、`HydrateFallback`、`shouldRevalidate`、`handle`。
- 禁止结构表达式，例如 `id: makeId()`、`caseSensitive: flag`、`lazyOptions: defaults`。
- 默认导出只能是对象字面量或 `defineRoute({ ... })`；禁止导出变量、spread、工厂调用、计算属性名、重复键。
- 禁止 `path`、`index`、`children`、`Component`、`element`、`errorElement`、`hydrateFallbackElement`、`lazy`；这些由目录或属性文件推导。
- 不尝试在插件检查阶段执行 route.ts；业务属性最终由浏览器模块导入。
- lazy 仅表示延迟取得，不保证独立 chunk；需要更清晰的拆包边界，使用独立属性文件。

## 根与 id

- 默认根 id 是 `__root`，path 是 `/`；子目录 `__root/` 的默认 id 为 `./__root`。
- 非根默认 id 是扫描根相对目录路径，例如 `(auth)/login`、`users/[id]`。
- 仅当根无任何属性文件（含 route.ts），且至少一个直接子目录并全部是分组时，省略根。不要删除根布局后仍假定 `__root` 一定存在。
- 自定义 id 或生成器结果必须非空且全树唯一；重复 E401。
- 分组不隔离 URL：不同分组的同名 URL 仍冲突；动态兄弟 `[id]` 与 `[slug]` 也冲突 E402。

## 禁止的习惯迁移

- 不写 `routes/dashboard.tsx` 扁平页面。
- 不把 `$id` 当动态段；不要把 `_index` 当索引（它是静态段）。
- 不复制 Next.js `page.ts`、Remix `routes.ts` 或 Framework Mode DSL。
- 不把 loader/action 文件名当作服务端安全隔离。
- 不为修复生成结果去改虚拟模块或提交手工生成路由表。

## 完成检查

- 确认 `src/vite-env.d.ts` 包含 `/// <reference types="vite-plugin-routecraft/virtual" />`，并被 tsconfig include。
- 根据消费方脚本执行可用的类型检查和构建；只报告实际结果。
- 开发服务器中用 RC 浮层检查 URL pattern、id、lazy；注入失败打开 `/__routecraft/`。
- 目录、属性文件增删或 route.ts 变化会整页刷新；组件内容变更交给 Vite + React Fast Refresh。
- 报错先读诊断码和路径；失败时不把上一份路由树当作当前结果。
