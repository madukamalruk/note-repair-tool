'use strict';
// Code fence structure: stray fences and language tags.

// V39: a stray bare ``` (often pasted from the AI chat UI, for example right after the YAML) opens a code
// block that swallows the note and flips every later fence (diagrams then show as code, text as diagrams).
// Signature: an UNTAGGED 3-backtick fence whose content looks like Markdown (headings, tables, callouts)
// and which is followed by a TAGGED fence (```tikz, ```mermaid, ...) before it ever closes.
function fixStrayFences(text) {
  const lines = text.split('\n');
  const fenceRe = /^([ \t>]*)(`{3,})(.*)$/;
  const looksLikeMarkdown = (from, to) => {
    let score = 0;
    for (let i = from + 1; i < to; i++) {
      const l = lines[i].replace(/^[ \t>]*/, '');
      if (/^#{1,6} \S/.test(l) || /^\|.*\|\s*$/.test(lines[i].trim()) || /^\[!\w+\]/.test(l) || /^[*-] \*\*/.test(l)) score++;
    }
    return score >= 2;
  };
  let fixedCount = 0;
  for (let guard = 0; guard < 50; guard++) {
    let openIdx = -1;      // untagged block that is currently open
    let openLen = 0;
    let taggedLen = 0;     // length of the tagged fence that is currently open (0 = none)
    let stray = -1;
    for (let i = 0; i < lines.length && stray < 0; i++) {
      const m = lines[i].match(fenceRe);
      if (!m) continue;
      const len = m[2].length;
      const info = m[3].trim();
      if (taggedLen) { if (info === '' && len >= taggedLen) taggedLen = 0; continue; }
      if (openIdx >= 0) {
        if (info === '' && len >= openLen) { openIdx = -1; continue; }
        if (len === 3 && openLen === 3 && info !== '' && looksLikeMarkdown(openIdx, i)) stray = openIdx;
        continue;
      }
      if (info === '') { openIdx = i; openLen = len; } else { taggedLen = len; }
    }
    if (stray < 0) break;
    lines.splice(stray, 1);
    fixedCount++;
  }
  return { text: lines.join('\n'), fixedCount };
}

function fixCodeBlockLanguages(text) {
  let lines = text.split('\n');
  let out = [];
  let fixedCount = 0;

  // Mermaid diagram first-line keywords
  const mermaidKeywords = /^(flowchart|graph|sequenceDiagram|classDiagram|stateDiagram|stateDiagram-v2|gantt|pie|erDiagram|journey|gitGraph|mindmap|timeline|quadrantChart|xychart-beta)/i;
  // TikZ / LaTeX diagram indicators
  const tikzKeywords = /^\\begin\{tikzpicture\}|^\\begin\{circuitikz\}/i;

  // Labels that hint the following code block is Matlab
  const matlabLabelRegex = /^(Matlab|Code snippet)$/i;
  // Labels that hint Python
  const pythonLabelRegex = /^Python$/i;
  // Labels that hint C/C++
  const cppLabelRegex = /^C\+\+$/i;

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];

    // Check if current line is a language hint label
    let hintedLang = null;
    if (matlabLabelRegex.test(line.trim())) hintedLang = 'matlab';
    else if (pythonLabelRegex.test(line.trim())) hintedLang = 'python';
    else if (cppLabelRegex.test(line.trim())) hintedLang = 'cpp';

    if (hintedLang !== null) {
      // Find the next non-empty line
      let nextIdx = i + 1;
      while (nextIdx < lines.length && lines[nextIdx].trim() === '') nextIdx++;

      // Check if the next non-empty line opens an untagged code block
      if (nextIdx < lines.length && lines[nextIdx].trim() === '```') {
        // Peek at the first content line of the block to detect mermaid/tikz
        let contentIdx = nextIdx + 1;
        let firstContent = contentIdx < lines.length ? lines[contentIdx].trim() : '';

        if (mermaidKeywords.test(firstContent)) {
          // It's a mermaid diagram — tag as mermaid, not matlab
          lines[nextIdx] = '```mermaid';
          fixedCount++;
        } else if (tikzKeywords.test(firstContent)) {
          // It's a TikZ diagram — leave untagged (tikzjax needs no tag)
          // do nothing
        } else {
          // Safe to apply the hinted language
          lines[nextIdx] = '```' + hintedLang;
          fixedCount++;
        }
      }
    }

    out.push(line);
  }

  return { text: out.join('\n'), fixed: fixedCount > 0 };
}

module.exports = { fixStrayFences, fixCodeBlockLanguages };
