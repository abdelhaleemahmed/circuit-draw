# circuit-draw.js

Lightweight SVG circuit schematic renderer **and DC simulator**, with an interactive editor,
A* wire routing, and net-based auto-layout. Zero framework dependencies, IEEE-standard
component symbols.

## Features

- **20 built-in components**: resistor, capacitor, inductor, LED, diode, switch, potentiometer, battery, ground, voltage source, IC, op-amp, NPN, PNP, N-MOSFET, P-MOSFET, fuse, motor, transformer, relay
- **DC simulation** (`circuit-solve.js`): solves node voltages and branch currents by Modified Nodal Analysis, with a **nonlinear (Shockley) diode/LED model** — forward voltage rides the real I–V curve and reverse bias blocks. `showValues` prints them on the diagram; `toSPICE()` exports a netlist
- **Current-flow animation** scaled by each wire's actual current (honours `prefers-reduced-motion`)
- **A* grid-based wire routing**: Manhattan routing with turn/crossing/proximity penalties, **rip-up/reroute**, and **auto-junction dots** derived from the geometry
- **Net-based layout engine**: topological sort, crossing minimization, multi-source support, bus detection, plus electrical checks (shorts, unpowered sections)
- **Named net labels** (`VCC`, `GND`) — connect by name without a drawn wire
- **Interactive visual editor**: drag-and-drop builder with palette, wiring, undo/redo, live code panel, a **Run** button, and label editing
- **Per-label control**: show/hide, color, size, font, and drag-to-reposition — each label individually
- **Accessibility**: every SVG carries a screen-reader `<title>`/`<desc>` and is keyboard-focusable
- **11 pre-built templates**: simple, series, parallel, LED, RC, RL, voltage divider, regulator, common-emitter, Wheatstone bridge, motor driver
- **Terminal-aware connectivity**: components expose named pins (`bat.+`, `R1.1`, `Q1.B`, `U1.IN`)
- **Export**: SVG, PNG (2x resolution), copyable JS code
- **Persistence**: localStorage auto-save, JSON file save/load
- **Inline edit mode**: add a pencil button to any existing diagram — edit in-place
- **Dark mode compatible**: CSS variables throughout
- **Full generated docs** (`apidocs/`): a Sphinx User Guide + API reference, with an Arabic (right-to-left) build set up and its translation in progress

## Quick Start

### Template (easiest)

```html
<script src="js/circuit-draw.js"></script>
<script src="js/circuit-auto.js"></script>
<script src="js/circuit-router.js"></script>

<div id="my-circuit"></div>
<script>
autoTemplate('led', 'my-circuit', {
  source: { value: '5V' },
  resistor: '330Ω',
  led: 'Red',
  showCurrent: true,
  animateCurrent: true,
});
</script>
```

### Auto-layout (flexible)

```html
<script>
autoCircuit('my-circuit', {
  components: [
    { id: 'bat', type: 'battery', value: '12V' },
    { id: 'R1', type: 'resistor', label: 'R1', value: '1kΩ' },
    { id: 'Q1', type: 'npn', label: 'Q1' },
  ],
  connections: ['bat.+ → R1 → Q1.C', 'Q1.E → bat.-'],
});
</script>
```

### Manual placement (full control)

```html
<script src="js/circuit-draw.js"></script>
<script src="js/circuit-router.js"></script>

<script>
drawCircuit('my-circuit', {
  width: 500, height: 250,
  components: [
    { id: 'bat', type: 'battery', x: 50, y: 130, orient: 'vertical', value: '9V' },
    { id: 'R1', type: 'resistor', x: 150, y: 80, toX: 300, toY: 80, label: 'R1', value: '330Ω' },
  ],
  wires: [
    ['bat.+', 'R1.1'],
    ['R1.2', 'bat.-'],
  ],
});
</script>
```

> **Important:** Always use terminal names in wires (`'bat.+'`, `'R1.1'`), never hardcoded pixel coordinates. The A* router computes the path automatically. See [Wiring Rules](#wiring-rules) below.

### Interactive Editor

```html
<script src="js/circuit-draw.js"></script>
<script src="js/circuit-auto.js"></script>
<script src="js/circuit-router.js"></script>
<script src="js/circuit-nets.js"></script>
<script src="js/circuit-editor.js"></script>
<link rel="stylesheet" href="css/style.css">
<link rel="stylesheet" href="css/editor.css">

<div id="editor" style="height:600px"></div>
<script>
const editor = new CircuitEditor('editor');
</script>
```

Or open `editor.html` for the full standalone editor.

### Inline Edit Mode

Add editable pencil buttons to any existing circuit diagrams:

```html
<script src="js/circuit-editor.js"></script>
<link rel="stylesheet" href="css/editor.css">
<script>
// Call after all circuits are rendered
CircuitEditor.enableInline();
</script>
```

## Standalone / embedding

The whole library is 6 dependency-free `.js` files (~360 KB) that run in the browser — no
install, no build, no server. Drop a live circuit into any page with the `css/embed.css`
stylesheet, a `<div class="circuit-draw-embed">`, a few `<script src="js/…">` tags, and one
`drawCircuit(...)` call. **[`starter.html`](starter.html)** is a complete, offline,
copy-to-run example (copy it together with the `js/` and `css/` folders to any PC, tablet, or
USB stick and open it). The only thing that changes between a standalone copy and a
hub-integrated page is the `src=`/`href=` path prefix. **`css/embed.css` is not optional** —
without it circuit-draw's `var(--text)`/`var(--accent)` colours are undefined on a host page
and every wire renders invisible (the solver still works). See the **Embedding & portability**
page in the User Guide (`apidocs/guide/embedding.rst`).

## Components

| Category | Types | Terminals |
|----------|-------|-----------|
| **Sources** | `battery`, `voltage_source`, `ground` | `+` `-` / `gnd` |
| **Passive** | `resistor`, `capacitor`, `inductor`, `pot`, `fuse` | `1` `2` (+ `wiper` for pot) |
| **Semiconductors** | `led`, `diode`, `npn`, `pnp`, `nmos`, `pmos` | `1` `2` / `B` `C` `E` / `G` `D` `S` |
| **Other** | `switch`, `motor`, `transformer`, `relay`, `ic`, `opamp` | varies |

## Templates

| Name | Description |
|------|-------------|
| `simple` | Battery + single component |
| `series` | Multiple components in series |
| `parallel` | Multiple components in parallel |
| `led` | Battery + resistor + LED |
| `rc` | RC filter |
| `rl` | RL filter |
| `voltage-divider` | Two-resistor voltage divider |
| `regulator` | IC voltage regulator with load |
| `common-emitter` | NPN amplifier with biasing resistors |
| `wheatstone` | 4-resistor Wheatstone bridge |
| `motor-driver` | NPN switch driving a DC motor |

## Project Structure

```
circuit-draw/
├── js/
│   ├── circuit-draw.js     # Core SVG renderer — 20 components, terminals, validation
│   ├── circuit-auto.js     # Auto-layout engine — zones, templates, A* integration
│   ├── circuit-router.js   # A* grid-based wire router
│   ├── circuit-nets.js     # Net-based layout engine — topo sort, crossing minimization
│   ├── circuit-editor.js   # Interactive visual editor
│   └── vendor/
│       └── mermaid.min.js
├── css/
│   ├── style.css           # Shared styles (CSS variables for theming)
│   ├── editor.css          # Editor-specific styles
│   └── embed.css           # Theme vars scoped to .circuit-draw-embed (for embedding)
├── render-figures.js       # Headless batch export: circuits.js registry -> baked SVGs
├── starter.html            # Standalone, offline copy-to-run example
├── editor.html             # Standalone editor page
├── apidocs/                # Sphinx User Guide + API reference (Arabic translation in progress)
├── test/
│   ├── test-router.html    # Visual routing + integration tests
│   ├── test-inline.html    # Inline edit mode test page
│   ├── test-circuits.html  # Original circuit test suite
│   ├── test-router-node.js # 73 Node.js router unit tests
│   ├── test-nets-node.js   # 55 Node.js net layout unit tests
│   └── test-browser.js     # Playwright headless browser runner
├── package.json
└── README.md
```

## Editor Features

- **Component palette**: 20 types with SVG icons, grouped by category
- **Drag and drop**: click palette to add, drag to move, grid snapping
- **Wire drawing**: click terminals to start, click to pin corners, click terminal to finish
- **Wire dragging**: segment-aware — horizontal moves up/down, vertical moves left/right
- **Selection**: click components or wires, Delete to remove
- **Rotate/Flip**: R key rotates 90°, F key flips direction
- **Property panel**: edit ID, label, value, color, orientation per component type
- **Live code panel**: see and edit the circuit config in real time, Apply/Reset
- **Undo/Redo**: Ctrl+Z / Ctrl+Y for all operations
- **Persistence**: auto-saves to localStorage, Save/Load JSON files
- **Export**: Copy Code (JS), download SVG, download PNG (2x)
- **Auto-arrange**: repositions components using net layout engine
- **Inline mode**: `CircuitEditor.enableInline()` adds edit buttons to existing diagrams

## Wiring Rules

**Always use terminal names in wires. Never use hardcoded pixel coordinates.**

The A* router (`circuit-router.js`) automatically computes Manhattan wire paths between terminals. You only need to specify WHAT connects to WHAT — the router figures out HOW.

### Correct

```js
wires: [
  ['bat.+', 'R1.1'],          // router finds the path
  ['R1.2', 'D1.1'],           // direct terminal-to-terminal
  ['D1.2', 'bat.-'],          // router routes around obstacles
]
```

### Wrong

```js
wires: [
  ['bat.+', [50, 80], 'R1.1'],                          // hardcoded pixel waypoint
  ['R1.2', [300, 80], [300, 180], [50, 180], 'bat.-'],  // manual routing
]
```

**Why this matters:**
- Terminal positions are computed at render time and vary with component size, strokeWidth, and orientation
- Hardcoded pixel coordinates will not match the actual terminal positions, creating visual gaps
- The A* router avoids component obstacles automatically — manual waypoints don't
- If you move a component, terminal-name wires re-route automatically; pixel waypoints break

**When to use pixel coordinates (rare):**
- Only if the A* router produces a visually bad path for a specific wire
- Add ONE intermediate `[x, y]` coordinate as a routing hint
- Always try terminal-only wires first

### Best approach for tutorials and documentation

Use `autoCircuit` with connection strings — it handles both placement and routing:

```js
autoCircuit('my-circuit', {
  components: [
    { id: 'bat', type: 'battery', value: '9V' },
    { id: 'R1', type: 'resistor', label: 'R1', value: '330Ω' },
  ],
  connections: ['bat.+ → R1 → bat.-'],
});
```

## Config Options

```js
drawCircuit('id', {
  width: 500,
  height: 300,
  grid: 10,
  showGrid: true,
  showTerminals: false,      // debug: show terminal dots
  showCollisions: false,     // debug: show label collision rects
  showValidation: true,      // show validation warnings
  skipValidation: false,     // skip validation entirely
  skipNearMiss: false,       // skip near-miss wire warnings
  showTooltips: true,        // hover tooltips on components
  animateCurrent: false,     // animated current flow on wires
  components: [...],
  wires: [...],
  junctions: [...],
});
```

## Testing

```bash
npm test                     # All tests: Node unit + Playwright + visual regression
npm run test:node            # Unit tests (router + nets + solver + a11y)
npm run test:browser         # Headless browser integration tests
npm run test:visual          # Golden-SVG visual-regression tests
npm run test:visual:update   # Re-bless the goldens after an intentional visual change
```

**Visual regression (golden-SVG).** `test/visual-fixtures.js` renders a set of fixture
circuits in a headless browser; each serialized `<svg>` is compared byte-for-byte against
a committed golden in `test/golden/`. Because the goldens are the DOM we build (not a
rasterized image), they are stable across Chromium versions and any unintended change to
rendering, layout, the solver labels, or the accessibility markup shows up as a diff. When
a change is intentional, run `test:visual:update` and commit the new goldens.

## Generating static figures

For documentation or a book, render circuits to **standalone SVG** (colours baked
in, so they work as plain images) instead of embedding the live library. Describe
each circuit once in a `circuits.js` registry —
`window.CIRCUITS['<id>'] = { title, config, figureFile?, figureLabels? }` — then:

```bash
node render-figures.js --registry <circuits.js> --out <dir> [--only <id>]
```

It renders each circuit headlessly (Playwright), **bakes the CSS variables to real
colours** (an unbaked `var(--text)` would render `stroke:none` = invisible wires),
draws the solved current labels amber, and repositions them per each entry's
`figureLabels` hints (keyed by `data-label-id`). Add `--lib <dir>` to point at a
vendored copy (flat layout) instead of this repo's `js/`+`css/`. The same
`circuits.js` also drives an interactive "open in the editor" page, so one config
produces both the static figure and the live version.

## Author

Created by **Ahmed Abdelhaleem** (ahmedhal@gmail.com)

Part of the [Circuitpedia](../Resistors/Resistor_calc/) electronics education platform.

## License

Open source — free to use, modify, and distribute.
