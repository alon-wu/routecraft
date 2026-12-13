import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { FILE_SLOTS, LAZY_KEYS } from '../src/constants.js'
import { normalizeOptions, isWithin, posixPath } from '../src/options.js'
import { parseDirName } from '../src/parse/dir-name.js'
import { defaultIdGenerator } from '../src/ir/id.js'
import type { IdGeneratorContext } from '../src/types.js'
import { PAGE, codes, flatten, withFixture } from './helpers.js'

describe('options and path boundaries', () => {
  const root = path.resolve('test-project')
  it('defaults are project-relative, immutable and independent of caller arrays', () => {
    const exclude = ['**/components/**']
    const options = normalizeOptions({ exclude }, root)
    expect(options).toMatchObject({ viteRoot: posixPath(root), routesFolder: posixPath(path.join(root, 'src/routes')), outsideRoot: false, devtools: true })
    expect(options.idGenerator).toBe(defaultIdGenerator)
    exclude.push('**/later/**')
    expect(options.exclude).toEqual(['**/components/**'])
    expect(Object.isFrozen(options.exclude)).toBe(true)
    expect(normalizeOptions({}, root).exclude).toEqual([])
  })
  it.each(['src/routes', '/src/routes'])('resolves %s under Vite root, not OS root', routesFolder => {
    expect(normalizeOptions({ routesFolder }, root).routesFolder).toBe(posixPath(path.join(root, 'src/routes')))
  })
  it('resolves parent-relative routes and preserves explicit false', () => {
    expect(normalizeOptions({ routesFolder: '../shared/routes', devtools: false }, root)).toMatchObject({
      routesFolder: posixPath(path.resolve(root, '../shared/routes')), routesFolderInput: '../shared/routes', outsideRoot: true, devtools: false,
    })
  })
  it('normalizes separators and checks path segments rather than prefixes', () => {
    expect(posixPath('C:\\app\\src\\routes')).toBe('C:/app/src/routes')
    expect(isWithin('/app/routes', '/app/routes')).toBe(true)
    expect(isWithin('/app/routes', '/app/routes/a')).toBe(true)
    expect(isWithin('/app/routes', '/app/routes-other/a')).toBe(false)
    expect(isWithin('/app/routes', '/app/elsewhere')).toBe(false)
  })
})

describe('five directory kinds, whole-name matching', () => {
  it.each([
    ['about', { kind: 'static', path: 'about', index: false }],
    ['_internal', { kind: 'static', path: '_internal', index: false }],
    ['User-Profile', { kind: 'static', path: 'User-Profile', index: false }],
    ['Index', { kind: 'static', path: 'Index', index: false }],
    ['[user_id]', { kind: 'dynamic', path: ':user_id', paramName: 'user_id', index: false }],
    ['[...rest]', { kind: 'splat', path: '*', paramName: 'rest', index: false }],
    ['(auth)', { kind: 'group', groupName: 'auth', index: false }],
    ['index', { kind: 'index', index: true }],
  ] as const)('%s parses without ever creating root', (name, expected) => {
    const result = parseDirName(name)
    expect(result).toEqual(expected)
    if (expected.kind === 'group' || expected.kind === 'index') expect(result).not.toHaveProperty('path')
  })
  it.each(['', 'user profile', '[id', '(_g)', '[... ]', '[[id]]', '1user', '(1auth)', '[1id]', '[...1rest]', 'a.b', 'about/child', '.hidden'])('rejects %j', name => {
    expect(parseDirName(name)).toBeNull()
  })
})

describe('stable identifiers', () => {
  const context = (relPath: string, isRoot = false): IdGeneratorContext => ({
    kind: isRoot ? 'root' : 'static', relPath, dirName: path.basename(relPath), parentId: null, index: false, isRoot,
  })
  it.each([['', true, '__root'], ['root', false, 'root'], ['__root', false, './__root'], ['(auth)/login', false, '(auth)/login'], ['users/[id]', false, 'users/[id]']] as const)('%s maps to %s', (rel, root, id) => {
    expect(defaultIdGenerator(context(rel, root))).toBe(id)
  })
  it('receives overridden parent IDs and complete context', async () => {
    await withFixture({ 'route.ts': 'export default { id: "explicit-root" }', 'users/[id]/page.tsx': PAGE }, f => {
      const seen: IdGeneratorContext[] = []
      const snapshot = f.snapshot({ idGenerator: ctx => { seen.push({ ...ctx }); return `custom:${ctx.relPath}` } })
      expect(snapshot.ok).toBe(true)
      expect(flatten(snapshot.ir!).map(route => route.id)).toEqual(['explicit-root', 'custom:users', 'custom:users/[id]'])
      expect(seen).toContainEqual(expect.objectContaining({ kind: 'static', relPath: 'users', dirName: 'users', parentId: 'explicit-root', isRoot: false, index: false, path: 'users' }))
      expect(seen).toContainEqual(expect.objectContaining({ kind: 'dynamic', relPath: 'users/[id]', parentId: 'custom:users', path: ':id' }))
    })
  })
})

describe('strict attribute whitelist', () => {
  it('recognizes exactly the public names and ignores near-misses without warnings', async () => {
    expect(Object.keys(FILE_SLOTS).sort()).toEqual(['page.tsx', 'Page.tsx', 'layout.tsx', 'Layout.tsx', 'errorBoundary.tsx', 'ErrorBoundary.tsx', 'hydrateFallback.tsx', 'HydrateFallback.tsx', 'loader.ts', 'action.ts', 'middleware.ts', 'route.ts'].sort())
    expect(LAZY_KEYS).toEqual(['Component', 'loader', 'action', 'middleware', 'ErrorBoundary', 'HydrateFallback', 'shouldRevalidate', 'handle'])
    await withFixture({ 'page.tsx': PAGE, ...Object.fromEntries(['loader.tsx', 'Page.ts', 'page.jsx', 'PAGE.tsx', 'Loader.ts', 'route.tsx', 'utils.ts', '.hidden.ts'].map(name => [name, 'throw new Error("must not inspect")'])) }, f => {
      const snapshot = f.snapshot()
      expect(snapshot.ok).toBe(true)
      expect(snapshot.diagnostics).toEqual([])
      expect(snapshot.scan.files.map(file => file.name)).toEqual(['page.tsx'])
      expect(Object.keys(snapshot.ir![0].sources)).toContain('Component')
      expect(codes(snapshot)).not.toContain('E307')
    })
  })
  it.each(['Page.tsx', 'Layout.tsx', 'ErrorBoundary.tsx', 'HydrateFallback.tsx', 'loader.ts', 'action.ts', 'middleware.ts', 'route.ts'])('accepts exact spelling %s', async name => {
    await withFixture({ [name]: name === 'route.ts' ? 'export default {}' : 'export default []' }, f => {
      const snapshot = f.snapshot()
      expect(snapshot.ok).toBe(true)
      expect(snapshot.scan.files.map(file => file.name)).toEqual([name])
    })
  })
})
