import type { ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ease, timing } from './motion'

export function PanelDisclosure({
  open,
  children,
}: {
  open: boolean
  children: ReactNode | (() => ReactNode)
}) {
  const reduced = useReducedMotion()
  const render = () => (typeof children === 'function' ? children() : children)
  if (reduced) return open ? <div>{render()}</div> : null
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: timing.group, ease }}
          style={{ overflow: 'hidden' }}
        >
          {render()}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
