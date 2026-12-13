import * as fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { PAGE, withFixture } from './helpers.js'
import { application, MANIFEST, manifest, manifestIds, removeRoute, ROUTES, runtimeIds, waitManifest, watcherReady, withServer } from './vite-helpers.js'

describe('real Vite development integration', () => {
  it('loads routes, alias and manifest using ssrLoadModule and browser transformRequest', async () => {
    await withFixture({ 'page.tsx': PAGE, 'about/page.tsx': PAGE }, async f => {
      application(f)
      await withServer(f, {}, {}, async (server, origin) => {
        const module = await server.ssrLoadModule(ROUTES)
        expect(Array.isArray(module.routes)).toBe(true)
        expect(module.default).toBe(module.routes)
        expect(runtimeIds(module.routes)).toEqual(['__root', 'about'])
        const alias = await server.ssrLoadModule('virtual:routecraft/routes')
        expect(runtimeIds(alias.default)).toEqual(runtimeIds(module.routes))
        const current = await manifest(server)
        expect(current.ok).toBe(true)
        expect(manifestIds(current.routes)).toEqual(runtimeIds(module.routes))
        // 浏览器 URL 的解码由 HTTP 层负责，内部转换入口接收解码后的模块标识。
        const transformed = await server.transformRequest('\0virtual:routecraft')
        expect(transformed?.code).toContain('/src/routes/page.tsx')
        expect(transformed?.code).toContain('/src/routes/about/page.tsx')
        expect((await server.transformRequest('/main.ts'))?.code).toContain('virtual:routecraft')
        const response = await fetch(`${origin}/@id/__x00__virtual:routecraft`)
        expect(response.status).toBe(200)
        expect(await response.text()).toContain('/src/routes/about/page.tsx')
      })
    })
  }, 20_000)

  it('publishes add → conflict → recovery → rapid rename without stale route/manifest generations', async () => {
    await withFixture({ 'page.tsx': PAGE, 'seed/page.tsx': PAGE }, async f => {
      application(f)
      await withServer(f, {}, {}, async (server, origin) => {
        const first = await manifest(server)
        await server.ssrLoadModule(ROUTES)
        await server.transformRequest('\0virtual:routecraft')
        await server.transformRequest('\0virtual:routecraft/manifest')
        await watcherReady(server, f.routes)
        f.write({ 'added/page.tsx': PAGE })
        const added = await waitManifest(server, value => value.generation > first.generation && manifestIds(value.routes).includes('added'), 'new route not published')
        expect(added.ok).toBe(true)
        expect(runtimeIds((await server.ssrLoadModule(ROUTES)).default)).toEqual(manifestIds(added.routes))

        f.write({ 'added/layout.tsx': PAGE })
        const failed = await waitManifest(server, value => value.generation > added.generation && !value.ok, 'conflict not published')
        expect(failed.diagnostics).toContainEqual(expect.objectContaining({ code: 'E202', severity: 'error' }))
        expect(failed.routes).toEqual([])
        await expect(server.ssrLoadModule(ROUTES)).rejects.toThrow(/E202/)
        const failedBrowser = await server.transformRequest('\0virtual:routecraft')
        expect(failedBrowser?.code).toContain('E202')
        expect(failedBrowser?.code).toContain('throw new Error')

        removeRoute(f, 'added/layout.tsx')
        const recovered = await waitManifest(server, value => value.generation > failed.generation && value.ok && manifestIds(value.routes).includes('added'), 'recovery not published')
        expect(runtimeIds((await server.ssrLoadModule(ROUTES)).default)).toEqual(manifestIds(recovered.routes))

        fs.renameSync(path.join(f.routes, 'added'), path.join(f.routes, 'intermediate'))
        fs.renameSync(path.join(f.routes, 'intermediate'), path.join(f.routes, 'final'))
        const renamed = await waitManifest(server, value => value.generation > recovered.generation && value.ok && manifestIds(value.routes).includes('final') && !manifestIds(value.routes).some(id => id === 'added' || id === 'intermediate'), 'rename final state not published')
        const [runtime, alias, virtualManifest, response] = await Promise.all([
          server.ssrLoadModule(ROUTES), server.ssrLoadModule('virtual:routecraft/routes'), server.ssrLoadModule(MANIFEST), fetch(`${origin}/__routecraft/api/manifest`),
        ])
        expect(runtimeIds(runtime.default)).toEqual(manifestIds(renamed.routes))
        expect(runtimeIds(alias.default)).toEqual(runtimeIds(runtime.default))
        expect(virtualManifest.default.generation).toBe(renamed.generation)
        expect(response.status).toBe(200)
        expect((await response.json()).generation).toBe(renamed.generation)
        const generated = await server.transformRequest('\0virtual:routecraft')
        expect(generated?.code).toContain('/src/routes/final/page.tsx')
        expect(generated?.code).not.toContain('/src/routes/added/page.tsx')
      })
    })
  }, 45_000)

  it('rewrites a previously loaded route.ts and publishes AST failures, then recovers', async () => {
    await withFixture({ 'page.tsx': PAGE, 'route.ts': 'export default { id: "before" }' }, async f => {
      application(f)
      await withServer(f, {}, {}, async server => {
        const before = await manifest(server)
        await server.ssrLoadModule(ROUTES)
        await watcherReady(server, f.routes)
        f.write({ 'route.ts': 'export default { id: createId() }' })
        const invalid = await waitManifest(server, value => value.generation > before.generation && !value.ok, 'route.ts expression not rejected')
        expect(invalid.diagnostics).toContainEqual(expect.objectContaining({ code: 'E308' }))
        await expect(server.ssrLoadModule(ROUTES)).rejects.toThrow(/E308/)
        f.write({ 'route.ts': 'export default { id: "after" }' })
        const after = await waitManifest(server, value => value.generation > invalid.generation && value.ok && manifestIds(value.routes).includes('after'), 'route.ts recovery not published')
        expect(runtimeIds((await server.ssrLoadModule(ROUTES)).default)).toEqual(manifestIds(after.routes))
      })
    })
  }, 30_000)

  it('publishes an E401 failure snapshot when an id generator throws', async () => {
    await withFixture({ 'page.tsx': PAGE }, async f => {
      application(f)
      await withServer(f, { idGenerator() { throw new Error('intentional invariant test') } }, {}, async server => {
        const failed = await manifest(server)
        expect(failed.ok).toBe(false)
        expect(failed.routes).toEqual([])
        expect(failed.diagnostics).toContainEqual(expect.objectContaining({ code: 'E401', severity: 'error' }))
        await expect(server.ssrLoadModule(ROUTES)).rejects.toThrow(/E401/)
      })
    })
  }, 20_000)
})
