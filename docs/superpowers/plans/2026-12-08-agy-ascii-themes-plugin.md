# AGY Theme Antigravity CLI Plugin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `antigravity-cli-ascii-themes` (`agy-theme`), a standalone, zero-dependency Antigravity CLI plugin delivering 53 live/static ASCII scene banners, a Hyprland/Waybar pills statusline, `/theme` slash commands, and opt-in session OSC backdrop tinting without altering any terminal emulator config.

**Architecture:** Pure Node.js (>=18) ESM modules. An in-memory canvas-2D stub evaluates upstream `wallpaper-scenes.js` directly in `node:vm`, rasterizes `sc.bg()` gradients/polygons plus foreground glyphs/tiles into multi-line TrueColor ANSI strips, and composes them with a width-adaptive Waybar pills bar inside AGY CLI's `statusLine`. A `/theme` skill invokes `scripts/theme-cli.mjs` to manage persistent state and reversible backups of AGY's `settings.json`.

**Tech Stack:** Node.js >= 18 (ESM, `node:vm`, `node:test`, `node:assert/strict`), Antigravity CLI plugin spec (`plugin.json`, `hooks.json`, `skills/*/SKILL.md`, `rules/AGENTS.md`).

**Spec:** `C:\Users\Admin\antigravity-cli-ascii-themes\docs\superpowers\specs\2026-12-08-agy-ascii-themes-plugin-design.md`

## Global Constraints

- Zero external npm or Python dependencies; 100% Node.js built-ins only.
- Never read, write, or modify any host terminal emulator config file (including Windows Terminal `settings.json`).
- Never modify `altScreenMode` in `~/.gemini/antigravity-cli/settings.json`.
- Respect `GEMINI_HOME`, `HOME`, and `USERPROFILE` environment overrides in all path helpers so tests stay isolated.
- `hooks.json` sits at plugin root and `SessionStart` hook stdout must strictly output valid protojson (`{}`).
- `agy plugin validate --strict` must pass with 0 errors and 0 warnings (requires `plugin.json` `version` and `logo`, no `commands/*.toml`, rules only in `rules/AGENTS.md`).
- `statusLine` and `title` scripts must never throw unhandled exceptions on malformed or empty `stdin`.

## Review Focus

- Extremely narrow terminal widths (`terminal_width: 24` or `40`) and wide terminals (`240`) must never produce wrapped lines or negative repeat counts in `statusline.mjs` or `ascii-ansi.mjs`.
- Scenes whose primary silhouettes live in `sc.bg()` (`dunes`, `alpine`, `meadow`, `catnap`, `lanterns`, `cranes`) must render non-flat, recognizable bands in 3-row mode.
- Restoring via `/theme off` / `/theme uninstall` must restore pre-existing `settings.json` keys accurately, including deleting keys that did not exist before activation (`editorMode`, `statusLine`, `title`, etc.).
- Toggling `/theme animation off` must freeze ASCII output across time (`nowMs = 1000` vs `nowMs = 95000` produce byte-identical frames), while `animated: true` produces distinct frames.
- Toggling `/theme backdrop on` must set AGY `colorScheme` to `"terminal"` and emit `OSC 10/11/12` only when `backdrop` is explicitly enabled; `/theme backdrop off` and `/theme off` must emit reset (`\x1b]110\x07\x1b]111\x07\x1b]112\x07`) and restore the scene-mapped or original `colorScheme`.

---

### Task 1: Project Scaffolding & State/Backup Manager (`scripts/state.mjs`)

**Files:**
- Create: `.gitignore`
- Create: `package.json`
- Create: `scripts/state.mjs`
- Test: `tests/state.test.mjs`

**Interfaces:**
- Consumes: Node built-ins (`node:fs`, `node:path`, `node:os`).
- Produces:
  - `DEFAULT_STATE`: `{ enabled: false, theme: 'jelly', glyphs: 'ascii', animated: true, bannerRows: 3, bannerBg: 'scene', pillsStyle: 'pills', colorschemeMode: 'auto', backdrop: false, vim: false }`
  - `getConfigPaths(env = process.env) -> { homeDir, agyDir, settingsPath, statePath, backupPath }`
  - `loadState(env = process.env) -> StateObject`
  - `saveState(patch, env = process.env) -> StateObject`
  - `backupAndUpdateAgySettings(mutator, env = process.env) -> SettingsObject`
  - `restoreAgySettings(env = process.env) -> boolean`
  - `resolvePluginRoot(fallbackDir) -> string`

- [ ] **Step 1: Create `.gitignore` and `package.json`**

```json
{
  "name": "antigravity-cli-ascii-themes",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "description": "53 live animated ASCII themes and Waybar pills statusline plugin for Antigravity CLI",
  "scripts": {
    "test": "node --test tests/*.test.mjs",
    "validate": "agy plugin validate . --strict"
  },
  "engines": {
    "node": ">=18.0.0"
  }
}
```

- [ ] **Step 2: Write the failing test in `tests/state.test.mjs`**

Test:
1. `getConfigPaths` respects `GEMINI_HOME` and `HOME` / `USERPROFILE` overrides.
2. `loadState` returns `DEFAULT_STATE` when missing, and `saveState` merges and persists fields (`animated: false`, `bannerRows: 4`).
3. `backupAndUpdateAgySettings` snapshots existing `settings.json` keys (`colorScheme`, `statusLine`, `title`, `editorMode`, `vimInsertFirst`) including recording `null` sentinel for absent keys, applies mutations while keeping unrelated keys (`model`, `trustedWorkspaces`, `altScreenMode`), and `restoreAgySettings` restores exact original state and deletes keys that were previously absent.

- [ ] **Step 3: Run test to verify it fails**

Run: `node --test tests/state.test.mjs`
Expected: FAIL (`Cannot find module '../scripts/state.mjs'`).

- [ ] **Step 4: Implement `scripts/state.mjs`**

Implement `getConfigPaths`, `loadState`, `saveState`, `backupAndUpdateAgySettings`, `restoreAgySettings`, and `resolvePluginRoot`. Strip UTF-8 BOM when reading JSON. Never touch `altScreenMode`.

- [ ] **Step 5: Run test to verify it passes**

Run: `node --test tests/state.test.mjs`
Expected: PASS (all assertions pass, 0 failures).

- [ ] **Step 6: Commit**

```bash
git add .gitignore package.json scripts/state.mjs tests/state.test.mjs
git commit -m "feat: add state manager and reversible settings backup"
```

---

### Task 2: Pure Node 53-Scene ANSI Renderer (`engine/ascii-ansi.mjs`)

**Files:**
- Create: `engine/wallpaper-scenes.js` (verbatim copy from `~/.config/agy-rice/engine/wallpaper-scenes.js`)
- Create: `engine/themes-catalog.json` (verbatim copy from `~/.config/agy-rice/engine/themes-catalog.json`)
- Create: `engine/ascii-ansi.mjs`
- Test: `tests/ascii-ansi.test.mjs`

**Interfaces:**
- Consumes: `engine/wallpaper-scenes.js`, `engine/themes-catalog.json`.
- Produces:
  - `loadCatalog() -> Array<ThemeEntry>`
  - `getTheme(id) -> ThemeEntry | null`
  - `mapAgyColorScheme(themeEntry) -> string`
  - `buildPillPalette(themeEntry) -> { surface, fg, muted, darkText, normal, insert, visual, accent, accent2, green, yellow, red }`
  - `renderAsciiBanner(options?: { themeId?: string, width?: number, rows?: number, glyphs?: string, animated?: boolean, bannerBg?: 'scene'|'transparent', energy?: number, nowMs?: number }) -> string[]`

- [ ] **Step 1: Copy `wallpaper-scenes.js` and `themes-catalog.json` into `engine/`**

Verify 53 themes load cleanly (`30` dark, `23` light).

- [ ] **Step 2: Write the failing test in `tests/ascii-ansi.test.mjs`**

Test:
1. `loadCatalog()` returns 53 themes (`30` dark, `23` light) and `getTheme('jelly')` / `getTheme('aurora')` resolve properly while `getTheme('nonexistent')` returns `null`.
2. `renderAsciiBanner({ themeId: 'jelly', width: 80, rows: 3, glyphs: 'ascii', animated: true, nowMs: 1000 })` returns exactly 3 non-empty lines with TrueColor ANSI (`\x1b[38;2;`) and ends each line with `\x1b[0m`, with stripped visual length `<= 80`.
3. `animated: false` produces identical output for `nowMs: 1000` and `nowMs: 55000`, whereas `animated: true` produces distinct output across time for animated scenes (`jelly`, `code`, `aurora`).
4. `bannerBg: 'transparent'` omits `\x1b[48;2;` on non-tile cells.
5. Every single one of the 53 scenes and all 4 glyph styles (`ascii`, `braille`, `blocks`, `katakana`) renders without throwing, including `dunes`, `alpine`, `meadow`, `catnap`, `lanterns`, `cranes` (verifying `sc.bg()` rasterization produces color variation, not uniform blank lines).
6. Narrow width (`width: 24`) does not crash and stays within bounds.

- [ ] **Step 3: Run test to verify it fails**

Run: `node --test tests/ascii-ansi.test.mjs`
Expected: FAIL (`Cannot find module '../engine/ascii-ansi.mjs'`).

- [ ] **Step 4: Implement `engine/ascii-ansi.mjs`**

Create a headless canvas 2D stub evaluating `wallpaper-scenes.js` in `node:vm`:
- Capture both `sc.bg()` operations (vertical/horizontal linear gradients, radial gradients, `fillRect`, `beginPath/moveTo/lineTo/closePath/fill` polygon rasterization via point-in-polygon at grid cell centers) AND `sc.f()` cell draws (`fillRect` tiles and `drawImage` atlas glyphs).
- Render a panoramic 24-row virtual grid (`rows * 6` or `18` rows) and sample/collapse down to `bannerRows` (e.g. picking active horizon/mid-subject bands) so tall scenes like `jelly`, `sakura`, `catnap`, `dunes`, `blackhole` show rich ASCII detail in 3 terminal rows.
- Cache the compiled `vm` `drawAsciiScene` function at module scope for `< 15ms` statusline execution.

- [ ] **Step 5: Run test to verify it passes**

Run: `node --test tests/ascii-ansi.test.mjs`
Expected: PASS (all 53 scenes + 4 glyph sets + animation toggle pass).

- [ ] **Step 6: Commit**

```bash
git add engine/ tests/ascii-ansi.test.mjs
git commit -m "feat: port 53-scene procedural ASCII engine to pure Node ANSI renderer"
```

---

### Task 3: Statusline, Dynamic Title, and Opt-In OSC Helper (`scripts/statusline.mjs`, `scripts/title.mjs`, `scripts/osc.mjs`)

**Files:**
- Create: `scripts/statusline.mjs`
- Create: `scripts/title.mjs`
- Create: `scripts/osc.mjs`
- Test: `tests/statusline.test.mjs`

**Interfaces:**
- Consumes: `scripts/state.mjs`, `engine/ascii-ansi.mjs`.
- Produces:
  - `renderStatusLine(payload, opts?: { env?: object, nowMs?: number }) -> string` (plus stdin CLI entrypoint)
  - `renderTitle(payload) -> string` (plus stdin CLI entrypoint)
  - `buildOscApplySequence(themeEntry) -> string`
  - `buildOscResetSequence() -> string`
  - `writeOscToTty(sequence, ttyPath?) -> boolean`

- [ ] **Step 1: Write the failing test in `tests/statusline.test.mjs`**

Test:
1. When `state.enabled === true`, `renderStatusLine` outputs `bannerRows` ASCII lines + 1 Waybar pills line (`3 + 1 = 4` lines by default) containing `INS`/`NOR`/`VIS`, model, git/workspace, quota %, and context bar.
2. When `state.bannerRows === 0`, outputs only 1 Waybar pills line; when `pillsStyle === 'minimal'`, uses `│` instead of Nerd Font pill caps; when `state.enabled === false`, returns empty string.
3. Extremely narrow `terminal_width: 30` drops secondary pills without wrapping or throwing.
4. `renderTitle` strips ANSI codes and returns single-line plain text with state icon, folder, model, and title.
5. `buildOscApplySequence` emits `\x1b]10;...\x07\x1b]11;...\x07\x1b]12;...\x07` and `buildOscResetSequence` emits `\x1b]110\x07\x1b]111\x07\x1b]112\x07`.
6. Running `statusline.mjs` and `title.mjs` as child processes with malformed JSON or empty stdin exits with code `0`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/statusline.test.mjs`
Expected: FAIL (`Cannot find module '../scripts/statusline.mjs'`).

- [ ] **Step 3: Implement `scripts/osc.mjs`, `scripts/title.mjs`, and `scripts/statusline.mjs`**

Ensure `statusline.mjs` and `title.mjs` only execute `main()` from `stdin` when run as the entrypoint (`import.meta.url === pathToFileURL(process.argv[1]).href` or `realpathSync` check on Windows).

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/statusline.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add scripts/osc.mjs scripts/title.mjs scripts/statusline.mjs tests/statusline.test.mjs
git commit -m "feat: add multi-line ASCII statusline, plain title, and opt-in OSC helper"
```

---

### Task 4: Theme CLI Controller, Session Hook, Hooks Config, and `/theme` Skill

**Files:**
- Create: `scripts/theme-cli.mjs`
- Create: `scripts/session-hook.mjs`
- Create: `hooks.json`
- Create: `skills/theme/SKILL.md`
- Create: `rules/AGENTS.md`
- Test: `tests/theme-cli.test.mjs`

**Interfaces:**
- Consumes: `scripts/state.mjs`, `engine/ascii-ansi.mjs`, `scripts/osc.mjs`.
- Produces:
  - `runThemeCommand(argv, opts?: { env?: object, pluginRoot?: string, ttyPath?: string }) -> { exitCode: number, output: string, oscSequence?: string }`
  - `runSessionHook(stdinRaw, opts?: { env?: object, pluginRoot?: string, ttyPath?: string }) -> object`
  - `hooks.json` (`SessionStart` command resolving plugin root cleanly on Windows/macOS/Linux)
  - `skills/theme/SKILL.md` (`/theme` skill)

- [ ] **Step 1: Write the failing test in `tests/theme-cli.test.mjs`**

Test (with isolated temp `HOME` + `GEMINI_HOME`, zero real terminal files touched):
1. `runThemeCommand(['jelly'], { env, pluginRoot })` backs up original `settings.json`, enables plugin, sets `theme: 'jelly'`, sets `statusLine.command` and `title.command` pointing to `pluginRoot/scripts/...`, sets `colorScheme: 'tokyo night'` (mapped dark scheme), does NOT touch `altScreenMode`, and leaves `backdrop: false`.
2. `runThemeCommand(['animation', 'off'], { env, pluginRoot })` sets `state.animated = false`; `['animation', 'on']` sets `true`; `['pause']` / `['play']` aliases work.
3. `runThemeCommand(['glyphs', 'katakana'])`, `['banner', '4']`, `['bg', 'transparent']`, `['pills', 'minimal']`, `['vim', 'on']`, `['colorscheme', 'terminal']` update state and `settings.json` accurately.
4. `runThemeCommand(['backdrop', 'on'], { env, pluginRoot, ttyPath })` writes `OSC 10/11/12` to `ttyPath` and forces `colorScheme: 'terminal'`; `['backdrop', 'off']` writes `OSC 110/111/112` reset and restores scene `colorScheme`.
5. `runThemeCommand(['off'], { env, pluginRoot, ttyPath })` restores original `settings.json` cleanly and emits OSC reset if backdrop was on.
6. `runSessionHook('{}', { env, pluginRoot: newRoot })` updates stale `statusLine.command` / `title.command` paths when `state.enabled === true`, and leaves `settings.json` untouched when `state.enabled === false` or missing.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/theme-cli.test.mjs`
Expected: FAIL (`Cannot find module '../scripts/theme-cli.mjs'`).

- [ ] **Step 3: Implement `scripts/theme-cli.mjs`, `scripts/session-hook.mjs`, `hooks.json`, `skills/theme/SKILL.md`, and `rules/AGENTS.md`**

Make `hooks.json` invoke `node -e` bootstrapper (same resilient pattern as `agy-fast/hooks.json`) searching `PLUGIN_ROOT`, `AGY_PLUGIN_ROOT`, `~/.gemini/config/plugins/agy-theme`, `.agents/plugins/agy-theme`, and `.`, always outputting `{}` on `stdout` on errors. Make `skills/theme/SKILL.md` clear and concise so `/theme <args>` finds the plugin root and runs `node "<root>/scripts/theme-cli.mjs" <args>`, printing the result cleanly.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/theme-cli.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add scripts/theme-cli.mjs scripts/session-hook.mjs hooks.json skills/theme/SKILL.md rules/AGENTS.md tests/theme-cli.test.mjs
git commit -m "feat: add /theme CLI controller, SessionStart hook, and skill"
```

---

### Task 5: Plugin Manifest, Logo, Docs, Validation Test & Live Dry-Run

**Files:**
- Create: `plugin.json`
- Create: `assets/logo.svg`
- Create: `LICENSE`
- Create: `README.md`
- Create: `tests/plugin-validate.test.mjs`

**Interfaces:**
- Consumes: Complete plugin root directory.
- Produces: Validated Antigravity plugin passing `agy plugin validate . --strict` with 0 errors and 0 warnings.

- [ ] **Step 1: Write failing validation test `tests/plugin-validate.test.mjs`**

Test runs `agy plugin validate <repoRoot> --strict --json` (skipping gracefully only if `agy` binary is not installed in PATH) and asserts `findings.length === 0` and exit code `0`.

- [ ] **Step 2: Run test to verify it fails before manifest/logo exist**

Run: `node --test tests/plugin-validate.test.mjs`
Expected: FAIL (`plugin.json` missing / validation error).

- [ ] **Step 3: Create `plugin.json`, `assets/logo.svg`, `LICENSE` (MIT), and `README.md`**

Include clear attribution to `erlttt0/antigravity-ascii-wallpapers`, installation instructions (`agy plugin install`), all `/theme` commands, and local testing instructions.

- [ ] **Step 4: Run full test suite & strict plugin validation**

Run: `npm test` and `agy plugin validate . --strict`
Expected: All tests pass (`0` failures), `agy plugin validate . --strict` exits `0` with `findings: []`.

- [ ] **Step 5: Commit**

```bash
git add plugin.json assets/logo.svg LICENSE README.md tests/plugin-validate.test.mjs
git commit -m "chore: add plugin manifest, logo, README, and strict validation test"
```
