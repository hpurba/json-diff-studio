import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { AgGridProvider, AgGridReact } from 'ag-grid-react'
import { themeQuartz, type GridApi } from 'ag-grid-community'
import type { TableProjection, TableRow } from '../../projection'
import {
  createGridAdapter,
  getDisplayedAxes,
  navigateToTarget,
  ROW_COUNT_COLUMN,
  ROW_NAME_COLUMN,
} from './adapter'
import type { DisplayedAxes, GridTarget } from './adapter'
import { useCellPreview } from './preview'
import { retainViewportOnZoom } from './zoomViewport'
import { useGridSizing } from './useGridSizing'
import { diffGridModules } from './modules'
import './grid.css'

const gridTheme = themeQuartz.withParams({
  fontFamily: 'var(--jds-font, system-ui)',
  fontSize: 'calc(13px * var(--jds-grid-scale, 1))',
  iconSize: 'calc(14px * var(--jds-grid-scale, 1))',
  spacing: 'calc(5px * var(--jds-grid-scale, 1))',
  foregroundColor: 'var(--jds-text, #202c33)',
  backgroundColor: 'var(--jds-surface, #fff)',
  accentColor: 'var(--jds-accent, #0a766d)',
  borderColor: 'var(--jds-border, #d9e0df)',
  headerBackgroundColor: 'var(--jds-subtle, #f6f8f7)',
  headerFontWeight: 600,
  headerTextColor: 'var(--jds-muted, #566860)',
  headerHeight: 39,
  rowHeight: 37,
  rowBorder: { width: 1, color: 'var(--jds-grid-line, #e9edeb)' },
  columnBorder: { width: 1, color: 'var(--jds-grid-line, #e9edeb)' },
  headerColumnBorder: { width: 1, color: 'var(--jds-border, #d9e0df)' },
  headerColumnBorderHeight: '100%',
  wrapperBorder: false,
  wrapperBorderRadius: 0,
  rowHoverColor: 'var(--jds-subtle, #f6f8f7)',
  cellHorizontalPadding: 'calc(12px * var(--jds-grid-scale, 1))',
  pinnedColumnBorder: { width: 1, color: 'var(--jds-border, #d9e0df)' },
  headerColumnResizeHandleHeight: '45%',
  headerColumnResizeHandleColor: 'var(--jds-border, #d9e0df)',
})

export interface DiffGridProps {
  table: TableProjection
  rowIds: readonly string[]
  columnIds: readonly string[]
  selected: GridTarget | null
  onSelect: (target: GridTarget) => void
  onAxesChange: (axes: DisplayedAxes) => void
  theme: 'light' | 'dark'
  /** Table-only scale in percent, bounded to 70–150. Defaults to 100. */
  zoomPercent?: number
}

function sameIds(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((id, i) => id === b[i])
}

export function DiffGrid(props: DiffGridProps) {
  const { table, rowIds, columnIds, selected, theme } = props
  const host = useRef<HTMLDivElement>(null)
  const [api, setApi] = useState<GridApi<TableRow> | null>(null)
  const latest = useRef(props)
  useLayoutEffect(() => {
    latest.current = props
  })
  const previousZoom = useRef(props.zoomPercent ?? 100)

  // Paint the loader before mounting the full grid. A new section starts a
  // fresh render, while sorting, zooming and selecting keep the current grid.
  const [mountPath, setMountPath] = useState<string | null>(null)
  const [rendered, setRendered] = useState(false)
  const busy = mountPath !== table.pointer || !rendered
  useLayoutEffect(() => {
    setApi(null)
    setMountPath(null)
    setRendered(false)
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setMountPath(table.pointer))
    })
    return () => cancelAnimationFrame(frame)
  }, [table.pointer])

  const lastAxes = useRef<DisplayedAxes | null>(null)
  const axesFrame = useRef(0)
  const previousSelection = useRef<GridTarget | null>(null)
  const preview = useCellPreview(host, table)
  const adapter = useMemo(
    () =>
      createGridAdapter(table, {
        getSelection: () => latest.current.selected,
        onSelect: (target) => latest.current.onSelect(target),
      }),
    [table],
  )

  const sizing = useGridSizing(table.pointer, adapter.columnDefs, props.zoomPercent ?? 100)

  useLayoutEffect(() => {
    const prior = previousZoom.current
    previousZoom.current = sizing.scale * 100
    if (!api || api.isDestroyed() || prior === previousZoom.current) return
    preview.dismiss()
    return retainViewportOnZoom(api, latest.current.selected)
  }, [api, sizing.scale, table, preview.dismiss])

  const rows = useMemo(
    () =>
      rowIds.flatMap((id) => {
        const row = table.rowById.get(id)
        return row ? [row] : []
      }),
    [table, rowIds],
  )

  const scheduleAxes = useCallback((e: { api: GridApi<TableRow> }) => {
    cancelAnimationFrame(axesFrame.current)
    axesFrame.current = requestAnimationFrame(() => {
      if (e.api.isDestroyed()) return
      const next = getDisplayedAxes(e.api, latest.current.table)
      const previous = lastAxes.current
      if (
        previous &&
        sameIds(previous.rowIds, next.rowIds) &&
        sameIds(previous.columnIds, next.columnIds)
      )
        return
      lastAxes.current = next
      latest.current.onAxesChange(next)
    })
  }, [])
  useEffect(() => () => cancelAnimationFrame(axesFrame.current), [])

  useLayoutEffect(() => {
    if (!api || api.isDestroyed()) return
    const visible = new Set(columnIds)
    const state = table.columns.map((c) => ({ colId: c.id, hide: !visible.has(c.id) }))
    api.applyColumnState({ state })
    scheduleAxes({ api })
  }, [api, table, columnIds, scheduleAxes])

  useEffect(() => {
    if (!api || api.isDestroyed()) return
    const prior = previousSelection.current
    previousSelection.current = selected
    const targets = [prior, selected].filter((t): t is GridTarget => !!t)
    const columns = new Set<string>([ROW_NAME_COLUMN, ROW_COUNT_COLUMN])
    const rowNodes = targets.flatMap((t) => {
      if (t.columnId !== null) columns.add(t.columnId)
      const node = api.getRowNode(t.rowId)
      return node ? [node] : []
    })
    if (rowNodes.length) api.refreshCells({ rowNodes, columns: [...columns], force: true })
    if (selected) navigateToTarget(api, selected)
  }, [api, table, selected?.rowId, selected?.columnId, rowIds, columnIds]) // handles survive sorting

  return (
    <div
      ref={host}
      className="jds-grid"
      style={{ '--jds-grid-scale': sizing.scale } as CSSProperties}
      data-theme={theme}
      data-ag-theme-mode={theme}
      aria-label="Snapshot comparison table"
      aria-busy={busy}
      {...preview.handlers}
    >
      {busy && (
        <div className="jds-grid-loader" role="status">
          <span aria-hidden="true" />
          Preparing table…
        </div>
      )}
      {mountPath === table.pointer && (
        <div className="jds-grid-content" inert={busy}>
          <AgGridProvider modules={diffGridModules}>
            <AgGridReact<TableRow>
              {...adapter}
              rowData={rows}
              columnDefs={sizing.columnDefs}
              rowHeight={Math.round(37 * sizing.scale)}
              headerHeight={Math.round(39 * sizing.scale)}
              theme={gridTheme}
              animateRows={false}
              pagination={false}
              suppressRowVirtualisation
              suppressColumnVirtualisation
              suppressMaxRenderedRowRestriction
              onGridReady={(e) => {
                setApi(e.api)
                // Empty tables never emit firstDataRendered.
                if (!rows.length) setRendered(true)
              }}
              onFirstDataRendered={(e) => {
                if (e.api.isDestroyed()) return
                if (latest.current.selected) navigateToTarget(e.api, latest.current.selected)
                scheduleAxes(e)
                setRendered(true)
              }}
              onGridSizeChanged={sizing.onGridSizeChanged}
              onColumnResized={sizing.onColumnResized}
              onModelUpdated={scheduleAxes}
              onDisplayedColumnsChanged={scheduleAxes}
              onColumnMoved={scheduleAxes}
              onSortChanged={scheduleAxes}
              onBodyScroll={preview.dismiss}
              onDragStarted={preview.dismiss}
              localeText={{ noRowsToShow: 'No rows in the current view' }}
            />
          </AgGridProvider>
        </div>
      )}
      {preview.tooltip}
    </div>
  )
}
