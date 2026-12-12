export function createExpansionPlugin(expanded = new Map<string, boolean>(), onChange: () => void = () => {}) {
  return () => ({ statePlugins: { layout: {
    wrapActions: { show: (original: (key: string[], shown: boolean) => unknown) => (key: string[], shown: boolean) => {
      if (Array.isArray(key) && (key[0] === 'operations-tag' || (key[0] === 'operations' && key.length === 3))) {
        expanded.set(JSON.stringify(key), shown)
        onChange()
      }
      return original(key, shown)
    } },
    wrapSelectors: { isShown: (original: (key: string[], fallback: boolean) => boolean) =>
      (_state: unknown, key: string[], fallback: boolean) => expanded.get(JSON.stringify(key)) ?? original(key, fallback) },
  } } })
}
