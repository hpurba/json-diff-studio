import { getSlot, isJsonObject, toPointer } from '../core'
import type { DiffResult, JsonObject, JsonPath, JsonValue } from '../core'
import type { ProjectionSpec } from './table'

function branches(values: readonly JsonValue[]): Map<string, JsonPath> {
  const seen = new Map<string, JsonPath>()
  for (const root of values) {
    const stack: { path: JsonPath; value: JsonValue }[] = [{ path: [], value: root }]
    while (stack.length) {
      const { path, value } = stack.pop()!
      if (value === null || typeof value !== 'object') continue
      if (isJsonObject(value)) seen.set(toPointer(path), path)
      for (const [name, child] of Object.entries(value)) {
        if (child !== null && typeof child === 'object')
          stack.push({ path: [...path, name], value: child })
      }
    }
  }
  return seen
}

/** Every selectable object, including those in ordered arrays and one-sided branches. */
export function listObjectBranches(diff: DiffResult): JsonPath[] {
  const entries = branches([diff.before, diff.after])
  return [...entries.keys()].sort().map((key) => entries.get(key)!)
}

function candidateScore(value: JsonObject): number {
  const children = Object.values(value)
  const records = children.filter(isJsonObject)
  if (!records.length || records.length < children.length / 2) return 0
  // More named records and repeated field names are stronger evidence of a table.
  // A wrapper whose children only contain other records usually scores lower.
  const fieldCounts = new Map<string, number>()
  let scalarFields = 0
  let totalFields = 0
  for (const record of records) {
    for (const [name, field] of Object.entries(record)) {
      fieldCounts.set(name, (fieldCounts.get(name) ?? 0) + 1)
      totalFields++
      if (!isJsonObject(field)) scalarFields++
    }
  }
  const repeatedFraction = totalFields ? (totalFields - fieldCounts.size) / totalFields : 0
  const scalarFraction = scalarFields / Math.max(totalFields, 1)
  return (
    Math.log2(records.length + 1) +
    4 * repeatedFraction +
    2 * scalarFraction +
    records.length / children.length
  )
}

export function inferProjections(diff: DiffResult): ProjectionSpec[] {
  const choices: { path: JsonPath; score: number; pointer: string }[] = []
  for (const [pointer, path] of branches([diff.before, diff.after])) {
    let score = 0
    for (const root of [diff.before, diff.after]) {
      const slot = getSlot(root, path)
      if (slot.present && isJsonObject(slot.value))
        score = Math.max(score, candidateScore(slot.value))
    }
    if (score > 0) choices.push({ pointer, path, score })
  }
  choices.sort(
    (a, b) =>
      b.score - a.score ||
      a.path.length - b.path.length ||
      (a.pointer < b.pointer ? -1 : a.pointer > b.pointer ? 1 : 0),
  )
  return choices.map(({ path }) => ({ path }))
}
