import path from 'node:path'
import { pathToFileURL } from 'node:url'

/** Vite-root URLs inside the project, file URLs for sibling/external route trees. */
export function toImportId(abs: string, viteRoot: string): string {
  const absolute = path.resolve(abs)
  const relative = path.relative(path.resolve(viteRoot), absolute)
  const inside = relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
  return inside ? `/${relative.split(path.sep).join('/')}` : pathToFileURL(absolute).href
}
