/* eslint-disable react-refresh/only-export-components */
import type { ComponentType, ReactNode } from 'react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'

type ImmutableValue = { get: (key: string) => unknown; size?: number; toArray?: () => string[]; valueSeq?: () => { some: (test: (value: ImmutableValue) => boolean) => boolean } }

type MediaTypeProps = {
  contentTypes?: ImmutableValue
  value?: string
  onChange?: (value: string) => void
  ariaLabel?: string
  controlId?: string
  ariaControls?: string
  choices?: string[]
  disabled?: boolean
  menuClassName?: string
}

function MediaTypeControl({ contentTypes, value, onChange, ariaLabel, controlId, ariaControls, choices, disabled, menuClassName }: MediaTypeProps) {
  const generatedId = useId()
  const id = controlId || generatedId
  const options = useMemo(() => choices ?? contentTypes?.toArray?.() ?? [], [choices, contentTypes])
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const [position, setPosition] = useState({ left: 0, top: 0, width: 0, maxHeight: 0 })

  useEffect(() => {
    if (!choices && options.length && !options.includes(value || '')) onChange?.(options[0])
  }, [options, value, onChange, choices])

  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const trigger = triggerRef.current?.getBoundingClientRect()
      if (!trigger) return
      const wanted = Math.min(options.length * 36 + 8, 240)
      const below = window.innerHeight - trigger.bottom - 12
      const above = trigger.top - 12
      const placeAbove = below < wanted && above > below
      setPosition({ left: trigger.left, top: placeAbove ? Math.max(8, trigger.top - Math.min(wanted, above) - 4) : trigger.bottom + 4,
        width: trigger.width, maxHeight: Math.max(40, placeAbove ? above : below) })
    }
    place()
    window.addEventListener('resize', place)
    document.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('resize', place); document.removeEventListener('scroll', place, true) }
  }, [open, options.length])

  useLayoutEffect(() => {
    if (!open || !menuRef.current) return
    const selectedIndex = options.indexOf(value || '')
    if (selectedIndex >= 0) menuRef.current.scrollTop = Math.max(0, selectedIndex * 36 - 72)
  }, [open, options, value])

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (!triggerRef.current?.contains(event.target as Node) && !menuRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  if (!options.length) return null
  if (!choices && options.length === 1) return <div className="api-media-type-static" id={id}>{options[0]}</div>

  const choose = (option: string) => { onChange?.(option); setOpen(false); triggerRef.current?.focus() }
  return <div className="api-media-type-control">
    <button ref={triggerRef} id={id} type="button" disabled={disabled} aria-label={ariaLabel || 'Media type'}
      aria-controls={open ? `${id}-options` : ariaControls} aria-haspopup="listbox" aria-expanded={open}
      onClick={() => setOpen(!open)} onKeyDown={(event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault(); setOpen(true)
          requestAnimationFrame(() => optionRefs.current[event.key === 'ArrowUp' ? options.length - 1 : 0]?.focus())
        }
      }}>
      <span>{value || (choices ? 'Select a value' : options[0])}</span><ChevronDown size={14} aria-hidden="true" />
    </button>
    {open && createPortal(<div ref={menuRef} id={`${id}-options`} className={`api-media-type-options ${menuClassName || ''}`} role="listbox"
      aria-label={ariaLabel || 'Media type options'} style={{ position: 'fixed', visibility: position.width ? 'visible' : 'hidden', left: position.left, top: position.top,
        width: position.width, maxHeight: position.maxHeight }}>
      {options.map((option, index) => <button key={option} ref={(element) => { optionRefs.current[index] = element }}
        type="button" role="option" aria-selected={option === value} tabIndex={-1} onClick={() => choose(option)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' || event.key === 'Tab') { setOpen(false); triggerRef.current?.focus(); if (event.key === 'Escape') event.preventDefault() }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault(); optionRefs.current[(index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length]?.focus()
          }
          if (event.key === 'Home' || event.key === 'End') { event.preventDefault(); optionRefs.current[event.key === 'Home' ? 0 : options.length - 1]?.focus() }
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(option) }
        }}><span>{option || 'Select a value'}</span>{option === value && <Check size={14} aria-hidden="true" />}</button>)}
    </div>, document.body)}
  </div>
}

function localDateTime(value: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
}

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const MONTH_NAMES = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat('en-US', { month: 'long' }).format(new Date(2026, index, 1)))
const CALENDAR_YEARS = Array.from({ length: 201 }, (_, index) => String(1900 + index))

function CalendarPicker({ format, value, description, onChange, input }: { format: 'date' | 'date-time'; value: string; description?: string; onChange?: (value: string) => void; input: ReactNode }) {
  const triggerRef = useRef<HTMLDivElement>(null)
  const suppressOpenRef = useRef(false)
  const popupRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(() => {
    const initial = format === 'date' ? value.slice(0, 10) : localDateTime(value).slice(0, 10)
    const parsed = initial ? new Date(`${initial}T12:00:00`) : new Date()
    return new Date(parsed.getFullYear(), parsed.getMonth(), 1)
  })
  const [selected, setSelected] = useState('')
  const [hour, setHour] = useState('00')
  const [minute, setMinute] = useState('00')
  const [position, setPosition] = useState({ left: 0, top: 0, maxHeight: 360 })
  const focusInput = () => {
    suppressOpenRef.current = true
    triggerRef.current?.querySelector('input')?.focus()
    queueMicrotask(() => { suppressOpenRef.current = false })
  }

  const openPicker = () => {
    const local = format === 'date' ? value.slice(0, 10) : localDateTime(value)
    const day = local.slice(0, 10) || dateKey(new Date())
    const parsed = new Date(`${day}T12:00:00`)
    setMonth(new Date(parsed.getFullYear(), parsed.getMonth(), 1))
    setSelected(day)
    setHour(local.slice(11, 13) || '00')
    setMinute(local.slice(14, 16) || '00')
    setOpen(true)
  }
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const trigger = triggerRef.current?.getBoundingClientRect()
      if (!trigger) return
      const popupHeight = popupRef.current?.offsetHeight || 350
      const below = innerHeight - trigger.bottom - 8
      const above = trigger.top - 8
      const top = below >= popupHeight || below >= above ? trigger.bottom + 6 : Math.max(8, trigger.top - popupHeight - 6)
      setPosition({ left: Math.max(8, Math.min(trigger.right - 300, innerWidth - 308)), top, maxHeight: Math.max(180, top < trigger.top ? above : below) })
    }
    place()
    window.addEventListener('resize', place)
    document.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('resize', place); document.removeEventListener('scroll', place, true) }
  }, [open])
  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('.api-calendar-options')) return
      if (!triggerRef.current?.contains(event.target as Node) && !popupRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const closeEscape = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest('.api-calendar-options')) return
      if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); focusInput() }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeEscape, true)
    return () => { document.removeEventListener('pointerdown', closeOutside); document.removeEventListener('keydown', closeEscape, true) }
  }, [open])
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const offset = new Date(month.getFullYear(), month.getMonth(), 1).getDay()
  const commit = (day: string) => {
    if (format === 'date') { onChange?.(day); setOpen(false); focusInput(); return }
    setSelected(day)
  }
  const applyDateTime = () => {
    const parsed = new Date(`${selected}T${String(Math.min(23, Number(hour) || 0)).padStart(2, '0')}:${String(Math.min(59, Number(minute) || 0)).padStart(2, '0')}:00`)
    if (!Number.isNaN(parsed.getTime())) onChange?.(parsed.toISOString())
    setOpen(false)
    focusInput()
  }
  return <>
    <div ref={triggerRef} className="api-date-control" onFocusCapture={(event) => {
      if (event.target instanceof HTMLInputElement && !open && !suppressOpenRef.current) openPicker()
    }} onClick={(event) => {
      if (event.target instanceof HTMLInputElement && !open && !suppressOpenRef.current) openPicker()
    }}>
      {input}
    </div>
    {open && createPortal(<div ref={popupRef} className="api-calendar" role="dialog" aria-label={`Choose ${format === 'date' ? 'date' : 'date and time'} for ${description || 'parameter'}`}
      style={{ left: position.left, top: position.top, maxHeight: position.maxHeight }}>
      <div className="api-calendar-heading">
        <div className="api-calendar-month-year">
          <MediaTypeControl choices={MONTH_NAMES} value={MONTH_NAMES[month.getMonth()]} ariaLabel="Month" menuClassName="api-calendar-options"
            onChange={(next) => setMonth(new Date(month.getFullYear(), MONTH_NAMES.indexOf(next), 1))} />
          <MediaTypeControl choices={CALENDAR_YEARS} value={String(month.getFullYear())} ariaLabel="Year" menuClassName="api-calendar-options"
            onChange={(next) => setMonth(new Date(Number(next), month.getMonth(), 1))} />
        </div>
        <div><button type="button" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft size={17} /></button>
          <button type="button" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight size={17} /></button></div>
      </div>
      <div className="api-calendar-grid" role="grid" aria-label="Calendar">
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => <span className="api-calendar-weekday" key={day}>{day}</span>)}
        {Array.from({ length: offset }, (_, index) => <span key={`blank-${index}`} />)}
        {Array.from({ length: days }, (_, index) => {
          const day = index + 1
          const key = dateKey(new Date(month.getFullYear(), month.getMonth(), day))
          return <button type="button" key={key} data-day={day} aria-label={new Intl.DateTimeFormat('en-US', { dateStyle: 'full' }).format(new Date(month.getFullYear(), month.getMonth(), day))}
            aria-pressed={selected === key} className={selected === key ? 'is-selected' : ''} onClick={() => commit(key)}
            onKeyDown={(event) => {
              const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowDown' ? 7 : event.key === 'ArrowUp' ? -7 : 0
              if (!delta) return
              event.preventDefault()
              const next = day + delta
              if (next >= 1 && next <= days) popupRef.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus()
            }}>{day}</button>
        })}
      </div>
      {format === 'date-time' && <div className="api-calendar-time"><span>Time</span><input aria-label="Hour" inputMode="numeric" maxLength={2} value={hour} onChange={(event) => setHour(event.target.value.replace(/\D/g, '').slice(0, 2))} />:<input aria-label="Minute" inputMode="numeric" maxLength={2} value={minute} onChange={(event) => setMinute(event.target.value.replace(/\D/g, '').slice(0, 2))} /></div>}
      <div className="api-calendar-actions"><button type="button" onClick={() => { onChange?.(''); setOpen(false); focusInput() }}>Clear</button>
        {format === 'date-time' && <button type="button" className="is-primary" onClick={applyDateTime}>Apply</button>}
      </div>
    </div>, document.body)}
  </>
}

type SchemaFormProps = {
  schema?: ImmutableValue
  value?: string | number
  disabled?: boolean
  required?: boolean
  dispatchInitialValue?: boolean
  description?: string
  onChange?: (value: string) => void
}

function schemaType(schema?: ImmutableValue): string | undefined {
  const type = schema?.get('type')
  return typeof type === 'string' ? type : (type as ImmutableValue | undefined)?.toArray?.().find((item) => item !== 'null')
}

function constraint(schema: ImmutableValue | undefined, name: string): number | undefined {
  const value = schema?.get(name)
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function validCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T12:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function validationMessage(value: string, type: string | undefined, format: unknown, schema: ImmutableValue | undefined, required: boolean): string | null {
  if (!value) return required ? 'This value is required.' : null
  if (type === 'integer' || type === 'number') {
    const integer = type === 'integer'
    if (!(integer ? /^-?\d+$/.test(value) : Number.isFinite(Number(value))))
      return integer ? 'Enter a whole number.' : 'Enter a number.'
    const number = Number(value)
    const min = constraint(schema, 'minimum')
    const max = constraint(schema, 'maximum')
    const exclusiveMin = constraint(schema, 'exclusiveMinimum')
    const exclusiveMax = constraint(schema, 'exclusiveMaximum')
    const multiple = constraint(schema, 'multipleOf')
    if (min !== undefined && number < min) return `Enter ${min} or more.`
    if (max !== undefined && number > max) return `Enter ${max} or less.`
    if (exclusiveMin !== undefined && number <= exclusiveMin) return `Enter a value greater than ${exclusiveMin}.`
    if (exclusiveMax !== undefined && number >= exclusiveMax) return `Enter a value less than ${exclusiveMax}.`
    if (multiple !== undefined && multiple !== 0 && Math.abs(number / multiple - Math.round(number / multiple)) > 1e-9)
      return `Enter a multiple of ${multiple}.`
  }
  const minLength = constraint(schema, 'minLength')
  const maxLength = constraint(schema, 'maxLength')
  if (minLength !== undefined && value.length < minLength) return `Use at least ${minLength} characters.`
  if (maxLength !== undefined && value.length > maxLength) return `Use no more than ${maxLength} characters.`
  const pattern = schema?.get('pattern')
  if (typeof pattern === 'string') {
    try { if (!new RegExp(pattern).test(value)) return 'Use the format shown in the documentation.' } catch { /* Leave malformed schema patterns to Swagger. */ }
  }
  if (format === 'date' && !validCalendarDate(value))
    return 'Use a valid date (YYYY-MM-DD).'
  if (format === 'date-time' && (!validCalendarDate(value.slice(0, 10))
    || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d/.test(value) || Number.isNaN(Date.parse(value))))
    return 'Use a valid ISO 8601 date and time.'
  if (format === 'uuid' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
    return 'Use a valid UUID.'
  return null
}

function ValidatedSchemaForm({ Original, props }: { Original: ComponentType<Record<string, unknown>>; props: SchemaFormProps }) {
  const schema = props.schema
  const format = schema?.get('format')
  const type = schemaType(schema)
  const isDate = format === 'date' || format === 'date-time'
  const isNumeric = type === 'integer' || type === 'number'
  const hasStringConstraints = ['minLength', 'maxLength', 'pattern'].some((name) => schema?.get(name) !== undefined)
  const hasEnum = Boolean((schema?.get('enum') as ImmutableValue | undefined)?.size)
  const [touched, setTouched] = useState(false)
  const errorId = useId()
  const choice = type === 'boolean' || (hasEnum && type === 'string')
  const custom = choice || ((isDate || isNumeric || format === 'uuid' || hasStringConstraints) && !hasEnum)
  const initialized = useRef(false)
  const { dispatchInitialValue, onChange, value: initialValue } = props
  useEffect(() => {
    if (!custom || initialized.current || dispatchInitialValue === undefined) return
    initialized.current = true
    onChange?.(dispatchInitialValue ? String(initialValue ?? '') : '')
  }, [custom, dispatchInitialValue, onChange, initialValue])
  if (!custom) return <Original {...props} />
  if (choice) {
    const values = (schema?.get('enum') as ImmutableValue | undefined)?.toArray?.() ?? ['true', 'false']
    return <MediaTypeControl choices={[...(props.required ? [] : ['']), ...values.map(String)]}
      value={String(props.value ?? '')} disabled={props.disabled} onChange={props.onChange} ariaLabel={props.description || 'Parameter value'} />
  }

  const value = String(props.value ?? '')
  const error = touched || value ? validationMessage(value, type, format, schema, Boolean(props.required)) : null
  const input = <input type="text" value={value} disabled={props.disabled} placeholder={props.description}
    inputMode={type === 'integer' ? 'numeric' : type === 'number' ? 'decimal' : undefined}
    aria-label={props.description} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}
    onBlur={() => setTouched(true)} onChange={(event) => {
      const next = event.target.value
      if (type === 'integer' && !/^-?\d*$/.test(next)) return
      if (type === 'number' && !/^-?\d*(?:\.\d*)?(?:[eE][+-]?\d*)?$/.test(next)) return
      setTouched(true)
      props.onChange?.(next)
    }} />
  return <div className="api-validated-parameter">
    {isDate && !props.disabled ? <CalendarPicker format={format} value={value} description={props.description} input={input}
      onChange={(next) => { setTouched(true); props.onChange?.(next) }} /> : input}
    {error && <p className="api-parameter-error" id={errorId} role="alert">{error}</p>}
  </div>
}

export const explorerSwaggerControls = () => ({ wrapComponents: {
  contentType: () => MediaTypeControl,
  JsonSchemaForm: (Original: ComponentType<Record<string, unknown>>) =>
    function ValidatedParameter(props: SchemaFormProps) { return <ValidatedSchemaForm Original={Original} props={props} /> },
  responses: (Original: ComponentType<Record<string, unknown>>) =>
    function CleanResponses(props: Record<string, unknown>) {
      const responses = props.responses as ImmutableValue | undefined
      const hasLinks = responses?.valueSeq?.().some((response) => Boolean((response.get('links') as ImmutableValue | undefined)?.size))
      return <div className={hasLinks ? '' : 'api-no-response-links'}><Original {...props} /></div>
    },
} })
