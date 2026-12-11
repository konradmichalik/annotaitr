// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { ChangedFilesPanel as Panel } from '../../../client/markdown/src/components/ChangedFilesPanel.jsx'
import { useChangedFilesFilter } from '../../../client/markdown/src/hooks/useChangedFilesFilter.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const ChangedFilesPanel = (props) => <Panel {...props} filter={useChangedFilesFilter()} />

const entry = (path, status, added, removed, attention = null) => ({ path, status, added, removed, attention, explained: true, heading: { id: path }, blocks: [] })
const sections = {
  overview: [],
  files: [
    entry('src/Controller/PageController.php', 'M', 75, 2, 'high'),
    entry('src/Domain/Facet.php', 'A', 10, 0),
    entry('src/Domain/Old.php', 'M', 3, 5)
  ]
}

let host
let root

const button = (name) => [...host.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent).startsWith(name))

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(
    <ChangedFilesPanel
      sections={sections}
      counts={{ overview: 0, byPath: new Map() }}
      reviewed={new Set()}
      current={null}
      onSelect={() => {}}
      onToggleReviewed={() => {}}
    />
  ))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('ChangedFilesPanel', () => {
  it('shows the line counts of a file and names its status in a tooltip', () => {
    const file = button('src/Controller/PageController.php')
    expect(file.querySelector('.changed-tree-counts').textContent).toBe('+75 −2')
    expect(file.querySelector('.changed-tree-status').getAttribute('title')).toBe('Modified')
    expect(file.getAttribute('aria-label')).toContain('+75 −2, modified')
  })

  it('collapses and expands a folder', () => {
    const folder = button('src')
    expect(folder.getAttribute('aria-expanded')).toBe('true')
    act(() => folder.click())
    expect(folder.getAttribute('aria-expanded')).toBe('false')
    expect(button('src/Controller/PageController.php')).toBeUndefined()
    act(() => folder.click())
    expect(button('src/Controller/PageController.php')).toBeDefined()
  })

  it('offers line breaks only between the parts of a name', () => {
    expect(button('src/Controller/PageController.php').querySelectorAll('wbr')).toHaveLength(2)
  })

  it('marks a file to check closely in the tree, in words for a screen reader', () => {
    const high = button('src/Controller/PageController.php')
    expect(high.querySelector('.changed-tree-flag')).not.toBeNull()
    expect(high.getAttribute('aria-label')).toContain('check closely')
    expect(button('src/Domain/Facet.php').getAttribute('aria-label')).not.toContain('check closely')
  })

  it('shows every file until the reviewer asks for the ones to check closely only', () => {
    const toggle = button('Only files to check closely')
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    expect(toggle.textContent).toContain('1')
    expect(button('src/Domain/Facet.php')).toBeDefined()
    act(() => toggle.click())
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(button('src/Domain/Facet.php')).toBeUndefined()
    expect(button('src/Controller/PageController.php')).toBeDefined()
  })

  it('offers no such toggle when the agent set no focus', () => {
    act(() => root.render(
      <ChangedFilesPanel
        sections={{ overview: [], files: [entry('a.js', 'M', 1, 0)] }}
        counts={{ overview: 0, byPath: new Map() }}
        reviewed={new Set()}
        current={null}
        onSelect={() => {}}
        onToggleReviewed={() => {}}
      />
    ))
    expect(button('Only files to check closely')).toBeUndefined()
  })

  it('marks no entry current when the view is past the files', () => {
    act(() => root.render(
      <ChangedFilesPanel
        sections={sections}
        counts={{ overview: 0, byPath: new Map() }}
        reviewed={new Set()}
        current={undefined}
        onSelect={() => {}}
        onToggleReviewed={() => {}}
      />
    ))
    expect(host.querySelector('[aria-current]')).toBeNull()
    expect(button('Mark file as reviewed')).toBeUndefined()
  })
})
