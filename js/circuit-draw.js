/**
 * circuit-draw.js v3.1 — SVG circuit schematic renderer
 * ──────────────────────────────────────────────────────
 * Zero dependencies. IEEE-standard component symbols.
 *
 * Components: resistor, capacitor, inductor, led, diode, switch,
 *             battery, ground, voltage_source, ic, pot, opamp
 *
 * Features:
 *   - Terminal-aware connectivity (bat.+, R1.1, U1.IN, etc.)
 *   - Label collision detection and auto-nudge
 *   - Component registry (plugin pattern)
 *   - Layered rendering (grid → wires → components → labels)
 *   - Grid snapping for components and wire midpoints
 *   - Validation: missing ids, duplicate ids, orphan terminals, out-of-bounds
 *   - Debug modes: showTerminals, showCollisions, showGrid, showValidation
 *
 * Empty labels: set label: '' explicitly to suppress (no warning).
 * Omitting label entirely is also fine — only missing id triggers an error.
 *
 * Usage:
 *   drawCircuit('id', {
 *     width: 500, height: 300,
 *     grid: 10,
 *     components: [
 *       { id: 'bat', type: 'battery', x: 50, y: 120, orient: 'vertical', value: '12V' },
 *       { id: 'R1', type: 'resistor', x: 150, y: 50, toX: 350, toY: 50, label: 'R1', value: '100Ω' },
 *     ],
 *     wires: [
 *       ['bat.+', 'R1.1'],        // battery positive to resistor pin 1
 *       ['R1.2', [450,50], [450,200], 'bat.-'],  // resistor pin 2 → corner → battery negative
 *     ],
 *     junctions: ['R1.2'],
 *     currentArrows: [{ at: 'R1.1', dir: 'right' }],
 *     labels: [{ x: 250, y: 30, text: 'I = 40mA' }],
 *   });
 */

// ═══════════════════════════════════════════════════════════════════════
// SVG HELPERS
// ═══════════════════════════════════════════════════════════════════════

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) el.setAttribute(k, v);
  }
  return el;
}

function pathEl(d, stroke, sw = 2, fill = 'none', extra = {}) {
  return svgEl('path', {
    d, stroke, 'stroke-width': sw, fill,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra
  });
}

function lineEl(x1, y1, x2, y2, stroke, sw = 2) {
  return svgEl('line', { x1, y1, x2, y2, stroke, 'stroke-width': sw, 'stroke-linecap': 'round' });
}

function circleEl(cx, cy, r, fill, stroke = 'none', sw = 0) {
  return svgEl('circle', { cx, cy, r, fill, stroke, 'stroke-width': sw });
}

function rectEl(x, y, w, h, fill = 'none', stroke = 'var(--text)', sw = 2, rx = 0) {
  return svgEl('rect', { x, y, width: w, height: h, fill, stroke, 'stroke-width': sw, rx });
}

function textEl(x, y, content, opts = {}) {
  const t = svgEl('text', {
    x, y,
    fill: opts.color || 'var(--text)',
    'font-family': opts.font || 'system-ui, sans-serif',
    'font-size': opts.size || 12,
    'font-weight': opts.weight || 'normal',
    'text-anchor': opts.anchor || 'middle',
    'dominant-baseline': opts.baseline || 'auto',
  });
  t.textContent = content;
  return t;
}

// ═══════════════════════════════════════════════════════════════════════
// GEOMETRY
// ═══════════════════════════════════════════════════════════════════════

function angleBetween(x1, y1, x2, y2) { return Math.atan2(y2 - y1, x2 - x1); }
function dist(x1, y1, x2, y2) { return Math.hypot(x2 - x1, y2 - y1); }
function deg(rad) { return rad * 180 / Math.PI; }
function snap(v, grid) { return grid ? Math.round(v / grid) * grid : v; }
function isVert(x1, y1, x2, y2) { return Math.abs(x2 - x1) < Math.abs(y2 - y1); }

/** Snap all points in a wire path to grid */
function snapPath(points, grid) {
  if (!grid) return points;
  return points.map(p => Array.isArray(p) ? [snap(p[0], grid), snap(p[1], grid)] : p);
}

// ═══════════════════════════════════════════════════════════════════════
// TERMINAL MAP — the key v3 feature
// ═══════════════════════════════════════════════════════════════════════
// After each component renders, it registers its terminals.
// Wires reference them as "componentId.terminalName".
// Two-terminal components register pins "1" and "2" (start and end).
// Battery registers "+" and "-".
// IC registers pin names from its config.

class TerminalMap {
  constructor() { this._map = {}; }

  set(id, name, x, y) {
    this._map[`${id}.${name}`] = [x, y];
  }

  resolve(ref, grid) {
    // "R1.1" → terminal lookup
    if (typeof ref === 'string') {
      if (this._map[ref]) return this._map[ref];
      console.warn(`circuit-draw: terminal "${ref}" not found. Available: ${Object.keys(this._map).join(', ')}`);
      return [0, 0];
    }
    // [x, y] passthrough
    if (Array.isArray(ref)) {
      return [snap(ref[0], grid), snap(ref[1], grid)];
    }
    console.warn(`circuit-draw: invalid wire point`, ref);
    return [0, 0];
  }

  all() { return { ...this._map }; }
}

// ═══════════════════════════════════════════════════════════════════════
// GRID
// ═══════════════════════════════════════════════════════════════════════

function drawGrid(layer, w, h, gridSize) {
  if (!gridSize) return;
  const g = svgEl('g', { opacity: 0.08 });
  for (let x = gridSize; x < w; x += gridSize)
    g.appendChild(lineEl(x, 0, x, h, 'var(--text)', 0.5));
  for (let y = gridSize; y < h; y += gridSize)
    g.appendChild(lineEl(0, y, w, y, 'var(--text)', 0.5));
  layer.appendChild(g);
}

// ═══════════════════════════════════════════════════════════════════════
// LABEL COLLISION SYSTEM
// ═══════════════════════════════════════════════════════════════════════
// Tracks bounding boxes of all placed labels and components.
// New labels check for overlap and auto-nudge to a clear position.

class CollisionMap {
  constructor() { this._rects = []; }

  // Estimate text bounding box from position, text, fontSize, anchor
  static textRect(x, y, text, size, anchor) {
    const w = text.length * size * 0.55;
    const h = size * 1.3;
    let left;
    if (anchor === 'start') left = x;
    else if (anchor === 'end') left = x - w;
    else left = x - w / 2; // middle
    return { x: left, y: y - h + 2, w, h };
  }

  // Register a rectangular region as occupied
  addRect(r) { this._rects.push(r); }

  // Register a component body region (so labels avoid it too)
  addComponent(x1, y1, x2, y2, padding = 4) {
    const minX = Math.min(x1, x2) - padding;
    const minY = Math.min(y1, y2) - padding;
    this.addRect({
      x: minX, y: minY,
      w: Math.abs(x2 - x1) + padding * 2,
      h: Math.abs(y2 - y1) + padding * 2
    });
  }

  // Check if rect overlaps any existing rect
  overlaps(r) {
    for (const e of this._rects) {
      if (r.x < e.x + e.w && r.x + r.w > e.x &&
          r.y < e.y + e.h && r.y + r.h > e.y) return true;
    }
    return false;
  }

  // Find a non-overlapping position for a label, trying nudges
  findClear(x, y, text, size, anchor) {
    const rect = CollisionMap.textRect(x, y, text, size, anchor);
    if (!this.overlaps(rect)) {
      this.addRect(rect);
      return [x, y];
    }
    // Try nudging in various directions
    const step = size * 1.2;
    const nudges = [
      [0, -step], [0, step],           // up, down
      [-step, 0], [step, 0],            // left, right
      [0, -step*2], [0, step*2],        // further up, down
      [-step, -step], [step, -step],     // diagonals
      [-step, step], [step, step],
      [0, -step*3], [0, step*3],
    ];
    for (const [dx, dy] of nudges) {
      const nr = CollisionMap.textRect(x + dx, y + dy, text, size, anchor);
      if (!this.overlaps(nr)) {
        this.addRect(nr);
        return [x + dx, y + dy];
      }
    }
    // Fallback: place anyway (better than not showing)
    this.addRect(rect);
    return [x, y];
  }
}

// ═══════════════════════════════════════════════════════════════════════
// SMART LABELS (collision-aware)
// ═══════════════════════════════════════════════════════════════════════

function smartLabelPos(x1, y1, x2, y2, comp) {
  if (comp.labelPos) return comp.labelPos;
  return isVert(x1, y1, x2, y2) ? 'right' : 'top';
}

function addLabels(layer, x1, y1, x2, y2, comp, collisions) {
  if (!comp.label && !comp.value) return;

  // Register component body with type-specific padding
  // Accounts for zigzag amplitude, plate height, triangle height, etc.
  const paddings = { resistor: 12, pot: 14, capacitor: 12, inductor: 12, led: 18, diode: 14, switch: 16 };
  const pad = paddings[comp.type] || 8;
  collisions.addComponent(x1, y1, x2, y2, pad);

  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const pos = smartLabelPos(x1, y1, x2, y2, comp);
  const vert = isVert(x1, y1, x2, y2);

  const off = { top: [0, -16], bottom: [0, 22], left: [vert ? -28 : -20, 4], right: [vert ? 28 : 20, 4] };
  const [ox, oy] = off[pos] || off.top;
  const anchor = pos === 'left' ? 'end' : pos === 'right' ? 'start' : 'middle';

  if (comp.label) {
    const [lx, ly] = collisions.findClear(mx + ox, my + oy, comp.label, 12, anchor);
    layer.appendChild(compLabel(lx, ly, comp, 'name', { size: 12, weight: '600', anchor }));
  }
  if (comp.value) {
    const baseY = comp.label ? 13 : 0;
    const [vx, vy] = collisions.findClear(mx + ox, my + oy + baseY, comp.value, 11, anchor);
    layer.appendChild(compLabel(vx, vy, comp, 'value', { size: 11, color: 'var(--muted)', anchor }));
  }
}

/**
 * Create a component label/value text element, applying the per-label drag offset stored
 * on the component (``comp.labelOffset`` / ``comp.valueOffset`` = ``{dx, dy}``) and tagging
 * it with a stable ``data-label-id`` so the editor can grab and reposition it.
 *
 * @param {number} x - auto-computed x
 * @param {number} y - auto-computed y
 * @param {Object} comp - the component
 * @param {'name'|'value'} kind - which label
 * @param {Object} opts - textEl options
 * @returns {SVGTextElement}
 */
/**
 * Merge a per-label style override ({size, font, color, weight}) onto base textEl opts.
 * Only keys actually set on the override win, so unset fields keep the label's defaults.
 * @param {Object} opts - base textEl options
 * @param {Object} [style] - per-label overrides
 * @returns {Object}
 */
function mergeLabelStyle(opts, style) {
  if (!style) return opts;
  const m = Object.assign({}, opts);
  ['size', 'font', 'color', 'weight'].forEach((k) => {
    if (style[k] != null && style[k] !== '') m[k] = style[k];
  });
  return m;
}

function compLabel(x, y, comp, kind, opts) {
  const content = kind === 'value' ? comp.value : comp.label;
  const off = (kind === 'value' ? comp.valueOffset : comp.labelOffset) || {};
  const style = kind === 'value' ? comp.valueStyle : comp.labelStyle;
  const el = textEl(x + (off.dx || 0), y + (off.dy || 0), content, mergeLabelStyle(opts, style));
  if (comp && comp.id) el.setAttribute('data-label-id', `c:${comp.id}:${kind}`);
  return el;
}

// ═══════════════════════════════════════════════════════════════════════
// COMPONENT REGISTRY
// ═══════════════════════════════════════════════════════════════════════

const _registry = {};

/**
 * Register a component type.
 * @param {string} type — component type name
 * @param {string} mode — 'twoterm' or 'point'
 * @param {Function} renderFn — rendering function
 * @param {Function} [bodyBoundsFn] — optional: (comp) => {x,y,w,h} body-only rect
 *   Used by the router to build obstacle maps. Should return the visual body
 *   bounds (zigzag, plates, etc.) NOT including lead wires to terminals.
 */
function registerComponent(type, mode, renderFn, bodyBoundsFn) {
  _registry[type] = { mode, render: renderFn, bodyBounds: bodyBoundsFn || null };
}

/**
 * Get the body bounds for a component config.
 * Returns {x,y,w,h} or null if not available.
 */
function getComponentBodyBounds(comp) {
  const reg = _registry[comp.type];
  if (!reg || !reg.bodyBounds) return null;
  return reg.bodyBounds(comp);
}

// ═══════════════════════════════════════════════════════════════════════
// BODY BOUNDS HELPERS — for router obstacle computation
// ═══════════════════════════════════════════════════════════════════════
// Each returns {x, y, w, h} covering the visual body only (not leads).

/** Two-terminal body: middle portion, excluding lead wires (15% each side) */
function _twoTermBody(comp, amp) {
  const x1 = comp.x || comp.x1, y1 = comp.y || comp.y1;
  const x2 = comp.toX || comp.x2, y2 = comp.toY || comp.y2;
  const len = dist(x1, y1, x2, y2);
  const lead = len * 0.15;
  const a = amp || 10;
  if (Math.abs(y2 - y1) < Math.abs(x2 - x1)) {
    // Horizontal
    const left = Math.min(x1, x2) + lead, right = Math.max(x1, x2) - lead;
    const cy = (y1 + y2) / 2;
    return { x: left, y: cy - a, w: right - left, h: a * 2 };
  } else {
    // Vertical
    const top = Math.min(y1, y2) + lead, bottom = Math.max(y1, y2) - lead;
    const cx = (x1 + x2) / 2;
    return { x: cx - a, y: top, w: a * 2, h: bottom - top };
  }
}

const _bodyResistor   = c => _twoTermBody(c, 10);
const _bodyCapacitor  = c => _twoTermBody(c, 10);
const _bodyInductor   = c => _twoTermBody(c, 10);
const _bodyDiode      = c => _twoTermBody(c, 12);
const _bodySwitch     = c => _twoTermBody(c, 14);
const _bodyPot        = c => _twoTermBody(c, 14);

function _bodyBattery(comp) {
  const isV = (comp.orient || 'vertical') === 'vertical';
  const sp = 6;
  if (isV) {
    // Plates span sp*3=18px, centered at comp.y, width ~16px
    return { x: comp.x - 10, y: comp.y - sp * 1.5, w: 20, h: sp * 3 };
  } else {
    return { x: comp.x - sp * 1.5, y: comp.y - 10, w: sp * 3, h: 20 };
  }
}

function _bodyVoltageSource(comp) {
  const r = 16;
  return { x: comp.x - r, y: comp.y - r, w: r * 2, h: r * 2 };
}

function _bodyGround(comp) {
  return { x: comp.x - 8, y: comp.y, w: 16, h: 16 };
}

function _bodyIC(comp) {
  const w = comp.w || 80, h = comp.h || 50;
  return { x: comp.x - w / 2, y: comp.y - h / 2, w, h };
}

function _bodyOpamp(comp) {
  const w = comp.w || 60, h = comp.h || 50;
  return { x: comp.x - w / 2, y: comp.y - h / 2, w, h };
}

/** Get stroke width from component config, default 2 */
function _sw(comp) { return comp.strokeWidth || 2; }

/** Scale a symbol/text size gently with stroke width */
function _symSize(base, sw) { return Math.round(base * Math.sqrt(sw / 2)); }

// ═══════════════════════════════════════════════════════════════════════
// BUILT-IN COMPONENTS
// ═══════════════════════════════════════════════════════════════════════

// ── Resistor ────────────────────────────────────────────────────────
registerComponent('resistor', 'twoterm', (g, ll, x1, y1, x2, y2, comp, terms, col) => {
  const len = dist(x1, y1, x2, y2);
  const a = angleBetween(x1, y1, x2, y2);
  const sw = comp.strokeWidth || 2;
  const lead = len * 0.15, body = len - 2 * lead;
  const peaks = comp.peaks || 6;
  const amp = comp.amplitude || 8;
  const step = body / peaks;
  const bodyStyle = comp.bodyStyle || 'american';

  if (bodyStyle === 'european') {
    // IEC style: rectangle
    const bh = amp * 2;
    const grp = svgEl('g', { transform: `translate(${x1},${y1}) rotate(${deg(a)})` });
    grp.appendChild(pathEl(`M0,0 L${lead},0`, comp.color || '#2980b9', sw));
    grp.appendChild(rectEl(lead, -bh / 2, body, bh, 'none', comp.color || '#2980b9', sw, 1));
    grp.appendChild(pathEl(`M${lead + body},0 L${len},0`, comp.color || '#2980b9', sw));
    g.appendChild(grp);
  } else {
    // American style: zigzag
    let d = `M0,0 L${lead},0 `;
    for (let i = 0; i < peaks; i++) {
      const px = lead + step * (i + 0.5);
      const py = (i % 2 === 0) ? -amp : amp;
      d += `L${px},${py} `;
    }
    d += `L${lead + body},0 L${len},0`;
    const path = pathEl(d, comp.color || '#2980b9', sw);
    path.setAttribute('transform', `translate(${x1},${y1}) rotate(${deg(a)})`);
    g.appendChild(path);
  }

  // Variable resistor: diagonal arrow through body
  if (comp.variable) {
    const rc = comp.color || '#2980b9';
    const mx = len / 2, arrowG = svgEl('g', { transform: `translate(${x1},${y1}) rotate(${deg(angleBetween(x1, y1, x2, y2))})` });
    arrowG.appendChild(pathEl(`M${mx - 14},${amp + 6} L${mx + 6},${-amp - 2}`, rc, sw * 0.75));
    arrowG.appendChild(pathEl(`M${mx + 6},${-amp - 2} L${mx + 1},${-amp + 1} M${mx + 6},${-amp - 2} L${mx + 3},${-amp + 4}`, rc, sw * 0.75));
    g.appendChild(arrowG);
  }

  terms.set(comp.id, '1', x1, y1);
  terms.set(comp.id, '2', x2, y2);
  addLabels(ll, x1, y1, x2, y2, comp, col);
});

// ── Capacitor ───────────────────────────────────────────────────────
registerComponent('capacitor', 'twoterm', (g, ll, x1, y1, x2, y2, comp, terms, col) => {
  const len = dist(x1, y1, x2, y2);
  const a = angleBetween(x1, y1, x2, y2);
  const sw = comp.strokeWidth || 2;
  const gap = comp.gap || 6;
  const plateH = comp.plateHeight || 16;
  const mid = len / 2;
  const polarized = comp.polarized || false;

  let d = `M0,0 L${mid - gap / 2},0`;
  d += ` M${mid - gap / 2},${-plateH / 2} L${mid - gap / 2},${plateH / 2}`;
  if (polarized) {
    // Curved plate for electrolytic
    d += ` M${mid + gap / 2},${-plateH / 2} Q${mid + gap / 2 + 3},0 ${mid + gap / 2},${plateH / 2}`;
  } else {
    d += ` M${mid + gap / 2},${-plateH / 2} L${mid + gap / 2},${plateH / 2}`;
  }
  d += ` M${mid + gap / 2},0 L${len},0`;

  const color = comp.color || '#27ae60';
  const grp = svgEl('g', { transform: `translate(${x1},${y1}) rotate(${deg(a)})` });
  grp.appendChild(pathEl(d, color, sw));

  // Polarity + marker near the positive (first) plate
  if (polarized) {
    grp.appendChild(textEl(mid - gap / 2 - 8, -plateH / 2 - 2, '+', { size: 9, color }));
  }

  g.appendChild(grp);

  terms.set(comp.id, '1', x1, y1);
  terms.set(comp.id, '2', x2, y2);
  addLabels(ll, x1, y1, x2, y2, comp, col);
});

// ── Inductor ────────────────────────────────────────────────────────
registerComponent('inductor', 'twoterm', (g, ll, x1, y1, x2, y2, comp, terms, col) => {
  const len = dist(x1, y1, x2, y2);
  const a = angleBetween(x1, y1, x2, y2);
  const sw = comp.strokeWidth || 2;
  const lead = len * 0.15, body = len - 2 * lead;
  const bumps = comp.bumps || 4;
  const bumpW = body / bumps, r = bumpW / 2;

  let d = `M0,0 L${lead},0 `;
  for (let i = 0; i < bumps; i++) {
    d += `A${r},${r} 0 0,1 ${lead + (i + 1) * bumpW},0 `;
  }
  d += `L${len},0`;

  const path = pathEl(d, comp.color || '#8e44ad', sw);
  path.setAttribute('transform', `translate(${x1},${y1}) rotate(${deg(a)})`);
  g.appendChild(path);

  terms.set(comp.id, '1', x1, y1);
  terms.set(comp.id, '2', x2, y2);
  addLabels(ll, x1, y1, x2, y2, comp, col);
});

// ── Diode / LED ─────────────────────────────────────────────────────
function _drawDiode(g, ll, x1, y1, x2, y2, comp, terms, col, isLed) {
  const len = dist(x1, y1, x2, y2);
  const a = angleBetween(x1, y1, x2, y2);
  const sw = comp.strokeWidth || 2;
  const lead = len * 0.25, body = len - 2 * lead;
  const h = comp.triangleHeight || 10;
  const triBase = lead, triTip = lead + body;
  const color = comp.color || (isLed ? '#e74c3c' : '#e67e22');
  const fill = comp.fillColor || color;
  const variant = comp.variant || 'standard'; // 'standard', 'zener', 'schottky'

  const grp = svgEl('g', { transform: `translate(${x1},${y1}) rotate(${deg(a)})` });
  grp.appendChild(pathEl(`M0,0 L${triBase},0 M${triTip},0 L${len},0`, color, sw));
  grp.appendChild(pathEl(`M${triBase},${-h} L${triBase},${h} L${triTip},0 Z`, color, sw, fill));

  // Cathode bar variants
  if (variant === 'zener') {
    grp.appendChild(pathEl(`M${triTip - 3},${-h - 2} L${triTip},${-h} L${triTip},${h} L${triTip + 3},${h + 2}`, color, sw + 0.5));
  } else if (variant === 'schottky') {
    grp.appendChild(pathEl(`M${triTip - 3},${-h} L${triTip - 3},${-h + 3} L${triTip},${-h + 3} L${triTip},${h - 3} L${triTip + 3},${h - 3} L${triTip + 3},${h}`, color, sw));
  } else {
    grp.appendChild(pathEl(`M${triTip},${-h} L${triTip},${h}`, color, sw + 0.5));
  }

  if (isLed) {
    const arrowSize = comp.arrowSize || 8;
    const ax = triTip - body * 0.15;
    for (const dy of [-h - 4, -h - 10]) {
      grp.appendChild(pathEl(`M${ax},${dy} L${ax + arrowSize},${dy - arrowSize}`, color, 1.5));
      grp.appendChild(pathEl(`M${ax + arrowSize},${dy - arrowSize} L${ax + arrowSize - 3},${dy - arrowSize + 1} M${ax + arrowSize},${dy - arrowSize} L${ax + arrowSize - 1},${dy - arrowSize + 3}`, color, 1.5));
    }
  }

  g.appendChild(grp);
  terms.set(comp.id, '1', x1, y1);
  terms.set(comp.id, '2', x2, y2);
  addLabels(ll, x1, y1, x2, y2, comp, col);
}

registerComponent('led', 'twoterm', (g, ll, x1, y1, x2, y2, c, t, col) => _drawDiode(g, ll, x1, y1, x2, y2, c, t, col, true));
registerComponent('diode', 'twoterm', (g, ll, x1, y1, x2, y2, c, t, col) => _drawDiode(g, ll, x1, y1, x2, y2, c, t, col, false));

// ── Switch ──────────────────────────────────────────────────────────
registerComponent('switch', 'twoterm', (g, ll, x1, y1, x2, y2, comp, terms, col) => {
  const len = dist(x1, y1, x2, y2);
  const a = angleBetween(x1, y1, x2, y2);
  const sw = _sw(comp);
  const lead = len * 0.25;
  const grp = svgEl('g', { transform: `translate(${x1},${y1}) rotate(${deg(a)})` });

  grp.appendChild(pathEl(`M0,0 L${lead},0`, 'var(--text)', sw));
  grp.appendChild(pathEl(`M${len - lead},0 L${len},0`, 'var(--text)', sw));
  grp.appendChild(circleEl(lead, 0, 2.5, 'var(--text)'));
  grp.appendChild(circleEl(len - lead, 0, 2.5, 'var(--text)'));
  grp.appendChild(pathEl(`M${lead},0 L${len - lead},-12`, 'var(--text)', sw));

  g.appendChild(grp);
  terms.set(comp.id, '1', x1, y1);
  terms.set(comp.id, '2', x2, y2);
  addLabels(ll, x1, y1, x2, y2, comp, col);
});

// ── Battery ─────────────────────────────────────────────────────────
registerComponent('battery', 'point', (g, ll, x, y, comp, terms, col) => {
  const isV = (comp.orient || 'vertical') === 'vertical';
  const sw = _sw(comp);
  const sp = 6, plateL = 16, plateS = 8;
  const grp = svgEl('g');

  if (isV) {
    const top = y - sp * 1.5;
    const leadTop = top - 10;
    const leadBot = top + sp * 3 + 10;
    grp.appendChild(lineEl(x, leadTop, x, top, 'var(--text)', sw));
    grp.appendChild(lineEl(x - plateL / 2, top, x + plateL / 2, top, 'var(--text)', sw));
    grp.appendChild(lineEl(x - plateS / 2, top + sp, x + plateS / 2, top + sp, 'var(--text)', sw));
    grp.appendChild(lineEl(x - plateL / 2, top + sp * 2, x + plateL / 2, top + sp * 2, 'var(--text)', sw));
    grp.appendChild(lineEl(x - plateS / 2, top + sp * 3, x + plateS / 2, top + sp * 3, 'var(--text)', sw));
    grp.appendChild(lineEl(x, top + sp * 3, x, leadBot, 'var(--text)', sw));
    const symX = x + plateL / 2 + 6;
    const symSz = _symSize(10, sw);
    grp.appendChild(textEl(symX, top + 5, '+', { size: symSz, anchor: 'start' }));
    grp.appendChild(textEl(symX, top + sp * 3 + 5, '\u2212', { size: symSz, anchor: 'start' }));
    terms.set(comp.id, '+', x, leadTop);
    terms.set(comp.id, '-', x, leadBot);
  } else {
    const left = x - sp * 1.5;
    const leadL = left - 10;
    const leadR = left + sp * 3 + 10;
    grp.appendChild(lineEl(leadL, y, left, y, 'var(--text)', sw));
    grp.appendChild(lineEl(left, y - plateL / 2, left, y + plateL / 2, 'var(--text)', sw));
    grp.appendChild(lineEl(left + sp, y - plateS / 2, left + sp, y + plateS / 2, 'var(--text)', sw));
    grp.appendChild(lineEl(left + sp * 2, y - plateL / 2, left + sp * 2, y + plateL / 2, 'var(--text)', sw));
    grp.appendChild(lineEl(left + sp * 3, y - plateS / 2, left + sp * 3, y + plateS / 2, 'var(--text)', sw));
    grp.appendChild(lineEl(left + sp * 3, y, leadR, y, 'var(--text)', sw));
    const symY = y - plateL / 2 - 4;
    const symSz = _symSize(10, sw);
    grp.appendChild(textEl(left, symY, '+', { size: symSz }));
    grp.appendChild(textEl(left + sp * 3, symY, '\u2212', { size: symSz }));
    terms.set(comp.id, '+', leadL, y);
    terms.set(comp.id, '-', leadR, y);
  }

  g.appendChild(grp);
  // Register battery body for collision
  col.addComponent(isV ? x - 10 : x - 20, isV ? y - 20 : y - 10, isV ? x + 10 : x + 20, isV ? y + 20 : y + 10);
  if (comp.label) {
    const [lx, ly] = col.findClear(isV ? x - 22 : x, isV ? y : y + 24, comp.label, 12, 'middle');
    ll.appendChild(compLabel(lx, ly, comp, 'name', { size: 12, weight: '600' }));
  }
  if (comp.value) {
    const [vx, vy] = col.findClear(isV ? x - 22 : x, isV ? y + 14 : y + 36, comp.value, 11, 'middle');
    ll.appendChild(compLabel(vx, vy, comp, 'value', { size: 11, color: 'var(--muted)' }));
  }
});

// ── Ground ──────────────────────────────────────────────────────────
registerComponent('ground', 'point', (g, ll, x, y, comp, terms, col) => {
  const grp = svgEl('g');
  const widths = [16, 10, 4], sp = 4;

  if ((comp.orient || 'vertical') === 'vertical') {
    grp.appendChild(lineEl(x, y, x, y + 8, 'var(--text)', _sw(comp)));
    widths.forEach((w, i) => {
      grp.appendChild(lineEl(x - w / 2, y + 8 + i * sp, x + w / 2, y + 8 + i * sp, 'var(--text)', _sw(comp)));
    });
    terms.set(comp.id, 'gnd', x, y);
  } else {
    grp.appendChild(lineEl(x, y, x + 8, y, 'var(--text)', _sw(comp)));
    widths.forEach((w, i) => {
      grp.appendChild(lineEl(x + 8 + i * sp, y - w / 2, x + 8 + i * sp, y + w / 2, 'var(--text)', _sw(comp)));
    });
    terms.set(comp.id, 'gnd', x, y);
  }

  g.appendChild(grp);
  if (comp.label) ll.appendChild(compLabel(x, y + 28, comp, 'name', { size: 11, color: 'var(--muted)' }));
});

// ── Voltage Source ──────────────────────────────────────────────────
registerComponent('voltage_source', 'point', (g, ll, x, y, comp, terms, col) => {
  const r = 16;
  const grp = svgEl('g');
  const isV = (comp.orient || 'vertical') === 'vertical';

  const sw = _sw(comp);
  const symSz = _symSize(11, sw);
  grp.appendChild(circleEl(x, y, r, 'none', 'var(--text)', sw));
  if (isV) {
    grp.appendChild(textEl(x, y - 4, '+', { size: symSz }));
    grp.appendChild(textEl(x, y + 10, '\u2212', { size: symSz }));
    grp.appendChild(lineEl(x, y - r, x, y - r - 10, 'var(--text)', sw));
    grp.appendChild(lineEl(x, y + r, x, y + r + 10, 'var(--text)', sw));
    terms.set(comp.id, '+', x, y - r - 10);
    terms.set(comp.id, '-', x, y + r + 10);
  } else {
    grp.appendChild(textEl(x - 5, y + 4, '+', { size: symSz }));
    grp.appendChild(textEl(x + 5, y + 4, '\u2212', { size: symSz }));
    grp.appendChild(lineEl(x - r, y, x - r - 10, y, 'var(--text)', _sw(comp)));
    grp.appendChild(lineEl(x + r, y, x + r + 10, y, 'var(--text)', _sw(comp)));
    terms.set(comp.id, '+', x - r - 10, y);
    terms.set(comp.id, '-', x + r + 10, y);
  }

  g.appendChild(grp);
  if (comp.label) ll.appendChild(compLabel(x + r + 14, y - 4, comp, 'name', { size: 12, anchor: 'start' }));
  if (comp.value) ll.appendChild(compLabel(x + r + 14, y + 10, comp, 'value', { size: 11, color: 'var(--muted)', anchor: 'start' }));
});

// ── Box / IC ────────────────────────────────────────────────────────
registerComponent('ic', 'point', (g, ll, x, y, comp, terms, col) => {
  const w = comp.w || 80, h = comp.h || 50;
  const rx = x - w / 2, ry = y - h / 2;
  const color = comp.color || '#2980b9';
  const sw = _sw(comp);
  const pinLen = 15;

  g.appendChild(rectEl(rx, ry, w, h, 'var(--panel)', color, sw, 4));

  // IC internal labels — placed directly inside the box, no collision check
  // (they belong inside the box, not outside it)
  if (comp.label) {
    ll.appendChild(compLabel(x, y - 2, comp, 'name', { size: 13, weight: '700', color }));
  }
  if (comp.sublabel) {
    ll.appendChild(textEl(x, y + 12, comp.sublabel, { size: 10, color: 'var(--muted)' }));
  }

  // Register box AFTER placing internal labels so they don't get nudged out
  col.addRect({ x: rx, y: ry, w, h });

  const pins = comp.pins || {};
  for (const [name, side] of Object.entries(pins)) {
    let px, py, tx, ty, anchor;
    switch (side) {
      case 'left':
        px = rx - pinLen; py = y;
        g.appendChild(lineEl(px, py, rx, py, 'var(--text)', _sw(comp)));
        tx = px - 3; ty = py - 4; anchor = 'end';
        terms.set(comp.id, name, px, py);
        break;
      case 'right':
        px = rx + w + pinLen; py = y;
        g.appendChild(lineEl(rx + w, py, px, py, 'var(--text)', _sw(comp)));
        tx = px + 3; ty = py - 4; anchor = 'start';
        terms.set(comp.id, name, px, py);
        break;
      case 'top':
        px = x; py = ry - pinLen;
        g.appendChild(lineEl(px, py, px, ry, 'var(--text)', _sw(comp)));
        tx = px + 8; ty = py - 3; anchor = 'start';
        terms.set(comp.id, name, px, py);
        break;
      case 'bottom':
        px = x; py = ry + h + pinLen;
        g.appendChild(lineEl(px, ry + h, px, py, 'var(--text)', _sw(comp)));
        tx = px + 8; ty = py + 10; anchor = 'start';
        terms.set(comp.id, name, px, py);
        break;
      default: continue;
    }
    ll.appendChild(textEl(tx, ty, name, { size: 9, color: 'var(--muted)', anchor }));
  }

  if (comp.value) ll.appendChild(compLabel(x, ry + h + 16, comp, 'value', { size: 11, color: 'var(--muted)' }));
});

// ── Potentiometer (resistor + arrow) ────────────────────────────────
registerComponent('pot', 'twoterm', (g, ll, x1, y1, x2, y2, comp, terms, col) => {
  const len = dist(x1, y1, x2, y2);
  const a = angleBetween(x1, y1, x2, y2);
  const lead = len * 0.15, body = len - 2 * lead;
  const peaks = 6, amp = 8, step = body / peaks;

  let d = `M0,0 L${lead},0 `;
  for (let i = 0; i < peaks; i++) {
    d += `L${lead + step * (i + 0.5)},${(i % 2 === 0) ? -amp : amp} `;
  }
  d += `L${lead + body},0 L${len},0`;

  const grp = svgEl('g', { transform: `translate(${x1},${y1}) rotate(${deg(a)})` });
  grp.appendChild(pathEl(d, comp.color || '#2980b9', _sw(comp)));
  // Arrow through body (diagonal)
  const mid = len / 2;
  grp.appendChild(pathEl(`M${mid - 12},${amp + 8} L${mid + 4},${-amp - 4}`, comp.color || '#2980b9', 1.5));
  // Arrowhead
  grp.appendChild(pathEl(`M${mid + 4},${-amp - 4} L${mid - 1},${-amp - 1} M${mid + 4},${-amp - 4} L${mid + 1},${-amp + 1}`, comp.color || '#2980b9', 1.5));

  g.appendChild(grp);
  terms.set(comp.id, '1', x1, y1);
  terms.set(comp.id, '2', x2, y2);
  // Wiper terminal at midpoint, offset perpendicular
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const wpy = my - amp - 12;
  terms.set(comp.id, 'wiper', mx, wpy);
  addLabels(ll, x1, y1, x2, y2, comp, col);
});

// ── Op-Amp ──────────────────────────────────────────────────────────
registerComponent('opamp', 'point', (g, ll, x, y, comp, terms, col) => {
  const w = comp.w || 60, h = comp.h || 50;
  const color = comp.color || 'var(--text)';
  const sw = _sw(comp);
  const pinLen = 15;

  // Triangle body pointing right
  const left = x - w / 2, right = x + w / 2;
  const top = y - h / 2, bot = y + h / 2;
  const points = `${left},${top} ${right},${y} ${left},${bot}`;
  g.appendChild(svgEl('polygon', {
    points, fill: 'var(--panel)', stroke: color, 'stroke-width': sw, 'stroke-linejoin': 'round'
  }));
  col.addRect({ x: left, y: top, w, h });

  // Input leads
  const inY_neg = y - h / 3;
  const inY_pos = y + h / 3;

  // + and - labels inside triangle, vertically centered with input leads
  const symSz = _symSize(12, sw);
  g.appendChild(textEl(left + 5, inY_neg + 4, '\u2212', { size: symSz, color }));
  g.appendChild(textEl(left + 5, inY_pos + 4, '+', { size: symSz, color }));
  g.appendChild(lineEl(left - pinLen, inY_neg, left, inY_neg, 'var(--text)', _sw(comp)));
  g.appendChild(lineEl(left - pinLen, inY_pos, left, inY_pos, 'var(--text)', _sw(comp)));
  // Output lead
  g.appendChild(lineEl(right, y, right + pinLen, y, 'var(--text)', _sw(comp)));

  // Terminals
  terms.set(comp.id, 'in-', left - pinLen, inY_neg);
  terms.set(comp.id, 'in+', left - pinLen, inY_pos);
  terms.set(comp.id, 'out', right + pinLen, y);

  // Optional V+ / V- power pins
  if (comp.showPower) {
    g.appendChild(lineEl(x, top, x, top - pinLen, 'var(--text)', _sw(comp)));
    g.appendChild(lineEl(x, bot, x, bot + pinLen, 'var(--text)', _sw(comp)));
    terms.set(comp.id, 'V+', x, top - pinLen);
    terms.set(comp.id, 'V-', x, bot + pinLen);
  }

  // Labels
  if (comp.label) {
    const [lx, ly] = col.findClear(x, top - 8, comp.label, 12, 'middle');
    ll.appendChild(compLabel(lx, ly, comp, 'name', { size: 12, weight: '600' }));
  }
  if (comp.value) {
    const [vx, vy] = col.findClear(x, bot + 14, comp.value, 11, 'middle');
    ll.appendChild(compLabel(vx, vy, comp, 'value', { size: 11, color: 'var(--muted)' }));
  }
});

// ── NPN Transistor ────────────────────────────────────────────────
registerComponent('npn', 'point', (g, ll, x, y, comp, terms, col) => {
  const r = comp.circleRadius || 18, pinLen = comp.pinLength || 15;
  const color = comp.color || 'var(--text)';
  const sw = _sw(comp);
  const grp = svgEl('g');

  // Circle body
  grp.appendChild(circleEl(x, y, r, 'none', color, sw));
  // Base line (left)
  grp.appendChild(lineEl(x - r - pinLen, y, x - r, y, color, sw));
  // Vertical bar inside
  grp.appendChild(lineEl(x - r * 0.35, y - r * 0.5, x - r * 0.35, y + r * 0.5, color, sw));
  // Collector (top-right)
  grp.appendChild(lineEl(x - r * 0.35, y - r * 0.3, x + r * 0.5, y - r * 0.7, color, sw));
  grp.appendChild(lineEl(x + r * 0.5, y - r * 0.7, x + r * 0.5, y - r - pinLen, color, sw));
  // Emitter (bottom-right) with arrow
  grp.appendChild(lineEl(x - r * 0.35, y + r * 0.3, x + r * 0.5, y + r * 0.7, color, sw));
  grp.appendChild(lineEl(x + r * 0.5, y + r * 0.7, x + r * 0.5, y + r + pinLen, color, sw));
  // Arrow on emitter (pointing outward)
  const ax = x + r * 0.5, ay = y + r * 0.7;
  grp.appendChild(pathEl(`M${ax},${ay} L${ax - 4},${ay - 6} M${ax},${ay} L${ax - 6},${ay - 2}`, color, sw));

  // Darlington variant: second emitter/collector pair inside
  if (comp.variant === 'darlington') {
    grp.appendChild(lineEl(x - r * 0.1, y - r * 0.1, x - r * 0.1, y + r * 0.1, color, sw * 0.8));
    grp.appendChild(lineEl(x - r * 0.1, y - r * 0.05, x + r * 0.2, y - r * 0.25, color, sw * 0.8));
    grp.appendChild(lineEl(x - r * 0.1, y + r * 0.05, x + r * 0.2, y + r * 0.25, color, sw * 0.8));
  }

  g.appendChild(grp);
  terms.set(comp.id, 'B', x - r - pinLen, y);
  terms.set(comp.id, 'C', x + r * 0.5, y - r - pinLen);
  terms.set(comp.id, 'E', x + r * 0.5, y + r + pinLen);
  col.addRect({ x: x - r, y: y - r, w: r * 2, h: r * 2 });

  if (comp.label) {
    const [lx, ly] = col.findClear(x + r + 6, y - 4, comp.label, 12, 'start');
    ll.appendChild(compLabel(lx, ly, comp, 'name', { size: 12, weight: '600', anchor: 'start' }));
  }
  if (comp.value) {
    const [vx, vy] = col.findClear(x + r + 6, y + 10, comp.value, 11, 'start');
    ll.appendChild(compLabel(vx, vy, comp, 'value', { size: 11, color: 'var(--muted)', anchor: 'start' }));
  }
});

// ── PNP Transistor ────────────────────────────────────────────────
registerComponent('pnp', 'point', (g, ll, x, y, comp, terms, col) => {
  const r = comp.circleRadius || 18, pinLen = comp.pinLength || 15;
  const color = comp.color || 'var(--text)';
  const sw = _sw(comp);
  const grp = svgEl('g');

  grp.appendChild(circleEl(x, y, r, 'none', color, sw));
  grp.appendChild(lineEl(x - r - pinLen, y, x - r, y, color, sw));
  grp.appendChild(lineEl(x - r * 0.35, y - r * 0.5, x - r * 0.35, y + r * 0.5, color, sw));
  // Collector (bottom-right)
  grp.appendChild(lineEl(x - r * 0.35, y + r * 0.3, x + r * 0.5, y + r * 0.7, color, sw));
  grp.appendChild(lineEl(x + r * 0.5, y + r * 0.7, x + r * 0.5, y + r + pinLen, color, sw));
  // Emitter (top-right) with arrow pointing inward
  grp.appendChild(lineEl(x - r * 0.35, y - r * 0.3, x + r * 0.5, y - r * 0.7, color, sw));
  grp.appendChild(lineEl(x + r * 0.5, y - r * 0.7, x + r * 0.5, y - r - pinLen, color, sw));
  // Arrow on emitter (pointing inward toward base)
  const ax = x - r * 0.35, ay = y - r * 0.3;
  grp.appendChild(pathEl(`M${ax},${ay} L${ax + 6},${ay - 2} M${ax},${ay} L${ax + 4},${ay + 5}`, color, sw));

  g.appendChild(grp);
  terms.set(comp.id, 'B', x - r - pinLen, y);
  terms.set(comp.id, 'E', x + r * 0.5, y - r - pinLen);
  terms.set(comp.id, 'C', x + r * 0.5, y + r + pinLen);
  col.addRect({ x: x - r, y: y - r, w: r * 2, h: r * 2 });

  if (comp.label) {
    const [lx, ly] = col.findClear(x + r + 6, y - 4, comp.label, 12, 'start');
    ll.appendChild(compLabel(lx, ly, comp, 'name', { size: 12, weight: '600', anchor: 'start' }));
  }
  if (comp.value) {
    const [vx, vy] = col.findClear(x + r + 6, y + 10, comp.value, 11, 'start');
    ll.appendChild(compLabel(vx, vy, comp, 'value', { size: 11, color: 'var(--muted)', anchor: 'start' }));
  }
});

// ── N-Channel MOSFET ──────────────────────────────────────────────
registerComponent('nmos', 'point', (g, ll, x, y, comp, terms, col) => {
  const r = comp.circleRadius || 18, pinLen = comp.pinLength || 15;
  const color = comp.color || 'var(--text)';
  const sw = _sw(comp);
  const grp = svgEl('g');

  grp.appendChild(circleEl(x, y, r, 'none', color, sw));
  // Gate (left)
  grp.appendChild(lineEl(x - r - pinLen, y, x - r * 0.6, y, color, sw));
  grp.appendChild(lineEl(x - r * 0.6, y - r * 0.5, x - r * 0.6, y + r * 0.5, color, sw));
  // Channel (3 dashes)
  grp.appendChild(lineEl(x - r * 0.3, y - r * 0.5, x - r * 0.3, y - r * 0.15, color, sw));
  grp.appendChild(lineEl(x - r * 0.3, y - r * 0.1, x - r * 0.3, y + r * 0.1, color, sw));
  grp.appendChild(lineEl(x - r * 0.3, y + r * 0.15, x - r * 0.3, y + r * 0.5, color, sw));
  // Drain (top)
  grp.appendChild(lineEl(x - r * 0.3, y - r * 0.35, x + r * 0.5, y - r * 0.35, color, sw));
  grp.appendChild(lineEl(x + r * 0.5, y - r * 0.35, x + r * 0.5, y - r - pinLen, color, sw));
  // Source (bottom)
  grp.appendChild(lineEl(x - r * 0.3, y + r * 0.35, x + r * 0.5, y + r * 0.35, color, sw));
  grp.appendChild(lineEl(x + r * 0.5, y + r * 0.35, x + r * 0.5, y + r + pinLen, color, sw));
  // Arrow on source (pointing inward)
  const ax = x - r * 0.3, ay = y + r * 0.35;
  grp.appendChild(pathEl(`M${ax},${ay} L${ax + 6},${ay - 3} M${ax},${ay} L${ax + 6},${ay + 3}`, color, sw));
  // Body diode connection
  grp.appendChild(lineEl(x + r * 0.5, y + r * 0.35, x + r * 0.5, y, color, 1));

  g.appendChild(grp);
  terms.set(comp.id, 'G', x - r - pinLen, y);
  terms.set(comp.id, 'D', x + r * 0.5, y - r - pinLen);
  terms.set(comp.id, 'S', x + r * 0.5, y + r + pinLen);
  col.addRect({ x: x - r, y: y - r, w: r * 2, h: r * 2 });

  if (comp.label) {
    const [lx, ly] = col.findClear(x + r + 6, y - 4, comp.label, 12, 'start');
    ll.appendChild(compLabel(lx, ly, comp, 'name', { size: 12, weight: '600', anchor: 'start' }));
  }
  if (comp.value) {
    const [vx, vy] = col.findClear(x + r + 6, y + 10, comp.value, 11, 'start');
    ll.appendChild(compLabel(vx, vy, comp, 'value', { size: 11, color: 'var(--muted)', anchor: 'start' }));
  }
});

// ── P-Channel MOSFET ──────────────────────────────────────────────
registerComponent('pmos', 'point', (g, ll, x, y, comp, terms, col) => {
  const r = comp.circleRadius || 18, pinLen = comp.pinLength || 15;
  const color = comp.color || 'var(--text)';
  const sw = _sw(comp);
  const grp = svgEl('g');

  grp.appendChild(circleEl(x, y, r, 'none', color, sw));
  grp.appendChild(lineEl(x - r - pinLen, y, x - r * 0.6, y, color, sw));
  grp.appendChild(lineEl(x - r * 0.6, y - r * 0.5, x - r * 0.6, y + r * 0.5, color, sw));
  grp.appendChild(lineEl(x - r * 0.3, y - r * 0.5, x - r * 0.3, y - r * 0.15, color, sw));
  grp.appendChild(lineEl(x - r * 0.3, y - r * 0.1, x - r * 0.3, y + r * 0.1, color, sw));
  grp.appendChild(lineEl(x - r * 0.3, y + r * 0.15, x - r * 0.3, y + r * 0.5, color, sw));
  // Drain (bottom)
  grp.appendChild(lineEl(x - r * 0.3, y + r * 0.35, x + r * 0.5, y + r * 0.35, color, sw));
  grp.appendChild(lineEl(x + r * 0.5, y + r * 0.35, x + r * 0.5, y + r + pinLen, color, sw));
  // Source (top)
  grp.appendChild(lineEl(x - r * 0.3, y - r * 0.35, x + r * 0.5, y - r * 0.35, color, sw));
  grp.appendChild(lineEl(x + r * 0.5, y - r * 0.35, x + r * 0.5, y - r - pinLen, color, sw));
  // Arrow on source (pointing outward)
  const ax = x + r * 0.5, ay = y - r * 0.35;
  grp.appendChild(pathEl(`M${ax - 6},${ay - 3} L${ax},${ay} L${ax - 6},${ay + 3}`, color, sw));
  grp.appendChild(lineEl(x + r * 0.5, y - r * 0.35, x + r * 0.5, y, color, 1));

  g.appendChild(grp);
  terms.set(comp.id, 'G', x - r - pinLen, y);
  terms.set(comp.id, 'S', x + r * 0.5, y - r - pinLen);
  terms.set(comp.id, 'D', x + r * 0.5, y + r + pinLen);
  col.addRect({ x: x - r, y: y - r, w: r * 2, h: r * 2 });

  if (comp.label) {
    const [lx, ly] = col.findClear(x + r + 6, y - 4, comp.label, 12, 'start');
    ll.appendChild(compLabel(lx, ly, comp, 'name', { size: 12, weight: '600', anchor: 'start' }));
  }
  if (comp.value) {
    const [vx, vy] = col.findClear(x + r + 6, y + 10, comp.value, 11, 'start');
    ll.appendChild(compLabel(vx, vy, comp, 'value', { size: 11, color: 'var(--muted)', anchor: 'start' }));
  }
});

// ── Fuse ──────────────────────────────────────────────────────────
registerComponent('fuse', 'twoterm', (g, ll, x1, y1, x2, y2, comp, terms, col) => {
  const len = dist(x1, y1, x2, y2);
  const a = angleBetween(x1, y1, x2, y2);
  const lead = len * 0.2, body = len - 2 * lead;
  const color = comp.color || 'var(--text)';

  const grp = svgEl('g', { transform: `translate(${x1},${y1}) rotate(${deg(a)})` });
  grp.appendChild(pathEl(`M0,0 L${lead},0`, color, _sw(comp)));
  grp.appendChild(rectEl(lead, -6, body, 12, 'none', color, _sw(comp), 2));
  grp.appendChild(pathEl(`M${lead},0 L${lead + body},0`, color, _sw(comp) * 0.5));
  grp.appendChild(pathEl(`M${lead + body},0 L${len},0`, color, _sw(comp)));

  g.appendChild(grp);
  terms.set(comp.id, '1', x1, y1);
  terms.set(comp.id, '2', x2, y2);
  addLabels(ll, x1, y1, x2, y2, comp, col);
});

// ── Motor ─────────────────────────────────────────────────────────
registerComponent('motor', 'point', (g, ll, x, y, comp, terms, col) => {
  const r = 16, pinLen = 15;
  const color = comp.color || 'var(--text)';
  const isV = (comp.orient || 'vertical') === 'vertical';
  const grp = svgEl('g');

  grp.appendChild(circleEl(x, y, r, 'none', color, _sw(comp)));
  grp.appendChild(textEl(x, y + 4, 'M', { size: 14, weight: '700', color }));

  if (isV) {
    grp.appendChild(lineEl(x, y - r, x, y - r - pinLen, color, _sw(comp)));
    grp.appendChild(lineEl(x, y + r, x, y + r + pinLen, color, _sw(comp)));
    terms.set(comp.id, '+', x, y - r - pinLen);
    terms.set(comp.id, '-', x, y + r + pinLen);
  } else {
    grp.appendChild(lineEl(x - r, y, x - r - pinLen, y, color, _sw(comp)));
    grp.appendChild(lineEl(x + r, y, x + r + pinLen, y, color, _sw(comp)));
    terms.set(comp.id, '+', x - r - pinLen, y);
    terms.set(comp.id, '-', x + r + pinLen, y);
  }

  g.appendChild(grp);
  col.addRect({ x: x - r, y: y - r, w: r * 2, h: r * 2 });

  if (comp.label) {
    const [lx, ly] = col.findClear(x + r + 8, y - 4, comp.label, 12, 'start');
    ll.appendChild(compLabel(lx, ly, comp, 'name', { size: 12, weight: '600', anchor: 'start' }));
  }
  if (comp.value) {
    const [vx, vy] = col.findClear(x + r + 8, y + 10, comp.value, 11, 'start');
    ll.appendChild(compLabel(vx, vy, comp, 'value', { size: 11, color: 'var(--muted)', anchor: 'start' }));
  }
});

// ── Transformer ───────────────────────────────────────────────────
registerComponent('transformer', 'point', (g, ll, x, y, comp, terms, col) => {
  const w = 50, h = 40, pinLen = 15;
  const color = comp.color || 'var(--text)';
  const sw = _sw(comp);
  const grp = svgEl('g');

  // Primary coil (left) — 3 bumps
  const bumpW = h / 3, br = bumpW / 2;
  for (let i = 0; i < 3; i++) {
    const by = y - h / 2 + bumpW * i + br;
    grp.appendChild(svgEl('path', {
      d: `M${x - 8},${by - br} A${br},${br} 0 0,0 ${x - 8},${by + br}`,
      fill: 'none', stroke: color, 'stroke-width': sw
    }));
  }
  // Secondary coil (right) — 3 bumps
  for (let i = 0; i < 3; i++) {
    const by = y - h / 2 + bumpW * i + br;
    grp.appendChild(svgEl('path', {
      d: `M${x + 8},${by - br} A${br},${br} 0 0,1 ${x + 8},${by + br}`,
      fill: 'none', stroke: color, 'stroke-width': sw
    }));
  }
  // Core lines
  grp.appendChild(lineEl(x - 2, y - h / 2 - 2, x - 2, y + h / 2 + 2, color, _sw(comp)));
  grp.appendChild(lineEl(x + 2, y - h / 2 - 2, x + 2, y + h / 2 + 2, color, _sw(comp)));

  // Leads
  grp.appendChild(lineEl(x - 8, y - h / 2, x - w / 2 - pinLen, y - h / 2, color, _sw(comp)));
  grp.appendChild(lineEl(x - 8, y + h / 2, x - w / 2 - pinLen, y + h / 2, color, _sw(comp)));
  grp.appendChild(lineEl(x + 8, y - h / 2, x + w / 2 + pinLen, y - h / 2, color, _sw(comp)));
  grp.appendChild(lineEl(x + 8, y + h / 2, x + w / 2 + pinLen, y + h / 2, color, _sw(comp)));

  g.appendChild(grp);
  terms.set(comp.id, 'P1', x - w / 2 - pinLen, y - h / 2);
  terms.set(comp.id, 'P2', x - w / 2 - pinLen, y + h / 2);
  terms.set(comp.id, 'S1', x + w / 2 + pinLen, y - h / 2);
  terms.set(comp.id, 'S2', x + w / 2 + pinLen, y + h / 2);
  col.addRect({ x: x - w / 2, y: y - h / 2, w, h });

  if (comp.label) {
    const [lx, ly] = col.findClear(x, y - h / 2 - 10, comp.label, 12, 'middle');
    ll.appendChild(compLabel(lx, ly, comp, 'name', { size: 12, weight: '600' }));
  }
  if (comp.value) {
    const [vx, vy] = col.findClear(x, y + h / 2 + 14, comp.value, 11, 'middle');
    ll.appendChild(compLabel(vx, vy, comp, 'value', { size: 11, color: 'var(--muted)' }));
  }
});

// ── Relay ─────────────────────────────────────────────────────────
registerComponent('relay', 'point', (g, ll, x, y, comp, terms, col) => {
  const w = 60, h = 40, pinLen = 15;
  const color = comp.color || 'var(--text)';
  const sw = _sw(comp);
  const grp = svgEl('g');

  // Coil (left half) — rectangle with coil symbol
  grp.appendChild(rectEl(x - w / 2, y - h / 2, w / 2 - 2, h, 'none', color, sw, 3));
  // Coil bumps inside
  const bw = (w / 2 - 2) / 4;
  for (let i = 0; i < 3; i++) {
    const bx = x - w / 2 + bw * (i + 0.5) + bw / 2;
    grp.appendChild(svgEl('path', {
      d: `M${bx},${y - 4} A3,3 0 0,1 ${bx},${y + 4}`,
      fill: 'none', stroke: color, 'stroke-width': sw
    }));
  }

  // Switch (right half)
  const sx = x + 4, sy = y;
  grp.appendChild(circleEl(sx, sy + h * 0.3, 2, color));
  grp.appendChild(circleEl(sx + w / 2 - 8, sy - h * 0.2, 2, color));
  grp.appendChild(lineEl(sx, sy + h * 0.3, sx + w / 2 - 10, sy - h * 0.3, color, _sw(comp)));
  // Normally open contact
  grp.appendChild(lineEl(sx + w / 2 - 8, sy - h * 0.2, sx + w / 2 - 8, sy - h / 2, color, _sw(comp)));

  // Leads
  grp.appendChild(lineEl(x - w / 2, y - h / 4, x - w / 2 - pinLen, y - h / 4, color, _sw(comp)));
  grp.appendChild(lineEl(x - w / 2, y + h / 4, x - w / 2 - pinLen, y + h / 4, color, _sw(comp)));
  grp.appendChild(lineEl(sx, sy + h * 0.3, sx, sy + h / 2 + pinLen, color, _sw(comp)));
  grp.appendChild(lineEl(sx + w / 2 - 8, sy - h / 2, sx + w / 2 - 8, sy - h / 2 - pinLen, color, _sw(comp)));

  g.appendChild(grp);
  terms.set(comp.id, 'C1', x - w / 2 - pinLen, y - h / 4);
  terms.set(comp.id, 'C2', x - w / 2 - pinLen, y + h / 4);
  terms.set(comp.id, 'COM', sx, sy + h / 2 + pinLen);
  terms.set(comp.id, 'NO', sx + w / 2 - 8, sy - h / 2 - pinLen);
  col.addRect({ x: x - w / 2, y: y - h / 2, w, h });

  if (comp.label) {
    const [lx, ly] = col.findClear(x, y - h / 2 - 10, comp.label, 12, 'middle');
    ll.appendChild(compLabel(lx, ly, comp, 'name', { size: 12, weight: '600' }));
  }
  if (comp.value) {
    const [vx, vy] = col.findClear(x, y + h / 2 + 14, comp.value, 11, 'middle');
    ll.appendChild(compLabel(vx, vy, comp, 'value', { size: 11, color: 'var(--muted)' }));
  }
});

// ── Arduino Uno Board ─────────────────────────────────────────────
registerComponent('arduino', 'point', (g, ll, x, y, comp, terms, col) => {
  const w = comp.w || 180, h = comp.h || 120;
  const rx = x - w / 2, ry = y - h / 2;
  const color = comp.color || '#00979D';
  const sw = _sw(comp);
  const pinLen = 12;
  const pinSp = 12; // pin spacing

  // Board body
  g.appendChild(rectEl(rx, ry, w, h, '#e8f4f5', color, sw, 6));

  // Board label
  ll.appendChild(textEl(x, y - 8, 'Arduino', { size: 11, weight: '700', color }));
  ll.appendChild(compLabel(x, y + 6, { id: comp.id, label: comp.label || 'UNO', labelOffset: comp.labelOffset }, 'name', { size: 9, color: 'var(--muted)' }));

  // USB connector (visual only)
  g.appendChild(rectEl(rx - 8, y - 8, 10, 16, '#999', '#666', 1, 2));

  // Digital pins (top side: D0-D13)
  const digitalPins = ['D0','D1','D2','D3','D4','D5','D6','D7','D8','D9','D10','D11','D12','D13'];
  const dStartX = rx + 15;
  for (let i = 0; i < digitalPins.length; i++) {
    const px = dStartX + i * pinSp;
    if (px > rx + w - 5) break;
    g.appendChild(lineEl(px, ry, px, ry - pinLen, color, sw));
    ll.appendChild(textEl(px, ry - pinLen - 3, digitalPins[i], { size: 5, color: 'var(--muted)' }));
    terms.set(comp.id, digitalPins[i], px, ry - pinLen);
  }

  // Analog pins (bottom side: A0-A5)
  const analogPins = ['A0','A1','A2','A3','A4','A5'];
  const aStartX = rx + 15;
  for (let i = 0; i < analogPins.length; i++) {
    const px = aStartX + i * pinSp;
    g.appendChild(lineEl(px, ry + h, px, ry + h + pinLen, color, sw));
    ll.appendChild(textEl(px, ry + h + pinLen + 8, analogPins[i], { size: 5, color: 'var(--muted)' }));
    terms.set(comp.id, analogPins[i], px, ry + h + pinLen);
  }

  // Power pins (right side: 5V, 3.3V, GND, VIN)
  const powerPins = ['5V','3V3','GND','VIN'];
  const pStartY = ry + 20;
  for (let i = 0; i < powerPins.length; i++) {
    const py = pStartY + i * pinSp * 1.5;
    if (py > ry + h - 5) break;
    g.appendChild(lineEl(rx + w, py, rx + w + pinLen, py, color, sw));
    ll.appendChild(textEl(rx + w + pinLen + 3, py + 3, powerPins[i], { size: 6, color: 'var(--muted)', anchor: 'start' }));
    terms.set(comp.id, powerPins[i], rx + w + pinLen, py);
  }

  col.addRect({ x: rx, y: ry, w, h });

  if (comp.value) {
    const [vx, vy] = col.findClear(x, ry + h + 16, comp.value, 11, 'middle');
    ll.appendChild(compLabel(vx, vy, comp, 'value', { size: 11, color: 'var(--muted)' }));
  }
});

// ── Assign body bounds to registry ────────────────────────────────
_registry['resistor'].bodyBounds   = _bodyResistor;
_registry['capacitor'].bodyBounds  = _bodyCapacitor;
_registry['inductor'].bodyBounds   = _bodyInductor;
_registry['led'].bodyBounds        = _bodyDiode;
_registry['diode'].bodyBounds      = _bodyDiode;
_registry['switch'].bodyBounds     = _bodySwitch;
_registry['pot'].bodyBounds        = _bodyPot;
_registry['npn'].bodyBounds        = c => ({ x: c.x - 18, y: c.y - 18, w: 36, h: 36 });
_registry['pnp'].bodyBounds        = c => ({ x: c.x - 18, y: c.y - 18, w: 36, h: 36 });
_registry['nmos'].bodyBounds       = c => ({ x: c.x - 18, y: c.y - 18, w: 36, h: 36 });
_registry['pmos'].bodyBounds       = c => ({ x: c.x - 18, y: c.y - 18, w: 36, h: 36 });
_registry['fuse'].bodyBounds       = _bodyResistor;
_registry['motor'].bodyBounds      = c => ({ x: c.x - 16, y: c.y - 16, w: 32, h: 32 });
_registry['transformer'].bodyBounds = c => ({ x: c.x - 25, y: c.y - 20, w: 50, h: 40 });
_registry['relay'].bodyBounds      = c => ({ x: c.x - 30, y: c.y - 20, w: 60, h: 40 });
_registry['arduino'].bodyBounds    = c => ({ x: c.x - (c.w || 180) / 2, y: c.y - (c.h || 120) / 2, w: c.w || 180, h: c.h || 120 });
_registry['battery'].bodyBounds    = _bodyBattery;
_registry['ground'].bodyBounds     = _bodyGround;
_registry['voltage_source'].bodyBounds = _bodyVoltageSource;
_registry['ic'].bodyBounds         = _bodyIC;
_registry['opamp'].bodyBounds      = _bodyOpamp;

// ── Current Arrow ───────────────────────────────────────────────────
function drawCurrentArrow(layer, x, y, dir, color) {
  const s = 6, c = color || '#e67e22';
  const rots = { right: 0, down: 90, left: 180, up: 270 };
  const path = pathEl(`M${-s},${-s / 2} L0,0 L${-s},${s / 2} Z`, c, 1.5, c);
  path.setAttribute('transform', `translate(${x},${y}) rotate(${rots[dir] || 0})`);
  layer.appendChild(path);
}

// ═══════════════════════════════════════════════════════════════════════
// MAIN RENDERER
// ═══════════════════════════════════════════════════════════════════════

/**
 * Build a plain-language text alternative for a circuit (O9 accessibility): a short
 * ``title`` (component and connection counts) and a longer ``desc`` listing the
 * components with their values and the terminal-to-terminal connections. Used as the
 * SVG ``<title>`` / ``<desc>`` so screen readers can announce the schematic; overridden
 * by ``config.ariaLabel`` and ``config.description`` when given.
 *
 * @param {Object} config - a drawCircuit config (components + wires)
 * @returns {{title: string, desc: string}} the accessible name and description
 */
function circuitSummary(config) {
  const comps = (config.components || []).filter((c) => c && c.id);
  const NAMES = {
    battery: 'battery', voltage_source: 'voltage source', source: 'source',
    resistor: 'resistor', led: 'LED', diode: 'diode', capacitor: 'capacitor',
    inductor: 'inductor', ground: 'ground', switch: 'switch', transistor: 'transistor',
  };
  const parts = comps.map((c) => {
    const nm = NAMES[String(c.type || '').toLowerCase()] || c.type || 'component';
    return c.value ? `${nm} ${c.id} (${c.value})` : `${nm} ${c.id}`;
  });
  const conns = [];
  (config.wires || []).forEach((w) => {
    if (!Array.isArray(w)) return;
    const named = w.filter((p) => typeof p === 'string');
    if (named.length >= 2) conns.push(named.join(' to '));
  });
  const title = config.ariaLabel ||
    `Circuit schematic with ${comps.length} component${comps.length === 1 ? '' : 's'} ` +
    `and ${conns.length} connection${conns.length === 1 ? '' : 's'}`;
  let desc = config.description || '';
  if (!desc) {
    if (parts.length) desc += 'Components: ' + parts.join('; ') + '. ';
    if (conns.length) desc += 'Connections: ' + conns.join('; ') + '.';
    desc = desc.trim();
  }
  return { title, desc };
}

/**
 * Render a circuit from an explicit component + wire configuration (full manual
 * control - components carry pixel positions; wires use terminal names and are
 * routed by the A* router). For automatic placement use {@link autoCircuit}.
 *
 * @param {string} containerId - id of the DOM element to render the SVG into
 * @param {Object} config - circuit definition
 * @param {number} [config.width=500] - canvas width in px
 * @param {number} [config.height=300] - canvas height in px
 * @param {Array<Object>} config.components - components, e.g. {id,type,x,y,value}
 * @param {Array<Array<string>>} [config.wires] - terminal-name pairs, e.g. ['bat.+','R1.1']
 * @param {Array<string>} [config.junctions] - manual junction terminals (dots are auto-derived otherwise)
 * @param {boolean} [config.autoJunctions=true] - derive junction dots from wire geometry
 * @param {boolean} [config.animateCurrent=false] - animated current-flow overlay; with
 *   circuit-solve.js loaded the flow speed on each wire scales with its actual current
 *   (O8) — faster where more current flows, none where none does. Honours
 *   ``prefers-reduced-motion``.
 * @param {boolean} [config.showValues=false] - solve the circuit and print each
 *   component's current and each net label's voltage on the diagram (needs circuit-solve.js)
 * @param {Object} [config.solveOptions] - options passed to solveDC, e.g. ``{ ledVf, diodeVf }``
 * @param {boolean} [config.showComponentLabels=true] - show component names/values (R1, 330Ω)
 * @param {boolean} [config.showNetLabels=true] - show net labels (VCC, GND) and their stubs
 * @param {string} [config.valueColor] - color of the solved V/I labels (default accent)
 * @param {string} [config.netLabelColor] - color of the net-label stubs and names
 * @param {Object} [config.valueOffsets] - per-label pixel offsets for the solved-value
 *   labels, keyed by label id (``v:<id>`` for a component current, ``v:net:<terminal>``
 *   for a node voltage), each ``{dx, dy}``. A component's own name/value labels take their
 *   offset from ``component.labelOffset`` / ``component.valueOffset``, and a net label from
 *   ``netLabel.labelOffset``. Every label carries a ``data-label-id`` so an editor can drag it.
 * @param {Object} [config.valueStyles] - per-label style overrides for solved values, same
 *   keys as ``valueOffsets``, each ``{size, font, color, weight}`` (only set keys win).
 *   Component labels style from ``component.labelStyle`` / ``component.valueStyle`` and net
 *   labels from ``netLabel.labelStyle`` — so size, font and color can be set per label.
 * @param {string} [config.ariaLabel] - override the generated accessible name (SVG title)
 * @param {string} [config.description] - override the generated long description (SVG desc)
 * @returns {SVGElement|undefined} the rendered <svg>, or undefined if the container is missing
 */
function drawCircuit(containerId, config) {
  const container = document.getElementById(containerId);
  if (!container) { console.warn(`circuit-draw: #${containerId} not found`); return; }

  const w = config.width || 500;
  const h = config.height || 300;
  const grid = config.grid || 0;
  const terms = new TerminalMap();
  const collisions = new CollisionMap();

  const svg = svgEl('svg', {
    viewBox: `0 0 ${w} ${h}`,
    style: `width:100%;max-width:${w}px`,
    xmlns: 'http://www.w3.org/2000/svg'
  });

  // ── O9: accessibility — role, keyboard focus, and a <title>/<desc> text alternative
  // so the schematic is announced by screen readers (SVG is otherwise opaque to them).
  svg.setAttribute('role', 'img');
  svg.setAttribute('tabindex', '0');
  const a11y = circuitSummary(config);
  const titleEl = document.createElementNS('http://www.w3.org/2000/svg', 'title');
  titleEl.setAttribute('id', `${containerId}-title`);
  titleEl.textContent = a11y.title;
  svg.appendChild(titleEl);
  if (a11y.desc) {
    const descEl = document.createElementNS('http://www.w3.org/2000/svg', 'desc');
    descEl.setAttribute('id', `${containerId}-desc`);
    descEl.textContent = a11y.desc;
    svg.appendChild(descEl);
    svg.setAttribute('aria-labelledby', `${containerId}-title ${containerId}-desc`);
  } else {
    svg.setAttribute('aria-labelledby', `${containerId}-title`);
  }

  // Layers (z-order: grid → wires → components → labels → net labels → values → debug).
  // Net labels and solved values get their own groups so each category of label can be
  // shown / hidden and recolored independently of the component name/value labels.
  const gridLayer = svgEl('g', { 'data-layer': 'grid' });
  const wireLayer = svgEl('g', { 'data-layer': 'wires' });
  const compLayer = svgEl('g', { 'data-layer': 'components' });
  const labelLayer = svgEl('g', { 'data-layer': 'labels' });
  const netLabelLayer = svgEl('g', { 'data-layer': 'net-labels' });
  const valueLayer = svgEl('g', { 'data-layer': 'values' });
  const debugLayer = svgEl('g', { 'data-layer': 'debug' });

  svg.appendChild(gridLayer);
  svg.appendChild(wireLayer);
  svg.appendChild(compLayer);
  svg.appendChild(labelLayer);
  svg.appendChild(netLabelLayer);
  svg.appendChild(valueLayer);
  svg.appendChild(debugLayer);

  // ── Label visibility (config.show*) — component labels are the registry's job, so we
  // toggle the whole layer; net labels and values are gated where they render below.
  if (config.showComponentLabels === false) labelLayer.style.display = 'none';

  if (config.showGrid) drawGrid(gridLayer, w, h, grid);

  // Inject CSS animation for current flow (inside SVG so it works standalone)
  if (config.animateCurrent) {
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = `
      @keyframes current-flow { to { stroke-dashoffset: -28; } }
      .circuit-current-flow { animation: current-flow 0.6s linear infinite; }
      @media (prefers-reduced-motion: reduce) { .circuit-current-flow { animation: none; } }
    `;
    svg.insertBefore(style, svg.firstChild);
  }

  // ── Phase 1: Render components (populates terminal map) ──────────
  (config.components || []).forEach(c => {
    if (!c.id) { console.warn('circuit-draw: component missing id', c); return; }
    const reg = _registry[c.type];
    if (!reg) { console.warn(`circuit-draw: unknown type "${c.type}"`); return; }

    if (reg.mode === 'twoterm') {
      const x1 = snap(c.x || c.x1, grid), y1 = snap(c.y || c.y1, grid);
      const x2 = snap(c.toX || c.x2, grid), y2 = snap(c.toY || c.y2, grid);
      if (x1 === x2 && y1 === y2) {
        console.warn(`circuit-draw: component "${c.id}" has zero length`);
        return;
      }
      reg.render(compLayer, labelLayer, x1, y1, x2, y2, c, terms, collisions);
    } else {
      const x = snap(c.x, grid), y = snap(c.y, grid);
      if (c.rotation) {
        // Wrap in rotation group for arbitrary angle
        const rotG = svgEl('g', { transform: `rotate(${c.rotation}, ${x}, ${y})` });
        reg.render(rotG, labelLayer, x, y, c, terms, collisions);
        compLayer.appendChild(rotG);
      } else {
        reg.render(compLayer, labelLayer, x, y, c, terms, collisions);
      }
    }
  });

  // ── Phase 1.5: Tooltips ──────────────────────────────────────────
  if (config.showTooltips !== false) {
    const allTerms = terms.all();
    (config.components || []).forEach(c => {
      // Find terminal names for this component
      const pins = Object.keys(allTerms)
        .filter(t => t.startsWith(c.id + '.'))
        .map(t => t.split('.')[1]);

      const lines = [c.type.toUpperCase()];
      if (c.label) lines[0] += ': ' + c.label;
      if (c.value) lines.push(c.value);
      if (pins.length > 0) lines.push('Pins: ' + pins.join(', '));

      // Find the component's visual elements and add tooltip
      const bounds = _registry[c.type]?.bodyBounds?.(c);
      if (bounds) {
        const hitRect = svgEl('rect', {
          x: bounds.x - 5, y: bounds.y - 5,
          width: bounds.w + 10, height: bounds.h + 10,
          fill: 'transparent', stroke: 'none', 'pointer-events': 'all',
        });
        const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        title.textContent = lines.join('\n');
        hitRect.appendChild(title);
        compLayer.appendChild(hitRect);
      }
    });
  }

  // ── Phase 1.6: Pin labels (optional) ────────────────────────────
  (config.components || []).forEach(c => {
    if (!c.showPins) return;
    const allTerms = terms.all();
    Object.keys(allTerms).forEach(tName => {
      if (!tName.startsWith(c.id + '.')) return;
      const pin = tName.split('.')[1];
      const [tx, ty] = allTerms[tName];
      labelLayer.appendChild(textEl(tx, ty - 6, pin, {
        size: 8, color: 'var(--muted)', anchor: 'middle',
      }));
    });
  });

  // ── Probe-only mode: skip wires, junctions, validation — just return terminals
  if (config.probeOnly) {
    container.innerHTML = '';
    container.appendChild(svg);
    svg._terminals = terms;
    svg._collisions = collisions;
    svg._lastConfig = config;
    return svg;
  }

  // ── Phase 2: Wires (now terminals are known) ─────────────────────
  // If A* router is available, route terminal-only wires automatically
  const hasRouter = typeof CircuitRouter !== 'undefined';
  const animateCurrent = config.animateCurrent || false;

  // Collect terminal-only wires for A* routing
  let routedWires = config.wires || [];
  if (hasRouter && routedWires.length > 0) {
    const terminalOnlyWires = [];
    const mixedWires = [];

    routedWires.forEach(pts => {
      if (!pts || pts.length < 2) return;
      const allStrings = pts.every(p => typeof p === 'string');
      if (allStrings) {
        terminalOnlyWires.push(pts);
      } else {
        mixedWires.push(pts);
      }
    });

    // Route terminal-only wires via A*
    if (terminalOnlyWires.length > 0) {
      const router = new CircuitRouter(w, h, {
        cellSize: grid || 10,
        componentPadding: 4,
      });

      // Add obstacles from component body bounds
      (config.components || []).forEach(comp => {
        if (typeof getComponentBodyBounds === 'function') {
          const bounds = getComponentBodyBounds(comp);
          if (bounds) router.addObstacle(bounds, 0);
        }
      });

      // Add nets
      const allTerms = terms.all();
      terminalOnlyWires.forEach(pts => {
        // Route each consecutive pair of terminals
        for (let i = 0; i < pts.length - 1; i++) {
          const fromPx = allTerms[pts[i]];
          const toPx = allTerms[pts[i + 1]];
          if (fromPx && toPx) {
            router.addNet(
              pts[i] + '->' + pts[i + 1],
              { x: fromPx[0], y: fromPx[1] },
              { x: toPx[0], y: toPx[1] }
            );
          }
        }
      });

      const results = router.route();

      // Replace terminal-only wires with routed paths
      const routedPaths = [];
      results.forEach(r => {
        if (!r.success || !r.pixelPath) return;
        const parts = r.id.split('->');
        const wire = [parts[0]];
        for (let i = 1; i < r.pixelPath.length - 1; i++) wire.push(r.pixelPath[i]);
        wire.push(parts[1]);
        routedPaths.push(wire);
      });

      routedWires = [...routedPaths, ...mixedWires];
    }
  }

  // ── O7/O8: solve the DC operating point once, if values or flow-speed need it ──
  let _solution = null, _Imax = 0, _Imed = 0;
  if ((config.animateCurrent || config.showValues) && typeof solveDC === 'function') {
    const _ee = [];
    (config.wires || []).forEach((w) => {
      if (!Array.isArray(w)) return;
      const ts = w.filter((p) => typeof p === 'string');   // drop pixel waypoints
      for (let i = 0; i < ts.length - 1; i++) _ee.push({ from: ts[i], to: ts[i + 1] });
    });
    if (typeof expandNetLabels === 'function') _ee.push(...expandNetLabels(config.netLabels));
    try { _solution = solveDC(config.components || [], _ee, config.solveOptions || {}); }
    catch (e) { _solution = null; }
    if (_solution && _solution.ok) {
      const mags = Object.keys(_solution.current)
        .map((k) => Math.abs(_solution.current[k]))
        .filter((v) => v > 1e-12).sort((a, b) => a - b);
      _Imax = mags.length ? mags[mags.length - 1] : 0;
      _Imed = mags.length ? mags[Math.floor(mags.length / 2)] : 0;
    }
  }

  const resolvedWirePixels = [];   // W1: collect routed polylines for auto-junctions
  routedWires.forEach(pts => {
    if (!pts || pts.length < 2) return;
    const snapped = snapPath(pts, grid);
    const resolved = snapped.map(p => terms.resolve(p, grid));
    resolvedWirePixels.push(resolved);
    const d = resolved.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0]},${p[1]}`).join(' ');
    wireLayer.appendChild(pathEl(d, 'var(--text)', 2, 'none', { opacity: 0.8 }));

    // Animated current-flow overlay
    if (animateCurrent) {
      const anim = pathEl(d, 'var(--accent)', 2, 'none', {
        opacity: 0.6,
        'stroke-dasharray': '6 8',
        'stroke-linecap': 'round',
      });
      anim.setAttribute('class', 'circuit-current-flow');
      // O8: scale flow speed by the wire's actual current — faster where more current
      // flows, no overlay where none does. Falls back to the uniform rate if unsolved.
      if (_solution && _solution.ok && _Imax > 0 && typeof wireCurrent === 'function') {
        const I = wireCurrent(pts, _solution);
        const ref = (I == null) ? _Imed : I;
        if (ref > 1e-9) {
          const dur = Math.min(2.5, Math.max(0.3, 0.35 * _Imax / ref));
          anim.style.animationDuration = dur.toFixed(2) + 's';
          wireLayer.appendChild(anim);
        }
        // ref ≈ 0 → no current in this wire → leave it un-animated
      } else {
        wireLayer.appendChild(anim);
      }
    }
  });

  // ── Phase 3: Junctions ───────────────────────────────────────────
  // Manual junctions (explicit override / supplement).
  const manualJ = (config.junctions || []).map(j => terms.resolve(j, grid));
  manualJ.forEach(([x, y]) => compLayer.appendChild(circleEl(x, y, 4, 'var(--text)')));

  // W1: auto-derived junction dots — a dot where 3+ same-net wire ends meet,
  // never at a different-net crossing. On by default; set autoJunctions:false to opt out.
  if (config.autoJunctions !== false && typeof autoJunctions === 'function') {
    const isManual = (x, y) =>
      manualJ.some(m => Math.round(m[0]) === Math.round(x) && Math.round(m[1]) === Math.round(y));
    // Component pin positions (each wire terminal name), so a rail tapping a pin dots.
    const seenTerm = new Set();
    const terminalPts = [];
    (config.wires || []).forEach(w => {
      if (!Array.isArray(w)) return;
      w.forEach(p => {
        if (typeof p === 'string' && !seenTerm.has(p)) {
          seenTerm.add(p);
          terminalPts.push(terms.resolve(p, grid));
        }
      });
    });
    autoJunctions(resolvedWirePixels, terminalPts).forEach(({ x, y }) => {
      if (!isManual(x, y)) compLayer.appendChild(circleEl(x, y, 4, 'var(--text)'));
    });
  }

  // ── Phase 3c: Net labels (W4) ─ connect by name, no drawn wire ───────
  const netLabelColor = config.netLabelColor || 'var(--text)';
  if (config.showNetLabels !== false) (config.netLabels || []).forEach((nl) => {
    if (!nl || !nl.at || !nl.net) return;
    const [x, y] = terms.resolve(nl.at, grid);
    const dir = nl.dir || 'up';
    const L = 12, bar = 6;
    const d = { up: [0, -L], down: [0, L], left: [-L, 0], right: [L, 0] }[dir] || [0, -L];
    const ex = x + d[0], ey = y + d[1];
    wireLayer.appendChild(lineEl(x, y, ex, ey, netLabelColor, 2));   // stub
    if (dir === 'up' || dir === 'down')
      wireLayer.appendChild(lineEl(ex - bar, ey, ex + bar, ey, netLabelColor, 2)); // rail tick
    else
      wireLayer.appendChild(lineEl(ex, ey - bar, ex, ey + bar, netLabelColor, 2));
    const tx = dir === 'left' ? ex - 4 : dir === 'right' ? ex + 4 : ex;
    const ty = dir === 'down' ? ey + 15 : ey - 7;
    const anchor = dir === 'left' ? 'end' : dir === 'right' ? 'start' : 'middle';
    const nOff = nl.labelOffset || {};
    const nEl = textEl(tx + (nOff.dx || 0), ty + (nOff.dy || 0), nl.net,
      mergeLabelStyle({ size: 11, weight: 'bold', anchor, color: netLabelColor }, nl.labelStyle));
    nEl.setAttribute('data-label-id', `n:${nl.at}`);
    netLabelLayer.appendChild(nEl);
  });

  // ── Phase 3d: Solved values (O7) ─ print the schematic's own V/I ─────
  // Opt-in via config.showValues; reuses the operating-point solved above (O7/O8).
  if (config.showValues) {
    const sol = _solution;
    if (sol && sol.ok) {
      const fmtI = (i) => {
        const a = Math.abs(i);
        if (a >= 1) return i.toFixed(2) + 'A';
        if (a >= 1e-3) return (i * 1e3).toFixed(a >= 1e-2 ? 0 : 1) + 'mA';
        if (a > 0) return (i * 1e6).toFixed(0) + 'µA';
        return '0';
      };
      const fmtV = (v) => (Math.abs(v) >= 1 ? v.toFixed(2) : v.toFixed(3)) + 'V';
      const pins = (c) => {
        const t = String(c.type || '').toLowerCase();
        if (t === 'battery' || t === 'voltage_source' || t === 'source') return [c.id + '.+', c.id + '.-'];
        if (t === 'npn' || t === 'pnp') return [c.id + '.C', c.id + '.E'];   // collector current
        if (t === 'nmos' || t === 'pmos') return [c.id + '.D', c.id + '.S'];  // drain current
        return [c.id + '.1', c.id + '.2'];
      };
      const valueColor = config.valueColor || 'var(--accent, #d97706)';
      const vOff = (id) => (config.valueOffsets && config.valueOffsets[id]) || {};
      const vStyle = (id) => (config.valueStyles && config.valueStyles[id]) || null;
      (config.components || []).forEach((c) => {
        if (!c || sol.current[c.id] == null) return;
        const [pa, pb] = pins(c);
        let A, B;
        try { A = terms.resolve(pa, grid); B = terms.resolve(pb, grid); } catch (e) { return; }
        if (!A || !B) return;
        const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
        const o = vOff('v:' + c.id);
        const el = textEl(mx + (o.dx || 0), my - 14 + (o.dy || 0), fmtI(Math.abs(sol.current[c.id])),
          mergeLabelStyle({ size: 10, weight: 'bold', anchor: 'middle', color: valueColor }, vStyle('v:' + c.id)));
        el.setAttribute('data-label-id', 'v:' + c.id);
        valueLayer.appendChild(el);
      });
      (config.netLabels || []).forEach((nl) => {
        if (!nl || !nl.at || sol.terminalV[nl.at] == null) return;
        let p; try { p = terms.resolve(nl.at, grid); } catch (e) { return; }
        if (!p) return;
        // Place the node voltage beyond the net name, in the label's own direction, so it
        // never lands back on the component the label points away from.
        const dir = nl.dir || 'up';
        const off = { up: [0, -32], down: [0, 34], left: [-40, 4], right: [40, 4] }[dir] || [0, -32];
        const anchor = dir === 'left' ? 'end' : dir === 'right' ? 'start' : 'middle';
        const o = vOff('v:net:' + nl.at);
        const el = textEl(p[0] + off[0] + (o.dx || 0), p[1] + off[1] + (o.dy || 0), fmtV(sol.terminalV[nl.at]),
          mergeLabelStyle({ size: 10, anchor, color: valueColor }, vStyle('v:net:' + nl.at)));
        el.setAttribute('data-label-id', 'v:net:' + nl.at);
        valueLayer.appendChild(el);
      });
    }
  }

  // ── Phase 4: Current arrows ──────────────────────────────────────
  (config.currentArrows || []).forEach(a => {
    const [x, y] = a.at ? terms.resolve(a.at, grid) : [a.x, a.y];
    drawCurrentArrow(labelLayer, x, y, a.dir || 'right', a.color);
  });

  // ── Phase 5: Labels & annotations (collision-aware) ────────────
  (config.labels || []).forEach(l => {
    const [rx, ry] = l.at ? terms.resolve(l.at, grid) : [l.x, l.y];
    const sz = l.size || 12;
    const anch = l.anchor || 'middle';
    const [fx, fy] = collisions.findClear(rx, ry, l.text, sz, anch);
    labelLayer.appendChild(textEl(fx, fy, l.text, {
      size: sz, color: l.color || 'var(--text)',
      anchor: anch, weight: l.weight || 'normal'
    }));
  });

  (config.annotations || []).forEach(a => {
    const [rx, ry] = a.at ? terms.resolve(a.at, grid) : [a.x, a.y];
    const sz = a.size || 10;
    const anch = a.anchor || 'middle';
    const [fx, fy] = collisions.findClear(rx, ry, a.text, sz, anch);
    labelLayer.appendChild(textEl(fx, fy, a.text, {
      size: sz, color: 'var(--muted)', anchor: anch
    }));
  });

  // ── Debug: show all terminals as red dots ─────────────────────────
  if (config.showTerminals) {
    const all = terms.all();
    for (const [name, [tx, ty]] of Object.entries(all)) {
      debugLayer.appendChild(circleEl(tx, ty, 3, 'red'));
      debugLayer.appendChild(textEl(tx, ty - 6, name, { size: 8, color: 'red' }));
    }
  }

  // ── Debug: show collision rects ──────────────────────────────────
  if (config.showCollisions) {
    collisions._rects.forEach(r => {
      debugLayer.appendChild(rectEl(r.x, r.y, r.w, r.h, 'rgba(255,0,0,0.1)', 'red', 0.5));
    });
  }

  // ── Validation ───────────────────────────────────────────────────
  // skipValidation: true — skip entirely (useful for probe renders)
  // showValidation: false — log to console but don't render overlay
  // showValidation: true (default) — log + render overlay
  if (!config.skipValidation) {
    const issues = validateCircuit(config);
    if (issues.length > 0) {
      issues.forEach(issue => {
        const fn = issue.level === 'error' ? 'error' : issue.level === 'warn' ? 'warn' : 'info';
        console[fn](`circuit-draw [${containerId}]: ${issue.msg}`);
      });
      if (config.showValidation !== false) {
        renderValidationIssues(debugLayer, issues, w);
      }
    }
  }

  container.innerHTML = '';
  container.appendChild(svg);

  // Expose internal state for router integration and inline editing
  svg._terminals  = terms;
  svg._collisions = collisions;
  svg._lastConfig = config;

  return svg;
}

// ═══════════════════════════════════════════════════════════════════════
// VALIDATION ENGINE
// ═══════════════════════════════════════════════════════════════════════
// Validates a circuit config and returns issues.
// Levels: 'error' (will break), 'warn' (may look wrong), 'info' (suggestion)

/**
 * Check a circuit config for problems (missing/duplicate ids, orphan terminals,
 * near-miss wires, out-of-bounds placement). Returns a list of issues, each with
 * a level and a message.
 *
 * @param {Object} config - the same config passed to {@link drawCircuit}
 * @returns {Array<{level:string,msg:string}>} issues found (empty array if clean)
 */
function validateCircuit(config) {
  const issues = [];
  const w = config.width || 500;
  const h = config.height || 300;
  const ids = new Set();
  const componentTerminals = new Set(); // all terminals that components register
  const referencedTerminals = new Set(); // all terminals referenced by wires

  // ── Validate components ──────────────────────────────────────────
  (config.components || []).forEach((c, i) => {
    const loc = `components[${i}]`;

    // ID checks
    if (!c.id) {
      issues.push({ level: 'error', msg: `${loc}: missing required "id" property` });
      return;
    }
    if (ids.has(c.id)) {
      issues.push({ level: 'error', msg: `${loc}: duplicate id "${c.id}" — terminals will be overwritten` });
    }
    ids.add(c.id);

    // Type check
    if (!c.type) {
      issues.push({ level: 'error', msg: `${loc} (${c.id}): missing "type" property` });
      return;
    }
    if (!_registry[c.type]) {
      issues.push({ level: 'error', msg: `${loc} (${c.id}): unknown type "${c.type}"` });
      return;
    }

    const reg = _registry[c.type];

    // Position checks
    if (reg.mode === 'twoterm') {
      const x1 = c.x || c.x1, y1 = c.y || c.y1;
      const x2 = c.toX || c.x2, y2 = c.toY || c.y2;

      if (x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined) {
        issues.push({ level: 'error', msg: `${loc} (${c.id}): missing coordinates (need x/y + toX/toY or x1/y1 + x2/y2)` });
      } else {
        if (x1 === x2 && y1 === y2) {
          issues.push({ level: 'error', msg: `${loc} (${c.id}): zero-length component (start = end)` });
        }
        // Boundary check
        _checkBounds(issues, c.id, x1, y1, w, h);
        _checkBounds(issues, c.id, x2, y2, w, h);
      }

      // Register expected terminals
      componentTerminals.add(`${c.id}.1`);
      componentTerminals.add(`${c.id}.2`);
      if (c.type === 'pot') componentTerminals.add(`${c.id}.wiper`);

    } else if (reg.mode === 'point') {
      if (c.x === undefined || c.y === undefined) {
        issues.push({ level: 'error', msg: `${loc} (${c.id}): missing x or y coordinate` });
      } else {
        _checkBounds(issues, c.id, c.x, c.y, w, h);
      }

      // Register expected terminals for point components
      if (c.type === 'battery' || c.type === 'voltage_source') {
        componentTerminals.add(`${c.id}.+`);
        componentTerminals.add(`${c.id}.-`);
      } else if (c.type === 'ground') {
        componentTerminals.add(`${c.id}.gnd`);
      } else if (c.type === 'ic') {
        for (const name of Object.keys(c.pins || {})) {
          componentTerminals.add(`${c.id}.${name}`);
        }
      } else if (c.type === 'opamp') {
        componentTerminals.add(`${c.id}.in+`);
        componentTerminals.add(`${c.id}.in-`);
        componentTerminals.add(`${c.id}.out`);
        if (c.showPower) {
          componentTerminals.add(`${c.id}.V+`);
          componentTerminals.add(`${c.id}.V-`);
        }
      } else if (c.type === 'npn' || c.type === 'pnp') {
        componentTerminals.add(`${c.id}.B`);
        componentTerminals.add(`${c.id}.C`);
        componentTerminals.add(`${c.id}.E`);
      } else if (c.type === 'nmos' || c.type === 'pmos') {
        componentTerminals.add(`${c.id}.G`);
        componentTerminals.add(`${c.id}.D`);
        componentTerminals.add(`${c.id}.S`);
      } else if (c.type === 'motor') {
        componentTerminals.add(`${c.id}.+`);
        componentTerminals.add(`${c.id}.-`);
      } else if (c.type === 'transformer') {
        componentTerminals.add(`${c.id}.P1`);
        componentTerminals.add(`${c.id}.P2`);
        componentTerminals.add(`${c.id}.S1`);
        componentTerminals.add(`${c.id}.S2`);
      } else if (c.type === 'relay') {
        componentTerminals.add(`${c.id}.C1`);
        componentTerminals.add(`${c.id}.C2`);
        componentTerminals.add(`${c.id}.COM`);
        componentTerminals.add(`${c.id}.NO`);
      } else if (c.type === 'arduino') {
        for (let d = 0; d <= 13; d++) componentTerminals.add(`${c.id}.D${d}`);
        for (let a = 0; a <= 5; a++) componentTerminals.add(`${c.id}.A${a}`);
        componentTerminals.add(`${c.id}.5V`);
        componentTerminals.add(`${c.id}.3V3`);
        componentTerminals.add(`${c.id}.GND`);
        componentTerminals.add(`${c.id}.VIN`);
      }
    }

    // Label/value: allow explicit empty string, warn if undefined and no label at all
    // (user sets label: '' to explicitly suppress — that's fine)
    // Only info-level, not a real problem
  });

  // ── Validate wires ───────────────────────────────────────────────
  (config.wires || []).forEach((pts, i) => {
    if (!pts || pts.length < 2) {
      issues.push({ level: 'warn', msg: `wires[${i}]: needs at least 2 points` });
      return;
    }

    pts.forEach((p, j) => {
      if (typeof p === 'string') {
        referencedTerminals.add(p);
        // Check if terminal exists (can only fully verify after components render,
        // but we can check against expected terminals)
        if (!componentTerminals.has(p)) {
          issues.push({ level: 'error', msg: `wires[${i}][${j}]: terminal "${p}" does not match any component — available: ${[...componentTerminals].join(', ')}` });
        }
      } else if (Array.isArray(p)) {
        _checkBounds(issues, `wires[${i}][${j}]`, p[0], p[1], w, h);
      } else {
        issues.push({ level: 'error', msg: `wires[${i}][${j}]: invalid point — must be "id.terminal" string or [x,y] array` });
      }
    });
  });

  // ── Validate junctions ───────────────────────────────────────────
  (config.junctions || []).forEach((j, i) => {
    if (typeof j === 'string' && !componentTerminals.has(j)) {
      issues.push({ level: 'warn', msg: `junctions[${i}]: terminal "${j}" not found` });
    } else if (Array.isArray(j)) {
      _checkBounds(issues, `junctions[${i}]`, j[0], j[1], w, h);
    }
  });

  // ── Validate labels & annotations ────────────────────────────────
  (config.labels || []).forEach((l, i) => {
    if (!l.text) {
      issues.push({ level: 'warn', msg: `labels[${i}]: missing "text" property` });
    }
    if (!l.at && (l.x === undefined || l.y === undefined)) {
      issues.push({ level: 'error', msg: `labels[${i}]: needs "at" or "x"/"y" position` });
    }
    if (l.x !== undefined && l.y !== undefined && l.text) {
      _checkLabelBounds(issues, `labels[${i}]`, l.x, l.y, l.text, l.size || 12, l.anchor || 'middle', w, h);
    }
  });

  (config.annotations || []).forEach((a, i) => {
    if (!a.text) {
      issues.push({ level: 'warn', msg: `annotations[${i}]: missing "text" property` });
    }
    if (!a.at && (a.x === undefined || a.y === undefined)) {
      issues.push({ level: 'error', msg: `annotations[${i}]: needs "at" or "x"/"y" position` });
    }
    if (a.x !== undefined && a.y !== undefined && a.text) {
      _checkLabelBounds(issues, `annotations[${i}]`, a.x, a.y, a.text, a.size || 10, a.anchor || 'middle', w, h);
    }
  });

  // ── Component label/value clipping check ──────────────────────────
  // Estimate where component labels will be placed and check bounds
  (config.components || []).forEach((c, i) => {
    if (!c.id) return;
    const reg = _registry[c.type];
    if (!reg) return;

    if (reg.mode === 'point' && (c.type === 'battery' || c.type === 'voltage_source')) {
      const isV = (c.orient || 'vertical') === 'vertical';
      const lx = isV ? (c.x - 22) : c.x;
      if (c.value) {
        _checkLabelBounds(issues, `${c.id} value`, lx, isV ? c.y + 14 : c.y + 36, c.value, 11, 'middle', w, h);
      }
    }
  });

  // ── Orphan detection ─────────────────────────────────────────────
  // A terminal joined to a named net (e.g. VCC/GND) by a net label is connected,
  // even with no drawn wire.
  (config.netLabels || []).forEach(nl => { if (nl && typeof nl.at === 'string') referencedTerminals.add(nl.at); });
  componentTerminals.forEach(t => {
    if (!referencedTerminals.has(t)) {
      const parts = t.split('.');
      const termName = parts[parts.length - 1];
      if (['1', '2', '+', '-', 'gnd'].includes(termName)) {
        issues.push({ level: 'warn', msg: `terminal "${t}" has no wire connected` });
      }
    }
  });

  // ── Electrical sanity (O6) ───────────────────────────
  // Short (a source's + and - on one net) and unpowered subcircuit, via the nets
  // module when loaded. Always runs (independent of skipNearMiss).
  if (typeof electricalIssues === 'function') {
    const eedges = [];
    (config.wires || []).forEach((w) => {
      if (!Array.isArray(w)) return;
      const ts = w.filter((p) => typeof p === 'string');   // drop pixel waypoints
      for (let i = 0; i < ts.length - 1; i++) eedges.push({ from: ts[i], to: ts[i + 1] });
    });
    if (typeof expandNetLabels === 'function') eedges.push(...expandNetLabels(config.netLabels));
    try { issues.push(...electricalIssues(config.components || [], eedges)); }
    catch (e) { /* nets module optional */ }
  }

  // ── Near-miss proximity detection ─────────────────────────────────
  // Detect raw [x,y] wire points that are close to a terminal but not
  // using the terminal reference. This catches the common mistake of
  // manually placing a wire endpoint near a component instead of
  // referencing its terminal by name.
  // Skipped for auto-generated configs (skipNearMiss: true) since the
  // auto-layout engine guarantees correct terminal connections.
  if (config.skipNearMiss) return issues;

  const termPositions = _estimateTerminalPositions(config);
  const NEAR_THRESHOLD = 20; // pixels

  (config.wires || []).forEach((pts, i) => {
    (pts || []).forEach((p, j) => {
      // Only check raw [x,y] points, not terminal references
      if (!Array.isArray(p)) return;
      const [px, py] = p;

      for (const [termName, [tx, ty]] of Object.entries(termPositions)) {
        const d = Math.hypot(px - tx, py - ty);
        if (d > 0 && d <= NEAR_THRESHOLD) {
          issues.push({
            level: 'warn',
            msg: `wires[${i}][${j}]: point [${px},${py}] is ${Math.round(d)}px from terminal "${termName}" at [${tx},${ty}] — did you mean to use "${termName}" instead?`
          });
        }
      }
    });
  });

  return issues;
}

/**
 * Estimate terminal positions from config without rendering.
 * Used for proximity detection in validation.
 */
function _estimateTerminalPositions(config) {
  const positions = {};
  const grid = config.grid || 0;

  (config.components || []).forEach(c => {
    if (!c.id || !c.type) return;
    const reg = _registry[c.type];
    if (!reg) return;

    if (reg.mode === 'twoterm') {
      const x1 = snap(c.x || c.x1, grid), y1 = snap(c.y || c.y1, grid);
      const x2 = snap(c.toX || c.x2, grid), y2 = snap(c.toY || c.y2, grid);
      positions[`${c.id}.1`] = [x1, y1];
      positions[`${c.id}.2`] = [x2, y2];
    } else if (reg.mode === 'point') {
      const x = snap(c.x, grid), y = snap(c.y, grid);

      if (c.type === 'battery' || c.type === 'voltage_source') {
        const isV = (c.orient || 'vertical') === 'vertical';
        if (c.type === 'battery') {
          const sp = 6;
          const top = y - sp * 1.5;
          if (isV) {
            positions[`${c.id}.+`] = [x, top - 10];
            positions[`${c.id}.-`] = [x, top + sp * 3 + 10];
          } else {
            const left = x - sp * 1.5;
            positions[`${c.id}.+`] = [left - 10, y];
            positions[`${c.id}.-`] = [left + sp * 3 + 10, y];
          }
        } else {
          // voltage_source
          const r = 16;
          if (isV) {
            positions[`${c.id}.+`] = [x, y - r - 10];
            positions[`${c.id}.-`] = [x, y + r + 10];
          } else {
            positions[`${c.id}.+`] = [x - r - 10, y];
            positions[`${c.id}.-`] = [x + r + 10, y];
          }
        }
      } else if (c.type === 'ground') {
        positions[`${c.id}.gnd`] = [x, y];
      } else if (c.type === 'ic') {
        const cw = c.w || 80, ch = c.h || 50;
        const rx = x - cw / 2, ry = y - ch / 2;
        const pinLen = 15;
        for (const [name, side] of Object.entries(c.pins || {})) {
          switch (side) {
            case 'left':   positions[`${c.id}.${name}`] = [rx - pinLen, y]; break;
            case 'right':  positions[`${c.id}.${name}`] = [rx + cw + pinLen, y]; break;
            case 'top':    positions[`${c.id}.${name}`] = [x, ry - pinLen]; break;
            case 'bottom': positions[`${c.id}.${name}`] = [x, ry + ch + pinLen]; break;
          }
        }
      } else if (c.type === 'opamp') {
        const ow = c.w || 60, oh = c.h || 50;
        const pinLen = 15;
        positions[`${c.id}.in-`] = [x - ow / 2 - pinLen, y - oh / 3];
        positions[`${c.id}.in+`] = [x - ow / 2 - pinLen, y + oh / 3];
        positions[`${c.id}.out`] = [x + ow / 2 + pinLen, y];
      }
    }
  });

  return positions;
}

function _checkBounds(issues, context, x, y, w, h, level = 'warn') {
  const margin = 5;
  if (x < -margin || x > w + margin || y < -margin || y > h + margin) {
    issues.push({ level, msg: `${context}: position (${x}, ${y}) is outside viewBox (${w}×${h})` });
  }
}

/** Check if a label's estimated bounding box is clipped by the viewBox edges */
function _checkLabelBounds(issues, context, x, y, text, size, anchor, w, h) {
  const textW = text.length * size * 0.55;
  const textH = size * 1.3;
  let left;
  if (anchor === 'start') left = x;
  else if (anchor === 'end') left = x - textW;
  else left = x - textW / 2;
  const right = left + textW;
  const top = y - textH;
  const bottom = y + 2;

  if (left < 0) {
    issues.push({ level: 'warn', msg: `${context}: label "${text}" is clipped on the left (starts at x=${Math.round(left)})` });
  }
  if (right > w) {
    issues.push({ level: 'warn', msg: `${context}: label "${text}" is clipped on the right (ends at x=${Math.round(right)}, viewBox width=${w})` });
  }
  if (top < 0) {
    issues.push({ level: 'warn', msg: `${context}: label "${text}" is clipped on the top (starts at y=${Math.round(top)})` });
  }
  if (bottom > h) {
    issues.push({ level: 'warn', msg: `${context}: label "${text}" is clipped on the bottom (ends at y=${Math.round(bottom)}, viewBox height=${h})` });
  }
}

/**
 * Render validation issues visually on the debug layer.
 * Red text at top of diagram listing each issue.
 */
function renderValidationIssues(debugLayer, issues, w) {
  if (issues.length === 0) return;

  // Background overlay
  const bg = rectEl(4, 4, w - 8, issues.length * 14 + 10, 'rgba(255,240,240,0.95)', '#c0392b', 1, 4);
  debugLayer.appendChild(bg);

  issues.forEach((issue, i) => {
    const color = issue.level === 'error' ? '#c0392b' : issue.level === 'warn' ? '#e67e22' : '#7f8c8d';
    const prefix = issue.level === 'error' ? '✗' : issue.level === 'warn' ? '⚠' : 'ℹ';
    debugLayer.appendChild(textEl(10, 18 + i * 14, `${prefix} ${issue.msg}`, {
      size: 9, color, anchor: 'start', font: 'monospace'
    }));
  });
}

// ═══════════════════════════════════════════════════════════════════════
// EXPORTS
// ═══════════════════════════════════════════════════════════════════════

if (typeof window !== 'undefined') {
  window.drawCircuit = drawCircuit;
  window.validateCircuit = validateCircuit;
  /**
   * Register a custom component type (its SVG symbol and named terminals) so it
   * can be used like the 20 built-ins.
   *
   * @function registerCircuitComponent
   * @param {string} type - the component type name used in configs
   * @param {Object} def - component definition: a draw function plus terminal positions
   */
  window.registerCircuitComponent = registerComponent;
  window.getComponentBodyBounds = getComponentBodyBounds;
  window.circuitSummary = circuitSummary;
}

// Node: expose the DOM-free helpers for unit tests (drawCircuit itself needs a DOM).
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { circuitSummary };
}
