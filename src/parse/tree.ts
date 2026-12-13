import type { Diagnostic, FsDir, ParsedDir } from '../types.js'
import { parseDirName } from './dir-name.js'
import { parseFiles } from './files.js'

export function parseTree(scan: FsDir, diagnostics: Diagnostic[]): ParsedDir {
  function children(directory: FsDir, parentRelPath: string): ParsedDir[] {
    const result: ParsedDir[] = []
    const casefolded = new Map<string, string>()
    const dirs = [...directory.dirs].sort((left, right) => left.name.localeCompare(right.name))
    for (const child of dirs) {
      if (child.kind !== 'dir') continue
      const relPath = parentRelPath ? `${parentRelPath}/${child.name}` : child.name
      const name = parseDirName(child.name)
      if (!name) {
        diagnostics.push({ code: 'E101', severity: 'error', rule: 'R02', absPath: child.absPath, relPath,
          message: `Invalid route directory name ${JSON.stringify(child.name)}.`,
          hint: 'Use a static name, [param], [...param], (group), or index.' })
        continue
      }
      const folded = child.name.toLowerCase()
      const previous = casefolded.get(folded)
      if (previous !== undefined && previous !== child.name) {
        diagnostics.push({ code: 'E102', severity: 'error', absPath: child.absPath, relPath,
          message: `Sibling directories ${JSON.stringify(previous)} and ${JSON.stringify(child.name)} differ only in case.`,
          hint: 'Use distinct sibling directory names on every filesystem.' })
      } else casefolded.set(folded, child.name)
      result.push({ ...name, dirName: child.name, absPath: child.absPath, relPath,
        files: parseFiles(child, diagnostics, relPath), children: children(child, relPath) })
    }
    return result
  }

  // The configured folder itself need not obey route-directory naming rules.
  return { kind: 'root', dirName: scan.name, absPath: scan.absPath, relPath: '', path: '/', index: false,
    files: scan.kind === 'dir' ? parseFiles(scan, diagnostics) : {},
    children: scan.kind === 'dir' ? children(scan, '') : [] }
}
