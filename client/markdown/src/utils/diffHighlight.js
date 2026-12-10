import hljs from 'highlight.js'

// The sign of a diff line is not part of the code that is highlighted.
const SIGN_LENGTH = 1
const WORD = /\w+|\s+|[^\w\s]/g
// Beyond this many tokens a line pair is shown without word marks: the table below grows with their product.
const MAX_TOKENS = 200
// Two lines that share less than this of their text are different lines, not an edited one.
const MIN_SIMILARITY = 0.4

const EXTENSION_LANGUAGE = {
  mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', tsx: 'typescript', mts: 'typescript',
  vue: 'xml', html: 'xml', htm: 'xml', svg: 'xml', phtml: 'xml', yml: 'yaml', md: 'markdown', sh: 'bash', zsh: 'bash', scss: 'scss'
}

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'" }
const decode = (text) => text.replace(/&(amp|lt|gt|quot|#x27);/g, (entity) => ENTITIES[entity])

/** The highlight.js language for a file path, or null when it has none. */
export function languageForPath(path) {
  const extension = /\.([A-Za-z0-9]+)$/.exec(path ?? '')?.[1]?.toLowerCase()
  if (!extension) { return null }
  const name = EXTENSION_LANGUAGE[extension] ?? extension
  return hljs.getLanguage(name) ? name : null
}

function syntaxClass(classes) {
  if (/\bhljs-(keyword|literal|doctag)\b/.test(classes)) { return 'syntax-keyword' }
  if (/\bhljs-title\b/.test(classes) && /\bclass_\b/.test(classes)) { return 'syntax-type' }
  if (/\bhljs-(type|built_in)\b/.test(classes)) { return 'syntax-type' }
  if (/\bhljs-(string|regexp|char)\b/.test(classes)) { return 'syntax-string' }
  if (/\bhljs-(comment|quote)\b/.test(classes)) { return 'syntax-comment' }
  return null
}

/**
 * The code of one line as pieces of text, each with the syntax class it gets or
 * null. Lines are highlighted one by one, so a string or comment that spans
 * several lines is only coloured on the line that opens it.
 */
export function syntaxPieces(code, language) {
  if (!language || code === '') { return [{ text: code, syntax: null }] }
  let html
  try {
    html = hljs.highlight(code, { language, ignoreIllegals: true }).value
  } catch {
    return [{ text: code, syntax: null }]
  }
  const pieces = []
  const stack = []
  for (const token of html.split(/(<span class="[^"]*">|<\/span>)/)) {
    if (token === '') { continue }
    if (token === '</span>') {
      stack.pop()
    } else if (token.startsWith('<span')) {
      stack.push(syntaxClass(/class="([^"]*)"/.exec(token)[1]))
    } else {
      pieces.push({ text: decode(token), syntax: [...stack].reverse().find(Boolean) ?? null })
    }
  }
  return pieces
}

/** Longest common subsequence of two token lists, as the index pairs it keeps. */
function commonTokens(a, b) {
  const table = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])
    }
  }
  const pairs = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { pairs.push([i, j]); i++; j++ } else if (table[i + 1][j] >= table[i][j + 1]) { i++ } else { j++ }
  }
  return pairs
}

function mergeRanges(ranges) {
  const merged = []
  for (const [start, end] of ranges) {
    const last = merged[merged.length - 1]
    if (last && last[1] === start) { last[1] = end } else { merged.push([start, end]) }
  }
  return merged
}

function offsetsOf(tokens) {
  let at = 0
  return tokens.map((token) => { const start = at; at += token.length; return [start, at] })
}

/**
 * The character ranges that differ between an old and a new line, as
 * `{ old, new }` lists of `[start, end)`. Null when the lines are too different
 * or too long to be worth marking: then the whole line is the change.
 */
export function wordRanges(oldCode, newCode) {
  const a = oldCode.match(WORD) ?? []
  const b = newCode.match(WORD) ?? []
  if (a.length > MAX_TOKENS || b.length > MAX_TOKENS) { return null }
  const kept = commonTokens(a, b)
  const sameChars = kept.reduce((sum, [i]) => sum + a[i].length, 0)
  if (sameChars / Math.max(oldCode.length, newCode.length, 1) < MIN_SIMILARITY) { return null }
  const keptOld = new Set(kept.map(([i]) => i))
  const keptNew = new Set(kept.map(([, j]) => j))
  const changed = (tokens, keep) => mergeRanges(offsetsOf(tokens).filter((_, index) => !keep.has(index)))
  return { old: changed(a, keptOld), new: changed(b, keptNew) }
}

/**
 * For every removed line that is followed by added lines, pair the n-th removed
 * line of a run with the n-th added line of the run behind it. Returns the
 * changed ranges per line index of `lines`, measured in the code after the sign.
 */
export function wordMarksByLine(lines) {
  const marks = new Map()
  let i = 0
  while (i < lines.length) {
    if (lines[i].kind !== 'del') { i++; continue }
    const delStart = i
    while (i < lines.length && lines[i].kind === 'del') { i++ }
    const addStart = i
    while (i < lines.length && lines[i].kind === 'add') { i++ }
    const pairs = Math.min(addStart - delStart, i - addStart)
    for (let n = 0; n < pairs; n++) {
      const ranges = wordRanges(lines[delStart + n].text.slice(SIGN_LENGTH), lines[addStart + n].text.slice(SIGN_LENGTH))
      if (ranges) {
        marks.set(delStart + n, ranges.old)
        marks.set(addStart + n, ranges.new)
      }
    }
  }
  return marks
}

/**
 * The code of a line cut into pieces `{ text, syntax, word }`: syntax pieces
 * split again at the edges of the changed ranges. Joined, the pieces are the code.
 */
export function splitPieces(pieces, ranges) {
  if (!ranges || ranges.length === 0) { return pieces.map((piece) => ({ ...piece, word: false })) }
  const result = []
  let at = 0
  for (const piece of pieces) {
    let from = 0
    while (from < piece.text.length) {
      const position = at + from
      const range = ranges.find(([start, end]) => position < end && position >= start) ?? null
      const nextEdge = range
        ? range[1]
        : Math.min(...ranges.map(([start]) => start).filter((start) => start > position), Infinity)
      const to = Math.min(piece.text.length, nextEdge - at)
      result.push({ text: piece.text.slice(from, to), syntax: piece.syntax, word: range !== null })
      from = to
    }
    at += piece.text.length
  }
  return result
}
