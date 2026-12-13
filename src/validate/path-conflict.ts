import type { Diagnostic, RouteIR } from '../types.js'

/** Pathless layouts share their parent's URL namespace, but consume no path slot. */
export function detectPathConflicts(ir: RouteIR[], diagnostics: Diagnostic[]): void {
  const occupied = new Map<string, RouteIR>()
  const foldedStatics = new Map<string, RouteIR>()

  function report(node: RouteIR, previous: RouteIR, code: string, rule: string | undefined, description: string): void {
    diagnostics.push({ code, severity: code.startsWith('E') ? 'error' : 'warning',
      ...(rule ? { rule } : {}), absPath: node.absPath, relPath: node.relPath,
      message: `${description}: ${JSON.stringify(previous.relPath)} and ${JSON.stringify(node.relPath)}.`,
      hint: code === 'W010' ? 'Use distinct static URL segments regardless of case.' : 'Keep one competing route in this URL namespace.' })
  }

  function register(key: string, node: RouteIR, code: string, rule: string): void {
    const previous = occupied.get(key)
    if (previous) report(node, previous, code, rule, 'Routes compete for the same URL position')
    else occupied.set(key, node)
  }

  function visit(node: RouteIR, parentPattern: string): void {
    if (node.index) {
      register(`${parentPattern}/∅index`, node, 'E403', 'R14')
      return
    }
    if (node.path === undefined || node.path === '') {
      for (const child of node.children) visit(child, parentPattern)
      return
    }
    // '/' is the root anchor rather than an additional URL segment.
    const segment = node.path.startsWith(':') ? ':param' : node.path
    const pattern = segment === '/' ? '' : `${parentPattern}/${segment}`
    register(pattern, node, segment === '*' ? 'E404' : 'E402', segment === '*' ? 'R15' : 'R13')
    if (segment !== '/' && segment !== '*' && !segment.startsWith(':')) {
      const folded = `${parentPattern}/${segment.toLowerCase()}`
      const previous = foldedStatics.get(folded)
      if (previous && previous.path !== node.path) {
        report(node, previous, 'W010', undefined, 'Static URL segments differ only in case')
      } else if (!previous) foldedStatics.set(folded, node)
    }
    for (const child of node.children) visit(child, pattern)
  }

  for (const route of ir) visit(route, '')
}
