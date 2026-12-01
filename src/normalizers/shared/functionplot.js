'use strict';
// Obsidian Functionplot blocks.

function fixFunctionPlotBlocks(text) {
  let original = text;
  // Auto-heal the bug from V17 that squashed them into ```functionplot---
  // Capture any blockquote prefix (like "> ") to ensure the new line keeps it.
  text = text.replace(/^([\t >]*)```functionplot\s*---/gm, '$1```functionplot\n$1---');

  // Remove blank lines immediately after ```functionplot and before ---
  text = text.replace(/^([\t >]*)```functionplot\s*\n\s*\n\s*---/gm, '$1```functionplot\n$1---');
  
  // In functionplot blocks, we want to remove the blank lines around --- if they were added.
  text = text.replace(/```functionplot([\s\S]*?)```/g, (match, inner) => {
    // Remove blank lines before and after ---
    let newInner = inner.replace(/\n\s*\n\s*---\s*\n\s*\n/g, '\n---\n');
    
    // If it starts with space/newline then --- then space/newline, normalize to just \n---\n
    newInner = newInner.replace(/^\s*---\s*\n\s*\n/g, '\n---\n');
    newInner = newInner.replace(/^\s*---\s*\n/g, '\n---\n');
    
    // If it ends with ---
    newInner = newInner.replace(/\n\s*\n\s*---\s*$/g, '\n---\n');
    
      // V19 & V21 & V22 Fixes: Clean up the function section (everything after the second ---)
      let parts = newInner.split('---');
      if (parts.length >= 3) {
        // parts[0] is before first ---, parts[1] is YAML, parts[2] and beyond is the function section
        let funcSection = parts.slice(2).join('---');
        
        let lines = funcSection.split('\n');
        let fIndex = 0;
        let funcLetters = 'fghpqrst';
        
        let cleanedLines = lines.filter(line => {
          let trimmed = line.replace(/^[\t >]*/, '').trim();
          // Remove comments and hallucinated 'color: red' lines which crash the parser
          if (trimmed.startsWith('#') || trimmed.startsWith('//')) return false;
          if (trimmed.match(/^color\s*:/i)) return false;
          return true;
        }).map(line => {
          // V21 Fix: Prevent parser crash on `<=` and `>=`
          let modLine = line.replace(/<=/g, '< ').replace(/>=/g, '> ');
          
          // V22 Fix: LLMs hallucinate `fn: sin(x)` or `y = sin(x)`. Convert to `f(x) = sin(x)`.
          let trimmed = modLine.replace(/^[\t >]*/, '').trim();
          if (trimmed.match(/^fn\s*:/i) || trimmed.match(/^y\s*=/i)) {
             let expr = trimmed.replace(/^(fn\s*:|y\s*=)\s*/i, '');
             let prefix = modLine.substring(0, modLine.indexOf(trimmed)); // keep blockquote prefix
             let letter = funcLetters[fIndex % funcLetters.length];
             fIndex++;
             return prefix + letter + '(x) = ' + expr;
          }
          
          // Increment fIndex if it's already a valid function like g(x) =
          if (trimmed.match(/^[a-zA-Z]\(x\)\s*=/)) {
             fIndex++;
          }
          
          return modLine;
        });
        
        parts[2] = cleanedLines.join('\n');
        newInner = parts[0] + '---' + parts[1] + '---' + parts.slice(2).join('---');
      }
      
      return '```functionplot' + newInner + '```';
    });
  
  return { text, fixed: text !== original };
}

module.exports = { fixFunctionPlotBlocks };
