import { describe, expect, it } from 'vitest'
import { runInNewContext } from 'node:vm'
import {
  compareJson,
  fromPointer,
  getSlot,
  isPathPrefix,
  toPointer,
  validateJson,
} from '../../src/core'
import type { JsonValue } from '../../src/core'

describe('source comparison', () => {
  it('ignores insertion order at every level, including named rows and their fields', () => {
    const a = {
      rows: { South: { a: [0, { first: true, last: false }], b: 2 }, North: { c: null } },
      metadata: 1,
    }
    const b = {
      metadata: 1,
      rows: { North: { c: null }, South: { b: 2, a: [0, { last: false, first: true }] } },
    }
    expect(compareJson(a, a).events).toEqual([])
    expect(compareJson(a, b).events).toEqual([])
    expect(compareJson(a, structuredClone(a)).events).toEqual([])
  })

  it('matches one scalar edit to its full named path despite reordering', () => {
    const a = { rows: { A: { x: 2, y: 7 }, B: { x: 2, y: 7 } } }
    const b = { rows: { B: { y: 8, x: 2 }, A: { y: 7, x: 2 } } }
    const diff = compareJson(a, b)
    expect(diff.events).toEqual([
      {
        id: '/rows/B/y',
        pointer: '/rows/B/y',
        path: ['rows', 'B', 'y'],
        kind: 'modified',
        before: { present: true, value: 7 },
        after: { present: true, value: 8 },
      },
    ])
    expect(diff.counts).toEqual({ added: 0, removed: 0, typeChanged: 0, modified: 1 })
  })

  it('distinguishes every pair of missing, null, false, zero, and empty string', () => {
    const values = [{}, { field: null }, { field: false }, { field: 0 }, { field: '' }]
    for (const [i, a] of values.entries()) {
      for (const [j, b] of values.entries()) {
        const { events } = compareJson(a, b)
        expect(events).toHaveLength(i === j ? 0 : 1)
        if (i !== j) {
          expect(events[0].kind).toBe(!i ? 'added' : !j ? 'removed' : 'typeChanged')
          expect(events[0].before.present).toBe(i !== 0)
          expect(events[0].after.present).toBe(j !== 0)
        }
      }
    }
  })

  it('compares exact strings and finite parsed numbers without coercion', () => {
    const a = {
      n: 20,
      b: 'false',
      tags: 'blue,red',
      w: ' abc ',
      unicode: 'é',
      signed: -0,
      spelling: 20,
    }
    const b = {
      n: '20',
      b: false,
      tags: 'red,blue',
      w: 'abc',
      unicode: 'e\u0301',
      signed: 0,
      spelling: JSON.parse('2e1'),
    }
    const diff = compareJson(a, b)
    expect(diff.counts).toEqual({ added: 0, removed: 0, modified: 3, typeChanged: 2 })
    expect(diff.events.map((e) => e.pointer)).toEqual(['/b', '/n', '/tags', '/unicode', '/w'])
  })

  it('emits one event for each new, removed, or type-replaced subtree', () => {
    const a = {
      remove: { x: Array.from({ length: 50 }, (_, i) => i) },
      empty: {},
      changed: { deep: { x: 4 } },
    }
    const b = { add: { nested: [] }, empty: [], changed: 'replacement' }
    const diff = compareJson(a, b)
    expect(diff.events.map((e) => [e.pointer, e.kind])).toEqual([
      ['/add', 'added'],
      ['/changed', 'typeChanged'],
      ['/empty', 'typeChanged'],
      ['/remove', 'removed'],
    ])
    expect(diff.eventsAt(['changed', 'deep', 'x'])).toEqual([diff.byPointer.get('/changed')])
    expect(diff.byPointer.get('/remove')?.before).toEqual({ present: true, value: a.remove })
    expect(compareJson({ a: [], b: {} }, { c: [], d: {} }).events).toHaveLength(4)
  })

  it('uses positional array edits on insertion and reorder', () => {
    const diff = compareJson({ list: ['a', 'b'] }, { list: ['x', 'a', 'b'] })
    expect(diff.events.map((e) => [e.pointer, e.kind])).toEqual([
      ['/list/0', 'modified'],
      ['/list/1', 'modified'],
      ['/list/2', 'added'],
    ])
    expect(compareJson(['a', 'b'], ['b', 'a']).counts.modified).toBe(2)
    expect(compareJson([{ b: true }, null], []).events).toHaveLength(2)
  })

  it('represents renamed and moved properties independently', () => {
    const diff = compareJson(
      { a: { north: 5, spare: 2 }, b: {} },
      { a: { south: 5 }, b: { spare: 2 } },
    )
    expect(diff.events.map((e) => [e.pointer, e.kind])).toEqual([
      ['/a/north', 'removed'],
      ['/a/south', 'added'],
      ['/a/spare', 'removed'],
      ['/b/spare', 'added'],
    ])
  })

  it('indexes independent locations, even if the input shares an object', () => {
    const value = { x: -1 }
    const diff = compareJson({ a: value, b: value }, { a: { x: 0 }, b: { x: 0 } })
    expect(diff.events.map((e) => e.id)).toEqual(['/a/x', '/b/x'])
    expect(diff.eventsAt(['a']).map((e) => e.pointer)).toEqual(['/a/x'])
    expect(diff.eventsAt(['ab'])).toEqual([])
  })

  it('keeps both snapshots and their source ordering intact', () => {
    function freeze(value: JsonValue): JsonValue {
      if (value !== null && typeof value === 'object') {
        Object.values(value).forEach(freeze)
        Object.freeze(value)
      }
      return value
    }
    const a = freeze({ b: [2, 3], a: { x: true } })
    const b = freeze({ a: { x: false }, b: [3, 2] })
    const original = [JSON.stringify(a), JSON.stringify(b)]
    expect(compareJson(a, b).events).toHaveLength(3)
    expect([JSON.stringify(a), JSON.stringify(b)]).toEqual(original)
  })
})

describe('pointers and safe lookup', () => {
  it('round trips root, empty names, punctuation, and reserved property names', () => {
    const keys = [
      '',
      '0',
      '01',
      '.',
      'a.b',
      'a/b',
      '[1]',
      '~1',
      '~0',
      '__proto__',
      'constructor',
      '雪',
    ]
    const a = Object.fromEntries(keys.map((key) => [key, 1]))
    const b = Object.fromEntries(keys.map((key) => [key, 2]))
    const diff = compareJson(a, b)
    for (const key of keys) {
      const pointer = toPointer([key])
      expect(fromPointer(pointer)).toEqual([key])
      expect(diff.byPointer.get(pointer)?.kind).toBe('modified')
    }
    expect(toPointer([])).toBe('')
    expect(toPointer([''])).toBe('/')
    expect(toPointer(['a/b', '~1'])).toBe('/a~1b/~01')
    expect(compareJson({}, null).events[0].id).toBe('')
    expect(isPathPrefix(['a'], ['ab'])).toBe(false)
    expect(isPathPrefix([], [''])).toBe(true)
    expect(isPathPrefix([''], [])).toBe(false)
    expect(() => fromPointer('bad')).toThrow()
    expect(() => fromPointer('/bad~2')).toThrow()
    expect(() => fromPointer('/~')).toThrow()
  })

  it('interprets array indices only under an array and never reads prototype properties', () => {
    expect(getSlot(['x'], ['0'])).toEqual({ present: true, value: 'x' })
    for (const key of ['00', '-1', 'constructor', 'length', 'at', '4294967295']) {
      expect(getSlot(['x'], [key])).toEqual({ present: false })
    }
    expect(getSlot({ '00': null }, ['00'])).toEqual({ present: true, value: null })
    expect(getSlot({}, ['toString'])).toEqual({ present: false })
  })
})

describe('input validation', () => {
  it('rejects unsupported primitives, non-plain objects, and invalid array shapes', () => {
    const unsupported = [
      undefined,
      Number.NaN,
      Infinity,
      2n,
      Symbol('x'),
      () => 1,
      new Date(),
      new Map(),
      new Set(),
      /x/,
      Object.create({ inherited: 1 }),
      Array(2),
      Object.assign(['a'], { extra: 3 }),
    ]
    for (const value of unsupported)
      expect(() => compareJson({}, { invalid: value })).toThrow(/Invalid JSON/)
    expect(() => validateJson(JSON.parse('1e999'))).toThrow(/finite/)
  })

  it('accepts plain JSON records and arrays from another JavaScript realm', () => {
    const foreign: unknown = runInNewContext('({ items: [{ state: true }] })')
    expect(compareJson(foreign, { items: [{ state: true }] }).events).toEqual([])
  })

  it('validates cycles, symbols and descriptors without invoking accessors', () => {
    const cycle: Record<string, unknown> = {}
    cycle.self = cycle
    expect(() => validateJson(cycle)).toThrow(/cyclic/)
    let reads = 0
    const withGetter = Object.defineProperty({}, 'x', {
      enumerable: true,
      get() {
        reads++
        return 2
      },
    })
    expect(() => validateJson(withGetter)).toThrow(/data property/)
    expect(reads).toBe(0)
    expect(() => validateJson(Object.defineProperty({}, 'hidden', { value: 4 }))).toThrow(
      /enumerable/,
    )
    expect(() => validateJson({ [Symbol('x')]: 2 })).toThrow(/symbol/)
    const dict = Object.create(null)
    dict.__proto__ = null
    expect(() => validateJson(dict)).not.toThrow()
  })
})
