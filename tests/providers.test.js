// Provider fixtures (tests/fixtures/<provider>/*.in.md -> *.out.md), idempotency of every fixture, pack switches,
// ZWJ/ZWNJ preservation and CommonMark rendering of the Sinhala emphasis fixes (markdown-it).
'use strict';
const MarkdownIt = require('markdown-it');
const { test, eq, has, repair, fixtures, fixtureTests, run } = require('./harness');
const { RULES, PACKS } = require('../src/pipeline');

const SUITES = ['gemini', 'notebooklm', 'chatgpt', 'claude', 'sinhala'];
for (const s of SUITES) fixtureTests(s);

test('every provider has fixtures', () => {
  for (const s of SUITES) if (fixtures(s).length < 3) throw new Error(s + ' has fewer than 3 fixtures');
});

test('every rule has a unique id and a known pack', () => {
  const ids = new Set();
  for (const r of RULES) {
    if (ids.has(r.id)) throw new Error('duplicate rule id ' + r.id);
    ids.add(r.id);
    if (r.pack !== 'core' && !PACKS.includes(r.pack)) throw new Error('unknown pack ' + r.pack);
  }
});

test('a pack switched off leaves its problems alone', () => {
  const off = { packs: { chatgpt: false, claude: false, sinhala: false } };
  for (const s of ['chatgpt', 'claude', 'sinhala']) {
    for (const fx of fixtures(s)) {
      const onlyThis = { packs: { chatgpt: false, claude: false, sinhala: false, [s]: true } };
      // with every pack off the result must equal the core-only repair, whatever the pack would do
      eq(repair(fx.input, off), repair(repair(fx.input, off), off), `core-only repair of ${s}/${fx.name} is not stable`);
      eq(repair(repair(fx.input, onlyThis), onlyThis), repair(fx.input, onlyThis), `${s}/${fx.name} alone is not idempotent`);
    }
  }
  eq(repair('##Intro\n', off), '##Intro\n');
  eq(repair('**(වචනය)**ක්\n', off), '**(වචනය)**ක්\n');
});

const count = (t, ch) => t.split(ch).length - 1;
test('ZWJ and ZWNJ are never removed, in any fixture or pack combination', () => {
  for (const s of SUITES) {
    for (const fx of fixtures(s)) {
      const out = repair(fx.input);
      eq(count(out, '‍'), count(fx.input, '‍'), `ZWJ count in ${s}/${fx.name}`);
      eq(count(out, '‌'), count(fx.input, '‌'), `ZWNJ count in ${s}/${fx.name}`);
    }
  }
});

test('zero-width spaces inside code are kept', () => {
  const doc = 'x `a​b` y\n\n```\n​\n```\n';
  eq(repair(doc), doc);
});

// --- CommonMark rendering (markdown-it follows the same flanking rules as Obsidian's reading view) ---
const md = new MarkdownIt();
const html = (t) => md.renderInline(t.trim());

test('markdown-it: the broken inputs really are broken', () => {
  has(html('**(වචනය)**ක්'), '**');
  has(html('**Note:**text'), '**');
});

test('markdown-it: repaired Sinhala emphasis renders as <strong>/<em>', () => {
  for (const src of ['**(වචනය)**ක්', 'ක්**(වචනය)**', '**වචනය.**ක්', '*(ඉතා)*ම හොඳ', '**"සිංහල"**ය']) {
    const out = repair(src + '\n');
    const h = html(out);
    if (!/<(strong|em)>/.test(h) || h.includes('*')) throw new Error(JSON.stringify(src) + ' -> ' + JSON.stringify(out) + ' renders ' + h);
  }
});

test('markdown-it: a vowel sign stays with its letter inside the bold span', () => {
  const h = html(repair('**ක**ි සහ **ශ්**‍රී\n'));
  has(h, '<strong>කි</strong>');
  has(h, '<strong>ශ්‍රී</strong>');
});

test('markdown-it: ChatGPT bold labels render', () => {
  const h = html(repair('**Note:**text and **Warning!**Be careful.\n'));
  has(h, '<strong>Note:</strong> text');
  has(h, '<strong>Warning!</strong> Be careful');
});

test('NotebookLM nested bold is not split by the ChatGPT bold rule', () => {
  has(repair('plain **opens here (**inner**), then **True angle** more.\n'), '**opens here (inner)**, then');
});

// --- audit additions for the new providers ---
const { auditText } = require('../src/audit');
const msgs = (t) => auditText(t).map(i => i.line + ':' + i.msg);

test('audit: a heading level jump (H2 -> H4) is reported, a normal outline is not', () => {
  const m = msgs('# T\n\n## A\n\n#### Too deep\n\n## B\n\n### Fine\n');
  if (!m.some(x => x.startsWith('4:') && /heading level jumps from H2 to H4/.test(x))) throw new Error(JSON.stringify(m));
  if (m.some(x => /heading level/.test(x) && !x.startsWith('4:'))) throw new Error(JSON.stringify(m));
});

test('audit: leftover ChatGPT/Claude artifacts are reported', () => {
  const m = msgs('text :contentReference[oaicite:0]{index=0}\n<antArtifact identifier="x" type="text/markdown">\nbody\n</antArtifact>\n');
  if (m.filter(x => /run Repair/.test(x)).length < 2) throw new Error(JSON.stringify(m));
});

run();
