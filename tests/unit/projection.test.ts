import { describe, expect, it } from 'vitest'
import { compareJson, toPointer } from '../../src/core'
import {
  getPatterns,
  inferProjections,
  listObjectBranches,
  projectTable,
} from '../../src/projection'

const inventory = { path: ['inventory'] }

describe('named-row tables', () => {
  it('unions removed rows and fields, preserves absent intersections, and keeps counts separate', () => {
    const diff = compareJson(
      { inventory: { A: { cost: 2, old: null }, B: { cost: 3 }, D: { cost: 4 } }, version: 1 },
      { inventory: { A: { cost: 3, fresh: false }, C: { fresh: '' }, D: { cost: 4 } }, version: 2 },
    )
    const table = projectTable(diff, inventory)
    expect(table.rows.map((row) => row.name)).toEqual(['A', 'B', 'D', 'C'])
    expect(table.columns.map((col) => col.id)).toEqual(['/cost', '/old', '/fresh'])
    expect(table.summary).toEqual({
      changedRows: 3,
      modifiedCells: 1,
      addedRows: 1,
      removedRows: 1,
      addedColumns: 1,
      removedColumns: 1,
      addedCells: 2,
      removedCells: 2,
    })
    expect(table.columnById.get('/old')).toMatchObject({ status: 'removed', changedValueCount: 1 })
    expect(table.cell('/inventory/A', '/old')).toMatchObject({
      status: 'removed',
      before: { present: true, value: null },
      display: 'null',
    })
    expect(table.cell('/inventory/B', '/fresh')).toMatchObject({
      status: 'absent',
      display: 'Absent',
      before: { present: false },
      after: { present: false },
      events: [],
    })
    expect(table.cell('/invent', '/fresh')).toBeUndefined()
    expect(table.events).toHaveLength(5)
    expect(diff.events).toHaveLength(6)
  })

  it('groups mixed nested additions and removals into one modified projected cell', () => {
    const diff = compareJson(
      { inventory: { A: { box: { title: 'a', old: 4 } } } },
      { inventory: { A: { box: { title: 'b', fresh: 4 } } } },
    )
    const table = projectTable(diff, inventory)
    const cell = table.cell('/inventory/A', '/box')!
    expect(cell.status).toBe('modified')
    expect(cell.events.map((e) => e.pointer)).toEqual([
      '/inventory/A/box/fresh',
      '/inventory/A/box/old',
      '/inventory/A/box/title',
    ])
    expect(cell.display).toBe('{2 properties}')
    expect(table.rowById.get('/inventory/A')?.changedFieldCount).toBe(1)
    expect(table.summary.modifiedCells).toBe(1)
    expect(diff.events).toHaveLength(3)
  })

  it('maps a new table and an old row to their single structural events', () => {
    const diff = compareJson(
      { other: { A: { field: 3, another: null } } },
      { inventory: { N: { x: true, box: {} }, S: { x: false } }, other: {} },
    )
    const table = projectTable(diff, inventory)
    expect(table.status).toBe('added')
    for (const row of table.rows) {
      expect(row.status).toBe('added')
      for (const column of table.columns) {
        const cell = table.cell(row.id, column.id)!
        if (!cell.after.present) {
          expect(cell.status).toBe('absent')
          expect(cell.events).toHaveLength(0)
          continue
        }
        expect(cell.status).toBe('added')
        expect(cell.events).toEqual([diff.byPointer.get('/inventory')])
      }
    }
    const removed = projectTable(diff, { path: ['other'] })
    expect(removed.cell('/other/A', '/another')).toMatchObject({
      status: 'removed',
      events: [diff.byPointer.get('/other/A')],
    })
    expect(diff.events).toHaveLength(2)
  })

  it('uses relative field segments and the raw source values behind custom formatting', () => {
    const diff = compareJson(
      { inventory: { 'A/B': { 'box.cost': 4, box: { cost: 4.01 } } }, metadata: false },
      { inventory: { 'A/B': { 'box.cost': 4, box: { cost: 4.04 } } }, metadata: true },
    )
    const table = projectTable(diff, {
      ...inventory,
      columns: [
        { path: ['box', 'cost'], label: 'Cost', format: (value) => Number(value).toFixed(1) },
        { path: ['box.cost'], label: 'Cost' },
      ],
    })
    expect(table.cell('/inventory/A~1B', '/box/cost')).toMatchObject({
      display: '4.0',
      status: 'modified',
      path: ['inventory', 'A/B', 'box', 'cost'],
    })
    expect(table.cell('/inventory/A~1B', '/box.cost')).toMatchObject({
      display: '4',
      status: 'unchanged',
    })
    expect(table.columns.map((c) => c.id)).toEqual(['/box/cost', '/box.cost', '/box'])
    expect(table.events).toHaveLength(1)
    expect(diff.events.map((e) => e.pointer)).toEqual(['/inventory/A~1B/box/cost', '/metadata'])
    expect(projectTable(diff, { path: [] }).events).toHaveLength(2)
  })

  it('treats special names as data in rows, columns and selection handles', () => {
    const before = JSON.parse('{"inventory":{"__proto__":{"constructor":false,"":0},"":{"01":1}}}')
    const after = JSON.parse('{"inventory":{"__proto__":{"constructor":true,"":0},"":{"01":2}}}')
    const table = projectTable(compareJson(before, after), inventory)
    expect(table.cell('/inventory/__proto__', '/constructor')?.status).toBe('modified')
    expect(table.cell('/inventory/__proto__', '/')?.before).toEqual({ present: true, value: 0 })
    expect(table.cell('/inventory/', '/01')?.pointer).toBe('/inventory//01')
    expect(table.rowById.get('/inventory/__proto__')?.changedFieldCount).toBe(1)
  })

  it('keeps replaced row/container contents inspectable, with no invented leaf events', () => {
    const before = { inventory: { A: { old: ['0'] }, B: 4 } }
    const diff = compareJson(before, { inventory: { A: false, B: { data: 0 } } })
    const table = projectTable(diff, inventory)
    expect(table.rowById.get('/inventory/A')).toMatchObject({
      status: 'typeChanged',
      before: { present: true, value: { old: ['0'] } },
      after: { present: true, value: false },
    })
    expect(table.cell('/inventory/A', '/old')).toMatchObject({
      status: 'removed',
      events: [diff.byPointer.get('/inventory/A')],
    })
    expect(table.cell('/inventory/B', '/data')?.status).toBe('added')
    const replaced = projectTable(compareJson(before, { inventory: ['string'] }), inventory)
    expect(replaced).toMatchObject({
      status: 'typeChanged',
      after: { present: true, value: ['string'] },
    })
    expect(replaced.events.map((e) => e.pointer)).toEqual(['/inventory'])
    expect(replaced.rows.map((r) => r.name)).toEqual(['A', 'B'])
  })

  it('compares actual nested cells under a parent replacement with matching numeric member names', () => {
    const diff = compareJson(
      { inventory: { R: { labels: { '0': { title: 'same' }, '1': { title: 'before' } } } } },
      { inventory: { R: { labels: [{ title: 'same' }, { title: 'after' }] } } },
    )
    const table = projectTable(diff, {
      ...inventory,
      columns: [{ path: ['labels', '0'] }, { path: ['labels', '1'] }],
    })
    expect(table.cell('/inventory/R', '/labels/0')?.status).toBe('unchanged')
    expect(table.cell('/inventory/R', '/labels/1')?.status).toBe('modified')
    expect(table.cell('/inventory/R', '/labels/1')?.events).toHaveLength(1)
  })

  it('keeps the full totals when sorting displayed handles or hiding fields', () => {
    const diff = compareJson(
      { inventory: { B: { x: 2, z: 1 }, A: { x: 1, z: 0 } } },
      { inventory: { A: { z: 0, x: 3 }, B: { z: 1, x: 4 } } },
    )
    const table = projectTable(diff, inventory)
    const visibleRows = [...table.rows].reverse().filter((r) => r.name === 'A')
    const visibleColumns = table.columns.filter((c) => c.id === '/z')
    expect(
      visibleRows.flatMap((row) => visibleColumns.map((c) => table.cell(row.id, c.id)?.status)),
    ).toEqual(['unchanged'])
    expect(diff.events).toHaveLength(2)
    expect(table.summary.changedRows).toBe(2)
    expect(table.columns[0].changedValueCount).toBe(2)
  })
})

describe('discovery and repeat patterns', () => {
  it('ranks record containers above wrappers, includes one-sided branches and permits manual selection', () => {
    const diff = compareJson(
      { inventory: { A: { x: 1 }, B: { x: 2 } }, retired: { Old: { note: 'x' } }, onlyBefore: {} },
      {
        inventory: { A: { x: 1 }, B: { x: 3 } },
        branches: [{ New: { value: true } }],
        meta: { version: 'a' },
      },
    )
    const inferred = inferProjections(diff).map((spec) => toPointer(spec.path))
    expect(inferred[0]).toBe('/inventory')
    expect(inferred).toContain('/retired')
    expect(inferred).toContain('/branches/0')
    expect(listObjectBranches(diff).map(toPointer)).toEqual(
      expect.arrayContaining(['', '/meta', '/onlyBefore', '/inventory/A']),
    )
    expect(inferProjections(compareJson(false, [10, 3]))).toEqual([])
  })

  it('groups exact typed transitions within matching relative paths and distinct named rows', () => {
    const before = {
      inventory: { A: { s: 1, t: '1' }, B: { s: 1 }, C: { s: '1' }, D: { s: 2 } },
      meta: { s: 1 },
    }
    const after = {
      inventory: { A: { s: 3, t: 3 }, B: { s: 3 }, C: { s: 3 }, E: { s: 3 } },
      meta: { s: 3 },
    }
    const groups = getPatterns(projectTable(compareJson(before, after), inventory))
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({
      field: ['s'],
      before: { present: true, value: 1 },
      after: { present: true, value: 3 },
      rowIds: ['/inventory/A', '/inventory/B'],
    })
    expect(groups[0].events.map((e) => e.id)).toEqual(['/inventory/A/s', '/inventory/B/s'])
  })

  it('groups identical added objects independent of their property order', () => {
    const table = projectTable(
      compareJson({ A: {}, B: {} }, { A: { field: { z: 1, a: 2 } }, B: { field: { a: 2, z: 1 } } }),
      { path: [] },
    )
    const groups = getPatterns(table)
    expect(groups).toHaveLength(1)
    expect(groups[0].before.present).toBe(false)
    expect(getPatterns(projectTable(compareJson({}, { row: 1 }), { path: [] }))).toEqual([])
  })
})
