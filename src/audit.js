'use strict';
// Read-only note audit.
const { isPlaceholderLine } = require('./placeholders');
const { countPipes } = require('./core/text');

// options.studyChecks adds the checks for chunked study notes (language drift, skip-style phrases, Final Topic Map).
function auditText(text, options = {}) {
  const study = !!options.studyChecks;
  const issues = [];
  const lines = text.split('\n');
  const add = (i, sev, msg) => issues.push({ line: i, sev, msg, snippet: lines[i].replace(/^[>\s]*/, '').trim().slice(0, 90) });
  const sinhala = /[඀-෿]/;
  const leakRe = /\[cite|\{\{\s*date|contentReference\[oaicite|【\d+(?::\d+)?†|[-]|<\/?(?:antArtifact|antThinking)\b/;
  let lastHeading = 0;
  const skipRe = /(?:&=|=)\s*\\(?:dots|ldots|cdots)\s*(?:&=|=)|\\(?:dots|ldots)\s*&\s*=/;
  const proseSkipRe = new RegExp('\\bsimilarly\\b|\\band so on\\b|after simplification|\u0dc3\u0dd4\u0dc5\u0dd4 \u0d9a\u0dd2\u0dbb\u0dd3\u0db8\u0dd9\u0db1\u0dca.{0,40}\u0dbd\u0db6\u0dcf\u0d9c\u0dad \u0dc4\u0dd0\u0d9a|\u0db8\u0dda \u0d86\u0d9a\u0dcf\u0dbb\u0dba\u0da7\u0db8|\u0db8\u0dda \u0d86\u0d9a\u0dcf\u0dbb\u0dba\u0dd9\u0db1\u0dca\u0db8|\u0d92 \u0d86\u0d9a\u0dcf\u0dbb\u0dba\u0da7\u0db8|\u0d92 \u0d86\u0d9a\u0dcf\u0dbb\u0dba\u0dd9\u0db1\u0dca\u0db8|\u0dc3\u0dcf\u0db0\u0db1\u0dba.{0,80}\u0d9a\u0dc5 \u0dc4\u0dd0\u0d9a', 'i');

  let inCode = false;
  let codeLang = '';
  let inMath = false;
  let mathStart = 0;
  let tableCols = -1;
  let engRun = [];
  const flushRun = () => {
    if (study && engRun.length >= 3) add(engRun[0], 'warn', `English-only block (${engRun.length} lines): language drift?`);
    engRun = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const quoted = /^\s*>/.test(raw);
    const bare = raw.replace(/^[>\s]*/, '');

    if (bare.startsWith('```')) {
      flushRun();
      if (!inCode) {
        inCode = true;
        codeLang = bare.slice(3).trim().toLowerCase();
        if (codeLang === '') {
          // an untagged block full of Markdown is almost always a stray ``` that swallows the note
          let md = 0;
          for (let j = i + 1; j < lines.length && !/^[ \t>]*```\s*$/.test(lines[j]); j++) {
            if (/^[ \t>]*#{1,6} \S/.test(lines[j]) || /^\|.*\|\s*$/.test(lines[j].trim()) || /^[ \t>]*\[!\w+\]/.test(lines[j])) md++;
          }
          if (md >= 2) add(i, 'warn', 'untagged code block that contains Markdown: stray ``` fence? (run Repair)');
        }
        if (quoted && /^(mermaid|tikz|circuitikz|functionplot)/.test(codeLang)) add(i, 'info', `${codeLang} block inside a callout (renders only while every line keeps its '> ' prefix)`);
      } else {
        inCode = false;
        codeLang = '';
      }
      continue;
    }
    if (inCode) {
      if (codeLang.startsWith('functionplot') && !/^(title|xLabel|yLabel|bounds|disableZoom|grid)\s*:|^---/.test(bare) && /%|&&|\|\||\?|\bmod\s*\(/.test(bare)) {
        add(i, 'warn', 'functionplot expression uses %, ?, &&, || or mod and may fail to render');
      }
      continue;
    }

    const noCode = bare.replace(/`[^`]*`/g, '');
    const dollars = (noCode.match(/\$\$/g) || []).length;
    const wasMath = inMath;
    if (dollars % 2 === 1) {
      if (!inMath) mathStart = i;
      inMath = !inMath;
    }
    const isMathLine = wasMath || inMath || dollars > 0;

    if (skipRe.test(bare)) add(i, 'warn', 'possible skipped step (\\dots between equal signs)');
    if (leakRe.test(bare)) add(i, 'warn', 'leftover [cite], {{date}}, citation or artifact tag: run Repair');

    const h = !quoted && raw.match(/^(#{1,6})\s+\S/);
    if (h) {
      const level = h[1].length;
      if (lastHeading > 0 && level > lastHeading + 1) add(i, 'info', `heading level jumps from H${lastHeading} to H${level}`);
      lastHeading = level;
    }

    if (isPlaceholderLine(bare)) {
      add(i, 'info', bare.startsWith('[\u{1F916}') ? 'ChatGPT image prompt' : 'image/screenshot still to paste');
      flushRun();
      continue;
    }

    if (bare.startsWith('|')) {
      const c = countPipes(bare);
      if (tableCols === -1) tableCols = c;
      else if (c !== tableCols) add(i, 'warn', `table row has ${c} pipes, the header has ${tableCols}`);
      flushRun();
      continue;
    }
    tableCols = -1;

    if (isMathLine) { flushRun(); continue; }
    if (bare === '') continue;
    if (/^#{1,6}\s/.test(bare) || bare.startsWith('[!')) { flushRun(); continue; }

    if (study && proseSkipRe.test(bare)) add(i, 'warn', 'skip-style phrase: every step must be written out');

    const masked = noCode.replace(/\$[^$]*\$/g, '');
    if ((masked.match(/\*\*/g) || []).length % 2 === 1) add(i, 'warn', 'unbalanced ** (bold) on this line');

    const stripped = masked.replace(/https?:\/\/\S+/g, '').replace(/[*_]/g, ' ');
    if (!sinhala.test(stripped) && (stripped.match(/[A-Za-z]{2,}/g) || []).length >= 8) {
      engRun.push(i);
      continue;
    }
    flushRun();
  }
  flushRun();
  if (inMath) add(mathStart, 'error', '$$ block is never closed');
  if (inCode) add(lines.length - 1, 'error', 'code fence is never closed');
  if (study && !/Final Topic Map/.test(text) && lines.length > 0) add(0, 'info', 'no "Final Topic Map" yet (fine if more chunks are coming)');

  issues.sort((a, b) => a.line - b.line);
  return issues;
}

module.exports = { auditText };
