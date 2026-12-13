import * as fs from 'node:fs'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer, type InlineConfig, type ViteDevServer } from 'vite'
import routecraft from '../src/index.js'
import type { ManifestRouteNode, RoutecraftManifest, RoutecraftOptions } from '../src/types.js'
import { type Fixture, writeFiles } from './helpers.js'

export const ROUTES = 'virtual:routecraft'
export const MANIFEST = 'virtual:routecraft/manifest'

export function application(fixture: Fixture): void {
  writeFiles(fixture.root, {
    'index.html': '<!doctype html><html><body><div id="app"></div><script type="module" src="/main.ts"></script></body></html>',
    'main.ts': 'import routes from "virtual:routecraft"; import manifest from "virtual:routecraft/manifest"; globalThis.__routecraftTest = { routes, manifest };',
  })
}

export async function withServer<T>(fixture: Fixture, options: RoutecraftOptions, config: InlineConfig, run: (server: ViteDevServer, origin: string) => Promise<T>): Promise<T> {
  let server: ViteDevServer | undefined
  try {
    server = await createServer({
      root: fixture.root, configFile: false, logLevel: 'silent', clearScreen: false,
      cacheDir: path.join(fixture.directory, '.vite-cache'),
      optimizeDeps: { noDiscovery: true, include: [] },
      ...config,
      plugins: [routecraft(options), ...(config.plugins ?? [])],
      server: { host: '127.0.0.1', port: 0, strictPort: false, ...config.server },
    })
    await server.listen()
    const address = server.httpServer!.address()
    if (!address || typeof address === 'string') throw new Error('Expected a temporary TCP Vite server')
    return await run(server, `http://127.0.0.1:${address.port}`)
  } finally { await server?.close() }
}

export async function manifest(server: ViteDevServer): Promise<RoutecraftManifest> {
  const module = await server.ssrLoadModule(MANIFEST)
  if (module.manifest !== module.default) throw new Error('Manifest named/default exports differ')
  return module.default as RoutecraftManifest
}

export function manifestIds(routes: ManifestRouteNode[]): string[] {
  return routes.flatMap(route => [route.id, ...manifestIds(route.children)])
}

export function runtimeIds(routes: any[]): string[] {
  return routes.flatMap(route => [route.id, ...runtimeIds(route.children ?? [])])
}

export async function waitManifest(server: ViteDevServer, predicate: (value: RoutecraftManifest) => boolean, message: string): Promise<RoutecraftManifest> {
  const deadline = Date.now() + 12_000
  let last: RoutecraftManifest | undefined
  while (Date.now() < deadline) {
    last = await manifest(server)
    if (predicate(last)) return last
    await delay(40)
  }
  throw new Error(`${message}; last manifest: ${JSON.stringify(last)}`)
}

export async function watcherReady(server: ViteDevServer, folder: string): Promise<void> {
  const deadline = Date.now() + 5_000
  while (Date.now() < deadline) {
    if (Object.keys(server.watcher.getWatched()).some(dir => path.resolve(dir) === path.resolve(folder))) {
      await delay(100)
      return
    }
    await delay(25)
  }
  throw new Error(`Vite watcher did not watch ${folder}`)
}

export function outputText(output: unknown): string {
  const results = Array.isArray(output) ? output : [output]
  return results.flatMap((result: any) => {
    if (!result || !Array.isArray(result.output)) throw new Error('Expected actual Vite/Rollup output')
    return result.output.map((entry: any) => entry.type === 'chunk' ? entry.code : String(entry.source))
  }).join('\n')
}

export function removeRoute(fixture: Fixture, relative: string): void {
  fs.rmSync(path.join(fixture.routes, relative), { force: true, recursive: true })
}
