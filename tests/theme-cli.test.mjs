import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { getConfigPaths, loadState } from '../scripts/state.mjs';
import { runThemeCommand } from '../scripts/theme-cli.mjs';
import { runSessionHook } from '../scripts/session-hook.mjs';

function makeTempEnv(initialSettings = null) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-theme-cli-'));
  const env = {
    HOME: tmp,
    USERPROFILE: tmp,
    GEMINI_HOME: path.join(tmp, '.gemini'),
  };
  const paths = getConfigPaths(env);
  if (initialSettings) {
    fs.mkdirSync(path.dirname(paths.settingsPath), { recursive: true });
    fs.writeFileSync(paths.settingsPath, JSON.stringify(initialSettings, null, 2), 'utf8');
  }
  return {
    tmp,
    env,
    paths,
    ttyPath: path.join(tmp, 'mock-tty'),
  };
}

test('runThemeCommand activates scene, updates AGY settings, never touches altScreenMode or WT', () => {
  const { env, paths, ttyPath } = makeTempEnv({
    model: 'Gemini 4 Hydrogen (High)',
    altScreenMode: 'default',
    colorScheme: 'dark',
  });
  const pluginRoot = path.resolve('.');

  const res = runThemeCommand(['jelly'], { env, pluginRoot, ttyPath });
  assert.equal(res.exitCode, 0);
  assert.ok(res.output.includes('Jellyfish'));

  const state = loadState(env);
  assert.equal(state.enabled, true);
  assert.equal(state.theme, 'jelly');
  assert.equal(state.backdrop, false);

  const settings = JSON.parse(fs.readFileSync(paths.settingsPath, 'utf8'));
  assert.equal(settings.colorScheme, 'terminal');
  assert.equal(settings.altScreenMode, 'default');
  assert.equal(settings.statusLine.type, 'command');
  assert.ok(settings.statusLine.command.includes(path.join(pluginRoot, 'scripts', 'statusline.mjs')));
  assert.ok(settings.title.command.includes(path.join(pluginRoot, 'scripts', 'title.mjs')));
  assert.equal(fs.existsSync(ttyPath), false);
});

test('animation, glyphs, banner, bg, pills, vim, and colorscheme subcommands update state', () => {
  const { env, paths, ttyPath } = makeTempEnv({ colorScheme: 'terminal' });
  const pluginRoot = path.resolve('.');

  runThemeCommand(['aurora'], { env, pluginRoot, ttyPath });

  assert.equal(runThemeCommand(['animation', 'off'], { env, pluginRoot, ttyPath }).exitCode, 0);
  assert.equal(loadState(env).animated, false);
  assert.equal(runThemeCommand(['play'], { env, pluginRoot, ttyPath }).exitCode, 0);
  assert.equal(loadState(env).animated, true);
  assert.equal(runThemeCommand(['pause'], { env, pluginRoot, ttyPath }).exitCode, 0);
  assert.equal(loadState(env).animated, false);

  assert.equal(runThemeCommand(['glyphs', 'katakana'], { env, pluginRoot, ttyPath }).exitCode, 0);
  assert.equal(loadState(env).glyphs, 'katakana');

  assert.equal(runThemeCommand(['banner', '4'], { env, pluginRoot, ttyPath }).exitCode, 0);
  assert.equal(loadState(env).bannerRows, 4);

  assert.equal(runThemeCommand(['bg', 'transparent'], { env, pluginRoot, ttyPath }).exitCode, 0);
  assert.equal(loadState(env).bannerBg, 'transparent');

  assert.equal(runThemeCommand(['pills', 'minimal'], { env, pluginRoot, ttyPath }).exitCode, 0);
  assert.equal(loadState(env).pillsStyle, 'minimal');

  assert.equal(runThemeCommand(['vim', 'on'], { env, pluginRoot, ttyPath }).exitCode, 0);
  assert.equal(loadState(env).vim, true);
  let settings = JSON.parse(fs.readFileSync(paths.settingsPath, 'utf8'));
  assert.equal(settings.editorMode, 'vim');
  assert.equal(settings.vimInsertFirst, true);

  assert.equal(runThemeCommand(['colorscheme', 'auto'], { env, pluginRoot, ttyPath }).exitCode, 0);
  settings = JSON.parse(fs.readFileSync(paths.settingsPath, 'utf8'));
  assert.equal(settings.colorScheme, 'tokyo night');

  assert.equal(runThemeCommand(['colorscheme', 'terminal'], { env, pluginRoot, ttyPath }).exitCode, 0);
  settings = JSON.parse(fs.readFileSync(paths.settingsPath, 'utf8'));
  assert.equal(settings.colorScheme, 'terminal');
});

test('backdrop on/off coordinates OSC TTY sequences and AGY colorScheme, and off restores settings', () => {
  const { env, paths, ttyPath } = makeTempEnv({ colorScheme: 'dark', model: 'Gemini 4 Neon' });
  const pluginRoot = path.resolve('.');

  runThemeCommand(['jelly'], { env, pluginRoot, ttyPath });
  runThemeCommand(['colorscheme', 'auto'], { env, pluginRoot, ttyPath });
  assert.equal(runThemeCommand(['backdrop', 'on'], { env, pluginRoot, ttyPath }).exitCode, 0);

  let settings = JSON.parse(fs.readFileSync(paths.settingsPath, 'utf8'));
  assert.equal(settings.colorScheme, 'terminal');
  assert.ok(fs.readFileSync(ttyPath, 'utf8').includes('\x1b]11;'));

  assert.equal(runThemeCommand(['backdrop', 'off'], { env, pluginRoot, ttyPath }).exitCode, 0);
  settings = JSON.parse(fs.readFileSync(paths.settingsPath, 'utf8'));
  assert.equal(settings.colorScheme, 'tokyo night');
  assert.ok(fs.readFileSync(ttyPath, 'utf8').includes('\x1b]111\x07'));

  // Re-enable backdrop then turn off plugin entirely
  runThemeCommand(['backdrop', 'on'], { env, pluginRoot, ttyPath });
  assert.equal(runThemeCommand(['off'], { env, pluginRoot, ttyPath }).exitCode, 0);

  assert.equal(loadState(env).enabled, false);
  settings = JSON.parse(fs.readFileSync(paths.settingsPath, 'utf8'));
  assert.equal(settings.colorScheme, 'dark');
  assert.equal('statusLine' in settings, false);
  assert.equal('title' in settings, false);
  assert.ok(fs.readFileSync(ttyPath, 'utf8').endsWith('\x1b]110\x07\x1b]111\x07\x1b]112\x07'));
});

test('runSessionHook syncs moved plugin root when enabled and is a no-op when disabled', () => {
  const { env, paths, ttyPath } = makeTempEnv({ colorScheme: 'terminal' });
  const oldRoot = path.join('C:', 'old', 'agy-theme');
  const newRoot = path.resolve('.');

  // Disabled / uninitialized: must NOT touch settings.json
  const noopOut = runSessionHook('{}', { env, pluginRoot: newRoot, ttyPath });
  assert.deepEqual(noopOut, {});
  const before = JSON.parse(fs.readFileSync(paths.settingsPath, 'utf8'));
  assert.equal('statusLine' in before, false);

  // Enable on oldRoot, then run hook from newRoot
  runThemeCommand(['catnap'], { env, pluginRoot: oldRoot, ttyPath });
  const syncOut = runSessionHook('{}', { env, pluginRoot: newRoot, ttyPath });
  assert.deepEqual(syncOut, {});

  const after = JSON.parse(fs.readFileSync(paths.settingsPath, 'utf8'));
  assert.ok(after.statusLine.command.includes(path.join(newRoot, 'scripts', 'statusline.mjs')));
  assert.ok(after.title.command.includes(path.join(newRoot, 'scripts', 'title.mjs')));
});
