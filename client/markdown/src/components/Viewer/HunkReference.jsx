import { plural } from '../../../../shared/utils/decision.js'

function ArrowUpIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 5l0 14" />
      <path d="M18 11l-6 -6" />
      <path d="M6 11l6 -6" />
    </svg>
  )
}

function DotsIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12l.01 0" />
      <path d="M12 12l.01 0" />
      <path d="M19 12l.01 0" />
    </svg>
  )
}

function gapLabel({ hunks, steps }) {
  return `${plural(hunks, 'hunk')} in ${steps.length === 1 ? 'step' : 'steps'} ${steps.map((s) => s + 1).join(', ')}`
}

/**
 * The walkthrough's reference above a later run of a group's hunks. In the document it
 * points back to the group's note; in focus mode, where the step shows that note, it
 * stands in for the hunks of other steps between the runs. `children` is the block
 * itself, kept at the same place in both forms so React never remounts it: its
 * highlights live in its DOM, and the step's style rule needs it.
 */
export function HunkReference({ gap, onGo, children }) {
  return (
    <div className={gap ? 'change-part-of is-gap' : 'change-part-of'}>
      {gap ? null : <ArrowUpIcon />}
      <div className="change-part-of-text">{children}</div>
      {gap && (
        <button type="button" className="focus-gap-btn" onClick={() => onGo(gap.steps[0])}>
          <DotsIcon />{gapLabel(gap)}
        </button>
      )}
    </div>
  )
}
