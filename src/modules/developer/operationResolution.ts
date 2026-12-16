type JsonObject = Record<string, unknown>

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Keep only the definitions reachable from the operation being opened. */
export function operationResolutionSpec(spec: JsonObject, path: string[]): JsonObject | null {
  if (path.length !== 3 || path[0] !== 'paths') return null
  const [pathName, method] = path.slice(1)
  const operation = (spec.paths as JsonObject | undefined)?.[pathName]
  if (!isObject(operation) || !isObject(operation[method])) return null

  const result: JsonObject = {
    openapi: spec.openapi,
    info: spec.info,
    paths: { [pathName]: { [method]: operation[method] } },
    components: {},
  }
  if (spec.swagger) result.swagger = spec.swagger
  const visitedRefs = new Set<string>()
  const visitedObjects = new WeakSet<object>()
  let externalReference = false

  const visit = (value: unknown): void => {
    if (!value || typeof value !== 'object' || visitedObjects.has(value)) return
    visitedObjects.add(value)
    if (Array.isArray(value)) {
      value.forEach(visit)
      return
    }
    const node = value as JsonObject
    if (typeof node.$ref === 'string') {
      if (!node.$ref.startsWith('#/')) externalReference = true
      else if (!visitedRefs.has(node.$ref)) {
        visitedRefs.add(node.$ref)
        const parts = node.$ref.slice(2).split('/').map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'))
        let source: unknown = spec
        for (const part of parts) source = isObject(source) ? source[part] : undefined
        if (source === undefined) return
        let target = result
        for (const part of parts.slice(0, -1)) {
          if (!isObject(target[part])) target[part] = {}
          target = target[part] as JsonObject
        }
        target[parts[parts.length - 1]] = source
        visit(source)
      }
    }
    Object.values(node).forEach(visit)
  }

  visit(operation[method])
  return externalReference ? null : result
}

type SwaggerSystem = {
  specSelectors: { specJson: () => unknown; specJS: () => JsonObject; url: () => string }
  specActions: { updateResolvedSubtree: (path: string[], value: unknown) => void }
  fn: { resolveSubtree: (spec: JsonObject, path: string[], options: JsonObject) => Promise<{ spec?: unknown; errors?: unknown[] }> }
  getConfigs: () => JsonObject
}

export function createOperationResolutionPlugin(getSourceSpec?: () => JsonObject) {
  let cachedRevision: unknown
  let cachedSpec: JsonObject
  const pending = new Set<string>()

  return () => ({ statePlugins: { spec: { wrapActions: {
    requestResolvedSubtree: (original: (path: string[]) => unknown, system: SwaggerSystem) => (path: string[]) => {
      if (path.length !== 3 || path[0] !== 'paths') return original(path)
      const revision = system.specSelectors.specJson()
      if (cachedRevision !== revision) {
        cachedRevision = revision
        // The page already owns the plain JSON spec. Converting Swagger's entire
        // immutable store back to JS on the first click blocks the main thread.
        cachedSpec = getSourceSpec?.() ?? system.specSelectors.specJS()
        pending.clear()
      }
      const reducedSpec = operationResolutionSpec(cachedSpec, path)
      if (!reducedSpec) return original(path)
      const key = JSON.stringify(path)
      if (pending.has(key)) return
      pending.add(key)
      const { modelPropertyMacro, parameterMacro, requestInterceptor, responseInterceptor } = system.getConfigs()
      void system.fn.resolveSubtree(reducedSpec, path, {
        baseDoc: new URL(system.specSelectors.url(), document.baseURI).toString(),
        modelPropertyMacro, parameterMacro, requestInterceptor, responseInterceptor,
      }).then(({ spec, errors }) => {
        if (system.specSelectors.specJson() !== revision) return
        if (!spec || errors?.length) { original(path); return }
        system.specActions.updateResolvedSubtree(path, spec)
      }).catch(() => {
        if (system.specSelectors.specJson() === revision) original(path)
      }).finally(() => pending.delete(key))
    },
  } } } })
}
