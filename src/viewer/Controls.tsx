import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, Columns3, ListFilter, Table2 } from 'lucide-react'
import { toPointer, type JsonPath } from '../core'
import type { ProjectionSpec, TableProjection } from '../projection'

export function Popover({
  label,
  button,
  children,
  className = '',
}: {
  label: string
  button: ReactNode
  children: (close: () => void) => ReactNode
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  const close = () => {
    setOpen(false)
    trigger.current?.focus()
  }
  useEffect(() => {
    if (!open) return
    const dismiss = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <div
      className={'jds-popover-host ' + className}
      ref={root}
      onBlur={(e) => {
        if (e.relatedTarget && !root.current?.contains(e.relatedTarget as Node)) setOpen(false)
      }}
    >
      <button
        className="jds-btn"
        type="button"
        ref={trigger}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        {button}
      </button>
      {open && (
        <div id={id} className="jds-popover" role="group" aria-label={label}>
          {children(close)}
        </div>
      )}
    </div>
  )
}

export function SectionPicker({
  specs,
  branches,
  current,
  onPick,
}: {
  specs: readonly ProjectionSpec[]
  branches: () => readonly JsonPath[]
  current: ProjectionSpec | null
  onPick: (path: JsonPath) => void
}) {
  return (
    <Popover
      label="Select table section"
      className="jds-section-picker"
      button={
        <>
          <Table2 size={15} />
          <strong>
            {current?.label || current?.path.at(-1) || (current ? 'Root' : 'Choose table')}
          </strong>
          <ChevronDown size={13} />
        </>
      }
    >
      {(close) => (
        <BranchList
          specs={specs}
          branches={branches}
          onPick={(path) => {
            onPick(path)
            close()
          }}
        />
      )}
    </Popover>
  )
}

function BranchList({
  specs,
  branches,
  onPick,
}: {
  specs: readonly ProjectionSpec[]
  branches: () => readonly JsonPath[]
  onPick: (path: JsonPath) => void
}) {
  const [manual, setManual] = useState(false)
  const [query, setQuery] = useState('')
  const [all] = useState(branches)
  const paths = manual ? all.map((path) => ({ path, label: toPointer(path) || 'Root' })) : specs
  const matches = paths.filter((s) =>
    ((s.label ?? '') + ' ' + toPointer(s.path)).toLowerCase().includes(query.toLowerCase()),
  )
  const [limit, setLimit] = useState(50)
  return (
    <>
      <div className="jds-menu-title">Table section</div>
      <input
        className="jds-menu-search"
        autoFocus
        aria-label="Find section path"
        placeholder="Find a JSON path…"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setLimit(50)
        }}
      />
      <label className="jds-check">
        <input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} />{' '}
        Browse every object branch
      </label>
      <div className="jds-menu-scroll">
        {matches.slice(0, limit).map((s) => (
          <button key={toPointer(s.path)} onClick={() => onPick(s.path)}>
            {s.label ?? s.path.at(-1) ?? 'Root'}
            <code>{toPointer(s.path) || '""'}</code>
          </button>
        ))}
        {!matches.length && <p>No matching branches.</p>}
        {matches.length > limit && (
          <button onClick={() => setLimit(limit + 100)}>Show more branches</button>
        )}
      </div>
    </>
  )
}

export function FieldsMenu({
  table,
  hidden,
  onToggle,
  onShowAll,
}: {
  table: TableProjection
  hidden: readonly string[]
  onToggle: (id: string) => void
  onShowAll: () => void
}) {
  return (
    <Popover
      label="Field visibility"
      button={
        <>
          <Columns3 size={15} />
          Fields
          <ChevronDown size={12} />
        </>
      }
    >
      {() => (
        <FieldChecks table={table} hidden={hidden} onToggle={onToggle} onShowAll={onShowAll} />
      )}
    </Popover>
  )
}
function FieldChecks({ table, hidden, onToggle, onShowAll }: Parameters<typeof FieldsMenu>[0]) {
  const [query, setQuery] = useState('')
  return (
    <>
      <div className="jds-menu-title">
        Visible fields <button onClick={onShowAll}>Show all</button>
      </div>
      <input
        autoFocus
        className="jds-menu-search"
        aria-label="Find a field"
        value={query}
        placeholder="Find a field…"
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="jds-menu-scroll">
        {table.columns
          .filter((c) => c.label.toLowerCase().includes(query.toLowerCase()))
          .map((c) => (
            <label className="jds-check" key={c.id}>
              <input
                type="checkbox"
                checked={!hidden.includes(c.id)}
                onChange={() => onToggle(c.id)}
              />
              {c.label}
            </label>
          ))}
      </div>
    </>
  )
}
export function FocusControl({
  rows,
  fields,
  set,
}: {
  rows: boolean
  fields: boolean
  set: (rows: boolean, fields: boolean) => void
}) {
  return (
    <div className={'jds-split ' + (rows || fields ? 'jds-is-on' : '')}>
      <button
        className="jds-btn"
        aria-pressed={rows && fields}
        onClick={() => set(!(rows && fields), !(rows && fields))}
      >
        {rows && fields ? <Check size={15} /> : <ListFilter size={15} />}Focus changes
      </button>
      <Popover label="Focus options" button={<ChevronDown size={13} />}>
        {() => (
          <>
            <div className="jds-menu-title">Focus changes</div>
            <label className="jds-check">
              <input
                type="checkbox"
                checked={rows}
                onChange={(e) => set(e.target.checked, fields)}
              />
              Changed rows only
            </label>
            <label className="jds-check">
              <input
                type="checkbox"
                checked={fields}
                onChange={(e) => set(rows, e.target.checked)}
              />
              Changed fields only
            </label>
          </>
        )}
      </Popover>
    </div>
  )
}
