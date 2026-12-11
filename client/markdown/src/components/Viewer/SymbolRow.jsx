import { useId } from 'react'
import { revealSymbol, symbolLabel } from '../../utils/symbols.js'

/**
 * The symbols that changed in a file, found by parsing it, each a button that goes to its lines in the diff.
 * `onReveal` lets focus mode open the step that holds the lines first.
 */
export function SymbolRow({ entry, onReveal = revealSymbol }) {
  const labelId = useId()
  return (
    <div className="change-symbols">
      <span className="change-symbols-label" id={labelId}>Changed symbols</span>
      <ul className="change-symbols-list" role="list" aria-labelledby={labelId}>
        {entry.items.map((item, i) => {
          const { sign, text, label } = symbolLabel(item)
          return (
            <li key={i}>
              <button
                type="button"
                className="change-symbol"
                aria-label={label}
                onClick={(event) => onReveal(event.currentTarget.closest('.change-file'), item)}
              >
                <span className="change-symbol-sign" aria-hidden="true">{sign}</span>
                {text}
              </button>
            </li>
          )
        })}
      </ul>
      {entry.more > 0 && <span className="change-symbols-more">and {entry.more} more</span>}
    </div>
  )
}
