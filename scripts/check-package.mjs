import assert from 'node:assert/strict'
import { readFile, access, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
await access(path.join(root, 'pnpm-lock.yaml')).catch(() => {
  throw new Error('缺少 pnpm-lock.yaml：安装并锁定已验收的依赖版本后才能发布。')
})
assert.equal(pkg.private, undefined, '发布包不能设置 private')
assert.equal(pkg.type, 'module')
assert.equal(pkg.license, 'MIT')
assert.equal(pkg.peerDependencies['react-router'], '^8.0.0')
for (const entry of ['.', './route', './virtual']) {
  assert.ok(pkg.exports[entry], `缺少导出 ${entry}`)
  for (const target of Object.values(pkg.exports[entry])) {
    assert.ok(target.startsWith('./'), '导出目标必须是包内相对路径')
    await access(path.join(root, target))
  }
}
for (const file of ['README.md', 'CHANGELOG.md', 'LICENSE', 'skill/SKILL.md']) {
  assert.ok((await readFile(path.join(root, file), 'utf8')).trim(), `${file} 不能为空`)
}
for (const directory of ['src', 'test', 'docs', '.cache', 'node_modules']) {
  assert.ok(!pkg.files.includes(directory), `发布清单不应包含 ${directory}`)
}
const index = await readFile(path.join(root, 'dist/index.js'), 'utf8')
assert.ok(index.includes('export default'), '缺少插件默认导出')
const seen = new Set()
async function visit(file) {
  if (seen.has(file)) return
  seen.add(file)
  const source = await readFile(file, 'utf8')
  // 插件输出保留相对 ESM 引用；逐个检查真实发布文件，防止漏编译模块。
  const imports = source.matchAll(/(?:from\s*|import\s*\()(['"])(\.[^'"]+)\1/g)
  for (const [, , specifier] of imports) {
    const target = path.resolve(path.dirname(file), specifier)
    assert.ok(target.startsWith(path.join(root, 'dist') + path.sep), `发布引用越界：${specifier}`)
    await access(target)
    if (target.endsWith('.js') || target.endsWith('.d.ts')) await visit(target)
  }
}
async function walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name)
    if (entry.isDirectory()) await walk(file)
    else if (entry.name.endsWith('.js') || entry.name.endsWith('.d.ts')) await visit(file)
  }
}
await walk(path.join(root, 'dist'))
console.log(`发布包契约检查通过：${seen.size} 个 JavaScript / 类型文件。`)
