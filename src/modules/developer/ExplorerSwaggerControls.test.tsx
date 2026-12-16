import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { explorerSwaggerControls } from './ExplorerSwaggerControls'

afterEach(cleanup)

describe('shared API operation controls', () => {
  it('shows one media type without a dropdown and opens multiple choices below the trigger', () => {
    const MediaType = explorerSwaggerControls().wrapComponents.contentType()
    const onChange = vi.fn()
    const { rerender } = render(<MediaType contentTypes={{ get: () => undefined, toArray: () => ['application/json'] }}
      value="application/json" onChange={onChange} />)
    expect(screen.queryByRole('button', { name: 'Media type' })).toBeNull()
    expect(screen.getByText('application/json')).toBeTruthy()

    rerender(<MediaType contentTypes={{ get: () => undefined, toArray: () => ['application/json', 'text/plain'] }}
      value="application/json" onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Media type' }))
    expect(screen.getByRole('listbox', { hidden: true })).toBeTruthy()
    fireEvent.click(screen.getByText('text/plain'))
    expect(onChange).toHaveBeenCalledWith('text/plain')
  })

  it('writes a calendar date into the existing Swagger parameter', () => {
    const DateForm = explorerSwaggerControls().wrapComponents.JsonSchemaForm(() => <input aria-label="Original value" />)
    const onChange = vi.fn()
    render(<DateForm schema={{ get: () => 'date' }} description="date_from" value="2026-12-01" onChange={onChange} />)
    fireEvent.click(screen.getByRole('textbox', { name: 'date_from' }))
    fireEvent.click(screen.getByRole('button', { name: /Tuesday, December 15, 2026/ }))
    expect(onChange).toHaveBeenCalledWith('2026-12-15')
  })

  it('lets the user choose a month and year from styled calendar controls', () => {
    const DateForm = explorerSwaggerControls().wrapComponents.JsonSchemaForm(() => <input aria-label="Original value" />)
    const onChange = vi.fn()
    render(<DateForm schema={{ get: () => 'date' }} description="date_from" value="2026-12-01" onChange={onChange} />)
    fireEvent.click(screen.getByRole('textbox', { name: 'date_from' }))
    fireEvent.click(screen.getByRole('button', { name: 'Month' }))
    fireEvent.pointerDown(screen.getByText('November'))
    fireEvent.click(screen.getByText('November'))
    expect(screen.getByRole('dialog', { name: /Choose date for date_from/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Year' }))
    fireEvent.pointerDown(screen.getByText('2024'))
    fireEvent.click(screen.getByText('2024'))
    fireEvent.click(screen.getByRole('button', { name: /Friday, November 15, 2024/ }))
    expect(onChange).toHaveBeenCalledWith('2024-11-15')
  })

  it('applies a selected date and time as an ISO timestamp', () => {
    const DateForm = explorerSwaggerControls().wrapComponents.JsonSchemaForm(() => <input aria-label="Original value" />)
    const onChange = vi.fn()
    render(<DateForm schema={{ get: () => 'date-time' }} description="updated_since" value="2026-12-15T18:00:00.000Z" onChange={onChange} />)
    fireEvent.click(screen.getByRole('textbox', { name: 'updated_since' }))
    fireEvent.click(screen.getByRole('button', { name: /Tuesday, December 15, 2026/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Hour' }), { target: { value: '09' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Minute' }), { target: { value: '30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(onChange).toHaveBeenCalledWith(new Date('2026-12-15T09:30:00').toISOString())
  })

  it('rejects text in integer parameters and flags documented limits immediately', () => {
    const Field = explorerSwaggerControls().wrapComponents.JsonSchemaForm(() => <input aria-label="Original value" />)
    const schema = { get: (key: string) => ({ type: 'integer', minimum: 1, maximum: 1000 })[key as 'type'] }
    const onChange = vi.fn()
    const { rerender } = render(<Field schema={schema} description="maxresults" value="100" onChange={onChange} />)
    const input = screen.getByRole('textbox', { name: 'maxresults' })
    fireEvent.change(input, { target: { value: 'sdasd' } })
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.change(input, { target: { value: '1001' } })
    expect(onChange).toHaveBeenCalledWith('1001')
    rerender(<Field schema={schema} description="maxresults" value="1001" onChange={onChange} />)
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByRole('alert').textContent).toBe('Enter 1000 or less.')
  })

  it('validates date format while preserving typed input and calendar selection', () => {
    const Field = explorerSwaggerControls().wrapComponents.JsonSchemaForm(() => <input aria-label="Original value" />)
    const schema = { get: (key: string) => key === 'format' ? 'date' : key === 'type' ? 'string' : undefined }
    const onChange = vi.fn()
    const { rerender } = render(<Field schema={schema} description="date_from" value="2026-12-15" onChange={onChange} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'date_from' }), { target: { value: 'not-a-date' } })
    expect(onChange).toHaveBeenCalledWith('not-a-date')
    rerender(<Field schema={schema} description="date_from" value="not-a-date" onChange={onChange} />)
    expect(screen.getByRole('alert').textContent).toBe('Use a valid date (YYYY-MM-DD).')
  })

  it('flags invalid UUIDs declared by the parameter schema', () => {
    const Field = explorerSwaggerControls().wrapComponents.JsonSchemaForm(() => <input aria-label="Original value" />)
    const schema = { get: (key: string) => key === 'format' ? 'uuid' : key === 'type' ? 'string' : undefined }
    render(<Field schema={schema} description="account_id" value="not-a-uuid" onChange={vi.fn()} />)
    expect(screen.getByRole('textbox', { name: 'account_id' }).getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByRole('alert').textContent).toBe('Use a valid UUID.')
  })
})
