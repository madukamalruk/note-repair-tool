'use strict';
// Markdown tables: split rows, missing separators, blank-line splits, empty headers.
const { countPipes, extractPrefix, isHeaderRow, isSeparatorRow, splitCells, splitRow } = require('../../core/text');

// V40: repairs tables whose rows were broken by earlier tools or by the AI:
//  - rows split over several lines (cells of one row on separate lines, or rows cut at the wrong pipe)
//  - rows separated by blank lines (the table "splits")
//  - rows inside a callout that lost the "> " prefix
//  - trailing all-empty rows, raw | inside math
// Well-formed tables are never touched, so the fixer is idempotent.
function fixTableStructure(text) {
  const lines = text.split('\n');
  const out = [];
  let fixedCount = 0;
  let inCode = false;
  const depth = (p) => (p.match(/>/g) || []).length;
  const isSepAt = (k) => k < lines.length && isSeparatorRow(extractPrefix(lines[k]).content.trim());

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const ext = extractPrefix(line);
    const c0 = ext.content.trim();
    if (c0.startsWith('```')) inCode = !inCode;
    if (inCode || !c0.startsWith('|') || !isSepAt(i + 1)) { out.push(line); i++; continue; }

    const prefix = ext.prefix;
    const N = splitRow(ext.content).length;
    let gluedToPrevious = false;
    if (out.length > 0) {
      const prev = extractPrefix(out[out.length - 1]).content.trim();
      if (prev.startsWith('|')) gluedToPrevious = true;
    }
    const sepExt = extractPrefix(lines[i + 1]);
    const sepPrefixOk = depth(sepExt.prefix) === depth(prefix);
    let j = i + 2;
    let gapAbsorbed = false;
    const rows = [];
    while (j < lines.length) {
      const e = extractPrefix(lines[j]);
      const c = e.content.trim();
      if (c === '') {
        let k = j;
        while (k < lines.length && extractPrefix(lines[k]).content.trim() === '') k++;
        if (k < lines.length) {
          const e2 = extractPrefix(lines[k]);
          const c2 = e2.content.trim();
          if (c2.startsWith('|') && !isSepAt(k + 1) && (depth(e2.prefix) === depth(prefix) || depth(e2.prefix) === 0)) { j = k; gapAbsorbed = true; continue; }
        }
        break;
      }
      if (!c.startsWith('|') || isSepAt(j + 1)) break;
      if (depth(e.prefix) !== depth(prefix) && depth(e.prefix) !== 0) break;
      rows.push({ content: e.content, prefix: e.prefix });
      j++;
    }

    let changed = gapAbsorbed;
    let body = rows.map(r => {
      const fixedContent = fixMathPipesInRow(r.content);
      if (fixedContent !== r.content) changed = true;
      if (r.prefix.replace(/\s+$/, '') !== prefix.replace(/\s+$/, '')) changed = true;
      return splitRow(fixedContent);
    });
    const originalCount = body.length;

    // trailing all-empty rows
    while (body.length && body[body.length - 1].every(c => c === '')) { body.pop(); changed = true; }

    // a row padded with empty cells, followed by one-cell rows: the cells of one row were put on separate lines
    if (N >= 2) {
      for (let r = 0; r < body.length; r++) {
        const padded = body[r].slice();
        while (padded.length < N) padded.push('');
        let need = 0;
        for (let c = padded.length - 1; c >= 0 && padded[c] === ''; c--) need++;
        if (need === 0 || need === padded.length) continue;
        let take = 0;
        while (take < need && r + 1 + take < body.length && body[r + 1 + take].length === 1 && body[r + 1 + take][0] !== '') take++;
        if (take === 0) continue;
        for (let t = 0; t < take; t++) padded[N - need + t] = body[r + 1 + t][0];
        body.splice(r + 1, take);
        body[r] = padded;
        changed = true;
      }
    }

    // rows cut at the wrong pipe: when many rows have the wrong width but all cells together fit the grid, re-chunk
    if (N >= 2 && body.length >= 3) {
      const wrong = body.filter(c => c.length !== N).length;
      const total = body.reduce((s, c) => s + c.length, 0);
      if (wrong >= 3 && wrong * 2 >= body.length && total % N === 0) {
        const stream = [].concat(...body);
        body = [];
        for (let k = 0; k < stream.length; k += N) body.push(stream.slice(k, k + N));
        changed = true;
      }
    }

    if (!changed && body.length === originalCount && !gluedToPrevious && sepPrefixOk) {
      for (let k = i; k < j; k++) out.push(lines[k]);
    } else {
      if (gluedToPrevious) out.push(prefix.replace(/\s+$/, ''));
      out.push(lines[i], sepPrefixOk ? lines[i + 1] : prefix + sepExt.content.trim());
      for (const cells of body) out.push(prefix + '| ' + cells.join(' | ') + ' |');
      fixedCount++;
    }
    i = j;
  }
  return { text: out.join('\n'), fixedCount };
}

// A raw | inside $...$ splits the table cell. \vert renders the same bar.
function fixMathPipesInRow(content) {
  return content.replace(/\$([^$\n]*)\$/g, (m, inner) => ((/[\\^_{}]/.test(inner) || (/^\S+$/.test(inner) && inner.includes('|'))) ? '$' + inner.replace(/(?<!\\)\|/g, '\\vert ') + '$' : m));
}

// V46: a table converted from Google Docs / Word starts with an EMPTY header row ("|  |  |  |" + "| --- | --- | --- |") and the
// real header sits in the first body row, so the table renders with a blank header. The empty row is dropped and the first
// body row becomes the header.
function fixEmptyTableHeader(text) {
  let fixedCount = 0;
  const lines = text.split('\n');
  const out = [];
  let inCode = false;
  const split = (l) => l.replace(/^[ \t>]*/, '').trim();
  const isRow = (b) => /^\|.*\|$/.test(b);
  const isSep = (b) => /^\|?[\s:|-]+\|?$/.test(b) && b.includes('-') && b.includes('|');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const bare = split(line);
    if (bare.startsWith('```')) { inCode = !inCode; out.push(line); continue; }
    if (!inCode && isRow(bare) && /^\|[\s|]*\|$/.test(bare) && i + 2 < lines.length
        && isSep(split(lines[i + 1])) && isRow(split(lines[i + 2])) && !isSep(split(lines[i + 2]))) {
      const cols = (s) => (s.match(/\|/g) || []).length;
      if (cols(bare) === cols(split(lines[i + 1])) && cols(bare) === cols(split(lines[i + 2]))) {
        out.push(lines[i + 2]);   // the real header
        out.push(lines[i + 1]);   // separator
        i += 2;
        fixedCount++;
        continue;
      }
    }
    out.push(line);
  }
  return { text: out.join('\n'), fixedCount };
}

// V46: the table fixer used to rewrite "|" lines INSIDE code fences, so ASCII-art diagrams were damaged
// (a "| --- |" separator and blank lines appeared inside them). It now only ever sees text outside fences.
function fixTables(text) {
  const lines = text.split('\n');
  const out = [];
  let cur = [];
  let inCode = false;
  let mergedRows = 0;
  const flush = () => {
    if (!cur.length) return;
    const r = fixTablesCore(cur.join('\n'));
    mergedRows += r.mergedRows;
    out.push(r.text);
    cur = [];
  };
  for (const l of lines) {
    const bare = l.replace(/^[ \t>]*/, '');
    if (bare.startsWith('```')) {
      if (!inCode) flush();
      inCode = !inCode;
      out.push(l);
      continue;
    }
    if (inCode) { out.push(l); continue; }
    cur.push(l);
  }
  flush();
  return { text: out.join('\n'), mergedRows };
}

function fixTablesCore(text) {
    let mergedRows = 0;
    let originalText = text;

    // V23 Fix: LLMs sometimes line-wrap trailing pipes in blockquotes as `\n>\n>  |`
    text = text.replace(/(\|[ \t]*)\r?\n>[ \t]*\r?\n>[ \t]*\|[ \t]*(?=\r?\n|$)/g, '$1');
    text = text.replace(/\r?\n>[ \t]*\r?\n>[ \t]*\|[ \t]*(?=\r?\n|$)/g, ' |');
    
    if (text !== originalText) {
        mergedRows++; // Ensure changes are saved
    }

    let lines = text.split(/\r?\n/);
  let out = [];
  let i = 0;

  while (i < lines.length) {
    let line = lines[i];
    let { prefix: p1, content: c1 } = extractPrefix(line);

    if (isHeaderRow(c1)) {
      let sepIndex = -1;
      let c2 = '';
      let p2 = '';
      for (let k = 1; k <= 5 && i + k < lines.length; k++) {
          let peekExt = extractPrefix(lines[i + k]);
          let peekContent = peekExt.content.trim();
          if (peekContent.startsWith('#') || peekContent.startsWith('```') || peekContent.startsWith('---')) break;
          
          if (isSeparatorRow(peekContent)) {
              sepIndex = i + k;
              c2 = peekContent;
              p2 = peekExt.prefix;
              break;
          }
      }

      let missingSeparator = false;
      if (sepIndex === -1) {
          let nextExt = extractPrefix(lines[i + 1] || '');
          let nextContent = nextExt.content.trim();
          if (isHeaderRow(nextContent) && !isSeparatorRow(nextContent)) {
              missingSeparator = true;
              sepIndex = i + 1;
              p2 = p1;
          }
      }

      if (sepIndex !== -1) {
        let stitchedHeader = '';
        if (missingSeparator) {
            stitchedHeader = c1;
        } else {
            for (let k = 0; k < sepIndex - i; k++) {
                let ext = extractPrefix(lines[i + k]);
                stitchedHeader += ' ' + ext.content.trim();
            }
        }
        stitchedHeader = stitchedHeader.trim();
        
        if (out.length > 0) {
          let prevLine = out[out.length - 1];
          let prevExt = extractPrefix(prevLine);
          if (prevExt.content.trim() !== '') {
            out.push(p1.replace(/\s+$/, '')); // Insert blank line
            mergedRows++;
          }
        }

        let headers = splitCells(stitchedHeader);
        let numCols = headers.length;
        let targetPipeCount = numCols + 1;

        out.push(p1 + '| ' + headers.join(' | ') + ' |');
        out.push(p2 + '| ' + Array(numCols).fill('---').join(' | ') + ' |');
        
        if (!missingSeparator && sepIndex > i + 1) mergedRows++; // We merged a broken header
        if (missingSeparator) mergedRows++; // We injected a separator
        
        i = missingSeparator ? sepIndex : sepIndex + 1;

        while (i < lines.length) {
          let currLine = lines[i];
          let { prefix: p3, content: c3 } = extractPrefix(currLine);
          let t = c3.trim();

          if (p3 !== p1 || t.startsWith('#') || t.startsWith('```') || t.startsWith('---')) break;

          if (!t.startsWith('|') && !t.includes('|') && t !== '') break;

          if (t === '') {
            let nextLine = lines[i + 1] ? extractPrefix(lines[i + 1]).content.trim() : '';
            if (!nextLine.startsWith('|') && !nextLine.endsWith('|') && nextLine !== '') {
              break;
            }
            i++;
            continue;
          }

          let cells = splitCells(t);
          while (cells.length > numCols && cells[cells.length - 1] === '') cells.pop();

          let rowBuffer = p3 + '| ' + cells.join(' | ') + ' |';
          // V40: a row that already ends with a closing pipe is complete (ragged rows are legal); do not glue the next row to it
          const rowTerminated = t.endsWith('|') && !t.endsWith('\\|');
          let j = i + 1;

          while (countPipes(rowBuffer) < targetPipeCount && j < lines.length) {
            let nextL = lines[j];
            let nextExt = extractPrefix(nextL);
            let nextT = nextExt.content.trim();
            
            if (nextExt.prefix !== p1 || nextT.startsWith('#') || nextT.startsWith('```') || nextT.startsWith('---')) break;
            
            if (nextT !== '') {
              let nextTClean = nextT.replace(/<br\s*\/?>$/i, '').trim();
              if (nextTClean.startsWith('<br>')) {
                nextTClean = nextTClean.replace(/^<br\s*\/?>/i, '').trim();
              }
              
              if (nextTClean.startsWith('|')) {
                if (rowTerminated || countPipes(nextTClean) >= targetPipeCount) break;
                cells.push(...splitCells(nextTClean));
              } else {
                let newParts = splitCells(nextTClean);
                if (newParts.length > 0) {
                  if (cells.length > 0) {
                    cells[cells.length - 1] += ' ' + newParts[0];
                    if (newParts.length > 1) {
                      cells.push(...newParts.slice(1));
                    }
                  } else {
                    cells.push(...newParts);
                  }
                }
              }
              
              while (cells.length > numCols && cells[cells.length - 1] === '') cells.pop();
              rowBuffer = p3 + '| ' + cells.join(' | ') + ' |';
              mergedRows++;
            }
            j++;
          }

          while (j < lines.length) {
            let checkNextLine = lines[j];
            let checkNextExt = extractPrefix(checkNextLine);
            let checkNext = checkNextExt.content.trim();
            
            if (checkNextExt.prefix !== p1) break;
            
            if (checkNext === '') {
              let peek2 = lines[j + 1] ? extractPrefix(lines[j + 1]).content.trim() : '';
              if (!peek2.startsWith('|') && peek2.endsWith('|') && !peek2.startsWith('#')) {
                j++;
                continue;
              }
              break;
            }
            if (!checkNext.startsWith('|') && checkNext.endsWith('|')) {
              let cleanNext = checkNext.replace(/<br\s*\/?>$/i, '').trim();
              if (cleanNext.startsWith('<br>')) cleanNext = cleanNext.replace(/^<br\s*\/?>/i, '').trim();
              
              let parts = splitCells(cleanNext);
              if (parts.length > 0) {
                if (cells.length > 0) {
                  cells[cells.length - 1] += ' ' + parts[0];
                  if (parts.length > 1) cells.push(...parts.slice(1));
                } else {
                  cells.push(...parts);
                }
              }
              
              rowBuffer = p3 + '| ' + cells.join(' | ') + ' |';
              mergedRows++;
              j++;
            } else {
              break;
            }
          }

          if (cells.join('').trim() !== '') {
            while (cells.length < numCols) cells.push('');
            while (cells.length > numCols && cells[cells.length - 1] === '') cells.pop();
            out.push(p3 + '| ' + cells.join(' | ') + ' |');
          }
          i = j;
          continue;
        }
        continue;
      }
    }

    out.push(line);
    i++;
  }

  return { text: out.join('\n'), mergedRows };
}

module.exports = { fixTableStructure, fixMathPipesInRow, fixEmptyTableHeader, fixTables, fixTablesCore };
