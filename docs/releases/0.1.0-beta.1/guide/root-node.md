# 根节点

非空路由表通常有一个根节点：`path: '/'`，默认 `id: '__root'`。根默认不是 index；扫描根文件夹的实际名字不影响它的类型。

## 仅在一个条件组合下省略

在 exclude 之后同时满足以下三条，才省略根节点：

1. 扫描根没有**任何**属性文件，包括 `route.ts`、loader、错误组件等。
2. 至少存在一个直接子目录。
3. 这些直接子目录全部是分组目录。

```text
src/routes/
  (app)/
    layout.tsx
    dashboard/page.tsx
  (auth)/
    layout.tsx
    login/page.tsx
```

此时顶层是 `(app)` 与 `(auth)` 两个 pathless 节点，没有额外的 `/` 包裹，也没有 `__root` 节点。URL 仍是 `/dashboard` 与 `/login`。

## 根上有属性文件就保留

```text
src/routes/
  layout.tsx                # 这一份文件使根保留
  (app)/dashboard/page.tsx
  (auth)/login/page.tsx
```

根使用 `layout.tsx`，下挂两个分组。即使根只放了以下配置，仍保留根节点：

```ts
// src/routes/route.ts
export default { handle: { app: '示例' } }
```

不要误认为“根上没有 page 就省略”。判据是没有**任何白名单属性文件**。

## 混合目录也保留

```text
src/routes/
  (auth)/login/page.tsx
  about/page.tsx
```

因为 `about` 不是 group，仍有 `__root`。`index/`、动态段、通配段也都会使“全部分组”的条件不成立。

| 状态 | 结果 |
| --- | --- |
| 扫描根不存在或不是目录 | W001，导出 `[]` |
| 根无文件、无目录，或只含忽略文件 | W005，导出 `[]` |
| 只有分组，根无属性文件 | 省略根 |
| 只有分组，但根有 `route.ts` 或其他属性文件 | 保留根 |
| 有静态、动态、索引、通配直接子目录 | 保留非空根 |
| 存在非法目录名 | 整次生成失败，不输出部分树 |

空子树会被移除；最后没有任何有效内容时输出空数组，不输出空壳 `/`。

## 使用根 id 时注意

只有实际生成了根，才可以依赖默认 id `__root`；`route.ts.id` 与 `idGenerator` 可覆盖它。非根子目录叫 `root` 时 id 为 `root`，叫 `__root` 时默认 id 为 `./__root`，以免与根冲突。详见[路由 ID](./ids.md)。

若布局和默认页面都需要保留，使用根 `layout.tsx` + `index/page.tsx`，不要同目录 page + layout。
