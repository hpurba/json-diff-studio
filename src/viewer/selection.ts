import {
  getSlot,
  isPathPrefix,
  toPointer,
  type ChangeEvent,
  type DiffResult,
  type JsonPath,
} from '../core'
import type { TableProjection } from '../projection'
import type { InspectorSelection } from './ChangePanel'
import type { GridTarget } from './grid'

export interface ViewerSelection {
  projectionPath: JsonPath | null
  rowPath: JsonPath | null
  fieldPath: JsonPath | null
  eventId: string | null
}
export const isPrefix = isPathPrefix

export function targetForEvent(
  event: ChangeEvent,
  table: TableProjection | null,
): GridTarget | null {
  if (!table || !isPrefix(table.path, event.path) || event.path.length <= table.path.length)
    return null
  const rowId = toPointer(event.path.slice(0, table.path.length + 1))
  if (!table.rowById.has(rowId)) return null
  const relative = event.path.slice(table.path.length + 1)
  // Prefer the most specific configured column that contains this event.
  let match: { path: JsonPath; id: string } | undefined
  for (const column of table.columns) {
    if (
      column.path.length &&
      isPrefix(column.path, relative) &&
      (!match || match.path.length < column.path.length)
    )
      match = column
  }
  return { rowId, columnId: match?.id ?? null }
}

export function selectionForEvent(
  event: ChangeEvent,
  table: TableProjection | null,
): ViewerSelection {
  const target = targetForEvent(event, table)
  return {
    projectionPath: table?.path ?? null,
    rowPath: target ? table!.rowById.get(target.rowId)!.path : null,
    fieldPath: target?.columnId != null ? table!.columnById.get(target.columnId)!.path : null,
    eventId: event.id,
  }
}
export function gridTarget(
  selection: ViewerSelection | null,
  table: TableProjection | null,
): GridTarget | null {
  if (
    !selection ||
    !table ||
    selection.projectionPath === null ||
    toPointer(selection.projectionPath) !== table.pointer ||
    !selection.rowPath
  )
    return null
  return {
    rowId: toPointer(selection.rowPath),
    columnId: selection.fieldPath && toPointer(selection.fieldPath),
  }
}
export function detailFor(
  diff: DiffResult,
  selection: ViewerSelection | null,
  table: TableProjection | null,
): InspectorSelection | null {
  if (!selection) return null
  const event = selection.eventId !== null ? diff.byPointer.get(selection.eventId) : undefined
  if (event)
    return { path: event.path, before: event.before, after: event.after, events: [event], event }
  const target = gridTarget(selection, table)
  if (target && table) {
    const location =
      target.columnId === null
        ? table.rowById.get(target.rowId)
        : table.cell(target.rowId, target.columnId)
    if (location) return location
  }
  const base = selection.rowPath ?? selection.projectionPath
  if (base === null) return null
  const path = [...base, ...(selection.fieldPath ?? [])]
  return {
    path,
    before: getSlot(diff.before, path),
    after: getSlot(diff.after, path),
    events: diff.eventsAt(path),
  }
}
