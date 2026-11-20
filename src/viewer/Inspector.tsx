import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronRight,
  Clipboard,
  Code2,
  Copy,
  CornerDownRight,
  ScanLine,
} from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { diffChars, diffWordsWithSpace } from 'diff'
import {
  jsonType,
  toPointer,
  type ChangeEvent,
  type ChangeKind,
  type JsonPath,
  type ValueSlot,
} from '../core'
import type { ProjectedStatus } from '../projection'
import {
  kindLabels,
  kindMarks,
  pathLabel,
  rawValue,
  slotPreview,
  slotType,
  visibleWhitespace,
} from './detailPresentation'
import { PanelEntries } from './PanelEntries'
import { PanelDisclosure } from './PanelDisclosure'
import { ease, timing } from './motion'

export interface InspectorSelection {
  path: JsonPath
  before: ValueSlot
  after: ValueSlot
  events: readonly ChangeEvent[]
  event?: ChangeEvent
  status?: ProjectedStatus
}

function selectionKind(selection: InspectorSelection): ChangeKind | 'unchanged' | 'absent' {
  if (selection.status) return selection.status
  const { before, after } = selection
  if (!before.present) return after.present ? 'added' : 'absent'
  if (!after.present) return 'removed'
  if (jsonType(before.value) !== jsonType(after.value)) return 'typeChanged'
  return selection.events.length ? 'modified' : 'unchanged'
}

function CopyButton({
  label,
  getText,
  disabled = false,
}: {
  label: string
  getText: () => string
  disabled?: boolean
}) {
  const [feedback, setFeedback] = useState<'copied' | 'failed' | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      clearTimeout(timer.current)
    }
  }, [])
  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(getText())
      if (alive.current) setFeedback('copied')
    } catch {
      if (alive.current) setFeedback('failed')
    }
    if (alive.current) {
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setFeedback(null), 1900)
    }
  }
  return (
    <span className="jds-copy-wrap">
      <button
        type="button"
        className="jds-panel-icon"
        aria-label={label}
        title={label}
        disabled={disabled}
        onClick={handleCopy}
      >
        {feedback === 'copied' ? <Check size={14} /> : <Copy size={14} />}
      </button>
      <span role="status" className={feedback ? 'jds-copy-feedback' : 'jds-panel-sr'}>
        {feedback === 'copied' ? 'Copied' : feedback === 'failed' ? 'Clipboard unavailable' : ''}
      </span>
    </span>
  )
}

function ValueCard({
  side,
  slot,
  whitespace,
}: {
  side: 'Before' | 'After'
  slot: ValueSlot
  whitespace: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const valueType = slotType(slot)
  const structured = valueType === 'object' || valueType === 'array'
  function display() {
    if (!slot.present) return 'Missing'
    if (slot.value === '') return '""'
    if (structured && !expanded) return slotPreview(slot)
    const exact = rawValue(slot)
    return whitespace && valueType === 'string' ? visibleWhitespace(exact) : exact
  }
  return (
    <div className="jds-value-card" data-side={side.toLowerCase()} data-present={slot.present}>
      <div className="jds-value-label">
        <span>{side}</span>
        <span className="jds-value-type">{valueType}</span>
        <CopyButton
          label={`Copy ${side}`}
          disabled={!slot.present}
          getText={() => rawValue(slot)}
        />
      </div>
      <pre className="jds-exact-value" aria-label={`${side} value`}>
        {display()}
      </pre>
      {structured && (
        <button
          className="jds-detail-link"
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <Code2 size={13} />
          {expanded ? 'Collapse JSON' : 'View full JSON'}
        </button>
      )}
    </div>
  )
}

function NumericDelta({ before, after }: { before: number; after: number }) {
  const delta = after - before
  const formatter = new Intl.NumberFormat(undefined, {
    maximumSignificantDigits: 7,
    signDisplay: 'exceptZero',
  })
  const percent = before > 0 ? (delta / before) * 100 : undefined
  const magnitude = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 7 })
  return (
    <div className="jds-delta">
      <span>Absolute delta</span>
      <strong>
        {Number.isFinite(delta) ? magnitude.format(Math.abs(delta)) : 'Outside finite range'}
        {percent !== undefined && Number.isFinite(percent) && (
          <small title="Percentage change from Before"> ({formatter.format(percent)}%)</small>
        )}
      </strong>
    </div>
  )
}

function StringChanges({
  before,
  after,
  whitespace,
}: {
  before: string
  after: string
  whitespace: boolean
}) {
  const parts = useMemo(() => {
    const options = { timeout: 90, maxEditLength: 600 }
    if (Math.max(before.length, after.length) < 90 && !/\s/.test(before + after)) {
      return diffChars(before, after, options)
    }
    return diffWordsWithSpace(before, after, options)
  }, [before, after])
  if (!parts)
    return (
      <p className="jds-detail-note">
        Highlighting exceeded its comparison budget. Both exact values are available above.
      </p>
    )
  return (
    <pre className="jds-string-diff" aria-label="Text differences">
      {parts.map((part, index) => {
        const value = whitespace ? visibleWhitespace(part.value) : part.value
        if (part.added) return <ins key={index}>{value}</ins>
        if (part.removed) return <del key={index}>{value}</del>
        return <span key={index}>{value}</span>
      })}
    </pre>
  )
}

interface InspectorProps {
  selection: InspectorSelection | null
  onEventSelect: (event: ChangeEvent) => void
  hiddenReason?: string
  onReveal?: () => void
}

export function Inspector({ selection, onEventSelect, hiddenReason, onReveal }: InspectorProps) {
  const reduced = useReducedMotion()
  return (
    <section className="jds-inspector" aria-label="Selection inspector">
      <div className="jds-inspector-bar">
        <div>
          <ScanLine size={15} />
          <h3>Inspector</h3>
        </div>
        {selection && (
          <CopyButton
            key={toPointer(selection.path)}
            label="Copy Path"
            getText={() => toPointer(selection.path)}
          />
        )}
      </div>
      {selection ? (
        <motion.div
          className="jds-inspector-scroll"
          key={`${toPointer(selection.path)}|${selection.event ? 'event' : 'location'}`}
          initial={{ opacity: reduced ? 1 : 0.75, y: reduced ? 0 : 3 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0 : timing.detail, ease }}
        >
          <InspectorBody
            selection={selection}
            onEventSelect={onEventSelect}
            hiddenReason={hiddenReason}
            onReveal={onReveal}
          />
        </motion.div>
      ) : (
        <p className="jds-inspector-placeholder">Select a cell or change to inspect its values.</p>
      )}
    </section>
  )
}

function InspectorBody({
  selection,
  onEventSelect,
  hiddenReason,
  onReveal,
}: InspectorProps & { selection: InspectorSelection }) {
  const [whitespace, setWhitespace] = useState(false)
  const [showDiff, setShowDiff] = useState(false)
  const [showEvents, setShowEvents] = useState(false)
  const { before, after, path, events } = selection
  const kind = selectionKind(selection)
  const hasString =
    (before.present && typeof before.value === 'string') ||
    (after.present && typeof after.value === 'string')
  const changedStrings =
    before.present &&
    typeof before.value === 'string' &&
    after.present &&
    typeof after.value === 'string' &&
    before.value !== after.value
  const pointer = toPointer(path)
  const fields = [before, after]
  const wide = fields.some(
    (slot) =>
      slot.present &&
      ((slot.value !== null && typeof slot.value === 'object') ||
        (typeof slot.value === 'string' && (slot.value.length > 32 || slot.value.includes('\n')))),
  )
  const showAssociated =
    !selection.event && events.length > 0 && (events.length > 1 || events[0].pointer !== pointer)
  return (
    <>
      <div className="jds-inspected-title">
        <h4>{pathLabel(path.slice(-1))}</h4>
        <span className="jds-kind-pill" data-kind={kind}>
          <b>{kindMarks[kind]}</b>
          {kindLabels[kind]}
        </span>
      </div>
      <code className="jds-inspected-path" title={pointer}>
        {pointer === '' ? '"" (root)' : pointer}
      </code>
      {hiddenReason && (
        <div className="jds-hidden-notice" role="status">
          <span>{hiddenReason}</span>
          {onReveal && (
            <button type="button" onClick={onReveal}>
              Clear filters and reveal
            </button>
          )}
        </div>
      )}
      <div className="jds-value-pair" data-wide={wide}>
        <ValueCard side="Before" slot={before} whitespace={whitespace} />
        <ValueCard side="After" slot={after} whitespace={whitespace} />
      </div>
      {before.present &&
        after.present &&
        typeof before.value === 'number' &&
        typeof after.value === 'number' &&
        before.value !== after.value && <NumericDelta before={before.value} after={after.value} />}
      {hasString && (
        <div className="jds-string-tools">
          {changedStrings && (
            <button
              type="button"
              className="jds-detail-link"
              aria-expanded={showDiff}
              onClick={() => setShowDiff(!showDiff)}
            >
              <ChevronRight size={13} className={showDiff ? 'jds-turned' : ''} /> Text differences
            </button>
          )}
          <label>
            <input
              type="checkbox"
              checked={whitespace}
              onChange={(e) => setWhitespace(e.target.checked)}
            />{' '}
            Show whitespace
          </label>
        </div>
      )}
      {changedStrings &&
        before.present &&
        after.present &&
        typeof before.value === 'string' &&
        typeof after.value === 'string' && (
          <PanelDisclosure open={showDiff}>
            {showDiff && (
              <StringChanges before={before.value} after={after.value} whitespace={whitespace} />
            )}
          </PanelDisclosure>
        )}
      {showAssociated && (
        <div className="jds-related">
          <button
            type="button"
            className="jds-detail-link"
            aria-expanded={showEvents}
            onClick={() => setShowEvents(!showEvents)}
          >
            <ChevronRight size={14} className={showEvents ? 'jds-turned' : ''} />
            {events.length} related {events.length === 1 ? 'change' : 'changes'}
          </button>
          <PanelDisclosure open={showEvents}>
            {() => (
              <PanelEntries items={events} label="related changes">
                {(event) => (
                  <button
                    type="button"
                    key={event.id}
                    title={event.pointer}
                    onClick={() => onEventSelect(event)}
                  >
                    <CornerDownRight size={13} />
                    <span>{event.pointer || '"" (root)'}</span>
                    <b>{kindLabels[event.kind]}</b>
                  </button>
                )}
              </PanelEntries>
            )}
          </PanelDisclosure>
        </div>
      )}
      {kind === 'unchanged' && (
        <p className="jds-detail-note">
          <Check size={14} /> Both snapshots contain the same value.
        </p>
      )}
      {kind === 'absent' && (
        <p className="jds-detail-note">
          <Clipboard size={14} /> This intersection is absent from both snapshots.
        </p>
      )}
    </>
  )
}
