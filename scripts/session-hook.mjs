import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadState, backupAndUpdateAgySettings, resolvePluginRoot } from './state.mjs';
import { buildCommands } from './theme-cli.mjs';
import { getTheme } from '../engine/ascii-ansi.mjs';
import { buildOscApplySequence, writeOscToTty } from './osc.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function runSessionHook(_stdinRaw = '{}', opts = {}) {
  try {
    const env = opts.env || process.env;
    const state = loadState(env);
    if (!state.enabled) return {};

    const pluginRoot = opts.pluginRoot || resolvePluginRoot(path.resolve(__dirname, '..'), env);
    const { statusLineCmd, titleCmd } = buildCommands(pluginRoot);

    backupAndUpdateAgySettings((cfg) => {
      if (cfg.statusLine && cfg.statusLine.command !== statusLineCmd) {
        cfg.statusLine.command = statusLineCmd;
      }
      if (cfg.title && cfg.title.command !== titleCmd) {
        cfg.title.command = titleCmd;
      }
    }, env);

    if (state.backdrop) {
      const theme = getTheme(state.theme);
      if (theme) writeOscToTty(buildOscApplySequence(theme), opts.ttyPath);
    }
  } catch {
    // Hooks must always fail open with valid protojson
  }
  return {};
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
  let raw = '{}';
  try {
    raw = fs.readFileSync(0, 'utf8');
  } catch {
    raw = '{}';
  }
  const out = runSessionHook(raw);
  process.stdout.write(JSON.stringify(out));
}
