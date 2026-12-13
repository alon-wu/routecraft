import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer, preview } from 'vite'

// Verify what a real user sees, once through the dev server and again from dist/.
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const mode of ['dev', 'preview']) {
    const bind = { host: '127.0.0.1', port: 0 }
    const server = mode === 'dev' ? await createServer({ server: bind }) : await preview({ preview: bind })
    try {
      if (mode === 'dev') await server.listen()
      const origin = `http://127.0.0.1:${server.httpServer.address().port}`
      const page = await browser.newPage({ baseURL: origin })
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      try {
        await page.goto('/')
        const enter = async (url, heading) => {
          await page.getByRole('link', { name: `体验 ${url} →`, exact: true }).click()
          await page.getByRole('heading', { name: heading, exact: true }).waitFor()
          assert.equal(new URL(page.url()).pathname, url)
        }
        const home = () => page.getByRole('link', { name: '← 所有实验' }).click()
        await enter('/about', '固定地址'); await home()
        await enter('/desk', '工作台概览')
        await page.getByRole('link', { name: '设置', exact: true }).click()
        await page.getByRole('heading', { name: '工作台设置' }).waitFor()
        await page.getByText('desk/layout.tsx · 共享工作台').waitFor(); await home()
        await enter('/login', '账号入口')
        assert.match(await page.locator('.trail').innerText(), /account/)
        await home()
        await enter('/files/notes/2026/plan', '多层文件路径')
        assert.equal(await page.locator('output').innerText(), 'notes/2026/plan')
        await page.getByRole('link', { name: '换成照片目录 →' }).click()
        await page.getByText('photos/trip', { exact: true }).waitFor(); await home()
        await enter('/not-a-page', '没有匹配的页面'); await home()
        await enter('/books/missing', '这本书不存在')
        assert.match(await page.getByRole('alert').innerText(), /404/)
        await home()
        await enter('/books/42', '书籍 42')
        await page.getByRole('link', { name: '换到书籍 7' }).click()
        await page.getByRole('heading', { name: '书籍 7' }).waitFor()
        await page.getByRole('link', { name: '换到书籍 42' }).click()
        await page.getByRole('heading', { name: '书籍 42' }).waitFor()
        assert.equal(new URL(page.url()).pathname, '/books/42')
        await page.getByLabel('读书笔记').fill('浏览器验收')
        await page.getByRole('button', { name: '保存' }).click()
        await page.getByText('已保存 42：浏览器验收', { exact: true }).waitFor()
        await page.reload()
        await page.getByRole('heading', { name: '书籍 42' }).waitFor()
        const api = await page.request.get('/__routecraft/api/manifest', { headers: { Accept: 'application/json' } })
        if (mode === 'dev') {
          assert.equal(api.status(), 200)
          assert.equal((await api.json()).ok, true)
        } else {
          // A SPA fallback may return index.html; it must not expose the JSON API.
          assert.doesNotMatch(api.headers()['content-type'] ?? '', /application\/json/)
        }
        assert.deepEqual(errors, [], '浏览器出现未处理的运行错误')
        console.log(`通过 Chrome (${mode})：首页、链接导航、动态参数、lazy loader、表单 action、深链刷新、Devtools API。`)
      } finally { await page.close() }
    } finally { await server.close() }
  }
} finally { await browser.close() }
