# circuit-draw.js

Lightweight SVG circuit schematic renderer — zero dependencies, IEEE-standard component symbols.

## Features

- **13 built-in components**: resistor, capacitor, inductor, LED, diode, switch, potentiometer, battery, ground, voltage source, IC, op-amp
- **Terminal-aware connectivity**: components expose named pins (`bat.+`, `R1.1`, `U1.IN`)
- **Label collision detection**: auto-nudge to avoid overlaps
- **Validation engine**: catches missing IDs, orphan terminals, near-miss wires, out-of-bounds
- **Zone-based auto-layout**: describe connections, engine positions everything
- **8 pre-built templates**: series, parallel, LED, RC, RL, voltage divider, regulator
- **Dark mode compatible**: CSS variables
- **Debug modes**: showTerminals, showCollisions, showGrid, showValidation, showPoints

## Quick Start

```html
<script src="js/circuit-draw.js"></script>
<script src="js/circuit-auto.js"></script>

<div id="my-circuit"></div>
<script>
// Template (easiest)
autoTemplate('led', 'my-circuit', {
  source: { value: '5V' },
  resistor: '330Ω',
  led: 'Red',
  showCurrent: true
});

// Auto-layout (flexible)
autoCircuit('my-circuit', {
  components: [
    { id: 'bat', type: 'battery', value: '12V' },
    { id: 'R1', type: 'resistor', label: 'R1', value: '100Ω' },
  ],
  connections: ['bat.+ → R1 → bat.-'],
});

// Manual (full control)
drawCircuit('my-circuit', {
  width: 400, height: 200,
  components: [
    { id: 'bat', type: 'battery', x: 50, y: 100, value: '9V', orient: 'vertical' },
    { id: 'R1', type: 'resistor', x: 120, y: 40, toX: 300, toY: 40, label: 'R1', value: '330Ω' },
  ],
  wires: [
    ['bat.+', [50, 40], 'R1.1'],
    ['R1.2', [350, 40], [350, 160], [50, 160], 'bat.-'],
  ],
});
</script>
```

## Project Structure

```
circuit-draw/
├── js/
│   ├── circuit-draw.js    # Core renderer (v3.1) — components, terminals, validation
│   ├── circuit-auto.js    # Auto-layout engine (v4) — zone-based, templates
│   └── vendor/
│       └── mermaid.min.js # For documentation diagrams
├── css/
│   └── style.css          # Shared styles (CSS variables for theming)
├── docs/
│   ├── index.html         # Full API documentation
│   └── astar-router-plan.txt  # A* router upgrade plan
├── test/
│   └── test-circuits.html # 42 test diagrams (6 sections)
└── README.md
```

## Documentation

Open `docs/index.html` for the complete API reference with:
- Component catalog with terminals and colors
- Wiring guide with junction rules
- Auto-layout zone architecture
- Validation system details
- Plugin API for custom components
- Debug mode descriptions

## Roadmap

See `docs/astar-router-plan.txt` for the A* router upgrade plan.

### Planned Features
- A* grid-based wire routing with turn/crossing penalties
- Animated current flow (CSS dash animation)
- Hover tooltips on components
- New components: transistor, transformer, relay, fuse, motor
- Relative positioning API
- Net-based layout with bus wires

## Author

Created by **Ahmed Abdelhaleem** (ahmedhal@gmail.com)

Part of the [Circuitpedia](../Resistors/Resistor_calc/) electronics education platform.

## License

Open source — free to use, modify, and distribute.
