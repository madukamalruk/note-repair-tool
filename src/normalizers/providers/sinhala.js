'use strict';
// Sinhala pack (Claude / ChatGPT / Gemini answers in Sinhala).
//  - zero-width spaces, word joiners and stray BOMs are removed. ZWJ (U+200D) and ZWNJ (U+200C) are NEVER
//    touched: they build conjuncts such as ශ්‍රී and ක්‍ය (yansaya/rakaransaya) and removing them changes the word.
//  - punctuation spacing next to Sinhala text
//  - bold/italic markers that cut a letter in two (a vowel sign left outside **...**) or that CommonMark
//    cannot close because of punctuation:  **(වචනය)**ක්  ->  (**වචනය**)ක්
const { mapProseLines, maskInline } = require('../../core/prose');

const SI = '඀-෿';
const SI_RE = new RegExp('[' + SI + ']');
const ZWJ = '‍', ZWNJ = '‌';
// combining signs: anusvara/visarga, al-lakuna, vowel signs, and the joiners that glue a conjunct together
const isMark = (ch) => !!ch && /[ඁ-ඃ්ා-ෟෲෳ‌‍]/.test(ch);
const isConsonant = (ch) => !!ch && /[ක-ෆ]/.test(ch);
const isSpace = (ch) => ch === undefined || ch === '' || /\s/.test(ch);
const isPunct = (ch) => !!ch && /[\p{P}\p{S}]/u.test(ch) && ch !== '\u0000';
const isWordy = (ch) => !isSpace(ch) && !isPunct(ch);
const isSinhalaish = (ch) => !!ch && (SI_RE.test(ch) || ch === ZWJ || ch === ZWNJ);
const OPENERS = '([{"\'“‘«';
const CLOSERS = ')]}"\'”’»';

function fixInvisibleChars(text) {
  return mapProseLines(text, (line, i) => {
    if (!/[​⁠﻿]/.test(line)) return line;
    const [m, restore] = maskInline(line, { links: false });
    let out = m.replace(/[​⁠]/g, '');
    out = i === 0 ? out.replace(/(?!^)﻿/g, '') : out.replace(/﻿/g, '');
    return out === m ? line : restore(out);
  });
}

function fixPunctuationSpacing(text) {
  const before = new RegExp('([' + SI + '‌‍]) +([.,;:!?])(?=\\s|$|[' + SI + '])', 'g');
  const after = new RegExp('([' + SI + '])([,;:!?])(?=[' + SI + '])', 'g');
  return mapProseLines(text, (line) => {
    if (!SI_RE.test(line)) return line;
    const [m, restore] = maskInline(line);
    if (/^\s*\|/.test(m)) return line; // table rows: cell padding is not punctuation spacing
    const out = m.replace(before, '$1$2').replace(after, '$1$2 ');
    return out === m ? line : restore(out);
  });
}

// Positions of an emphasis delimiter (** or *) that are candidates for pairing.
function delimiterPositions(s, d) {
  const pos = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '*') continue;
    let j = i; while (s[j] === '*') j++;
    const run = j - i;
    if (run === d.length) {
      const prev = s[i - 1], next = s[j];
      const bullet = d === '*' && /^\s*$/.test(s.slice(0, i)) && isSpace(next);
      const spaced = isSpace(prev) && isSpace(next);
      if (!bullet && !spaced && s[i - 1] !== '\\') pos.push(i);
    }
    i = j - 1;
  }
  return pos;
}

function fixEmphasisPair(s, o, c, L) {
  let content = s.slice(o + L, c);
  let head = s.slice(0, o);
  let tail = s.slice(c + L);
  // A: signs right after the closing marker belong to the last letter inside
  let k = 0;
  for (;;) {
    while (isMark(tail[k])) k++;
    if (k > 0 && (tail[k - 1] === ZWJ) && isConsonant(tail[k])) { k++; continue; }
    break;
  }
  if (k > 0) { content += tail.slice(0, k); tail = tail.slice(k); }
  // B: signs right after the opening marker belong to the letter before it
  let b = 0;
  while (isMark(content[b])) b++;
  if (b > 0 && b < content.length) { head += content.slice(0, b); content = content.slice(b); }
  // C: punctuation that keeps CommonMark from opening/closing the span, next to Sinhala text
  const before = head[head.length - 1], after = tail[0];
  const closeBad = isPunct(content[content.length - 1]) && isWordy(after) && isSinhalaish(after);
  const openBad = isPunct(content[0]) && isWordy(before) && isSinhalaish(before);
  if (closeBad || openBad) {
    let lead = 0; while (lead < content.length && isPunct(content[lead])) lead++;
    let trail = 0; while (trail < content.length - lead && isPunct(content[content.length - 1 - trail])) trail++;
    const leadStr = content.slice(0, lead), trailStr = content.slice(content.length - trail);
    const moveLead = openBad || (lead > 0 && [...leadStr].every(ch => OPENERS.includes(ch)));
    const moveTrail = closeBad || (trail > 0 && [...trailStr].every(ch => CLOSERS.includes(ch)));
    const core = content.slice(moveLead ? lead : 0, content.length - (moveTrail ? trail : 0));
    if (core.trim() !== '' && !isSpace(core[0]) && !isSpace(core[core.length - 1])) {
      head += moveLead ? leadStr : '';
      tail = (moveTrail ? trailStr : '') + tail;
      content = core;
    }
  }
  const d = s.slice(o, o + L);
  return head + d + content + d + tail;
}

function fixEmphasisLine(line) {
  if (!SI_RE.test(line) || !line.includes('*')) return line;
  const [m, restore] = maskInline(line);
  let s = m;
  for (const d of ['**', '*']) {
    const pos = delimiterPositions(s, d);
    const pairs = [];
    for (let i = 0; i + 1 < pos.length; i += 2) pairs.push([pos[i], pos[i + 1]]);
    for (let p = pairs.length - 1; p >= 0; p--) s = fixEmphasisPair(s, pairs[p][0], pairs[p][1], d.length);
  }
  return s === m ? line : restore(s);
}

function fixSinhalaEmphasis(text) {
  return mapProseLines(text, fixEmphasisLine);
}

module.exports = { fixInvisibleChars, fixPunctuationSpacing, fixSinhalaEmphasis, fixEmphasisLine };
