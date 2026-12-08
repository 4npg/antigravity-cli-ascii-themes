import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  DEFAULT_STATE,
  getConfigPaths,
  loadState,
  saveState,
  backupAndUpdateAgySettings,
  restoreAgySettings,
  resolvePluginRoot,
} from '../scripts/state.mjs';

function makeTempEnv() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-theme-state-'));
  return {
    tmp,
    env: {
      HOME: tmp,
      USERPROFILE: tmp,
      GEMINI_HOME: path.join(tmp, '.gemini'),
    },
  };
}

test('getConfigPaths respects GEMINI_HOME and HOME overrides', () => {
  const { tmp, env } = makeTempEnv();
  const paths = getConfigPaths(env);
  assert.equal(paths.homeDir, tmp);
  assert.equal(paths.agyDir, path.join(tmp, '.gemini', 'antigravity-cli'));
  assert.equal(paths.settingsPath, path.join(tmp, '.gemini', 'antigravity-cli', 'settings.json'));
  assert.equal(paths.statePath, path.join(tmp, '.gemini', 'antigravity-cli', 'agy-theme-state.json'));
  assert.equal(paths.backupPath, path.join(tmp, '.gemini', 'antigravity-cli', 'agy-theme-backup.json'));
});

test('loadState returns defaults when absent and saveState merges updates', () => {
  const { env } = makeTempEnv();
  const initial = loadState(env);
  assert.deepEqual(initial, DEFAULT_STATE);

  const saved = saveState({ enabled: true, theme: 'aurora', animated: false, bannerRows: 4 }, env);
  assert.equal(saved.enabled, true);
  assert.equal(saved.theme, 'aurora');
  assert.equal(saved.animated, false);
  assert.equal(saved.bannerRows, 4);
  assert.equal(saved.glyphs, 'ascii');

  const reloaded = loadState(env);
  assert.deepEqual(reloaded, saved);
});

test('backupAndUpdateAgySettings preserves unrelated keys and restoreAgySettings restores exact original state', () => {
  const { env } = makeTempEnv();
  const { settingsPath, backupPath } = getConfigPaths(env);
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  const originalSettings = {
    model: 'Gemini 4 Hydrogen (High)',
    altScreenMode: 'default',
    colorScheme: 'terminal',
    trustedWorkspaces: ['C:\\work'],
  };
  fs.writeFileSync(settingsPath, '\uFEFF' + JSON.stringify(originalSettings, null, 2), 'utf8');

  // First activation sets statusLine, title, colorScheme, editorMode
  const updated = backupAndUpdateAgySettings(
    (cfg) => {
      cfg.colorScheme = 'tokyo night';
      cfg.statusLine = { type: 'command', command: 'node statusline.mjs', enabled: true };
      cfg.title = { type: 'command', command: 'node title.mjs', enabled: true };
      cfg.editorMode = 'vim';
      cfg.vimInsertFirst = true;
    },
    env
  );

  assert.equal(updated.colorScheme, 'tokyo night');
  assert.equal(updated.altScreenMode, 'default');
  assert.equal(updated.model, 'Gemini 4 Hydrogen (High)');
  assert.equal(fs.existsSync(backupPath), true);

  // Second update must NOT overwrite the original backup
  backupAndUpdateAgySettings((cfg) => {
    cfg.colorScheme = 'light';
  }, env);

  const restored = restoreAgySettings(env);
  assert.equal(restored, true);

  const afterRestore = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  assert.equal(afterRestore.colorScheme, 'terminal');
  assert.equal(afterRestore.altScreenMode, 'default');
  assert.equal(afterRestore.model, 'Gemini 4 Hydrogen (High)');
  assert.equal('statusLine' in afterRestore, false);
  assert.equal('title' in afterRestore, false);
  assert.equal('editorMode' in afterRestore, false);
  assert.equal('vimInsertFirst' in afterRestore, false);
});

test('resolvePluginRoot finds valid plugin directory', () => {
  const root = resolvePluginRoot(path.resolve('.'));
  assert.equal(typeof root, 'string');
  assert.ok(root.length > 0);
});

test('resolvePluginRoot discovers installed plugin under agy-theme or antigravity-cli-ascii-themes', () => {
  const { tmp, env } = makeTempEnv();
  const repoNamedDir = path.join(tmp, '.gemini', 'config', 'plugins', 'antigravity-cli-ascii-themes');
  fs.mkdirSync(path.join(repoNamedDir, 'engine'), { recursive: true });
  fs.writeFileSync(path.join(repoNamedDir, 'engine', 'themes-catalog.json'), '[]', 'utf8');

  const resolved = resolvePluginRoot(path.join(tmp, 'nonexistent'), env);
  assert.equal(resolved, repoNamedDir);
});
