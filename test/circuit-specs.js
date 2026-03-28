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
    page: '04-led.html',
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
    page: '04-led.html',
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
    page: '04-led.html',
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
    page: '04-led.html',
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
    page: '05-switch.html',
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
    page: '05-switch.html',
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
    page: '05-switch.html',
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
    page: '06-curves.html',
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
    page: '07-biasing-lab.html',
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
    page: '07-biasing-lab.html',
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
    page: '08-amplifier.html',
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

  // ═══════════════════════════════════════════════════════════════════
  // 01-DIODES: Understanding Diodes
  // ═══════════════════════════════════════════════════════════════════

  // Figure 1: Just a diode symbol — structure only
  {
    id: 'circuit-pn-junction',
    page: '01-diodes.html',
    name: 'PN junction diode symbol',
    design: 'Single diode showing anode and cathode',
    structure: {
      components: { diode: 1 },
      minWires: 0,
    },
  },

  // Figure 2: Forward-biased diode with resistor
  {
    id: 'circuit-diode-bias',
    page: '01-diodes.html',
    name: 'Forward-biased diode circuit',
    design: 'Battery 5V, resistor 330ohm, diode 1N4148 in series loop',
    structure: {
      components: { battery: 1, resistor: 1, diode: 1 },
      minWires: 2,
    },
    valueChecks: [
      { component: 'R1', description: 'Current-limiting resistor', expected: 330, tolerance: 0.1 },
    ],
    paths: [
      { name: 'Series loop', terminals: ['V1.+', 'R1.1', 'R1.2', 'D1.1', 'D1.2', 'V1.-'] },
    ],
  },

  // Ideal model: just battery + resistor (diode replaced by wire)
  {
    id: 'circuit-model-ideal',
    page: '01-diodes.html',
    name: 'Ideal diode model',
    design: 'Battery 5V + resistor 330ohm in loop (diode modeled as short)',
    structure: {
      components: { battery: 1, resistor: 1 },
      minWires: 1,
    },
  },

  // Constant-voltage model: battery + resistor + 0.7V source
  {
    id: 'circuit-model-cv',
    page: '01-diodes.html',
    name: 'Constant-voltage diode model',
    design: 'Battery 5V, resistor 330ohm, 0.7V source representing diode VF',
    structure: {
      components: { battery: 2, resistor: 1 },
      minWires: 2,
    },
  },

  // Piecewise-linear model: battery + resistor + 0.7V + dynamic resistance
  {
    id: 'circuit-model-pwl',
    page: '01-diodes.html',
    name: 'Piecewise-linear diode model',
    design: 'Battery 5V, resistor 330ohm, 0.7V source, 25ohm dynamic resistance',
    structure: {
      components: { battery: 2, resistor: 2 },
      minWires: 3,
    },
  },

  // Figure 3: Zener voltage regulator
  {
    id: 'circuit-zener-regulator',
    page: '01-diodes.html',
    name: 'Zener voltage regulator',
    design: 'Vin=12V, series resistor Rs=270ohm, Zener 5.1V, load RL=255ohm',
    structure: {
      components: { battery: 1, resistor: 2, diode: 1 },
      minWires: 3,
    },
    valueChecks: [
      { component: 'Rs', description: 'Series resistor', expected: 270, tolerance: 0.1 },
    ],
    paths: [
      { name: 'Supply to Zener', terminals: ['V1.+', 'Rs.1', 'Rs.2', 'Dz.2'] },
      { name: 'Load path', terminals: ['Rs.2', 'RL.1', 'RL.2', 'V1.-'] },
    ],
  },

  // Figure 4: Half-wave rectifier
  {
    id: 'circuit-half-wave',
    page: '01-diodes.html',
    name: 'Half-wave rectifier',
    design: 'AC source 12V, diode 1N4007, load resistor 1kohm',
    structure: {
      components: { battery: 1, diode: 1, resistor: 1 },
      minWires: 2,
    },
    paths: [
      { name: 'Rectifier path', terminals: ['Vac.+', 'D1.1', 'D1.2', 'RL.1', 'RL.2', 'Vac.-'] },
    ],
  },

  // Figure 5: Bridge rectifier
  {
    id: 'circuit-bridge-rect',
    page: '01-diodes.html',
    name: 'Full-wave bridge rectifier',
    design: 'AC source 12V, 4 diodes in bridge, load resistor 1kohm',
    structure: {
      components: { battery: 1, diode: 4, resistor: 1 },
      minWires: 4,
    },
  },

  // Figure 6: Voltage clipper
  {
    id: 'circuit-clipper',
    page: '01-diodes.html',
    name: 'Voltage clipper',
    design: 'Input source, series resistor 1kohm, two anti-parallel diodes to ground',
    structure: {
      components: { battery: 1, resistor: 1, diode: 2 },
      minWires: 3,
    },
  },

  // Figure 7: Flyback protection
  {
    id: 'circuit-flyback',
    page: '01-diodes.html',
    name: 'Flyback diode protection',
    design: 'Battery 12V, NPN Q1, motor M1, flyback diode 1N4007, base resistor 1kohm',
    structure: {
      components: { battery: 1, npn: 1, motor: 1, diode: 1, resistor: 1 },
      minWires: 4,
    },
    paths: [
      { name: 'Motor current path', terminals: ['V1.+', 'M1.+', 'M1.-', 'Q1.C'] },
      { name: 'Base drive', terminals: ['RB.2', 'Q1.B'] },
    ],
    rules: [
      { type: 'connected', name: 'Flyback diode cathode to supply', terminal: 'D1.2' },
      { type: 'connected', name: 'Flyback diode anode to collector', terminal: 'D1.1' },
    ],
  },

  // ═══════════════════════════════════════════════════════════════════
  // 02-TRANSISTORS: Understanding Transistors
  // ═══════════════════════════════════════════════════════════════════

  // NPN symbol only
  {
    id: 'circuit-npn-symbol',
    page: '02-transistors.html',
    name: 'NPN transistor symbol',
    design: 'Single NPN transistor symbol',
    structure: {
      components: { npn: 1 },
      minWires: 0,
    },
  },

  // PNP symbol only
  {
    id: 'circuit-pnp-symbol',
    page: '02-transistors.html',
    name: 'PNP transistor symbol',
    design: 'Single PNP transistor symbol',
    structure: {
      components: { pnp: 1 },
      minWires: 0,
    },
  },

  // BJT switch: Arduino → RB → NPN → Load from 12V
  {
    id: 'circuit-bjt-switch',
    page: '02-transistors.html',
    name: 'BJT switch from Arduino',
    design: 'Arduino D7 drives NPN 2N2222 via 1kohm RB, switches load from 12V',
    structure: {
      components: { arduino: 1, resistor: 2, npn: 1, battery: 1 },
      minWires: 4,
    },
    paths: [
      { name: 'Load path', terminals: ['V1.+', 'RL.1', 'RL.2', 'Q1.C'] },
      { name: 'Base drive', terminals: ['ARD.D7', 'RB.1', 'RB.2', 'Q1.B'] },
    ],
    rules: [
      { type: 'mustPassThrough', name: 'Base through resistor', from: 'ARD.D7', to: 'Q1.B', component: 'RB' },
    ],
  },

  // MOSFET switch: Arduino → gate directly, switches load from 12V
  {
    id: 'circuit-mosfet-switch',
    page: '02-transistors.html',
    name: 'MOSFET switch from Arduino',
    design: 'Arduino D7 drives NMOS IRLZ44N gate directly, switches load from 12V',
    structure: {
      components: { arduino: 1, nmos: 1, resistor: 1, battery: 1 },
      minWires: 3,
    },
    paths: [
      { name: 'Load path', terminals: ['V1.+', 'RL.1', 'RL.2', 'Q1.D'] },
      { name: 'Gate drive', terminals: ['ARD.D7', 'Q1.G'] },
    ],
  },

  // CE amplifier (simplified, in transistors page)
  {
    id: 'circuit-ce-amp',
    page: '02-transistors.html',
    name: 'CE amplifier (simplified)',
    design: 'VD bias CE amplifier: VCC=12V, R1=56k, R2=10k, RC=2.2k, RE=1k, NPN 2N2222',
    structure: {
      components: { battery: 1, resistor: 4, npn: 1 },
      minWires: 5,
    },
    paths: [
      { name: 'Collector path', terminals: ['V1.+', 'RC.1', 'RC.2', 'Q1.C'] },
      { name: 'Emitter path', terminals: ['Q1.E', 'RE.1', 'RE.2', 'V1.-'] },
      { name: 'Base divider', terminals: ['V1.+', 'R1.1', 'R1.2', 'Q1.B'] },
    ],
  },

  // ═══════════════════════════════════════════════════════════════════
  // 03-BIASING: Understanding Biasing
  // ═══════════════════════════════════════════════════════════════════

  // Fixed bias
  {
    id: 'circuit-fixed-bias',
    page: '03-biasing.html',
    name: 'Fixed bias circuit',
    design: 'VCC=12V, RB=430kohm from VCC to base, RC=2.2kohm, NPN 2N2222',
    structure: {
      components: { battery: 1, resistor: 2, npn: 1 },
      minWires: 3,
    },
    paths: [
      { name: 'Collector path', terminals: ['V1.+', 'RC.1', 'RC.2', 'Q1.C'] },
      { name: 'Base bias', terminals: ['V1.+', 'RB.1', 'RB.2', 'Q1.B'] },
    ],
  },

  // Collector feedback bias
  {
    id: 'circuit-collector-fb',
    page: '03-biasing.html',
    name: 'Collector feedback bias',
    design: 'VCC=12V, RB=270kohm from collector to base (feedback), RC=2.2kohm',
    structure: {
      components: { battery: 1, resistor: 2, npn: 1 },
      minWires: 3,
    },
    paths: [
      { name: 'Collector path', terminals: ['V1.+', 'RC.1', 'RC.2', 'Q1.C'] },
      { name: 'Feedback from collector to base', terminals: ['RC.2', 'RB.1', 'RB.2', 'Q1.B'] },
    ],
  },

  // Voltage divider bias
  {
    id: 'circuit-vd-bias',
    page: '03-biasing.html',
    name: 'Voltage divider bias',
    design: 'VCC=12V, R1=100k/R2=18k divider, RC=2.2k, RE=620ohm, NPN 2N2222',
    structure: {
      components: { battery: 1, resistor: 4, npn: 1 },
      minWires: 5,
    },
    paths: [
      { name: 'Collector path', terminals: ['V1.+', 'RC.1', 'RC.2', 'Q1.C'] },
      { name: 'Emitter path', terminals: ['Q1.E', 'RE.1', 'RE.2', 'V1.-'] },
      { name: 'Base divider upper', terminals: ['V1.+', 'R1.1', 'R1.2', 'Q1.B'] },
    ],
    rules: [
      { type: 'connected', name: 'R2 bottom to ground', terminal: 'R2.2' },
    ],
  },

  // Emitter bias (two-supply)
  {
    id: 'circuit-emitter-bias',
    page: '03-biasing.html',
    name: 'Emitter bias (two-supply)',
    design: 'VCC=12V, VEE=12V, RC=2.2k, RE=5.6k, NPN 2N2222, two supplies',
    structure: {
      components: { battery: 2, resistor: 2, npn: 1 },
      minWires: 4,
    },
    paths: [
      { name: 'Collector path', terminals: ['Vcc.+', 'RC.1', 'RC.2', 'Q1.C'] },
      { name: 'Emitter path', terminals: ['Q1.E', 'RE.1', 'RE.2', 'Vee.+'] },
    ],
  },

  // CE amplifier with capacitors
  {
    id: 'circuit-ce-amp-caps',
    page: '03-biasing.html',
    name: 'CE amplifier with coupling and bypass caps',
    design: 'VD bias CE amp: R1=100k, R2=18k, RC=2.2k, RE=620, C1/C2=10uF coupling, CE=100uF bypass',
    structure: {
      components: { battery: 1, resistor: 4, npn: 1, capacitor: 3 },
      minWires: 7,
    },
    paths: [
      { name: 'Collector path', terminals: ['V1.+', 'RC.1', 'RC.2', 'Q1.C'] },
      { name: 'Input coupling', terminals: ['C1.2', 'Q1.B'] },
      { name: 'Output coupling', terminals: ['RC.2', 'C2.1'] },
    ],
    rules: [
      { type: 'connected', name: 'Bypass CE at emitter', terminal: 'CE.1' },
      { type: 'connected', name: 'Bypass CE to ground', terminal: 'CE.2' },
    ],
  },

  // DC model (simplified)
  {
    id: 'circuit-dc-model',
    page: '03-biasing.html',
    name: 'DC large signal model',
    design: 'VCC=12V, RB, 0.7V VBE source, RC — simplified DC model of transistor',
    structure: {
      components: { battery: 2, resistor: 2 },
      minWires: 3,
    },
  },

  // ═══════════════════════════════════════════════════════════════════
  // 06-CURVES: Manual tracer (new circuit)
  // ═══════════════════════════════════════════════════════════════════

  {
    id: 'circuit-manual-tracer',
    page: '06-curves.html',
    name: 'Manual bench curve tracer',
    design: 'Two supplies (12V each), 1kohm pot for VCE, 100kohm pot for IB, NPN 2N2222, 10ohm sense resistor',
    structure: {
      components: { battery: 2, resistor: 3, npn: 1 },
      minWires: 4,
    },
    paths: [
      { name: 'VCE supply to collector', terminals: ['V1.+', 'P1.1', 'P1.2', 'Q1.C'] },
      { name: 'IB supply to base', terminals: ['V2.+', 'P2.1', 'P2.2', 'Q1.B'] },
      { name: 'Sense resistor path', terminals: ['Q1.E', 'Rs.1', 'Rs.2', 'V1.-'] },
    ],
  },

  // ═══════════════════════════════════════════════════════════════════
  // 05-SWITCH: MOSFET PWM motor driver
  // ═══════════════════════════════════════════════════════════════════

  {
    id: 'circuit-mosfet-pwm',
    page: '05-switch.html',
    name: 'MOSFET PWM motor speed control',
    design: 'Arduino D9 drives IRLZ44N gate, 10kohm pull-down, motor from 12V, flyback diode 1N4007',
    structure: {
      components: { arduino: 1, nmos: 1, resistor: 1, motor: 1, diode: 1, battery: 1 },
      minWires: 6,
    },
    paths: [
      { name: 'Gate drive', terminals: ['ARD.D9', 'Q1.G'] },
      { name: 'Motor path', terminals: ['V1.+', 'M1.+', 'M1.-', 'Q1.D'] },
    ],
    rules: [
      { type: 'connected', name: 'Gate pull-down resistor', terminal: 'Rpd.1' },
      { type: 'connected', name: 'Flyback diode anode', terminal: 'D1.1' },
      { type: 'connected', name: 'Flyback diode cathode', terminal: 'D1.2' },
    ],
  },

  // ═══════════════════════════════════════════════════════════════════
  // 11-PROJECT: Electret microphone preamplifier
  // ═══════════════════════════════════════════════════════════════════

  {
    id: 'circuit-preamp',
    page: '11-project.html',
    name: 'Electret microphone preamplifier',
    design: 'VCC=9V, VD bias (R1=150k, R2=33k), RC=3.3k, RE1=39ohm+RE2=910ohm partial bypass, Cin/Cout=1uF, CE=10uF, Rmic=2.2k for electret',
    structure: {
      components: { battery: 1, resistor: 6, npn: 1, capacitor: 3 },
      minWires: 10,
    },
    paths: [
      { name: 'Mic bias', terminals: ['V1.+', 'Rmic.1', 'Rmic.2', 'Cin.1'] },
      { name: 'Input coupling to base', terminals: ['Cin.2', 'Q1.B'] },
      { name: 'Collector path', terminals: ['V1.+', 'RC.1', 'RC.2', 'Q1.C'] },
      { name: 'Output coupling', terminals: ['RC.2', 'Cout.1'] },
      { name: 'Emitter to ground', terminals: ['Q1.E', 'RE1.1', 'RE1.2', 'RE2.1', 'RE2.2', 'V1.-'] },
    ],
    rules: [
      { type: 'connected', name: 'Bypass cap CE at partial emitter', terminal: 'CE.1' },
      { type: 'connected', name: 'Bypass cap CE to ground', terminal: 'CE.2' },
      { type: 'connected', name: 'Base divider R1 from VCC', terminal: 'R1.1' },
      { type: 'connected', name: 'Base divider R2 to ground', terminal: 'R2.2' },
    ],
  },
];

module.exports = specs;
