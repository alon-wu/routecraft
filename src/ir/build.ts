import { FILE_PROPERTIES, LAZY_KEYS, SOURCE_ORDER } from '../constants.js'
import type { Diagnostic, InspectedConfig, NormalizedOptions, ParsedDir, RouteIR } from '../types.js'
import { sortRoutes } from './sort.js'
import { isReservedRouteId } from './id.js'

export function buildIR(root: ParsedDir, configs: Map<string, InspectedConfig>, options: NormalizedOptions,
  diagnostics: Diagnostic[]): RouteIR[] {
  const ids = new Map<string, ParsedDir>()
  const hasFiles = (node: ParsedDir): boolean => Object.values(node.files).some(file => file !== undefined)
  // Root shape is determined by the direct parsed children, not their descendants.
  const omitRoot = !hasFiles(root) && root.children.length > 0 && root.children.every(child => child.kind === 'group')

  function report(node: ParsedDir, code: string, message: string, rule?: string): void {
    diagnostics.push({ code, severity: code.startsWith('E') ? 'error' : 'warning', message,
      absPath: node.absPath, relPath: node.relPath, ...(rule ? { rule } : {}) })
  }

  function prune(node: ParsedDir): ParsedDir | null {
    const children: ParsedDir[] = []
    for (const child of sortRoutes(node.children)) {
      const kept = prune(child)
      if (kept) children.push(kept)
    }
    if (!hasFiles(node) && children.length === 0) {
      if (node.kind === 'root') report(node, 'W005', 'The routes directory is empty; the route table is empty.')
      else report(node, 'W006', 'An empty route directory was omitted.', 'R19')
      return null
    }
    return { ...node, children }
  }

  function convert(node: ParsedDir, parentId: string | null): RouteIR | null {
    const config = configs.get(node.absPath)
    let id: unknown
    try {
      id = config?.id !== undefined ? config.id : options.idGenerator({
        kind: node.kind, relPath: node.relPath, dirName: node.dirName, parentId,
        index: node.index, isRoot: node.kind === 'root',
        ...(node.path === undefined ? {} : { path: node.path }),
      })
    } catch (error) {
      report(node, 'E401', `The idGenerator threw: ${error instanceof Error ? error.message : String(error)}`, 'R12')
      return null
    }
    if (typeof id !== 'string' || id.trim().length === 0) {
      report(node, 'E401', 'A route id must be a non-empty string.', 'R12')
      return null
    }
    if (isReservedRouteId(id)) {
      report(node, 'E401', `Route id ${JSON.stringify(id)} is reserved by React Router; choose a different id.`, 'R12')
      return null
    }
    const previous = ids.get(id)
    if (previous) {
      report(node, 'E401', `Route id ${JSON.stringify(id)} is shared by ${JSON.stringify(previous.relPath)} and ${JSON.stringify(node.relPath)}.`, 'R12')
    } else ids.set(id, node)

    const sources: RouteIR['sources'] = {}
    if (node.files.layout) sources.Component = { file: node.files.layout, kind: 'layout' }
    else if (node.files.page) sources.Component = { file: node.files.page, kind: 'page' }
    for (const [slot, key] of Object.entries(FILE_PROPERTIES)) {
      const file = node.files[slot as keyof typeof FILE_PROPERTIES]
      if (file) sources[key] = { file, from: 'file' }
    }
    if (node.files.route) {
      sources.routeConfig = { file: node.files.route }
      for (const key of SOURCE_ORDER) {
        if (key !== 'Component' && config?.keys.includes(key) && !sources[key]) {
          sources[key] = { file: node.files.route, from: 'route-config' }
        }
      }
    }
    const lazy = {} as RouteIR['lazy']
    for (const key of LAZY_KEYS) {
      const requested = config?.lazyOptions[key] === true
      const booleanHandler = (key === 'loader' || key === 'action') && config?.booleanHandlers?.includes(key) === true
      lazy[key] = requested && sources[key] !== undefined && !booleanHandler
      if (requested && !sources[key]) {
        report(node, 'W011', `lazyOptions.${key} has no source and was ignored.`)
      }
    }
    if (node.index && !sources.Component) report(node, 'W008', 'An index route has no Component source.')
    if (node.files.page && node.children.length > 0) {
      report(node, 'W009', 'A page route has children; render an Outlet in the page or use a layout with an index page.')
    }
    const children: RouteIR[] = []
    for (const child of node.children) {
      const route = convert(child, id)
      if (route) children.push(route)
    }
    return {
      id, kind: node.kind, relPath: node.relPath, absPath: node.absPath,
      ...(node.kind === 'root' ? { path: '/' } : node.index || node.path === undefined ? {} : { path: node.path }),
      ...(node.index ? { index: true as const } : {}),
      ...(config?.caseSensitive === undefined ? {} : { caseSensitive: config.caseSensitive }),
      ...(sources.handle?.from === 'route-config' ? { handleFrom: 'route-config' as const } : {}),
      sources, lazy, children,
    }
  }

  const kept = prune(root)
  if (!kept) return []
  if (omitRoot) {
    const routes: RouteIR[] = []
    for (const child of kept.children) {
      const route = convert(child, null)
      if (route) routes.push(route)
    }
    return routes
  }
  const route = convert(kept, null)
  return route ? [route] : []
}
