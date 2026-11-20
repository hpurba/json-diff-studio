import { jsonType, type ChangeKind, type JsonPath, type ValueSlot } from '../core'

export const changeKinds: ChangeKind[] = ['modified', 'added', 'removed', 'typeChanged']

export const kindLabels: Record<ChangeKind | 'unchanged' | 'absent', string> = {
  modified: 'Modified',
  added: 'Added',
  removed: 'Removed',
  typeChanged: 'Type changed',
  unchanged: 'Unchanged',
  absent: 'Absent',
}

export const kindMarks: Record<keyof typeof kindLabels, string> = {
  modified: '~',
  added: '+',
  removed: '−',
  typeChanged: '⇄',
  unchanged: '=',
  absent: '∅',
}

export function pathLabel(path: JsonPath): string {
  return path.length ? path.map((part) => (part === '' ? '""' : part)).join(' / ') : 'Root'
}

export function slotType(slot: ValueSlot): string {
  return slot.present ? jsonType(slot.value) : 'missing'
}

export function slotPreview(slot: ValueSlot): string {
  if (!slot.present) return 'Missing'
  const value = slot.value
  if (Array.isArray(value)) return `[${value.length} ${value.length === 1 ? 'item' : 'items'}]`
  if (value !== null && typeof value === 'object') {
    const size = Object.keys(value).length
    return `{${size} ${size === 1 ? 'property' : 'properties'}}`
  }
  // Keep the change list compact. The selected inspector always has the exact value.
  if (typeof value === 'string') {
    const excerpt = value.length > 70 ? `${value.slice(0, 70)}…` : value
    return JSON.stringify(excerpt)
  }
  return String(value)
}

export function rawValue(slot: ValueSlot): string {
  if (!slot.present) return 'Missing'
  return typeof slot.value === 'string' ? slot.value : JSON.stringify(slot.value, null, 2)
}

export function visibleWhitespace(value: string): string {
  return value.replace(/[ \t\r\n]/g, (character) => {
    if (character === ' ') return '·'
    if (character === '\t') return '⇥\t'
    if (character === '\r') return '␍'
    return '↵\n'
  })
}
