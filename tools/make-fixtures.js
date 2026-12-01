// Writes tests/fixtures/<suite>/<name>.in.md from the inputs below and (with --save) records the current
// repair output as <name>.out.md. Review every printed output before saving: the .out.md files are the spec.
//   node tools/make-fixtures.js          print outputs
//   node tools/make-fixtures.js --save   write .in.md and .out.md
'use strict';
const fs = require('fs');
const path = require('path');
const { repairText } = require('../src/pipeline');
const ZWJ = '‍', ZWNJ = '‌', ZWSP = '​', WJ = '⁠';
const B = '\\'; // one backslash, so the LaTeX below stays readable

const FIXTURES = {
  gemini: {
    'cite-leaks': '# H\n\nvalue [cite: 12-14] and [cite: 3, 4]. Linear [cite_start]for resistors.\n',
    'single-dollar-block': '> [!note] Formula\n> $\n> V = IR\n> $\n',
    'math-delimiters': 'Energy is ' + B + '(E = mc^2' + B + ') and\n' + B + '[\n' + B + 'int_0^1 x' + B + ',dx = ' + B + 'tfrac{1}{2}\n' + B + ']\nSee reference ' + B + '[1' + B + '].\n',
    'split-table-row': '| a | b |\n| --- | --- |\n| 1 |\n| 2 |\n',
    'unclosed-highlight': 'This is ==important text\nIn JS, if x == 5 then stop.\n',
  },
  notebooklm: {
    'doubled-backslash': 'Inline ' + B + B + '(a_n' + B + B + ') and block:\n' + B + B + '[\nx^2 + y^2 = r^2\n' + B + B + ']\n',
    'gt-in-math': 'The condition $x\n> 0$ must hold.\n',
    'nested-bold': 'plain **opens here (**inner**), then **True angle** more.\n',
  },
  chatgpt: {
    'citations': 'Ohm\'s law holds :contentReference[oaicite:0]{index=0}.\nSee 【4:2†source】 here.\nCited citeturn0search3 fact.\n',
    'heading-space': '##Intro\nText with a #tag.\n###Details\n',
    'fence-info': '``` Python\nprint("hi")\n```\n\n1. Run it\n   ```bash\n   python app.py\n ```\n',
    'nested-lists': '1. Parent\n  - child\n    - grandchild\n2. Next\n',
    'bold-punctuation': '**Note:**read this. **Warning!**Be careful. **ok** fine.\n',
    'code-untouched': '```python\n##not a heading\nx = "**Note:**text"  \n\tindent\n```\n',
  },
  claude: {
    'artifact-code': 'Here is the code:\n<antArtifact identifier="demo" type="application/vnd.ant.code" language="python" title="Demo">\ndef f():\n    return 1\n</antArtifact>\nDone.\n',
    'artifact-markdown': '<antArtifact identifier="n" type="text/markdown" title="Notes">\n# Notes\n\nBody text.\n</antArtifact>\n',
    'thinking': '<antThinking>Plan the answer first.</antThinking>\n# Answer\nBody\n',
    'split-callout': '> [!tip] Remember\n\n> The body was cut off from its header.\n\nNext paragraph.\n\n> [!note] Steps\n> Do this:\n\n> - first\n\n> [!warning] Trap\n> A complete warning.\n\n> A separate quote stays separate.\n',
    'block-spacing': 'Intro paragraph.\n```js\nconsole.log(1);\n```\nMore text.\n## Section\nText.\n',
    'list-paragraph': '- First point.\n- Last point.\nThis paragraph is not part of the list.\n',
    'table-display-math': '| Quantity | Formula |\n| --- | --- |\n| Energy | $$E = mc^2$$ |\n| Code | `$$keep$$` |\n',
  },
  sinhala: {
    'zwj-preserved': 'ශ්' + ZWJ + 'රී ලංකාව, ක්' + ZWJ + 'යා සහ ර' + ZWNJ + 'ය.\nසිංහල' + ZWSP + 'වචන' + WJ + ' මෙතන.\n',
    'punctuation-spacing': 'මෙය හොඳයි . ඔව් ,ඔව්\nප්' + ZWJ + 'රශ්නය ?පිළිතුර\n',
    'bold-punctuation': '**(වචනය)**ක් සහ ක්**(වචනය)**\n*(ඉතා)*ම හොඳ\n',
    'bold-vowel-sign': '**ක**ි සහ **ශ්**' + ZWJ + 'රී\n',
    'code-untouched': '`**(වචනය)**ක්` සහ $a , b$\n\n```\nමෙය හොඳයි .\n' + ZWSP + '\n```\n',
    'list-bullets': '* ලැයිස්තුව\n* දෙවන අයිතමය\n',
  },
};

const save = process.argv.includes('--save');
for (const [suite, items] of Object.entries(FIXTURES)) {
  const dir = path.join(__dirname, '..', 'tests', 'fixtures', suite);
  if (save) fs.mkdirSync(dir, { recursive: true });
  for (const [name, input] of Object.entries(items)) {
    const out = repairText(input).text;
    const idem = repairText(out).text === out;
    console.log(`--- ${suite}/${name}${idem ? '' : '  NOT IDEMPOTENT'}\n${JSON.stringify(input)}\n=> ${JSON.stringify(out)}`);
    if (save) {
      fs.writeFileSync(path.join(dir, name + '.in.md'), input);
      fs.writeFileSync(path.join(dir, name + '.out.md'), out);
    }
  }
}
