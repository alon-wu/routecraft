# 目录约定

每个未排除的合法目录表示一个路由节点，属性文件为节点提供组件或数据行为。扫描根本身不按目录名判断类型，其他目录必须属于以下五类。

## 五类目录

| 类型 | 示例 | 路由结果 | 可有子目录 |
| --- | --- | --- | --- |
| 静态 | `about` | `path: 'about'` | 是 |
| 动态 | `[id]` | `path: ':id'` | 是 |
| 通配 | `[...rest]` | `path: '*'` | 否 |
| 分组 | `(auth)` | 无 path，不增加 URL 段 | 是 |
| 索引 | `index` | `index: true`，使用父 URL | 否 |

静态名、动态参数名和通配参数名必须以 `[A-Za-z_]` 开头，后续字符只能为 `[A-Za-z0-9_-]`。分组名必须以 `[A-Za-z]` 开头，后续字符同上。以下是完整格式：

```text
静态：^[A-Za-z_][A-Za-z0-9_-]*$，但精确的 index 保留给索引
动态：^\[([A-Za-z_][A-Za-z0-9_-]*)\]$
通配：^\[\.\.\.([A-Za-z_][A-Za-z0-9_-]*)\]$
分组：^\(([A-Za-z][A-Za-z0-9_-]*)\)$
索引：^index$
```

`UserProfile`、`user-profile`、`_internal` 合法；`user profile`、`用户`、`123page`、`[[id]]`、`[id`、`(_auth)` 非法，触发 E101，整次生成失败。

`index` 区分大小写：`Index`、`INDEX`、`_index` 都是静态段，而不是首页。不要沿用 `$id` 动态段或扁平路由文件约定。

## 推荐：布局、默认页与子页

```text
src/routes/
  layout.tsx
  index/page.tsx                  → /
  about/page.tsx                  → /about
  dashboard/
    layout.tsx
    index/page.tsx                → /dashboard
    settings/page.tsx             → /dashboard/settings
  users/
    [id]/page.tsx                 → /users/:id
  files/
    [...rest]/page.tsx            → /files/*
```

布局要渲染子页时默认导出组件并放 `<Outlet />`：

```tsx
// src/routes/dashboard/layout.tsx
import { Outlet } from 'react-router'

export default function DashboardLayout() {
  return <section><h1>控制台</h1><Outlet /></section>
}
```

反例：同目录的 `page.tsx` 与 `layout.tsx` 触发 E202：

```text
dashboard/
  page.tsx       # 错：应移到 index/page.tsx
  layout.tsx
```

`dashboard/page.tsx` 与 `dashboard/settings/page.tsx` 共存本身**合法**，但 W009 提醒父级 page 有 children；它若不渲染 `<Outlet />`，子页就不可见。推荐改成上面的布局 + 索引结构。

没有组件的目录可以只是路径前缀，例如上面的 `users/`。无属性文件且无有效子节点的空目录会被移除并 W006。

## 分组：共享布局，不增加 URL

```text
src/routes/
  (auth)/
    layout.tsx
    login/page.tsx               → /login
    register/page.tsx            → /register
```

分组可不提供组件；若提供，只能用 `layout.tsx`。直接写 `(auth)/page.tsx` 会 E201；默认页应写 `(auth)/index/page.tsx`。

分组不是 URL 命名空间：`(app)/about/page.tsx` 和 `(marketing)/about/page.tsx` 仍竞争 `/about`，触发 E402。根是否保留见[根节点](./root-node.md)。

## 通配与索引的边界

```tsx
// src/routes/files/[...rest]/page.tsx
import { useParams } from 'react-router'

export default function Files() {
  const params = useParams()
  return <p>剩余路径：{params['*']}</p>
}
```

`rest` 只是目录参数标记，运行时键始终是 `'*'`，不是 `params.rest`。

以下结构分别触发 E203、E204：

```text
[...rest]/extra/page.tsx
index/about/page.tsx
```

如果子目录已经被 exclude 排除，则不参与该子目录检查。索引节点没有 path 和 children；索引目录可以使用 page 或 layout，但仍不能有子目录。

## 文件与目录的忽略规则不同

- 点文件和点目录自动忽略。
- `utils.ts`、`Button.tsx` 等非白名单文件静默忽略。
- `components/` 是合法静态目录，并不会因为名字像辅助目录而自动忽略；其后代目录仍会参与扫描。请用 [exclude](./exclude.md) 明确排除辅助子树。
- 非法目录不是“未识别所以忽略”，而是 E101。
- 兄弟目录仅大小写不同可触发 E102。不要依赖当前磁盘大小写行为区分页面。

同父 URL 空间中 `[id]` 与 `[slug]` 冲突；多个索引或通配也会报错。排序稳定为索引、分组、静态、动态、通配，但排序不能消除 URL 冲突。
