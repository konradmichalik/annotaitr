// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { AgentLanguageSetting } from '../../../client/shared/components/AgentLanguageSetting.jsx'
import { validateLanguage } from '../../../client/shared/utils/agentLanguage.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

describe('validateLanguage in the client', () => {
  it('accepts letters, spaces and hyphens up to 40 characters, and empty', () => {
    expect(validateLanguage('Brazilian Portuguese')).toBeNull()
    expect(validateLanguage('Serbo-Croatian')).toBeNull()
    expect(validateLanguage('')).toBeNull()
    expect(validateLanguage('a'.repeat(40))).toBeNull()
  })

  it('names what is wrong otherwise', () => {
    expect(validateLanguage('German!')).toBe('Use letters, spaces and hyphens only')
    expect(validateLanguage('a'.repeat(41))).toBe('Use at most 40 characters')
  })
})

let container
let root
let fetchMock

function respond(data, ok = true, status = 200) {
  return Promise.resolve({ ok, status, json: () => Promise.resolve(ok ? { success: true, data } : { success: false, error: data }) })
}

async function render(initial) {
  fetchMock = vi.fn((_url, init) => {
    if (init?.method === 'PUT') { return respond({ language: JSON.parse(init.body).language, locked: false }) }
    return respond(initial)
  })
  vi.stubGlobal('fetch', fetchMock)
  await act(async () => { root.render(<AgentLanguageSetting />) })
}

const input = () => container.querySelector('#setting-agent-language')
const type = (value) => act(() => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  setter.call(input(), value)
  input().dispatchEvent(new Event('input', { bubbles: true }))
})
const blur = () => act(async () => { input().dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
const puts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT')

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

describe('AgentLanguageSetting', () => {
  it('shows the stored language in a labelled input with suggestions', async () => {
    await render({ language: 'German', locked: false })
    expect(input().value).toBe('German')
    expect(input().type).toBe('text')
    expect(container.querySelector('label[for="setting-agent-language"]').textContent).toBe('Agent language')
    const options = [...container.querySelectorAll(`#${input().getAttribute('list')} option`)].map((o) => o.value)
    expect(options).toEqual(['English', 'German', 'French', 'Spanish', 'Italian', 'Dutch', 'Polish'])
    expect(input().getAttribute('aria-describedby')).toBe('setting-agent-language-desc')
  })

  it('saves a valid value on blur', async () => {
    await render({ language: '', locked: false })
    await type('Swedish')
    await blur()
    expect(puts()).toHaveLength(1)
    expect(JSON.parse(puts()[0][1].body)).toEqual({ language: 'Swedish' })
  })

  it('rejects an invalid value inline and does not save it', async () => {
    await render({ language: '', locked: false })
    await type('German!')
    await blur()
    expect(puts()).toHaveLength(0)
    expect(input().getAttribute('aria-invalid')).toBe('true')
    const describedBy = input().getAttribute('aria-describedby').split(' ')
    const error = container.querySelector(`#${describedBy[1]}`)
    expect(error.textContent).toBe('Use letters, spaces and hyphens only')
    expect(error.getAttribute('role')).toBe('alert')
  })

  it('tries a failed save again on the next blur', async () => {
    await render({ language: '', locked: false })
    fetchMock.mockImplementationOnce(() => respond('Disk full', false, 500))
    await type('Swedish')
    await blur()
    await blur()
    expect(puts()).toHaveLength(2)
  })

  it('clears the error once a retried save succeeds', async () => {
    await render({ language: '', locked: false })
    fetchMock.mockImplementationOnce(() => respond('Disk full', false, 500))
    await type('Swedish')
    await blur()
    expect(input().getAttribute('aria-invalid')).toBe('true')
    await blur()
    expect(input().getAttribute('aria-invalid')).toBeNull()
    expect(container.querySelector('[role="alert"]')).toBeNull()
  })

  it('shows a failed load and stays read-only, so an empty field cannot pass for the stored language', async () => {
    fetchMock = vi.fn(() => respond('Could not reach the annotator server', false, 500))
    vi.stubGlobal('fetch', fetchMock)
    await act(async () => { root.render(<AgentLanguageSetting />) })
    expect(input().readOnly).toBe(true)
    expect(container.querySelector('[role="alert"]').textContent).toContain('Could not reach the annotator server')
    await blur()
    act(() => root.unmount())
    root = createRoot(container)
    expect(puts()).toHaveLength(0)
  })

  it('stays read-only until the stored language has loaded', async () => {
    let finish
    fetchMock = vi.fn(() => new Promise((resolve) => { finish = () => resolve(respond({ language: 'German', locked: false })) }))
    vi.stubGlobal('fetch', fetchMock)
    await act(async () => { root.render(<AgentLanguageSetting />) })
    expect(input().readOnly).toBe(true)
    await act(async () => { finish() })
    expect(input().readOnly).toBe(false)
    expect(input().value).toBe('German')
  })

  it('does not save a value again on close while its save is still on the way', async () => {
    await render({ language: '', locked: false })
    fetchMock.mockImplementationOnce(() => new Promise(() => {}))
    await type('Swedish')
    await blur()
    act(() => root.unmount())
    root = createRoot(container)
    expect(puts()).toHaveLength(1)
  })

  it('shows an error handed in, such as a failed reset', async () => {
    await render({ language: 'German', locked: false })
    await act(async () => { root.render(<AgentLanguageSetting key="again" error="Disk full" />) })
    await act(async () => {})
    expect(container.querySelector('[role="alert"]').textContent).toBe('Disk full')
  })

  it('allows no more characters than the rule does', async () => {
    await render({ language: '', locked: false })
    expect(input().maxLength).toBe(40)
  })

  it('is read-only with a hint while ANNOTAITR_LANGUAGE sets it', async () => {
    await render({ language: 'French', locked: true })
    expect(input().readOnly).toBe(true)
    expect(input().value).toBe('French')
    const hint = container.querySelector(`#${input().getAttribute('aria-describedby').split(' ')[1]}`)
    expect(hint.textContent).toContain('ANNOTAITR_LANGUAGE')
    await blur()
    expect(puts()).toHaveLength(0)
  })
})
