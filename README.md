# AGY Theme — Live ASCII Themes for Antigravity CLI

53 procedural ASCII art themes, toggleable live animation, and a Hyprland / Waybar-style statusline for **Antigravity CLI (`agy`)** — scoped strictly to AGY CLI without modifying your terminal emulator configuration.

Inspired by and reusing the 53 procedural scene algorithms from [`erlttt0/antigravity-ascii-wallpapers`](https://github.com/erlttt0/antigravity-ascii-wallpapers).

## Features

- **53 Procedural Scenes (30 Dark, 23 Light):** `jelly`, `aurora`, `catnap`, `blackhole`, `code`, `retro`, `sakura`, `koi`, `dunes`, `rain`, `lanterns`, `galaxy`, `neon`, `blueprint`, and more.
- **Zero Terminal Config Edits:** Never touches Windows Terminal, Kitty, Ghostty, WezTerm, or iTerm2 settings.
- **Zero External Dependencies:** Pure Node.js (>= 18) ESM only — no `npm install`, no Python, no native compilation.
- **Animation On / Off Toggle:** Pause or resume background ASCII motion anytime (`/theme animation off` / `/theme pause` / `/theme play`), or hide the ASCII banner (`/theme banner 0`).
- **4 Glyph Modes:** `ascii`, `braille`, `blocks`, `katakana`.
- **Hyprland / Waybar Statusline:** Vim mode badge (`INS`/`NOR`/`VIS`), agent state, execution mode (`auto`/`plan`/`edits`), model + effort, git branch, subagent/task/artifact/sandbox counters, quota %, and context progress bar.
- **Opt-in Session OSC Backdrop:** `/theme backdrop on` temporarily tints the active terminal tab's foreground/background/cursor in-memory (off by default, cleanly reset on `/theme backdrop off` or `/theme off`).
- **Reversible Backup:** Snapshots modified AGY `settings.json` keys on first activation and restores them cleanly on `/theme off` / `/theme uninstall`.

## Installation

### From a local clone (for testing)

```bash
agy plugin validate ./antigravity-cli-ascii-themes --strict
agy plugin install ./antigravity-cli-ascii-themes
```

### From GitHub

```bash
agy plugin install https://github.com/<your-username>/antigravity-cli-ascii-themes
```

## Slash Commands (inside `agy`)

| Command | Description |
| --- | --- |
| `/theme list [dark\|light]` | List all 53 available scenes |
| `/theme <scene>` | Activate theme (e.g. `/theme jelly`, `/theme aurora`, `/theme catnap`) |
| `/theme random [dark\|light\|all]` | Switch to a random theme |
| `/theme animation <on\|off>` | Turn live ASCII animation on or off (`pause` / `play` aliases) |
| `/theme glyphs <ascii\|braille\|blocks\|katakana>` | Switch ASCII character set |
| `/theme banner <0..5>` | Set ASCII banner height in rows (`0` hides banner, keeps pills) |
| `/theme bg <scene\|transparent>` | Use scene sky/floor gradient or transparent background |
| `/theme pills <pills\|minimal\|off>` | Switch between Nerd Font pills, minimal `│` bar, or off |
| `/theme colorscheme <auto\|terminal>` | Map scene to built-in AGY `colorScheme` or keep `terminal` |
| `/theme vim <on\|off>` | Toggle Vim editing mode in AGY CLI prompt |
| `/theme backdrop <on\|off>` | Toggle opt-in session TTY `OSC 10/11/12` palette tint |
| `/theme status` | Show current plugin configuration |
| `/theme off` / `/theme uninstall` | Disable plugin and restore original `settings.json` |

## Testing

```bash
npm test
npm run validate
```
