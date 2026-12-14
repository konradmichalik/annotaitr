// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { HunkReference } from '../../../client/markdown/src/components/Viewer/HunkReference.jsx'

function mount(props) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  act(() => root.render(<HunkReference {...props}><p data-block-id="b1">Part of the note at line 1</p></HunkReference>))
  return host
}

describe('HunkReference', () => {
  it('shows the reference to the note in the document', () => {
    const host = mount({ gap: null })
    expect(host.querySelector('.change-part-of').textContent).toBe('Part of the note at line 1')
    expect(host.querySelector('button')).toBeNull()
  })

  it('stands in for the hidden hunks in focus mode with a button to their step', () => {
    const onGo = vi.fn()
    const host = mount({ gap: { blockId: 'b1', hunks: 1, steps: [2] }, onGo })
    const button = host.querySelector('button')
    expect([button.type, button.textContent]).toEqual(['button', '1 hunk in step 3'])
    act(() => button.click())
    expect(onGo).toHaveBeenCalledWith(2)
    // The block stays in the DOM, so highlights and the step's style rule keep working.
    expect(host.querySelector('[data-block-id="b1"]')).not.toBeNull()
  })

  it('keeps the same block element when focus mode turns the reference into a gap row', () => {
    const host = document.createElement('div')
    const root = createRoot(host)
    const render = (gap) => act(() => root.render(<HunkReference gap={gap} onGo={() => {}}><p data-block-id="b1">Part of the note at line 1</p></HunkReference>))
    render(null)
    const block = host.querySelector('[data-block-id="b1"]')
    render({ blockId: 'b1', hunks: 1, steps: [2] })
    // A highlight lives in the block's DOM, so a remount would drop it.
    expect(host.querySelector('[data-block-id="b1"]')).toBe(block)
  })

  it('counts several hunks and steps', () => {
    const host = mount({ gap: { blockId: 'b1', hunks: 3, steps: [4, 5] }, onGo: () => {} })
    expect(host.querySelector('button').textContent).toBe('3 hunks in steps 5, 6')
  })
})
