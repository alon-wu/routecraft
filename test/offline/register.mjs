import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'

const sourceRoot = new URL('../../src/', import.meta.url)

// Node v24 strips TypeScript itself. Only rewrite this package's source-relative
// .js specifiers; dependencies and generated/user modules use normal resolution.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL &&
        /^\.{1,2}\//.test(specifier) && specifier.endsWith('.js')) {
      const target = new URL(specifier, context.parentURL)
      if (target.href.startsWith(sourceRoot.href)) {
        target.pathname = target.pathname.slice(0, -3) + '.ts'
        return nextResolve(fileURLToPath(target), context)
      }
    }
    return nextResolve(specifier, context)
  },
})
