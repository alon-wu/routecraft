import type { DirKind } from '../types.js'

export interface SortableRoute {
  kind: DirKind
  relPath: string
  path?: string
  index?: boolean
  dirName?: string
}

function name(route: SortableRoute): string {
  return route.dirName ?? route.relPath.slice(route.relPath.lastIndexOf('/') + 1)
}

function priority(route: SortableRoute): number {
  if (route.index || route.kind === 'index') return 0
  if (route.path === undefined || route.path === '') return 1
  if (route.path === '*') return 4
  if (route.path.startsWith(':')) return 3
  return 2
}

/** Stable directory ordering, independent of filesystem insertion order. */
export function compareRoutes(left: SortableRoute, right: SortableRoute): number {
  const rank = priority(left) - priority(right)
  if (rank) return rank
  if (priority(left) === 2) {
    const pathOrder = (left.path ?? '').localeCompare(right.path ?? '')
    if (pathOrder) return pathOrder
  }
  return name(left).localeCompare(name(right)) || left.relPath.localeCompare(right.relPath)
}

/** Sort one sibling set without mutating its input. */
export function sortRoutes<T extends SortableRoute>(routes: readonly T[]): T[] {
  return [...routes].sort(compareRoutes)
}
