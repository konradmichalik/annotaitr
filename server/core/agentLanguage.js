/**
 * The language the calling agent writes its explanation and replies in. It is
 * a user setting kept in a config file rather than the browser cookie, so the
 * CLI can read it before any browser is open. ANNOTAITR_LANGUAGE overrides it.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

const MAX_LENGTH = 40
// The value is printed into the agent's instructions, so it may hold nothing that reads as a sentence or a command.
const LANGUAGE_PATTERN = /^[\p{L}\p{M}]+(?:[ -][\p{L}\p{M}]+)*$/u
const KEY = 'agentLanguage'
const ENV_NAME = 'ANNOTAITR_LANGUAGE'

const warned = new Set()

function warnOnce(key, message) {
  if (warned.has(key)) { return }
  warned.add(key)
  process.stderr.write(`Warning: ${message}\n`)
}

/** `{ value }` with the trimmed language, empty meaning "the agent decides", or `{ error }`. */
export function validateLanguage(raw) {
  if (typeof raw !== 'string') { return { error: 'Use letters, spaces and hyphens only' } }
  const value = raw.trim()
  if (value === '') { return { value } }
  if (value.length > MAX_LENGTH) { return { error: `Use at most ${MAX_LENGTH} characters` } }
  if (!LANGUAGE_PATTERN.test(value)) { return { error: 'Use letters, spaces and hyphens only' } }
  return { value }
}

/** `settings.json` in the user's config directory: XDG on Linux and macOS, APPDATA on Windows. */
export function settingsPath({ env = process.env, platform = process.platform, home = homedir() } = {}) {
  const base = platform === 'win32'
    ? env.APPDATA || join(home, 'AppData', 'Roaming')
    : env.XDG_CONFIG_HOME || join(home, '.config')
  return join(base, 'annotaitr', 'settings.json')
}

function readSettingsFile(path) {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf-8'))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function languageFromFile(path) {
  const stored = readSettingsFile(path)[KEY]
  if (stored === undefined) { return '' }
  const { value, error } = validateLanguage(stored)
  if (error) {
    warnOnce(`file:${path}:${stored}`, `ignoring the agent language in ${path}: ${error.toLowerCase()}.`)
    return ''
  }
  return value
}

/** The effective language and whether ANNOTAITR_LANGUAGE sets it, which locks the dialog. */
export function readAgentLanguage({ env = process.env, path = settingsPath({ env }) } = {}) {
  const fromEnv = env[ENV_NAME]
  if (fromEnv !== undefined && fromEnv.trim() !== '') {
    const { value, error } = validateLanguage(fromEnv)
    if (!error) { return { language: value, locked: true } }
    warnOnce(`env:${fromEnv}`, `ignoring ${ENV_NAME}: ${error.toLowerCase()}.`)
  }
  return { language: languageFromFile(path), locked: false }
}

/** Writes the language to the settings file, keeping its other keys; empty removes it. */
export function saveAgentLanguage(raw, { path = settingsPath() } = {}) {
  const { value, error } = validateLanguage(raw)
  if (error) { return { error } }
  const { [KEY]: _previous, ...rest } = readSettingsFile(path)
  const next = value ? { ...rest, [KEY]: value } : rest
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`)
  return { language: value }
}

/** The agent's output with the reply line last when a language is set. */
export function withReplyLine(output, language) {
  if (!language) { return output }
  const separator = output.endsWith('\n') || output === '' ? '' : '\n'
  return `${output}${separator}Reply in ${language}.\n`
}

/** The reply line for the language the user set, read now. */
export function withCurrentReplyLine(output) {
  return withReplyLine(output, readAgentLanguage().language)
}
