import type { RouteObject } from 'react-router'
import type { LazyOptions } from '../types.js'

export type { LazyOptions } from '../types.js'

type ConfigRouteKey = 'id' | 'caseSensitive' | 'handle' | 'shouldRevalidate' |
  'loader' | 'action' | 'middleware' | 'ErrorBoundary' | 'HydrateFallback'

export type ForbiddenRouteKey = 'path' | 'index' | 'children' | 'Component' | 'element' |
  'errorElement' | 'hydrateFallbackElement' | 'lazy'

/** Configurable fields retain the installed React Router version's exact types. */
export type RouteConfig = Pick<RouteObject, ConfigRouteKey> & {
  unstable_validateParams?: Record<string, RegExp>
  lazyOptions?: LazyOptions
}
