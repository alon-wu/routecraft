import { defineConfig } from 'vitepress'
import { fileURLToPath } from 'node:url'
import pkg from '../../../package.json'

const version = process.env.DOCS_VERSION ?? pkg.version

export default defineConfig({
  lang: 'zh-CN',
  title: 'RouteCraft',
  description: '面向 React Router Data Mode 的目录路由 Vite 插件',
  // GitHub Pages 工作流传入项目路径；本地开发默认使用站点根。
  base: process.env.DOCS_BASE ?? '/',
  srcDir: `../releases/${version}`,
  vite: {
    publicDir: process.env.DOCS_PUBLIC_DIR ?? fileURLToPath(new URL('../public/', import.meta.url)),
  },
  cleanUrls: true,
  lastUpdated: false,
  themeConfig: {
    docVersions: (process.env.DOCS_VERSIONS ?? version).split(',').filter(Boolean),
    docVersion: version,
    docRoot: process.env.DOCS_ROOT ?? process.env.DOCS_BASE ?? '/',
    socialLinks: [
      { icon: 'github', link: 'https://github.com/alon-wu/routecraft' },
    ],
    nav: [
      { component: 'VersionPicker' },
      { text: '路由实验室', link: '/demo/', target: '_blank' },
      { text: '指南', link: '/guide/getting-started' },
      { text: 'API', link: '/api/plugin-options' },
      { text: 'Devtools', link: '/devtools' },
      { text: 'Skill', link: '/skill' },
    ],
    sidebar: [
      {
        text: '指南',
        items: [
          { text: '快速开始', link: '/guide/getting-started' },
          { text: '目录约定', link: '/guide/directory-conventions' },
          { text: '属性文件', link: '/guide/files' },
          { text: '路由配置', link: '/guide/route-config' },
          { text: '根节点', link: '/guide/root-node' },
          { text: '排除扫描', link: '/guide/exclude' },
          { text: '路由 ID', link: '/guide/ids' },
          { text: 'Lazy', link: '/guide/lazy' },
          { text: 'HMR', link: '/guide/hmr' },
          { text: 'TypeScript', link: '/guide/typescript' },
          { text: '排障与发布验证', link: '/guide/troubleshooting' },
        ],
      },
      {
        text: '开发工具',
        items: [
          { text: 'Devtools', link: '/devtools' },
          { text: 'AI Skill', link: '/skill' },
        ],
      },
      {
        text: 'API',
        items: [
          { text: '插件选项', link: '/api/plugin-options' },
          { text: '虚拟模块', link: '/api/virtual-modules' },
          { text: 'defineRoute', link: '/api/define-route' },
          { text: '诊断码', link: '/api/diagnostics' },
        ],
      },
    ],
    search: { provider: 'local' },
    outline: { label: '本页目录', level: [2, 3] },
    docFooter: { prev: '上一页', next: '下一页' },
    sidebarMenuLabel: '目录',
    returnToTopLabel: '返回顶部',
  },
})
