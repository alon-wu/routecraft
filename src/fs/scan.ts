import * as fs from 'node:fs'
import path from 'node:path'
import { FILE_SLOTS } from '../constants.js'
import { isWithin, posixPath } from '../options.js'
import type { Diagnostic, FsDir, FsDirKind, NormalizedOptions } from '../types.js'
import { createExcludeMatcher } from './glob.js'

export function scanDirectory(options: NormalizedOptions, diagnostics: Diagnostic[]): FsDir {
  const root = options.routesFolder
  const exclude = createExcludeMatcher(options.exclude, diagnostics, root)
  let rootReal: string
  let fileCount = 0

  function stub(kind: FsDirKind, absPath: string, realPath?: string): FsDir {
    return {
      kind, absPath, name: path.posix.basename(absPath), files: [], dirs: [],
      ...(realPath === undefined ? {} : { realPath }),
    }
  }

  function report(code: string, absPath: string, message: string, hint: string): void {
    diagnostics.push({
      code, severity: code.startsWith('E') ? 'error' : 'warning', message,
      absPath, relPath: path.posix.relative(root, absPath) || '.', hint,
    })
  }

  function dangling(absPath: string): void {
    report('E105', absPath, 'The symbolic link or filesystem entry cannot be resolved.',
      'Repair the link or remove the entry from the routes directory.')
  }

  function cycle(absPath: string): void {
    report('W003', absPath, 'A symbolic-link directory cycle was skipped.',
      'Remove the circular directory link or exclude it from scanning.')
  }

  function outside(absPath: string): void {
    report('E104', absPath, 'The real path is outside the routes directory.',
      'Keep symbolic-link targets within the scanning root or exclude the entry.')
  }

  function countFile(absPath: string): void {
    fileCount += 1
    if (fileCount === 10_001) {
      report('W004', absPath, 'More than 10,000 files were encountered; scanning will continue.',
        'Exclude directories that do not contain route files to reduce scanning work.')
    }
  }

  try {
    if (!fs.statSync(root).isDirectory()) throw new Error('Not a directory')
    rootReal = posixPath(fs.realpathSync(root))
  } catch {
    report('W001', root, 'The routes directory does not exist or is not a directory.',
      'Create the routes directory or update routesFolder.')
    return stub('dir', root)
  }

  function scan(absPath: string, ancestors: ReadonlySet<string>, knownReal?: string): FsDir {
    let realPath: string
    try {
      realPath = knownReal ?? posixPath(fs.realpathSync(absPath))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ELOOP') {
        cycle(absPath)
        return stub('cycle', absPath)
      }
      dangling(absPath)
      return stub('dangling', absPath)
    }
    if (!isWithin(rootReal, realPath)) {
      outside(absPath)
      return stub('outside', absPath, realPath)
    }
    if (ancestors.has(realPath)) {
      cycle(absPath)
      return stub('cycle', absPath, realPath)
    }
    const nextAncestors = new Set(ancestors)
    nextAncestors.add(realPath)
    const result = stub('dir', absPath, realPath)
    result.ignoredNames = []
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(absPath, { withFileTypes: true })
    } catch {
      dangling(absPath)
      return stub('dangling', absPath, realPath)
    }
    entries.sort((left, right) => left.name.localeCompare(right.name))
    for (const entry of entries) {
      const name = entry.name
      if (name.startsWith('.')) continue
      const childAbs = `${absPath.replace(/\/$/, '')}/${name}`
      const rel = path.posix.relative(root, childAbs)
      const whitelisted = Object.hasOwn(FILE_SLOTS, name)
      let isDirectory = entry.isDirectory()
      let linkError: NodeJS.ErrnoException | undefined
      if (entry.isSymbolicLink()) {
        // stat classifies links without resolving a file's real path before R01.
        try {
          isDirectory = fs.statSync(childAbs).isDirectory()
        } catch (error) {
          linkError = error as NodeJS.ErrnoException
          // POSIX does not retain a dangling link's file/directory type. A bare
          // route-like name is kept as a directory stub; ignored file names stay ignored.
          isDirectory = !whitelisted && path.posix.extname(name) === ''
        }
      }
      if (isDirectory) {
        if (exclude(rel, true)) {
          result.dirs.push(stub('excluded', childAbs))
        } else if (linkError) {
          if (linkError.code === 'ELOOP') {
            cycle(childAbs)
            result.dirs.push(stub('cycle', childAbs))
          } else {
            dangling(childAbs)
            result.dirs.push(stub('dangling', childAbs))
          }
        } else {
          result.dirs.push(scan(childAbs, nextAncestors))
        }
        continue
      }
      if (!entry.isFile() && !entry.isSymbolicLink()) continue
      countFile(childAbs)
      if (exclude(rel)) continue
      if (!whitelisted) {
        result.ignoredNames.push(name)
        continue
      }
      let fileReal: string
      try {
        fileReal = posixPath(fs.realpathSync(childAbs))
      } catch {
        dangling(childAbs)
        continue
      }
      if (!isWithin(rootReal, fileReal)) {
        outside(childAbs)
        continue
      }
      result.files.push({ name, realPath: fileReal })
    }
    return result
  }

  return scan(root, new Set(), rootReal)
}
