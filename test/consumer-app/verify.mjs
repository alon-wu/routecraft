import assert from 'node:assert/strict'
import { readFile, readdir, realpath } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import routecraft from 'vite-plugin-routecraft'
import { defineRoute } from 'vite-plugin-routecraft/route'

assert.equal(typeof routecraft, 'function')
const config = { id: 'book-detail', lazyOptions: { loader: true } }
assert.equal(defineRoute(config), config)
const installed = await realpath(fileURLToPath(import.meta.resolve('vite-plugin-routecraft/package.json')))
assert.equal(installed, path.join(await realpath('.'), 'node_modules', 'vite-plugin-routecraft', 'package.json'),
  '插件必须来自消费方的 node_modules，不能链接回源码仓库')

const assets = (await readdir('dist/assets')).filter(file => file.endsWith('.js'))
assert.ok(assets.length > 0, '缺少浏览器构建产物')
for (const file of assets) {
  const source = await readFile(path.join('dist/assets', file), 'utf8')
  assert.doesNotMatch(source, /(?:from\s*|import\s*\(?\s*)['"]virtual:routecraft/)
}
await build({ build: { ssr: 'src/memory-router.ts', outDir: 'ssr' } })
const { router } = await import('./ssr/memory-router.js')
try {
  await router.navigate('/books/7')
  assert.equal(router.state.errors, null)
  assert.deepEqual(router.state.loaderData['book-detail'], { title: '书籍 7' })
} finally {
  router.dispose()
}
console.log('通过：发布包入口、虚拟模块、类型、客户端 / SSR 构建和动态路由 lazy loader。')
