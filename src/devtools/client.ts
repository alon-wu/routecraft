import type { ManifestFileNode, ManifestRouteNode, RoutecraftManifest } from '../types.js'

interface ClientSettings {
  apiUrl: string
  panelUrl: string
  base: string
  routesRoot: string
  css: string
}
interface HotChannel {
  on(event: string, listener: (data: { generation: number }) => void): void
  off(event: string, listener: (data: { generation: number }) => void): void
  dispose(callback: () => void): void
}

/** No runtime imports: the compiled function is serialized into the virtual client. */
export function mountDevtools(settings: ClientSettings, hot?: HotChannel): void {
  if (document.getElementById('routecraft-devtools')) return
  const host = document.createElement('div')
  host.id = 'routecraft-devtools'
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none'
  const shadow = host.attachShadow({ mode: 'open' })
  const element = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] => {
    const node = document.createElement(tag)
    if (text) node.textContent = text
    if (className) node.className = className
    return node
  }
  const style = element('style', settings.css)
  const launcher = element('button', 'RC', 'launcher')
  launcher.type = 'button'
  launcher.setAttribute('aria-label', 'RouteCraft Devtools')
  const backdrop = element('div', '', 'backdrop')
  const panel = element('section', '', 'panel')
  panel.setAttribute('role', 'dialog')
  panel.setAttribute('aria-label', 'RouteCraft Devtools')
  const header = element('header')
  header.append(element('strong', 'RouteCraft'), element('small', '只读路由快照 · Devtools'))
  const fallback = element('a', '独立面板 ↗')
  fallback.href = settings.panelUrl
  fallback.target = '_blank'
  fallback.rel = 'noopener noreferrer'
  const close = element('button', '关闭 Esc')
  close.type = 'button'
  header.append(fallback, close)
  const status = element('div', '正在读取快照…', 'status')
  status.setAttribute('role', 'status')
  const columns = element('div', '', 'columns')
  const files = element('section', '', 'column')
  const routes = element('section', '', 'column')
  const detail = element('section', '', 'column')
  const diagnostics = element('section', '', 'diagnostics')
  columns.append(files, routes, detail)
  panel.append(header, status, columns, diagnostics)
  backdrop.append(panel)
  shadow.append(style, backdrop, launcher)
  document.documentElement.append(host)
  let open = false
  try { open = sessionStorage.getItem('routecraft.devtools.open') === '1' } catch { /* storage may be disabled */ }
  if (location.pathname.replace(/\/$/, '') === settings.panelUrl.replace(/\/$/, '')) open = true
  let manifest: RoutecraftManifest | undefined
  let selectedId: string | undefined
  let disposed = false
  let request = 0
  let fileRequest = 0
  let abort: AbortController | undefined
  let fileAbort: AbortController | undefined

  function setOpen(value: boolean, remember = true): void {
    open = value
    backdrop.hidden = !open
    launcher.hidden = open
    launcher.setAttribute('aria-expanded', String(open))
    if (remember) {
      try {
        if (open) sessionStorage.setItem('routecraft.devtools.open', '1')
        else sessionStorage.removeItem('routecraft.devtools.open')
      } catch { /* storage may be disabled */ }
    }
    if (remember) (open ? close : launcher).focus()
  }
  launcher.onclick = () => setOpen(true)
  close.onclick = () => setOpen(false)
  backdrop.onclick = event => { if (event.target === backdrop) setOpen(false) }
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && open) { event.preventDefault(); setOpen(false) }
  }
  document.addEventListener('keydown', onKey)
  setOpen(open, false)

  function clearDetail(title = '节点详情'): void {
    fileRequest++
    fileAbort?.abort()
    detail.replaceChildren(element('h2', title))
  }
  function emptyDetail(): void {
    clearDetail()
    detail.append(element('p', '点击路由节点查看详情，或点击文件查看路径与内容。', 'empty'))
  }
  function absolutePath(rel: string): string {
    if (/^(?:[a-z]:[\\/]|\/)/i.test(rel)) return rel.replace(/\\/g, '/')
    return `${settings.routesRoot.replace(/\/$/, '')}/${rel.replace(/^\.\//, '')}`
  }
  async function inspectFile(file: ManifestFileNode): Promise<void> {
    clearDetail('文件详情')
    selectedId = undefined
    const absolute = absolutePath(file.relPath)
    detail.append(element('h3', file.name), element('p', '绝对路径（可复制）', 'muted'))
    const path = element('textarea', absolute, 'file-path')
    path.readOnly = true
    path.rows = 3
    path.setAttribute('aria-label', '文件绝对路径')
    detail.append(path)
    const content = element('pre', '正在尝试读取文件…')
    detail.append(content)
    const current = fileRequest
    fileAbort = new AbortController()
    try {
      const url = `${settings.base}@fs/${absolute.split('/').map(encodeURIComponent).join('/')}`
      const response = await fetch(`${url}?raw`, { signal: fileAbort.signal })
      const text = await response.text()
      if (disposed || current !== fileRequest) return
      content.textContent = response.ok ? text.slice(0, 100000) : `无法读取文件（HTTP ${response.status}）。路径仍可复制。`
    } catch (error) {
      if (!disposed && current === fileRequest) content.textContent = `无法读取文件：${error instanceof Error ? error.message : String(error)}`
    }
  }

  function renderFiles(file: ManifestFileNode, target: HTMLElement): void {
    const item = element('li')
    const stub = file.excluded || file.invalid || (file.scanKind && file.scanKind !== 'dir')
    if (stub) item.className = 'stub'
    if (file.type === 'dir') {
      const branch = element('details')
      branch.open = true
      const summary = element('summary', file.name || '/')
      if (file.kind) summary.append(element('span', file.kind, 'badge'))
      const reason = file.excluded ? 'excluded' : file.scanKind && file.scanKind !== 'dir' ? file.scanKind : file.invalid ? 'invalid' : undefined
      if (reason) summary.append(element('span', reason, 'badge'))
      const codes = manifest?.diagnostics.filter(entry => entry.relPath === file.relPath || entry.absPath === absolutePath(file.relPath)).map(entry => entry.code)
      if (codes?.length) summary.append(element('span', [...new Set(codes)].join(' · '), 'badge'))
      branch.append(summary)
      const children = element('ul')
      for (const child of file.children ?? []) renderFiles(child, children)
      branch.append(children)
      item.append(branch)
    } else {
      const row = element('div', '', 'row')
      const button = element('button', file.name)
      button.type = 'button'
      button.onclick = () => { void inspectFile(file) }
      row.append(button)
      if (file.slot) row.append(element('span', file.slot, 'badge'))
      item.append(row)
    }
    target.append(item)
  }

  function showRoute(node: ManifestRouteNode): void {
    selectedId = node.id
    clearDetail()
    const values = element('dl')
    for (const [key, value] of Object.entries({ id: node.id, kind: node.kind, 'URL pattern': node.urlPattern,
      path: node.path ?? '(pathless)', index: !!node.index, caseSensitive: !!node.caseSensitive })) {
      values.append(element('dt', key), element('dd', String(value)))
    }
    detail.append(values, element('h3', '文件映射'))
    const mappings = element('dl')
    for (const [slot, file] of Object.entries(node.files)) {
      mappings.append(element('dt', slot), element('dd', file ?? '—'))
    }
    detail.append(mappings, element('h3', 'Lazy 矩阵'))
    detail.append(element('p', 'lazy 表示延迟取得；不承诺独立拆包。', 'muted'))
    const table = element('table')
    const head = element('tr')
    head.append(element('th', '属性'), element('th', '取得方式'))
    table.append(head)
    for (const key of ['Component', 'loader', 'action', 'middleware', 'ErrorBoundary', 'HydrateFallback', 'shouldRevalidate', 'handle']) {
      const row = element('tr')
      row.append(element('td', key), element('td', node.lazy[key as keyof typeof node.lazy] ? '延迟取得' : '立即取得'))
      table.append(row)
    }
    detail.append(table, element('h3', 'handle'), element('p', node.files.handle
      ? '来自 route.ts（不执行配置，不读取运行时值）' : '未提供运行时预览', 'muted'))
  }

  function renderRoutes(nodes: ManifestRouteNode[], target: HTMLElement): void {
    for (const node of nodes) {
      const item = element('li')
      const row = element('div', '', 'row')
      const button = element('button', node.index ? '(index)' : node.path ?? '(pathless)')
      button.type = 'button'
      button.setAttribute('aria-selected', String(selectedId === node.id))
      button.onclick = () => {
        showRoute(node)
        for (const other of routes.querySelectorAll('[aria-selected]')) other.setAttribute('aria-selected', 'false')
        button.setAttribute('aria-selected', 'true')
      }
      row.append(button, element('span', node.kind, 'badge'))
      item.append(row, element('div', node.urlPattern, 'node-path'))
      const children = element('ul')
      renderRoutes(node.children, children)
      item.append(children)
      target.append(item)
    }
  }

  function render(next: RoutecraftManifest): void {
    manifest = next
    status.textContent = `${next.ok ? '生成成功' : '生成失败'} · generation ${next.generation} · ${next.routesFolder}`
    status.className = next.ok ? 'status' : 'status error'
    files.replaceChildren(element('h2', '文件系统'))
    const fileTree = element('ul', '', 'tree')
    renderFiles(next.files, fileTree)
    files.append(fileTree)
    routes.replaceChildren(element('h2', '路由树'))
    const routeTree = element('ul', '', 'tree')
    if (next.ok) renderRoutes(next.routes, routeTree)
    routes.append(routeTree)
    if (!next.ok || !next.routes.length) routes.append(element('p', next.ok ? '暂无路由' : '生成失败 · 当前快照无路由树', 'empty'))
    diagnostics.replaceChildren(element('h2', `诊断 (${next.diagnostics.length})`))
    for (const diagnostic of next.diagnostics) {
      const row = element('div', '', `diagnostic ${diagnostic.severity}`)
      row.append(element('strong', `${diagnostic.code}${diagnostic.rule ? ` (${diagnostic.rule})` : ''} `),
        element('span', diagnostic.message))
      if (diagnostic.relPath || diagnostic.absPath) row.append(element('div', diagnostic.relPath ?? diagnostic.absPath, 'muted'))
      if (diagnostic.hint) row.append(element('div', `Hint: ${diagnostic.hint}`, 'muted'))
      diagnostics.append(row)
    }
    if (!next.diagnostics.length) diagnostics.append(element('span', '没有诊断', 'muted'))
    const find = (nodes: ManifestRouteNode[]): ManifestRouteNode | undefined => {
      for (const node of nodes) {
        if (node.id === selectedId) return node
        const child = find(node.children)
        if (child) return child
      }
    }
    const selected = next.ok && selectedId ? find(next.routes) : undefined
    if (selected) showRoute(selected)
    else { selectedId = undefined; emptyDetail() }
  }

  async function refresh(): Promise<void> {
    const current = ++request
    abort?.abort()
    abort = new AbortController()
    try {
      const response = await fetch(settings.apiUrl, { cache: 'no-store', signal: abort.signal })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const next: RoutecraftManifest = await response.json()
      if (!disposed && current === request) render(next)
    } catch (error) {
      if (disposed || current !== request) return
      status.className = 'status error'
      status.textContent = `无法读取当前快照：${error instanceof Error ? error.message : String(error)}`
      files.replaceChildren(element('h2', '文件系统'), element('p', '快照不可用', 'empty'))
      routes.replaceChildren(element('h2', '路由树'), element('p', '快照不可用', 'empty'))
      diagnostics.replaceChildren()
      emptyDetail()
    }
  }
  const onTreeUpdate = (data: { generation: number }) => {
    if (!manifest || data.generation > manifest.generation) void refresh()
  }
  hot?.on('routecraft:tree-update', onTreeUpdate)
  hot?.dispose(() => {
    disposed = true
    abort?.abort()
    fileAbort?.abort()
    document.removeEventListener('keydown', onKey)
    hot.off('routecraft:tree-update', onTreeUpdate)
    host.remove()
  })
  emptyDetail()
  void refresh()
}
