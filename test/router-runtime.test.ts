// @vitest-environment node
import { isValidElement } from 'react'
import { createMemoryRouter, type RouteObject } from 'react-router'
import { describe, expect, it } from 'vitest'
import { PAGE, loadGenerated, withFixture, type Fixture } from './helpers.js'

type RuntimeRouter = ReturnType<typeof createMemoryRouter>
type MemoryRouterOptions = NonNullable<Parameters<typeof createMemoryRouter>[1]>

function routerOptions(initialEntry: string) {
  // React Router 8.5.4's real memory runtime is exercised below without a DOM or port.
  // Middleware ordering is asserted rather than skipped or hidden by an option cast.
  return { initialEntries: [initialEntry] } satisfies MemoryRouterOptions
}

async function generatedRoutes(fixture: Fixture): Promise<RouteObject[]> {
  const snapshot = fixture.snapshot()
  expect(snapshot.ok, JSON.stringify(snapshot.diagnostics)).toBe(true)
  const module = await loadGenerated(snapshot.esm, fixture.root)
  const routes: RouteObject[] = module.routes
  expect(Array.isArray(routes)).toBe(true)
  return routes
}

function routeById(routes: RouteObject[], id: string): RouteObject {
  for (const route of routes) {
    if (route.id === id) return route
    if (route.children) {
      const found = findRoute(route.children, id)
      if (found) return found
    }
  }
  throw new Error(`Missing generated route: ${id}`)
}

function findRoute(routes: RouteObject[], id: string): RouteObject | undefined {
  for (const route of routes) {
    if (route.id === id) return route
    const child = route.children && findRoute(route.children, id)
    if (child) return child
  }
}

function waitForIdle(router: RuntimeRouter, href: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let unsubscribe: () => void = () => {}
    const finish = (error?: Error) => {
      clearTimeout(timeout)
      unsubscribe()
      if (error) reject(error)
      else resolve()
    }
    const check = () => {
      const state = router.state
      if (state.initialized && state.navigation.state === 'idle' &&
          state.location.pathname + state.location.search === href) finish()
    }
    const timeout = setTimeout(() => finish(new Error(
      `Router did not settle at ${href}: initialized=${router.state.initialized}, ` +
      `navigation=${router.state.navigation.state}, location=${router.state.location.pathname}`,
    )), 3_000)
    unsubscribe = router.subscribe(check)
    check() // Initialization may already have completed before subscription.
  })
}

async function navigateTo(router: RuntimeRouter, href: string): Promise<void> {
  const idle = waitForIdle(router, href)
  await Promise.all([router.navigate(href), idle])
  expect(router.state.errors).toBeNull()
}

function matchedRoute(router: RuntimeRouter, id: string) {
  const match = router.state.matches.find(item => item.route.id === id)
  expect(match, `Expected active route ${id}`).toBeDefined()
  return match?.route
}

function expectResolvedComponent(route: RouteObject | undefined): void {
  expect(route).toBeDefined()
  // React Router may normalize a resolved Component into element without a DOM render.
  if (route?.Component) {
    expect(route.Component).toHaveProperty('name', 'Page')
    return
  }
  const element = route?.element
  expect(isValidElement(element)).toBe(true)
  if (!isValidElement(element)) throw new Error('Lazy Page was not resolved into a React element')
  expect(typeof element.type).toBe('function')
  expect(element.type).toHaveProperty('name', 'Page')
}

const RESERVED_IDS = [
  'constructor', '__proto__', 'toString', 'toLocaleString', 'valueOf',
  'hasOwnProperty', 'isPrototypeOf', 'propertyIsEnumerable',
  '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__',
]

describe('generated routes in the real React Router memory runtime', () => {
  it.each(RESERVED_IDS)('escapes the default ID for a legal %s directory and navigates successfully', async id => {
    await withFixture({
      [`${id}/page.tsx`]: PAGE,
      [`${id}/loader.ts`]: `export default () => ({ name: ${JSON.stringify(id)} })`,
      '__root/page.tsx': PAGE,
    }, async f => {
      const routes = await generatedRoutes(f)
      expect(routeById(routes, `./${id}`)).toHaveProperty('path', id)
      expect(routeById(routes, './__root')).toHaveProperty('path', '__root')
      const router = createMemoryRouter(routes, routerOptions(`/${id}`))
      try {
        await waitForIdle(router, `/${id}`)
        expect(router.state.errors).toBeNull()
        expect(router.state.loaderData[`./${id}`]).toEqual({ name: id })
        await navigateTo(router, '/__root')
        await navigateTo(router, `/${id}`)
        expect(router.state.loaderData[`./${id}`]).toEqual({ name: id })
      } finally {
        router.dispose()
      }
    })
  })

  it.each(RESERVED_IDS)('rejects the explicit reserved ID %s before runtime', async id => {
    await withFixture({
      'item/page.tsx': PAGE,
      'item/route.ts': `export default { id: ${JSON.stringify(id)} }`,
    }, async f => {
      const snapshot = f.snapshot()
      expect(snapshot.ok).toBe(false)
      expect(snapshot.diagnostics).toContainEqual(expect.objectContaining({
        code: 'E401', relPath: 'item', message: expect.stringContaining('reserved by React Router'),
      }))
    })
  })

  it.each(RESERVED_IDS)('rejects the custom generated reserved ID %s before runtime', async id => {
    await withFixture({ 'item/page.tsx': PAGE }, async f => {
      const snapshot = f.snapshot({ idGenerator: context => context.isRoot ? '__root' : id })
      expect(snapshot.ok).toBe(false)
      expect(snapshot.diagnostics).toContainEqual(expect.objectContaining({
        code: 'E401', relPath: 'item', message: expect.stringContaining('reserved by React Router'),
      }))
    })
  })

  it('resolves lazy loader without a top-level placeholder and Component only for requested routes', async () => {
    await withFixture({
      'layout.tsx': PAGE,
      'idle/page.tsx': PAGE,
      'items/[id]/page.tsx': PAGE,
      'items/[id]/route.ts': `export default {
        id: 'runtime-item', unstable_validateParams: { id: /^[a-z]+$/ },
        lazyOptions: { loader: true, Component: true }
      }`,
      'items/[id]/loader.ts': `let calls = 0;
        export default ({ request, params }) => ({
          id: params.id, method: request.method,
          pathname: new URL(request.url).pathname, calls: ++calls
        })`,
      'unvisited/page.tsx': PAGE,
      'unvisited/route.ts': `export default {
        id: 'unvisited', lazyOptions: { loader: true, Component: true }
      }`,
      'unvisited/loader.ts': `throw new Error('Unmatched lazy loader was imported');
        export default () => 'unreachable'`,
    }, async f => {
      const routes = await generatedRoutes(f)
      const item = routeById(routes, 'runtime-item')
      expect(item).not.toHaveProperty('loader')
      expect(item).not.toHaveProperty('action')
      expect(item).not.toHaveProperty('Component')
      expect(item.lazy).toHaveProperty('loader', expect.any(Function))
      expect(item.lazy).toHaveProperty('Component', expect.any(Function))
      expect(item).toMatchObject({ unstable_validateParams: { id: /^[a-z]+$/ } })
      expect(item.lazy).not.toHaveProperty('unstable_validateParams')
      const router = createMemoryRouter(routes, routerOptions('/idle'))
      try {
        await waitForIdle(router, '/idle')
        expect(router.state.errors).toBeNull()
        expect(router.state.loaderData).not.toHaveProperty('runtime-item')
        await navigateTo(router, '/items/alpha')
        expect(router.state.loaderData['runtime-item']).toEqual({
          id: 'alpha', method: 'GET', pathname: '/items/alpha', calls: 1,
        })
        expectResolvedComponent(matchedRoute(router, 'runtime-item'))
        expect(matchedRoute(router, 'runtime-item')).toHaveProperty('loader', expect.any(Function))
        await navigateTo(router, '/items/beta')
        expect(router.state.loaderData['runtime-item']).toEqual({
          id: 'beta', method: 'GET', pathname: '/items/beta', calls: 2,
        })
        await navigateTo(router, '/idle')
        await navigateTo(router, '/items/gamma')
        expect(router.state.loaderData['runtime-item']).toEqual({
          id: 'gamma', method: 'GET', pathname: '/items/gamma', calls: 3,
        })
      } finally {
        router.dispose()
      }
    })
  })

  it('executes lazy action without top-level loader/action placeholders through POST navigation and revalidates the loader', async () => {
    await withFixture({
      'layout.tsx': PAGE,
      'idle/page.tsx': PAGE,
      'submit/page.tsx': PAGE,
      'submit/route.ts': `export default { id: 'runtime-submit',
        lazyOptions: { loader: true, action: true, Component: true } }`,
      'submit/loader.ts': `let loads = 0;
        export default ({ request }) => ({ method: request.method, loads: ++loads })`,
      'submit/action.ts': `let calls = 0;
        export default async ({ request }) => ({
          method: request.method, search: new URL(request.url).search,
          message: (await request.formData()).get('message'), calls: ++calls
        })`,
    }, async f => {
      const routes = await generatedRoutes(f)
      const submit = routeById(routes, 'runtime-submit')
      expect(submit).not.toHaveProperty('loader')
      expect(submit).not.toHaveProperty('action')
      expect(submit.lazy).toHaveProperty('loader', expect.any(Function))
      expect(submit.lazy).toHaveProperty('action', expect.any(Function))
      const router = createMemoryRouter(routes, routerOptions('/idle'))
      try {
        await waitForIdle(router, '/idle')
        expect(router.state.errors).toBeNull()
        expect(router.state.actionData).toBeNull()
        expect(router.state.loaderData).not.toHaveProperty('runtime-submit')
        for (const attempt of [1, 2]) {
          const href = `/submit?sent=${attempt}`
          const formData = new FormData()
          formData.set('message', `posted-${attempt}`)
          const idle = waitForIdle(router, href)
          await Promise.all([router.navigate(href, { formMethod: 'post', formData }), idle])
          expect(router.state.errors).toBeNull()
          expect(router.state.actionData).toEqual({ 'runtime-submit': {
            method: 'POST', search: `?sent=${attempt}`, message: `posted-${attempt}`, calls: attempt,
          } })
          expect(router.state.loaderData['runtime-submit']).toEqual({ method: 'GET', loads: attempt })
          expect(matchedRoute(router, 'runtime-submit')).toHaveProperty('action', expect.any(Function))
          expectResolvedComponent(matchedRoute(router, 'runtime-submit'))
        }
      } finally {
        router.dispose()
      }
    })
  })

  it('runs lazy middleware in order, awaits next, and preserves duplicate entries on every navigation', async () => {
    await withFixture({
      'page.tsx': PAGE,
      'route.ts': `const events = [];
        const wrap = name => async ({ request }, next) => {
          const run = new URL(request.url).searchParams.get('run');
          events.push(name + ':before:' + run);
          const result = await next();
          events.push(name + ':after:' + run);
          return result;
        };
        const third = wrap('third');
        const first = wrap('first');
        export default {
          id: 'runtime-middleware', handle: { events },
          middleware: [third, first, third],
          loader: async ({ request }) => {
            await Promise.resolve();
            const run = new URL(request.url).searchParams.get('run');
            events.push('loader:' + run);
            return { run, events: [...events] };
          },
          lazyOptions: { middleware: true, loader: true, Component: true }
        }`,
    }, async f => {
      const routes = await generatedRoutes(f)
      const route = routeById(routes, 'runtime-middleware')
      expect(route).not.toHaveProperty('loader')
      expect(route).not.toHaveProperty('action')
      expect(route).not.toHaveProperty('middleware')
      expect(route.lazy).toHaveProperty('middleware', expect.any(Function))
      expect(route.handle).toEqual({ events: [] })
      const router = createMemoryRouter(routes, routerOptions('/?run=0'))
      try {
        const expected: string[] = []
        for (const run of [0, 1, 2]) {
          const href = `/?run=${run}`
          if (run === 0) await waitForIdle(router, href)
          else await navigateTo(router, href)
          expect(router.state.errors).toBeNull()
          const before = [`third:before:${run}`, `first:before:${run}`, `third:before:${run}`, `loader:${run}`]
          expect(router.state.loaderData['runtime-middleware']).toEqual({
            run: String(run), events: [...expected, ...before],
          })
          expected.push(...before, `third:after:${run}`, `first:after:${run}`, `third:after:${run}`)
          const resolved = matchedRoute(router, 'runtime-middleware')
          expect(resolved?.handle).toEqual({ events: expected })
          expect(resolved?.middleware).toHaveLength(3)
          expect(resolved?.middleware?.[0]).toBe(resolved?.middleware?.[2])
          expectResolvedComponent(resolved)
        }
      } finally {
        router.dispose()
      }
    })
  })

  it('keeps validation eager and index path/children absent while resolving lazy Components', async () => {
    await withFixture({
      'layout.tsx': PAGE,
      'route.ts': `export default { id: 'runtime-shell',
        unstable_validateParams: { id: /^[a-z]+$/ }, lazyOptions: { Component: true } }`,
      'index/page.tsx': PAGE,
      'index/route.ts': `export default { id: 'runtime-index', lazyOptions: { Component: true } }`,
      'other/page.tsx': PAGE,
    }, async f => {
      const routes = await generatedRoutes(f)
      const shell = routeById(routes, 'runtime-shell')
      const index = routeById(routes, 'runtime-index')
      expect(shell).toMatchObject({ unstable_validateParams: { id: /^[a-z]+$/ } })
      expect(shell.lazy).not.toHaveProperty('unstable_validateParams')
      expect(shell).not.toHaveProperty('Component')
      expect(index).toMatchObject({ index: true })
      expect(index).not.toHaveProperty('path')
      expect(index).not.toHaveProperty('children')
      expect(index).not.toHaveProperty('Component')
      const router = createMemoryRouter(routes, routerOptions('/'))
      try {
        await waitForIdle(router, '/')
        expect(router.state.errors).toBeNull()
        expect(matchedRoute(router, 'runtime-shell')).toMatchObject({
          unstable_validateParams: { id: /^[a-z]+$/ },
        })
        expectResolvedComponent(matchedRoute(router, 'runtime-shell'))
        const assertResolvedIndex = () => {
          const resolved = matchedRoute(router, 'runtime-index')
          expect(resolved).toMatchObject({ index: true })
          expectResolvedComponent(resolved)
          expect(resolved).not.toHaveProperty('path')
          expect(resolved).not.toHaveProperty('children')
        }
        assertResolvedIndex()
        await navigateTo(router, '/other')
        await navigateTo(router, '/')
        assertResolvedIndex()
      } finally {
        router.dispose()
      }
    })
  })
})
