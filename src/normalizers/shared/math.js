'use strict';
// Math: delimiters, MathJax error patterns, damaged and fragmented formulas, plain-text LaTeX.

// B4: "\[1\]" or "\(optional\)" are escaped Markdown brackets, not math. Only content that looks like math
// (a command, an operator, a sub/superscript, braces, or one short symbol such as x, a_n, \alpha) is converted.
function isMathy(inner) {
  const t = inner.trim();
  if (!t || /['"]/.test(t)) return false;                              // code such as ['\\(', '\\)']
  if (/[\\^_=+<>{}*/|]/.test(t)) return true;
  if (/\d\s*-\s*\d|(^|\s)-\s*[A-Za-z0-9]/.test(t)) return true;
  if (/^[^\s\d]{1,2}\d*$/.test(t)) return true;                      // x, ab, x2, α
  if (/^[A-Za-z]{1,3}\d*\([^()\s]{1,10}\)$/.test(t)) return true;    // U(t), tU(t), x(n), H(s)
  if (/^[A-Za-z](?:\s*,\s*[A-Za-z0-9]+)+$/.test(t)) return true;     // a, b  /  x, y, z
  return false;
}

function fixMathDelimiters(text) {
  const ml = fixMultilineDelimiters(text);
  let fixedCount = ml.fixedCount;
  text = ml.text;
  const lines = text.split('\n');
  let inCode = false;
  const out = lines.map(line => {
    const bare = line.replace(/^[>\s]*/, '');
    if (bare.startsWith('```')) { inCode = !inCode; return line; }
    if (inCode || !(/\\[()\[\]]/.test(line) || /<\/(?:aligned|align\*?|gathered|split|vmatrix|pmatrix|bmatrix|Bmatrix|matrix|cases|array)\}/.test(line))) return line;
    const prefix = (line.match(/^[>\s]*/) || [''])[0];
    // NotebookLM / escaped exports write the delimiters with a doubled backslash: \\( \\) \\[ \\]
    if (bare === '\\[' || bare === '\\]' || bare === '\\\\[' || bare === '\\\\]') { fixedCount++; return prefix + '$$'; }
    const isRow = bare.startsWith('|');

    const stash = [];
    const masked = line.replace(/`[^`\n]*`/g, m => {
      stash.push(m);
      return '\u0000' + (stash.length - 1) + '\u0000';
    });
    let l = masked.replace(/(?<!\\)\\\\\[(.+?)\\\\\]/g, (m, inner) => !isMathy(inner) ? m : (isRow ? '$' + inner.trim() + '$' : '$$' + inner.trim() + '$$'));
    l = l.replace(/(?<!\\)\\\\\((.+?)\\\\\)/g, (m, inner) => !isMathy(inner) ? m : '$' + inner.trim() + '$');
    l = l.replace(/(?<!\\)\\\[(.+?)(?<!\\)\\\]/g, (m, inner) => !isMathy(inner) ? m : (isRow ? '$' + inner.trim() + '$' : '$$' + inner.trim() + '$$'));
    l = l.replace(/(?<!\\)\\\((.+?)(?<!\\)\\\)/g, (m, inner) => !isMathy(inner) ? m : '$' + inner.trim() + '$');
    // V45: delimiters of different kinds on one line (NotebookLM mangles them): \\( ... \\]  and  \\[ ... \\)
    l = l.replace(/(?<!\\)(?:\\\\|\\)\((.+?)(?:\\\\|\\)\]/g, (m, inner) => !isMathy(inner) ? m : '$' + inner.trim() + '$');
    l = l.replace(/(?<!\\)(?:\\\\|\\)\[(.+?)(?:\\\\|\\)\)/g, (m, inner) => !isMathy(inner) ? m : (isRow ? '$' + inner.trim() + '$' : '$$' + inner.trim() + '$$'));
    // V45: "\end{aligned}" mangled into "</aligned}" (also vmatrix, pmatrix, cases, ...)
    l = l.replace(/<\/(aligned|align\*?|gathered|split|vmatrix|pmatrix|bmatrix|Bmatrix|matrix|cases|array)\}/g, (m, env) => '\\end{' + env + '}');
    if (l !== masked) fixedCount++;
    return l.replace(/\u0000(\d+)\u0000/g, (m, i) => stash[Number(i)]);
  });
  return { text: out.join('\n'), fixedCount };
}

// V45: a display formula that spans several lines and is delimited by \[ ... \] or \\[ ... \\] with the delimiters
// glued to the first and last line of content ("\\[\begin{aligned}" ... "\end{aligned}\\]") becomes a real $$ block.
// Obsidian prints such text raw ("\[\begin{aligned} ..."). Row spacings like \\[2pt] are left alone.
function fixMultilineDelimiters(text) {
  let fixedCount = 0;
  const lines = text.split('\n');
  const out = [];
  let inCode = false, inMath = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const pre = line.match(/^[ \t>]*/)[0];
    const bare = line.slice(pre.length);
    if (bare.startsWith('```')) { inCode = !inCode; out.push(line); continue; }
    if (inCode) { out.push(line); continue; }
    const dd = (bare.replace(/`[^`]*`/g, '').match(/\$\$/g) || []).length;
    if (dd % 2 === 1) { inMath = !inMath; out.push(line); continue; }
    const m = !inMath && bare.match(/^(?:\\\\|\\)\[(?!\])([^\n]*)$/);
    if (m && !/(?:\\\\|\\)\]\s*$/.test(m[1]) && !/^\s*-?\d*\.?\d+\s*(?:pt|em|ex|cm|mm)\]/.test(m[1])) {
      let j = i + 1, close = null;
      for (; j < lines.length && j - i <= 60; j++) {
        const bj = lines[j].replace(/^[ \t>]*/, '');
        if (bj.trim() === '') break;
        const c = bj.match(/^([^\n]*?)(?:\\\\|\\)\]\$?\s*$/);
        if (c) { close = c; break; }
      }
      if (close) {
        out.push(pre + '$$');
        if (m[1].trim()) out.push(pre + m[1].trim());
        for (let k = i + 1; k < j; k++) out.push(lines[k]);
        if (close[1].trim()) out.push(pre + close[1].trim());
        out.push(pre + '$$');
        fixedCount++;
        i = j;
        continue;
      }
    }
    out.push(line);
  }
  return { text: out.join('\n'), fixedCount };
}

// Math that makes Obsidian's MathJax show the yellow error box, or silently cuts the formula:
//   \left{ ... \right}  (needs \left\{ ... \right\}), an unescaped % (a TeX comment: the rest of the line is lost),
//   a bare & outside any alignment environment ("Misplaced &"), spaces just inside the $ delimiters.
function fixMathJaxErrors(text) {
  let fixedCount = 0;
  const lines = text.split('\n');
  const envRe = /\\begin\{(?:aligned|align\*?|alignedat|array|matrix|pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix|smallmatrix|cases|split|gather\*?|gathered|eqnarray\*?|subarray|CD)\}/;
  const mathy = /[\\^_{}=]/;

  const sanitize = (m, hasEnv) => {
    let s = m;
    s = s.replace(/\\left\s*\{/g, '\\left\\{').replace(/\\right\s*\}/g, '\\right\\}');
    s = s.replace(/(?<!\\)%/g, '\\%');
    if (!hasEnv) s = s.replace(/(?<!\\)&/g, '\\&');
    // V45: \oiint / \oiiint (closed surface / volume integral) do not exist in MathJax ("Undefined control sequence")
    s = s.replace(/\\oiiint(?![A-Za-z])/g, () => '\\oint\\!\\!\\!\\!\\oint\\!\\!\\!\\!\\oint').replace(/\\oiint(?![A-Za-z])/g, () => '\\oint\\!\\!\\!\\!\\oint');
    return s;
  };

  let inCode = false;
  let yaml = lines[0] && lines[0].trim() === '---';
  let blockStart = -1;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const bare = l.replace(/^[ \t>]*/, '');
    if (yaml) { if (i > 0 && l.trim() === '---') yaml = false; continue; }
    if (bare.startsWith('```')) { inCode = !inCode; continue; }
    if (inCode) continue;
    const noCode = bare.replace(/`[^`]*`/g, m => ' '.repeat(m.length));
    const dd = (noCode.match(/\$\$/g) || []).length;

    if (blockStart >= 0) {
      if (dd % 2 === 1) {
        // block lines blockStart..i: the math is everything between the two $$ fences
        const hasEnv = envRe.test(lines.slice(blockStart, i + 1).join('\n'));
        const needsAligned = !hasEnv && lines.slice(blockStart, i + 1).some(x => /(?<!\\)&/.test(x.replace(/^[ \t>]*/, '').replace(/\$\$/g, '')));
        for (let k = blockStart; k <= i; k++) {
          const pre = lines[k].match(/^[ \t>]*/)[0];
          let body = lines[k].slice(pre.length);
          let mathPart = body;
          let head = '', tail = '';
          if (k === blockStart) { const p = body.indexOf('$$'); head = body.slice(0, p + 2); mathPart = body.slice(p + 2); }
          if (k === i) { const p = mathPart.lastIndexOf('$$'); tail = mathPart.slice(p); mathPart = mathPart.slice(0, p); }
          let fixed = sanitize(mathPart, true);
          if (needsAligned && k === blockStart) fixed = '\\begin{aligned}' + (fixed.trim() === '' ? '' : ' ') + fixed;
          if (needsAligned && k === i) fixed = fixed + (fixed.trim() === '' ? '' : ' ') + '\\end{aligned}';
          if (fixed !== mathPart) { lines[k] = pre + head + fixed + tail; fixedCount++; }
        }
        blockStart = -1;
      }
      continue;
    }
    if (dd % 2 === 1) { blockStart = i; if (dd > 1) { /* $$a$$ then an opening $$ on the same line: leave it */ } continue; }

    // single-line $$...$$ and inline $...$
    let line = l;
    let changed = false;
    line = line.replace(/\$\$([^$]+)\$\$/g, (m, inner) => {
      const hasEnv = envRe.test(inner);
      let f = sanitize(inner, true);
      if (!hasEnv && /(?<!\\)&/.test(f)) f = '\\begin{aligned} ' + f.trim() + ' \\end{aligned}';
      if (f !== inner) changed = true;
      return '$$' + f + '$$';
    });
    line = line.replace(/(?<![\\$])\$(?!\$)([^$\n]+?)\$(?!\$)/g, (m, inner) => {
      let f = inner;
      const looksMath = mathy.test(inner) && !/[A-Za-z]{3,}\s+[A-Za-z]{3,}/.test(inner.replace(/\\text\{[^}]*\}/g, ''));
      if (!looksMath) return m;
      if (/^\s|\s$/.test(f)) f = f.trim();
      f = sanitize(f, envRe.test(f));
      if (f !== inner) changed = true;
      return '$' + f + '$';
    });
    if (changed && line !== l) { lines[i] = line; fixedCount++; }
  }
  return { text: lines.join('\n'), fixedCount };
}

function fixLatex(text) {
  let fixedCount = 0;
  const fixed = text.replace(/\\begin\{array\}\{([^}]*)\}/g, (match, spec) => {
    if (spec.includes('\\|')) {
      fixedCount++;
      return match.replace(/\\\|/g, '|');
    }
    return match;
  });
  return { text: fixed, fixedCount };
}

function fixCollapsedMath(text) {
  let fixedCount = 0;
  // V13 Fix: Sometimes copy-pasting collapses LaTeX array environments inside blockquotes into a single line with literal ' > ' separators.
  // e.g. \begin{array}{r|l} >  & 1 ... \cline{2-2} > ...
  let fixedText = text.replace(/\\begin\{(array|pmatrix|bmatrix|vmatrix|cases)\}([\s\S]*?)\\end\{\1\}/g, (match) => {
      if (match.includes(' > ')) {
          fixedCount++;
          return match.replace(/ > /g, '\n> ');
      }
      return match;
  });
  return { text: fixedText, fixedCount };
}

// V44: heals display math that earlier runs (or a lone-"$" fence) damaged: stray "$...$" pieces inside the block
// ("\begin{aligned} > $\frac{a}{b}$ &= ..."), rows glued together with a literal " > " (a joined quoted line that kept its '>'),
// and the thin space of "P\,dx" that was reduced to "P , dx". Only "$$" blocks are touched, and only when something is wrong.
function fixDamagedDisplayMath(text) {
  let fixedCount = 0;
  const clean = (s) => {
    const keep = [];
    let t = s.replace(/\\text\{[^{}]*\}/g, m => { keep.push(m); return '\u0001' + (keep.length - 1) + '\u0002'; });
    const before = t;
    t = t.replace(/(\\\\)[ \t]*>[ \t]*/g, (m, a) => a + '\n');
    t = t.replace(/(\\begin\{[A-Za-z*]+\}(?:\{[^{}]*\})?)[ \t]*>[ \t]*/g, (m, a) => a + '\n');
    t = t.replace(/[ \t]*>[ \t]*(\\end\{[A-Za-z*]+\})/g, (m, a) => '\n' + a);
    t = t.replace(/^[ \t]*>[ \t]+/, '').replace(/[ \t]+>[ \t]*$/, '');
    t = t.replace(/(?<!\\)\$/g, '');
    if (t !== before) t = t.replace(/[ \t]+,[ \t]+(d[A-Za-z])(?![A-Za-z])/g, (m, d) => '\\,' + d);
    t = t.replace(/\u0001(\d+)\u0002/g, (m, n) => keep[+n]);
    return t;
  };
  const lines = text.split('\n');
  const out = [];
  let inCode = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = line.match(/^([ \t>]*)([^\n]*)$/);
    const prefix = m[1];
    const bare = m[2].trim();
    if (bare.startsWith('```')) { inCode = !inCode; out.push(line); continue; }
    if (inCode) { out.push(line); continue; }
    // single-line display math: $$ ... $$
    if (bare.length > 4 && bare.startsWith('$$') && bare.endsWith('$$') && !bare.slice(2, -2).includes('$$')) {
      const inner = bare.slice(2, -2);
      const c = clean(inner);
      if (c !== inner) {
        fixedCount++;
        if (c.includes('\n')) {
          out.push(prefix + '$$');
          for (const l of c.split('\n')) if (l.trim()) out.push(prefix + l.trim());
          out.push(prefix + '$$');
        } else out.push(prefix + '$$ ' + c.trim() + ' $$');
        continue;
      }
      out.push(line);
      continue;
    }
    // fenced display math: $$ on its own line ... $$ on its own line
    if (bare === '$$') {
      let j = i + 1, closed = false;
      for (; j < lines.length && j - i <= 60; j++) {
        const b = lines[j].replace(/^[ \t>]*/, '').trim();
        if (b === '$$') { closed = true; break; }
        if (b === '' || /^#{1,6}\s/.test(b) || /^\[!/.test(b) || b.startsWith('```')) break;
      }
      if (closed) {
        const body = [];
        let changed = false;
        for (let k = i + 1; k < j; k++) {
          const content = lines[k].replace(/^[ \t>]*/, '');
          const c = clean(content);
          if (c !== content) changed = true;
          for (const l of c.split('\n')) if (l.trim()) body.push(prefix + l.trim());
        }
        out.push(line);
        if (changed) fixedCount++;
        if (changed) out.push(...body); else for (let k = i + 1; k < j; k++) out.push(lines[k]);
        out.push(lines[j]);
        i = j;
        continue;
      }
    }
    out.push(line);
  }
  return { text: out.join('\n'), fixedCount };
}

function fixMathJaxBlockAttributes(text) {
  let fixedCount = 0;
  // V31 Fix (Updated): Obsidian strips { } as a block attribute before MathJax renders.
  // The only working fix: replace \cline{...} with \hline entirely.
  let oldText = text;
  text = text.replace(/\\cline\{[^}]+\}/g, '\\hline');
  if (text !== oldText) fixedCount++;
  return { text, fixedCount };
}

// V37: Obsidian does not render \( \) and \[ \]. Convert them to $ and $$.
// V46: a formula that was only partly wrapped: "t = nT = $\frac{n}{F_s}$", "$F_s$ \ge 2F_{\max}",
// "$a^n$ u(n) \longleftrightarrow $\frac{1}{1-az^{-1}}$". Bare math pieces next to a $...$ piece are merged into ONE
// $...$. A piece is only absorbed when it is made of math tokens (LaTeX commands, sub/superscripts, '=', numbers, one or two
// letters, f(x)); words, Sinhala, bold markers, tables and code stop it. A run of only weak tokens (letters, numbers) is
// absorbed only when it sits between two $...$ pieces.
function fixFragmentedMath(text) {
  let fixedCount = 0;
  const STOP = new Set(['of', 'to', 'is', 'in', 'at', 'or', 'if', 'as', 'by', 'on', 'an', 'be', 'no', 'so', 'we', 'it', 'do', 'go', 'he', 'me', 'up', 'us', 'and', 'the', 'for', 'not', 'are', 'can', 'all', 'any', 'but']);
  const UNITS = new Set(['mv', 'ma', 'kv', 'ka', 'nf', 'pf', 'uf', 'mh', 'uh', 'kw', 'mw', 'hz', 'db', 'ms', 'us', 'ns', 'ps', 'kb', 'mb', 'gb', 'mm', 'cm', 'km', 'kg', 'mg', 'ml', 'kj']);
  const kind = (tok) => {
    if (!tok || /[^\x00-\x7F]/.test(tok) || tok.includes('*')) return null;
    if (/^_|_$/.test(tok)) return null;                                  // Markdown italics, not a subscript
    if (/^\|+$/.test(tok)) return null;                                  // a table cell separator
    if (/\\[A-Za-z]|\\[,;:!]|[A-Za-z0-9}\])]_[{A-Za-z0-9\\]|\^/.test(tok)) return 'strong';
    if (/\\/.test(tok)) return 'strong';
    if (/^[=<>]+$/.test(tok)) return 'strong';
    if (/^[+\-/]+$/.test(tok)) return 'weak';
    if (/^[-+]?\d+(\.\d+)?[.]*$/.test(tok)) return 'weak';
    if (/[,;:]$/.test(tok)) return null;                                 // prose punctuation after a bare token
    const core = tok.replace(/^[(\[|]+/, '').replace(/[)\]|.]+$/, '');
    if (/^\([A-Za-z0-9]\)[.]*$/.test(tok)) return null;                  // a label "(b)", "(2)"
    if (STOP.has(core.toLowerCase()) || UNITS.has(core.toLowerCase())) return null;
    if (/^[A-Za-z]{2}$/.test(core) && !/^[a-z][A-Z]$/.test(core)) return null;   // "vs", "Eq", "Hz" are words/units; "nT" is math
    if (/^[(\[|]*[A-Za-z0-9]{1,3}[|)\]]*[.]*$/.test(tok) && /^([A-Za-z][A-Za-z0-9]{0,2}|\d{1,3})$/.test(core) && !/^[A-Za-z]{3}$/.test(core)
        && !(/\.$/.test(tok) && !/^\d+$/.test(core))) return 'weak';          // a letter with a trailing period ("R.") is prose
    if (/^[(\[|]*[A-Za-z]{1,2}\([A-Za-z0-9+\-*/ ,]*\)[|)\]]*[.]*$/.test(tok)) return 'weak';
    return null;
  };
  // whitespace splits tokens only at brace depth 0, so "\lim_{z \to 1}" and "\text{ dB}" stay in one piece
  const tokenize = (s) => {
    const parts = [''];
    let depth = 0;
    for (const ch of s) {
      const ws = /\s/.test(ch) && depth === 0;
      const lastIsWs = parts.length % 2 === 0;
      if (ws) { if (!lastIsWs) parts.push(ch); else parts[parts.length - 1] += ch; }
      else {
        if (lastIsWs) parts.push(ch); else parts[parts.length - 1] += ch;
        if (ch === '{') depth++; else if (ch === '}') depth = Math.max(0, depth - 1);
      }
    }
    return parts;
  };
  const lines = text.split('\n');
  let inCode = false, inMath = false;
  let yaml = lines[0] && lines[0].trim() === '---';
  const out = lines.map((line, idx) => {
    const pre = line.match(/^[ \t>]*/)[0];
    const body = line.slice(pre.length);
    if (yaml) { if (idx > 0 && line.trim() === '---') yaml = false; return line; }
    if (body.startsWith('```')) { inCode = !inCode; return line; }
    if (inCode) return line;
    const dd = (body.replace(/`[^`]*`/g, '').match(/\$\$/g) || []).length;
    if (dd % 2 === 1) { inMath = !inMath; return line; }
    if (inMath || dd > 0 || body.startsWith('|') || /`/.test(body) || !body.includes('$')) return line;
    if ((body.replace(/\\\$/g, '').match(/\$/g) || []).length % 2 === 1) return line;
    // split into text / inline-math segments
    const segs = [];
    let last = 0;
    for (const m of body.matchAll(/\$[^$\n]+\$/g)) {
      segs.push({ t: 'text', s: body.slice(last, m.index) });
      segs.push({ t: 'math', s: m[0].slice(1, -1) });
      last = m.index + m[0].length;
    }
    segs.push({ t: 'text', s: body.slice(last) });
    // tokens of every text segment
    for (const sg of segs) {
      if (sg.t !== 'text') continue;
      sg.parts = tokenize(sg.s);                            // alternating token / whitespace
      sg.toks = []; sg.parts.forEach((p, i) => { if (i % 2 === 0 && p !== '') sg.toks.push(i); });
    }
    // a list marker ("-", "*", "1.") at the start of the line is never part of a formula
    const firstSeg = segs[0];
    if (firstSeg.t === 'text' && firstSeg.toks.length && /^([-*+]|\d+[.)])$/.test(firstSeg.parts[firstSeg.toks[0]])) firstSeg.block = firstSeg.toks[0];
    const glueFrom = (sg, fromStart) => {                  // indexes (into sg.parts) of the glue tokens at one end
      const idxs = [];
      const order = fromStart ? sg.toks : [...sg.toks].reverse();
      for (const i of order) { if (i !== sg.block && kind(sg.parts[i])) idxs.push(i); else break; }
      return fromStart ? idxs : idxs.reverse();
    };
    // evidence that a bare run belongs to the formula: a LaTeX command / sub-superscript / '=' or a function call like Y(z)
    // A run next to a $...$ piece is absorbed only with real evidence: a LaTeX command, a sub/superscript, a function call like
    // Y(z), or (before a formula) an equation chain "t = nT =". A run after a formula may not end with a bare operator
    // ("$V$ = Cutting speed" stays), and a run before a formula may not start with one ("Units = $K$" stays).
    // parentheses must balance inside the run: drop tokens from the outer end until they do ("2) =" is prose, "(b_1" belongs after)
    const trimRun = (sg, idxs, role) => {
      const arr = [...idxs];
      const bal = () => { const s = arr.map(i => sg.parts[i]).join(' '); return [s.split('(').length - 1, s.split(')').length - 1]; };
      for (;;) {
        if (!arr.length) return arr;
        const [o, c] = bal();
        if (role === 'prefix' && c > o) arr.shift();
        else if (role === 'suffix' && o > c) arr.pop();
        else return arr;
      }
    };
    const isOp = (t) => /^[=+\-/|<>]+$/.test(t);
    const evid = (t) => /\\[A-Za-z]|[A-Za-z0-9}\])]_[{A-Za-z0-9\\]|\^/.test(t) || /^[(\[|]*[A-Za-z]{1,2}\([A-Za-z0-9+\-*/ ,]*\)[|)\]]*[.,;:]*$/.test(t);
    const okRun = (sg, idxs, role) => {
      if (!idxs.length) return false;
      const toks = idxs.map(i => sg.parts[i]);
      if (role === 'prefix') {
        if (isOp(toks[0])) return false;
        return toks.some(evid) || toks.indexOf('=') > 0;
      }
      if (isOp(toks[toks.length - 1])) return false;
      return toks.some(evid);
    };
    let changed = false;
    const outParts = [];
    let acc = null;                                          // math being collected
    for (let k = 0; k < segs.length; k++) {
      const sg = segs[k];
      if (sg.t === 'math') { acc = acc === null ? sg.s : acc + ' ' + sg.s; continue; }
      const prevMath = k > 0, nextMath = k < segs.length - 1;
      let start = prevMath ? glueFrom(sg, true) : [];
      let end = nextMath ? glueFrom(sg, false) : [];
      const whole = sg.toks.length > 0 && start.length === sg.toks.length;
      // a run between two formulas that is only operators ("$a$ = $b$", "$x$ / $y$") is left alone
      const sandwiched = whole && prevMath && nextMath && !sg.toks.every(i => /^[=+\-/<>]+$/.test(sg.parts[i]));
      if (!sandwiched) {
        start = trimRun(sg, start, 'suffix');
        end = trimRun(sg, end, 'prefix');
        if (!okRun(sg, start, 'suffix')) start = [];
        if (!okRun(sg, end, 'prefix')) end = [];
        // do not let the two runs overlap
        if (start.length && end.length && start[start.length - 1] >= end[0]) end = [];
      }
      if (sandwiched) { acc += ' ' + sg.toks.map(i => sg.parts[i]).join(' '); changed = true; continue; }
      // trailing punctuation of the right-hand end of a start-run stays outside the math
      let startTokens = start.map(i => sg.parts[i]);
      let tail = '';
      if (start.length && (start.length < sg.toks.length || !nextMath || !end.length)) {
        const lastTok = startTokens[startTokens.length - 1];
        const m = lastTok.match(/^(.*?)([.,;:]+)$/);
        if (m && m[1]) { startTokens[startTokens.length - 1] = m[1]; tail = m[2]; }
      }
      if (startTokens.length) { acc += ' ' + startTokens.join(' '); changed = true; }
      if (acc !== null) { outParts.push('$' + acc + '$'); acc = null; }
      // the rest of the text, minus the tokens that were absorbed
      const first = start.length ? start[start.length - 1] + 1 : 0;
      const stop = end.length ? end[0] : sg.parts.length;
      let rest = sg.parts.slice(first, stop).join('');
      if (end.length) {
        const endTokens = end.map(i => sg.parts[i]);
        acc = endTokens.join(' ');
        changed = true;
      }
      outParts.push(tail + rest);
    }
    if (acc !== null) outParts.push('$' + acc + '$');
    if (!changed) return line;
    fixedCount++;
    return pre + outParts.join('');
  });
  return { text: out.join('\n'), fixedCount };
}

// "I_C = \beta I_B" in prose renders as raw text. Wrap each maximal math run in $...$.
// Conservative: only lines without any $, outside code/math/YAML, and only runs that contain a known command or a short subscript/superscript.
function fixNakedLatex(text) {
  const cmds = 'alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|lambda|mu|nu|xi|pi|rho|sigma|tau|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Phi|Psi|Omega|frac|sqrt|sum|prod|int|infty|cdot|times|pm|mp|leq|geq|neq|approx|equiv|rightarrow|leftarrow|Rightarrow|Leftarrow|overline|bar|hat|vec|ldots|cdots|partial|nabla|mathrm|circ';
  const cmdRe = new RegExp('\\\\(?:' + cmds + ')(?![A-Za-z])');
  const scriptRe = /^(?:[A-Za-z]{1,2}\d*(?:_\{[^}]+\}|_[A-Za-z0-9]{1,3}|\^\{[^}]+\}|\^[A-Za-z0-9]{1,2})+)+[.,;:)]*$/;
  const opRe = /^[=+\-*/<>]+$/;
  const weakRe = /^(?:[A-Za-z]|\d+(?:\.\d+)?[A-Za-z]{0,2}|\([A-Za-z0-9+\-*/=^_ ]{1,12}\))$/;

  let fixedCount = 0;
  const lines = text.split('\n');
  let inCode = false, inMath = false;
  let yaml = lines[0] && lines[0].trim() === '---';
  const out = lines.map((l, idx) => {
    const pre = l.match(/^[ \t>]*/)[0];
    const bare = l.slice(pre.length);
    if (yaml) { if (idx > 0 && l.trim() === '---') yaml = false; return l; }
    if (bare.startsWith('```')) { inCode = !inCode; return l; }
    if (inCode) return l;
    if (/^STATUS:/.test(bare)) return l; // V44: the progress line is never "math" (its Notation list used to get wrapped in stray $)
    const dd = (bare.replace(/`[^`]*`/g, '').match(/\$\$/g) || []).length;
    if (dd % 2 === 1) { inMath = !inMath; return l; }
    if (inMath || dd > 0) return l;
    if (!/\\/.test(bare) && !/_|\^/.test(bare)) return l;
    if (/\$|\\\(|\\\[|\[\[|https?:\/\/|^\s{4,}|`/.test(bare) || /^\|?[\s:|-]+\|?$/.test(bare)) return l;
    if (!cmdRe.test(bare) && !/(^|\s)[A-Za-z]{1,2}\d*(?:_|\^)/.test(bare)) return l;

    // keep a list marker or heading marker outside the math
    const marker = (bare.match(/^(?:[-*+]|\d+[.)]|#{1,6})\s+/) || [''])[0];
    const body = bare.slice(marker.length);

    // tokens: split on whitespace at brace depth 0
    const tokens = [];
    let depth = 0, start = -1;
    for (let p = 0; p <= body.length; p++) {
      const ch = body[p];
      const ws = p === body.length || (depth === 0 && /\s/.test(ch));
      if (!ws) { if (start < 0) start = p; if (ch === '{') depth++; else if (ch === '}') depth = Math.max(0, depth - 1); }
      else if (start >= 0) { tokens.push({ s: start, e: p, t: body.slice(start, p) }); start = -1; }
    }
    const kind = (t) => {
      const core = t.replace(/[.,;:!?]+$/, '');
      if (cmdRe.test(core) && !/[඀-෿]/.test(core)) return 'strong';
      // B3: snake_case words (my_var, is_ok, to_do) are identifiers, not subscripts
      if (/^[a-z]{2,}(?:_[a-z]{2,})+$/.test(core)) return 'word';
      if (scriptRe.test(t)) return 'strong';
      if (opRe.test(core)) return 'op';
      if (weakRe.test(core)) return 'weak';
      return 'word';
    };
    const kinds = tokens.map(t => kind(t.t));
    let result = '';
    let last = 0;
    let k = 0;
    let did = false;
    while (k < tokens.length) {
      if (kinds[k] === 'word') { k++; continue; }
      let m = k;
      while (m < tokens.length && kinds[m] !== 'word') m++;
      // run is tokens k..m-1; trim leading/trailing operators
      let a = k, z = m - 1;
      while (a <= z && kinds[a] === 'op') a++;
      while (z >= a && kinds[z] === 'op') z--;
      const hasStrong = (() => { for (let q = a; q <= z; q++) if (kinds[q] === 'strong') return true; return false; })();
      if (a <= z && hasStrong) {
        // trailing punctuation stays outside the math
        let endPos = tokens[z].e;
        const trail = tokens[z].t.match(/[.,;:!?]+$/);
        if (trail && !/[{}]$/.test(tokens[z].t.slice(0, -trail[0].length))) endPos -= trail[0].length;
        result += body.slice(last, tokens[a].s) + '$' + body.slice(tokens[a].s, endPos) + '$';
        last = endPos;
        did = true;
      }
      k = m;
    }
    if (!did) return l;
    result += body.slice(last);
    fixedCount++;
    return pre + marker + result;
  });
  return { text: out.join('\n'), fixedCount };
}

module.exports = { fixMathDelimiters, fixMultilineDelimiters, fixMathJaxErrors, fixLatex, fixCollapsedMath, fixDamagedDisplayMath, fixMathJaxBlockAttributes, fixFragmentedMath, fixNakedLatex };
