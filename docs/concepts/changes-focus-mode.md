# Concept: Focus mode and agent language for `annotaitr changes`

Status: implemented (focus mode and agent language)
Scope: markdown mode, `changes` walkthrough (focus mode); all modes and agents (agent language)
Related: [How it works](../how-it-works.md), [Markdown usage](../usage/markdown.md)

## 1. Problem

The changes walkthrough is one long document: overview, then chapters, files, symbols and hunks with the agent's notes. A reviewer has to scroll and keep their place in it, and the eye keeps drifting to the next hunk while judging the current one.

The agent also writes its explanation in whatever language it picks. A reviewer who reads German faster gets English unless they say so in every session.

## 2. Focus mode

### 2.1 Step

One step is one hunk together with the agent's note on it. Sequence:

1. The overview (title, summary, review focus, compared, commits, after approval) as its own step
2. Every hunk of every changed file, in document order: chapters in the agent's `groups` order, files within a chapter, hunks top to bottom
3. A closing step

Per hunk step:

- The file header (status, path, `+/-`, Whole file, Mark as reviewed) and the hunk
- Above the hunk: the hunk note from `hunks`. Without one, the file line from `files` stands there instead. The file's first step shows the file line in any case, above its hunk note, so a note on it can always be reached
- On the first visible step of a chapter (after filtering), the chapter title and `why` sit above as context. Files outside `groups` belong to the existing `Everything else` chapter
- The changed symbols of the file are shown on the file's first step, between file header and note, as in the document
- With neither a hunk note nor a file line, the step shows the `Not explained` marker the document uses

A file without a hunk (binary, pure rename, diff too large) gets one step with its header, file line and the notice the document shows today.

Decision: one hunk per step, not one file per step. A file with five hunks would be a page to scroll again, which is what focus mode removes.

### 2.2 View

Focus mode replaces the centre canvas. Header, changed files tree and feedback panel stay. It is not a modal.

Reasons: notes appear in the panel as they are written; the comment popover and label picker open as overlays, which a modal's focus trap would fight; the tree doubles as navigation. Collapsing tree and panel with the existing buttons gives a modal-like calm when wanted.

- Default and Focus are switchable at all times, with its own two-state switch above the content, next to the progress indicator (view options sit above the content, never in the dock, per `docs/design/rules.md`), and with `F`. Focus mode needs Preview: Source shows the whole document, and back in Preview focus mode returns on its step
- The last choice is stored in a new setting `changesFocus` (boolean, default `false`) in the markdown settings cookie, like every other setting. Cookies are scoped by host, not port, so the next `annotaitr changes` opens in it. `changesView` is a different setting (the view of a markdown file's card) and stays as it is
- Switching to Default scrolls the document to the current step. Switching to Focus opens the step whose block is topmost visible in the viewport (overview, chapter heading and symbol list count as the step they precede)
- Commenting, pinpoint, labels and "Whole file" work as in the document. Returning from "Whole file" lands on the same step
- Clicking a file in the tree jumps to its first step. Files the filter hides are not clickable there, as today
- Focus mode exists on the Changes tab only. On "All files" the switch is disabled, there is no sequence of changes there
- A step shorter than the viewport is centred vertically in the canvas; a longer one starts at the top
- The progress bar is made of one segment per step: seen steps in ink, the current one in `--focus`. Clicking a segment opens that step, its tooltip and accessible name read `Step n: <file>`. Segments stay out of the tab order and may be narrower than 24px, because Previous, Next and the tree offer the same function with full-size targets (WCAG 2.5.8 equivalent exception)
- Step navigation (Previous, Mark reviewed and next, Next) floats at the bottom centre like the dock. Mark reviewed and next, with its divider, shows on every step of a file, so also on the single step of a file without hunks. A progress label shows "Step 4 of 17" in tabular digits with a fixed width, so the segments beside it never shift; the file name stays in the card header and the segment tooltip. Overview and closing step count as steps
- Icons: Default `layout-list`, Focus `focus-centered`, Previous and Next `arrow-left` and `arrow-right`, Mark reviewed `check`, all from Tabler Icons (MIT), inlined as SVG like the existing icons in `HeaderIcons.jsx`, with the licence notice added
- The rest of the screen is not dimmed in focus mode: tree and panel stay fully interactive, and dimmed text would fall below 4.5:1 and read as disabled

### 2.3 Sequence and filters

- The sequence follows the active filter: "Only files to check closely" and the file filter in the tree narrow it to the hunks of the matching files
- Files marked as reviewed stay in the sequence and show a check in their header. Skipping them would shift the step count on every mark and block going back
- A filter that matches nothing leaves overview and closing step
- When the filter changes, focus mode stays on the current step if it is still in the sequence, otherwise on the next one that is, otherwise on the closing step

### 2.4 Review state

Nothing is marked as reviewed automatically. Paging through is not reviewing, and "0 of 5 reviewed" has to keep its meaning.

- On the last step of a file, "Mark as reviewed" sits directly under the hunk
- `R` marks the file of the current step as reviewed and moves to the next step (the next hunk, which may be in the same file). On an already reviewed file it only moves on, it never unmarks. On overview and closing step it does nothing

### 2.5 Closing step

After the last hunk: a summary ("5 of 5 files reviewed, 3 notes", the files counted over the filter, the notes all that go out with the decision), the files not yet reviewed as a list (click jumps to the file's first step) and the existing decision button (Approve or Send feedback).

### 2.6 Keys

Free in markdown mode per `client/shared/utils/shortcuts.js`:

| Key | Action |
|-----|--------|
| `←` `→` | Previous, next step |
| `R` | Mark the current file as reviewed and go to the next step |
| `F` | Switch between Default and Focus |

Not while typing, nor inside a menu or dialog, as with `N`; `←` `→` and `R` also not with a modifier or while a text selection is active, so selecting keeps working. Diffs wrap, so the arrows scroll nothing sideways. `N` and `⇧N` keep stepping through notes and in focus mode open the step that holds the note. All three keys go into the shortcut list.

## 3. Agent language

### 3.1 Scope

The language applies to everything the agent writes for annotaitr: the explanation in `explain.json` (title, summary, groups, file and hunk notes, focus reasons) and its replies to the reviewer's notes in a review session and in chat.

Not affected: the `commit` message, which follows the repository's language and conventional commits, and annotaitr's own UI, which stays English.

### 3.2 Setting

- Settings dialog, General: "Agent language", free text with suggestions, empty by default (the agent decides)
- Stored by the server in `$XDG_CONFIG_HOME/annotaitr/settings.json` (fallback `~/.config/annotaitr/`, on Windows `%APPDATA%\annotaitr\`), not in the cookie, so the CLI can read it before any browser is open
- Suggestions: English, German, French, Spanish, Italian, Dutch, Polish; any other value can be typed
- Settings exist in both clients; the image client's dialog gets the same row
- `ANNOTAITR_LANGUAGE` overrides the file, like the other `ANNOTAITR_*` variables in `server/core/config.js`. While it is set, the dialog shows its value read-only with a hint, and saving is disabled
- Validation: Unicode letters, spaces and hyphens, at most 40 characters. Anything else is rejected in the dialog; an invalid file or environment value is ignored with one warning on stderr

### 3.3 Reaching the agent

The agent writes `explain.json` before annotaitr starts, so the setting has to reach it earlier:

- New `annotaitr changes --prepare` prints the path for `explain.json` and, when a language is set, `Write the explanation in <language>.` It replaces the `git rev-parse --git-path annotaitr` call in step 2 of the instructions, so it costs no extra call. Output: the path on the first line, the language line on the second if set. It creates the directory, and outside a git repository it fails like `annotaitr changes` does
- Every feedback output on stdout, in all modes and including `APPROVED` and `APPROVED WITH NOTES`, ends with `Reply in <language>.` when a language is set. That line is the one channel to the agent's chat replies too; without a feedback output in between, the language is not passed on
- The instructions of every agent get the reply line: `apps/claude-code/commands/*.md`, the Codex skill, the OpenCode plugin, the Vibe skill and the Gemini command. `--prepare` goes into `apps/claude-code/commands/changes.md` only, the one agent flow for `annotaitr changes`

Rejected: setting the language only in the agent's own instructions (`CLAUDE.md` and similar). No config file needed, but not settable in the UI and not shared across agents.

## 4. Acceptance criteria

Focus mode:

1. With Focus chosen, the canvas shows only the current step; tree, panel and header stay
2. The first step is the overview, then one step per hunk in document order, then the closing step
3. A hunk without its own note and the first hunk of a file show the file line; the first step of a chapter shows its title and `why`
4. `←` `→` and the buttons page through the steps; "Step n of m" is correct
5. `F` and the view switch toggle Default and Focus at any time, keeping the position in both directions
6. The chosen view survives a reload and the next `annotaitr changes`
7. "Only files to check closely" and the file filter narrow the sequence; reviewed files stay in it with a check
8. `R` marks the current file as reviewed and advances; nothing is marked by paging alone
9. The closing step lists unreviewed files and holds the decision button
10. Notes written in focus mode appear in the panel and in the feedback output exactly as from the document
11. Focus mode is unavailable on "All files"
12. Fully keyboard operable, visible focus, step changes announced to screen readers

Agent language:

13. A language set in the dialog is written to the user config file and shown again after a restart
14. `ANNOTAITR_LANGUAGE` takes precedence over the file
15. `annotaitr changes --prepare` prints the explain path and, with a language, the language line; without one, only the path
16. Feedback output in every mode carries the reply line with a language and none without
17. An invalid value is rejected in the dialog and ignored on read
18. `docs/usage/markdown.md` and `docs/usage.md` describe `F`, `R`, `←` `→`, `--prepare` and `ANNOTAITR_LANGUAGE`
