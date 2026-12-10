import { execFile } from 'node:child_process'
import { lstat, readFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { isPathInside } from '../markdown/file.js'

// Repository config can run programs while git reads changes: an external
// diff, textconv, fsmonitor, a signature check in git log. Those are switched
// off. Clean filters from .gitattributes still run for files that changed in
// the working tree, exactly as they do for `git status`.
const SAFE_CONFIG = ['-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', '-c', 'diff.external=', '-c', 'log.showSignature=false']
const DIFF_FLAGS = ['--no-ext-diff', '--no-textconv', '--no-renames', '--no-color']
// A renamed file is only found when the diff sees both of its paths, so it is read with these and both pathspecs.
const RENAME_FLAGS = ['--no-ext-diff', '--no-textconv', '--no-color', '-M']
const MAX_BUFFER = 64 * 1024 * 1024
const TIMEOUT_MS = 20_000
const MAX_FILE_LINES = 1000
const MAX_FILE_BYTES = 256 * 1024
const TOO_LARGE = `larger than ${MAX_FILE_BYTES / 1024} KB`
const MAX_DIFF_BYTES = 512 * 1024
const CONCURRENCY = 8
const UNCHANGED = 'content unchanged'

// The walkthrough must stay under the markdown server's 2 MB file limit, with
// room for the text around the hunks. Files are picked in path order, so the
// same changes always give the same walkthrough.
const LIMITS = { maxFiles: 500, maxLines: 20_000, budget: 1.5 * 1024 * 1024 }

// Untracked files with these names often hold credentials; templates such as `.env.example` stay visible.
const SECRET_NAME = /^(\.env(\..+)?|.*\.env|\.npmrc|\.netrc|\.pgpass|auth\.json|id_(rsa|dsa|ecdsa|ed25519)(\..+)?|.*\.(pem|key|p12|pfx|jks|keystore|kdbx)|secrets?\.(ya?ml|json)|service-account.*\.json|.*credentials.*)$/i
const TEMPLATE_NAME = /\.(example|sample|dist|template)$/i

const LOCK_FILES = new Set([
  'package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'bun.lock',
  'composer.lock', 'Cargo.lock', 'poetry.lock', 'uv.lock', 'Gemfile.lock', 'go.sum'
])

/**
 * Run git without a shell. `okCodes` lists exit codes that are not errors
 * (`diff --no-index` exits 1 on a difference), `input` goes to its stdin.
 */
export function git(args, { cwd, okCodes = [0], input = null }) {
  return new Promise((resolvePromise, reject) => {
    const child = execFile('git', [...SAFE_CONFIG, ...args], { cwd, maxBuffer: MAX_BUFFER, timeout: TIMEOUT_MS }, (err, stdout, stderr) => {
      const code = err ? err.code : 0
      if (err && !okCodes.includes(code)) {
        reject(new Error((stderr || err.message).trim()))
        return
      }
      resolvePromise(stdout)
    })
    if (input !== null) { child.stdin.end(input) }
  })
}

export async function repoRoot(cwd) {
  return (await git(['rev-parse', '--show-toplevel'], { cwd })).trim()
}

async function commitOf(root, ref) {
  try {
    return (await git(['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`], { cwd: root })).trim()
  } catch {
    return null
  }
}

/** The commit a `--base` ref names. */
export async function resolveBase(root, ref) {
  const sha = await commitOf(root, ref)
  if (!sha) { throw new Error(`Unknown base "${ref}": not a commit, branch or tag in this repository`) }
  return { name: ref, sha }
}

/**
 * What the walkthrough compares: the uncommitted changes against HEAD, or with
 * a base the whole branch against its merge base with that base.
 */
export async function compareInfo(root, base) {
  const head = await commitOf(root, 'HEAD')
  if (!head) { throw new Error('No commit yet: nothing to compare the changes against') }
  const branch = (await git(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: root })).trim()
  const branchName = branch === 'HEAD' ? head.slice(0, 7) : branch
  if (!base) {
    return { branch: branchName, base: 'HEAD', head, mergeBase: head, uncommitted: true }
  }
  const mergeBase = (await git(['merge-base', 'HEAD', base.sha], { cwd: root })).trim()
  return { branch: branchName, base: base.name, head, mergeBase, uncommitted: false }
}

/** The commits between the merge base and HEAD, oldest first, as short sha and subject. */
export async function listCommits(root, mergeBase) {
  const output = await git(['log', '--no-color', '--reverse', '--format=%h%x1f%s%x1e', '--end-of-options', `${mergeBase}..HEAD`], { cwd: root })
  return output.split('\x1e').map((entry) => entry.trim()).filter(Boolean).map((entry) => {
    const [sha, subject] = entry.split('\x1f')
    return { sha, subject }
  })
}

function splitZ(output) {
  return output.split('\0').filter(Boolean)
}

/** Line counts by path. A renamed file has an empty path and is followed by its old and new path; it is keyed by the new one. */
function parseNumstat(output) {
  const parts = splitZ(output)
  const counts = new Map()
  for (let i = 0; i < parts.length; i++) {
    const [added, removed, path] = parts[i].split('\t')
    const entry = { added: Number(added) || 0, removed: Number(removed) || 0, binary: added === '-' }
    if (path === '') {
      counts.set(parts[i + 2], entry)
      i += 2
    } else {
      counts.set(path, entry)
    }
  }
  return counts
}

/** `{ status, from }` by path, from `--name-status -z`. `from` is the old path of a renamed file. */
function parseNameStatus(output) {
  const parts = splitZ(output)
  const statuses = new Map()
  for (let i = 0; i < parts.length;) {
    if (parts[i][0] === 'R') {
      statuses.set(parts[i + 2], { status: 'R', from: parts[i + 1] })
      i += 3
    } else {
      statuses.set(parts[i + 1], { status: parts[i][0] })
      i += 2
    }
  }
  return statuses
}

function omission(path, { added, removed, binary }, generated) {
  if (binary) { return 'binary file' }
  if (LOCK_FILES.has(basename(path))) { return 'lock file' }
  if (generated.has(path)) { return 'generated file' }
  if (added + removed > MAX_FILE_LINES) { return `more than ${MAX_FILE_LINES} changed lines` }
  return null
}

/**
 * The paths a `.gitattributes` marks `linguist-generated`, the flag GitHub uses
 * to collapse a file in a diff. Empty when git cannot tell.
 */
async function generatedPaths(root, paths) {
  if (paths.length === 0) { return new Set() }
  try {
    const parts = splitZ(await git(['check-attr', '-z', '--stdin', 'linguist-generated'], { cwd: root, input: paths.join('\0') + '\0' }))
    const generated = new Set()
    for (let i = 0; i + 2 < parts.length; i += 3) {
      if (parts[i + 2] === 'set' || parts[i + 2] === 'true') { generated.add(parts[i]) }
    }
    return generated
  } catch {
    return new Set()
  }
}

function looksLikeSecret(path) {
  const name = basename(path)
  return SECRET_NAME.test(name) && !TEMPLATE_NAME.test(name)
}

/** Why a file in the working tree is not read: it is too large. Null when it can be read. */
async function fileOmission(root, path) {
  try {
    const stats = await lstat(join(root, path))
    return stats.isFile() && stats.size > MAX_FILE_BYTES ? TOO_LARGE : null
  } catch {
    return null
  }
}

/** Why the version of a file at the merge base is not read: it is too large. Null when it can be read. */
async function blobOmission(root, mergeBase, path) {
  try {
    const size = Number((await git(['cat-file', '-s', `${mergeBase}:${path}`], { cwd: root })).trim())
    return size > MAX_FILE_BYTES ? TOO_LARGE : null
  } catch {
    return null
  }
}

// A deleted or shrunk file can still have a huge old version, which counts as
// one changed line but would be read in full.
async function sizeOmission(root, mergeBase, entry) {
  const current = entry.status === 'D' ? null : await fileOmission(root, entry.path)
  if (current || entry.untracked || entry.status === 'A') { return current }
  return blobOmission(root, mergeBase, entry.from ?? entry.path)
}

/** Run `fn` over `items`, at most `limit` at a time, keeping the order of the results. */
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await fn(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

async function trackedEntries(root, mergeBase) {
  const range = ['--end-of-options', mergeBase, '--']
  const counts = parseNumstat(await git(['diff', ...RENAME_FLAGS, '--numstat', '-z', ...range], { cwd: root }))
  const statuses = parseNameStatus(await git(['diff', ...RENAME_FLAGS, '--name-status', '-z', ...range], { cwd: root }))
  return [...statuses].map(([path, { status, from }]) => ({
    path, status, ...(from ? { from } : {}), untracked: false, ...(counts.get(path) ?? { added: 0, removed: 0, binary: false })
  }))
}

async function untrackedPaths(root) {
  return splitZ(await git(['ls-files', '--others', '--exclude-standard', '-z'], { cwd: root }))
}

function diffArgs(mergeBase, entry, extra = []) {
  if (entry.untracked) { return ['diff', ...DIFF_FLAGS, ...extra, '--no-index', '--', '/dev/null', entry.path] }
  return entry.from
    ? ['diff', ...RENAME_FLAGS, ...extra, '--end-of-options', mergeBase, '--', entry.from, entry.path]
    : ['diff', ...DIFF_FLAGS, ...extra, '--end-of-options', mergeBase, '--', entry.path]
}

/** An entry with its line counts and, when its hunks will not be shown, why. Nothing is read yet. */
async function countEntry(root, mergeBase, entry, generated) {
  if (entry.omitted) { return entry }
  if (entry.status === 'R' && !entry.binary && entry.added === 0 && entry.removed === 0) { return { ...entry, omitted: UNCHANGED } }
  if (entry.untracked && looksLikeSecret(entry.path)) { return { ...entry, omitted: 'possible secret' } }
  const tooLarge = await sizeOmission(root, mergeBase, entry)
  if (tooLarge) { return { ...entry, omitted: tooLarge } }
  const counted = entry.untracked
    ? { ...entry, ...[...parseNumstat(await git(diffArgs(mergeBase, entry, ['--numstat', '-z']), { cwd: root, okCodes: [0, 1] })).values()][0] }
    : entry
  return { ...counted, omitted: omission(entry.path, counted, generated) }
}

/**
 * A file moved with `mv` and not staged is a deleted file and an untracked one,
 * which a diff never pairs. Pair those whose content is identical, so the move
 * reads as one renamed file. An edited move stays a deletion and an addition.
 */
async function pairMovedFiles(root, mergeBase, entries) {
  const deleted = entries.filter((e) => e.status === 'D' && !e.untracked && !e.path.includes('\n'))
  const added = entries.filter((e) => e.untracked && !e.path.includes('\n'))
  if (deleted.length === 0 || added.length === 0) { return entries }
  try {
    const oldIds = (await git(['cat-file', '--batch-check=%(objectname) %(objecttype)'], { cwd: root, input: deleted.map((e) => `${mergeBase}:${e.path}\n`).join('') })).split('\n')
    const readable = (await mapLimit(added, CONCURRENCY, async (e) => ({ e, big: await fileOmission(root, e.path) }))).filter(({ big }) => !big).map(({ e }) => e)
    if (readable.length === 0) { return entries }
    const newIds = (await git(['hash-object', '--stdin-paths'], { cwd: root, input: readable.map((e) => `${e.path}\n`).join('') })).split('\n')
    const unmoved = new Map(deleted.map((e, i) => [e, oldIds[i]?.endsWith(' blob') ? oldIds[i].split(' ')[0] : null]))
    const moves = []
    readable.forEach((entry, i) => {
      const from = [...unmoved].find(([, id]) => id !== null && id === newIds[i])?.[0]
      if (!from) { return }
      unmoved.delete(from)
      moves.push({ from, to: entry })
    })
    const gone = new Set(moves.flatMap(({ from, to }) => [from, to]))
    return [
      ...entries.filter((e) => !gone.has(e)),
      ...moves.map(({ from, to }) => ({ path: to.path, status: 'R', from: from.path, untracked: false, added: 0, removed: 0, binary: false, omitted: UNCHANGED }))
    ]
  } catch {
    return entries
  }
}

/** Keep files in path order until `maxLines` changed lines are picked, before anything is read. */
function pickByLines(entries, maxLines) {
  let lines = 0
  return entries.map((entry) => {
    if (entry.omitted) { return entry }
    if (lines >= maxLines) { return { ...entry, omitted: 'walkthrough size limit reached' } }
    lines += entry.added + entry.removed
    return entry
  })
}

/** What a walkthrough keeps of an entry: where it is and how much changed, with the old path of a renamed file. */
function summary({ path, status, added, removed, untracked, from }) {
  return { path, status, ...(from ? { from } : {}), added, removed, untracked }
}

async function readEntry(root, mergeBase, entry) {
  if (entry.omitted) { return { ...summary(entry), diff: null, omitted: entry.omitted } }
  const diff = await git(diffArgs(mergeBase, entry), { cwd: root, okCodes: [0, 1] })
  // Old and new version are each under the size limit, but a rewrite shows both in full.
  if (Buffer.byteLength(diff) > MAX_DIFF_BYTES) {
    return { ...summary(entry), diff: null, omitted: `diff larger than ${MAX_DIFF_BYTES / 1024} KB` }
  }
  return { ...summary(entry), diff, omitted: null }
}

/** Keep hunks in path order as long as they fit in `limit` bytes. */
function trimToBudget(files, limit) {
  let used = 0
  return files.map((file) => {
    if (file.diff === null) { return file }
    const bytes = Buffer.byteLength(file.diff)
    if (used + bytes > limit) { return { ...file, diff: null, omitted: 'walkthrough size limit reached' } }
    used += bytes
    return file
  })
}

/**
 * Every change against the merge base, working tree and untracked files
 * included, sorted by path. Beyond `maxFiles` files, `maxLines` changed lines
 * or `budget` bytes of hunks, files are listed with their counts but without
 * hunks. The limits are parameters for the tests; the defaults are LIMITS.
 */
export async function collectChanges(root, mergeBase, limits = {}) {
  const { maxFiles, maxLines, budget } = { ...LIMITS, ...limits }
  const untracked = (await untrackedPaths(root)).map((path) => ({ path, status: 'A', untracked: true, added: 0, removed: 0, binary: false }))
  const entries = (await pairMovedFiles(root, mergeBase, [...await trackedEntries(root, mergeBase), ...untracked])).sort((a, b) => a.path.localeCompare(b.path))
  const beyond = entries.slice(maxFiles).map((entry) => ({ ...summary(entry), diff: null, omitted: `over the limit of ${maxFiles} files` }))
  const generated = await generatedPaths(root, entries.slice(0, maxFiles).map((entry) => entry.path))
  const counted = await mapLimit(entries.slice(0, maxFiles), CONCURRENCY, (entry) => countEntry(root, mergeBase, entry, generated))
  const read = await mapLimit(pickByLines(counted, maxLines), CONCURRENCY, (entry) => readEntry(root, mergeBase, entry))
  return [...trimToBudget(read, budget), ...beyond]
}

/**
 * What the changes are, cheaply: which files changed against the merge base,
 * the untracked ones, and the content hash of every changed file in the
 * working tree. It differs as soon as anything that a walkthrough shows moves.
 */
export async function changeState(root, mergeBase) {
  const range = ['--end-of-options', mergeBase, '--']
  const statuses = await git(['diff', ...DIFF_FLAGS, '--name-status', '-z', ...range], { cwd: root })
  const untracked = await untrackedPaths(root)
  const present = [...parseNameStatus(statuses)].filter(([, { status }]) => status !== 'D').map(([path]) => path)
  const paths = [...present, ...untracked]
  const hashes = paths.length > 0
    ? await git(['hash-object', '--stdin-paths'], { cwd: root, input: paths.join('\n') + '\n' })
    : ''
  return [statuses, untracked.join('\0'), hashes].join('\n')
}

// Context lines beyond any file within the size limit, so the one hunk spans the whole file.
const WHOLE_FILE_CONTEXT = ['-U1000000']

/**
 * A changed file's diff with the whole file as context, for the reviewer who
 * wants to see more than the hunks. Null for a file whose hunks are not shown,
 * or one that has grown past the limits since the walkthrough was written.
 * An untracked file's diff already holds all of it.
 */
export async function fullFileDiff(root, mergeBase, file) {
  if (file.diff === null || file.omitted) { return null }
  if (file.untracked) { return file.diff }
  if (file.status !== 'D' && await fileOmission(root, file.path)) { return null }
  const diff = await git(diffArgs(mergeBase, file, WHOLE_FILE_CONTEXT), { cwd: root })
  return Buffer.byteLength(diff) > 2 * MAX_DIFF_BYTES ? null : diff
}

/** A file as it was at the merge base, as text. Null when it is too large or not text; empty when it did not exist. */
export async function readBaseText(root, mergeBase, path) {
  if (await blobOmission(root, mergeBase, path)) { return null }
  try {
    const text = await git(['show', '--no-textconv', '--end-of-options', `${mergeBase}:${path}`], { cwd: root })
    return text.includes('\0') ? null : text
  } catch {
    return ''
  }
}

/** A file of the working tree as text. Null when it is too large, not a regular file inside the repository, or not text. */
export async function readWorkingText(root, path) {
  const absolute = join(root, path)
  try {
    const stats = await lstat(absolute)
    if (!stats.isFile() || stats.size > MAX_FILE_BYTES || !await isPathInside(root, absolute)) { return null }
    const buffer = await readFile(absolute)
    return buffer.includes(0) ? null : buffer.toString('utf8')
  } catch {
    return null
  }
}

/** A path inside the git directory, which is never committed and never part of the diff. */
export async function gitPath(root, name) {
  return resolve(root, (await git(['rev-parse', '--git-path', name], { cwd: root })).trim())
}

const MAX_LISTED_FILES = 20_000

const nameOmission = (path) => {
  if (LOCK_FILES.has(basename(path))) { return 'lock file' }
  return looksLikeSecret(path) ? 'possible secret' : null
}

/**
 * The files git knows in the working tree, tracked or untracked and not
 * ignored, in path order. `omitted` says why a file's content is not offered,
 * for the names the walkthrough does not read either.
 */
export async function listRepoFiles(root, { limit = MAX_LISTED_FILES } = {}) {
  const paths = [...new Set(splitZ(await git(['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: root })))].sort()
  return {
    files: paths.slice(0, limit).map((path) => ({ path, omitted: nameOmission(path) })),
    truncated: paths.length > limit
  }
}

/** Whether git lists exactly this path. A pattern, an empty path and one outside the repository are no entry. */
async function isListed(root, path) {
  if (!path) { return false }
  try {
    const listed = await git(['--literal-pathspecs', 'ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', path], { cwd: root })
    return splitZ(listed).includes(path)
  } catch {
    return false
  }
}

/**
 * A file of that list, by its exact path: `{ path, content }`, or `{ path,
 * omitted }` for one that is not read. Null for any other path, so nothing
 * outside the list can be reached through it.
 */
export async function readRepoFile(root, path) {
  if (!await isListed(root, path)) { return null }
  const omitted = nameOmission(path)
  if (omitted) { return { path, omitted } }
  const absolute = join(root, path)
  let stats
  try {
    stats = await lstat(absolute)
  } catch {
    // Still in the index, but removed from the working tree.
    return { path, omitted: 'deleted in the working tree' }
  }
  if (stats.isSymbolicLink()) { return { path, omitted: 'symbolic link' } }
  if (!stats.isFile()) { return { path, omitted: 'not a regular file' } }
  // A directory replaced by a link would lead the listed path out of the repository.
  if (!await isPathInside(root, absolute)) { return { path, omitted: 'outside the repository' } }
  if (stats.size > MAX_FILE_BYTES) { return { path, omitted: TOO_LARGE } }
  const buffer = await readFile(absolute)
  return buffer.includes(0) ? { path, omitted: 'binary file' } : { path, content: buffer.toString('utf8') }
}
