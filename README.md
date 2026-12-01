# Note Repair Tool

[![Release](https://img.shields.io/github/v/release/madukamalruk/note-repair-tool?sort=semver)](https://github.com/madukamalruk/note-repair-tool/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Obsidian](https://img.shields.io/badge/Obsidian-0.15%2B-7c3aed)](https://obsidian.md)

**Paste an answer from ChatGPT, Claude, Gemini or NotebookLM into [Obsidian](https://obsidian.md) and it often comes out broken:** tables split across lines, callouts that lost their `>`, math in `\( \)` that Obsidian does not render, Mermaid and TikZ diagrams that fail, citation leftovers, and in Sinhala text, bold markers that cut a vowel sign off its letter.

Note Repair Tool fixes all of that in one click (or automatically after a paste), as a single undoable change. Running it twice never changes the note again, and it never touches the inside of your code blocks, inline code, YAML front matter or Dataview fields.

## What it repairs

| Source | Typical damage | Repaired |
| --- | --- | --- |
| **Gemini** | `[cite: 3]` leaks, block math fenced with a lone `$`, tables split over several lines, callouts glued to tables | Always on |
| **NotebookLM** | Doubled `\\( \\)` / `\\[ \\]` delimiters, formulas broken at a `>` sign, `</aligned}`, nested bold | Always on |
| **ChatGPT** | `:contentReference[oaicite:0]`, `【4:2†source】`, `##Heading`, `` ``` Python ``, mis-indented nested lists, `**Note:**text` | ChatGPT pack |
| **Claude** | `<antArtifact>` / `<antThinking>` leaks, callouts split by a blank line, headings and fences glued to text, `$$…$$` in table cells | Claude pack |
| **Sinhala text** | Zero-width spaces, `වචනය .` spacing, `**(වචනය)**ක්` and `**ක**ි` bold that does not render | Sinhala pack |
| **Any note** | Tables, callouts, MathJax errors, Mermaid labels, TikZ/Circuitikz preambles, Functionplot blocks, YAML, spacing | Always on |

Every pack can be switched off in the settings.

## Before and after

**Math that Obsidian does not render**

```markdown
Energy is \(E = mc^2\) and
\[
\int_0^1 x\,dx = \tfrac{1}{2}
\]
```

becomes

```markdown
Energy is $E = mc^2$ and
$$
\int_0^1 x\,dx = \tfrac{1}{2}
$$
```

Escaped brackets that are not math, such as `\[1\]`, are left alone.

**A table split over several lines**

```markdown
| a | b |
| --- | --- |
| 1 |
| 2 |
```

becomes

```markdown
| a | b |
| --- | --- |
| 1 | 2 |
```

**ChatGPT citations and glued bold labels**

```markdown
Ohm's law holds :contentReference[oaicite:0]{index=0}.
**Note:**read this.
```

becomes

```markdown
Ohm's law holds.
**Note:** read this.
```

**A Claude artifact**

```markdown
<antArtifact identifier="demo" type="application/vnd.ant.code" language="python" title="Demo">
def f():
    return 1
</antArtifact>
```

becomes a normal fenced `python` code block.

**Sinhala bold that does not render**

```markdown
**(වචනය)**ක්      **ක**ි සහ **ශ්**‍රී
```

becomes

```markdown
(**වචනය**)ක්      **කි** සහ **ශ්‍රී**
```

ZWJ (U+200D) and ZWNJ (U+200C), which build conjuncts such as ශ්‍රී and ක්‍ය, are never removed.

## Installation

### From Community plugins

Settings → Community plugins → Browse → search **Note Repair Tool** → Install → Enable.
(Available once the plugin is accepted into the community directory. Until then, use BRAT or a manual install.)

### With BRAT

1. Install **BRAT** from Community plugins.
2. BRAT settings → **Add beta plugin** → `madukamalruk/note-repair-tool`.
3. Enable **Note Repair Tool**.

### Manual

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/madukamalruk/note-repair-tool/releases/latest).
2. Put them in `<vault>/.obsidian/plugins/note-repair-tool/`.
3. Reload Obsidian and enable the plugin under Settings → Community plugins.

## Usage

- Click the ⚡ ribbon icon, or run **Repair current note** from the command palette, or right-click in the editor → **Repair note**.
- Press **Ctrl+Z** (Cmd+Z) once to undo the whole repair.
- Optional: turn on **Repair automatically after pasting** to repair a note right after you paste a large AI answer into it.
- Assign hotkeys under Settings → Hotkeys (search "Note Repair Tool").

## Commands

| Command | What it does |
| --- | --- |
| **Repair current note** | Runs the full repair. The notice lists what was fixed, image slots left and audit warnings |
| **Repair selected text** | Same repair, selection only |
| **Audit note** | Report only: unclosed `$$` or code fences, table pipe mismatches, unbalanced bold, leftover citations or artifact tags, heading level jumps, code blocks inside callouts. Click an item to jump to its line |
| **Go to next image or screenshot slot** | Jumps to the next `[Paste Screenshot ...]` / `[🖼️ Paste ... here]` placeholder and selects it so a paste replaces it; on an image-prompt line it copies the prompt |
| **Repair all notes in the current folder (with backups)** | Dry run first, then a confirmation listing the notes that will change. Every original is copied to `backups/<timestamp>/` in the plugin folder before anything is written |
| **Undo last editor action** | Convenience wrapper for undo |

## Settings

| Setting | Default | Meaning |
| --- | --- | --- |
| Repair automatically after pasting | off | Repair right after a large paste; one undo reverts it |
| Paste size that triggers the repair | 400 characters | Small pastes never trigger it |
| Show a notice after each repair | on | Lists the fixes, image slots left and audit warnings |
| ChatGPT / Claude / Sinhala text | on | The repair packs described above |
| Embed YouTube links | off | Turn Markdown links to YouTube videos into embedded players |
| Styled code blocks and notes | off | Dark editor-style code blocks, styled tables, display math, callouts and quotes. Off keeps your theme's own look |
| Study-note audit checks | off | Extra audit checks for chunked study notes (English-only runs in a Sinhala note, "similarly" / "and so on" skips, missing "Final Topic Map") |

Vaults upgraded from 1.x keep their earlier behaviour (styled notes, YouTube embeds and study audit stay on).

## Privacy

The plugin works entirely offline. It makes no network requests, collects nothing, and only changes the note you repair (or, for the folder command, the notes you confirm after the dry run, with backups).

## Optional companions

- [TikZJax](https://github.com/artisticat1/obsidian-tikzjax) to render the TikZ and Circuitikz blocks the plugin repairs. TikZJax only bundles some packages, so the plugin only emits those (`circuitikz`, `pgfplots`, `tikz-3dplot`, `tikz-cd`, `chemfig`, `amsmath`, `amssymb`, `array` and a set of TikZ libraries).
- Obsidian Functionplot for `functionplot` graph blocks.

Mermaid and MathJax are built into Obsidian.

## Development

```bash
npm install
npm run dev          # build main.js with an inline source map
npm run build        # production build of main.js
npm test             # build, then run every test suite
npm run test:latex   # also compiles repaired TikZ with pdflatex (needs a TeX install)
```

The source lives in `src/` and is bundled into `main.js` with esbuild:

- `src/pipeline.js`: the ordered list of repair rules; each rule belongs to the core or to a pack.
- `src/normalizers/shared/`: tables, callouts, math, Mermaid, TikZ, YAML, whitespace.
- `src/normalizers/providers/`: Gemini, NotebookLM, ChatGPT, Claude and Sinhala rules.
- `tests/fixtures/<provider>/`: `*.in.md` → `*.out.md` pairs; every fixture is also checked for idempotency.

Rules for a new fix: add a failing test or fixture first, keep the rule idempotent, and never change the inside of code fences, inline code or YAML unless the rule is about that block. More detail is in [docs/architecture.md](docs/architecture.md); history is in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE) © Maduka Malruk
