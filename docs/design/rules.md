# Design rules

These rules are binding for every change to the annotaitr UI: both clients, the done page and the settings. When a change needs to break one, change the rule here first, in the same pull request, and say why.

The screens these rules produce are listed in [screens.md](screens.md). The tokens live in `client/shared/styles/tokens.css`. `client/shared/styles/base.css` still maps the older variable names (`--bg`, `--text`, `--primary` and so on) onto them until each screen uses the tokens directly.

## Principles

1. **Ink for the tool, colour for the feedback.** The chrome is ink and greys. Every colour on screen is an annotation or a status.
2. **Mark and type.** A note is a comment or a removal, nothing to choose before typing. What a comment asks for is in its words. The kind is icon and word, never colour: the colour only tells notes apart.
3. **One number, two places.** A mark on the canvas and its card in the panel share number, colour and focus.
4. **One exit, clearly named.** One split button whose default follows the state. Before anything is sent, the reviewer sees what goes out.
5. **Keyboard first.** Every tool has a letter, every drag has a click alternative, every focus stays visible.

## Colour

All colours come from tokens in `client/shared/styles/tokens.css`, with a light and a dark value. No literal colours in components.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--canvas` | `#eef0f3` | `#0f1114` | Work area behind the target, with a 20px dot grid |
| `--surface` | `#fbfbfc` | `#121418` | Header, panel, status bar |
| `--surface-sunken` | `#f6f7f9` | `#121418` | Page strip, table of contents, settings navigation |
| `--card` | `#ffffff` | `#16191e` | Cards, popovers, dock |
| `--ink` | `#16181d` | `#eceef2` | Text, primary button, selected tool |
| `--ink-muted` | `#5a6170` | `#a3a9b5` | Secondary text, meta, status bar |
| `--line` | `#e2e5ea` | `#22262d` | Separators and card outlines only |
| `--line-control` | `#8a909c` | `#6b7280` | Boundaries of inputs, selects and toggles |
| `--focus` | `#2f55c8` | `#8fb0ff` | Focus ring, selected card, link |

- **The primary button is ink.** Light theme: ink fill, white text. Dark theme: light fill, ink text. No green or orange decision buttons.
- **`--line` is decoration, `--line-control` is a boundary.** A field outlined with `--line` fails WCAG 1.4.11.
- **Status colours differ from ink in lightness, not only in hue.**

### Marks

A note takes the colour at its number, round and round, so neighbouring notes differ. The colour never says what a note asks for.

| Note number | Token | Mark | Number on mark |
| --- | --- | --- | --- |
| 1, 5, 9 | `--mark-1` | `#c04a00` | white |
| 2, 6, 10 | `--mark-2` | `#e69f00` | ink |
| 3, 7, 11 | `--mark-3` | `#0072b2` | white |
| 4, 8, 12 | `--mark-4` | `#a8457e` | white |
| Earlier round | `--intent-earlier-mark` | dashed `#5a6170` outline, never filled | ink |

| Kind | Icon | Word |
| --- | --- | --- |
| Comment | Pen | Comment |
| Remove | Minus | Remove, and the text is struck through |

- Four colours, no more: further hues would collide with the status colours, the syntax colours and the diff colours. The palette is derived from Okabe-Ito and stays distinct under protanopia and deuteranopia. White numbers hold at least 4.98:1 on the mark colours.
- **Marks follow the image, not the theme.** The marks on the canvas use the same colours in light and dark theme, because the image under them does not change.
- A mark gets a soft 1px light halo (`rgba(255,255,255,0.6)`) that only shows where the image under it is dark. No hard dark outline.
- The ink colour of a shape is a separate, optional style for visibility on busy images. It never replaces the number's colour: the number badge keeps it. New marks have no ink unless one is fixed in the dock (`Automatic colour` is the default).
- Notes on a whole block (diagram, image, formula) in markdown are still tinted by their type from `base.css`, with the `--intent-*` tokens. Moving them to the marks is open.

### Changes and code

Changes and code modes add tokens for diff lines and syntax. They switch with the theme, unlike the marks, because the code is rendered by the chrome. The dark values are proposals: no dark board for these modes exists yet, so they are checked against 4.5:1 when the tokens land.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--diff-add` | `#eaf6ee` | `#12261a` | Added line |
| `--diff-add-gutter` | `#d7eedf` | `#183420` | Line numbers of an added line |
| `--diff-add-word` | `#bfe5cb` | `#1f4a2b` | Changed words inside an added line |
| `--diff-add-text` | `#1a6a35` | `#7fd39a` | `+` sign, added line numbers, `+8` counts |
| `--diff-del` | `#fcecec` | `#2a1416` | Removed line |
| `--diff-del-gutter` | `#f6d6d6` | `#3a1a1d` | Line numbers of a removed line |
| `--diff-del-word` | `#f0bcbc` | `#5a2328` | Changed words inside a removed line |
| `--diff-del-text` | `#a32626` | `#ff9a9a` | `−` sign, removed line numbers, `−2` counts |
| `--syntax-keyword` | `#6a3fb5` | `#c4a5ff` | Keywords |
| `--syntax-type` | `#00727a` | `#6fd6dc` | Class and type names |
| `--syntax-string` | `#2f6b1f` | `#9fd88a` | Strings |
| `--syntax-comment` | `#6b7280` | `#8b93a1` | Comments, in italics |

- Added and removed differ by the sign column and by which line number column is filled, never by colour alone. Line references in cards carry the side: `+L43` for the new file, `−L43` for the old one.
- A line with a note gets a wash of its mark colour (7 to 10% alpha) behind the code, and the mark sits in the gutter. Diff colours stay below the wash, so the mark stays readable on added and removed lines.
- Syntax colours stay muted. They never reuse a mark colour.

## Typography

| Role | Font | Size and weight |
| --- | --- | --- |
| Done page title | Geist | 20px, 600 |
| Dialog and section titles | Geist | 15px, 600 |
| Body, cards, buttons | Geist | 13px, 400 or 500 |
| Meta, labels, status bar | Geist | 12px |
| Paths, selectors, timecodes, keys | Geist Mono | 11 to 12.5px |

- **12px is the minimum** for text. Key caps may use 11px Geist Mono.
- Numbers that change or line up (counts, timecodes, page numbers, zoom) use tabular digits.
- No uppercase badges. A kind is a word with an icon, in sentence case.
- The target keeps its own fonts. The markdown preview may use a reading face, the chrome never does.
- Geist and Geist Mono ship inside the single-file bundle (OFL). No font CDN: no request leaves localhost.

## Spacing, radii, elevation

| Element | Value |
| --- | --- |
| Spacing scale | 4, 8, 12, 16, 24, 32px |
| Radius | 6px controls, 10px cards, 12px popovers (composer, thread), 14px dock and dialogs; `--radius-full` for pills and round badges, `--radius-sm` (4px) only for marks inside text such as inline code and search hits |
| Elevation e1 | Panels: `0 1px 2px rgb(22 24 29 / 6%)` |
| Elevation e2 | Dock, popovers: `0 2px 4px rgb(22 24 29 / 6%), 0 12px 32px rgb(22 24 29 / 12%)` |

Radii and spacing in the CSS come from these tokens (`--radius-*`, `--space-*`). Values off the scale (a 6px gap, a 0.375rem padding) remain where moving them would shift the layout; new rules use the scale.

## Layout

| Element | Value |
| --- | --- |
| Header height | 52px |
| Status bar height | 30px |
| Feedback panel width | 340px |
| Page strip width | 96px (thumbnails 60px) |
| Table of contents width | 220px |
| Files sidebar (changes, code, diff) | 260px |
| Code gutter | 30px mark column, 40px line numbers; 20px line height |
| Dock tool | 40px square |
| Header icon button | 32px square |
| Pin on the canvas | 24px, 32px hit area |
| Mark in the code gutter | 20px, the gutter `+` button 24px |

### Header

Left to right, the same in every mode:

1. Logo and wordmark.
2. Source chip with icon: `PDF`, `Image`, `Clipboard`, `URL`, `Video`, `Markdown`, `Changes`, `Code`, and `Text` for a plain-text file in markdown mode.
3. Target in Geist Mono (a path, or `branch → base` for changes), then one line of facts (pages, size, duration, file position, file count) and the round chip when there is an earlier round. The round chip is neutral in every mode: outline, `--focus` dot, `Round n`. Never filled with ink, which belongs to the primary button.
4. Shortcuts and settings as icon buttons.
5. The origin indicator, then the decision split button.
6. The feedback panel toggle at the far right behind a divider, mirroring the toggle of the left sidebar.

### Origin indicator

The header always says who is waiting for the decision. It comes from `--origin`.

| Origin | Text |
| --- | --- |
| `claude-code` | Claude Code is waiting |
| `opencode` | OpenCode is waiting |
| `vibe` | Mistral Vibe is waiting |
| `gemini` | Gemini CLI is waiting |
| `cli` | Terminal is waiting |

A status dot plus the words, never the dot alone. The tooltip names the caller (`Started from Claude Code`) and says the decision is printed back to that session. It does not name the slash command: the client never receives it, and the caller is what the reviewer needs to know.

### Canvas

- **Dock:** tools float at the bottom centre of the work area. Groups are separated by a hairline: select tools, drawing tools, pin, then ink colour and undo. A mode shows only the tools that work in it.
- **Floating controls:** zoom at the top right in every mode except changes and code, which reflow instead of zooming. PDF adds page navigation, web capture adds the capture control at the top left. View options such as the diff layout sit above the content, never in the dock.
- **Status bar:** left, what the active tool does and its keys. Right, the facts about the target.

### Feedback panel

- Title `Feedback`, then a two-way switch: `This round · n` and `Replies · n` (image, PDF, web, video, changes) or `This file · n` and `All files · n` (Markdown, code). Markdown with several files and an earlier round shows all three: `This file · n`, `All files · n`, `Replies · n`. The switch only shows when a side beyond the first can hold something: an earlier round, or more than one file. An empty `Replies · 0` tab would only be a dead end.
- In Markdown and changes, a thread from the Replies tab opens in place below its card, the canvas has no popover for it. Its earlier text is underlined dashed in `--intent-earlier-mark`; clicking the card scrolls to it. Threads whose text is gone list last under `No longer in the document` with their original quote.
- With two or more numbered notes the header shows `‹ 2 of 5 ›` between the title and the menu: previous and next note, keys `Shift+N` and `N`. The buttons stop at the first and the last note and are marked disabled there with `aria-disabled` and stay focusable, the counter is a polite live region and reads `5 notes` while none is selected. Stepping selects the note like a click on its mark and never opens its comment box.
- One card per note: number on its mark colour, the kind as icon and word, location (page, selector, timecode or line), then the quote and the comment.
- A note restored from a draft whose text is gone from the edited file shows a dashed `Unanchored` pill in place of its location, like the `Not explained` pill, and is part of the card's accessible name together with its hint `text no longer in the file` (also the pill's tooltip). It lists after the anchored notes, has no highlight and offers delete but no edit.
- Card actions are visible on hover and on `:focus-within`, never on hover only.
- The general comment is a collapsed row `+ General comment` (key `G`) at the bottom. It opens into a field on click. Once written, the row reads `Edit general comment` and does not repeat the text.
- A written general comment is also a card at the top of the list: no number, the neutral word `General` with a comment icon, the full text wrapped, and the same hover and `:focus-within` actions. Edit opens the row's field, delete removes the comment. Its accessible name is `General comment`. It counts as content for the empty state and as one entry in the `This round`, `This file` and `All files` counts, like the header count. While its editor is open the card keeps the saved text until the draft is saved. In Markdown it belongs to the active file; a draft is dropped when the file changes.
- Empty panel: one sentence on what a note becomes, the three main tool keys, and that the main button reads Approve until the first note exists.

## Modes

| Mode | Tools | Floating controls | Card location |
| --- | --- | --- | --- |
| PDF | Select, Element, Text, Box, Arrow, Freehand, Highlighter, Pin | Page navigation, zoom | Page and shape |
| Image, clipboard | Select, Box, Arrow, Freehand, Highlighter, Pin | Zoom | Shape and coarse position |
| Web capture | Select, Element, Box, Arrow, Freehand, Highlighter, Pin | Capture control, zoom | Selector and element text |
| Video, GIF | Select, Box, Arrow, Freehand, Pin | Zoom | Timecode or span |
| Markdown | Select text, Pinpoint, Preview and Source switch | none | Section and line |
| Changes | Select text, Lines | none | File and line on the new or old side (`+L43`, `−L43`), or `Overview` |
| Code (deferred) | Select text, Lines | none | Line or line range (`L35–37`, `after L55`) |
| Diff, later rounds (deferred) | Select text, Lines | Compare switch above the files | Line on the new or old side (`+L43`, `−L43`) |

- **PDF:** the page strip shows a count badge on pages with notes and a dashed dot on pages with replies from an earlier round.
- **Web capture:** the capture control is collapsed to `Desktop · 1440 ▾` plus an icon button `Capture again`. Viewport and delay live in its popover. The Element tool labels the hovered element with its selector and size. `Tab` walks the element tree, `↑` selects the parent. The DOM map has no parent links, so the tree is the map in document order and the parent is the smallest element whose box holds the current one. The walk runs while the canvas has keyboard focus; past the last element `Tab` leaves it. The panel's submit reads `Capture`, so it is not confused with the `Capture again` icon button.
- **Video:** the timeline sits under the work area with two lanes. `Notes` holds point notes, `Spans` holds ranges. Notes closer than a marker width merge into a cluster chip that shows both colours and the count, and opens a list on click or `Enter`. The list opens above the lanes and never covers the transport controls. Overlapping spans each get their own row. A playhead line runs across both lanes. Marks from the earlier round sit on the same lanes, dashed and grey, and join a cluster like any note, listed with their round and status. Notes inside a cluster are reached through its list, which seeks to the note; they are dragged once they stand apart again. Spans are set with `I` and `O`, never only by dragging.
- **Markdown:** the left sidebar starts with `Files`: every file with its note count, a reviewed check or `not opened`, and `n of m reviewed`. Below it the contents of the active file with note counts per section, and `Mark file as reviewed` at the bottom. Selecting text opens a dark bar with Change, Add, Remove and Ask, keys `1` to `4`, then Label (`⌥1` to `0`) and Open, each with its key as a hint. `⌘K` (Change) and `⌘D` (Remove) still work. Add inserts text after the selection and is offered on text selections only; `⌥`-click inserts at any position. Any other key starts a Change comment with that key. The bar is ink, so it turns light in the dark theme like the primary button, and its focus ring uses the bar's text colour, because `--focus` does not reach 3:1 on ink.
- **Markdown, later rounds:** when a document changed since the reviewer's last round, a bar above the content (a view option, so not in the dock) holds the toggle `Changes since round n` (`aria-pressed`) and the counts `+n added · ±n changed · −n removed`. Pressed, the work area shows the document compared block by block with that round, read only, and the bar says `Read only. Turn it off to add notes.` Added and changed blocks get `+` and `±` in a sign column on `--diff-add`, removed blocks and the earlier version of a changed one `−` on `--diff-del`, struck through. Sign, `<ins>` and `<del>` and a visually hidden `Added since round n` (`Changed`, `Removed`) carry the change; the diff colours only support them. Earlier text has no heading role or anchor id, and nothing in the view offers to annotate. Unchanged blocks stay as they are, nothing folds. `Preview`, `Source` or the toggle return to an annotatable view, and so do undo, redo, search, a draft restore and opening another file. No toggle for plain text, an unchanged file or changes.
- **Changes, code and diff share one rule: keep them as simple as Markdown.** No folder notes, no per-file checkboxes, no whitespace toggle, no split view, no search in the header. Anything beyond lines, text, a code suggestion, the Read and Changes views of a markdown file and the symbol row of a card needs a rule here first.
- **Changes:** the agent presents its changes before a commit or pull request, and the reviewer annotates them. It looks like the files view of a pull request, with the agent's explanations added.
  - **What is compared:** by default the branch against its merge base with the default branch, working tree and untracked files included. That covers the review before a commit and the review before a pull request. The facts line in the header names it (`4 files · +26 −7 · working tree included`), the status bar names the base commit.
  - **The diff comes from git, never from the agent.** The agent only supplies text: a title and summary, the proposed commit message, one line per file and optionally one line per hunk. Agent text sits on `--surface-sunken` with the agent icon and starts with `Explained by <origin>` in the overview, so it never reads as code.
  - **Sidebar:** `Changed files` as a folder tree, single-child folders joined (`Domain/Repository`). Each file shows its status letter (`A`, `M`, `D`, `R`, named in its accessible label), its note count or a reviewed check. `Overview` sits on top with the overview's note count. A filter field, `n of m reviewed` and `Mark file as reviewed` as in Markdown. `J` and `K` move to the next and previous file.
  - **Overview:** the first card in the work area. Title, summary, with a base the branch's commits (short sha and subject, one per line), then `After approval` with the proposed commit message in Geist Mono, and how many files are explained. The summary, every commit and the commit message take notes like any text.
  - **Files:** one card per file in tree order, with path, `+n −n`, `Open full file` and a `Mark as reviewed` toggle in the header, then the agent's line for the file, then the hunks. A hunk line from the agent sits above its hunk, or above the first hunk of a group the agent named with `lines`; adjacent hunks of a group share one diff block, and a later, non-adjacent run of the group carries a muted `↑ Part of the note at line n` row on `--canvas`. In focus mode the hunks of other steps between a group's runs give way to a dashed row, `1 hunk in step 3`, a button that opens that step. A reviewed file collapses to its header and the agent's line.
  - **Groups:** when the explanation has groups, the file cards sit under a chapter title per group, with its reason as agent text and `n of m reviewed` rolled up from its files. Each file appears once, files in no group come last under `Everything else`. The file tree stays a tree.
  - **Agent text in a card** sits on a light `--focus` tint with the agent icon and its name as a label, so it never blends into the neutral greys of the diff.
  - **Review focus:** the agent may weight files. `Check closely` is a flag icon (in the card header and the tree) with the words `Check closely` in a warm row under the header and in the overview's `Review focus` box, tinted from `--status-warn`. Icon and words carry the meaning, the tint only supports it, and the tree names the weight in its accessible label. The agent's order of the files stays. There is no counterpart that tells the reviewer to look less closely. Nothing is hidden, folded or removed because of its weight, and no weight is derived by annotaitr itself: the agent sets it, the reviewer judges it. The sidebar switch `Only files to check closely` is off by default and narrows the tree only.
  - **Not explained:** a file the agent did not mention gets a dashed marker in the tree (named `not explained` for screen readers), a dashed `Not explained` pill and a dashed outline on its card, stays expanded, and says `<origin> did not mention this change`. The overview links to them. This is what keeps the presentation honest: every change shows up, explained or not.
  - **Read and Changes views:** the card of an added or modified markdown file (`.md`, `.markdown`, `.mdown`, `.mkd`) carries a `Diff`, `Read` and `Changes` switch in its header, next to `Whole file`: a group named `View` with three pressed buttons, as in the Markdown dock. Read renders the file as it is now, the way Markdown mode does, and takes notes on text like any rendered markdown. Such a note names the line of the new file, as a note on a diff line does (`new Line 14 in docs/usage.md`). `Whole file` hides while Read or Changes is shown. Diagrams stay code in both, so no file content goes to a render server. The pick holds for that file and becomes the default for the next walkthrough, once the file has loaded. `P` cycles the current file through the three. A deleted file and a file without a diff have no switch; a file too large to load stays on Diff and says so in a status line.
  - **Changes view:** the same rendering, compared block by block with the file as it was, marked like the changes since an earlier round in Markdown: `+` added, `±` changed, `−` removed in a sign column, `<ins>` and `<del>`, the old version of a changed block above its new one, and a visually hidden `Added:`, `Removed:`, `Changed, before:`, `Now:`. Old headings have no heading role or anchor id. Unchanged runs fold, keeping one block of context on each side of a change: three or more blocks become one full-width `n unchanged blocks` button with `aria-expanded` that opens them in place; a run holding a note never folds. Unlike the earlier round's view, Changes takes notes: a note on a current block names its new line, a note on a removed block or the old version of a changed one its old line (`old Line 9 in docs/usage.md`, `old L9` on the card). Read and Changes share every element, so a note made in one shows in the other when its block does; a note on the old file switches the card to Changes when it is opened from the panel.
  - **Symbols:** under the header of a card whose language annotaitr can parse, a row `Changed symbols` lists the declarations that changed. They are found by parsing the old and the new file, never taken from the agent, so the row carries no agent icon. Each entry is a button written as a sign and words, never by colour alone: `+ method key in Cache`, `± function f`, `− function gone`, `→ function a renamed to b`, `→ method calc moved from A to B, edited`, `≈ function f, formatting only`, `≈ function f, comments only`. Only the same code tree counts as formatting, so a statement dedented out of a block is `±`. `±` adds `signature` when the header changed. A click moves to the first changed line of the symbol (the removed lines for `−`) and focuses it. Members of a new or removed class are counted on the class (`class A, 3 members`) instead of listed, the row stops at 40 entries and says `and n more`, and a symbol with no changed line in the hunks only names itself. After 3 seconds of parsing the files not yet parsed get no row. The row hides and reorders nothing, and it is absent for other languages, for files whose hunks are not shown and when the optional parser is not installed. The sidebar does not list symbols. The row sits on `--surface`, 12px text, buttons at least 24px high. A 24px `ⓘ` button beside the label explains the row in a tooltip on hover and keyboard focus, closed by `Esc`. In focus mode the row stands on every step of the file in the same order, and the symbols with a line in the step's hunks carry a 2px `--ink` frame, bold text and `, in this step` at the end of their accessible name, so the mark never hangs on colour alone.
  - **Rounds:** round 1 has no panel switch. A later round shows `This round` and `Replies` and follows the diff rules below.
- **Code (deferred):** the left sidebar is `Files` as in Markdown, shown as a folder tree with a filter field. A file shows its note count, a reviewed check or `not opened`; a folder shows its file count. `n of m reviewed` sits at the top, `Mark file as reviewed` at the bottom. The file view shows one file with folded regions (`Lines 1 to 27 folded`) that open on click. `Lines` (`L`) comments on lines: click a line number, `Shift`+click or drag over the numbers to extend; hovering a line shows a `+` button in the gutter. `Select text` (`V`) comments on a selection inside a line, which is underlined in the intent colour. Remove strikes the lines through, Add shows a `+` marker after the line.
- **Diff, later rounds (deferred):** this becomes round 2 and later of Changes. One unified diff of all changed files, each file collapsible with its path, `+n −n` and `Open full file`, which opens it in code mode. Hunks show their header and open hidden context on click. Above the files, one switch: `Since round n` and `Whole branch`, each with its file count. The sidebar lists the changed files in the agent's order with its one-line summary per file, and names the files unchanged since the last round. The agent may add one line per hunk explaining it (`Claude Code: …, for your note 3`). A note from the earlier round sits in the gutter of the line it was on, grey and dashed, and its thread opens below that line.

## Notes

- Numbers are stable for the whole round. Deleting a note never renumbers the others, or the agent's references break. The output lists notes by position, so their numbers need not ascend. The next round starts at 1.
- The general comment has no number and no kind.
- Selecting a mark selects its card and scrolls it into view, and the other way round.
- Marks from an earlier round are grey and dashed so they never compete with new notes.

### Composer

- **Text first.** The popover opens with the text field focused, placeholder `Add a comment…`. Nothing sits above it.
- One footer row: `Remove ⌫`, a palette icon for ink and stroke, `Cancel` as text and `Add ⌘↵` as the only filled button. In changes and code the palette icon is replaced by `Suggest code`, which opens a suggestion block below the field: the selected lines as `−`, the reviewer's version as `+`. The block can be removed again and never sits above the field.
- In changes and code the composer opens inline, below the last selected line, so the code above stays visible.
- Every mark starts as a comment, pins included. `Remove ⌫` saves a removal at once, and `⌫` does the same in a field nothing was typed into. Text that was typed and then deleted never removes. A saved note keeps its kind. A markdown insertion has no `Remove`, it is a comment at a position.
- The focused popover border is the focus indicator: 1.5px `--focus` plus a soft ring while focus is inside. The field itself has no outline. Buttons inside keep the 2px ring.
- A voice note, where available, is its own microphone button next to the palette, not behind it: closing the palette must not stop a recording.
- A draft survives a click outside in every mode. A draft is typed text that differs from what the composer opened with, or a changed ink or stroke. An untouched composer closes on a click outside, and a mark drawn just before goes with it. `Esc` and `Cancel` discard.
- Both clients use the shared shell in `client/shared/components/Composer.jsx`. The markdown composer keeps `@` file suggestions and an expand button in the footer. It has no drag handle, because nothing may sit above the field.
- The popover is `role="dialog"`. The field gets its accessible name from a visually hidden heading (`Note 3, box`). This is the only place a field goes without a visible label.

### Threads

- A thread from an earlier round shows the reviewer's note, the agent's reply and the reviewer's pending reply in order.
- Agent status is a chip with icon and word: Applied, Partial, Declined, Deferred, Question, No reply. Never colour alone.
- A pending reply is dashed and says `Pending, sent with your decision`.
- In Markdown and changes a thread opens in place below its card in the `Replies` tab, with its number, status chip and `Reply`; its earlier text is underlined dashed in the document. Opening it inline below its diff line, with `Mark resolved`, belongs to the deferred later rounds of changes (see Diff, later rounds).

## Decision

- The split button's main action follows the state: `Approve` with no notes, `Send feedback n` with notes. The chevron opens the decision dialog. While the agent waits for answers to its questions, the main action opens the dialog first, with that option selected and the open questions listed.
- The dialog offers three options with one sentence each: Send feedback, Approve with notes, Approve. It shows the note count by kind, an optional summary for the agent and how many pending replies go out.
- Choosing Approve while notes exist asks once before discarding them.
- In Changes the decision gates the agent's next step: Approve lets it commit or open the pull request with the proposed message, Approve with notes does the same and passes the notes on as context, Send feedback asks it to revise and present again. The dialog says this in its one sentence per option.
- `⌘⇧↵` opens the decision from anywhere. `⌘↵` only saves a note or submits the open dialog, so a composer can never send the review by accident.

## Done page

| Outcome | Shows | Closes |
| --- | --- | --- |
| Send feedback | `Sent to <origin>`, counts, the first notes and `+ n more` | after the configured delay, with `Keep open` |
| Approve | Check, `Approved`, the target name | after the configured delay, with `Keep open` |
| Approve with notes | The notes in a dashed box, labelled as context | after the configured delay, with `Keep open` |
| Session gone | `<origin> stopped waiting`, notes not delivered, Copy as Markdown, Save annotated image, Export JSON | never on its own |

The countdown is one line with a progress bar. No duplicated close hints.

Session gone builds its exports in the browser, since the server has stopped: the Markdown is a short list of the notes rather than the agent's output, and the image is drawn from the picture last shown with its marks.

## Settings

- Sections in a left column: General, Markdown, Shortcuts, About. Changes apply immediately. The footer only holds `Reset to defaults`.
- General: Theme (Light, Dark, System as preview tiles), Close tab after a decision (Never, Now, 3 s, 5 s), Keep drafts (markdown only, the image modes keep no drafts), Tool hints, Agent language (free text with suggestions, saved by the server in the user config file rather than the cookie, read-only while `ANNOTAITR_LANGUAGE` sets it; an invalid value shows its error under the field, linked with `aria-describedby`).
- Markdown: content width, font size, starting mode, load remote images.
- Shortcuts: a searchable list grouped by Tools, Notes, Pages or Timeline, Review; markdown, changes and code add Search, still images and web pages have View for zoom. It lists only the keys of the open mode and opens directly with `?`.

## Shortcuts

| Key | Action |
| --- | --- |
| `V` `E` `T` `R` `A` `P` `H` `C` | Select, Element, Text, Box, Arrow, Freehand, Highlighter, Pin |
| `V` `L` | Select text, Lines (changes and code; `V` is Select text as in Markdown) |
| `J` `K` | Next and previous file (changes) |
| `P` | Diff, Read or Changes view of the current markdown file (changes) |
| `F` | Focus mode on or off (changes) |
| `←` `→`, `R` | Previous and next step, mark the file as reviewed and go on (changes, focus mode) |
| `⌫` | Remove, in a composer nothing was typed into or on a markdown selection |
| `G` | General comment |
| `⌘↵` | Save note, submit the open dialog |
| `⌘⇧↵` | Open the decision |
| `⌫` | Delete the selected note |
| `⌘Z`, `⌘⇧Z` | Undo, redo |
| `[` `]`, `Home` `End` | Previous and next page, first and last page |
| `Space`, `←` `→`, `I` `O` | Play, one frame, span in and out |
| `?` | Shortcut list |
| `Esc` | Close the popover, back to Select |

Tool tooltips show the name and the key cap.

## Accessibility

WCAG 2.2 AA, built into the components rather than checked afterwards.

| Criterion | Rule |
| --- | --- |
| 1.4.3 Text contrast | 4.5:1 for all chrome text, chips and pin numbers, light and dark |
| 1.4.11 Non-text contrast | 3:1 for control boundaries, selected tool, focus ring and marks |
| 2.1.1 Keyboard | Every action reachable without a pointer. The panel list is the accessible twin of the canvas |
| 2.4.7 and 2.4.11 Focus | 2px `--focus` ring with offset everywhere, also in popovers. A focused mark scrolls clear of dock and header |
| 2.5.7 Dragging | Box and arrow by two clicks, nudging with arrow keys, spans with `I` and `O`, splitters as focusable separators |
| 2.5.8 Target size | Nothing interactive below 24px |
| 4.1.2 Name, role | Popovers are dialogs with a name, icon-only buttons have an `aria-label`, tabs and switches use their roles |
| 4.1.3 Status messages | `aria-live` on add, delete, page change and submit. Both status bars carry `role="status"` |

## Motion

Motion is added only inside `prefers-reduced-motion: no-preference`. Start from no motion and opt in.

| Where | What | Duration |
| --- | --- | --- |
| Popover, dialog | Fade and 4px rise | 120 ms |
| Selected card and mark | Focus ring fades in | 150 ms |
| Done page countdown | Progress bar shrinks | the configured delay |

Nothing else moves.

## Copy

- The UI is English. Sentence case for labels and buttons.
- Fixed names: Change, Add, Remove, Question; Send feedback, Approve, Approve with notes; General comment; This round, Replies; Mark file as reviewed; Suggest code; Overview, Changed files, Not explained, After approval.
- The origin is named in full: Claude Code, OpenCode, Mistral Vibe.

## Output contract

Every annotation has an `intent` field: `comment` or `remove`, and `null` for the general comment. In the stdout output only a removal is named (`Remove ·`), a comment has no word. Adding a kind changes the contract with the calling agent, so it goes with tests, the instructions in `apps/` and an update to [usage.md](../usage.md).

Changes round 1 is built on the markdown client (`annotaitr changes` writes the walkthrough, the client lays it out); code and later rounds are deferred. Changes adds to the contract in both directions:

- **In:** the agent's explanation, read from a file it writes: title, summary, proposed commit message, one line per file and per hunk or group of hunks. annotaitr reads the diff from git itself and matches the explanation to it by path and line range; text for a path without changes is shown as a warning, not dropped.
- **Out:** each note names its file, the side (`old` or `new`) and the line or line range, keeping the heading grammar (`## 1. Text (new Lines 43-49 in src/Foo.php) [#a3f19c2e]`), followed by the quoted lines and the comment. A code suggestion follows as `Replaces:` and `Suggested code:` blocks. A note in the Read view of a markdown file names the new side the same way (`new Lines 14-15 in docs/usage.md`), and so does a note in its Changes view, except on a removed block or the old version of a changed one, which names the old side (`old Line 9 in docs/usage.md`). Notes on the overview name `Overview` or `Commit message`. The output starts with one line naming what was compared, and the decision says whether the agent may commit.

All of it goes with tests and an update to [usage.md](../usage.md) in the same pull request as the mode.

## Landing page

- `site/` is plain HTML, one CSS file and one small script, no build step and no framework. `.github/workflows/pages.yml` deploys it together with `scripts/install.sh`.
- Colours, fonts and spacing are CSS custom properties on `:root`, taken from the token table above. Each mark colour comes as a pair with the colour of its number (`--mark-1` and `--mark-1-on`).
- Geist and Geist Mono are self-hosted from `site/fonts/` with their licence. No CDN, analytics, embeds or any other third-party request. URLs are relative, because the site is served under `/annotaitr/`.
- Animation follows the Motion rules: it sits inside `prefers-reduced-motion: no-preference`, the static state is the final state, and scroll reveal runs only inside `@supports (animation-timeline: view())` and never hides content otherwise.
- No horizontal scrolling down to 320px. Code wraps instead of scrolling.
- The page works without JavaScript. The script only enhances, for example the screenshot lightbox on a native `<dialog>`.
- Copy claims only what README and docs state. Say "no tracking and no account", never "nothing is sent": the CLI checks for updates.
- The screenshots in `site/images/` are exports of the reference screens. When a screen changes, export it again and replace the file.

## Pull request checklist

- [ ] Colours come from tokens, no literals
- [ ] Text at 12px or more, Geist Mono only for paths, selectors, timecodes and keys
- [ ] Every note carries its kind as icon and word, and its number on the colour at its number
- [ ] Mark and card share number, colour and focus
- [ ] Every drag has a click or key alternative
- [ ] Light, dark and reduced motion checked, screenshot in the PR
- [ ] A rule that changed is updated in this file
