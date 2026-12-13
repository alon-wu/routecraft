import { build } from 'vite'
import { describe, expect, it } from 'vitest'
import routecraft from '../src/index.js'
import { PAGE, withFixture } from './helpers.js'
import { application, manifest, outputText, withServer } from './vite-helpers.js'

describe('real Devtools HTTP and production isolation', () => {
  it.each(['/preview/', 'https://cdn.example.invalid/preview/'])('mounts read-only endpoints and injected client under HTTP base %s', async base => {
    await withFixture({ 'page.tsx': PAGE, 'route.ts': 'export default { handle: { privatePreview: "DO_NOT_SERIALIZE_HANDLE" } }' }, async f => {
      application(f)
      await withServer(f, {}, { base }, async (server, origin) => {
        const current = await manifest(server)
        const response = await fetch(`${origin}/preview/__routecraft/api/manifest`)
        expect(response.status).toBe(200)
        expect(response.headers.get('content-type')).toContain('application/json')
        expect(response.headers.get('cache-control')).toContain('no-store')
        expect(response.headers.get('x-content-type-options')).toBe('nosniff')
        const text = await response.text()
        const payload = JSON.parse(text)
        expect(payload.generation).toBe(current.generation)
        expect(payload.ok).toBe(true)
        expect(text).not.toContain('DO_NOT_SERIALIZE_HANDLE')
        expect(payload).not.toHaveProperty('handlePreview')
        expect((await fetch(`${origin}/preview/__routecraft/api/manifest?path=../../etc/passwd`)).status).toBe(400)
        const post = await fetch(`${origin}/preview/__routecraft/api/manifest`, { method: 'POST', body: '{}' })
        expect(post.status).toBe(405)
        expect(post.headers.get('allow')).toBe('GET, HEAD')
        const head = await fetch(`${origin}/preview/__routecraft/api/manifest`, { method: 'HEAD' })
        expect(head.status).toBe(200)
        expect(await head.text()).toBe('')
        const panel = await fetch(`${origin}/preview/__routecraft/`)
        expect(panel.status).toBe(200)
        expect(panel.headers.get('content-type')).toContain('text/html')
        expect(await panel.text()).toContain('/preview/@id/__x00__virtual:routecraft/devtools-client')
        const html = await server.transformIndexHtml('/preview/', '<html><body></body></html>')
        expect(html).toContain('/preview/@id/__x00__virtual:routecraft/devtools-client')
        const clientResponse = await fetch(`${origin}/preview/@id/__x00__virtual:routecraft/devtools-client`)
        expect(clientResponse.status).toBe(200)
        expect(await clientResponse.text()).toContain('/preview/__routecraft/api/manifest')
        const client = await server.transformRequest('\0virtual:routecraft/devtools-client')
        expect(client?.code).toContain('/preview/__routecraft/api/manifest')
        expect(client?.code).not.toContain('DO_NOT_SERIALIZE_HANDLE')
      })
    })
  }, 25_000)

  it.each([
    { label: 'devtools false', options: { devtools: false }, mode: 'development' },
    { label: 'production mode', options: {}, mode: 'production' },
  ])('$label does not inject, resolve or serve the inspector', async ({ options, mode }) => {
    await withFixture({ 'page.tsx': PAGE }, async f => {
      application(f)
      await withServer(f, options, { mode, appType: 'custom' }, async (server, origin) => {
        expect((await server.transformIndexHtml('/', '<html><body></body></html>'))).not.toContain('devtools-client')
        expect(await server.pluginContainer.resolveId('virtual:routecraft/devtools-client')).toBeNull()
        expect((await fetch(`${origin}/__routecraft/api/manifest`)).status).toBe(404)
        expect((await fetch(`${origin}/__routecraft/`)).status).toBe(404)
        expect((await manifest(server)).ok).toBe(true)
        expect((await server.ssrLoadModule('virtual:routecraft')).default).toHaveLength(1)
      })
    })
  }, 20_000)

  it('vite build includes routes/manifest but no Devtools code, styles, endpoint or injected script', async () => {
    await withFixture({ 'page.tsx': 'export default function ProductionRoute() { return "production-route-marker" }' }, async f => {
      application(f)
      const result = await build({ root: f.root, configFile: false, logLevel: 'silent', plugins: [routecraft()], build: { write: false, minify: false } })
      const text = outputText(result)
      expect(text).toContain('production-route-marker')
      expect(text).toContain('generation')
      expect(text).not.toContain('virtual:routecraft/devtools-client')
      expect(text).not.toContain('__routecraft/api/manifest')
      expect(text).not.toContain('routecraft:tree-update')
      expect(text).not.toContain('RouteCraft Devtools')
      expect(text).not.toContain('attachShadow')
    })
  }, 30_000)
})
