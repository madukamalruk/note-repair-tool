'use strict';
// Google Gemini quirks: [cite] markers, lone-$ math fences, STATUS progress lines.

// V36/V37: remove [cite: ...] markers only (Source notes and chunk lines are kept on purpose)
function fixLeaks(text) {
  // Only [cite: ...] markers are removed. "(Source N ...)" notes and the chunk-boundary
  // lines (STATUS / next-section question / ---) are intentionally kept.
  let fixedCount = 0;
  const lines = text.split('\n');
  let inCode = false;
  const citeRe = /[ \t]*\[cite(?::\s*[\d\s,\u2013-]*)?\]|\[cite_(?:start|end)\]/g;
  const out = lines.map(line => {
    if (line.replace(/^[>\s]*/, '').startsWith('```')) { inCode = !inCode; return line; }
    if (inCode) return line;
    const cleaned = line.replace(citeRe, '');
    if (cleaned !== line) fixedCount++;
    return cleaned;
  });
  return { text: out.join('\n'), fixedCount };
}

// V44: display math fenced by a LONE "$" line ("> $" ... "> $"), which Gemini often writes for block math, is turned into
// "$$" ... "$$". The old version did replace('$', '$$'), and in a JavaScript replacement string '$$' means ONE '$',
// so it never changed anything while still reporting a fix. Now it only converts properly PAIRED fences whose content looks
// like math, in callouts and at the root, and also repairs a "$$" ... "$" mismatch.
function fixSingleDollarMathBlocks(text) {
  let fixedCount = 0;
  const lines = text.split('\n');
  const bareOf = l => l.replace(/^[ \t>]*/, '').trim();
  const isFence = b => b === '$' || b === '$$';
  let inCode = false;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].replace(/^[ \t>]*/, '').startsWith('```')) { inCode = !inCode; continue; }
    if (inCode) continue;
    if (!isFence(bareOf(lines[i]))) continue;
    let j = i + 1, paired = false, mathy = false;
    for (; j < lines.length && j - i <= 60; j++) {
      const b = bareOf(lines[j]);
      if (isFence(b)) { paired = true; break; }
      if (b === '' || /^#{1,6}\s/.test(b) || /^\[!/.test(b) || b.startsWith('```')) break;
      if (/[\\^_=]/.test(b)) mathy = true;
    }
    if (!paired) continue;
    if (bareOf(lines[i]) === '$$' && bareOf(lines[j]) === '$$') { i = j; continue; }
    if (mathy) {
      for (const k of [i, j]) {
        if (bareOf(lines[k]) === '$') { lines[k] = lines[k].replace('$', () => '$$'); fixedCount++; }
      }
    }
    i = j;
  }
  return { text: lines.join('\n'), fixedCount };
}

// V44: STATUS lines keep their raw LaTeX in "Notation [\text{lux}, F_s, ...]". Markdown eats the backslashes and italicises
// the underscores, so the progress line looked like garbage. The notation list is shown literally (inline code).
function fixStatusLines(text) {
  let fixedCount = 0;
  const out = text.split('\n').map(line => {
    // also heals the damaged form  Notation $[\hat{i}, \nabla$, \text{div}, ...]  (stray $ from the old math wrapper)
    const m = line.match(/^([ \t>]*STATUS:[^\n]*?\bNotation )\$?\[([^\n]*?)\]((?: \| Next\b[^\n]*)?)$/);
    if (!m || m[2].includes('`') || !/[\\_^{$]/.test(m[2])) return line;
    fixedCount++;
    return m[1] + '[`' + m[2].replace(/(?<!\\)\$/g, '') + '`]' + m[3];
  });
  return { text: out.join('\n'), fixedCount };
}

module.exports = { fixLeaks, fixSingleDollarMathBlocks, fixStatusLines };
