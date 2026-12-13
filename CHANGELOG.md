# 更新记录

本文仅记录交付变更，不表示已在 npm 发布。设计文档的修订号不是包版本。

## 未发布

### 文档与技能

- 新增简体中文 README、完整 VitePress guide / api / Devtools / Skill 指南与站点配置。
- 新增 `skill/SKILL.md`，约束消费方代理遵循目录白名单、Data Mode 和客户端安全边界。
- 明确全局配置只有四项、lazy 默认 eager、结构字段必须字面量、根节点默认 `__root`。
- 说明 `routecraft/virtual` 类型引用、Devtools `/__routecraft/` 回退与结构变更 full reload。

### 兼容性与校验

- 将 `@types/picomatch` 和 VitePress 的 `latest` 声明改为已验证的明确版本范围，消除依赖检查的 `invalid` 报错；冻结锁文件安装已通过。
- 默认路由 ID 对 `constructor`、`__proto__`、`toString` 等 React Router 保留名称添加稳定前缀，避免合法目录导致应用启动失败；URL 不变。
- 显式 ID 或自定义生成器返回保留名称时提前报 E401，不静默改写用户指定的 ID。
- 新增 36 个回归用例，覆盖默认 ID 的实际路由初始化与导航，以及显式 ID、自定义生成器的错误诊断。

### 发布状态

- 尚未发布到 npm。
- 已完成本地类型检查、构建、消费端类型检查、文档构建、包内容检查，以及压缩包独立安装、客户端/SSR 构建和路由运行验证。
- 最终发布仍以完整 `npm run check` 通过为准。当前执行环境禁止本机端口监听，真实 HTTP/HMR 集成测试尚未通过，不能据此标记为已完成发布验收。
