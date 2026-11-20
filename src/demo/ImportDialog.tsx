import { useEffect, useRef } from 'react'
import { CheckCircle2, Download, FileJson, FolderInput, LoaderCircle, X } from 'lucide-react'

export type Side = 'before' | 'after'
export type FileStatus = { state: 'ready' | 'loading' | 'error'; message: string }
export interface ImportDialogProps {
  names: Record<Side, string>
  statuses: Record<Side, FileStatus>
  onClose: () => void
  onFile: (side: Side, file: File) => void
  onReset: () => void
}
export function ImportDialog({ names, statuses, onClose, onFile, onReset }: ImportDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current
    el?.showModal()
    return () => el?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="jds-import-dialog"
      aria-labelledby="jds-import-title"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect()
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            onClose()
        }
      }}
    >
      <div className="jds-dialog-title">
        <span className="jds-import-icon">
          <FolderInput size={21} />
        </span>
        <h2 id="jds-import-title">Import snapshots</h2>
        <button className="jds-icon-btn" aria-label="Close import" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <p>Choose a file for either side. Your snapshots stay in this browser tab.</p>
      {(['before', 'after'] as const).map((side) => {
        const label = side === 'before' ? 'Before' : 'After',
          status = statuses[side]
        return (
          <section
            className="jds-file-drop"
            key={side}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const file = e.dataTransfer.files[0]
              if (file) onFile(side, file)
            }}
          >
            <div>
              <strong>{label} snapshot</strong>
              <span>
                <FileJson size={14} />
                {names[side]}
              </span>
            </div>
            <label className="jds-btn jds-file-input">
              Choose file
              <input
                aria-label={'Import ' + label + ' JSON'}
                type="file"
                accept=".json,application/json,text/plain"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) onFile(side, file)
                  e.target.value = ''
                }}
              />
            </label>
            <small
              className={'jds-file-state ' + status.state}
              role={status.state === 'error' ? 'alert' : 'status'}
            >
              {status.state === 'loading' ? (
                <LoaderCircle size={13} />
              ) : status.state === 'ready' ? (
                <CheckCircle2 size={13} />
              ) : null}
              {status.message}
            </small>
          </section>
        )
      })}
      <div className="jds-sample-links">
        <span>
          <Download size={13} />
          Sample JSON
        </span>
        <a href="/examples/inventory-before.json" download>
          Before
        </a>
        <a href="/examples/inventory-after.json" download>
          After
        </a>
      </div>
      <div className="jds-dialog-foot">
        <button className="jds-btn" onClick={onReset}>
          Reset to demo
        </button>
        <button className="jds-primary" onClick={onClose}>
          Done
        </button>
      </div>
    </dialog>
  )
}
