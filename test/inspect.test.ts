import { describe, expect, it } from 'vitest'
import { inspectRouteConfig } from '../src/route-config/inspect.js'
import type { Diagnostic } from '../src/types.js'
import { PAGE, withFixture } from './helpers.js'

function inspect(source: string): { config: ReturnType<typeof inspectRouteConfig>; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = []
  const config = inspectRouteConfig(source, '/project/src/routes/example/route.ts', 'example', diagnostics)
  return { config, diagnostics }
}

function expectError(source: string, code: string): void {
  const { diagnostics } = inspect(source)
  expect(diagnostics).toContainEqual(expect.objectContaining({ code, severity: 'error', relPath: 'example' }))
  for (const item of diagnostics.filter(item => item.severity === 'error')) {
    expect(item.absPath).toContain('route.ts')
    expect(item.message.trim()).not.toBe('')
  }
}

describe('route.ts AST-only inspection', () => {
  it.each([
    'export default { id: "literal", caseSensitive: true, lazyOptions: { loader: true, Component: false }, handle: expensive() }',
    'export default defineRoute({ id: "literal", caseSensitive: true, lazyOptions: { loader: true, Component: false }, handle: expensive() })',
    'export default defineRoute({ id: "literal", caseSensitive: true, lazyOptions: { loader: true, Component: false }, handle: expensive() } as const)',
  ])('extracts structure but retains only business key names', source => {
    const { config, diagnostics } = inspect(source)
    expect(diagnostics).toEqual([])
    expect(config).toMatchObject({ id: 'literal', caseSensitive: true, lazyOptions: { loader: true, Component: false } })
    expect(config.keys).toEqual(expect.arrayContaining(['id', 'caseSensitive', 'lazyOptions', 'handle']))
  })
  it('accepts quoted keys, literal false, arrays with repeats, and opaque business values', () => {
    const { config, diagnostics } = inspect('export default { "id": "quoted", caseSensitive: false, middleware: [third, first, third], loader: true, action: false, shouldRevalidate: factory(), unstable_validateParams: regexes, handle: Symbol() }')
    expect(diagnostics).toEqual([])
    expect(config).toMatchObject({ id: 'quoted', caseSensitive: false })
    expect(config.keys).toContain('middleware')
  })
  it.each([
    ['export const route = {}', 'E307'],
    ['const config = {}; export default config', 'E303'],
    ['export default factory()', 'E303'],
    ['export default { ...other }', 'E303'],
    ['export default defineRoute(other)', 'E303'],
    ['export default defineRoute({}, {})', 'E303'],
    ['const config = {}; export { config as default }', 'E303'],
    ['export default { lazyOptions: { nope: true } }', 'E304'],
    ['export default { lazyOptions: { loader: enabled } }', 'E304'],
    ['export default { lazyOptions: { loader: "true" } }', 'E304'],
    ['export default { middleware: importedList }', 'E305'],
    ['export default { middleware: () => [] }', 'E305'],
    ['export default { id: generateId() }', 'E308'],
    ['export default { id: `template` }', 'E308'],
    ['export default { id: 123 }', 'E308'],
    ['export default { caseSensitive: Boolean(true) }', 'E308'],
    ['export default { lazyOptions: settings }', 'E308'],
    ['export default { [computed]: "value" }', 'E308'],
    ['export default { id: "same", id: "same" }', 'E309'],
    ['export default { handle: 1, "handle": 2 }', 'E309'],
  ])('%s reports %s', (source, code) => expectError(source, code))
  it.each(['path', 'index', 'children', 'Component', 'element', 'errorElement', 'hydrateFallbackElement', 'lazy'])('forbids router-owned key %s (E302)', key => {
    expectError(`export default { ${key}: undefined }`, 'E302')
  })
  it('warns and ignores unknown keys (W007), without a removed W012 fallback', () => {
    const { diagnostics } = inspect('export default { customUnknown: 123, handle: { title: "valid" } }')
    expect(diagnostics).toContainEqual(expect.objectContaining({ code: 'W007', severity: 'warning', relPath: 'example' }))
    expect(diagnostics.some(item => item.severity === 'error')).toBe(false)
    expect(diagnostics.map(item => item.code)).not.toContain('W012')
  })
  it('does not evaluate route.ts imports, top-level code or business expressions', async () => {
    const sentinel = '__routecraft_ast_execution_test__'
    const globals = globalThis as Record<string, unknown>
    delete globals[sentinel]
    try {
      await withFixture({
        'page.tsx': PAGE,
        'route.ts': `import "dependency-that-must-never-be-resolved"; globalThis.${sentinel} = true; throw new Error("AST MUST NOT EXECUTE"); export default { id: "safe", handle: neverCall(), loader: missingLoader }`,
      }, f => {
        const snapshot = f.snapshot()
        expect(snapshot.ok).toBe(true)
        expect(snapshot.ir![0].id).toBe('safe')
        expect(snapshot.ir![0].sources).toHaveProperty('handle')
        expect(snapshot.esm).not.toContain('neverCall()')
        expect(globals[sentinel]).toBeUndefined()
      })
    } finally { delete globals[sentinel] }
  })
})
