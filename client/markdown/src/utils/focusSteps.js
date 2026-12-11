import { isDiffBlock } from './changeSections.js'

/**
 * The steps of focus mode over a changes walkthrough: the overview, one step
 * per hunk with the agent's note on it (the file line on a file's first hunk and when the hunk has none),
 * one step for a file without hunks, then the closing step. `blockIds` are the
 * blocks a step shows; everything else of the walkthrough stays mounted but hidden.
 */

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
 * The file's top-level blocks cut into hunk parts: the texts above each diff and the diff.
 * The file line opens the first part and stands in for a missing hunk note; `anchor` is
 * the part's first block of its own, where the document scrolls to for this step.
 */
function hunkParts(file) {
  const top = file.blocks.filter((b) => !b.parentId)
  const [fileLine, ...rest] = top
  const parts = []
  let pending = []
  for (const block of rest) {
    if (isDiffBlock(block)) {
      const above = parts.length === 0 || pending.length === 0 ? [fileLine, ...pending] : pending
      parts.push({ blocks: [...above, block], anchor: parts.length === 0 ? fileLine : (pending[0] ?? block) })
      pending = []
    } else {
      pending.push(block)
    }
  }
  if (parts.length === 0) { return [{ blocks: top, anchor: fileLine }] }
  // Text after the last hunk is not written by the walkthrough; it stays with the last hunk rather than vanish.
  if (pending.length > 0) { parts[parts.length - 1].blocks.push(...pending) }
  return parts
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
    blockIds: withDescendants(part.blocks.map((b) => b.id), file.blocks)
  }))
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
  return [OVERVIEW, ...steps, CLOSING]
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
