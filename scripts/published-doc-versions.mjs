import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

// Only deploy versions that have both an npm release and a matching source tag.
export function publishedDocVersions(tags, metadata) {
  const { versions, time } = metadata
  if (!versions || !time) throw new Error('npm metadata is missing versions or publication dates')
  // npm staged publishing can leave a temporary stub in the packument.
  // It is not a package release, even if it has a timestamp and tarball.
  const published = Object.keys(versions).filter(version => versions[version].stub !== true)
  for (const version of published) {
    if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version) ||
        !tags.includes(`v${version}`) || !Number.isFinite(Date.parse(time[version]))) {
      throw new Error(`无法部署 npm 版本 ${version}：请确认 v${version} 标签与 npm 发布时间。`)
    }
  }
  return published.sort((a, b) => Date.parse(time[b]) - Date.parse(time[a]))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const tags = execFileSync('git', ['tag', '--list', 'v*'], { encoding: 'utf8' }).trim().split('\n').filter(Boolean)
  const { name } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const response = await fetch(`https://registry.npmjs.org/${encodeURIComponent(name)}`, {
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) throw new Error(`npm registry returned ${response.status} for ${name}`)
  console.log(publishedDocVersions(tags, await response.json()).join(','))
}
