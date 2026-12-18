export function KeyQboAccessLevel({ label, read, edit, canEdit, onRead, onEdit }: {
  label: string
  read: boolean
  edit: boolean
  canEdit: boolean
  onRead: () => void
  onEdit: () => void
}) {
  const style = (selected: boolean) => `rounded-lg border px-3 py-2.5 text-left text-sm font-semibold ${selected
    ? 'border-hq-teal bg-teal-50 text-hq-teal'
    : 'border-slate-200 text-slate-800 hover:border-hq-teal hover:bg-slate-50 hover:text-hq-teal'}`
  return <div role="group" aria-label={`${label} QBO access level`} className="grid gap-2 sm:grid-cols-2">
    <button type="button" aria-label="Read" aria-pressed={read} disabled={edit} onClick={onRead}
      className={`${style(read)} disabled:cursor-default`}>Read{read && edit && <span className="mt-0.5 block text-xs font-normal text-slate-600">Required</span>}</button>
    {canEdit && <button type="button" aria-label="Edit" aria-pressed={edit} onClick={onEdit} className={style(edit)}>Edit</button>}
  </div>
}
