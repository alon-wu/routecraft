import assert from 'node:assert/strict'
import test from 'node:test'
import { publishedDocVersions } from './published-doc-versions.mjs'

const metadata = {
  versions: { '1.0.0': {}, '1.1.0-beta.1': {} },
  time: { '1.0.0': '2026-01-01', '1.1.0-beta.1': '2026-02-01' },
}
test('orders matching releases by npm publish date, including betas', () => {
  assert.deepEqual(publishedDocVersions(['v1.0.0', 'v3.0.0', 'v1.1.0-beta.1'], metadata),
    ['1.1.0-beta.1', '1.0.0'])
})
test('does not require a stable release, and never selects an unpublished tag', () => {
  const beta = { ...metadata, versions: { '1.1.0-beta.1': {} } }
  assert.deepEqual(publishedDocVersions(['main', 'v1.1.0-beta.1', 'v2.0.0'], beta), ['1.1.0-beta.1'])
  assert.deepEqual(publishedDocVersions(['main', 'v3.0.0'], { versions: {}, time: {} }), [])
})
test('refuses to silently omit a published version without a tag', () => {
  assert.throws(() => publishedDocVersions(['v1.0.0'], metadata), /v1\.1\.0-beta\.1/)
})
