import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  loadState,
  saveState,
  backupAndUpdateAgySettings,
  restoreAgySettings,
  resolvePluginRoot,
  getConfigPaths,
} from './state.mjs';
import { loadCatalog, getTheme, mapAgyColorScheme } from '../engine/ascii-ansi.mjs';
import { buildOscApplySequence, buildOscResetSequence, writeOscToTty } from './osc.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VALID_GLYPHS = ['ascii', 'braille', 'blocks', 'katakana'];
const VALID_PILLS = ['pills', 'minimal', 'off'];

function quoteIfNeeded(p) {
  return /\s/.test(p) ? `"${p}"` : p;
}

export function buildCommands(pluginRoot) {
  const sl = path.join(pluginRoot, 'scripts', 'statusline.mjs');
  const tt = path.join(pluginRoot, 'scripts', 'title.mjs');
  return {
    statusLineCmd: `node ${quoteIfNeeded(sl)}`,
    titleCmd: `node ${quoteIfNeeded(tt)}`,
  };
}

function applyAgySettingsForState(state, pluginRoot, env) {
  const theme = getTheme(state.theme) || getTheme('jelly');
  const { statusLineCmd, titleCmd } = buildCommands(pluginRoot);
  const scheme =
    state.backdrop || state.colorschemeMode === 'terminal'
      ? 'terminal'
      : mapAgyColorScheme(theme);

  backupAndUpdateAgySettings((cfg) => {
    cfg.colorScheme = scheme;
    cfg.statusLine = {
      type: 'command',
      command: statusLineCmd,
      enabled: true,
      padding: 0,
      stack_with_default: false,
    };
    cfg.title = {
      type: 'command',
      command: titleCmd,
      enabled: true,
    };
    if (state.vim) {
      cfg.editorMode = 'vim';
      cfg.vimInsertFirst = true;
    } else if (Object.prototype.hasOwnProperty.call(cfg, 'editorMode')) {
      cfg.editorMode = 'default';
      cfg.vimInsertFirst = false;
    }
  }, env);
}

function formatThemeList(state, filter) {
  const catalog = loadCatalog();
  const dark = catalog.filter((t) => !t.light);
  const light = catalog.filter((t) => t.light);
  const lines = [
    `AGY Theme (53 scenes) | active: ${state.theme} (${state.enabled ? 'on' : 'off'}) | anim: ${state.animated ? 'on' : 'off'} | glyphs: ${state.glyphs} | banner: ${state.bannerRows} | backdrop: ${state.backdrop ? 'on' : 'off'}`,
    '',
  ];
  const addGroup = (label, items) => {
    lines.push(`${label} (${items.length}):`);
    for (let i = 0; i < items.length; i += 3) {
      const row = items
        .slice(i, i + 3)
        .map((t) => `${t.id === state.theme ? '*' : ' '} ${t.id.padEnd(13)} (${t.name})`)
        .join('  ');
      lines.push(`  ${row}`);
    }
    lines.push('');
  };
  if (filter !== 'light') addGroup('Dark', dark);
  if (filter !== 'dark') addGroup('Light', light);
  lines.push(
    'Commands: /theme <id|random|list|status|off|uninstall> | animation <on|off> | pause | play | glyphs <ascii|braille|blocks|katakana> | banner <0..5> | bg <scene|transparent> | pills <pills|minimal|off> | colorscheme <auto|terminal> | vim <on|off> | backdrop <on|off>'
  );
  return lines.join('\n');
}

function formatStatus(state, env) {
  const theme = getTheme(state.theme);
  const paths = getConfigPaths(env);
  return [
    `enabled: ${state.enabled}`,
    `theme: ${state.theme}${theme ? ` (${theme.name}, ${theme.light ? 'light' : 'dark'})` : ''}`,
    `animation: ${state.animated ? 'on' : 'off'}`,
    `glyphs: ${state.glyphs}`,
    `bannerRows: ${state.bannerRows}`,
    `bannerBg: ${state.bannerBg}`,
    `pillsStyle: ${state.pillsStyle}`,
    `colorschemeMode: ${state.colorschemeMode}`,
    `backdrop (OSC): ${state.backdrop ? 'on' : 'off'}`,
    `vim: ${state.vim ? 'on' : 'off'}`,
    `stateFile: ${paths.statePath}`,
  ].join('\n');
}

function parseBoolArg(val) {
  const v = String(val || '').toLowerCase();
  if (['on', 'true', '1', 'yes', 'enable', 'enabled', 'play'].includes(v)) return true;
  if (['off', 'false', '0', 'no', 'disable', 'disabled', 'pause'].includes(v)) return false;
  return null;
}

export function runThemeCommand(argv = [], opts = {}) {
  const env = opts.env || process.env;
  const pluginRoot = opts.pluginRoot || resolvePluginRoot(path.resolve(__dirname, '..'), env);
  const ttyPath = opts.ttyPath;

  const cmd = String(argv[0] || '').trim().toLowerCase();
  const arg2 = String(argv[1] || '').trim().toLowerCase();
  const state = loadState(env);

  if (!cmd || cmd === 'list' || cmd === '-l' || cmd === '--list') {
    return { exitCode: 0, output: formatThemeList(state, arg2) };
  }

  if (cmd === 'status' || cmd === 'info') {
    return { exitCode: 0, output: formatStatus(state, env) };
  }

  if (cmd === 'off' || cmd === 'disable' || cmd === 'uninstall' || cmd === 'reset') {
    const hadBackdrop = state.backdrop;
    const next = saveState({ enabled: false, backdrop: false }, env);
    restoreAgySettings(env);
    let oscSequence = '';
    if (hadBackdrop) {
      oscSequence = buildOscResetSequence();
      writeOscToTty(oscSequence, ttyPath);
    }
    return {
      exitCode: 0,
      output: `AGY Theme disabled and original settings restored (${next.theme}).`,
      oscSequence,
    };
  }

  if (cmd === 'pause' || cmd === 'play') {
    const animated = cmd === 'play';
    const next = saveState({ animated }, env);
    return { exitCode: 0, output: `ASCII animation ${next.animated ? 'on' : 'off'}.` };
  }

  if (cmd === 'animation' || cmd === 'anim') {
    const parsed = parseBoolArg(arg2);
    if (parsed === null) {
      return { exitCode: 1, output: 'Usage: /theme animation <on|off>' };
    }
    const next = saveState({ animated: parsed }, env);
    return { exitCode: 0, output: `ASCII animation ${next.animated ? 'on' : 'off'}.` };
  }

  if (cmd === 'glyphs' || cmd === 'glyph') {
    if (!VALID_GLYPHS.includes(arg2)) {
      return { exitCode: 1, output: `Usage: /theme glyphs <${VALID_GLYPHS.join('|')}>` };
    }
    const next = saveState({ glyphs: arg2 }, env);
    return { exitCode: 0, output: `Glyph style set to ${next.glyphs}.` };
  }

  if (cmd === 'banner' || cmd === 'rows') {
    const n = parseInt(arg2, 10);
    if (Number.isNaN(n) || n < 0 || n > 5) {
      return { exitCode: 1, output: 'Usage: /theme banner <0..5>' };
    }
    const next = saveState({ bannerRows: n }, env);
    return { exitCode: 0, output: `ASCII banner height set to ${next.bannerRows} rows.` };
  }

  if (cmd === 'bg' || cmd === 'banner-bg') {
    if (arg2 !== 'scene' && arg2 !== 'transparent') {
      return { exitCode: 1, output: 'Usage: /theme bg <scene|transparent>' };
    }
    const next = saveState({ bannerBg: arg2 }, env);
    return { exitCode: 0, output: `Banner background set to ${next.bannerBg}.` };
  }

  if (cmd === 'pills' || cmd === 'bar') {
    if (!VALID_PILLS.includes(arg2)) {
      return { exitCode: 1, output: `Usage: /theme pills <${VALID_PILLS.join('|')}>` };
    }
    const next = saveState({ pillsStyle: arg2 }, env);
    return { exitCode: 0, output: `Statusline pills style set to ${next.pillsStyle}.` };
  }

  if (cmd === 'colorscheme' || cmd === 'scheme') {
    if (arg2 !== 'auto' && arg2 !== 'terminal') {
      return { exitCode: 1, output: 'Usage: /theme colorscheme <auto|terminal>' };
    }
    const next = saveState({ colorschemeMode: arg2 }, env);
    if (next.enabled) applyAgySettingsForState(next, pluginRoot, env);
    return { exitCode: 0, output: `Color scheme mode set to ${next.colorschemeMode}.` };
  }

  if (cmd === 'vim') {
    const parsed = parseBoolArg(arg2);
    if (parsed === null) {
      return { exitCode: 1, output: 'Usage: /theme vim <on|off>' };
    }
    const next = saveState({ vim: parsed }, env);
    if (next.enabled) applyAgySettingsForState(next, pluginRoot, env);
    return { exitCode: 0, output: `Prompt Vim mode ${next.vim ? 'on' : 'off'}.` };
  }

  if (cmd === 'backdrop' || cmd === 'osc') {
    const parsed = parseBoolArg(arg2);
    if (parsed === null) {
      return { exitCode: 1, output: 'Usage: /theme backdrop <on|off>' };
    }
    const next = saveState({ enabled: true, backdrop: parsed }, env);
    applyAgySettingsForState(next, pluginRoot, env);
    const theme = getTheme(next.theme) || getTheme('jelly');
    const oscSequence = parsed ? buildOscApplySequence(theme) : buildOscResetSequence();
    writeOscToTty(oscSequence, ttyPath);
    return {
      exitCode: 0,
      output: `Session OSC backdrop ${parsed ? 'on' : 'off'} (${theme.name}).`,
      oscSequence,
    };
  }

  let targetId = cmd;
  if (cmd === 'random' || cmd === 'shuffle') {
    const catalog = loadCatalog();
    const pool =
      arg2 === 'all'
        ? catalog
        : arg2 === 'light'
          ? catalog.filter((t) => t.light)
          : catalog.filter((t) => !t.light);
    const others = pool.filter((t) => t.id !== state.theme);
    const pick = others[Math.floor(Math.random() * others.length)] || catalog[0];
    targetId = pick.id;
  }

  const theme = getTheme(targetId);
  if (!theme) {
    return {
      exitCode: 1,
      output: `Unknown theme or subcommand "${cmd}". Run "/theme list" to see all 53 scenes.`,
    };
  }

  const next = saveState({ enabled: true, theme: theme.id }, env);
  applyAgySettingsForState(next, pluginRoot, env);

  let oscSequence = '';
  if (next.backdrop) {
    oscSequence = buildOscApplySequence(theme);
    writeOscToTty(oscSequence, ttyPath);
  }

  return {
    exitCode: 0,
    output: `Switched to ${theme.name} (${theme.id} · ${theme.light ? 'light' : 'dark'} · anim ${next.animated ? 'on' : 'off'} · glyphs ${next.glyphs}).`,
    oscSequence,
  };
}

function isMain() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) {
  const res = runThemeCommand(process.argv.slice(2));
  if (res.output) process.stdout.write(res.output + '\n');
  process.exit(res.exitCode);
}
