import path from 'node:path'
import { createRequire } from 'node:module'
import { posixPath } from '../options.js'
import type { Diagnostic } from '../types.js'

// Keep the runtime dependency independent of optional ambient picomatch typings.
const picomatch = createRequire(import.meta.url)('picomatch') as (
  pattern: string, options: { dot: boolean },
) => (input: string) => boolean

export function createExcludeMatcher(
  patterns: readonly string[], diagnostics?: Diagnostic[], root?: string,
): (rel: string, isDirectory?: boolean) => boolean {
  const matchers: ((input: string) => boolean)[] = []
  for (const pattern of patterns) {
    const matches = picomatch(posixPath(pattern), { dot: false })
    if (matches('.') || matches('./')) {
      diagnostics?.push({
        code: 'W002', severity: 'warning',
        message: `Exclude pattern ${JSON.stringify(pattern)} matches the scanning root and has been ignored.`,
        absPath: posixPath(path.resolve(root ?? '.')), relPath: '.',
        hint: 'Exclude a child directory or file rather than the scanning root.',
      })
      continue
    }
    matchers.push(matches)
  }
  return (rel, isDirectory = false) => {
    const normalized = posixPath(rel).replace(/^\.\//, '').replace(/\/+$/, '')
    if (!normalized || normalized === '.') return false
    return matchers.some(matches => matches(normalized) || (isDirectory && matches(`${normalized}/`)))
  }
}
