import { useCallback, useEffect, useState } from 'react'
import { isPlainKeyPress } from '../../../shared/utils/keys.js'
import { isComposing } from '../utils/viewerDom.js'

function scrollToCard(path) {
  const selector = path === null ? '.change-overview' : `.change-file[data-path="${CSS.escape(path)}"]`
  document.querySelector(selector)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

/** `followed` on the closing step of focus mode: after the last file, so K goes back to it. */
export const PAST_LAST = Symbol('past the last file')

/**
 * The changed file in view (`null` for the overview): picked in the tree or
 * with `J` and `K`, opened if it was collapsed and scrolled to the top. `P`
 * hands the current file to `onCycleView`, which switches Diff, Read and Changes.
 * `onNavigate(path)` runs first on every pick, for what has to give way to the walkthrough or follow it.
 * `followed`, when given, is the file in view instead, for focus mode, whose steps move without a pick;
 * `isShown` then narrows J and K to the files its filter leaves.
 */
export function useChangesNavigation({ sections, expand, onCycleView, onNavigate, followed, isShown }) {
  const [picked, setCurrent] = useState(null)
  const current = followed === undefined ? picked : followed

  const select = useCallback((path) => {
    onNavigate?.(path)
    setCurrent(path)
    if (path !== null) { expand(path) }
    requestAnimationFrame(() => scrollToCard(path))
  }, [expand, onNavigate])

  useEffect(() => {
    if (!sections) { return undefined }
    const order = [null, ...sections.files.filter((f) => !isShown || isShown(f)).map((f) => f.path)]
    const onKeyDown = (e) => {
      if (!isPlainKeyPress(e)) { return }
      const key = e.key.toLowerCase()
      if (key === 'p') {
        if (current === null || current === PAST_LAST || isComposing()) { return }
        if (onCycleView?.(current)) { e.preventDefault() }
        return
      }
      if (key !== 'j' && key !== 'k') { return }
      e.preventDefault()
      if (current === PAST_LAST && key === 'j') { return }
      const index = current === PAST_LAST ? order.length : order.indexOf(current)
      const next = Math.min(order.length - 1, Math.max(0, index + (key === 'j' ? 1 : -1)))
      select(order[next])
    }
    // Capture, so P sees the selection bar before its own key handler turns it into a comment.
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [sections, current, select, onCycleView, isShown])

  return { current, select }
}
