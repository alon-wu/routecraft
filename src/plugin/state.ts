import type { NormalizedOptions, PluginSnapshot } from '../types.js'

/** Devtools can inspect, but never replace, the core plugin's published snapshot. */
export interface SnapshotReader {
  getSnapshot(): PluginSnapshot | undefined
  getOptions(): NormalizedOptions | undefined
  devtoolsEnabled(): boolean
}
