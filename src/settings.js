'use strict';
// Plugin settings: defaults, migration from 1.x and the settings tab.
const { PluginSettingTab, Setting } = require('obsidian');

const SETTINGS_VERSION = 2;

const DEFAULT_SETTINGS = {
  settingsVersion: SETTINGS_VERSION,
  autoRepairOnPaste: false,
  pasteThreshold: 400,
  showNotices: true,
  youtubeEmbeds: false,
  ideCodeBlocks: false,
  studyAudit: false,
  packs: { chatgpt: true, claude: true, sinhala: true },
};

// 1.x had no switches for these: the features were always on. A vault that already used 1.x keeps them on,
// a fresh install starts with the safer 2.0 defaults.
const LEGACY_V1_PROFILE = {
  autoRepairOnPaste: true,
  youtubeEmbeds: true,
  ideCodeBlocks: true,
  studyAudit: true,
};

function migrateSettings(data) {
  const base = Object.assign({}, DEFAULT_SETTINGS);
  if (data && typeof data === 'object' && !data.settingsVersion) Object.assign(base, LEGACY_V1_PROFILE);
  const merged = Object.assign(base, data || {});
  merged.packs = Object.assign({}, DEFAULT_SETTINGS.packs, (data && data.packs) || {});
  merged.settingsVersion = SETTINGS_VERSION;
  return merged;
}

class NoteRepairSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    const s = this.plugin.settings;
    const save = async () => { await this.plugin.saveSettings(); };
    containerEl.empty();

    new Setting(containerEl)
      .setName('Repair automatically after pasting')
      .setDesc('When you paste a large block of text (for example an answer from an AI assistant), the note is repaired right after the paste. One undo reverts it.')
      .addToggle(t => t.setValue(s.autoRepairOnPaste).onChange(async (v) => { s.autoRepairOnPaste = v; await save(); }));

    new Setting(containerEl)
      .setName('Paste size that triggers the repair')
      .setDesc('Number of characters. Small pastes (a word, a formula) never trigger it.')
      .addText(t => t.setValue(String(s.pasteThreshold)).onChange(async (v) => {
        const n = parseInt(v, 10);
        if (!isNaN(n) && n >= 0) { s.pasteThreshold = n; await save(); }
      }));

    new Setting(containerEl)
      .setName('Show a notice after each repair')
      .setDesc('The notice lists what was fixed, the image slots left and the audit warnings.')
      .addToggle(t => t.setValue(s.showNotices).onChange(async (v) => { s.showNotices = v; await save(); }));

    new Setting(containerEl).setName('AI assistant rules').setHeading();
    const packs = [
      ['chatgpt', 'ChatGPT', 'Citation markers, headings without a space after #, code fence language tags, mis-indented nested lists, bold labels glued to the next word.'],
      ['claude', 'Claude', 'Artifact and XML wrapper leaks, callouts split by a blank line, spacing around headings and code fences, display math inside tables.'],
      ['sinhala', 'Sinhala text', 'Zero-width spaces (ZWJ and ZWNJ are always kept), spacing around punctuation, bold and italic markers split from vowel signs.'],
    ];
    for (const [key, name, desc] of packs) {
      new Setting(containerEl)
        .setName(name)
        .setDesc(desc)
        .addToggle(t => t.setValue(!!s.packs[key]).onChange(async (v) => { s.packs[key] = v; await save(); }));
    }
    containerEl.createEl('p', { cls: 'setting-item-description', text: 'Gemini and NotebookLM repairs (tables, callouts, math, Mermaid, TikZ) are always on.' });

    new Setting(containerEl).setName('Optional features').setHeading();
    new Setting(containerEl)
      .setName('Embed YouTube links')
      .setDesc('Turn Markdown links to YouTube videos into embedded players.')
      .addToggle(t => t.setValue(s.youtubeEmbeds).onChange(async (v) => { s.youtubeEmbeds = v; await save(); }));
    new Setting(containerEl)
      .setName('Styled code blocks and notes')
      .setDesc('Dark editor-style code blocks with a window title bar, plus styled tables, display math, callouts and quotes. Diagram blocks are not affected. Turn it off to keep your theme\'s own look.')
      .addToggle(t => t.setValue(s.ideCodeBlocks).onChange(async (v) => { s.ideCodeBlocks = v; this.plugin.applyBodyClasses(); await save(); }));
    new Setting(containerEl)
      .setName('Study-note audit checks')
      .setDesc('Extra audit checks for chunked study notes: English-only runs in a Sinhala note, skip-style phrases ("similarly", "and so on") and a missing "Final Topic Map".')
      .addToggle(t => t.setValue(s.studyAudit).onChange(async (v) => { s.studyAudit = v; await save(); }));
  }
}

module.exports = { DEFAULT_SETTINGS, LEGACY_V1_PROFILE, SETTINGS_VERSION, migrateSettings, NoteRepairSettingTab };
