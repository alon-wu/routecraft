import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cp, copyFile, mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const artifacts = path.join(root, '.cache/release')
const npmCli = process.env.npm_execpath
assert.ok(npmCli && path.basename(npmCli).startsWith('npm'), '请通过 npm run 运行。')
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
const prepare = process.argv.includes('--prepare')
const pages = process.argv.includes('--pages')
const browser = process.argv.includes('--browser') || process.env.ROUTECRAFT_BROWSER === '1'
await mkdir(artifacts, { recursive: true })

function npm(args, cwd) {
  const result = spawnSync(process.execPath, [npmCli, '--cache', path.join(root, '.cache/npm'), ...args], {
    cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, npm_config_update_notifier: 'false' }, timeout: 300_000,
  })
  if (result.error || result.status !== 0) {
    process.stdout.write(result.stdout ?? '')
    process.stderr.write(result.stderr ?? '')
    throw result.error ?? new Error(`npm ${args.join(' ')} 失败，退出码 ${result.status}`)
  }
  return result.stdout
}

// Pack with prepack enabled, exactly as for publishing, but never publish.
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
console.log(`检查了压缩包内 ${files.size} 个文件，无 test/ 内容。\n发布产物：${tarball}\n独立消费方：${consumer}`)
try {
  await cp(path.join(root, 'test/consumer-app'), consumer, { recursive: true,
    filter: source => !['node_modules', 'dist', 'ssr', 'plugin-under-test.tgz'].includes(path.basename(source)) })
  await copyFile(tarball, path.join(consumer, 'plugin-under-test.tgz'))
  await copyFile(path.join(root, 'test/types/consumer.ts'), path.join(consumer, 'consumer-contract.ts'))
  console.log(npm(['install', '--prefer-offline', '--no-audit', '--no-fund'], consumer))
  if (prepare) {
    console.log(`可手动启动：\n  cd "${consumer}"\n  npm run dev`)
  } else if (pages) {
    console.log(npm(['run', 'build:pages'], consumer))
    const dest = path.join(root, 'docs/site/public/demo')
    await rm(dest, { recursive: true, force: true })
    await cp(path.join(consumer, 'dist'), dest, { recursive: true })
    await rm(consumer, { recursive: true, force: true })
  } else {
    console.log(npm(['run', 'verify'], consumer))
    if (browser) console.log(npm(['run', 'browser'], consumer))
    await rm(consumer, { recursive: true, force: true })
    console.log(`消费方验收通过：${tarball}`)
  }
} catch (error) {
  console.error(`验收失败；保留独立消费方供排查：${consumer}`)
  throw error
}
