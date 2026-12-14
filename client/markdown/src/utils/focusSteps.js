import { isDiffBlock } from './changeSections.js'
import { parseDiffLines } from './diffLines.js'

/**
 * The steps of focus mode over a changes walkthrough: the overview, one step
 * per group of hunks with the agent's note on it (the file line on a file's first step and when the group has none),
 * one step for a file without hunks, then the closing step. `blockIds` are the
 * blocks a step shows; everything else of the walkthrough stays mounted but hidden.
 * The walkthrough decides the groups (server/changes/walkthrough.js): a diff block
 * holds a run of hunks that belong together, and a reference paragraph above a
 * later run ties it to the group of an earlier one.
 */

const REFERENCE = /^\*\*Part of the notes? at ((?:old )?line \d+)\*\*$/
const FIRST_HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/

/** Where a reference names a group: the first new line of its first hunk, the old one for a hunk that only removes lines. */
function anchorOf(diff) {
  const m = FIRST_HUNK.exec(diff.content)
  if (!m) { return null }
  return m[4] === '0' ? `old line ${m[1]}` : `line ${m[3]}`
}

const referenceOf = (block) => (block?.type === 'paragraph' ? block.content.trim().match(REFERENCE)?.[1] ?? null : null)

/** Whether a block is the walkthrough's reference to the note of an earlier run of hunks. */
export const isHunkReference = (block) => referenceOf(block) !== null

const OVERVIEW = { kind: 'overview', key: 'overview' }
const CLOSING = { kind: 'closing', key: 'closing' }

/** A block and every block nested in it, such as the lines of a quote. */
function withDescendants(ids, blocks) {
  const all = new Set(ids)
  for (const block of blocks) {
    if (block.parentId && all.has(block.parentId)) { all.add(block.id) }
  }
  return all
}

/**
 * The file's top-level blocks cut into hunk parts: the texts above each diff and the diff,
 * plus every later diff a reference ties to the part, with the reference.
 * The file line opens the first part and stands in for a missing hunk note; `anchor` is
 * the part's first block of its own, where the document scrolls to for this step.
 * `gaps` are the references, each with the diffs of other parts it stands in for.
 */
function hunkParts(file) {
  const top = file.blocks.filter((b) => !b.parentId)
  const [fileLine, ...rest] = top
  const parts = []
  const diffs = []
  let pending = []
  for (const block of rest) {
    if (!isDiffBlock(block)) {
      pending.push(block)
      continue
    }
    const reference = pending.length === 1 ? referenceOf(pending[0]) : null
    const target = reference === null ? undefined : parts.find((p) => p.anchorAt === reference)
    if (target) {
      const since = diffs.lastIndexOf(target.blocks.findLast(isDiffBlock))
      const hidden = diffs.slice(since + 1)
      target.gaps.push({ blockId: pending[0].id, hunks: hidden.reduce((n, d) => n + (d.content.match(/^@@ /gm)?.length ?? 0), 0), hidden: hidden.map((d) => d.id) })
      target.blocks.push(pending[0], block)
    } else {
      const above = parts.length === 0 || pending.length === 0 ? [fileLine, ...pending] : pending
      parts.push({ blocks: [...above, block], anchor: parts.length === 0 ? fileLine : (pending[0] ?? block), anchorAt: anchorOf(block), gaps: [] })
    }
    diffs.push(block)
    pending = []
  }
  if (parts.length === 0) { return [{ blocks: top, anchor: fileLine, gaps: [] }] }
  // Text after the last hunk is not written by the walkthrough; it stays with the last hunk rather than vanish.
  if (pending.length > 0) { parts[parts.length - 1].blocks.push(...pending) }
  return parts
}

/** The old and new line numbers the diffs of a part show, to tell which changed symbols it touches. */
function shownLines(blocks) {
  const lines = blocks.filter(isDiffBlock).flatMap((b) => parseDiffLines(b.content))
  return {
    old: new Set(lines.map((l) => l.oldNo).filter((n) => n !== null)),
    new: new Set(lines.map((l) => l.newNo).filter((n) => n !== null))
  }
}

function fileSteps(file, chapter) {
  const parts = hunkParts(file)
  const kind = file.hasDiff ? 'hunk' : 'file'
  return parts.map((part, i) => ({
    kind,
    key: `${file.path}#${i}`,
    path: file.path,
    chapter,
    fileFirst: i === 0,
    fileLast: i === parts.length - 1,
    anchor: part.anchor?.id ?? null,
    blockIds: withDescendants(part.blocks.map((b) => b.id), file.blocks),
    lines: shownLines(part.blocks),
    gaps: part.gaps
  }))
}

/** Whether a changed symbol has a line among the lines a step shows, on its side of the diff. */
export function touchesStep(step, item) {
  const shown = step.lines?.[item.side === 'old' ? 'old' : 'new']
  if (!shown) { return false }
  for (let line = item.line; line <= item.end; line += 1) {
    if (shown.has(line)) { return true }
  }
  return false
}

/** A gap's hidden diffs as the numbers of the steps that show them, once the sequence is known. */
function withGapSteps(steps) {
  const stepOf = new Map(steps.flatMap((s, i) => [...(s.blockIds ?? [])].map((id) => [id, i])).toReversed())
  return steps.map((step) => (step.gaps
    ? { ...step, gaps: step.gaps.map(({ blockId, hunks, hidden }) => ({ blockId, hunks, steps: [...new Set(hidden.map((id) => stepOf.get(id) ?? -1))].toSorted((a, b) => a - b) })) }
    : step))
}

/** The files in the order the walkthrough shows them, each with the id of its chapter heading. */
function filesInOrder(sections) {
  if (sections.groups.length === 0) { return sections.files.map((file) => ({ file, chapter: null })) }
  return [
    ...sections.ungrouped.map((file) => ({ file, chapter: null })),
    ...sections.groups.flatMap((g) => g.files.map((file) => ({ file, chapter: g.heading.id })))
  ]
}

export function buildFocusSteps(sections, isShown = () => true) {
  const middle = filesInOrder(sections)
    .filter(({ file }) => isShown(file))
    .flatMap(({ file, chapter }) => fileSteps(file, chapter))
  // A chapter's title and reason sit above its first step that survives the filter.
  const steps = middle.map((step, i) => ({ ...step, chapterStart: step.chapter !== null && step.chapter !== middle[i - 1]?.chapter }))
  return withGapSteps([OVERVIEW, ...steps, CLOSING])
}

/**
 * Where focus mode stands after the filter changed: on the step with `key` if
 * it is still shown, else on the next one in `allSteps` that is, else on the closing step.
 */
export function resolveStep(steps, allSteps, key) {
  if (key === null) { return 0 }
  const kept = steps.findIndex((s) => s.key === key)
  if (kept !== -1) { return kept }
  const position = new Map(allSteps.map((s, i) => [s.key, i]))
  const from = position.get(key) ?? 0
  const next = steps.findIndex((s) => (position.get(s.key) ?? 0) > from)
  return next === -1 ? steps.length - 1 : next
}

/** The index of the step that shows a block: a chapter's text and a file's check closely reason belong to their first step, -1 when no step shows it. */
export function stepOfBlock(steps, sections, blockId) {
  const found = steps.findIndex((s) => s.blockIds?.has(blockId))
  if (found !== -1) { return found }
  if (sections.overview.some((b) => b.id === blockId)) { return 0 }
  const flagged = sections.files.find((f) => f.focusBlock?.id === blockId)
  if (flagged) { return steps.findIndex((s) => s.path === flagged.path) }
  const group = sections.groups.find((g) => g.heading.id === blockId || g.blocks.some((b) => b.id === blockId))
  return group ? steps.findIndex((s) => s.chapter === group.heading.id) : -1
}
