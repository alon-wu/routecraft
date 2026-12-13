# 虚拟模块 API

虚拟模块由 Vite 插件生成，不对应消费方磁盘上的路由表文件。不要创建同名文件或编辑生成结果。

## 路由模块

| 导入路径 | 导出 | 类型 |
| --- | --- | --- |
| `virtual:routecraft` | `default`、`routes` | `RouteObject[]` |
| `virtual:routecraft/routes` | 同上，路由模块别名 | `RouteObject[]` |
| `virtual:routecraft/manifest` | `default`、`manifest` | `RoutecraftManifest` |

```tsx
import { createBrowserRouter, RouterProvider } from 'react-router'
import routes from 'virtual:routecraft'

const router = createBrowserRouter(routes)

export default function App() {
  return <RouterProvider router={router} />
}
```

应用自行创建 router。默认与命名导出是同一套路由数据，不必重复创建 router；使用别名不会额外生成一套约定。

## 类型入口：必须显式加载

在消费方 `src/vite-env.d.ts` 写：

```ts
/// <reference types="vite/client" />
/// <reference types="vite-plugin-routecraft/virtual" />
```

确保该文件被 tsconfig include。另一种用法是在消费方原有 `compilerOptions.types` 中合并加入 `"vite-plugin-routecraft/virtual"`，保留其他条目。

`vite-plugin-routecraft/virtual` 仅提供声明，不是运行时模块。反例：

```ts
import 'vite-plugin-routecraft/virtual' // 错误：不要让浏览器导入类型入口
```

默认不写 `routecraft.generated.d.ts`，不要求提交任何生成类型文件。虚拟模块导入只能在启用插件的 Vite 环境中解析；单独运行未经 Vite 处理的 Node 脚本不能直接解析此协议。

## Manifest

```ts
import manifest, { manifest as current } from 'virtual:routecraft/manifest'

console.log(manifest === current)
console.log(manifest.generation, manifest.ok, manifest.omittedRoot)
```

顶层字段：

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `version` | `1` | Manifest 数据格式版本，不是 npm 版本 |
| `generation` | `number` | 每次重建递增的结果序号 |
| `ok` | `boolean` | 当前生成是否成功 |
| `generatedAt` | `number` | 生成时间戳 |
| `routesFolder` | `string` | 相对 Vite root；项目外为绝对 POSIX 路径 |
| `omittedRoot` | `boolean` | 是否按约定省略根节点 |
| `diagnostics` | `Diagnostic[]` | 当前结果的错误与警告 |
| `files` | `ManifestFileNode` | 扫描文件树，含排除与非法状态 |
| `routes` | `ManifestRouteNode[]` | 成功时当前路由树，失败时 `[]` |

文件节点包括 `name`、`relPath`、`type: 'dir' | 'file'`，以及可选的 `kind`、`slot`、`excluded`、`invalid`、`children`。

路由节点包括 `id`、`kind`、可选 `path`、`index: true`、`caseSensitive`，以及 `urlPattern`、`lazy`、`files`、`children`。`files` 表示槽位到相对文件路径的映射，`lazy` 是按属性的 boolean 状态。

- group 不追加 URL 段，index 使用父 pattern；`/` 与 `about` 拼为 `/about`。
- lazy 状态只表示延迟取得，不证明已经形成独立异步 chunk。
- 没有函数或运行时 `handle` 值，也没有 `handlePreview`。检查配置时不会执行用户模块。

## 开发与生产

开发服务器另有 HTTP 端点 `/__routecraft/api/manifest`，返回当前 Manifest JSON；`/__routecraft/` 是面板回退入口。它们只在 Devtools 启用的 Vite 开发服务器存在。

Manifest **虚拟模块在生产构建仍生成**，与开发面板是否存在无关。生产代码若导入它，数据可能进入包；不需要时不要导入。Devtools 客户端不会作为生产面板注入。

## 生成失败与更新

生成失败时，路由虚拟模块抛错，Manifest 则保留当前诊断与文件树，`ok: false`、`routes: []`。不会用旧路由树掩盖当前错误。

结构或 route.ts 变化会发布新 generation，更新相关虚拟模块，发送 `routecraft:tree-update`（`{ generation }`）并 full reload。普通组件内容变化由 Vite / React 处理，见 [HMR](../guide/hmr.md)。

`virtual:routecraft/devtools-client` 为插件注入的内部开发模块，不作为应用接入入口；应用只需导入上表的公开模块。
