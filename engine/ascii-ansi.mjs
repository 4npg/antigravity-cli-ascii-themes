import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CATALOG_PATH = path.join(__dirname, 'themes-catalog.json');
const SCENES_PATH = path.join(__dirname, 'wallpaper-scenes.js');

let cachedCatalog = null;
let cachedVm = null;

export function loadCatalog() {
  if (!cachedCatalog) {
    cachedCatalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  }
  return cachedCatalog;
}

export function getTheme(id) {
  if (!id) return null;
  const key = String(id).trim().toLowerCase();
  return loadCatalog().find((t) => t.id === key) || null;
}

const TOKYO_NIGHT_IDS = new Set([
  'aurora',
  'jelly',
  'moon',
  'rain',
  'lanterns',
  'galaxy',
  'retro',
  'catnap',
  'neon',
  'starry',
  'saturn',
  'kelp',
  'glitch',
  'blueprint',
  'santa',
]);

const SOLARIZED_DARK_IDS = new Set(['lagoon', 'koi', 'fireflies', 'peacock', 'christmas']);

const SOLARIZED_LIGHT_IDS = new Set([
  'autumn',
  'oasis',
  'tea',
  'zen',
  'inkwash',
  'cranes',
  'popart',
]);

export function mapAgyColorScheme(themeEntry) {
  if (!themeEntry) return 'terminal';
  if (themeEntry.light) {
    return SOLARIZED_LIGHT_IDS.has(themeEntry.id) ? 'solarized light' : 'light';
  }
  if (TOKYO_NIGHT_IDS.has(themeEntry.id)) return 'tokyo night';
  if (SOLARIZED_DARK_IDS.has(themeEntry.id)) return 'solarized dark';
  return 'dark';
}

export function buildPillPalette(themeEntry) {
  const t = themeEntry || getTheme('jelly');
  if (t.light) {
    return {
      surface: t.card,
      fg: t.fg,
      muted: t.muted,
      darkText: '#ffffff',
      normal: t.accent,
      insert: '#2e8b57',
      visual: '#7c5cbf',
      accent: t.accent,
      accent2: t.muted,
      green: '#2e8b57',
      yellow: '#b7791f',
      red: '#c53030',
    };
  }
  return {
    surface: t.card,
    fg: t.fg,
    muted: t.muted,
    darkText: t.panel,
    normal: t.accent,
    insert: '#73daca',
    visual: t.ink || t.accent,
    accent: t.accent,
    accent2: t.ink || t.accent,
    green: '#73daca',
    yellow: '#e0af68',
    red: '#f7768e',
  };
}

function parseHexRgba(str) {
  if (typeof str !== 'string') return [0, 0, 0, 1];
  const s = str.trim();
  if (!s.startsWith('#')) return [0, 0, 0, 1];
  const h = s.slice(1);
  if (h.length === 3) {
    return [
      parseInt(h[0] + h[0], 16),
      parseInt(h[1] + h[1], 16),
      parseInt(h[2] + h[2], 16),
      1,
    ];
  }
  if (h.length === 6) {
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
      1,
    ];
  }
  if (h.length === 8) {
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
      parseInt(h.slice(6, 8), 16) / 255,
    ];
  }
  return [0, 0, 0, 1];
}

function blendRgba(dst, src, alphaMul = 1) {
  const a = Math.max(0, Math.min(1, src[3] * alphaMul));
  if (a <= 0) return dst;
  const inv = 1 - a;
  return [
    Math.round(dst[0] * inv + src[0] * a),
    Math.round(dst[1] * inv + src[1] * a),
    Math.round(dst[2] * inv + src[2] * a),
    1,
  ];
}

function sampleGradient(style, px, py) {
  const stops = style.parsedStops;
  if (!stops || stops.length === 0) return [0, 0, 0, 1];
  let t = 0;
  if (style.type === 'linear') {
    const [x0, y0, x1, y1] = style.args;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len2 = dx * dx + dy * dy;
    t = len2 > 1e-6 ? ((px - x0) * dx + (py - y0) * dy) / len2 : 0;
  } else {
    const [x0, y0, r0, x1, y1, r1] = style.args;
    const dist = Math.hypot(px - x1, py - y1);
    const span = Math.max(1e-6, r1 - r0);
    t = (dist - r0) / span;
  }
  t = Math.max(0, Math.min(1, t));
  if (t <= stops[0][0]) return stops[0][1];
  if (t >= stops[stops.length - 1][0]) return stops[stops.length - 1][1];
  for (let i = 0; i < stops.length - 1; i++) {
    const [p0, c0] = stops[i];
    const [p1, c1] = stops[i + 1];
    if (t >= p0 && t <= p1) {
      const u = (t - p0) / Math.max(1e-6, p1 - p0);
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * u),
        Math.round(c0[1] + (c1[1] - c0[1]) * u),
        Math.round(c0[2] + (c1[2] - c0[2]) * u),
        c0[3] + (c1[3] - c0[3]) * u,
      ];
    }
  }
  return stops[stops.length - 1][1];
}

function evalStyle(style, px, py) {
  if (typeof style === 'string') return parseHexRgba(style);
  if (style && style.__grad) return sampleGradient(style, px, py);
  return [0, 0, 0, 1];
}

function pointInPolygon(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function getDrawAsciiScene() {
  if (cachedVm) return cachedVm;
  const src = fs.readFileSync(SCENES_PATH, 'utf8');
  const sandbox = {
    document: null,
    Math,
    Float32Array,
    Float64Array,
    Int32Array,
    Int8Array,
    Uint8Array,
    WeakMap,
    Map,
    Set,
    Array,
    Object,
    Number,
    String,
    Boolean,
    isFinite,
    parseInt,
    parseFloat,
  };
  const draw = vm.runInNewContext(`${src}\n;drawAsciiScene;`, sandbox);
  cachedVm = { draw, sandbox };
  return cachedVm;
}

function makeVirtualRunner(cols, fullRows, aw, ah, theme) {
  const virtualW = cols * aw;
  const virtualH = fullRows * ah;
  const bgGrid = Array.from({ length: cols * fullRows }, () => parseHexRgba(theme.sky || '#061220'));
  const cellTiles = new Array(cols * fullRows).fill(null);
  const cellGlyphs = new Array(cols * fullRows).fill(null);
  const canvases = [];

  function makeGrad(type, args) {
    const g = {
      __grad: true,
      type,
      args,
      parsedStops: [],
      addColorStop(pos, color) {
        this.parsedStops.push([pos, parseHexRgba(color)]);
        this.parsedStops.sort((a, b) => a[0] - b[0]);
      },
    };
    return g;
  }

  function makeCanvas() {
    const canvas = {
      width: 0,
      height: 0,
      _role: 'unknown',
      _atlasColors: [],
      _atlasChars: [],
      _ctx: null,
      getContext() {
        if (this._ctx) return this._ctx;
        const self = this;
        let currentPoly = [];
        const ctx = {
          canvas: self,
          fillStyle: '#000000',
          strokeStyle: '#000000',
          lineWidth: 1,
          globalAlpha: 1,
          font: '',
          textAlign: 'left',
          textBaseline: 'alphabetic',
          getTransform() {
            return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
          },
          scale() {},
          save() {},
          restore() {},
          beginPath() {
            currentPoly = [];
          },
          moveTo(x, y) {
            currentPoly = [[x, y]];
          },
          lineTo(x, y) {
            currentPoly.push([x, y]);
          },
          stroke() {},
          createLinearGradient(x0, y0, x1, y1) {
            return makeGrad('linear', [x0, y0, x1, y1]);
          },
          createRadialGradient(x0, y0, r0, x1, y1, r1) {
            return makeGrad('radial', [x0, y0, r0, x1, y1, r1]);
          },
          fill() {
            if (self._role !== 'bg' || currentPoly.length < 3) return;
            let minX = Infinity;
            let maxX = -Infinity;
            let minY = Infinity;
            let maxY = -Infinity;
            for (const [px, py] of currentPoly) {
              if (px < minX) minX = px;
              if (px > maxX) maxX = px;
              if (py < minY) minY = py;
              if (py > maxY) maxY = py;
            }
            const c0 = Math.max(0, Math.floor(minX / aw));
            const c1 = Math.min(cols - 1, Math.floor(maxX / aw));
            const r0 = Math.max(0, Math.floor(minY / ah));
            const r1 = Math.min(fullRows - 1, Math.floor(maxY / ah));
            for (let r = r0; r <= r1; r++) {
              const py = (r + 0.5) * ah;
              for (let c = c0; c <= c1; c++) {
                const px = (c + 0.5) * aw;
                if (pointInPolygon(currentPoly, px, py)) {
                  const idx = r * cols + c;
                  bgGrid[idx] = blendRgba(bgGrid[idx], evalStyle(this.fillStyle, px, py), this.globalAlpha);
                }
              }
            }
          },
          fillText(ch) {
            self._role = 'atlas';
            if (
              self._atlasColors.length === 0 ||
              self._atlasColors[self._atlasColors.length - 1] !== this.fillStyle
            ) {
              self._atlasColors.push(this.fillStyle);
            }
            if (self._atlasColors.length === 1) {
              self._atlasChars.push(ch);
            }
          },
          clearRect(x, y, w, h) {
            if (self._role !== 'layer') return;
            const c = Math.floor(x / aw);
            const r = Math.floor(y / ah);
            if (w <= aw && h <= ah && c >= 0 && c < cols && r >= 0 && r < fullRows) {
              const idx = r * cols + c;
              cellTiles[idx] = null;
              cellGlyphs[idx] = null;
            }
          },
          fillRect(x, y, w, h) {
            if (self._role === 'bg') {
              const c0 = Math.max(0, Math.floor(x / aw));
              const c1 = Math.min(cols - 1, Math.floor((x + w - 0.01) / aw));
              const r0 = Math.max(0, Math.floor(y / ah));
              const r1 = Math.min(fullRows - 1, Math.floor((y + h - 0.01) / ah));
              for (let r = r0; r <= r1; r++) {
                const py = (r + 0.5) * ah;
                for (let c = c0; c <= c1; c++) {
                  const px = (c + 0.5) * aw;
                  const idx = r * cols + c;
                  bgGrid[idx] = blendRgba(bgGrid[idx], evalStyle(this.fillStyle, px, py), this.globalAlpha);
                }
              }
            } else if (self._role === 'layer') {
              const c = Math.floor(x / aw);
              const r = Math.floor(y / ah);
              if (c >= 0 && c < cols && r >= 0 && r < fullRows) {
                cellTiles[r * cols + c] = {
                  color: parseHexRgba(String(this.fillStyle)),
                  alpha: this.globalAlpha,
                };
              }
            }
          },
          drawImage(src, sx, sy, sw, sh, dx, dy) {
            if (self._role !== 'layer' || src._role !== 'atlas') return;
            const colIdx = Math.round(sx / sw);
            const rowIdx = Math.round(sy / sh);
            const c = Math.floor(dx / aw);
            const r = Math.floor(dy / ah);
            if (c >= 0 && c < cols && r >= 0 && r < fullRows && colIdx > 0) {
              const ch = src._atlasChars[colIdx - 1] || ' ';
              const hex = src._atlasColors[rowIdx] || theme.fg || '#ffffff';
              cellGlyphs[r * cols + c] = {
                ch,
                color: parseHexRgba(hex),
                alpha: this.globalAlpha,
              };
            }
          },
        };
        this._ctx = ctx;
        return ctx;
      },
    };
    canvases.push(canvas);
    return canvas;
  }

  return { virtualW, virtualH, bgGrid, cellTiles, cellGlyphs, canvases, makeCanvas };
}

function pickSampleRows(fullRows, targetRows, cellTiles, cellGlyphs, cols) {
  if (targetRows <= 0) return [];
  if (targetRows >= fullRows) {
    return Array.from({ length: fullRows }, (_, i) => i);
  }
  const minR = Math.floor(fullRows * 0.12);
  const maxR = Math.min(fullRows - 1, Math.floor(fullRows * 0.9));
  let bestStart = Math.floor((minR + maxR - targetRows) / 2);
  let bestScore = -1;

  for (let start = minR; start <= maxR - targetRows + 1; start++) {
    let score = 0;
    for (let offset = 0; offset < targetRows; offset++) {
      const r = start + offset;
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (cellTiles[idx]) score += 2;
        else if (cellGlyphs[idx] && cellGlyphs[idx].ch && cellGlyphs[idx].ch !== ' ') score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestStart = start;
    }
  }

  if (bestScore > 0) {
    return Array.from({ length: targetRows }, (_, i) => bestStart + i);
  }

  const out = [];
  for (let i = 0; i < targetRows; i++) {
    const r = Math.round(minR + ((maxR - minR) * i) / Math.max(1, targetRows - 1));
    out.push(Math.max(0, Math.min(fullRows - 1, r)));
  }
  return out;
}

export function renderAsciiBanner(options = {}) {
  const {
    themeId = 'jelly',
    width = 100,
    rows = 3,
    glyphs = 'ascii',
    animated = true,
    bannerBg = 'scene',
    energy = 0.2,
    nowMs = Date.now(),
  } = options;

  const targetRows = Math.max(0, Math.min(8, Math.floor(rows)));
  if (targetRows === 0) return [];

  const cols = Math.max(16, Math.min(240, Math.floor(width)));
  const theme = getTheme(themeId) || getTheme('jelly');
  const fullRows = Math.max(20, Math.min(36, Math.round(cols * 0.24)));
  const aw = 9;
  const ah = 14;

  const { draw: drawAsciiScene, sandbox } = getDrawAsciiScene();
  const runner = makeVirtualRunner(cols, fullRows, aw, ah, theme);

  const mainCtx = runner.makeCanvas().getContext('2d');
  mainCtx.canvas._role = 'main';
  mainCtx.canvas.width = runner.virtualW;
  mainCtx.canvas.height = runner.virtualH;
  runner.canvases.length = 0;

  sandbox.document = {
    createElement() {
      const c = runner.makeCanvas();
      if (runner.canvases.length === 1) c._role = 'bg';
      else if (runner.canvases.length === 2) c._role = 'layer';
      else if (runner.canvases.length === 3) c._role = 'atlas';
      return c;
    },
  };

  try {
    const seconds = animated ? (nowMs / 1000) % 120 : 4.0;
    const effEnergy = animated ? energy : 0;
    drawAsciiScene(mainCtx, runner.virtualW, runner.virtualH, theme, seconds, 1.0, null, {
      glyphs,
      scale: 'normal',
      energy: effEnergy,
      pulse: 0,
    });
  } finally {
    sandbox.document = null;
  }

  const sampledRows = pickSampleRows(
    fullRows,
    targetRows,
    runner.cellTiles,
    runner.cellGlyphs,
    cols
  );
  const lines = [];

  for (const r of sampledRows) {
    let line = '';
    let lastBg = '';
    let lastFg = '';

    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      let cellBg = runner.bgGrid[idx];
      const tile = runner.cellTiles[idx];
      const glyph = runner.cellGlyphs[idx];

      let bgSeq;
      let ch = ' ';
      let fgSeq = '';

      if (bannerBg === 'transparent') {
        bgSeq = '\x1b[49m';
        if (tile) {
          ch = glyph && glyph.ch && glyph.ch !== ' ' ? glyph.ch : '▓';
          const tileRgb = blendRgba(cellBg, tile.color, tile.alpha);
          fgSeq = `\x1b[38;2;${tileRgb[0]};${tileRgb[1]};${tileRgb[2]}m`;
        } else if (glyph && glyph.ch && glyph.ch !== ' ') {
          ch = glyph.ch;
          const fgRgb = blendRgba(cellBg, glyph.color, glyph.alpha);
          fgSeq = `\x1b[38;2;${fgRgb[0]};${fgRgb[1]};${fgRgb[2]}m`;
        } else {
          const fgRgb = parseHexRgba(theme.fg || '#e9f4f2');
          fgSeq = `\x1b[38;2;${fgRgb[0]};${fgRgb[1]};${fgRgb[2]}m`;
        }
      } else {
        if (tile) {
          const comp = blendRgba(cellBg, tile.color, tile.alpha);
          bgSeq = `\x1b[48;2;${comp[0]};${comp[1]};${comp[2]}m`;
          cellBg = comp;
        } else {
          bgSeq = `\x1b[48;2;${cellBg[0]};${cellBg[1]};${cellBg[2]}m`;
        }

        if (glyph && glyph.ch && glyph.ch !== ' ') {
          ch = glyph.ch;
          const fgRgb = blendRgba(cellBg, glyph.color, glyph.alpha);
          fgSeq = `\x1b[38;2;${fgRgb[0]};${fgRgb[1]};${fgRgb[2]}m`;
        } else {
          const fgRgb = parseHexRgba(theme.fg || '#e9f4f2');
          fgSeq = `\x1b[38;2;${fgRgb[0]};${fgRgb[1]};${fgRgb[2]}m`;
        }
      }

      if (bgSeq !== lastBg) {
        line += bgSeq;
        lastBg = bgSeq;
      }
      if (fgSeq !== lastFg) {
        line += fgSeq;
        lastFg = fgSeq;
      }
      line += ch;
    }
    line += '\x1b[0m';
    lines.push(line);
  }

  return lines;
}
