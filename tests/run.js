// Runs every tests/*.test.js file in its own Node process and sums the results.
//   node tests/run.js           all suites
//   node tests/run.js --latex   also compiles repaired TikZ with pdflatex (needs a TeX install)
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const latex = process.argv.includes('--latex');
const env = Object.assign({}, process.env, latex ? { TEST_LATEX: '1' } : {});
const files = fs.readdirSync(__dirname).filter(f => f.endsWith('.test.js')).sort();
let passed = 0, failed = 0, crashed = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, [path.join(__dirname, f)], { env, encoding: 'utf8' });
  const out = (r.stdout || '') + (r.stderr || '');
  const m = out.match(/(\d+) passed, (\d+) failed/);
  if (m) { passed += +m[1]; failed += +m[2]; } else crashed++;
  const status = r.status === 0 && m ? 'ok  ' : 'FAIL';
  console.log(`${status} ${f}  ${m ? m[0] : '(no result)'}`);
  if (r.status !== 0 || !m) console.log(out.split('\n').filter(l => /FAIL|Error|error/.test(l)).slice(0, 40).join('\n'));
}
console.log(`\nTotal: ${passed} passed, ${failed} failed${crashed ? ', ' + crashed + ' suites crashed' : ''}`);
process.exit(failed || crashed ? 1 : 0);
