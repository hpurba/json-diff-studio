import type { JsonValue } from '../core'
import type { ProjectionSpec } from '../projection'

export const presetNames = {
  mixed: 'Mixed changes',
  identical: 'Identical content',
  reordered: 'Reordered properties',
  dense: 'Dense changes',
  edge: 'Edge cases',
  scale: '300-row benchmark',
} as const
export type Preset = keyof typeof presetNames
type RecordValue = Record<string, JsonValue>
export type Pair = { before: JsonValue; after: JsonValue }

const places =
  'Alder Amber Aspen Atlas Birch Briar Cedar Cobalt Copper Cypress Elm Falcon Fern Flint Grove Hazel Heron Indigo Juniper Larch Linden Maple Mesa Onyx Pine Reed Sable Silver Spruce Willow'.split(
    ' ',
  )
const depots = 'Bay Bend Creek Crossing Falls Grove Harbor Heights Ridge Vale'.split(' ')
const regions = ['Northeast', 'Pacific', 'Midwest', 'Southwest']
const owners = ['Field operations', 'Fulfillment', 'Distribution', 'Regional supply']
const longNote =
  'Use the west receiving entrance for scheduled deliveries. The floor lead verifies container seals and records the unloading temperature before stock is released into the regional distribution network.'
const cadence = ['Daily', 'Weekly', 'Monthly']
function record(i: number): RecordValue {
  const fields: RecordValue = {
    status: i % 4 === 0 ? 'Pending' : 'Active',
    stock: 180 + ((i * 37) % 800),
    region: regions[i % 4],
    unitCost: 18 + ((i * 13) % 501) / 10,
    category: ['Standard', 'Cold chain', 'Oversize'][i % 3],
    owner: owners[i % 4],
    tags: i % 2 ? 'local,priority' : 'regional,freight',
    verified: i % 5 !== 0,
    leadDays: 1 + (i % 8),
    details: { manager: ['María Sol', 'Rémi Lin', '安藤 Kei'][i % 3], review: 'Routine' },
    schedule: ['Mon', 'Wed', 'Fri'],
    notes: i % 5 === 0 ? longNote : '',
    temperature: i % 4 === 0 ? null : 16 + (i % 6),
    capacity: 1200 + i * 2,
    currency: 'USD',
    country: ['US', 'CA'][i % 2],
    zone: ['North', 'South', 'West'][i % 3],
    unit: 'case',
    supplier: ['Westline', 'Parcel Union', 'Meridian'][i % 3],
    channel: 'Distribution',
    pickup: i % 2 === 0,
    insured: true,
    reserved: i % 19,
    reorderPoint: 50 + (i % 20),
    aisle: String((i % 14) + 1),
    shelf: String.fromCharCode(65 + (i % 12)),
    bin: (i % 30) + 1,
    inbound: i % 27,
    outbound: i % 31,
    packaging: ['Pallet', 'Crate'][i % 2],
    palletLimit: 10 + (i % 5),
    handling: 'Standard',
    reviewCycle: cadence[i % 3],
    freightClass: 50 + (i % 8),
    serviceLevel: ['Ground', 'Express'][i % 2],
    operator: owners[i % 4],
    hazardous: false,
    weightKg: 12.4 + (i % 4),
    heightCm: 24 + (i % 7),
    widthCm: 35,
    depthCm: 42,
    quality: 'Approved',
    returns: i % 9,
    safetyStock: 20 + (i % 10),
    receivingWindow: '08:00–16:00',
    dispatchWindow: '09:00–17:00',
    backupContact: null,
    auditNote: i % 3 === 0 ? 'Reviewed' : '',
  }
  if (i === 5 || i === 41) fields.legacyCode = 'NW-' + i
  return fields
}

export const displayName = (key: string) =>
  key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase())
const fieldNames = [...Object.keys(record(0)), 'legacyCode', 'routingTier']
export const demoProjections: ProjectionSpec[] = [
  {
    path: ['inventory'],
    label: 'Inventory',
    columns: fieldNames.map((name) => ({
      path: [name],
      label: displayName(name),
      ...(name === 'unitCost'
        ? { format: (v: JsonValue) => (typeof v === 'number' ? '$' + v.toFixed(2) : String(v)) }
        : {}),
    })),
  },
  { path: ['suppliers'], label: 'Suppliers' },
]
function reorder(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(reorder)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .reverse()
        .map(([key, child]) => [key, reorder(child)]),
    )
  }
  return value
}

export function makeFixture(preset: Preset): Pair {
  if (preset === 'edge') {
    const before = JSON.parse(
      '{"records":{"literal/name":{"a.b":null,"~1":false,"":0,"__proto__":"own","ordered":[1,2],"exact":"a b","constructor":"20"},"changed kind":{"old":1},"retired":{"note":"Archived"}},"metadata":false}',
    ) as JsonValue
    const after = JSON.parse(
      '{"records":{"literal/name":{"a.b":"","~1":0,"":false,"__proto__":"new","ordered":[2,1],"exact":"a  b","constructor":20},"changed kind":"closed","new":{}},"metadata":{"version":2}}',
    ) as JsonValue
    return { before, after }
  }
  const inventory: Record<string, RecordValue> = {}
  const size = preset === 'scale' ? 300 : 260
  for (let i = 0; i < size; i++)
    inventory[places[Math.floor(i / 10)] + ' ' + depots[i % 10]] = record(i)
  const before = {
    inventory,
    suppliers: {
      Meridian: { terms: 30, active: true },
      Westline: { terms: 45, active: true },
      'Parcel Union': { terms: 30, active: false },
    },
    metadata: { revision: 'baseline', region: 'North America' },
  }
  if (preset === 'identical') return { before, after: structuredClone(before) }
  if (preset === 'reordered') return { before, after: reorder(before) }
  const after = structuredClone(before)
  const names = Object.keys(inventory)
  for (let i = 0; i < names.length; i++) {
    const row = after.inventory[names[i]]
    if (i % 20 === 0) row.status = 'Active'
    if (i % 17 === 2 || preset === 'dense') row.stock = Number(row.stock) + 28
    if (i % 31 === 1 || preset === 'dense')
      row.unitCost = Number((Number(row.unitCost) + 1.75).toFixed(2))
    if (i % 41 === 3) row.details = { manager: 'Elena Park', review: 'Expedited' }
    if (i % 67 === 4) row.schedule = ['Tue', 'Wed', 'Sat']
    if (preset === 'dense') {
      row.verified = !row.verified
      row.leadDays = Number(row.leadDays) + 1
    }
    delete row.legacyCode
    if (i === 6 || i === 42) row.routingTier = 'Priority'
  }
  if (preset === 'mixed' || preset === 'dense') {
    // Field operations recorded at independent depots and across the full ledger width.
    const updates: readonly [number, string, JsonValue][] = [
      [16, 'capacity', 1500],
      [32, 'operator', 'Cross-dock team'],
      [45, 'reserved', 24],
      [58, 'freightClass', 65],
      [74, 'packaging', 'Returnable crate'],
      [87, 'insured', false],
      [104, 'reviewCycle', 'Quarterly'],
      [119, 'weightKg', 17.2],
      [137, 'reorderPoint', 88],
      [153, 'dispatchWindow', '10:00–18:00'],
      [167, 'aisle', '16'],
      [181, 'handling', 'Two-person lift'],
      [199, 'receivingWindow', '07:30–15:30'],
      [217, 'palletLimit', 18],
      [239, 'quality', 'Reinspection'],
      [251, 'safetyStock', 42],
    ]
    for (const [index, field, value] of updates) after.inventory[names[index]][field] = value
  }
  after.inventory[names[0]].auditNote = 'Follow-up complete'
  delete after.inventory[names[0]].notes
  after.inventory[names[2]].leadDays = 'On request'
  after.inventory[names[1]].region = 'Southeast'
  if (preset !== 'scale') {
    delete after.inventory[names[7]]
    delete after.inventory[names[95]]
    after.inventory['Atlas Landing'] = record(305)
    after.inventory['Willow Point'] = record(309)
  }
  after.suppliers.Meridian.terms = 45
  after.metadata.revision = 'current'
  return { before, after: reorder(after) }
}

export const tinyPair = {
  before: {
    inventory: {
      'North Depot': {
        price: 19.5,
        status: 'Pending',
        tags: 'red,blue',
        details: { owner: 'Operations' },
      },
      'South Depot': { price: 22, status: 'Active' },
    },
    metadata: { revision: 'A' },
  },
  after: {
    inventory: {
      'South Depot': { status: 'Active', price: 22 },
      'North Depot': {
        price: 21,
        status: 'Active',
        tags: 'red,blue',
        details: { owner: 'Operations' },
      },
    },
    metadata: { revision: 'B' },
  },
}
