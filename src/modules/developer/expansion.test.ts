import { describe, expect, it, vi } from 'vitest'
import { createExpansionPlugin } from './expansion'

describe('Explorer expansion across Swagger instances', () => {
  it('restores operation and tag expansion while leaving execution state to Swagger', () => {
    const plugin = createExpansionPlugin()
    const first = plugin().statePlugins.layout
    const dispatch = vi.fn()
    const show = first.wrapActions.show(dispatch)
    const operation = ['operations', 'qbo', 'list_classes']
    show(operation, true)
    show(['operations-tag', 'qbo'], true)
    show([...operation, 'try-it-out'], true)
    const original = vi.fn((_key: string[], fallback: boolean) => fallback)
    const restored = plugin().statePlugins.layout.wrapSelectors.isShown(original)
    expect(restored({}, operation, false)).toBe(true)
    expect(restored({}, ['operations-tag', 'qbo'], false)).toBe(true)
    expect(restored({}, [...operation, 'try-it-out'], false)).toBe(false)
    expect(original).toHaveBeenLastCalledWith([...operation, 'try-it-out'], false)
    show(operation, false)
    expect(restored({}, operation, true)).toBe(false)
    expect(dispatch).toHaveBeenCalledWith(operation, false)
  })

  it('refreshes the toolbar only when a section changes', () => {
    const refresh = vi.fn()
    const show = createExpansionPlugin(new Map(), refresh)().statePlugins.layout.wrapActions.show(vi.fn())
    show(['operations', 'qbo', 'list_classes'], true)
    expect(refresh).not.toHaveBeenCalled()
    show(['operations-tag', 'qbo'], true)
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})
