const where = (parent) => (parent ? ` in ${parent}` : '')
const place = (parent) => parent ?? 'top level'

/**
 * How a changed symbol reads: a sign and words, so the kind of change never
 * rests on colour. `text` is for the eye, `label` for a screen reader.
 */
export function symbolLabel(item) {
  const base = `${item.kind} ${item.name}`
  const edited = item.edited ? ', edited' : ''
  const members = item.members ? `, ${item.members} ${item.members === 1 ? 'member' : 'members'}` : ''
  switch (item.change) {
    case 'added': return { sign: '+', text: `${base}${where(item.parent)}${members}`, label: `Added ${base}${where(item.parent)}${members}` }
    case 'removed': return { sign: '−', text: `${base}${where(item.parent)}${members}`, label: `Removed ${base}${where(item.parent)}${members}` }
    case 'modified': {
      const text = `${base}${where(item.parent)}${item.signature ? ', signature' : ''}`
      return { sign: '±', text, label: `Changed ${text}` }
    }
    case 'renamed': {
      const text = `${item.kind} ${item.from.name} renamed to ${item.name}${where(item.parent)}${edited}`
      return { sign: '→', text, label: text }
    }
    case 'moved': {
      const text = `${base} moved from ${place(item.from.parent)} to ${place(item.parent)}${edited}`
      return { sign: '→', text, label: text }
    }
    case 'comments': {
      const text = `${base}${where(item.parent)}, comments only`
      return { sign: '\u2248', text, label: text }
    }
    default: {
      const text = `${base}${where(item.parent)}, formatting only`
      return { sign: '≈', text, label: text }
    }
  }
}

const numberOf = (value) => (value === '' || value === undefined ? null : Number(value))

/**
 * The diff line to show for a symbol inside `card`: its first added or removed
 * line, else any of its lines, on the side the symbol is on (the old file for a
 * removed one). Null when no line of it is part of the diff. Lines `prefer`
 * picks (those of the current focus step) come first.
 */
export function symbolLine(card, item, prefer = null) {
  const attribute = item.side === 'old' ? 'old' : 'new'
  const candidates = [...card.querySelectorAll('.diff-line')].filter((line) => {
    const no = numberOf(line.querySelector('.diff-gutter')?.dataset[attribute])
    return no !== null && no >= item.line && no <= item.end
  })
  const best = (lines) => lines.find((line) => line.classList.contains(item.side === 'old' ? 'diff-del' : 'diff-add')) ?? lines[0] ?? null
  return (prefer && best(candidates.filter(prefer))) ?? best(candidates)
}

/** Scrolls to the symbol's line and focuses it, or to the card when none of its lines is in the diff. */
export function revealSymbol(card, item, prefer = null) {
  const line = symbolLine(card, item, prefer)
  if (!line) {
    card.scrollIntoView?.({ block: 'start' })
    card.focus?.({ preventScroll: true })
    return
  }
  line.setAttribute('tabindex', '-1')
  line.addEventListener('blur', () => line.removeAttribute('tabindex'), { once: true })
  line.scrollIntoView?.({ block: 'center' })
  line.focus({ preventScroll: true })
}
