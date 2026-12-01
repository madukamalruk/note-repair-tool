'use strict';
// Repairing every note of a folder: a dry run first, then the originals are backed up and the notes rewritten.

// Dry run: which notes of a folder (recursive) would change?
async function planFolderRepair(app, folderPath, repair) {
  const prefix = folderPath ? folderPath.replace(/\/$/, '') + '/' : '';
  const files = app.vault.getMarkdownFiles().filter(f => f.path.startsWith(prefix));
  const plan = [];
  for (const file of files) {
    const orig = await app.vault.read(file);
    const res = repair(orig);
    if (res.changed) plan.push({ file, orig, text: res.text, summary: res.summary });
  }
  return { total: files.length, plan };
}

async function ensureDir(adapter, dir) {
  let cur = '';
  for (const part of dir.split('/')) {
    cur = cur ? cur + '/' + part : part;
    if (!(await adapter.exists(cur))) await adapter.mkdir(cur);
  }
}

// Applies a plan. The original of every note is saved first, in <plugin folder>/backups/<timestamp>/.
// A note that was edited after the dry run is left as it is.
async function applyFolderRepair(app, pluginDir, plan) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const base = pluginDir + '/backups/' + stamp;
  let done = 0;
  for (const item of plan) {
    const target = base + '/' + item.file.path;
    await ensureDir(app.vault.adapter, target.split('/').slice(0, -1).join('/'));
    await app.vault.adapter.write(target, item.orig);
    if (typeof app.vault.process === 'function') {
      let applied = false;
      await app.vault.process(item.file, (current) => {
        if (current !== item.orig) return current;
        applied = true;
        return item.text;
      });
      if (applied) done++;
    } else {
      await app.vault.modify(item.file, item.text);
      done++;
    }
  }
  return { done, backupDir: base };
}

module.exports = { planFolderRepair, applyFolderRepair, ensureDir };
