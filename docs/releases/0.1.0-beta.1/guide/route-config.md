# 路由配置

`route.ts` 为**当前目录节点**补充元信息与业务属性，不替代目录结构。配置帮助函数从 `routecraft/route` 导入，不从插件入口导入。

## 最小配置

```ts
// src/routes/users/[id]/route.ts
import { defineRoute } from 'vite-plugin-routecraft/route'

export default defineRoute({
  id: 'user-detail',
  caseSensitive: true,
  handle: { title: '用户详情' },
  lazyOptions: { Component: true },
})
```

`defineRoute` 只提供类型辅助，不改变对象。也可以直接默认导出对象字面量：

```ts
export default {
  handle: { title: '关于' },
  lazyOptions: { Component: true },
}
```

`Component` 来自本目录的 `page.tsx` / `layout.tsx`；示例只有存在组件文件时才会真正启用 lazy。

## 允许字段

| 字段 | 来源与约束 |
| --- | --- |
| `id` | 非空字符串字面量，覆盖生成器，全树唯一 |
| `caseSensitive` | boolean 字面量 |
| `lazyOptions` | 对象字面量；八个可 lazy 键，值为 boolean 字面量 |
| `handle` | 业务元信息，不在扫描阶段求值 |
| `unstable_validateParams` | 参数校验配置，目标类型为 `Record<string, RegExp>`；实际行为须按选定 RR 版本验证 |
| `shouldRevalidate` | 数据重验证函数 |
| `loader` / `action` | 对应函数或 boolean 存在性标记 |
| `middleware` | 必须是数组字面量，保留顺序 |
| `ErrorBoundary` / `HydrateFallback` | 对应组件引用 |

业务属性可以引用导入值，但结构字段必须在源码中就能确定。

```ts
import { defineRoute } from 'vite-plugin-routecraft/route'

export default defineRoute({
  handle: { title: '搜索' },
  shouldRevalidate: ({ defaultShouldRevalidate }) => defaultShouldRevalidate,
  unstable_validateParams: { id: /^[0-9]+$/ },
})
```

此参数校验例应放在含 `id` 参数的路由；不要将它视为后端输入校验或授权替代品。

## 结构必须是字面量

插件检查配置时不执行 `route.ts`。以下写法错误：

```ts
const enabled = true
const defaults = { Component: true }

export default {
  id: 'user-' + 'detail',        // E308：表达式，不是字符串字面量
  caseSensitive: enabled,       // E308：不是 boolean 字面量
  lazyOptions: defaults,        // E308：不是对象字面量
}
```

改成 `id: 'user-detail'`、`caseSensitive: true`、`lazyOptions: { Component: true }`。`lazyOptions.Component: enabled` 也不合法；所有值必须为 `true` 或 `false` 字面量。

顶层键必须是标识符或字符串字面量，不能是计算属性；重复键 E309。禁止顶层 spread：

```ts
const common = { handle: { title: '共同配置' } }
export default { ...common } // E303，不执行或展开变量
```

以下默认导出同样不被接受：

```ts
const config = { id: 'about' }
export default config        // E303
// export default defineRoute(config) 也不合法
// export default makeRoute() 也不合法
```

`route.ts` 没有 default export 会 E307。只有对象字面量或 `defineRoute({ ... })` 是支持的配置形状；顶层计算属性不能靠运行时值绕过校验。

## 禁止字段与冲突

禁止写 `path`、`index`、`children`、`Component`、`element`、`errorElement`、`hydrateFallbackElement`、`lazy`，否则 E302。用目录命名和属性文件表达它们：

```ts
// 错误，不能通过配置重写 URL 或组件
export default {
  path: '/other',
  Component: () => null,
}
```

若本目录已存在 `loader.ts`、`action.ts`、`middleware.ts`、错误或回退组件文件，则不要再配置对应字段；冲突是 E301，不是自动覆盖。用户写 `loader: true` 也算定义，不能与 loader 文件共存。boolean 仅是存在性标记，通常应提供真实函数。

未知键会 W007 并忽略，不要以此扩展路由模型。

## Lazy 按属性选择

```ts
import { defineRoute } from 'vite-plugin-routecraft/route'

export default defineRoute({
  lazyOptions: {
    Component: true,
    loader: true,
    action: false,
  },
})
```

对应属性有来源时，组件与 loader 延迟取得，action eager；未写入的属性全部 eager。可用键和拆包边界见 [Lazy](./lazy.md)。不要配置全局 lazy 默认值。

## 安全与作用域

配置只影响当前路由节点，不向后代隐式继承 lazyOptions。结构字段在生成前读取，业务属性在运行时通过模块导入取得，因此 route.ts 及其依赖必须[客户端安全](./files.md#客户端安全边界)。插件不执行配置检查，不代表浏览器永远不会执行它。
