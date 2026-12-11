import { useEffect, useRef, useState } from 'react'
import { SettingRow } from './SettingsControls.jsx'
import { LANGUAGE_SUGGESTIONS, MAX_LENGTH, loadAgentLanguage, saveAgentLanguage, validateLanguage } from '../utils/agentLanguage.js'

const ID = 'setting-agent-language'
const DESCRIPTION = 'The agent writes its explanation and replies in it. Commit messages and this interface stay as they are. Empty lets the agent decide.'
const LOCKED_HINT = 'Set by ANNOTAITR_LANGUAGE. Unset the variable to change it here.'

/**
 * The language the agent writes in. Unlike the other settings it lives on the
 * server, in the user config file, so the CLI can pass it on before a browser opens.
 */
export function AgentLanguageSetting({ error: handedIn = null }) {
  const [value, setValue] = useState('')
  const [locked, setLocked] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(handedIn)
  const saved = useRef('')
  const sending = useRef(null)
  const latest = useRef('')
  latest.current = value

  // Until the stored language is known the field stays read-only, so an empty field never stands in for it.
  useEffect(() => {
    let active = true
    loadAgentLanguage().then((result) => {
      if (!active) { return }
      if (result.error) {
        setError(result.error)
        return
      }
      saved.current = result.language
      setValue(result.language)
      setLocked(result.locked)
      setLoaded(true)
    })
    return () => { active = false }
  }, [])

  const isEditable = loaded && !locked
  const editable = useRef(isEditable)
  editable.current = isEditable
  const needsSave = (trimmed) => editable.current && !validateLanguage(trimmed) && trimmed !== saved.current && trimmed !== sending.current

  const commit = async (next) => {
    const trimmed = next.trim()
    if (!needsSave(trimmed)) { return }
    sending.current = trimmed
    const result = await saveAgentLanguage(trimmed)
    sending.current = null
    if (result.error) {
      setError(result.error)
    } else {
      saved.current = trimmed
      setError(null)
    }
  }

  // Closing the dialog with Esc unmounts the input without a blur, so a pending edit is saved here.
  useEffect(() => () => {
    const pending = latest.current.trim()
    if (needsSave(pending)) { saveAgentLanguage(pending) }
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
          maxLength={MAX_LENGTH}
          placeholder="Agent decides"
          value={value}
          readOnly={!isEditable}
          aria-invalid={error && !locked ? 'true' : undefined}
          aria-describedby={note ? `${ID}-desc ${noteId}` : `${ID}-desc`}
          onChange={handleChange}
          onBlur={() => commit(value)}
          onKeyDown={(event) => { if (event.key === 'Enter') { commit(value) } }}
        />
        <datalist id={`${ID}-suggestions`}>
          {LANGUAGE_SUGGESTIONS.map((language) => <option key={language} value={language} />)}
        </datalist>
        {note && <span id={noteId} className={locked ? 'settings-row-desc' : 'settings-input-error'} role={locked ? undefined : 'alert'}>{note}</span>}
      </div>
    </SettingRow>
  )
}
