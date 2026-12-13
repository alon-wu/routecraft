import type { IdGeneratorContext } from '../types.js'

export function isReservedRouteId(id: string): boolean {
  // React Router stores its route manifest in an object with Object.prototype.
  return Object.hasOwn(Object.prototype, id)
}

export function defaultIdGenerator(context: IdGeneratorContext): string {
  if (context.isRoot) return '__root'
  return context.relPath === '__root' || isReservedRouteId(context.relPath)
    ? `./${context.relPath}` : context.relPath
}
