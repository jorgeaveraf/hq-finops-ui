import { ChevronDown } from 'lucide-react'

export function EntityGroupControls({ keys, collapsed, onChange }: { keys: string[]; collapsed: Set<string>; onChange: (next: Set<string>) => void }) {
  if (!keys.length) return null
  const canExpand = keys.some((key) => collapsed.has(key))
  return <div className="mt-2 flex justify-end text-xs font-medium">
    <button type="button" onClick={() => onChange(canExpand ? new Set() : new Set(keys))} className="text-hq-teal hover:underline">
      {canExpand ? 'Expand all' : 'Collapse all'}
    </button>
  </div>
}

export function EntityGroupDisclosure({ label, open, onToggle }: { label: string; open: boolean; onToggle: () => void }) {
  return <h4><button type="button" aria-expanded={open} aria-label={`${label}, ${open ? 'collapse' : 'expand'} entities`} onClick={onToggle} className="sticky top-0 z-10 flex w-full items-center gap-2 border-b border-slate-200 bg-slate-100 px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-700 hover:bg-slate-200 hover:text-hq-teal">
    <span>{label}</span><ChevronDown aria-hidden="true" className={`ml-auto h-3.5 w-3.5 shrink-0 transition-transform ${open ? '' : '-rotate-90'}`} />
  </button></h4>
}
