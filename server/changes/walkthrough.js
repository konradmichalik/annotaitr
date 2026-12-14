/**
 * Builds the walkthrough the reviewer sees: the agent's explanation around the
 * real hunks from git. The agent never supplies diff text, so what is shown is
 * exactly what will be committed, explained or not.
 */

import { groupHunks, hunkRuns } from './hunkGroups.js'

const STATUS_NOTE = { A: ' (new file)', D: ' (deleted)' }

const statusNote = (file) => (file.status === 'R' ? ` (renamed from ${inlineCode(file.from)})` : STATUS_NOTE[file.status] ?? '')

/** A fence longer than any backtick run in the text, so a code fence in a hunk cannot close it. */
export function fenceFor(text) {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((m) => m[0].length))
  return '`'.repeat(Math.max(4, longest + 1))
}

/** The hunks of a file diff, without the `diff --git`, `index`, `---` and `+++` headers. */
export function hunksOnly(diff) {
  const start = diff.indexOf('\n@@')
  const body = diff.startsWith('@@') ? diff : (start === -1 ? '' : diff.slice(start + 1))
  return body.replace(/\n$/, '')
}

const HUNK_RANGE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/

/** The hunks of a file diff, each from its `@@` line to the line before the next one. */
export function splitHunks(body) {
  return body === '' ? [] : body.split(/\n(?=@@ )/)
}

function rangeOf(hunk) {
  const m = HUNK_RANGE.exec(hunk)
  if (!m) { return null }
  const count = (value) => (value === undefined ? 1 : Number(value))
  return { oldStart: Number(m[1]), oldCount: count(m[2]), newStart: Number(m[3]), newCount: count(m[4]) }
}

/**
 * The hunk a line of the new file falls in. A hunk that only removes lines has
 * no new lines, and so has a deleted file: those are found by the old line.
 */
function hunkIndexFor(ranges, line) {
  const byNew = ranges.findIndex((r) => r && r.newCount > 0 && line >= r.newStart && line < r.newStart + r.newCount)
  if (byNew !== -1) { return byNew }
  return ranges.findIndex((r) => r && r.newCount === 0 && line >= r.oldStart && line < r.oldStart + r.oldCount)
}

const linesOf = (note) => [...new Set([...(note.line === undefined ? [] : [note.line]), ...(note.lines ?? [])])]

/**
 * The agent's hunk lines placed in the hunks of the files that show them:
 * `placed` maps a path to its hunks, their ranges and how they group, `strays`
 * names the `path:line` of every line that fell in no hunk, so none is dropped silently.
 */
function placeHunkNotes(files, hunks = {}) {
  const placed = new Map()
  const strays = []
  for (const file of files) {
    const notes = Object.hasOwn(hunks, file.path) ? hunks[file.path] : []
    if (notes.length === 0) { continue }
    const parts = file.omitted ? [] : splitHunks(hunksOnly(file.diff ?? ''))
    const ranges = parts.map(rangeOf)
    const entries = notes.map((note) => {
      const found = linesOf(note).map((line) => ({ line, index: hunkIndexFor(ranges, line) }))
      strays.push(...found.filter((f) => f.index === -1).map((f) => `${file.path}:${f.line}`))
      return { text: note.text, indices: [...new Set(found.filter((f) => f.index !== -1).map((f) => f.index))] }
    }).filter((entry) => entry.indices.length > 0)
    if (entries.length > 0) { placed.set(file.path, { parts, ranges, ...groupHunks(parts.length, entries) }) }
  }
  return { placed, strays }
}

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/

/**
 * Text from git or the agent as one inline code span. The markdown renderer
 * has no escapes, so a backtick becomes the look-alike U+02CB, and a path with
 * a newline or another control character is shown quoted, as JSON.
 */
const quoted = (text) => (CONTROL_CHARS.test(text) ? JSON.stringify(text) : text)

export function inlineCode(text) {
  return `\`${quoted(text).replaceAll('`', '\u02CB')}\``
}

const oneLine = (text) => text.replace(/\s*\n\s*/g, ' ')

// What makes a markdown line a heading, fence, quote, list, table, rule or HTML block.
const BLOCK_START = /^(\s*)([#>|`~*+\-<=_]|\d+[.)])/gm

/**
 * Agent text as plain paragraph text: a zero-width space in front of anything
 * that would start a block, so a `## path` in an explanation cannot pose as a
 * file card and a fence cannot swallow the files after it.
 */
function inert(text) {
  return text.replace(BLOCK_START, '$1\u200B$2')
}

function codeList(paths) {
  return paths.map(inlineCode).join(', ')
}

// Beyond a handful the list buries the overview; the tree marks every one of them anyway.
const MAX_LISTED = 5

function notExplainedLine(paths) {
  return paths.length > MAX_LISTED ? `${paths.length} files, marked in the file tree` : codeList(paths)
}

function overview({ explanation, compared, files, notExplained, unchanged, strays }) {
  const added = files.reduce((sum, f) => sum + f.added, 0)
  const removed = files.reduce((sum, f) => sum + f.removed, 0)
  const count = `${files.length} ${files.length === 1 ? 'file' : 'files'}, +${added} −${removed}`
  const lines = [`# ${oneLine(explanation.title || `Changes on ${compared.branch}`)}`]
  if (explanation.summary) { lines.push(inert(explanation.summary)) }
  const sha = compared.mergeBase.slice(0, 7)
  lines.push(compared.uncommitted
    ? `**Compared:** uncommitted changes on ${inlineCode(compared.branch)} against \`HEAD\` (\`${sha}\`), untracked files included. ${count}.`
    : `**Compared:** ${inlineCode(compared.branch)} against ${inlineCode(compared.base)} (merge base \`${sha}\`), working tree and untracked files included. ${count}.`)
  if (compared.commits?.length > 0) {
    lines.push('**Commits:**', compared.commits.map((c) => `- \`${c.sha}\` ${inlineCode(c.subject)}`).join('\n'))
  }
  if (explanation.commit) { lines.push(`**After approval:** ${inlineCode(oneLine(explanation.commit))}`) }
  if (notExplained.length > 0) { lines.push(`**Not explained:** ${notExplainedLine(notExplained)}`) }
  if (strays.length > 0) { lines.push(`**Hunk lines without a hunk:** ${notExplainedLine(strays)}`) }
  if (unchanged.length > 0) { lines.push(`**Explained but unchanged:** ${codeList(unchanged)}`) }
  return lines
}

/** A file to check closely as its own paragraph. It starts with `**`, which `inert` never lets agent text produce. */
function focusMarker(path, { focus = {} }) {
  return Object.hasOwn(focus, path) ? `**Check closely:** ${inert(oneLine(focus[path]))}` : null
}

/**
 * Above a later run of a group that is not adjacent: which note it belongs to, by the first
 * line of the group's first hunk, the old one for a hunk that only removes lines, so no two
 * groups share it. It starts with `**`, which `inert` never lets agent text produce.
 * client/markdown/src/utils/focusSteps.js parses this text and applies the same line rule.
 */
function referenceLine(notes, range) {
  const where = range.newCount > 0 ? `line ${range.newStart}` : `old line ${range.oldStart}`
  return `**Part of the ${notes === 1 ? 'note' : 'notes'} at ${where}**`
}

function fileSection(file, why, marker, placement) {
  const lines = [
    `## ${inlineCode(file.path)}${statusNote(file)}`,
    ...(marker ? [marker] : []),
    why ? inert(oneLine(why)) : 'The agent did not mention this change.'
  ]
  if (file.omitted) {
    lines.push(`+${file.added} −${file.removed}, not shown: ${file.omitted}.`)
    return lines
  }
  const fenced = (hunks) => {
    const fence = fenceFor(hunks)
    return `${fence}diff ${quoted(file.path)}\n${hunks}\n${fence}`
  }
  // One block per run of hunks that belong together, so focus mode shows each as a step; the blocks join seamlessly in the document.
  if (!placement) {
    const hunks = splitHunks(hunksOnly(file.diff ?? ''))
    lines.push(...(hunks.length > 0 ? hunks : ['']).map(fenced))
    return lines
  }
  const { parts, ranges, owner, texts } = placement
  const shown = new Set()
  for (const run of hunkRuns(owner)) {
    if (run.group !== null && shown.has(run.group)) {
      lines.push(referenceLine(texts[run.group].length, ranges[owner.indexOf(run.group)]))
    } else if (run.group !== null) {
      lines.push(...texts[run.group].map((text) => inert(oneLine(text))))
      shown.add(run.group)
    }
    lines.push(fenced(run.hunks.map((i) => parts[i]).join('\n')))
  }
  return lines
}

/**
 * The files in the agent's groups, each in the first group that names it, and
 * every other file under `Everything else`, so no change goes missing. Without
 * groups, one unnamed group in path order.
 */
function orderInGroups(files, groups = []) {
  if (groups.length === 0) { return [{ title: null, files }] }
  const byPath = new Map(files.map((f) => [f.path, f]))
  const placed = new Set()
  const ordered = []
  for (const group of groups) {
    const own = group.files.filter((p) => byPath.has(p) && !placed.has(p))
    own.forEach((p) => placed.add(p))
    if (own.length > 0) { ordered.push({ title: group.title, why: group.why, files: own.map((p) => byPath.get(p)) }) }
  }
  const rest = files.filter((f) => !placed.has(f.path))
  return rest.length > 0 ? [...ordered, { title: 'Everything else', files: rest }] : ordered
}

/** Paths the explanation names, in its lines, groups or focus, that are not among the changed files. */
export function unchangedPaths({ files: lines = {}, groups = [], focus = {}, hunks = {} }, files) {
  const changed = new Set(files.map((f) => f.path))
  const named = new Set([...Object.keys(lines), ...groups.flatMap((g) => g.files), ...Object.keys(focus), ...Object.keys(hunks)])
  return [...named].filter((p) => !changed.has(p))
}

export function buildWalkthrough({ explanation = {}, compared, files }) {
  const explained = explanation.files ?? {}
  const lineFor = (path) => (Object.hasOwn(explained, path) ? explained[path] : null)
  const notExplained = files.filter((f) => !lineFor(f.path)).map((f) => f.path)
  const unchanged = unchangedPaths(explanation, files)
  const { placed, strays } = placeHunkNotes(files, explanation.hunks)
  const blocks = [
    ...overview({ explanation, compared, files, notExplained, unchanged, strays }),
    ...orderInGroups(files, explanation.groups).flatMap((group) => [
      ...(group.title ? [`# ${oneLine(group.title)}`, ...(group.why ? [inert(oneLine(group.why))] : [])] : []),
      ...group.files.flatMap((file) => fileSection(file, lineFor(file.path), focusMarker(file.path, explanation), placed.get(file.path)))
    ])
  ]
  return blocks.join('\n\n') + '\n'
}
