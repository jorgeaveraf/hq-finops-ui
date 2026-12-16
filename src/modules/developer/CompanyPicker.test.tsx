import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CompanyPicker } from './CompanyPicker'

describe('CompanyPicker', () => {
  it('keeps Company inactive without a key and loads options only after opening it', () => {
    const onOpen = vi.fn()
    const onChange = vi.fn()
    const { rerender } = render(<CompanyPicker value="" onChange={onChange} options={[]} onOpen={onOpen} disabled />)
    const trigger = screen.getByRole('button', { name: /Company/ })
    expect(trigger).toBeDisabled()
    expect(trigger.querySelector('.lucide-lock-keyhole')).toBeInTheDocument()
    fireEvent.click(trigger)
    expect(onOpen).not.toHaveBeenCalled()

    rerender(<CompanyPicker value="" onChange={onChange} options={[]} onOpen={onOpen} loading />)
    expect(onOpen).not.toHaveBeenCalled()
    fireEvent.click(trigger)
    expect(onOpen).toHaveBeenCalledOnce()
    expect(screen.getByRole('status')).toHaveTextContent('Loading companies')
    expect(within(screen.getByRole('listbox')).getByRole('status')).toBeVisible()
    expect(trigger.querySelector('.lucide-loader-circle')).toBeNull()
  })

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

  it('closes the list and explains why selection is locked when a key is rejected', () => {
    const onOpen = vi.fn()
    const { rerender } = render(<CompanyPicker value="" onChange={vi.fn()} options={[]} onOpen={onOpen} />)
    const trigger = screen.getByRole('button', { name: /Company/ })
    fireEvent.click(trigger)
    expect(screen.getByRole('listbox')).toBeInTheDocument()

    rerender(<CompanyPicker value="" onChange={vi.fn()} options={[]} onOpen={onOpen} disabled disabledMessage="Enter a valid API key" />)
    expect(trigger).toBeDisabled()
    expect(trigger).toHaveTextContent('Enter a valid API key')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    fireEvent.click(trigger)
    expect(onOpen).toHaveBeenCalledOnce()
  })
})
