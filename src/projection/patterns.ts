import { isJsonObject, isPathPrefix, toPointer } from '../core'
import type { ChangeEvent, JsonPath, ValueSlot } from '../core'
import type { TableProjection } from './table'

export interface ChangePattern {
  readonly id: string
  readonly field: JsonPath
  readonly label: string
  readonly before: ValueSlot
  readonly after: ValueSlot
  readonly rowIds: readonly string[]
  readonly events: readonly ChangeEvent[]
}

/** Typed transitions retain absence and recursively ignore object insertion order. */
function signature(path: JsonPath, before: ValueSlot, after: ValueSlot): string {
  return JSON.stringify([path, before, after], (_key, value) =>
    value && typeof value === 'object' && isJsonObject(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, value[key]]),
        )
      : value,
  )
}

export function getPatterns(table: TableProjection): ChangePattern[] {
  const groups = new Map<
    string,
    {
      field: JsonPath
      before: ValueSlot
      after: ValueSlot
      events: ChangeEvent[]
      rowIds: Set<string>
    }
  >()
  const rowLength = table.path.length + 1
  for (const event of table.events) {
    // Row/table structural events do not imply one transition for every field.
    if (!isPathPrefix(table.path, event.path) || event.path.length <= rowLength) continue
    const rowId = toPointer(event.path.slice(0, rowLength))
    if (!table.rowById.has(rowId)) continue
    const field = event.path.slice(rowLength)
    const id = signature(field, event.before, event.after)
    let group = groups.get(id)
    if (!group) {
      group = { field, before: event.before, after: event.after, events: [], rowIds: new Set() }
      groups.set(id, group)
    }
    group.events.push(event)
    group.rowIds.add(rowId)
  }
  const patterns: ChangePattern[] = []
  for (const [id, group] of groups) {
    if (group.rowIds.size < 2) continue
    const fieldPointer = toPointer(group.field)
    const label = table.columnById.get(fieldPointer)?.label ?? fieldPointer
    patterns.push({ ...group, id, label, rowIds: [...group.rowIds] })
  }
  return patterns.sort(
    (a, b) => b.rowIds.length - a.rowIds.length || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )
}
