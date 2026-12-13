import type { Plugin } from 'vite'
import { CLIENT_ID } from '../constants.js'
import type { SnapshotReader } from '../plugin/state.js'
import { mountDevtools } from './client.js'
import { styles } from './styles.js'

function devBase(base: string): string {
  const pathname = new URL(base === './' || !base ? '/' : base, 'http://routecraft.invalid').pathname
  return `${pathname.replace(/\/$/, '')}/`
}
const escapeAttribute = (value: string) => value.replace(/[&"<>]/g, char => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[char]!)

export function createDevtoolsPlugin(state: SnapshotReader): Plugin {
  let base = '/'
  let clientUrl = ''
  let apiUrl = ''
  let panelUrl = ''
  return {
    name: 'routecraft:devtools',
    configResolved(resolved) {
      base = devBase(resolved.base)
      clientUrl = `${base}@id/__x00__${CLIENT_ID}`
      panelUrl = `${base}__routecraft/`
      apiUrl = `${panelUrl}api/manifest`
    },
    configureServer(server) {
      if (!state.devtoolsEnabled()) return
      server.middlewares.use((request, response, next) => {
        if (!state.devtoolsEnabled()) return next()
        const url = new URL(request.url ?? '/', 'http://routecraft.invalid')
        const isApi = url.pathname === apiUrl
        const isPanel = url.pathname === panelUrl || url.pathname === panelUrl.slice(0, -1)
        if (!isApi && !isPanel) return next()
        response.setHeader('Cache-Control', 'no-store')
        response.setHeader('X-Content-Type-Options', 'nosniff')
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          response.statusCode = 405
          response.setHeader('Allow', 'GET, HEAD')
          return response.end('Read-only endpoint')
        }
        if (isApi) {
          response.setHeader('Content-Type', 'application/json; charset=utf-8')
          if (url.search) {
            response.statusCode = 400
            return response.end(JSON.stringify({ error: 'This API does not accept query parameters or paths.' }))
          }
          const snapshot = state.getSnapshot()
          if (!snapshot) {
            response.statusCode = 503
            return response.end(JSON.stringify({ error: 'RouteCraft snapshot is not ready.' }))
          }
          return response.end(request.method === 'HEAD' ? undefined : JSON.stringify(snapshot.manifest))
        }
        response.setHeader('Content-Type', 'text/html; charset=utf-8')
        const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RouteCraft Devtools</title><style>body{margin:0;background:#101724;color:#d4def1;font:14px system-ui;padding:32px}a{color:#a8c0ff}</style></head><body><h1>RouteCraft Devtools</h1><p>只读开发面板。若浮层未显示，请检查浏览器脚本请求。</p><script type="module" src="${escapeAttribute(`${base}@vite/client`)}"></script><script type="module" src="${escapeAttribute(clientUrl)}"></script></body></html>`
        return response.end(request.method === 'HEAD' ? undefined : html)
      })
    },
    transformIndexHtml() {
      if (!state.devtoolsEnabled()) return
      return [{ tag: 'script', attrs: { type: 'module', src: clientUrl }, injectTo: 'body' }]
    },
    resolveId(id) {
      if (!state.devtoolsEnabled()) return null
      if (id === CLIENT_ID || id === `\0${CLIENT_ID}`) return `\0${CLIENT_ID}`
      return null
    },
    load(id) {
      if (!state.devtoolsEnabled() || id !== `\0${CLIENT_ID}`) return null
      const options = state.getOptions()
      if (!options) return null
      const settings = { apiUrl, panelUrl, base, routesRoot: options.routesFolder, css: styles }
      // import.meta.hot belongs to the generated browser module, never the Node plugin module.
      // Vite injects its hot context; the standalone page also loads /@vite/client.
      return `(${mountDevtools.toString()})(${JSON.stringify(settings)}, import.meta.hot);\n`
    },
  }
}
