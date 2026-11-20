import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Filter,
  Layers2,
  ListFilter,
  ListTree,
  PanelRightClose,
  Repeat2,
  SearchX,
} from 'lucide-react'
import { toPointer, type ChangeEvent, type ChangeKind, type DiffResult } from '../core'
import { getPatterns, type TableProjection } from '../projection'
import { ChangeList, EventEntry, TransitionPreview } from './ChangeList'
import { Inspector, type InspectorSelection } from './Inspector'
import { changeKinds, kindLabels, kindMarks, pathLabel } from './detailPresentation'
import { PanelEntries } from './PanelEntries'
import { PanelDisclosure } from './PanelDisclosure'
import './changePanel.css'

export type { InspectorSelection } from './Inspector'
export type ChangeScope = 'all' | 'table'

export interface ChangePanelProps {
  diff: DiffResult
  projection?: TableProjection | null
  events: readonly ChangeEvent[]
  scope: ChangeScope
  onScopeChange: (scope: ChangeScope) => void
  kinds: readonly ChangeKind[]
  onKindsChange: (kinds: ChangeKind[]) => void
  selection: InspectorSelection | null
  onEventSelect: (event: ChangeEvent) => void
  hiddenReason?: string
  onReveal?: () => void
  onCollapse?: () => void
  onFocusRows?: (rowIds: readonly string[]) => void
  onResetFilters?: () => void
}

function KindPicker({
  kinds,
  onChange,
}: {
  kinds: readonly ChangeKind[]
  onChange: (kinds: ChangeKind[]) => void
}) {
  const [open, setOpen] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !host.current?.contains(event.target)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div
      className="jds-kind-picker"
      ref={host}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <button
        type="button"
        ref={trigger}
        className="jds-picker-trigger"
        aria-label="Filter change types"
        aria-expanded={open}
        data-filtered={kinds.length < changeKinds.length}
        onClick={() => setOpen(!open)}
      >
        <ListFilter size={14} />
        {kinds.length < 4 ? `${kinds.length} types` : 'Types'}
        <ChevronDown size={12} />
      </button>
      {open && (
        <fieldset className="jds-kind-menu">
          <legend>Change types</legend>
          {changeKinds.map((kind) => (
            <label key={kind} data-kind={kind}>
              <input
                type="checkbox"
                checked={kinds.includes(kind)}
                onChange={() =>
                  onChange(
                    kinds.includes(kind) ? kinds.filter((item) => item !== kind) : [...kinds, kind],
                  )
                }
              />
              <span className="jds-kind-marker">{kindMarks[kind]}</span>
              {kindLabels[kind]}
            </label>
          ))}
        </fieldset>
      )}
    </div>
  )
}

function Patterns({
  projection,
  events,
  selection,
  onEventSelect,
  onFocusRows,
}: Pick<
  ChangePanelProps,
  'projection' | 'events' | 'selection' | 'onEventSelect' | 'onFocusRows'
>) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const patterns = useMemo(() => (projection ? getPatterns(projection) : []), [projection])
  const filtered = useMemo(() => {
    if (!projection) return []
    const allowed = new Set(events.map((event) => event.id))
    return patterns.flatMap((group) => {
      const members = group.events.filter((event) => allowed.has(event.id))
      const rows = new Set(
        members.map((event) => toPointer(event.path.slice(0, projection.path.length + 1))),
      )
      const rowIds = group.rowIds.filter((id) => rows.has(id))
      return rowIds.length > 1 ? [{ ...group, events: members, rowIds }] : []
    })
  }, [patterns, events, projection])
  if (!projection || !filtered.length)
    return (
      <div className="jds-panel-empty">
        <Repeat2 size={23} />
        <strong>No recurring changes</strong>
        <p>
          {projection
            ? 'No exact field transition repeats across the matching rows.'
            : 'Choose a table to compare field transitions across its rows.'}
        </p>
      </div>
    )
  return (
    <div className="jds-pattern-scroll" role="region" aria-label="Repeated changes" tabIndex={0}>
      <div className="jds-pattern-scope">
        <Layers2 size={13} />
        {projection.label}
        <small>
          {filtered.length} {filtered.length === 1 ? 'pattern' : 'patterns'}
        </small>
      </div>
      {filtered.map((group) => {
        const open = expanded.has(group.id)
        return (
          <section className="jds-pattern" key={group.id}>
            <button
              type="button"
              className="jds-pattern-trigger"
              aria-expanded={open}
              onClick={() => {
                const next = new Set(expanded)
                if (open) next.delete(group.id)
                else next.add(group.id)
                setExpanded(next)
              }}
            >
              <Repeat2 size={16} />
              <span>
                <strong>{group.label}</strong>
                <TransitionPreview event={group} />
              </span>
              <small>{group.rowIds.length} rows</small>
              <ChevronRight size={13} className={open ? 'jds-turned' : ''} />
            </button>
            <PanelDisclosure open={open}>
              {() => (
                <>
                  {onFocusRows && (
                    <button
                      className="jds-focus-pattern"
                      type="button"
                      onClick={() => onFocusRows(group.rowIds)}
                    >
                      <Filter size={13} /> Focus these rows
                    </button>
                  )}
                  <PanelEntries
                    items={group.events}
                    label="matching changes"
                    activeId={selection?.event?.id}
                  >
                    {(event) => (
                      <EventEntry
                        key={event.id}
                        event={event}
                        label={pathLabel(
                          event.path.slice(projection.path.length, projection.path.length + 1),
                        )}
                        selected={selection?.event?.id === event.id}
                        onSelect={onEventSelect}
                      />
                    )}
                  </PanelEntries>
                </>
              )}
            </PanelDisclosure>
          </section>
        )
      })}
    </div>
  )
}

export function ChangePanel(props: ChangePanelProps) {
  const {
    diff,
    projection,
    events,
    scope,
    onScopeChange,
    kinds,
    onKindsChange,
    selection,
    onEventSelect,
    onCollapse,
    onResetFilters,
    hiddenReason,
    onReveal,
  } = props
  const [tab, setTab] = useState<'changes' | 'patterns'>('changes')
  const total = scope === 'table' ? (projection?.events.length ?? 0) : diff.events.length
  return (
    <aside className="jds-panel" aria-label="Change explorer">
      <div className="jds-panel-heading">
        <ListTree size={17} />
        <h2>Change explorer</h2>
        {onCollapse && (
          <button
            type="button"
            className="jds-panel-icon"
            aria-label="Collapse change panel"
            title="Collapse change panel"
            onClick={onCollapse}
          >
            <PanelRightClose size={16} />
          </button>
        )}
      </div>
      <div className="jds-log-tabs" role="group" aria-label="Change explorer views">
        <button type="button" aria-pressed={tab === 'changes'} onClick={() => setTab('changes')}>
          Changes <span>{diff.events.length.toLocaleString()}</span>
        </button>
        <button type="button" aria-pressed={tab === 'patterns'} onClick={() => setTab('patterns')}>
          <Repeat2 size={14} /> Patterns
        </button>
      </div>
      {tab === 'changes' ? (
        <>
          <div className="jds-log-controls">
            <div className="jds-scope-select">
              <select
                aria-label="Change list scope"
                value={scope}
                onChange={(e) => onScopeChange(e.target.value as ChangeScope)}
              >
                <option value="all">All changes</option>
                <option value="table" disabled={!projection}>
                  Current table
                </option>
              </select>
              <ChevronDown size={12} />
            </div>
            <KindPicker kinds={kinds} onChange={onKindsChange} />
            <span
              className="jds-visible-events"
              aria-label={`${events.length} of ${total} changes in scope`}
            >
              {events.length.toLocaleString()} shown
            </span>
          </div>
          {events.length ? (
            <ChangeList
              events={events}
              projection={projection}
              selection={selection}
              onEventSelect={onEventSelect}
            />
          ) : (
            <div className="jds-panel-empty">
              {diff.events.length ? <SearchX size={24} /> : <CircleCheck size={25} />}
              <strong>{diff.events.length ? 'No matching changes' : 'Snapshots match'}</strong>
              <p>
                {diff.events.length
                  ? 'Try a different search, change type, or scope.'
                  : 'The two snapshots have identical JSON content.'}
              </p>
              {!!diff.events.length && onResetFilters && (
                <button type="button" className="jds-empty-action" onClick={onResetFilters}>
                  Reset filters
                </button>
              )}
            </div>
          )}
        </>
      ) : (
        <Patterns {...props} />
      )}
      <Inspector
        selection={selection}
        onEventSelect={onEventSelect}
        hiddenReason={hiddenReason}
        onReveal={onReveal}
      />
    </aside>
  )
}
