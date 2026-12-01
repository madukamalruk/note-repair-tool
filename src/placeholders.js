'use strict';
// Image / screenshot slots.

function isPlaceholderLine(bare) {
  return bare.startsWith('[Paste Screenshot') || bare.startsWith('[\u{1F5BC}') || bare.startsWith('[\u{1F916}');
}

function findPlaceholders(text) {
  const res = [];
  const lines = text.split('\n');
  let inCode = false;
  for (let i = 0; i < lines.length; i++) {
    const bare = lines[i].replace(/^[>\s]*/, '');
    if (bare.startsWith('```')) { inCode = !inCode; continue; }
    if (inCode || !isPlaceholderLine(bare)) continue;
    res.push({ line: i, kind: bare.startsWith('[\u{1F916}') ? 'prompt' : 'paste' });
  }
  return res;
}

module.exports = { isPlaceholderLine, findPlaceholders };
