---
name: theme
description: Switch between 53 procedural ASCII themes, toggle background animation on/off, configure glyphs, Waybar statusline pills, Vim mode, or restore AGY CLI defaults without altering your terminal emulator config.
argument-hint: "[<scene>|list|random|animation <on|off>|pause|play|glyphs <ascii|braille|blocks|katakana>|banner <0..5>|bg <scene|transparent>|pills <pills|minimal|off>|colorscheme <auto|terminal>|vim <on|off>|backdrop <on|off>|status|off|uninstall]"
---

# `/theme` — Antigravity CLI ASCII Themes

When the user invokes `/theme` (with optional arguments), run the bundled `theme-cli.mjs` script directly with those exact arguments and report the output concisely.

## Locate the plugin root

Find the first directory containing `scripts/theme-cli.mjs`:
1. `$PLUGIN_ROOT` or `$AGY_PLUGIN_ROOT` (if set)
2. `~/.gemini/config/plugins/agy-theme` or `~/.gemini/config/plugins/antigravity-cli-ascii-themes`
3. `.agents/plugins/agy-theme` or `.agents/plugins/antigravity-cli-ascii-themes`
4. Current workspace or its `antigravity-cli-ascii-themes` folder if testing locally

## Execute

Run in a single shell command (replacing `<args>` with the user's arguments; if none were given, pass `list`):

- **PowerShell / Windows:**
  ```powershell
  $roots = @($env:PLUGIN_ROOT, $env:AGY_PLUGIN_ROOT, "$env:USERPROFILE\.gemini\config\plugins\agy-theme", "$env:USERPROFILE\.gemini\config\plugins\antigravity-cli-ascii-themes", ".agents\plugins\agy-theme", ".agents\plugins\antigravity-cli-ascii-themes", ".\antigravity-cli-ascii-themes", "."); $r = $roots | Where-Object { $_ -and (Test-Path "$_\scripts\theme-cli.mjs") } | Select-Object -First 1; node "$r\scripts\theme-cli.mjs" <args>
  ```
- **Bash (macOS / Linux / Git Bash):**
  ```bash
  for r in "$PLUGIN_ROOT" "$AGY_PLUGIN_ROOT" "$HOME/.gemini/config/plugins/agy-theme" "$HOME/.gemini/config/plugins/antigravity-cli-ascii-themes" ".agents/plugins/agy-theme" ".agents/plugins/antigravity-cli-ascii-themes" "./antigravity-cli-ascii-themes" "."; do [ -f "$r/scripts/theme-cli.mjs" ] && node "$r/scripts/theme-cli.mjs" <args> && break; done
  ```

After running:
- Show the command output cleanly to the user.
- If this was the first time activating `/theme` (or if `statusLine`, `title`, or `editorMode` changed in `~/.gemini/antigravity-cli/settings.json`), mention briefly that running `/exit` and reopening `agy` (if needed) ensures `settings.json` changes such as `editorMode` take full effect immediately.
