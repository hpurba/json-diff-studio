import { useCallback, useMemo, useState } from 'react'
import {
  getSlot,
  toPointer,
  type ChangeEvent,
  type ChangeKind,
  type DiffResult,
  type JsonPath,
  type ValueSlot,
} from '../core'
import {
  inferProjections,
  listObjectBranches,
  projectTable,
  type ProjectionSpec,
} from '../projection'
import type { DisplayedAxes, GridTarget } from './grid'
import {
  detailFor,
  gridTarget,
  isPrefix,
  selectionForEvent,
  targetForEvent,
  type ViewerSelection,
} from './selection'

export const allKinds: readonly ChangeKind[] = ['modified', 'added', 'removed', 'typeChanged']
export interface ViewFilters {
  query: string
  kinds: readonly ChangeKind[]
  scope: 'all' | 'table'
  changedRows: boolean
  changedFields: boolean
  hidden: readonly string[]
  rowSubset: readonly string[] | null
}
const fullView: ViewFilters = {
  query: '',
  kinds: allKinds,
  scope: 'all',
  changedRows: false,
  changedFields: false,
  hidden: [],
  rowSubset: null,
}
export interface SelectionOptions {
  selection?: ViewerSelection | null
  defaultSelection?: ViewerSelection | null
  onSelectionChange?: (s: ViewerSelection | null) => void
}
const equalIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((s, i) => s === b[i])
const objectAt = (diff: DiffResult, path: JsonPath) =>
  [diff.before, diff.after].some((root) => {
    const slot = getSlot(root, path)
    return (
      slot.present &&
      typeof slot.value === 'object' &&
      slot.value !== null &&
      !Array.isArray(slot.value)
    )
  })
function searchableValue(slot: ValueSlot): string {
  if (!slot.present) return 'Missing'
  const pending = [slot.value]
  const words: string[] = []
  while (pending.length) {
    const value = pending.pop()!
    if (value !== null && typeof value === 'object') {
      for (const [name, child] of Object.entries(value)) {
        words.push(name)
        pending.push(child)
      }
    } else words.push(String(value))
  }
  return words.join('\n')
}
export function useWorkspace(
  diff: DiffResult,
  projections: readonly ProjectionSpec[] | undefined,
  options: SelectionOptions,
) {
  const specs = useMemo(
    () =>
      projections?.length
        ? projections.filter((s) => objectAt(diff, s.path))
        : inferProjections(diff),
    [diff, projections],
  )
  const branches = useCallback(() => listObjectBranches(diff), [diff])
  const [manual, setManual] = useState<JsonPath | null>(null)
  const [internalSelection, setInternalSelection] = useState<ViewerSelection | null>(() => {
    if (options.defaultSelection !== undefined) return options.defaultSelection
    if (!diff.events.length) return null
    const spec = specs[0]
    const event = diff.events.find((e) => spec && isPrefix(spec.path, e.path)) ?? diff.events[0]
    return { projectionPath: spec?.path ?? null, rowPath: null, fieldPath: null, eventId: event.id }
  })
  const selected = options.selection !== undefined ? options.selection : internalSelection
  const [lastControlled, setLastControlled] = useState(options.selection)
  if (options.selection !== lastControlled) {
    setLastControlled(options.selection)
    setManual(null)
  }
  const currentPath = manual ?? selected?.projectionPath ?? specs[0]?.path ?? null
  const pointer = currentPath && toPointer(currentPath)
  const spec = useMemo(
    () =>
      specs.find((s) => toPointer(s.path) === pointer) ??
      (currentPath && objectAt(diff, currentPath) ? { path: currentPath } : null),
    [specs, pointer, currentPath, diff],
  )
  const table = useMemo(() => spec && projectTable(diff, spec), [diff, spec])
  const setSelection = useCallback(
    (s: ViewerSelection | null) => {
      if (options.selection === undefined) setInternalSelection(s)
      options.onSelectionChange?.(s)
    },
    [options.selection, options.onSelectionChange],
  )
  const [view, setView] = useState<ViewFilters>(fullView)
  const update = (changes: Partial<ViewFilters>) => setView((prev) => ({ ...prev, ...changes }))
  const [previous, setPrevious] = useState<{ view: ViewFilters; path: JsonPath | null } | null>(
    null,
  )
  const restore = () => {
    setView(fullView)
    setPrevious(null)
  }
  const undoReveal = () => {
    if (previous) {
      setView(previous.view)
      setManual(previous.path)
      setPrevious(null)
    }
  }
  const choose = (path: JsonPath) => {
    setManual(path)
    update({ hidden: [], rowSubset: null })
    setPrevious(null)
  }
  const rowIds = useMemo(
    () =>
      table?.rows
        .filter(
          (r) =>
            (!view.changedRows || r.status !== 'unchanged') &&
            (!view.rowSubset || view.rowSubset.includes(r.id)),
        )
        .map((r) => r.id) ?? [],
    [table, view.changedRows, view.rowSubset],
  )
  const columnIds = useMemo(
    () =>
      table?.columns
        .filter(
          (c) => (!view.changedFields || c.changedValueCount > 0) && !view.hidden.includes(c.id),
        )
        .map((c) => c.id) ?? [],
    [table, view.changedFields, view.hidden],
  )
  const [axes, setAxes] = useState<DisplayedAxes>(() => ({
    rowIds: [...rowIds],
    columnIds: [...columnIds],
  }))
  const onAxes = useCallback(
    (next: DisplayedAxes) =>
      setAxes((old) =>
        equalIds(old.rowIds, next.rowIds) && equalIds(old.columnIds, next.columnIds) ? old : next,
      ),
    [],
  )
  const selectionEvent =
    selected?.eventId != null ? diff.byPointer.get(selected.eventId) : undefined
  const target = useMemo(
    () => (selectionEvent ? targetForEvent(selectionEvent, table) : gridTarget(selected, table)),
    [selectionEvent, selected, table],
  )
  const detail = useMemo(() => {
    // A hidden selection keeps the record interpretation of its original table.
    // An array index at the same raw pointer can represent an unrelated value.
    if (selected?.eventId === null && selected.projectionPath && selected.rowPath) {
      const sourcePointer = toPointer(selected.projectionPath)
      if (sourcePointer !== table?.pointer) {
        const source = specs.find((section) => toPointer(section.path) === sourcePointer)
        return detailFor(
          diff,
          selected,
          projectTable(diff, source ?? { path: selected.projectionPath }),
        )
      }
    }
    return detailFor(diff, selected, table)
  }, [diff, selected, table, specs])
  const selectGrid = useCallback(
    (t: GridTarget) => {
      if (!table) return
      const row = table.rowById.get(t.rowId)
      if (row)
        setSelection({
          projectionPath: table.path,
          rowPath: row.path,
          fieldPath: t.columnId !== null ? (table.columnById.get(t.columnId)?.path ?? null) : null,
          eventId: null,
        })
    },
    [table, setSelection],
  )
  const selectEvent = useCallback(
    (event: ChangeEvent) => {
      let destination = table
      if (!table || (!isPrefix(table.path, event.path) && !isPrefix(event.path, table.path))) {
        const match = specs
          .filter((s) => isPrefix(s.path, event.path))
          .sort((a, b) => b.path.length - a.path.length)[0]
        if (match) {
          setManual(match.path)
          destination = projectTable(diff, match)
        }
      }
      setSelection(selectionForEvent(event, destination))
    },
    [diff, specs, setSelection, table],
  )
  const searchIndex = useMemo(
    () =>
      new Map(
        diff.events.map((e) => [
          e.id,
          [e.pointer, searchableValue(e.before), searchableValue(e.after)].join('\n').toLowerCase(),
        ]),
      ),
    [diff],
  )
  const events = useMemo(() => {
    const list = view.scope === 'all' ? diff.events : (table?.events ?? [])
    const needle = view.query.toLowerCase()
    const filtered = list.filter(
      (e) => view.kinds.includes(e.kind) && (!needle || searchIndex.get(e.id)?.includes(needle)),
    )
    if (view.scope === 'table' && table) {
      const rank = (visible: readonly string[], all: readonly { id: string }[]) =>
        new Map([...new Set([...visible, ...all.map((v) => v.id)])].map((id, index) => [id, index]))
      const rows = rank(axes.rowIds, table.rows),
        cols = rank(axes.columnIds, table.columns)
      const ranks = new Map(
        filtered.map((e) => {
          const t = targetForEvent(e, table)
          return [
            e.id,
            [
              t ? (rows.get(t.rowId) ?? -1) : -1,
              t?.columnId != null ? (cols.get(t.columnId) ?? -1) : -1,
            ],
          ]
        }),
      )
      filtered.sort((a, b) => {
        const x = ranks.get(a.id)!,
          y = ranks.get(b.id)!
        return x[0] - y[0] || x[1] - y[1] || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
      })
    }
    return filtered
  }, [diff, table, view.scope, view.query, view.kinds, searchIndex, axes])
  const selectedId =
    selected?.eventId ?? (detail?.events.length === 1 ? detail.events[0].id : undefined)
  const index = events.findIndex((e) => e.id === selectedId)
  const step = (direction: number) => {
    if (events.length)
      selectEvent(
        events[
          index < 0
            ? direction > 0
              ? 0
              : events.length - 1
            : (index + direction + events.length) % events.length
        ],
      )
  }
  let hiddenReason: string | undefined
  if (selected && detail) {
    if (
      target &&
      (!rowIds.includes(target.rowId) ||
        (target.columnId !== null && !columnIds.includes(target.columnId)))
    )
      hiddenReason = 'This selection is hidden by the current table view.'
    else if (selected.eventId !== null && !events.some((e) => e.id === selected.eventId))
      hiddenReason = 'This event is outside the current change-list filters.'
    else if (selected.projectionPath && pointer !== toPointer(selected.projectionPath) && !target)
      hiddenReason = 'This selection belongs to another table section.'
  }
  const outsideTable =
    !!selectionEvent &&
    !!table &&
    !isPrefix(table.path, selectionEvent.path) &&
    !isPrefix(selectionEvent.path, table.path)
  const discloseOnly = !hiddenReason && outsideTable
  if (discloseOnly) hiddenReason = 'This event is outside the active table.'
  const reveal = () => {
    setPrevious({ view, path: currentPath })
    setView(fullView)
    if (selected?.projectionPath) setManual(selected.projectionPath)
  }
  const filtered =
    view.query !== '' ||
    view.kinds.length !== allKinds.length ||
    view.scope !== 'all' ||
    view.changedRows ||
    view.changedFields ||
    view.hidden.length > 0 ||
    view.rowSubset !== null
  return {
    specs,
    branches,
    spec,
    choose,
    table,
    view,
    update,
    rowIds,
    columnIds,
    axes,
    onAxes,
    selected,
    target,
    detail,
    selectGrid,
    selectEvent,
    events,
    index,
    step,
    hiddenReason,
    reveal: discloseOnly ? undefined : reveal,
    previous,
    undoReveal,
    restore,
    filtered,
    setSelection,
  }
}
