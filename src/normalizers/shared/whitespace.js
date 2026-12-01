'use strict';
// Whitespace, blank lines, horizontal rules and list tightness.

function fixIndentation(text) {
  let fixedCount = 0;
  let lines = text.split(/\r?\n/); // Normalize \r\n to \n array
  let inCodeBlock = false;
  let fenceLang = '';

  let out = lines.map((line, i) => {
    const t = line.trim();
    if (t.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      fenceLang = inCodeBlock ? t.slice(3).trim().toLowerCase() : '';
    } else if (inCodeBlock && fenceLang !== 'mermaid') {
      // B5: code is verbatim (Makefile tabs, Python indentation, trailing spaces in heredocs)
      return line;
    }

    // Strip trailing whitespace to avoid parse errors later...
    let l = line.trimEnd();
    // B6: ...but keep a Markdown hard line break (2+ trailing spaces before another text line) as exactly two spaces
    const next = lines[i + 1];
    if (!inCodeBlock && / {2,}$/.test(line) && t.replace(/^[>\s]*/, '') !== '' && !/^(```|#|\|)/.test(t) && !t.endsWith('|') &&
        next !== undefined && next.trim() !== '') {
      l += '  ';
    }

    // Convert leading tabs to 4 spaces (Obsidian standard) outside of codeblocks
    // Inside Mermaid blocks (Mermaid prefers spaces over tabs) we convert tabs to 2 spaces.
    const leadingTabs = l.match(/^\t+/);
    if (leadingTabs) {
      let spaceLen = inCodeBlock ? 2 : 4;
      l = l.replace(/^\t+/, ' '.repeat(spaceLen * leadingTabs[0].length));
      fixedCount++;
    }

    if (l !== line) fixedCount++;
    return l;
  });

  return { text: out.join('\n'), fixedCount };
}

function fixSpacing(text) {
  // V36: at most ONE blank line between elements (code fences are left untouched)
  const lines = text.split('\n');
  const out = [];
  let inCode = false;
  let blank = 0;
  for (const line of lines) {
    const bare = line.replace(/^[>\s]*/, '');
    if (bare.startsWith('```')) inCode = !inCode;
    if (!inCode && line.trim() === '') {
      blank++;
      if (blank > 1) continue;
    } else {
      blank = 0;
    }
    out.push(line);
  }
  return out.join('\n');
}

// Ensure blank line before and after --- to prevent it from turning previous lines into H2
function fixHorizontalRules(text) {
  const original = text;
  const lines = text.split('\n');
  const out = [];
  let inYaml = false;
  let inCodeBlock = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();

    // Track code fences — never modify anything inside a code block
    if (t.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      out.push(line);
      continue;
    }
    if (inCodeBlock) {
      out.push(line);
      continue;
    }
    
    if (i === 0 && t === '---') {
      inYaml = true;
      out.push(line);
      continue;
    }
    if (inYaml && t === '---') {
      inYaml = false;
      out.push(line);
      continue;
    }
    
    if (!inYaml && t === '---') {
      if (out.length > 0 && out[out.length - 1].trim() !== '') {
        out.push(''); // Blank line before
      }
      out.push(line);
      if (i + 1 < lines.length && lines[i + 1].trim() !== '') {
        out.push(''); // Blank line after
      }
    } else {
      out.push(line);
    }
  }
  const result = out.join('\n');
  return { text: result, fixed: result !== original };
}

// V37: remove the blank line between two consecutive list items (tight, textbook-style lists)
function fixLooseLists(text) {
  const lines = text.split('\n');
  const itemRe = /^([ \t]*(?:>[ \t]*)*)([*+-]|\d+[.)])[ \t]+\S/;
  const depth = s => (s.match(/>/g) || []).length;
  const out = [];
  let inCode = false;
  let fixedCount = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const bare = line.replace(/^[>\s]*/, '');
    if (bare.startsWith('```')) inCode = !inCode;
    if (!inCode && bare === '' && out.length > 0 && i + 1 < lines.length) {
      const prev = out[out.length - 1].match(itemRe);
      let j = i + 1;
      while (j < lines.length && lines[j].replace(/^[>\s]*/, '') === '') j++;
      const next = j < lines.length ? lines[j].match(itemRe) : null;
      if (prev && next && depth(prev[1]) === depth(next[1]) && depth(prev[1]) === depth(line)) {
        fixedCount++;
        continue;
      }
    }
    out.push(line);
  }
  return { text: out.join('\n'), fixedCount };
}

module.exports = { fixIndentation, fixSpacing, fixHorizontalRules, fixLooseLists };
