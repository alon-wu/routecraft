import type { Diagnostic } from './types.js'

/** Shared plain-text output for build errors, server warnings and virtual modules. */
export function formatDiagnostics(diagnostics: Diagnostic[]): string {
  return diagnostics.map(item => {
    const heading = `[routecraft] ${item.severity} ${item.code}${item.rule ? ` (${item.rule})` : ''}: ${item.message}`
    const paths: string[] = []
    if (item.relPath !== undefined) paths.push(`  path: ${item.relPath || '.'}`)
    if (item.absPath !== undefined && item.absPath !== item.relPath) paths.push(`  absolute: ${item.absPath}`)
    if (item.hint) paths.push(`  hint: ${item.hint}`)
    return [heading, ...paths].join('\n')
  }).join('\n')
}
