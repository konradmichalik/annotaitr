import { useEffect, useRef, useState } from 'react'
import { SettingRow } from './SettingsControls.jsx'
import { LANGUAGE_SUGGESTIONS, loadAgentLanguage, saveAgentLanguage, validateLanguage } from '../utils/agentLanguage.js'

const ID = 'setting-agent-language'
const DESCRIPTION = 'The agent writes its explanation and replies in it. Commit messages and this interface stay as they are. Empty lets the agent decide.'
const LOCKED_HINT = 'Set by ANNOTAITR_LANGUAGE. Unset the variable to change it here.'

/**
 * The language the agent writes in. Unlike the other settings it lives on the
 * server, in the user config file, so the CLI can pass it on before a browser opens.
 */
export function AgentLanguageSetting() {
  const [value, setValue] = useState('')
  const [locked, setLocked] = useState(false)
  const [error, setError] = useState(null)
  const saved = useRef('')
  const latest = useRef('')
  latest.current = value

  useEffect(() => {
    let active = true
    loadAgentLanguage().then((result) => {
      if (!active || result.error) { return }
      saved.current = result.language
      setValue(result.language)
      setLocked(result.locked)
    })
    return () => { active = false }
  }, [])

  const commit = async (next) => {
    const trimmed = next.trim()
    if (locked || validateLanguage(trimmed) || trimmed === saved.current) { return }
    saved.current = trimmed
    const result = await saveAgentLanguage(trimmed)
    if (result.error) { setError(result.error) }
  }

  // Closing the dialog with Esc unmounts the input without a blur, so a pending edit is saved here.
  const lockedRef = useRef(locked)
  lockedRef.current = locked
  useEffect(() => () => {
    const pending = latest.current.trim()
    if (!lockedRef.current && !validateLanguage(pending) && pending !== saved.current) { saveAgentLanguage(pending) }
  }, [])

  const handleChange = (event) => {
    const next = event.target.value
    setValue(next)
    setError(validateLanguage(next))
    if (LANGUAGE_SUGGESTIONS.includes(next)) { commit(next) }
  }

  const noteId = `${ID}-note`
  const note = locked ? LOCKED_HINT : error
  return (
    <SettingRow id={ID} label="Agent language" description={DESCRIPTION} labelFor={ID}>
      <div className="settings-language">
        <input
          id={ID}
          type="text"
          className="settings-input"
          list={`${ID}-suggestions`}
          autoComplete="off"
          spellCheck={false}
          maxLength={60}
          placeholder="Agent decides"
          value={value}
          readOnly={locked}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={note ? `${ID}-desc ${noteId}` : `${ID}-desc`}
          onChange={handleChange}
          onBlur={() => commit(value)}
          onKeyDown={(event) => { if (event.key === 'Enter') { commit(value) } }}
        />
        <datalist id={`${ID}-suggestions`}>
          {LANGUAGE_SUGGESTIONS.map((language) => <option key={language} value={language} />)}
        </datalist>
        {note && <span id={noteId} className={locked ? 'settings-row-desc' : 'settings-input-error'}>{note}</span>}
      </div>
    </SettingRow>
  )
}
