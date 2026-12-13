import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin, ResolvedConfig, ViteDevServer } from 'vite'
import { CLIENT_ID, FILE_SLOTS, MANIFEST_ID, ROUTES_ID, VIRTUAL_IDS } from '../constants.js'
import { formatDiagnostics } from '../diagnostics.js'
import { createExcludeMatcher } from '../fs/glob.js'
import { isWithin, normalizeOptions, posixPath } from '../options.js'
import { createSnapshot } from '../pipeline.js'
import type { Diagnostic, NormalizedOptions, PluginSnapshot, RoutecraftOptions } from '../types.js'
import type { SnapshotReader } from './state.js'

const resolvedId = (id: string) => `\0${id}`

function failedSnapshot(options: NormalizedOptions, generation: number, cause: unknown): PluginSnapshot {
  const diagnostics: Diagnostic[] = [{
    code: 'E500', severity: 'error', message: cause instanceof Error ? cause.message : String(cause),
    absPath: options.routesFolder, relPath: '',
  }]
  const scan = { kind: 'dir' as const, absPath: options.routesFolder, name: path.basename(options.routesFolder), files: [], dirs: [] }
  return {
    generation, ok: false, diagnostics, scan, ir: null,
    esm: `throw new Error(${JSON.stringify(formatDiagnostics(diagnostics))});`,
    manifest: {
      version: 1, generation, ok: false, generatedAt: Date.now(),
      routesFolder: options.outsideRoot ? options.routesFolder : posixPath(path.relative(options.viteRoot, options.routesFolder)),
      omittedRoot: true, diagnostics,
      files: { name: scan.name, relPath: '', type: 'dir', children: [] }, routes: [],
    },
  }
}

export function createCorePlugin(user: RoutecraftOptions): { plugin: Plugin; state: SnapshotReader } {
  let options: NormalizedOptions | undefined
  let config: ResolvedConfig | undefined
  let server: ViteDevServer | undefined
  let snapshot: PluginSnapshot | undefined
  let generation = 0
  let command = 'build'
  let enabled = false
  let closed = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let detach: (() => void) | undefined
  let excluded: ReturnType<typeof createExcludeMatcher> | undefined
  const configDiagnostics: Diagnostic[] = []
  const state: SnapshotReader = {
    getSnapshot: () => snapshot,
    getOptions: () => options,
    devtoolsEnabled: () => enabled && !closed,
  }

  function publish(notify: boolean): PluginSnapshot {
    if (!options) throw new Error('[routecraft] Options have not been resolved')
    const nextGeneration = ++generation
    let next: PluginSnapshot
    try { next = createSnapshot(options, nextGeneration) }
    catch (cause) { next = failedSnapshot(options, nextGeneration, cause) }
    if (configDiagnostics.length) {
      const diagnostics = [...configDiagnostics, ...next.diagnostics]
      next = { ...next, diagnostics, manifest: { ...next.manifest, diagnostics } }
    }
    if (!next.ok) {
      next = { ...next, ir: null, esm: `throw new Error(${JSON.stringify(formatDiagnostics(next.diagnostics))});`,
        manifest: { ...next.manifest, ok: false, routes: [] } }
    }
    // Publication is atomic. All consumers below read this exact generation.
    snapshot = next
    if (notify && server && !closed) {
      for (const id of VIRTUAL_IDS) {
        const module = server.moduleGraph.getModuleById(resolvedId(id))
        if (module) server.moduleGraph.invalidateModule(module)
      }
      const errors = next.diagnostics.filter(item => item.severity === 'error')
      const warnings = next.diagnostics.filter(item => item.severity === 'warning')
      if (errors.length) {
        const error = new Error(formatDiagnostics(errors))
        server.ssrFixStacktrace(error)
        config?.logger.error(error.message)
      }
      if (warnings.length) config?.logger.warn(formatDiagnostics(warnings))
      server.ws.send({ type: 'custom', event: 'routecraft:tree-update', data: { generation: next.generation } })
      server.ws.send({ type: 'full-reload', path: '*' })
    }
    return next
  }

  function relevant(file: string, directory: boolean): boolean {
    if (!options || !isWithin(options.routesFolder, file)) return false
    const rel = posixPath(path.relative(options.routesFolder, file))
    if (!rel) return true
    const segments = rel.split('/')
    if (segments.some(segment => segment.startsWith('.'))) return false
    for (let index = 1; index <= segments.length; index++) {
      if (excluded?.(segments.slice(0, index).join('/'), index < segments.length || directory)) return false
    }
    return directory || Object.hasOwn(FILE_SLOTS, path.basename(file))
  }

  function schedule(): void {
    if (closed) return
    if (timer) clearTimeout(timer)
    // Chokidar suppresses repeat change events on the same file for 50 ms.
    // Read after that window so a coalesced final edit is included in the snapshot.
    timer = setTimeout(() => { timer = undefined; if (!closed) publish(true) }, 75)
  }

  function onFile(event: string, file: string): void {
    const directory = event === 'addDir' || event === 'unlinkDir'
    if (!['add', 'unlink', 'change', 'addDir', 'unlinkDir'].includes(event)) return
    if (event === 'change' && path.basename(file) !== 'route.ts') return
    if (relevant(file, directory)) schedule()
  }

  function cleanup(): void {
    closed = true
    if (timer) clearTimeout(timer)
    timer = undefined
    detach?.()
    detach = undefined
    server = undefined
    snapshot = undefined
  }

  const plugin: Plugin = {
    name: 'routecraft', enforce: 'pre',
    async config(raw, env) {
      command = env.command
      options = normalizeOptions(user, posixPath(path.resolve(raw.root ?? process.cwd())))
      if (command !== 'serve' || !options.outsideRoot) return
      // Keep Vite a peer/type dependency; only load its helper inside Vite's config lifecycle.
      const { searchForWorkspaceRoot } = await import('vite')
      const allow = raw.server?.fs?.allow ?? [searchForWorkspaceRoot(process.cwd())]
      return { server: { fs: { allow: [...new Set([...allow, options.routesFolder])] } } }
    },
    configResolved(resolved) {
      config = resolved
      command = resolved.command
      const root = posixPath(path.resolve(resolved.root))
      const previewRoot = options?.viteRoot
      options = normalizeOptions(user, root)
      configDiagnostics.length = 0
      if (previewRoot && previewRoot !== root) configDiagnostics.push({
        code: 'W013', severity: 'warning', message: 'Vite root changed; routesFolder was recalculated from the final root.',
        absPath: options.routesFolder,
      })
      if (command === 'serve' && options.outsideRoot &&
        !resolved.server.fs.allow.some(parent => isWithin(posixPath(path.resolve(root, parent)), options!.routesFolder))) {
        configDiagnostics.push({ code: 'W014', severity: 'warning',
          message: 'The routes folder is outside server.fs.allow; add its absolute path to server.fs.allow.', absPath: options.routesFolder })
      }
      excluded = createExcludeMatcher(options.exclude, undefined, options.routesFolder)
      enabled = command === 'serve' && !resolved.isProduction && resolved.mode !== 'production' && options.devtools
      closed = false
    },
    buildStart() {
      const next = command === 'serve' && snapshot ? snapshot : publish(false)
      const warnings = next.diagnostics.filter(item => item.severity === 'warning')
      if (warnings.length) this.warn(formatDiagnostics(warnings))
      if (!next.ok) {
        const message = formatDiagnostics(next.diagnostics)
        if (command === 'build') this.error(message)
        const error = new Error(message)
        server?.ssrFixStacktrace(error)
        config?.logger.error(error.message)
      }
    },
    configureServer(devServer) {
      server = devServer
      closed = false
      if (!options) return
      // 独立面板可能先于应用模块被请求，首次快照仍由核心插件统一发布。
      if (!snapshot) publish(false)
      const watchedFolder = options.routesFolder
      devServer.watcher.add(watchedFolder)
      devServer.watcher.on('all', onFile)
      const onClose = () => cleanup()
      devServer.httpServer?.once('close', onClose)
      detach = () => {
        devServer.watcher.off('all', onFile)
        devServer.httpServer?.off('close', onClose)
        void devServer.watcher.unwatch(watchedFolder)
      }
    },
    async resolveId(source) {
      if (source === CLIENT_ID || source === resolvedId(CLIENT_ID)) return null
      if (VIRTUAL_IDS.some(id => source === id || source === resolvedId(id))) {
        const publicId = source.startsWith('\0') ? source.slice(1) : source
        return resolvedId(publicId)
      }
      if (source.startsWith('file:')) {
        // Generated outside-root imports use file: URLs; Vite/Rollup do not resolve them uniformly.
        const absolute = fileURLToPath(source)
        return await this.resolve(absolute, undefined, { skipSelf: true }) ?? posixPath(absolute)
      }
      return null
    },
    load(id) {
      if (![resolvedId(ROUTES_ID), resolvedId('virtual:routecraft/routes'), resolvedId(MANIFEST_ID)].includes(id)) return null
      if (!snapshot) throw new Error('[routecraft] Snapshot is unavailable before buildStart')
      if (id === resolvedId(MANIFEST_ID)) {
        return `export const manifest = ${JSON.stringify(snapshot.manifest)}; export default manifest;`
      }
      return snapshot.esm
    },
    handleHotUpdate(context) {
      if (path.basename(context.file) === 'route.ts' && relevant(context.file, false)) {
        schedule()
        // The watcher queue owns this update and sends a full reload after publication.
        return []
      }
    },
    closeBundle() { cleanup() },
  }
  return { plugin, state }
}
