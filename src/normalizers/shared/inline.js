'use strict';
// Inline Markdown: bold, highlights, Dataview conflicts, YouTube links.
const { countPipes, isSeparatorRow } = require('../../core/text');

function fixBoldFormatting(text) {
  // V36: strictly line-local. The old global regex merged paragraphs, math blocks and callouts
  // into one line whenever a single '**' was unbalanced.
  const lines = text.split('\n');
  let inCode = false;
  let inMath = false;
  const out = lines.map(line => {
    const bare = line.trim().replace(/^[>\s]*/, '');
    if (bare.startsWith('```')) { inCode = !inCode; return line; }
    if (inCode) return line;
    if (bare === '$$') { inMath = !inMath; return line; }
    if (inMath || !line.includes('**')) return line;

    const stash = [];
    const masked = line.replace(/`[^`\n]*`|\$\$[^\n]*?\$\$|\$[^$\n]+\$/g, m => {
      stash.push(m);
      return '\u0000' + (stash.length - 1) + '\u0000';
    });
    const fixed = masked.replace(/\*\*((?:(?!\*\*)[^\n])+?)\*\*/g, (m, inner) => {
      const cleaned = inner.trim();
      return cleaned ? '**' + cleaned + '**' : m;
    });
    return fixed.replace(/\u0000(\d+)\u0000/g, (m, i) => stash[Number(i)]);
  });
  const newText = out.join('\n');
  return { text: newText, fixed: newText !== text };
}

function fixBrokenHighlights(text) {
  let fixedCount = 0;
  let lines = text.split('\n');
  let inCodeBlock = false;
  let inMathBlock = false;
  
  let out = lines.map(line => {
    let t = line.trim();
    if (t.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      return line;
    }
    if (t === '$$') {
      inMathBlock = !inMathBlock;
      return line;
    }
    
    if (inCodeBlock || inMathBlock) return line;

    let cleanLine = line.replace(/`[^`]*`/g, '').replace(/\$[^$]*\$/g, '');
    // a "==" with whitespace on both sides is a comparison (x == 5), not a highlight mark
    const isSpace = (c) => c === undefined || /\s/.test(c);
    let matches = [...cleanLine.matchAll(/(?<![=!<>])={2}(?!=)/g)]
      .filter(m => !(isSpace(cleanLine[m.index - 1]) && isSpace(cleanLine[m.index + 2])));

    if (matches.length % 2 !== 0) {
      line = line + '==';
      fixedCount++;
    }
    return line;
  });

  return { text: out.join('\n'), fixedCount };
}

function fixDataviewConflicts(text) {
  let fixedCount = 0;
  let lines = text.split('\n');
  let inTable = false;

  let out = lines.map(line => {
    let t = line.trim();

    if (t.startsWith('|') && countPipes(t) >= 2) {
      inTable = true;
    } else if (inTable && !t.startsWith('|')) {
      inTable = false;
    }

    if (!inTable || !t.startsWith('|')) return line;
    if (isSeparatorRow(line)) return line;

    // keep real ==highlight== pairs out of the Dataview guard
    const highlights = [];
    let modified = line.replace(/(?<![=`\\])==([^\s=](?:[^=\n]*?[^\s=])?)==(?![=`])/g, (m) => {
      highlights.push(m);
      return '\u0000H' + (highlights.length - 1) + '\u0000';
    });
    modified = modified.replace(/(?<!`|\\|\$)={2}(?!`|=)/g, (match, offset, str) => {
      let before = str.slice(0, offset);
      let backtickCount = (before.match(/`/g) || []).length;
      let dollarCount = (before.match(/\$/g) || []).length;
      if (backtickCount % 2 !== 0 || dollarCount % 2 !== 0) return match;
      fixedCount++;
      return '`==`';
    });

    modified = modified.replace(/\[([^\]]+)::([^\]]+)\]/g, (match) => {
      fixedCount++;
      return '`' + match + '`';
    });

    return modified.replace(/\u0000H(\d+)\u0000/g, (_, i) => highlights[+i]);
  });

  return { text: out.join('\n'), fixedCount };
}

function fixYoutubeLinks(text) {
  const ytRegex = /\[([^\]]+)\]\((?:https?:\/\/www\.google\.com\/search\?q=)?(?:https?:\/\/(?:www\.youtube\.com\/watch\?v=|youtu\.be\/))([\w-]+)[^\)]*\)/g;
  let oldText = text;
  let newText = text.replace(ytRegex, (match, title, id) => {
      return `<iframe width="560" height="315" src="https://www.youtube.com/embed/${id}" title="${title}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`;
  });
  return { text: newText, fixed: oldText !== newText };
}

module.exports = { fixBoldFormatting, fixBrokenHighlights, fixDataviewConflicts, fixYoutubeLinks };
