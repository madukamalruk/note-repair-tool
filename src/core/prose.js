'use strict';
// Helpers for the provider packs: visit only prose, never code fences, YAML front matter or $$ math blocks,
// and hide inline code, inline math, links and URLs from line-level rewrites.

const FENCE_RE = /^(`{3,}|~{3,})/;

// Splits a line into its quote/indent prefix ("> > ", "   ") and the rest.
function splitPrefix(line) {
  const m = line.match(/^[ \t]*(?:>[ \t]?)*/);
  return [m[0], line.slice(m[0].length)];
}

// Calls fn(line, index, lines) for every prose line and replaces it with the result.
// Returns { text, fixedCount } where fixedCount is the number of lines that changed.
function mapProseLines(text, fn) {
  const lines = text.split('\n');
  let inYaml = lines[0] === '---';
  let fence = null;     // the opening fence marker while inside a code block
  let inMath = false;
  let fixedCount = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (inYaml) { if (i > 0 && /^(---|\.\.\.)\s*$/.test(line)) inYaml = false; continue; }
    const bare = splitPrefix(line)[1].trim();
    const f = bare.match(FENCE_RE);
    if (fence) { if (f && f[1][0] === fence[0] && f[1].length >= fence.length && bare.slice(f[1].length).trim() === '') fence = null; continue; }
    if (f) { fence = f[1]; continue; }
    if (bare === '$$') { inMath = !inMath; continue; }
    if (inMath) continue;
    const out = fn(line, i, lines);
    if (out !== line) { lines[i] = out; fixedCount++; }
  }
  return { text: lines.join('\n'), fixedCount };
}

// Replaces inline code, inline/display math, Markdown links/URLs and wikilinks with placeholders.
// Returns [masked, restore] where restore(maskedText) puts the originals back.
function maskInline(line, { links = true } = {}) {
  const stash = [];
  const put = (m) => { stash.push(m); return '\u0000' + (stash.length - 1) + '\u0000'; };
  let s = line.replace(/(`+)[^`]*?\1/g, put);
  s = s.replace(/\$\$[^$]*\$\$|(?<![\\$])\$(?=\S)[^$\n]*?[^\s\\]\$(?!\$)|(?<![\\$])\$[^\s$]\$/g, put);
  if (links) {
    s = s.replace(/\[\[[^\]]*\]\]|\]\([^)\s]*\)|<https?:[^>]*>|https?:\/\/[^\s)>\]]+/g, put);
  }
  const restore = (t) => t.replace(/\u0000(\d+)\u0000/g, (_, n) => stash[+n]);
  return [s, restore];
}

module.exports = { FENCE_RE, splitPrefix, mapProseLines, maskInline };
