# 排障与发布验证

先看控制台或 Vite overlay 中的诊断码、相对路径和修复提示，再到 [Devtools](../devtools.md) 对照当前文件树。完整码表见[诊断 API](../api/diagnostics.md)。

## 页面没有出现

1. 检查 `routesFolder` 相对的是最终 Vite root，而不是终端目录或操作系统根。默认 `/src/routes` 对应 `{viteRoot}/src/routes`。
2. 检查文件名是否精确命中白名单，组件是否 default export。
3. 检查目录或文件是否命中 exclude。辅助 `.tsx` 文件不会自动成为路由。
4. 检查父组件是否渲染 `<Outlet />`。
5. 检查是否发生生成错误。失败结果不会继续提供上一份成功路由树。

```text
# 错误：普通文件会被忽略
src/routes/about.tsx

# 正确
src/routes/about/page.tsx
```

W001 表示扫描根不存在或不是目录，导出空数组；W005 表示扫描结果为空。它们是警告，不是插件启动异常。

## 布局、默认页与通配报错

| 现象 | 处理 |
| --- | --- |
| E201，分组下有 page | 移到 `(group)/index/page.tsx` 或具体页面子目录 |
| E202，page 与 layout 共存 | 将 page 移到当前目录的 `index/page.tsx` |
| E203，通配下有子目录 | 通配只作为叶节点；将额外页面移到同级 |
| E204，index 下有子目录 | index 只作为叶节点；将页面移到父目录下 |
| W009，page 还有 children | 推荐改成 layout + index/page；若保留 page，必须自行渲染 Outlet |

## route.ts 校验失败

- E301：属性文件与 route.ts 定义重复，保留一处；不会自动覆盖。
- E302：删除 `path`、`index`、`children`、`Component`、`element` 家族或 `lazy`，改用约定目录与文件。
- E303 / E307：默认导出对象字面量或 `defineRoute({ ... })`；禁止导出变量、spread、工厂包装。
- E304 / E308：结构字段与 lazy 值直接写字面量，不用环境变量、表达式或对象变量。
- E305：`middleware` 写数组字面量。
- E309：删除重复顶层键，不依赖 JavaScript 的后值覆盖。

```ts
// 反例：导出变量不是受支持的静态形状
const config = { id: 'about' }
export default config
```

```ts
// 正例
import { defineRoute } from 'vite-plugin-routecraft/route'
export default defineRoute({ id: 'about' })
```

## URL 或 ID 冲突

- E401 是全树 ID 冲突；检查 `route.ts.id` 与 `idGenerator`。
- E402 是 URL 空间冲突；不同分组不隔离 URL，`[id]` 与 `[slug]` 也不会形成两个不同匹配。
- E403 / E404 是同一有效父 URL 空间中有多个索引 / 通配。
- v1 冲突比较区分大小写，但 React Router 默认匹配可能不区分；`About` 与 `about` 不应作为两个页面使用。同父静态段大小写差异会 W010，真实兄弟目录仅大小写不同也可能先触发 E102。

## Devtools 或类型入口不可用

浮层无法注入时访问同源 `/__routecraft/`。确认不是 build / preview，并且没有设置 `devtools: false`。Manifest 端点是 `/__routecraft/api/manifest`；它不接受任意文件路径参数。

TypeScript 找不到虚拟模块时，给被 include 的 `src/vite-env.d.ts` 加：

```ts
/// <reference types="vite/client" />
/// <reference types="vite-plugin-routecraft/virtual" />
```

不要把 `routecraft/virtual` 当运行时模块导入；检查实际安装包是否带相应类型导出，见[TypeScript](./typescript.md)。

## 项目外目录与 403

`routesFolder: '../shared/routes'` 可以指定项目外扫描根；POSIX `/shared/routes` 仍按 Vite root 相对路径解释。

W013 表示其他配置改变了最终 Vite root，插件已重算扫描目录；W014 表示重算后的扫描根不在最终开发服务器 allow 列表。必要时在消费方显式配置并保留已有或默认工作区允许范围：

```ts
import { resolve } from 'node:path'
import { defineConfig, searchForWorkspaceRoot } from 'vite'
import routecraft from 'vite-plugin-routecraft'

export default defineConfig({
  plugins: [routecraft({ routesFolder: '../shared/routes' })],
  server: {
    fs: {
      allow: [searchForWorkspaceRoot(process.cwd()), resolve('../shared/routes')],
    },
  },
})
```

该例假设 Vite root 是当前项目目录；已有 allow 条目须合并保留，已有 React 插件也要保留。`server.fs.allow` 只约束开发服务器，不是生产打包开关，更不能允许扫描根内部的链接越界。链接越界 E104、断链 E105 要修复实际链接目标。

## 发布前依赖与交付验证

下面是**待执行检查清单**，不是已通过的记录。网络 DNS 不可用时明确记录阻塞，不伪造 registry 结果：

1. 确认可用 Node >=22.22.0 与实际包管理器，安装并锁定真实依赖版本。检查 React Router 为 `^8.0.0`，Vite >=6，React / React DOM >=19.2.7，以及 React 插件与 VitePress 的 peer 兼容性。
2. 分别验收 React Router 的类型与真实运行时：`LazyRouteObject`、`lazy.middleware`、无顶层 loader/action 自动 boolean 的形状与 `unstable_validateParams`。8.5.4 的真实 GET / POST 已证实顶层 `true` 会屏蔽同名 lazy 并报错，无占位的 GET、POST action 及 GET 重验证用例已通过；类型允许 boolean 不能推翻这一运行时限制，其他版本和场景仍须验证。若目标版本 API 不符，修订契约与文档，不用类型断言掩盖。
3. 在仓库按实际脚本执行类型检查、测试与包构建。运行真实 Vite dev / build 消费方，覆盖默认 eager、单属性 lazy、项目外扫描根与错误修复闭环。
4. 检查 `virtual:routecraft` 与 Manifest 的 generation 同步，生成失败时没有回放旧树；核对 Devtools 浮层与 `/__routecraft/` 回退，确认 build / preview 不注册面板。
5. 执行 VitePress 构建，检查导航、内部链接、部署 base。用夹具生成示例并人工对照指南目录与 URL。
6. 检查实际产物与包清单：ESM 导出、`vite-plugin-routecraft/route`、仅类型入口 `vite-plugin-routecraft/virtual`、`virtual.d.ts`、README、CHANGELOG、`skill/`。确认 License、包权限与发布状态，才能记录发行版本。

如需命令示例，依赖已可用后可运行：

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm exec vitepress build docs/site
```

这些命令不是本次文档编写已经运行的证据。SSR 入口与服务端能力由应用自行设计；不要以“服务端构建成功”推断浏览器路由模块已经安全隔离。
