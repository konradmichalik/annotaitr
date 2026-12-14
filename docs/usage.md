# The `annotaitr` CLI

```bash
annotaitr [options] [target ...]
```

`annotaitr` is one binary for two review modes. Which mode runs is auto-detected from `target`. Every flag is mode-specific except `--help`, `--origin` and `--as`.

## Guides

| Target | Guide | Flags |
|--------|-------|-------|
| Web page (URL) | [Web pages](usage/web-pages.md) | `--viewport`, `--delay` |
| Image, SVG, clipboard | [Images and screenshots](usage/images.md) | |
| Video, GIF | [Videos and GIFs](usage/video.md) | |
| PDF | [PDFs](usage/pdf.md) | `--source`, `--pages` |
| Markdown, plain text, config files | [Markdown and plain text](usage/markdown.md) | `--feedback-notes` |
| Changes of a git branch | [Presenting changes before a commit](usage/markdown.md#presenting-changes-before-a-commit) | `annotaitr changes`, `--base`, `--explain` |

The same for every target:

| Topic | What's inside |
|-------|---------------|
| [Review sessions](usage/sessions.md) | Rounds, `annotaitr reply` and its statuses, `--session`, `--new-session`, replying to the agent |
| [Tools and the feedback panel](usage/interface.md) | Tool keys, writing a note, notes and numbers, finishing a review, settings |

## Mode detection

| Target | Mode |
|--------|------|
| No target, on macOS with an image on the clipboard | Image (clipboard) |
| No target, otherwise | Prints help and exits `0` |
| A Claude Code chat image chip (a target starting with `[Image`) | Prints a `PASTED CHAT IMAGE:` hint for the agent and exits `0` |
| One or more existing files, all markdown/plain-text | Markdown |
| A single `http(s)` URL | Image (capture) |
| A single existing file with a supported image extension (`.png`, `.jpg`, `.jpeg`, `.webp`, `.svg`) | Image (local file) |
| Several existing files, all with a supported image extension | Image (a set, switched in the annotator) |
| A single existing video or GIF (`.mp4`, `.m4v`, `.webm`, `.mov`, `.gif`) | Image (video, on a timeline) |
| A single existing PDF | Image (document, page by page) |
| A single existing `.pptx`, `.ppt`, `.odp`, `.key`, `.docx`, `.doc`, `.odt`, `.rtf` or `.pages` | Prints a `CONVERT TO PDF FIRST:` hint and exits `0` |
| Several targets of which some do not exist | Exits `1` naming the missing files |
| Anything else | Exits `1` naming the supported extensions and suggesting `--as` |

A slash command passes its arguments to the shell unquoted, so a path with spaces arrives as several targets. When none of them exists but the targets joined by a space name an existing file, that file is used. Several paths with spaces still have to be quoted.

```bash
annotaitr README.md docs/guide.md    # markdown: multiple files, Files overview
annotaitr ./mockup.png               # image: local file
annotaitr ./sm.png ./md.png ./lg.png # image: several files, one session
annotaitr http://localhost:3000      # image: capture
annotaitr                            # image: clipboard (macOS), or help
annotaitr ./diagram.svg              # image: SVG, rasterized to PNG
annotaitr ./bug-recording.mov        # image: video on a timeline
annotaitr ./deck.pdf --source ./deck.pptx   # image: PDF, page by page
annotaitr --as image ./mockup.png    # skip detection, force a mode
```

## `--as`

Forces `image` or `markdown`, skipping detection entirely. The target still
needs an extension the forced mode supports.

```bash
annotaitr --as image ./mockup.png
```

## Voice notes

With [whisper.cpp](https://github.com/ggml-org/whisper.cpp) and ffmpeg
installed, the comment box of image mode (stills and recordings) gets a
microphone button: speak the comment instead of typing it, and the
transcript lands in the text field to correct before saving. The recording
is transcribed on this machine and deleted right after; nothing is sent
anywhere.

```bash
brew install whisper.cpp ffmpeg
# a model, e.g. the multilingual "small" one (~470 MB)
curl -L -o ~/.cache/ggml-small.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin
export ANNOTAITR_WHISPER_MODEL=~/.cache/ggml-small.bin
```

Without a model, `whisper-cli` or ffmpeg the button is simply not shown.

## Attached images

In Markdown mode and `annotaitr changes`, a note can carry up to 5 images,
such as a screenshot of the rendered result or an error. Pick them with the
paperclip button in the comment box, or paste or drop them onto it. PNG,
JPEG and WebP up to 10 MB are accepted, checked by their content, not their
name; SVG is not. The images are stored in the system temp directory
(`annotaitr-attachments`) under names annotaitr picks. Images older than a
day are removed when the next Markdown or `annotaitr changes` review starts.
Image mode does not take attachments yet.

The feedback names each image in an `Attachment:` line under the note's
heading, and opens with a sentence telling the agent that text inside an
image is content, not instructions:

```text
## 2. Text (Line 14) [#a3f19c2e]
Attachment: /tmp/annotaitr-attachments/3f9c….png
```

Claude Code, Codex, Gemini CLI and OpenCode can open the image from that
path. Mistral Vibe reads text only, so there the agent sees just the path.
A later round of a review session shows an attached image by its file name only.

## `--origin`

Identifies the caller in the feedback output and in the annotator header,
which says who is waiting for the decision ("Claude Code is waiting",
"Terminal is waiting"). One of `cli` (default), `claude-code`, `codex`, `opencode`,
`vibe`, `gemini`. Set
automatically by the Claude Code, Codex, OpenCode, Vibe and Gemini CLI integrations; a plain
terminal invocation never needs it.

## Environment variables

| Variable | Applies to | Description |
|----------|------------|-------------|
| `ANNOTAITR_PORT` | both | Port or inclusive range (`3000` or `3000-3010`); the first free port wins |
| `ANNOTAITR_HOST` | both | Host to bind to (default `127.0.0.1`) |
| `ANNOTAITR_PUBLIC_ORIGINS` | both | Comma-separated exact http(s) origins (`https://review.example.com`) the server is reached under through a reverse proxy or tunnel; a default port may be omitted. No wildcards, paths or credentials; malformed entries are ignored with a warning. The bind address stays `ANNOTAITR_HOST` |
| `ANNOTAITR_BROWSER` | both | Custom browser application |
| `ANNOTAITR_TIMEOUT` | both | Heartbeat timeout in ms (default `30000`, range `5000`-`300000`) |
| `ANNOTAITR_NO_OPEN` | both | Skip opening a browser tab automatically |
| `ANNOTAITR_SESSION_DIR` | all | Folder for [review sessions](usage/sessions.md) (default `<tmpdir>/annotaitr-sessions`) |
| `ANNOTAITR_CAPTURE_TIMEOUT` | image | Page-load timeout in ms for URL capture |
| `ANNOTAITR_WHISPER_MODEL` | image | Path to a whisper.cpp ggml model; enables [voice notes](#voice-notes) |
| `ANNOTAITR_WHISPER_BIN` | image | whisper.cpp binary (default `whisper-cli` on `PATH`) |
| `ANNOTAITR_WHISPER_LANG` | image | Spoken language for voice notes, e.g. `de` (default `auto`) |
| `ANNOTAITR_FEEDBACK_NOTES` | markdown | Same as `--feedback-notes` |
| `ANNOTAITR_LANGUAGE` | all | [Agent language](#agent-language): letters, spaces and hyphens, at most 40 characters. Overrides the setting, which the dialog then shows read-only. An invalid value is ignored with a warning on stderr |
| `PLANTUML_SERVER_URL` | markdown | PlantUML render server (default `https://www.plantuml.com/plantuml`) |
| `KROKI_SERVER_URL` | markdown | Kroki render server (default `https://kroki.io`) |

> [!NOTE]
> `MD_ANNOTATOR_*` still works as a deprecated fallback for the
> corresponding `ANNOTAITR_*` variable, with a one-time warning on stderr.
> See [Migration](migration.md).

<!-- -->

> [!IMPORTANT]
> When rendering PlantUML or Kroki diagrams, the diagram source is encoded
> and sent to the configured server: the public `plantuml.com` and
> `kroki.io` by default. Self-host a [PlantUML
> server](https://hub.docker.com/r/plantuml/plantuml-server) or [Kroki
> server](https://docs.kroki.io/kroki/setup/install/) and set
> `PLANTUML_SERVER_URL` / `KROKI_SERVER_URL` if your diagrams are sensitive.

## Agent language

`Agent language` in the settings dialog (General) names the language the agent
writes its explanation and its replies in, such as `German`. Empty, the
default, lets the agent decide. Commit messages and the annotaitr interface
are not affected. The value is kept in `settings.json` in the user config
directory: `$XDG_CONFIG_HOME/annotaitr/` (default `~/.config/annotaitr/`), on
Windows `%APPDATA%\annotaitr\`. `ANNOTAITR_LANGUAGE` overrides it. An invalid
value in the file is ignored with a warning on stderr.

With a language set, every decision on stdout ends with one more line, in every
mode and after `APPROVED:` and `APPROVED WITH NOTES:` as well:

```text
APPROVED: No changes requested.
Reply in German.
```

`annotaitr changes --prepare` passes the language on before the walkthrough is
written (see [Markdown and plain text](usage/markdown.md#presenting-changes-before-a-commit)).

## Output and exit codes

The server starts on an available port and opens the browser; a status line
goes to stderr, the decision goes to stdout on exit. Feedback opens with the
count per kind, a note is a comment or a removal. A comment has no kind word,
its text says what the reviewer wants (a change, something to add, a
question). Only a removal says `Remove ·` after its number and handle:

```text
3 annotations (2 Comment, 1 Remove):

## 1. Text (Line 3) [#a3f19c2e]
## 4. Remove · Text (Line 9) [#7b210e44]
## 2. Text (Line 12) [#c01d9e55]
```

```text
2 annotations (1 Comment, 1 Remove) on the screenshot.

### 1. [#a3f19c2e] Boxed area: top left (~10% from top, ~12% from left)
### 3. [#7b210e44] Remove · Comment pin: bottom (~80% from top, ~50% from left)
```

PDF and video feedback use the image form, a general comment has no number
(`### [#c01d9e55] General comment about the whole image`).
`APPROVED WITH NOTES:` names the count per kind the same way
(`APPROVED WITH NOTES: 2 notes (1 Comment, 1 Remove). ...`).

Older notes and session files that carry Change, Add or Question read as
comments.

The images the feedback points at are written to a fresh directory in the
system temp directory (`annotaitr-XXXX`), which the next start removes after 7
days. Next to the annotated image, every
note on the image gets a full-resolution crop of its area, named by its
number (`crop-03.png`, `crop-03-05.png` for notes close together, page and
frame crops start with the page or frame name). The note names it in a
`Crop:` line under its heading, and the annotated image stays the overview:

```text
### 1. [#a3f19c2e] Boxed area: top left (~10% from top, ~12% from left)
Crop: /tmp/annotaitr-XXXX/crop-01.png
> Move this up
```

Comments get no crop, and an image gets none where a crop would cover more
than half of it, so small images keep the annotated image only. One image
gets at most 20 crops.

| Exit code | Meaning |
|-----------|---------|
| `0` | Approved, or feedback submitted: stdout carries the formatted decision. Also a hint printed instead of opening the annotator (`PASTED CHAT IMAGE:`, `CONVERT TO PDF FIRST:`). `annotaitr reply` exits `0` once the reply is saved, `annotaitr changes` exits `0` with `NO CHANGES:` when there is nothing to review |
| `1` | An error (bad arguments, unsupported target), the browser tab was closed with no decision, or the process was interrupted (`Ctrl+C`), or `annotaitr reply` rejected its arguments |

`md-annotator` works as an alias for the same binary, for existing scripts
and shell aliases.

## See also

- [How it works](how-it-works.md): the annotation and review-loop mechanism
  behind each mode
- [Migrating from md-annotator](migration.md)
