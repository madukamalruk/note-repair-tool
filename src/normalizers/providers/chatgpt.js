'use strict';
// ChatGPT pack: citation artifacts, glued headings, fence info strings and indentation, under-indented
// nested lists, and bold labels glued to the following word.
const { FENCE_RE, splitPrefix, mapProseLines, maskInline } = require('../../core/prose');

// ":contentReference[oaicite:3]{index=3}", "【4:2†source】", and the private-use citation tokens
// (U+E200 cite U+E202 turn0search3 U+E201) that ChatGPT leaves in copied answers.
function fixCitationArtifacts(text) {
  return mapProseLines(text, (line) => {
    if (!/contentReference|oaicite|【|[-]/.test(line)) return line;
    let l = line
      .replace(/[ \t]*:?contentReference\[oaicite:\d+\](?:\{index=\d+\})?/g, '')
      .replace(/[ \t]*\[oaicite:\d+\]/g, '')
      .replace(/[ \t]*【\d+(?::\d+)?†[^】\n]*】/g, '')
      .replace(/[ \t]*[^\n]*/g, '')
      .replace(/[-]/g, '');
    return l.trimEnd() === '' ? '' : l.trimEnd() + (/\S {2}$/.test(line) ? '  ' : '');
  });
}

// "##Heading" -> "## Heading". Two or more hashes only, so #tags stay tags.
function fixHeadingSpace(text) {
  return mapProseLines(text, (line) => line.replace(/^([ \t]*(?:>[ \t]?)*[ \t]*)(#{2,6})(?=[^\s#])/, '$1$2 '));
}

const KNOWN_LANGS = new Set(['python', 'py', 'javascript', 'js', 'typescript', 'ts', 'jsx', 'tsx', 'json', 'bash', 'sh', 'shell',
  'zsh', 'powershell', 'ps1', 'c', 'cpp', 'c++', 'csharp', 'cs', 'java', 'kotlin', 'go', 'rust', 'ruby', 'php', 'swift', 'sql',
  'html', 'css', 'scss', 'xml', 'yaml', 'yml', 'toml', 'ini', 'markdown', 'md', 'matlab', 'octave', 'r', 'julia', 'lua', 'perl',
  'mermaid', 'latex', 'tex', 'tikz', 'text', 'plaintext', 'diff', 'dockerfile', 'makefile', 'cmake', 'verilog', 'vhdl', 'asm',
  'arduino', 'dart', 'scala', 'haskell', 'graphql', 'nginx', 'csv', 'dataview', 'dataviewjs']);

// Fence info strings: "``` Python" -> "```python"; a closing fence inside a list item is aligned with its opening fence.
function fixFences(text) {
  const lines = text.split('\n');
  let fixedCount = 0;
  let open = null; // { marker, indent }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const [prefix, rest] = splitPrefix(line);
    const f = rest.match(FENCE_RE);
    if (!f) continue;
    const marker = f[1];
    const info = rest.slice(marker.length);
    if (!open) {
      let out = line;
      const word = info.trim();
      if (/^[A-Za-z][\w+#-]*$/.test(word) && KNOWN_LANGS.has(word.toLowerCase()) && info !== word.toLowerCase()) {
        out = prefix + marker + word.toLowerCase();
      }
      if (out !== line) { lines[i] = out; fixedCount++; }
      open = { marker, prefix };
    } else if (marker[0] === open.marker[0] && marker.length >= open.marker.length && info.trim() === '') {
      // only realign plain indentation (list items), never quote prefixes
      if (!/>/.test(prefix) && !/>/.test(open.prefix) && prefix !== open.prefix && /^ *$/.test(prefix) && /^ +$/.test(open.prefix)) {
        lines[i] = open.prefix + rest.trimEnd();
        fixedCount++;
      }
      open = null;
    }
  }
  return { text: lines.join('\n'), fixedCount };
}

// A nested list item indented less than its parent's content ("1. Parent" then "  - child") is not nested in
// CommonMark; it starts a new list. Indent it to the parent's content column.
function fixNestedListIndent(text) {
  const itemRe = /^( *)([-*+]|\d{1,9}[.)])( +)(?=\S)/;
  let stack = []; // { indent, content }
  return mapProseLines(text, (line) => {
    if (line.trim() === '') return line;
    const m = line.match(itemRe);
    if (!m) {
      const ind = line.match(/^ */)[0].length;
      if (ind === 0 || /^\s*(#|>|\|)/.test(line)) stack = [];
      return line;
    }
    let indent = m[1].length;
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    let out = line;
    const parent = stack[stack.length - 1];
    if (parent && indent < parent.content) {
      out = ' '.repeat(parent.content) + line.slice(indent);
      indent = parent.content;
    }
    const pad = m[3].length > 4 ? 1 : m[3].length;
    stack.push({ indent, content: indent + m[2].length + pad });
    return out;
  });
}

// "**Note:**text" renders literally: a closing ** after punctuation must be followed by a space or punctuation.
// Insert the missing space before a Latin letter or digit (Sinhala is handled by the Sinhala pack).
function fixBoldPunctuation(text) {
  return mapProseLines(text, (line) => {
    if (!line.includes('**')) return line;
    const [m, restore] = maskInline(line);
    const out = m.replace(/(?<![\p{L}\p{N}*\\])\*\*(?=[^\s*])([^*\n]*?[.,:;!?)\]"'’”])\*\*(?=[A-Za-z0-9])/gu, '**$1** ');
    return out === m ? line : restore(out);
  });
}

module.exports = { fixCitationArtifacts, fixHeadingSpace, fixFences, fixNestedListIndent, fixBoldPunctuation, KNOWN_LANGS };
