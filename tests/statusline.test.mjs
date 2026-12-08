import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

import { saveState } from '../scripts/state.mjs';
import { getTheme } from '../engine/ascii-ansi.mjs';
import { renderStatusLine } from '../scripts/statusline.mjs';
import { renderTitle } from '../scripts/title.mjs';
import { buildOscApplySequence, buildOscResetSequence, writeOscToTty } from '../scripts/osc.mjs';

function stripAnsi(str) {
  return str.replace(/\x1b\[[0-9;]*m/g, '');
}

function makeTempEnv() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-theme-sl-'));
  return {
    tmp,
    env: {
      HOME: tmp,
      USERPROFILE: tmp,
      GEMINI_HOME: path.join(tmp, '.gemini'),
    },
  };
}

const SAMPLE_PAYLOAD = {
  cwd: 'C:\\work\\demo',
  conversation_title: 'Fix auth bug',
  model: { id: 'Gemini 4 Hydrogen (High)', display_name: 'Gemini 4 Hydrogen (High)', effort: 'high' },
  workspace: { current_dir: 'C:\\work\\demo', project_dir: 'C:\\work\\demo' },
  context_window: { used_percentage: 27.4 },
  quota: { 'gemini-weekly': { remaining_fraction: 0.88 } },
  agent_state: 'working',
  cycle_mode: 'auto',
  sandbox: { enabled: true },
  subagents: [{ name: 'research', role: 'Reviewer', status: 'running' }],
  artifact_count: 2,
  task_count: 1,
  terminal_width: 110,
  vim: { mode: 'INSERT' },
};

test('renderStatusLine outputs ASCII banner + Waybar pills when enabled', () => {
  const { env } = makeTempEnv();
  saveState({ enabled: true, theme: 'jelly', bannerRows: 3, pillsStyle: 'pills', animated: true }, env);

  const out = renderStatusLine(SAMPLE_PAYLOAD, { env, nowMs: 2500 });
  const lines = out.trimEnd().split('\n');
  assert.equal(lines.length, 4);

  const pillLinePlain = stripAnsi(lines[3]);
  assert.ok(pillLinePlain.includes('INS'));
  assert.ok(pillLinePlain.includes('auto'));
  assert.ok(pillLinePlain.includes('Gemini 4 Hydrogen'));
  assert.ok(pillLinePlain.includes('demo'));
  assert.ok(pillLinePlain.includes('88%'));
  assert.ok(pillLinePlain.includes('27%'));
  assert.ok([...pillLinePlain].length <= 106);
  assert.equal(/[\u{F0000}-\u{10FFFF}]/u.test(pillLinePlain), false);
});

test('renderStatusLine handles bannerRows 0, minimal pills, disabled state, and narrow width', () => {
  const { env } = makeTempEnv();
  saveState({ enabled: true, theme: 'aurora', bannerRows: 0, pillsStyle: 'minimal' }, env);

  const minimalOut = renderStatusLine(SAMPLE_PAYLOAD, { env, nowMs: 1000 });
  const minLines = minimalOut.trimEnd().split('\n');
  assert.equal(minLines.length, 1);
  assert.ok(stripAnsi(minLines[0]).includes('│'));
  assert.equal(stripAnsi(minLines[0]).includes('\uE0B6'), false);

  const narrowOut = renderStatusLine({ ...SAMPLE_PAYLOAD, terminal_width: 30 }, { env, nowMs: 1000 });
  assert.ok([...stripAnsi(narrowOut.trimEnd())].length <= 26);

  saveState({ enabled: false }, env);
  assert.equal(renderStatusLine(SAMPLE_PAYLOAD, { env }), '');
});

test('renderTitle returns plain single-line text without ANSI', () => {
  const title = renderTitle(SAMPLE_PAYLOAD);
  assert.equal(title.includes('\x1b['), false);
  assert.equal(title.includes('\n'), false);
  assert.ok(title.includes('agy'));
  assert.ok(title.includes('demo'));
  assert.ok(title.includes('Fix auth bug'));
});

test('OSC helpers build valid apply/reset sequences and write to target tty path', () => {
  const { tmp } = makeTempEnv();
  const ttyFile = path.join(tmp, 'mock-tty');
  const jelly = getTheme('jelly');
  const applySeq = buildOscApplySequence(jelly);
  assert.ok(applySeq.includes(`\x1b]10;${jelly.fg}\x07`));
  assert.ok(applySeq.includes(`\x1b]11;${jelly.panel}\x07`));
  assert.ok(applySeq.includes(`\x1b]12;${jelly.accent}\x07`));

  const resetSeq = buildOscResetSequence();
  assert.equal(resetSeq, '\x1b]110\x07\x1b]111\x07\x1b]112\x07');

  assert.equal(writeOscToTty(applySeq, ttyFile), true);
  assert.equal(fs.readFileSync(ttyFile, 'utf8'), applySeq);
});

test('statusline.mjs and title.mjs exit 0 cleanly on malformed or empty stdin', () => {
  const { env } = makeTempEnv();
  for (const script of ['scripts/statusline.mjs', 'scripts/title.mjs']) {
    for (const input of ['', '{bad-json']) {
      const res = spawnSync(process.execPath, [script], {
        input,
        env: { ...process.env, ...env },
        encoding: 'utf8',
      });
      assert.equal(res.status, 0, `${script} failed on input=${JSON.stringify(input)}`);
    }
  }
});
