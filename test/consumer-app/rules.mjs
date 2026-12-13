// Black-box tests: only the installed package, Vite and the public virtual modules.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createServer } from 'vite'
import routecraft from 'vite-plugin-routecraft'

const page = 'export default function Page() { return null }'
const cfg = value => `export default ${value}`
const cases = [
  ['R01', { 'page.tsx': page, 'Loader.ts': 'throw Error("ignored")' }, ([root]) => assert.ok(!('loader' in root))],
  ['R02', { 'not valid/page.tsx': page }, 'E101'],
  ['R03', { '(team)/page.tsx': page }, 'E201'],
  ['R04', { 'page.tsx': page, 'layout.tsx': page }, 'E202'],
  ['R05', { '[...parts]/child/page.tsx': page }, 'E203'],
  ['R06', { 'index/child/page.tsx': page }, 'E204'],
  ['R07', { 'page.tsx': page, 'Page.tsx': page }, 'E103'],
  ['R08', { 'loader.ts': 'export default () => 1', 'route.ts': cfg('{ loader: () => 2 }') }, 'E301'],
  ['R09', { 'route.ts': cfg('{ path: "manual" }') }, 'E302'],
  ['R10', { 'route.ts': 'const conf = {}; export default conf' }, 'E303'],
  ['R11', { 'route.ts': cfg('{ lazyOptions: { loader: "yes" } }') }, 'E304'],
  ['R12', { 'a/route.ts': cfg('{ id: "same" }'), 'b/route.ts': cfg('{ id: "same" }') }, 'E401'],
  ['R13', { '(one)/users/[id]/page.tsx': page, '(two)/users/[name]/page.tsx': page }, 'E402'],
  ['R14', { '(a)/index/page.tsx': page, '(b)/index/page.tsx': page }, 'E403'],
  ['R15', { '[...a]/page.tsx': page, '[...b]/page.tsx': page }, 'E404'],
  ['R16', { 'route.ts': 'const list = []; export default { middleware: list }' }, 'E305'],
  ['R17', { 'index/page.tsx': page }, ([root]) => {
    assert.equal(root.path, '/'); assert.notEqual(root.index, true); assert.equal(root.children[0].index, true)
  }],
  ['R18', { 'page.tsx': page, 'errorBoundary.tsx': page, 'hydrateFallback.tsx': page }, ([root]) => {
    for (const key of ['Component', 'ErrorBoundary', 'HydrateFallback']) assert.equal(typeof root[key], 'function')
    for (const key of ['element', 'errorElement', 'hydrateFallbackElement']) assert.ok(!(key in root))
  }],
  ['R19', { 'page.tsx': page, 'empty/helper.ts': '' }, ([root], manifest) => {
    assert.ok(!root.children?.length); assert.ok(manifest.diagnostics.some(d => d.code === 'W006'))
  }],
  ['R20', { 'route.ts': cfg('{ unknownFlag: true }') }, ([root], manifest) => {
    assert.ok(!('unknownFlag' in root)); assert.ok(manifest.diagnostics.some(d => d.code === 'W007'))
  }],
  ['R21', { 'route.ts': cfg('{ id: String(42) }') }, 'E308'],
  ['仅分组时省略根', { '(team)/desk/page.tsx': page }, ([group], manifest) => {
    assert.equal(manifest.omittedRoot, true); assert.equal(group.path, undefined); assert.equal(group.children[0].path, 'desk')
  }],
  ['先排除再校验', { '[...tail]/page.tsx': page, '[...tail]/ignored/bad name/page.tsx': page },
    ([root]) => assert.equal(root.children[0].path, '*'), { exclude: ['**/ignored/**', '**/ignored'] }],
]

let skipped = 0
for (const [rule, files, check, options] of cases) {
  const root = await mkdtemp(path.resolve('rule-'))
  const routes = path.join(root, 'src/routes')
  for (const [name, contents] of Object.entries(files)) {
    const filename = path.join(routes, name)
    await mkdir(path.dirname(filename), { recursive: true })
    await writeFile(filename, contents)
  }
  if (rule === 'R07' && (await readdir(routes)).length !== 2) {
    if (process.platform === 'linux' && process.env.CI) assert.fail('Linux CI 必须在区分大小写的磁盘上实测 R07')
    skipped++; console.log('SKIP R07：本卷不能同时创建 page.tsx 与 Page.tsx'); continue
  }
  const server = await createServer({ root, configFile: false, plugins: [routecraft(options)],
    logLevel: 'silent', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } })
  try {
    const { manifest } = await server.ssrLoadModule('virtual:routecraft/manifest')
    if (typeof check === 'string') {
      assert.equal(manifest.ok, false)
      assert.deepEqual(manifest.routes, [])
      assert.ok(manifest.diagnostics.some(d => d.code === check && d.severity === 'error'), JSON.stringify(manifest.diagnostics))
      await assert.rejects(server.ssrLoadModule('virtual:routecraft'), new RegExp(check))
    } else {
      assert.equal(manifest.ok, true, JSON.stringify(manifest.diagnostics))
      check((await server.ssrLoadModule('virtual:routecraft')).routes, manifest)
    }
  } catch (cause) { throw new Error(`消费方规则失败：${rule}`, { cause }) }
  finally { await server.close() }
}
console.log(`消费方规则矩阵：${cases.length - skipped} 通过，${skipped} 平台条件跳过。`)
