# Devtools

RouteCraft Devtools 是 Vite **开发服务器中的页内浮层**，不是浏览器扩展。默认启用，扫描根解析完成后可使用；`devtools: false` 关闭。生产 build 和 preview 不注册面板或 API。

## 打开与使用

启动消费方 Vite 开发服务器，右下角默认出现 `RC` 按钮，辅助标签为 `RouteCraft Devtools`。点击展开，按 `Esc` 关闭。

面板分为三栏：

| 区域 | 内容 |
| --- | --- |
| 文件系统 | 当前扫描文件树，属性文件徽章、排除 / 越界 / 循环 / 断链占位与诊断 |
| 路由树 | 当前成功生成的路由结构；失败时为空树并显示“生成失败” |
| 节点详情 | ID、节点类型、URL pattern、文件映射、lazy 状态 |

例如 `users/[id]/page.tsx` 的 URL pattern 为 `/users/:id`；分组不增加 URL，index 使用父 URL，通配显示 `*`。

点击文件不会通过 IDE 协议自动打开编辑器；v1 提供绝对路径供复制，可能尝试 fetch。路由节点详情中的 lazy 表示**延迟取得**，不是“已拆为独立 chunk”。

`handle` 仅显示来自 route.ts 或静态可见的字面量摘要；不会执行 route.ts，也不会序列化运行时 handle。

## 浮层没有出现

HTML 注入可能被框架接管，或应用没有常规 HTML 入口。此时直接在同一开发服务器打开：

```text
/__routecraft/
```

这是独立面板的**回退入口**，不需要修改应用路由表。可查看当前扫描与诊断；它不是应用的 page.tsx 路由。

当前 Manifest JSON 可通过：

```text
/__routecraft/api/manifest
```

若两者也不可访问，检查是否仍在 Vite `serve`、是否设置 `devtools: false`、扫描根是否完成解析，以及宿主服务器是否把请求截走。不要在生产或 `vite preview` 中寻找该入口。

## 当前结果与生成失败

每次更新发布一个 generation。失败时，文件树仍反映当前扫描结果，路由树不会偷偷显示上一次成功结果；Manifest 为 `ok: false`、`routes: []`。修复原始文件后，下一份成功结果同时更新树和诊断。

面板通过 `routecraft:tree-update` 接收 `{ generation }` 通知；结构变化随后仍会触发 full reload，并不意味着 router 整树已热替换。详见 [HMR](./guide/hmr.md)。

## 关闭面板

```ts
// 保留消费方其他插件
import routecraft from 'vite-plugin-routecraft'

routecraft({ devtools: false })
```

开关状态只存在当前浏览器会话，使用 `sessionStorage` 的 `routecraft.devtools.open`（打开时为 `'1'`）；不使用 localStorage 跨会话持久化。

## 安全边界

中间件仅在 Vite 开发服务器注册，不读取扫描根外的文件，API 不接受任意路径参数。由于面板会显示路径与文件信息，不应把 Vite 开发服务器当成可公开部署的生产服务。

Manifest 虚拟模块在生产仍可生成，它与开发面板是不同能力；若生产应用导入它，相关数据可能进入产物。参见[虚拟模块 API](./api/virtual-modules.md)。
