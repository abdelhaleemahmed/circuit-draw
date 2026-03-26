/**
 * circuit-specs.js — Design specifications for all tutorial circuits
 *
 * Each spec defines the design intent, expected structure, value checks,
 * and connectivity rules. This is the source of truth for test-tutorials.js.
 */

const specs = [
  // ═══════════════════════════════════════════════════════════════════
  // PART A: LED BASICS
  // ═══════════════════════════════════════════════════════════════════

  {
    id: 'circuit-led-arduino',
    page: 'part-a-led.html',
    name: 'Arduino LED Circuit',
    design: 'Red LED on Arduino pin D13 at 20mA from 5V',
    structure: {
      components: { arduino: 1, resistor: 1, led: 1 },
      minWires: 2,
    },
    params: { Vsupply: 5, VF: 1.8, IF: 0.02 },
    valueChecks: [
      {
        component: 'R1',
        description: 'LED current-limiting resistor',
        formula: (p) => (p.Vsupply - p.VF) / p.IF,
        tolerance: 0.15,
      },
    ],
    paths: [
      { name: 'LED current path', terminals: ['ARD.D13', 'R1.1', 'R1.2', 'D1.1', 'D1.2', 'ARD.GND'] },
    ],
    rules: [
      { type: 'mustPassThrough', name: 'Resistor in series with LED', from: 'ARD.D13', to: 'D1.1', component: 'R1' },
      { type: 'order', name: 'LED polarity correct', first: 'D1.1', second: 'D1.2' },
    ],
  },

  {
    id: 'circuit-led-9v',
    page: 'part-a-led.html',
    name: 'Arduino-controlled LED from 9V via NPN switch',
    design: 'Red LED from 9V battery, NPN transistor controlled by Arduino D7',
    structure: {
      components: { arduino: 1, battery: 1, resistor: 2, led: 1, npn: 1 },
      minWires: 4,
    },
    params: { VCC: 9, VF: 1.8, VCEsat: 0.3, IF: 0.02, Vdrive: 5, VBE: 0.7 },
    valueChecks: [
      {
        component: 'R1',
        description: 'LED collector resistor',
        formula: (p) => (p.VCC - p.VF - p.VCEsat) / p.IF,
        tolerance: 0.20,
      },
    ],
    paths: [
      { name: 'Load path', terminals: ['bat.+', 'R1.1', 'R1.2', 'D1.1', 'D1.2', 'Q1.C', 'Q1.E', 'bat.-'] },
      { name: 'Base drive', terminals: ['ARD.D7', 'RB.1', 'RB.2', 'Q1.B'] },
    ],
    rules: [
      { type: 'order', name: 'Collector toward load', first: 'Q1.C', second: 'Q1.E' },
      { type: 'mustPassThrough', name: 'Base driven through resistor', from: 'ARD.D7', to: 'Q1.B', component: 'RB' },
    ],
  },

  {
    id: 'circuit-led-series',
    page: 'part-a-led.html',
    name: '3 LEDs in series from 12V',
    design: 'Three red LEDs in series with single resistor from 12V battery',
    structure: {
      components: { battery: 1, resistor: 1, led: 3 },
      minWires: 3,
    },
    params: { VCC: 12, VF: 1.8, n: 3, IF: 0.02 },
    valueChecks: [
      {
        component: 'R1',
        description: 'Series LED resistor',
        formula: (p) => (p.VCC - p.VF * p.n) / p.IF,
        tolerance: 0.15,
      },
    ],
    paths: [
      { name: 'Series LED path', terminals: ['bat.+', 'R1.1', 'R1.2', 'D1.1', 'D1.2', 'D2.1', 'D2.2', 'D3.1', 'D3.2', 'bat.-'] },
    ],
    rules: [
      { type: 'mustPassThrough', name: 'Resistor in series', from: 'bat.+', to: 'D1.1', component: 'R1' },
    ],
  },

  {
    id: 'circuit-led-parallel',
    page: 'part-a-led.html',
    name: '3 LEDs in parallel with own resistors',
    design: 'Three parallel branches from 5V, each with resistor + LED in series',
    structure: {
      components: { battery: 1, resistor: 3, led: 3 },
      minWires: 3,
    },
    // autoCircuit — paths depend on zone routing, just check structure
  },

  // ═══════════════════════════════════════════════════════════════════
  // PART B: TRANSISTOR SWITCH
  // ═══════════════════════════════════════════════════════════════════

  {
    id: 'circuit-npn-switch',
    page: 'part-b-switch.html',
    name: 'NPN switching LED from 9V',
    design: 'NPN transistor switching red LED from 9V, controlled by Arduino D7',
    structure: {
      components: { arduino: 1, battery: 1, resistor: 2, led: 1, npn: 1 },
      minWires: 4,
    },
    params: { VCC: 9, VF: 1.8, VCEsat: 0.3, IF: 0.02, Vdrive: 5, VBE: 0.7, hFE_min: 100 },
    valueChecks: [
      {
        component: 'RC',
        description: 'Collector resistor',
        formula: (p) => (p.VCC - p.VF - p.VCEsat) / p.IF,
        tolerance: 0.20,
      },
      {
        component: 'RB',
        description: 'Base resistor (5x overdrive)',
        formula: (p) => (p.Vdrive - p.VBE) / ((p.IF / p.hFE_min) * 5),
        tolerance: 0.50,
      },
    ],
    paths: [
      { name: 'Load path', terminals: ['bat.+', 'RC.1', 'RC.2', 'D1.1', 'D1.2', 'Q1.C', 'Q1.E', 'bat.-'] },
      { name: 'Base drive', terminals: ['ARD.D7', 'RB.1', 'RB.2', 'Q1.B'] },
    ],
    rules: [
      { type: 'order', name: 'Collector toward load', first: 'Q1.C', second: 'Q1.E' },
      { type: 'mustPassThrough', name: 'Base through RB', from: 'ARD.D7', to: 'Q1.B', component: 'RB' },
    ],
  },

  {
    id: 'circuit-measurement',
    page: 'part-b-switch.html',
    name: 'NPN switch with measurement sense resistors',
    design: 'NPN switch with 10ohm emitter sense resistor for Arduino ADC measurement',
    structure: {
      components: { arduino: 1, battery: 1, resistor: 3, led: 1, npn: 1 },
      minWires: 5,
    },
    params: { VCC: 9, VF: 1.8, VCEsat: 0.3, IF: 0.02 },
    valueChecks: [
      {
        component: 'RS',
        description: 'Emitter sense resistor (low value for measurement)',
        formula: (p) => 10,
        tolerance: 0.10,
      },
    ],
    paths: [
      { name: 'Load path', terminals: ['bat.+', 'RC.1', 'RC.2', 'D1.1', 'D1.2', 'Q1.C', 'Q1.E', 'RS.1', 'RS.2', 'bat.-'] },
      { name: 'Base drive', terminals: ['ARD.D7', 'RB.1', 'RB.2', 'Q1.B'] },
    ],
    rules: [
      { type: 'mustPassThrough', name: 'Sense resistor in emitter', from: 'Q1.E', to: 'bat.-', component: 'RS' },
    ],
  },

  {
    id: 'circuit-motor',
    page: 'part-b-switch.html',
    name: 'Motor driver with flyback diode',
    design: 'Arduino-controlled motor via NPN with flyback protection diode',
    structure: {
      components: { arduino: 1, battery: 1, npn: 1, motor: 1, resistor: 1, diode: 1 },
      minWires: 5,
    },
    paths: [
      { name: 'Motor path', terminals: ['bat.+', 'M1.+', 'M1.-', 'Q1.C', 'Q1.E', 'bat.-'] },
      { name: 'Base drive', terminals: ['ARD.D7', 'RB.1', 'RB.2', 'Q1.B'] },
    ],
    rules: [
      { type: 'connected', name: 'Flyback diode anode connected', terminal: 'D1.1' },
      { type: 'connected', name: 'Flyback diode cathode connected', terminal: 'D1.2' },
      { type: 'mustPassThrough', name: 'Base driven through RB', from: 'ARD.D7', to: 'Q1.B', component: 'RB' },
    ],
  },

  // ═══════════════════════════════════════════════════════════════════
  // PART C: CURVE TRACER
  // ═══════════════════════════════════════════════════════════════════

  {
    id: 'circuit-tracer',
    page: 'part-c-curves.html',
    name: 'Arduino curve tracer',
    design: 'Arduino PWM drives transistor through RC filters, measures VCE and IC',
    structure: {
      components: { arduino: 1, npn: 1, resistor: 3, capacitor: 2 },
      minWires: 5,
    },
    paths: [
      { name: 'VCE drive', terminals: ['ARD.D9', 'C1.1', 'C1.2', 'R1.1', 'R1.2', 'Q1.C'] },
      { name: 'IB drive', terminals: ['ARD.D10', 'C2.1', 'C2.2', 'R2.1', 'R2.2', 'Q1.B'] },
      { name: 'Sense path', terminals: ['Q1.E', 'R3.1', 'R3.2', 'ARD.GND'] },
    ],
  },

  // ═══════════════════════════════════════════════════════════════════
  // PART D: BIASING
  // ═══════════════════════════════════════════════════════════════════

  {
    id: 'circuit-fixed-bias',
    page: 'part-d-biasing.html',
    name: 'Fixed bias circuit',
    design: 'Single RB from VCC to base, RC in collector, VCC=12V',
    structure: {
      components: { battery: 1, resistor: 2, npn: 1 },
      minWires: 3,
    },
    params: { VCC: 12, hFE: 200, VBE: 0.7, ICQ: 0.005 },
    valueChecks: [
      {
        component: 'RC',
        description: 'Collector resistor',
        formula: (p) => 1000, // 1k as designed
        tolerance: 0.10,
      },
    ],
    paths: [
      { name: 'Collector path', terminals: ['bat.+', 'RC.1', 'RC.2', 'Q1.C', 'Q1.E', 'bat.-'] },
      { name: 'Base bias', terminals: ['bat.+', 'RB.1', 'RB.2', 'Q1.B'] },
    ],
  },

  {
    id: 'circuit-vd-bias',
    page: 'part-d-biasing.html',
    name: 'Voltage divider bias circuit',
    design: 'R1/R2 divider sets VB, RE for stability, VCC=12V, ICQ=5mA',
    structure: {
      components: { battery: 1, resistor: 4, npn: 1 },
      minWires: 5,
    },
    params: { VCC: 12, VBE: 0.7, VE_target: 1.2, ICQ: 0.005 },
    valueChecks: [
      {
        component: 'RE',
        description: 'Emitter resistor (VE = 10% VCC)',
        formula: (p) => p.VE_target / p.ICQ,
        tolerance: 0.15,
      },
    ],
    paths: [
      { name: 'Collector path', terminals: ['bat.+', 'RC.1', 'RC.2', 'Q1.C'] },
      { name: 'Emitter path', terminals: ['Q1.E', 'RE.1', 'RE.2', 'bat.-'] },
      { name: 'Base divider upper', terminals: ['bat.+', 'R1.1', 'R1.2', 'Q1.B'] },
    ],
    rules: [
      { type: 'mustPassThrough', name: 'RE in emitter path', from: 'Q1.E', to: 'bat.-', component: 'RE' },
    ],
  },

  // ═══════════════════════════════════════════════════════════════════
  // PART E: CE AMPLIFIER
  // ═══════════════════════════════════════════════════════════════════

  {
    id: 'circuit-ce-amp',
    page: 'part-e-amplifier.html',
    name: 'Common emitter amplifier',
    design: 'CE amp with VD bias, coupling caps C1/C2, bypass cap CE, VCC=12V',
    structure: {
      components: { battery: 1, resistor: 4, npn: 1, capacitor: 3 },
      minWires: 6,
    },
    params: { VCC: 12, RC: 1000, RE: 220 },
    paths: [
      { name: 'Collector path', terminals: ['bat.+', 'RC.1', 'RC.2', 'Q1.C'] },
      { name: 'Emitter path', terminals: ['Q1.E', 'RE.1', 'RE.2', 'bat.-'] },
      { name: 'Input coupling to base', terminals: ['C1.2', 'Q1.B'] },
      { name: 'Output coupling from collector', terminals: ['RC.2', 'C2.1'] },
    ],
    rules: [
      { type: 'connected', name: 'Bypass cap CE.1 connected to emitter', terminal: 'CE.1' },
      { type: 'connected', name: 'Bypass cap CE.2 connected to RE', terminal: 'CE.2' },
      { type: 'connected', name: 'Output coupling C2.1 connected', terminal: 'C2.1' },
    ],
  },
];

module.exports = specs;
