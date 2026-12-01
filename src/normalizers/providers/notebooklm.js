'use strict';
// NotebookLM quirks: ">" inside wrapped math, nested bold in parentheses.

// V45: NotebookLM turns a ">" (greater than) inside math into a line break followed by ">" ("n + 1" / "> \frac{...}"),
// which Markdown reads as a blockquote: the formula breaks and the rest of the paragraph is quoted. A line that starts with
// ">" while the previous line left a $ or $$ formula OPEN is joined back with " > ", but only when the formula closes within
// a few lines (never inside a real [!callout]), and the quote marks the break dragged onto the following lines are removed.
function fixGreaterThanInMath(text) {
  let fixedCount = 0;
  const state = (s, start) => {
    let st = start;
    const t = s.replace(/\\\$/g, '  ').replace(/`[^`\n]*`/g, m => ' '.repeat(m.length));
    for (let i = 0; i < t.length; i++) {
      if (t[i] !== '$') continue;
      if (t[i + 1] === '$') { if (st === 2) st = 0; else if (st === 0) st = 2; i++; }
      else if (st === 1) st = 0; else if (st === 0) st = 1;
    }
    return st;
  };
  const unquote = l => l.replace(/^[ \t]*>[ \t]?/, '');
  const isHeader = l => /^[ \t]*>[ \t]*\[!/.test(l);
  const lines = text.split('\n');
  const out = [];
  let inCode = false, st = 0, stray = false, callout = false;
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    const t = line.trim();
    if (/^```/.test(t.replace(/^>\s*/, ''))) { inCode = !inCode; st = 0; out.push(line); continue; }
    if (inCode) { out.push(line); continue; }
    if (t === '') { st = 0; stray = false; callout = false; out.push(line); continue; }
    if (isHeader(line)) callout = true;
    if (stray && !callout && /^[ \t]*>/.test(line) && !isHeader(line)) line = unquote(line);
    if (st !== 0 && /^[ \t]*>/.test(lines[i]) && !isHeader(lines[i]) && (!callout || (st === 1 && /^[ \t]*>/.test(out[out.length - 1] || '')))) {
      let combined = out[out.length - 1], cur = st, k = i, ok = false;
      while (k < lines.length && k - i < 6 && /^[ \t]*>/.test(lines[k]) && !isHeader(lines[k])) {
        const piece = unquote(lines[k]).replace(/^\s+/, '');
        combined += ' > ' + piece;
        cur = state(piece, cur);
        k++;
        if (cur === 0) { ok = true; break; }
      }
      if (ok) {
        out[out.length - 1] = combined;
        fixedCount++;
        stray = !callout;
        st = 0;
        i = k - 1;
        continue;
      }
    }
    // a line that is only "$" or "$$" is a fence of a block formula, not an open inline formula
    st = /^[ \t>]*\${1,2}[ \t]*$/.test(line) ? 0 : state(line, st);
    out.push(line);
  }
  return { text: out.join('\n'), fixedCount };
}

// V42: NotebookLM writes "**A (**B**) C" : the outer bold is opened but never closed because a nested bold pair sits
// inside parentheses. Drop the inner pair and close the outer one at the end of the sentence.
function fixNestedBold(text) {
  let fixedCount = 0;
  const lines = text.split('\n');
  let inCode = false;
  let inMath = false;
  const out = lines.map(l => {
    const bare = l.replace(/^[ \t>]*/, '');
    if (bare.startsWith('```')) { inCode = !inCode; return l; }
    if (inCode) return l;
    if (bare === '$$') { inMath = !inMath; return l; }
    if (inMath || !l.includes('**')) return l;
    const stash = [];
    const masked = l.replace(/`[^`\n]*`|\$\$[^\n]*?\$\$|\$[^$\n]+\$/g, m => { stash.push(m); return '\u0000' + (stash.length - 1) + '\u0000'; });
    const total = (masked.match(/\*\*/g) || []).length;
    if (total % 2 === 0) return l;
    // a parenthesised pair "(**X**)" that sits after an odd number of markers means an outer bold was left open:
    // close it right after the parenthesis.
    const re = /\(\*\*([^*\n]+?)\*\*\)/g;
    let hit = null, m;
    while ((m = re.exec(masked))) {
      if (((masked.slice(0, m.index).match(/\*\*/g) || []).length) % 2 === 1) { hit = m; break; }
    }
    if (!hit) return l;
    const fixed = masked.slice(0, hit.index) + '(' + hit[1] + ')**' + masked.slice(hit.index + hit[0].length);
    fixedCount++;
    return fixed.replace(/\u0000(\d+)\u0000/g, (m, i) => stash[Number(i)]);
  });
  return { text: out.join('\n'), fixedCount };
}

module.exports = { fixGreaterThanInMath, fixNestedBold };
