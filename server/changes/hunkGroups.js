/**
 * Which hunks of a file form one step: the hunks one entry names, entries that
 * share a hunk, and a hunk without a note joined to the next hunk that has one.
 * `entries` are the agent's notes with the indices of the hunks they name.
 * `owner[i]` is the group of hunk i, null for a hunk that stays on its own;
 * `texts[g]` are the notes of group g in the order the agent gave them.
 */
export function groupHunks(count, entries) {
  const merged = entries.reduce((groups, entry, at) => {
    const touching = groups.filter((g) => entry.indices.some((i) => g.hunks.has(i)))
    const joined = {
      hunks: new Set([...entry.indices, ...touching.flatMap((g) => [...g.hunks])]),
      entries: [...touching.flatMap((g) => g.entries), at]
    }
    return [...groups.filter((g) => !touching.includes(g)), joined]
  }, [])
  const named = Array.from({ length: count }, (_, i) => merged.findIndex((g) => g.hunks.has(i)))
  // Only forward: hunks after the last noted one stay on their own.
  const owner = named.reduceRight((after, group) => [group === -1 ? (after[0] ?? null) : group, ...after], [])
  const texts = merged.map((g) => g.entries.toSorted((a, b) => a - b).map((at) => entries[at].text))
  return { owner, texts }
}

/** Adjacent hunks of the same group as one run; a hunk without a group is a run of its own. */
export function hunkRuns(owner) {
  return owner.reduce((runs, group, i) => {
    const last = runs.at(-1)
    if (group !== null && last?.group === group) {
      return [...runs.slice(0, -1), { ...last, hunks: [...last.hunks, i] }]
    }
    return [...runs, { group, hunks: [i] }]
  }, [])
}
