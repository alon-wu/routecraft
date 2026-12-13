import path from 'node:path'
import { FILE_SLOTS } from './constants.js'
import { generateModule } from './codegen/module.js'
import { formatDiagnostics } from './diagnostics.js'
import { scanDirectory } from './fs/scan.js'
import { buildIR } from './ir/build.js'
import { parseDirName } from './parse/dir-name.js'
import { parseTree } from './parse/tree.js'
import { inspectRouteConfigs } from './route-config/inspect.js'
import { detectPathConflicts } from './validate/path-conflict.js'
import { validateTree } from './validate/rules.js'
import type { Diagnostic, FsDir, ManifestFileNode, ManifestRouteNode, NormalizedOptions, PluginSnapshot, RouteIR } from './types.js'

function fileTree(directory: FsDir, root: string, isRoot = false): ManifestFileNode {
  const parsed = isRoot ? { kind: 'root' as const } : parseDirName(directory.name)
  const relPath = path.posix.relative(root, directory.absPath)
  return {
    name: directory.name, relPath, type: 'dir', scanKind: directory.kind,
    ...(parsed ? { kind: parsed.kind } : { invalid: true }),
    ...(directory.kind === 'excluded' ? { excluded: true } : {}),
    ...(directory.kind !== 'dir' && directory.kind !== 'excluded' ? { invalid: true } : {}),
    children: [
      ...directory.files.map(file => ({ name: file.name, relPath: path.posix.join(relPath, file.name),
        type: 'file' as const, slot: FILE_SLOTS[file.name] })),
      ...directory.dirs.map(child => fileTree(child, root)),
    ],
  }
}

function routeTree(routes: RouteIR[], root: string, parent = '/'): ManifestRouteNode[] {
  return routes.map(route => {
    const urlPattern = route.path === '/' ? '/' : route.path
      ? `${parent.replace(/\/$/, '')}/${route.path}` : parent
    return {
      id: route.id, kind: route.kind, urlPattern,
      ...(route.path === undefined ? {} : { path: route.path }),
      ...(route.index ? { index: true as const } : {}),
      ...(route.caseSensitive === undefined ? {} : { caseSensitive: route.caseSensitive }),
      lazy: { ...route.lazy },
      files: Object.fromEntries(Object.entries(route.sources).map(([key, source]) =>
        [key, path.posix.relative(root, source!.file)])),
      children: routeTree(route.children, root, urlPattern),
    }
  })
}

/** 每次构建只产出一份完整快照；任何 error 都使 IR 与路由清单同时失效。 */
export function createSnapshot(options: NormalizedOptions, generation: number): PluginSnapshot {
  const diagnostics: Diagnostic[] = []
  const scan = scanDirectory(options, diagnostics)
  const parsed = parseTree(scan, diagnostics)
  validateTree(parsed, diagnostics)
  const configs = inspectRouteConfigs(parsed, diagnostics)
  const hasErrors = () => diagnostics.some(item => item.severity === 'error')
  let ir: RouteIR[] | null = null
  let esm = ''
  if (!hasErrors()) {
    ir = diagnostics.some(item => item.code === 'W001') ? [] : buildIR(parsed, configs, options, diagnostics)
    detectPathConflicts(ir, diagnostics)
    if (!hasErrors()) {
      try { esm = generateModule(ir, options.viteRoot) }
      catch (cause) {
        diagnostics.push({ code: 'E500', severity: 'error', absPath: options.routesFolder, relPath: '',
          message: cause instanceof Error ? cause.message : String(cause) })
      }
    }
  }
  const ok = !hasErrors()
  if (!ok) { ir = null; esm = `throw new Error(${JSON.stringify(formatDiagnostics(diagnostics))});` }
  const omittedRoot = !!ir?.length && ir.every(route => route.kind !== 'root')
  return {
    generation, ok, diagnostics, scan, ir, esm,
    manifest: {
      version: 1, generation, ok, generatedAt: Date.now(),
      routesFolder: options.outsideRoot ? options.routesFolder : path.posix.relative(options.viteRoot, options.routesFolder),
      omittedRoot, diagnostics, files: fileTree(scan, options.routesFolder, true),
      routes: routeTree(ir ?? [], options.routesFolder),
    },
  }
}
