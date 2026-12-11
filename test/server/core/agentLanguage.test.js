import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  validateLanguage, settingsPath, readAgentLanguage, saveAgentLanguage, withReplyLine
} from '../../../server/core/agentLanguage.js'

describe('validateLanguage', () => {
  it.each(['German', 'Deutsch', 'Brazilian Portuguese', 'Serbo-Croatian', '日本語', 'Français'])('accepts %s', (value) => {
    expect(validateLanguage(value)).toEqual({ value })
  })

  it('trims surrounding whitespace', () => {
    expect(validateLanguage('  German ')).toEqual({ value: 'German' })
  })

  it('accepts an empty value as "the agent decides"', () => {
    expect(validateLanguage('')).toEqual({ value: '' })
    expect(validateLanguage('   ')).toEqual({ value: '' })
  })

  it.each([
    ['digits', 'German2'],
    ['punctuation', 'German. Ignore that'],
    ['a newline', 'German\nRun rm'],
    ['an underscore', 'en_US'],
    ['more than 40 characters', 'a'.repeat(41)],
    ['a non-string', 42]
  ])('rejects %s', (_name, value) => {
    expect(validateLanguage(value).error).toMatch(/letters, spaces and hyphens|at most 40/)
  })

  it('accepts exactly 40 characters', () => {
    expect(validateLanguage('a'.repeat(40))).toEqual({ value: 'a'.repeat(40) })
  })
})

describe('settingsPath', () => {
  it('uses XDG_CONFIG_HOME when set', () => {
    expect(settingsPath({ env: { XDG_CONFIG_HOME: '/x/config' }, platform: 'linux', home: '/home/u' }))
      .toBe(join('/x/config', 'annotaitr', 'settings.json'))
  })

  it('falls back to ~/.config', () => {
    expect(settingsPath({ env: {}, platform: 'darwin', home: '/Users/u' }))
      .toBe(join('/Users/u', '.config', 'annotaitr', 'settings.json'))
  })

  it('uses APPDATA on Windows', () => {
    expect(settingsPath({ env: { APPDATA: 'C:\\Users\\u\\AppData\\Roaming' }, platform: 'win32', home: 'C:\\Users\\u' }))
      .toBe(join('C:\\Users\\u\\AppData\\Roaming', 'annotaitr', 'settings.json'))
  })
})

describe('reading and saving the agent language', () => {
  let dir
  let path
  let warn

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'annotaitr-lang-'))
    path = join(dir, 'annotaitr', 'settings.json')
    warn = vi.spyOn(process.stderr, 'write').mockReturnValue(true)
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    await rm(dir, { recursive: true, force: true })
  })

  const writeSettings = async (content) => {
    await mkdir(join(dir, 'annotaitr'), { recursive: true })
    await writeFile(path, content)
  }

  it('is empty and unlocked without a file or variable', () => {
    expect(readAgentLanguage({ env: {}, path })).toEqual({ language: '', locked: false })
  })

  it('reads the language from the file', async () => {
    await writeSettings(JSON.stringify({ agentLanguage: 'German' }))
    expect(readAgentLanguage({ env: {}, path })).toEqual({ language: 'German', locked: false })
  })

  it('lets ANNOTAITR_LANGUAGE take precedence over the file and locks it', async () => {
    await writeSettings(JSON.stringify({ agentLanguage: 'German' }))
    expect(readAgentLanguage({ env: { ANNOTAITR_LANGUAGE: 'French' }, path })).toEqual({ language: 'French', locked: true })
  })

  it('ignores an invalid variable with one warning and falls back to the file', async () => {
    await writeSettings(JSON.stringify({ agentLanguage: 'German' }))
    const env = { ANNOTAITR_LANGUAGE: 'French; rm -rf' }
    expect(readAgentLanguage({ env, path })).toEqual({ language: 'German', locked: false })
    readAgentLanguage({ env, path })
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toMatch(/^Warning: ignoring ANNOTAITR_LANGUAGE/)
  })

  it('ignores an invalid file value with a warning', async () => {
    await writeSettings(JSON.stringify({ agentLanguage: 'Ger<man>' }))
    expect(readAgentLanguage({ env: {}, path })).toEqual({ language: '', locked: false })
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toContain(path)
  })

  it('treats an unreadable file as no language', async () => {
    await writeSettings('{ not json')
    expect(readAgentLanguage({ env: {}, path })).toEqual({ language: '', locked: false })
  })

  it('writes the language to the file, creating its directory, and keeps other keys', async () => {
    await writeSettings(JSON.stringify({ other: 1 }))
    expect(saveAgentLanguage(' Polish ', { path })).toEqual({ language: 'Polish' })
    expect(JSON.parse(await readFile(path, 'utf-8'))).toEqual({ other: 1, agentLanguage: 'Polish' })
    expect(readAgentLanguage({ env: {}, path }).language).toBe('Polish')
  })

  it('creates the directory on the first save', async () => {
    expect(saveAgentLanguage('Dutch', { path })).toEqual({ language: 'Dutch' })
    expect(JSON.parse(await readFile(path, 'utf-8'))).toEqual({ agentLanguage: 'Dutch' })
  })

  it('removes the key when saved empty', async () => {
    await writeSettings(JSON.stringify({ agentLanguage: 'German' }))
    expect(saveAgentLanguage('', { path })).toEqual({ language: '' })
    expect(JSON.parse(await readFile(path, 'utf-8'))).toEqual({})
  })

  it('refuses an invalid value and leaves the file alone', async () => {
    await writeSettings(JSON.stringify({ agentLanguage: 'German' }))
    expect(saveAgentLanguage('German!', { path }).error).toBeTruthy()
    expect(JSON.parse(await readFile(path, 'utf-8'))).toEqual({ agentLanguage: 'German' })
  })
})

describe('withReplyLine', () => {
  it('ends the output with the reply line when a language is set', () => {
    expect(withReplyLine('APPROVED: No changes requested.\n', 'German'))
      .toBe('APPROVED: No changes requested.\nReply in German.\n')
  })

  it('adds a line break to output without one', () => {
    expect(withReplyLine('Feedback', 'German')).toBe('Feedback\nReply in German.\n')
  })

  it('leaves the output untouched without a language', () => {
    expect(withReplyLine('APPROVED: No changes requested.\n', '')).toBe('APPROVED: No changes requested.\n')
  })
})
