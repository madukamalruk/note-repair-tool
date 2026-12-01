'use strict';
// Mermaid diagrams.

function fixMermaid(text) {
  let fixedCount = 0;
  let mermaidRegex = /```mermaid([\s\S]*?)```/g;

  let fixedText = text.replace(mermaidRegex, (match, code) => {
    let lines = code.split('\n');
    
    // Check if it's a mindmap by looking at the first non-empty line after stripping prefixes
    let cleanCode = code.replace(/^[\s>]+/gm, '').trim();
    let isMindmap = cleanCode.startsWith('mindmap');
    let injectedInit = false;

    let fixedLines = lines.map(line => {
      // Separate the blockquote/indentation prefix from the actual Mermaid code
      let prefixMatch = line.match(/^([\s>]*)/);
      let prefix = prefixMatch ? prefixMatch[1] : '';
      let l = line.substring(prefix.length).trimEnd();

      // Skip completely empty lines (only whitespace/prefixes)
      if (l === '') return line;

      // V9 Fix: Strip out existing %%{init}%% theme configurations
      if (l.startsWith('%%{init')) {
        fixedCount++;
        return null; // V36: drop the line entirely (was leaving a blank line that grew on every run)
      }

      let injectedLine = '';
      if (!injectedInit && !isMindmap) {
        // V14 Fix: Instead of edgeLabelBackground which Mermaid converts to black (#000000) by dropping the alpha channel,
        // we inject raw CSS to force the rect and span backgrounds to be transparent, keeping text legible.
        injectedLine = prefix + '%%{init: {"themeCSS": ".edgeLabel rect { fill: transparent !important; } .edgeLabel span { background-color: transparent !important; }"}}%%\n';
        injectedInit = true;
        fixedCount++;
      }

      if (isMindmap && l.includes('"')) {
        l = l.replace(/"/g, '');
        fixedCount++;
      }

      // Fix bare +/- nodes
      l = l.replace(/([a-zA-Z0-9_]+)\(\(\s*"?\+"?\s*\)\)/g, '$1(("Add"))');
      l = l.replace(/([a-zA-Z0-9_]+)\(\(\s*"?\-"?\s*\)\)/g, '$1(("Sub"))');
      l = l.replace(/([a-zA-Z0-9_]+)\(\(\s*([\+\-\*\/])\s*\)\)/g, '$1(("$2"))');

      // V20/V36 Fix: LLMs sometimes generate unicode arrows (\u2192) outside quoted labels, which cause Lexical errors
      if (!isMindmap && l.includes('\u2192')) {
        const arrowed = l.replace(/("[^"\n]*")|\u2192/g, (m, q) => (q ? q : '-->'));
        if (arrowed !== l) { l = arrowed; fixedCount++; }
      }

      l = l.replace(/-->\s*\|([^"|\n]+)\|/g, (m, label) => {
        let trimmed = label.trim();
        if (trimmed.startsWith('"') && trimmed.endsWith('"')) return m;
        fixedCount++;
        return `-->|"${trimmed}"|`;
      });

      // V10 Fix: Unquoted node labels with square brackets (e.g. Input[x[n]]) cause SQS parsing errors
      if (l.match(/([a-zA-Z0-9_]+)\[([^"\]]*\[[^\]]*\][^"\]]*)\]/)) {
        l = l.replace(/([a-zA-Z0-9_]+)\[([^"\]]*\[[^\]]*\][^"\]]*)\]/g, '$1["$2"]');
        fixedCount++;
      }

      // V10 Fix: Empty node labels (e.g. Branch[ ]) cause SQS parsing errors
      if (l.match(/([a-zA-Z0-9_]+)\[(\s+)\]/)) {
        l = l.replace(/([a-zA-Z0-9_]+)\[(\s+)\]/g, '$1["$2"]');
        fixedCount++;
      }

      // Math/LaTeX fixes
      if (l.includes('\\cdot') || l.includes('\\times') || l.includes('\\frac')) {
        l = l.replace(/\\cdot/g, '\u00B7');
        l = l.replace(/\\times/g, '\u00D7');
        l = l.replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '$1/$2');
        fixedCount++;
      }

      if (l.match(/\["\d+\.\s/)) {
        l = l.replace(/\["(\d+)\.\s/g, '["($1) ');
        fixedCount++;
      }

      if (l.includes('<--') && !l.includes('<-->')) {
        l = l.replace(/^([a-zA-Z0-9_]+(?:\[.*?\]|\(\(.*?\)\)|\(.*?\))?)\s*<--\s*([a-zA-Z0-9_]+(?:\[.*?\]|\(\(.*?\)\)|\(.*?\))?)(.*)$/, '$2 --> $1$3');
        fixedCount++;
      }

      if (l.includes('math:')) {
        l = l.replace(/math:\s*/g, '');
        fixedCount++;
      }
      if (l.includes('mathcal{F}')) {
        l = l.replace(/\\?mathcal\{F\}/g, '\u2131');
        fixedCount++;
      }
      if (l.includes('z?1')) {
        l = l.replace(/z\?1/g, 'z\u207B\u00B9');
        fixedCount++;
      }
      if (l.includes('geq')) {
        l = l.replace(/\\?geq/g, '\u2265');
        fixedCount++;
      }

      // V36 Fix: Mermaid labels must be plain text. Strip $ math delimiters, convert LaTeX commands
      // and replace a bare '&' (inside quoted labels / mindmap text only) with 'and'.
      if (l.includes('$') || l.includes('\\') || l.includes('&')) {
        const symbols = { pi: '\u03c0', theta: '\u03b8', omega: '\u03c9', alpha: '\u03b1', beta: '\u03b2', gamma: '\u03b3', delta: '\u03b4', sigma: '\u03c3', mu: '\u03bc', lambda: '\u03bb', phi: '\u03c6', infty: '\u221e', sum: '\u03a3', int: '\u222b', sqrt: '\u221a', leq: '\u2264', le: '\u2264', geq: '\u2265', ge: '\u2265', neq: '\u2260', to: '\u2192', rightarrow: '\u2192', Rightarrow: '\u21d2', pm: '\u00b1', approx: '\u2248', in: '\u2208' };
        const plain = (str) => str
          .replace(/\\(?:text|mathrm|mathbf|mathbb)\{([^}]*)\}/g, '$1')
          .replace(/\\([a-zA-Z]+)/g, (m, n) => (n in symbols ? symbols[n] : m))
          .replace(/&(?!(?:[a-zA-Z][a-zA-Z0-9]*|#\d+|#x[0-9a-fA-F]+);)/g, 'and');
        let cleaned = l.replace(/\$+/g, '');
        if (isMindmap) cleaned = plain(cleaned);
        else cleaned = cleaned.replace(/"([^"\n]*)"/g, (q, inner) => '"' + plain(inner) + '"');
        if (cleaned !== l) { l = cleaned; fixedCount++; }
      }

      return injectedLine + prefix + l;
    });

    // V36: remove dropped lines, blank lines before the first diagram line, and trailing blank lines
    let started = false;
    fixedLines = fixedLines.filter((ln, idx) => {
      if (ln === null) return false;
      if (idx === 0) return true;
      if (!started) {
        if (ln.replace(/^[\s>]*/, '') === '') return false;
        started = true;
      }
      return true;
    });
    while (fixedLines.length > 1 && fixedLines[fixedLines.length - 1].replace(/^[\s>]*/, '') === '') fixedLines.pop();

    // V16 FIX: If the code was inside a blockquote/callout (lines start with "> "),
    // the closing ``` must ALSO have the same prefix.
    // Without this, Obsidian sees a bare ``` and opens a NEW code block for everything below.
    let blockPrefix = '';
    for (let line of lines) {
      let m = line.match(/^([\s>]+)/);
      if (m && m[1].trim() !== '') { blockPrefix = m[1]; break; }
    }
    return '```mermaid' + fixedLines.join('\n') + '\n' + blockPrefix + '```';
  });

  return { text: fixedText, fixedCount: fixedText === text ? 0 : fixedCount };
}

module.exports = { fixMermaid };
