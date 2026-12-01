'use strict';
// Modals: the clickable audit report and a simple confirm dialog.
const { Modal } = require('obsidian');

class AuditModal extends Modal {
  constructor(app, editor, issues) {
    super(app);
    this.editor = editor;
    this.issues = issues;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass('nrt-audit');
    contentEl.createEl('h2', { text: 'Note audit' });
    const real = this.issues.filter(x => x.sev !== 'info').length;
    contentEl.createEl('p', { text: real + ' warnings/errors, ' + (this.issues.length - real) + ' info items. Click a line to jump to it.' });
    const icons = { error: '❌', warn: '⚠️', info: 'ℹ️' };
    for (const sev of ['error', 'warn', 'info']) {
      const group = this.issues.filter(x => x.sev === sev);
      if (group.length === 0) continue;
      contentEl.createEl('h4', { text: icons[sev] + ' ' + sev.toUpperCase() + ' (' + group.length + ')' });
      for (const it of group) {
        const row = contentEl.createEl('div', { cls: 'nrt-audit-row', text: 'Line ' + (it.line + 1) + ': ' + it.msg + (it.snippet ? '  —  ' + it.snippet : '') });
        row.addEventListener('click', () => {
          const pos = { line: it.line, ch: 0 };
          this.editor.setCursor(pos);
          this.editor.scrollIntoView({ from: pos, to: pos }, true);
          this.close();
        });
      }
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}

class ConfirmModal extends Modal {
  constructor(app, title, lines, confirmText, onConfirm) {
    super(app);
    this.title = title;
    this.lines = lines;
    this.confirmText = confirmText;
    this.onConfirm = onConfirm;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl('h2', { text: this.title });
    for (const l of this.lines) contentEl.createEl('p', { text: l });
    const row = contentEl.createEl('div', { cls: 'nrt-modal-buttons' });
    const ok = row.createEl('button', { text: this.confirmText, cls: 'mod-cta' });
    ok.addEventListener('click', () => { this.close(); this.onConfirm(); });
    const cancel = row.createEl('button', { text: 'Cancel' });
    cancel.addEventListener('click', () => this.close());
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = { AuditModal, ConfirmModal };
