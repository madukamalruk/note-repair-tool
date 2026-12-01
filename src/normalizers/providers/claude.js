'use strict';
// Claude pack: artifact/thinking XML leaks, callouts split by a blank line, blank lines around fences and
// headings, list items that swallow the next paragraph, and display math inside table cells.
const { FENCE_RE, splitPrefix, mapProseLines } = require('../../core/prose');

const OPEN_TAG = /^\s*<(antArtifact|artifact)\b([^>]*)>\s*(.*)$/;
const CLOSE_TAG = /^(.*?)\s*<\/(antArtifact|artifact)>\s*$/;
const attr = (attrs, name) => { const m = attrs.match(new RegExp('\\b' + name + '\\s*=\\s*"([^"]*)"')); return m ? m[1] : ''; };

// <antArtifact identifier=".." type="application/vnd.ant.code" language="python" title="..">...</antArtifact>
// The wrapper is removed; code and Mermaid artifacts become fenced code blocks. <antThinking> blocks are dropped.
function fixArtifactWrappers(text) {
  if (!/<\/?(antArtifact|artifact|antThinking)\b/.test(text)) return { text, fixedCount: 0 };
  const lines = text.split('\n');
  const out = [];
  let fixedCount = 0;
  let fence = null;        // fence marker of a real code block we are inside
  let wrap = null;         // { lang, fenced } of the artifact we are inside
  let thinking = false;
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    const bare = splitPrefix(line)[1].trim();
    if (thinking) {
      if (/<\/antThinking>/.test(line)) { thinking = false; const after = line.split('</antThinking>')[1].trim(); if (after) out.push(after); }
      continue;
    }
    const f = bare.match(FENCE_RE);
    if (fence) { if (f && bare === f[1]) fence = null; out.push(line); continue; }
    if (/^\s*<antThinking>/.test(line)) {
      fixedCount++;
      if (/<\/antThinking>/.test(line)) { const after = line.split('</antThinking>')[1].trim(); if (after) out.push(after); } else thinking = true;
      continue;
    }
    const o = !wrap && line.match(OPEN_TAG);
    if (o) {
      fixedCount++;
      const type = attr(o[2], 'type');
      let lang = attr(o[2], 'language');
      if (/mermaid/.test(type)) lang = 'mermaid';
      const isCode = /code|mermaid/.test(type) || (!!lang && !/markdown|html/.test(type));
      const nextBare = (o[3] || lines.slice(i + 1).find(l => l.trim() !== '') || '').trim();
      const fenced = !isCode || FENCE_RE.test(nextBare);
      wrap = { fenced };
      if (!fenced) out.push('```' + (lang || '').toLowerCase());
      let rest = o[3];
      const c = rest.match(CLOSE_TAG);
      if (c) { if (c[1]) out.push(c[1]); if (!fenced) out.push('```'); wrap = null; continue; }
      if (rest) out.push(rest);
      continue;
    }
    if (wrap) {
      const c = line.match(CLOSE_TAG);
      if (c) {
        if (c[1].trim()) out.push(c[1]);
        if (!wrap.fenced) { while (out.length && out[out.length - 1].trim() === '') out.pop(); out.push('```'); }
        wrap = null;
        continue;
      }
    }
    if (f && wrap && wrap.fenced) { fence = f[1]; out.push(line); continue; }
    if (f && !wrap) fence = f[1];
    out.push(line);
  }
  return { text: out.join('\n'), fixedCount };
}

// A callout broken in two by a blank line:  "> [!note] T" / "" / "> body"  ->  the blank becomes ">".
// Conservative: only when the callout has no body yet, or the line before the gap is clearly unfinished
// (ends with ":" or ","). Two quotes separated on purpose ("> [!warning] ..." then "> worked example") stay apart.
function fixSplitCallouts(text) {
  const lines = text.split('\n');
  let fixedCount = 0;
  let inCallout = false;
  let bodyLines = 0;
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) fence = !fence;
    if (fence) continue;
    if (/^>\s*\[![\w-]+\]/.test(line)) { inCallout = true; bodyLines = 0; continue; }
    if (/^>/.test(line)) { if (line.replace(/^>\s*/, '') !== '') bodyLines++; continue; }
    if (line.trim() === '' && inCallout) {
      const next = lines[i + 1];
      const prev = i > 0 ? lines[i - 1] : '';
      const unfinished = bodyLines === 0 || /[:,]\s*$/.test(prev);
      if (unfinished && next !== undefined && /^>(?!\s*\[!)/.test(next) && !/^>\s*>/.test(next) && /^>/.test(prev) && !/^>\s*>/.test(prev)) {
        lines[i] = '>';
        fixedCount++;
        continue;
      }
    }
    inCallout = false;
  }
  return { text: lines.join('\n'), fixedCount };
}

// Blank lines around root-level code fences and headings (Claude often glues them to the paragraph).
function fixBlockSpacing(text) {
  const lines = text.split('\n');
  const out = [];
  let fixedCount = 0;
  let inYaml = lines[0] === '---';
  let fence = null;
  let inMath = false;
  let yamlEnd = -1; // index in `out` of the closing --- of the front matter
  const blankBefore = () => {
    const p = out[out.length - 1];
    if (p !== undefined && p.trim() !== '' && out.length - 1 !== yamlEnd) { out.push(''); fixedCount++; }
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (inYaml) { out.push(line); if (i > 0 && line === '---') { inYaml = false; yamlEnd = out.length - 1; } continue; }
    const f = line.match(FENCE_RE); // root level only: no indent, no quote
    if (fence) {
      out.push(line);
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && line.slice(f[1].length).trim() === '') {
        fence = null;
        const next = lines[i + 1];
        if (next !== undefined && next.trim() !== '' && !/^\s*>/.test(next)) { out.push(''); fixedCount++; }
      }
      continue;
    }
    if (line.trim() === '$$') inMath = !inMath;
    if (!inMath && f) { blankBefore(); fence = f[1]; out.push(line); continue; }
    if (!inMath && /^#{1,6} \S/.test(line)) {
      blankBefore();
      out.push(line);
      const next = lines[i + 1];
      if (next !== undefined && next.trim() !== '') { out.push(''); fixedCount++; }
      continue;
    }
    out.push(line);
  }
  return { text: out.join('\n'), fixedCount };
}

// "- last item." directly followed by a paragraph: the paragraph becomes part of the list item (lazy continuation).
function fixListParagraphBreak(text) {
  const listRe = /^([-*+]|\d{1,9}[.)]) \S/;
  let fixedCount = 0;
  const res = mapProseLines(text, (line, i, all) => {
    const prev = all[i - 1];
    if (prev === undefined || !listRe.test(prev) || !/[.!?]["')\]*_]*\s*$/.test(prev)) return line;
    if (/^\s/.test(line) || line.trim() === '' || listRe.test(line)) return line;
    if (/^(#|>|\||```|~~~|\$\$|---|\*\*\*|<|!\[|\[\^)/.test(line)) return line;
    if (!/^[\p{L}\p{N}*_("'`]/u.test(line)) return line;
    fixedCount++;
    return '\n' + line;
  });
  return { text: res.text, fixedCount };
}

// "| $$x^2$$ |" inside a table: display math breaks the row. Use inline math.
function fixTableDisplayMath(text) {
  return mapProseLines(text, (line) => {
    if (!/^\s*\|/.test(line) || !line.includes('$$')) return line;
    return line.replace(/(`+)[^`]*?\1|\$\$([^$\n]+?)\$\$/g, (x, tick, inner) => (tick ? x : '$' + inner.trim() + '$'));
  });
}

module.exports = { fixArtifactWrappers, fixSplitCallouts, fixBlockSpacing, fixListParagraphBreak, fixTableDisplayMath };
