import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AgGridProvider, AgGridReact } from 'ag-grid-react'
import { themeQuartz, type GridApi, type GridSizeChangedEvent } from 'ag-grid-community'
import { useReducedMotion } from 'motion/react'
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
import { diffGridModules } from './modules'
import './grid.css'

const gridTheme = themeQuartz.withParams({
  fontFamily: 'var(--jds-font, system-ui)',
  fontSize: 13,
  iconSize: 14,
  spacing: 5,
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
  cellHorizontalPadding: 12,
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
  const reducedMotion = useReducedMotion()
  const lastAxes = useRef<DisplayedAxes | null>(null)
  const axesFrame = useRef(0)
  const wideRowWidth = useRef<number | null>(null)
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

  const rows = useMemo(
    () =>
      rowIds.flatMap((id) => {
        const row = table.rowById.get(id)
        return row ? [row] : []
      }),
    [table, rowIds],
  )

  const adaptPinnedWidth = useCallback(({ api, clientWidth }: GridSizeChangedEvent<TableRow>) => {
    const rowColumn = api.getColumn(ROW_NAME_COLUMN)
    if (!rowColumn || !clientWidth) return
    if (clientWidth < 460 && wideRowWidth.current === null) {
      wideRowWidth.current = rowColumn.getActualWidth()
      api.setColumnWidths([{ key: rowColumn, newWidth: Math.min(wideRowWidth.current, 124) }])
    } else if (clientWidth >= 460 && wideRowWidth.current !== null) {
      api.setColumnWidths([{ key: rowColumn, newWidth: wideRowWidth.current }])
      wideRowWidth.current = null
    }
  }, [])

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
      data-theme={theme}
      data-ag-theme-mode={theme}
      aria-label="Snapshot comparison table"
      {...preview.handlers}
    >
      <AgGridProvider modules={diffGridModules}>
        <AgGridReact<TableRow>
          {...adapter}
          rowData={rows}
          theme={gridTheme}
          animateRows={!reducedMotion}
          rowBuffer={4}
          onGridReady={(e) => setApi(e.api)}
          onFirstDataRendered={(e) => {
            if (latest.current.selected) navigateToTarget(e.api, latest.current.selected)
            scheduleAxes(e)
          }}
          onGridSizeChanged={adaptPinnedWidth}
          onModelUpdated={scheduleAxes}
          onDisplayedColumnsChanged={scheduleAxes}
          onColumnMoved={scheduleAxes}
          onSortChanged={scheduleAxes}
          onBodyScroll={preview.dismiss}
          onDragStarted={preview.dismiss}
          localeText={{ noRowsToShow: 'No rows in the current view' }}
        />
      </AgGridProvider>
      {preview.tooltip}
    </div>
  )
}
