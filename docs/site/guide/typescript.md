# TypeScript

RouteCraft 的包与配置使用 ESM；消费方建议使用 Vite React TypeScript 模板的 bundler 解析配置。插件本身的 NodeNext 编译配置不应直接复制覆盖消费方配置。

## 加载虚拟模块类型

推荐在消费方已有的 `src/vite-env.d.ts` 添加：

```ts
/// <reference types="vite/client" />
/// <reference types="vite-plugin-routecraft/virtual" />
```

确认该文件被 tsconfig 的 `include` 包含。`vite-plugin-routecraft/virtual` 是包中的**类型入口**，不是运行时模块，不能写成：

```ts
// 错误：不要将类型入口作为浏览器运行时依赖
import 'vite-plugin-routecraft/virtual'
```

另一种方式是在消费方 tsconfig 的 `compilerOptions.types` 加入对应类型名：

```json
{
  "compilerOptions": {
    "types": ["vite/client", "vite-plugin-routecraft/virtual"]
  },
  "include": ["src"]
}
```

这是合并片段，不是完整 tsconfig；保留消费方已有的其他 `types`、编译选项与 include。两种方式任选一种即可，不必重复手写 ambient 声明。

默认不写入 `routecraft.generated.d.ts` 或其他生成类型文件。不要等待自动生成文件来解决类型问题，也不需要提交虚拟路由产物。

## 导入路由与 Manifest

```ts
import type { RouteObject } from 'react-router'
import routes, { routes as namedRoutes } from 'virtual:routecraft'
import manifest from 'virtual:routecraft/manifest'

const dataRoutes: RouteObject[] = routes
console.log(dataRoutes === namedRoutes, manifest.generation)
```

`virtual:routecraft/routes` 是路由模块别名，同样导出默认值与 `routes`，类型均为 `RouteObject[]`。这不提供页面参数、loader 返回值或路由 ID 的全局自动类型生成。

Manifest 不含运行时 handle 值或函数，生产导入也会增加相应数据；只在需要时使用。详见[虚拟模块](../api/virtual-modules.md)。

## 为路由配置获取类型提示

```ts
// src/routes/about/route.ts
import { defineRoute } from 'vite-plugin-routecraft/route'

export default defineRoute({
  id: 'about-page',
  handle: { title: '关于' },
  lazyOptions: { Component: true },
})
```

不要为满足类型检查把默认导出改成变量：

```ts
// TS 可能接受，但 RouteCraft 的静态形状约束不接受
import type { RouteConfig } from 'vite-plugin-routecraft/route'
const config: RouteConfig = { id: 'about-page' }
export default config // E303
```

`defineRoute({ ... })` 保留对象字面量形状；`id`、`caseSensitive` 和 `lazyOptions` 仍必须为字面量，类型正确不代表绕过插件诊断。详细限制见[路由配置](./route-config.md)。

## 常见问题

- 找不到 `virtual:routecraft`：先确认已安装构建后的包、类型引用所在文件被 include、消费方实际加载了插件。
- 找不到 `vite-plugin-routecraft/virtual`：检查包的类型导出和 `virtual.d.ts` 是否存在；不要改用未经确认的旧版本包。
- 属性模块导出失败：page、layout、loader 等需 default export；不支持仅命名导出。
- React Router API 类型不匹配：检查实际安装的是 `^8`，不要用类型断言或 `skipLibCheck` 掩盖目标版本冲突。

发布前必须以实际选定版本做消费方编译与运行验证；离线状态下未执行的验证应如实记录，见[排障与发布验证](./troubleshooting.md)。
