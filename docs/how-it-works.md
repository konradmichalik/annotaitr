# How it works

Every review follows the same loop: the CLI opens a target in the browser and blocks, a person marks it up, and the markup becomes feedback text the agent can act on without coordinates or line numbers typed by hand.

```text
agent runs annotaitr <target>  →  browser opens  →  you mark it up and decide
        ↑                                                      ↓
agent applies the feedback  ←  decision printed to stdout  ←  submit
```

| Mode | Targets | The agent receives |
|------|---------|--------------------|
| Image | image, captured URL, clipboard, video, GIF, PDF | numbered notes with position, plus the annotated image |
| Markdown | Markdown, plain text, config and data files | one block per note with line reference and requested change |

Every note has a number it keeps for the whole round and one of two kinds: a comment, or a removal. A comment's text says what it wants.

## Image mode

Draw a box, arrow, freehand or highlighter mark, or drop a numbered pin, each with an optional comment. An arrow can switch to a dimension-line style (ticks instead of an arrowhead) to mark distance or spacing.

On submit:

- The marks are baked into a copy of the image, each number on the colour its number takes (four colours, round and round), with a legend such as `3. Pin` or `3. Remove · Pin`. The copy is written to a fresh temp directory and its path goes to the agent.
- Next to it, each note (or group of notes close together) gets a crop of the marked area at full resolution, cut from the marked-up copy, so other marks stay visible. Comments and crops covering more than half the image are skipped. The overview stays one file and the crops carry the detail an agent loses when it scales a large image down.
- The feedback lists each note with a plain-language position (for example "top right, ~15% from top") and flags notes placed too close for that label to tell them apart.

### Captured pages

The capture also records a map of the page's visible elements (box, tag, role, accessible name, media file, short selector, dev-build source), measured in the same pixel space as the screenshot. Fixed-position elements are left out because a full-page screenshot moves them.

- **Matching**: a pin or arrow tip matches the smallest element under it, a box or freehand mark the element it overlaps most. Landmarks and plain panels only count when nothing more specific is near, and an unnamed panel is named after its first heading, such as `div (heading "Pricing")`.
- **Output**: each note gets an `Element:` line, for example `Element: img "Team photo" ("team.jpg") · #hero img`. Page text is capped, quoted and labelled as page content.
- **Source component**: in a dev build, the same evaluate reads the debug fields React, Vue, Svelte and Angular put on DOM nodes, and the line names the component and file, such as `<SubmitButton> src/Button.jsx:6`. A React 19 stack frame is mapped through the script's source map, fetched only from the page's origin within a cap on scripts, bytes and time. The page can fake these fields, so the name must look like an identifier, and a path is printed only when it matches a space-free pattern and names an existing file inside the working directory, relative to it.
- **While annotating**: the **Element** tool outlines the element under the pointer like a DevTools inspector, and a click selects it as its own annotation (`Selected element`). For other tools, the comment box and sidebar name the matched element. The client fetches the map from `/api/elements` and runs a copy of the matching that a test keeps identical to the server's.
- **Fallback**: if collecting the map fails, the capture still works and the feedback has no element lines. Local images, clipboard images and recordings have no DOM, so their output is unchanged.

**Capture again**: the viewport button reruns the capture with a new viewport, section or delay and swaps the screenshot and element map in the open tab while the CLI keeps waiting. A section captures only the visible viewport, so fixed headers appear where the reviewer sees them. Annotations are discarded, because their coordinates belong to the old layout.

### Videos and GIFs

A recording is image mode on a timeline. The server never decodes it: it streams the file with range requests and the browser plays it. Each note has a `time` (a span also an `endTime`), and geometry is in the video's own pixels.

On submit the browser asks the server which frames are needed (`POST /api/frame-plan`), seeks a hidden player to each time and uploads the frames as PNGs (`PUT /api/frames`). The server bakes the marks into them, lays out a strip per span and an overview, and prints feedback in time order that points at those files. Agents read images, not video, so the frames are the deliverable.

### PDFs

A PDF is image mode on a list of pages.

- **Rendering**: pdf.js runs in a worker thread, so a slow or hostile page never stalls the server. Every render has a timeout, after which the worker is replaced. Pages render on first request at 2000 px on the longer side, which is also the space annotation geometry lives in.
- **Position memory**: `/api/meta` carries a content hash, and the client remembers the page shown for it in a cookie. A reload returns to that page, a regenerated PDF starts at the first.
- **Output**: feedback is grouped by page, general comments last, and numbers run across the whole document. Each annotated page is baked into its own image and laid out in an overview. With `--source`, the feedback names the file to edit and warns when it is newer than the PDF.
- **Text layer**: the worker reports every text run and link, and the server merges them into lines and blocks. A block with a clearly larger font is a heading. The result feeds the same element matcher as a captured page, and the feedback quotes the matched text as untrusted content.
- **Text selection**: the Text tool snaps to words, selects everything between the two words you dragged across, and the feedback prints it as a `Quote:` line.

### Copying and saving

The More actions menu (⋮) copies or saves the annotated image as the agent gets it, and copies the feedback as Markdown without the temp-file path. Neither decides anything: the CLI keeps waiting. Recordings offer only the JSON export, since they have no single image.

## Markdown mode

Select text to see the selection bar:

| Action | Key | Effect |
|--------|-----|--------|
| Comment | any printable key, or `Ctrl/Cmd+K` | highlight text and type what you mean: a change, an addition or a question |
| Remove | `⌫` or `Ctrl/Cmd+D` | mark text as struck through |
| Quick label | `Alt+1` to `Alt+0` | categorize a selection instantly |
| Comment at a position | `Alt+click` | place the cursor to comment there |
| Global comment | | general feedback not tied to a selection |

Images, Mermaid, PlantUML and Kroki diagrams can be commented on or marked for deletion like text.

On submit, each note becomes a Markdown block headed by its number, `Remove ·` for a removal, and naming the lines, such as `## 3. Text (Line 7)`. A multi-file session groups blocks by file and numbers across all files.

### Changes walkthrough

`annotaitr changes` is Markdown mode on a document it writes itself (see [the guide](usage/markdown.md#presenting-changes-before-a-commit)).

- **Source**: the hunks always come from git, the agent's `--explain` file only adds text around them. git runs without a shell and with external diffs, textconv and fsmonitor switched off. File sizes and line counts are checked before a diff is read, so a huge file is listed with its counts instead of being loaded. A diff over 512 KB is only dropped after git has produced it.
- **Document**: the walkthrough is written to `changes.md` in the git directory, never committed, and deleted after the decision. The client lays it out as an overview, a file tree and one card per file. `Whole file` asks `/api/changes/full` for the diff of that one file with all of it as context.
- **Output**: a note on a diff line is mapped back to the file and to its `new` or `old` line, such as `## 1. Text (new Lines 43-49 in src/Foo.php)`.
- **At the decision**: the CLI takes a cheap fingerprint of the changes again, without reading a diff. If it moved while the review was open, the output starts with `CHANGED DURING REVIEW:`, so the agent knows the notes may point at code that changed since.

## Decisions

The decision dialog offers two approvals. **Approve** discards the notes after one confirmation. **Approve with notes** accepts the target as-is and passes the notes along as context, not as change requests.

## The review loop

The CLI blocks until a decision is made, prints it to stdout and exits (see [exit codes](usage.md#output-and-exit-codes)). With an [agent language](usage.md#agent-language) set, the output ends with `Reply in <language>.`, the one way the setting reaches the agent's replies. The agent applies the changes and reopens the annotator on the same target. Markdown mode's `--feedback-notes` shows what changed since the last submission.

A tab that stops answering its heartbeat resolves the decision as disconnected instead of hanging the CLI. `Ctrl+C` resolves it as aborted, never as an implicit approval.

### Handles and numbers

- **Handle**: each note carries a short handle such as `[#a3f19c2e]`, the first group of its UUID. It stays fixed for as long as the note exists, including across a JSON export and re-import or a restored draft. The annotator does not display it, so agents pair each handle with a few words naming the passage when they report back.
- **Number**: stored with the note when it is made. Deleting a note never renumbers the others, and the same number shows on the canvas, the card, the rendered image and in the output. A new round starts at 1. Data saved before numbers and intents existed gets them on load.

### Sessions and replies

Every mode keeps a session across rounds: image mode per image, URL, video or PDF, markdown mode per set of files, `annotaitr changes` per repository, branch and comparison. Each decision with marks is written to a session file, and the feedback ends with a `Session:` line. The agent answers each handle with `annotaitr reply --status ...` (see [review sessions](usage/sessions.md)).

- Reopening the same target within 24 hours starts the next round. A clipboard image has no identity to find and continues only with `--session <id>`.
- In image mode the next round shows the previous marks and the agent's replies in a layer that a "Previous round" toggle hides. In markdown mode they are listed in the panel's **Replies** tab and underlined dashed in the preview. The reviewer can answer a thread there, and the reply travels with the next decision.
- The feedback lists new marks first, then a "Replies to round N" section. Answered threads continue on the same handle.
- Approving while the agent's questions are unanswered asks for confirmation first.
- Marks whose position no longer matches, for example after a re-capture, are drawn as ghosts.
- A Markdown note is found again by its quoted text, never by its block id: unchanged file (exact), the quote in exactly one place (moved), or else listed as no longer in the document (orphan). No fuzzy matching, a confident wrong place is worse than none.

## See also

[The `annotaitr` CLI](usage.md): flags, environment variables and the mode-detection rules.
