import test from 'node:test';
import assert from 'node:assert/strict';

import {
  loadCatalog,
  getTheme,
  mapAgyColorScheme,
  buildPillPalette,
  renderAsciiBanner,
} from '../engine/ascii-ansi.mjs';

function stripAnsi(str) {
  return str.replace(/\x1b\[[0-9;]*m/g, '');
}

test('loadCatalog returns all 53 themes (30 dark, 23 light) and getTheme resolves ids', () => {
  const catalog = loadCatalog();
  assert.equal(catalog.length, 53);
  assert.equal(catalog.filter((t) => !t.light).length, 30);
  assert.equal(catalog.filter((t) => t.light).length, 23);

  assert.equal(getTheme('jelly')?.name, 'Jellyfish');
  assert.equal(getTheme('aurora')?.name, 'Aurora');
  assert.equal(getTheme('nonexistent'), null);

  assert.equal(mapAgyColorScheme(getTheme('jelly')), 'tokyo night');
  assert.equal(mapAgyColorScheme(getTheme('sakura')), 'light');
  const pal = buildPillPalette(getTheme('jelly'));
  assert.ok(pal.surface && pal.accent && pal.fg);
});

test('renderAsciiBanner renders exact row count and width with TrueColor ANSI', () => {
  const lines = renderAsciiBanner({
    themeId: 'jelly',
    width: 80,
    rows: 3,
    glyphs: 'ascii',
    animated: true,
    nowMs: 1000,
  });
  assert.equal(lines.length, 3);
  for (const line of lines) {
    assert.ok(line.includes('\x1b[38;2;'));
    assert.ok(line.endsWith('\x1b[0m'));
    assert.equal([...stripAnsi(line)].length, 80);
  }
  assert.deepEqual(renderAsciiBanner({ themeId: 'jelly', width: 80, rows: 0 }), []);
});

test('animated false freezes output across time while animated true advances frames', () => {
  const frozen1 = renderAsciiBanner({ themeId: 'jelly', width: 90, rows: 3, animated: false, nowMs: 1000 });
  const frozen2 = renderAsciiBanner({ themeId: 'jelly', width: 90, rows: 3, animated: false, nowMs: 95000 });
  assert.deepEqual(frozen1, frozen2);

  const live1 = renderAsciiBanner({ themeId: 'jelly', width: 90, rows: 3, animated: true, nowMs: 1000 });
  const live2 = renderAsciiBanner({ themeId: 'jelly', width: 90, rows: 3, animated: true, nowMs: 12500 });
  assert.notDeepEqual(live1, live2);
});

test('all 53 scenes and 4 glyph modes render cleanly without errors', () => {
  const catalog = loadCatalog();
  const glyphModes = ['ascii', 'braille', 'blocks', 'katakana'];
  for (const t of catalog) {
    const lines = renderAsciiBanner({ themeId: t.id, width: 80, rows: 3, glyphs: 'ascii', animated: true, nowMs: 4200 });
    assert.equal(lines.length, 3, `Expected 3 rows for ${t.id}`);
    for (const line of lines) {
      assert.equal([...stripAnsi(line)].length, 80, `Width mismatch for ${t.id}`);
    }
  }
  for (const g of glyphModes) {
    const lines = renderAsciiBanner({ themeId: 'catnap', width: 72, rows: 3, glyphs: g, nowMs: 3000 });
    assert.equal(lines.length, 3);
    assert.equal([...stripAnsi(lines[0])].length, 72);
  }
});

test('sc.bg() silhouette scenes produce color variation and transparent bg omits cell bg on empty sky', () => {
  for (const id of ['dunes', 'alpine', 'meadow', 'catnap', 'lanterns', 'cranes']) {
    const lines = renderAsciiBanner({ themeId: id, width: 90, rows: 3, bannerBg: 'scene', nowMs: 4000 });
    const distinctColors = new Set(lines.join('').match(/\x1b\[48;2;\d+;\d+;\d+m/g) || []);
    assert.ok(distinctColors.size >= 2, `Expected sc.bg() rasterized variation for ${id}, got ${distinctColors.size}`);
  }

  const transLines = renderAsciiBanner({
    themeId: 'aurora',
    width: 60,
    rows: 2,
    bannerBg: 'transparent',
    nowMs: 1000,
  });
  assert.equal(transLines.length, 2);
  assert.ok(transLines.join('').includes('\x1b[49m'));
  assert.equal(transLines.join('').includes('\x1b[48;2;'), false);
});

test('wide 220-col banner distributes art across width with non-blank rows', () => {
  const lines = renderAsciiBanner({
    themeId: 'jelly',
    width: 220,
    rows: 3,
    bannerBg: 'transparent',
    nowMs: 4000,
  });
  assert.equal(lines.length, 3);
  const nonEmptyRows = lines.filter((l) => stripAnsi(l).trim().length > 0);
  assert.ok(nonEmptyRows.length >= 2, 'Expected at least 2 active art rows in jelly banner');
});

test('narrow and wide widths stay bounded', () => {
  const narrow = renderAsciiBanner({ themeId: 'code', width: 24, rows: 2, nowMs: 1500 });
  assert.equal(narrow.length, 2);
  assert.ok([...stripAnsi(narrow[0])].length <= 24);

  const wide = renderAsciiBanner({ themeId: 'retro', width: 240, rows: 3, nowMs: 1500 });
  assert.equal(wide.length, 3);
  assert.equal([...stripAnsi(wide[0])].length, 240);
});
