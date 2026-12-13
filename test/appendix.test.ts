import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { generateModule } from '../src/codegen/module.js'
import { normalizeOptions, posixPath } from '../src/options.js'
import { createSnapshot } from '../src/pipeline.js'
import type { ManifestRouteNode, RouteIR } from '../src/types.js'
import { flatten, loadGenerated } from './helpers.js'

const viteRoot = fileURLToPath(new URL('./fixtures/appendix/', import.meta.url))
const options = normalizeOptions({ routesFolder: '/routes', exclude: ['**/components/**'] }, viteRoot)
const snapshot = createSnapshot(options, 1)
const expectedRoutes = [
  ['__root', '/'],
  ['index', '/'],
  ['(auth)', '/'],
  ['(auth)/login', '/login'],
  ['(auth)/register', '/register'],
  ['about', '/about'],
  ['blog', '/blog'],
  ['blog/[slug]', '/blog/:slug'],
  ['dashboard', '/dashboard'],
  ['dashboard/index', '/dashboard'],
  ['dashboard/settings', '/dashboard/settings'],
  ['dashboard/users', '/dashboard/users'],
  ['dashboard/users/[id]', '/dashboard/users/:id'],
  ['files', '/files'],
  ['files/[...path]', '/files/*'],
]

function flattenManifest(routes: ManifestRouteNode[]): ManifestRouteNode[] {
  return routes.flatMap(route => [route, ...flattenManifest(route.children)])
}

function routes(): RouteIR[] {
  expect(snapshot.diagnostics).toEqual([])
  expect(snapshot.ok).toBe(true)
  expect(snapshot.ir).not.toBeNull()
  return flatten(snapshot.ir!)
}

interface RuntimeRoute {
  id: string
  path?: string
  index?: true
  children?: RuntimeRoute[]
  Component?: () => unknown
  ErrorBoundary?: () => unknown
  loader?: () => unknown
  action?: () => unknown
  handle?: Record<string, unknown>
  lazy?: { loader?: () => Promise<() => unknown> }
}

function flattenRuntime(routes: RuntimeRoute[]): RuntimeRoute[] {
  return routes.flatMap(route => [route, ...flattenRuntime(route.children ?? [])])
}

describe('design appendix A: real filesystem to generated routes', () => {
  it('scans the checked-in fixture root and preserves every ID and URL pattern', () => {
    expect(options.routesFolder).toBe(posixPath(path.join(viteRoot, 'routes')))
    expect(options.outsideRoot).toBe(false)
    expect(snapshot.scan.absPath).toBe(options.routesFolder)
    expect(snapshot.scan.kind).toBe('dir')
    expect(routes().map(route => route.id)).toEqual(expectedRoutes.map(([id]) => id))
    expect(flattenManifest(snapshot.manifest.routes).map(route => [route.id, route.urlPattern]))
      .toEqual(expectedRoutes)
    expect(snapshot.manifest).toMatchObject({ generation: 1, ok: true, routesFolder: 'routes', omittedRoot: false })
    expect(routes().find(route => route.id === '(auth)')).not.toHaveProperty('path')
    expect(routes().find(route => route.id === 'blog/[slug]')).toMatchObject({ kind: 'dynamic', path: ':slug' })
    expect(routes().find(route => route.id === 'files/[...path]')).toMatchObject({ kind: 'splat', path: '*' })
  })

  it('retains an excluded components stub without producing a route or Card import', () => {
    const blog = snapshot.scan.dirs.find(directory => directory.name === 'blog')!
    expect(blog.dirs.find(directory => directory.name === 'components')).toEqual({
      kind: 'excluded', name: 'components', absPath: `${options.routesFolder}/blog/components`, files: [], dirs: [],
    })
    const manifestBlog = snapshot.manifest.files.children!.find(node => node.relPath === 'blog')!
    expect(manifestBlog.children!.find(node => node.relPath === 'blog/components')).toEqual({
      name: 'components', relPath: 'blog/components', type: 'dir', scanKind: 'excluded',
      kind: 'static', excluded: true, children: [],
    })
    expect(routes().some(route => route.id.includes('components'))).toBe(false)
    expect(routes().flatMap(route => Object.values(route.sources).map(source => source!.file))
      .some(file => file.includes('/components/'))).toBe(false)
    expect(snapshot.esm).not.toContain('components')
    expect(snapshot.esm).not.toContain('Card.tsx')
  })

  it('keeps exact root, index and path-only container shapes', () => {
    const all = routes()
    const root = all[0]!
    expect(snapshot.ir).toHaveLength(1)
    expect(root).toMatchObject({ id: '__root', kind: 'root', path: '/', handleFrom: 'route-config' })
    expect(root).not.toHaveProperty('index')
    expect(Object.keys(root.sources).sort()).toEqual(['Component', 'ErrorBoundary', 'handle', 'loader', 'routeConfig'])
    for (const id of ['index', 'dashboard/index']) {
      const index = all.find(route => route.id === id)!
      expect(index).toMatchObject({ kind: 'index', index: true, children: [] })
      expect(index).not.toHaveProperty('path')
    }
    for (const id of ['blog', 'dashboard/users', 'files']) {
      const container = all.find(route => route.id === id)!
      expect(container.sources).toEqual({})
      expect(container.children).toHaveLength(1)
    }
  })

  it('only lazies the sourced user loader and keeps login action eager', () => {
    const all = routes()
    const user = all.find(route => route.id === 'dashboard/users/[id]')!
    expect(user.sources.loader).toEqual({
      file: `${options.routesFolder}/dashboard/users/[id]/loader.ts`, from: 'file',
    })
    expect(user.sources.Component).toEqual({
      file: `${options.routesFolder}/dashboard/users/[id]/page.tsx`, kind: 'page',
    })
    expect(user.sources.handle).toEqual({
      file: `${options.routesFolder}/dashboard/users/[id]/route.ts`, from: 'route-config',
    })
    expect(user.handleFrom).toBe('route-config')
    expect(all.flatMap(route => Object.entries(route.lazy)
      .filter(([, lazy]) => lazy).map(([key]) => [route.id, key])))
      .toEqual([['dashboard/users/[id]', 'loader']])
    const login = all.find(route => route.id === '(auth)/login')!
    expect(login.sources.action).toEqual({ file: `${options.routesFolder}/(auth)/login/action.ts`, from: 'file' })
    expect(login.lazy.action).toBe(false)
    expect(all.find(route => route.id === '__root')!.lazy.loader).toBe(false)
    expect(all.find(route => route.id === 'dashboard/settings')!.lazy.loader).toBe(false)
    expect(snapshot.esm.match(/\bimport\(/g)).toHaveLength(1)
  })

  it('executes actual fixture modules with eager action and lazy loader intact', async () => {
    routes()
    const module = await loadGenerated(snapshot.esm, viteRoot)
    expect(module.default).toBe(module.routes)
    const all = flattenRuntime(module.routes)
    expect(all.map(route => route.id)).toEqual(expectedRoutes.map(([id]) => id))
    const root = all[0]!
    expect(root).toMatchObject({ id: '__root', path: '/', handle: { root: true } })
    expect(root.Component!()).toBeNull()
    expect(root.ErrorBoundary!()).toBeNull()
    expect((root.loader as () => unknown)()).toEqual({ root: true })
    const login = all.find(route => route.id === '(auth)/login')!
    expect(login.action!()).toEqual({ loggedIn: true })
    expect(login).not.toHaveProperty('lazy')
    const settings = all.find(route => route.id === 'dashboard/settings')!
    expect((settings.loader as () => unknown)()).toEqual({ settings: true })
    const user = all.find(route => route.id === 'dashboard/users/[id]')!
    expect(user).toMatchObject({ handle: { breadcrumb: 'User' } })
    expect(user).not.toHaveProperty('loader')
    expect(user).not.toHaveProperty('action')
    expect(Object.keys(user.lazy!)).toEqual(['loader'])
    expect((await user.lazy!.loader!())()).toEqual({ user: true })
    for (const id of ['index', 'dashboard/index']) {
      const index = all.find(route => route.id === id)!
      expect(index.index).toBe(true)
      expect(index).not.toHaveProperty('path')
      expect(index).not.toHaveProperty('children')
    }
    for (const route of all) if (route.Component) expect(route.Component()).toBeNull()
  })

  it('matches the fixed generated module golden string', () => {
    routes()
    expect(generateModule(snapshot.ir!, options.viteRoot)).toBe(snapshot.esm)
    // Golden captured with native Node from these fixtures through the real parse/IR/codegen stages.
    expect(snapshot.esm).toMatchInlineSnapshot(`
      "/* eslint-disable */
      /* Generated by routecraft. Do not edit. */
      import __rc_c0 from "/routes/loader.ts"
      import __rc_c1 from "/routes/layout.tsx"
      import __rc_c2 from "/routes/errorBoundary.tsx"
      import __rc_c3 from "/routes/route.ts"
      import __rc_c4 from "/routes/index/page.tsx"
      import __rc_c5 from "/routes/(auth)/layout.tsx"
      import __rc_c6 from "/routes/(auth)/login/action.ts"
      import __rc_c7 from "/routes/(auth)/login/page.tsx"
      import __rc_c8 from "/routes/(auth)/register/page.tsx"
      import __rc_c9 from "/routes/about/page.tsx"
      import __rc_c10 from "/routes/blog/[slug]/page.tsx"
      import __rc_c11 from "/routes/dashboard/layout.tsx"
      import __rc_c12 from "/routes/dashboard/index/page.tsx"
      import __rc_c13 from "/routes/dashboard/settings/loader.ts"
      import __rc_c14 from "/routes/dashboard/settings/page.tsx"
      import __rc_c15 from "/routes/dashboard/users/[id]/page.tsx"
      import __rc_c16 from "/routes/dashboard/users/[id]/route.ts"
      import __rc_c17 from "/routes/files/[...path]/page.tsx"
      const __rc_l0 = () => import("/routes/dashboard/users/[id]/loader.ts")
      export const routes = [
        {
          id: "__root",
          path: "/",
          loader: __rc_c0,
          Component: __rc_c1,
          ErrorBoundary: __rc_c2,
          handle: __rc_c3["handle"],
          children: [
            {
              id: "index",
              index: true,
              Component: __rc_c4,
            },
            {
              id: "(auth)",
              Component: __rc_c5,
              children: [
                {
                  id: "(auth)/login",
                  path: "login",
                  action: __rc_c6,
                  Component: __rc_c7,
                },
                {
                  id: "(auth)/register",
                  path: "register",
                  Component: __rc_c8,
                }
              ],
            },
            {
              id: "about",
              path: "about",
              Component: __rc_c9,
            },
            {
              id: "blog",
              path: "blog",
              children: [
                {
                  id: "blog/[slug]",
                  path: ":slug",
                  Component: __rc_c10,
                }
              ],
            },
            {
              id: "dashboard",
              path: "dashboard",
              Component: __rc_c11,
              children: [
                {
                  id: "dashboard/index",
                  index: true,
                  Component: __rc_c12,
                },
                {
                  id: "dashboard/settings",
                  path: "settings",
                  loader: __rc_c13,
                  Component: __rc_c14,
                },
                {
                  id: "dashboard/users",
                  path: "users",
                  children: [
                    {
                      id: "dashboard/users/[id]",
                      path: ":id",
                      Component: __rc_c15,
                      handle: __rc_c16["handle"],
                      lazy: {
                        loader: () => __rc_l0().then(m => m.default),
                      },
                    }
                  ],
                }
              ],
            },
            {
              id: "files",
              path: "files",
              children: [
                {
                  id: "files/[...path]",
                  path: "*",
                  Component: __rc_c17,
                }
              ],
            }
          ],
        }
      ]
      export default routes
      "
    `)
  })
})
