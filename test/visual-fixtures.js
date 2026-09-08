/**
 * visual-fixtures.js — the circuits rendered for golden-SVG regression tests (O10).
 * Shared by fixtures.html (browser) so each fixture draws into a stable container id.
 * Each entry: { name, draw(containerId) }. Keep names stable — they map to golden files.
 */
(function (root) {
  const FIXTURES = [
    // Auto-layout templates (exercise autoTemplate → net layout → router → junctions).
    { name: 'series', draw: (id) => autoTemplate('series', id, {
        source: { value: '12V' },
        components: [
          { type: 'resistor', label: 'R1', value: '100Ω' },
          { type: 'resistor', label: 'R2', value: '220Ω' },
          { type: 'resistor', label: 'R3', value: '470Ω' },
        ],
        showCurrent: true,
      }) },
    { name: 'parallel', draw: (id) => autoTemplate('parallel', id, {
        source: { value: '12V' },
        components: [
          { type: 'resistor', label: 'R1', value: '100Ω' },
          { type: 'resistor', label: 'R2', value: '200Ω' },
        ],
        showPoints: true,
      }) },
    { name: 'led', draw: (id) => autoTemplate('led', id, {
        source: { value: '5V' }, resistor: '150Ω', led: 'Red 2V', showCurrent: true,
      }) },
    { name: 'voltage-divider', draw: (id) => autoTemplate('voltage-divider', id, {
        source: { value: '12V' }, r1: '10kΩ', r2: '4.7kΩ',
      }) },

    // Explicit drawCircuit with pixel waypoints + manual junctions (Wheatstone bridge).
    { name: 'wheatstone', draw: (id) => drawCircuit(id, {
        width: 350, height: 300, grid: 10,
        components: [
          { id: 'bat', type: 'battery', x: 175, y: 150, orient: 'horizontal', value: '12V' },
          { id: 'R1', type: 'resistor', x: 80, y: 50, toX: 175, toY: 50, label: 'R1', value: '100Ω' },
          { id: 'R2', type: 'resistor', x: 175, y: 50, toX: 270, toY: 50, label: 'R2', value: '200Ω' },
          { id: 'R3', type: 'resistor', x: 80, y: 250, toX: 175, toY: 250, label: 'R3', value: '300Ω' },
          { id: 'R4', type: 'resistor', x: 175, y: 250, toX: 270, toY: 250, label: 'R4', value: '600Ω', labelPos: 'bottom' },
        ],
        wires: [
          ['bat.+', [80, 150], [80, 50]], [[80, 50], 'R1.1'], ['R1.2', 'R2.1'],
          ['R2.2', [270, 50], [270, 150]], [[270, 150], 'bat.-'],
          [[80, 150], [80, 250]], [[80, 250], 'R3.1'], ['R3.2', 'R4.1'],
          ['R4.2', [270, 250], [270, 150]],
        ],
        junctions: [[80, 150], [270, 150], [175, 50], [175, 250]],
        showValidation: false,
      }) },

    // Explicit series with terminal-only wires + the solver on: exercises O7 value
    // labels, O8 current-scaled flow, and O9 title/desc (present on every fixture).
    { name: 'led-solved', draw: (id) => drawCircuit(id, {
        width: 300, height: 170, grid: 10,
        components: [
          { id: 'bat', type: 'battery', x: 40, y: 90, orient: 'vertical', value: '9V' },
          { id: 'R1', type: 'resistor', x: 40, y: 40, toX: 220, toY: 40, label: 'R1', value: '330Ω' },
          { id: 'D1', type: 'led', x: 220, y: 40, toX: 220, toY: 140, label: 'D1' },
        ],
        wires: [['bat.+', 'R1.1'], ['R1.2', 'D1.1'], ['D1.2', 'bat.-']],
        showValues: true,
        animateCurrent: true,
      }) },

    // Two parallel LED branches: fan-out rail-taps (W1 terminal-aware junction dots),
    // net labels with direction-aware node voltages (W4 + O7), and per-branch current
    // scaling (O8). This is the feature-showcase circuit, regression-locked.
    { name: 'parallel-leds', draw: (id) => drawCircuit(id, {
        width: 520, height: 360, grid: 10,
        components: [
          { id: 'bat', type: 'battery',  x: 70,  y: 190, orient: 'vertical', value: '9V' },
          { id: 'R1',  type: 'resistor', x: 230, y: 80,  toX: 230, toY: 160, label: 'R1', value: '330Ω' },
          { id: 'D1',  type: 'led',      x: 230, y: 160, toX: 230, toY: 280, label: 'D1' },
          { id: 'R2',  type: 'resistor', x: 400, y: 80,  toX: 400, toY: 160, label: 'R2', value: '1kΩ' },
          { id: 'D2',  type: 'led',      x: 400, y: 160, toX: 400, toY: 280, label: 'D2' },
        ],
        wires: [
          ['bat.+', 'R1.1'], ['R1.1', 'R2.1'],
          ['bat.-', 'D1.2'], ['D1.2', 'D2.2'],
          ['R1.2', 'D1.1'], ['R2.2', 'D2.1'],
        ],
        netLabels: [
          { at: 'R2.1', net: 'VCC', dir: 'up' },
          { at: 'D2.2', net: 'GND', dir: 'down' },
        ],
        showValues: true, animateCurrent: true,
      }) },
  ];

  root.VISUAL_FIXTURES = FIXTURES;
})(typeof window !== 'undefined' ? window : this);
