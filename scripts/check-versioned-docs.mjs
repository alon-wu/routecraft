import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const [dist, list] = process.argv.slice(2)
const versions = list.split(',')
assert.deepEqual(readdirSync(path.join(dist, 'v')).sort(), [...versions].sort())
assert.ok(!existsSync(path.join(dist, 'main')), 'Pages 不应包含分支预览')

for (const [dir, version] of [
  [dist, versions[0]],
  ...versions.map(v => [path.join(dist, 'v', v), v]),
]) {
  const html = readFileSync(path.join(dir, 'index.html'), 'utf8')
  const picker = html.match(/<select\b[^>]*aria-label="文档版本"[^>]*>([\s\S]*?)<\/select>/)?.[1]
  assert.ok(picker, `${dir}: 缺少版本菜单`)
  const options = [...picker.matchAll(/<option\b([^>]*)>/g)].map(([, attrs]) => ({
    version: attrs.match(/\bvalue="([^"]+)"/)?.[1],
    selected: /\bselected\b/.test(attrs),
  }))
  assert.deepEqual(options.map(option => option.version), versions, `${dir}: 菜单必须与 npm 发布版本一致`)
  assert.deepEqual(options.filter(option => option.selected).map(option => option.version), [version])
  assert.ok(existsSync(path.join(dir, 'demo/index.html')), `${dir}: 缺少版本演示`)
}
