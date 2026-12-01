# Architecture

## Overview

Note Repair Tool is an Obsidian plugin written in plain JavaScript. The source lives in `src/` and is bundled into the root `main.js` with esbuild (`npm run build`); `main.js` is a build output and is shipped as a release asset. All repair logic is pure string processing with no Obsidian dependency, so it is tested directly in Node.

```mermaid
flowchart LR
    A["Command: Repair"] --> B["repairEditor"]
    B --> C["repairText: rule pipeline"]
    C --> D["editor.replaceRange: one undo step"]
    D --> E["Notice: fixes, slots left, audit warnings"]
    F["Command: Audit"] --> G["auditText: report only"]
    H["Command: Next slot"] --> I["findPlaceholders and selection"]
```

## Source layout

| Path | Role |
| --- | --- |
| `src/main.js` | The `Plugin` class: ribbon icons, editor menu, commands, paste hook, notices, settings load/save |
| `src/settings.js` | Defaults, the 1.x to 2.x settings migration, the settings tab |
| `src/pipeline.js` | The ordered rule list, `repairPass` and `repairText` |
| `src/core/text.js`, `src/core/prose.js` | Table helpers; a prose-only line visitor and inline masking (code, math, links) used by the packs |
| `src/normalizers/shared/` | Rules for any note: whitespace, fences, YAML, inline, tables, callouts, math, Mermaid, TikZ, Functionplot |
| `src/normalizers/providers/` | Provider rules: `gemini.js` and `notebooklm.js` (always on), `chatgpt.js`, `claude.js`, `sinhala.js` (packs) |
| `src/audit.js`, `src/placeholders.js` | Read-only note audit; image-slot detection |
| `src/folder-repair.js` | Dry run and backed-up repair of a folder |
| `src/ui/modals.js` | Audit list and confirmation dialogs |

Command IDs are stable since 1.x: `repair-current-note`, `repair-selection`, `undo-repair`, `next-placeholder`, `audit-note`, `repair-folder`.

## Rule pipeline (order matters)

A rule is `{ id, pack, run(text, options), label(n), always? }`. `pack` is `core` (always on) or `chatgpt`, `claude`, `sinhala` (switchable in the settings). A rule's result is only taken when it reports a change, except for the two `always` whitespace rules; this reproduces the 1.x behaviour exactly, which the backwards-compatibility check depends on. Passes repeat until the text is stable (at most 6). A note that contains a four-backtick fence is a prompt library or documentation and is skipped.

| # | Rule id | Pack | Purpose |
| --- | --- | --- | --- |
| 1 | `indentation` | core | CRLF, trailing spaces (hard breaks kept), tabs; code is verbatim except Mermaid |
| 2 | `sinhala-invisible` | sinhala | Zero-width spaces, word joiners, stray BOMs (never ZWJ/ZWNJ) |
| 3 | `claude-artifacts` | claude | `<antArtifact>` wrappers to fenced code, `<antThinking>` removed |
| 4 | `stray-fences` | core | A stray bare ``` that would flip every later fence |
| 5 | `cite-leaks` | core | Gemini `[cite: ...]` markers |
| 6 | `chatgpt-citations` | chatgpt | `:contentReference[oaicite:N]`, `【n:m†source】`, private-use citation tokens |
| 7 | `chatgpt-fences` | chatgpt | Fence info strings; closing fence aligned with its opening fence in lists |
| 8 | `math-delimiters` | core | `\( \)`, `\[ \]` (and doubled forms) to `$` / `$$`, math-like content only |
| 9 | `gt-in-math` | core | Formulas broken at a `>` sign (NotebookLM) |
| 10 | `yaml` | core | Front matter cleanup |
| 11 | `date-placeholder` | core | `{{date:YYYY-MM-DD}}` in YAML |
| 12 | `chatgpt-headings` | chatgpt | `##Heading` to `## Heading` |
| 13 | `horizontal-rules` | core | Blank lines around `---` so it never becomes a setext heading |
| 14 | `table-structure` | core | Rebuild broken tables |
| 15 | `empty-table-header` | core | Drop an empty header row |
| 16 | `tables` | core | Merge split rows, add separators |
| 17 | `claude-table-math` | claude | `$$...$$` in table cells to `$...$` |
| 18 | `embedded-callouts` | core | Callouts glued to table rows or sentences |
| 19 | `dataview` | core | Protect `==` and `[key:: value]` in tables (real `==highlights==` kept) |
| 20 | `claude-split-callouts` | claude | Callout body cut off from its header by a blank line |
| 21 | `callouts` | core | Callout math boundaries, fold markers, trailing `>` |
| 22 | `callout-math` | core | Re-quote math lines that lost their `> ` |
| 23 | `mathjax-errors` | core | `\left{`, bare `%` and `&`, spaces inside `$` |
| 24 | `latex-arrays` | core | `\begin{array}` column specs |
| 25 | `mermaid` | core | Labels, arrows, prefixes inside callouts |
| 26 | `highlights` | core | Unclosed `==` (comparisons such as `x == 5` ignored) |
| 27 | `tikz` | core | Rebuild TikZ/Circuitikz blocks for TikZJax |
| 28 | `collapsed-math` | core | Collapsed arrays in blockquotes |
| 29 | `single-dollar-blocks` | core | Lone-`$` fences to `$$` |
| 30 | `damaged-display-math` | core | Heal damaged `$$` blocks (stray `$`, rows glued with ` > `, lost `\,`) |
| 31 | `status-lines` | core | STATUS notation shown literally |
| 32 | `cline` | core | Keep `\cline` parameters |
| 33 | `nested-bold` | core | NotebookLM nested bold |
| 34 | `bold` | core | Spaces inside `**` |
| 35 | `chatgpt-bold-punct` | chatgpt | `**Note:**text` to `**Note:** text` |
| 36 | `sinhala-emphasis` | sinhala | Vowel signs and punctuation around `**` / `*` next to Sinhala |
| 37 | `sinhala-punctuation` | sinhala | Spacing around `. , ; : ! ?` next to Sinhala |
| 38 | `code-languages` | core | Tag untagged fences after a language label |
| 39 | `youtube` | core | YouTube links to embeds (opt-in setting) |
| 40 | `functionplot` | core | Heal Functionplot blocks |
| 41 | `fragmented-math` | core | Merge partly wrapped formulas |
| 42 | `naked-latex` | core | Wrap plain-text LaTeX in `$` (snake_case identifiers excluded) |
| 43 | `chatgpt-nested-lists` | chatgpt | Re-indent under-indented nested list items |
| 44 | `claude-list-paragraph` | claude | Blank line between a list and the next paragraph |
| 45 | `claude-block-spacing` | claude | Blank lines around root-level fences and headings |
| 46 | `loose-lists` | core | Remove blank lines between list items |
| 47 | `spacing` | core | At most one blank line outside code |

To add a provider: write its rules in `src/normalizers/providers/<name>.js`, add them to `RULES` with `pack: '<name>'`, add the pack to `PACKS` and the settings tab, and add fixtures in `tests/fixtures/<name>/`.

## Design rules

- **Idempotent:** `repairText` repeats the pass (`repairPass`) until the text is stable, so repairing a repaired note never changes it. Every fixture is checked for this, and a whole-vault run checks it on real notes (261 notes, 0 changed by a second repair).
- **Never lose content:** a rule that removes text must be explicit about the pattern (`[cite]` markers, citation tokens, artifact tags). Rewriting syntax is fine; dropping words is not.
- **Protect code:** rules track code fences (and `$$` blocks where relevant) and do not rewrite their contents unless they are about that block. The packs go through `mapProseLines` and `maskInline`, which skip fences, YAML front matter, `$$` blocks, inline code, inline math, links and URLs.
- **Prefix aware:** inside callouts every line starts with `> `. Rules read the prefix with `extractPrefix`, `splitPrefix` or `/^[>\s]*/` and re-apply it.
- **Sinhala safety:** ZWJ (U+200D) and ZWNJ (U+200C) are never removed; tests count them in every fixture and the whole-vault check counts them in every note.

## Key modules

### Tables (`fixTables`)

A line-based state machine: find a header row, look ahead up to five lines for the separator, inject one if missing, then stitch following lines into a row buffer until the pipe count matches the header. Escaped pipes are ignored when counting.

### Mermaid (`fixMermaid`)

Runs on each fenced `mermaid` block. Detects `mindmap` versus flowchart, strips `%%{init}` and injects a transparent edge-label style, quotes edge labels, converts real arrows outside quoted labels, and sanitizes labels (`$`, LaTeX commands, bare `&`). A closing fence inside a callout gets the same prefix as the block.

### TikZ (`fixTikz`)

TikZJax cannot take the AI's own preamble, so the block is rebuilt:

1. Find the `tikzpicture` or `circuitikz` environment inside a `tikz`, `circuitikz`, `latex` or `tex` fence (not `text`).
2. `fixTikzBody`: wrap `key=$math$` in braces, `top`/`bottom` to `above`/`below`, wrap math in node text, escape `%` and `&`.
3. `buildTikzPreamble`: choose packages (`circuitikz` or `pgfplots`, `amsmath`) and libraries from the declared preamble plus what the body needs, limited to what TikZJax bundles.
4. Re-emit the fence with the prefix on every line (blockquote aware).

### Sinhala emphasis (`fixSinhalaEmphasis`)

Delimiters (`**`, then `*`) are paired left to right on each line, with inline code, math and links masked. For each pair: combining signs right after the closing marker (vowel signs, al-lakuna, anusvara, and across a ZWJ the next consonant) move inside the span; signs right after the opening marker move before it; and when punctuation at the edge of the span keeps CommonMark from opening or closing it next to Sinhala text, that punctuation (and a matching bracket) moves outside. The results are checked with markdown-it, which applies the same flanking rules as Obsidian's reading view.

### Placeholders and audit

An image slot is a line that starts with `[Paste Screenshot`, `[🖼` or `[🤖` (outside code fences). `nextPlaceholder` selects the slot after the cursor; for a `[🤖 Image Prompt ...]` line it copies the text between the first and last double quote and selects the paste slot within the next four lines. `auditText` is deliberately conservative and never edits the note; the study-note checks only run when that setting is on.

## Testing

`npm test` builds `main.js` and runs every `tests/*.test.js` suite through `tests/run.js`:

- `tests/repair.test.js`: the 1.x suite. It stubs the `obsidian` module and drives the bundled plugin (commands, paste hook, folder repair, audit). With `TEST_LATEX=1` (`npm run test:latex`) it also compiles repaired TikZ with `pdflatex`.
- `tests/regressions.test.js`: one test per bug fixed in 2.0.0.
- `tests/providers.test.js`: fixtures in `tests/fixtures/<provider>/*.in.md` → `*.out.md` for Gemini, NotebookLM, ChatGPT, Claude and Sinhala, an idempotency check for every fixture, pack switches, ZWJ/ZWNJ counts, and markdown-it rendering checks. `node tools/make-fixtures.js` prints the fixture outputs for review; `--save` writes them.

A normal LaTeX install is not the same as TikZJax (circuitikz 1.0, no `textcomp`, no `siunitx`), so `tools/tikzjax-check/` renders blocks with the real TikZJax engine in a browser; that is the ground truth used for the TikZ rules (219 blocks of a real vault render after repair, 18 failed before).

### Verified TikZJax facts

| Fact | Handling |
| --- | --- |
| `=` or `,` inside math of an option list breaks the circuitikz 1.0 label parser, even in braces | Rewritten to `\mathrel{=}` and `{,}` (`fixTikzBody`) |
| `l=R_1` without `$` fails | Wrapped in `$...$` |
| `\textbullet` and other textcomp commands hang the compiler | Replaced by math equivalents |
| `\pgfplotsset{compat=1.18}` is unknown | Preamble emits `compat=newest` |
| `decoration={brace}` needs `decorations.pathreplacing` | Added automatically |
| `top` / `bottom` are not TikZ keys | `above` / `below` |
| `to[nos]`, `o-o` | Work (an older note claimed `o-` is unsupported; not true for `o-o`) |
