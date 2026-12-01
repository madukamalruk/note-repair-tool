// Regression tests for the bugs found in the 2.0.0 audit (B1-B10). Each one failed on 1.46.0.
'use strict';
const fs = require('fs');
const path = require('path');
const { test, eq, has, hasNot, repair, run } = require('./harness');

test('B1: ==highlight== inside a table row is kept (not wrapped as `==`)', () => {
  const doc = '| a | b |\n| --- | --- |\n| x | ==important== |\n';
  eq(repair(doc), doc);
});
test('B1: a bare == comparison in a table row is still protected from Dataview', () => {
  has(repair('| a | b |\n| --- | --- |\n| x == y | 1 |\n'), '| x `==` y | 1 |');
});

test('B2: a "==" comparison in prose is not taken for an open highlight', () => {
  const doc = 'In JS, if x == 5 then stop.\n';
  eq(repair(doc), doc);
});
test('B2: a really unclosed highlight is still closed', () => {
  has(repair('This is ==important text\n'), 'This is ==important text==');
});

test('B3: snake_case identifiers in prose are not wrapped as math', () => {
  for (const doc of ['Set the my_var option to true.\n', 'Use is_ok and to_do flags.\n']) eq(repair(doc), doc);
});
test('B3: real subscripts are still wrapped', () => {
  has(repair('The current I_C = \\beta I_B here.\n'), '$I_C = \\beta I_B$');
});

test('B4: escaped Markdown brackets are not taken for display math', () => {
  for (const doc of ['See reference \\[1\\] and \\[2\\] for details.\n', 'Click \\[Save changes\\] to continue.\n', 'Item \\(optional\\) here.\n']) eq(repair(doc), doc);
});
test('B4: real inline math in \\( \\) and \\[ \\] is still converted', () => {
  has(repair('Inline \\(x\\) and \\(a_n\\) and \\[ x^2 \\] done.\n'), 'Inline $x$ and $a_n$ and $$x^2$$ done.');
});

test('B5: tabs and trailing spaces inside a code fence are kept (Makefile)', () => {
  const doc = '```make\nall:\n\tgcc main.c   \n```\n';
  eq(repair(doc), doc);
});
test('B5: tabs inside a Mermaid block are still converted (Mermaid prefers spaces)', () => {
  has(repair('```mermaid\nflowchart TD\n\tA --> B\n```\n'), '\n  A --> B');
});

test('B6: a Markdown hard line break (two trailing spaces) is kept', () => {
  const doc = 'line one  \nline two\n';
  eq(repair(doc), doc);
  eq(repair('line one     \nline two\n'), doc, 'longer runs are normalised to two spaces');
  eq(repair('last line  \n'), 'last line\n', 'no hard break before a blank or the end');
});

test('B7: [!type] in the middle of a sentence is not split into a callout', () => {
  const doc = 'Use the [!tip] syntax to make a tip.\n';
  eq(repair(doc), doc);
});
test('B7: a callout glued to a table row or after a sentence is still extracted', () => {
  has(repair('| a | b | > [!note] Title\n'), '\n\n> [!note] Title');
  has(repair('The end. [!warning] Careful\n'), 'The end.\n\n> [!warning] Careful');
});

test('B8: Mermaid inside a callout gets no extra "> " line before the closing fence', () => {
  const t = repair('> [!note] D\n> ```mermaid\n> graph TD\n> A-->B\n>\n> ```\n');
  hasNot(t, '>\n> \n');
  has(t, '> A-->B\n> ```');
  eq(repair(t), t);
});

test('B9: a ```text fence is not treated as a TikZ block', () => {
  const doc = '```text\n\\begin{tikzpicture}\n\\draw (0,0);\n\\end{tikzpicture}\n```\n';
  eq(repair(doc), doc);
});

test('B10: CHANGELOG.md has a single header and no control characters', () => {
  const t = fs.readFileSync(path.join(__dirname, '..', 'CHANGELOG.md'), 'utf8');
  eq((t.match(/^# Changelog/gm) || []).length, 1, 'header count');
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(t)) throw new Error('control character in CHANGELOG.md');
});

run();
