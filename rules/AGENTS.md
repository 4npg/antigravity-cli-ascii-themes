---
trigger: model_decision
description: Guidance when the user asks to change AGY CLI theme, toggle ASCII animation, or configure agy-theme.
---

# `agy-theme` Rules

- Never modify any host terminal emulator configuration file (such as Windows Terminal `settings.json`, Kitty, Ghostty, WezTerm, or iTerm2 configs).
- Route all theme, animation, glyph, banner, statusline, Vim, and backdrop changes through `scripts/theme-cli.mjs` (or the `/theme` skill) so reversible backups of `~/.gemini/antigravity-cli/settings.json` stay intact.
