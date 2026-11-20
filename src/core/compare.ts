import { childSlot, isJsonObject, jsonType, toPointer, validateJson } from './json'
import type { JsonPath, JsonValue, ValueSlot } from './json'

export type ChangeKind = 'added' | 'removed' | 'modified' | 'typeChanged'
export interface ChangeEvent {
  readonly id: string
  readonly pointer: string
  readonly path: JsonPath
  readonly kind: ChangeKind
  readonly before: ValueSlot
  readonly after: ValueSlot
}

export interface DiffResult {
  readonly before: JsonValue
  readonly after: JsonValue
  readonly events: readonly ChangeEvent[]
  readonly byPointer: ReadonlyMap<string, ChangeEvent>
  readonly counts: Readonly<Record<ChangeKind, number>>
  /** All descendant events, or the one structural event covering this path. */
  eventsAt(path: JsonPath): readonly ChangeEvent[]
}

interface IndexNode {
  children: Map<string, IndexNode>
  events: ChangeEvent[]
  terminal?: ChangeEvent
}
const makeNode = (): IndexNode => ({ children: new Map(), events: [] })
const noEvents: readonly ChangeEvent[] = Object.freeze([])

export function compareJson(before: unknown, after: unknown): DiffResult {
  validateJson(before)
  validateJson(after)
  const root = makeNode()
  const byPointer = new Map<string, ChangeEvent>()
  const counts = { added: 0, removed: 0, modified: 0, typeChanged: 0 }

  function emit(path: JsonPath, kind: ChangeKind, left: ValueSlot, right: ValueSlot) {
    const pointer = toPointer(path)
    const event: ChangeEvent = { id: pointer, pointer, path, kind, before: left, after: right }
    counts[kind]++
    byPointer.set(pointer, event)
    let node = root
    node.events.push(event)
    for (const key of path) {
      let child = node.children.get(key)
      if (!child) {
        child = makeNode()
        node.children.set(key, child)
      }
      node = child
      node.events.push(event)
    }
    node.terminal = event
  }

  const pending: { path: JsonPath; left: ValueSlot; right: ValueSlot }[] = [
    { path: [], left: { present: true, value: before }, right: { present: true, value: after } },
  ]
  while (pending.length) {
    const { path, left, right } = pending.pop()!
    if (!left.present || !right.present) {
      emit(path, left.present ? 'removed' : 'added', left, right)
      continue
    }
    const a = left.value
    const b = right.value
    if (a === b) continue
    if (jsonType(a) !== jsonType(b)) {
      emit(path, 'typeChanged', left, right)
      continue
    }
    if (Array.isArray(a) && Array.isArray(b)) {
      for (let i = Math.max(a.length, b.length) - 1; i >= 0; i--) {
        const key = String(i)
        pending.push({
          path: [...path, key],
          left: childSlot(left, key),
          right: childSlot(right, key),
        })
      }
    } else if (isJsonObject(a) && isJsonObject(b)) {
      // Code-unit ordering is deterministic across hosts and source key order.
      const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()
      for (let i = keys.length - 1; i >= 0; i--) {
        const key = keys[i]!
        pending.push({
          path: [...path, key],
          left: childSlot(left, key),
          right: childSlot(right, key),
        })
      }
    } else {
      emit(path, 'modified', left, right)
    }
  }

  return {
    before,
    after,
    events: root.events,
    byPointer,
    counts,
    eventsAt(path) {
      let node = root
      for (const key of path) {
        if (node.terminal) return node.terminal.kind === 'modified' ? noEvents : node.events
        const child = node.children.get(key)
        if (!child) return noEvents
        node = child
      }
      return node.events
    },
  }
}
