import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { CONFIG_KEYS, FILE_PROPERTIES, FORBIDDEN_KEYS, LAZY_KEYS } from '../constants.js'
import type { Diagnostic, InspectedConfig, LazyableKey, ParsedDir } from '../types.js'

const CONFIG_RULES: Readonly<Record<string, string>> = {
  E301: 'R08', E302: 'R09', E303: 'R10', E304: 'R11', E305: 'R16', E308: 'R21', W007: 'R20',
}

/** Remove syntax-only wrappers, never function calls or identifier indirection. */
function unwrap(expression: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(expression) || ts.isAsExpression(expression) ||
    ts.isTypeAssertionExpression(expression) || ts.isSatisfiesExpression(expression)) {
    expression = expression.expression
  }
  return expression
}

function keyName(name: ts.PropertyName): string | undefined {
  return ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : undefined
}

function literalBoolean(expression: ts.Expression): boolean | undefined {
  const value = unwrap(expression)
  return value.kind === ts.SyntaxKind.TrueKeyword ? true
    : value.kind === ts.SyntaxKind.FalseKeyword ? false : undefined
}

export function inspectRouteConfig(
  source: string, file: string, relPath: string, diagnostics: Diagnostic[],
): InspectedConfig {
  const config: InspectedConfig = { keys: [], lazyOptions: {} }
  function report(code: string, message: string): void {
    diagnostics.push({ code, severity: code.startsWith('W') ? 'warning' : 'error',
      ...(CONFIG_RULES[code] ? { rule: CONFIG_RULES[code] } : {}),
      absPath: file, relPath, message })
  }
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  // Parse diagnostics are available on compiler-created source files, but not in the public interface.
  const syntaxErrors = (ast as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }).parseDiagnostics
  if (syntaxErrors.length) {
    for (const error of syntaxErrors) {
      report('E303', `Invalid route.ts syntax: ${ts.flattenDiagnosticMessageText(error.messageText, '\n')}`)
    }
    return config
  }

  const defaults: ts.Statement[] = []
  for (const statement of ast.statements) {
    if (ts.isExportAssignment(statement)) defaults.push(statement)
    else if (ts.isExportDeclaration(statement) && statement.exportClause &&
      ts.isNamedExports(statement.exportClause) &&
      statement.exportClause.elements.some(element => element.name.text === 'default')) defaults.push(statement)
    else if (ts.canHaveModifiers(statement) && ts.getModifiers(statement)?.some(
      modifier => modifier.kind === ts.SyntaxKind.DefaultKeyword,
    )) defaults.push(statement)
  }
  if (!defaults.length) {
    report('E307', 'route.ts must have a default export.')
    return config
  }
  const exported = defaults[0]
  if (defaults.length !== 1 || !ts.isExportAssignment(exported) || exported.isExportEquals) {
    report('E303', 'Use exactly one export default object literal or defineRoute({ ... }).')
    return config
  }
  let expression = unwrap(exported.expression)
  if (ts.isCallExpression(expression) && !expression.questionDotToken &&
    ts.isIdentifier(unwrap(expression.expression)) &&
    (unwrap(expression.expression) as ts.Identifier).text === 'defineRoute' && expression.arguments.length === 1) {
    expression = unwrap(expression.arguments[0])
  }
  if (!ts.isObjectLiteralExpression(expression)) {
    report('E303', 'The default export must be an object literal or defineRoute({ ... }); indirection is not supported.')
    return config
  }

  function inspectLazyOptions(value: ts.Expression): void {
    const object = unwrap(value)
    if (!ts.isObjectLiteralExpression(object)) {
      report('E308', 'lazyOptions must be an object literal.')
      return
    }
    const seen = new Set<string>()
    for (const property of object.properties) {
      const key = property.name && keyName(property.name)
      if (!ts.isPropertyAssignment(property) || key === undefined) {
        report('E304', 'lazyOptions requires named boolean literal properties, without spreads or computed keys.')
        continue
      }
      if (seen.has(key)) {
        report('E304', `Duplicate lazyOptions key ${JSON.stringify(key)}.`)
        continue
      }
      seen.add(key)
      if (!LAZY_KEYS.includes(key as LazyableKey)) {
        report('E304', `Unknown lazyOptions key ${JSON.stringify(key)}.`)
        continue
      }
      const boolean = literalBoolean(property.initializer)
      if (boolean === undefined) report('E304', `lazyOptions.${key} must be a boolean literal.`)
      else config.lazyOptions[key as LazyableKey] = boolean
    }
  }

  const seen = new Set<string>()
  for (const property of expression.properties) {
    if (ts.isSpreadAssignment(property)) {
      report('E303', 'Spread properties are not allowed in the route.ts default export.')
      continue
    }
    const key = keyName(property.name)
    if (key === undefined) {
      report('E308', 'Route configuration keys must be identifiers or string literals, not computed or numeric keys.')
      continue
    }
    if (seen.has(key)) {
      report('E309', `Duplicate route configuration key ${JSON.stringify(key)}.`)
      continue
    }
    seen.add(key)
    if (FORBIDDEN_KEYS.has(key)) {
      report('E302', `${key} is owned by directory conventions and cannot be set in route.ts.`)
      continue
    }
    if (!CONFIG_KEYS.has(key)) {
      report('W007', `Unknown route configuration key ${JSON.stringify(key)} is ignored.`)
      continue
    }
    config.keys.push(key)
    const value = ts.isPropertyAssignment(property) ? unwrap(property.initializer) : undefined
    if ((key === 'loader' || key === 'action') && value && literalBoolean(value) !== undefined) {
      (config.booleanHandlers ??= []).push(key)
    }
    if (key === 'id') {
      if (value && ts.isStringLiteral(value)) config.id = value.text
      else report('E308', 'id must be a string literal.')
    } else if (key === 'caseSensitive') {
      const boolean = value && literalBoolean(value)
      if (boolean === undefined) report('E308', 'caseSensitive must be a boolean literal.')
      else config.caseSensitive = boolean
    } else if (key === 'lazyOptions') {
      if (value) inspectLazyOptions(value)
      else report('E308', 'lazyOptions must be an object literal property.')
    } else if (key === 'middleware' && (!value || !ts.isArrayLiteralExpression(value))) {
      report('E305', 'middleware must be an array literal; its order and duplicates are preserved.')
    }
  }
  return config
}

/** Only parsed, scan-approved route slots are read; user modules are never imported. */
export function inspectRouteConfigs(root: ParsedDir, diagnostics: Diagnostic[]): Map<string, InspectedConfig> {
  const configs = new Map<string, InspectedConfig>()
  function visit(directory: ParsedDir): void {
    const file = directory.files.route
    if (file) {
      let source: string | undefined
      try { source = readFileSync(file, 'utf8') }
      catch (error) {
        diagnostics.push({ code: 'E303', severity: 'error', absPath: file, relPath: directory.relPath,
          message: `Cannot read route.ts: ${error instanceof Error ? error.message : String(error)}` })
      }
      if (source !== undefined) {
        const config = inspectRouteConfig(source, file, directory.relPath, diagnostics)
        configs.set(directory.absPath, config)
        for (const [slot, key] of Object.entries(FILE_PROPERTIES)) {
          if (directory.files[slot as keyof typeof FILE_PROPERTIES] && config.keys.includes(key)) {
            diagnostics.push({ code: 'E301', severity: 'error', rule: 'R08', absPath: file,
              relPath: directory.relPath,
              message: `${key} is configured both in route.ts and its property file; choose one source.` })
          }
        }
      }
    }
    for (const child of directory.children) visit(child)
  }
  visit(root)
  return configs
}
