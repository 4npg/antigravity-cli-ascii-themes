# Design Document: `agy-theme` — Antigravity CLI ASCII Themes Plugin

**Date:** 2026-12-08  
**Target Local Repo Path:** `C:\Users\Admin\antigravity-cli-ascii-themes`  
**Plugin Name:** `agy-theme`  
**Upstream Inspiration & Engine:** [`erlttt0/antigravity-ascii-wallpapers`](https://github.com/erlttt0/antigravity-ascii-wallpapers) (53 procedural ASCII scenes)

---

## 1. Intent & Why

Package `agy-theme` into a standalone, GitHub-ready **Antigravity CLI plugin** (`agy plugin install`) so users can style **only Antigravity CLI (`agy`)** without modifying their terminal emulator configuration (`Windows Terminal`, `iTerm2`, `Ghostty`, `WezTerm`, `Kitty`, etc.). Users control themes, animation on/off, glyph styles, layout options, and Vim/statusline toggles directly inside `agy` using `/theme ...` slash commands, mirroring the in-app `/theme` UX of `antigravity-ascii-wallpapers`.

Before pushing to GitHub, the plugin will be built in a standalone local directory (`C:\Users\Admin\antigravity-cli-ascii-themes`) for local testing and validation.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Pure Antigravity Plugin Format:** Validated with `agy plugin validate --strict` (zero errors, zero warnings): `plugin.json` with `version` and `logo`, `skills/theme/SKILL.md`, `hooks.json` at plugin root, `rules/AGENTS.md` (if needed).
- **Zero Terminal Config Mutation:** Never read, modify, or write Windows Terminal `settings.json` or any host terminal emulator config file.
- **Zero External Dependencies:** Pure Node.js (>= 18) ESM only — no `npm install`, no Python/Pillow, no native C++ compilation (`node-pty`). Works across Windows, macOS, and Linux.
- **53 Procedural Scenes Live in `agy`:** Reuse the exact procedural math from `wallpaper-scenes.js` (53 themes: 30 dark, 23 light) and render them in real time inside AGY CLI's multi-line ANSI TrueColor `statusLine` as an animated (or static/paused) ASCII art strip above the Hyprland/Waybar status bar.
- **Animation On/Off Control:** Users can pause/resume background ASCII motion anytime (`/theme animation on|off`, or `/theme pause` / `/theme play`) or hide the ASCII banner completely (`/theme banner 0`).
- **Reactive to Agent State:** Uses `statusLine` stdin payload so animations react while `animated: true` (`working` / `tool_use` increases scene energy and advances frames).
- **Clean Restore / Uninstall:** Saves a reversible backup of modified keys in `~/.gemini/antigravity-cli/settings.json` (`colorScheme`, `statusLine`, `title`, `editorMode`, `vimInsertFirst`) so `/theme off` or `/theme uninstall` restores the exact pre-plugin configuration.

### Non-Goals
- Do not modify or patch `agy.exe` binary.
- Do not build a `node-pty` wrapper or require launching `agy` through a custom wrapper binary.
- Do not render `.gif` / `.jpg` image files or touch desktop terminal background images.
- Do not alter `altScreenMode` automatically (leave user's scrollback/screen preference untouched). *(Builder call)*

### Anti-Goals
- **Never corrupt AGY TUI:** Scripts must handle missing/malformed stdin, narrow terminal widths, and missing git repos gracefully without throwing or emitting invalid ANSI that breaks TUI wrapping.
- **Never hijack `agy` unexpectedly:** `statusLine`, `title`, and `hooks.json` must fail open / degrade cleanly (`{}` on hook error, minimal output on statusline error).
- **Never leave permanent terminal color side effects:** Opt-in `OSC` color tinting (Approach 3) must be **OFF by default** and always send reset codes (`OSC 110/111/112`) when turned off.

---

## 3. Technical Constraints & Verified Schemas

1. **Plugin Loader Rules (`agy plugin validate --strict`):**
   - `commands/*.toml` are **not** loaded directly by native Antigravity plugins (`warning: plugins have no commands. Make each one a skill in skills/<name>/SKILL.md`). Slash commands MUST be skills under `skills/<name>/SKILL.md` (e.g., `skills/theme/SKILL.md` -> `/theme ...`).
   - `plugin.json` requires `"name"`, `"version"`, and `"logo"` (e.g. `"assets/logo.svg"`).
   - `hooks.json` MUST sit at the plugin root (not inside `hooks/`).
   - Rules MUST sit under `rules/AGENTS.md` (not repo root `AGENTS.md`).
2. **AGY `statusLine` Stdin JSON Schema (Exact Fields):**
   - `cwd`: `string`
   - `conversation_id`: `string`, `conversation_title`?: `string`
   - `model`: `{ id: string, display_name: string, effort?: "low" | "medium" | "high" | "xhigh" | "max" } | null`
   - `workspace`: `{ current_dir: string, project_dir: string }`
   - `context_window`: `{ total_input_tokens: number, total_output_tokens: number, context_window_size: number, used_percentage: number, remaining_percentage: number, current_usage: object | null }`
   - `quota`: `Record<string, { remaining_fraction?: number, remaining_amount?: number, reset_time?: string, reset_in_seconds?: number, disabled?: boolean }>`
   - `agent_state`: `"idle" | "working" | "tool_use" | "reviewing" | "authenticating" | "initializing" | "error"`
   - `vcs`?: `{ type: "git" | "jj" | "hg" }`
   - `cycle_mode`?: `"accept-edits" | "auto" | "plan"`
   - `sandbox`?: `{ enabled: boolean }`
   - `subagents`?: `Array<{ name: string, role: string, status: "running" | "completed" }>`
   - `artifact_count`?: `number`, `task_count`?: `number`, `pending_input_count`?: `number`
   - `terminal_width`: `number`
   - `vim`?: `{ mode: "NORMAL" | "INSERT" | "VISUAL" | "VISUAL LINE" }`
3. **AGY `statusLine` Execution Contract:**
   - Executed via `sh -c` (`cmd /c` on Windows), at most once per 300ms, 5s timeout, disabled after 30 consecutive failures. Multi-line output and TrueColor ANSI SGR (`\x1b[38;2;r;g;bm` / `\x1b[48;2;r;g;bm`) are supported.
4. **AGY `title` Contract:**
   - Strips control characters and ANSI escape codes; prints a single line of plain text.
5. **AGY `settings.json` Schema:**
   - `colorScheme`: `"terminal" | "light" | "solarized light" | "colorblind-friendly light" | "dark" | "solarized dark" | "colorblind-friendly dark" | "tokyo night" | "adaptive"`
   - `editorMode`: `"default" | "vim"`, `vimInsertFirst`: `boolean`
   - `statusLine`: `{ type: "command", command: string, enabled?: boolean, padding?: number, stack_with_default?: boolean }`
   - `title`: `{ type: "command", command: string, enabled?: boolean }`

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs | Decision |
| :--- | :--- | :--- | :--- |
| **1. Pure AGY Plugin (Multi-line ASCII Banner + Waybar Statusline + AGY Settings)** | Renders 53 scenes as a 2–4 row TrueColor ANSI ASCII strip inside `statusLine` above Waybar pills, plus syncs AGY `colorScheme`, `title`, and optional `vim` mode via `/theme`. | Zero terminal config edits, zero native deps, cross-platform, TUI-safe. ASCII art is a 2–4 line live strip at the bottom rather than full-screen behind chat. | **Chosen (Default Core)** |
| **2. AGY Plugin + `node-pty` Wrapper** | Intercepts `agy.exe` output in a PTY virtual screen buffer to paint full-screen ASCII behind empty cells. | Closest to Desktop full-screen canvas, but needs native C++ `node-pty`, custom launcher instead of `agy`, and risks breaking TUI scrolling/rendering. | **Rejected** |
| **3. Opt-in Session OSC Backdrop (`OSC 10/11/12`)** | Sends TTY `OSC` escape sequences (`CONOUT$` / `/dev/tty`) to tint the active terminal session's bg/fg/cursor to match the 53 theme hex colors in-memory without editing terminal config files. | Tints full window palette to exact theme colors, but not supported identically on all terminals and if `agy` crashes, the tab keeps tint until `/theme backdrop off` or closing the tab. | **Included as Opt-in Flag (`off` by default)** |

---

## 5. Architecture & Repository Layout

```text
antigravity-cli-ascii-themes/
├── plugin.json                  # Manifest (name: "agy-theme", version, logo, author, repo, keywords)
├── hooks.json                   # SessionStart hook to keep statusLine/title paths synced & opt-in OSC
├── assets/
│   └── logo.svg                 # Crisp SVG icon for plugin list & marketplace
├── rules/
│   └── AGENTS.md                # Minimal guidance so agent runs /theme script cleanly when invoked
├── skills/
│   └── theme/
│       └── SKILL.md             # /theme slash command handler (all subcommands & args)
├── engine/
│   ├── wallpaper-scenes.js      # Upstream procedural 53-scene renderer (from erlttt0)
│   ├── themes-catalog.json      # 53 scene definitions + color tokens + mapped agyColorScheme
│   └── ascii-ansi.mjs           # Headless Node canvas stub -> TrueColor ANSI multi-line strip
├── scripts/
│   ├── state.mjs                # Paths, state load/save, settings.json backup/restore helpers
│   ├── theme-cli.mjs            # Main CLI controller invoked by /theme skill or direct terminal
│   ├── statusline.mjs           # Renders ASCII banner strip + Waybar/Hyprland pills bar
│   ├── title.mjs                # Plain-text dynamic terminal title
│   ├── osc.mjs                  # Opt-in TTY OSC 10/11/12 apply & reset helper
│   └── session-hook.mjs         # SessionStart handler (updates script paths after plugin install/move)
├── tests/
│   ├── ascii-ansi.test.mjs      # All 53 scenes + 4 glyph modes + animation on/off + width safety
│   ├── statusline.test.mjs      # Payload edge cases, narrow width, vim/quota/context bars
│   ├── theme-cli.test.mjs       # State transitions, backup/restore in isolated temp HOME
│   └── plugin-validate.test.mjs # Runs `agy plugin validate --strict` if `agy` is available
├── package.json                 # `"type": "module"`, scripts: `test`, `validate`
├── LICENSE                      # MIT (preserving upstream attribution)
└── README.md                    # Install (`agy plugin install`), /theme commands, usage
```

---

## 6. Detailed Component Design

### 6.1 Pure Node Multi-Line ASCII Scene Renderer (`engine/ascii-ansi.mjs`)
- Evaluates `drawAsciiScene` inside a Node `vm` context using a minimal canvas 2D stub that **also rasterizes `sc.bg()` linear gradients, rects, and filled polygon silhouettes** per cell *(builder call)* so scenes whose silhouettes live in `sc.bg()` (`dunes`, `alpine`, `meadow`, `catnap`, `lanterns`, `cranes`) render accurately alongside `sc.f()` foreground cells.
- **Background fill (`bannerBg`):** Defaults to `"scene"` (uses rasterized `sc.bg()` sky/floor color per cell for cohesive artwork), with `/theme bg transparent` option to omit cell background color (`\x1b[49m`) and let the terminal background show through. *(Builder call)*
- **Dimensions:** `cols = clamp(terminal_width, 40, 240)`, `rows = bannerRows` (`0..5`, default `3`).
- **Glyph sets:** Supports `ascii`, `braille`, `blocks`, `katakana`.
- **Animation On/Off (`animated: boolean`, default `true`):**
  - When `animated: true`: `seconds = (Date.now() / 1000) % 120`, and `energy` scales up (`0.8`) when `agent_state` is `working` or `tool_use` vs `0.15` when `idle`.
  - When `animated: false` (paused): uses a fixed deterministic timestamp (`seconds = 4.0`, `energy = 0`) so the ASCII scene stays completely static while keeping the scene art visible.

### 6.2 Waybar / Hyprland Status Line (`scripts/statusline.mjs`)
- Reads active state from `~/.gemini/antigravity-cli/agy-theme-state.json` (respecting `GEMINI_HOME` / `HOME` / `USERPROFILE` overrides for tests).
- If `enabled === false`, prints nothing / minimal indicator cleanly.
- **Line(s) 1..N (`bannerRows > 0`):** Output from `ascii-ansi.mjs` matching `terminal_width`.
- **Bottom Line (`pillsStyle`: `pills` | `minimal` | `off`):**
  - Left pills: Vim/Agent state (`INS`/`NOR`/`VIS` + state icon, or `AGY`/`RUN`), Cycle mode (`auto`/`plan`/`edits`), Model + Effort, Workspace folder + fast `.git/HEAD` branch.
  - Right pills: Subagents / tasks / artifacts / sandbox badges, Quota remaining %, Context window progress bar.
  - Automatically drops secondary pills if `terminal_width` is narrow so lines never wrap.

### 6.3 Slash Skill UX (`/theme`) & CLI (`scripts/theme-cli.mjs`)
Users invoke `/theme <subcommand>` inside AGY CLI (`skills/theme/SKILL.md` resolves the plugin root via `PLUGIN_ROOT` / `AGY_PLUGIN_ROOT` / `~/.gemini/config/plugins/agy-theme` / `.agents/plugins/agy-theme` / local repo path and runs `node "<root>/scripts/theme-cli.mjs" ...`):
- `/theme` or `/theme list [dark|light]` — Lists all 53 scenes grouped by Dark (30) and Light (23).
- `/theme <scene_id>` — Activates plugin if not yet active (saving backup of original AGY `settings.json` keys first), sets scene, updates `agy` `colorScheme`, `statusLine`, `title`, and applies OSC tint if `backdrop` is `on`.
- `/theme random [dark|light|all]` — Picks a random scene.
- `/theme animation <on|off>` (aliases: `/theme anim <on|off>`, `/theme pause`, `/theme play`) — Turns background ASCII animation on or off (freezes at a clean frame when off).
- `/theme glyphs <ascii|braille|blocks|katakana>` — Switches glyph set.
- `/theme banner <0..5>` — Sets height of ASCII art banner above the statusline (`0` = hides ASCII banner, keeps Waybar pills).
- `/theme bg <scene|transparent>` — Switches banner cell background between scene gradient and terminal transparent. *(Builder call)*
- `/theme pills <pills|minimal|off>` — Switches statusline bar style.
- `/theme colorscheme <auto|terminal>` — Chooses whether `/theme` maps `agy`'s built-in `colorScheme` per scene (`auto`, default) or keeps `"terminal"`. *(Builder call)*
- `/theme vim <on|off>` — Toggles `editorMode: "vim"` + `vimInsertFirst: true` in AGY `settings.json`.
- `/theme backdrop <on|off>` — Toggles opt-in Approach 3 TTY `OSC 10/11/12` session tinting (default `off`). When `on`, automatically sets `colorScheme` to `"terminal"` so AGY's built-in scheme doesn't clash with the OSC palette; restores `colorscheme` preference when turned `off`. *(Builder call)*
- `/theme status` — Shows current active scene, animation state, glyph style, banner rows, pills style, backdrop state, and AGY `settings.json` status.
- `/theme off` / `/theme uninstall` — Restores original AGY `settings.json` keys from backup, resets OSC if enabled, and marks plugin disabled.

### 6.4 Plugin Path Resolution & `SessionStart` Hook (`scripts/session-hook.mjs`)
- **State files:** `~/.gemini/antigravity-cli/agy-theme-state.json` and `~/.gemini/antigravity-cli/agy-theme-backup.json`.
- **`SessionStart` hook (`hooks.json`):**
  - Discovers current plugin root cleanly (same pattern as `agy-fast/hooks.json`).
  - If `agy-theme-state.json` has `enabled: true`, checks whether `settings.json` `statusLine.command` / `title.command` point to an outdated plugin folder and updates them to the current plugin root automatically.
  - If `backdrop === true` and `enabled === true`, emits opt-in OSC tint to TTY (`CONOUT$` / `/dev/tty`, never stdout — stdout strictly emits `{}`).
  - If `agy-theme-state.json` does not exist yet (freshly installed plugin), hook does **not** mutate `settings.json` silently; it leaves `settings.json` untouched until the user runs `/theme <scene>`.

---

## 7. Left to the Builder (Implementation Details)
- Exact scene-band sampling heuristic in `engine/ascii-ansi.mjs` so diverse scenes (`sakura`, `retro`, `koi`, `jelly`, `catnap`, `blackhole`) render recognizably in 3–5 terminal rows.
- Exact mapping table from the 53 scenes to AGY CLI's 8 built-in `colorScheme` values.
- Exact `SKILL.md` wording so `/theme <args>` executes `theme-cli.mjs` deterministically and concisely.
- SVG logo design in `assets/logo.svg`.
