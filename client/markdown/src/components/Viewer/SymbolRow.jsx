import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { revealSymbol, symbolLabel } from '../../utils/symbols.js'
import { touchesStep } from '../../utils/focusSteps.js'

const EDGE = 8
// Long enough to cross from the button onto the tooltip without it closing (WCAG 1.4.13).
const LEAVE_DELAY_MS = 150

function InfoIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0" />
      <path d="M12 9h.01" />
      <path d="M11 12h1v4h1" />
    </svg>
  )
}

/**
 * What the row means, on hover and on keyboard focus of an info button, closed by Escape
 * and on scroll. Fixed at the button: the card clips whatever hangs out of it.
 */
function SymbolsInfo({ inFocus }) {
  const id = useId()
  const buttonRef = useRef(null)
  const tipRef = useRef(null)
  const leaveTimer = useRef(null)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [place, setPlace] = useState({ top: 0, left: 0 })
  const open = (hovered || focused) && !dismissed

  const enter = () => {
    clearTimeout(leaveTimer.current)
    setDismissed(false)
    setHovered(true)
  }
  const leave = () => {
    leaveTimer.current = setTimeout(() => setHovered(false), LEAVE_DELAY_MS)
  }
  useEffect(() => () => clearTimeout(leaveTimer.current), [])

  useEffect(() => {
    if (!open) { return undefined }
    // Escape stays with other handlers (a popover, a dialog) unless the button itself has focus.
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') { return }
      if (document.activeElement === buttonRef.current) { e.stopPropagation() }
      setDismissed(true)
    }
    const onScroll = () => setDismissed(true)
    document.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open])

  useLayoutEffect(() => {
    if (!open || !buttonRef.current || !tipRef.current) { return }
    const rect = buttonRef.current.getBoundingClientRect()
    const widest = window.innerWidth - tipRef.current.offsetWidth - EDGE
    const height = tipRef.current.offsetHeight
    const fitsBelow = rect.bottom + 4 + height <= window.innerHeight - EDGE
    const top = fitsBelow ? rect.bottom + 4 : Math.max(EDGE, rect.top - 4 - height)
    setPlace({ top, left: Math.max(EDGE, Math.min(rect.left - EDGE, widest)) })
  }, [open])

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="change-symbols-info"
        aria-label="About changed symbols"
        aria-describedby={id}
        onMouseEnter={enter}
        onMouseLeave={leave}
        onFocus={() => { setDismissed(false); setFocused(true) }}
        onBlur={() => setFocused(false)}
      >
        <InfoIcon />
      </button>
      <span ref={tipRef} id={id} role="tooltip" className="change-symbols-tip" hidden={!open} style={{ top: place.top, left: place.left }} onMouseEnter={enter} onMouseLeave={leave}>
        Functions, classes and types this change adds (+), removes (−), changes (±), renames or moves (→) or only reformats (≈), found by parsing the file.
        {inFocus && ' Framed: touched by this step.'}
        {' '}Click one to go to its lines.
      </span>
    </>
  )
}

/**
 * The symbols that changed in a file, found by parsing it, each a button that goes to its lines in the diff.
 * In focus mode `step` marks the symbols it shows a line of, and `onReveal` opens the step that holds the lines first.
 */
export function SymbolRow({ entry, step = null, onReveal = revealSymbol }) {
  const labelId = useId()
  return (
    <div className="change-symbols">
      <span className="change-symbols-head">
        <span className="change-symbols-label" id={labelId}>Changed symbols</span>
        <SymbolsInfo inFocus={step !== null} />
      </span>
      <ul className="change-symbols-list" role="list" aria-labelledby={labelId}>
        {entry.items.map((item, i) => {
          const { sign, text, label } = symbolLabel(item)
          // Several symbols can be in the step, so the state goes into the name, not aria-current.
          const inStep = step !== null && touchesStep(step, item)
          return (
            <li key={i}>
              <button
                type="button"
                className="change-symbol"
                aria-label={inStep ? `${label}, in this step` : label}
                data-in-step={inStep ? '' : undefined}
                onClick={(event) => onReveal(event.currentTarget.closest('.change-file'), item)}
              >
                <span className="change-symbol-sign" aria-hidden="true">{sign}</span>
                {text}
              </button>
            </li>
          )
        })}
      </ul>
      {entry.more > 0 && <span className="change-symbols-more">and {entry.more} more</span>}
    </div>
  )
}
