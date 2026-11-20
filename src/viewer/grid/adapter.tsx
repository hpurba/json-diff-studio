import type {
  CellClassParams,
  ColDef,
  GetRowIdParams,
  GridApi,
  GridOptions,
  ICellRendererParams,
  IHeaderParams,
} from 'ag-grid-community'
import { Braces, ListTree, Sigma } from 'lucide-react'
import type { TableCell, TableColumn, TableProjection, TableRow } from '../../projection'

export interface GridTarget {
  rowId: string
  columnId: string | null
}

export interface DisplayedAxes {
  rowIds: string[]
  columnIds: string[]
}

export interface GridAdapterOptions {
  getSelection?: () => GridTarget | null
  onSelect?: (target: GridTarget) => void
  /** Extend a projected field's renderer, sizing, or formatting. Diff styling is retained. */
  customizeColumn?: (
    column: TableColumn,
  ) => Pick<
    ColDef<TableRow, TableCell>,
    | 'cellRenderer'
    | 'cellRendererParams'
    | 'valueFormatter'
    | 'initialWidth'
    | 'minWidth'
    | 'maxWidth'
  >
}

// JSON pointers for columns start with "/" (or are empty), so these never collide with data.
export const ROW_NAME_COLUMN = 'jds:row'
export const ROW_COUNT_COLUMN = 'jds:count'

const statusLabels: Record<TableCell['status'], string> = {
  added: 'Added',
  removed: 'Removed',
  modified: 'Modified',
  typeChanged: 'Type changed',
  unchanged: 'Unchanged',
  absent: 'Absent',
}

function FieldHeader({ field, displayName }: IHeaderParams<TableRow> & { field: TableColumn }) {
  const structural = field.status === 'added' || field.status === 'removed'
  return (
    <span className="jds-field-heading">
      <span className="jds-header-title">{displayName}</span>
      {field.changedValueCount > 0 && (
        <span
          className={'jds-header-count jds-count-' + field.status}
          aria-label={
            field.changedValueCount +
            ' changed cells' +
            (structural ? ', field ' + field.status : '')
          }
        >
          {structural && (field.status === 'added' ? '+' : '−')}
          {field.changedValueCount}
        </span>
      )}
    </span>
  )
}

function RowNameHeader() {
  return (
    <span className="jds-field-heading">
      <ListTree size={14} aria-hidden="true" />
      Row name
    </span>
  )
}

function ChangeCountHeader() {
  return (
    <span className="jds-count-header" aria-label="Changed fields">
      <Sigma size={14} aria-hidden="true" />
    </span>
  )
}

function RowName({ data }: ICellRendererParams<TableRow>) {
  if (!data) return null
  const structural = ['added', 'removed', 'typeChanged'].includes(data.status)
  return (
    <span className="jds-row-content">
      <span className="jds-row-name">{data.name === '' ? '""' : data.name}</span>
      {structural && (
        <span
          className={'jds-row-flag jds-row-' + data.status}
          aria-label={statusLabels[data.status]}
        >
          {data.status === 'added' ? '+' : data.status === 'removed' ? '−' : '⇄'}
        </span>
      )}
    </span>
  )
}

function RowCount({ data }: ICellRendererParams<TableRow>) {
  if (!data) return null
  return (
    <span
      title={data.changedFieldCount + ' changed projected fields'}
      className={data.changedFieldCount ? 'jds-gutter-active' : 'jds-gutter-zero'}
    >
      {data.changedFieldCount}
    </span>
  )
}

function CellValue({ value, valueFormatted }: ICellRendererParams<TableRow, TableCell>) {
  if (!value) return null
  const slot = value.after.present ? value.after : value.before
  const structured = slot.present && slot.value !== null && typeof slot.value === 'object'
  const nestedCount = structured
    ? value.events.filter((event) => event.path.length > value.path.length).length
    : 0
  return (
    <span className="jds-cell-value" aria-label={statusLabels[value.status] + ', ' + value.display}>
      {structured && <Braces size={12} className="jds-struct-icon" aria-hidden="true" />}
      <span className="jds-value-text">{valueFormatted ?? value.display}</span>
      {nestedCount > 0 && (
        <span className="jds-nested-count" title={nestedCount + ' nested changes'}>
          {nestedCount}
        </span>
      )}
    </span>
  )
}

function compareCells(a: TableCell | null | undefined, b: TableCell | null | undefined): number {
  if (!a || !b) return a ? 1 : b ? -1 : 0
  const left = a.after.present ? a.after : a.before
  const right = b.after.present ? b.after : b.before
  if (!left.present || !right.present) return Number(left.present) - Number(right.present)
  if (typeof left.value === 'number' && typeof right.value === 'number') {
    return left.value - right.value
  }
  return a.display.localeCompare(b.display, undefined, { numeric: true })
}

function cellRules(
  getSelection: GridAdapterOptions['getSelection'],
): ColDef<TableRow, TableCell>['cellClassRules'] {
  const byStatus =
    (status: TableCell['status']) =>
    ({ value }: CellClassParams<TableRow, TableCell>) =>
      value?.status === status
  return {
    'jds-cell-modified': byStatus('modified'),
    'jds-cell-added': byStatus('added'),
    'jds-cell-removed': byStatus('removed'),
    'jds-cell-type': byStatus('typeChanged'),
    'jds-cell-absent': byStatus('absent'),
    'jds-cell-number': ({ value }) => {
      const slot = value?.after.present ? value.after : value?.before
      return slot?.present === true && typeof slot.value === 'number'
    },
    'jds-cell-special': ({ value }) => {
      const slot = value?.after.present ? value.after : value?.before
      return slot?.present === true && (slot.value === null || slot.value === '')
    },
    'jds-cell-selected': ({ data, column }) => {
      const selected = getSelection?.()
      return !!selected && data?.id === selected.rowId && column.getColId() === selected.columnId
    },
  }
}

/** Read-only AG Grid options for the client-side row model. No global module registration. */
export function createGridAdapter(
  table: TableProjection,
  options: GridAdapterOptions = {},
): GridOptions<TableRow> & { columnDefs: ColDef<TableRow>[] } {
  const selectedRow = ({ data }: CellClassParams<TableRow>) => {
    const selected = options.getSelection?.()
    return !!selected && data?.id === selected.rowId
  }
  const name: ColDef<TableRow> = {
    colId: ROW_NAME_COLUMN,
    headerName: 'Row name',
    headerTooltip: 'Named row property',
    initialWidth: 165,
    minWidth: 108,
    initialPinned: 'left',
    lockPinned: true,
    lockPosition: 'left',
    suppressMovable: true,
    valueGetter: (p) => p.data?.name,
    cellRenderer: RowName,
    cellClass: 'jds-row-name-cell',
    cellClassRules: {
      'jds-current-row': selectedRow,
      'jds-cell-selected': (p) => selectedRow(p) && options.getSelection?.()?.columnId === null,
      'jds-row-removed-name': (p) => p.data?.status === 'removed',
    },
    headerComponentParams: { innerHeaderComponent: RowNameHeader },
  }
  const count: ColDef<TableRow> = {
    colId: ROW_COUNT_COLUMN,
    headerName: 'Changed fields',
    headerTooltip: 'Number of changed fields in this row',
    initialWidth: 42,
    minWidth: 38,
    maxWidth: 75,
    initialPinned: 'left',
    lockPinned: true,
    lockPosition: 'left',
    suppressMovable: true,
    valueGetter: (p) => p.data?.changedFieldCount,
    cellRenderer: RowCount,
    cellClass: 'jds-count-cell',
    headerClass: 'jds-count-cell-header',
    cellClassRules: { 'jds-current-row': selectedRow },
    headerComponentParams: { innerHeaderComponent: ChangeCountHeader },
  }

  const rules = cellRules(options.getSelection)
  const fields = table.columns.map((column): ColDef<TableRow, TableCell> => ({
    colId: column.id,
    headerName: column.label,
    headerTooltip:
      column.id +
      ' · ' +
      column.changedValueCount +
      ' changed values' +
      (column.status === 'added' || column.status === 'removed' ? ' · field ' + column.status : ''),
    initialWidth: Math.min(240, Math.max(127, column.label.length * 8 + 65)),
    minWidth: 92,
    valueGetter: (p) => (p.data ? table.cell(p.data.id, column.id) : undefined),
    valueFormatter: (p) => p.value?.display ?? '',
    cellDataType: false,
    comparator: compareCells,
    cellRenderer: CellValue,
    cellClass: 'jds-data-cell',
    cellClassRules: rules,
    headerComponentParams: {
      innerHeaderComponent: FieldHeader,
      innerHeaderComponentParams: { field: column },
    },
    ...options.customizeColumn?.(column),
  }))

  function select(row: TableRow | undefined, columnId: string) {
    if (row)
      options.onSelect?.({
        rowId: row.id,
        columnId: table.columnById.has(columnId) ? columnId : null,
      })
  }

  return {
    rowData: [...table.rows],
    columnDefs: [name, count, ...fields],
    defaultColDef: {
      sortable: true,
      resizable: true,
      editable: false,
      suppressHeaderMenuButton: true,
    },
    getRowId: (p: GetRowIdParams<TableRow>) => p.data.id,
    maintainColumnOrder: true,
    suppressDragLeaveHidesColumns: true,
    onCellClicked: (p) => select(p.data, p.column.getColId()),
    onCellKeyDown: (p) => {
      if (
        !('column' in p) ||
        p.event?.type !== 'keydown' ||
        (p.event as KeyboardEvent).key !== 'Enter'
      )
        return
      const el = p.event.target
      if (
        el instanceof HTMLElement &&
        el.closest('input,textarea,select,button,[contenteditable="true"]')
      )
        return
      p.event.preventDefault()
      select(p.data, p.column.getColId())
    },
  }
}

export function getDisplayedAxes(api: GridApi<TableRow>, table: TableProjection): DisplayedAxes {
  const rowIds: string[] = []
  api.forEachNodeAfterFilterAndSort((node) => {
    if (node.data) rowIds.push(node.data.id)
  })
  const columnIds = api
    .getAllDisplayedColumns()
    .map((col) => col.getColId())
    .filter((id) => table.columnById.has(id))
  return { rowIds, columnIds }
}

/** Bring a visible source target into the viewport. Hidden targets are left untouched. */
export function navigateToTarget(
  api: GridApi<TableRow>,
  target: GridTarget,
  focus = false,
): boolean {
  const row = api.getRowNode(target.rowId)
  const columnId = target.columnId ?? ROW_NAME_COLUMN
  const column = api.getColumn(columnId)
  if (!row || row.rowIndex === null || !column?.isVisible()) return false
  api.ensureIndexVisible(row.rowIndex)
  if (!column.isPinned()) api.ensureColumnVisible(column)
  if (focus) api.setFocusedCell(row.rowIndex, column)
  return true
}
