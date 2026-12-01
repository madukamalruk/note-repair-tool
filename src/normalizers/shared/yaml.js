'use strict';
// YAML frontmatter and template placeholders.

// V40: only a REAL frontmatter block is touched. The old version took any "---" within the first 10 lines
// (for example a horizontal rule) as the opening, threw away everything above it and stripped the "#" of
// headings below it, which deleted the first paragraphs of notes without frontmatter.
function fixYaml(text) {
  const lines = text.split('\n');
  let openIdx = 0;
  while (openIdx < lines.length && lines[openIdx].trim() === '') openIdx++;
  if (openIdx >= lines.length || lines[openIdx].trim() !== '---') return { text, fixed: false };

  let closeIdx = -1;
  for (let i = openIdx + 1; i < Math.min(lines.length, openIdx + 31); i++) {
    if (lines[i].trim() === '---') { closeIdx = i; break; }
  }
  if (closeIdx === -1) return { text, fixed: false };

  const yamlBody = lines.slice(openIdx + 1, closeIdx);
  const keyRe = /^\s*(?:#+\s*)?(?:\*\*)?[A-Za-z_][\w\- ]*(?:\*\*)?\s*:/;
  const itemRe = /^\s*-\s+\S/;
  const contRe = /^\s+\S/;
  for (const l of yamlBody) {
    if (l.trim() === '') continue;
    if (!(keyRe.test(l) || itemRe.test(l) || contRe.test(l))) return { text, fixed: false };
  }

  let changed = openIdx > 0;
  const cleanBody = [];
  for (const l of yamlBody) {
    if (l.trim() === '') { changed = true; continue; }
    const stripped = l.replace(/^(\s*)#+\s*/, '$1');
    if (stripped !== l) changed = true;
    cleanBody.push(stripped);
  }
  if (!changed) return { text, fixed: false };

  return { text: ['---', ...cleanBody, '---', ...lines.slice(closeIdx + 1)].join('\n'), fixed: true };
}

// V36: Obsidian only expands {{date}} when a template is inserted, so the AI's literal
// "Date: {{date:YYYY-MM-DD}}" stays as text. Fill it with today's date inside the YAML only.
function fixDatePlaceholder(text) {
  const lines = text.split('\n');
  if (!lines[0] || lines[0].trim() !== '---') return { text, fixed: false };
  let close = -1;
  for (let i = 1; i < Math.min(lines.length, 30); i++) {
    if (lines[i].trim() === '---') { close = i; break; }
  }
  if (close === -1) return { text, fixed: false };

  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const iso = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  let fixed = false;
  for (let i = 1; i < close; i++) {
    lines[i] = lines[i].replace(/\{\{\s*date\s*(?::\s*YYYY-MM-DD\s*)?\}\}/i, () => { fixed = true; return iso; });
  }
  return { text: lines.join('\n'), fixed };
}

module.exports = { fixYaml, fixDatePlaceholder };
