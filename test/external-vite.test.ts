import path from 'node:path'
import { build, normalizePath, searchForWorkspaceRoot, type InlineConfig } from 'vite'
import { describe, expect, it } from 'vitest'
import routecraft from '../src/index.js'
import { PAGE, withFixture } from './helpers.js'
import { application, manifest, outputText, ROUTES, runtimeIds, withServer } from './vite-helpers.js'

describe('real Vite root resolution and external file imports', () => {
  it.each([false, true])('preserves %s explicit fs.allow while appending external routes, SSR and browser transforms work', async explicit => {
    await withFixture({}, async f => {
      application(f)
      const external = path.join(f.directory, 'shared/routes')
      f.write({ 'page.tsx': PAGE, 'outside/page.tsx': PAGE, 'loader.ts': 'export default () => "outside-loader"' }, external)
      const config: InlineConfig = explicit ? { server: { fs: { allow: [f.root] } } } : {}
      await withServer(f, { routesFolder: '../shared/routes' }, config, async (server, origin) => {
        const expectedExisting = explicit ? f.root : searchForWorkspaceRoot(process.cwd())
        expect(server.config.server.fs.allow).toContain(normalizePath(expectedExisting))
        expect(server.config.server.fs.allow).toContain(normalizePath(external))
        const module = await server.ssrLoadModule(ROUTES)
        expect(runtimeIds(module.default)).toEqual(['__root', 'outside'])
        expect(module.default[0].loader()).toBe('outside-loader')
        const transformed = await server.transformRequest('\0virtual:routecraft')
        expect(transformed).not.toBeNull()
        expect(transformed!.code).not.toMatch(/(?:from\s*|import\s*\()\s*["']file:/)
        expect(transformed!.code).toContain('/@fs/')
        const outsideUrl = `/@fs/${normalizePath(path.join(external, 'page.tsx'))}`
        const outsideTransform = await server.transformRequest(outsideUrl)
        expect(outsideTransform?.code).toContain('function Page')
        const response = await fetch(`${origin}${outsideUrl}`)
        expect(response.status).toBe(200)
        expect((await manifest(server)).ok).toBe(true)
      })
    })
  }, 25_000)

  it('builds a real client bundle from outside-root routes without server.fs.allow', async () => {
    await withFixture({}, async f => {
      application(f)
      f.write({ 'page.tsx': 'export default function OutsideRouteMarker() { return "outside-marker" }', 'route.ts': 'export default { handle: { marker: "outside-handle" } }' }, path.join(f.directory, 'shared/routes'))
      const result = await build({
        root: f.root, configFile: false, logLevel: 'silent', clearScreen: false,
        plugins: [routecraft({ routesFolder: '../shared/routes' })],
        build: { write: false, minify: false },
      })
      const text = outputText(result)
      expect(text).toContain('outside-marker')
      expect(text).toContain('outside-handle')
      expect(text).not.toMatch(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)["']virtual:routecraft/)
      expect(text).not.toMatch(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)["']file:/)
    })
  }, 30_000)

  it('fails real production build on invalid routes rather than outputting a partial table', async () => {
    await withFixture({ '(invalid)/page.tsx': PAGE }, async f => {
      application(f)
      await expect(build({ root: f.root, configFile: false, logLevel: 'silent', plugins: [routecraft()], build: { write: false } })).rejects.toThrow(/E201/)
    })
  }, 20_000)

  it.each(['omitted', 'relative'] as const)('resolves an %s Vite root against cwd without changing cwd', async rootMode => {
    await withFixture({}, async f => {
      application(f)
      f.write({ 'page.tsx': PAGE })
      // An omitted Vite root must use cwd; an explicit relative root must become absolute first.
      const root = rootMode === 'omitted' ? undefined : path.relative(process.cwd(), f.root)
      const routesFolder = rootMode === 'omitted' ? path.relative(process.cwd(), f.routes) : undefined
      await withServer(f, { routesFolder }, { root }, async server => {
        expect(server.config.root).toBe(normalizePath(rootMode === 'omitted' ? process.cwd() : f.root))
        const current = await manifest(server)
        expect(current.ok).toBe(true)
        expect((await server.ssrLoadModule(ROUTES)).default[0].Component()).toBeNull()
        if (rootMode === 'relative') expect(current.routesFolder).toBe('src/routes')
        expect(current.diagnostics.some(item => item.code === 'W001')).toBe(false)
      })
    })
  }, 25_000)

  it('W013/W014 report a later plugin changing Vite root after external fs.allow precomputation', async () => {
    await withFixture({}, async f => {
      application(f)
      const relocated = path.join(f.directory, 'relocated/app')
      f.write({ 'index.html': '<html><body>relocated</body></html>' }, relocated)
      f.write({ 'page.tsx': PAGE }, path.join(f.directory, 'relocated/routes'))
      await withServer(f, { routesFolder: '../routes' }, {
        plugins: [{ name: 'test:late-root', enforce: 'post', config() { return { root: relocated } } }],
      }, async server => {
        const current = await manifest(server)
        expect(current.diagnostics).toEqual(expect.arrayContaining([
          expect.objectContaining({ code: 'W013', severity: 'warning' }),
          expect.objectContaining({ code: 'W014', severity: 'warning' }),
        ]))
        expect(current.routesFolder).toBe(path.join(f.directory, 'relocated/routes').replaceAll('\\', '/'))
      })
    })
  }, 20_000)
})
