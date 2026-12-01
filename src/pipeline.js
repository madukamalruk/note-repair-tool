'use strict';
// The repair pipeline: an ordered list of rules, run until the text stops changing.
//
// A rule is { id, pack, run(text, options) -> result, label(n) -> string, always? }.
//  - `pack` is 'core' (always on) or a provider pack ('chatgpt', 'claude', 'sinhala') that can be switched off.
//  - `run` returns either a string or an object { text, fixedCount | mergedRows | fixed }.
//  - A rule's text is only taken when it reports a change (n > 0), unless `always` is set. This mirrors the
//    behaviour of the 1.x pipeline exactly, which the backwards-compatibility check depends on.
// The order matters: fixers feed each other (removing a stray fence exposes a table, ...).
// To add a provider: write its fixers in src/normalizers/providers/<name>.js and add rules with pack '<name>'.

const { fixIndentation, fixSpacing, fixHorizontalRules, fixLooseLists } = require('./normalizers/shared/whitespace');
const { fixStrayFences, fixCodeBlockLanguages } = require('./normalizers/shared/fences');
const { fixYaml, fixDatePlaceholder } = require('./normalizers/shared/yaml');
const { fixBoldFormatting, fixBrokenHighlights, fixDataviewConflicts, fixYoutubeLinks } = require('./normalizers/shared/inline');
const { fixTableStructure, fixEmptyTableHeader, fixTables } = require('./normalizers/shared/tables');
const { fixEmbeddedCallouts, fixCallouts, fixCalloutMath } = require('./normalizers/shared/callouts');
const { fixMathDelimiters, fixMathJaxErrors, fixLatex, fixCollapsedMath, fixDamagedDisplayMath, fixMathJaxBlockAttributes, fixFragmentedMath, fixNakedLatex } = require('./normalizers/shared/math');
const { fixMermaid } = require('./normalizers/shared/mermaid');
const { fixTikz } = require('./normalizers/shared/tikz');
const { fixFunctionPlotBlocks } = require('./normalizers/shared/functionplot');
const { fixLeaks, fixSingleDollarMathBlocks, fixStatusLines } = require('./normalizers/providers/gemini');
const { fixGreaterThanInMath, fixNestedBold } = require('./normalizers/providers/notebooklm');
const chatgpt = require('./normalizers/providers/chatgpt');
const claude = require('./normalizers/providers/claude');
const sinhala = require('./normalizers/providers/sinhala');

const PACKS = ['chatgpt', 'claude', 'sinhala'];

const DEFAULT_OPTIONS = {
  youtubeEmbeds: false,
  packs: { chatgpt: true, claude: true, sinhala: true },
};

const RULES = [
  { id: 'indentation', pack: 'core', always: true, run: fixIndentation, label: () => 'Fixed Indentation/Spacing' },
  { id: 'sinhala-invisible', pack: 'sinhala', run: sinhala.fixInvisibleChars, label: n => `Removed zero-width spaces on ${n} lines (ZWJ/ZWNJ kept)` },
  { id: 'claude-artifacts', pack: 'claude', run: claude.fixArtifactWrappers, label: n => `Unwrapped ${n} Claude artifact/thinking tags` },
  { id: 'stray-fences', pack: 'core', run: fixStrayFences, label: n => `Removed ${n} stray code fence(s)` },
  { id: 'cite-leaks', pack: 'core', run: fixLeaks, label: n => `Removed ${n} cite/source/chunk leaks` },
  { id: 'chatgpt-citations', pack: 'chatgpt', run: chatgpt.fixCitationArtifacts, label: n => `Removed ChatGPT citation markers on ${n} lines` },
  { id: 'chatgpt-fences', pack: 'chatgpt', run: chatgpt.fixFences, label: n => `Normalised ${n} code fence lines` },
  { id: 'math-delimiters', pack: 'core', run: fixMathDelimiters, label: () => 'Converted \\( \\) / \\[ \\] math to $ / $$' },
  { id: 'gt-in-math', pack: 'core', run: fixGreaterThanInMath, label: n => `Rejoined ${n} formulas split at a ">" sign` },
  { id: 'yaml', pack: 'core', run: fixYaml, label: () => 'Fixed YAML Frontmatter' },
  { id: 'date-placeholder', pack: 'core', run: fixDatePlaceholder, label: () => 'Filled date placeholder' },
  { id: 'chatgpt-headings', pack: 'chatgpt', run: chatgpt.fixHeadingSpace, label: n => `Added the missing space in ${n} headings` },
  { id: 'horizontal-rules', pack: 'core', run: fixHorizontalRules, label: () => 'Spaced horizontal rules' },
  { id: 'table-structure', pack: 'core', run: fixTableStructure, label: n => `Rebuilt ${n} broken tables` },
  { id: 'empty-table-header', pack: 'core', run: fixEmptyTableHeader, label: n => `Removed ${n} empty table header rows` },
  { id: 'tables', pack: 'core', run: fixTables, label: n => `Merged ${n} split table rows` },
  { id: 'claude-table-math', pack: 'claude', run: claude.fixTableDisplayMath, label: n => `Made display math inline in ${n} table rows` },
  { id: 'embedded-callouts', pack: 'core', run: fixEmbeddedCallouts, label: () => 'Extracted embedded callouts' },
  { id: 'dataview', pack: 'core', run: fixDataviewConflicts, label: () => 'Fixed Dataview conflicts' },
  { id: 'claude-split-callouts', pack: 'claude', run: claude.fixSplitCallouts, label: n => `Rejoined ${n} split callouts` },
  { id: 'callouts', pack: 'core', run: fixCallouts, label: n => `Fixed ${n} callout math blocks` },
  { id: 'callout-math', pack: 'core', run: fixCalloutMath, label: n => `Re-quoted ${n} math lines inside callouts` },
  { id: 'mathjax-errors', pack: 'core', run: fixMathJaxErrors, label: n => `Fixed ${n} MathJax error patterns` },
  { id: 'latex-arrays', pack: 'core', run: fixLatex, label: () => 'Fixed LaTeX arrays' },
  { id: 'mermaid', pack: 'core', run: fixMermaid, label: () => 'Fixed Mermaid diagrams' },
  { id: 'highlights', pack: 'core', run: fixBrokenHighlights, label: () => 'Fixed broken highlights' },
  { id: 'tikz', pack: 'core', run: fixTikz, label: () => 'Fixed TikZ diagrams' },
  { id: 'collapsed-math', pack: 'core', run: fixCollapsedMath, label: () => 'Repaired collapsed LaTeX math arrays' },
  { id: 'single-dollar-blocks', pack: 'core', run: fixSingleDollarMathBlocks, label: () => 'Fixed blockquote multi-line math block enclosures ($$ instead of $)' },
  { id: 'damaged-display-math', pack: 'core', run: fixDamagedDisplayMath, label: n => `Healed ${n} damaged math blocks` },
  { id: 'status-lines', pack: 'core', run: fixStatusLines, label: () => 'Protected STATUS notation lists' },
  { id: 'cline', pack: 'core', run: fixMathJaxBlockAttributes, label: () => 'Prevented Obsidian from stripping \\cline parameters' },
  { id: 'nested-bold', pack: 'core', run: fixNestedBold, label: n => `Closed ${n} unbalanced bold spans` },
  { id: 'bold', pack: 'core', run: fixBoldFormatting, label: () => 'Fixed broken bold markers' },
  { id: 'chatgpt-bold-punct', pack: 'chatgpt', run: chatgpt.fixBoldPunctuation, label: n => `Fixed bold labels glued to text on ${n} lines` },
  { id: 'sinhala-emphasis', pack: 'sinhala', run: sinhala.fixSinhalaEmphasis, label: n => `Fixed Sinhala bold/italic on ${n} lines` },
  { id: 'sinhala-punctuation', pack: 'sinhala', run: sinhala.fixPunctuationSpacing, label: n => `Fixed Sinhala punctuation spacing on ${n} lines` },
  { id: 'code-languages', pack: 'core', run: fixCodeBlockLanguages, label: () => 'Added syntax highlighting tags' },
  { id: 'youtube', pack: 'core', when: o => o.youtubeEmbeds, run: fixYoutubeLinks, label: () => 'Converted YouTube links to embeds' },
  { id: 'functionplot', pack: 'core', run: fixFunctionPlotBlocks, label: () => 'Fixed graph code blocks' },
  { id: 'fragmented-math', pack: 'core', run: fixFragmentedMath, label: n => `Merged partly wrapped formulas in ${n} lines` },
  { id: 'naked-latex', pack: 'core', run: fixNakedLatex, label: n => `Wrapped plain-text math in ${n} lines` },
  { id: 'chatgpt-nested-lists', pack: 'chatgpt', run: chatgpt.fixNestedListIndent, label: n => `Re-indented ${n} nested list items` },
  { id: 'claude-list-paragraph', pack: 'claude', run: claude.fixListParagraphBreak, label: n => `Separated ${n} paragraphs from the list above` },
  { id: 'claude-block-spacing', pack: 'claude', run: claude.fixBlockSpacing, label: n => `Added ${n} blank lines around headings and code blocks` },
  { id: 'loose-lists', pack: 'core', run: fixLooseLists, label: () => 'Tightened lists' },
  { id: 'spacing', pack: 'core', always: true, run: fixSpacing, label: () => '' },
];

function resolveOptions(options) {
  const o = options || {};
  return {
    youtubeEmbeds: o.youtubeEmbeds !== undefined ? !!o.youtubeEmbeds : DEFAULT_OPTIONS.youtubeEmbeds,
    packs: Object.assign({}, DEFAULT_OPTIONS.packs, o.packs || {}),
  };
}

function countOf(res) {
  if (typeof res === 'string') return 0;
  if (typeof res.fixedCount === 'number') return res.fixedCount;
  if (typeof res.mergedRows === 'number') return res.mergedRows;
  return res.fixed ? 1 : 0;
}

function repairPass(rawText, options) {
  const o = resolveOptions(options);
  let text = rawText;
  const changes = [];
  for (const rule of RULES) {
    if (rule.pack !== 'core' && !o.packs[rule.pack]) continue;
    if (rule.when && !rule.when(o)) continue;
    const res = rule.run(text, o);
    const n = countOf(res);
    const newText = typeof res === 'string' ? res : res.text;
    if (rule.always || n > 0) text = newText;
    if (n > 0) changes.push(rule.label(n));
  }
  return { text, changed: text !== rawText, summary: changes.length > 0 ? changes.join(' | ') : 'No fixes needed' };
}

// Runs the pipeline until the text stops changing, so repairText(repairText(x).text).changed is always false.
function repairText(rawText, options) {
  // V43: a note that contains a longer fence (````) is a prompt library / documentation that shows other fences
  // and Markdown as examples. The fixers cannot tell example text from real content, so it is left untouched.
  if (/^[ \t>]*`{4,}/m.test(rawText)) return { text: rawText, changed: false, summary: 'Skipped (contains ```` fences: prompt-style note)' };
  let text = rawText;
  let summary = '';
  let extra = 0;
  for (let pass = 0; pass < 6; pass++) {
    const r = repairPass(text, options);
    if (!r.changed) break;
    if (pass === 0) summary = r.summary; else extra++;
    text = r.text;
  }
  if (extra > 0) summary += ' (+' + extra + ' follow-up pass' + (extra > 1 ? 'es' : '') + ')';
  return { text, changed: text !== rawText, summary: summary || 'No fixes needed' };
}

module.exports = { RULES, PACKS, DEFAULT_OPTIONS, resolveOptions, repairPass, repairText };
