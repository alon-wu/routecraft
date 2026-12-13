import path from 'node:path'
import { defaultIdGenerator } from './ir/id.js'
import type { NormalizedOptions, RoutecraftOptions } from './types.js'

/** Use the same separators in snapshots, IDs and glob input on every platform. */
export function posixPath(value: string): string {
  return value.replace(/\\/g, '/')
}

function isWindowsAbsolute(value: string): boolean {
  return /^[a-z]:\//i.test(value) || value.startsWith('//')
}

/** Containment is a path-segment relationship, not a string-prefix relationship. */
export function isWithin(parent: string, child: string): boolean {
  const base = posixPath(parent)
  const target = posixPath(child)
  const windows = isWindowsAbsolute(base)
  if (windows !== isWindowsAbsolute(target)) return false
  const relative = posixPath(windows
    ? path.win32.relative(base, target)
    : path.posix.relative(path.posix.resolve(base), path.posix.resolve(target)))
  return relative === '' || (relative !== '..' && !relative.startsWith('../') &&
    !(windows ? path.win32.isAbsolute(relative) : path.posix.isAbsolute(relative)))
}

export function normalizeOptions(user: RoutecraftOptions = {}, root: string): NormalizedOptions {
  const viteRoot = posixPath(path.resolve(root))
  const routesFolderInput = user.routesFolder ?? 'src/routes'
  const input = posixPath(routesFolderInput)
  // A single leading slash denotes the project root; drives and UNC remain absolute.
  const routesFolder = isWindowsAbsolute(input)
    ? input
    : posixPath(path.resolve(viteRoot, input.replace(/^\/+/, '')))
  return {
    viteRoot,
    routesFolder,
    routesFolderInput,
    exclude: Object.freeze([...(user.exclude ?? [])]),
    idGenerator: user.idGenerator ?? defaultIdGenerator,
    devtools: user.devtools ?? true,
    outsideRoot: !isWithin(viteRoot, routesFolder),
  }
}
