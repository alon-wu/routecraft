# defineRoute API

## 导入

```ts
import { defineRoute, type RouteConfig, type LazyOptions } from 'vite-plugin-routecraft/route'
```

`defineRoute` 是类型辅助函数，原样返回传入对象，不提供路由注册、运行时校验或默认值合并。插件入口 `routecraft` 用在 Vite 配置，`routecraft/route` 用在路由属性文件，两者不要混用。

## 用法

```ts
// src/routes/users/[id]/route.ts
import { defineRoute } from 'vite-plugin-routecraft/route'

export default defineRoute({
  id: 'user-detail',
  caseSensitive: true,
  handle: { title: '用户详情' },
  lazyOptions: { Component: true, loader: true },
})
```

上例假设本目录有 `page.tsx` 和 `loader.ts`。没有对应来源的 lazy 项会 W011 并忽略。默认全部 eager，只有 `true` 才延迟取得。

## RouteConfig 字段

| 字段 | 类型 / 约束 |
| --- | --- |
| `id` | `string`，源码必须为非空字符串字面量，全树唯一 |
| `caseSensitive` | `boolean` 字面量 |
| `handle` | `unknown`，业务元信息 |
| `unstable_validateParams` | `Record<string, RegExp>`，不可 lazy；按选定 RR 版本验收 |
| `shouldRevalidate` | React Router 数据重验证函数 |
| `loader` | loader 函数或 boolean 存在性标记 |
| `action` | action 函数或 boolean 存在性标记 |
| `middleware` | middleware 数组；源码必须为数组字面量 |
| `ErrorBoundary` | 错误边界组件 |
| `HydrateFallback` | hydration 回退组件 |
| `lazyOptions` | `LazyOptions`，必须为对象字面量 |

属性文件与对应配置同时存在时 E301：`loader.ts` 对 `loader`、`action.ts` 对 `action`、`middleware.ts` 对 `middleware`、错误与回退组件文件对相应 Component 家族字段。不会自动用文件覆盖配置。

用户在 `route.ts` 显式写入的 loader/action boolean 是 RR 支持的原始配置值，保留原值且不当作 lazy 函数，不等于实现了数据函数。选择 lazy 时，函数只存在于 `lazy.loader` / `lazy.action`，生成器不自动写顶层 boolean 占位。React Router 8.5.4 已经由真实 GET / POST 证实：同名顶层静态值会屏蔽 lazy，类型允许 boolean 不代表这种组合运行安全。

## LazyOptions

可用键恰为以下八项，值均为 boolean **字面量**：

```ts
export default defineRoute({
  lazyOptions: {
    Component: true,
    loader: true,
    action: false,
    middleware: false,
    ErrorBoundary: false,
    HydrateFallback: false,
    shouldRevalidate: false,
    handle: false,
  },
})
```

缺省与 `false` 都是 eager。不能配置 `id`、`path`、`index`、`children`、`caseSensitive` 或 `unstable_validateParams`。lazy 只控制延迟取得，**不承诺独立异步 chunk**；同模块的 eager 引用可能提前加载全部同步依赖，详见 [Lazy](../guide/lazy.md)。

## 静态形状不是可选项

插件检查时不执行 route.ts。支持的默认导出只有：

```ts
export default { id: 'about' }
```

或 `export default defineRoute({ ... })`，且实参必须直接是对象字面量。不要把函数能接受任意对象误当成插件能解析任意表达式。

```ts
// 反例：E303
const config = { id: 'about' }
export default defineRoute(config)
```

```ts
// 反例：E308
export default defineRoute({
  id: ['about', 'page'].join('-'),
})
```

顶层 spread、工厂调用、默认导出变量不支持；顶层键需为标识符或字符串字面量。计算属性不支持，重复键 E309。`id`、`caseSensitive`、`lazyOptions` 必须能在源码中直接确定，middleware 必须为数组字面量。缺少 default export 为 E307，未知键 W007 并忽略。

禁止字段 `path`、`index`、`children`、`Component`、`element`、`errorElement`、`hydrateFallbackElement`、`lazy` 会 E302。目录和属性文件负责这些结构，不应靠类型断言绕开检查。

## 客户端与版本边界

业务属性在生成代码中通过模块导入取得，route.ts 和它的依赖仍会进入浏览器模块图。不要在配置中导入密钥、数据库客户端或 Node 专属 API；检查阶段不执行不代表运行时不执行。

目标为 React Router `^8.0.0` Data Mode。发布前要用选定版本的实际类型与最小运行用例验收；此参考不是 registry 可用性或测试通过证明。
