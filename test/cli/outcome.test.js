import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { composeOutput, describeDomElement, handleOutcome } from '../../cli/outcome.js'
import { exportFeedback } from '../../server/image/common/feedback.js'

const carried = [{
  handle: 'b7210e44', number: null, origin: { round: 1, number: 2 }, element: null,
  annotation: { type: 'pin', geometry: { x: 50, y: 80 }, text: 'Button colour' },
  replies: [{ author: 'agent', status: 'question', text: 'Green or blue?' }, { author: 'human', text: 'Green' }]
}]
const opened = { previous: { round: 1 }, target: { kind: 'file' }, imageSize: { width: 100, height: 100 } }
const line = 'Session: 2f8c1a9e04b7 (round 2)\n'
const repliesIndex = (text) => text.indexOf('## Replies to round 1')

describe('describeDomElement', () => {
  it('names the element of the captured page a mark points at', () => {
    const domMap = [{ tag: 'button', name: 'Buy', selector: '#buy', box: { x: 0, y: 0, width: 20, height: 20 } }]
    const pin = { id: 'a3f19c2e-1b4d-4f7a-9c3e-2d5f8a1b6c4d', type: 'pin', geometry: { x: 5, y: 5 }, text: 'Fix' }
    expect(describeDomElement(domMap)(pin)).toBe('button "Buy" · #buy')
  })
})

describe('composeOutput with a mode formatter', () => {
  it('prints the replies section the mode builds from the carried threads and the round', () => {
    const decision = { approved: false, output: 'Feedback\n', carried, replyCount: 1 }
    const text = composeOutput(decision, opened, line, (threads, round) => `[${threads.length} of round ${round}]`)
    expect(text).toBe(`Feedback\n[1 of round 1]${line}`)
  })
})

describe('composeOutput with a noun', () => {
  it('says notes in the replies-only header of a mode that has notes', () => {
    const decision = { approved: false, repliesOnly: true, output: '', carried, replyCount: 1 }
    expect(composeOutput(decision, opened, line, () => '', 'note')).toBe(`Feedback: 1 reply to round 1, no new notes.\n${line}`)
  })
})

describe('composeOutput', () => {
  it('prints the verdict untouched when nothing was carried', () => {
    const decision = { approved: true, output: 'APPROVED: No changes requested.\n', carried: [], replyCount: 0 }
    expect(composeOutput(decision, opened, line)).toBe(`APPROVED: No changes requested.\n${line}`)
  })

  it('builds the replies-only header from the counts frozen at the decision, not from the live store', () => {
    const decision = { approved: true, output: '', repliesOnly: true, carried, replyCount: 1 }
    const live = { ...opened, replies: { count: () => 0, carried: () => [] } }
    const text = composeOutput(decision, live, line)
    expect(text).toMatch(/^APPROVED WITH NOTES: 1 reply to round 1\. The target is approved as-is\./)
    expect(text).toContain('Reviewer: Green')
  })

  it('does not let a late reply change an approval without replies', () => {
    const decision = { approved: true, output: 'APPROVED: No changes requested.\n', carried: [], replyCount: 0 }
    const live = { ...opened, replies: { count: () => 1, carried: () => carried } }
    expect(composeOutput(decision, live, line)).toBe(`APPROVED: No changes requested.\n${line}`)
  })

  it('puts the replies after the new marks of a feedback and the session line last', () => {
    const decision = { approved: false, output: 'Feedback: 1 annotation\n\n[1] Pin: fix the spacing\n', carried, replyCount: 1 }
    const text = composeOutput(decision, opened, line)
    expect(text.startsWith('Feedback: 1 annotation\n')).toBe(true)
    expect(text.indexOf('[1] Pin: fix the spacing')).toBeLessThan(repliesIndex(text))
    expect(repliesIndex(text)).toBeGreaterThan(-1)
    expect(text.endsWith(line)).toBe(true)
  })

  it('keeps the approve-with-notes verdict first, then the marks, then the replies, then the session line', () => {
    const decision = { approved: true, output: 'APPROVED WITH NOTES: 1 note\n\n[1] Pin: tighten\n', carried, replyCount: 1 }
    const text = composeOutput(decision, opened, line)
    expect(text.startsWith('APPROVED WITH NOTES: 1 note\n')).toBe(true)
    expect(text.indexOf('[1] Pin: tighten')).toBeLessThan(repliesIndex(text))
    expect(text.endsWith(line)).toBe(true)
    expect(text.indexOf(line)).toBeGreaterThan(repliesIndex(text))
  })

  it('prints round 2 with stable numbers and intents, and the round 1 thread from a session saved before intents', () => {
    const box = { id: 'a3f19c2e-1b4d-4f7a-9c3e-2d5f8a1b6c4d', type: 'box', number: 1, intent: 'change', text: 'Wider', geometry: { x: 0, y: 0, width: 20, height: 20 } }
    const decision = { approved: false, output: exportFeedback([box], 100, 100, '/tmp/a.png'), carried, replyCount: 1 }
    const text = composeOutput(decision, opened, line)
    expect(text).toMatch(/^1 annotation \(1 Comment\) on the screenshot\./)
    expect(text).toContain('### 1. [#a3f19c2e] Boxed area: top left')
    expect(text).toContain('### [#b7210e44] Comment pin: bottom')
    expect(text).toContain('> Round 1, mark 2: Button colour')
    expect(text.indexOf('### 1. [#a3f19c2e]')).toBeLessThan(repliesIndex(text))
  })
})

describe('handleOutcome without a decision', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it.each([
    ['a closed tab', { disconnected: true }, 'Browser tab closed. No decision made.\n'],
    ['an interrupt', { aborted: true }, 'Interrupted. No decision made.\n']
  ])('prints nothing on stdout and exits 1 for %s', async (_name, decision, message) => {
    const out = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
    const err = vi.spyOn(process.stderr, 'write').mockReturnValue(true)
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined)
    const server = { shutdown: vi.fn() }
    await handleOutcome(server, decision, () => 'APPROVED: No changes requested.\n')
    expect(out).not.toHaveBeenCalled()
    expect(err).toHaveBeenCalledWith(message)
    expect(exit).toHaveBeenCalledWith(1)
    expect(server.shutdown).toHaveBeenCalled()
  })
})

describe('handleOutcome with an agent language', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubEnv('XDG_CONFIG_HOME', join(tmpdir(), 'annotaitr-no-config'))
    vi.stubEnv('APPDATA', join(tmpdir(), 'annotaitr-no-config'))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  async function printed(decision, output) {
    const out = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
    vi.spyOn(process.stderr, 'write').mockReturnValue(true)
    const pending = handleOutcome({ shutdown: vi.fn() }, decision, () => output)
    await vi.advanceTimersByTimeAsync(500)
    await pending
    return out.mock.calls[0][0]
  }

  it.each([
    ['an approval', { approved: true }, 'APPROVED: No changes requested.\n'],
    ['an approval with notes', { approved: true, annotationCount: 1 }, 'APPROVED WITH NOTES: 1 note\n\n[1] tighten\n'],
    ['feedback', { approved: false, annotationCount: 1 }, '1 annotation on the screenshot.\n\nSession: 2f8c1a9e04b7 (round 1)\n']
  ])('ends %s with the reply line', async (_name, decision, output) => {
    vi.stubEnv('ANNOTAITR_LANGUAGE', 'German')
    expect(await printed(decision, output)).toBe(`${output}Reply in German.\n`)
  })

  it('prints no reply line without a language', async () => {
    vi.stubEnv('ANNOTAITR_LANGUAGE', '')
    expect(await printed({ approved: true }, 'APPROVED: No changes requested.\n')).toBe('APPROVED: No changes requested.\n')
  })
})
