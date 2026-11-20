import { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ChevronDown, FlaskConical, Upload } from 'lucide-react'
import { validateJson, type JsonValue } from '../core'
import { JsonDiffViewer } from '../viewer/JsonDiffViewer'
import type { ViewerSelection } from '../viewer/selection'
import { demoProjections, makeFixture, presetNames, type Preset } from './fixtures'
import { ImportDialog, type FileStatus, type Side } from './ImportDialog'
import './shell.css'

const ready = (): Record<Side, FileStatus> => ({
  before: { state: 'ready', message: 'Valid JSON' },
  after: { state: 'ready', message: 'Valid JSON' },
})
const demoSelection: ViewerSelection = {
  projectionPath: ['inventory'],
  rowPath: ['inventory', 'Alder Bay'],
  fieldPath: ['status'],
  eventId: null,
}
function example(preset: Preset) {
  const prefix = ['mixed', 'scale'].includes(preset) ? 'inventory' : preset
  return {
    ...makeFixture(preset),
    names: { before: prefix + '-before.json', after: prefix + '-after.json' },
    preset: preset as Preset | 'custom',
  }
}
function DemoApp() {
  const [session, setSession] = useState(() => example('mixed'))
  const [open, setOpen] = useState(false)
  const [statuses, setStatuses] = useState(ready)
  const versions = useRef({ before: 0, after: 0 })
  const loadPreset = (name: Preset) => {
    versions.current.before++
    versions.current.after++
    setSession(example(name))
    setStatuses(ready())
    setOpen(false)
  }
  async function importFile(side: Side, file: File) {
    const version = ++versions.current[side]
    const status = (s: FileStatus) => setStatuses((old) => ({ ...old, [side]: s }))
    status({ state: 'loading', message: 'Reading ' + file.name + '…' })
    try {
      const parsed: unknown = JSON.parse(await file.text())
      validateJson(parsed)
      if (versions.current[side] !== version) return
      setSession((s) => ({
        ...s,
        [side]: parsed as JsonValue,
        names: { ...s.names, [side]: file.name },
        preset: 'custom',
      }))
      status({ state: 'ready', message: 'Valid JSON' })
    } catch (error) {
      if (versions.current[side] === version)
        status({
          state: 'error',
          message: file.name + ' · ' + (error instanceof Error ? error.message : String(error)),
        })
    }
  }
  const isInventory = session.preset !== 'edge' && session.preset !== 'custom'
  return (
    <JsonDiffViewer
      before={session.before}
      after={session.after}
      beforeLabel={session.names.before}
      afterLabel={session.names.after}
      projections={isInventory ? demoProjections : undefined}
      defaultSelection={session.preset === 'mixed' ? demoSelection : undefined}
      headerActions={
        <>
          <label className="jds-presets">
            <FlaskConical size={15} />
            <select
              aria-label="Demo preset"
              value={session.preset}
              onChange={(e) => loadPreset(e.target.value as Preset)}
            >
              {session.preset === 'custom' && <option value="custom">Imported snapshots</option>}
              {Object.entries(presetNames).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
            <ChevronDown size={12} />
          </label>
          <button className="jds-primary" onClick={() => setOpen(true)}>
            <Upload size={14} />
            <span>
              Import<span className="jds-import-extra"> snapshots</span>
            </span>
          </button>
          {open && (
            <ImportDialog
              names={session.names}
              statuses={statuses}
              onClose={() => setOpen(false)}
              onFile={importFile}
              onReset={() => loadPreset('mixed')}
            />
          )}
        </>
      }
    />
  )
}
createRoot(document.getElementById('root')!).render(<DemoApp />)
