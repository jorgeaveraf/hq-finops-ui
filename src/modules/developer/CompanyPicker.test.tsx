import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CompanyPicker } from './CompanyPicker'

describe('CompanyPicker', () => {
  it('finds an entity by name and selects its ID', () => {
    const onChange = vi.fn()
    render(<CompanyPicker value="" onChange={onChange} options={[
      { value: 'acme', label: 'ACME Sandbox' },
      { value: 'west', label: 'Demo West Region' },
    ]} />)

    fireEvent.click(screen.getByRole('button', { name: /Company/ }))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search entities by name' }), { target: { value: 'west' } })
    const options = within(screen.getByRole('listbox', { name: 'Company' }))
    expect(options.queryByRole('option', { name: 'ACME Sandbox' })).not.toBeInTheDocument()
    fireEvent.click(options.getByRole('option', { name: 'Demo West Region' }))
    expect(onChange).toHaveBeenCalledWith('west')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })
})
