# 属性文件

RouteCraft 只识别以下精确文件名。其他扩展名或大小写不会自动兼容；所有属性文件均需 **default export**。

| 文件名 | 默认导出 | 路由属性 |
| --- | --- | --- |
| `page.tsx` / `Page.tsx` | 页面组件 | `Component` |
| `layout.tsx` / `Layout.tsx` | 布局组件 | `Component` |
| `errorBoundary.tsx` / `ErrorBoundary.tsx` | 错误组件 | `ErrorBoundary` |
| `hydrateFallback.tsx` / `HydrateFallback.tsx` | hydration 回退组件 | `HydrateFallback` |
| `loader.ts` | loader 函数 | `loader` |
| `action.ts` | action 函数 | `action` |
| `middleware.ts` | middleware 数组 | `middleware` |
| `route.ts` | 配置对象 | 见[路由配置](./route-config.md) |

`PAGE.tsx`、`page.jsx`、`Page.ts`、`loader.tsx`、`Loader.ts` 都不是白名单属性文件，静默忽略。磁盘可能大小写不敏感，但识别按实际返回文件名精确匹配。同槽位有两个真实文件（如 `page.tsx` 和 `Page.tsx`）触发 E103。

## 添加 loader 与页面

```ts
// src/routes/users/[id]/loader.ts
import type { LoaderFunctionArgs } from 'react-router'

export default async function loader({ params, request }: LoaderFunctionArgs) {
  const response = await fetch(`/api/users/${encodeURIComponent(params.id ?? '')}`, {
    signal: request.signal,
  })
  if (!response.ok) throw response
  return response.json()
}
```

```tsx
// src/routes/users/[id]/page.tsx
import { useLoaderData } from 'react-router'
import type loader from './loader'

export default function UserPage() {
  const user = useLoaderData<typeof loader>()
  return <pre>{JSON.stringify(user, null, 2)}</pre>
}
```

`/api/users/:id` 是消费方需要自行实现的后端接口，不由 RouteCraft 提供。默认 loader 与组件都是 eager；启用方式见 [Lazy](./lazy.md)。

## 添加 action

```ts
// src/routes/contact/action.ts
import { redirect, type ActionFunctionArgs } from 'react-router'

export default async function action({ request }: ActionFunctionArgs) {
  const formData = await request.formData()
  const response = await fetch('/api/contact', {
    method: 'POST',
    body: formData,
    signal: request.signal,
  })
  if (!response.ok) throw response
  return redirect('/contact')
}
```

```tsx
// src/routes/contact/page.tsx
import { Form } from 'react-router'

export default function Contact() {
  return (
    <Form method="post">
      <input name="message" aria-label="留言" />
      <button type="submit">提交</button>
    </Form>
  )
}
```

`/api/contact` 同样是独立后端接口；不能在浏览器 action 中直接访问数据库。

## 添加 middleware 与错误回退

```ts
// src/routes/middleware.ts
export default [
  async (_args: unknown, next: () => Promise<unknown>) => {
    const started = performance.now()
    const result = await next()
    console.debug('路由耗时', performance.now() - started)
    return result
  },
]
```

数组按声明顺序保留。middleware 的签名和运行开关须以实际选定 React Router `^8` 版本为准，发布前验证；示例不代表已完成兼容性验收。若改写在 `route.ts` 中，必须写数组字面量 `middleware: [first, second]`，不能只给数组变量。

```tsx
// src/routes/errorBoundary.tsx
import { isRouteErrorResponse, useRouteError } from 'react-router'

export default function ErrorBoundary() {
  const error = useRouteError()
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error ? error.message : '发生未知错误'
  return <p role="alert">{message}</p>
}
```

```tsx
// src/routes/hydrateFallback.tsx
export default function HydrateFallback() {
  return <p>正在准备页面……</p>
}
```

`HydrateFallback` 是 React Router 的 hydration 回退，不等同于自动包裹任意异步组件的 Suspense。

## 避免重复来源

反例：存在 `about/loader.ts`，又写：

```ts
// about/route.ts：错误 E301
export default {
  loader: async () => ({ title: '重复定义' }),
}
```

这不是“属性文件覆盖配置”，而是构建错误。`action`、`middleware`、`ErrorBoundary`、`HydrateFallback` 同理。删除其中一处，只保留单一来源。组件必须来自 page/layout，不能在 `route.ts` 写 `Component`。

## 客户端安全边界

Data Mode SPA 中，路由引用的 `page.tsx`、`route.ts`、`loader.ts`、`action.ts` 及它们的依赖都会进入浏览器模块图。插件不会按 `.server` 命名自动剥离，也不建立服务端接口。

**反例，禁止放进路由模块：**

```ts
// 错误思路：该文件不是服务端独占模块
import fs from 'node:fs'
const secret = '不要把真实密钥放在这里'
export default () => fs.readFileSync(secret)
```

正确做法是由上述 loader/action 调用后端接口；认证、授权、密钥与数据库访问在后端完成。lazy 只改变取得时机，不能隐藏代码或秘密。SSR 构建也不会自动为同名模块生成浏览器安全替代品。

非 route.ts 的属性文件不做完整导出形状静态检查；缺少 default 通常在 Vite 加载该模块时失败。`export function loader()` 不能替代 `export default`。
