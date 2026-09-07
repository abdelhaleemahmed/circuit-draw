/**
 * test-a11y-node.js — accessibility text alternative (O9)
 * Unit-tests circuitSummary(), the DOM-free part of the a11y feature (the SVG role /
 * <title> / <desc> / tabindex / prefers-reduced-motion wiring lives in drawCircuit and
 * needs a DOM). Run: node test/test-a11y-node.js
 */
'use strict';
const { circuitSummary } = require('../js/circuit-draw.js');

let passed = 0, failed = 0;
function section(name) { console.log('\n\x1b[36m' + name + '\x1b[0m'); }
function assert(cond, msg) {
  if (cond) { passed++; console.log('  \x1b[32m✓\x1b[0m ' + msg); }
  else { failed++; console.log('  \x1b[31m✗ ' + msg + '\x1b[0m'); }
}

const cfg = {
  components: [
    { id: 'bat', type: 'battery', value: '9V' },
    { id: 'R1', type: 'resistor', value: '330' },
    { id: 'D1', type: 'led' },
  ],
  wires: [['bat.+', 'R1.1'], ['R1.2', 'D1.1'], ['D1.2', 'bat.-']],
};

section('circuitSummary — title (accessible name)');
{
  const s = circuitSummary(cfg);
  assert(/3 components/.test(s.title) && /3 connections/.test(s.title), 'counts components and connections');
  assert(circuitSummary({ components: [{ id: 'R1', type: 'resistor' }], wires: [] }).title.includes('1 component and 0 connections'),
    'singular/plural is correct');
}

section('circuitSummary — desc (long description)');
{
  const s = circuitSummary(cfg);
  assert(/battery bat \(9V\)/.test(s.desc), 'names a component with its type and value');
  assert(/LED D1/.test(s.desc) && !/LED D1 \(/.test(s.desc), 'a valueless component omits the parentheses');
  assert(/Connections: bat\.\+ to R1\.1; /.test(s.desc), 'lists terminal-to-terminal connections');
  assert(s.desc.trim().endsWith('.'), 'reads as a sentence');
}

section('circuitSummary — overrides and edge cases');
{
  const o = circuitSummary({ ariaLabel: 'My LED circuit', description: 'Custom text.' });
  assert(o.title === 'My LED circuit' && o.desc === 'Custom text.', 'ariaLabel/description override the generated text');
  const e = circuitSummary({});
  assert(/0 components and 0 connections/.test(e.title) && e.desc === '', 'empty config is handled');
  // a wire whose points are pixel coords (no terminal names) is not a "connection"
  const px = circuitSummary({ components: [{ id: 'R1', type: 'resistor' }], wires: [[{ x: 0, y: 0 }, { x: 9, y: 9 }]] });
  assert(/0 connections/.test(px.title), 'pixel-only wires are not counted as connections');
}

console.log('\n' + '═'.repeat(55));
if (failed === 0) console.log('\x1b[32m  ALL ' + passed + ' TESTS PASSED\x1b[0m');
else { console.log('\x1b[31m  ' + failed + ' FAILED, ' + passed + ' passed\x1b[0m'); process.exit(1); }
