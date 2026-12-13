declare module 'virtual:routecraft' {
  import type { RouteObject } from 'react-router'
  const routes: RouteObject[]
  export { routes }
  export default routes
}

declare module 'virtual:routecraft/routes' {
  import type { RouteObject } from 'react-router'
  const routes: RouteObject[]
  export { routes }
  export default routes
}

declare module 'virtual:routecraft/manifest' {
  import type { RoutecraftManifest } from 'routecraft'
  const manifest: RoutecraftManifest
  export { manifest }
  export default manifest
}
