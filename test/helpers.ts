import * as fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import type { PluginSnapshot, RouteIR, RoutecraftOptions } from '../src/types.js'
import { normalizeOptions, posixPath } from '../src/options.js'
import { createSnapshot } from '../src/pipeline.js'

export const PAGE = 'export default function Page() { return null }\n'
export type Files = Record<string, string>

export interface Fixture {
  directory: string
  root: string
  routes: string
  write(files: Files, directory?: string): void
  snapshot(options?: RoutecraftOptions, generation?: number): PluginSnapshot
}

export function writeFiles(directory: string, files: Files): void {
  for (const [relative, contents] of Object.entries(files)) {
    const file = path.join(directory, relative)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, contents)
  }
}

export async function withFixture<T>(files: Files, run: (fixture: Fixture) => T | Promise<T>): Promise<T> {
  // 与 Vite 使用同一真实路径，包括 macOS 临时目录链接和 Windows 8.3 短路径。
  const directory = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'routecraft-test-')))
  const root = path.join(directory, 'app')
  const routes = path.join(root, 'src/routes')
  try {
    fs.mkdirSync(root, { recursive: true })
    writeFiles(routes, files)
    return await run({
      directory, root, routes,
      write: (next, target = routes) => writeFiles(target, next),
      snapshot: (options = {}, generation = 1) => createSnapshot(normalizeOptions(options, root), generation),
    })
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
}

export function flatten(routes: RouteIR[]): RouteIR[] {
  return routes.flatMap(route => [route, ...flatten(route.children)])
}

export function codes(snapshot: Pick<PluginSnapshot, 'diagnostics'>): string[] {
  return snapshot.diagnostics.map(item => item.code)
}

export function caseSensitiveFilesystem(): boolean {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'routecraft-case-'))
  try {
    fs.writeFileSync(path.join(directory, 'probe'), '')
    return !fs.existsSync(path.join(directory, 'PROBE'))
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
}

export const hasCaseSensitiveFilesystem = caseSensitiveFilesystem()
export const supportsSymlinks = process.platform !== 'win32'

/** Execute generated ESM, replacing only import specifiers with fixture module data URLs. */
export async function loadGenerated(code: string, root: string): Promise<Record<string, any>> {
  const source = ts.createSourceFile('generated.mjs', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
  const edits: { start: number; end: number; text: string }[] = []
  function visit(node: ts.Node): void {
    if (ts.isStringLiteral(node)) {
      const parent = node.parent
      const imported = (ts.isImportDeclaration(parent) && parent.moduleSpecifier === node) ||
        (ts.isCallExpression(parent) && parent.expression.kind === ts.SyntaxKind.ImportKeyword && parent.arguments[0] === node)
      if (imported) {
        const absolute = node.text.startsWith('file:') ? fileURLToPath(node.text)
          : node.text.startsWith('/@fs/') ? node.text.slice('/@fs/'.length)
            : path.join(root, node.text.replace(/^\//, ''))
        const contents = fs.readFileSync(absolute, 'utf8')
        edits.push({ start: node.getStart(source), end: node.end,
          text: JSON.stringify(`data:text/javascript;base64,${Buffer.from(contents).toString('base64')}`) })
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  for (const edit of edits.sort((a, b) => b.start - a.start)) code = code.slice(0, edit.start) + edit.text + code.slice(edit.end)
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
}

export function normalizedCode(code: string, root: string): string {
  return code.split(posixPath(root)).join('{ROOT}').replace(/\r\n/g, '\n')
}
