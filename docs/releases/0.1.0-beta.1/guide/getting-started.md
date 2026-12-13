# 快速开始

## 1. 确认应用模式与版本

准备一个 Vite + React + TypeScript SPA，使用 ESM 配置。目标约束：Node >=22.22.0、Vite >=6、React / React DOM >=19.2.7、React Router `^8.0.0`。

这些是目标兼容范围，不是已完成验证的版本清单；不要降到 React Router v7 后仍声称符合此指南。

RouteCraft 只生成 Data Mode 路由对象，不接管 Framework Mode，不需要 `@react-router/fs-routes`。

## 2. 安装依赖

选择项目使用的包管理器。下列命令安装的都是 `vite-plugin-routecraft@0.1.0-beta.1`：

::: code-group

```bash [npm]
npm install -D vite-plugin-routecraft@0.1.0-beta.1
npm install react@">=19.2.7" react-dom@">=19.2.7" react-router@"^8.0.0"
npm install -D vite@">=6" @vitejs/plugin-react typescript @types/react @types/react-dom
```

```bash [pnpm]
pnpm add -D vite-plugin-routecraft@0.1.0-beta.1
pnpm add react@">=19.2.7" react-dom@">=19.2.7" react-router@"^8.0.0"
pnpm add -D vite@">=6" @vitejs/plugin-react typescript @types/react @types/react-dom
```

```bash [Yarn]
yarn add -D vite-plugin-routecraft@0.1.0-beta.1
yarn add react@">=19.2.7" react-dom@">=19.2.7" react-router@"^8.0.0"
yarn add -D vite@">=6" @vitejs/plugin-react typescript @types/react @types/react-dom
```

```bash [Bun]
bun add -d vite-plugin-routecraft@0.1.0-beta.1
bun add react@">=19.2.7" react-dom@">=19.2.7" react-router@"^8.0.0"
bun add -d vite@">=6" @vitejs/plugin-react typescript @types/react @types/react-dom
```

:::

希望跟随测试渠道时可将精确版本换为 `@beta`。仓库名仍是 `routecraft`，不是 npm 安装名；插件生成的虚拟模块仍使用 `virtual:routecraft`。

## 3. 启用插件与类型

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import routecraft from 'vite-plugin-routecraft'

export default defineConfig({
  plugins: [react(), routecraft()],
})
```

```ts
// src/vite-env.d.ts
/// <reference types="vite/client" />
/// <reference types="vite-plugin-routecraft/virtual" />
```

`vite-env.d.ts` 必须在消费方 tsconfig 的 `include` 范围内。此类型入口不是运行时模块，不要在 `main.tsx` 写 `import 'vite-plugin-routecraft/virtual'`。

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
