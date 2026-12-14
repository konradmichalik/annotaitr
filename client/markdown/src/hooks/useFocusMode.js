import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { isPlainKeyPress } from '../../../shared/utils/keys.js'
import { buildFocusSteps, resolveStep, stepOfBlock } from '../utils/focusSteps.js'
import { revealSymbol, symbolLine } from '../utils/symbols.js'
import { isComposing } from '../utils/viewerDom.js'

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
  const target = step.anchor ? document.querySelector(`.viewer-article [data-block-id="${CSS.escape(step.anchor)}"]`) : null
  target?.closest('.change-file')?.scrollIntoView({ block: 'start' })
  target?.scrollIntoView({ block: 'start' })
}

const stepName = (step) => (step.kind === 'overview' ? 'Overview' : step.kind === 'closing' ? 'End of the walkthrough' : step.path)

// A step change can disable or unmount the focused button: keep the keyboard in the step bar.
function keepFocusFrom(before) {
  if (!before || before === document.body) { return }
  if (before.isConnected && !before.disabled && before.offsetParent !== null) { return }
  document.querySelector('.floating--steps button:not(:disabled)')?.focus()
}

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
  // The step last announced, so a step the filter moves to is announced too, and one a key press opened only once.
  const announced = useRef(null)

  const go = useCallback((next) => {
    const target = steps[next]
    if (!target) { return }
    const before = document.activeElement
    setKey(target.key)
    announced.current = target.key
    setAnnouncement(`Step ${next + 1} of ${steps.length}, ${stepName(target)}`)
    document.querySelector('.viewer-container')?.scrollTo?.({ top: 0 })
    requestAnimationFrame(() => keepFocusFrom(before))
  }, [steps])

  // 'shown' once the step is open, 'filtered' when only the filter hides it: the key is kept and the caller clears the filter.
  const goTo = useCallback((find) => {
    const found = find(steps)
    if (found !== -1) {
      if (found !== index) { go(found) }
      return 'shown'
    }
    const hidden = find(allSteps)
    if (hidden === -1) { return 'none' }
    setKey(allSteps[hidden].key)
    return 'filtered'
  }, [steps, allSteps, index, go])

  const goToBlock = useCallback((blockId) => goTo((list) => stepOfBlock(list, sections, blockId)), [goTo, sections])
  const goToPath = useCallback((path) => goTo((list) => (path === null ? 0 : list.findIndex((s) => s.path === path))), [goTo])

  // A changed symbol's lines can sit in another hunk: open that step, then go to the line.
  // A line in the current step wins, so a symbol spread over two steps does not jump back to the first.
  const reveal = useCallback((card, item) => {
    const blockOf = (line) => line?.closest('[data-block-id]')?.getAttribute('data-block-id')
    const inStep = (line) => step?.blockIds?.has(blockOf(line)) ?? false
    const blockId = blockOf(symbolLine(card, item, inStep))
    if (blockId) { goToBlock(blockId) }
    requestAnimationFrame(() => revealSymbol(card, item, inStep))
  }, [goToBlock, step])

  const markAndNext = useCallback(() => {
    if (!step?.path) { return }
    markReviewed(step.path, true)
    go(index + 1)
  }, [step, index, markReviewed, go])

  const toggle = useCallback(() => {
    if (!available) { return }
    if (on) {
      setOn(false)
      setAnnouncement('Default view')
      // The document mounts its layout first, then scrolls to where focus mode stood.
      if (step) { requestAnimationFrame(() => scrollToStep(step)) }
      return
    }
    const blockId = topmostBlockId()
    const found = Math.max(blockId ? stepOfBlock(steps, sections, blockId) : -1, 0)
    setKey(steps[found]?.key ?? null)
    announced.current = steps[found]?.key ?? null
    if (steps[found]) { setAnnouncement(`Focus mode, step ${found + 1} of ${steps.length}, ${stepName(steps[found])}`) }
    setOn(true)
  }, [available, on, setOn, step, steps, sections])

  useEffect(() => {
    if (!active || !step || step.key === announced.current) { return }
    announced.current = step.key
    setAnnouncement(`Step ${index + 1} of ${steps.length}, ${stepName(step)}`)
  }, [active, step, index, steps.length])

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

  return { active, available, steps, index, step, go, goToBlock, goToPath, reveal, markAndNext, toggle, announcement }
}
