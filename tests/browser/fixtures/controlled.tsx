import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  JsonDiffViewer,
  toPointer,
  validateJson,
  type JsonValue,
  type ProjectionSpec,
  type ViewerSelection,
} from '../../../src'

const projections: readonly ProjectionSpec[] = [
  {
    path: ['inventory'],
    label: 'Depot ledger',
    columns: [
      // Both 19.5 and 21 display as $20 with this host formatter.
      {
        path: ['price'],
        label: 'Estimated cost',
        format: (value) =>
          typeof value === 'number' ? '$' + Number(value.toPrecision(1)) : String(value),
      },
      { path: ['details', 'owner'], label: 'Department' },
    ],
  },
]

const priceSelection = (name: string): ViewerSelection => ({
  projectionPath: ['inventory'],
  rowPath: ['inventory', name],
  fieldPath: ['price'],
  eventId: null,
})

function ControlledHost({ before, after }: { before: JsonValue; after: JsonValue }) {
  const [selected, setSelected] = useState<ViewerSelection | null>(priceSelection('North Depot'))
  const hostPath =
    selected?.eventId ?? toPointer([...(selected?.rowPath ?? []), ...(selected?.fieldPath ?? [])])
  return (
    <>
      <div className="host-controls">
        <button onClick={() => setSelected(priceSelection('South Depot'))}>
          Select South Depot price from host
        </button>
        <output aria-label="Host selection">{hostPath}</output>
      </div>
      <JsonDiffViewer
        before={before}
        after={after}
        projections={projections}
        selection={selected}
        onSelectionChange={setSelected}
      />
    </>
  )
}

async function readSample(side: string): Promise<JsonValue> {
  const response = await fetch('/examples/tiny-' + side + '.json')
  if (!response.ok) throw Error('Missing tiny ' + side + ' fixture')
  const value: unknown = await response.json()
  validateJson(value)
  return value
}

const [before, after] = await Promise.all([readSample('before'), readSample('after')])
createRoot(document.getElementById('host')!).render(
  <ControlledHost before={before} after={after} />,
)
