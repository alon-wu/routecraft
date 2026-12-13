export type DirKind = 'root' | 'static' | 'dynamic' | 'splat' | 'group' | 'index'
export interface IdGeneratorContext {
  kind: DirKind
  relPath: string
  dirName: string
  parentId: string | null
  path?: string
  index: boolean
  isRoot: boolean
}
export type IdGenerator = (context: IdGeneratorContext) => string
export interface RoutecraftOptions {
  /** 相对 Vite root；以 / 开头仍是项目相对路径。 */
  routesFolder?: string
  exclude?: string[]
  idGenerator?: IdGenerator
  /** 只在开发服务器启用，默认 true。 */
  devtools?: boolean
}
export type LazyableKey = 'Component' | 'loader' | 'action' | 'middleware' | 'ErrorBoundary' | 'HydrateFallback' | 'shouldRevalidate' | 'handle'
export type LazyOptions = Partial<Record<LazyableKey, boolean>>
export interface Diagnostic {
  code: string
  severity: 'error' | 'warning'
  rule?: string
  message: string
  absPath?: string
  relPath?: string
  hint?: string
}
export interface NormalizedOptions {
  viteRoot: string
  routesFolder: string
  routesFolderInput: string
  exclude: readonly string[]
  idGenerator: IdGenerator
  devtools: boolean
  outsideRoot: boolean
}
export type FsDirKind = 'dir' | 'excluded' | 'outside' | 'cycle' | 'dangling'
export interface FsFile { name: string; realPath: string }
export interface FsDir {
  kind: FsDirKind
  absPath: string
  name: string
  realPath?: string
  files: FsFile[]
  dirs: FsDir[]
  ignoredNames?: string[]
}
export interface FileSlots {
  page?: string
  layout?: string
  errorBoundary?: string
  hydrateFallback?: string
  loader?: string
  action?: string
  middleware?: string
  route?: string
}
export interface ParsedDir {
  kind: DirKind
  dirName: string
  absPath: string
  relPath: string
  paramName?: string
  groupName?: string
  path?: string
  index: boolean
  files: FileSlots
  children: ParsedDir[]
}
export interface InspectedConfig {
  id?: string
  caseSensitive?: boolean
  lazyOptions: LazyOptions
  keys: string[]
  booleanHandlers?: ('loader' | 'action')[]
}
export interface RouteSource {
  file: string
  from?: 'file' | 'route-config'
  kind?: 'page' | 'layout'
}
export type SourceKey = LazyableKey | 'unstable_validateParams'
export interface RouteIR {
  id: string
  kind: DirKind
  relPath: string
  absPath: string
  path?: string
  index?: true
  caseSensitive?: boolean
  handleFrom?: 'route-config'
  sources: Partial<Record<SourceKey | 'routeConfig', RouteSource>>
  lazy: Required<LazyOptions>
  children: RouteIR[]
}
export interface ManifestFileNode {
  name: string
  relPath: string
  type: 'dir' | 'file'
  kind?: DirKind
  slot?: keyof FileSlots
  excluded?: boolean
  invalid?: boolean
  /** 保留扫描 stub 的原因，供面板展示。 */
  scanKind?: FsDirKind
  children?: ManifestFileNode[]
}
export interface ManifestRouteNode {
  id: string
  kind: DirKind
  path?: string
  index?: true
  urlPattern: string
  caseSensitive?: boolean
  lazy: LazyOptions
  files: Partial<Record<string, string>>
  children: ManifestRouteNode[]
}
export interface RoutecraftManifest {
  version: 1
  generation: number
  ok: boolean
  generatedAt: number
  routesFolder: string
  omittedRoot: boolean
  diagnostics: Diagnostic[]
  files: ManifestFileNode
  routes: ManifestRouteNode[]
  handlePreview?: never
}
export interface PluginSnapshot {
  generation: number
  ok: boolean
  diagnostics: Diagnostic[]
  scan: FsDir
  ir: RouteIR[] | null
  esm: string
  manifest: RoutecraftManifest
}
