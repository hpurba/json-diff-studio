import type { ReactNode, RefObject } from 'react'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  FileJson,
  Layers3,
  Moon,
  Search,
  Sun,
  X,
} from 'lucide-react'
import type { DiffResult } from '../core'
import { FieldsMenu, FocusControl, SectionPicker } from './Controls'
import type { useWorkspace } from './useWorkspace'

interface HeaderProps {
  diff: DiffResult
  beforeLabel: string
  afterLabel: string
  theme: 'light' | 'dark'
  onToggleTheme: () => void
  headerActions?: ReactNode
}
export function WorkspaceHeader({
  diff,
  beforeLabel,
  afterLabel,
  theme,
  onToggleTheme,
  headerActions,
}: HeaderProps) {
  return (
    <>
      <header className="jds-appbar">
        <div className="jds-brand">
          <span className="jds-mark">
            <Layers3 size={23} strokeWidth={2.2} />
          </span>
          JSON Diff <span>Studio</span>
        </div>
        <div className="jds-app-actions">
          {headerActions}
          <span className="jds-vrule" />
          <button
            className="jds-icon-btn"
            aria-label={'Switch to ' + (theme === 'light' ? 'dark' : 'light') + ' theme'}
            title="Toggle theme"
            onClick={onToggleTheme}
          >
            {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
          </button>
        </div>
      </header>
      <section className="jds-workspace-intro">
        <div>
          <div className="jds-title-line">
            <h1>Snapshot comparison</h1>
            <span className="jds-count-chip" data-testid="global-count">
              {diff.events.length} {diff.events.length === 1 ? 'change' : 'changes'}
            </span>
          </div>
          <div className="jds-files">
            <span>
              <FileJson />
              <small>Before</small>
              <b title={beforeLabel}>{beforeLabel}</b>
            </span>
            <ArrowRight className="jds-dir" />
            <span>
              <FileJson />
              <small>After</small>
              <b title={afterLabel}>{afterLabel}</b>
            </span>
          </div>
        </div>
        <div className="jds-breakdown" aria-label="Global event counts">
          {(['modified', 'added', 'removed', 'typeChanged'] as const).map((kind) => (
            <span key={kind} className={'jds-kind-stat ' + kind}>
              <i>{{ modified: '~', added: '+', removed: '−', typeChanged: '⇄' }[kind]}</i>
              {
                {
                  modified: 'Modified',
                  added: 'Added',
                  removed: 'Removed',
                  typeChanged: 'Type changed',
                }[kind]
              }{' '}
              <b>{diff.counts[kind]}</b>
            </span>
          ))}
        </div>
      </section>
    </>
  )
}
export function WorkspaceToolbar({
  workspace,
  search,
  changeScope,
}: {
  workspace: ReturnType<typeof useWorkspace>
  search: RefObject<HTMLInputElement | null>
  changeScope: string
}) {
  const { view, table } = workspace
  const scopeText =
    workspace.events.length === 0
      ? '0 of 0'
      : workspace.index < 0
        ? workspace.events.length + ' events'
        : workspace.index + 1 + ' of ' + workspace.events.length
  return (
    <div className="jds-toolbar">
      <div className="jds-tool-group">
        <SectionPicker
          specs={workspace.specs}
          branches={workspace.branches}
          current={workspace.spec}
          onPick={workspace.choose}
        />
        {table && (
          <>
            <span className="jds-vrule" />
            <FocusControl
              rows={view.changedRows}
              fields={view.changedFields}
              set={(changedRows, changedFields) => workspace.update({ changedRows, changedFields })}
            />
            <FieldsMenu
              table={table}
              hidden={view.hidden}
              onToggle={(id) =>
                workspace.update({
                  hidden: view.hidden.includes(id)
                    ? view.hidden.filter((h) => h !== id)
                    : [...view.hidden, id],
                })
              }
              onShowAll={() => workspace.update({ hidden: [] })}
            />
          </>
        )}
      </div>
      <div className="jds-tool-group jds-search-group">
        <div className="jds-search">
          <Search size={15} />
          <input
            ref={search}
            aria-label="Search changes"
            placeholder="Search changes…"
            value={view.query}
            onChange={(e) => workspace.update({ query: e.target.value })}
          />
          {view.query ? (
            <button aria-label="Clear search" onClick={() => workspace.update({ query: '' })}>
              <X size={13} />
            </button>
          ) : (
            <kbd>/</kbd>
          )}
        </div>
        <span className="jds-vrule" />
        <div className="jds-nav" aria-label={'Navigate ' + changeScope.toLowerCase()}>
          <button
            title={'Previous change · ' + changeScope}
            aria-label="Previous change"
            disabled={!workspace.events.length}
            onClick={() => workspace.step(-1)}
          >
            <ChevronLeft size={17} />
          </button>
          <span title={changeScope}>{scopeText}</span>
          <button
            title={'Next change · ' + changeScope}
            aria-label="Next change"
            disabled={!workspace.events.length}
            onClick={() => workspace.step(1)}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
    </div>
  )
}
