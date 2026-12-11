import { Dock, DockButton, DockSeparator } from '../../../shared/components/Dock.jsx'
import { DecisionButton } from '../../../shared/components/DecisionButton.jsx'
import { KeyCap } from '../../../shared/components/KeyCap.jsx'
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, FocusCenteredIcon, LayoutListIcon } from './FocusIcons.jsx'

const stepTitle = (step, i) => `Step ${i + 1}: ${step.kind === 'overview' ? 'Overview' : step.kind === 'closing' ? 'End of the walkthrough' : step.path}`

/**
 * Above the walkthrough: the Default and Focus switch (`F`), and in focus mode
 * the step count and one segment per step. The segments are a pointer
 * shortcut only; Previous, Next and the file tree reach every step with full-size targets.
 */
export function FocusBar({ focus }) {
  const { active, available, toggle, steps, index, go, announcement } = focus
  return (
    <div className="focus-bar">
      <div className="focus-switch" role="group" aria-label="Walkthrough view">
        <button type="button" aria-pressed={!active} disabled={!available} aria-keyshortcuts="f" onClick={() => active && toggle()}>
          <LayoutListIcon />Default
        </button>
        <button type="button" aria-pressed={active} disabled={!available} aria-keyshortcuts="f" onClick={() => !active && toggle()}>
          <FocusCenteredIcon />Focus
        </button>
      </div>
      <KeyCap>F</KeyCap>
      {active && (
        <>
          <span className="focus-count">Step {index + 1} of {steps.length}</span>
          <div className="focus-segments">
            {steps.map((step, i) => (
              <button
                key={step.key}
                type="button"
                tabIndex={-1}
                className={i < index ? 'is-seen' : undefined}
                aria-current={i === index ? 'step' : undefined}
                aria-label={stepTitle(step, i)}
                title={stepTitle(step, i)}
                onClick={() => go(i)}
              />
            ))}
          </div>
        </>
      )}
      <span className="visually-hidden" role="status" aria-live="polite">{active ? announcement : ''}</span>
    </div>
  )
}

/** Previous, Mark reviewed and next (on the steps of a file) and Next, floating above the dock. */
export function FocusStepNav({ focus }) {
  const { steps, index, step, go, markAndNext } = focus
  const onHunk = Boolean(step?.path)
  return (
    <div className="floating floating--bottom floating--steps">
      <Dock label="Steps">
        <DockButton text label="Previous" icon={<ArrowLeftIcon />} disabled={index === 0} onClick={() => go(index - 1)} />
        {onHunk && (
          <>
            <DockSeparator />
            <DockButton text label="Mark reviewed and next" keyCap="R" icon={<CheckIcon />} onClick={markAndNext} />
          </>
        )}
        <DockSeparator />
        <DockButton text label="Next" icon={<ArrowRightIcon />} disabled={index === steps.length - 1} onClick={() => go(index + 1)} className="focus-next" />
      </Dock>
    </div>
  )
}

/** The closing step: how far the review got, the files still open, and the decision. */
export function FocusClosing({ files, reviewed, noteCount, onJump, decision }) {
  const open = files.filter((f) => !reviewed.has(f.path))
  return (
    <section className="change-overview focus-closing" aria-labelledby="focus-closing-title">
      <h2 id="focus-closing-title">End of the walkthrough</h2>
      <dl className="focus-closing-facts">
        <dt>Files reviewed</dt>
        <dd>{files.length - open.length} of {files.length}</dd>
        <dt>Notes</dt>
        <dd>{noteCount}</dd>
      </dl>
      {open.length > 0 ? (
        <>
          <p>Not reviewed yet:</p>
          <ul className="focus-closing-open">
            {open.map((f) => (
              <li key={f.path}><button type="button" onClick={() => onJump(f.path)}>{f.path}</button></li>
            ))}
          </ul>
        </>
      ) : <p>Every file is reviewed.</p>}
      <DecisionButton {...decision} />
    </section>
  )
}
