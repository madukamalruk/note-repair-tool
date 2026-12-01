'use strict';
// Shared helpers for line / table / callout-prefix handling.

function extractPrefix(line) {
  let m = line.match(/^((?:>[\s]*)*)(.*)/);
  if (m) return { prefix: m[1], content: m[2] };
  return { prefix: '', content: line };
}

function countPipes(str) {

  let count = 0;
  for (let i = 0; i < str.length; i++) {
    if (str[i] === '|' && (i === 0 || str[i - 1] !== '\\')) {
      count++;
    }
  }
  return count;
}

function isSeparatorRow(line) {
  let t = line.trim();
  if (!t.startsWith('|')) return false;
  return /^\|?[\s:|-]+\|?$/.test(t) && t.includes('-');
}

function isHeaderRow(line) {
  let t = line.trim();
  return t.startsWith('|') && countPipes(t) >= 2;
}

function splitCells(line) {
  let parts = line.split('|');
  if (parts.length && parts[0].trim() === '') parts.shift();
  if (parts.length && parts[parts.length - 1].trim() === '') parts.pop();
  return parts.map(c => c.trim());
}

// Splits a table row on unescaped pipes (escaped \| stays inside the cell).
function splitRow(content) {
  const t = content.trim();
  const cells = [];
  let cur = '';
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === '\\' && t[i + 1] === '|') { cur += '\\|'; i++; continue; }
    if (ch === '|') { cells.push(cur); cur = ''; continue; }
    cur += ch;
  }
  cells.push(cur);
  if (cells.length && cells[0].trim() === '') cells.shift();
  if (cells.length && cells[cells.length - 1].trim() === '') cells.pop();
  return cells.map(c => c.trim());
}

module.exports = { extractPrefix, countPipes, isSeparatorRow, isHeaderRow, splitCells, splitRow };
