// Run from an installed consumer: npm run pages:smoke -- https://host/project/
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
const docs = new URL(process.argv[2])
const demo = new URL('demo/', docs)
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ locale: 'zh-CN' })
  await page.goto(docs.href)
  const link = page.getByRole('link', { name: '打开路由实验室 ↗' })
  assert.equal(new URL(await link.getAttribute('href'), docs).href, demo.href)
  const [lab] = await Promise.all([page.waitForEvent('popup'), link.click()])
  await lab.getByRole('link', { name: '体验 /desk →', exact: true }).click()
  await lab.getByRole('link', { name: '设置', exact: true }).click()
  await lab.getByRole('heading', { name: '工作台设置' }).waitFor()
  assert.equal(lab.url(), `${demo.href}#/desk/settings`)
  await lab.reload()
  await lab.getByRole('heading', { name: '工作台设置' }).waitFor()
  await lab.getByRole('link', { name: '返回使用文档 ↗' }).click()
  await lab.getByRole('link', { name: '打开路由实验室 ↗' }).waitFor()
  console.log(`浏览器实测：${docs.href} → 演示 → 工作台设置 → 深链刷新 → 返回文档。`)
} finally { await browser.close() }
