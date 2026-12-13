import type { Diagnostic, ParsedDir } from '../types.js'

/** Validate the parsed structure before pruning; excluded scan stubs are already absent. */
export function validateTree(root: ParsedDir, diagnostics: Diagnostic[]): void {
  function visit(node: ParsedDir): void {
    function error(code: string, rule: string, message: string): void {
      diagnostics.push({ code, severity: 'error', rule, message, absPath: node.absPath, relPath: node.relPath })
    }
    if (node.kind === 'group' && node.files.page) {
      error('E201', 'R03', 'A pathless group cannot contain a page file; use a layout file or an index child.')
    }
    if (node.files.page && node.files.layout) {
      error('E202', 'R04', 'A route directory cannot contain both page and layout files.')
    }
    if (node.kind === 'splat' && node.children.length) {
      error('E203', 'R05', 'A splat route cannot contain child route directories.')
    }
    if (node.kind === 'index' && node.children.length) {
      error('E204', 'R06', 'An index route cannot contain child route directories.')
    }
    for (const child of node.children) visit(child)
  }
  visit(root)
}
