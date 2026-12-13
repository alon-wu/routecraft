# 路由 ID

ID 用于标识路由节点，与 URL 不是同一概念；分组名虽不进入 URL，仍会保留在默认 ID 中。

## 默认规则

| 扫描根相对路径 | 默认 ID |
| --- | --- |
| 根 `''` | `__root` |
| `about` | `about` |
| `(auth)/login` | `(auth)/login` |
| `users/[id]` | `users/[id]` |
| `files/[...rest]` | `files/[...rest]` |
| `dashboard/index` | `dashboard/index` |
| 子目录 `root` | `root` |
| 子目录 `__root` | `./__root` |
| 子目录 `constructor` | `./constructor` |
| 子目录 `__proto__` | `./__proto__` |

省略根时不存在根 ID。相对路径恰为 `__root` 时添加 `./`，避免与根冲突；恰为 `Object.prototype` 的自有属性名（如 `constructor`、`__proto__`、`toString`）时也添加 `./`，避免与 React Router 的路由清单保留名称冲突。此转义只影响 ID，不改变 URL；嵌套路径如 `users/constructor` 保持不变。

## 为单个路由固定 ID

```ts
// src/routes/users/[id]/route.ts
import { defineRoute } from 'vite-plugin-routecraft/route'

export default defineRoute({ id: 'user-detail' })
```

`route.ts.id` 优先于全局生成器。必须直接写非空字符串字面量；`id: makeId()` 或 `id: prefix + '-detail'` 会 E308。

适合在消费方需要稳定引用路由 ID 时显式命名。重命名目录会改变默认 ID，但显式 ID 不随目录变化。

## 全局生成器

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import routecraft, { type IdGenerator } from 'vite-plugin-routecraft'

const idGenerator: IdGenerator = ({ isRoot, relPath }) =>
  isRoot ? 'app-root' : `route:${relPath}`

export default defineConfig({
  plugins: [routecraft({ idGenerator })],
})
```

此片段只展示 RouteCraft 选项，消费方保留已有 React 插件。生成器在 Node 侧的 Vite 配置中运行；这和客户端 `route.ts` 的结构字面量限制是不同作用域。

上下文：

| 字段 | 含义 |
| --- | --- |
| `kind` | `root` / `static` / `dynamic` / `splat` / `group` / `index` |
| `relPath` | 扫描根相对 POSIX 路径；根为 `''` |
| `dirName` | 当前目录名 |
| `parentId` | 已确定的父 ID，顶层为 `null` |
| `path` | 当前 URL 段，可缺省 |
| `index` | 是否索引 |
| `isRoot` | 是否扫描根节点 |

省略根后，各顶层分组的 `parentId` 为 `null`。返回值必须为非空字符串并在全树唯一。

## 避免冲突

反例：以下生成器会让所有节点获得同一 ID：

```ts
routecraft({ idGenerator: () => 'route' }) // 多节点时 E401
```

显式 `route.ts.id` 也参与相同的全树唯一检查。显式 ID 和自定义生成器返回值不能使用 `Object.prototype` 的自有属性名（如 `constructor`、`__proto__`、`toString`），否则报 E401；只有默认生成器自动转义这些名称，插件不会改写显式指定的 ID。

不同分组不能用相同 ID；不同 ID 也不能消除 URL 冲突，例如 `users/[id]` 与 `users/[slug]` 仍然 E402。
