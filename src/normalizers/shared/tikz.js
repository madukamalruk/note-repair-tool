'use strict';
// TikZ / circuitikz blocks rebuilt for TikZJax.

function fixTikz(text) {
  let fixedCount = 0;
  // Capture any prefix (like blockquotes or indentation) before ```tikz or ```circuitikz
  // V35 Fix: Support ```latex and ```tex blocks that contain tikz/circuitikz
  let tikzRegex = /^([ \t>]*?)```(tikz|circuitikz|latex|tex)(?![\w-])([\s\S]*?)```/gm;  // B9: not ```text / ```texinfo

  let fixedText = text.replace(tikzRegex, (match, prefix, tag, code0) => {
    // V43: structural problems that make TikZJax hang or fail (verified with the real TikZJax)
    let code = normalizeTikzEnvs(code0);
    if ((tag === 'tikz' || tag === 'circuitikz') && !/\\begin\{(?:tikzpicture|circuitikz)\}/.test(code)
        && !/\S/.test(code.replace(/\\(?:usepackage|usetikzlibrary|documentclass)(?:\[[^\]]*\])?\{[^}]*\}|\\(?:begin|end)\{document\}|%[^\n]*/g, ''))) {
      // An empty block (or one with only a preamble / empty document) never finishes compiling: endless spinner.
      fixedCount++;
      return '';
    }
    if (code !== code0) match = prefix + '```' + tag + code + '```';
    let envMatch = code.match(/\\begin\{(tikzpicture|circuitikz)\}([\s\S]*?)(\\end\{\1\})/);
    
    if (envMatch) {
        let envName = envMatch[1];
        let rawEnvContent = envMatch[2];
        let envEnd = envMatch[3];

        // Determine prefix p (e.g. '> ' if inside a callout, or '' if at root)
        let p = prefix ? prefix : '';
        if (p.includes('>') && !p.endsWith(' ')) {
            p += ' ';
        }

        // V34 Fix: Strip any blockquote markers ('> ' or '>') from lines inside envContent
        // to prevent LaTeX parsing crash (! LaTeX Error: Missing \\begin{document} on '>')
        let envContent = rawEnvContent.replace(/^[ \t]*>[ \t]?/gm, '');

        // V33/V34 Fix: Wrap pgfkeys attributes containing math in braces to prevent pgfkeys parser crash
        // when the math contains an equals sign '=' or comma ','
        // Supports standard keys as well as current/voltage direction keys: i>, i<, i^>, i_>, v>, etc.
        // Example: to[R, l=$R_G=g_0=1$] -> to[R, l={$R_G=g_0=1$}]
        // Example: to[R, i>=$I_c$] -> to[R, i>={$I_c$}]
        envContent = envContent.replace(/([a-zA-Z0-9_<>^_]+)=\$([^$]+)\$/g, (m, key, inner) => key + '={$' + inner + '$}');
        
        // V38: placement keys, unwrapped math/%/& in node text, circuitikz labels
        envContent = fixTikzBody(envContent);

        // V12 Fix: TikZJax doesn't support the patterns library. 
        // Remove any pattern or pattern color attributes to prevent broken images.
        if (envContent.includes('pattern')) {
            envContent = envContent.replace(/pattern[a-zA-Z\s]*=[^,\]]+/g, '');
            // Clean up any trailing/duplicate commas left behind
            envContent = envContent.replace(/,\s*,/g, ',');
            envContent = envContent.replace(/\[\s*,/g, '[');
            envContent = envContent.replace(/,\s*\]/g, ']');
        }
        
        // Fix unsupported tdplot_main_coords (tikz-3dplot) by replacing with explicit 3D axes
        envContent = envContent.replace(/tdplot_main_coords/g, 'x={(-0.5cm,-0.4cm)}, y={(1cm,0cm)}, z={(0cm,1cm)}');

        // Strip standalone \\usepackage{tikz} since TikZJax does not support it.
        envContent = envContent.replace(/\\usepackage\{tikz\}\r?\n?/g, '');
        // Replace \\textcircled{} which requires the textcomp package (not in TikZJax).
        envContent = envContent.replace(/\\textcircled\{([^}]+)\}/g, '$1');

        // Separate environment options e.g. [x=2cm, y=2cm] from the body
        let optMatch = envContent.match(/^(\s*\[[\s\S]*?\])?([\s\S]*)$/);
        let envOpts = optMatch && optMatch[1] ? optMatch[1].trim() : '';
        let envBody = optMatch && optMatch[2] ? optMatch[2] : envContent;

        // Clean body lines and apply prefix p cleanly to each line
        let bodyLines = envBody.replace(/^\r?\n/, '').replace(/\r?\n\s*$/, '').split(/\r?\n/).map(line => {
            if (p) {
                return line.trim() === '' ? p.trimEnd() : p + line;
            }
            return line;
        }).join('\n');

        // Rebuild clean TikZ code block with standardized preamble
        let lines = [
            p + "```tikz",
            ...buildTikzPreamble(code, envName, envContent).map(l => p + l),
            p + "\\begin{document}",
            p + '\\begin{' + envName + '}' + (envOpts ? ' ' + envOpts : ''),
            bodyLines,
            p + envEnd,
            p + "\\end{document}",
            p + "```"
        ];

        let replacement = lines.join('\n');

        if (match !== replacement || code !== code0) {
            fixedCount++;
        }
        return replacement;
    }
    
    return match;
  });

  return { text: fixedText, fixedCount };
}

// V43: structural normalisation of a TikZ block's source.
//  - circuitikz 1.0 has no 'elmech' / 'block' bipole -> 'generic'
//  - \begin{circuitikz} ... \end{tikzpicture} (mismatched) -> end matches begin
//  - tikzpicture that only wraps a circuitikz -> unwrap
function normalizeTikzEnvs(code) {
  let c = code.replace(/(\bto\[\s*)(elmech|block)(?=\s*[,\]])/g, '$1generic');
  c = c.replace(/\\begin\{tikzpicture\}(?:[ \t]*\[[^\]\n]*\])?\s*(\\begin\{circuitikz\}[\s\S]*?\\end\{circuitikz\})\s*\\end\{tikzpicture\}/, (m, inner) => inner);
  const b = c.match(/\\begin\{(tikzpicture|circuitikz)\}/);
  if (b && !new RegExp('\\\\end\\{' + b[1] + '\\}').test(c)) {
    const other = b[1] === 'circuitikz' ? 'tikzpicture' : 'circuitikz';
    const idx = c.lastIndexOf('\\end{' + other + '}');
    if (idx >= 0) c = c.slice(0, idx) + '\\end{' + b[1] + '}' + c.slice(idx + other.length + 6);
  }
  return c;
}

// V38: fixes for AI-written TikZ that is valid-looking but does not compile in TikZJax:
//  - "top" / "bottom" are not TikZ placement keys (above / below are)
//  - math written without $ inside node text (90^\circ, V_s, \Omega) -> "Missing $ inserted"
//  - unescaped % and & inside node text (% starts a LaTeX comment and eats the closing brace)
//  - circuitikz labels such as l=R_1 without $
//  - bare = and , inside math of option lists (breaks the circuitikz 1.0 label parser)
function fixTikzBody(content) {
  let out = content.replace(/\[[^\[\]\n]*\]/g, opts => opts.replace(
    /(^\[|,)(\s*)(bottom|top)(\s+(?:left|right))?(?=\s*(?:,|\]))/g,
    (m, pre, sp, w, lr) => pre + sp + (w === 'top' ? 'above' : 'below') + (lr || '')
  ));

  // Verified in TikZJax (circuitikz 1.0): a bare '=' or ',' inside math in an option list breaks the key parser
  // even inside braces ("Extra }, or forgotten $"). '\mathrel{=}' and '{,}' are accepted.
  out = out.replace(/\[[^\[\]\n]*\]/g, opts => opts.replace(/\$([^$]*)\$/g, (m, inner) => '$' + inner.replace(
    /\\[^a-zA-Z]|\\mathrel\{=\}|\{,\}|=|,/g,
    t => (t === '=' ? '\\mathrel{=}' : t === ',' ? '{,}' : t)
  ) + '$'));

  // V43 (verified): a bare comma in the TEXT part of a circuitikz label (l={a, b}) is split as a new key
  // ("I do not know the key '/b'"). '{,}' is a safe comma.
  out = out.replace(/\[[^\[\]\n]*\]/g, opts => opts.replace(
    /\b((?:l|a|v|i|f)[_^]?|label)=\{((?:[^{}]|\{[^{}]*\})*)\}/g,
    (m, key, val) => key + '={' + val.split(/(\$[^$]*\$)/).map((seg, i) =>
      i % 2 ? seg : seg.replace(/\{,\}/g, '\u0000').replace(/,/g, '{,}').replace(/\u0000/g, '{,}')).join('') + '}'
  ));

  out = out.replace(/(\bnode\b[^;{}]*)\{((?:[^{}]|\{[^{}]*\})*)\}/g, (m, head, text) => head + '{' + fixTikzText(text) + '}');

  out = out.replace(
    /\b((?:l|a|v|i|f)[_^]?|label)=\{?([A-Za-z0-9\\.]+(?:[_^](?:\{[^{}]*\}|[A-Za-z0-9\\]+))+)\}?(?=\s*[,\]])/g,
    (m, key, val) => key + '={$' + val + '$}'
  );
  return out;
}

function fixTikzText(text) {
  const mathToken = /([A-Za-z0-9.]+)?((?:[\^_](?:\{[^{}]*\}|\\[A-Za-z]+|[A-Za-z0-9]+))+)|\\(circ|Omega|omega|mu|pi|theta|phi|alpha|beta|gamma|delta|sigma|lambda|epsilon|varepsilon|rho|tau|infty|times|pm|leq|geq|approx|neq|cdot|rightarrow|to)(?![A-Za-z])/g;
  // textcomp is not bundled with TikZJax: \textbullet and friends hang the compiler (verified)
  text = text.replace(/\\text(bullet|degree|mu|ohm|times|pm)(?![A-Za-z])/g, (m, n) => ({ bullet: '$\\bullet$', degree: '$^\\circ$', mu: '$\\mu$', ohm: '$\\Omega$', times: '$\\times$', pm: '$\\pm$' })[n]);
  return text.split(/(\$[^$]*\$)/).map((seg, i) => {
    if (i % 2 === 1) return seg;
    return seg
      .replace(/(^|[^\\])%/g, '$1\\%')
      .replace(/(^|[^\\])&/g, '$1\\&')
      .replace(mathToken, (m, base, scripts, cmd) => {
        if (cmd) return '$\\' + cmd + '$';
        const braced = scripts.replace(/([\^_])([A-Za-z0-9]+)/g, '$1{$2}');
        return '$' + (base || '') + braced + '$';
      });
  }).join('');
}

// V38: build the TikZJax preamble from what the diagram really needs instead of a fixed one.
// A pgfplots graph (\begin{axis}) used to be rebuilt WITHOUT pgfplots and failed with
// "Environment axis undefined" (broken image icon). Libraries declared by the AI (calc, arrows.meta,
// positioning...) were also thrown away. Only packages/libraries bundled with TikZJax are emitted.
function buildTikzPreamble(code, envName, body) {
  const SUPPORTED_PKGS = ['circuitikz', 'pgfplots', 'tikz-3dplot', 'tikz-cd', 'chemfig', 'array', 'amssymb', 'amsfonts'];
  const SUPPORTED_LIBS = new Set(['3d', 'angles', 'arrows', 'arrows.meta', 'automata', 'backgrounds', 'bending', 'calc', 'chains', 'circuits', 'circuits.ee', 'circuits.ee.IEC', 'circuits.logic.US', 'circuits.logic.IEC', 'decorations', 'decorations.markings', 'decorations.pathmorphing', 'decorations.pathreplacing', 'decorations.text', 'fit', 'intersections', 'matrix', 'mindmap', 'patterns', 'perspective', 'plothandlers', 'plotmarks', 'positioning', 'quotes', 'scopes', 'shadows', 'shapes', 'shapes.geometric', 'shapes.misc', 'shapes.symbols', 'shapes.arrows', 'shapes.callouts', 'shapes.multipart', 'through', 'trees']);
  const pkgs = new Set();
  const libs = new Set(['decorations.markings']);

  for (const m of code.matchAll(/\\usepackage(?:\[[^\]]*\])?\{([^}]*)\}/g)) {
    for (const n of m[1].split(',')) { const k = n.trim(); if (SUPPORTED_PKGS.includes(k)) pkgs.add(k); }
  }
  for (const m of code.matchAll(/\\usetikzlibrary\{([^}]*)\}/g)) {
    for (const n of m[1].split(',')) { const k = n.trim(); if (SUPPORTED_LIBS.has(k)) libs.add(k); }
  }

  const needsPgfplots = /\\begin\{(?:axis|semilogxaxis|semilogyaxis|loglogaxis|polaraxis)\}|\\addplot|\\pgfplotsset/.test(body);
  const circuitish = envName === 'circuitikz' || /\\ctikzset|\bto\[\s*[A-Za-z]|\bnode\[[^\]]*(?:ground|vcc|vee|npn|pnp|nmos|pmos|op amp)/.test(body);
  if (needsPgfplots) pkgs.add('pgfplots');
  if (!needsPgfplots || circuitish) pkgs.add('circuitikz');
  else pkgs.delete('circuitikz');

  // libraries the body obviously relies on (added even if the AI forgot the \usetikzlibrary line)
  if (/\(\s*\$|\$\s*\(/.test(body)) libs.add('calc');
  if (/Stealth|Latex\b|Triangle|Straight Barb|Hooks|\{To\b|>\s*=\s*\{/.test(body)) libs.add('arrows.meta');
  if (/(?:above|below|left|right)[a-z ]*=\s*[^,\]]*\bof\b/.test(body)) libs.add('positioning');
  if (/shape\s*=\s*(?:diamond|ellipse|trapezium|star|semicircle|regular polygon|kite|dart|cylinder)|[\[,]\s*(?:diamond|ellipse|trapezium|star|semicircle|cylinder)\s*[,\]]/.test(body)) libs.add('shapes.geometric');
  if (/brace|decoration\s*=\s*\{?\s*(?:ticks|border)/.test(body)) libs.add('decorations.pathreplacing');
  if (/snake|zigzag|coil|random steps/.test(body)) libs.add('decorations.pathmorphing');
  if (/name path|intersection of|name intersections/.test(body)) libs.add('intersections');
  if (/on background layer|background rectangle/.test(body)) libs.add('backgrounds');
  if (/\bfit\s*=/.test(body)) libs.add('fit');
  if (/\\matrix|matrix of nodes/.test(body)) libs.add('matrix');
  if (/pic\s*[\[{][^}]*angle|angle eccentricity/.test(body)) { libs.add('angles'); libs.add('quotes'); }

  const order = ['circuitikz', 'pgfplots', 'tikz-3dplot', 'tikz-cd', 'chemfig', 'array', 'amssymb', 'amsfonts'];
  const out = [];
  for (const k of order) if (pkgs.has(k)) out.push('\\usepackage{' + k + '}');
  out.push('\\usepackage{amsmath}');
  if (pkgs.has('pgfplots')) out.push('\\pgfplotsset{compat=newest}');
  out.push('\\usetikzlibrary{' + [...libs].join(',') + '}');
  return out;
}

module.exports = { fixTikz, normalizeTikzEnvs, fixTikzBody, fixTikzText, buildTikzPreamble };
