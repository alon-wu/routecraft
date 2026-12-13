import path from 'node:path'
import { FILE_SLOTS } from '../constants.js'
import type { Diagnostic, FileSlots, FsDir } from '../types.js'

/** Preserve the visible scan path, including file and directory symlink aliases. */
export function parseFiles(directory: FsDir, diagnostics: Diagnostic[], relPath = ''): FileSlots {
  const slots: FileSlots = {}
  const physical = new Map<keyof FileSlots, string>()
  const files = [...directory.files].sort((left, right) => left.name.localeCompare(right.name))
  for (const file of files) {
    if (!Object.hasOwn(FILE_SLOTS, file.name)) continue
    const slot = FILE_SLOTS[file.name]!
    const absPath = path.posix.join(directory.absPath, file.name)
    if (Object.hasOwn(slots, slot)) {
      if (physical.get(slot) !== file.realPath) {
        diagnostics.push({ code: 'E103', severity: 'error', rule: 'R07', absPath, relPath,
          message: `The ${slot} slot has two physical files: ${slots[slot]} and ${absPath}.`,
          hint: 'Keep only one physical file for each route property slot.' })
      }
      continue
    }
    slots[slot] = absPath
    physical.set(slot, file.realPath)
  }
  return slots
}
