import * as fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { PAGE, codes, flatten, supportsSymlinks, withFixture } from './helpers.js'

describe('warning branches and exclude pruning', () => {
  it('W002 ignores attempts to exclude the scanning root', async () => {
    await withFixture({ 'page.tsx': PAGE }, f => {
      const snapshot = f.snapshot({ exclude: ['.'] })
      expect(snapshot.ok).toBe(true)
      expect(codes(snapshot)).toContain('W002')
      expect(snapshot.ir![0].sources).toHaveProperty('Component')
    })
  })
  it('W006 recursively drops empty branches; W008 retains an index with loader only', async () => {
    await withFixture({ 'index/loader.ts': 'export default () => null', 'empty/deeper/readme.txt': 'ignored' }, f => {
      const snapshot = f.snapshot()
      expect(snapshot.ok).toBe(true)
      expect(codes(snapshot)).toEqual(expect.arrayContaining(['W006', 'W008']))
      expect(flatten(snapshot.ir!).map(route => route.relPath)).not.toContain('empty')
      expect(flatten(snapshot.ir!).find(route => route.index)).toMatchObject({ relPath: 'index', index: true })
    })
  })
  it('W009 warns page parents and W011 ignores lazy keys with no source', async () => {
    await withFixture({ 'parent/page.tsx': PAGE, 'parent/child/page.tsx': PAGE, 'parent/route.ts': 'export default { lazyOptions: { loader: true, action: true } }' }, f => {
      const snapshot = f.snapshot()
      expect(snapshot.ok).toBe(true)
      expect(codes(snapshot)).toEqual(expect.arrayContaining(['W009', 'W011']))
      const parent = flatten(snapshot.ir!).find(route => route.relPath === 'parent')!
      expect(parent.lazy.loader).toBe(false)
      expect(parent.lazy.action).toBe(false)
      expect(parent.sources.loader).toBeUndefined()
    })
  })
  it('W010 warns case variants in flattened URL space without inventing a collision', async () => {
    await withFixture({ '(one)/About/page.tsx': PAGE, '(two)/about/page.tsx': PAGE }, f => {
      const snapshot = f.snapshot()
      expect(snapshot.ok).toBe(true)
      expect(codes(snapshot)).toContain('W010')
      expect(codes(snapshot)).not.toContain('E402')
    })
  })
  it('prunes excluded directories before validation and before splat/index child checks', async () => {
    await withFixture({
      'page.tsx': PAGE, 'components/user profile/route.ts': 'not TypeScript',
      'deep/components/(bad group)/page.tsx': PAGE,
      '[...rest]/components/bad name/page.tsx': PAGE,
      'index/components/bad name/page.tsx': PAGE,
      'index/page.tsx': PAGE,
      '.hidden/bad name/route.ts': 'export default missing',
    }, f => {
      const snapshot = f.snapshot({ exclude: ['**/components/**'] })
      expect(snapshot.ok).toBe(true)
      expect(codes(snapshot)).not.toEqual(expect.arrayContaining(['E101', 'E203', 'E204']))
      expect(flatten(snapshot.ir!).some(route => /components|hidden/.test(route.relPath))).toBe(false)
      const excluded = snapshot.scan.dirs.find(dir => dir.name === 'components')!
      expect(excluded).toMatchObject({ kind: 'excluded', files: [], dirs: [] })
      expect(excluded.realPath).toBeUndefined()
      expect(snapshot.manifest.files.children).toContainEqual(expect.objectContaining({ name: 'components', excluded: true }))
    })
  })
  it('also prunes a bare directory-name pattern and exact attribute files', async () => {
    await withFixture({ 'page.tsx': PAGE, 'loader.ts': 'export default () => null', 'components/bad name/page.tsx': PAGE }, f => {
      const snapshot = f.snapshot({ exclude: ['components', 'loader.ts'] })
      expect(snapshot.ok).toBe(true)
      expect(snapshot.ir![0].sources.loader).toBeUndefined()
      expect(snapshot.scan.files.map(file => file.name)).toEqual(['page.tsx'])
    })
  })
  it('W004 warns but continues when scanning more than 10,000 entries', async () => {
    await withFixture({ 'page.tsx': PAGE }, f => {
      for (let n = 0; n < 10_001; n++) fs.writeFileSync(path.join(f.routes, `notes-${n}.txt`), '')
      const snapshot = f.snapshot()
      expect(snapshot.ok).toBe(true)
      expect(codes(snapshot)).toContain('W004')
      expect(snapshot.ir![0].sources).toHaveProperty('Component')
    })
  }, 30_000)
})

describe.skipIf(!supportsSymlinks)('real symlinks (platform-conditional)', () => {
  it('accepts in-root attribute links but imports the logical scanning path', async () => {
    await withFixture({ 'component-source.mjs': PAGE }, f => {
      fs.symlinkSync(path.join(f.routes, 'component-source.mjs'), path.join(f.routes, 'page.tsx'))
      const snapshot = f.snapshot()
      expect(snapshot.ok).toBe(true)
      expect(snapshot.ir![0].sources.Component!.file).toBe(path.join(f.routes, 'page.tsx').replaceAll('\\', '/'))
      expect(snapshot.esm).toContain('/src/routes/page.tsx')
      expect(snapshot.esm).not.toContain('component-source.mjs')
    })
  })
  it('E104 rejects escaped files and directories without inspecting outside route.ts', async () => {
    await withFixture({ 'page.tsx': PAGE }, f => {
      f.write({ 'route.ts': 'export default badConfig', 'child/page.tsx': PAGE }, path.join(f.directory, 'outside'))
      fs.symlinkSync(path.join(f.directory, 'outside/route.ts'), path.join(f.routes, 'route.ts'))
      fs.symlinkSync(path.join(f.directory, 'outside/child'), path.join(f.routes, 'escape'), 'dir')
      const snapshot = f.snapshot()
      expect(snapshot.ok).toBe(false)
      expect(codes(snapshot).filter(code => code === 'E104')).toHaveLength(2)
      expect(codes(snapshot)).not.toContain('E303')
      expect(snapshot.scan.files.some(file => file.name === 'route.ts')).toBe(false)
      expect(snapshot.scan.dirs.find(dir => dir.name === 'escape')).toMatchObject({ kind: 'outside', files: [], dirs: [] })
    })
  })
  it('E105 rejects dangling route.ts and a dangling directory', async () => {
    await withFixture({ 'page.tsx': PAGE }, f => {
      fs.symlinkSync(path.join(f.routes, 'missing.ts'), path.join(f.routes, 'route.ts'))
      fs.symlinkSync(path.join(f.routes, 'missing-dir'), path.join(f.routes, 'gone'), 'dir')
      const snapshot = f.snapshot()
      expect(snapshot.ok).toBe(false)
      expect(codes(snapshot)).toContain('E105')
      expect(snapshot.scan.files.some(file => file.name === 'route.ts')).toBe(false)
    })
  })
  it('ignores non-whitelisted escaped and dangling file links (R01)', async () => {
    await withFixture({ 'page.tsx': PAGE }, f => {
      f.write({ 'outside.txt': 'not a route' }, f.directory)
      fs.symlinkSync(path.join(f.directory, 'outside.txt'), path.join(f.routes, 'notes.txt'))
      fs.symlinkSync(path.join(f.directory, 'missing.txt'), path.join(f.routes, 'page.jsx'))
      const snapshot = f.snapshot()
      expect(snapshot.ok).toBe(true)
      expect(codes(snapshot)).not.toContain('E104')
      expect(codes(snapshot)).not.toContain('E105')
    })
  })
  it('W003 terminates a cycle, while excluded escaped links are never followed', async () => {
    await withFixture({ 'page.tsx': PAGE }, f => {
      fs.symlinkSync(f.routes, path.join(f.routes, 'loop'), 'dir')
      fs.symlinkSync(f.directory, path.join(f.routes, 'components'), 'dir')
      const snapshot = f.snapshot({ exclude: ['**/components/**'] })
      expect(snapshot.ok).toBe(true)
      expect(codes(snapshot)).toContain('W003')
      expect(codes(snapshot)).not.toContain('E104')
      expect(snapshot.scan.dirs.find(dir => dir.name === 'loop')).toMatchObject({ kind: 'cycle', dirs: [] })
      expect(snapshot.scan.dirs.find(dir => dir.name === 'components')).toMatchObject({ kind: 'excluded', dirs: [] })
    })
  })
})
