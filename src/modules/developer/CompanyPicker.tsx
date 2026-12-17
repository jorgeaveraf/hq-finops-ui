import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown, LoaderCircle, LockKeyhole } from 'lucide-react'

type CompanyOption = { value: string; label: string }

export function CompanyPicker({ value, options, onChange, onOpen, loading = false, error = false, requiredError = false, errorMessageId, disabled = false, disabledMessage = 'Enter an API key first' }: {
  value: string
  options: CompanyOption[]
  onChange: (value: string) => void
  onOpen?: () => void
  loading?: boolean
  error?: boolean
  requiredError?: boolean
  errorMessageId?: string
  disabled?: boolean
  disabledMessage?: string
}) {
  const id = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const expanded = open && !disabled
  useEffect(() => {
    if (!disabled) return
    const frame = window.requestAnimationFrame(() => setOpen(false))
    return () => window.cancelAnimationFrame(frame)
  }, [disabled])
  const selected = options.find((option) => option.value === value)
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const matches = normalizedQuery ? options.filter((option) => option.label.toLocaleLowerCase().includes(normalizedQuery)) : options

  useEffect(() => {
    if (!expanded) return
    searchRef.current?.focus()
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [expanded])

  const choose = (option: CompanyOption) => {
    if (option.value !== value) onChange(option.value)
    setOpen(false)
    setQuery('')
    triggerRef.current?.focus()
  }

  const moveOption = (current: number, direction: number) => {
    if (!matches.length) return
    optionRefs.current[(current + direction + matches.length) % matches.length]?.focus()
  }

  return <div ref={rootRef} className="relative w-full" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }}>
    <span id={`${id}-label`} className="label mb-1.5 block">Company</span>
    <button ref={triggerRef} type="button" disabled={disabled} aria-labelledby={`${id}-label ${id}-value`} aria-haspopup="listbox"
      aria-expanded={expanded} aria-controls={expanded ? `${id}-options` : undefined} aria-invalid={requiredError || undefined}
      aria-describedby={requiredError ? errorMessageId : undefined}
      onClick={() => { setQuery(''); if (!expanded) onOpen?.(); setOpen((current) => !current) }}
      className={`input-base group flex min-h-11 w-full items-center justify-between gap-3 text-left focus-visible:ring-2 focus-visible:ring-hq-teal/30 ${requiredError ? '!border-rose-500 focus-visible:!ring-rose-500/30' : ''} ${disabled ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 opacity-70' : 'hover:border-slate-300 hover:bg-slate-50'}`}>
      <span id={`${id}-value`} className={`truncate ${selected ? 'text-slate-900' : 'text-slate-500'} ${disabled ? '' : 'group-hover:text-hq-teal group-focus-visible:text-hq-teal'}`}>{disabled ? disabledMessage : selected?.label ?? 'Choose a company'}</span>
      {disabled ? <LockKeyhole aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
        : <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${expanded ? 'rotate-180' : ''}`} />}
    </button>
    {expanded && <div className="absolute left-0 top-full z-30 mt-1 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg shadow-slate-900/15">
      <div className="border-b border-slate-200 p-2">
        <div>
          <input ref={searchRef} type="search" aria-label="Search entities by name" autoComplete="off" value={query}
            onChange={(event) => setQuery(event.target.value)} placeholder="Search by name"
            onKeyDown={(event) => {
              if (event.key === 'Escape') { event.preventDefault(); setOpen(false); triggerRef.current?.focus() }
              else if (event.key === 'ArrowDown') { event.preventDefault(); optionRefs.current[0]?.focus() }
              else if (event.key === 'Enter' && matches[0]) { event.preventDefault(); choose(matches[0]) }
            }}
            className="input-base min-h-10 w-full py-2" />
        </div>
      </div>
      <div id={`${id}-options`} role="listbox" aria-labelledby={`${id}-label`} aria-busy={loading} className="max-h-60 overflow-y-auto overscroll-contain p-1">
        {loading ? <div role="status" className="flex items-center gap-2 px-3 py-3 text-sm text-slate-500"><LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />Loading companies…</div>
          : error ? <div className="flex items-center justify-between gap-2 px-3 py-2 text-sm text-slate-500">Could not load companies.<button type="button" onClick={onOpen} className="font-semibold text-hq-teal">Retry</button></div>
            : matches.length ? matches.map((option, index) => <button key={option.value} ref={(element) => { optionRefs.current[index] = element }}
          type="button" role="option" aria-selected={value === option.value} tabIndex={-1}
          onClick={() => choose(option)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') { event.preventDefault(); setOpen(false); triggerRef.current?.focus() }
            else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); moveOption(index, event.key === 'ArrowDown' ? 1 : -1) }
            else if (event.key === 'Home' || event.key === 'End') { event.preventDefault(); optionRefs.current[event.key === 'Home' ? 0 : matches.length - 1]?.focus() }
          }}
          className="flex min-h-9 w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-800 hover:bg-slate-50 hover:text-hq-teal focus:bg-hq-teal/10 focus:text-hq-teal focus:outline-none">
          <span className="min-w-0 truncate">{option.label}</span>
          {value === option.value && <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-hq-teal" />}
        </button>) : <p className="px-3 py-2 text-sm text-slate-500">No entities found</p>}
      </div>
    </div>}
  </div>
}
