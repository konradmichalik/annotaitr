# Markdown and plain text

One or more Markdown, plain-text, config or data files open in a single review. The selection bar, the Files sidebar and the kinds of note are described in [Tools and the feedback panel](interface.md). Shared flags and the output format are in the [CLI reference](../usage.md).

```bash
annotaitr README.md
annotaitr README.md docs/guide.md config.yaml
```

![A Markdown review with a Files overview and numbered notes](../../site/images/05-markdown.png)

## Supported files

Markdown (`.md`, `.markdown`, `.mdown`, `.mkd`) renders as formatted text. Config and data files render as raw source with line numbers: `.yaml`, `.yml`, `.json`, `.jsonc`, `.json5`, `.toml`, `.ini`, `.cfg`, `.conf`, `.properties`, `.csv`, `.tsv`, `.log`, `.xml`, `.txt`, `.text` and `.env.example`.

Files above 2 MB are rejected. A real `.env` file is not supported, because it commonly holds secrets.

Images with a relative path load from the reviewed file's directory and from the working directory. Only image files are served (`png`, `jpg`, `jpeg`, `gif`, `webp`, `avif`, `apng`, `bmp`, `ico`, `svg`), never anything in a dot-directory and never a path that resolves outside that directory, symbolic links included. An SVG opened on its own is sandboxed.

## Notes on part of an image

Click an image in the preview and choose **Region**, then drag a box over the part you mean. The note you write next belongs to that box, which stays drawn on the image. `Esc` or a box that is too small cancels. An image can carry several region notes next to a note on the whole image. Dragging works with a mouse or touch only, a region note is reached by keyboard through its card in the panel.

The feedback names the box in the pixels of the image itself, whatever size the preview shows it at:

```text
## 1. Image (Line 5)
Image: `![Chart](chart.png)`
Alt text: "Chart"
Source: chart.png
Region: x 100, y 40, 140 x 60 px of 400 x 200 px
> Make this bar thicker
```

## Rounds and replies

Reopening the same set of files continues its [review session](sessions.md):
the agent answers each note with `annotaitr reply`, and the next round lists
those answers in the panel's **Replies** tab, underlines the earlier text
dashed in the preview and lets the reviewer answer back. A note whose text was
edited away is listed under "No longer in the document" with its original
quote.

When the agent revised a Markdown file since the last round, a bar above the
document reads **Changes since round N** with what changed (`+1 added · ±2
changed · −1 removed`). The button switches to a read-only view of the
document compared block by block with the version reviewed last round: added
blocks carry `+`, changed blocks `±` with the earlier version struck through
above them, and removed blocks `−` struck through where they were. A block
counts as changed when the new one has the same type and shares at least half
of its words; anything else, a moved block included, shows as removed and
added. A very long document whose middle differs throughout shows that middle
as removed and added. Notes are added in the normal view, so pressing the
button again, or **Preview**, returns to it with every note in place; undo,
redo, search, restoring a draft and opening another file return to it as
well. Plain-text files and `annotaitr changes` have no such view.

## `--feedback-notes`

Markdown mode only. Attaches read-only AI notes to the first file, for what
the agent wants to say that answers no note, such as a summary of the
changes. An answer to a note goes through `annotaitr reply` instead. A JSON array of `{text, line?}` objects, inline or as a
file path; `line` is the line number in the file being opened, omitted for a
general note.

```bash
annotaitr --feedback-notes '[{"text":"Rewrote intro","line":5}]' README.md
annotaitr --feedback-notes notes.json README.md
```

<details>
<summary>Same option via the ANNOTAITR_FEEDBACK_NOTES environment variable</summary>

```bash
ANNOTAITR_FEEDBACK_NOTES='[{"text":"Rewrote intro","line":5}]' annotaitr README.md
```

</details>

## Presenting changes before a commit

`annotaitr changes` opens changes as a walkthrough, so an agent can explain its work before it commits or opens a pull request. The diff always comes from git, the agent only supplies the text around it. Without `--base` it shows the uncommitted changes against `HEAD`, untracked files included. With `--base` it shows the whole branch against its merge base with that base, working tree included.

```bash
annotaitr changes --explain .git/annotaitr/explain.json
annotaitr changes --base main --explain explain.json
```

| Flag | Meaning |
|------|---------|
| `--base <ref>` | Show the whole branch against its merge base with this branch, tag or commit, for a review before a pull request. Default: only the uncommitted changes |
| `--explain <file>` | The agent's explanation, see below. Without it every file is shown as not explained |
| `--origin`, `--feedback-notes` | As for Markdown files |
| `--session <id>`, `--new-session` | As for every [review session](sessions.md). A session belongs to the repository, branch and comparison, so it survives new commits on the branch |
| `--prepare` | Open nothing: print the path to write `explain.json` to, inside the git directory, and create its directory. With an [agent language](../usage.md#agent-language) set, a second line follows: `Write the explanation in <language>.` Outside a git repository it fails like `annotaitr changes` |

```bash
$ annotaitr changes --prepare
/path/to/repo/.git/annotaitr/explain.json
Write the explanation in German.
```

The explanation is a JSON object, every field optional:

```json
{
  "title": "Scope the facet cache per workspace",
  "summary": "Why the change was made, in a few sentences.",
  "commit": "fix: scope the facet cache per workspace",
  "files": { "src/Controller/FacetController.php": "Builds the key from page and workspace." },
  "groups": [{ "title": "Cache key", "why": "The actual fix.", "files": ["src/Controller/FacetController.php"] }],
  "focus": { "src/Controller/FacetController.php": "The key decides which data a user sees." },
  "hunks": { "src/Controller/FacetController.php": [{ "line": 42, "text": "The workspace id is new in the key." }] }
}
```

`groups` is optional: chapters in reading order, each with a `title`, an optional `why` and its `files`. The file cards then appear under their group with a reviewed count, each file in the first group that names it and every other file under `Everything else`.

`hunks` is optional and maps a path to one line of text per hunk worth explaining. `line` is any line of the new file inside that hunk, or a line of the old file for a deleted file and for a hunk that only removes lines. The text sits above its hunk. An entry with `lines`, such as `{ "lines": [3, 42], "text": "…" }`, names several hunks that belong together: they become one group under the one text, and an entry may carry both `line` and `lines`. Entries that name the same hunk form one group with all their texts, in the order given. A hunk without a text of its own joins the next hunk of its file that has one, and the text then sits above the first hunk of that run; hunks after the file's last text stay on their own. Adjacent hunks of a group share one diff block. When another group sits between two hunks of a group, the hunks keep their file order and the later one carries `Part of the note at line 3`, naming the first line of the group's first hunk rather than the line the agent gave (`old line 5` when that hunk only removes lines). A line that falls in no hunk, or in a file whose hunks are not shown, is listed in the overview as `Hunk lines without a hunk`, and a path that did not change counts as `Explained but unchanged`.

`focus` is optional and maps a path to the reason it needs a closer look. A file to check closely gets a flag in its card and in the file tree, a warm row with the reason under its header and a row in the overview's `Review focus` box that jumps to it. The order of the files stays the agent's. Nothing is ever hidden or folded because of its weight: every file stays visible and reviewable, and the sidebar's `Only files to check closely` switch (off by default) only narrows the tree. The weight is the agent's judgement, so use `focus` rarely and always with a reason.

In the summary, a group's `why`, a `focus` reason and a file's line, `src/Cache.php:42` or `src/Cache.php:42-48` names lines of a changed file, numbered as in the new file. The reference becomes a button: hovering it or focusing it with the keyboard shows the code around those lines from the diff (`Esc` closes it), a click goes to the file's card. A line outside the diff says so instead of showing code. Other text, and paths that did not change, stays text.

The walkthrough is written to `changes.md` in the git directory, so it is never committed, and deleted once the reviewer decides. Unlike a Markdown review, no files next to it are served. It opens laid out like a pull request, the header naming what is compared (`feature/x → main` or `main · uncommitted`) and how many files and lines changed: the changed files as a folder tree on the left, the agent's overview with the proposed commit message, and one card per file with the agent's line and the diff with old and new line numbers. With `--base`, the overview also lists the branch's commits with short sha and subject, so a note can ask to reword, split or squash one. `Mark as reviewed` in a card's header, or `Mark file as reviewed` in the sidebar, folds the card to its explanation, `J` and `K` move to the next and previous file. Under its header, a card of a JavaScript, TypeScript, PHP, Python, Go or Java file lists `Changed symbols`: the functions, methods, classes, interfaces, types and enums that were added (`+`), removed (`−`), changed (`±`, with `signature` when the header changed), renamed or moved (`→`, with `edited` when the code changed as well), or changed without a change of code: only reformatted or only its comments (`≈`). A symbol only counts as reformatted when its code is the same tree, so a statement moved out of a block or a line break that changes where a statement ends is a change. They are found by parsing the old and the new version of the file, not taken from the agent, and a click goes to the first changed line of the symbol. Members of a new or removed class are counted on the class, the row stops at 40 entries, and the sidebar does not list symbols. Parsing stops after 3 seconds: the files not yet parsed have no row. Parsing uses the optional dependency `@vscode/tree-sitter-wasm`, which runs as WebAssembly on this machine; without it the row is left out. A click on a line number in a diff marks that line, like selecting its text with the mouse. Diffs carry muted syntax colours for the file's language, a removed line paired with an added one marks the words that changed, and a hunk header names the function or class git finds around it in bold, with the line range stepped back. The sidebar widens to the longest path while the main area keeps room, and a width dragged at its edge is kept instead. `Whole file` in a card shows the file with all its lines as context, to read; notes stay on the hunks. The card of an added or modified markdown file (`.md`, `.markdown`, `.mdown`, `.mkd`) switches between `Diff`, `Read` and `Changes`, or cycles with `P` for the current file. Read renders the file as it is now, as Markdown mode does, and a note there names the line of the new file like a note on a diff line (`new Lines 14-15 in docs/usage.md`). Changes renders the same file compared block by block with the file as it was: added, changed and removed blocks carry `+`, `±` and `−`, the old version of a changed block sits above its new one, and runs of three or more unchanged blocks fold into an `n unchanged blocks` button, with one block of context around each change. A changed file whose blocks all match, such as one that only gained a trailing newline, folds into a single `n unchanged blocks` button. A note on a removed block or on the old version of a changed one names the line of the old file (`old Line 9 in docs/usage.md`), any other note the new one. Diagram fences stay code, so no file content goes to a render server. Images and links by URL work as in Markdown mode. Images with a relative path do not load and links to other files offer no `Open`, since a walkthrough serves no files next to it. The view picked for a file becomes the default of the next walkthrough. A deleted file has no switch, and a file that cannot be loaded stays on Diff and says so. Files without a line in `files` are marked as not explained, explanations and `focus` entries for paths that did not change are listed as `Explained but unchanged`. A renamed file is one card with status `R`, its heading naming the old path, and shows hunks only when its content changed; otherwise it says `not shown: content unchanged`. git finds renames of staged and committed files, and a move that was not staged counts as a rename when the content is identical. Lock files, files marked `linguist-generated` in `.gitattributes`, binary files, files over 256 KB before or after the change, files with more than 1000 changed lines and diffs over 512 KB show their counts instead of their hunks, and so does everything past 500 files, 20,000 changed lines or about 1.5 MB of hunks, in path order. The file that crosses the line limit is still shown. Untracked files whose name suggests a secret (`.env.local`, `*.pem`, `id_rsa`, `*credentials*`) are listed without their content; templates such as `.env.example` are shown. git runs without a shell and with external diffs, textconv, fsmonitor and signature checks switched off; clean filters from `.gitattributes` still run, as for `git status`. With nothing to review, it prints `NO CHANGES:` and exits `0`. At the decision it reads the changes again: if they moved while the review was open, the output starts with `CHANGED DURING REVIEW:`, and explanations for paths that are not part of the changes get a `NOTE:` line.

The sidebar's `Changes | All files` switch swaps the changed files for every file git knows in the working tree, tracked or untracked and not ignored, as a folder tree. The list is fetched again each time `All files` is chosen and stops at 20,000 files, which the sidebar says. A click opens the file in place of the walkthrough with its line numbers, read only: `Back to changes` (focus returns to the file's row in the tree), the overview, any changed file, `J` and `K`, a note in the panel or the `Changes` switch lead back, and the notes made so far stay. Files the walkthrough does not read are listed with the reason next to their name and are not shown: lock files, files whose name suggests a secret (tracked ones too), binary files, files over 256 KB, symbolic links, files removed from the working tree, files that are not regular files and files that a link in the path leads out of the repository. Only a file of that list can be read, by its exact path.

### Focus mode

`Focus` above the walkthrough, or `F`, shows one step at a time instead of the whole page: first the overview, then one step per group of hunks with the agent's text on it, then a closing step. The steps of a file follow the first hunk of each group, so a group with hunks at lines 3 and 42 comes before the hunk at line 20; where a step skips hunks of another step, a row such as `1 hunk in step 3` takes their place and opens that step. The file's line from `files` sits on the file's first step and on every step whose hunks have no text in `hunks`, the first step of a chapter shows its title and `why`, and the first step of a file its `Check closely` reason. `Changed symbols` stands on every step of a file, in the same order, and frames the symbols with a line in the step's hunks; the `ⓘ` beside it explains the row. A file whose hunks are not shown is one step. The steps follow the walkthrough's order and the sidebar's filter: `Only files to check closely` and the filter text narrow them, a reviewed file stays in them with its check. `←` and `→`, the `Previous` and `Next` buttons above the dock and the segments of the progress bar move between steps, a click on a file in the tree, `J` and `K` open the first step of a file the filter shows, a note card in the panel or a thread of the last round the step that shows it. The search finds only what the step shows. `R` marks the file of the step as reviewed and moves on; nothing is marked by paging alone. A short step sits in the middle of the canvas. The closing step counts the reviewed files and the notes, lists the files not reviewed yet and holds the decision. `Default` or `F` brings back the whole page at the step that was open, and the choice is kept for the next walkthrough. Notes work in focus mode as on the page and go out the same way. Focus mode needs `Preview` and the `Changes` side of the sidebar.

A note on a diff line names the changed file and the line in it, `new` for the code after the change and `old` for removed code: `## 1. Text (new Lines 43-49 in src/Foo.php) [#a3f19c2e]`. A note on the explanation names its line in the walkthrough.

In Claude Code, `/annotaitr:changes [base]` runs the whole loop: the agent writes the explanation, opens the walkthrough, commits with the proposed message after Approve and presents again after Send feedback.
