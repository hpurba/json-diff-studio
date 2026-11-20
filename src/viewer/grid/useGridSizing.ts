import { useCallback, useMemo, useRef, useState } from 'react'
import type { ColDef, ColumnResizedEvent, GridSizeChangedEvent } from 'ag-grid-community'
import type { TableRow } from '../../projection'
import { ROW_NAME_COLUMN } from './adapter'

function compactPinnedLimit(viewport: number) {
  return viewport > 0 && viewport < 460 ? Math.floor(viewport * 0.48) : null
}

export function useGridSizing(
  projectionId: string,
  definitions: ColDef<TableRow>[],
  zoomPercent: number,
) {
  const scale = Number.isFinite(zoomPercent) ? Math.min(150, Math.max(70, zoomPercent)) / 100 : 1
  const [compactLimit, setCompactLimit] = useState(() =>
    typeof window === 'undefined' ? null : compactPinnedLimit(window.innerWidth),
  )
  // Store only deliberate user adjustments, in unscaled units. Rounding a display
  // width is one-way; repeatedly zooming never feeds those rounded pixels back in.
  const userWidths = useRef(new Map<string, Map<string, number>>())
  const compact = compactLimit !== null
  const widthKey = useCallback(
    (id: string) => (id === ROW_NAME_COLUMN && compact ? ROW_NAME_COLUMN + ':compact' : id),
    [compact],
  )

  const columnDefs = useMemo(() => {
    const saved = userWidths.current.get(projectionId)
    return definitions.map((definition) => {
      const id = definition.colId!
      const compactName = id === ROW_NAME_COLUMN && compactLimit !== null
      const defaultWidth = definition.initialWidth!
      const logicalWidth =
        saved?.get(widthKey(id)) ??
        (compactName ? Math.min(saved?.get(id) ?? defaultWidth, 124) : defaultWidth)
      const width = Math.round(logicalWidth * scale)
      const minimum = definition.minWidth ?? 20
      const minWidth = Math.round((compactName ? Math.min(82, minimum) : minimum) * scale)
      return {
        ...definition,
        width: compactName ? Math.min(width, compactLimit) : width,
        minWidth: compactName ? Math.min(minWidth, compactLimit) : minWidth,
        maxWidth: compactName
          ? compactLimit
          : definition.maxWidth === undefined
            ? undefined
            : Math.round(definition.maxWidth * scale),
      }
    })
  }, [definitions, projectionId, scale, compactLimit, widthKey])

  const onColumnResized = useCallback(
    (event: ColumnResizedEvent<TableRow>) => {
      if (
        !event.finished ||
        (event.source !== 'uiColumnResized' && event.source !== 'autosizeColumns')
      )
        return
      let saved = userWidths.current.get(projectionId)
      if (!saved) {
        saved = new Map()
        userWidths.current.set(projectionId, saved)
      }
      for (const column of event.columns ?? []) {
        saved.set(widthKey(column.getColId()), column.getActualWidth() / scale)
      }
    },
    [projectionId, scale, widthKey],
  )

  const onGridSizeChanged = useCallback(({ clientWidth }: GridSizeChangedEvent<TableRow>) => {
    if (clientWidth > 0) setCompactLimit(compactPinnedLimit(clientWidth))
  }, [])

  return { scale, columnDefs, onColumnResized, onGridSizeChanged }
}
