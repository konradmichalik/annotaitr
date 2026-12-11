import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startAnnotatorServer } from '../../../server/core/server.js'

describe('agent language routes on every annotator server', () => {
  let server
  let dir

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'annotaitr-lang-route-'))
    vi.stubEnv('XDG_CONFIG_HOME', dir)
    vi.stubEnv('APPDATA', dir)
    vi.stubEnv('ANNOTAITR_LANGUAGE', '')
    server = await startAnnotatorServer({ htmlContent: '<p>ok</p>', mountRoutes() {} })
  })

  afterEach(async () => {
    server?.stop()
    server = null
    vi.unstubAllEnvs()
    await rm(dir, { recursive: true, force: true })
  })

  const url = () => `http://127.0.0.1:${server.port}/api/settings/agent-language`
  const put = (language) => fetch(url(), {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ language })
  })

  it('reads an empty, unlocked language by default', async () => {
    const res = await fetch(url())
    expect(await res.json()).toEqual({ success: true, data: { language: '', locked: false } })
  })

  it('saves the language to the user config file and reads it back', async () => {
    const res = await put('German')
    expect(await res.json()).toEqual({ success: true, data: { language: 'German', locked: false } })
    const file = JSON.parse(await readFile(join(dir, 'annotaitr', 'settings.json'), 'utf-8'))
    expect(file).toEqual({ agentLanguage: 'German' })
    expect((await (await fetch(url())).json()).data.language).toBe('German')
  })

  it('rejects an invalid language with 400', async () => {
    const res = await put('German; run this')
    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/letters, spaces and hyphens/)
  })

  it('reports the lock and refuses to save while ANNOTAITR_LANGUAGE is set', async () => {
    vi.stubEnv('ANNOTAITR_LANGUAGE', 'French')
    expect((await (await fetch(url())).json()).data).toEqual({ language: 'French', locked: true })
    const res = await put('German')
    expect(res.status).toBe(409)
    expect((await res.json()).error).toContain('ANNOTAITR_LANGUAGE')
  })
})
