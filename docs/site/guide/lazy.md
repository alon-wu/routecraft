# Lazy：按属性延迟取得

RouteCraft 的 lazy 是 **opt-in**：不写 `lazyOptions`，所有属性都是 eager。不存在全局 lazy 开关或默认自动懒加载。

## 为一个路由开启

准备以下文件：

```text
src/routes/users/[id]/
  page.tsx
  loader.ts
  action.ts
  route.ts
```

```ts
// src/routes/users/[id]/route.ts
import { defineRoute } from 'vite-plugin-routecraft/route'

export default defineRoute({
  lazyOptions: {
    Component: true,
    loader: true,
    action: false,
  },
})
```

此时组件与 loader 延迟取得，action eager。未出现的属性同样 eager。配置仅作用于当前节点，不向子路由继承。

| 可 lazy 属性 | 默认值 |
| --- | --- |
| `Component` | eager |
| `loader` | eager |
| `action` | eager |
| `middleware` | eager |
| `ErrorBoundary` | eager |
| `HydrateFallback` | eager |
| `shouldRevalidate` | eager |
| `handle` | eager |

必须写精确的键名和 boolean 字面量。`false` 等价于未配置；`true` 但找不到属性来源会 W011，忽略该项，不生成空的 lazy 调用。

## 不能 lazy 的属性

`id`、`path`、`index`、`children`、`caseSensitive`、`unstable_validateParams` 始终提前确定。前四项结构由目录与 ID 规则生成，不能通过 `route.ts` 重写目录结构。

```ts
// 错误：E304
export default {
  lazyOptions: { path: true },
}
```

以下也不合法：

```ts
const enabled = true
export default {
  lazyOptions: { Component: enabled }, // 不是 boolean 字面量
}
```

请直接写 `{ Component: true }`。`lazyOptions: defaults` 整体引用变量则不满足结构字段字面量约束，触发 E308。

## 生成语义

RouteCraft 使用 React Router 的 **LazyRouteObject**，按键提供取得属性的异步方法，不生成返回整份路由的 LazyRouteFunction。loader/action 延迟取得时仅存在于 `lazy.loader` / `lazy.action`，路由顶层不生成同名字段或自动 boolean 占位；middleware 同样不生成 boolean 占位。

React Router **8.5.4** 的真实 `createMemoryRouter` GET / POST 验证表明：顶层 `loader: true` / `action: true` 会被当作已定义的静态值，使同名 lazy 被忽略并导致导航报错。移除占位后的 GET 数据加载、POST action 及 GET 重验证已通过现有运行测试。即使 RR 类型允许 boolean，也不能恢复自动占位。

用户在 `route.ts` 显式写入的 loader/action boolean 仍保留为 RR 支持的原始配置值，即使同名 lazy 选项为 `true` 也不得生成返回 boolean 的 lazy 方法；它不是可执行数据函数的替代品。没有选择 lazy 的其他属性仍按默认 eager 规则处理。

应用无需自己编写这些生成对象。不要编辑 `virtual:routecraft`，也不要手动向 `route.ts` 添加 `lazy`。

目标是 React Router `^8`；上述运行证据仅覆盖实际执行的 8.5.4 用例。发布前仍须分别检查选定版本的类型与运行时，不把类型通过或尚未执行的场景宣称为运行验证通过。

## 延迟取得不等于独立拆包

```ts
// loader 与 eager 元信息共用同一个模块
export default {
  handle: { title: '用户' },
  loader: async () => fetch('/api/user'),
  lazyOptions: { loader: true },
}
```

上例中 eager 的 handle 会让整个 `route.ts` 及其同步依赖先进入模块图。之后再动态导入同一模块，不能把 loader 从已经加载的模块中单独移走。

需要更清晰的拆包边界时，把 loader 放入独立 `loader.ts`，组件放入独立 `page.tsx`，只通过相应 lazy 属性引用。最终是否生成独立异步 chunk 仍取决于共享导入、打包器与优化结果，不应仅凭 Devtools 的 lazy 标记判定。

lazy 不是安全边界：延迟导入的模块仍可进入浏览器包。密钥与 Node API 不得因此放进 loader/action，见[客户端安全边界](./files.md#客户端安全边界)。
