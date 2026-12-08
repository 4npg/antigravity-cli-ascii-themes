import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const DEFAULT_STATE = {
  enabled: false,
  theme: 'jelly',
  glyphs: 'ascii',
  animated: true,
  bannerRows: 3,
  bannerBg: 'transparent',
  pillsStyle: 'pills',
  colorschemeMode: 'terminal',
  backdrop: false,
  vim: false,
};

const MANAGED_SETTINGS_KEYS = [
  'colorScheme',
  'statusLine',
  'title',
  'editorMode',
  'vimInsertFirst',
];

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJsonSafe(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

export function getConfigPaths(env = process.env) {
  const homeDir = env.HOME || env.USERPROFILE || os.homedir();
  const geminiHome = env.GEMINI_HOME || path.join(homeDir, '.gemini');
  const agyDir = path.join(geminiHome, 'antigravity-cli');
  return {
    homeDir,
    geminiHome,
    agyDir,
    settingsPath: path.join(agyDir, 'settings.json'),
    statePath: path.join(agyDir, 'agy-theme-state.json'),
    backupPath: path.join(agyDir, 'agy-theme-backup.json'),
  };
}

export function loadState(env = process.env) {
  const { statePath } = getConfigPaths(env);
  const raw = readJsonSafe(statePath, null);
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_STATE };
  return { ...DEFAULT_STATE, ...raw };
}

export function saveState(patch, env = process.env) {
  const { statePath } = getConfigPaths(env);
  const next = { ...loadState(env), ...patch };
  writeJsonSafe(statePath, next);
  return next;
}

export function backupAndUpdateAgySettings(mutator, env = process.env) {
  const { settingsPath, backupPath } = getConfigPaths(env);
  const current = readJsonSafe(settingsPath, {}) || {};

  if (!fs.existsSync(backupPath)) {
    const snapshot = {};
    for (const key of MANAGED_SETTINGS_KEYS) {
      snapshot[key] = Object.prototype.hasOwnProperty.call(current, key)
        ? { present: true, value: current[key] }
        : { present: false };
    }
    writeJsonSafe(backupPath, snapshot);
  }

  const next = structuredClone(current);
  mutator(next);
  writeJsonSafe(settingsPath, next);
  return next;
}

export function restoreAgySettings(env = process.env) {
  const { settingsPath, backupPath } = getConfigPaths(env);
  const snapshot = readJsonSafe(backupPath, null);
  if (!snapshot || typeof snapshot !== 'object') return false;

  const current = readJsonSafe(settingsPath, {}) || {};
  for (const key of MANAGED_SETTINGS_KEYS) {
    const entry = snapshot[key];
    if (entry && entry.present) {
      current[key] = entry.value;
    } else {
      delete current[key];
    }
  }
  writeJsonSafe(settingsPath, current);
  try {
    fs.unlinkSync(backupPath);
  } catch {
    // ignore cleanup failure
  }
  return true;
}

export function resolvePluginRoot(fallbackDir = path.resolve(__dirname, '..'), env = process.env) {
  const homeDir = env.HOME || env.USERPROFILE || os.homedir();
  const geminiHome = env.GEMINI_HOME || path.join(homeDir, '.gemini');
  const candidates = [
    env.PLUGIN_ROOT,
    env.AGY_PLUGIN_ROOT,
    fallbackDir,
    path.join(geminiHome, 'config', 'plugins', 'agy-theme'),
    path.join(geminiHome, 'config', 'plugins', 'antigravity-cli-ascii-themes'),
    path.resolve('.agents', 'plugins', 'agy-theme'),
    path.resolve('.agents', 'plugins', 'antigravity-cli-ascii-themes'),
    path.resolve('.'),
  ].filter(Boolean);

  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'engine', 'themes-catalog.json')) ||
      fs.existsSync(path.join(dir, 'plugin.json'))
    ) {
      return path.resolve(dir);
    }
  }
  return path.resolve(fallbackDir);
}
