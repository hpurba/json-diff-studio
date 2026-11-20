import {
  childSlot,
  compactValue,
  getSlot,
  isJsonObject,
  jsonType,
  MISSING,
  toPointer,
} from '../core'
import type { ChangeEvent, ChangeKind, DiffResult, JsonPath, JsonValue, ValueSlot } from '../core'

export type ProjectedStatus = ChangeKind | 'unchanged' | 'absent'
export interface ColumnSpec {
  readonly path: JsonPath
  readonly label?: string
  readonly format?: (value: JsonValue) => string
}
export interface ProjectionSpec {
  readonly path: JsonPath
  readonly label?: string
  /** Configured columns come first. Additional immediate fields from either snapshot follow. */
  readonly columns?: readonly ColumnSpec[]
}
interface SourceLocation {
  readonly path: JsonPath
  readonly before: ValueSlot
  readonly after: ValueSlot
  readonly status: ProjectedStatus
  readonly events: readonly ChangeEvent[]
}
export interface TableRow extends SourceLocation {
  readonly id: string
  readonly name: string
  readonly changedFieldCount: number
}
export interface TableColumn extends ColumnSpec {
  /** Relative pointer, independent of label and of the containing row. */
  readonly id: string
  readonly label: string
  readonly status: ProjectedStatus
  readonly changedValueCount: number
}
export interface TableCell extends SourceLocation {
  readonly pointer: string
  readonly display: string
}
export interface TableSummary {
  readonly changedRows: number
  readonly modifiedCells: number
  readonly addedRows: number
  readonly removedRows: number
  readonly addedColumns: number
  readonly removedColumns: number
  readonly addedCells: number
  readonly removedCells: number
}
export interface TableProjection extends SourceLocation {
  readonly pointer: string
  readonly label: string
  readonly rows: readonly TableRow[]
  readonly columns: readonly TableColumn[]
  readonly rowById: ReadonlyMap<string, TableRow>
  readonly columnById: ReadonlyMap<string, TableColumn>
  readonly summary: TableSummary
  cell(rowId: string, columnId: string): TableCell | undefined
}

function names(slot: ValueSlot): string[] {
  return slot.present && isJsonObject(slot.value) ? Object.keys(slot.value) : []
}

function fieldSlot(row: ValueSlot, path: JsonPath): ValueSlot {
  if (!row.present || !isJsonObject(row.value)) return MISSING
  let slot = row
  for (const key of path) {
    const child = childSlot(slot, key)
    if (!child.present) return MISSING
    slot = child
  }
  return slot
}

/** Used only when an ancestor type replacement covers values at a deeper explicit path. */
function equalValues(a: JsonValue, b: JsonValue): boolean {
  if (a === b) return true
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => equalValues(v, b[i]!))
  }
  if (isJsonObject(a) && isJsonObject(b)) {
    const keys = Object.keys(a)
    return (
      keys.length === Object.keys(b).length &&
      keys.every((key) => Object.hasOwn(b, key) && equalValues(a[key]!, b[key]!))
    )
  }
  return false
}

function statusOf(
  path: JsonPath,
  left: ValueSlot,
  right: ValueSlot,
  events: readonly ChangeEvent[],
): ProjectedStatus {
  if (!left.present) return right.present ? 'added' : 'absent'
  if (!right.present) return 'removed'
  if (jsonType(left.value) !== jsonType(right.value)) return 'typeChanged'
  if (left.value === right.value || events.length === 0) return 'unchanged'
  if (
    events.length === 1 &&
    events[0]!.path.length < path.length &&
    equalValues(left.value, right.value)
  ) {
    return 'unchanged'
  }
  return 'modified'
}

function union(a: string[], b: string[]): string[] {
  return [...new Set([...a, ...b])]
}
const noEvents: readonly ChangeEvent[] = []

export function projectTable(diff: DiffResult, spec: ProjectionSpec): TableProjection {
  const { path } = spec
  const before = getSlot(diff.before, path)
  const after = getSlot(diff.after, path)
  const events = before.present || after.present ? diff.eventsAt(path) : noEvents
  const rowNames = union(names(before), names(after))
  const definitions = new Map<string, ColumnSpec>()
  for (const column of spec.columns ?? []) {
    if (!column.path.length) throw new TypeError('A data column requires a non-empty relative path')
    const id = toPointer(column.path)
    if (definitions.has(id)) throw new TypeError('Duplicate column path ' + id)
    definitions.set(id, column)
  }
  // An array at the container is a structural value, never a collection of named rows.
  const beforeRecords = before.present && isJsonObject(before.value) ? before : MISSING
  const afterRecords = after.present && isJsonObject(after.value) ? after : MISSING
  const records = rowNames.map((name) => {
    const rowPath = [...path, name]
    const left = childSlot(beforeRecords, name)
    const right = childSlot(afterRecords, name)
    for (const field of union(names(left), names(right))) {
      const id = toPointer([field])
      if (!definitions.has(id)) definitions.set(id, { path: [field] })
    }
    const rowEvents = diff.eventsAt(rowPath)
    return {
      id: toPointer(rowPath),
      name,
      path: rowPath,
      before: left,
      after: right,
      events: rowEvents,
      status: statusOf(rowPath, left, right, rowEvents),
    }
  })

  const axes = [...definitions].map(([id, definition]) => ({
    id,
    definition,
    hasBefore: false,
    hasAfter: false,
    changed: 0,
  }))
  const rowById = new Map<string, TableRow>()
  const cellsByRow = new Map<string, Map<string, TableCell>>()
  const summary = {
    changedRows: 0,
    modifiedCells: 0,
    addedRows: 0,
    removedRows: 0,
    addedColumns: 0,
    removedColumns: 0,
    addedCells: 0,
    removedCells: 0,
  }

  for (const record of records) {
    const cells = new Map<string, TableCell>()
    let changedFieldCount = 0
    for (const axis of axes) {
      const column = axis.definition
      const left = fieldSlot(record.before, column.path)
      const right = fieldSlot(record.after, column.path)
      axis.hasBefore ||= left.present
      axis.hasAfter ||= right.present
      const cellPath = [...record.path, ...column.path]
      const cellEvents =
        (left.present || right.present) && record.events.length ? diff.eventsAt(cellPath) : noEvents
      const status = statusOf(cellPath, left, right, cellEvents)
      if (status !== 'absent' && status !== 'unchanged') {
        changedFieldCount++
        axis.changed++
        if (status === 'added') summary.addedCells++
        else if (status === 'removed') summary.removedCells++
        else summary.modifiedCells++
      }
      const displayed = right.present ? right : left
      const display = !displayed.present
        ? 'Absent'
        : column.format
          ? column.format(displayed.value)
          : compactValue(displayed)
      cells.set(axis.id, {
        path: cellPath,
        pointer: record.id + axis.id,
        before: left,
        after: right,
        status,
        events: cellEvents,
        display,
      })
    }
    if (record.status !== 'unchanged') summary.changedRows++
    if (record.status === 'added') summary.addedRows++
    if (record.status === 'removed') summary.removedRows++
    cellsByRow.set(record.id, cells)
    rowById.set(record.id, { ...record, changedFieldCount })
  }

  const columns = axes.map(({ id, definition, hasBefore, hasAfter, changed }): TableColumn => {
    let status: ProjectedStatus = changed ? 'modified' : 'unchanged'
    if (hasAfter && !hasBefore) {
      status = 'added'
      summary.addedColumns++
    } else if (hasBefore && !hasAfter) {
      status = 'removed'
      summary.removedColumns++
    } else if (!hasBefore && !hasAfter) status = 'absent'
    return {
      ...definition,
      id,
      label:
        definition.label ??
        (definition.path.length === 1 ? definition.path[0] || '(empty name)' : id),
      status,
      changedValueCount: changed,
    }
  })
  return {
    path,
    pointer: toPointer(path),
    label: spec.label ?? (path.at(-1) || (path.length ? '(empty name)' : 'Root')),
    before,
    after,
    events,
    status: statusOf(path, before, after, events),
    rows: [...rowById.values()],
    columns,
    rowById,
    columnById: new Map(columns.map((column) => [column.id, column])),
    summary,
    cell: (rowId, columnId) => cellsByRow.get(rowId)?.get(columnId),
  }
}
