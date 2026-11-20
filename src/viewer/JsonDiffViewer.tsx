import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CircleCheck,
  Focus,
  ListTree,
  LockKeyhole,
  PanelLeftOpen,
  PanelRightOpen,
  RotateCcw,
  Table2,
} from 'lucide-react'
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react'
import { compareJson, toPointer, type DiffResult, type JsonValue } from '../core'
import type { ProjectionSpec } from '../projection'
import { DiffGrid } from './grid'
import { ChangePanel } from './ChangePanel'
import { Overview } from './Overview'
import { TableZoom, useTableZoom } from './TableZoom'
import { WorkspaceHeader, WorkspaceToolbar } from './WorkspaceChrome'
import { useWorkspace, type SelectionOptions } from './useWorkspace'
import { usePreference, useTheme } from './preferences'
import { useMedia } from './useMedia'
import { ease, timing } from './motion'
import '../styles/viewer.css'

export interface JsonDiffViewerProps extends SelectionOptions {
  before: JsonValue
  after: JsonValue
  beforeLabel?: string
  afterLabel?: string
  projections?: readonly ProjectionSpec[]
  headerActions?: ReactNode
}
export function useJsonDiff(before: JsonValue, after: JsonValue): DiffResult {
  return useMemo(() => compareJson(before, after), [before, after])
}
export function JsonDiffViewer({ before, after, ...props }: JsonDiffViewerProps) {
  const result = useMemo(() => {
    try {
      return { diff: compareJson(before, after) }
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) }
    }
  }, [before, after])
  // A new input pair begins a new comparison. Remount transient view state only then.
  const [generation, setGeneration] = useState({ result, id: 0 })
  if (generation.result !== result) setGeneration({ result, id: generation.id + 1 })
  if (!result.diff)
    return (
      <div className="jds jds-invalid" role="alert">
        <h2>Invalid snapshot</h2>
        <p>{result.error}</p>
      </div>
    )
  return (
    <MotionConfig reducedMotion="user">
      <Workspace key={generation.id} {...props} diff={result.diff} />
    </MotionConfig>
  )
}
function Workspace({
  diff,
  beforeLabel = 'before.json',
  afterLabel = 'after.json',
  headerActions,
  projections,
  ...selection
}: Omit<JsonDiffViewerProps, 'before' | 'after'> & { diff: DiffResult }) {
  const workspace = useWorkspace(diff, projections, selection)
  const { table, view } = workspace
  const [theme, setTheme] = useTheme()
  const [zoomPercent, setZoomPercent] = useTableZoom()
  const [panelOpen, setPanelOpen] = useState(true),
    [mapOpen, setMapOpen] = useState(true)
  const [mobilePanel, setMobilePanel] = useState(false),
    [mobileMap, setMobileMap] = useState(false)
  const narrow = useMedia('(max-width: 760px)'),
    compact = useMedia('(max-width: 1100px)')
  const panelVisible = narrow ? mobilePanel : panelOpen
  const showMap = compact ? mobileMap : mapOpen
  useEffect(() => {
    if (!(narrow && mobilePanel) && !(compact && mobileMap)) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const el = region.current?.querySelector<HTMLElement>(
      mobileMap ? '.jds-map-rail' : '.jds-right',
    )
    if (!el) return
    el.querySelector<HTMLElement>('button')?.focus()
    const handleTab = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const controls = Array.from(
        el.querySelectorAll<HTMLElement>(
          'button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]',
        ),
      ).filter((node) => node.getClientRects().length > 0)
      const first = controls[0],
        last = controls.at(-1)
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last?.focus()
      }
      if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first?.focus()
      }
    }
    el.addEventListener('keydown', handleTab)
    return () => {
      el.removeEventListener('keydown', handleTab)
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [narrow, compact, mobilePanel, mobileMap])
  const [panelWidth, setPanelWidth] = usePreference<number>(
    'panel-width',
    362,
    (v): v is number => typeof v === 'number' && v >= 294 && v <= 620,
  )
  const [dragging, setDragging] = useState(false)
  const resizeStart = useRef({ x: 0, width: 0 })
  const body = useRef<HTMLDivElement>(null)
  const [maxWidth, setMaxWidth] = useState(620)
  useEffect(() => {
    const element = body.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      const rail = compact || !mapOpen ? 0 : 163
      setMaxWidth(Math.max(294, Math.min(620, Math.floor(entry.contentRect.width) - rail - 300)))
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [compact, mapOpen])
  const actualWidth = Math.min(panelWidth, maxWidth)
  const region = useRef<HTMLDivElement>(null),
    search = useRef<HTMLInputElement>(null)
  const reduced = useReducedMotion()
  const currentTable = table?.label ?? 'JSON hierarchy'
  const openPanel = () => {
    setPanelOpen(true)
    setMobileMap(false)
    if (narrow) setMobilePanel(true)
  }
  const closePanel = () => {
    setPanelOpen(false)
    setMobilePanel(false)
  }
  const setWidth = (size: number) =>
    setPanelWidth(Math.max(294, Math.min(maxWidth, Math.round(size))))
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('input,textarea,select,[contenteditable=true],dialog')) return
      if (
        e.key === '/' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        region.current?.contains(target)
      ) {
        e.preventDefault()
        search.current?.focus()
      }
      if (e.key === 'Escape') {
        setMobilePanel(false)
        setMobileMap(false)
      }
    }
    document.addEventListener('keydown', keys)
    return () => document.removeEventListener('keydown', keys)
  }, [])
  const changeScope = view.scope === 'all' ? 'All changes' : 'Current table'
  const statusPath = workspace.detail
    ? toPointer(workspace.detail.path) || '"" (root)'
    : 'Select a cell or change'
  const showStructure = table && ['added', 'removed', 'typeChanged'].includes(table.status)
  return (
    <div
      className={
        'jds' +
        (dragging ? ' jds-dragging' : '') +
        (narrow && mobilePanel ? ' jds-mobile-panel' : '') +
        (compact && mobileMap ? ' jds-mobile-map' : '')
      }
      data-theme={theme}
      style={{ '--jds-panel-width': actualWidth + 'px' } as CSSProperties}
      ref={region}
    >
      <WorkspaceHeader
        diff={diff}
        beforeLabel={beforeLabel}
        afterLabel={afterLabel}
        theme={theme}
        headerActions={headerActions}
        onToggleTheme={() => setTheme(theme === 'light' ? 'dark' : 'light')}
      />
      <div className="jds-workspace">
        <WorkspaceToolbar workspace={workspace} search={search} changeScope={changeScope} />
        <div className="jds-body" ref={body}>
          <AnimatePresence initial={false}>
            {showMap && table && (
              <motion.aside
                key="overview"
                role={compact ? 'dialog' : undefined}
                aria-modal={compact || undefined}
                className="jds-map-rail"
                aria-label="Table overview"
                initial={{ opacity: 0, x: reduced ? 0 : -4 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: reduced ? 0 : -4 }}
                transition={{ duration: reduced ? 0 : timing.panel, ease }}
              >
                <Overview
                  table={table}
                  axes={workspace.axes}
                  selected={workspace.target}
                  onSelect={workspace.selectGrid}
                  theme={theme}
                  onCollapse={() => {
                    if (compact) setMobileMap(false)
                    else setMapOpen(false)
                  }}
                />
              </motion.aside>
            )}
          </AnimatePresence>
          <main className="jds-table-region">
            <div className="jds-table-title">
              <div>
                {(!showMap || compact) && table && (
                  <button
                    className="jds-icon-btn jds-map-toggle"
                    title="Show overview"
                    aria-label="Show overview"
                    onClick={() => {
                      if (compact) {
                        setMobilePanel(false)
                        setMobileMap(true)
                      } else setMapOpen(true)
                    }}
                  >
                    <PanelLeftOpen size={16} />
                  </button>
                )}
                <span className="jds-table-icon">
                  <Table2 size={16} />
                </span>
                <h2>{currentTable}</h2>
                {table && <code>{table.pointer || '""'}</code>}
              </div>
              <div>
                {table && (
                  <small>
                    {workspace.rowIds.length} rows <b>×</b> {workspace.columnIds.length} fields
                  </small>
                )}
                {table && <TableZoom percent={zoomPercent} onChange={setZoomPercent} />}
                {!panelVisible && (
                  <button
                    className="jds-icon-btn jds-desktop-panel-btn"
                    title="Open changes"
                    aria-label="Open changes"
                    onClick={() => setPanelOpen(true)}
                  >
                    <PanelRightOpen size={16} />
                  </button>
                )}
                <button className="jds-btn jds-mobile-changes" onClick={openPanel}>
                  <ListTree size={15} />
                  Changes
                </button>
              </div>
            </div>
            {(workspace.filtered || workspace.previous) && (
              <div className="jds-view-notice">
                <Focus size={14} />
                <span>
                  {table &&
                  (table.rows.length !== workspace.rowIds.length ||
                    table.columns.length !== workspace.columnIds.length)
                    ? table.rows.length -
                      workspace.rowIds.length +
                      ' rows · ' +
                      (table.columns.length - workspace.columnIds.length) +
                      ' fields hidden'
                    : workspace.events.length + ' matching changes'}
                </span>
                <button onClick={workspace.restore}>
                  <RotateCcw size={12} />
                  Restore full view
                </button>
                {workspace.previous && (
                  <button onClick={workspace.undoReveal}>
                    <ArrowLeft size={12} />
                    Restore previous view
                  </button>
                )}
              </div>
            )}
            {showStructure && (
              <button
                className="jds-structure"
                onClick={() => {
                  const event = diff
                    .eventsAt(table!.path)
                    .find((e) => e.path.length <= table!.path.length)
                  if (event) workspace.selectEvent(event)
                  openPanel()
                }}
              >
                Inspect table{' '}
                {table!.before.present && table!.after.present
                  ? 'type replacement'
                  : table!.before.present
                    ? 'removal'
                    : 'addition'}{' '}
                <ArrowRight size={14} />
              </button>
            )}
            {table ? (
              <motion.div
                className="jds-grid-holder"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: reduced ? 0 : timing.reveal, ease }}
              >
                <DiffGrid
                  table={table}
                  zoomPercent={zoomPercent}
                  rowIds={workspace.rowIds}
                  columnIds={workspace.columnIds}
                  selected={workspace.target}
                  onSelect={(t) => {
                    workspace.selectGrid(t)
                    if (!panelVisible) openPanel()
                  }}
                  onAxesChange={workspace.onAxes}
                  theme={theme}
                />
              </motion.div>
            ) : (
              <div className="jds-no-table">
                <ListTree size={30} />
                <h2>No table-shaped branch</h2>
                <p>Browse changes by JSON path or choose an object branch in the section picker.</p>
                <button
                  className="jds-btn"
                  onClick={() => {
                    workspace.setSelection({
                      projectionPath: null,
                      rowPath: [],
                      fieldPath: null,
                      eventId: diff.byPointer.get('')?.id ?? null,
                    })
                    openPanel()
                  }}
                >
                  Inspect root values
                </button>
              </div>
            )}
          </main>
          {((mobilePanel && narrow) || (mobileMap && compact)) && (
            <button
              className="jds-drawer-scrim"
              aria-label="Dismiss drawer"
              onClick={() => {
                setMobilePanel(false)
                setMobileMap(false)
              }}
            />
          )}
          <AnimatePresence initial={false}>
            {panelVisible && (
              <motion.aside
                key="changes"
                role={narrow ? 'dialog' : undefined}
                aria-modal={narrow || undefined}
                className="jds-right"
                aria-label="Change panel"
                exit={{ opacity: 0, x: reduced ? 0 : 4 }}
                initial={{ opacity: 0, x: reduced ? 0 : 4 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: reduced ? 0 : timing.panel, ease }}
              >
                <div
                  className="jds-resize"
                  role="separator"
                  aria-label="Resize change panel"
                  aria-orientation="vertical"
                  aria-valuemin={294}
                  aria-valuemax={maxWidth}
                  aria-valuenow={actualWidth}
                  tabIndex={0}
                  onPointerDown={(e) => {
                    e.preventDefault()
                    resizeStart.current = { x: e.clientX, width: actualWidth }
                    e.currentTarget.setPointerCapture(e.pointerId)
                    setDragging(true)
                  }}
                  onPointerMove={(e) => {
                    if (dragging)
                      setWidth(resizeStart.current.width + resizeStart.current.x - e.clientX)
                  }}
                  onPointerUp={() => setDragging(false)}
                  onLostPointerCapture={() => setDragging(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                      e.preventDefault()
                      setWidth(actualWidth + (e.key === 'ArrowLeft' ? 12 : -12))
                    }
                  }}
                />
                <ChangePanel
                  diff={diff}
                  projection={table}
                  events={workspace.events}
                  scope={view.scope}
                  onScopeChange={(scope) => workspace.update({ scope })}
                  kinds={view.kinds}
                  onKindsChange={(kinds) => workspace.update({ kinds })}
                  selection={workspace.detail}
                  onEventSelect={workspace.selectEvent}
                  hiddenReason={workspace.hiddenReason}
                  onReveal={workspace.reveal}
                  onCollapse={closePanel}
                  onFocusRows={(rowSubset) => workspace.update({ rowSubset })}
                  onResetFilters={workspace.restore}
                />
              </motion.aside>
            )}
          </AnimatePresence>
        </div>
      </div>
      <footer className="jds-status">
        <span className="jds-status-ready">
          <CircleCheck size={13} />
          {diff.events.length ? 'Comparison ready' : 'Snapshots identical'}
        </span>
        <span className="jds-status-path" data-testid="selected-path" title={statusPath}>
          {statusPath}
        </span>
        <div />
        <span className="jds-nav-scope">Navigation · {changeScope.toLowerCase()}</span>
        <span>
          <LockKeyhole size={12} />
          Read-only
        </span>
      </footer>
    </div>
  )
}
