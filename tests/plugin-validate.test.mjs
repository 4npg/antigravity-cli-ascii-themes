import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

test('agy plugin validate --strict passes with zero errors and warnings', (t) => {
  const probe = spawnSync('agy', ['--version'], { encoding: 'utf8' });
  if (probe.error || probe.status !== 0) {
    t.skip('agy CLI binary not available in PATH');
    return;
  }

  const res = spawnSync('agy', ['plugin', 'validate', REPO_ROOT, '--strict', '--json'], {
    encoding: 'utf8',
  });

  assert.equal(res.status, 0, `agy plugin validate failed:\n${res.stdout}\n${res.stderr}`);
  const parsed = JSON.parse(res.stdout);
  assert.equal(parsed.name, 'agy-theme');
  assert.deepEqual(parsed.findings, []);
  assert.equal(parsed.components.hooks, 1);
  assert.equal(parsed.components.skills, 1);
  assert.equal(parsed.components.rules, 1);
});
