import type { FileSlots, LazyableKey, SourceKey } from './types.js'

export const FILE_SLOTS: Readonly<Record<string, keyof FileSlots>> = Object.freeze({
  'page.tsx': 'page', 'Page.tsx': 'page',
  'layout.tsx': 'layout', 'Layout.tsx': 'layout',
  'errorBoundary.tsx': 'errorBoundary', 'ErrorBoundary.tsx': 'errorBoundary',
  'hydrateFallback.tsx': 'hydrateFallback', 'HydrateFallback.tsx': 'hydrateFallback',
  'loader.ts': 'loader', 'action.ts': 'action', 'middleware.ts': 'middleware', 'route.ts': 'route',
})
export const LAZY_KEYS: readonly LazyableKey[] = ['Component', 'loader', 'action', 'middleware', 'ErrorBoundary', 'HydrateFallback', 'shouldRevalidate', 'handle']
export const SOURCE_ORDER: readonly SourceKey[] = ['loader', 'action', 'middleware', 'Component', 'ErrorBoundary', 'HydrateFallback', 'shouldRevalidate', 'handle', 'unstable_validateParams']
export const FILE_PROPERTIES = {
  loader: 'loader', action: 'action', middleware: 'middleware',
  errorBoundary: 'ErrorBoundary', hydrateFallback: 'HydrateFallback',
} as const
export const FORBIDDEN_KEYS = new Set(['path', 'index', 'children', 'Component', 'element', 'errorElement', 'hydrateFallbackElement', 'lazy'])
export const CONFIG_KEYS = new Set(['id', 'caseSensitive', 'lazyOptions', 'unstable_validateParams', ...LAZY_KEYS.filter(key => key !== 'Component')])
export const ROUTES_ID = 'virtual:routecraft'
export const MANIFEST_ID = 'virtual:routecraft/manifest'
export const CLIENT_ID = 'virtual:routecraft/devtools-client'
export const VIRTUAL_IDS = [ROUTES_ID, 'virtual:routecraft/routes', MANIFEST_ID, CLIENT_ID] as const
