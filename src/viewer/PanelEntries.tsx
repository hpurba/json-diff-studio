import { useEffect, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

const pageSize = 100

/** Only large, expanded groups need paging. Navigation can reveal an item on any page. */
export function PanelEntries<T extends { id: string }>({
  items,
  activeId,
  label,
  children,
}: {
  items: readonly T[]
  activeId?: string
  label: string
  children: (item: T) => ReactNode
}) {
  const [page, setPage] = useState(0)
  useEffect(() => {
    const index = activeId === undefined ? -1 : items.findIndex((item) => item.id === activeId)
    setPage(index < 0 ? 0 : Math.floor(index / pageSize))
  }, [activeId, items])
  if (items.length <= pageSize) return <>{items.map(children)}</>
  const lastPage = Math.ceil(items.length / pageSize) - 1
  const current = Math.min(page, lastPage)
  const start = current * pageSize
  return (
    <>
      <div className="jds-panel-pager" role="group" aria-label={`Pages of ${label}`}>
        <span>
          {start + 1}–{Math.min(start + pageSize, items.length)} of {items.length} {label}
        </span>
        <button
          type="button"
          aria-label={`Previous page of ${label}`}
          disabled={!current}
          onClick={() => setPage(current - 1)}
        >
          <ChevronLeft size={14} />
        </button>
        <button
          type="button"
          aria-label={`Next page of ${label}`}
          disabled={current >= lastPage}
          onClick={() => setPage(current + 1)}
        >
          <ChevronRight size={14} />
        </button>
      </div>
      {items.slice(start, start + pageSize).map(children)}
    </>
  )
}
