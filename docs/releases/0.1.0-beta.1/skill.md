# 为 AI 代理安装 Skill

Skill 用于消费 RouteCraft 的应用项目，帮助代理避免套用 Next.js、Remix 或 React Router Framework Mode 的目录习惯。它提供工作规则，不自动安装插件或修改应用代码。

## 推荐：在消费方项目中安装

在使用 RouteCraft 的**应用项目根目录**执行，按提示选择目标代理与项目级安装：

::: code-group

```bash [npm]
npx skills add https://github.com/alon-wu/routecraft/tree/v0.1.0-beta.1/skill --skill routecraft
```

```bash [pnpm]
pnpm dlx skills add https://github.com/alon-wu/routecraft/tree/v0.1.0-beta.1/skill --skill routecraft
```

```bash [Yarn]
yarn dlx skills add https://github.com/alon-wu/routecraft/tree/v0.1.0-beta.1/skill --skill routecraft
```

```bash [Bun]
bunx skills add https://github.com/alon-wu/routecraft/tree/v0.1.0-beta.1/skill --skill routecraft
```

:::

这些命令使用 [Skills CLI](https://github.com/vercel-labs/skills) 从与 npm 包对应的 `v0.1.0-beta.1` 标签读取技能，不会安装或配置 Vite 插件。Yarn 标签使用现代 Yarn 的 `dlx`；Yarn Classic 用户可选择 npm 标签中的 `npx`。

安装后可在同一目录运行 `npx skills list` 查看结果。不想运行 CLI 时，仍可手动复制。

## Claude Code：手动复制到消费方

确认已安装的 RouteCraft 包包含 `skill/SKILL.md`。在**消费方项目根**执行：

```sh
mkdir -p .claude/skills/routecraft
cp node_modules/vite-plugin-routecraft/skill/SKILL.md .claude/skills/routecraft/SKILL.md
```

检查实际复制内容后按团队约定提交。更新 RouteCraft 后，手动同步技能文件，避免目录白名单或诊断规则过期。

若使用尚未发布的本地包，先完成构建与本地安装；不要假定 registry 的任意同名包都带有此 Skill。也可从 RouteCraft 仓库的 `skill/SKILL.md` 复制同一内容。

## Claude Code：引用随包文件

不想维护副本时，在消费方已有 `CLAUDE.md` 添加：

```text
@node_modules/vite-plugin-routecraft/skill/SKILL.md
```

这是代理的文件引用，不是应用运行时导入。路径以消费方实际安装布局为准；依赖不存在时代理无法读取。不要直接覆盖消费方已有的 CLAUDE.md。

## Cursor、Codex 等代理

按代理支持的技能或项目指令机制引用 `node_modules/vite-plugin-routecraft/skill/SKILL.md`，或者显式要求代理先读取该文件。这里不假定所有工具都使用 `.claude/skills` 或相同的自动发现目录。

可复制的任务描述：

```text
先读取 vite.config 中 RouteCraft 的 routesFolder、exclude，
再读取 node_modules/vite-plugin-routecraft/skill/SKILL.md。
新增 dashboard 页面与默认子页，遵守 Data Mode 目录约定，
不要手写路由表，也不要编辑 virtual:routecraft 的生成结果。
```

## Skill 约束什么

- 全局配置仅四项：`routesFolder`、`exclude`、`idGenerator`、`devtools`。
- page + layout 同目录非法；group 不直接放 page；index 与 splat 无子目录。
- 只使用白名单文件名与 default export，只使用 Component 家族。
- `route.ts` 的默认导出形状、结构字面量与属性来源冲突规则。
- lazy 全部默认 eager，按属性 opt-in，不保证单独拆包。
- 根默认 ID `__root`；只有全部分组且根无属性文件才省略。
- loader/action 不是服务端边界，引用模块必须客户端安全。
- 改动后用 Devtools 检查 URL；无需手改生成路由表。

反例：让代理“按 Next.js 习惯创建 `dashboard/page.tsx` 与同目录 `layout.tsx`”会违反约定。应明确要求 `dashboard/layout.tsx` + `dashboard/index/page.tsx`。

Skill 不能代替类型检查、构建或安全审查。代理应只报告真正执行的验证；离线、缺依赖或未验证的 React Router `^8` 行为须如实说明。
