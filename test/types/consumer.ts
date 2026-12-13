// Resolve the built package through exports, never src paths or replacement declarations.
import routecraft, { type RoutecraftOptions, type IdGenerator, type IdGeneratorContext,
  type DirKind, type LazyableKey, type LazyOptions as PublicLazyOptions,
  type Diagnostic, type RoutecraftManifest } from 'vite-plugin-routecraft'
import { defineRoute, type RouteConfig, type LazyOptions } from 'vite-plugin-routecraft/route'
import 'vite-plugin-routecraft/virtual'
import defaultRoutes, { routes } from 'virtual:routecraft'
import aliasDefault, { routes as aliasRoutes } from 'virtual:routecraft/routes'
import defaultManifest, { manifest } from 'virtual:routecraft/manifest'
import type { RouteObject } from 'react-router'
import type { PluginOption } from 'vite'

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends
  (<T>() => T extends B ? 1 : 2) ? true : false
type Expect<T extends true> = T
type NotAny<T> = 0 extends (1 & T) ? false : true

type PublicTypesAreNotAny = [Expect<NotAny<RouteConfig>>, Expect<NotAny<RouteObject>>,
  Expect<NotAny<typeof routes>>, Expect<NotAny<RoutecraftManifest>>]
type VirtualTypes = [Expect<Equal<typeof routes, RouteObject[]>>,
  Expect<Equal<typeof defaultRoutes, RouteObject[]>>,
  Expect<Equal<typeof aliasRoutes, RouteObject[]>>,
  Expect<Equal<typeof aliasDefault, RouteObject[]>>,
  Expect<Equal<typeof manifest, RoutecraftManifest>>,
  Expect<Equal<typeof defaultManifest, RoutecraftManifest>>]

const idGenerator: IdGenerator = (context: IdGeneratorContext) => {
  const kind: DirKind = context.kind
  const parent: string | null = context.parentId
  const segment: string | undefined = context.path
  const isIndex: boolean = context.index
  return context.isRoot ? '__root' : `${parent ?? kind}/${context.relPath}/${segment ?? isIndex}`
}
const options: RoutecraftOptions = {
  routesFolder: '/src/routes', exclude: ['**/_*'], idGenerator, devtools: false,
}
const plugin: PluginOption = routecraft(options)
const pluginWithDefaults: PluginOption = routecraft()
const lazyOptions: LazyOptions = { Component: true, loader: true, action: false,
  middleware: true, ErrorBoundary: true, HydrateFallback: false, shouldRevalidate: true, handle: false }
const sameLazyOptions: PublicLazyOptions = lazyOptions
const lazyKey: LazyableKey = 'middleware'
const diagnostic: Diagnostic = { code: 'E401', severity: 'error', message: 'duplicate id' }

const literal = defineRoute({
  id: 'article-detail' as const,
  caseSensitive: true,
  lazyOptions: { loader: true, middleware: false },
  handle: { section: 'articles' as const },
  unstable_validateParams: { articleId: /^\d+$/ },
})
type LiteralInference = [Expect<Equal<typeof literal.id, 'article-detail'>>,
  Expect<Equal<typeof literal.caseSensitive, true>>,
  Expect<Equal<typeof literal.lazyOptions.loader, true>>,
  Expect<Equal<typeof literal.lazyOptions.middleware, false>>,
  Expect<Equal<typeof literal.handle.section, 'articles'>>,
  Expect<Equal<typeof literal.unstable_validateParams.articleId, RegExp>>]
const configured: RouteConfig = defineRoute({
  id: 'configured', loader: () => ({ ok: true }), action: () => null,
  middleware: [async (_args, next) => { await next() }],
  shouldRevalidate: () => true, ErrorBoundary: () => null, HydrateFallback: () => null,
  unstable_validateParams: { id: /^[a-z]+$/ }, lazyOptions,
})

// Forbidden structure is rejected even when supplied through a non-fresh object.
const componentConfig = { Component: () => null, loader: () => null }
// @ts-expect-error Component is router-owned, including on a non-fresh object.
defineRoute(componentConfig)
const pathConfig = { path: '/injected', id: 'bad' }
// @ts-expect-error path is determined by directory structure.
defineRoute(pathConfig)
const elementConfig = { element: null, id: 'bad' }
// @ts-expect-error element is not a route-config field.
defineRoute(elementConfig)
// @ts-expect-error forbidden keys remain forbidden when their value is undefined.
defineRoute({ id: 'bad', Component: undefined })
// @ts-expect-error child routes are generated, not configured here.
defineRoute({ children: [] })
// @ts-expect-error index is generated from the directory name.
defineRoute({ index: true })
// @ts-expect-error lazy is generated from per-property lazyOptions.
defineRoute({ lazy: {} })
// @ts-expect-error invalid React Router loader type.
defineRoute({ loader: 123 })
// @ts-expect-error middleware must retain React Router's middleware array type.
defineRoute({ middleware: 'invalid' })
// @ts-expect-error param validators must be RegExp objects.
defineRoute({ unstable_validateParams: { id: 'not-a-regexp' } })
// @ts-expect-error lazy flags are booleans, not strings.
defineRoute({ lazyOptions: { Component: 'yes' } })
// @ts-expect-error invalid React Router component type.
defineRoute({ ErrorBoundary: 123 })
// @ts-expect-error public RouteConfig does not accept a path property.
const invalidConfig: RouteConfig = { path: '/bad' }
// @ts-expect-error public options retain devtools' boolean type.
routecraft({ devtools: 'yes' })

// Exact generated lazy-object shape: lazy loader/action have no top-level booleans.
// RR types allow boolean, but 8.5.4's runtime treats any non-undefined static value
// as authoritative and ignores the same lazy key; type acceptance is not runtime safety.
const generatedShape = {
  id: 'generated', path: ':id',
  unstable_validateParams: { id: /^\d+$/ },
  lazy: {
    loader: async () => () => ({ loaded: true }),
    action: async () => () => null,
    middleware: async () => [async (_args, next) => { await next() }],
    Component: async () => () => null,
    ErrorBoundary: async () => () => null,
    HydrateFallback: async () => () => null,
    shouldRevalidate: async () => () => true,
    handle: async () => ({ from: 'route-config' }),
  },
} satisfies RouteObject
const generatedRoute: RouteObject = generatedShape
// User-authored booleans remain RR-supported values, not lazy functions.
const explicitBooleans = defineRoute({ loader: true, action: false })
const explicitBooleanRoute: RouteObject = { loader: explicitBooleans.loader, action: explicitBooleans.action }
type GeneratedLoaderAbsent = Expect<Equal<'loader' extends keyof typeof generatedShape ? true : false, false>>
type GeneratedActionAbsent = Expect<Equal<'action' extends keyof typeof generatedShape ? true : false, false>>
const routeArray: RouteObject[] = [...routes, ...aliasRoutes, generatedRoute, explicitBooleanRoute]
const rrValidators: NonNullable<RouteObject['unstable_validateParams']> = { id: /^\d+$/ }
type ParamsAreExact = Expect<Equal<NonNullable<RouteObject['unstable_validateParams']>, Record<string, RegExp>>>
// @ts-expect-error RR param validators are RegExp, not arbitrary strings.
const invalidRRValidators: NonNullable<RouteObject['unstable_validateParams']> = { id: 'bad' }
// @ts-expect-error RR lazy loader must resolve a callable loader, not a number.
const invalidRRLazyLoader: RouteObject = { lazy: { loader: async () => 123 } }
// @ts-expect-error RR lazy middleware must resolve middleware functions, not strings.
const invalidRRLazyMiddleware: RouteObject = { lazy: { middleware: async () => ['invalid'] } }
// @ts-expect-error an index RouteObject may not have children.
const invalidRRIndex: RouteObject = { index: true, children: [] }

void [plugin, pluginWithDefaults, sameLazyOptions, lazyKey, diagnostic, configured,
  invalidConfig, routeArray, rrValidators, invalidRRValidators, invalidRRLazyLoader,
  invalidRRLazyMiddleware, invalidRRIndex]
