# 排除扫描

`exclude` 是相对**扫描根**的 POSIX glob 数组，不相对仓库根或 Vite root。路径分隔统一使用 `/`。

## 排除辅助目录

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import routecraft from 'vite-plugin-routecraft'

export default defineConfig({
  plugins: [react(), routecraft({
    exclude: ['**/components/**', '**/__tests__/**', '**/*.test.ts'],
  })],
})
```

```text
src/routes/
  blog/
    components/
      Card.tsx            # 整个 components 子树被排除
    [slug]/page.tsx        # /blog/:slug
```

目录会同时以 `blog/components` 和 `blog/components/` 尝试匹配。匹配后不再进入子目录；Devtools 中可见灰色的排除占位，但没有路由节点。文件命中时也不再作为属性来源。

反例：默认扫描根为 `src/routes` 时，不要写：

```ts
// 错误基准：不会按预期排除 blog/components
export default {
  plugins: [routecraft({ exclude: ['src/routes/**/components/**'] })],
}
```

应改为 `**/components/**`。点文件与点目录本来就忽略，不需要单独配置。

## 文件忽略不等于目录忽略

`utils.ts`、`Card.tsx` 不是属性文件，静默忽略。`components/` 却符合静态目录规则，可能产生 URL 段；其后代还会继续扫描，若遇到非法目录名也会报 E101。不要用“里面只有组件”作为自动排除的依据。

exclude 在进入目录前生效，因此也可阻止辅助子树触发目录命名或链接检查。索引与通配目录的“无子目录”约束按排除后的内容判定。

## 不能排除扫描根

若某模式匹配扫描根本身 `.`，该模式被忽略并 W002。不要用 exclude 关闭整个插件；不需要路由时移除插件，或配置适合项目的扫描目录。

排除后根是否省略取决于剩余的直接子目录与根属性文件，见[根节点](./root-node.md)。

## 符号链接边界

未排除的目录和白名单属性文件，其真实路径必须位于**扫描根 realpath 内**。越界 E104，断链 E105，循环目录 W003；不会通过 `exclude` 或 `server.fs.allow` 放宽这个边界。非白名单文件的链接问题不产生这些诊断。

项目外扫描目录本身可以通过 `routesFolder: '../shared/routes'` 指定；但在该扫描根内部，链接仍不能逃出该根。`route.ts` 自己导入的依赖由应用模块图负责，不是扫描白名单的安全沙箱。
