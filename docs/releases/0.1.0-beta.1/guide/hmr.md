# HMR 与开发刷新

RouteCraft 的开发刷新分为两类：组件内容由 Vite / React 处理，路由结构或 `route.ts` 变化会**整页刷新**。v1 不热替换已创建 router 的整棵路由树。

## 哪些改动触发什么

| 改动 | 行为 |
| --- | --- |
| 修改 `page.tsx` / `layout.tsx` 的组件内容 | 不重生成路由表，由 Vite + React Fast Refresh 处理 |
| 修改 loader/action 等业务模块内容 | 由 Vite 模块图处理，不因普通内容变化扫描目录结构 |
| 修改 `route.ts` 内容 | 重生成并 full reload，因为可能改变 id、lazy 或属性来源 |
| 新增、删除、重命名属性文件 | 重生成并 full reload |
| 新增、删除、重命名路由目录 | 重生成并 full reload |
| 修改 exclude 命中路径或点文件 | 不触发路由管线 |

普通辅助文件不产生路由；修改插件配置本身则遵循 Vite 的配置重启流程。

## 可复制的观察步骤

1. 按[快速开始](./getting-started.md)启动应用。
2. 修改 `src/routes/about/page.tsx` 的文案：由 React Fast Refresh 尝试保留组件状态。
3. 新增 `src/routes/contact/page.tsx` 并默认导出组件：浏览器整页刷新，Devtools 出现 `/contact`。
4. 给 contact 新增 `route.ts`，写 `export default { id: 'contact-page' }`：再次刷新，详情中 ID 更新。
5. 将 `route.ts` 改为 `export default { path: '/wrong' }`：出现 E302，当前生成失败。
6. 删除非法字段，恢复对象配置：下一次成功结果替换失败状态。

这是观察方法，不是本仓库已经执行或通过的测试记录。

## 失败时不回放旧树

每份已发布的结果都有递增 `generation`。路由模块、Manifest、诊断与 Devtools 使用同一份完整结果。错误发生时：

- 虚拟路由模块会抛错，让 Vite 显示 overlay。
- Manifest 的 `ok` 为 `false`，`routes` 为 `[]`。
- Devtools 文件树保留当前扫描状态，但路由树显示空树与“生成失败”。

反例：不要看到上一次成功页面仍留在浏览器，就把它当成当前生成成功；也不要手改虚拟模块压住错误。先修复诊断指向的原始文件。

## 对应用状态的影响

结构变化采用 full reload，因此未持久化的表单、内存状态会丢失，这是当前策略而非配置遗漏。插件不提供 `importMode`、`hmrMode` 或关闭 reload 的选项。不要自行向生成模块添加 `import.meta.hot.accept()`，它不能可靠替换已创建的 Data Mode router。

连续增删与 rename 会合并重建；Devtools 的更新事件是 `routecraft:tree-update`，携带 `{ generation }`，不代表应用已经无刷新替换路由树。更多观察方式见[虚拟模块](../api/virtual-modules.md)。
