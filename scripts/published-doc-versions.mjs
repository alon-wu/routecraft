import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

// Only deploy versions that have both an npm release and a matching source tag.
export function publishedDocVersions(tags, metadata) {
  const { versions, time } = metadata
  if (!versions || !time) throw new Error('npm metadata is missing versions or publication dates')
  return tags.filter(tag => /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(tag))
    .map(tag => tag.slice(1))
    .filter(version => Object.hasOwn(versions, version) && Number.isFinite(Date.parse(time[version])))
    .sort((a, b) => Date.parse(time[b]) - Date.parse(time[a]))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const tags = execFileSync('git', ['tag', '--list', 'v*'], { encoding: 'utf8' }).trim().split('\n').filter(Boolean)
  if (tags.length) {
    const { name } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
    const response = await fetch(`https://registry.npmjs.org/${encodeURIComponent(name)}`, {
      signal: AbortSignal.timeout(30_000),
    })
    // Fail this build rather than replace a working release site with a preview on a registry error.
    if (response.ok) {
      console.log(publishedDocVersions(tags, await response.json()).join(','))
    } else if (response.status !== 404) {
      throw new Error(`npm registry returned ${response.status} for ${name}`)
    }
  }
}
