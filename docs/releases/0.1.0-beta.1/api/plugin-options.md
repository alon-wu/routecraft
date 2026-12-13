# 插件选项 API

## 导入与调用

```ts
import routecraft, { type RoutecraftOptions } from 'vite-plugin-routecraft'

const options: RoutecraftOptions = {
  routesFolder: '/src/routes',
  exclude: ['**/components/**'],
  devtools: true,
}

const plugin = routecraft(options)
```

默认导出的插件工厂返回 Vite `PluginOption`，可能是插件数组。将返回值放入消费方的 `plugins`；保留已有 React 插件。包为 ESM，不提供 CommonJS `require` 接口。

## 唯一四项配置

| 属性 | 类型 | 默认值 | 作用 |
| --- | --- | --- | --- |
| `routesFolder` | `string` | `'/src/routes'` | 设置扫描根 |
| `exclude` | `string[]` | `[]` | 按扫描根相对 POSIX glob 排除文件或子树 |
| `idGenerator` | `IdGenerator` | 内置生成器 | 为未显式配置 ID 的节点生成 ID |
| `devtools` | `boolean` | `true` | 开发期面板开关 |

没有 `extensions`、`importMode`、`lazyDefaults` 或 devtools 对象配置。lazy 必须在对应路由的 `route.ts` 配置，不能设置全局默认值。

## routesFolder

路径以最终 Vite root 为基准：

| 输入 | 含义 |
| --- | --- |
| `/src/routes` | `{viteRoot}/src/routes`，不是 OS 根路径 |
| `src/routes` | 同样相对 Vite root |
| `../shared/routes` | Vite root 的上级共享目录 |
| Windows 盘符路径或 UNC | 文件系统绝对路径 |

POSIX `/...` 在 v1 一律作为 Vite root 相对路径处理；在 macOS / Linux 指定项目外目录用 `../`。修改 Vite 的 `root` 也会改变相对解析基准。

扫描根缺失或不是目录时 W001，路由模块导出空数组，不抛启动错误。合法扫描根中的目录名仍必须符合[五类目录](../guide/directory-conventions.md)。

项目外扫描根在开发期会追加到 `server.fs.allow`，保留已有条目或默认工作区范围。若其他插件改变最终 root，W013 提示重算；新目录无法加入最终 allow 时 W014，应在消费方显式补齐。allow 只约束开发服务器，不能用来证明生产打包可用。

## exclude

```ts
routecraft({
  routesFolder: '/src/routes',
  exclude: ['**/components/**', '**/__tests__/**'],
})
```

匹配基准是扫描根相对路径，不要加 `src/routes/` 前缀。命中目录会剪枝，不再递归；点条目默认忽略。试图匹配扫描根 `.` 的模式会被忽略并 W002。

未排除的目录与属性文件链接不能越出扫描根的真实路径；allow 不放宽这一点。详见[排除扫描](../guide/exclude.md)。

## idGenerator

```ts
import type { IdGenerator } from 'vite-plugin-routecraft'

const idGenerator: IdGenerator = ({ isRoot, relPath }) =>
  isRoot ? 'app-root' : `route:${relPath}`

routecraft({ idGenerator })
```

生成器上下文有 `kind`、`relPath`、`dirName`、`parentId`、可选 `path`、`index`、`isRoot`。返回非空字符串；全树唯一，否则 E401。根默认 `__root`，其余默认目录相对路径，直接子目录 `__root` 特殊为 `./__root`。

路由自己的字符串字面量 `route.ts.id` 优先于生成器。省略根时没有根节点，顶层 group 的 `parentId` 为 `null`。完整示例见[路由 ID](../guide/ids.md)。

## devtools

```ts
routecraft({ devtools: false })
```

只接受 boolean。开发服务器默认启用，生产 build / preview 始终没有面板中间件。无法注入页内浮层时，仍可访问开发服务器 `/__routecraft/` 回退面板；`false` 会一起关闭开发面板能力。

Manifest 虚拟模块不是面板开关的一部分，生产仍可生成，见[虚拟模块](./virtual-modules.md)。

## 兼容性状态

目标为 Node >=22.22.0、Vite >=6、React / React DOM >=19.2.7、React Router `^8.0.0`。这不是已经验收的依赖组合；发布前必须解析真实版本，完成消费方类型检查、Vite dev / build 与运行验证。离线时不能据此声称包已发布或兼容性已通过。
