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
      text: 打开路由实验室 ↗
      link: /demo/
      target: _blank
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

首次接入请阅读[快速开始](./guide/getting-started.md)。在线文档首页默认展示最新已发布版本，beta 会标为测试版。在导航栏的「文档版本」中选择「开发预览 (main)」可查看尚未发布的改动；选择版本号则打开对应 Git 标签的文档和实验室。

## 从问题出发

- 想直接点一点？[实验说明与规则覆盖](./guide/lab.md)。
- 新增页面：[目录约定](./guide/directory-conventions.md)与[属性文件](./guide/files.md)。
- 配置元信息或 lazy：[路由配置](./guide/route-config.md)与[Lazy](./guide/lazy.md)。
- 根节点为什么消失：[根节点](./guide/root-node.md)。
- 导入虚拟模块时报类型错误：[TypeScript](./guide/typescript.md)。
- 浮层没有出现：[Devtools 回退入口](./devtools.md#浮层没有出现)。
- 为 AI 代理安装约束：[Skill](./skill.md)。

## 本地预览文档

在仓库根、VitePress 开发依赖已实际安装后执行：

```sh
npm run docs:dev
npm run docs:build
npm run docs:preview
```

按需选择 dev 或 build；两者都会先从实际插件压缩包构建演示。preview 需要先 build。Pages 工作流会设置真实的站点前缀，一起部署文档和演示。
