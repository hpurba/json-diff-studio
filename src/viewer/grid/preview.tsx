import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from 'react'
import type { ValueSlot } from '../../core'
import type { TableCell, TableProjection } from '../../projection'

function previewText(slot: ValueSlot): string {
  if (!slot.present) return 'Missing'
  if (Array.isArray(slot.value)) return '[' + slot.value.length + ' items]'
  if (slot.value !== null && typeof slot.value === 'object')
    return '{' + Object.keys(slot.value).length + ' properties}'
  if (typeof slot.value === 'string' && slot.value.length > 110)
    return JSON.stringify(slot.value.slice(0, 110)) + '…'
  return JSON.stringify(slot.value)
}

interface PreviewState {
  cell: TableCell
  anchor: Element
  left: number
  top: number
}

export function useCellPreview(host: RefObject<HTMLDivElement | null>, table: TableProjection) {
  const [state, setState] = useState<PreviewState | null>(null)
  const tooltipId = useId()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const anchor = useRef<Element | null>(null)

  const dismiss = useCallback(() => {
    clearTimeout(timer.current)
    anchor.current = null
    setState(null)
  }, [])

  useEffect(() => {
    dismiss()
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') dismiss()
    }
    // Pointer previews can be open while keyboard focus is elsewhere in the host.
    document.addEventListener('keydown', escape)
    window.addEventListener('resize', dismiss)
    return () => {
      clearTimeout(timer.current)
      window.removeEventListener('resize', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [table, dismiss])

  useEffect(() => {
    if (!state) return
    const el = state.anchor
    const previous = el.getAttribute('aria-describedby')
    el.setAttribute('aria-describedby', [previous, tooltipId].filter(Boolean).join(' '))
    return () => {
      if (previous === null) el.removeAttribute('aria-describedby')
      else el.setAttribute('aria-describedby', previous)
    }
  }, [state, tooltipId])

  function schedule(target: EventTarget | null) {
    const el = target instanceof Element ? target.closest('.ag-cell[col-id]') : null
    if (anchor.current === el) return
    dismiss()
    if (!el) return
    const rowId = el.closest('[row-id]')?.getAttribute('row-id')
    const colId = el.getAttribute('col-id')
    if (rowId == null || colId == null) return
    const cell = table.cell(rowId, colId)
    if (!cell) return
    anchor.current = el
    timer.current = setTimeout(() => {
      if (!host.current || !el.isConnected || anchor.current !== el) return
      const pos = el.getBoundingClientRect()
      const container = host.current.getBoundingClientRect()
      const top =
        pos.bottom + 112 < container.bottom
          ? pos.bottom - container.top + 5
          : pos.top - container.top - 94
      const left = Math.max(5, Math.min(pos.left - container.left, container.width - 257))
      setState({ cell, anchor: el, left, top: Math.max(5, top) })
    }, 380)
  }

  return {
    dismiss,
    handlers: {
      onPointerOver: (e: PointerEvent) => {
        if (e.pointerType !== 'touch') schedule(e.target)
      },
      onPointerLeave: dismiss,
      onPointerDown: dismiss,
      onFocusCapture: (e: FocusEvent) => {
        if (e.target.matches(':focus-visible')) schedule(e.target)
      },
      onBlurCapture: dismiss,
      onKeyDownCapture: (e: KeyboardEvent) => {
        if (e.key === 'Escape' || e.key === 'Enter') dismiss()
      },
    },
    tooltip: state && (
      <div
        role="tooltip"
        id={tooltipId}
        className="jds-cell-preview"
        style={{ left: state.left, top: state.top }}
      >
        <span className="jds-preview-path">{state.cell.pointer}</span>
        <span className="jds-preview-line">
          <b>Before</b>
          <code>{previewText(state.cell.before)}</code>
        </span>
        <span className="jds-preview-line">
          <b>After</b>
          <code>{previewText(state.cell.after)}</code>
        </span>
      </div>
    ),
  }
}
