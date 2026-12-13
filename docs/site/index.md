---
layout: home
hero:
  name: RouteCraft
  text: 目录即路由，保持 Data Mode
  tagline: 用严格的文件约定生成 React Router RouteObject[]，继续使用你熟悉的 Vite 应用。
  actions:
    - theme: brand
      text: 快速开始
      link: /guide/getting-started
    - theme: alt
      text: 目录约定
      link: /guide/directory-conventions
features:
  - title: 五类目录
    details: 静态、动态、通配、分组与索引，用明确规则表达嵌套路由。
  - title: 默认 Eager
    details: 仅通过 route.ts 的 lazyOptions 按属性启用延迟取得，不承诺独立拆包。
  - title: 开发期可观测
    details: 用 Devtools 查看文件树、路由树、诊断和 lazy 状态。
  - title: Agent 友好
    details: 随包提供 Skill，避免 AI 混用 Next.js 或 Remix 的目录约定。
---

## 先了解边界

RouteCraft 是 **ESM Vite 插件**，目标为 React Router `^8.0.0` 的 **Data Mode**。应用仍自行调用 `createBrowserRouter`，插件不接管 Framework Mode，也不提供服务端专属模块隔离。

这里记录项目的使用约定，不表示已在 npm 发布或完成依赖兼容性验收。初次接入请先阅读[快速开始](./guide/getting-started.md)中的版本与本地包说明；发布前检查见[排障与发布验证](./guide/troubleshooting.md#发布前依赖与交付验证)。

## 从问题出发

- 新增页面：[目录约定](./guide/directory-conventions.md)与[属性文件](./guide/files.md)。
- 配置元信息或 lazy：[路由配置](./guide/route-config.md)与[Lazy](./guide/lazy.md)。
- 根节点为什么消失：[根节点](./guide/root-node.md)。
- 导入虚拟模块时报类型错误：[TypeScript](./guide/typescript.md)。
- 浮层没有出现：[Devtools 回退入口](./devtools.md#浮层没有出现)。
- 为 AI 代理安装约束：[Skill](./skill.md)。

## 本地预览文档

在仓库根、VitePress 开发依赖已实际安装后执行：

```sh
pnpm exec vitepress dev docs/site
pnpm exec vitepress build docs/site
pnpm exec vitepress preview docs/site
```

按需选择 dev 或 build；preview 需要先 build。配置位于 `docs/site/.vitepress/config.ts`，默认 `base: '/'`。部署到站点子路径时必须设为真实前缀。未预设 GitHub 地址、Pages 工作流或线上站点地址；部署状态须独立确认。
