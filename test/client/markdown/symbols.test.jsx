// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { symbolLabel, symbolLine, revealSymbol } from '../../../client/markdown/src/utils/symbols.js'
import { SymbolRow } from '../../../client/markdown/src/components/Viewer/SymbolRow.jsx'
import { DiffCode } from '../../../client/markdown/src/components/Viewer/CodeBlock.jsx'
import { parseDiffLines } from '../../../client/markdown/src/utils/diffLines.js'

const base = { kind: 'method', name: 'key', parent: 'Cache', line: 3, end: 5, side: 'new' }

describe('symbolLabel', () => {
  it('writes every change as a sign and words', () => {
    expect(symbolLabel({ ...base, change: 'added' })).toEqual({ sign: '+', text: 'method key in Cache', label: 'Added method key in Cache' })
    expect(symbolLabel({ ...base, change: 'removed', side: 'old' }).sign).toBe('−')
    expect(symbolLabel({ ...base, change: 'modified', signature: true }).text).toBe('method key in Cache, signature')
    expect(symbolLabel({ ...base, change: 'modified' }).text).toBe('method key in Cache')
    expect(symbolLabel({ ...base, change: 'cosmetic' }).text).toBe('method key in Cache, formatting only')
    expect(symbolLabel({ ...base, change: 'comments' }).text).toBe('method key in Cache, comments only')
  })

  it('says when a renamed or moved symbol was edited as well', () => {
    expect(symbolLabel({ ...base, change: 'moved', edited: true, from: { name: 'key', parent: 'Old' } }).text).toBe('method key moved from Old to Cache, edited')
    expect(symbolLabel({ ...base, change: 'renamed', edited: true, from: { name: 'old', parent: 'Cache' } }).text).toBe('method old renamed to key in Cache, edited')
  })

  it('names both sides of a rename and a move', () => {
    expect(symbolLabel({ ...base, kind: 'function', parent: null, name: 'b', change: 'renamed', from: { name: 'a', parent: null } }).text).toBe('function a renamed to b')
    expect(symbolLabel({ ...base, change: 'moved', from: { name: 'key', parent: null } }).text).toBe('method key moved from top level to Cache')
  })

  it('counts the members of an added class', () => {
    expect(symbolLabel({ kind: 'class', name: 'A', parent: null, change: 'added', members: 3 }).text).toBe('class A, 3 members')
    expect(symbolLabel({ kind: 'class', name: 'A', parent: null, change: 'added', members: 1 }).text).toBe('class A, 1 member')
  })
})

const card = () => {
  const host = document.createElement('section')
  host.className = 'change-file'
  const lines = parseDiffLines('@@ -1,4 +1,5 @@\n a\n-old\n+new\n+newer\n b\n c')
  host.innerHTML = `<pre><code>${renderToStaticMarkup(<DiffCode lines={lines} />)}</code></pre>`
  return host
}

describe('symbolLine', () => {
  it('finds the first added line of a symbol on the new side', () => {
    expect(symbolLine(card(), { line: 2, end: 3, side: 'new' }).textContent).toBe('+new')
  })

  it('finds a removed line by its old number', () => {
    expect(symbolLine(card(), { line: 2, end: 2, side: 'old' }).textContent).toBe('-old')
  })

  it('falls back to any line of the range and to null outside the diff', () => {
    expect(symbolLine(card(), { line: 4, end: 4, side: 'new' }).textContent).toBe(' b')
    expect(symbolLine(card(), { line: 90, end: 99, side: 'new' })).toBeNull()
  })

  it('prefers a line the predicate picks, and falls back when it picks none', () => {
    const item = { line: 2, end: 3, side: 'new' }
    expect(symbolLine(card(), item, (line) => line.textContent === '+newer').textContent).toBe('+newer')
    expect(symbolLine(card(), item, () => false).textContent).toBe('+new')
  })
})

describe('revealSymbol', () => {
  it('focuses the line and takes the focus stop off again on blur', () => {
    const host = card()
    document.body.append(host)
    revealSymbol(host, { line: 2, end: 3, side: 'new' })
    const line = host.querySelector('.diff-add')
    expect(document.activeElement).toBe(line)
    expect(line.getAttribute('tabindex')).toBe('-1')
    line.blur()
    expect(line.hasAttribute('tabindex')).toBe(false)
    host.remove()
  })

  it('focuses the card when no line of the symbol is in the diff', () => {
    const host = card()
    host.tabIndex = -1
    document.body.append(host)
    const focus = vi.spyOn(host, 'focus')
    revealSymbol(host, { line: 90, end: 99, side: 'new' })
    expect(focus).toHaveBeenCalled()
    host.remove()
  })
})

describe('SymbolRow', () => {
  const html = (entry, step = null) => {
    const host = document.createElement('div')
    host.innerHTML = renderToStaticMarkup(<SymbolRow entry={entry} step={step} />)
    return host
  }

  it('lists each symbol as a typed button with a full accessible name', () => {
    const buttons = [...html({ items: [{ ...base, change: 'added' }, { ...base, name: 'old', change: 'removed', side: 'old' }], more: 0 }).querySelectorAll('.change-symbol')]
    expect(buttons.map((b) => [b.type, b.getAttribute('aria-label')])).toEqual([['button', 'Added method key in Cache'], ['button', 'Removed method old in Cache']])
    expect(buttons[0].textContent).toBe('+method key in Cache')
  })

  it('names the list and says how many more there are', () => {
    const host = html({ items: [{ ...base, change: 'added' }], more: 5 })
    const list = host.querySelector('ul')
    expect(host.querySelector(`[id="${list.getAttribute('aria-labelledby')}"]`).textContent).toBe('Changed symbols')
    expect(host.textContent).toContain('and 5 more')
  })

  it('marks the symbols the focus step shows a line of, and none outside focus mode', () => {
    const entry = { items: [{ ...base, line: 10, end: 14, change: 'added' }, { ...base, name: 'far', line: 30, end: 31, change: 'modified' }], more: 0 }
    const step = { lines: { new: new Set([12]), old: new Set() } }
    const marked = (host) => [...host.querySelectorAll('.change-symbol')].map((b) => [b.dataset.inStep ?? null, b.getAttribute('aria-label')])
    expect(marked(html(entry, step))).toEqual([['', 'Added method key in Cache, in this step'], [null, 'Changed method far in Cache']])
    expect(marked(html(entry))).toEqual([[null, 'Added method key in Cache'], [null, 'Changed method far in Cache']])
  })

  it('explains the row in a tooltip on an info button, with the marking only in focus mode', () => {
    const entry = { items: [{ ...base, change: 'added' }], more: 0 }
    const host = html(entry, { lines: { new: new Set(), old: new Set() } })
    const info = host.querySelector('.change-symbols-info')
    expect([info.type, info.getAttribute('aria-label')]).toEqual(['button', 'About changed symbols'])
    const tip = host.querySelector(`[id="${info.getAttribute('aria-describedby')}"]`)
    expect(tip.getAttribute('role')).toBe('tooltip')
    expect(tip.textContent).toContain('found by parsing the file')
    expect(tip.textContent).toContain('Framed')
    expect(html(entry).querySelector('[role="tooltip"]').textContent).not.toContain('Framed')
  })

  it('opens the tooltip above the info button when it does not fit below', async () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => root.render(<SymbolRow entry={{ items: [{ ...base, change: 'added' }], more: 0 }} />))
    const info = host.querySelector('.change-symbols-info')
    const tip = host.querySelector('[role="tooltip"]')
    Object.defineProperty(tip, 'offsetHeight', { value: 80 })
    info.getBoundingClientRect = () => ({ top: window.innerHeight - 30, bottom: window.innerHeight - 6, left: 20 })
    await act(async () => info.focus())
    expect(tip.style.top).toBe(`${window.innerHeight - 30 - 4 - 80}px`)
    await act(async () => root.unmount())
    host.remove()
  })
})
