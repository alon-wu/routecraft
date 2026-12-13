# 快速开始

## 1. 确认应用模式与版本

准备一个 Vite + React + TypeScript SPA，使用 ESM 配置。目标约束：Node >=22.22.0、Vite >=6、React / React DOM >=19.2.7、React Router `^8.0.0`。

这些是目标兼容范围，不是已完成验证的版本清单。当前离线环境不能确认 npm 包可用性；不要降到 React Router v7 后仍声称符合此指南。实际安装版本必须在发布前通过类型与运行验证。

RouteCraft 只生成 Data Mode 路由对象，不接管 Framework Mode，不需要 `@react-router/fs-routes`。

## 2. 安装依赖

尚未确认 registry 发布状态时，先完成 RouteCraft 仓库自身的安装与构建，再从消费方项目安装本地包。选择一种包管理器，替换相对路径：

```sh
pnpm add file:../routecraft
pnpm add react@">=19.2.7" react-dom@">=19.2.7" react-router@"^8.0.0"
pnpm add -D vite@">=6" @vitejs/plugin-react typescript @types/react @types/react-dom
```

```sh
npm install file:../routecraft
npm install react@">=19.2.7" react-dom@">=19.2.7" react-router@"^8.0.0"
npm install -D vite@">=6" @vitejs/plugin-react typescript @types/react @types/react-dom
```

```sh
yarn add file:../routecraft
yarn add react@">=19.2.7" react-dom@">=19.2.7" react-router@"^8.0.0"
yarn add -D vite@">=6" @vitejs/plugin-react typescript @types/react @types/react-dom
```

只有确认目标版本已发布后，才用 `routecraft@<已验证版本>` 替代本地路径。命令依赖可用网络或完整离线缓存；安装失败不代表可以跳过版本验收。

## 3. 启用插件与类型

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

`vite-env.d.ts` 必须在消费方 tsconfig 的 `include` 范围内。此类型入口不是运行时模块，不要在 `main.tsx` 写 `import 'routecraft/virtual'`。

## 4. 创建首页与布局

```text
src/routes/
  layout.tsx
  index/page.tsx
  about/page.tsx
```

```tsx
// src/routes/layout.tsx
import { Link, Outlet } from 'react-router'

export default function Layout() {
  return (
    <main>
      <nav><Link to="/">首页</Link> | <Link to="/about">关于</Link></nav>
      <Outlet />
    </main>
  )
}
```

```tsx
// src/routes/index/page.tsx
export default function Home() {
  return <h1>首页</h1>
}
```

```tsx
// src/routes/about/page.tsx
export default function About() {
  return <h1>关于</h1>
}
```

不要把首页写成与根 `layout.tsx` 同目录的 `page.tsx`：两者共存会 E202。非白名单文件如 `src/routes/about.tsx` 会被忽略，不生成 `/about`。

## 5. 接到应用入口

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

```html
<!-- index.html -->
<!doctype html>
<html lang="zh-CN">
  <head><meta charset="UTF-8"><title>RouteCraft 示例</title></head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

插件不会自动修改上述文件，也不应手工编辑虚拟路由表。

## 6. 启动并检查

在消费方运行现有 dev 脚本，或 `pnpm exec vite`。访问实际开发服务器地址，检查 `/`、`/about` 与右下角 RC 按钮。浮层注入失败时直接访问同源 `/__routecraft/`。

此示例默认全部 eager；需要 lazy 时阅读[Lazy](./lazy.md)。新增数据文件前先读[客户端安全边界](./files.md#客户端安全边界)：`loader.ts` 和 `action.ts` 不等于服务端接口。

继续阅读[目录约定](./directory-conventions.md)、[配置 API](../api/plugin-options.md)及[发布前验证](./troubleshooting.md#发布前依赖与交付验证)。
