# Integrating JSON Diff Studio

The project is organized as source modules. Copy the layers you need into your React application and adjust the import prefix. Examples here assume the project's root is the importing module's directory. The core and projection entry points work in a plain TypeScript process. The viewer expects a React DOM environment and a bundler that resolves CSS and bundled font imports.

## Public entry points

| Entry point | Principal exports |
| --- | --- |
| `./src/core` | `compareJson`, `validateJson`, `getSlot`, `toPointer`, `fromPointer`, `isPathPrefix`, `jsonType`, `compactValue`, `JsonValue`, `JsonPath`, `ValueSlot`, `ChangeEvent`, `DiffResult` |
| `./src/projection` | `projectTable`, `inferProjections`, `listObjectBranches`, `getPatterns`, `ProjectionSpec`, `TableProjection`, `TableRow`, `TableColumn`, `TableCell`, `ProjectedStatus` |
| `./src/viewer/JsonDiffViewer` | `JsonDiffViewer`, `JsonDiffViewerProps`, `useJsonDiff` |
| `./src/viewer/grid` | `DiffGrid`, `createGridAdapter`, `navigateToTarget`, `getDisplayedAxes`, `diffGridModules`, `ROW_NAME_COLUMN`, `ROW_COUNT_COLUMN`, `GridTarget`, `DisplayedAxes` |
| `./src/viewer/ChangePanel` | `ChangePanel`, `ChangePanelProps`, `InspectorSelection`, `ChangeScope` |
| `./src/viewer/Overview` | `Overview`, `OverviewProps` |
| `./src` | Re-exports the above public modules and `ViewerSelection` for a complete React integration. |

## Use the engine without React

```ts
import { compareJson, fromPointer, getSlot } from './src/core'
import { projectTable } from './src/projection'

const before = { inventory: { 'North Depot': { price: 19.5 } } }
const after  = { inventory: { 'North Depot': { price: 21 } } }
const diff = compareJson(before, after)
const event = diff.byPointer.get('/inventory/North Depot/price')!
console.log(event.kind, event.before, event.after)
const table = projectTable(diff, { path: ['inventory'] })
console.log(table.cell('/inventory/North Depot', '/price')?.display)
console.log(getSlot(after, fromPointer(event.pointer)))
```

`compareJson(before: unknown, after: unknown)` validates both inputs and throws a `TypeError` with the failing pointer for unsupported values. An event carries a segment path, a pointer ID, its kind and both exact value slots. The `eventsAt(path)` index returns descendants or the single structural ancestor covering the path. Use `diff.byPointer` to ask for an exact event. A root event has the valid ID `''`.

## Embed the viewer and configure columns

Use the runtime dependency versions from `package.json`, including identical versions of `ag-grid-react` and `ag-grid-community`. The complete viewer includes its styles and module registration. Place it in an element with a suitable height. Inside a dashboard you can set `--jds-height: 650px` or `100%` on an explicitly sized host.

```tsx
import { useState } from 'react'
import { JsonDiffViewer, type JsonValue, type ProjectionSpec, type ViewerSelection } from './src'

const projections: ProjectionSpec[] = [{
  path: ['inventory'],
  label: 'Depot inventory',
  columns: [
    { path: ['price'], label: 'Unit price', format: v => typeof v === 'number' ? '$' + v.toFixed(2) : String(v) },
    { path: ['details', 'owner'], label: 'Owner' },
    { path: ['a.b'], label: 'Literal a.b' },
  ],
}]

export function Comparison({ before, after }: { before: JsonValue; after: JsonValue }) {
  const [selection, setSelection] = useState<ViewerSelection | null>(null)
  return <JsonDiffViewer before={before} after={after}
    beforeLabel="baseline.json" afterLabel="candidate.json"
    projections={projections} selection={selection} onSelectionChange={setSelection} />
}
```

The first configured fields appear in order. Other immediate record properties follow, including removed fields. A literal `['a.b']` and a nested `['a','b']` have independent identities. A formatter sees a present raw value. Persistent marks and the inspector continue using the two raw slots even when their formatted strings are identical.

Omit `projections` to infer plausible sections. For an uncontrolled viewer omit `selection`, and optionally pass `defaultSelection`. The optional `headerActions` slot accepts your host's controls. The demo implements import and preset controls in this slot. The mounted viewer converts invalid snapshot inputs into a visible validation error. The standalone `useJsonDiff` hook returns the memoized `DiffResult` directly and propagates validation errors.

```ts
const initial: ViewerSelection = {
  projectionPath: ['inventory'],
  rowPath: ['inventory','North Depot'],
  fieldPath: ['price'],
  eventId: null,
}
```

A non-null `eventId` selects the specific canonical event. A null field selects a structural row or scope. Supply stable snapshot references until you replace a snapshot. The [controlled React fixture](./tests/browser/fixtures/controlled.tsx) loads the raw tiny examples and exercises host-to-viewer and viewer-to-host selection in the real-browser tests.

## Feed an existing AG Grid

The adapter uses the client-side row model. Its row data are `TableRow` records keyed by absolute pointer. A field's AG Grid value is a `TableCell` with raw Before/After slots. Keeping the model visible to the renderer makes selection and raw change state available independently of formatting.

```tsx
import { useMemo, useRef, useState } from 'react'
import { AgGridProvider, AgGridReact } from 'ag-grid-react'
import { themeQuartz, type GridApi } from 'ag-grid-community'
import {
  createGridAdapter, diffGridModules, getDisplayedAxes, navigateToTarget,
  type GridTarget, type TableProjection, type TableRow,
} from './src'

export function LedgerGrid({ table }: { table: TableProjection }) {
  const selected = useRef<GridTarget | null>(null)
  const api = useRef<GridApi<TableRow> | null>(null)
  const [path, setPath] = useState('')
  const options = useMemo(() => createGridAdapter(table, {
    getSelection: () => selected.current,
    onSelect: target => {
      selected.current = target
      setPath(target.rowId + (target.columnId ?? ''))
      api.current?.refreshCells({ force: true })
    },
    customizeColumn: column => column.id === '/price' ? { initialWidth: 150 } : {},
  }), [table])
  return <div className="ledger">
    <output>{path}</output>
    <div className="jds-grid" data-theme="light" style={{height: 420}}>
      <AgGridProvider modules={diffGridModules}>
        <AgGridReact<TableRow> {...options} theme={themeQuartz}
          onGridReady={e => { api.current = e.api }}
          onFirstDataRendered={e => {
            const axes = getDisplayedAxes(e.api, table)
            if (axes.rowIds.length && axes.columnIds.length)
              navigateToTarget(e.api, {rowId: axes.rowIds[0], columnId: axes.columnIds[0]})
          }} />
      </AgGridProvider>
    </div>
  </div>
}
```

An existing grid can keep its theme, size, and additional callbacks. Compose the adapter's cell-click/Enter callbacks if overriding them. Keep its path-based row IDs, column IDs, getters, and class rules. Extend individual fields via `customizeColumn` (renderer, renderer parameters, value formatter, or sizing). Style the grid with a `.jds-grid` ancestor and a `data-theme` value. Register the exported modules with `AgGridProvider` or your application's existing AG Grid module mechanism. Reading complete displayed axes requires the client-side row model and column APIs. [AG Grid installation](https://www.ag-grid.com/react-data-grid/installation/) · [Grid API](https://www.ag-grid.com/react-data-grid/grid-api/) · [Column state](https://www.ag-grid.com/react-data-grid/column-state/)

Use `getDisplayedAxes(api, table)` after model, sort and column changes. It returns every displayed row ID in sorted order and every visible projected field ID in grid order. Pass those axes to the map. `navigateToTarget(api,target,focus?)` scrolls to a visible target and reports success as a boolean. A hidden field or filtered row returns false. To get the packaged controller, tooltip and keyboard behavior with a smaller integration surface, embed `DiffGrid` and pass `table`, allowed `rowIds`, visible `columnIds`, `selected`, `onSelect`, `onAxesChange`, and `theme`. Set the optional `zoomPercent` prop to control table density (default `100`, range `70`–`150`).

## Reuse the change panel or overview

The panel is controlled by the host. Pass the entire diff and the already scoped, filtered, ordered events. This example supplies a functional scope picker, kind filter and inspector.

```tsx
import { useState } from 'react'
import { ChangePanel, type ChangeScope, type ChangeKind, type DiffResult,
  type InspectorSelection, type TableProjection } from './src'

const kinds: ChangeKind[] = ['added','removed','modified','typeChanged']
export function Changes({ diff, table }: { diff: DiffResult; table: TableProjection }) {
  const [scope, setScope] = useState<ChangeScope>('all')
  const [enabled, setEnabled] = useState<ChangeKind[]>(kinds)
  const [selection, select] = useState<InspectorSelection | null>(null)
  const events = (scope === 'all' ? diff.events : table.events).filter(e => enabled.includes(e.kind))
  return <div style={{height: 660, width: 380}}>
    <ChangePanel diff={diff} projection={table} events={events}
      scope={scope} onScopeChange={setScope} kinds={enabled} onKindsChange={setEnabled}
      selection={selection} onEventSelect={event => select({...event, event, events:[event]})}
      onResetFilters={() => {setScope('all'); setEnabled(kinds)}} />
  </div>
}
```

For aggregate grid detail, pass the selected `TableCell` or `TableRow` as the panel's `selection`. Its slots, status and events match `InspectorSelection`. Exact event selection additionally carries `event`. Optional callbacks handle revealing hidden cells, focusing a pattern's rows, and collapsing the panel.

```tsx
import { useMemo, useState } from 'react'
import { Overview, type GridTarget, type TableProjection } from './src'

export function TableMap({ table }: { table: TableProjection }) {
  const [selected, setSelected] = useState<GridTarget | null>(null)
  const axes = useMemo(() => ({
    rowIds: table.rows.map(r => r.id), columnIds: table.columns.map(c => c.id),
  }), [table])
  return <div style={{width: 165}}>
    <Overview table={table} axes={axes} selected={selected}
      onSelect={setSelected} theme="light"/>
  </div>
}
```

For a sorted or filtered host grid, replace these default axes with the actual displayed axes. Map hit testing uses those handles. The marker shows selection, and the scope caption shows visible and total dimensions. It does not estimate a viewport from AG Grid's render buffer.

## Theme, layout and animation

`src/styles/viewer.css` scopes the workspace under `.jds`. Individual panel, grid and overview styles use their own prefixed classes. Override tokens from a more specific host selector after loading the viewer's styles.

```css
.audit-pane .jds {
  --jds-height: 680px;
  --jds-font: system-ui, sans-serif;
  --jds-accent: #246463;
  --jds-accent-soft: #e0f1ee;
  --jds-feedback: 120ms;
}
.audit-pane .jds[data-theme="dark"] { --jds-accent: #7dd9cc; }
```

Theme, surface, text, border and semantic tokens are defined at the top of the viewer stylesheet. The grid's Quartz theme reads these tokens. Canvas palettes live in `Overview.tsx`. Copy the scoped styles with the components. Local font assets resolve via the two Fontsource dependencies.

Motion's shared durations and ease are in `src/viewer/motion.ts`. The complete viewer wraps its panels in reduced-motion-aware configuration. Individual components also check the user's preference. AG Grid owns sorting, row positions and scrolling. The host can subscribe to its normal sort and column events. [Motion layout](https://motion.dev/docs/react-layout-animations) · [Reduced motion](https://motion.dev/docs/react-use-reduced-motion) · [AG Grid row animation](https://www.ag-grid.com/react-data-grid/row-animation/)
