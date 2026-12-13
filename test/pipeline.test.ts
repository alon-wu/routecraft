import * as fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Files } from './helpers.js'
import { PAGE, codes, flatten, hasCaseSensitiveFilesystem, withFixture } from './helpers.js'

describe('root shape and snapshot publication', () => {
  it('missing root and root that is a file warn W001 and export []', async () => {
    await withFixture({}, async f => {
      for (const makeFile of [false, true]) {
        if (makeFile) { fs.mkdirSync(path.dirname(f.routes), { recursive: true }); fs.writeFileSync(f.routes, '') }
        const snapshot = f.snapshot({}, 7)
        expect(snapshot.ok).toBe(true)
        expect(snapshot.ir).toEqual([])
        expect(codes(snapshot)).toContain('W001')
        expect(snapshot.esm).toMatch(/export\s+const\s+routes\s*=\s*\[\]/)
        expect(snapshot.manifest).toMatchObject({ version: 1, generation: 7, ok: true, routes: [] })
      }
    })
  })
  it('empty root or ignored-only root warns W005 without an empty root object', async () => {
    await withFixture({}, f => {
      fs.mkdirSync(f.routes, { recursive: true })
      const cases: Files[] = [{}, { 'README.md': '# ignored' }]
      for (const files of cases) {
        f.write(files)
        const snapshot = f.snapshot()
        expect(snapshot.ok).toBe(true)
        expect(snapshot.ir).toEqual([])
        expect(codes(snapshot)).toContain('W005')
        expect(snapshot.manifest.routes).toEqual([])
      }
    })
  })
  it('omits root only for group-only children without root slots', async () => {
    await withFixture({ '(auth)/login/page.tsx': PAGE, '(public)/about/page.tsx': PAGE }, f => {
      const omitted = f.snapshot()
      expect(omitted.ok).toBe(true)
      expect(omitted.manifest.omittedRoot).toBe(true)
      expect(omitted.ir!.map(route => route.kind)).toEqual(['group', 'group'])
      expect(omitted.ir!.every(route => route.path === undefined)).toBe(true)
      f.write({ 'layout.tsx': PAGE })
      const rooted = f.snapshot()
      expect(rooted.manifest.omittedRoot).toBe(false)
      expect(rooted.ir).toHaveLength(1)
      expect(rooted.ir![0]).toMatchObject({ id: '__root', kind: 'root', path: '/' })
      expect(rooted.ir![0]).not.toHaveProperty('index')
    })
  })
  it('a root route.ts alone forces a root and reserved-looking children do not collide', async () => {
    await withFixture({ 'route.ts': 'export default { handle: { root: true } }', 'root/page.tsx': PAGE, '__root/page.tsx': PAGE }, f => {
      const snapshot = f.snapshot()
      expect(snapshot.ok).toBe(true)
      expect(flatten(snapshot.ir!).map(route => route.id)).toEqual(expect.arrayContaining(['__root', 'root', './__root']))
      expect(snapshot.manifest.omittedRoot).toBe(false)
    })
  })
  it('deterministic output ignores directory insertion order and generation metadata', async () => {
    const entries = [['z/page.tsx', PAGE], ['(auth)/login/page.tsx', PAGE], ['index/page.tsx', PAGE], ['[id]/page.tsx', PAGE], ['[...rest]/page.tsx', PAGE]]
    await withFixture(Object.fromEntries(entries), f => {
      const first = f.snapshot({}, 1)
      const second = f.snapshot({}, 2)
      expect(first.ok).toBe(true)
      expect(second.ir).toEqual(first.ir)
      expect(second.esm).toBe(first.esm)
      expect(second.diagnostics).toEqual(first.diagnostics)
      expect({ ...second.manifest, generation: 0, generatedAt: 0 }).toEqual({ ...first.manifest, generation: 0, generatedAt: 0 })
      fs.rmSync(f.routes, { recursive: true })
      f.write(Object.fromEntries([...entries].reverse()))
      const reordered = f.snapshot({}, 3)
      expect(reordered.ir).toEqual(first.ir)
      expect(reordered.esm).toBe(first.esm)
    })
  })
})

const failures: [string, Files][] = [
  ['E101', { 'user profile/page.tsx': PAGE }],
  ['E201', { '(group)/page.tsx': PAGE }],
  ['E202', { 'page.tsx': PAGE, 'layout.tsx': PAGE }],
  ['E203', { '[...rest]/child/page.tsx': PAGE }],
  ['E204', { 'index/child/page.tsx': PAGE }],
  ['E401', { 'a/route.ts': 'export default { id: "same" }', 'b/route.ts': 'export default { id: "same" }' }],
  ['E402', { '[id]/page.tsx': PAGE, '[slug]/page.tsx': PAGE }],
  ['E402', { '(a)/about/page.tsx': PAGE, 'about/page.tsx': PAGE }],
  ['E402', { '(a)/(nested)/[id]/page.tsx': PAGE, '(b)/[slug]/page.tsx': PAGE }],
  ['E403', { '(a)/index/page.tsx': PAGE, '(b)/index/page.tsx': PAGE }],
  ['E404', { '[...first]/page.tsx': PAGE, '[...second]/page.tsx': PAGE }],
]

describe('validation errors and flattened URL space', () => {
  it.each(failures)('%s fails atomically, with path diagnostics and no stale IR', async (code, files) => {
    await withFixture(files, f => {
      const snapshot = f.snapshot({}, 4)
      expect(snapshot.ok).toBe(false)
      expect(snapshot.ir).toBeNull()
      expect(snapshot.manifest).toMatchObject({ generation: 4, ok: false, routes: [] })
      expect(snapshot.esm).toContain('throw new Error')
      expect(snapshot.esm).toContain(code)
      expect(snapshot.diagnostics).toContainEqual(expect.objectContaining({ code, severity: 'error' }))
      for (const item of snapshot.diagnostics.filter(item => item.severity === 'error')) {
        expect(item.relPath).toBeTypeOf('string')
        expect(item.absPath).toBeTypeOf('string')
        expect(item.message.trim()).not.toBe('')
      }
    })
  })
  it.each([
    ['loader.ts', 'loader', '() => null'], ['action.ts', 'action', 'true'],
    ['middleware.ts', 'middleware', '[]'], ['errorBoundary.tsx', 'ErrorBoundary', '() => null'],
    ['hydrateFallback.tsx', 'HydrateFallback', '() => null'],
  ])('E301 rejects duplicate %s / route.ts.%s', async (file, key, value) => {
    await withFixture({ [file]: 'export default []', 'route.ts': `export default { ${key}: ${value} }` }, f => {
      expect(codes(f.snapshot())).toContain('E301')
      expect(f.snapshot().ok).toBe(false)
    })
  })
  it('E401 also detects a custom idGenerator collision', async () => {
    await withFixture({ 'a/page.tsx': PAGE, 'b/page.tsx': PAGE }, f => {
      expect(codes(f.snapshot({ idGenerator: () => 'same' }))).toContain('E401')
    })
  })
  it.skipIf(!hasCaseSensitiveFilesystem)('E102 rejects sibling names differing only in case', async () => {
    await withFixture({ 'About/page.tsx': PAGE, 'about/page.tsx': PAGE }, f => expect(codes(f.snapshot())).toContain('E102'))
  })
  it.skipIf(!hasCaseSensitiveFilesystem)('E103 rejects two physical files for one slot', async () => {
    await withFixture({ 'page.tsx': PAGE, 'Page.tsx': PAGE }, f => expect(codes(f.snapshot())).toContain('E103'))
  })
  it('does not conflate independent URL namespaces and sorts all five kinds', async () => {
    await withFixture({ 'z/page.tsx': PAGE, 'a/page.tsx': PAGE, 'index/page.tsx': PAGE, '(group)/login/page.tsx': PAGE, '[id]/page.tsx': PAGE, '[...rest]/page.tsx': PAGE, 'other/[slug]/page.tsx': PAGE }, f => {
      const snapshot = f.snapshot()
      expect(snapshot.ok).toBe(true)
      expect(snapshot.ir![0].children.map(route => route.relPath)).toEqual(['index', '(group)', 'a', 'other', 'z', '[id]', '[...rest]'])
    })
  })
})
