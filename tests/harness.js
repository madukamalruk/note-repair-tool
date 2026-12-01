// Tiny shared test harness for the suites that test src/ directly (no Obsidian needed).
'use strict';
const fs = require('fs');
const path = require('path');
const { repairText } = require('../src/pipeline');

const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const eq = (a, b, msg) => { if (a !== b) throw new Error((msg || 'not equal') + '\n  got:  ' + JSON.stringify(a) + '\n  want: ' + JSON.stringify(b)); };
const has = (t, s) => { if (!t.includes(s)) throw new Error('missing ' + JSON.stringify(s) + ' in ' + JSON.stringify(t)); };
const hasNot = (t, s) => { if (t.includes(s)) throw new Error('unexpected ' + JSON.stringify(s) + ' in ' + JSON.stringify(t)); };

// repair with all provider packs on (the 2.0 default); `opts` overrides
const repair = (t, opts) => repairText(t, opts).text;

// Every fixture pair tests/fixtures/<suite>/<name>.in.md -> <name>.out.md
function fixtures(suite) {
  const dir = path.join(__dirname, 'fixtures', suite);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith('.in.md')).sort().map(f => {
    const name = f.slice(0, -'.in.md'.length);
    const read = (p) => fs.readFileSync(path.join(dir, p), 'utf8').replace(/\r\n/g, '\n');
    const outFile = name + '.out.md';
    return { name, input: read(f), expected: fs.existsSync(path.join(dir, outFile)) ? read(outFile) : null };
  });
}

// registers "fixture <suite>/<name>" and "idempotent <suite>/<name>" tests for every fixture
function fixtureTests(suite, opts) {
  for (const fx of fixtures(suite)) {
    test(`fixture ${suite}/${fx.name}`, () => {
      if (fx.expected === null) throw new Error('missing ' + fx.name + '.out.md');
      eq(repair(fx.input, opts), fx.expected);
    });
    test(`idempotent ${suite}/${fx.name}`, () => {
      const once = repair(fx.input, opts);
      eq(repair(once, opts), once, 'second repair changed the text');
    });
  }
}

function run() {
  (async () => {
    let passed = 0, failed = 0;
    for (const [name, fn] of queue) {
      try { await fn(); passed++; } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); }
    }
    console.log(`${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  })();
}

module.exports = { test, eq, has, hasNot, repair, fixtures, fixtureTests, run };
