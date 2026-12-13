import type { PluginOption } from 'vite'
import type { RoutecraftOptions } from './types.js'
import { createCorePlugin } from './plugin/core.js'
import { createDevtoolsPlugin } from './devtools/plugin.js'

/** Convention-based React Router routes, with a serve-only read-only inspector. */
export default function routecraft(options: RoutecraftOptions = {}): PluginOption {
  const { plugin, state } = createCorePlugin(options)
  return [plugin, createDevtoolsPlugin(state)]
}

export type {
  RoutecraftOptions,
  IdGenerator,
  IdGeneratorContext,
  DirKind,
  LazyableKey,
  LazyOptions,
  Diagnostic,
  RoutecraftManifest,
  ManifestFileNode,
  ManifestRouteNode,
} from './types.js'
