import { useId } from 'react'
import { Minus, Plus } from 'lucide-react'
import { usePreference } from './preferences'

const levels = [70, 85, 100, 115, 130, 150] as const
type ZoomLevel = (typeof levels)[number]

export function useTableZoom() {
  return usePreference<ZoomLevel>('table-zoom', 100, (value): value is ZoomLevel =>
    levels.some((level) => level === value),
  )
}

export function TableZoom({
  percent,
  onChange,
}: {
  percent: ZoomLevel
  onChange: (value: ZoomLevel) => void
}) {
  const valueId = useId()
  const index = levels.indexOf(percent)
  return (
    <div className="jds-table-zoom" role="group" aria-label="Table zoom" aria-describedby={valueId}>
      <button
        type="button"
        aria-label="Zoom table out"
        title="Zoom table out"
        disabled={index === 0}
        onClick={() => onChange(levels[index - 1])}
      >
        <Minus size={14} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="jds-zoom-percent"
        aria-label="Reset table zoom to 100%"
        title="Reset table zoom to 100%"
        onClick={() => onChange(100)}
      >
        <span id={valueId} aria-live="polite" aria-atomic="true">
          {percent}%
        </span>
      </button>
      <button
        type="button"
        aria-label="Zoom table in"
        title="Zoom table in"
        disabled={index === levels.length - 1}
        onClick={() => onChange(levels[index + 1])}
      >
        <Plus size={14} aria-hidden="true" />
      </button>
    </div>
  )
}
