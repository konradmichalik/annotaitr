import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { isPlainKeyPress } from '../../../shared/utils/keys.js'
import { buildFocusSteps, resolveStep, stepOfBlock } from '../utils/focusSteps.js'
import { revealSymbol, symbolLine } from '../utils/symbols.js'

// The selection bar or a comment box is open: letters and arrows belong to it.
const isComposing = () => document.querySelector('.annotation-toolbar, .comment-popover') !== null
const hasTextSelection = () => (window.getSelection?.()?.toString() ?? '') !== ''

/** The first block of the walkthrough still visible below the top of the canvas. */
function topmostBlockId() {
  const canvas = document.querySelector('.viewer-container')
  const top = canvas ? canvas.getBoundingClientRect().top : 0
  const block = [...document.querySelectorAll('.viewer-article [data-block-id]')].find((el) => el.getBoundingClientRect().bottom > top + 8)
  return block?.getAttribute('data-block-id') ?? null
}

function scrollToStep(step) {
  if (step.kind === 'overview') {
    document.querySelector('.change-overview')?.scrollIntoView({ block: 'start' })
    return
  }
  const id = step.blockIds ? [...step.blockIds][0] : null
  const target = id ? document.querySelector(`.viewer-article [data-block-id="${CSS.escape(id)}"]`) : null
  target?.closest('.change-file')?.scrollIntoView({ block: 'start' })
  target?.scrollIntoView({ block: 'start' })
}

const stepName = (step) => (step.kind === 'overview' ? 'Overview' : step.kind === 'closing' ? 'End of the walkthrough' : step.path)

/**
 * Focus mode of a changes walkthrough: one step at a time, see utils/focusSteps.js.
 * `on` is the stored choice, `available` whether the walkthrough can show it
 * (Preview, the Changes tab). The step is kept by key, so a filter change keeps
 * the reviewer where they were. `F` switches, `←` `→` step, `R` marks the
 * file of the step as reviewed and moves on.
 */
export function useFocusMode({ sections, isShown, on, setOn, available, markReviewed }) {
  const [key, setKey] = useState(null)
  const [announcement, setAnnouncement] = useState('')
  const allSteps = useMemo(() => (sections ? buildFocusSteps(sections) : []), [sections])
  const steps = useMemo(() => (sections ? buildFocusSteps(sections, isShown) : []), [sections, isShown])
  const index = resolveStep(steps, allSteps, key)
  const step = steps[index] ?? null
  const active = Boolean(on && available && sections)

  const go = useCallback((next) => {
    const target = steps[next]
    if (!target) { return }
    setKey(target.key)
    setAnnouncement(`Step ${next + 1} of ${steps.length}, ${stepName(target)}`)
    document.querySelector('.viewer-container')?.scrollTo?.({ top: 0 })
  }, [steps])

  const goToBlock = useCallback((blockId) => {
    const found = stepOfBlock(steps, sections, blockId)
    if (found !== -1 && found !== index) { go(found) }
  }, [steps, sections, index, go])

  const goToPath = useCallback((path) => {
    const found = path === null ? 0 : steps.findIndex((s) => s.path === path)
    if (found !== -1) { go(found) }
  }, [steps, go])

  // A changed symbol's lines can sit in another hunk: open that step, then go to the line.
  const reveal = useCallback((card, item) => {
    const blockId = symbolLine(card, item)?.closest('[data-block-id]')?.getAttribute('data-block-id')
    if (blockId) { goToBlock(blockId) }
    requestAnimationFrame(() => revealSymbol(card, item))
  }, [goToBlock])

  const markAndNext = useCallback(() => {
    if (!step?.path) { return }
    markReviewed(step.path, true)
    go(index + 1)
  }, [step, index, markReviewed, go])

  const toggle = useCallback(() => {
    if (!available) { return }
    if (on) {
      setOn(false)
      // The document mounts its layout first, then scrolls to where focus mode stood.
      if (step) { requestAnimationFrame(() => scrollToStep(step)) }
      return
    }
    const blockId = topmostBlockId()
    const found = blockId ? stepOfBlock(steps, sections, blockId) : -1
    setKey(steps[Math.max(found, 0)]?.key ?? null)
    setOn(true)
  }, [available, on, setOn, step, steps, sections])

  const latest = useRef({})
  latest.current = { active, available, index, toggle, go, markAndNext }
  useEffect(() => {
    const onKeyDown = (e) => {
      const { active: isActive, available: canFocus, index: at } = latest.current
      if (!canFocus || !isPlainKeyPress(e) || isComposing()) { return }
      const k = e.key.toLowerCase()
      if (k === 'f') {
        e.preventDefault()
        latest.current.toggle()
        return
      }
      if (!isActive || hasTextSelection()) { return }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        latest.current.go(at + (e.key === 'ArrowRight' ? 1 : -1))
      } else if (k === 'r') {
        e.preventDefault()
        latest.current.markAndNext()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return { active, steps, index, step, go, goToBlock, goToPath, reveal, markAndNext, toggle, announcement }
}
