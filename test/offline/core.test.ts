import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { parseDirName } from '../../src/parse/dir-name.js'
import { parseFiles } from '../../src/parse/files.js'
import { parseTree } from '../../src/parse/tree.js'
import { normalizeOptions, isWithin, posixPath } from '../../src/options.js'
import { defaultIdGenerator } from '../../src/ir/id.js'
import { buildIR } from '../../src/ir/build.js'
import { sortRoutes } from '../../src/ir/sort.js'
import { validateTree } from '../../src/validate/rules.js'
import { detectPathConflicts } from '../../src/validate/path-conflict.js'
import { generateModule } from '../../src/codegen/module.js'
import { toImportId } from '../../src/codegen/imports.js'
import { defineRoute } from '../../src/route-config/define.js'
import type { Diagnostic, FsDir, IdGeneratorContext, InspectedConfig, RouteIR } from '../../src/types.js'

// These are hand-built FsDir inputs, NOT a filesystem scan or a full pipeline.
const project = '/offline-project'
const routesFolder = `${project}/src/routes`
function dir(rel: string, files: string[] = [], dirs: FsDir[] = []): FsDir {
  const absPath = rel ? `${routesFolder}/${rel}` : routesFolder
  return { kind: 'dir', absPath, name: rel.split('/').at(-1) || 'routes',
    files: files.map(name => ({ name, realPath: `${absPath}/${name}` })), dirs }
}
function config(overrides: Partial<InspectedConfig> = {}): InspectedConfig {
  return { keys: [], lazyOptions: {}, ...overrides }
}
function compile(scan: FsDir, configs = new Map<string, InspectedConfig>(),
  options = normalizeOptions({}, project)) {
  const diagnostics: Diagnostic[] = []
  const parsed = parseTree(scan, diagnostics)
  validateTree(parsed, diagnostics)
  const ir = buildIR(parsed, configs, options, diagnostics)
  detectPathConflicts(ir, diagnostics)
  return { parsed, ir, diagnostics }
}
function codes(diagnostics: Diagnostic[]): string[] {
  return diagnostics.map(item => item.code).sort()
}
function route(overrides: Partial<RouteIR> = {}): RouteIR {
  return { id: 'test', kind: 'static', relPath: 'test', absPath: `${routesFolder}/test`,
    path: 'test', sources: {}, lazy: { Component: false, loader: false, action: false,
      middleware: false, ErrorBoundary: false, HydrateFallback: false,
      shouldRevalidate: false, handle: false }, children: [], ...overrides }
}
function dataModule(source: string): string {
  return `data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`
}
let generatedSequence = 0
async function withGenerated(source: string, fixtures: Record<string, string>,
  verify: (module: { routes: any[]; default: any[] }) => void | Promise<void>): Promise<void> {
  const url = dataModule(`${source}\n// offline-generated-${generatedSequence++}`)
  const urls = new Map(Object.entries(fixtures).map(([id, body]) => [id, dataModule(body)]))
  // Exact generated-parent URL + exact fixture IDs only; never substitute a dependency.
  const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
    const fixture = context.parentURL === url ? urls.get(specifier) : undefined
    return fixture ? { url: fixture, shortCircuit: true } : nextResolve(specifier, context)
  } })
  try { await verify(await import(url)) } finally { hooks.deregister() }
}
function checkSyntax(source: string): void {
  const script = source.replace(/^import (?:\* as )?\w+ from .+$/gm, '')
    .replace(/^export const routes = /m, 'const routes = ')
    .replace(/^export default routes$/m, 'return routes')
  assert.doesNotThrow(() => new Function(script))
}

test('names: full-name grammar, case and invalid delimiters', () => {
  const valid = [
    ['index', { kind: 'index', index: true }],
    ['Index', { kind: 'static', path: 'Index', index: false }],
    ['_private-2', { kind: 'static', path: '_private-2', index: false }],
    ['[user_id-2]', { kind: 'dynamic', path: ':user_id-2', index: false, paramName: 'user_id-2' }],
    ['[...rest]', { kind: 'splat', path: '*', index: false, paramName: 'rest' }],
    ['(auth-2)', { kind: 'group', index: false, groupName: 'auth-2' }],
  ] as const
  for (const [name, expected] of valid) assert.deepEqual(parseDirName(name), expected, name)
  for (const name of ['', ' spaced', 'spaced ', 'two words', 'a.b', 'a/b', 'a\\b', '9start',
    '[]', '[9id]', '[...9rest]', '[id]tail', '(auth)tail', '(_auth)', '()', '[a][b]', '中文']) {
    assert.equal(parseDirName(name), null, name)
  }
})

test('options: project-relative slash, outside roots, copies and Windows containment', () => {
  const exclude = ['**/_*']
  const options = normalizeOptions({ routesFolder: '/src/routes', exclude, devtools: false }, project)
  exclude.push('changed')
  assert.equal(options.routesFolder, routesFolder)
  assert.equal(options.routesFolderInput, '/src/routes')
  assert.equal(options.outsideRoot, false)
  assert.equal(options.devtools, false)
  assert.deepEqual(options.exclude, ['**/_*'])
  assert.equal(Object.isFrozen(options.exclude), true)
  assert.equal(normalizeOptions({}, project).devtools, true)
  assert.equal(normalizeOptions({}, project).idGenerator, defaultIdGenerator)
  assert.equal(normalizeOptions({ routesFolder: '../shared/routes' }, project).outsideRoot, true)
  assert.equal(isWithin('/app', '/app-two'), false)
  assert.equal(isWithin('/app', '/app/../else'), false)
  assert.equal(isWithin('/app', '/app'), true)
  assert.equal(isWithin('C:\\app', 'c:\\app\\routes'), true)
  assert.equal(isWithin('C:/app', 'D:/app/routes'), false)
  assert.equal(isWithin('C:/app', '/app/routes'), false)
  assert.equal(isWithin('//host/share/app', '//host/share/application'), false)
  assert.equal(posixPath('C:\\app\\routes'), 'C:/app/routes')
})

test('ids and defineRoute: root reservation and runtime identity', () => {
  const context: IdGeneratorContext = { kind: 'static', relPath: '__root', dirName: '__root',
    parentId: '__root', path: '__root', index: false, isRoot: false }
  assert.equal(defaultIdGenerator(context), './__root')
  assert.equal(defaultIdGenerator({ ...context, isRoot: true }), '__root')
  assert.equal(defaultIdGenerator({ ...context, relPath: '(auth)/[id]' }), '(auth)/[id]')
  const value = { id: 'literal', lazyOptions: { loader: true }, handle: { marker: 1 } }
  assert.equal(defineRoute(value), value)
})

test('parseFiles: visible aliases, supported slots, physical duplicates and own keys', () => {
  const input = dir('alias', ['page.tsx', 'Page.tsx', 'loader.ts', 'route.ts', 'page.ts', 'constructor'])
  input.files[0]!.realPath = '/physical/shared-page.tsx'
  input.files[1]!.realPath = '/physical/shared-page.tsx'
  const diagnostics: Diagnostic[] = []
  const slots = parseFiles(input, diagnostics, 'alias')
  assert.equal(diagnostics.length, 0)
  assert.equal(slots.loader, `${routesFolder}/alias/loader.ts`)
  assert.equal(slots.route, `${routesFolder}/alias/route.ts`)
  assert.ok([`${routesFolder}/alias/page.tsx`, `${routesFolder}/alias/Page.tsx`].includes(slots.page!))
  assert.equal(Object.keys(slots).length, 3)
  input.files[1]!.realPath = '/physical/another-page.tsx'
  parseFiles(input, diagnostics, 'alias')
  assert.deepEqual(codes(diagnostics), ['E103'])
  assert.equal(diagnostics[0]!.rule, 'R07')
  assert.equal(diagnostics[0]!.relPath, 'alias')
})

test('parseTree: arbitrary root name, invalid/case siblings and scan-stub pruning', () => {
  const input = dir('', [], [dir('valid', ['page.tsx']), dir('Valid', ['page.tsx']),
    dir('invalid.name', ['page.tsx']), { ...dir('excluded', ['page.tsx']), kind: 'excluded' },
    { ...dir('outside', ['page.tsx']), kind: 'outside' },
    { ...dir('cycle', ['page.tsx']), kind: 'cycle' },
    { ...dir('dangling', ['page.tsx']), kind: 'dangling' }])
  input.name = 'root.with spaces'
  const diagnostics: Diagnostic[] = []
  const parsed = parseTree(input, diagnostics)
  assert.equal(parsed.kind, 'root')
  assert.equal(parsed.path, '/')
  assert.equal(parsed.relPath, '')
  assert.deepEqual(parsed.children.map(child => child.relPath).sort(), ['Valid', 'valid'])
  assert.deepEqual(codes(diagnostics), ['E101', 'E102'])
  const stub = parseTree({ ...input, kind: 'outside' }, [])
  assert.deepEqual(stub.files, {})
  assert.deepEqual(stub.children, [])
})

test('validateTree: every structural rule is checked before empty-directory pruning', () => {
  const input = dir('', [], [dir('(group)', ['page.tsx']), dir('both', ['page.tsx', 'layout.tsx']),
    dir('[...rest]', [], [dir('[...rest]/child')]), dir('index', [], [dir('index/child')])])
  const diagnostics: Diagnostic[] = []
  validateTree(parseTree(input, diagnostics), diagnostics)
  assert.deepEqual(codes(diagnostics), ['E201', 'E202', 'E203', 'E204'])
  for (const item of diagnostics) {
    assert.equal(item.severity, 'error')
    assert.ok(item.absPath?.startsWith(routesFolder))
    assert.ok(item.rule)
  }
})

test('IR: root, index/path omission, reserved id, ordering and nonmutation', () => {
  const input = dir('', ['layout.tsx'], [dir('[...rest]', ['page.tsx']), dir('[id]', ['page.tsx']),
    dir('z', ['page.tsx']), dir('index', ['page.tsx']), dir('(auth)', ['layout.tsx']),
    dir('__root', ['page.tsx']), dir('empty')])
  const original = JSON.stringify(input)
  const { ir, diagnostics, parsed } = compile(input)
  assert.equal(JSON.stringify(input), original)
  assert.deepEqual(codes(diagnostics), ['W006'])
  const root = ir[0]!
  assert.equal(root.id, '__root')
  assert.equal(root.path, '/')
  assert.deepEqual(root.children.map(child => child.kind), ['index', 'group', 'static', 'static', 'dynamic', 'splat'])
  assert.equal(root.children.find(child => child.relPath === '__root')!.id, './__root')
  assert.equal(Object.hasOwn(root.children[0]!, 'path'), false)
  assert.equal(root.children[0]!.index, true)
  assert.equal(Object.hasOwn(root.children[1]!, 'path'), false)
  const before = parsed.children.map(child => child.relPath)
  assert.notEqual(sortRoutes(parsed.children), parsed.children)
  assert.deepEqual(parsed.children.map(child => child.relPath), before)
})

test('IR: only direct all-group children omit root; pruning does not retroactively change that', () => {
  const groups = dir('', [], [dir('(public)', [], [dir('(public)/home', ['page.tsx'])])])
  assert.deepEqual(compile(groups).ir.map(item => item.id), ['(public)'])
  const mixed = dir('', [], [...groups.dirs, dir('empty')])
  assert.equal(compile(mixed).ir[0]!.id, '__root')
  assert.equal(compile(dir('', ['route.ts'], groups.dirs)).ir[0]!.id, '__root')
  assert.deepEqual(compile(dir('')).ir, [])
  assert.deepEqual(codes(compile(dir('')).diagnostics), ['W005'])
})

test('IR: config precedence, per-property lazy flags, eager params and generator context', () => {
  const child = dir('item', ['page.tsx', 'loader.ts', 'route.ts'])
  const calls: IdGeneratorContext[] = []
  const options = normalizeOptions({ idGenerator(context) {
    calls.push(context)
    return context.isRoot ? 'root-custom' : `generated:${context.relPath}`
  } }, project)
  const configs = new Map([[child.absPath, config({ id: 'config-id', caseSensitive: false,
    keys: ['loader', 'action', 'middleware', 'handle', 'unstable_validateParams'],
    lazyOptions: { loader: true, action: true, middleware: true, handle: true, ErrorBoundary: true } })]])
  const { ir, diagnostics } = compile(dir('', ['layout.tsx'], [child]), configs, options)
  assert.equal(calls.length, 1, 'config id bypasses the generator')
  assert.deepEqual(calls[0], { kind: 'root', relPath: '', dirName: 'routes', parentId: null,
    index: false, isRoot: true, path: '/' })
  const item = ir[0]!.children[0]!
  assert.equal(item.id, 'config-id')
  assert.equal(item.caseSensitive, false)
  assert.equal(item.sources.loader!.from, 'file')
  assert.equal(item.sources.action!.from, 'route-config')
  assert.equal(item.sources.Component!.kind, 'page')
  assert.equal(item.sources.unstable_validateParams!.from, 'route-config')
  assert.equal(item.handleFrom, 'route-config')
  assert.equal(item.lazy.loader, true)
  assert.equal(item.lazy.Component, false)
  assert.equal(item.lazy.ErrorBoundary, false)
  assert.deepEqual(codes(diagnostics), ['W011'])
  calls.length = 0
  compile(dir('', ['layout.tsx'], [dir('(g)', ['layout.tsx'], [dir('(g)/[id]', ['page.tsx'])])]),
    new Map(), options)
  assert.deepEqual(calls.map(call => [call.relPath, call.parentId, call.path]),
    [['', null, '/'], ['(g)', 'root-custom', undefined], ['(g)/[id]', 'generated:(g)', ':id']])
  assert.equal(Object.hasOwn(calls[1]!, 'path'), false)
})

test('IR: invalid/thrown/duplicate ids and missing Component warnings', () => {
  const input = dir('', ['layout.tsx'], [dir('a', ['page.tsx']), dir('b', ['page.tsx'])])
  for (const bad of ['', '   ', 42]) {
    const options = normalizeOptions({ idGenerator: (() => bad) as () => string }, project)
    const result = compile(input, new Map(), options)
    assert.deepEqual(result.ir, [])
    assert.deepEqual(codes(result.diagnostics), ['E401'])
  }
  const thrown = compile(input, new Map(), normalizeOptions({ idGenerator() { throw new Error('id failure') } }, project))
  assert.match(thrown.diagnostics[0]!.message, /id failure/)
  const duplicates = compile(input, new Map(), normalizeOptions({ idGenerator: () => 'same' }, project))
  assert.deepEqual(codes(duplicates.diagnostics), ['E401', 'E401'])
  assert.ok(duplicates.diagnostics.every(item => item.rule === 'R12'))
  const warnings = compile(dir('', [], [dir('index', ['loader.ts']),
    dir('parent', ['page.tsx'], [dir('parent/child', ['page.tsx'])])]))
  assert.deepEqual(codes(warnings.diagnostics), ['W008', 'W009'])
})

test('conflicts: pathless groups share dynamic, index and splat namespaces', () => {
  const group = (id: string, child: RouteIR) => route({ id, kind: 'group', path: undefined, children: [child] })
  const cases: [RouteIR, RouteIR, string][] = [
    [route({ path: ':one' }), route({ path: ':two' }), 'E402'],
    [route({ path: 'same' }), route({ path: 'same' }), 'E402'],
    [route({ kind: 'index', path: undefined, index: true }), route({ kind: 'index', path: undefined, index: true }), 'E403'],
    [route({ kind: 'splat', path: '*' }), route({ kind: 'splat', path: '*' }), 'E404'],
    [route({ path: 'Shop', caseSensitive: true }), route({ path: 'shop', caseSensitive: true }), 'W010'],
  ]
  for (const [left, right, expected] of cases) {
    const diagnostics: Diagnostic[] = []
    detectPathConflicts([group('a', left), group('b', { ...right, relPath: 'other' })], diagnostics)
    assert.deepEqual(codes(diagnostics), [expected])
    assert.equal(diagnostics[0]!.severity, expected.startsWith('W') ? 'warning' : 'error')
  }
  const diagnostics: Diagnostic[] = []
  detectPathConflicts([route({ path: '/', children: [
    route({ kind: 'index', path: undefined, index: true }),
    group('empty', route({ path: 'different' })),
    route({ path: ':id', children: [route({ path: 'nested' })] }),
    route({ path: 'static', children: [route({ path: 'nested' })] }),
    route({ kind: 'splat', path: '*' }),
  ] })], diagnostics)
  assert.deepEqual(diagnostics, [], 'root, pathless, index and different branches do not compete')
})

test('import IDs: inside project, sibling prefix and encoded external filenames', () => {
  assert.equal(toImportId(`${project}/src/routes/(auth)/[id]/page.tsx`, project), '/src/routes/(auth)/[id]/page.tsx')
  const external = '/offline-project-other/routes/space #?"/page.tsx'
  assert.equal(toImportId(external, project), pathToFileURL(external).href)
  assert.match(toImportId(external, project), /%20%23%3F%22/)
  assert.equal(toImportId(`${project}/src/../page.tsx`, project), '/page.tsx')
})

test('codegen: sample hand-built tree executes as ESM with exact route object shape', async () => {
  const { ir, diagnostics } = compile(dir('', ['layout.tsx'], [
    dir('(auth)', ['layout.tsx'], [dir('(auth)/login', ['page.tsx'])]),
    dir('index', ['page.tsx']), dir('users', [], [dir('users/[id]', ['page.tsx'])]),
    dir('[...rest]', ['page.tsx']),
  ]))
  assert.deepEqual(diagnostics, [])
  const source = generateModule(ir, project)
  checkSyntax(source)
  assert.equal(generateModule(ir, project), source, 'deterministic output')
  const files = ['layout.tsx', '(auth)/layout.tsx', '(auth)/login/page.tsx',
    'index/page.tsx', 'users/[id]/page.tsx', '[...rest]/page.tsx']
  const fixtures = Object.fromEntries(files.map(file => [`/src/routes/${file}`,
    `export default function Component() { return ${JSON.stringify(file)} }`]))
  await withGenerated(source, fixtures, module => {
    assert.equal(module.default, module.routes)
    const root = module.routes[0]
    assert.deepEqual(Object.keys(root).sort(), ['Component', 'children', 'id', 'path'])
    assert.equal(root.id, '__root')
    assert.equal(root.path, '/')
    assert.equal(root.Component(), 'layout.tsx')
    assert.deepEqual(root.children.map((child: any) => child.id), ['index', '(auth)', 'users', '[...rest]'])
    assert.equal(root.children[0].index, true)
    assert.equal(Object.hasOwn(root.children[0], 'path'), false)
    assert.equal(Object.hasOwn(root.children[1], 'path'), false)
    assert.equal(root.children[1].children[0].path, 'login')
    assert.equal(root.children[2].children[0].path, ':id')
    assert.equal(root.children[2].children[0].Component(), 'users/[id]/page.tsx')
    assert.equal(root.children[3].path, '*')
  })
  await withGenerated(generateModule([], project), {}, module => assert.deepEqual(module.routes, []))
})

test('codegen: id, path and import specifier injection stays inert data', async () => {
  const payload = '\"}]; throw new Error(\"injected\"); //\n\\\u2028\u2029'
  const file = `${routesFolder}/quote\"\\name/page.tsx`
  const ir = [route({ id: payload, path: payload, caseSensitive: false,
    sources: { Component: { file, kind: 'page' } } })]
  const source = generateModule(ir, project)
  assert.ok(source.includes(`id: ${JSON.stringify(payload)}`))
  assert.ok(source.includes(`path: ${JSON.stringify(payload)}`))
  assert.ok(source.includes(JSON.stringify(toImportId(file, project))))
  checkSyntax(source)
  await withGenerated(source, { [toImportId(file, project)]: 'export default () => "safe"' }, module => {
    assert.equal(module.routes[0].id, payload)
    assert.equal(module.routes[0].path, payload)
    assert.equal(module.routes[0].caseSensitive, false)
    assert.equal(module.routes[0].Component(), 'safe')
  })
})

test('codegen: shared lazy file has one import expression and no top-level loader/action placeholders', async () => {
  const file = `${routesFolder}/shared/route.ts`
  const page = `${routesFolder}/shared/page.tsx`
  const sourceFromConfig = { file, from: 'route-config' as const }
  const lazyRoute = route({ sources: { routeConfig: { file }, Component: { file: page, kind: 'page' },
    loader: sourceFromConfig, action: sourceFromConfig, middleware: sourceFromConfig,
    handle: sourceFromConfig, shouldRevalidate: sourceFromConfig,
    ErrorBoundary: sourceFromConfig, HydrateFallback: sourceFromConfig } })
  for (const key of Object.keys(lazyRoute.lazy) as (keyof RouteIR['lazy'])[]) lazyRoute.lazy[key] = true
  const source = generateModule([lazyRoute], project)
  checkSyntax(source)
  const configId = toImportId(file, project)
  assert.equal(source.split(`import(${JSON.stringify(configId)})`).length - 1, 1)
  assert.equal((source.match(/\bimport\(/g) ?? []).length, 2, 'one thunk for config, one for page')
  assert.equal(/^import \*/m.test(source), false, 'lazy-only modules have no eager imports')
  assert.equal(source.includes('loader: true'), false)
  assert.equal(source.includes('action: true'), false)
  await withGenerated(source, {
    [configId]: 'export default { loader: () => "loaded", action: () => "acted", middleware: [() => "middleware"], handle: { tag: "shared" }, shouldRevalidate: () => false, ErrorBoundary: () => "error", HydrateFallback: () => "fallback" }',
    [toImportId(page, project)]: 'export default () => "page"',
  }, async module => {
    const emitted = module.routes[0]
    assert.equal(typeof emitted.lazy, 'object')
    assert.equal(Object.hasOwn(emitted, 'loader'), false)
    assert.equal(Object.hasOwn(emitted, 'action'), false)
    assert.equal(Object.hasOwn(emitted, 'middleware'), false)
    assert.equal(Object.hasOwn(emitted, 'Component'), false)
    assert.deepEqual(Object.keys(emitted.lazy).sort(), Object.keys(lazyRoute.lazy).sort())
    const [loader, action, middleware, handle, again, Component, boundary, fallback, revalidate] = await Promise.all([
      emitted.lazy.loader(), emitted.lazy.action(), emitted.lazy.middleware(), emitted.lazy.handle(),
      emitted.lazy.handle(), emitted.lazy.Component(), emitted.lazy.ErrorBoundary(),
      emitted.lazy.HydrateFallback(), emitted.lazy.shouldRevalidate(),
    ])
    assert.equal(loader(), 'loaded')
    assert.equal(action(), 'acted')
    assert.equal(middleware[0](), 'middleware')
    assert.equal(handle, again, 'normal ESM cache preserves shared export identity')
    assert.deepEqual(handle, { tag: 'shared' })
    assert.equal(Component(), 'page')
    assert.equal(boundary(), 'error')
    assert.equal(fallback(), 'fallback')
    assert.equal(revalidate(), false)
    assert.equal(await emitted.lazy.loader(), loader)
  })
})

test('codegen: eager default exports, config members and params are not spread into routes', async () => {
  const file = `${routesFolder}/eager/route.ts`
  const loaderFile = `${routesFolder}/eager/loader.ts`
  const fromConfig = { file, from: 'route-config' as const }
  const input = route({ sources: { routeConfig: { file }, loader: { file: loaderFile, from: 'file' },
    action: fromConfig, middleware: fromConfig, handle: fromConfig,
    unstable_validateParams: fromConfig } })
  const source = generateModule([input], project)
  checkSyntax(source)
  assert.equal((source.match(/^import (?:\* as )?\w+ from /gm) ?? []).length, 2, 'one eager import per unique file')
  assert.equal(source.includes('...'), false, 'config is never spread')
  assert.equal(source.includes('lazyOptions:'), false)
  assert.equal(source.includes('routeConfig:'), false)
  await withGenerated(source, {
    [toImportId(loaderFile, project)]: 'export default () => "file-loader"',
    [toImportId(file, project)]: 'export default { loader: () => "config-loader", action: () => "action", middleware: [() => "mw"], handle: { from: "config" }, unstable_validateParams: { id: /^\\d+$/ }, lazyOptions: { loader: true }, path: "not-spread" }',
  }, module => {
    const emitted = module.routes[0]
    assert.equal(emitted.loader(), 'file-loader')
    assert.equal(emitted.action(), 'action')
    assert.equal(emitted.middleware[0](), 'mw')
    assert.deepEqual(emitted.handle, { from: 'config' })
    assert.equal(emitted.unstable_validateParams.id.test('42'), true)
    assert.equal(emitted.unstable_validateParams.id.test('no'), false)
    assert.equal(Object.hasOwn(emitted, 'lazy'), false)
    assert.equal(Object.hasOwn(emitted, 'lazyOptions'), false)
    assert.equal(emitted.path, 'test')
  })
})

test('codegen: rejects invalid IR invariants rather than emitting malformed routes', () => {
  const cases: [string, (input: RouteIR) => void, RegExp][] = [
    ['id', input => { input.id = 42 as unknown as string }, /Route id must be a string/],
    ['path', input => { input.path = 42 as unknown as string }, /Route path must be a string/],
    ['index false', input => { input.index = false as unknown as true }, /Only index: true/],
    ['index path', input => { input.index = true }, /index route cannot have a path or children/],
    ['index children', input => { input.index = true; delete input.path; input.children = [route()] }, /index route cannot have a path or children/],
    ['caseSensitive', input => { input.caseSensitive = 'yes' as unknown as boolean }, /caseSensitive must be a boolean/],
    ['unknown source', input => { Object.assign(input.sources, { surprise: { file: '/x' } }) }, /Unknown route source surprise/],
    ['config Component', input => { input.sources.Component = { file: '/x', from: 'route-config' } }, /Component must come from a page or layout/],
    ['empty source', input => { input.sources.loader = { file: '' } }, /Route source has no file/],
    ['cycle', input => { input.children = [input] }, /Route tree contains a cycle/],
  ]
  for (const [name, mutate, expected] of cases) {
    const input = route()
    mutate(input)
    assert.throws(() => generateModule([input], project), error => {
      assert.ok(error instanceof Error, name)
      assert.match(error.message, /^\[routecraft\] E500:/, name)
      assert.match(error.message, expected, name)
      return true
    })
  }
})
