import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const artifacts = path.join(root, '.cache/release')
const cache = path.join(root, '.cache/npm')
const npmCli = process.env.npm_execpath
assert.ok(npmCli && path.basename(npmCli).startsWith('npm'), '请通过 npm run check:artifact 运行。')
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
await mkdir(artifacts, { recursive: true })

function npm(args, cwd) {
  const result = spawnSync(process.execPath, [npmCli, ...args, '--cache', cache], {
    cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, npm_config_update_notifier: 'false' },
    timeout: 300_000,
  })
  if (result.error || result.status !== 0) {
    process.stdout.write(result.stdout ?? '')
    process.stderr.write(result.stderr ?? '')
    throw result.error ?? new Error(`npm ${args.join(' ')} 失败，退出码 ${result.status}`)
  }
  return result.stdout
}

// 正常执行 prepack；不允许用跳过生命周期的压缩包代替发布产物。
const packed = npm(['pack', '--json', '--pack-destination', artifacts], root)
const json = packed.match(/^\[\s*\{[\s\S]*\}\s*\]\s*$/m)
assert.ok(json, `无法解析 npm pack 的产物信息：${packed}`)
const [artifact] = JSON.parse(json[0])
assert.equal(artifact.name, pkg.name)
assert.equal(artifact.version, pkg.version)
const files = new Set(artifact.files.map(file => file.path))
for (const required of ['package.json', 'dist/index.js', 'dist/index.d.ts',
  'dist/route-config/define.js', 'dist/route-config/define.d.ts', 'virtual.d.ts',
  'README.md', 'CHANGELOG.md', 'LICENSE', 'skill/SKILL.md']) {
  assert.ok(files.has(required), `压缩包缺少 ${required}`)
}
for (const file of files) {
  assert.ok(!/^(?:src|test|docs|node_modules|\.cache|\.github)\//.test(file), `压缩包包含非发布文件：${file}`)
}
const tarball = path.join(artifacts, artifact.filename)
const consumer = await mkdtemp(path.join(tmpdir(), 'routecraft-consumer-'))
console.log(`发布产物：${tarball}\n独立消费方：${consumer}`)

// 使用本轮仓库验收的精确依赖版本，但通过正常安装获取，绝不链接仓库依赖。
const dependencies = { [pkg.name]: `file:${tarball}` }
for (const name of ['vite', 'react', 'react-dom', 'react-router', 'typescript',
  '@types/node', '@types/react', '@types/react-dom']) {
  const installed = JSON.parse(await readFile(path.join(root, 'node_modules', name, 'package.json'), 'utf8'))
  dependencies[name] = installed.version
}
const fixture = {
  'package.json': JSON.stringify({ private: true, type: 'module', dependencies,
    scripts: { verify: 'tsc --noEmit && node verify.mjs' } }, null, 2),
  'tsconfig.json': JSON.stringify({ compilerOptions: {
    target: 'ES2022', module: 'NodeNext', moduleResolution: 'NodeNext',
    lib: ['ES2022', 'DOM', 'DOM.Iterable'], strict: true, skipLibCheck: false,
    noEmit: true, types: ['node', 'react'],
  }, include: ['consumer.ts'] }, null, 2),
  'consumer.ts': await readFile(path.join(root, 'test/types/consumer.ts'), 'utf8'),
  'index.html': '<!doctype html><html><body><div id="app"></div><script type="module" src="/src/main.ts"></script></body></html>',
  'src/routes/index/page.tsx': 'export default function Page() { return null }\n',
  'src/routes/index/loader.ts': 'export default () => ({ artifact: "routecraft" })\n',
  'src/main.ts': `import { createMemoryRouter } from 'react-router'
import { routes } from 'virtual:routecraft'
export const router = createMemoryRouter(routes)
`,
  'verify.mjs': `import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'vite'
import routecraft from 'routecraft'
import { defineRoute } from 'routecraft/route'

assert.equal(typeof routecraft, 'function')
const config = { id: 'artifact-consumer', lazyOptions: { loader: true } }
assert.equal(defineRoute(config), config)
const root = process.cwd()
const base = { root, configFile: false, plugins: [routecraft({ devtools: false })] }
await build({ ...base, build: { outDir: 'dist', minify: false } })
const assets = await readdir(path.join(root, 'dist/assets'))
assert.ok(assets.some(file => file.endsWith('.js')), '缺少消费方 JavaScript 产物')
for (const file of assets.filter(file => file.endsWith('.js'))) {
  const source = await readFile(path.join(root, 'dist/assets', file), 'utf8')
  assert.ok(!/(?:from\\s*|import\\s*\\(?\\s*)['"]virtual:routecraft/.test(source), '生产产物含未解析虚拟导入')
}
await build({ ...base, plugins: [routecraft({ devtools: false })],
  build: { ssr: 'src/main.ts', outDir: 'ssr', minify: false } })
const { router } = await import(pathToFileURL(path.join(root, 'ssr/main.js')).href)
try {
  await router.navigate('/')
  assert.equal(router.state.errors, null)
  assert.ok(Object.values(router.state.loaderData).some(data => data?.artifact === 'routecraft'),
    '发布包生成的 lazy loader 未在消费方实际运行')
} finally {
  router.dispose()
}
console.log('独立消费方入口、类型、生产构建及路由运行验收通过。')
`,
}
try {
  for (const [name, source] of Object.entries(fixture)) {
    const file = path.join(consumer, name)
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, source)
  }
  console.log(npm(['install', '--prefer-offline', '--no-audit', '--no-fund'], consumer))
  console.log(npm(['run', 'verify'], consumer))
  await rm(consumer, { recursive: true, force: true })
  console.log(`发布压缩包验收通过：${tarball}`)
} catch (error) {
  console.error(`发布压缩包尚未通过验收；保留独立消费方供排查：${consumer}`)
  throw error
}
