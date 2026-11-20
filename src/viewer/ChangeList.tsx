import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, ChevronRight, Folder, FolderOpen, Rows3 } from 'lucide-react'
import { isPathPrefix, toPointer, type ChangeEvent, type JsonPath } from '../core'
import type { TableProjection } from '../projection'
import { kindLabels, kindMarks, pathLabel, slotPreview } from './detailPresentation'
import type { InspectorSelection } from './Inspector'
import { PanelEntries } from './PanelEntries'
import { PanelDisclosure } from './PanelDisclosure'

type RowGroup = { id: string; path: JsonPath; events: ChangeEvent[] }
interface Section {
  id: string
  path: JsonPath
  label: string
  groups: Map<string, RowGroup>
  entries: (RowGroup | ChangeEvent)[]
  count: number
}

function groupEvents(events: readonly ChangeEvent[], table?: TableProjection | null) {
  const sections = new Map<string, Section>()
  const locations = new Map<string, { section: string; row?: string }>()
  for (const event of events) {
    const inTable = table && isPathPrefix(table.path, event.path)
    const path = inTable ? table.path : event.path.length > 1 ? event.path.slice(0, 1) : []
    const id = toPointer(path)
    let section = sections.get(id)
    if (!section) {
      section = {
        id,
        path,
        label: inTable ? table.label : pathLabel(path),
        groups: new Map(),
        entries: [],
        count: 0,
      }
      sections.set(id, section)
    }
    section.count += 1
    const rowPath = event.path.slice(0, path.length + 1)
    const rowId = toPointer(rowPath)
    const isRow = (inTable && table.rowById.has(rowId)) || event.path.length > path.length + 1
    if (!isRow) {
      section.entries.push(event)
      locations.set(event.id, { section: id })
      continue
    }
    let row = section.groups.get(rowId)
    if (!row) {
      row = { id: rowId, path: rowPath, events: [] }
      section.groups.set(rowId, row)
      section.entries.push(row)
    }
    row.events.push(event)
    locations.set(event.id, { section: id, row: rowId })
  }
  return { sections: [...sections.values()], locations }
}

export function TransitionPreview({ event }: { event: Pick<ChangeEvent, 'before' | 'after'> }) {
  return (
    <span className="jds-transition-preview">
      <span>{slotPreview(event.before)}</span>
      <ArrowRight size={11} aria-label="to" />
      <span>{slotPreview(event.after)}</span>
    </span>
  )
}

export function EventEntry({
  event,
  label,
  field,
  selected,
  related,
  scrollTarget,
  onSelect,
}: {
  event: ChangeEvent
  label: string
  field?: string
  selected?: boolean
  related?: boolean
  scrollTarget?: boolean
  onSelect: (event: ChangeEvent) => void
}) {
  return (
    <button
      type="button"
      className="jds-event-entry"
      data-kind={event.kind}
      data-related={!!related}
      data-event-id={event.id}
      data-scroll-target={scrollTarget || undefined}
      aria-current={selected ? 'true' : undefined}
      title={event.pointer || '"" (root)'}
      onClick={() => onSelect(event)}
    >
      <span className="jds-event-mark" aria-label={kindLabels[event.kind]}>
        {kindMarks[event.kind]}
      </span>
      <span className="jds-event-lines">
        <span className="jds-event-line">
          <strong>{label}</strong>
          {field && <small>{field}</small>}
        </span>
        <TransitionPreview event={event} />
      </span>
    </button>
  )
}

function relativeLabel(event: ChangeEvent, parent: JsonPath, fallback: string) {
  return event.path.length === parent.length ? fallback : pathLabel(event.path.slice(parent.length))
}

export function ChangeList({
  events,
  projection,
  selection,
  onEventSelect,
}: {
  events: readonly ChangeEvent[]
  projection?: TableProjection | null
  selection: InspectorSelection | null
  onEventSelect: (event: ChangeEvent) => void
}) {
  const { sections, locations } = useMemo(
    () => groupEvents(events, projection),
    [events, projection],
  )
  const [overrides, setOverrides] = useState<Map<string, boolean>>(new Map())
  const list = useRef<HTMLDivElement>(null)
  const target = selection?.event ?? selection?.events[0]
  const location = target && locations.get(target.id)
  const selectedIds = useMemo(
    () => new Set(selection?.events.map((event) => event.id)),
    [selection],
  )
  const single =
    selection?.events.length === 1 && selection.events[0].pointer === toPointer(selection.path)
  const selected = selection?.event?.id ?? (single ? target?.id : undefined)

  // Opening ancestors here makes external grid and keyboard navigation discoverable,
  // while a manual collapse can still close the currently selected group.
  useEffect(() => {
    if (!location) return
    setOverrides((previous) => {
      const section = 'section' + location.section
      const row = location.row === undefined ? undefined : 'row' + location.row
      if (previous.get(section) !== false && (row === undefined || previous.get(row) !== false))
        return previous
      const next = new Map(previous)
      next.delete(section)
      if (row !== undefined) next.delete(row)
      return next
    })
  }, [target?.id, location?.section, location?.row])

  useEffect(() => {
    if (!list.current || !target) return
    const element = list.current
    const adjust = () => {
      const button = element.querySelector<HTMLElement>('[data-scroll-target="true"]')
      if (!button) return
      const row = button.getBoundingClientRect()
      const viewport = element.getBoundingClientRect()
      if (row.top < viewport.top + 24) element.scrollTop += row.top - viewport.top - 24
      else if (row.bottom > viewport.bottom) element.scrollTop += row.bottom - viewport.bottom + 4
    }
    const frame = requestAnimationFrame(adjust)
    const timer = setTimeout(adjust, 210)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
  }, [target, events, location?.section, location?.row])

  function toggle(key: string, currentlyOpen: boolean) {
    setOverrides((previous) => new Map(previous).set(key, !currentlyOpen))
  }
  function entry(event: ChangeEvent, label: string, field?: string) {
    return (
      <EventEntry
        key={event.id}
        event={event}
        label={label}
        field={field}
        selected={selected === event.id}
        scrollTarget={target?.id === event.id}
        related={selectedIds.has(event.id)}
        onSelect={onEventSelect}
      />
    )
  }
  return (
    <div
      className="jds-log-scroll"
      ref={list}
      role="region"
      aria-label="Grouped changes"
      tabIndex={0}
    >
      {sections.map((section, index) => {
        const sectionKey = 'section' + section.id
        const open =
          overrides.get(sectionKey) ?? (location ? location.section === section.id : index === 0)
        return (
          <section className="jds-log-section" key={section.id}>
            <button
              type="button"
              className="jds-log-heading"
              title={section.id || 'Root'}
              aria-expanded={open}
              onClick={() => toggle(sectionKey, open)}
            >
              {open ? <FolderOpen size={15} /> : <Folder size={15} />}
              <strong>{section.label}</strong>
              <span className="jds-section-count">{section.count}</span>
              <ChevronRight size={14} className={open ? 'jds-turned' : ''} />
            </button>
            <PanelDisclosure open={open}>
              {() => (
                <PanelEntries
                  items={section.entries}
                  label="entries"
                  activeId={
                    location?.section === section.id ? (location.row ?? target?.id) : undefined
                  }
                >
                  {(item) => {
                    if ('kind' in item)
                      return entry(item, relativeLabel(item, section.path, 'Entire section'))
                    const rowName = pathLabel(item.path.slice(-1))
                    if (item.events.length === 1) {
                      const event = item.events[0]
                      return entry(event, rowName, relativeLabel(event, item.path, 'Entire row'))
                    }
                    const rowKey = 'row' + item.id
                    const rowOpen = overrides.get(rowKey) ?? location?.row === item.id
                    return (
                      <div className="jds-log-row" key={item.id}>
                        <button
                          type="button"
                          className="jds-log-row-button"
                          aria-expanded={rowOpen}
                          onClick={() => toggle(rowKey, rowOpen)}
                        >
                          <ChevronRight size={13} className={rowOpen ? 'jds-turned' : ''} />
                          <Rows3 size={13} />
                          <strong>{rowName}</strong>
                          <small>{item.events.length} changes</small>
                        </button>
                        <PanelDisclosure open={rowOpen}>
                          {() => (
                            <div className="jds-nested-events">
                              <PanelEntries
                                items={item.events}
                                label="changes"
                                activeId={target?.id}
                              >
                                {(event) =>
                                  entry(
                                    event,
                                    relativeLabel(event, item.path, 'Entire row'),
                                    selected === event.id ? rowName : undefined,
                                  )
                                }
                              </PanelEntries>
                            </div>
                          )}
                        </PanelDisclosure>
                      </div>
                    )
                  }}
                </PanelEntries>
              )}
            </PanelDisclosure>
          </section>
        )
      })}
    </div>
  )
}
