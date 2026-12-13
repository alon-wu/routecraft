import type { DirKind } from '../types.js'

export interface ParsedDirName {
  kind: Exclude<DirKind, 'root'>
  path?: string
  index: boolean
  paramName?: string
  groupName?: string
}

/** Match the entire directory name; the scanning root is handled separately. */
export function parseDirName(name: string): ParsedDirName | null {
  if (name.trim() !== name) return null
  if (name === 'index') return { kind: 'index', index: true }
  const splat = /^\[\.\.\.([A-Za-z_][A-Za-z0-9_-]*)\]$/.exec(name)
  if (splat) return { kind: 'splat', path: '*', index: false, paramName: splat[1] }
  const dynamic = /^\[([A-Za-z_][A-Za-z0-9_-]*)\]$/.exec(name)
  if (dynamic) return { kind: 'dynamic', path: `:${dynamic[1]}`, index: false, paramName: dynamic[1] }
  const group = /^\(([A-Za-z][A-Za-z0-9_-]*)\)$/.exec(name)
  if (group) return { kind: 'group', index: false, groupName: group[1] }
  if (/^[A-Za-z_][A-Za-z0-9_-]*$/.test(name)) return { kind: 'static', path: name, index: false }
  return null
}
