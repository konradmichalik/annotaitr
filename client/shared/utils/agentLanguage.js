import { readError } from './readError.js'

export const MAX_LENGTH = 40
// Same rule as server/core/agentLanguage.js, which checks again before it saves.
const LANGUAGE_PATTERN = /^[\p{L}\p{M}]+(?:[ -][\p{L}\p{M}]+)*$/u
const PATH = '/api/settings/agent-language'
const UNREACHABLE = 'Could not reach the annotator server'

export const LANGUAGE_SUGGESTIONS = ['English', 'German', 'French', 'Spanish', 'Italian', 'Dutch', 'Polish']

/** The message for an invalid language, or null; empty is valid and lets the agent decide. */
export function validateLanguage(raw) {
  const value = raw.trim()
  if (value === '') { return null }
  if (value.length > MAX_LENGTH) { return `Use at most ${MAX_LENGTH} characters` }
  return LANGUAGE_PATTERN.test(value) ? null : 'Use letters, spaces and hyphens only'
}

async function send(init) {
  try {
    const res = await fetch(PATH, { cache: 'no-store', ...init })
    if (!res.ok) { return { error: await readError(res) } }
    return (await res.json()).data
  } catch {
    return { error: UNREACHABLE }
  }
}

/** `{ language, locked }`, or `{ error }`. */
export function loadAgentLanguage() {
  return send()
}

export function saveAgentLanguage(language) {
  return send({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ language }) })
}
