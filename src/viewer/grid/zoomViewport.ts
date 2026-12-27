import type { Column, GridApi } from 'ag-grid-community'
import type { TableRow } from '../../projection'
import { navigateToTarget, ROW_NAME_COLUMN, type GridTarget } from './adapter'

/** Capture the current handles before AG Grid receives new sizes, then restore
 * against its resized model. Use pixel ranges because the DOM includes offscreen cells. */
export function retainViewportOnZoom(api: GridApi<TableRow>, selected: GridTarget | null) {
  const vertical = api.getVerticalPixelRange()
  const horizontal = api.getHorizontalPixelRange()
  const rowHeight = api.getDisplayedRowAtIndex(0)?.rowHeight
  const firstRow = rowHeight
    ? api.getDisplayedRowAtIndex(Math.floor(vertical.top / rowHeight))?.id
    : undefined
  function intersectsColumns(column: Column) {
    const left = column.getLeft()
    return (
      left !== null && left < horizontal.right && left + column.getActualWidth() > horizontal.left
    )
  }
  const firstColumn = api.getDisplayedCenterColumns().find(intersectsColumns)?.getColId()
  const row = selected && api.getRowNode(selected.rowId)
  const column = selected && api.getColumn(selected.columnId ?? ROW_NAME_COLUMN)
  const selectedInView =
    row?.rowTop != null &&
    row.rowHeight != null &&
    row.rowIndex != null &&
    row.rowTop < vertical.bottom &&
    row.rowTop + row.rowHeight > vertical.top &&
    column?.isVisible() &&
    (column.isPinned() || intersectsColumns(column))

  const frame = requestAnimationFrame(() => {
    if (api.isDestroyed()) return
    const rowIndex = firstRow && api.getRowNode(firstRow)?.rowIndex
    if (typeof rowIndex === 'number') api.ensureIndexVisible(rowIndex, 'top')
    if (firstColumn && api.getColumn(firstColumn)?.isVisible())
      api.ensureColumnVisible(firstColumn, 'start')
    if (selectedInView && selected) navigateToTarget(api, selected)
  })
  return () => cancelAnimationFrame(frame)
}
