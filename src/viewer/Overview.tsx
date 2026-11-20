import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { CircleDot, Map as MapIcon, PanelLeftClose } from 'lucide-react'
import type { TableProjection, ProjectedStatus } from '../projection'
import type { DisplayedAxes, GridTarget } from './grid'
import './overview.css'

export interface OverviewProps {
  table: TableProjection
  axes: DisplayedAxes
  selected: GridTarget | null
  onSelect: (target: GridTarget) => void
  theme: 'light' | 'dark'
  onCollapse?: () => void
}

const colors = {
  light: {
    canvas: '#edf1f0',
    grid: '#dce3e0',
    modified: '#b98225',
    added: '#249166',
    removed: '#cb625b',
    typeChanged: '#8d6221',
  },
  dark: {
    canvas: '#253537',
    grid: '#304449',
    modified: '#e4ae54',
    added: '#68c79a',
    removed: '#f18b85',
    typeChanged: '#f4cf83',
  },
}
const legend = [
  ['modified', 'Modified'],
  ['added', 'Added'],
  ['removed', 'Removed'],
  ['typeChanged', 'Type changed'],
] as const

export function Overview({ table, axes, selected, onSelect, theme, onCollapse }: OverviewProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const summaryId = useId()
  const [dpr, setDpr] = useState(() =>
    typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1,
  )
  const { rowIds, columnIds } = axes
  const rowCount = rowIds.length
  const columnCount = columnIds.length
  const narrowed = rowCount !== table.rows.length || columnCount !== table.columns.length
  const selectedRow = selected ? rowIds.indexOf(selected.rowId) : -1
  const selectedColumn = selected?.columnId != null ? columnIds.indexOf(selected.columnId) : -1
  const selectionVisible = selectedRow >= 0 && (selected?.columnId === null || selectedColumn >= 0)

  useEffect(() => {
    const query = window.matchMedia('(resolution: ' + dpr + 'dppx)')
    const onChange = () => setDpr(window.devicePixelRatio || 1)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [dpr])

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const context = element.getContext('2d')
    if (!context) return
    let frame = 0
    function draw() {
      if (!element || !context) return
      const rect = element.getBoundingClientRect()
      const width = Math.round(rect.width * dpr)
      const height = Math.round(rect.height * dpr)
      if (!width || !height) return
      if (element.width !== width) element.width = width
      if (element.height !== height) element.height = height
      // Each row/field receives its exact fractional interval. Never invent source cells for gaps.
      const defaults = colors[theme]
      const styles = getComputedStyle(element)
      const palette = {
        ...defaults,
        modified: styles.getPropertyValue('--jds-modified').trim() || defaults.modified,
        added: styles.getPropertyValue('--jds-added').trim() || defaults.added,
        removed: styles.getPropertyValue('--jds-removed').trim() || defaults.removed,
        typeChanged: styles.getPropertyValue('--jds-map-type').trim() || defaults.typeChanged,
      }
      context.fillStyle = palette.canvas
      context.fillRect(0, 0, width, height)
      if (!rowCount || !columnCount) return
      const dx = width / columnCount
      const dy = height / rowCount
      context.fillStyle = palette.grid
      if (dx >= dpr * 2) {
        for (let c = 1; c < columnCount; c++) context.fillRect(Math.round(c * dx), 0, 1, height)
      }
      const rowTick = dy >= dpr * 1.9 ? 1 : Math.ceil((dpr * 4) / dy)
      for (let r = rowTick; r < rowCount; r += rowTick)
        context.fillRect(0, Math.round(r * dy), width, 1)
      for (let r = 0; r < rowCount; r++) {
        const row = table.rowById.get(rowIds[r])
        if (!row?.changedFieldCount) continue
        const top = Math.floor(r * dy)
        for (let c = 0; c < columnCount; c++) {
          const status: ProjectedStatus | undefined = table.cell(row.id, columnIds[c])?.status
          if (!status || status === 'unchanged' || status === 'absent') continue
          context.fillStyle = palette[status]
          const left = Math.floor(c * dx)
          context.fillRect(
            left,
            top,
            Math.max(1, Math.floor((c + 1) * dx) - left),
            Math.max(1, Math.floor((r + 1) * dy) - top),
          )
        }
      }
    }
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(draw)
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(element)
    schedule()
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [columnCount, columnIds, dpr, rowCount, rowIds, table, theme])

  function selectAt(row: number, col: number) {
    if (!rowCount || !columnCount) return
    const r = Math.max(0, Math.min(rowCount - 1, row))
    const c = Math.max(0, Math.min(columnCount - 1, col))
    onSelect({ rowId: rowIds[r], columnId: columnIds[c] })
  }

  function handleClick(event: MouseEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    selectAt(
      Math.floor(((event.clientY - rect.top) * rowCount) / rect.height),
      Math.floor(((event.clientX - rect.left) * columnCount) / rect.width),
    )
  }

  function handleKey(event: KeyboardEvent<HTMLCanvasElement>) {
    let row = Math.max(0, selectedRow)
    let col = Math.max(0, selectedColumn)
    switch (event.key) {
      case 'ArrowLeft':
        col--
        break
      case 'ArrowRight':
        col++
        break
      case 'ArrowUp':
        row--
        break
      case 'ArrowDown':
        row++
        break
      case 'Home':
        col = 0
        if (event.ctrlKey || event.metaKey) row = 0
        break
      case 'End':
        col = columnCount - 1
        if (event.ctrlKey || event.metaKey) row = rowCount - 1
        break
      case 'Enter':
        break
      default:
        return
    }
    event.preventDefault()
    selectAt(row, col)
  }

  return (
    <section className="jds-overview" data-theme={theme} aria-label="Table overview details">
      <div className="jds-ov-title">
        <MapIcon size={16} aria-hidden="true" />
        <h2>Overview</h2>
        {onCollapse && (
          <button
            type="button"
            className="jds-ov-collapse"
            onClick={onCollapse}
            aria-label="Collapse overview"
            title="Collapse overview"
          >
            <PanelLeftClose size={15} />
          </button>
        )}
      </div>
      <div className="jds-map-top">
        <span>Change map</span>
        <span>{narrowed ? 'Current view' : 'Full table'}</span>
      </div>
      <div className="jds-map-axis" aria-hidden="true">
        <span>{columnCount > 0 ? 1 : 0}</span>
        <span>{columnCount} fields</span>
      </div>
      <div className="jds-map-frame">
        <canvas
          ref={canvas}
          className="jds-map-canvas"
          tabIndex={0}
          role="group"
          aria-label="Interactive change map"
          aria-describedby={summaryId}
          aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Enter Home End"
          onClick={handleClick}
          onKeyDown={handleKey}
        >
          Select the same locations in the comparison grid or the change list.
        </canvas>
        {selectionVisible && (
          <span
            className={selectedColumn < 0 ? 'jds-map-row-pointer' : 'jds-map-pointer'}
            aria-hidden="true"
            data-row-id={selected?.rowId}
            data-column-id={selected?.columnId ?? ''}
            style={{
              top: ((selectedRow + 0.5) * 100) / rowCount + '%',
              left: selectedColumn >= 0 ? ((selectedColumn + 0.5) * 100) / columnCount + '%' : 0,
            }}
          />
        )}
      </div>
      <div className="jds-map-caption" id={summaryId}>
        <span>
          {rowCount.toLocaleString()}
          {narrowed && ' / ' + table.rows.length.toLocaleString()} rows
        </span>
        <span className="jds-caption-separator">·</span>
        <span>
          {columnCount}
          {narrowed && ' / ' + table.columns.length} fields
        </span>
        <span className="jds-ov-sr">
          . Rows run top to bottom. Fields run left to right in grid order. Use arrow keys on the
          map to select cells.
        </span>
      </div>
      <ul className="jds-map-legend" aria-label="Change map legend">
        {legend.map(([key, label]) => (
          <li key={key}>
            <i className={'jds-key-' + key} aria-hidden="true" />
            {label}
          </li>
        ))}
        <li>
          <CircleDot size={12} strokeWidth={2} className="jds-key-selected" aria-hidden="true" />
          Selected
        </li>
      </ul>
      <div className="jds-ov-stats">
        <h3>Table summary</h3>
        <dl>
          <div>
            <dt>Changed rows</dt>
            <dd>{table.summary.changedRows.toLocaleString()}</dd>
          </div>
          <div>
            <dt>Modified cells</dt>
            <dd>{table.summary.modifiedCells.toLocaleString()}</dd>
          </div>
          <div>
            <dt>Added rows</dt>
            <dd>{table.summary.addedRows.toLocaleString()}</dd>
          </div>
          <div>
            <dt>Removed rows</dt>
            <dd>{table.summary.removedRows.toLocaleString()}</dd>
          </div>
          <div>
            <dt>Added fields</dt>
            <dd>{table.summary.addedColumns.toLocaleString()}</dd>
          </div>
          <div>
            <dt>Removed fields</dt>
            <dd>{table.summary.removedColumns.toLocaleString()}</dd>
          </div>
        </dl>
      </div>
    </section>
  )
}
