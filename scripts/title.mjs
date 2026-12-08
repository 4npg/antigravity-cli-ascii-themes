import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function renderTitle(data = {}) {
  const icons = {
    idle: '✦',
    working: '⚡',
    tool_use: '⚙',
    reviewing: '◈',
    authenticating: '⌘',
    initializing: '◌',
    error: '✕',
  };
  const icon = icons[data.agent_state] || '✦';
  const dir = data.workspace?.current_dir || data.cwd || '';
  const folder = dir ? path.basename(dir) || dir : 'agy';
  const model = (data.model?.display_name || data.model?.id || '')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim();
  const parts = [`${icon} agy`, folder];
  if (model) parts.push(model);
  if (data.conversation_title) {
    parts.push(String(data.conversation_title).replace(/[\r\n\t\x1b]/g, ' ').slice(0, 36));
  }
  return parts.join(' · ').replace(/[\x00-\x1f\x7f]/g, '');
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
  let raw = '';
  try {
    raw = fs.readFileSync(0, 'utf8');
  } catch {
    process.exit(0);
  }
  if (!raw.trim()) process.exit(0);
  try {
    const data = JSON.parse(raw);
    process.stdout.write(renderTitle(data) + '\n');
  } catch {
    process.stdout.write('✦ agy\n');
  }
}
