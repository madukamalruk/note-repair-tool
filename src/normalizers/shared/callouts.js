'use strict';
// Obsidian callouts: embedded callouts, fold markers, math inside callouts.

function fixEmbeddedCallouts(text) {
  let lines = text.split('\n');
  let out = [];
  let fixedCount = 0;
  let inCodeBlock = false;

  const calloutRegex = /^(.*?)\s*\[!(note|info|todo|warning|caution|danger|error|bug|tip|hint|success|check|done|question|help|faq|example|quote|cite|abstract|summary|tldr|important|attention)\]([+-]?)\s*(.*)$/i;

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    
    if (line.trim().startsWith('```')) {
      inCodeBlock = !inCodeBlock;
    }

    if (!inCodeBlock) {
      let match = line.match(calloutRegex);
      if (match) {
        let prefix = match[1];
        let type = match[2];
        let fold = ''; // V41: never foldable
        let suffix = match[4];

        if (prefix.trim() === '>' || prefix.trim() === '') {
          if (!prefix.includes('>')) {
             out.push(`> [!${type}]${fold} ${suffix}`);
             fixedCount++;
             continue;
          } else {
             out.push(line);
             continue;
          }
        }

        if (prefix.endsWith('`')) {
          out.push(line);
          continue;
        }

        let cleanPrefix = prefix.trimEnd();

        // B7: "Use the [!tip] syntax" mentions a callout mid-sentence. Only split it off when it is glued
        // to a table row / quote marker or follows the end of a sentence.
        if (!/[>|.!?:;]$/.test(cleanPrefix)) {
          out.push(line);
          continue;
        }

        if (cleanPrefix.startsWith('|') && !cleanPrefix.endsWith('|')) {
          cleanPrefix += ' |';
        }

        if (cleanPrefix.length > 0) {
          out.push(cleanPrefix);
          out.push('');
        }
        out.push(`> [!${type}]${fold} ${suffix}`);
        fixedCount++;
        continue;
      }
    }
    out.push(line);
  }
  
  return { text: out.join('\n'), fixed: fixedCount > 0 };
}

function fixCallouts(text) {
  let lines = text.split('\n');
  let out = [];
  let fixedCount = 0;
  let inCode = false;

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];

    if (line.replace(/^[>\s]*/, '').startsWith('```')) inCode = !inCode;

    // V41: callouts are never collapsible: [!type]- and [!type]+ become [!type]
    if (!inCode) {
      const unfolded = line.replace(/^([ \t]*(?:>[ \t]*)+)\[!([a-zA-Z0-9_-]+)\][-+](?=\s|$)/, '$1[!$2]');
      if (unfolded !== line) { line = unfolded; fixedCount++; }
    }

    if (line.includes('$$>') || line.includes(' >$$')) {
      line = line.replace(/\$\$>\s*/g, '$$\n> ');
      line = line.replace(/\s*>\$\$/g, '\n> $$');
      line = line.replace(/\s*>\s*\\\\/g, ' \\\\');
      fixedCount++;
    }

    if (line.trim() === '>' && out.length > 0 && out[out.length - 1].trim() === '>') {
      fixedCount++;
      continue;
    }

    // V36: an empty '>' line that ends a callout (next line is not quoted) is dropped
    if (!inCode && /^[ \t]*>[ \t]*$/.test(line)) {
      const next = i + 1 < lines.length ? lines[i + 1] : '';
      if (!/^[ \t]*>/.test(next)) {
        fixedCount++;
        out.push('');
        continue;
      }
    }

    out.push(line);
  }

  return { text: out.join('\n'), fixedCount };
}

// V37: inside a callout, a $$ block whose middle lines lost the '> ' prefix ends the callout
// early and breaks the equation. Re-prefix those lines (only when the closing $$ is found).
function fixCalloutMath(text) {
  let fixedCount = 0;
  const lines = text.split('\n');
  const out = [];
  const dollars = s => (s.replace(/`[^`]*`/g, '').match(/\$\$/g) || []).length;
  const isQuote = s => /^\s*>/.test(s);
  let inCode = false;
  let mathOpen = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const bare = line.replace(/^[>\s]*/, '');
    if (bare.startsWith('```')) { inCode = !inCode; mathOpen = false; out.push(line); continue; }
    if (inCode) { out.push(line); continue; }

    if (isQuote(line)) {
      if (dollars(bare) % 2 === 1) mathOpen = !mathOpen;
      out.push(line);
      continue;
    }
    if (!mathOpen) { out.push(line); continue; }

    let close = -1;
    let closeQuoted = false;
    for (let j = i; j < Math.min(lines.length, i + 40); j++) {
      if (/^#{1,6}\s/.test(lines[j])) break;
      if (dollars(lines[j].replace(/^[>\s]*/, '')) % 2 === 1) { close = j; closeQuoted = isQuote(lines[j]); break; }
    }
    if (close === -1) { mathOpen = false; out.push(line); continue; }

    const last = closeQuoted ? close - 1 : close;
    for (let j = i; j <= last; j++) {
      const raw = lines[j];
      if (isQuote(raw)) { out.push(raw); continue; }
      out.push(raw.trim() === '' ? '>' : '> ' + raw);
      fixedCount++;
    }
    i = last;
    mathOpen = closeQuoted;
  }
  return { text: out.join('\n'), fixedCount };
}

module.exports = { fixEmbeddedCallouts, fixCallouts, fixCalloutMath };
