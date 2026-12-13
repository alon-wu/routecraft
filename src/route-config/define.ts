import type { ForbiddenRouteKey, RouteConfig } from './types.js'

export type { RouteConfig, LazyOptions } from './types.js'

type WithoutForbiddenKeys<T> = Extract<keyof T, ForbiddenRouteKey> extends never ? unknown : never

/** A runtime identity: reject router-owned keys even when their value is undefined. */
export function defineRoute<T extends RouteConfig>(config: T & WithoutForbiddenKeys<T>): T {
  return config
}
