import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadState } from './state.mjs';
import { getTheme, buildPillPalette, renderAsciiBanner } from '../engine/ascii-ansi.mjs';

const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const CAP_L = '\uE0B6';
const CAP_R = '\uE0B4';

function hexToRgb(hex) {
  const h = (hex || '#1f2335').replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16) || 0,
    parseInt(h.slice(2, 4), 16) || 0,
    parseInt(h.slice(4, 6), 16) || 0,
  ];
}

const fg = (hex) => {
  const [r, g, b] = hexToRgb(hex);
  return `\x1b[38;2;${r};${g};${b}m`;
};
const bg = (hex) => {
  const [r, g, b] = hexToRgb(hex);
  return `\x1b[48;2;${r};${g};${b}m`;
};

function stripAnsi(str) {
  return str.replace(/\x1b\[[0-9;]*m/g, '');
}

function visualLen(str) {
  return [...stripAnsi(str)].length;
}

function pill(bgHex, fgHex, text, bold = false) {
  const b = bold ? BOLD : '';
  return `${fg(bgHex)}${CAP_L}${RESET}${bg(bgHex)}${fg(fgHex)}${b} ${text} ${RESET}${fg(bgHex)}${CAP_R}${RESET}`;
}

function dualPill(leftBg, leftFg, leftText, rightBg, rightFg, rightText) {
  return (
    `${fg(leftBg)}${CAP_L}${RESET}` +
    `${bg(leftBg)}${fg(leftFg)}${BOLD} ${leftText} ${RESET}` +
    `${bg(rightBg)}${fg(rightFg)} ${rightText} ${RESET}` +
    `${fg(rightBg)}${CAP_R}${RESET}`
  );
}

function getGitBranchFast(dir) {
  if (!dir) return null;
  try {
    let cur = dir;
    for (let i = 0; i < 6; i++) {
      const headPath = path.join(cur, '.git', 'HEAD');
      if (fs.existsSync(headPath)) {
        const content = fs.readFileSync(headPath, 'utf8').trim();
        if (content.startsWith('ref: ')) return content.replace('ref: refs/heads/', '');
        return content.slice(0, 7);
      }
      const parent = path.dirname(cur);
      if (parent === cur) break;
      cur = parent;
    }
  } catch {
    // ignore
  }
  return null;
}

function formatModel(model) {
  if (!model) return 'agy';
  let name = model.display_name || model.id || 'agy';
  name = name.replace(/\s*\((Low|Medium|High|XHigh|Max)\)\s*$/i, '').trim();
  const effortMap = { low: 'low', medium: 'med', high: 'high', xhigh: 'xhigh', max: 'max' };
  const eff = model.effort ? effortMap[String(model.effort).toLowerCase()] || model.effort : null;
  return eff ? `${name} · ${eff}` : name;
}

function makeBar(pct, width = 6) {
  const clamped = Math.max(0, Math.min(100, pct));
  const filled = Math.round((clamped / 100) * width);
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

function getLowestQuota(quota) {
  if (!quota || typeof quota !== 'object') return null;
  let minFrac = null;
  for (const val of Object.values(quota)) {
    if (val && typeof val.remaining_fraction === 'number') {
      if (minFrac === null || val.remaining_fraction < minFrac) minFrac = val.remaining_fraction;
    }
  }
  return minFrac !== null ? Math.round(minFrac * 100) : null;
}

function renderPillsBar(data, palette, width, style) {
  const isMinimal = style === 'minimal';
  const stateIcons = isMinimal
    ? { idle: '✓', working: '⚡', tool_use: '⚙', reviewing: '◎', authenticating: '⌘', initializing: '◌', error: '✕' }
    : { idle: '󰄬', working: '󱐋', tool_use: '󰒓', reviewing: '󰈈', authenticating: '󰌋', initializing: '󰔟', error: '󰅚' };

  const stateIcon = stateIcons[data.agent_state] || '✦';
  const isBusy = data.agent_state === 'working' || data.agent_state === 'tool_use';

  let modeLabel = isBusy ? `${stateIcon} RUN` : `${stateIcon} AGY`;
  let modeColor = isBusy ? palette.yellow : palette.normal;

  if (data.vim && data.vim.mode) {
    const vm = String(data.vim.mode).toUpperCase();
    const vimPrefix = isMinimal ? '' : ' ';
    if (vm.startsWith('INS')) {
      modeLabel = `${vimPrefix}INS ${stateIcon}`;
      modeColor = palette.insert;
    } else if (vm.startsWith('VIS')) {
      modeLabel = `${vimPrefix}VIS ${stateIcon}`;
      modeColor = palette.visual;
    } else {
      modeLabel = `${vimPrefix}NOR ${stateIcon}`;
      modeColor = isBusy ? palette.yellow : palette.normal;
    }
  }

  const leftItems = [];
  const rightItems = [];

  const pushLeft = (text, bgHex, fgHex, bold = false, dual = null) => {
    if (isMinimal) {
      leftItems.push(`${fg(bgHex)}${bold ? BOLD : ''}${text}${RESET}`);
    } else if (dual) {
      leftItems.push(dualPill(dual.lBg, dual.lFg, dual.lText, bgHex, fgHex, text));
    } else {
      leftItems.push(pill(bgHex, fgHex, text, bold));
    }
  };

  const pushRight = (text, bgHex, fgHex, bold = false, dual = null) => {
    if (isMinimal) {
      rightItems.push(`${fg(fgHex)}${bold ? BOLD : ''}${text}${RESET}`);
    } else if (dual) {
      rightItems.push(dualPill(dual.lBg, dual.lFg, dual.lText, bgHex, fgHex, text));
    } else {
      rightItems.push(pill(bgHex, fgHex, text, bold));
    }
  };

  pushLeft(modeLabel, modeColor, palette.darkText, true);

  if (data.cycle_mode) {
    const cmMap = {
      auto: [isMinimal ? 'auto' : '󰁨 auto', palette.accent],
      plan: [isMinimal ? 'plan' : '󰙅 plan', palette.accent2],
      'accept-edits': [isMinimal ? 'edits' : '󰏫 edits', palette.green],
    };
    const [cmText, cmColor] = cmMap[data.cycle_mode] || [data.cycle_mode, palette.accent];
    pushLeft(cmText, isMinimal ? cmColor : palette.surface, cmColor, true);
  }

  const modelStr = formatModel(data.model);
  pushLeft(
    modelStr,
    isMinimal ? palette.accent2 : palette.surface,
    palette.fg,
    false,
    isMinimal ? null : { lBg: palette.accent2, lFg: palette.darkText, lText: '󰚩' }
  );

  const curDir = data.workspace?.current_dir || data.cwd || '';
  const folder = curDir ? path.basename(curDir) || curDir : '';
  const branch = getGitBranchFast(curDir);
  if (folder) {
    const gitPart = branch ? ` ${fg(palette.accent)}${isMinimal ? '@' : ' '}${branch}${fg(palette.fg)}` : '';
    const dirLabel = isMinimal ? `${folder}${gitPart}` : `${fg(palette.normal)}󰉋${fg(palette.fg)} ${folder}${gitPart}`;
    pushLeft(dirLabel, isMinimal ? palette.normal : palette.surface, palette.fg);
  }

  const badges = [];
  const runningSub = Array.isArray(data.subagents)
    ? data.subagents.filter((s) => s.status === 'running').length
    : 0;
  if (runningSub > 0) badges.push(`${fg(palette.accent2)}${isMinimal ? 'sub:' : '󱙺 '}${runningSub}`);
  if (data.task_count > 0) badges.push(`${fg(palette.yellow)}${isMinimal ? 'tsk:' : '󰑐 '}${data.task_count}`);
  if (data.artifact_count > 0) badges.push(`${fg(palette.accent)}${isMinimal ? 'art:' : '󰈙 '}${data.artifact_count}`);
  if (data.sandbox?.enabled) badges.push(`${fg(palette.green)}${isMinimal ? 'sbx' : '󰒃'}`);
  if (badges.length > 0) pushRight(badges.join(' '), palette.surface, palette.fg);

  const quotaPct = getLowestQuota(data.quota);
  if (quotaPct !== null) {
    const qColor = quotaPct > 40 ? palette.green : quotaPct > 15 ? palette.yellow : palette.red;
    pushRight(`${isMinimal ? 'q:' : '󱑂 '}${quotaPct}%`, palette.surface, qColor, true);
  }

  const ctxPct =
    data.context_window && typeof data.context_window.used_percentage === 'number'
      ? Math.round(data.context_window.used_percentage)
      : 0;
  const ctxColor = ctxPct >= 80 ? palette.red : ctxPct >= 50 ? palette.yellow : palette.accent;
  const bar = makeBar(ctxPct, width >= 100 ? 6 : 4);
  pushRight(
    `${bar} ${ctxPct}%`,
    palette.surface,
    ctxColor,
    false,
    isMinimal ? null : { lBg: ctxColor, lFg: palette.darkText, lText: '󰋊' }
  );

  const sep = isMinimal ? ` ${fg(palette.muted)}│${RESET} ` : ' ';
  const measure = (arr) => (arr.length ? visualLen(arr.join(sep)) : 0);

  while (measure(leftItems) + measure(rightItems) + 2 > width && rightItems.length > 2) {
    rightItems.shift();
  }
  while (measure(leftItems) + measure(rightItems) + 2 > width && leftItems.length > 1) {
    leftItems.pop();
  }
  while (measure(leftItems) + measure(rightItems) + 2 > width && rightItems.length > 1) {
    rightItems.shift();
  }

  const leftStr = leftItems.join(sep);
  const rightStr = rightItems.join(sep);
  const gap = width - visualLen(leftStr) - visualLen(rightStr);
  if (gap >= 1) return `${leftStr}${' '.repeat(gap)}${rightStr}`;
  const combined = `${leftStr} ${rightStr}`;
  return visualLen(combined) <= width ? combined : rightStr;
}

export function renderStatusLine(data = {}, opts = {}) {
  const env = opts.env || process.env;
  const state = loadState(env);
  if (!state.enabled) return '';

  const theme = getTheme(state.theme) || getTheme('jelly');
  const palette = buildPillPalette(theme);
  const width = Math.max(20, Math.min(240, Number(data.terminal_width) || 100));
  const isBusy = data.agent_state === 'working' || data.agent_state === 'tool_use';

  const lines = [];
  if (state.bannerRows > 0) {
    const bannerLines = renderAsciiBanner({
      themeId: theme.id,
      width,
      rows: state.bannerRows,
      glyphs: state.glyphs,
      animated: state.animated !== false,
      bannerBg: state.bannerBg,
      energy: isBusy ? 0.8 : 0.2,
      nowMs: opts.nowMs ?? Date.now(),
    });
    lines.push(...bannerLines);
  }

  if (state.pillsStyle !== 'off') {
    lines.push(renderPillsBar(data, palette, width, state.pillsStyle));
  }

  return lines.length > 0 ? lines.join('\n') + '\n' : '';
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
    const out = renderStatusLine(data);
    if (out) process.stdout.write(out);
  } catch {
    // Fail open cleanly with exit 0
  }
}
